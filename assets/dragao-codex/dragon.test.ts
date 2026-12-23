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
    expect(source.equals(original)).toBe(true);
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

test("all nine standard color variants retain the Codex rig, clips, exact ages and safe breath visuals", async () => {
  const { DRAGON_COLOR_TOKENS, resolveMonsterToken } = await import("@/lib/minis/kaykit");
  const { listMonsterCatalog } = await import("@/lib/data/srd/catalog");
  const catalog = new Map(listMonsterCatalog().map(e => [e.id, e]));
  expect(DRAGON_COLOR_TOKENS).toHaveLength(9);
  const { animations, scene } = await parse(source);
  const originalMesh = scene.getObjectByName("DragaoVermelho") as SkinnedMesh;
  const original = originalMesh.geometry.getAttribute("color");
  for (const token of DRAGON_COLOR_TOKENS) {
    expect(token.monsterIds).toHaveLength(12);
    expect(token.breathVisual).toBeUndefined();
    for (const id of token.monsterIds) {
      expect(catalog.get(id)?.token).toBe("unique");
      expect(resolveMonsterToken(id)?.id).toBe(token.id);
      expect(miniSpec(id)?.url).toBe(token.url);
      expect(miniSpec(id)?.height).toBe(sizeSpec(getMonster(id).size).height);
    }
    const file = readFileSync("public" + token.url);
    const recolored = await parse(file);
    expect(recolored.animations.map(c => c.name)).toEqual(animations.map(c => c.name));
    const mesh = recolored.scene.getObjectByName("DragaoVermelho") as SkinnedMesh;
    expect(mesh.skeleton.bones.map(b => b.name)).toEqual(originalMesh.skeleton.bones.map(b => b.name));
    expect(mesh.geometry.getAttribute("position").array).toEqual(originalMesh.geometry.getAttribute("position").array);
    const palette = mesh.geometry.getAttribute("color");
    let changed = 0;
    for(let i=0;i<original.count;i++) if (Math.abs(palette.getX(i)-original.getX(i))+Math.abs(palette.getY(i)-original.getY(i))+Math.abs(palette.getZ(i)-original.getZ(i))>1e-5) changed++;
    expect(changed).toBeGreaterThan(original.count * .6);
    expect(changed).toBeLessThan(original.count);
    expect(recolored.scene.getObjectByName("Spell_Origin")).toBeDefined();
  }
  expect(resolveMonsterToken("force-dragon-adult")).toBeUndefined();
  expect(resolveMonsterToken("prismatic-dragon-adult")).toBeUndefined();
}, 30000);
