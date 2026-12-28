/** SRD 3.5 Vicious / Disruption. Only new attacks with an exact equipped
 * manufactured weapon certificate are enabled; old snapshots do not gain riders. */
import {parseLegacyComposedId} from "@/lib/data/compendium/aliases";
import {getWeaponShard} from "@/lib/data/compendium/shards";
import {exactPrimaryWeaponInstance} from "./weapon-v2-runtime";
import {getCombatantEquipmentProfile,getWildShapeEquipmentState} from "../wild-shape-equipment";
import {hasCondition} from "../conditions";
import {resolveSavingThrow,type SaveContext} from "../checks";
import type {Rng} from "../dice";
import type {AttackProfile,CharacterBuild,Combatant,CombatEvent,CombatState} from "../types";
import type {CanonicalRollResult} from "../interactive-rolls/types";

export const VICIOUS_ID="ability-weap-vicious";
export const DISRUPTION_ID="ability-weap-disruption";
type PropertyId=typeof VICIOUS_ID|typeof DISRUPTION_ID;
export const DISRUPTION_DC=14;
export type EquipmentWeaponV8Certificate={
  version:"equipped-melee-v8-vicious-disruption"; instanceId:string;attackProfileId:string;
  enhancement:number;propertyIds:readonly PropertyId[];
};
function eligible(canonicalItemId:string,baseId:string|undefined,enhancement:number,ids:readonly string[],damageType:AttackProfile["damageType"]):PropertyId[]{
  const parsed=parseLegacyComposedId(canonicalItemId);
  if(!parsed||parsed.baseId!==baseId||parsed.enhancement!==enhancement||!Number.isInteger(enhancement)||enhancement<1||enhancement>5)return [];
  const base=getWeaponShard().find(w=>w.id===baseId);
  if(!base||base.attackKind!=="melee"||base.handedness==="unarmed"||base.handedness==="ammunition")return [];
  return [VICIOUS_ID,DISRUPTION_ID].filter((id):id is PropertyId=>ids.filter(i=>i===id).length===1&&parsed.specialAbilityIds.filter(i=>i===id).length===1&&
    (id===VICIOUS_ID||(damageType==="bludgeoning"&&base.damageTypes.includes("bludgeoning"))));
}
export function buildWeaponV8Certificate(build:Pick<CharacterBuild,"weaponId"|"inventoryInstances">,itemId:string,kind:AttackProfile["kind"],damageType:AttackProfile["damageType"]):EquipmentWeaponV8Certificate|undefined{
  const inst=exactPrimaryWeaponInstance(build,itemId);
  if(kind!=="melee"||!inst||!inst.composition||inst.resolved?.weaponStats?.kind!=="melee")return;
  const propertyIds=eligible(inst.itemId,inst.composition.baseId,inst.composition.enhancement,inst.composition.specialAbilityIds,damageType);
  if(propertyIds.length)return {version:"equipped-melee-v8-vicious-disruption",instanceId:inst.instanceId,attackProfileId:itemId,enhancement:inst.composition.enhancement,propertyIds};
}
export function validWeaponV8Certificate(actor:Combatant,attack:AttackProfile):EquipmentWeaponV8Certificate|undefined{
  const cert=attack.equipmentWeaponV8;
  if(!cert||cert.version!=="equipped-melee-v8-vicious-disruption"||actor.weaponItemId!==attack.id||cert.attackProfileId!==attack.id||
     attack.kind!=="melee"||attack.unarmed||actor.meldedEquipment||!Array.isArray(cert.propertyIds)||!cert.propertyIds.length)return;
  const equipped=getCombatantEquipmentProfile(actor)?.items.filter(i=>i.slot==="weapon"&&i.itemId===actor.weaponItemId);
  if(equipped?.length!==1||equipped[0]?.instanceId!==cert.instanceId)return;
  const proof=equipped[0].weaponV2Evidence;
  if(!proof||proof.enhancement!==cert.enhancement||!Array.isArray(proof.propertyIds)||!proof.canonicalItemId)return;
  const ids=eligible(proof.canonicalItemId,proof.baseId,proof.enhancement,proof.propertyIds,attack.damageType);
  if(ids.length!==cert.propertyIds.length||ids.some((id,i)=>id!==cert.propertyIds[i]))return;
  const mask=getWildShapeEquipmentState(actor);
  if(mask){
    const entry=mask.items.find(i=>i.slot==="weapon"&&i.instanceId===cert.instanceId);
    if(entry?.status!=="compatible"||(mask.polymorphCaveTrollFit&&mask.polymorphCaveTrollFit.weaponInstanceId!==cert.instanceId))return;
  }
  return cert;
}
export function disruptionTarget(target:Combatant):boolean{
  const type=target.creatureType?.trim();
  const undead=type ? /^undead(?:\s*\(|$)/i.test(type) : target.undead===true;
  return undead&&!target.construct&&
    !hasCondition(target,"dead")&&target.hp>0;
}
export type DisruptionContinuation={kind:"weapon-disruption-save";attackerId:string;targetId:string;instanceId:string;attackId:string;hitLogIndex:number};
export const disruptionSaveContext:SaveContext={source:"ability",sourceLabel:"Disruption (arma)"};
/** A struck target can roll after the wielder has gone down from Vicious in the
 * same strike. Authorization is the recorded hit, not a newly active weapon. */
export function canResolveDisruption(state:CombatState,cont:DisruptionContinuation):boolean{
  const target=state.combatants.find(c=>c.id===cont.targetId);
  const hit=state.log[cont.hitLogIndex];
  return !!target&&disruptionTarget(target)&&!!state.combatants.find(c=>c.id===cont.attackerId)&&
    !!cont.instanceId&&!!cont.attackId&&hit?.tag==="equipment-v8-disruption-trigger"&&hit.actorId===cont.attackerId&&hit.targetId===cont.targetId;
}
export function resolveDisruption(state:CombatState,cont:DisruptionContinuation,rng:Rng,hooks:{log:(event:CombatEvent)=>void;kill:(target:Combatant)=>void}):CanonicalRollResult{
  if(!canResolveDisruption(state,cont))throw new Error("Teste de Disruption indisponível.");
  const target=state.combatants.find(c=>c.id===cont.targetId)!;
  const result=resolveSavingThrow(rng,target,"will",DISRUPTION_DC,disruptionSaveContext,{actorId:cont.attackerId,naturalAuto:true,dynamic:true,rulesVersion:state.rulesVersion});
  const summaryPt=result.passed?`${target.name} resiste a Disruption.`:`${target.name} falha em Vontade contra Disruption.`;
  hooks.log({type:"save",tag:"equipment-v8-disruption",actorId:cont.attackerId,targetId:target.id,saveType:"will",dice:result.outcome.dice,bonus:result.bonus,dc:DISRUPTION_DC,total:result.total,modifiers:result.modifiers,natural:result.natural,check:result.outcome,message:summaryPt});
  if(!result.passed&&!result.immune)hooks.kill(target);
  const natural=result.roll??0;
  return {naturalRolls:[natural],natural,bonus:result.bonus,total:result.total,dc:DISRUPTION_DC,passed:result.passed,summaryPt};
}
