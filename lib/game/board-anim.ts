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

export function targetReactionClip(
  fallen: boolean,
  outcome: AttackFx["outcome"],
): "dodge" | "hit" | "none" {
  if (fallen) return "none";
  return outcome === "miss" ? "dodge" : "hit";
}
