import {parseLegacyComposedId} from "@/lib/data/compendium/aliases";
import type {AttackProfile,CharacterBuild,Combatant,CombatState} from "../types";
import {exactPrimaryWeaponInstance} from "./weapon-v2-runtime";
import {getCombatantEquipmentProfile,getWildShapeEquipmentState} from "../wild-shape-equipment";
import {hasAntimagicSuppressionAt} from "../flight";
import {applyActiveEffect,hasCondition,isImmuneToCriticalHits} from "../conditions";
import {applyCombatantAbilityDamage,combatantHasNoConScore} from "../ability-damage";
import {isSonicDamageBlockedBySilence} from "../spells/p2-rules";

const PROJECTILE = new Set(["longbow","longbow-composite","shortbow","shortbow-composite","light-crossbow","crossbow-hand","crossbow-heavy","crossbow-repeating-light","crossbow-repeating-heavy","sling"]);
const THROWN = new Set(["dart","javelin","bolas"]);
const increments = (baseId:string) => PROJECTILE.has(baseId)?10:THROWN.has(baseId)?5:0;
const IDS=["ability-weap-distance","ability-weap-wounding","ability-weap-thundering"] as const;
type PropertyId=typeof IDS[number];
export type EquipmentWeaponV7Certificate={
  version:"equipped-weapon-v7-riders";instanceId:string;attackProfileId:string;
  enhancement:number;baseId:string;kind:"melee"|"ranged";baseRangeIncrement:number;
  critMultiplier:number;propertyIds:PropertyId[];
};
function properties(ids:string[],kind:string,baseId:string){
  return IDS.filter(id=>ids.filter(value=>value===id).length===1 &&
    (id==="ability-weap-distance"?kind==="ranged"&&increments(baseId)>0:id==="ability-weap-wounding"?kind==="melee":kind==="melee"||kind==="ranged"&&increments(baseId)>0));
}
function sameIds(a:readonly string[],b:readonly string[]){
  return a.length===b.length&&[...a].sort().every((id,i)=>id===[...b].sort()[i]);
}
export function buildWeaponV7Certificate(build:Pick<CharacterBuild,"weaponId"|"inventoryInstances">,itemId:string,kind:AttackProfile["kind"]):EquipmentWeaponV7Certificate|undefined{
  const inst=exactPrimaryWeaponInstance(build,itemId);
  const p=inst?.composition,s=inst?.resolved?.weaponStats;
  const parsed=inst&&parseLegacyComposedId(inst.itemId);
  if(!inst||!p||!s||!parsed||s.kind!==kind||!Number.isInteger(p.enhancement)||p.enhancement<1||p.enhancement>5||
    parsed.baseId!==p.baseId||parsed.enhancement!==p.enhancement||!sameIds(parsed.specialAbilityIds,p.specialAbilityIds??[]))return;
  const propertyIds=properties(p.specialAbilityIds??[],kind,p.baseId);
  if(!propertyIds.length)return;
  return {version:"equipped-weapon-v7-riders",instanceId:inst.instanceId,attackProfileId:itemId,enhancement:p.enhancement,
    baseId:p.baseId,kind:s.kind,baseRangeIncrement:s.rangeIncrement,critMultiplier:s.critMultiplier,propertyIds};
}
export function validWeaponV7Certificate(actor:Combatant,attack:AttackProfile):EquipmentWeaponV7Certificate|undefined{
  const cert=attack.equipmentWeaponV7;
  if(!cert||cert.version!=="equipped-weapon-v7-riders"||actor.weaponItemId!==attack.id||cert.attackProfileId!==attack.id||
    actor.meldedEquipment||attack.unarmed||cert.kind!==attack.kind||cert.baseRangeIncrement!==attack.rangeIncrement||
    cert.critMultiplier!==attack.critMultiplier||!Array.isArray(cert.propertyIds)||!Number.isInteger(cert.enhancement)||cert.enhancement<1||cert.enhancement>5)return;
  const bound=getCombatantEquipmentProfile(actor)?.items.filter(i=>i.slot==="weapon");
  if(bound?.length!==1||bound[0]?.itemId!==attack.id||bound[0].instanceId!==cert.instanceId)return;
  const proof=bound[0].weaponV7Evidence;
  if(!proof||proof.enhancement!==cert.enhancement||proof.baseId!==cert.baseId||proof.kind!==cert.kind||
    proof.rangeIncrement!==cert.baseRangeIncrement||proof.critMultiplier!==cert.critMultiplier||!Array.isArray(proof.propertyIds))return;
  const parsed=parseLegacyComposedId(proof.canonicalItemId);
  if(!parsed||parsed.baseId!==cert.baseId||parsed.enhancement!==cert.enhancement||!sameIds(parsed.specialAbilityIds,proof.propertyIds)||
    !sameIds(properties(proof.propertyIds,cert.kind,cert.baseId),cert.propertyIds))return;
  const mask=getWildShapeEquipmentState(actor);
  if(mask&&(mask.items.find(i=>i.slot==="weapon"&&i.instanceId===cert.instanceId)?.status!=="compatible"||
    (mask.polymorphCaveTrollFit&&mask.polymorphCaveTrollFit.weaponInstanceId!==cert.instanceId)))return;
  return cert;
}
type RangeState=Pick<CombatState,"map"|"combatants">;
function distanceScope(attack:AttackProfile){
  const cert=attack.equipmentWeaponV7;
  return cert?.version==="equipped-weapon-v7-riders"&&attack.kind==="ranged"&&cert.propertyIds?.includes("ability-weap-distance")&&increments(cert.baseId)>0;
}
export function weaponRangeIncrement(actor:Combatant,attack:AttackProfile,state?:RangeState):number{
  return validWeaponV7Certificate(actor,attack)?.propertyIds.includes("ability-weap-distance")&&(!state||!hasAntimagicSuppressionAt(state,actor))
    ? attack.rangeIncrement*2:attack.rangeIncrement;
}
export function weaponMaximumRangeFeet(actor:Combatant,attack:AttackProfile,state?:RangeState):number{
  if(distanceScope(attack))return weaponRangeIncrement(actor,attack,state)*increments(attack.equipmentWeaponV7!.baseId);
  return Math.max(attack.rangeIncrement*5||50,attack.rangeIncrement*10);
}
export function distanceAttackPenalty(actor:Combatant,attack:AttackProfile,state:RangeState,distance:number):number{
  if(!distanceScope(attack))return 0;
  const inc=weaponRangeIncrement(actor,attack,state);
  const steps=inc>0?Math.floor(Math.max(0,distance)/inc):0;
  return steps>0?-2*steps:0;
}
export function isDistanceScoped(attack:AttackProfile){return distanceScope(attack);}
export function activeWeaponV7(actor:Combatant,attack:AttackProfile,target:Combatant,state:RangeState){
  return attack.equipmentWeaponV7&&!hasAntimagicSuppressionAt(state,actor)&&!hasAntimagicSuppressionAt(state,target)?validWeaponV7Certificate(actor,attack):undefined;
}
export function applyWounding(target:Combatant,dealt:number){
  if(dealt<=0||hasCondition(target,"dead")||isImmuneToCriticalHits(target).immune)return;
  return applyCombatantAbilityDamage(target,"con",1);
}
export function sonicBlocked(state:CombatState,target:Combatant){
  return isSonicDamageBlockedBySilence(state,target)||target.damageImmunities?.includes("sonic");
}
export function canThunderingDeafen(state:CombatState,target:Combatant){
  return !hasCondition(target,"dead")&&!combatantHasNoConScore(target)&&!sonicBlocked(state,target)&&
    !target.activeEffects?.some(e=>e.durationKind==="permanent"&&e.conditions?.includes("deafened"));
}
export function applyThunderingDeafness(state:CombatState,target:Combatant,sourceActorId:string){
  if(!canThunderingDeafen(state,target))return false;
  applyActiveEffect(target,{id:"eff-weapon-v7-deaf-"+target.id+"-"+state.round+"-"+state.log.length,effectSpecId:"equipment-v7-thundering",
    sourceActorId,appliedRound:state.round,durationKind:"permanent",durationRounds:null,remainingRounds:null,conditions:["deafened"],dispellable:false,label:"Surdez (Trovejante)"});
  return true;
}
