import { describe, expect, test } from "vitest";
import { Quaternion, Vector3 } from "three";
import {
  createDieModel,
  dieFaceLabels,
  getUpsideValue,
  numberedFaceValues,
  shiftUpperValue,
  visualSides,
} from "./polyhedra";

const SAMPLE = new Quaternion().setFromAxisAngle(new Vector3(0.3, 0.8, 0.2).normalize(), 1.1);

describe("polyhedra", () => {
  test("d3 uses a d6 body with paired labels", () => {
    expect(visualSides(3)).toBe(6);
    const die = createDieModel(3, 1.4);
    expect(die.kind).toBe(6);
    expect(numberedFaceValues(die)).toEqual([1, 2, 3]);
  });

  test.each([4, 6, 8, 10, 12, 20] as const)("d%s numbered faces cover 1 through %s", (sides) => {
    const die = createDieModel(sides, 1.4);
    expect(numberedFaceValues(die)).toEqual(Array.from({ length: sides }, (_, i) => i + 1));
  });

  test.each([4, 6, 8, 10, 12, 20] as const)(
    "d%s every face material index has a matching label",
    (sides) => {
      const die = createDieModel(sides, 1.4);
      const labels = dieFaceLabels(die);
      for (const face of die.faces) {
        expect(face.materialIndex).toBeGreaterThanOrEqual(0);
        expect(face.materialIndex).toBeLessThan(labels.length);
        if (face.materialIndex === 0) continue;
        const value =
          die.read === "vertex"
            ? die.vertexValues[face.materialIndex - 1]
            : die.faceValues[face.materialIndex - 1];
        expect(labels[face.materialIndex]).toBe(String(value));
      }
    },
  );

  test.each([3, 4, 6, 8, 10, 12, 20])(
    "shiftUpperValue puts the predetermined result on top for d%s",
    (sides) => {
      const die = createDieModel(sides, 1.4);
      const before = getUpsideValue(die, SAMPLE);
      expect(before).toBeGreaterThanOrEqual(1);
      expect(before).toBeLessThanOrEqual(sides === 3 ? 3 : sides);

      for (const target of [1, Math.min(sides, 4), sides === 3 ? 3 : sides]) {
        shiftUpperValue(die, SAMPLE, target);
        expect(getUpsideValue(die, SAMPLE)).toBe(target);
      }
    },
  );
});
