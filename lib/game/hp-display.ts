import type { CombatState, LastMove, Position, Team } from "@/lib/rules/types";

export function showsHpBar(team: Team, viewerTeam: Team = "party"): boolean {
  return team === viewerTeam;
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
): CombatState {
  if (Object.keys(positions).length === 0 && lastMove === combat.lastMove) return combat;
  return {
    ...combat,
    lastMove,
    combatants: combat.combatants.map((combatant) =>
      positions[combatant.id] === undefined
        ? combatant
        : { ...combatant, position: positions[combatant.id]! },
    ),
  };
}
