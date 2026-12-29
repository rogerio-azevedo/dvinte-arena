/** Exact new primary manufactured attack evidence; no inference by item label. */
import {parseLegacyComposedId} from "@/lib/data/compendium/aliases";
import {getWeaponShard} from "@/lib/data/compendium/shards";
import {exactPrimaryWeaponInstance} from "./weapon-v2-runtime";
import {getCombatantEquipmentProfile,getWildShapeEquipmentState} from "../wild-shape-equipment";
import type {AttackProfile,CharacterBuild,Combatant} from "../types";
export const SEEKING_ID="ability-weap-seeking";
export const GHOST_TOUCH_ID="ability-weap-ghost-touch";
export const PHYSICAL_V11="manufactured-primary-incorporeal-v11" as const;
const PROJECTILES=new Set(["longbow","longbow-composite","shortbow","shortbow-composite","light-crossbow","crossbow-hand","crossbow-heavy","crossbow-repeating-light","crossbow-repeating-heavy","sling"]);
type PropertyId=typeof SEEKING_ID|typeof GHOST_TOUCH_ID;
export type EquipmentWeaponV11Certificate={version:"equipped-weapon-v11-seeking-ghost";instanceId:string;attackProfileId:string;enhancement:number;baseId:string;kind:"melee"|"ranged";propertyIds:readonly PropertyId[]};
function eligible(itemId:string,baseId:string|undefined,enhancement:number,ids:readonly string[],kind:AttackProfile["kind"]):PropertyId[]{
 const parsed=parseLegacyComposedId(itemId);
 if(!parsed||parsed.baseId!==baseId||parsed.enhancement!==enhancement||!Number.isInteger(enhancement)||enhancement<1||enhancement>5||parsed.specialAbilityIds.length!==ids.length||[...parsed.specialAbilityIds].sort().some((id,i)=>id!==[...ids].sort()[i]))return [];
 const base=getWeaponShard().find(w=>w.id===baseId);
 if(!base||base.attackKind!==kind||base.handedness==="unarmed"||base.handedness==="ammunition")return [];
 return [SEEKING_ID,GHOST_TOUCH_ID].filter((id):id is PropertyId=>ids.filter(i=>i===id).length===1&&(id===GHOST_TOUCH_ID?kind==="melee":kind==="ranged"&&PROJECTILES.has(base.id)));
}
export function buildWeaponV11Certificate(build:Pick<CharacterBuild,"weaponId"|"inventoryInstances">,itemId:string,kind:AttackProfile["kind"]):EquipmentWeaponV11Certificate|undefined{
 const inst=exactPrimaryWeaponInstance(build,itemId);
 if((kind!=="melee"&&kind!=="ranged")||!inst?.composition||inst.resolved?.weaponStats?.kind!==kind)return;
 const propertyIds=eligible(inst.itemId,inst.composition.baseId,inst.composition.enhancement,inst.composition.specialAbilityIds,kind);
 if(propertyIds.length)return {version:"equipped-weapon-v11-seeking-ghost",instanceId:inst.instanceId,attackProfileId:itemId,enhancement:inst.composition.enhancement,baseId:inst.composition.baseId,kind,propertyIds};
}
/** Builder certifies only known manufactured bases, not improvised/natural/unarmed. */
export function manufacturedPrimaryBase(baseId:string,kind:AttackProfile["kind"]):boolean{
 const base=getWeaponShard().find(w=>w.id===baseId);
 return !!base&&base.attackKind===kind&&base.handedness!=="unarmed"&&base.handedness!=="ammunition";
}
/** Builder-origin primary profile, including ordinary unenchanted weapons. */
export function isVersionedManufacturedPhysical(actor:Combatant,attack:AttackProfile):boolean{
 return attack.weaponPhysicalV11Version===PHYSICAL_V11&&actor.weaponItemId===attack.id&&!actor.meldedEquipment&&!attack.unarmed&&(attack.kind==="melee"||attack.kind==="ranged")&&["slashing","piercing","bludgeoning"].includes(attack.damageType??"");
}
export function validWeaponV11Certificate(actor:Combatant,attack:AttackProfile):EquipmentWeaponV11Certificate|undefined{
 const cert=attack.equipmentWeaponV11;
 if(!cert||cert.version!=="equipped-weapon-v11-seeking-ghost"||!isVersionedManufacturedPhysical(actor,attack)||cert.attackProfileId!==attack.id||cert.kind!==attack.kind||!Array.isArray(cert.propertyIds)||!cert.propertyIds.length)return;
 const equipped=getCombatantEquipmentProfile(actor)?.items.filter(i=>i.slot==="weapon"&&i.itemId===actor.weaponItemId);
 if(equipped?.length!==1||equipped[0]?.instanceId!==cert.instanceId)return;
 const proof=equipped[0].weaponV2Evidence;
 if(!proof||proof.enhancement!==cert.enhancement||proof.baseId!==cert.baseId||!Array.isArray(proof.propertyIds)||!proof.canonicalItemId)return;
 const ids=eligible(proof.canonicalItemId,proof.baseId,proof.enhancement,proof.propertyIds,attack.kind);
 if(ids.length!==cert.propertyIds.length||ids.some((id,i)=>id!==cert.propertyIds[i]))return;
 const mask=getWildShapeEquipmentState(actor);
 if(mask){const entry=mask.items.find(i=>i.slot==="weapon"&&i.instanceId===cert.instanceId);if(entry?.status!=="compatible"||(mask.polymorphCaveTrollFit&&mask.polymorphCaveTrollFit.weaponInstanceId!==cert.instanceId))return;}
 return cert;
}
/** Actual current host trait, not the monster display label or a crit-immunity heuristic. */
export function incorporealTarget(c:Combatant):boolean{
 return c.incorporeal===true||/\bincorporeal\b/i.test(c.creatureType??"");
}
/** Incorporeal damage avoidance is independent of concealment (not itself a miss chance). */
export function incorporealWeaponGate(actor:Combatant,attack:AttackProfile,target:Combatant,opts:{magical:boolean;ghostTouch:boolean}):"none"|"immune"|"avoid-half"{
 if(!isVersionedManufacturedPhysical(actor,attack)||!incorporealTarget(target)||incorporealTarget(actor)||opts.ghostTouch)return "none";
 return opts.magical?"avoid-half":"immune";
}
