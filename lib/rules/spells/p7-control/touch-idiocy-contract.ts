import type {CombatState,Combatant} from "../../types";
import {effectiveAbilityScoreFast} from "../../ability-breakdown";
import {canAct,hasCondition} from "../../conditions";
import {hasBlockingPendingRolls,hasPendingCombatResolution} from "../../interactive-rolls/core";
import {hasAntimagicSuppressionAt} from "../../flight";
import {combatDistanceFeet,hasCombatantLineOfEffect} from "../../terrain";
import {hasSpellImmunityAgainst} from "../p1a-rules";
import {activeNegativeLevels} from "../p1b-rules";
import {isImmuneToMindAffecting} from "../p2-rules";

export interface IdiocyCast {
 readonly castActionId:string;readonly occurrenceId:string;readonly casterId:string;readonly targetId:string;
 readonly cl:number;readonly slotCircle:2|3;readonly nativeCircle:2;readonly extended:boolean;
 readonly needsSr:boolean;readonly immuneAtCast:boolean;readonly castRound:number;
 readonly sourceHiddenFromTarget:boolean;
}
type Stage="touch"|"sr"|"penalty"|"settled";
export interface IdiocyContinuation {
 readonly version:"touch-idiocy-v1";readonly cast:IdiocyCast;readonly stage:Stage;readonly resolvedRollIds:readonly string[];
}
export interface IdiocyOccurrence {
 readonly id:string;readonly sourceActorId:string;readonly targetId:string;readonly preparedEntryId:string;
 readonly magnitude:number;readonly casterLevel:number;readonly nativeCircle:2;readonly slotCircle:2|3;
 readonly castRound:number;readonly durationSeconds:number;readonly remainingSeconds:number;
 readonly sourceHiddenFromTarget:boolean;readonly dispellable:true;
}
/** Trusted authority only. This is sealed, neither legal action, public
 * readiness, nor source of consent. Restrictive initial pilot C2/C3 Mago. */
export function prepareIdiocyContinuation(state:CombatState,request:{
 casterId:string;targetId:string;castActionId:string;occurrenceId:string;
 sourceAndActionVerifiedByHost:boolean;targetPerceivedByHost:boolean;targetPcConsentOrGmVerified:boolean;
 sourceHiddenFromTarget:boolean;paidOccurrence?:boolean;
}):IdiocyContinuation|null{
 if(!request.sourceAndActionVerifiedByHost||!request.targetPerceivedByHost||!request.castActionId||
  state.status!=="active"||state.endPolicy!=="manual-gm"||!state.interactiveRolls?.enabled||
  hasPendingCombatResolution(state)||hasBlockingPendingRolls(state)||state.initiative[state.turnIndex]?.id!==request.casterId)return null;
 const caster=state.combatants.find(c=>c.id===request.casterId),target=state.combatants.find(c=>c.id===request.targetId);
 if(!caster||!target||target.id===caster.id||target.team===caster.team||!canAct(caster)||(!request.paidOccurrence&&caster.usedStandard)||
  target.hp<=0||hasCondition(target,"dead")||
  (target.ownerId&&!request.targetPcConsentOrGmVerified)||
  hasAntimagicSuppressionAt(state,caster)||hasAntimagicSuppressionAt(state,target)||
  combatDistanceFeet(state,caster,target)>caster.reachFeet||!hasCombatantLineOfEffect(state,caster,target)||
  (caster.arcaneSpellFailurePercent??0)>0)return null;
 const p=caster.casterProgressions?.find(p=>p.listId==="wizard"&&p.caster==="arcane"&&p.casting==="prepared");
 const e=caster.preparedEntries?.find(e=>e.entryId===request.occurrenceId);
 if(!p||!e||e.spent!==Boolean(request.paidOccurrence)||e.spellId!=="touch-of-idiocy"||e.progressionId!=="wizard"||e.domainRestricted||e.viaAnyspell||
   p.maxUnlockedCircle<e.circle||!Number.isSafeInteger(p.casterLevel)||p.casterLevel<1||
   (effectiveAbilityScoreFast(caster,p.spellAbility)??0)<12)return null;
 const extended=e.preparedMetamagic?.featId==="extend-spell"&&e.preparedMetamagic.nativeCircle===2&&e.preparedMetamagic.spellId===e.spellId;
 if(e.preparedMetamagic?!extended||e.circle!==3:e.circle!==2)return null;
 const cl=Math.max(1,p.casterLevel-activeNegativeLevels(caster));
 const duration=cl*600*(extended?2:1);
 if(!Number.isSafeInteger(duration))return null;
 return {version:"touch-idiocy-v1",stage:"touch",resolvedRollIds:[],cast:{
   castActionId:request.castActionId,occurrenceId:e.entryId,casterId:caster.id,targetId:target.id,cl,nativeCircle:2,
   slotCircle:extended?3:2,extended:Boolean(extended),needsSr:(target.spellResistance??0)>0,
   immuneAtCast:Boolean(isImmuneToMindAffecting(target)||hasSpellImmunityAgainst(target,"touch-of-idiocy")||target.undead||target.construct||target.hasNoConScore),
   castRound:state.round,sourceHiddenFromTarget:request.sourceHiddenFromTarget,
 }};
}
type Proof={castActionId:string;rollId:string;sourceVerified:boolean}&(
 {kind:"touch";passed:boolean;attackKind:"melee-touch";damageApplied:0;criticalApplied:false}|{kind:"sr";passed:boolean}|{kind:"penalty";face:number});
/** No RNG or effect mutation. One successful melee touch (no damage or crit),
 * RM if needed, then one d6 shared across INT/WIS/CHA; no saving throw.
 * Host must validate pending stage, actual current slot debit, geometry, immunity,
 * CAS and roll identity before submitting proof. */
export function advanceIdiocyContinuation(c:IdiocyContinuation,proof:Proof){
 if(c.version!=="touch-idiocy-v1"||c.stage==="settled"||proof.kind!==c.stage||!proof.sourceVerified||
   proof.castActionId!==c.cast.castActionId||!proof.rollId||c.resolvedRollIds.includes(proof.rollId))return null;
 const next=(stage:Stage):IdiocyContinuation=>({...structuredClone(c),stage,resolvedRollIds:[...c.resolvedRollIds,proof.rollId]});
 if(proof.kind==="touch"){
   if(proof.attackKind!=="melee-touch"||proof.damageApplied!==0||proof.criticalApplied)return null;
   if(!proof.passed)return {continuation:next("settled"),outcome:"miss" as const};
   if(c.cast.immuneAtCast)return {continuation:next("settled"),outcome:"immune" as const};
   return {continuation:next(c.cast.needsSr?"sr":"penalty")};
 }
 if(proof.kind==="sr")return proof.passed?{continuation:next("penalty")}:{continuation:next("settled"),outcome:"resisted" as const};
 if(proof.kind!=="penalty"||!Number.isInteger(proof.face)||proof.face<1||proof.face>6)return null;
 const cast=c.cast,durationSeconds=cast.cl*600*(cast.extended?2:1);
 const occurrence:IdiocyOccurrence={id:cast.castActionId,sourceActorId:cast.casterId,targetId:cast.targetId,preparedEntryId:cast.occurrenceId,
   magnitude:proof.face,casterLevel:cast.cl,nativeCircle:2,slotCircle:cast.slotCircle,castRound:cast.castRound,
   durationSeconds,remainingSeconds:durationSeconds,sourceHiddenFromTarget:cast.sourceHiddenFromTarget,dispellable:true};
 return {continuation:next("settled"),outcome:"affected" as const,occurrence};
}
export function appendIdiocyOccurrence(ledger:readonly IdiocyOccurrence[],occ:IdiocyOccurrence,settledCastIds:readonly string[]=[]):readonly IdiocyOccurrence[]|null{
 const old=ledger.find(e=>e.id===occ.id);
 if(old)return JSON.stringify(old)===JSON.stringify(occ)?ledger:null;
 if(settledCastIds.includes(occ.id))return null;
 return [...ledger,structuredClone(occ)];
}
/** Host supplies each occurrence's legitimately elapsed seconds, derived from its
 * own caster-initiative/detached game clock. Never wall time or target turn. */
export function advanceIdiocyOccurrenceClock(ledger:readonly IdiocyOccurrence[],elapsedById:Readonly<Record<string,number>>){
 if(Object.entries(elapsedById).some(([id,seconds])=>!ledger.some(e=>e.id===id)||!Number.isSafeInteger(seconds)||seconds<0))return null;
 return ledger.flatMap(e=>{const remainingSeconds=Math.max(0,e.remainingSeconds-(elapsedById[e.id]??0));return remainingSeconds?[{...e,remainingSeconds}]:[];});
}
/** Host verified targeted dispel, eligible penalty recovery, or natural expiry.
 * Doesn't delete other independent occurrences or any damage/drain. */
export function removeIdiocyOccurrence(ledger:readonly IdiocyOccurrence[],id:string,verified:boolean){
 return verified?ledger.filter(e=>e.id!==id):null;
}
/** Canonical other modifiers+loss calculation before this independent ledger.
 * Same-spell penalties do not stack (only greatest active magnitude); preserve
 * zero from real damage/drain and never raise a score. AMF suspends without
 * changing remaining seconds or provenance. No legacy ActiveEffect fallback. */
export function evaluateIdiocyMentalScores(target:Combatant,ledger:readonly IdiocyOccurrence[],suppressedByAmf:boolean){
 if(target.activeEffects?.some(e=>e.effectSpecId==="spell:touch-of-idiocy"))return null;
 const active=ledger.filter(e=>e.targetId===target.id&&e.remainingSeconds>0);
 if(active.some(e=>!Number.isInteger(e.magnitude)||e.magnitude<1||e.magnitude>6))return null;
 const winner=suppressedByAmf?undefined:[...active].sort((a,b)=>b.magnitude-a.magnitude||a.id.localeCompare(b.id))[0];
 const magnitude=winner?.magnitude??0;
 const scores=Object.fromEntries((["int","wis","cha"] as const).map(ab=>{
   const before=effectiveAbilityScoreFast(target,ab)??0;
   const value=before<=0?before:Math.max(1,before-magnitude);
   return [ab,{before,value,applied:before-value}];
 })) as Record<"int"|"wis"|"cha",{before:number;value:number;applied:number}>;
 return {scores,winnerId:winner?.id,suppressedIds:active.filter(e=>e.id!==winner?.id).map(e=>e.id),magnitude};
}
/** Caller provides native/effective spell circle, not its occupied slot circle.
 * Use for proposal and authoritatively before slot debit, never erase a spell. */
export function idiocyAllowsSpellCircle(score:number,requiredSpellCircle:number):boolean{
 return Number.isSafeInteger(score)&&Number.isSafeInteger(requiredSpellCircle)&&requiredSpellCircle>=0&&requiredSpellCircle<=9&&score>=10+requiredSpellCircle;
}
