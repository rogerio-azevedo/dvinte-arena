import type { Position } from "@/lib/rules/types";

export const MOVE_STEP_MS = 450;

export function moveAnimationMs(path: Position[] | undefined): number {
  if (!path || path.length < 2) return 0;
  return (path.length - 1) * MOVE_STEP_MS;
}
