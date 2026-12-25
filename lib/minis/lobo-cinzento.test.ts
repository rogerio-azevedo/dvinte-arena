import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { expect, test } from "vitest";
import { resolveMonsterToken } from "./kaykit";
import { normalizeModel } from "./figure";
import { sizeGridSquares } from "./manifest";

test.each([
  ["wolf", 1, 0.702, 380],
  ["lobo-alfa", 1, 0.87, 380],
  ["werewolf-wolf-form", 1, 0.78, 435],
  ["wolf-skeleton", 1, 0.76, 430],
  ["dire-wolf", 2, 1.14, 512],
  ["winter-wolf", 2, 1.24, 495],
  ["werewolf-lord-dire-wolf-form", 2, 1.32, 512],
] as const)(
  "%s mantém a base, o piso e o instante da mordida",
  async (id, squares, height, cue) => {
    const token = resolveMonsterToken(id)!;
    expect(token.impactCueMs).toBe(cue);
    expect(token.targetHeight).toBe(height);

    const data = readFileSync("public" + token.url);
    if (id === "wolf")
      expect(data.equals(readFileSync("assets/monsters/lobo.glb"))).toBe(true);
    expect(sizeGridSquares(token.size)).toBe(squares);
    const { scene, animations } = await new GLTFLoader().parseAsync(
      new Uint8Array(data).buffer,
      "",
    );
    const wolf = normalizeModel(scene, token.targetHeight);
    const bounds = () => new T.Box3().setFromObject(wolf, true);
    expect(
      new T.Box3().setFromObject(wolf).getSize(new T.Vector3()).y,
    ).toBeCloseTo(height, 4);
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
      if (id === "lobo-alfa" && clip.name === "Idle") {
        for (let i = 0; i < 24; i++) {
          wolf.rotation.y = (i * Math.PI) / 12;
          expect(bounds().getSize(new T.Vector3()).x).toBeLessThan(1);
        }
        wolf.rotation.y = 0;
      }
      if (clip.name === "Walk")
        expect(Math.max(...feet) - Math.min(...feet)).toBeGreaterThan(0.16);
      if (clip.name === "Attack") {
        mixer.setTime(0);
        const rest = point("Bite_Contact");
        mixer.setTime((0.296 * cue) / 380);
        expect(jaw.rotation.x).toBeGreaterThan(0.6);
        mixer.setTime(token.impactCueMs! / 1000);
        expect(jaw.rotation.x).toBeLessThan(0.1);
        expect(point("Bite_Contact").z - rest.z).toBeGreaterThan(0.17);
      }
      if (clip.name === "Death")
        expect(bounds().max.y).toBeLessThan(height * 0.68);
      mixer.stopAllAction();
    }
  },
);
