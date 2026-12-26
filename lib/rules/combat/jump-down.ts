import { hasAntimagicSuppressionAt, hasFeatherFallActive } from "../flight";
import { elevationAt, parseCellKey } from "../terrain";
import type { CombatState, Combatant, TerrainEdge } from "../types";

/** A descida deliberada só se beneficia de Queda Suave se a trajetória inteira
 * estiver livre de supressão (amostra conservadora nas duas células). */
export function jumpDownFeatherFall(
  state: Pick<CombatState, "map" | "combatants">,
  actor: Combatant,
  edge: TerrainEdge,
): boolean {
  if (!hasFeatherFallActive(actor)) return false;
  const to = parseCellKey(edge.to, state.map);
  if (!to) return false;
  const fromHeight = elevationAt(state.map, actor.position);
  const toHeight = elevationAt(state.map, to);
  for (let z = toHeight; z <= fromHeight; z++) {
    if (hasAntimagicSuppressionAt(state, actor, to, z)) return false;
  }
  return !hasAntimagicSuppressionAt(state, actor, actor.position, fromHeight);
}
