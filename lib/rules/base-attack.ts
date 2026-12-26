import type { Combatant } from "./types";

/** BBA de combate, não altera BBA de classe ou pré-requisitos permanentes. */
export function effectiveBab(actor: Pick<Combatant,"bab"|"level"|"activeEffects">): number {
  return actor.activeEffects?.some(effect => effect.baseAttackBonusEqualsLevel)
    ? actor.level
    : actor.bab;
}
