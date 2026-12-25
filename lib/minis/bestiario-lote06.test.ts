import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, test } from "vitest";
import { getMonster } from "@/lib/data/srd";
import { listMonsterCatalog, tokenStatus } from "@/lib/data/srd/catalog";
import { BESTIARIO_LOTE06_TOKENS } from "./bestiario-lote06";
import {
  KAYKIT_GENERIC_ENEMY,
  isEmbeddedMonster,
  isKaykitMonster,
  kaykitAttackClip,
  monsterMotionClips,
  resolveMonsterToken,
} from "./kaykit";
import { miniSpec, sizeGridSquares } from "./manifest";

const CASES = [
  { id: "octopus", size: "small", squares: 1, cr: 1, attackKind: "melee", cue: 440 },
  { id: "octopus-giant", size: "large", squares: 2, cr: 8, attackKind: "natural", cue: 520 },
  { id: "orca", size: "huge", squares: 3, cr: 5, attackKind: "natural", cue: 530 },
  { id: "rat-swarm", size: "tiny", squares: 1, cr: 2, attackKind: "melee", cue: 410 },
  { id: "rhinoceros", size: "large", squares: 2, cr: 4, attackKind: "natural", cue: 540 },
  { id: "roc", size: "gargantuan", squares: 4, cr: 9, attackKind: "natural", cue: 580 },
  { id: "squid", size: "medium", squares: 1, cr: 1, attackKind: "melee", cue: 450 },
  { id: "squid-giant", size: "huge", squares: 3, cr: 9, attackKind: "natural", cue: 560 },
  { id: "wolverine", size: "medium", squares: 1, cr: 2, attackKind: "natural", cue: 445 },
  { id: "six-headed-hydra", size: "huge", squares: 3, cr: 5, attackKind: "melee", cue: 520 },
] as const;

interface ManifestEntry {
  id: string;
  url: string;
  bytes: number;
  sha256: string;
  clips: { name: string; duration: number }[];
}

const manifest: ManifestEntry[] = JSON.parse(
  readFileSync(resolve(process.cwd(), "assets/monsters/lote06/manifest.json"), "utf8"),
);
const catalog = listMonsterCatalog();

async function loadGlb(publicUrl: string) {
  const diskPath = resolve(process.cwd(), "public", publicUrl.replace(/^\//, ""));
  expect(existsSync(diskPath)).toBe(true);
  const buf = readFileSync(diskPath);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const loader = new GLTFLoader();
  const gltf = await loader.parseAsync(ab, "");
  return { buf, gltf };
}

function samplePoseBounds(root: THREE.Object3D, clip: THREE.AnimationClip, t: number) {
  const clone = root.clone(true);
  const mixer = new THREE.AnimationMixer(clone);
  const action = mixer.clipAction(clip);
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  mixer.setTime(t);
  clone.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(clone, true);
}

describe("Bestiário Global — Lote 06 (cefalópodes, orca, enxame de ratos, rinoceronte, roca, carcaju e hidra 6 cabeças)", () => {
  test("exports 10 unique tokens with distinct GLBs and never falls back to generic", () => {
    expect(BESTIARIO_LOTE06_TOKENS).toHaveLength(10);
    expect(new Set(BESTIARIO_LOTE06_TOKENS.map((t) => t.url)).size).toBe(10);
    for (const c of CASES) {
      expect(catalog.find((item) => item.id === c.id)?.token).toBe("unique");
      expect(miniSpec(c.id)?.url).not.toBe(KAYKIT_GENERIC_ENEMY);
    }
    expect(miniSpec("tarrasque")?.url).toBe(KAYKIT_GENERIC_ENEMY);
    expect(miniSpec("prismatic-dragon-young-adult")?.url).toBe(KAYKIT_GENERIC_ENEMY);
  });

  test.each(CASES)(
    "$id resolves sheet, footprint, self-contained GLB, ground contact, and attack cue",
    async ({ id, size, squares, cr, attackKind, cue }) => {
      const token = resolveMonsterToken(id)!;
      const monster = getMonster(id);
      const spec = miniSpec(id)!;

      expect(token).toBeDefined();
      expect(token.monsterIds).toEqual([id]);
      expect(monster).toMatchObject({ id, size, cr });
      expect(token.size).toBe(monster.size);
      expect(sizeGridSquares(monster.size)).toBe(squares);
      expect(spec.url).toBe(token.url);
      expect(isEmbeddedMonster(id)).toBe(true);
      expect(isKaykitMonster(id)).toBe(false);
      expect(tokenStatus(id)).toBe("unique");
      expect(token.impactCueMs).toBe(cue);
      expect(kaykitAttackClip(id, attackKind, monster.attacks[0]?.name)).toBe("Attack");
      expect(monsterMotionClips(id)).toMatchObject({
        idle: expect.arrayContaining(["Idle"]),
        walk: expect.arrayContaining(["Walk"]),
        hit: ["Hit"],
        death: ["Death"],
      });

      const entry = manifest.find((m) => m.id === id);
      expect(entry).toBeDefined();

      const { buf, gltf } = await loadGlb(token.url);
      expect(buf.length).toBe(entry!.bytes);
      expect(createHash("sha256").update(buf).digest("hex")).toBe(entry!.sha256);
      expect(buf.length).toBeLessThan(1_800_000);

      const clips = new Map(gltf.animations.map((c) => [c.name, c]));
      for (const req of ["Idle", "Walk", "Attack", "Hit", "Death"]) {
        expect(clips.has(req)).toBe(true);
      }

      if (id === "six-headed-hydra") {
        let headNodes = 0;
        gltf.scene.traverse((o) => {
          if (/^Head\d+$/.test(o.name)) headNodes++;
        });
        expect(headNodes).toBe(6);
        for (const v of ["Attack_Head1", "Attack_Head6", "Attack_Head2", "Attack_Head5"]) {
          expect(clips.has(v)).toBe(true);
        }
      }

      const idleBox = samplePoseBounds(gltf.scene, clips.get("Idle")!, 0);
      const idleH = idleBox.max.y - idleBox.min.y;
      expect(idleBox.min.y).toBeGreaterThanOrEqual(-0.04);
      expect(idleBox.min.y).toBeLessThanOrEqual(0.05);
      expect(idleH).toBeGreaterThan(0.08);

      const walkClip = clips.get("Walk")!;
      const walkBox = samplePoseBounds(gltf.scene, walkClip, walkClip.duration * 0.25);
      expect(walkBox.min.y).toBeGreaterThanOrEqual(-0.04);

      const atkClip = clips.get("Attack")!;
      expect(cue).toBeGreaterThan(0);
      expect(cue).toBeLessThan(atkClip.duration * 1000);
      const atkStart = samplePoseBounds(gltf.scene, atkClip, 0);
      const atkPeak = samplePoseBounds(gltf.scene, atkClip, atkClip.duration * 0.5);
      expect(atkPeak.max.z).toBeGreaterThan(atkStart.max.z + 0.04);

      const deathClip = clips.get("Death")!;
      const deathEnd = samplePoseBounds(gltf.scene, deathClip, deathClip.duration);
      const deathH = deathEnd.max.y - deathEnd.min.y;
      expect(deathEnd.min.y).toBeGreaterThanOrEqual(-0.04);
      expect(deathH).toBeLessThan(idleH * 0.72);
    },
  );
});
