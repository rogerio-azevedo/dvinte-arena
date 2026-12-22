import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { AnimationMixer, LoopOnce, SkinnedMesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { getMonster } from "@/lib/data/srd/monsters";
import { CODEX_DRAGON, RED_DRAGON_MONSTER_IDS, isEmbeddedFigure } from "@/lib/minis/kaykit";
import { miniSpec, sizeSpec } from "@/lib/minis/manifest";

const source = readFileSync("assets/dragao-codex/dragao-vermelho.glb");
const published = readFileSync("public" + CODEX_DRAGON.url);
const parse = (data: Buffer) => new GLTFLoader().parseAsync(new Uint8Array(data).buffer, "");

describe("red dragon comparison", () => {
  test("ships the source GLB intact and shares the arena animation names", async () => {
    expect(source.equals(published)).toBe(true);
    expect(miniSpec(CODEX_DRAGON.id)?.url).toBe(CODEX_DRAGON.url);
    expect(isEmbeddedFigure(CODEX_DRAGON.id)).toBe(true);
    const arena = miniSpec("red-dragon-adult")!;
    const original = readFileSync("public" + arena.url);
    expect(source.equals(original)).toBe(false);
    const [standard, codex] = await Promise.all([parse(original), parse(source)]);
    expect(codex.animations.map((c) => c.name)).toEqual(
      expect.arrayContaining(standard.animations.map((c) => c.name)),
    );
    expect(codex.scene.getObjectByName("Spell_Origin")).toBeDefined();
  });

  test("keeps the paws inside the sheet footprint at rest across all ages", async () => {
    const { scene } = await parse(source);
    scene.updateMatrixWorld(true);
    const mesh = scene.getObjectByName("DragaoVermelho") as SkinnedMesh;
    mesh.computeBoundingBox();
    const bounds = mesh.boundingBox!;
    const feet = mesh.skeleton.bones.filter((b) => b.name.endsWith("Paw"));
    expect(feet).toHaveLength(4);
    for (const id of RED_DRAGON_MONSTER_IDS) {
      const { height, gridSquares } = sizeSpec(getMonster(id).size);
      const scale = (height * miniSpec(id)!.scale) / (bounds.max.y - bounds.min.y);
      for (const { position } of feet) {
        expect(Math.max(Math.abs(position.x), Math.abs(position.z)) * scale).toBeLessThan(gridSquares / 2);
      }
    }
  });

  test("every clip stays grounded or airborne without root motion", async () => {
    const { scene, animations } = await parse(source);
    const mesh = scene.getObjectByName("DragaoVermelho") as SkinnedMesh;
    const mixer = new AnimationMixer(scene);
    for (const clip of animations) {
      expect(clip.duration).toBeGreaterThan(0);
      expect(clip.tracks.some((t) => t.name.startsWith("root."))).toBe(false);
      const action = mixer.clipAction(clip).setLoop(LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      for (let i = 0; i <= 12; i++) {
        mixer.setTime((clip.duration * i) / 12);
        scene.updateMatrixWorld(true);
        mesh.computeBoundingBox();
        expect(mesh.boundingBox!.min.y, clip.name).toBeGreaterThanOrEqual(-0.001);
      }
      mixer.stopAllAction();
    }
  });
});
