/** Narrow runtime adapter: exact equipped melee instance, three base energy
 * properties, confirmed burst riders, aligned properties and scoped Vorpal.
 * Legacy snapshots preserve always-on behavior; modern combatants use an
 * independent host-set command/penalty marker. No inference from display name.
 */
import { BANE_PROPERTY_ID, BaneDesignationSchema, baneDesignationsEqual, type BaneDesignation } from "@/lib/data/compendium/bane-designation";
import { parseLegacyComposedId } from "@/lib/data/compendium/aliases";
import type { InventoryItemInstance } from "@/lib/data/compendium/schema";
import type { Alignment,AttackProfile,CharacterBuild,Combatant } from "../types";
import { getCombatantEquipmentProfile,getWildShapeEquipmentState } from "../wild-shape-equipment";
import { weaponElementIsArmed,WEAPON_PROPERTY_RUNTIME_VERSION } from "./weapon-property-state";
import { BANE_CREATURE_SUBTYPES_V1 } from "./bane-creature-facts-v1";
import { baneMatch,evaluateSpeedAttack,evaluateWeaponAttack,type AlignmentTag,type CreatureEvidence,type WeaponProperty } from "./weapon-v2";

const LEGACY_IDS=["ability-weap-flaming","ability-weap-frost","ability-weap-shock","ability-weap-holy"] as const;
const BURSTS=["ability-weap-flaming-burst","ability-weap-icy-burst","ability-weap-shocking-burst"] as const;
const V3_IDS=[...LEGACY_IDS,...BURSTS,"ability-weap-vorpal","ability-weap-speed"] as const;
const ALIGNMENT_RUNTIME={
  "ability-weap-holy":{id:"holy",opposed:"evil"},
  "ability-weap-unholy":{id:"unholy",opposed:"good"},
  "ability-weap-axiomatic":{id:"axiomatic",opposed:"chaotic"},
  "ability-weap-anarchic":{id:"anarchic",opposed:"lawful"},
} as const;
const V4_ADDITIONS=["ability-weap-unholy","ability-weap-axiomatic","ability-weap-anarchic"] as const;
const V4_IDS=[...V3_IDS,...V4_ADDITIONS] as const;
const IDS=[...V4_IDS,BANE_PROPERTY_ID] as const;
const RANGED_V5_IDS=[BANE_PROPERTY_ID,"ability-weap-speed"] as const;
// Bows have no reload action. Crossbows, slings and thrown weapons require their own host ammo/reload/hand lifecycle.
const BOW_BASE_IDS=new Set(["shortbow","shortbow-composite","longbow","longbow-composite"]);
type RuntimePropertyId=typeof IDS[number];
type CertificateVersion="equipped-melee-v2-legacy-on"|"equipped-melee-v3-confirmed-riders"|"equipped-melee-v4-alignment-riders"|"equipped-melee-v5-bane"|"equipped-bow-v5-bane-speed"|"equipped-ranged-v5-bane";
const supportsVersion=(version:CertificateVersion,id:string):boolean=>(
  version==="equipped-melee-v2-legacy-on"?LEGACY_IDS:
  version==="equipped-melee-v3-confirmed-riders"?V3_IDS:
  version==="equipped-melee-v4-alignment-riders"?V4_IDS:
  version==="equipped-bow-v5-bane-speed"?RANGED_V5_IDS:
  version==="equipped-ranged-v5-bane"?[BANE_PROPERTY_ID]:IDS
).some(value=>value===id);
const hasNewRiders=(version:CertificateVersion)=>version!=="equipped-melee-v2-legacy-on";
const isLegacyId=(id:string)=>LEGACY_IDS.some(value=>value===id);
const isBurst=(id:string)=>BURSTS.some(value=>value===id);
export type EquipmentWeaponV2Certificate={
  version:CertificateVersion;
  instanceId:string; attackProfileId:string; enhancement:number;
  propertyIds:readonly RuntimePropertyId[];
  baneDesignation?:BaneDesignation;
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
  if(kind!=="melee"&&kind!=="ranged")return undefined;
  const inst=exactPrimaryWeaponInstance(build,itemId);
  const enhancement=inst?.composition?.enhancement;
  const ids=inst?.composition?.specialAbilityIds??[];
  if(!inst||typeof enhancement!=="number"||!Number.isInteger(enhancement)||enhancement<1||enhancement>5)return undefined;
  const bane=inst.composition?.baneDesignation;
  const parsedId=parseLegacyComposedId(inst.itemId);
  const verifiedBane=BaneDesignationSchema.safeParse(bane).success&&
    baneDesignationsEqual(parsedId?.baneDesignation,bane)&&
    parsedId?.baseId===inst.composition?.baseId&&parsedId?.enhancement===enhancement&&
    parsedId.specialAbilityIds.filter(id=>id===BANE_PROPERTY_ID).length===1&&ids.filter(id=>id===BANE_PROPERTY_ID).length===1;
  if(kind==="ranged"&&(!parsedId||parsedId.baseId!==inst.composition?.baseId||parsedId.enhancement!==enhancement||inst.resolved?.weaponStats?.kind!=="ranged"))return undefined;
  const bow=kind==="ranged"&&BOW_BASE_IDS.has(inst.composition?.baseId??"");
  const selectedIds=(kind==="ranged"?(bow?RANGED_V5_IDS:[BANE_PROPERTY_ID]):IDS) as readonly string[];
  const propertyIds=ids.filter((id):id is RuntimePropertyId=>selectedIds.includes(id)&&(id!==BANE_PROPERTY_ID||verifiedBane));
  if(!propertyIds.length)return undefined;
  // Keep duplicate IDs as invalid evidence; the pure evaluator suppresses those
  // rather than granting multiple packets or silently choosing one copy.
  return {version:kind==="ranged"?(bow?"equipped-bow-v5-bane-speed":"equipped-ranged-v5-bane"):verifiedBane?"equipped-melee-v5-bane":propertyIds.some(id=>V4_ADDITIONS.some(next=>next===id))?"equipped-melee-v4-alignment-riders":propertyIds.some(id=>!isLegacyId(id))?"equipped-melee-v3-confirmed-riders":"equipped-melee-v2-legacy-on",instanceId:inst.instanceId,attackProfileId:itemId,enhancement,propertyIds,...(verifiedBane?{baneDesignation:bane}:{} )};
}
const codes:Readonly<Record<Alignment,readonly AlignmentTag[]>>={
  LB:["lawful","good"],NB:["good"],CB:["chaotic","good"],LN:["lawful"],N:[],CN:["chaotic"],
  LM:["lawful","evil"],NM:["evil"],CM:["chaotic","evil"],
};
export function alignmentTags(actor:Pick<Combatant,"alignment"|"creatureType">):readonly AlignmentTag[]|null{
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
  if(!cert||(cert.version!=="equipped-melee-v2-legacy-on"&&cert.version!=="equipped-melee-v3-confirmed-riders"&&cert.version!=="equipped-melee-v4-alignment-riders"&&cert.version!=="equipped-melee-v5-bane"&&cert.version!=="equipped-bow-v5-bane-speed"&&cert.version!=="equipped-ranged-v5-bane")||actor.weaponItemId!==attack.id||
      cert.attackProfileId!==attack.id||((cert.version==="equipped-bow-v5-bane-speed"||cert.version==="equipped-ranged-v5-bane")?attack.kind!=="ranged":attack.kind!=="melee")||attack.unarmed||actor.meldedEquipment||
      typeof cert.enhancement!=="number"||!Number.isInteger(cert.enhancement)||cert.enhancement<1||cert.enhancement>5||
      !Array.isArray(cert.propertyIds)||
      !cert.propertyIds.every(id=>supportsVersion(cert.version,id)))return undefined;
  const equipped=getCombatantEquipmentProfile(actor)?.items.filter(i=>i.slot==="weapon"&&i.itemId===actor.weaponItemId);
  if(equipped?.length!==1||equipped[0]?.instanceId!==cert.instanceId)return undefined;
  const proof=equipped[0].weaponV2Evidence;
  if(!proof||proof.enhancement!==cert.enhancement||!Array.isArray(proof.propertyIds)||
      (cert.version==="equipped-melee-v2-legacy-on"&&proof.propertyIds.some(isBurst)))return undefined;
  if(cert.version==="equipped-bow-v5-bane-speed"&&!BOW_BASE_IDS.has(proof.baseId??""))return undefined;
  const supportsBane=cert.version==="equipped-melee-v5-bane"||cert.version==="equipped-bow-v5-bane-speed"||cert.version==="equipped-ranged-v5-bane";
  if(supportsBane){
    const parsedId=parseLegacyComposedId(proof.canonicalItemId??equipped[0]!.itemId);
    if(cert.propertyIds.includes(BANE_PROPERTY_ID) && (
      !BaneDesignationSchema.safeParse(cert.baneDesignation).success||!baneDesignationsEqual(proof.baneDesignation,cert.baneDesignation)||
      !baneDesignationsEqual(parsedId?.baneDesignation,cert.baneDesignation)||parsedId?.baseId!==proof.baseId||parsedId?.enhancement!==cert.enhancement||
      parsedId.specialAbilityIds.filter(id=>id===BANE_PROPERTY_ID).length!==1))return undefined;
    if(cert.baneDesignation&&!cert.propertyIds.includes(BANE_PROPERTY_ID))return undefined;
    if(cert.version==="equipped-bow-v5-bane-speed"&&(!BOW_BASE_IDS.has(parsedId?.baseId??"")||parsedId?.enhancement!==cert.enhancement||!cert.propertyIds.every(id=>parsedId.specialAbilityIds.includes(id))))return undefined;
  }
  const expected=proof.propertyIds.filter(id=>supportsVersion(cert.version,id)&&(id!==BANE_PROPERTY_ID||!!cert.baneDesignation));
  if(expected.length!==cert.propertyIds.length||expected.some((id,i)=>id!==cert.propertyIds[i]))return undefined;
  const mask=getWildShapeEquipmentState(actor);
  if(mask){
    const entry=mask.items.find(i=>i.slot==="weapon"&&i.instanceId===cert.instanceId);
    if(entry?.status!=="compatible")return undefined;
    if(mask.polymorphCaveTrollFit&&mask.polymorphCaveTrollFit.weaponInstanceId!==cert.instanceId)return undefined;
  }
  return cert;
}
/** Canonical sequence creation/continuation owns the full-attack receipt. Never
 * add this as a free strike in resolveAttack (standard, AoO, charge, cleave,
 * whirlwind or each iterative strike). */
export function hasCertifiedWeaponSpeed(actor:Combatant,attack:AttackProfile,equivalent:boolean,receiptId:string):boolean{
  const cert=validWeaponV2Certificate(actor,attack);
  if(!cert||!hasNewRiders(cert.version))return false;
  return evaluateSpeedAttack({
    weapon:{instanceId:cert.instanceId,activeEquipped:true,wielded:true,manufacturedMelee:attack.kind==="melee",manufacturedRanged:attack.kind==="ranged",
      properties:cert.propertyIds.filter(id=>id==="ability-weap-speed").map(()=>({id:"speed"}))},
    chosenAttackInstanceId:cert.instanceId,fullAttack:true,fullAttackReceiptId:receiptId,
    equivalentExtraAttackAlreadyGranted:equivalent,
  }).kind==="extra";
}
/** Current host creature type (including a transformed form), plus only explicitly verified subtype/race IDs. */
function creatureEvidence(target:Combatant):CreatureEvidence["creature"] {
  const label=target.creatureType?.trim();
  if(!label)return null;
  const type=label.split("(")[0]!.trim().toLowerCase().replace(/\s+/g,"-");
  const subtypes=[...(label.match(/\(([^)]*)\)/)?.[1]??"").split(",").map(s=>s.trim().toLowerCase()).filter(Boolean)];
  // An exact, source-backed current form/template ID is a fact, not a guessed display name.
  const currentTemplate=target.activeTransformation?.formId??target.templateId;
  if(!subtypes.length&&currentTemplate&&Object.prototype.hasOwnProperty.call(BANE_CREATURE_SUBTYPES_V1,currentTemplate)){
    const fact=BANE_CREATURE_SUBTYPES_V1[currentTemplate];
    if(fact?.[0]===type)subtypes.push(...fact[1]);
  }
  // PC race IDs are canonical facts from the build; never use them while transformed.
  if(type==="humanoid"&&!subtypes.length&&!target.activeTransformation){
    const races:Record<string,string[]>={human:["human"],dwarf:["dwarf"],elf:["elf"],gnome:["gnome"],halfling:["halfling"],"half-elf":["elf"],"half-orc":["orc"]};
    if(target.raceId&&Object.prototype.hasOwnProperty.call(races,target.raceId))subtypes.push(...races[target.raceId]!);
  }
  return {type,subtypes:[...new Set(subtypes)]};
}
/** Before attack/confirmation: +2 to actual enhancement, never the equivalent price bonus. */
export function resolveCertifiedWeaponBane(actor:Combatant,attack:AttackProfile,target:Combatant):0|2 {
  const cert=validWeaponV2Certificate(actor,attack);
  return cert&&cert.propertyIds.filter(id=>id===BANE_PROPERTY_ID).length===1&&
    baneMatch(cert.baneDesignation??null,creatureEvidence(target))===true?2:0;
}

type CriticalEvidence = "confirmed"|"failed"|"not-confirmed";
export function hasConfirmedWeaponRider(actor:Combatant,attack:AttackProfile,natural:number):boolean{
  const cert=validWeaponV2Certificate(actor,attack);
  return !!cert&&hasNewRiders(cert.version)&&(
    cert.propertyIds.some(id=>isBurst(id)&&cert.propertyIds.filter(value=>value===id).length===1)||
    (natural===20&&attack.damageType==="slashing"&&cert.propertyIds.filter(id=>id==="ability-weap-vorpal").length===1));
}

/** Only verified single-head anatomy in this slice. Never infer from the unit's display name.
 * Other creature types (including undead/vampire, multiple-head forms) need an anatomy
 * contract rather than treating critical immunity as the answer. */
export function vorpalOutcome(actor:Combatant,attack:AttackProfile,target:Combatant,natural:number,critical:CriticalEvidence):"sever"|"unverified"|"none"{
  const cert=validWeaponV2Certificate(actor,attack);
  if(!cert||!hasNewRiders(cert.version)||natural!==20||critical!=="confirmed"||
    attack.damageType!=="slashing"||cert.propertyIds.filter(id=>id==="ability-weap-vorpal").length!==1)return "none";
  const type=target.creatureType??"";
  if(target.activeTransformation&&(target.warshaperLevel??0)>0)return "unverified";
  if(target.undead&&target.templateId==="vampire-spawn")return "unverified";
  if(target.undead||target.construct||target.swarm||target.incorporeal||target.amorphous||
    /\b(undead|construct|swarm|incorporeal|ooze)\b/i.test(type))return "none";
  // Metamorphosis changes anatomy. Original templateId must never be used while transformed.
  const id=target.activeTransformation?.formId??target.templateId;
  if(/^humanoid(?:\s*\(|$)/i.test(type)||
    (/^giant(?:\s*\(|$)/i.test(type)&&["cave-troll","war-troll","troll","ogre"].includes(id??"")))return "sever";
  return "unverified";
}
export function resolveWeaponV2Hit(actor:Combatant,attack:AttackProfile,target:Combatant,critical:CriticalEvidence="not-confirmed"){
  const certificate=validWeaponV2Certificate(actor,attack);
  if(!certificate)return null;
  const wearerAlignment=actor.alignment && Object.prototype.hasOwnProperty.call(codes,actor.alignment) ? alignmentTags(actor) : null;
  // Older snapshots retain their original adjudication. New snapshots require
  // a live, exact equipment-bound receipt for opposed wielders; legacy or
  // ambiguous evidence does not invent a level.
  const wearerAdjudication:string[]=[];
  const properties:WeaponProperty[]=certificate.propertyIds.flatMap((id):WeaponProperty[]=>{
    if(Object.prototype.hasOwnProperty.call(ALIGNMENT_RUNTIME,id)){
      const rule=ALIGNMENT_RUNTIME[id as keyof typeof ALIGNMENT_RUNTIME];
      const settled=actor.weaponPropertyRuntimeVersion===WEAPON_PROPERTY_RUNTIME_VERSION&&actor.weaponAlignmentSources?.some(s=>s.instanceId===certificate.instanceId&&s.property===rule.id);
      if(!wearerAlignment||(wearerAlignment.includes(rule.opposed)&&!settled)){
        wearerAdjudication.push(!wearerAlignment?"unknown-wielder-alignment:"+rule.id:"opposed-wielder-level-pending:"+rule.id);
        return [];
      }
      return [{id:rule.id}];
    }
    if(id===BANE_PROPERTY_ID)return [{id:"bane",designation:certificate.baneDesignation??null}];
    if(id==="ability-weap-flaming")return [{id:"flaming",command:weaponElementIsArmed(actor,certificate.instanceId,id)?"on":"off"}];
    if(id==="ability-weap-frost")return [{id:"frost",command:weaponElementIsArmed(actor,certificate.instanceId,id)?"on":"off"}];
    if(id==="ability-weap-shock")return [{id:"shock",command:weaponElementIsArmed(actor,certificate.instanceId,id)?"on":"off"}];
    if(id==="ability-weap-flaming-burst")return [{id:"flaming-burst",command:weaponElementIsArmed(actor,certificate.instanceId,id)?"on":"off"}];
    if(id==="ability-weap-icy-burst")return [{id:"icy-burst",command:weaponElementIsArmed(actor,certificate.instanceId,id)?"on":"off"}];
    if(id==="ability-weap-shocking-burst")return [{id:"shocking-burst",command:weaponElementIsArmed(actor,certificate.instanceId,id)?"on":"off"}];
    return [];
  });
  const effect=evaluateWeaponAttack({weapon:{instanceId:certificate.instanceId,activeEquipped:true,wielded:true,manufacturedMelee:attack.kind==="melee",manufacturedRanged:attack.kind==="ranged",properties},
    attackInstanceId:certificate.instanceId,effectiveEnhancement:certificate.enhancement,hit:true,
    critical:hasNewRiders(certificate.version)?critical:"not-confirmed",multiplier:(hasNewRiders(certificate.version)?attack.critMultiplier:2) as 2|3|4,target:{alignment:alignmentTags(target),creature:certificate.baneDesignation?creatureEvidence(target):null}});
  return {...effect,adjudication:[...effect.adjudication,...wearerAdjudication]};
}
