import { readFileSync } from "node:fs";
import { describe, expect, test, vi } from "vitest";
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
    expect(token.breathVisual).toBeDefined();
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
  // Lote 46: Dragão da Força agora tem um GLB próprio, não pode reutilizar o rig/alias dos cromáticos/metálicos Codex.
  const force = resolveMonsterToken("force-dragon-adult");
  expect(force?.id).toBe("force-dragon-adult");
  expect(force?.url).toBe("/minis/tokens/monsters/force-dragon-adult.glb");
  expect(DRAGON_COLOR_TOKENS.some((token) => token.id === force?.id || token.url === force?.url)).toBe(false);
  // Lote 47: o prismático possui modelo próprio sem reutilizar o rig dos dragões padrão Codex.
  const prismatic = resolveMonsterToken("prismatic-dragon-adult");
  expect(prismatic?.id).toBe("prismatic-dragon-adult");
  expect(prismatic?.url).toBe("/minis/tokens/monsters/prismatic-dragon-adult.glb");
  expect(DRAGON_COLOR_TOKENS.some((token) => token.id === prismatic?.id || token.url === prismatic?.url)).toBe(false);
}, 30000);

test("all 120 standard dragon sheets show the breath forms described in their SRD text", async () => {
  const { DRAGON_COLOR_TOKENS, attackVisual, kaykitAttackClip, resolveMonsterToken } =
    await import("@/lib/minis/kaykit");
  const { BREATHS } = await import("@/lib/minis/fx/fire-breath");
  const descriptions = {
    fire: "cone of fire",
    fireLine: "line of fire",
    cold: "cone of cold",
    acid: "line of acid",
    lightning: "line of lightning",
    corrosive: "cone of corrosive (acid) gas",
    sleep: "cone of sleep",
    repulsion: "cone of repulsion gas",
    slow: "cone of slow gas",
    weakening: "cone of weakening gas",
    paralysis: "cone of paralyzing gas",
  };
  const ids = [...RED_DRAGON_MONSTER_IDS, ...DRAGON_COLOR_TOKENS.flatMap(t => t.monsterIds)];
  expect(new Set(ids).size).toBe(120);
  for (const id of ids) {
    const token = resolveMonsterToken(id)!;
    const text = getMonster(id).specialAttacksText!;
    const visuals = [token.breathVisual, token.alternateBreath].filter(v => v !== undefined);
    expect(visuals, id).toHaveLength(text.includes(" or ") ? 2 : 1);
    for (const visual of visuals) {
      expect(text, id).toContain(descriptions[visual]);
      const line = ["line", "bolt"].includes(BREATHS[visual].shape);
      expect(descriptions[visual].startsWith("line"), id).toBe(line);
    }
    expect(token.breathReleaseMs).toBe(650);
    for (const kind of ["ranged", "ranged-touch"] as const) {
      expect(attackVisual(id, kind, "breath")).toBe("spell");
      expect(kaykitAttackClip(id, kind, "breath")).toBe("Dragon_Breath");
    }
    expect(attackVisual(id, "natural", "bite")).toBe("melee");
    expect(kaykitAttackClip(id, "natural", "bite")).toBe("Dragon_Bite");
    expect(kaykitAttackClip(id, "natural", "claw")).toBe("Dragon_Claw");
    expect(kaykitAttackClip(id, "natural", "tail")).toBe("Dragon_Tail_Slap");
  }
});

test("animated variants keep the mouth socket without projecting the baked orange flame", async () => {
  const { loadFigure } = await import("@/lib/minis/figure");
  const loader = vi.spyOn(GLTFLoader.prototype, "loadAsync");
  try {
    for (const id of ["blue-dragon-adult", "gold-dragon-adult", "red-dragon-adult"]) {
      const template = await parse(readFileSync("public" + miniSpec(id)!.url));
      const breath = template.animations.find(c => c.name === "Dragon_Breath")!;
      loader.mockResolvedValueOnce(template);
      const model = await loadFigure(id, "monsters", "D", 1.5);
      const motion = model.userData.motion;
      expect(motion.play("Dragon_Breath")).toBe(true);
      motion.mixer.update(breath.duration * 0.55);
      const socket = model.getObjectByName("Spell_Origin")!;
      expect(socket.scale.x > 0.1, id).toBe(id === "red-dragon-adult");
      expect(breath.tracks.some(t => t.name === "Spell_Origin.scale")).toBe(true);
    }
  } finally {
    loader.mockRestore();
  }
});
