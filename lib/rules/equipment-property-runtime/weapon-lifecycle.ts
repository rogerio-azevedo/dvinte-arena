import type { Combatant,CombatState,HeroVitals } from "../types";
import { hasCondition,syncVitalConditions } from "../conditions";
import { syncNegativeLevelHpShift } from "../spells/p1b-rules";
import { activeNegativeLevels } from "../negative-levels";
import { hasAntimagicSuppressionAt } from "../flight";
import { evaluateAlignmentWielding,type WeaponProperty } from "./weapon-v2";
import { alignmentTags,validWeaponV2Certificate } from "./weapon-v2-runtime";
import { mercifulCommandOption } from "./weapon-v9-runtime";
import { ELEMENT_COMMAND_LABEL,WEAPON_PROPERTY_RUNTIME_VERSION,elementCommandEnergy,isElementCommandProperty,sanitizeWeaponAlignmentHpDelta,sanitizeWeaponElementCommands,weaponAlignmentVitalsHpDelta,weaponElementIsArmed,type ElementCommandProperty,type WeaponAlignmentSource } from "./weapon-property-state";

const aligned = {"ability-weap-holy":"holy","ability-weap-unholy":"unholy","ability-weap-axiomatic":"axiomatic","ability-weap-anarchic":"anarchic"} as const;
function equippedCertificate(actor:Combatant) {
  const matches=actor.attacks.filter(a=>a.id===actor.weaponItemId&&a.kind==="melee");
  return matches.length===1 ? validWeaponV2Certificate(actor,matches[0]!) : undefined;
}
function currentSources(actor:Combatant,suppressed:boolean):WeaponAlignmentSource[] {
  if(actor.weaponPropertyRuntimeVersion!==WEAPON_PROPERTY_RUNTIME_VERSION||suppressed||hasCondition(actor,"dead")||actor.hp<=-10||
     actor.undead||actor.construct||/\b(undead|construct)\b/i.test(actor.creatureType??"")||
     !Number.isSafeInteger(actor.hitDiceCount)||(actor.hitDiceCount??0)<1||!actor.alignment)return [];
  const cert=equippedCertificate(actor);
  if(!cert)return [];
  const properties=cert.propertyIds.flatMap((p):WeaponProperty[]=>Object.prototype.hasOwnProperty.call(aligned,p)?[{id:aligned[p as keyof typeof aligned]}]:[]);
  // These are alignment incompatibility, not negative-energy drain: the SRD
  // specifically says they cannot be overcome while wielding (even Restoration).
  return evaluateAlignmentWielding([{instanceId:cert.instanceId,activeEquipped:true,wielded:true,manufacturedMelee:true,properties}],alignmentTags(actor)).negativeLevelSources;
}
/** Recompute from equipment evidence, not a decrementable counter. No mutation to
 * experience, character level, or the unrelated negativeLevels scalar. */
export function reconcileWeaponAlignmentSources(actor:Combatant,suppressed=false):boolean {
  if(actor.weaponPropertyRuntimeVersion!==WEAPON_PROPERTY_RUNTIME_VERSION)return false;
  const next=currentSources(actor,suppressed);
  const previous=actor.weaponAlignmentSources??[];
  const changed=JSON.stringify(previous)!==JSON.stringify(next);
  if(!changed&&!actor.weaponAlignmentHpDeltaApplied&&!next.length)return false;
  if(next.length)actor.weaponAlignmentSources=next;
  else delete actor.weaponAlignmentSources;
  const {hpDelta:actualDiff}=syncNegativeLevelHpShift(actor);
  // Negative levels equal to reliable HD are fatal, not permanent level loss.
  // Death never auto-reverses when the weapon is dropped or suppressed.
  if(next.length&&actor.hitDiceCount&&activeNegativeLevels(actor)>=actor.hitDiceCount&&!hasCondition(actor,"dead")){
    actor.hp=Math.min(-10,actor.hp);syncVitalConditions(actor);
  }
  return JSON.stringify(previous)!==JSON.stringify(next)||actualDiff!==0;
}
export function reconcileWeaponAlignmentInCombat(state:Pick<CombatState,"map"|"combatants">):void {
  for(const actor of state.combatants){
    if(actor.weaponPropertyRuntimeVersion!==WEAPON_PROPERTY_RUNTIME_VERSION)continue;
    reconcileWeaponAlignmentSources(actor,hasAntimagicSuppressionAt(state,actor));
  }
}
/** Settle a saved effective HP against the current authentic wielding evidence.
 * Convert prior equipment delta to neutral HP first, then apply the live delta
 * once. Base/spell levels and death conditions remain separate. */
export function hydrateWeaponPropertyVitals(actor:Combatant,vitals:HeroVitals):void {
  const commands=sanitizeWeaponElementCommands(vitals.weaponElementCommands);
  const priorDelta=weaponAlignmentVitalsHpDelta(vitals);
  if(actor.weaponPropertyRuntimeVersion!==WEAPON_PROPERTY_RUNTIME_VERSION){
    if(!priorDelta&&!commands.length)return;
    // Carry explicit state through an unequipped encounter; it cannot invent
    // an eligible weapon. A later exact instance reacquires its prior command.
    actor.weaponPropertyRuntimeVersion=WEAPON_PROPERTY_RUNTIME_VERSION;
  }
  if(commands.length)actor.weaponElementCommands=commands;
  else delete actor.weaponElementCommands;
  if(!priorDelta&&!actor.weaponAlignmentHpDeltaApplied&&!currentSources(actor,false).length)return;
  // Establish the correct starting HP BEFORE reconciliation, to avoid a
  // transient false death when reloading an already-penalized dying creature.
  if(!hasCondition(actor,"dead")&&vitals.currentHp>-10){
    actor.hp=Math.min(actor.maxHp,vitals.currentHp-priorDelta+sanitizeWeaponAlignmentHpDelta(actor.weaponAlignmentHpDeltaApplied));
  }
  reconcileWeaponAlignmentSources(actor,false);
  if(!hasCondition(actor,"dead"))syncVitalConditions(actor);
}
/** Arena explicitly starts a fresh fight (HP/slots reset) while the same run
 * retains command selection; no carry into a different owner, build, or run. */
export function carryWeaponElementCommands(previous:CombatState|undefined,party:Combatant[]):void {
  if(!previous)return;
  for(const actor of party){
    const prior=previous.combatants.find(c=>c.id===actor.id&&c.ownerId===actor.ownerId&&c.weaponPropertyRuntimeVersion===WEAPON_PROPERTY_RUNTIME_VERSION);
    const commands=sanitizeWeaponElementCommands(prior?.weaponElementCommands);
    if(!commands.length)continue;
    actor.weaponPropertyRuntimeVersion=WEAPON_PROPERTY_RUNTIME_VERSION;
    actor.weaponElementCommands=commands;
  }
}
export function weaponElementCommandOptions(actor:Combatant):{instanceId:string;propertyId:ElementCommandProperty;armed:boolean}[] {
  if(actor.weaponPropertyRuntimeVersion!==WEAPON_PROPERTY_RUNTIME_VERSION)return [];
  const cert=equippedCertificate(actor);
  const merciful=mercifulCommandOption(actor);
  const properties=(cert?.propertyIds??[]) as readonly string[];
  const elemental=cert?properties.filter(isElementCommandProperty).filter(p=>properties.filter(q=>isElementCommandProperty(q)&&elementCommandEnergy(p)===elementCommandEnergy(q)).length===1).map(propertyId=>({instanceId:cert.instanceId,propertyId,armed:!weaponElementIsArmed(actor,cert.instanceId,propertyId)})):[];
  return [...elemental,...(merciful?[merciful]:[])];
}
export function executeWeaponElementCommand(actor:Combatant,instanceId:string,propertyId:unknown,armed:boolean):string|null {
  if(!isElementCommandProperty(propertyId)||!weaponElementCommandOptions(actor).some(c=>c.instanceId===instanceId&&c.propertyId===propertyId&&c.armed===armed))return null;
  const commands=sanitizeWeaponElementCommands(actor.weaponElementCommands).filter(c=>c.instanceId!==instanceId||c.propertyId!==propertyId);
  if(commands.length>=64)return null;
  actor.weaponElementCommands=[...commands,{instanceId,propertyId,armed}];
  return `${ELEMENT_COMMAND_LABEL[propertyId]}: ${armed?"ativada":"desativada"}.`;
}
