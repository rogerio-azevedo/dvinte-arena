import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { test, expect } from "vitest";
import { getMonster, listMonsterCatalog } from "@/lib/data/srd";
import { miniSpec, sizeSpec } from "./manifest";
import { kaykitAttackClip, resolveMonsterToken } from "./kaykit";
import manifest from "../../assets/monsters/forja/manifest.json";
import { FORGE_TOKENS } from "./forja";

test("41 distinct sheets retain their size and slam", () => {
  const entries = new Map(listMonsterCatalog().map((e) => [e.id, e]));
  const ids = FORGE_TOKENS.flatMap((t) => t.monsterIds);
  expect(new Set(ids).size).toBe(41);
  for (const token of FORGE_TOKENS) {
    expect(getMonster(token.monsterIds[0]).size).toBe(token.size);
    for (const id of token.monsterIds) {
      const monster = getMonster(id);
      expect(resolveMonsterToken(id)?.id).toBe(token.id);
      expect(entries.get(id)?.token).toBe("unique");
      expect(monster.attacks[0]).toMatchObject({ id: "slam", kind: "natural" });
      expect(kaykitAttackClip(id, "natural", "slam")).toBe("Attack");
      expect(miniSpec(id)).toMatchObject({
        url: token.url,
        height: sizeSpec(monster.size).height,
        scale: token.scale,
      });
    }
  }
});
test.each(FORGE_TOKENS)(
  "$id has grounded poses, seamless loops and a forward strike on cue",
  async (token) => {
    const file = readFileSync("public" + token.url);
    expect(manifest.find((row) => row.id === token.id)).toMatchObject({
      ...token,
      bytes: file.length,
      sha256: createHash("sha256").update(file).digest("hex"),
    });
    const { scene, animations, parser } = await new GLTFLoader().parseAsync(
      new Uint8Array(file).buffer,
      "",
    );
    expect(parser.json.buffers[0].uri).toBeUndefined();
    expect(animations.map((c) => c.name)).toEqual([
      "Idle",
      "Walk",
      "Attack",
      "Hit",
      "Death",
    ]);
    const bounds = new T.Box3().setFromObject(scene);
    const height = bounds.max.y - bounds.min.y;
    const mixer = new T.AnimationMixer(scene);
    function transforms() {
      const values: number[] = [];
      scene.traverse((n) => values.push(...n.matrixWorld.elements));
      return values;
    }
    for (const clip of animations) {
      expect(clip.validate()).toBe(true);
      expect(clip.tracks.some((t) => t.name.startsWith("Root."))).toBe(false);
      const action = mixer.clipAction(clip).setLoop(T.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      const samples: T.Box3[] = [];
      let first: number[] = [];
      for (let i = 0; i <= 24; i++) {
        mixer.setTime((clip.duration * i) / 24);
        scene.updateMatrixWorld(true);
        if (i === 0) first = transforms();
        const pose = new T.Box3().setFromObject(scene, true);
        expect(
          ((pose.min.y - bounds.min.y) * token.targetHeight) / height,
          clip.name,
        ).toBeGreaterThan(-0.01);
        samples.push(pose);
      }
      if (clip.name === "Idle" || clip.name === "Walk") {
        expect(
          Math.max(...transforms().map((v, i) => Math.abs(v - first[i]))),
          clip.name,
        ).toBeLessThan(0.0001);
      }
      if (clip.name === "Attack") {
        expect(clip.duration * 500).toBeCloseTo(token.impactCueMs!, 2);
        expect(samples[12].max.z).toBeGreaterThan(samples[0].max.z + 0.15);
      }
      if (clip.name === "Death")
        expect(samples[24].max.y - bounds.min.y).toBeLessThan(height * 0.75);
      mixer.stopAllAction();
    }
  },
);
