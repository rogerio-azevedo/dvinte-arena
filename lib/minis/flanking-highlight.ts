import { computeHiddenEnemyIdsForTeam } from "@/lib/rules/combat-vision";
import { getVisibleFlankingHints } from "@/lib/rules/combat/engine";
import type { CombatState, Team } from "@/lib/rules/types";
import type { ViewerVisionProjection } from "@/lib/rules/vision";
import { resolveTokenVisionDisplay } from "./cloud-of-war";

/** Board hints never derive redacted enemy capabilities on the client. For an
 * authoritative local/GM state derive directly from the same engine predicate.
 * During a walk, suppress pairs involving the animating token rather than
 * reveal the future position or use an obsolete pair. */
export function resolveBoardFlankedIds(input: {
  combat: CombatState;
  vision?: ViewerVisionProjection | null;
  viewerTeam?: Team;
  gm?: boolean;
  defeatedIds?: readonly string[];
  movingId?: string;
  renderedVisibleIds?: ReadonlySet<string>;
}): Set<string> {
  const { combat, vision, viewerTeam = "party", gm, movingId } = input;
  if (combat.status !== "active" || !combat.map || !Array.isArray(combat.combatants)) return new Set();
  const defeated = new Set(input.defeatedIds ?? []);
  const hidden = combat.flankingHints === undefined && !gm
    ? computeHiddenEnemyIdsForTeam(combat, viewerTeam)
    : new Set<string>();
  const visibleIds = new Set(combat.combatants.filter(c =>
    !hidden.has(c.id) && !defeated.has(c.id) && Array.isArray(c.conditions) && c.position &&
    typeof c.size === "string" && !c.conditions.includes("dead") &&
    c.hp > -10 && !(c.kind === "monster" && c.hp <= 0) &&
    (!input.renderedVisibleIds || input.renderedVisibleIds.has(c.id)) &&
    resolveTokenVisionDisplay(c, vision, combat.map, viewerTeam).visible,
  ).map(c => c.id));
  const hints = combat.flankingHints ?? getVisibleFlankingHints(combat, visibleIds);
  return new Set(hints.filter(hint =>
    visibleIds.has(hint.targetId) && visibleIds.has(hint.attackerId) && visibleIds.has(hint.allyId) &&
    movingId !== hint.targetId && movingId !== hint.attackerId && movingId !== hint.allyId,
  ).map(hint => hint.targetId));
}
