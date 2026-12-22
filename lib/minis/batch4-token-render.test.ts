import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { expect, test } from "vitest";
import { SINEIRO_CORROMPIDO_TOKEN, GUARDIAO_DE_BRONZE_TOKEN, GUARDIAO_DO_ABISMO_TOKEN } from "./monster-tokens";

const entries = [
  { token: SINEIRO_CORROMPIDO_TOKEN, watched: "Spell_Origin" },
  { token: GUARDIAO_DE_BRONZE_TOKEN, watched: "wristr" },
  { token: GUARDIAO_DO_ABISMO_TOKEN, watched: "AbismoClawR" },
];

test.each(entries)("$token.id ships the verified GLB, grounding and meaningful attack timing", async ({ token, watched }) => {
  const file = readFileSync(resolve(process.cwd(), "public", "." + token.url));
  const reference = readFileSync(resolve(process.cwd(), "assets/monsters/batch4/glbs", basename(token.url)));
  expect(file.equals(reference)).toBe(true);
  const { scene, animations } = await new GLTFLoader().parseAsync(new Uint8Array(file).buffer, "");
  expect(new THREE.Box3().setFromObject(scene, true).min.y).toBeCloseTo(0, 3);
  expect(animations.map(a => a.name)).toEqual(["Idle", "Walk", "Attack", "Hit", "Death"]);
  const node = scene.getObjectByName(watched)!;
  expect(node).toBeTruthy();
  const clip = animations.find(a => a.name === "Attack")!;
  const mixer = new THREE.AnimationMixer(scene);
  const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1).play();
  action.clampWhenFinished = true;
  const sample = (t: number) => {
    mixer.setTime(t);
    scene.updateMatrixWorld(true);
    return node.getWorldPosition(new THREE.Vector3());
  };
  const cue = (token.spellReleaseMs ?? token.impactCueMs!) / 1000;
  const rest = sample(0);
  const contact = sample(cue);
  expect(contact.distanceTo(rest)).toBeGreaterThan(.16);
  if (token.spellReleaseMs) {
    expect(node.parent?.name).toBe("Cetro_Bronze");
    expect(token.projectileSocket).toBe(node.name);
    expect(contact.z - rest.z).toBeGreaterThan(.32);
  }
  if (token.id === "guardiao-do-abismo") {
    const wave = scene.getObjectByName("AbismoOnda")!;
    expect(wave.scale.x).toBeGreaterThan(.57);
    sample(clip.duration - .001);
    expect(wave.scale.x).toBeLessThan(.02);
  }
});
