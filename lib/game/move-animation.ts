import type { Position } from "@/lib/rules/types";

export const MOVE_STEP_MS = 450;
export const CHARGE_STEP_MS = 180;

export type MoveAnimTag = "charge" | "five-foot-step" | "withdraw";

export function moveStepMs(tag?: string): number {
  return tag === "charge" ? CHARGE_STEP_MS : MOVE_STEP_MS;
}

export function moveAnimationMs(path: Position[] | undefined, tag?: string): number {
  if (!path || path.length < 2) return 0;
  return (path.length - 1) * moveStepMs(tag);
}
