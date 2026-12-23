import type { LastMove } from "@/lib/rules/types";
import type { AttackFx } from "./attack-fx";

function sameMove(a: LastMove, b: LastMove): boolean {
  if (a.actorId !== b.actorId || a.path.length !== b.path.length) return false;
  return a.path.every((step, index) => step.x === b.path[index].x && step.y === b.path[index].y);
}

export function shouldAnimateMove(previous: LastMove | undefined, next: LastMove | undefined): boolean {
  if (!next || next.path.length < 2) return false;
  if (!previous) return true;
  return !sameMove(previous, next);
}

export function attackFxPending(fx: AttackFx[], targetId: string): boolean {
  return fx.some((entry) => entry.targetId === targetId);
}

export function shouldHoldFalls(presenting: boolean, logLength: number, logSeen: number): boolean {
  return presenting || logLength !== logSeen;
}

/** Mantém o estado visual de Caído congelado enquanto `holdFalls` segura novas quedas/levantamentos,
 * evitando que um token já caído levante ao ser atacado e deite de novo no fim do golpe. */
export function nextProneVisual(
  currentlyProne: boolean,
  isProneInState: boolean,
  fallen: boolean,
  holdFalls: boolean,
): boolean {
  if (fallen) return false;
  if (holdFalls) return currentlyProne;
  return isProneInState;
}

export function targetReactionClip(
  fallen: boolean,
  outcome: AttackFx["outcome"],
  prone = false,
): "dodge" | "hit" | "shake" | "none" {
  if (fallen) return "none";
  if (prone) return outcome === "miss" ? "none" : "shake";
  return outcome === "miss" ? "dodge" : "hit";
}
