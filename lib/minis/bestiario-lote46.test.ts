import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, test } from "vitest";
import { listMonsterCatalog, tokenStatus } from "@/lib/data/srd/catalog";
import { getMonster } from "@/lib/data/srd/monsters";
import {
  KAYKIT_GENERIC_ENEMY,
  isEmbeddedMonster,
  isKaykitMonster,
  kaykitAttackClip,
  monsterMotionClips,
  resolveMonsterToken,
} from "./kaykit";
import { miniSpec, sizeGridSquares } from "./manifest";
import { BESTIARIO_LOTE46_TOKENS } from "./bestiario-lote46";

const CASES = [
  { id: "ruin-swarm", size: "tiny", squares: 1, cr: 23, attackKind: "melee", cue: 420 },
  { id: "force-dragon-very-young", size: "huge", squares: 3, cr: 19, attackKind: "natural", cue: 515 },
  { id: "force-dragon-juvenile", size: "gargantuan", squares: 4, cr: 25, attackKind: "natural", cue: 535 },
  { id: "force-dragon-adult", size: "gargantuan", squares: 4, cr: 31, attackKind: "natural", cue: 545 },
  { id: "force-dragon-mature-adult", size: "colossal", squares: 6, cr: 35, attackKind: "natural", cue: 555 },
  { id: "force-dragon-old", size: "colossal", squares: 6, cr: 37, attackKind: "natural", cue: 560 },
  { id: "force-dragon-very-old", size: "colossal", squares: 6, cr: 39, attackKind: "natural", cue: 565 },
  { id: "force-dragon-ancient", size: "colossal", squares: 6, cr: 43, attackKind: "natural", cue: 570 },
  { id: "force-dragon-wyrm", size: "colossal", squares: 6, cr: 50, attackKind: "natural", cue: 575 },
  { id: "force-dragon-great-wyrm", size: "colossal", squares: 6, cr: 59, attackKind: "natural", cue: 580 },
] as const;

interface ManifestEntry {
  id: string;
  url: string;
  bytes: number;
  sha256: string;
  clips: { name: string; duration: number }[];
}

function parseGlb(buffer: Buffer): Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }> {
  const loader = new GLTFLoader();
  const ab = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
  return new Promise((res, rej) => {
    loader.parse(ab, "", (gltf) => res({ scene: gltf.scene, animations: gltf.animations }), rej);
  });
}

function sampleBounds(scene: THREE.Group, clip: THREE.AnimationClip, time: number) {
  const mixer = new THREE.AnimationMixer(scene);
  const act = mixer.clipAction(clip);
  act.play();
  act.time = time;
  mixer.update(0);
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  mixer.stopAllAction();
  return box;
}

describe("Bestiário Final — Lote 46 (Enxame da Ruína e Dragões da Força)", () => {
  const manifestPath = resolve(process.cwd(), "assets/monsters/lote46/manifest.json");
  const manifest: ManifestEntry[] = JSON.parse(readFileSync(manifestPath, "utf8"));

  test("exports 10 unique tokens with distinct GLBs and distinct hashes per age tier", () => {
    expect(BESTIARIO_LOTE46_TOKENS).toHaveLength(10);
    expect(manifest).toHaveLength(10);
    expect(new Set(BESTIARIO_LOTE46_TOKENS.map((t) => t.url)).size).toBe(10);
    expect(new Set(manifest.map((m) => m.sha256)).size).toBe(10);
    const catalog = new Map(listMonsterCatalog().map((e) => [e.id, e]));
    for (const c of CASES) {
      expect(tokenStatus(c.id)).toBe("unique");
      expect(catalog.get(c.id)?.token).toBe("unique");
    }
    expect(miniSpec("prismatic-dragon-young-adult")?.url).toBe(KAYKIT_GENERIC_ENEMY);
  });

  test.each(CASES)(
    "$id resolves sheet, footprint, self-contained GLB, ground contact, and attack cue",
    async ({ id, size, squares, cr, attackKind, cue }) => {
      const sheet = getMonster(id);
      expect(sheet).toBeDefined();
      expect(sheet?.size).toBe(size);
      expect(sheet?.cr).toBe(cr);
      expect(sizeGridSquares(size)).toBe(squares);

      const token = resolveMonsterToken(id);
      expect(token?.id).toBe(id);
      expect(isEmbeddedMonster(id)).toBe(true);
      expect(isKaykitMonster(id)).toBe(false);
      expect(miniSpec(id)?.url).toBe(`/minis/tokens/monsters/${id}.glb`);
      expect(kaykitAttackClip(id, attackKind, undefined)).toBe("Attack");
      expect(token?.impactCueMs).toBe(cue);

      const motion = monsterMotionClips(id);
      expect(motion.idle[0]).toBe("Idle");
      expect(motion.walk[0]).toBe("Walk");
      expect(motion.hit[0]).toBe("Hit");
      expect(motion.death[0]).toBe("Death");

      const filePath = resolve(process.cwd(), "public", token!.url.replace(/^\/+/, ""));
      expect(existsSync(filePath)).toBe(true);
      const glb = readFileSync(filePath);
      expect(glb.subarray(0, 4).toString("ascii")).toBe("glTF");

      const entry = manifest.find((m) => m.id === id);
      expect(entry).toBeDefined();
      expect(entry?.bytes).toBe(glb.length);
      expect(entry?.sha256).toBe(createHash("sha256").update(glb).digest("hex"));

      const { scene, animations } = await parseGlb(glb);
      const clips = new Map(animations.map((a) => [a.name, a]));
      for (const name of ["Idle", "Walk", "Attack", "Hit", "Death"]) {
        const clip = clips.get(name);
        expect(clip, `${id} missing ${name}`).toBeDefined();
        expect(clip!.duration).toBeGreaterThan(0.35);
      }

      const atkClip = clips.get("Attack")!;
      expect(cue / 1000).toBeGreaterThan(0.18);
      expect(cue / 1000).toBeLessThan(atkClip.duration * 0.88);

      const idleStart = sampleBounds(scene, clips.get("Idle")!, 0);
      const idleH = idleStart.max.y - idleStart.min.y;
      expect(idleStart.min.y).toBeGreaterThanOrEqual(-0.04);
      expect(idleStart.min.y).toBeLessThanOrEqual(0.05);
      expect(idleH).toBeGreaterThan(0.14);

      const atkStart = sampleBounds(scene, atkClip, 0);
      const atkPeak = sampleBounds(scene, atkClip, atkClip.duration * 0.5);
      expect(atkPeak.max.z).toBeGreaterThan(atkStart.max.z + 0.05);

      const deathClip = clips.get("Death")!;
      const deathEnd = sampleBounds(scene, deathClip, deathClip.duration);
      const deathH = deathEnd.max.y - deathEnd.min.y;
      expect(deathEnd.min.y).toBeGreaterThanOrEqual(-0.04);
      expect(deathH).toBeLessThan(idleH * 0.72);
    },
  );
});
