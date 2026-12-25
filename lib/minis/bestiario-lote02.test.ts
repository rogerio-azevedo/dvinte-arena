import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, test } from "vitest";
import { getMonster, listMonsterCatalog } from "@/lib/data/srd";
import { baseRadius, miniSpec, sizeGridSquares, sizeScale } from "./manifest";
import {
  KAYKIT_GENERIC_ENEMY,
  attackVisual,
  isEmbeddedMonster,
  kaykitAttackClip,
  monsterMotionClips,
  resolveMonsterToken,
} from "./kaykit";
import { BESTIARIO_LOTE02_TOKENS } from "./bestiario-lote02";
import manifest from "../../assets/monsters/lote02/manifest.json";

const CASES = [
  { id: "cheetah", size: "medium", squares: 1, cr: 2, attackId: "bite", cue: 430, family: "feline" },
  { id: "leopard", size: "medium", squares: 1, cr: 2, attackId: "bite", cue: 455, family: "feline" },
  { id: "lion", size: "large", squares: 2, cr: 3, attackId: "claw-left", cue: 495, family: "feline" },
  { id: "tiger", size: "large", squares: 2, cr: 4, attackId: "claw-left", cue: 505, family: "feline" },
  { id: "dire-lion", size: "large", squares: 2, cr: 5, attackId: "claw", cue: 530, family: "feline" },
  { id: "dire-tiger", size: "large", squares: 2, cr: 8, attackId: "claw", cue: 540, family: "feline" },
  { id: "legendary-tiger", size: "large", squares: 2, cr: 10, attackId: "claw", cue: 550, family: "feline" },
  { id: "deinonychus", size: "medium", squares: 1, cr: 3, attackId: "talons", cue: 470, family: "raptor" },
  { id: "megaraptor", size: "large", squares: 2, cr: 6, attackId: "talons", cue: 540, family: "raptor" },
  { id: "elasmosaurus", size: "huge", squares: 3, cr: 7, attackId: "bite", cue: 560, family: "plesiosaur" },
] as const;

const catalog = listMonsterCatalog();
const parseGlb = (file: Buffer) =>
  new GLTFLoader().parseAsync(new Uint8Array(file).buffer, "");

describe("Bestiário Global — Lote 02 (felinos e répteis pré-históricos)", () => {
  test("exports 10 unique tokens with distinct GLBs and never falls back to generic", () => {
    expect(BESTIARIO_LOTE02_TOKENS).toHaveLength(10);
    expect(new Set(BESTIARIO_LOTE02_TOKENS.map((t) => t.url)).size).toBe(10);
    for (const c of CASES) {
      expect(catalog.find((item) => item.id === c.id)?.token).toBe("unique");
      expect(miniSpec(c.id)?.url).not.toBe(KAYKIT_GENERIC_ENEMY);
    }
    expect(miniSpec("tarrasque")?.url).toBe(KAYKIT_GENERIC_ENEMY);
    expect(miniSpec("prismatic-dragon-young-adult")?.url).toBe(KAYKIT_GENERIC_ENEMY);
  });

  test.each(CASES)(
    "$id resolves sheet, footprint, self-contained GLB, ground contact, and attack cue",
    async ({ id, size, squares, cr, attackId, cue, family }) => {
      const token = resolveMonsterToken(id)!;
      const monster = getMonster(id);
      const spec = miniSpec(id)!;

      expect(token).toBeDefined();
      expect(token.monsterIds).toEqual([id]);
      expect(monster).toMatchObject({ id, size, cr });
      expect(token.size).toBe(monster.size);
      expect(sizeGridSquares(monster.size)).toBe(squares);
      expect(spec.url).toBe(token.url);
      expect(spec.height).toBe(sizeScale(monster.size));
      expect(spec.height * spec.scale).toBeCloseTo(token.targetHeight, 4);
      expect(isEmbeddedMonster(id)).toBe(true);
      expect(monster.attacks[0]?.id).toBe(attackId);
      expect(attackVisual(id, monster.attacks[0].kind, attackId)).toBe("melee");
      expect(kaykitAttackClip(id, monster.attacks[0].kind, attackId)).toBe("Attack");
      expect(token.impactCueMs).toBe(cue);
      expect(monsterMotionClips(id)).toMatchObject({
        idle: expect.arrayContaining(["Idle"]),
        walk: expect.arrayContaining(["Walk"]),
        hit: ["Hit"],
        death: ["Death"],
      });

      const file = readFileSync("public" + spec.url);
      expect(file.length).toBeLessThan(700 * 1024);
      const manifestEntry = manifest.find((m) => m.id === id);
      expect(manifestEntry).toBeDefined();
      if (!manifestEntry) throw new Error(`Missing manifest entry for ${id}`);
      expect(manifestEntry).toMatchObject({
        ...token,
        bytes: file.length,
        sha256: createHash("sha256").update(file).digest("hex"),
      });

      const { scene, animations, parser } = await parseGlb(file);
      expect(parser.json.buffers[0].uri).toBeUndefined();
      expect(parser.json.images ?? []).toHaveLength(0);
      expect(animations.map((a) => a.name)).toEqual([
        "Idle",
        "Walk",
        "Attack",
        "Hit",
        "Death",
      ]);

      const contact = scene.getObjectByName("Contact");
      expect(contact).toBeDefined();

      const bindBounds = new T.Box3().setFromObject(scene);
      const scale = token.targetHeight / (bindBounds.max.y - bindBounds.min.y);
      const center = bindBounds.getCenter(new T.Vector3());

      if (family === "feline") {
        expect(contact?.parent?.name).toBe(attackId === "bite" ? "Head" : "PawFL");
        for (const suffix of ["FR", "FL", "BR", "BL"]) {
          expect(scene.getObjectByName("Ankle" + suffix)).toBeDefined();
          const paw = scene.getObjectByName("Paw" + suffix)!;
          expect(paw).toBeDefined();
          const p = paw.getWorldPosition(new T.Vector3()).sub(center).multiplyScalar(scale);
          expect(Math.hypot(p.x, p.z)).toBeLessThan(baseRadius(token.size));
        }
      } else if (family === "raptor") {
        for (const suffix of ["R", "L"]) {
          const talon = scene.getObjectByName("Talon" + suffix)!;
          expect(talon).toBeDefined();
          const p = talon.getWorldPosition(new T.Vector3()).sub(center).multiplyScalar(scale);
          expect(Math.hypot(p.x, p.z)).toBeLessThan(baseRadius(token.size));
        }
      }

      const mixer = new T.AnimationMixer(scene);
      for (const clip of animations) {
        expect(clip.tracks.some((tr) => tr.name.startsWith("Root."))).toBe(false);
        expect(clip.duration).toBeCloseTo(
          manifestEntry.seconds[clip.name as keyof typeof manifestEntry.seconds],
          4,
        );
        const action = mixer.clipAction(clip).setLoop(T.LoopOnce, 1);
        action.clampWhenFinished = true;
        action.play();

        const reachZ: number[] = [];
        for (let i = 0; i <= 48; i++) {
          mixer.setTime((clip.duration * i) / 48);
          scene.updateMatrixWorld(true);
          const box = new T.Box3().setFromObject(scene, true);
          expect(box.min.y).toBeGreaterThan(-0.005);
          expect(box.min.y).toBeLessThan(0.025);

          if (family === "feline" && attackId === "bite" && clip.name === "Attack") {
            const jaw = scene.getObjectByName("Jaw")!;
            if (i === 18) expect(jaw.rotation.x).toBeGreaterThan(0.45);
            if (i === 24) expect(jaw.rotation.x).toBeCloseTo(0, 2);
          }
          if (clip.name === "Death" && i === 48) {
            expect(box.max.y * scale).toBeLessThan(token.targetHeight * 0.65);
          }
          reachZ.push((contact!.getWorldPosition(new T.Vector3()).z - center.z) * scale);
        }

        if (clip.name === "Attack") {
          expect(clip.duration * 500).toBeCloseTo(cue, 2);
          const maxReach = Math.max(...reachZ);
          expect(reachZ[24]).toBeCloseTo(maxReach, 2);
          expect(reachZ[24] - reachZ[0]).toBeGreaterThan(0.28);
        }
        if (clip.name !== "Death") {
          expect(reachZ[0]).toBeCloseTo(reachZ[48], 3);
        }
        mixer.stopAllAction();
      }
    },
  );
});
