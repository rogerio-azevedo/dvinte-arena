import type { PendingHellfireShield } from "./types";

/**
 * A reaction against an attacker withheld by the perception projection must
 * never identify that attacker or expose a target ID. The actual defender can
 * always decline without cost so a hidden turn cannot deadlock the session.
 */
export function projectPendingHellfireShield(
  pending: PendingHellfireShield | undefined,
  visibleIds: ReadonlySet<string>,
  controlsDefender: boolean,
): PendingHellfireShield | undefined {
  if (!pending || !visibleIds.has(pending.defenderId)) return undefined;
  if (visibleIds.has(pending.attackerId)) return structuredClone(pending);
  if (!controlsDefender) return undefined;
  return {
    ...structuredClone(pending),
    attackerId: "",
    triggerReason: "Ataque corpo a corpo de inimigo não percebido",
    attackerUnperceived: true,
  };
}
