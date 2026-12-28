/** Geometry-only restoration of a staged Mesa self Enlarge. No receipt is
 * minted here; caller must have verified source run and current paid slot. */
import {weaponAlignmentNegativeLevels} from "../../negative-levels";
import type {ActiveEffect,Combatant,CombatState,CombatAction} from "../../types";
import {hasAntimagicSuppressionAt,canOccupySpace3D} from "../../flight";
import {combatantElevationFeet,isCombatantAirborne} from "../../terrain";
import {naturalReachForTallSize,nextLargerSize} from "../p1a-rules";
import {ENLARGE_PERSON_EFFECT} from "./lifecycle";
import {effectiveAbilityScoreFast} from "../../ability-breakdown";
import {abilityModifier} from "../../character";

export const ENLARGE_SELF_D1="prep:cleric:1:dom:enlarge-person";
export function finiteCarryDuration(e:ActiveEffect):boolean{
  const cl=e.casterLevel;
  return typeof cl==="number"&&Number.isSafeInteger(cl)&&cl>0&&e.durationKind==="minutes"&&e.durationSeconds===cl*60&&e.durationRounds===cl*10&&
    typeof e.remainingSeconds==="number"&&Number.isSafeInteger(e.remainingSeconds)&&e.remainingSeconds>0&&e.remainingSeconds<=e.durationSeconds&&
    typeof e.remainingRounds==="number"&&e.remainingRounds===Math.ceil(e.remainingSeconds/6)&&!e.isPersistentSpell&&!e.metamagic;
}
export function validCarryStructure(e:ActiveEffect,actorId:string):boolean{
  const s=e.sizeGrowthSnapshot,r=e.enlargeSelfCarryReceipt;
  return e.effectSpecId===ENLARGE_PERSON_EFFECT&&e.sourceActorId===actorId&&e.dispellable===true&&e.school==="transmutation"&&
    finiteCarryDuration(e)&&!!s&&!!r&&r.entryId===ENLARGE_SELF_D1&&typeof r.castId==="string"&&r.castId.length>0&&
    typeof r.sourceRunId==="string"&&r.sourceRunId.length>0&&(s.previousSize==="small"||s.previousSize==="medium")&&s.newSize===nextLargerSize(s.previousSize)&&
    Number.isSafeInteger(s.previousReachFeet)&&s.previousReachFeet>0&&s.newReachFeet===Math.max(s.previousReachFeet,naturalReachForTallSize(s.newSize))&&
    (s.bonusHpGranted??0)===0&&Array.isArray(e.conditions)&&e.conditions.length===0;
}
/** Never use a previous map coordinate. The original base spawn is retained
 * even where larger volume cannot fit; the finite clock continues suppressed.
 * Invalid provenance remains inert and cannot self-reactivate. */
export function restoreEnlargeCarryAtNewEncounter(state:Pick<CombatState,"map"|"combatants">,actor:Combatant,verifiedEffectId?:string):"none"|"restored"|"suppressed"|"unverified"{
  const effects=actor.activeEffects?.filter(e=>e.effectSpecId===ENLARGE_PERSON_EFFECT)??[];
  if(!effects.length)return "none";
  let e=effects[0]!;
  const s=e.sizeGrowthSnapshot;
  const verified=effects.length===1&&e.id===verifiedEffectId&&validCarryStructure(e,actor.id)&&!!s&&
    actor.preparedEntries?.some(entry=>entry.entryId===ENLARGE_SELF_D1&&entry.spent&&entry.domainRestricted&&entry.spellId==="enlarge-person");
  if(!verified||!s){
    // Keep well-formed finite but unverified records inert so unrelated heroes
    // can enter. Invalid indefinite/corrupted durations cannot become wards.
    actor.activeEffects=actor.activeEffects?.flatMap(effect=>effect.effectSpecId!==ENLARGE_PERSON_EFFECT?[effect]:finiteCarryDuration(effect)?[{
      id:effect.id,effectSpecId:ENLARGE_PERSON_EFFECT,sourceActorId:actor.id,appliedRound:0,label:"Aumentar Pessoa (arbitragem)",
      conditions:[],durationKind:"minutes",durationSeconds:effect.durationSeconds,durationRounds:effect.durationRounds,
      remainingSeconds:effect.remainingSeconds,remainingRounds:effect.remainingRounds,casterLevel:effect.casterLevel,
      enlargePersonCarryBlocked:true,enlargePersonSuppressed:true,abilitySizeBonus:{},
    }]:[]);
    return "unverified";
  }
  // Use a canonical new record rather than accepting unrelated modifiers from
  // carried JSON. The private receipt and finite clock are the only provenance.
  e={id:e.id,effectSpecId:ENLARGE_PERSON_EFFECT,sourceActorId:actor.id,appliedRound:1,sourceLabel:"Magia",label:"Aumentar Pessoa",
    conditions:[],casterLevel:e.casterLevel,school:"transmutation",dispellable:true,
    durationKind:"minutes",durationRounds:e.durationRounds,durationSeconds:e.durationSeconds,remainingRounds:e.remainingRounds,remainingSeconds:e.remainingSeconds,
    enlargeSelfCarryReceipt:structuredClone(e.enlargeSelfCarryReceipt!),sizeGrowthSnapshot:s};
  actor.activeEffects=actor.activeEffects?.map(x=>x.effectSpecId===ENLARGE_PERSON_EFFECT?e:x);
  // Source geometry itself was verified, but current form/build can differ.
  s.previousPosition={...actor.position};
  e.enlargePersonSuppressed=true;e.abilitySizeBonus={};s.constrainedSpace=true;
  delete e.enlargePersonCarryBlocked;
  if(actor.size!==s.previousSize||actor.reachFeet!==s.previousReachFeet||actor.activeTransformation||actor.hp<=-10||actor.undead||actor.construct||!/^humanoid(?:\s*\(|\s*$)/i.test(actor.creatureType?.trim()??"")||
    actor.activeEffects?.some(x=>x!==e&&x.sizeGrowthSnapshot)||isCombatantAirborne(state.map,actor)||hasAntimagicSuppressionAt(state,actor)){
    // Changed shape cannot become eligible merely by waiting/moving.
    if(actor.size!==s.previousSize||actor.reachFeet!==s.previousReachFeet||actor.activeTransformation||actor.undead||actor.construct||!/^humanoid(?:\s*\(|\s*$)/i.test(actor.creatureType?.trim()??"")||actor.activeEffects?.some(x=>x!==e&&x.sizeGrowthSnapshot))e.enlargePersonCarryBlocked=true;
    return "suppressed";
  }
  const volume=canOccupySpace3D(state,{id:actor.id,size:s.newSize},actor.position,combatantElevationFeet(state.map,actor));
  if(!volume.ok||!volume.grounded||hasAntimagicSuppressionAt(state,{...actor,size:s.newSize}))return "suppressed";
  actor.size=s.newSize;actor.reachFeet=s.newReachFeet;e.enlargePersonSuppressed=false;s.constrainedSpace=false;e.abilitySizeBonus={str:2,dex:-2};
  return "restored";
}

/** A carried size effect changes the initial DEX/initiative only while active;
 * never modify stored initiativeBonus or reorder an ongoing encounter. */
export function enlargeCarryInitiativeStats(actor:Combatant):{bonus:number;dex:number}{
  if(!actor.activeEffects?.some(e=>e.enlargeSelfCarryReceipt&&e.effectSpecId===ENLARGE_PERSON_EFFECT&&!e.enlargePersonSuppressed&&!e.enlargePersonCarryBlocked&&!e.sizeGrowthSnapshot?.constrainedSpace))return {bonus:actor.initiativeBonus-weaponAlignmentNegativeLevels(actor),dex:actor.abilities.dex};
  const current=effectiveAbilityScoreFast(actor,"dex")??actor.abilities.dex;
  const without=effectiveAbilityScoreFast({...actor,activeEffects:actor.activeEffects.filter(e=>e.effectSpecId!==ENLARGE_PERSON_EFFECT)},"dex")??actor.abilities.dex;
  return {bonus:actor.initiativeBonus+abilityModifier(current)-abilityModifier(without)-weaponAlignmentNegativeLevels(actor),dex:actor.abilities.dex+current-without};
}

/** Conservative private-pilot boundary. Ground walking has step settlement;
 * flight/vertical transitions do not yet have a safe resize continuation.
 * Restrict only an affected body, or a moving AMF emitter with staged growth
 * present. Unrelated actors and all encounters without this receipt are intact. */
export function requiresEnlargeCompoundArbitration(state:Pick<CombatState,"combatants">,actor:Combatant,action:Pick<CombatAction,"type"|"flightPath">):boolean{
  if(!["fly","climb","hop-up","jump-down","long-jump"].includes(action.type)&&!(action.type==="five-foot-step"&&action.flightPath?.length))return false;
  const live=(c:Combatant)=>c.activeEffects?.some(e=>e.effectSpecId===ENLARGE_PERSON_EFFECT&&Boolean(e.enlargeSelfCarryReceipt)&&finiteCarryDuration(e)&&!e.enlargePersonCarryBlocked)??false;
  return live(actor)||(actor.activeEffects?.some(e=>(e.antimagicFieldRadiusFeet??0)>0)&&state.combatants.some(live))===true;
}
