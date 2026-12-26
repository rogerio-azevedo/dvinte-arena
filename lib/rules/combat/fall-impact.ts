import { hasCondition } from "../conditions";
import { canOccupySpace3D, computeFlightFallDamageDice } from "../flight";
import { keyOf } from "../grid";
import { combatantElevationFeet, elevationAt, footprintCells, isCombatantAirborne } from "../terrain";
import type { CombatState, Combatant, Position, Size } from "../types";

const SIZE_ORDER: Size[] = ["fine", "diminutive", "tiny", "small", "medium", "large", "huge", "gargantuan", "colossal"];

/** DVinte optional rule; not the official rule for falling objects. */
export function fallImpactDice(heightFeet: number, size: Size): number {
  const multiplier = size === "colossal" ? 4 : size === "gargantuan" ? 3 : size === "huge" ? 2 : 1;
  return Math.min(20, computeFlightFallDamageDice(heightFeet) * multiplier);
}

export function fallImpactReflexDc(faller: Size, target: Size): number {
  return Math.min(21, 15 + 2 * Math.max(0, SIZE_ORDER.indexOf(faller) - SIZE_ORDER.indexOf(target)));
}

export function isSmallerImpactTarget(faller: Size, target: Size): boolean {
  return SIZE_ORDER.indexOf(target) < SIZE_ORDER.indexOf(faller);
}

/** Only the directly intercepted, supported ground footprint is eligible.
 * Physical overlap at altitude is checked by the flight engine; for the
 * initial MVP mixed-height terrain/solid/ceilings are rejected for impact.
 * Do not expose this list to the client: its combat snapshot may be partial.
 */
export function fallImpactProjection(
  state: Pick<CombatState, "map" | "combatants">,
  faller: Combatant,
  origin: Position,
  fromElevation: number,
): { ground: number; cells: Position[]; targets: Combatant[] } | null {
  if (faller.incorporeal) return null;
  const ground = elevationAt(state.map, origin);
  if (fallImpactDice(fromElevation - ground, faller.size) <= 0) return null;
  const terrainOnly = { map: state.map, combatants: [] };
  // These two envelopes bound the entire uninterrupted vertical column:
  // terrain solids are bottom-supported, ceilings constrain the upper bound.
  const top = canOccupySpace3D(terrainOnly, faller, origin, fromElevation);
  const bottom = canOccupySpace3D(terrainOnly, faller, origin, ground);
  if (!top.ok || !bottom.ok || !bottom.grounded) return null;
  const cells = footprintCells(origin, faller.size);
  const keys = new Set(cells.map(keyOf));
  const targets = state.combatants
    .filter((target) => target.id !== faller.id && !target.incorporeal
      && !hasCondition(target, "dead") && target.hp > -10
      && !isCombatantAirborne(state.map, target)
      && combatantElevationFeet(state.map, target) === ground
      && footprintCells(target.position, target.size).some(cell => keys.has(keyOf(cell))))
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return { ground, cells, targets };
}
