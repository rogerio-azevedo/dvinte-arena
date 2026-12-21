import type { CombatState } from "@/lib/rules/types";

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
