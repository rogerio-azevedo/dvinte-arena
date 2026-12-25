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
import { BESTIARIO_LOTE01_TOKENS } from "./bestiario-lote01";
import manifest from "../../assets/monsters/lote01/manifest.json";

const CASES = [
  { id: "horse-light", size: "large", squares: 2, cr: 1, attackId: "hoof", cue: 510, family: "equid" },
  { id: "horse-heavy", size: "large", squares: 2, cr: 1, attackId: "hoof", cue: 550, family: "equid" },
  { id: "mule", size: "large", squares: 2, cr: 1, attackId: "hoof", cue: 500, family: "equid" },
  { id: "warhorse-light", size: "large", squares: 2, cr: 1, attackId: "hoof", cue: 515, family: "equid" },
  { id: "warhorse-heavy", size: "large", squares: 2, cr: 2, attackId: "hoof", cue: 560, family: "equid" },
  { id: "bear-black", size: "medium", squares: 1, cr: 2, attackId: "claw", cue: 470, family: "bear" },
  { id: "bear-brown", size: "large", squares: 2, cr: 4, attackId: "claw", cue: 520, family: "bear" },
  { id: "bear-polar", size: "large", squares: 2, cr: 4, attackId: "claw", cue: 525, family: "bear" },
  { id: "dire-bear", size: "large", squares: 2, cr: 7, attackId: "claw", cue: 545, family: "bear" },
  { id: "legendary-bear", size: "large", squares: 2, cr: 9, attackId: "claw", cue: 560, family: "bear" },
] as const;

const catalog = listMonsterCatalog();
const parseGlb = (file: Buffer) =>
  new GLTFLoader().parseAsync(new Uint8Array(file).buffer, "");

describe("Bestiário Global — Lote 01 (equídeos e ursos)", () => {
  test("exports 10 unique tokens with distinct GLBs and never falls back to generic", () => {
    expect(BESTIARIO_LOTE01_TOKENS).toHaveLength(10);
    expect(new Set(BESTIARIO_LOTE01_TOKENS.map((t) => t.url)).size).toBe(10);
    for (const c of CASES) {
      const entry = catalog.find((item) => item.id === c.id);
      expect(entry?.token).toBe("unique");
      expect(miniSpec(c.id)?.url).not.toBe(KAYKIT_GENERIC_ENEMY);
    }
    // Preserves unmapped monsters outside the CR 1–13 scope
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
      expect(file.length).toBeLessThan(700 * 1024); // Stay compact within model budget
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

      const footPrefix = family === "equid" ? "Hoof" : "Paw";
      const feet = ["FR", "FL", "BR", "BL"].map((suffix) =>
        scene.getObjectByName(footPrefix + suffix),
      );
      for (const f of feet) expect(f).toBeDefined();
      const contact = scene.getObjectByName("Contact");
      expect(contact).toBeDefined();

      const bindBounds = new T.Box3().setFromObject(scene);
      const bindHeight = bindBounds.max.y - bindBounds.min.y;
      const scale = token.targetHeight / bindHeight;
      const center = bindBounds.getCenter(new T.Vector3());

      // Feet sit inside canonical baseRadius at Idle
      for (const f of feet) {
        const p = f!.getWorldPosition(new T.Vector3()).sub(center).multiplyScalar(scale);
        expect(Math.hypot(p.x, p.z)).toBeLessThan(baseRadius(token.size));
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
        const footStrides: number[][] = [[], [], [], []];

        for (let i = 0; i <= 48; i++) {
          mixer.setTime((clip.duration * i) / 48);
          scene.updateMatrixWorld(true);
          const box = new T.Box3().setFromObject(scene, true);
          // Grounded flush to y = 0 across all clips (never floating or sinking)
          expect(box.min.y).toBeGreaterThan(-0.005);
          expect(box.min.y).toBeLessThan(0.025);

          if (clip.name === "Death" && i === 48) {
            expect(box.max.y * scale).toBeLessThan(token.targetHeight * 0.65);
          }

          reachZ.push((contact!.getWorldPosition(new T.Vector3()).z - center.z) * scale);
          feet.forEach((f, idx) => {
            footStrides[idx]!.push(
              (f!.getWorldPosition(new T.Vector3()).z - center.z) * scale,
            );
          });
        }

        if (clip.name === "Attack") {
          expect(clip.duration * 500).toBeCloseTo(cue, 2);
          const maxReach = Math.max(...reachZ);
          expect(reachZ[24]).toBeCloseTo(maxReach, 2);
          expect(reachZ[24] - reachZ[0]).toBeGreaterThan(0.28);
        }
        if (clip.name === "Walk") {
          for (const stride of footStrides) {
            expect(stride[0]).toBeCloseTo(stride[48], 3);
            expect(Math.max(...stride) - Math.min(...stride)).toBeGreaterThan(0.25);
          }
        }
        if (clip.name !== "Death") {
          expect(reachZ[0]).toBeCloseTo(reachZ[48], 3);
        }
        mixer.stopAllAction();
      }
    },
  );
});
