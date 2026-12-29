import type { CharacterBuild, CombatState } from "../rules/types";
import { resolveCombatConsumableFromInstance } from "../rules/spells/consumables";
import { exactCombatConsumable,type SpellTriggerHostWitness,type SpellTriggerRequest } from "../rules/spells/spell-trigger-authorization";
import { executeDetachedHellfireWandEnlarge } from "../rules/combat/engine";
import { summarizeBuild } from "./build-character";

/** Detached synthetic training witness. No public API consumes this object.
 * A future real host must load the build and clock from its own authoritative
 * record, rather than any player-provided snapshot. Only the explicit Deceive
 * Item Take 10 path is supported; no magic-list, d20 or dynamic skill claims. */
export function certifyHellfireWandPractice(build:CharacterBuild,state:CombatState,request:SpellTriggerRequest,gameSeconds:number):SpellTriggerHostWitness|null {
  if(state.weaponThrowingPractice!==true||state.status!=="active"||!build.ownerId||request.ownerId!==build.ownerId||request.actorId!==build.id||!request.runId) return null;
  const actor=state.combatants.find(c=>c.id===build.id&&c.ownerId===build.ownerId);
  if(!actor||actor.activeEffects?.length||actor.abilityDamage&&Object.values(actor.abilityDamage).some(Boolean)||actor.abilityDrain&&Object.values(actor.abilityDrain).some(Boolean)||actor.negativeLevels||actor.activeTransformation||actor.meldedEquipment) return null;
  const rows=(build.inventoryInstances??[]).filter(i=>i.instanceId===request.instanceId);
  if(rows.length!==1) return null;
  const row=rows[0]!;
  if(!row.identified||row.boundSlot||row.resolved?.magical!==true||row.resolved.consumable!==true||row.resolved.baseId!=="magic-missile"||!Number.isInteger(row.charges)||!Number.isInteger(row.maxCharges))return null;
  const canonical = resolveCombatConsumableFromInstance(row), live=exactCombatConsumable(actor.consumableInstances??[],request.instanceId,request.itemId);
  if(!canonical||!live||canonical.kind!=="wand"||canonical.spellId!=="magic-missile"||canonical.casterLevel!==5||canonical.itemId!==live.itemId||canonical.casterLevel!==live.casterLevel||canonical.spellId!==live.spellId||canonical.maxCharges!==live.maxCharges||live.charges>canonical.charges)return null;
  const summary=summarizeBuild(build),umd=summary.skills.find(s=>s.id==="use-magic-device");
  const inv=summary.invokingProgression;
  if(!umd||!inv||inv.realWarlockLevel!==actor.warlockClassLevel||inv.hellfireWarlockLevel!==actor.hellfireWarlockLevel||summary.scores.cha!==actor.abilities.cha)return null;
  return {runId:request.runId,actorId:actor.id,ownerId:build.ownerId,heldInstanceId:request.instanceId,identified:true,verifiedCatalogItemId:canonical.itemId,verifiedSpellId:canonical.spellId,verifiedCasterLevel:canonical.casterLevel,spellListKeys:[],warlockClassLevel:inv.realWarlockLevel,umdRanks:umd.ranks,umdModifier:umd.total,gameSeconds,unavailableUntilByInstance:{}};
}

/** Internal fixture-facing caller derives the witness from the build in the
 * same operation. Never let a player supply skill/list/charge proof as JSON.
 * The caller must supply a host-owned build/run/clock and persist the detached
 * receipt before permitting another turn/hand operation. No UI/API is wired. */
export function executeCertifiedHellfireWandPractice(build:CharacterBuild,state:CombatState,input:Omit<Parameters<typeof executeDetachedHellfireWandEnlarge>[1],"witness">,gameSeconds:number){
  const witness=certifyHellfireWandPractice(build,state,input.request,gameSeconds);
  if(!witness)throw Error("Varinha sem certificação de treino.");
  return executeDetachedHellfireWandEnlarge(state,{...input,witness});
}
