import type { Position } from "@/lib/rules/types";

export const MOVE_STEP_MS = 450;
export const CHARGE_STEP_MS = 180;
export const CLIMB_STEP_MS = 520;
export const FLY_STEP_MS = 320;
export const FALL_STEP_MS = 280;

export type MoveAnimTag = "charge" | "five-foot-step" | "withdraw" | "climb" | "fly" | "fall";

export function moveStepMs(tag?: string): number {
  if (tag === "charge") return CHARGE_STEP_MS;
  if (tag === "climb") return CLIMB_STEP_MS;
  if (tag === "fly") return FLY_STEP_MS;
  if (tag === "fall") return FALL_STEP_MS;
  return MOVE_STEP_MS;
}

export function moveAnimationMs(path: Position[] | undefined, tag?: string): number {
  if (!path || path.length < 2) return 0;
  return (path.length - 1) * moveStepMs(tag);
}
