import type {CombatState} from "../../types";
import {effectiveAbilityScoreFast} from "../../ability-breakdown";
import {activeNegativeLevels} from "../p1b-rules";
import {hasCondition} from "../../conditions";
import {hasAntimagicSuppressionAt} from "../../flight";
import {hasCombatantLineOfEffect,combatDistanceFeet} from "../../terrain";
import {hasBlockingPendingRolls,hasPendingCombatResolution} from "../../interactive-rolls/core";
import {wardGroupBreak,type WardTrigger} from "../p8-utility";

/** Host-only proposal, never authorization from client or a public projection. */
export interface HideWardPlan {
 readonly castId:string;
 readonly casterId:string;
 readonly entryId:string;
 readonly recipientIds:readonly string[];
 readonly casterLevel:number;
 readonly saveDc:number;
 readonly durationSeconds:number;
}
export type HideWard={readonly plan:HideWardPlan;readonly endAtSeconds:number;readonly observerWill:Readonly<Record<string,"pass"|"fail">>};
export type WardTargetProof={id:string;willingVerified:boolean};
export interface WardPreflight {
 casterId:string;entryId:string;castId:string;targets:readonly WardTargetProof[];
 /** A trusted host resolves source/build/scope, action and touch timing; not a UI claim. */
 authorizedSourceAndAction:boolean;
}
export function prepareHideWard(state:CombatState,request:WardPreflight):HideWardPlan|null{
 if(!request.authorizedSourceAndAction||!request.castId||state.status!=="active"||state.endPolicy!=="manual-gm"||
   !state.interactiveRolls?.enabled||hasBlockingPendingRolls(state)||hasPendingCombatResolution(state)||
   state.initiative[state.turnIndex]?.id!==request.casterId)return null;
 const caster=state.combatants.find(c=>c.id===request.casterId);
 if(!caster||caster.hp<=0||hasCondition(caster,"dead")||hasAntimagicSuppressionAt(state,caster))return null;
 const p=caster.casterProgressions?.find(p=>p.listId==="cleric"&&p.casting==="prepared"&&p.caster==="divine");
 const e=caster.preparedEntries?.find(e=>e.entryId===request.entryId);
 if(!p||p.maxUnlockedCircle<1||!Number.isSafeInteger(p.casterLevel)||p.casterLevel<1||
    !e||e.spent||e.spellId!=="hide-from-undead"||e.progressionId!=="cleric"||
    e.circle!==1||e.domainRestricted||e.viaAnyspell||e.preparedMetamagic)return null;
 const wisdom=effectiveAbilityScoreFast(caster,p.spellAbility)??0;
 const cl=Math.max(1,p.casterLevel-activeNegativeLevels(caster));
 if(wisdom<11||request.targets.length<1||request.targets.length>cl||
    new Set(request.targets.map(t=>t.id)).size!==request.targets.length)return null;
 for(const facts of request.targets){
   const t=state.combatants.find(c=>c.id===facts.id);
   if(!t||t.team!==caster.team||t.hp<=0||hasCondition(t,"dead")||
     (!facts.willingVerified&&t.id!==caster.id)||hasAntimagicSuppressionAt(state,t)||
     (t.id!==caster.id&&(combatDistanceFeet(state,caster,t)>caster.reachFeet||!hasCombatantLineOfEffect(state,caster,t))))return null;
 }
 return {castId:request.castId,casterId:caster.id,entryId:e.entryId,recipientIds:request.targets.map(t=>t.id),casterLevel:cl,
 saveDc:11+Math.floor((wisdom-10)/2),durationSeconds:600*cl};
}

/** Authority settles harmless RM/Vontade per recipient and one actual cast receipt.
 * Excluded recipients remain excluded; a failed whole cast installs nothing. */
export function settleHideWard(plan:HideWardPlan,nowSeconds:number,proof:{
 castId:string;entryId:string;paidOnce:boolean;completed:boolean;
 recipients:readonly {id:string;harmlessWillSatisfied:boolean;srSatisfied:boolean}[];
}):HideWard|null{
 if(!Number.isSafeInteger(nowSeconds)||nowSeconds<0||!proof.completed||!proof.paidOnce||
 proof.castId!==plan.castId||proof.entryId!==plan.entryId||
 proof.recipients.length!==plan.recipientIds.length||
 new Set(proof.recipients.map(p=>p.id)).size!==proof.recipients.length||
 proof.recipients.some(p=>!plan.recipientIds.includes(p.id)))return null;
 const recipientIds=proof.recipients.filter(p=>p.harmlessWillSatisfied&&p.srSatisfied).map(p=>p.id);
 if(!recipientIds.length)return null;
 return {plan:{...plan,recipientIds},endAtSeconds:nowSeconds+plan.durationSeconds,observerWill:{}};
}
type ObserverFacts={id:string;species:"not-undead"|"mindless-undead"|"intelligent-undead"|"unknown";hasIndependentReasonToSearch:boolean};
/** Doesn't bypass ordinary Fog, darkness or LoE. Unknown remains GM adjudication,
 * not an inferred mindless creature. NeedsWill is sealed & one per cast/observer. */
export function evaluateHideWard(ward:HideWard,observer:ObserverFacts,targetId:string,nowSeconds:number,targetSuppressedByAmf:boolean){
 if(nowSeconds>=ward.endAtSeconds||!ward.plan.recipientIds.includes(targetId)||targetSuppressedByAmf||observer.species==="not-undead")return "ordinary-perception" as const;
 if(observer.species==="unknown")return "manual" as const;
 if(observer.species==="mindless-undead")return "warded-unlocatable" as const;
 const saved=ward.observerWill[observer.id];
 if(saved==="pass")return "ordinary-perception" as const;
 if(saved==="fail")return observer.hasIndependentReasonToSearch?"warded-guess-only" as const:"warded-unlocatable" as const;
 return "needs-sealed-will" as const;
}
export function recordHideWardWill(ward:HideWard,observer:ObserverFacts,proof:{castId:string;observerId:string;result:"pass"|"fail";resolvedByHost:boolean},nowSeconds:number):HideWard|null{
 if(nowSeconds>=ward.endAtSeconds||observer.species!=="intelligent-undead"||!observer.id||
    !proof.resolvedByHost||proof.castId!==ward.plan.castId||proof.observerId!==observer.id)return null;
 const previous=ward.observerWill[observer.id];
 if(previous)return previous===proof.result?ward:null;
 return {...ward,observerWill:{...ward.observerWill,[observer.id]:proof.result}};
}
/** Break whole cast, not only attacking recipient. Attempt events (including miss)
 * come from host before resolution; no inferred break by damage alone. */
export function afterHideWardAttempt(ward:HideWard,actorId:string,trigger:WardTrigger):HideWard|null{
 return ward.plan.recipientIds.includes(actorId)&&wardGroupBreak("hide-from-undead",trigger)?null:ward;
}
