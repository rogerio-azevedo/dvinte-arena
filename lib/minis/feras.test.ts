import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { expect, test, vi } from "vitest";
import { getMonster, listMonsterCatalog } from "@/lib/data/srd";
import { baseRadius, miniSpec, sizeGridSquares, sizeScale } from "./manifest";
import { loadFigure, type FigureMotion } from "./figure";
import { attackVisual, kaykitAttackClip, resolveMonsterToken } from "./kaykit";
import manifest from "../../assets/monsters/feras/manifest.json";

const cases = [
  ["five-headed-hydra", 3, 5, 4, ["bite-1", "bite-2", "bite-3", "bite-4", "bite-5"], 520],
  ["chimera", 2, 3, 4, ["bite"], 465],
  ["wyvern", 2, 1, 2, ["sting", "bite", "talon-left", "talon-right"], 590],
  ["bulette", 3, 1, 4, ["bite"], 640],
] as const;
const catalog = listMonsterCatalog();
const parse = (file: Buffer) =>
  new GLTFLoader().parseAsync(new Uint8Array(file).buffer, "");
function contact(id: string, clip: string) {
  if (id === "wyvern") return "Contact";
  const head =
    id === "five-headed-hydra"
      ? clip === "Attack"
        ? 3
        : clip.slice(-1)
      : id === "chimera"
        ? 2
        : 1;
  return "Head" + head + "Contact";
}
test.each(cases)(
  "%s resolves the correct sheet, scale, rig and contact",
  async (id, squares, heads, legs, attacks, ms) => {
    const token = resolveMonsterToken(id)!;
    const monster = getMonster(id),
      spec = miniSpec(id)!;
    expect(catalog.find((c) => c.id === id)?.token).toBe("unique");
    expect(token.monsterIds).toEqual([id]);
    expect(monster.size).toBe(token.size);
    expect(sizeGridSquares(monster.size)).toBe(squares);
    expect(spec.url).toBe(token.url);
    expect(spec.height).toBe(sizeScale(monster.size));
    expect(spec.height * spec.scale).toBeCloseTo(token.targetHeight);
    expect(monster.attacks.map((a) => a.id)).toEqual([...attacks]);
    expect(attackVisual(id, monster.attacks[0].kind, attacks[0])).toBe("melee");
    expect(kaykitAttackClip(id, monster.attacks[0].kind, attacks[0])).toBe(
      "Attack",
    );
    expect(token.impactCueMs).toBe(ms);
    expect(token.projectileSocket).toBeUndefined();
    expect(token.breathVisual).toBeUndefined();
    const file = readFileSync("public" + spec.url);
    expect(manifest.find((m) => m.id === id)).toMatchObject({
      ...token,
      bytes: file.length,
      sha256: createHash("sha256").update(file).digest("hex"),
    });
    const { scene, animations, parser } = await parse(file);
    expect(parser.json.buffers[0].uri).toBeUndefined();
    expect(parser.json.images ?? []).toHaveLength(0);
    const paws: T.Object3D[] = [],
      skulls: T.Object3D[] = [];
    scene.traverse((n) => {
      if (/^Paw/.test(n.name)) paws.push(n);
      if (/^Head\d$/.test(n.name)) skulls.push(n);
    });
    expect(paws).toHaveLength(legs);
    expect(skulls).toHaveLength(heads);
    const bounds = new T.Box3().setFromObject(scene);
    const scale = token.targetHeight / (bounds.max.y - bounds.min.y);
    const center = bounds.getCenter(new T.Vector3());
    const mixer = new T.AnimationMixer(scene);
    expect(animations.map((a) => a.name)).toEqual([
      "Idle",
      "Walk",
      "Attack",
      "Hit",
      "Death",
      ...(token.attackClips.meleeVariants ?? []),
    ]);
    for (const clip of animations) {
      expect(clip.validate()).toBe(true);
      expect(clip.tracks.some((t) => t.name.startsWith("Root."))).toBe(false);
      const action = mixer.clipAction(clip).setLoop(T.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      const samples: T.Vector3[][] = [],
        reach: number[] = [];
      const strike = clip.name.startsWith("Attack");
      const tip = strike
        ? scene.getObjectByName(contact(id, clip.name))
        : undefined;
      for (let i = 0; i <= 24; i++) {
        mixer.setTime((clip.duration * i) / 24);
        scene.updateMatrixWorld(true);
        const box = new T.Box3().setFromObject(scene, true);
        expect((box.min.y - bounds.min.y) * scale, clip.name).toBeGreaterThan(
          -0.01,
        );
        if (clip.name === "Death" && i === 24)
          expect(box.max.y).toBeLessThan(bounds.max.y * 0.86);
        const feet = paws.map((n) =>
          n.getWorldPosition(new T.Vector3()).sub(center).multiplyScalar(scale),
        );
        samples.push(feet);
        if (clip.name === "Idle")
          for (const p of feet)
            expect(p.clone().setY(0).length()).toBeLessThan(
              baseRadius(monster.size),
            );
        if (tip) reach.push(tip.getWorldPosition(new T.Vector3()).z);
      }
      if (clip.name === "Walk")
        for (let j = 0; j < legs; j++) {
          expect(samples[0][j].distanceTo(samples[24][j])).toBeLessThan(0.0001);
          const ys = samples.map((s) => s[j].y);
          expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(
            token.embeddedFlight ? 0.4 : 0.07,
          );
        }
      if (strike) {
        expect(clip.duration * 500).toBeCloseTo(ms, 2);
        expect(reach[12], clip.name).toBeGreaterThan(reach[0] + 0.45);
        expect(reach[12]).toBeCloseTo(Math.max(...reach), 2);
      }
      mixer.stopAllAction();
    }
  },
);

test("five successive attacks change the leading head once per gesture, independently for each hydra", async () => {
  const id = "five-headed-hydra",
    spec = miniSpec(id)!;
  const gltf = await parse(readFileSync("public" + spec.url));
  const loader = vi
    .spyOn(GLTFLoader.prototype, "loadAsync")
    .mockResolvedValue(gltf);
  try {
    const create = () => loadFigure(id, "monsters", "H", spec.height);
    const one = await create(),
      two = await create();
    function bite(model: T.Group) {
      const motion = model.userData.motion as FigureMotion;
      expect(motion.play("Attack", { restart: true })).toBe(true);
      motion.mixer.update(0.52);
      const extended = [1, 2, 3, 4, 5].filter(
        (i) => model.getObjectByName("Head" + i)!.position.z > 1.4,
      );
      expect(extended).toHaveLength(1);
      motion.mixer.update(0.53);
      return extended[0];
    }
    expect([
      bite(one),
      bite(one),
      bite(two),
      bite(one),
      bite(one),
      bite(one),
      bite(one),
    ]).toEqual([3, 1, 3, 5, 2, 4, 3]);
  } finally {
    loader.mockRestore();
  }
});
