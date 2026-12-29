import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, test } from "vitest";
import { getMonster } from "@/lib/data/srd";
import { listMonsterCatalog, tokenStatus } from "@/lib/data/srd/catalog";
import { BESTIARIO_LOTE22_TOKENS } from "./bestiario-lote22";
import {
  KAYKIT_GENERIC_ENEMY,
  isEmbeddedMonster,
  isKaykitMonster,
  kaykitAttackClip,
  monsterMotionClips,
  resolveMonsterToken,
} from "./kaykit";
import { miniSpec, sizeGridSquares, sizeScale } from "./manifest";

const CASES = [
  { id: "cloaker", size: "large", squares: 2, cr: 5, attackKind: "natural", cue: 505 },
  { id: "dark-naga", size: "large", squares: 2, cr: 8, attackKind: "natural", cue: 515 },
  { id: "delver", size: "huge", squares: 3, cr: 9, attackKind: "natural", cue: 555 },
  { id: "destrachan", size: "large", squares: 2, cr: 8, attackKind: "natural", cue: 515 },
  { id: "drider", size: "large", squares: 2, cr: 7, attackKind: "melee", cue: 510 },
  { id: "ethereal-filcher", size: "medium", squares: 1, cr: 3, attackKind: "natural", cue: 455 },
  { id: "folugub", size: "medium", squares: 1, cr: 2, attackKind: "touch", cue: 440 },
  { id: "gibbering-mouther", size: "medium", squares: 1, cr: 5, attackKind: "natural", cue: 450 },
  { id: "grick", size: "medium", squares: 1, cr: 3, attackKind: "natural", cue: 455 },
  { id: "guardian-naga", size: "large", squares: 2, cr: 10, attackKind: "natural", cue: 520 },
] as const;

interface ManifestEntry {
  id: string;
  url: string;
  bytes: number;
  sha256: string;
  clips: { name: string; duration: number }[];
}

const manifest: ManifestEntry[] = JSON.parse(
  readFileSync(resolve(process.cwd(), "assets/monsters/lote22/manifest.json"), "utf8"),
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

describe("Bestiário Global — Lote 22 (10 aberrações)", () => {
  test("exports 10 unique tokens with distinct GLBs and never falls back to generic", () => {
    expect(BESTIARIO_LOTE22_TOKENS).toHaveLength(10);
    expect(new Set(BESTIARIO_LOTE22_TOKENS.map((t) => t.url)).size).toBe(10);
    for (const c of CASES) {
      expect(catalog.find((item) => item.id === c.id)?.token).toBe("unique");
      expect(miniSpec(c.id)?.url).not.toBe(KAYKIT_GENERIC_ENEMY);
    }
    expect(miniSpec("zombie")?.url).toBe(KAYKIT_GENERIC_ENEMY);
  });

  test("Escavador fits the board and strikes with both scoops at contact", async () => {
    const spec = miniSpec("delver")!;
    const { gltf } = await loadGlb(spec.url);
    const bounds = new THREE.Box3().setFromObject(gltf.scene);
    const scale = sizeScale("huge") * spec.scale / bounds.getSize(new THREE.Vector3()).y;
    const center = bounds.getCenter(new THREE.Vector3());
    const half = sizeGridSquares("huge") / 2;
    for (const clip of gltf.animations.filter((c) => ["Idle", "Walk"].includes(c.name))) {
      for (let i = 0; i < 12; i++) {
        const box = samplePoseBounds(gltf.scene, clip, clip.duration * i / 12);
        for (const point of [box.min, box.max]) {
          expect(Math.abs(point.x - center.x) * scale).toBeLessThan(half);
          expect(Math.abs(point.z - center.z) * scale).toBeLessThan(half);
        }
      }
    }
    const mixer = new THREE.AnimationMixer(gltf.scene);
    mixer.clipAction(gltf.animations.find((c) => c.name === "Attack")!).play();
    const cue = resolveMonsterToken("delver")!.impactCueMs! / 1000;
    for (const name of ["ScoopL", "ScoopR"]) {
      const extent = (time: number) => {
        mixer.setTime(time);
        gltf.scene.updateMatrixWorld(true);
        return new THREE.Box3().setFromObject(gltf.scene.getObjectByName(name)!, true).max.z;
      };
      const impact = extent(cue);
      expect((impact - extent(0)) * scale).toBeGreaterThan(0.5);
      expect(impact).toBeGreaterThan(extent(cue - 0.09));
      expect(impact).toBeGreaterThan(extent(cue + 0.09));
    }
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
      expect(buf.length).toBeLessThan(1_000_000);

      const clips = new Map(gltf.animations.map((c) => [c.name, c]));
      for (const req of ["Idle", "Walk", "Attack", "Hit", "Death"]) {
        expect(clips.has(req)).toBe(true);
      }

      const idleBox = samplePoseBounds(gltf.scene, clips.get("Idle")!, 0);
      const idleH = idleBox.max.y - idleBox.min.y;
      expect(idleBox.min.y).toBeGreaterThanOrEqual(-0.04);
      expect(idleBox.min.y).toBeLessThanOrEqual(0.05);
      expect(idleH).toBeGreaterThan(0.14);

      const walkClip = clips.get("Walk")!;
      const walkBox = samplePoseBounds(gltf.scene, walkClip, walkClip.duration * 0.25);
      expect(walkBox.min.y).toBeGreaterThanOrEqual(-0.04);

      const atkClip = clips.get("Attack")!;
      expect(cue).toBeGreaterThan(0);
      expect(cue).toBeLessThan(atkClip.duration * 1000);
      const atkStart = samplePoseBounds(gltf.scene, atkClip, 0);
      const atkPeak = samplePoseBounds(gltf.scene, atkClip, atkClip.duration * 0.5);
      expect(atkPeak.max.z).toBeGreaterThan(atkStart.max.z + 0.05);

      const deathClip = clips.get("Death")!;
      const deathEnd = samplePoseBounds(gltf.scene, deathClip, deathClip.duration);
      const deathH = deathEnd.max.y - deathEnd.min.y;
      expect(deathEnd.min.y).toBeGreaterThanOrEqual(-0.04);
      expect(deathH).toBeLessThan(idleH * 0.72);
    },
  );
});
