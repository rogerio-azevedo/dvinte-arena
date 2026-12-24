import { describe, expect, test } from "vitest";
import { Quaternion, Vector3 } from "three";
import {
  createDieModel,
  d4FaceCornerLabels,
  dieFaceLabels,
  getUpsideValue,
  numberedFaceValues,
  shiftUpperValue,
  visualSides,
} from "./polyhedra";
import { d4CornerPlacement } from "./board-dice";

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

  test("d4 corner texture placements align every face's UV corners with the top apex vertex", () => {
    const die = createDieModel(4, 1.4);
    const uvAttr = die.geometry.getAttribute("uv");
    const posAttr = die.geometry.getAttribute("position");
    const size = 256;

    // Test every possible vertex pointing straight up and every target value 1..4
    for (let apexIdx = 0; apexIdx < 4; apexIdx++) {
      const apexDir = die.cannonVertices[apexIdx]!.clone().normalize();
      const quat = new Quaternion().setFromUnitVectors(apexDir, new Vector3(0, 1, 0));

      for (const target of [1, 2, 3, 4]) {
        shiftUpperValue(die, quat, target);
        expect(getUpsideValue(die, quat)).toBe(target);
        const cornerLabels = d4FaceCornerLabels(die);

        // Inspect the 4 numbered triangular faces (groups 0..3, materialIndex 1..4)
        let incidentFacesChecked = 0;
        for (let faceIdx = 0; faceIdx < 4; faceIdx++) {
          const labels = cornerLabels[faceIdx]!;
          const vBase = faceIdx * 3;
          let topCornerInFace = -1;
          let bestY = -Infinity;
          for (let k = 0; k < 3; k++) {
            const p = new Vector3(
              posAttr.getX(vBase + k),
              posAttr.getY(vBase + k),
              posAttr.getZ(vBase + k),
            ).applyQuaternion(quat);
            if (p.y > bestY) {
              bestY = p.y;
              topCornerInFace = k;
            }
          }
          // Skip the bottom face lying flat on the table (all 3 vertices have negative Y)
          if (bestY < 0.2) continue;
          incidentFacesChecked += 1;

          // The top corner on this face must carry the rolled target value
          expect(labels[topCornerInFace]).toBe(String(target));

          // And its canvas placement converted to UV (u = x/size, v = 1 - y/size) must be
          // strictly closest to that exact corner's mesh UV!
          const placement = d4CornerPlacement(topCornerInFace, size);
          const placedU = placement.x / size;
          const placedV = 1 - placement.y / size;
          const distTo = (k: number) =>
            Math.hypot(placedU - uvAttr.getX(vBase + k), placedV - uvAttr.getY(vBase + k));
          for (let other = 0; other < 3; other++) {
            if (other === topCornerInFace) continue;
            expect(distTo(topCornerInFace)).toBeLessThan(distTo(other));
          }
        }
        expect(incidentFacesChecked).toBe(3);
      }
    }
  });
});
