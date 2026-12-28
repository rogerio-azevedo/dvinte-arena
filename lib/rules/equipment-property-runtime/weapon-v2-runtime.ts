/** Narrow runtime adapter: exact equipped melee instance, three base energy
 * properties and Holy. Legacy always-on elemental behavior is intentionally
 * explicit; per-instance command actions, burst and opposed-wielder penalty
 * remain separate work. No inference from item display name.
 */
import type { InventoryItemInstance } from "@/lib/data/compendium/schema";
import type { Alignment,AttackProfile,CharacterBuild,Combatant } from "../types";
import { getCombatantEquipmentProfile,getWildShapeEquipmentState } from "../wild-shape-equipment";
import { evaluateWeaponAttack,type AlignmentTag,type WeaponProperty } from "./weapon-v2";

const IDS=["ability-weap-flaming","ability-weap-frost","ability-weap-shock","ability-weap-holy"] as const;
type RuntimePropertyId=typeof IDS[number];
const BURSTS=["ability-weap-flaming-burst","ability-weap-icy-burst","ability-weap-shocking-burst"];
export type EquipmentWeaponV2Certificate={
  version:"equipped-melee-v2-legacy-on";
  instanceId:string; attackProfileId:string; enhancement:number;
  propertyIds:readonly RuntimePropertyId[];
};
function matches(instance:InventoryItemInstance,itemId:string):boolean{
  return instance.instanceId===itemId||instance.itemId===itemId;
}
export function exactPrimaryWeaponInstance(build:Pick<CharacterBuild,"weaponId"|"inventoryInstances">,itemId:string):InventoryItemInstance|undefined{
  if(build.weaponId!==itemId)return undefined;
  const bound=(build.inventoryInstances??[]).filter(i=>i.boundSlot==="weapon");
  if(bound.length!==1||bound[0]?.quantity!==1||!bound[0]?.instanceId||!matches(bound[0],itemId))return undefined;
  return bound[0];
}
export function buildWeaponV2Certificate(build:Pick<CharacterBuild,"weaponId"|"inventoryInstances">,
  itemId:string,kind:AttackProfile["kind"]):EquipmentWeaponV2Certificate|undefined{
  if(kind!=="melee")return undefined;
  const inst=exactPrimaryWeaponInstance(build,itemId);
  const enhancement=inst?.composition?.enhancement;
  const ids=inst?.composition?.specialAbilityIds??[];
  if(!inst||typeof enhancement!=="number"||!Number.isInteger(enhancement)||enhancement<1||enhancement>5||
    ids.some(id=>BURSTS.includes(id)))return undefined;
  const propertyIds=ids.filter((id):id is RuntimePropertyId=>IDS.includes(id as RuntimePropertyId));
  if(!propertyIds.length)return undefined;
  // Keep duplicate IDs as invalid evidence; the pure evaluator suppresses those
  // rather than granting multiple packets or silently choosing one copy.
  return {version:"equipped-melee-v2-legacy-on",instanceId:inst.instanceId,attackProfileId:itemId,enhancement,propertyIds};
}
const codes:Readonly<Record<Alignment,readonly AlignmentTag[]>>={
  LB:["lawful","good"],NB:["good"],CB:["chaotic","good"],LN:["lawful"],N:[],CN:["chaotic"],
  LM:["lawful","evil"],NM:["evil"],CM:["chaotic","evil"],
};
function alignmentTags(actor:Pick<Combatant,"alignment"|"creatureType">):readonly AlignmentTag[]|null{
  const actual=actor.alignment&&Object.prototype.hasOwnProperty.call(codes,actor.alignment)?codes[actor.alignment]:null;
  // Only explicitly labeled subtype, never creature taxonomy/name or "usually evil".
  const label=actor.creatureType?.match(/\(([^)]*)\)/)?.[1];
  const subtype=(label??"").split(",").map(t=>t.trim().toLowerCase())
    .filter((t):t is AlignmentTag=>["lawful","chaotic","good","evil"].includes(t));
  if(!actual&&!subtype.length)return null;
  return [...new Set([...(actual??[]),...subtype])];
}
export function validWeaponV2Certificate(actor:Combatant,attack:AttackProfile):EquipmentWeaponV2Certificate|undefined{
  const cert=attack.equipmentWeaponV2;
  if(!cert||cert.version!=="equipped-melee-v2-legacy-on"||actor.weaponItemId!==attack.id||
      cert.attackProfileId!==attack.id||attack.kind!=="melee"||attack.unarmed||actor.meldedEquipment||
      typeof cert.enhancement!=="number"||!Number.isInteger(cert.enhancement)||cert.enhancement<1||cert.enhancement>5||
      !Array.isArray(cert.propertyIds)||
      !cert.propertyIds.every(id=>IDS.includes(id)))return undefined;
  const equipped=getCombatantEquipmentProfile(actor)?.items.filter(i=>i.slot==="weapon"&&i.itemId===actor.weaponItemId);
  if(equipped?.length!==1||equipped[0]?.instanceId!==cert.instanceId)return undefined;
  const proof=equipped[0].weaponV2Evidence;
  if(!proof||proof.enhancement!==cert.enhancement||!Array.isArray(proof.propertyIds)||
      proof.propertyIds.some(id=>BURSTS.includes(id)))return undefined;
  const expected=proof.propertyIds.filter(id=>IDS.includes(id as RuntimePropertyId));
  if(expected.length!==cert.propertyIds.length||expected.some((id,i)=>id!==cert.propertyIds[i]))return undefined;
  const mask=getWildShapeEquipmentState(actor);
  if(mask){
    const entry=mask.items.find(i=>i.slot==="weapon"&&i.instanceId===cert.instanceId);
    if(entry?.status!=="compatible")return undefined;
    if(mask.polymorphCaveTrollFit&&mask.polymorphCaveTrollFit.weaponInstanceId!==cert.instanceId)return undefined;
  }
  return cert;
}
export function resolveWeaponV2Hit(actor:Combatant,attack:AttackProfile,target:Combatant){
  const certificate=validWeaponV2Certificate(actor,attack);
  if(!certificate)return null;
  const wearerAlignment=actor.alignment && Object.prototype.hasOwnProperty.call(codes,actor.alignment) ? alignmentTags(actor) : null;
  // Opposed Holy wielding owes negative-level lifecycle. That effect is not
  // implemented in this wave; suppress Holy only when wearer is unknown/opposed.
  const properties:WeaponProperty[]=certificate.propertyIds.flatMap((id):WeaponProperty[]=>{
    if(id==="ability-weap-holy")return wearerAlignment&&!wearerAlignment.includes("evil")?[{id:"holy"}]:[];
    if(id==="ability-weap-flaming")return [{id:"flaming",command:"on"}];
    if(id==="ability-weap-frost")return [{id:"frost",command:"on"}];
    if(id==="ability-weap-shock")return [{id:"shock",command:"on"}];
    return [];
  });
  return evaluateWeaponAttack({weapon:{instanceId:certificate.instanceId,activeEquipped:true,wielded:true,manufacturedMelee:true,properties},
    attackInstanceId:certificate.instanceId,effectiveEnhancement:certificate.enhancement,hit:true,
    // only base energy and Holy in this wave; neither multiplies nor depends on critical.
    critical:"not-confirmed",multiplier:2,target:{alignment:alignmentTags(target),creature:null}});
}
