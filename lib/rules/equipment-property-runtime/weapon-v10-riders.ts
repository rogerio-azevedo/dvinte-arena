/** V10: new exact primary manufactured melee certificates only. */
import {parseLegacyComposedId} from "@/lib/data/compendium/aliases";
import {getWeaponShard} from "@/lib/data/compendium/shards";
import {exactPrimaryWeaponInstance} from "./weapon-v2-runtime";
import {getCombatantEquipmentProfile,getWildShapeEquipmentState} from "../wild-shape-equipment";
import type {AttackProfile,CharacterBuild,Combatant} from "../types";
export const MIGHTY_CLEAVING_ID="ability-weap-mighty-cleaving";
export const BRILLIANT_ENERGY_ID="ability-weap-brilliant-energy";
type PropertyId=typeof MIGHTY_CLEAVING_ID|typeof BRILLIANT_ENERGY_ID;
export type EquipmentWeaponV10Certificate={version:"equipped-melee-v10-cleaving-brilliant";instanceId:string;attackProfileId:string;enhancement:number;propertyIds:readonly PropertyId[]};
function eligible(itemId:string,baseId:string|undefined,enhancement:number,ids:readonly string[]):PropertyId[]{
 const parsed=parseLegacyComposedId(itemId);
 if(!parsed||parsed.baseId!==baseId||parsed.enhancement!==enhancement||!Number.isInteger(enhancement)||enhancement<1||enhancement>5||
   parsed.specialAbilityIds.length!==ids.length||[...parsed.specialAbilityIds].sort().some((id,i)=>id!==[...ids].sort()[i]))return [];
 const base=getWeaponShard().find(w=>w.id===baseId);
 if(!base||base.attackKind!=="melee"||base.handedness==="unarmed"||base.handedness==="ammunition")return [];
 return [MIGHTY_CLEAVING_ID,BRILLIANT_ENERGY_ID].filter((id):id is PropertyId=>ids.filter(i=>i===id).length===1&&parsed.specialAbilityIds.filter(i=>i===id).length===1);
}
export function buildWeaponV10Certificate(build:Pick<CharacterBuild,"weaponId"|"inventoryInstances">,itemId:string,kind:AttackProfile["kind"]):EquipmentWeaponV10Certificate|undefined{
 const inst=exactPrimaryWeaponInstance(build,itemId);
 if(kind!=="melee"||!inst?.composition||inst.resolved?.weaponStats?.kind!=="melee")return;
 const propertyIds=eligible(inst.itemId,inst.composition.baseId,inst.composition.enhancement,inst.composition.specialAbilityIds);
 if(propertyIds.length)return {version:"equipped-melee-v10-cleaving-brilliant",instanceId:inst.instanceId,attackProfileId:itemId,enhancement:inst.composition.enhancement,propertyIds};
}
export function validWeaponV10Certificate(actor:Combatant,attack:AttackProfile):EquipmentWeaponV10Certificate|undefined{
 const cert=attack.equipmentWeaponV10;
 if(!cert||cert.version!=="equipped-melee-v10-cleaving-brilliant"||actor.weaponItemId!==attack.id||cert.attackProfileId!==attack.id||attack.kind!=="melee"||attack.unarmed||actor.meldedEquipment||!Array.isArray(cert.propertyIds)||!cert.propertyIds.length)return;
 const equipped=getCombatantEquipmentProfile(actor)?.items.filter(i=>i.slot==="weapon"&&i.itemId===actor.weaponItemId);
 if(equipped?.length!==1||equipped[0]?.instanceId!==cert.instanceId)return;
 const proof=equipped[0].weaponV2Evidence;
 if(!proof||proof.enhancement!==cert.enhancement||!Array.isArray(proof.propertyIds)||!proof.canonicalItemId)return;
 const ids=eligible(proof.canonicalItemId,proof.baseId,proof.enhancement,proof.propertyIds);
 if(ids.length!==cert.propertyIds.length||ids.some((id,i)=>id!==cert.propertyIds[i]))return;
 const mask=getWildShapeEquipmentState(actor);
 if(mask){
  const entry=mask.items.find(i=>i.slot==="weapon"&&i.instanceId===cert.instanceId);
  if(entry?.status!=="compatible"||(mask.polymorphCaveTrollFit&&mask.polymorphCaveTrollFit.weaponInstanceId!==cert.instanceId))return;
 }
 return cert;
}
const LIVING_TYPES=new Set(["aberration","animal","dragon","elemental","fey","giant","humanoid","magical beast","monstrous humanoid","ooze","outsider","plant","vermin"]);
/** Current host known creature type; never infer target from displayed name. */
export function brilliantEnergyTarget(target:Combatant):"living"|"immune"|"unknown"{
 const type=target.creatureType?.split("(")[0]?.trim().toLowerCase();
 if(type==="undead"||type==="construct"||type==="object"||(!type&&(target.undead||target.construct)))return "immune";
 if(type&&LIVING_TYPES.has(type))return "living";
 return "unknown";
}
export function hasBrilliantEnergy(actor:Combatant):boolean{
 // Legacy dry-run/import projections can lack a combat attack list. Never emit
 // light from incomplete or malformed snapshots, including malformed cert IDs.
 return Array.isArray(actor.attacks)&&actor.attacks.some(a=>Boolean(a&&validWeaponV10Certificate(actor,a)?.propertyIds.includes(BRILLIANT_ENERGY_ID)));
}
