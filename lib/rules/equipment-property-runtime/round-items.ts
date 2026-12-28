/** SRD 3.5 wondrous items + spell behavior, pinned local SRD shard.
 * Pure daily-round budget proposals; no mutation, clocks, rolls, equip, or UI.
 * Receipt and day IDs must originate from the authoritative host, not clients.
 */
export const ROUND_ITEMS={
  "boots-of-speed":{slot:"feet",maxRounds:10,priceCp:1200000,activationAction:"free"},
  "cloak-of-displacement-major":{slot:"shoulders",maxRounds:15,priceCp:5000000,activationAction:"standard"},
} as const;
export type RoundItemId=keyof typeof ROUND_ITEMS;
export type RoundItemLedger={
  itemId:RoundItemId; instanceId:string; contextId:string; dayId:string;
  /** Persisted consumed round receipts across encounters, saves and transfers. */
  chargedRoundIds:readonly string[];
  active:boolean;
  activeWearerId:string|null;
};
export type RoundItemEvidence={
  itemId:RoundItemId; instanceId:string; contextId:string; wearerId:string;
  slot:"feet"|"shoulders"; activeEquipped:boolean; melded:boolean;
  /** Slot identity chosen by host, never item display name. */
  equippedInstanceId:string;
  dayId:string; roundId:string; onOwnTurn:boolean; canAct:boolean;
  /** Present only after authoritative action economy validation. */
  actionAvailable:"free"|"standard"|"unavailable";
};
export type RoundItemDecision=
  | {kind:"ready";ledger:RoundItemLedger;remaining:number;actionCost:"free"|"standard";effectThisRound:boolean}
  | {kind:"rejected";code:string};
const reject=(code:string):RoundItemDecision=>({kind:"rejected",code});
const known=(id:string):id is RoundItemId=>Object.prototype.hasOwnProperty.call(ROUND_ITEMS,id);
function validLedger(l:RoundItemLedger):boolean {
  return Boolean(l&&known(l.itemId)&&l.instanceId&&l.contextId&&l.dayId&&typeof l.active==="boolean"&&
    Array.isArray(l.chargedRoundIds)&&l.chargedRoundIds.every(x=>typeof x==="string"&&x.length>0)&&
    new Set(l.chargedRoundIds).size===l.chargedRoundIds.length&&l.chargedRoundIds.length<=ROUND_ITEMS[l.itemId].maxRounds&&
    (l.active?Boolean(l.activeWearerId):l.activeWearerId===null));
}
function eligible(l:RoundItemLedger,e:RoundItemEvidence):boolean{
  return Boolean(validLedger(l)&&e&&e.itemId===l.itemId&&e.instanceId===l.instanceId&&
    e.contextId===l.contextId&&e.dayId===l.dayId&&e.roundId&&e.wearerId&&
    e.slot===ROUND_ITEMS[l.itemId].slot&&e.equippedInstanceId===l.instanceId&&
    e.activeEquipped===true&&e.melded===false);
}
function hasRound(l:RoundItemLedger,roundId:string):boolean{return l.chargedRoundIds.includes(roundId);}
function remaining(l:RoundItemLedger):number{return ROUND_ITEMS[l.itemId].maxRounds-l.chargedRoundIds.length;}
/** Charge once when effect begins/is used in a canonical round. Reactivation in
 * same round cannot consume again; changing context/wearer cannot reset ledger.
 * Host defines nonconsecutive round intervals and atomic action consumption.
 */
export function activateRoundItem(l:RoundItemLedger,e:RoundItemEvidence):RoundItemDecision {
  if(!eligible(l,e)||!e.onOwnTurn||!e.canAct)return reject("ineligible-equipment-or-turn");
  if(l.active&&l.activeWearerId!==e.wearerId)return reject("stale-active-wearer");
  if(l.active)return reject("already-active");
  const actionCost=ROUND_ITEMS[l.itemId].activationAction;
  if(e.actionAvailable==="unavailable"||(actionCost==="standard"&&e.actionAvailable!=="standard"))return reject("action-unavailable");
  if(!hasRound(l,e.roundId)&&remaining(l)<=0)return reject("daily-rounds-exhausted");
  const ledger={...l,active:true,activeWearerId:e.wearerId,chargedRoundIds:hasRound(l,e.roundId)?l.chargedRoundIds:[...l.chargedRoundIds,e.roundId]};
  return {kind:"ready",ledger,remaining:remaining(ledger),actionCost,effectThisRound:true};
}
/** Tick may happen on another actor's turn; roundId must be the same canonical
 * interval throughout the item wearer's round, not global "every turn" index. */
export function tickRoundItem(l:RoundItemLedger,e:RoundItemEvidence):RoundItemDecision{
  if(!eligible(l,e))return reject("ineligible-equipment");
  if(!l.active||l.activeWearerId!==e.wearerId)return reject("not-active-for-wearer");
  if(!hasRound(l,e.roundId)&&remaining(l)<=0){
    const ledger={...l,active:false,activeWearerId:null};
    return {kind:"ready",ledger,remaining:0,actionCost:"free",effectThisRound:false};
  }
  const ledger=hasRound(l,e.roundId)?l:{...l,chargedRoundIds:[...l.chargedRoundIds,e.roundId]};
  return {kind:"ready",ledger,remaining:remaining(ledger),actionCost:"free",effectThisRound:true};
}
/** Host stops effect on unequip, transfer, meld, or command without resetting
 * spent rounds. Explicit user deactivation action type is adjudicated by host;
 * this helper alone isn't evidence that a command was authorized. */
export function stopRoundItem(l:RoundItemLedger,reason:"unequipped"|"transfer"|"melded"|"authorized-command"):RoundItemLedger|null{
  if(!validLedger(l)||!["unequipped","transfer","melded","authorized-command"].includes(reason))return null;
  return {...l,active:false,activeWearerId:null};
}
/** Only a host-attested genuine new daily boundary may reset; resting,
 * changing arena/encounter, snapshot import, transfer and reload aren't it. */
export function resetRoundItemDay(l:RoundItemLedger,e:{contextId:string;oldDayId:string;newDayId:string;verifiedBoundary:boolean}):RoundItemLedger|null{
  if(!validLedger(l)||!e.verifiedBoundary||e.contextId!==l.contextId||e.oldDayId!==l.dayId||
      !e.newDayId||e.newDayId===l.dayId)return null;
  return {...l,dayId:e.newDayId,chargedRoundIds:[],active:false,activeWearerId:null};
}

/** Displacement does not hide the target; compare concealment-like miss chances,
 * never independent rolls for spell and cloak. True seeing suppresses only
 * displacement, not actual physical concealment. Other bypasses not modeled. */
export function displacementProjection(input:{cloakEffectActive:boolean;spellDisplacementActive:boolean;
  physicalConcealmentPercent:0|20|50;trueSeeing:boolean|null}):
  {kind:"ready";missChance:0|20|50;displacementPercent:0|50;doesNotHideTarget:true}|{kind:"adjudication"}{
  if(!input||typeof input.cloakEffectActive!=="boolean"||typeof input.spellDisplacementActive!=="boolean"||
      ![0,20,50].includes(input.physicalConcealmentPercent)||typeof input.trueSeeing!=="boolean")return {kind:"adjudication"};
  const displacementPercent=input.trueSeeing||(!input.cloakEffectActive&&!input.spellDisplacementActive)?0:50;
  return {kind:"ready",missChance:Math.max(displacementPercent,input.physicalConcealmentPercent) as 0|20|50,
    displacementPercent,doesNotHideTarget:true};
}
export type MovementMode="land"|"burrow"|"climb"|"fly"|"swim";
export function hasteBootsProjection(input:{bootsEffectActive:boolean;spellHasteActive:boolean;speedWeaponExtraAttack:boolean;
  slowActive:boolean|null;dexterityBonusDenied:boolean|null;
  /** Intrinsic normal movement before enhancement. Absent mode cannot be created. */
  baseSpeeds:Partial<Record<MovementMode,number>>;
  /** Current compatible enhancement only, not total projected speed. */
  existingEnhancement:Partial<Record<MovementMode,number>>;
}):{kind:"ready";attackBonus:0|1;dodgeAc:0|1;dodgeReflex:0|1;fullAttackAdditional:0|1;
  movementEnhancement:Partial<Record<MovementMode,number>>;grantsExtraAction:false}|{kind:"adjudication";code:string}{
  if(!input||typeof input.bootsEffectActive!=="boolean"||typeof input.spellHasteActive!=="boolean"||
    typeof input.speedWeaponExtraAttack!=="boolean"||typeof input.slowActive!=="boolean"||
    typeof input.dexterityBonusDenied!=="boolean"||!input.baseSpeeds||!input.existingEnhancement)return {kind:"adjudication",code:"unknown-state"};
  const active=input.bootsEffectActive||input.spellHasteActive;
  if(active&&input.slowActive)return {kind:"adjudication",code:"resolve-haste-slow-counterspell"};
  const movementEnhancement:Partial<Record<MovementMode,number>>={};
  for(const mode of ["land","burrow","climb","fly","swim"] as const){
    const base=input.baseSpeeds[mode];if(base===undefined)continue;
    const existing=input.existingEnhancement[mode];
    if(!Number.isFinite(base)||base<0||existing===undefined||!Number.isFinite(existing)||existing<0)return {kind:"adjudication",code:"unverified-speed"};
    movementEnhancement[mode]=Math.max(existing,active?Math.min(30,base):0);
  }
  return {kind:"ready",attackBonus:active?1:0,dodgeAc:active&&!input.dexterityBonusDenied?1:0,
    dodgeReflex:active&&!input.dexterityBonusDenied?1:0,
    fullAttackAdditional:active||input.speedWeaponExtraAttack?1:0,movementEnhancement,grantsExtraAction:false};
}

/** V0 preview: Keen may only be on a piercing or slashing weapon.
 * Does not alter purchased item, price/refund, or existing bonuses.
 */
export function keenCompatibility(damageTypes:readonly string[]|null):"compatible"|"incompatible"|"adjudication"{
  if(!damageTypes||damageTypes.length===0||!damageTypes.every(t=>["slashing","piercing","bludgeoning"].includes(t)))return "adjudication";
  // Mixed damage mode requires host to prove chosen attack mode; the item-level
  // compatibility only asserts at least one legal piercing/slashing attack.
  return damageTypes.includes("slashing")||damageTypes.includes("piercing")?"compatible":"incompatible";
}

/** Project one d100 prompt only after the ordinary attack hit test. Public
 * inputs are owner-scoped and must not disclose hidden recipient or source.
 * Host rolls and logs the result, not client-supplied percentile. */
export function describeMissChanceRoll(input:{attackHit:boolean; publiclyTargetable:boolean; mayDiscloseChance:boolean;
  missChance:0|20|50; attackActionId:string}):
  {kind:"none"}|{kind:"private-host-resolution"}|{kind:"prompt";dieSides:100;threshold:20|50;attackActionId:string;titlePt:string;descriptionPt:string} {
  if(!input?.attackHit||!input.missChance||!input.attackActionId)return {kind:"none"};
  if(input.publiclyTargetable!==true||input.mayDiscloseChance!==true||![20,50].includes(input.missChance))return {kind:"private-host-resolution"};
  return {kind:"prompt",dieSides:100,threshold:input.missChance,attackActionId:input.attackActionId,
    titlePt:"Chance de erro",descriptionPt:`Role 1d100: 1–${input.missChance} erra; ${input.missChance+1}–100 mantém o acerto.`};
}
export function resolveMissChanceRoll(input:{attackHit:boolean;missChance:0|20|50;
  attackActionId:string;receipt:{attackActionId:string;verified:boolean;percentile:number}|null}):
  {kind:"miss"|"hit";cause:"attack"|"miss-chance"|"confirmed-attack"}|{kind:"adjudication"} {
  if(!input||typeof input.attackHit!=="boolean"||![0,20,50].includes(input.missChance)||!input.attackActionId)
    return {kind:"adjudication"};
  if(!input.attackHit)return {kind:"miss",cause:"attack"};
  if(input.missChance===0)return {kind:"hit",cause:"confirmed-attack"};
  const receipt=input.receipt;
  if(!receipt||receipt.verified!==true||receipt.attackActionId!==input.attackActionId||
      !Number.isInteger(receipt.percentile)||receipt.percentile<1||receipt.percentile>100)return {kind:"adjudication"};
  return receipt.percentile<=input.missChance?{kind:"miss",cause:"miss-chance"}:{kind:"hit",cause:"confirmed-attack"};
}
