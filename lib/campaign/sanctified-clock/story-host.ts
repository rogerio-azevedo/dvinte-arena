import type {CampaignSaveV1} from "../types";
import {createRng,rollDie} from "@/lib/rules/dice";
import {recoverVitalsNonlethalHourly} from "@/lib/rules/conditions";
import {planSanctifiedClock,settleSanctifiedClock,type ClockMember,type SacrificeReceipt} from "./contract";
/** Same deterministic, authority-owned save-reducer RNG family as Story rest
 * and out-of-combat spells. Seed binds to original revision, game clock and
 * operation/receipt; no wall-clock, user-supplied roll or independent client RPC. */
function sacrificeSeed(save:CampaignSaveV1,receiptId:string){
 const token=JSON.stringify([save.campaignId,save.activeChapterId,save.journeyClock?.elapsedSeconds??0,save.revision,receiptId]);
 let h=0x811c9dc5;
 for(let i=0;i<token.length;i++){
   h^=token.charCodeAt(i);
   h=Math.imul(h,0x01000193)>>>0;
 }
 return ((h%899999)+100000)>>>0;
}
/** Story shared non-rest clock only. No alteration if no sacrifice expires.
 * The caller persists vitals, clock and ledger as one save under existing CAS.
 * Errors deny the entire advance before any mutation (manual adjudication).
 */
export function settleStoryJourneySacrifice(save:CampaignSaveV1,delta:number,timestamp:string,commandId:string,tickMemberIds?:readonly string[]){
 const members:ClockMember[]=save.party.flatMap(build=>{
   const vitals=save.partyVitals?.[build.id];
   return vitals?[{build,vitals}]:[];
 });
 const scope={scopeId:save.campaignId,revision:save.revision,elapsedSeconds:delta,commandId};
 const plan=planSanctifiedClock(scope,members);
 if(!plan.ok)throw new Error("Sacrifício de magia precisa de revisão do Mestre antes de avançar o relógio.");
 if(plan.due.length===0)return null;
 // Hidden sources/wards require a separate private host path. Don't create a
 // public Story ledger entry carrying GM-only metadata.
 for(const d of plan.due){
   const eff=save.partyVitals?.[d.targetId]?.activeEffects?.find(e=>e.id===d.effectId);
   if(!eff||eff.hiddenFromPlayers||eff.sourceHiddenFromPlayers||(eff.visibility!==undefined&&eff.visibility!=="public"))
     throw new Error("Sacrifício de magia precisa de revisão do Mestre antes de avançar o relógio.");
 }
 const receipts:SacrificeReceipt[]=plan.due.filter(d=>!d.casterDead).map(d=>({
   receiptId:d.receiptId,face:rollDie(createRng(sacrificeSeed(save,d.receiptId)),3) as 1|2|3,authority:"resolved-host-roll"
 }));
 const result=settleSanctifiedClock(scope,members,{currentRevision:save.revision,
   settledCommandIds:save.journeyResources?.settledKeys??[],receipts,timestamp,effectiveMaxHpSnapshot:false,tickMemberIds});
 if(!result||result==="already-settled")throw new Error("Sacrifício de magia precisa de revisão do Mestre antes de avançar o relógio.");
 const vitals={...result.vitals};
 // The normal Journey tick recovers one level per whole hour of nonlethal damage;
 // a split at spell expiration must not lose accumulated fractional hours.
 for(const m of members){
   if(tickMemberIds&&!tickMemberIds.includes(m.build.id))continue;
   vitals[m.build.id]=recoverVitalsNonlethalHourly(vitals[m.build.id],m.build.level,Math.floor(delta/3600),timestamp);
 }
 return {vitals,events:result.events.map(e=>{
   const due=plan.due.find(d=>d.receiptId===e.receiptId)!;
   const caster=members.find(m=>m.build.id===e.casterId)!;
   return {key:"sanctified:"+e.receiptId,atSeconds:(save.journeyClock?.elapsedSeconds??0)+due.dueAfterSeconds,
     summaryPt:`Sacrifício de Armadura Luminosa Maior: ${caster.build.name} sofre ${e.applied} de dano de FOR (1d3 = ${e.rolled}; FOR efetiva ${e.remainingStrength}).`};
 })};
}

/** Stop incomplete chronology hosts before any mutation or resource/clock debit.
 * Legacy/unknown source likewise requires GM review, not silent expiry. */
export function planStorySanctifiedExpiry(save:CampaignSaveV1,delta:number){
 if(delta<=0)return {ok:true as const,due:[]};
 const members:ClockMember[]=save.party.flatMap(build=>{
   const vitals=save.partyVitals?.[build.id];return vitals?[{build,vitals}]:[];
 });
 return planSanctifiedClock({scopeId:save.campaignId,revision:save.revision,elapsedSeconds:delta,commandId:"preflight-only"},members);
}
export const SANCTIFIED_CHRONOLOGY_ERROR="Armadura Luminosa Maior termina durante esta ação. A resolução do sacrifício de FOR neste fluxo requer revisão do Mestre; tempo e recursos preservados.";
export function requireNoUnsettledSanctifiedExpiry(save:CampaignSaveV1,delta:number){
 const plan=planStorySanctifiedExpiry(save,delta);
 if(!plan.ok||plan.due.length)throw new Error(SANCTIFIED_CHRONOLOGY_ERROR);
}
