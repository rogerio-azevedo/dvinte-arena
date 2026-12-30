import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { expect, test } from "vitest";
import { normalizeModel } from "./figure";
import { resolveMonsterToken } from "./kaykit";
import { miniSpec, sizeGridSquares, sizeScale } from "./manifest";

test.each(["juvenile-arrowhawk", "adult-arrowhawk", "elder-arrowhawk"])(
  "%s stays inside its flight space and discharges on cue",
  async (id) => {
    const token = resolveMonsterToken(id)!;
    const spec = miniSpec(id)!;
    const data = readFileSync("public" + spec.url);
    const { scene, animations } = await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer, "");
    const model = normalizeModel(scene, sizeScale(token.size) * spec.scale);
    const mixer = new T.AnimationMixer(scene);
    const root = scene.getObjectByName("Root")!;
    const ray = scene.getObjectByName("ElectricityRay")!;
    const origin = scene.getObjectByName("Spell_Origin")!;
    for (const wing of ["UpperWingR", "UpperWingL", "LowerWingR", "LowerWingL"]) {
      expect(
        animations
          .find((c) => c.name === "Walk")!
          .tracks.some((track) => track.name === wing + ".quaternion"),
      ).toBe(true);
    }
    const point = new T.Vector3();
    for (const clip of animations) {
      mixer.stopAllAction();
      const action = mixer.clipAction(clip).setLoop(T.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      const reach: number[] = [];

      for (let i = 0; i <= 48; i++) {
        mixer.setTime((clip.duration * i) / 48);
        model.updateMatrixWorld(true);
        const bounds = new T.Box3().setFromObject(model, true);
        expect(bounds.min.y).toBeGreaterThan(-0.005);
        expect(bounds.min.y).toBeLessThan(token.targetHeight * 0.12);
        expect(root.position.length()).toBeLessThan(1e-5);
        expect(ray.getWorldPosition(point).distanceTo(origin.getWorldPosition(new T.Vector3()))).toBeLessThan(
          0.001,
        );
        reach.push(ray.scale.z);

        if (clip.name === "Idle" || clip.name === "Walk") {
          // Radial extent also bounds the footprint at diagonal facings.
          let radius = 0;
          model.traverse((node) => {
            if (!(node instanceof T.Mesh)) return;
            const pos = node.geometry.attributes.position;
            for (let k = 0; k < pos.count; k++) {
              point.fromBufferAttribute(pos, k).applyMatrix4(node.matrixWorld);
              radius = Math.max(radius, Math.hypot(point.x, point.z));
            }
          });
          expect(radius).toBeGreaterThan(0);
          expect(radius).toBeLessThan(sizeGridSquares(token.size) / 2);
        }
      }
      if (clip.name === "Attack") {
        const peak = Math.max(...reach);
        expect(peak - reach[0]).toBeGreaterThan(0.9);
        expect((clip.duration * reach.indexOf(peak)) / 48).toBeCloseTo(token.impactCueMs! / 1000, 5);
        expect(reach.at(-1)).toBeCloseTo(reach[0], 4);
      }
    }
  },
);
