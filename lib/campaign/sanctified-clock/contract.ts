import type {CharacterBuild,HeroVitals} from "@/lib/rules/types";
import {tickActiveEffectsGameTime} from "@/lib/rules/effect-duration";
import {hydrateReadOnlyCombatantFromVitals} from "@/lib/rules/effective-sheet";
import {applyCombatantAbilityDamage} from "@/lib/rules/ability-damage";
import {advanceHeroVitalsGameTime} from "@/lib/game/gm-campaign/engine";

export interface ClockScope {
 readonly scopeId:string;
 readonly revision:number;
 readonly elapsedSeconds:number;
 /** The existing authority-owned idempotency key for this advance. */
 readonly commandId:string;
}
export interface ClockMember {readonly build:CharacterBuild;readonly vitals:HeroVitals}
export interface SacrificeDue {
 readonly receiptId:string;readonly targetId:string;readonly casterId:string;
 readonly effectId:string;readonly dueAfterSeconds:number;readonly dice:"1d3";
 readonly ability:"str";readonly casterDead:boolean;
}
export type ClockPlan={ok:true;due:readonly SacrificeDue[]}|{ok:false;reason:"scope"|"provenance"|"effect"|"legacy"};
const reject=(reason:Extract<ClockPlan,{ok:false}>["reason"])=>({ok:false as const,reason});
/** Only natural elapsed-time expiry, not rest, dismiss, dispel, or cleanup.
 * Pure planning before the host changes clock or removes effects. Missing legacy
 * caster/source is manual, not a fallback charge to the recipient. */
export function planSanctifiedClock(scope:ClockScope,members:readonly ClockMember[]):ClockPlan{
 if(!scope.scopeId||!scope.commandId||!Number.isSafeInteger(scope.revision)||scope.revision<0||
    !Number.isSafeInteger(scope.elapsedSeconds)||scope.elapsedSeconds<=0||
    new Set(members.map(m=>m.build.id)).size!==members.length)return reject("scope");
 const due:SacrificeDue[]=[];
 const seen=new Set<string>();
 for(const m of members){
   const expired=tickActiveEffectsGameTime(m.vitals.activeEffects,scope.elapsedSeconds).expired;
   for(const effect of expired){
     if(!effect.sacrificeOnEnd)continue;
     if(effect.effectSpecId!=="spell:luminous-armor-greater"||
       effect.sacrificeOnEnd.ability!=="str"||effect.sacrificeOnEnd.dice!=="1d3")return reject("effect");
     const caster=members.find(other=>other.build.id===effect.sourceActorId);
     if(!caster||!effect.id||!Number.isSafeInteger(effect.remainingSeconds)||effect.remainingSeconds!<0||
       effect.remainingSeconds!>scope.elapsedSeconds)return reject("legacy");
     const receiptId=JSON.stringify([scope.scopeId,scope.commandId,m.build.id,effect.id,caster.build.id]);
     if(seen.has(receiptId))return reject("provenance");
     seen.add(receiptId);
     // Dead caster handling follows the combat resolver; actual host must
     // compare exact timeline if a caster dies during the elapsed interval.
     due.push({receiptId,targetId:m.build.id,casterId:caster.build.id,effectId:effect.id,
       dueAfterSeconds:effect.remainingSeconds!,dice:"1d3",ability:"str",
       casterDead:caster.vitals.currentHp<=-10||caster.vitals.conditions.includes("dead")});
   }
 }
 return {ok:true,due:due.sort((a,b)=>a.dueAfterSeconds-b.dueAfterSeconds||a.receiptId.localeCompare(b.receiptId))};
}
export type SacrificeReceipt={readonly receiptId:string;readonly face:1|2|3;readonly authority:"resolved-host-roll"};
export interface ClockSettlement {
 readonly vitals:Readonly<Record<string,HeroVitals>>;
 readonly events:readonly {receiptId:string;casterId:string;targetId:string;rolled:number;applied:number;remainingStrength:number}[];
}
/** Propose atomic full-party settlement. The host owns RNG, CAS, authorization,
 * clock and command-key persistence. No writes, no RNG, no result re-use across
 * commands; retry after persisted success returns already-settled. A step splits
 * at expiry boundaries so an earlier size/PV expiry or later buff cannot alter
 * sacrifice timing. No rest healing or slot updates. */
export function settleSanctifiedClock(scope:ClockScope,members:readonly ClockMember[],input:{
 readonly currentRevision:number;readonly settledCommandIds:readonly string[];
 readonly receipts:readonly SacrificeReceipt[]; readonly timestamp:string;
 readonly effectiveMaxHpSnapshot:boolean;
 /** Preserve former caller semantics when only members with old effects tick. */
 readonly tickMemberIds?:readonly string[];
}):ClockSettlement|"already-settled"|null{
 if(input.settledCommandIds.includes(scope.commandId))return "already-settled";
 if(input.currentRevision!==scope.revision||!input.timestamp)return null;
 const planned=planSanctifiedClock(scope,members);if(!planned.ok)return null;
 const live=planned.due.filter(d=>!d.casterDead);
 if(input.receipts.length!==live.length||new Set(input.receipts.map(r=>r.receiptId)).size!==input.receipts.length||
    input.receipts.some(r=>r.authority!=="resolved-host-roll"||![1,2,3].includes(r.face)||!live.some(d=>d.receiptId===r.receiptId)))return null;
 const vitals:Record<string,HeroVitals>=Object.fromEntries(members.map(m=>[m.build.id,structuredClone(m.vitals)]));
 const events:ClockSettlement["events"][number][]=[];
 // This initial wrapper supports no other expiration or state changes inside a
 // split interval capable of killing/reviving a caster; if death changes, refuse
 // settlement and let the timeline-aware host resolve anew.
 const boundaries=[...new Set([...planned.due.map(d=>d.dueAfterSeconds),scope.elapsedSeconds])].sort((a,b)=>a-b);
 let previous=0;
 for(const at of boundaries){
   const delta=at-previous;
   for(const m of members){
     if(input.tickMemberIds&&!input.tickMemberIds.includes(m.build.id))continue;
     vitals[m.build.id]=advanceHeroVitalsGameTime(vitals[m.build.id],delta,input.timestamp,{effectiveMaxHpSnapshot:input.effectiveMaxHpSnapshot});
   }
   for(const due of planned.due.filter(d=>d.dueAfterSeconds===at)){
     const current=vitals[due.casterId];
     const dead=current.currentHp<=-10||current.conditions.includes("dead");
     if(dead!==due.casterDead)return null;
     if(dead)continue;
     const receipt=input.receipts.find(r=>r.receiptId===due.receiptId);
     const build=members.find(m=>m.build.id===due.casterId)?.build;
     if(!receipt||!build||vitals[due.targetId].activeEffects?.some(e=>e.id===due.effectId))return null;
     const caster=hydrateReadOnlyCombatantFromVitals(build,current);
     const damage=applyCombatantAbilityDamage(caster,"str",receipt.face);
     // Do not heal, rehydrate equipment, refill slots or replace other facts.
     vitals[due.casterId]={...current,abilityDamage:caster.abilityDamage,conditions:[...caster.conditions]};
     events.push({receiptId:due.receiptId,casterId:due.casterId,targetId:due.targetId,rolled:receipt.face,
       applied:damage.applied,remainingStrength:damage.remainingScore});
   }
   previous=at;
 }
 return {vitals,events};
}
