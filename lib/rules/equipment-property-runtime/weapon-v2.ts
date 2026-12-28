/**
 * SRD 3.5 weapon special abilities, local generated SRD source pinned to
 * c7f30a0ce11a579f75456746f278a4c75f67b4c1. Pure eligibility/packet contract:
 * no rolls, mutation, price, UI, or runtime registration.
 */
export type AlignmentTag = "good" | "evil" | "lawful" | "chaotic";
export type Energy = "fire" | "cold" | "electricity";
type AlignmentId = "holy" | "unholy" | "axiomatic" | "anarchic";
type ElementId = "flaming"|"flaming-burst"|"frost"|"icy-burst"|"shock"|"shocking-burst";
type PropertyId = AlignmentId | ElementId | "bane" | "speed";

const ALIGNMENT = {
  holy: ["good", "evil"],
  unholy: ["evil", "good"],
  axiomatic: ["lawful", "chaotic"],
  anarchic: ["chaotic", "lawful"],
} as const;
const ELEMENTS = {
  flaming: ["fire", false], "flaming-burst": ["fire", true],
  frost: ["cold", false], "icy-burst": ["cold", true],
  shock: ["electricity", false], "shocking-burst": ["electricity", true],
} as const;
export const WEAPON_V2_EQUIVALENTS: Readonly<Record<PropertyId, number>> = Object.freeze({
  holy:2, unholy:2, axiomatic:2, anarchic:2, bane:1, speed:3,
  flaming:1, "flaming-burst":2, frost:1, "icy-burst":2, shock:1, "shocking-burst":2,
});
type BaneType = "aberration"|"animal"|"construct"|"dragon"|"elemental"|"fey"|
  "giant"|"magical-beast"|"monstrous-humanoid"|"ooze"|"plant"|"undead"|"vermin";
const BANE_TYPES = new Set<string>(["aberration","animal","construct","dragon","elemental","fey","giant",
  "magical-beast","monstrous-humanoid","ooze","plant","undead","vermin"]);
const OUTSIDER_SUBTYPES = new Set(["air","chaotic","earth","evil","fire","good","lawful","native","water"]);
export type BaneDesignation =
  | {type:BaneType}
  | {type:"humanoid"|"outsider"; subtype:string};
export interface CreatureEvidence {
  /** Host-derived effective tags incl. alignment subtypes, not inferred from name/race. Empty = verified neutral. */
  alignment: readonly AlignmentTag[] | null;
  /** Type and complete subtypes of target at attack time, incl. transformation. */
  creature: {type:string; subtypes:readonly string[]} | null;
}
export type WeaponProperty =
  | {id:AlignmentId|"speed"}
  | {id:ElementId; command:"on"|"off"|"unknown"}
  | {id:"bane"; designation:BaneDesignation|null};
export interface WeaponInstance {
  instanceId:string;
  activeEquipped:boolean;
  /** In hand, not merely equipped in inventory or transformed/melded. */
  wielded:boolean;
  manufacturedMelee:boolean;
  properties: readonly WeaponProperty[];
}
export interface WeaponAttackEvidence {
  weapon:WeaponInstance;
  attackInstanceId:string;
  /** Verified final enhancement after typed numeric stacking, NOT equivalent price. */
  effectiveEnhancement:number;
  hit:boolean;
  /** Independent attack confirmation, even if target is immune to multiplied weapon damage. */
  critical:"confirmed"|"failed"|"not-confirmed"|"negated"|"unknown";
  multiplier:2|3|4;
  target:CreatureEvidence;
}
export interface ExtraDamagePacket {
  property:PropertyId;
  type:Energy|"untyped";
  dice:{count:number;sides:6|10};
  /** Extra dice never multiplied by critical; normal mitigation remains host's responsibility. */
  multiplyOnCritical:false;
}
export interface WeaponAttackEffects {
  alignmentBypass:AlignmentTag[];
  baneEnhancementDelta:0|2;
  extraDamage:ExtraDamagePacket[];
  adjudication:string[];
}
const own=(o:object,k:string)=>Object.prototype.hasOwnProperty.call(o,k);
function eligible(w:WeaponInstance):boolean {
  return Boolean(w && w.instanceId && w.activeEquipped===true && w.wielded===true && w.manufacturedMelee===true && Array.isArray(w.properties));
}
function validAlign(tags:readonly AlignmentTag[]|null):tags is readonly AlignmentTag[] {
  return Array.isArray(tags) && tags.every(t=>["good","evil","lawful","chaotic"].includes(t));
}
function packet(property:PropertyId,type:ExtraDamagePacket["type"],count:number,sides:6|10): ExtraDamagePacket {
  return {property,type,dice:{count,sides},multiplyOnCritical:false};
}

/** Invalid/unverified target type or configuration = unknown, not a guessed match. Humanoid subtypes need a host catalog. */
function baneMatch(designation:BaneDesignation|null, target:CreatureEvidence["creature"]): boolean|null {
  if (!designation || !target || typeof target.type!=="string" || !Array.isArray(target.subtypes) ||
      !target.subtypes.every(s=>typeof s==="string")) return null;
  if (designation.type==="humanoid" || designation.type==="outsider") {
    if (typeof designation.subtype!=="string" || !designation.subtype.trim() || designation.subtype!==designation.subtype.trim() ||
        (designation.type==="outsider" && !OUTSIDER_SUBTYPES.has(designation.subtype))) return null;
    return target.type===designation.type && target.subtypes.includes(designation.subtype);
  }
  if (!BANE_TYPES.has(designation.type) || "subtype" in designation) return null;
  return target.type===designation.type;
}

export function evaluateWeaponAttack(input:WeaponAttackEvidence):WeaponAttackEffects {
  const result:WeaponAttackEffects={alignmentBypass:[],baneEnhancementDelta:0,extraDamage:[],adjudication:[]};
  if (!input || !eligible(input.weapon) || input.weapon.instanceId!==input.attackInstanceId ||
      !Number.isInteger(input.effectiveEnhancement) || input.effectiveEnhancement<1 || input.effectiveEnhancement>5 ||
      typeof input.hit!=="boolean" || ![2,3,4].includes(input.multiplier) ||
      !["confirmed","failed","not-confirmed","negated","unknown"].includes(input.critical) ||
      !input.target) {
    result.adjudication.push("invalid-or-unverified-attack"); return result;
  }
  const props=input.weapon.properties;
  const duplicates=new Set(props.filter((p,i)=>props.findIndex(q=>q.id===p.id)!==i).map(p=>p.id));
  const seen=new Set<PropertyId>();
  for(const prop of props) {
    if (seen.has(prop.id)) continue;
    seen.add(prop.id);
    if (duplicates.has(prop.id)) { result.adjudication.push("duplicate:"+prop.id); continue; }
    if (prop.id==="speed") continue;
    if (own(ALIGNMENT,prop.id)) {
      const [alignment,opposed]=ALIGNMENT[prop.id as AlignmentId];
      // Alignment DR tag always applies to a valid attack, regardless of target alignment.
      result.alignmentBypass.push(alignment);
      if (!validAlign(input.target.alignment)) result.adjudication.push("unknown-target-alignment:"+prop.id);
      else if(input.hit && input.target.alignment.includes(opposed)) result.extraDamage.push(packet(prop.id,"untyped",2,6));
      continue;
    }
    if (prop.id==="bane") {
      const matches=baneMatch(prop.designation,input.target.creature);
      if(matches===null) result.adjudication.push("unknown-bane-designation-or-target");
      else if(matches) {
        // Must be known BEFORE attack and confirmation, not just added to damage.
        result.baneEnhancementDelta=2;
        if(input.hit) result.extraDamage.push(packet(prop.id,"untyped",2,6));
      }
      continue;
    }
    if ("command" in prop && own(ELEMENTS,prop.id)) {
      const [energy,burst]=ELEMENTS[prop.id];
      // Burst incorporates base ability; malformed same-element combination is not resolved automatically.
      if(props.some(other=>other.id!==prop.id && own(ELEMENTS,other.id) && ELEMENTS[other.id as ElementId][0]===energy)) {
        result.adjudication.push("overlapping-element:"+energy); continue;
      }
      if(!input.hit) continue;
      if(prop.command==="on") result.extraDamage.push(packet(prop.id,energy,1,6));
      else if(prop.command!=="off") result.adjudication.push("unknown-command:"+prop.id);
      if(burst && input.critical==="confirmed") result.extraDamage.push(packet(prop.id,energy,input.multiplier-1,10));
      else if(burst && (input.critical==="unknown" || input.critical==="negated")) result.adjudication.push("unknown-critical:"+prop.id);
    }
  }
  return result;
}

/** Temporary negative-level sources while held, never XP/level loss or removable by Restoration while held.
 * Host must reconcile per source and adjudicate interactions with immunity before applying. */
export function evaluateAlignmentWielding(weapons:readonly WeaponInstance[], wielderAlignment:CreatureEvidence["alignment"]) {
  const negativeLevelSources:{instanceId:string;property:AlignmentId}[]=[];
  const adjudication:string[]=[];
  const seen=new Set<string>();
  for (const weapon of weapons) {
    if(!eligible(weapon)) continue;
    if(seen.has(weapon.instanceId)) {adjudication.push("duplicate-instance"); continue;}
    seen.add(weapon.instanceId);
    for(const prop of weapon.properties) {
      if(!own(ALIGNMENT,prop.id)) continue;
      const property=prop.id as AlignmentId;
      if(weapon.properties.filter(p=>p.id===property).length!==1) {adjudication.push("duplicate:"+property);continue;}
      if(!validAlign(wielderAlignment)) {adjudication.push("unknown-wielder-alignment:"+property);continue;}
      if(wielderAlignment.includes(ALIGNMENT[property][1])) negativeLevelSources.push({instanceId:weapon.instanceId,property});
    }
  }
  // Do not automatically sum multi-source penalties; host/GM resolves negative level immunity/stacking.
  return {negativeLevelSources,adjudication};
}

/** Speed only supplies an additional attack with specifically selected speed weapon at full BAB.
 * No extra with haste or another equivalent effect, no speed movement/AC/reaction benefit.
 * Host must reserve and consume one full-attack receipt, not call once per iterative strike. */
export function evaluateSpeedAttack(input:{weapon:WeaponInstance; chosenAttackInstanceId:string;
  fullAttack:boolean; fullAttackReceiptId:string; equivalentExtraAttackAlreadyGranted:boolean|null}):
  {kind:"extra";instanceId:string;fullAttackReceiptId:string;useFullBab:true}|{kind:"none"|"adjudication";code:string} {
  if(!input || !eligible(input.weapon) || input.weapon.instanceId!==input.chosenAttackInstanceId) return {kind:"none",code:"ineligible-instance"};
  if(input.weapon.properties.filter(p=>p.id==="speed").length!==1) return {kind:"none",code:"no-unique-speed"};
  if(input.fullAttack!==true) return {kind:"none",code:"not-full-attack"};
  if(input.equivalentExtraAttackAlreadyGranted===true) return {kind:"none",code:"equivalent-extra-attack"};
  if(input.equivalentExtraAttackAlreadyGranted!==false || !input.fullAttackReceiptId) return {kind:"adjudication",code:"missing-turn-evidence"};
  return {kind:"extra",instanceId:input.weapon.instanceId,fullAttackReceiptId:input.fullAttackReceiptId,useFullBab:true};
}
