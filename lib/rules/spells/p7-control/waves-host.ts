import type { CombatAction, Combatant, CombatState, Position } from "../../types";
import { combatantElevationFeet, combatDistanceFeet, elevationAt } from "../../terrain";
import { addCondition, removeCondition } from "../../conditions";
import { collectConeTargetsIncludingAllies, isCombatantDeadOrDestroyed } from "../p6-damage/shared";
import type { SpellDef } from "../catalog";
import { evaluateP7TargetImmunity } from "./immunities-and-consent";
import { evaluateFatigueExhaustionTransition } from "./effects-and-recovery";
import { P7_CONTROL_SPECS } from "./specs";
import type { P7WavesSpellId } from "./runtime-ids";

export function p7WavesDirection(state: CombatState, actor: Combatant, action: CombatAction): {position: Position; elevation: number} | null {
  const focus = state.combatants.find(c => c.id === action.targetId);
  if (action.targetId && !focus) return null;
  if (focus && action.destination) return null;
  const position = focus?.position ?? action.destination;
  if (!position || (position.x === actor.position.x && position.y === actor.position.y)) return null;
  return { position, elevation: focus ? combatantElevationFeet(state.map, focus) : action.destinationElevationFeet ?? elevationAt(state.map, position) };
}

/** Host truth only. Do not remove allies or hidden creatures, or retarget after RM. */
export function collectP7WavesVictims(
  state: CombatState, actor: Combatant, spell: SpellDef, action: CombatAction,
  snapshotTargetIds?: readonly string[],
): Combatant[] {
  if (snapshotTargetIds) return snapshotTargetIds.map(id => state.combatants.find(c => c.id === id))
    .filter((c): c is Combatant => !!c && c.id !== actor.id && !isCombatantDeadOrDestroyed(c));
  const direction = p7WavesDirection(state, actor, action);
  if (!direction) return [];
  const length = spell.id === "waves-of-fatigue" ? 30 : 60;
  return collectConeTargetsIncludingAllies({ state, actor, towardPosition: direction.position, towardElevationFeet: direction.elevation,
    lengthFeet: length, perception: { verifiedByHost: true, viewerActorId: actor.id, visionRevision: "1", perceivedCombatantIds: state.combatants.map(c => c.id) } })
    .map(hit => hit.combatant).filter(c => combatDistanceFeet(state, actor, c) <= length);
}

export function p7WavesImmunity(state: CombatState, actor: Combatant, target: Combatant, id: P7WavesSpellId): string | null {
  if (target.hasNoConScore) return "criatura sem Constituição";
  const result = evaluateP7TargetImmunity({ state, actor, target, spec: P7_CONTROL_SPECS[id] });
  return result.immune ? result.reasonPt ?? "imune" : null;
}

/** Instantaneous: raw persistent conditions, never a time-limited/dispel target. */
export function applyP7WavesCondition(target: Combatant, spellId: P7WavesSpellId): boolean {
  const resolution = evaluateFatigueExhaustionTransition({ spellId, target });
  if (!resolution.applied) return false;
  for (const condition of resolution.conditionsToRemove) removeCondition(target, condition);
  for (const condition of resolution.conditionsToAdd) addCondition(target, condition);
  return true;
}
