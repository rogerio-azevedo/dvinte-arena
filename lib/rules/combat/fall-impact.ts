import { hasCondition } from "../conditions";
import { canOccupySpace3D, computeFlightFallDamageDice, hasFeatherFallActive } from "../flight";
import { keyOf } from "../grid";
import { combatantElevationFeet, elevationAt, footprintCells, isCombatantAirborne } from "../terrain";
import type { ArenaMap, CombatState, Combatant, Position, Size } from "../types";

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

/** Terrain-only projection safe for UI: no combatant list or victim identities.
 * The resolver still checks occupancy and legal nearby accommodation independently.
 */
export interface FallImpactFootprint {
  ground: number;
  cells: Position[];
  heightFeet: number;
  impactDice: number;
}

export function fallImpactFootprint(
  map: ArenaMap,
  faller: Pick<Combatant, "id" | "size" | "incorporeal">,
  origin: Position,
  fromElevation: number,
): FallImpactFootprint | null {
  if (faller.incorporeal) return null;
  const ground = elevationAt(map, origin);
  const heightFeet = fromElevation - ground;
  const impactDice = fallImpactDice(heightFeet, faller.size);
  if (impactDice <= 0) return null;
  const terrainOnly = { map, combatants: [] };
  // Both envelopes bound the uninterrupted vertical column. Mixed surfaces,
  // walls, solid obstacles and insufficient ceilings cannot fabricate impact.
  const top = canOccupySpace3D(terrainOnly, faller, origin, fromElevation);
  const bottom = canOccupySpace3D(terrainOnly, faller, origin, ground);
  if (!top.ok || !bottom.ok || !bottom.grounded) return null;
  return { ground, cells: footprintCells(origin, faller.size), heightFeet, impactDice };
}

/** A conditional preview, not a promise that a fall or damage will occur.
 * In particular, magic may preserve flight after changing to a terrestrial form.
 */
export function previewWildShapeImpact(
  map: ArenaMap,
  actor: Combatant,
  form: { size: Size; flySpeed?: number },
): FallImpactFootprint | null {
  if (form.flySpeed || !isCombatantAirborne(map, actor) || hasFeatherFallActive(actor)) return null;
  return fallImpactFootprint(map, { id: actor.id, size: form.size, incorporeal: actor.incorporeal },
    actor.position, combatantElevationFeet(map, actor));
}

/** Victim selection is server/engine-only: never expose its list to UI. */
export function fallImpactProjection(
  state: Pick<CombatState, "map" | "combatants">,
  faller: Combatant,
  origin: Position,
  fromElevation: number,
): { ground: number; cells: Position[]; targets: Combatant[] } | null {
  const footprint = fallImpactFootprint(state.map, faller, origin, fromElevation);
  if (!footprint) return null;
  const { ground, cells } = footprint;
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
