import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { expect, test } from "vitest";
import { WOLF_TOKEN } from "./monster-tokens";
import { normalizeModel } from "./figure";
import { sizeGridSquares } from "./manifest";

test("Lobo cinzento mantém a base, o piso e o instante da mordida", async () => {
  const data = readFileSync("public" + WOLF_TOKEN.url);
  expect(data.equals(readFileSync("assets/monsters/lobo.glb"))).toBe(true);
  expect(sizeGridSquares(WOLF_TOKEN.size)).toBe(1);
  const { scene, animations } = await new GLTFLoader().parseAsync(
    new Uint8Array(data).buffer,
    "",
  );
  const wolf = normalizeModel(scene, WOLF_TOKEN.targetHeight);
  const bounds = () => new T.Box3().setFromObject(wolf, true);
  expect(
    new T.Box3().setFromObject(wolf).getSize(new T.Vector3()).y,
  ).toBeCloseTo(0.702, 4);
  expect(animations.map((c) => c.name)).toEqual([
    "Idle",
    "Walk",
    "Attack",
    "Hit",
    "Death",
  ]);
  const mixer = new T.AnimationMixer(wolf);
  const point = (name: string) =>
    wolf.getObjectByName(name)!.getWorldPosition(new T.Vector3());
  const jaw = wolf.getObjectByName("Wolf_Jaw")!;
  for (const clip of animations) {
    expect(clip.tracks.some((k) => k.name.startsWith("Root."))).toBe(false);
    const action = mixer.clipAction(clip).setLoop(T.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    const feet: number[] = [];
    for (let i = 0; i < 32; i++) {
      mixer.setTime((clip.duration * i) / 32);
      expect(Math.abs(bounds().min.y)).toBeLessThan(0.02);
      feet.push(point("Wolf_FrontLPaw").z);
    }
    if (clip.name === "Walk")
      expect(Math.max(...feet) - Math.min(...feet)).toBeGreaterThan(0.16);
    if (clip.name === "Attack") {
      mixer.setTime(0);
      const rest = point("Bite_Contact");
      mixer.setTime(0.296);
      expect(jaw.rotation.x).toBeGreaterThan(0.6);
      mixer.setTime(WOLF_TOKEN.impactCueMs! / 1000);
      expect(jaw.rotation.x).toBeLessThan(0.1);
      expect(point("Bite_Contact").z - rest.z).toBeGreaterThan(0.17);
    }
    if (clip.name === "Death") expect(bounds().max.y).toBeLessThan(0.46);
    mixer.stopAllAction();
  }
});
