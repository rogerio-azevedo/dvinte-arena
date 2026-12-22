import { describe, expect, test } from "vitest";
import { CHARGE_STEP_MS, MOVE_STEP_MS, moveAnimationMs, moveStepMs } from "./move-animation";

const fourSquares = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 2, y: 0 },
  { x: 3, y: 0 },
  { x: 4, y: 0 },
];

describe("moveAnimationMs", () => {
  test("a walk keeps the normal step duration", () => {
    expect(moveStepMs()).toBe(MOVE_STEP_MS);
    expect(moveAnimationMs(fourSquares)).toBe(4 * MOVE_STEP_MS);
  });

  test("a charge covers the same path faster than a walk", () => {
    expect(CHARGE_STEP_MS).toBeLessThan(MOVE_STEP_MS);
    expect(moveStepMs("charge")).toBe(CHARGE_STEP_MS);
    expect(moveAnimationMs(fourSquares, "charge")).toBe(4 * CHARGE_STEP_MS);
    expect(moveAnimationMs(fourSquares, "charge")).toBeLessThan(moveAnimationMs(fourSquares));
  });
});
