import type {Combatant} from "./types";
/** The scalar includes all active sources. Never count it twice in one check. */
export function activeNegativeLevels(
  c: Pick<Combatant, "negativeLevels"> | null | undefined,
): number {
  return Math.max(0, Math.floor(c?.negativeLevels ?? 0));
}
