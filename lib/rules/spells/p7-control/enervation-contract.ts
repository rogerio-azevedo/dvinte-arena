import type {CombatState,Combatant} from "../../types";
import {effectiveAbilityScoreFast} from "../../ability-breakdown";
import {canAct,hasCondition} from "../../conditions";
import {hasBlockingPendingRolls,hasPendingCombatResolution} from "../../interactive-rolls/core";
import {combatDistanceFeet,hasCombatantLineOfEffect} from "../../terrain";
import {hasAntimagicSuppressionAt} from "../../flight";
import {activeNegativeLevels} from "../p1b-rules";
import {evaluateP7TargetImmunity} from "./immunities-and-consent";
import {P7_CONTROL_SPECS} from "./specs";

interface Cast {
 readonly castActionId:string;readonly casterId:string;readonly targetId:string;readonly entryId:string;
 readonly cl:number;readonly nativeCircle:4;readonly slotCircle:4;readonly needsSr:boolean;
 readonly kind:"living"|"undead"|"immune";readonly hitDiceCount?:number;readonly castRound:number;readonly sourceHiddenFromTarget:boolean;
}
type Stage="ray"|"sr"|"amount"|"settled";
export interface EnervationContinuation {readonly version:"enervation-v1";readonly cast:Cast;readonly stage:Stage;readonly critConfirmed:boolean;readonly resolvedRollIds:readonly string[]}
export interface TemporaryNegativeLevel {
 readonly id:string;readonly castActionId:string;readonly sourceActorId:string;readonly targetId:string;
 readonly casterLevel:number;readonly remainingSeconds:number;readonly durationSeconds:number;
 readonly permanentDrain:false;readonly dispellable:false;readonly sourceHiddenFromTarget:boolean;
}
export function prepareEnervation(state:CombatState,request:{
 casterId:string;targetId:string;entryId:string;castActionId:string;sourceActionVerified:boolean;
 targetPerceived:boolean;sourceHiddenFromTarget:boolean;paidOccurrence?:boolean;
}):EnervationContinuation|null{
 if(!request.castActionId||!request.sourceActionVerified||!request.targetPerceived||state.status!=="active"||
   state.endPolicy!=="manual-gm"||!state.interactiveRolls?.enabled||
   hasPendingCombatResolution(state)||hasBlockingPendingRolls(state)||state.initiative[state.turnIndex]?.id!==request.casterId)return null;
 const caster=state.combatants.find(c=>c.id===request.casterId),target=state.combatants.find(c=>c.id===request.targetId);
 if(!caster||!target||caster.id===target.id||!canAct(caster)||(!request.paidOccurrence&&caster.usedStandard)||
   hasCondition(target,"dead")||target.hp<=0||hasAntimagicSuppressionAt(state,caster)||(caster.arcaneSpellFailurePercent??0)>0)return null;
 const p=caster.casterProgressions?.find(p=>p.listId==="wizard"&&p.caster==="arcane"&&p.casting==="prepared");
 const e=caster.preparedEntries?.find(e=>e.entryId===request.entryId);
 if(!p||p.maxUnlockedCircle<4||!Number.isSafeInteger(p.casterLevel)||p.casterLevel<1||
   !e||Boolean(e.spent)!==Boolean(request.paidOccurrence)||e.spellId!=="enervation"||e.progressionId!=="wizard"||e.circle!==4||
   e.domainRestricted||e.viaAnyspell||e.preparedMetamagic||(effectiveAbilityScoreFast(caster,p.spellAbility)??0)<14)return null;
 const cl=Math.max(1,p.casterLevel-activeNegativeLevels(caster));
 if(combatDistanceFeet(state,caster,target)>25+5*Math.floor(cl/2)||!hasCombatantLineOfEffect(state,caster,target))return null;
 const immunity=evaluateP7TargetImmunity({state,actor:caster,target,spec:P7_CONTROL_SPECS.enervation});
 const undead=Boolean(target.undead||/\bundead\b/i.test(target.creatureType??""));
 const kind=immunity.immune?"immune":undead?"undead":"living";
 // Exact real HD is mandatory for a living target. Never infer from HP or CR.
 if(kind==="living"&&(!Number.isFinite(target.hitDiceCount)||(target.hitDiceCount??0)<=0))return null;
 return {version:"enervation-v1",stage:"ray",critConfirmed:false,resolvedRollIds:[],cast:{
   castActionId:request.castActionId,casterId:caster.id,targetId:target.id,entryId:e.entryId,cl,nativeCircle:4,slotCircle:4,
   needsSr:(target.spellResistance??0)>0,kind,hitDiceCount:target.hitDiceCount,castRound:state.round,sourceHiddenFromTarget:request.sourceHiddenFromTarget}};
}
type Proof={castActionId:string;rollId:string;verifiedByHost:boolean}&(
 {kind:"ray";passed:boolean;attackKind:"ranged-touch";hpDamage:0;critConfirmed:boolean}|
 {kind:"sr";passed:boolean}|{kind:"amount";face:number});
/** Sealed host continuation. No HP damage, no save, only confirmed ray crit
 * doubles negative levels, not the undead special benefit. No RNG or debit. */
export function advanceEnervation(c:EnervationContinuation,proof:Proof){
 if(c.version!=="enervation-v1"||c.stage==="settled"||proof.kind!==c.stage||!proof.verifiedByHost||
   proof.castActionId!==c.cast.castActionId||!proof.rollId||c.resolvedRollIds.includes(proof.rollId))return null;
 const next=(stage:Stage,crit=c.critConfirmed):EnervationContinuation=>({...structuredClone(c),stage,critConfirmed:crit,resolvedRollIds:[...c.resolvedRollIds,proof.rollId]});
 if(proof.kind==="ray"){
   if(proof.attackKind!=="ranged-touch"||proof.hpDamage!==0||!proof.passed&&proof.critConfirmed)return null;
   if(!proof.passed)return {continuation:next("settled"),outcome:"miss" as const};
   if(c.cast.kind==="immune")return {continuation:next("settled"),outcome:"immune" as const};
   return {continuation:next(c.cast.needsSr?"sr":"amount",proof.critConfirmed)};
 }
 if(proof.kind==="sr")return proof.passed?{continuation:next("amount")}:{continuation:next("settled"),outcome:"resisted" as const};
 if(proof.kind!=="amount"||!Number.isInteger(proof.face)||proof.face<1||proof.face>4)return null;
 if(c.cast.kind==="undead")return {continuation:next("settled"),outcome:"undead-temp-hp" as const,tempHp:{sourceId:c.cast.castActionId,amount:proof.face*5,durationSeconds:3600}};
 if(c.cast.kind!=="living")return null;
 const durationSeconds=Math.min(15,c.cast.cl)*3600,count=proof.face*(c.critConfirmed?2:1);
 const levels:TemporaryNegativeLevel[]=Array.from({length:count},(_,i)=>({
   id:JSON.stringify([c.cast.castActionId,i+1]),castActionId:c.cast.castActionId,sourceActorId:c.cast.casterId,targetId:c.cast.targetId,
   casterLevel:c.cast.cl,remainingSeconds:durationSeconds,durationSeconds,permanentDrain:false,dispellable:false,sourceHiddenFromTarget:c.cast.sourceHiddenFromTarget}));
 return {continuation:next("settled"),outcome:"negative-levels" as const,levels};
}
export function appendEnervationLevels(ledger:readonly TemporaryNegativeLevel[],newLevels:readonly TemporaryNegativeLevel[],settledCastIds:readonly string[]){
 if(!newLevels.length||new Set(newLevels.map(e=>e.id)).size!==newLevels.length||new Set(newLevels.map(e=>e.castActionId)).size!==1)return null;
 const castId=newLevels[0].castActionId;
 if(settledCastIds.includes(castId)){
   const prior=ledger.filter(e=>e.castActionId===castId);
   return JSON.stringify(prior)===JSON.stringify(newLevels)?ledger:null;
 }
 if(ledger.some(e=>newLevels.some(n=>n.id===e.id)))return null;
 return [...ledger,...structuredClone(newLevels)];
}
/** Per-occurrence authoritative clock (detached game time / actual encounter
 * anchor, not wall clock). No 24h save and never produces permanent drain. */
export function advanceEnervationClock(ledger:readonly TemporaryNegativeLevel[],elapsedById:Readonly<Record<string,number>>){
 if(Object.entries(elapsedById).some(([id,s])=>!ledger.some(e=>e.id===id)||!Number.isSafeInteger(s)||s<0))return null;
 return ledger.flatMap(e=>{const remainingSeconds=Math.max(0,e.remainingSeconds-(elapsedById[e.id]??0));return remainingSeconds?[{...e,remainingSeconds}]:[];});
}
export function removeEnervationLevels(ledger:readonly TemporaryNegativeLevel[],ids:readonly string[],restorationVerified:boolean){
 if(!restorationVerified||ids.some(id=>!ledger.some(e=>e.id===id)))return null;
 return ledger.filter(e=>!ids.includes(e.id));
}
/** Existing scalar contains all sources in live engine. Host must split external
 * negative levels from this ledger to avoid counting twice. Death cannot be
 * decided without reliable HD. No change of character or permanent levels. */
export function summarizeEnervationLevels(target:Pick<Combatant,"id"|"hitDiceCount">,ledger:readonly TemporaryNegativeLevel[],verifiedOtherLevels:number){
 if(!Number.isSafeInteger(verifiedOtherLevels)||verifiedOtherLevels<0||!Number.isFinite(target.hitDiceCount)||(target.hitDiceCount??0)<=0)return null;
 const enervationCount=ledger.filter(e=>e.targetId===target.id&&e.remainingSeconds>0).length;
 const total=enervationCount+verifiedOtherLevels;
 return {enervationCount,total,attackPenalty:-total,savePenalty:-total,skillPenalty:-total,abilityCheckPenalty:-total,effectiveLevelDelta:-total,hpDelta:-5*total,
   dies:total>=target.hitDiceCount!,permanentDrain:false,requiresFortitudeOnExpiry:false};
}
export interface SlotCandidate {
 readonly id:string;readonly progressionId:string;readonly circle:number;
 readonly kind:"prepared"|"spontaneous";readonly count:number;
}
export interface NegativeLevelSlotLoss {
 readonly levelId:string;readonly candidateId:string;readonly progressionId:string;readonly circle:number;
 readonly kind:"prepared"|"spontaneous";readonly epoch:number;
}
/** Highest CURRENTLY available casting circle, across actual progressions.
 * The canonical host supplies counts after prior ordinary spends. Ledger losses
 * in this rest epoch are deducted, not an erase of a grimoire entry. */
export function chooseNegativeLevelSlot(candidates:readonly SlotCandidate[],losses:readonly NegativeLevelSlotLoss[],levelId:string,epoch:number,requestedId?:string){
 if(!levelId||!Number.isSafeInteger(epoch)||epoch<1||losses.some(l=>l.levelId===levelId&&l.epoch===epoch)||
   new Set(candidates.map(c=>c.id)).size!==candidates.length||candidates.some(c=>!c.id||!c.progressionId||!Number.isInteger(c.circle)||c.circle<0||c.circle>9||
   !Number.isSafeInteger(c.count)||c.count<0||c.kind==="prepared"&&c.count>1))return null;
 const available=candidates.filter(c=>c.count>losses.filter(l=>l.epoch===epoch&&l.candidateId===c.id).length);
 if(!available.length)return {kind:"none-available" as const};
 const circle=Math.max(...available.map(c=>c.circle)),eligible=available.filter(c=>c.circle===circle);
 if(!requestedId&&eligible.length>1)return {kind:"owner-choice" as const,ids:eligible.map(c=>c.id),circle};
 const selected=requestedId?eligible.find(c=>c.id===requestedId):eligible[0];
 if(!selected)return null;
 return {kind:"loss" as const,loss:{levelId,candidateId:selected.id,progressionId:selected.progressionId,circle:selected.circle,kind:selected.kind,epoch} satisfies NegativeLevelSlotLoss};
}
/** The daily debit remains even if the negative level expires; next legitimate
 * preparation/regain must separately reduce capacity by active negative levels.
 * No permanent slot reduction, no automatic refund, no mana restoration. */
export function nextPreparationSlotReductions(activeNegativeLevelCount:number){
 return Number.isSafeInteger(activeNegativeLevelCount)&&activeNegativeLevelCount>=0?activeNegativeLevelCount:null;
}
