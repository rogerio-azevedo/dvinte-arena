/** Pure equipment compatibility proposal for Polymorph, based on SRD 3.5
 * Polymorph equipment/SRD inappropriate weapon size and WotC 3.5 FAQ
 * 30 June 2008 p.86. Not a replacement for Wild Shape's own lifecycle.
 */
export type Size="fine"|"diminutive"|"tiny"|"small"|"medium"|"large"|"huge"|"gargantuan"|"colossal";
const SIZES:readonly Size[]=["fine","diminutive","tiny","small","medium","large","huge","gargantuan","colossal"];
export type Effort="light"|"one-handed"|"two-handed";
const EFFORT:readonly Effort[]=["light","one-handed","two-handed"];
export type WeaponEvidence={
  instanceId:string; wearerId:string; originalSize:Size; originalEffort:Effort;
  activeEquipped:boolean; manufactured:boolean; melee:boolean;
  /** Server verified profile belonging to the exact instance, not monster template. */
  verifiedAttackProfileId:string;
  heldHands:readonly string[];
  /** Original weapon damage and property identifiers remain attached to instance. */
  damageDice:string; propertyIds:readonly string[];
};
export type EquipmentEvidence={
  instanceId:string; wearerId:string; kind:"armor"|"shield"|"magic-clothing"|"magic-jewelry"|"other";
  activeEquipped:boolean;
  /** Curated fit proof after transformation, not inferred by creature type. */
  fit:"compatible"|"incompatible"|"unknown";
};
export type FormEvidence={
  source:"polymorph"|"wild-shape"|"other";
  wearerId:string; formSize:Size;
  /** Explicit anatomical hands of current form; no inference from token. */
  handSlots:readonly string[]|null;
};
type MeldDecision={kind:"melded";code:string}|{kind:"adjudication";code:string};
export function projectPolymorphWeapon(form:FormEvidence,w:WeaponEvidence):
  | {kind:"retained";instanceId:string;attackProfileId:string;weaponSize:Size;effort:Effort;sizeAttackPenalty:number;damageDice:string;propertyIds:readonly string[];heldHands:readonly string[]}
  | MeldDecision {
  if(form.source!=="polymorph")return {kind:"adjudication",code:"use-source-specific-equipment-mask"};
  if(!w||!w.instanceId||w.wearerId!==form.wearerId||w.activeEquipped!==true||
      w.manufactured!==true||w.melee!==true||!w.verifiedAttackProfileId||!w.damageDice||!Array.isArray(w.propertyIds)||
      !Array.isArray(w.heldHands))return {kind:"adjudication",code:"unverified-instance"};
  if(!form.handSlots)return {kind:"adjudication",code:"unknown-form-hands"};
  if(form.handSlots.length===0)return {kind:"melded",code:"form-cannot-wield"};
  const wearerSize=SIZES.indexOf(form.formSize);const weaponSize=SIZES.indexOf(w.originalSize);
  const originalEffort=EFFORT.indexOf(w.originalEffort);
  if(wearerSize<0||weaponSize<0||originalEffort<0)return {kind:"adjudication",code:"unknown-size-or-effort"};
  const difference=weaponSize-wearerSize;
  const effort=EFFORT[originalEffort+difference];
  if(!effort)return {kind:"melded",code:"weapon-size-unwieldable"};
  if(new Set(w.heldHands).size!==w.heldHands.length||w.heldHands.some(h=>!form.handSlots?.includes(h))||
      w.heldHands.length!==(effort==="two-handed"?2:1))return {kind:"adjudication",code:"choose-valid-hands"};
  return {kind:"retained",instanceId:w.instanceId,attackProfileId:w.verifiedAttackProfileId,
    weaponSize:w.originalSize,effort,sizeAttackPenalty:difference===0?0:-2*Math.abs(difference),damageDice:w.damageDice,
    propertyIds:[...w.propertyIds],heldHands:[...w.heldHands]};
}
export function projectPolymorphWornEquipment(form:FormEvidence,item:EquipmentEvidence):
  {kind:"retained";instanceId:string}|MeldDecision {
  if(form.source!=="polymorph")return {kind:"adjudication",code:"use-source-specific-equipment-mask"};
  if(!item||!item.instanceId||item.wearerId!==form.wearerId||item.activeEquipped!==true)return {kind:"adjudication",code:"unverified-instance"};
  if(item.fit==="incompatible")return {kind:"melded",code:"incompatible-fit"};
  if(item.fit!=="compatible")return {kind:"adjudication",code:"unknown-fit"};
  if(!["armor","shield","magic-clothing","magic-jewelry","other"].includes(item.kind))return {kind:"adjudication",code:"unknown-item-kind"};
  // Host must establish fit without resizing armor/shield. Magic clothing/jewelry
  // may adjust to compatible anatomy; unknown or incompatible anatomy stays fail-closed.
  return {kind:"retained",instanceId:item.instanceId};
}
export type NaturalSlot={
  slotId:string; attackProfileId:string; limb:"hand"|"other";
  /** Exact anatomical hand, never assume presence/slot from creature class. */
  handId?:string;
};
export function mixedFullAttackNaturalCandidates(input:{
  manufacturedWeaponRetained:boolean; occupiedHands:readonly string[];
  naturalSlots:readonly NaturalSlot[]; hasMultiattack:boolean;
}):{kind:"ready";secondary:readonly {slotId:string;attackProfileId:string;attackPenalty:-5|-2;strengthMultiplier:0.5}[]}
  |{kind:"adjudication";code:string} {
  if(!input||!input.manufacturedWeaponRetained||!Array.isArray(input.occupiedHands)||!Array.isArray(input.naturalSlots)||
      typeof input.hasMultiattack!=="boolean"||input.occupiedHands.length===0)return {kind:"adjudication",code:"unverified-mixed-attack"};
  const handSlots=input.naturalSlots.filter(s=>s.limb==="hand");
  if(new Set(handSlots.map(s=>s.handId)).size!==handSlots.length||new Set(input.occupiedHands).size!==input.occupiedHands.length||
      new Set(input.naturalSlots.map(s=>s.slotId)).size!==input.naturalSlots.length||
      input.naturalSlots.some(s=>!s.slotId||!s.attackProfileId||!["hand","other"].includes(s.limb)||(s.limb==="hand"&&!s.handId))){
    return {kind:"adjudication",code:"ambiguous-natural-slots"};
  }
  return {kind:"ready",secondary:input.naturalSlots.filter(s=>s.limb!=="hand"||!input.occupiedHands.includes(s.handId!))
    .map(s=>({slotId:s.slotId,attackProfileId:s.attackProfileId,attackPenalty:input.hasMultiattack?-2:-5,strengthMultiplier:0.5}))};
}
