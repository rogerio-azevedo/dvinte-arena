import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, test } from "vitest";
import { getMonster, listMonsterCatalog } from "@/lib/data/srd";
import { miniSpec, sizeGridSquares, sizeScale } from "./manifest";
import {
  KAYKIT_GENERIC_ENEMY,
  attackVisual,
  isEmbeddedMonster,
  kaykitAttackClip,
  monsterMotionClips,
  resolveMonsterToken,
} from "./kaykit";
import { BESTIARIO_LOTE04_TOKENS } from "./bestiario-lote04";
import manifest from "../../assets/monsters/lote04/manifest.json";

const CASES = [
  { id: "constrictor-snake-giant", size: "huge", squares: 3, cr: 5, attackId: "bite", cue: 530 },
  { id: "ape", size: "large", squares: 2, cr: 2, attackId: "claws", cue: 495 },
  { id: "baleen-whale", size: "gargantuan", squares: 4, cr: 6, attackId: "tail-slap", cue: 590 },
  { id: "bat-swarm", size: "diminutive", squares: 1, cr: 2, attackId: "attack", cue: 430 },
  { id: "bison", size: "large", squares: 2, cr: 2, attackId: "gore", cue: 530 },
  { id: "boar", size: "medium", squares: 1, cr: 2, attackId: "gore", cue: 455 },
  { id: "cachalot-whale", size: "gargantuan", squares: 4, cr: 7, attackId: "bite", cue: 600 },
  { id: "camel", size: "large", squares: 2, cr: 1, attackId: "bite", cue: 515 },
  { id: "crocodile", size: "medium", squares: 1, cr: 2, attackId: "bite", cue: 460 },
  { id: "crocodile-giant", size: "huge", squares: 3, cr: 4, attackId: "bite", cue: 540 },
] as const;

const catalog = listMonsterCatalog();
const parseGlb = (file: Buffer) =>
  new GLTFLoader().parseAsync(new Uint8Array(file).buffer, "");

describe("Bestiário Global — Lote 04 (fauna terrestre, marinha e enxame)", () => {
  test("exports 10 unique tokens with distinct GLBs and never falls back to generic", () => {
    expect(BESTIARIO_LOTE04_TOKENS).toHaveLength(10);
    expect(new Set(BESTIARIO_LOTE04_TOKENS.map((t) => t.url)).size).toBe(10);
    for (const c of CASES) {
      expect(catalog.find((item) => item.id === c.id)?.token).toBe("unique");
      expect(miniSpec(c.id)?.url).not.toBe(KAYKIT_GENERIC_ENEMY);
    }
    expect(miniSpec("tarrasque")?.url).toBe(KAYKIT_GENERIC_ENEMY);
    expect(miniSpec("prismatic-dragon-young-adult")?.url).toBe(KAYKIT_GENERIC_ENEMY);
  });

  test.each(CASES)(
    "$id resolves sheet, footprint, self-contained GLB, ground contact, and attack cue",
    async ({ id, size, squares, cr, attackId, cue }) => {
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
          expect(box.min.y).toBeLessThan(0.035);

          if (clip.name === "Death" && i === 48) {
            expect(box.max.y * scale).toBeLessThan(token.targetHeight * 0.7);
          }
          reachZ.push((contact!.getWorldPosition(new T.Vector3()).z - center.z) * scale);
        }

        if (clip.name === "Attack") {
          expect(clip.duration * 500).toBeCloseTo(cue, 2);
          const maxReach = Math.max(...reachZ);
          expect(reachZ[24]).toBeCloseTo(maxReach, 1);
          expect(reachZ[24] - reachZ[0]).toBeGreaterThan(0.18);
        }
        if (clip.name !== "Death") {
          expect(reachZ[0]).toBeCloseTo(reachZ[48], 3);
        }
        mixer.stopAllAction();
      }
    },
  );
});
