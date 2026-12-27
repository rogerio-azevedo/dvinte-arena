import { elevationAt } from "@/lib/rules/terrain";
import type { Combatant, CombatState, LastMove, Position, Team } from "@/lib/rules/types";

export function showsHpBar(team: Team, viewerTeam: Team = "party"): boolean {
  return team === viewerTeam;
}

/** Presentation-only: a masked incapacitated enemy is not a confirmed corpse. */
export function isDefeatedForDisplay(combatant: Combatant): boolean {
  if (combatant.conditions.includes("dead") || combatant.hp <= -10) return true;
  const livingDown = Boolean(combatant.restraint) || combatant.conditions.some((condition) =>
    ["sleeping", "unconscious", "dying", "stable", "petrified", "paralyzed", "prone", "grappled", "disabled"].includes(condition));
  return combatant.kind === "monster" && combatant.hp <= 0 && !livingDown;
}

export function withDisplayedHp(
  combat: CombatState,
  hpShown: Record<string, number>,
): CombatState {
  if (Object.keys(hpShown).length === 0) return combat;
  return {
    ...combat,
    combatants: combat.combatants.map((combatant) =>
      hpShown[combatant.id] === undefined ? combatant : { ...combatant, hp: hpShown[combatant.id]! },
    ),
  };
}

export function withDisplayedPositions(
  combat: CombatState,
  positions: Record<string, Position>,
  lastMove: LastMove | undefined,
  elevations: Record<string, number> = {},
): CombatState {
  if (
    Object.keys(positions).length === 0 &&
    Object.keys(elevations).length === 0 &&
    lastMove === combat.lastMove
  ) {
    return combat;
  }
  return {
    ...combat,
    lastMove,
    combatants: combat.combatants.map((combatant) => {
      const nextPos = positions[combatant.id];
      const nextElev = elevations[combatant.id];
      if (nextPos === undefined && nextElev === undefined) return combatant;
      const pos = nextPos ?? combatant.position;
      if (nextElev === undefined) return { ...combatant, position: pos };
      const surf = elevationAt(combat.map, pos);
      const flight =
        nextElev <= surf
          ? undefined
          : combatant.flight
            ? { ...combatant.flight, elevationFeet: nextElev }
            : {
                schemaVersion: 1 as const,
                mode: "flying" as const,
                elevationFeet: nextElev,
                headingDeg: Math.round((combatant.facing ?? 0) / 45) * 45 % 360,
                forwardMovedThisTurnFeet: 0,
                levelFeetSinceDescent: 0,
                straightFeetSinceTurn: 0,
              };
      return { ...combatant, position: pos, flight };
    }),
  };
}
