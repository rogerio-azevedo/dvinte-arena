import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { expect, test } from "vitest";
import { normalizeModel } from "./figure";
import { resolveMonsterToken } from "./kaykit";
import { miniSpec, sizeGridSquares, sizeScale } from "./manifest";

test.each(["juvenile-tojanida", "adult-tojanida", "elder-tojanida"])(
  "%s stays inside its square and bites on cue",
  async (id) => {
    const token = resolveMonsterToken(id)!;
    const spec = miniSpec(id)!;
    const data = readFileSync("public" + spec.url);
    const { scene, animations } = await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer, "");
    const model = normalizeModel(scene, sizeScale(token.size) * spec.scale);
    const mixer = new T.AnimationMixer(scene);
    const root = scene.getObjectByName("Root")!;
    const contact = scene.getObjectByName("Contact")!;
    for (const part of ["Jaw", "PincerL", "PincerR", "Paddle_FL", "Paddle_FR", "Paddle_BL", "Paddle_BR"]) {
      expect(scene.getObjectByName(part)).toBeDefined();
      const clip = animations.find((c) => c.name === (part.startsWith("Paddle") ? "Walk" : "Attack"))!;
      expect(clip.tracks.some((track) => track.name === part + ".quaternion")).toBe(true);
    }
    const head = scene.getObjectByName("Head")!;
    const neck = scene.getObjectByName("Neck")!;
    const collars = [0, 1, 2].map((i) => scene.getObjectByName("Collar_" + i)!);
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
        expect(bounds.min.y).toBeLessThan(0.035);
        expect(root.position.length()).toBeLessThan(1e-5);
        reach.push(contact.getWorldPosition(point).z);
        for (const [index, collar] of collars.entries()) {
          const end = collar.localToWorld(new T.Vector3(0, 0, 0.12));
          const next = collars[index + 1]?.getWorldPosition(point) ?? head.getWorldPosition(point);
          expect(end.distanceTo(next)).toBeLessThan(token.targetHeight * 0.065);
        }
        if (clip.name === "Idle" || clip.name === "Walk") {
          // Keep the neck exposed even at the low point of the swimming stroke.
          expect(head.position.z - neck.position.z).toBeGreaterThan(0.21);
          expect(head.position.y - neck.position.y).toBeGreaterThan(0.1);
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
        expect(peak - reach[0]).toBeGreaterThan(0.4);
        expect((clip.duration * reach.indexOf(peak)) / 48).toBeCloseTo(token.impactCueMs! / 1000, 5);
        expect(reach.at(-1)).toBeCloseTo(reach[0], 4);
      }
    }
  },
);
