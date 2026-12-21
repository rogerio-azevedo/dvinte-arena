import { describe, expect, test } from "vitest";
import { Quaternion, Vector3 } from "three";
import { createD20Model, getUpsideValue, numberedFaceValues, shiftUpperValue } from "./d20";

describe("d20 3d", () => {
  test("numbered faces are 1 through 20 exactly once", () => {
    const die = createD20Model(1.4);
    expect(numberedFaceValues(die).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 20 }, (_, i) => i + 1),
    );
  });

  test("shiftUpperValue puts the predetermined result on the top face", () => {
    const die = createD20Model(1.4);
    const quaternion = new Quaternion().setFromAxisAngle(
      new Vector3(0.3, 0.8, 0.2).normalize(),
      1.1,
    );
    const before = getUpsideValue(die, quaternion);
    expect(before).toBeGreaterThanOrEqual(1);
    expect(before).toBeLessThanOrEqual(20);

    shiftUpperValue(die, quaternion, 8);
    expect(getUpsideValue(die, quaternion)).toBe(8);

    shiftUpperValue(die, quaternion, 20);
    expect(getUpsideValue(die, quaternion)).toBe(20);

    shiftUpperValue(die, quaternion, 1);
    expect(getUpsideValue(die, quaternion)).toBe(1);
  });
});
