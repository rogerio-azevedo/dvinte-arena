import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { expect, test, vi } from "vitest";
import { getMonster, listMonsterCatalog } from "@/lib/data/srd";
import { miniSpec, sizeScale, baseRadius, sizeGridSquares } from "./manifest";
import { attackVisual, kaykitAttackClip, resolveMonsterToken } from "./kaykit";
import { loadFigure, type FigureMotion } from "./figure";
import manifest from "../../assets/monsters/aberracoes/manifest.json";

const catalog = listMonsterCatalog();
const cases = [
  {
    id: "aboleth",
    cr: 7,
    squares: 3,
    legs: 0,
    arms: 4,
    cue: 530,
    attacks: ["tentacle"],
    mapped: ["Attack"],
    extras: [],
  },
  {
    id: "chuul",
    cr: 7,
    squares: 2,
    legs: 4,
    arms: 2,
    cue: 510,
    attacks: ["claw-left", "claw-right"],
    mapped: ["Attack", "Claw_Right"],
    extras: [],
  },
  {
    id: "otyugh",
    cr: 4,
    squares: 2,
    legs: 3,
    arms: 2,
    cue: 555,
    attacks: ["tentacle-left", "tentacle-right", "bite"],
    mapped: ["Attack", "Tentacle_Right", "Otyugh_Bite"],
    extras: ["Otyugh_Bite"],
  },
  {
    id: "roper",
    cr: 12,
    squares: 2,
    legs: 0,
    arms: 6,
    cue: 580,
    attacks: ["strand"],
    mapped: ["Attack"],
    extras: ["Inspect_Bite", "Inspect_Strands"],
  },
];
const parse = (bytes: Buffer) =>
  new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, "");
test.each(cases)(
  "$id resolves only its own sheet and supported attack visuals",
  ({ id, cr, squares, attacks, mapped, cue }) => {
    const entry = getMonster(id),
      token = resolveMonsterToken(id)!,
      spec = miniSpec(id)!;
    expect(catalog.find((c) => c.id === id)?.token).toBe("unique");
    expect(token.monsterIds).toEqual([id]);
    expect(entry.cr).toBe(cr);
    expect(entry.size).toBe(token.size);
    expect(sizeGridSquares(entry.size)).toBe(squares);
    expect(spec.url).toBe(token.url);
    expect(spec.height).toBe(sizeScale(entry.size));
    expect(spec.height * spec.scale).toBeCloseTo(token.targetHeight);
    expect(entry.attacks.map((a) => a.id)).toEqual(attacks);
    for (const [i, a] of entry.attacks.entries()) {
      expect(kaykitAttackClip(id, a.kind, a.id)).toBe(mapped[i]);
      expect(attackVisual(id, a.kind, a.id)).toBe("melee");
    }
    if (id === "roper") {
      expect(entry.attacks[0].kind).toBe("ranged-touch");
      expect(token.attackClips.rangedContact).toBe("Attack");
      expect(JSON.stringify(token.attackClips)).not.toContain("Inspect_");
    }
    expect(token.impactCueMs).toBe(cue);
    expect(token.projectileSocket).toBeUndefined();
    expect(token.attackClips.spell).toBeUndefined();
    expect(token.breathVisual).toBeUndefined();
  },
);
test.each(cases)(
  "$id has embedded, grounded animation with the right contact on cue",
  async ({ id, arms, legs, cue, extras }) => {
    const token = resolveMonsterToken(id)!;
    const bytes = readFileSync("public" + token.url);
    expect(manifest.find((m) => m.id === id)).toMatchObject({
      ...token,
      bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    });
    const { scene, animations, parser } = await parse(bytes);
    expect(parser.json.buffers[0].uri).toBeUndefined();
    expect(parser.json.images ?? []).toHaveLength(0);
    const paws: T.Object3D[] = [],
      tips: T.Object3D[] = [];
    scene.traverse((n) => {
      if (/^Paw\d+$/.test(n.name)) paws.push(n);
      if (/^Contact\d+$/.test(n.name)) tips.push(n);
    });
    expect(paws).toHaveLength(legs);
    expect(tips).toHaveLength(arms);
    const gestures = ["Attack", ...(token.attackClips.meleeVariants ?? [])];
    expect(animations.map((c) => c.name)).toEqual([
      "Idle",
      "Walk",
      "Attack",
      "Hit",
      "Death",
      ...gestures.slice(1),
      ...extras,
    ]);
    const box = new T.Box3().setFromObject(scene);
    const height = box.max.y - box.min.y,
      scale = token.targetHeight / height;
    const center = box.getCenter(new T.Vector3());
    const mixer = new T.AnimationMixer(scene);
    for (const clip of animations) {
      expect(clip.validate()).toBe(true);
      expect(clip.tracks.some((t) => t.name.startsWith("Root."))).toBe(false);
      const action = mixer.clipAction(clip).setLoop(T.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      const arm = gestures.indexOf(clip.name);
      const contact = clip.name.endsWith("Bite")
        ? "BiteContact"
        : id === "roper"
          ? "Body"
          : "Contact" + arm;
      const reach: number[] = [],
        paths: number[][] = [];
      const positions = () =>
        tips.map((t) => t.getWorldPosition(new T.Vector3()).z);
      for (let i = 0; i <= 48; i++) {
        mixer.setTime((clip.duration * i) / 48);
        scene.updateMatrixWorld(true);
        const bounds = new T.Box3().setFromObject(scene, true);
        expect((bounds.min.y - box.min.y) * scale, clip.name).toBeGreaterThan(
          -0.005,
        );
        if (i === 48 && clip.name === "Death")
          expect(bounds.max.y - bounds.min.y).toBeLessThan(height * 0.95);
        if (clip.name === "Idle")
          for (const paw of paws) {
            const p = paw
              .getWorldPosition(new T.Vector3())
              .sub(center)
              .setY(0)
              .multiplyScalar(scale);
            expect(p.length()).toBeLessThan(baseRadius(token.size));
          }
        if (arm >= 0 || clip.name.endsWith("Bite"))
          reach.push(
            scene.getObjectByName(contact)!.getWorldPosition(new T.Vector3()).z,
          );
        paths.push(positions());
      }
      if (
        clip.name === "Idle" ||
        clip.name === "Walk" ||
        clip.name === "Inspect_Strands"
      ) {
        for (let j = 0; j < arms; j++)
          expect(paths[0][j]).toBeCloseTo(paths[48][j], 4);
      }
      if (clip.name === "Inspect_Strands") {
        for (let j = 0; j < arms; j++)
          expect(paths[24][j] - paths[0][j]).toBeGreaterThan(1.2);
      }
      if (arm >= 0 || clip.name === "Otyugh_Bite") {
        expect(clip.duration * 500).toBeCloseTo(cue, 2);
        expect(reach[24] - reach[0]).toBeGreaterThan(
          id === "roper" ? 0.17 : 0.75,
        );
        expect(Math.max(...reach) - reach[24]).toBeLessThan(0.01);
        if (arm >= 0) {
          const extended = paths[24].filter((z, j) => z - paths[0][j] > 0.65);
          expect(extended).toHaveLength(id === "roper" ? 0 : 1);
        }
      }
      mixer.stopAllAction();
    }
  },
);
test.each(cases.slice(0, 3))(
  "$id cycles through limbs per model, once per attack",
  async ({ id, arms, cue }) => {
    const spec = miniSpec(id)!;
    const gltf = await parse(readFileSync("public" + spec.url));
    const mock = vi
      .spyOn(GLTFLoader.prototype, "loadAsync")
      .mockResolvedValue(gltf);
    try {
      const create = () => loadFigure(id, "monsters", "A", spec.height);
      const one = await create(),
        two = await create();
      function strike(model: T.Group) {
        expect(model.userData.placeholder).toBe(false);
        const motion = model.userData.motion as FigureMotion;
        expect(motion.play("Attack", { restart: true })).toBe(true);
        motion.mixer.update(cue / 1000);
        const z = Array.from(
          { length: arms },
          (_, j) =>
            model
              .getObjectByName("Contact" + j)!
              .getWorldPosition(new T.Vector3()).z,
        );
        motion.mixer.update(cue / 1000 + 0.01);
        return z.indexOf(Math.max(...z));
      }
      expect(strike(one)).toBe(0);
      expect(strike(two)).toBe(0);
      for (let i = 1; i <= arms; i++) expect(strike(one)).toBe(i % arms);
    } finally {
      mock.mockRestore();
    }
  },
);
