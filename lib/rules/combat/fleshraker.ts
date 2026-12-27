/**
 * Fleshraker — Monster Manual III pp.40–41, primary page photographs
 * supplied by the GM on 27/12. Do not infer this rule for other dinosaurs.
 * First slice: bite/tail exclusion and charged rake. The opposed
 * trip→grapple→pin chain remains explicit manual adjudication until its
 * serializable continuation is wired; never substitute generic Pounce.
 */
import type {AttackProfile,Combatant,CombatState,FullAttackSequenceStep} from "@/lib/rules/types";
import {canTripTarget} from "./maneuvers";
import {sizeDifference} from "../character";
export const FLESHRAKER_MM3_CATALOG_REVISION="checks-v3.1-fleshraker-mm3";
export const FLESHRAKER_POUNCE_ID="fleshraker-leaping-pounce";
export const FLESHRAKER_RAKE_ID="fleshraker-rake";
export function isFleshrakerMm3Actor(state:CombatState,actor:Combatant):boolean{
 return state.catalogRevision===FLESHRAKER_MM3_CATALOG_REVISION&&
  (actor.activeTransformation?.formId==="fleshraker"||
    !actor.activeTransformation&&(actor.templateId==="fleshraker"||actor.companionMeta?.speciesId==="fleshraker"))&&
  actor.attacks.some(a=>a.id==="claw-left")&&actor.attacks.some(a=>a.id==="claw-right");
}
function opposite(id:string):string|undefined{return id==="bite"?"tail":id==="tail"?"bite":undefined;}
function tag(round:number){return "fleshraker-secondary-attempt:r"+round;}
/** Canonical log journal covers manual, total, reaction, retarget and reload.
 * It is projected by existing actor/target redaction; no hidden ID map is
 * embedded in a public combatant. An attempted attack counts even on miss. */
export function canUseFleshrakerSecondary(state:CombatState,actor:Combatant,attackId:string,targetId:string,planned:readonly Pick<FullAttackSequenceStep,"attackId"|"targetId">[]=[]):boolean{
 if(!isFleshrakerMm3Actor(state,actor))return true;
 const other=opposite(attackId);if(!other)return true;
 return !planned.some(s=>s.targetId===targetId&&s.attackId===other)&&
  !state.log.some(e=>e.tag===tag(state.round)&&e.actorId===actor.id&&e.targetId===targetId&&e.attackId===other);
}
/** Record only when canonical attack reaches actual d20 resolution. */
export function recordFleshrakerSecondaryAttempt(state:CombatState,actor:Combatant,attack:AttackProfile,target:Combatant):void{
 if(!isFleshrakerMm3Actor(state,actor)||!opposite(attack.id))return;
 state.log.push({type:"monster-ability",tag:tag(state.round),actorId:actor.id,targetId:target.id,attackId:attack.id,
  sourceAbilityId:"fleshraker-secondary-exclusion",message:actor.name+" usa "+attack.name+" contra "+target.name+" (mordida e cauda são alternativas neste alvo nesta rodada)."});
}
/** For a canonical focused sequence, preserve both claws and choose either
 * bite OR tail; explicit split targets may use each secondary once. */
export function selectFleshrakerSteps(state:CombatState,actor:Combatant,steps:readonly FullAttackSequenceStep[],preferred:"bite"|"tail"="tail"):FullAttackSequenceStep[]{
 if(!isFleshrakerMm3Actor(state,actor))return [...steps];
 const rejected=opposite(preferred);
 const enriched:FullAttackSequenceStep[]=[];
 for(const s of steps){
  if(!canUseFleshrakerSecondary(state,actor,s.attackId,s.targetId,enriched))continue;
  if(s.attackId===rejected&&steps.some(o=>o.attackId===preferred&&o.targetId===s.targetId&&canUseFleshrakerSecondary(state,actor,o.attackId,o.targetId)))continue;
  enriched.push(s);
 }
 return enriched;
}
export function hasFleshrakerLeapingPounce(state:CombatState,actor:Combatant):boolean{
 return isFleshrakerMm3Actor(state,actor)&&Boolean(actor.abilitiesSpec?.some(s=>s.id===FLESHRAKER_POUNCE_ID&&s.effect.kind==="leaping-pounce"));
}
/** Printed MM III rake is +2 / 1d6+2 at BAB3, STR17, Medium.
 * Anchor the printed numbers: delta BAB/FOR/size through canonical attack
 * path (-4 vs base +6; +1 adjustment to half-STR floor, not a new feat).
 * Rake is transient, not a slot or ordinary attack, and has no poison.
 */
export function fleshrakerChargeRake(state:CombatState,actor:Combatant):AttackProfile|null{
 if(!hasFleshrakerLeapingPounce(state,actor))return null;
 const claw=actor.attacks.find(a=>a.id==="claw-left"&&a.kind==="natural");if(!claw)return null;
 return {id:FLESHRAKER_RAKE_ID,name:"Rasgar (Bote Saltador)",kind:"natural",damage:"1d6",damageType:"slashing",critRange:20,critMultiplier:2,rangeIncrement:0,
  reachFeet:claw.reachFeet,attackBonus:-4,damageBonus:1,naturalRole:"secondary",strMultiplier:0.5,unarmed:true};
}
/** Trigger only from the real charge target, hit AND positive HP damage.
 * No extra RNG/hold/force movement here. A downstream P3 continuation must
 * consume this exact witness and settle free trip then grapple/pin. */
export function hasFleshrakerPostChargeTripWitness(state:CombatState,actor:Combatant,target:Combatant,logStart:number):boolean{
 if(!hasFleshrakerLeapingPounce(state,actor)||sizeDifference(target.size,actor.size)>0||!canTripTarget(actor,target))return false;
 const logs=state.log.slice(logStart).filter(e=>e.actorId===actor.id&&e.targetId===target.id);
 return logs.some(e=>e.type==="hit")&&logs.some(e=>e.type==="damage"&&(e.dealt??0)>0);
}
