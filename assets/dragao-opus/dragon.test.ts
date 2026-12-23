import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { AnimationMixer, Box3, LoopOnce, Matrix4, Vector3, type SkinnedMesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { getMonster } from "@/lib/data/srd/monsters";
import { OPUS_DRAGON, RED_DRAGON_MONSTER_IDS, isEmbeddedFigure } from "@/lib/minis/kaykit";
import { miniSpec, sizeSpec } from "@/lib/minis/manifest";

const source = readFileSync("assets/dragao-opus/dragao-vermelho.glb");
const published = readFileSync("public" + OPUS_DRAGON.url);
const parse = (data: Buffer) => {
  (globalThis as { self?: typeof globalThis }).self = globalThis;
  return new GLTFLoader().parseAsync(new Uint8Array(data).buffer, "");
};

const CLIPS = [
  "Idle_A",
  "Idle_B",
  "Walking_A",
  "Running_A",
  "Dragon_Bite",
  "Dragon_Claw",
  "Dragon_Tail_Slap",
  "Dragon_Breath",
  "Hit_A",
  "Dodge_Backward",
  "Death_A",
];

function skinnedBounds(scene: { updateMatrixWorld: (force?: boolean) => void; traverse: (fn: (o: unknown) => void) => void }) {
  scene.updateMatrixWorld(true);
  const box = new Box3();
  scene.traverse((obj) => {
    const mesh = obj as SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    mesh.skeleton.update();
    mesh.computeBoundingBox();
    box.union(mesh.boundingBox!.clone().applyMatrix4(mesh.matrixWorld as Matrix4));
  });
  return box;
}

describe("red dragon opus", () => {
  test("ships the source GLB with the arena clip names and its own palette", async () => {
    expect(source.equals(published)).toBe(true);
    expect(miniSpec(OPUS_DRAGON.id)?.url).toBe("/minis/tokens/monsters/dragao-codex.glb");
    expect(miniSpec(OPUS_DRAGON.id)?.scale).toBe(1.08);
    expect(isEmbeddedFigure(OPUS_DRAGON.id)).toBe(true);
    expect(OPUS_DRAGON.monsterIds).toEqual([]);
    const jsonLen = source.readUInt32LE(12);
    const doc = JSON.parse(source.subarray(20, 20 + jsonLen).toString("utf8")) as {
      images?: { mimeType: string }[];
      animations?: { name: string }[];
    };
    expect(doc.images?.[0]?.mimeType).toBe("image/png");
    expect(doc.animations?.map((clip) => clip.name).sort()).toEqual([...CLIPS].sort());
    const gltf = await parse(source);
    expect(gltf.scene.getObjectByName("Spell_Origin")).toBeDefined();
    expect(gltf.scene.getObjectByName("jaw")).toBeDefined();
  });

  test("idle and walk stay inside the sheet footprint for every age", async () => {
    const { scene, animations } = await parse(source);
    const mixer = new AnimationMixer(scene);
    const bind = skinnedBounds(scene);
    const bindHeight = bind.max.y - bind.min.y;
    for (const name of ["Idle_A", "Walking_A"]) {
      const clip = animations.find((item) => item.name === name)!;
      const action = mixer.clipAction(clip).setLoop(LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      for (let i = 0; i <= 8; i++) {
        mixer.setTime((clip.duration * i) / 8);
        const box = skinnedBounds(scene);
        const size = box.getSize(new Vector3());
        for (const id of RED_DRAGON_MONSTER_IDS) {
          const { height, gridSquares } = sizeSpec(getMonster(id).size);
          const scale = (height * OPUS_DRAGON.scale) / bindHeight;
          expect(size.x * scale, `${name} ${id}`).toBeLessThanOrEqual(gridSquares);
          expect(size.z * scale, `${name} ${id}`).toBeLessThanOrEqual(gridSquares);
        }
      }
      mixer.stopAllAction();
    }
  });

  test("every clip stays on the ground and keeps the root fixed", async () => {
    const { scene, animations } = await parse(source);
    const mixer = new AnimationMixer(scene);
    for (const clip of animations) {
      expect(clip.duration).toBeGreaterThan(0);
      expect(clip.tracks.some((track) => track.name.startsWith("root."))).toBe(false);
      const action = mixer.clipAction(clip).setLoop(LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      for (let i = 0; i <= 10; i++) {
        mixer.setTime((clip.duration * i) / 10);
        expect(skinnedBounds(scene).min.y, clip.name).toBeGreaterThanOrEqual(-0.002);
      }
      mixer.stopAllAction();
    }
  });
});
