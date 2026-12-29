import {parseLegacyComposedId} from "@/lib/data/compendium/aliases";
import type {AttackProfile,CharacterBuild,Combatant,CombatState} from "../types";
import {exactPrimaryWeaponInstance} from "./weapon-v2-runtime";
import {getCombatantEquipmentProfile,getWildShapeEquipmentState} from "../wild-shape-equipment";
import {hasAntimagicSuppressionAt} from "../flight";
import {canAct,hasCondition} from "../conditions";
import {sanitizeWeaponElementCommands} from "./weapon-property-state";

export const MERCIFUL_ID="ability-weap-merciful";
export const DEFENDING_ID="ability-weap-defending";
type V9Property=typeof MERCIFUL_ID|typeof DEFENDING_ID;
export interface WeaponV9Certificate{version:"equipped-weapon-v9";instanceId:string;attackProfileId:string;enhancement:number;baseId:string;kind:"melee"|"ranged";propertyIds:V9Property[];}
export interface DefendingAllocation{instanceId:string;amount:number}
const MERCIFUL_SAFE=new Set([MERCIFUL_ID,DEFENDING_ID,"ability-weap-keen","ability-weap-speed","ability-weap-distance","ability-weap-bane"]);
const RANGED=new Set(["longbow","longbow-composite","shortbow","shortbow-composite","light-crossbow","crossbow-hand","crossbow-heavy","crossbow-repeating-light","crossbow-repeating-heavy","sling","dart","javelin","bolas"]);
const same=(a:readonly string[],b:readonly string[])=>a.length===b.length&&[...a].sort().join("|")===[...b].sort().join("|");
function supported(ids:string[],kind:string,baseId:string):V9Property[]{
  const result:V9Property[]=[];
  // Combined physical packets (including Bane) are supported, but a separate
  // magical rider requires its own nonlethal/energy/condition adjudication.
  if(ids.filter(id=>id===MERCIFUL_ID).length===1&&ids.every(id=>MERCIFUL_SAFE.has(id))&&(kind==="melee"||kind==="ranged"&&RANGED.has(baseId)))result.push(MERCIFUL_ID);
  if(ids.filter(id=>id===DEFENDING_ID).length===1&&kind==="melee")result.push(DEFENDING_ID);
  return result;
}
export function buildWeaponV9Certificate(build:Pick<CharacterBuild,"weaponId"|"inventoryInstances">,itemId:string,kind:AttackProfile["kind"]):WeaponV9Certificate|undefined{
  const inst=exactPrimaryWeaponInstance(build,itemId),p=inst?.composition,s=inst?.resolved?.weaponStats,parsed=inst&&parseLegacyComposedId(inst.itemId);
  if(!inst||!p||!s||!parsed||s.kind!==kind||!Number.isInteger(p.enhancement)||p.enhancement<1||p.enhancement>5||
    parsed.baseId!==p.baseId||parsed.enhancement!==p.enhancement||!same(parsed.specialAbilityIds,p.specialAbilityIds??[]))return;
  const propertyIds=supported(p.specialAbilityIds??[],kind,p.baseId);
  if(!propertyIds.length)return;
  return {version:"equipped-weapon-v9",instanceId:inst.instanceId,attackProfileId:itemId,enhancement:p.enhancement,baseId:p.baseId,kind:s.kind,propertyIds};
}
export function validWeaponV9Certificate(actor:Combatant,attack:AttackProfile):WeaponV9Certificate|undefined{
  const cert=attack.equipmentWeaponV9;
  if(!cert||cert.version!=="equipped-weapon-v9"||actor.weaponItemId!==attack.id||cert.attackProfileId!==attack.id||actor.meldedEquipment||attack.unarmed||cert.kind!==attack.kind||
    !Number.isInteger(cert.enhancement)||cert.enhancement<1||cert.enhancement>5||!Array.isArray(cert.propertyIds))return;
  const bound=getCombatantEquipmentProfile(actor)?.items.filter(i=>i.slot==="weapon");
  if(bound?.length!==1||bound[0]?.itemId!==attack.id||bound[0].instanceId!==cert.instanceId)return;
  const proof=bound[0].weaponV7Evidence;
  if(!proof||proof.enhancement!==cert.enhancement||proof.baseId!==cert.baseId||proof.kind!==cert.kind||!Array.isArray(proof.propertyIds))return;
  const parsed=parseLegacyComposedId(proof.canonicalItemId);
  if(!parsed||parsed.baseId!==cert.baseId||parsed.enhancement!==cert.enhancement||!same(parsed.specialAbilityIds,proof.propertyIds)||!same(supported(proof.propertyIds,cert.kind,cert.baseId),cert.propertyIds))return;
  const mask=getWildShapeEquipmentState(actor);
  if(mask&&(mask.items.find(i=>i.slot==="weapon"&&i.instanceId===cert.instanceId)?.status!=="compatible"||
    (mask.polymorphCaveTrollFit&&mask.polymorphCaveTrollFit.weaponInstanceId!==cert.instanceId)))return;
  return cert;
}
function currentCertificate(actor:Combatant){
  const attacks=actor.attacks.filter(a=>a.id===actor.weaponItemId&&a.equipmentWeaponV9);
  return attacks.length===1?validWeaponV9Certificate(actor,attacks[0]!):undefined;
}
type Context=Pick<CombatState,"map"|"combatants">;
export function mercifulIsArmed(actor:Combatant,cert:WeaponV9Certificate):boolean{
  return sanitizeWeaponElementCommands(actor.weaponElementCommands).find(c=>c.instanceId===cert.instanceId&&c.propertyId===MERCIFUL_ID)?.armed??true;
}
export function mercifulActive(actor:Combatant,attack:AttackProfile,state?:Context,target?:Combatant):boolean{
  if(!attack.equipmentWeaponV9||state&&(hasAntimagicSuppressionAt(state,actor)||(target&&hasAntimagicSuppressionAt(state,target))))return false;
  const cert=validWeaponV9Certificate(actor,attack);
  return !!cert?.propertyIds.includes(MERCIFUL_ID)&&mercifulIsArmed(actor,cert)&&!attack.extraDamage;
}
export function mercifulCommandOption(actor:Combatant):{instanceId:string;propertyId:typeof MERCIFUL_ID;armed:boolean}|undefined{
  const cert=currentCertificate(actor);
  return cert?.propertyIds.includes(MERCIFUL_ID)?{instanceId:cert.instanceId,propertyId:MERCIFUL_ID,armed:!mercifulIsArmed(actor,cert)}:undefined;
}
export function defendingOptions(actor:Combatant,state:Context):number[]{
  const cert=currentCertificate(actor);
  if(!cert?.propertyIds.includes(DEFENDING_ID)||actor.weaponDefendingAllocation||!canAct(actor)||hasCondition(actor,"unconscious")||hasCondition(actor,"dead")||
    actor.usedStandard||actor.usedMove||actor.usedFullRound||actor.movedThisTurn||actor.fiveFootStepUsed||actor.attackSequence||actor.swapSpentMove||hasAntimagicSuppressionAt(state,actor))return [];
  return Array.from({length:cert.enhancement},(_,i)=>i+1);
}
export function defendingInstance(actor:Combatant){return currentCertificate(actor)?.instanceId;}
export function defendingValue(actor:Combatant,state?:Context,attack?:AttackProfile):number{
  const a=actor.weaponDefendingAllocation;
  if(!a||!Number.isInteger(a.amount)||a.amount<1||hasCondition(actor,"dead")||hasCondition(actor,"unconscious")||state&&hasAntimagicSuppressionAt(state,actor))return 0;
  const cert=attack?validWeaponV9Certificate(actor,attack):currentCertificate(actor);
  return cert?.instanceId===a.instanceId&&cert.propertyIds.includes(DEFENDING_ID)&&a.amount<=cert.enhancement?a.amount:0;
}
export function allocateDefending(actor:Combatant,state:Context,instanceId:string,amount:number):boolean{
  if(instanceId!==defendingInstance(actor)||!defendingOptions(actor,state).includes(amount))return false;
  actor.weaponDefendingAllocation={instanceId,amount};
  return true;
}
