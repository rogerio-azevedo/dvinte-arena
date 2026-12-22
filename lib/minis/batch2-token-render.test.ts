import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { describe, expect, test } from "vitest";
import { CUBO_GELATINOSO_TOKEN, GARGULA_TOKEN, GELATINA_OCRE_TOKEN } from "./monster-tokens";
import { normalizeModel } from "./figure";
import { miniSpec } from "./manifest";

const entries = [
  { token: GARGULA_TOKEN, root: "GargCore", joint: "GargWingL", skin: null },
  { token: CUBO_GELATINOSO_TOKEN, root: "CubeCore", joint: "CubePseudopod", skin: "CubeSkin" },
  { token: GELATINA_OCRE_TOKEN, root: "JellyCore", joint: "JellyWave", skin: "JellySkin" },
] as const;

describe("batch 2 GLB geometry and runtime animation", () => {
  test.each(entries)("$token.id matches its source, fits the grounded visual scale and plays attacks and deaths", async ({ token, root, joint, skin }) => {
    const binary = readFileSync(resolve(process.cwd(), "public", "." + token.url));
    const original = readFileSync(resolve(process.cwd(), "assets/monsters/batch2/glbs", basename(token.url)));
    expect(binary.equals(original)).toBe(true);
    const data = new Uint8Array(binary).buffer;
    const { scene, animations } = await new GLTFLoader().parseAsync(data, "");
    const spec = miniSpec(token.monsterIds[0])!;
    const visualScale = spec.height * spec.scale;
    const wrapper = normalizeModel(scene, visualScale, 0, spec.alphaLayers);
    const restBounds = new THREE.Box3().setFromObject(wrapper, Boolean(skin));
    expect(restBounds.min.y).toBeCloseTo(0, 4);
    expect(restBounds.max.y).toBeCloseTo(visualScale, 4);
    expect(restBounds.getCenter(new THREE.Vector3()).x).toBeCloseTo(0, 4);
    expect(restBounds.getCenter(new THREE.Vector3()).z).toBeCloseTo(0, 4);
    if (skin) {
      const surface = wrapper.getObjectByName(skin) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      expect(surface.material.transparent).toBe(true);
      expect(surface.material.depthWrite).toBe(false);
      expect(surface.castShadow).toBe(false);
      expect(surface.renderOrder).toBe(2);
      expect(surface.geometry.morphAttributes.position?.length ?? 0).toBeGreaterThan(0);
      wrapper.traverse((obj) => {
        const order = token.alphaLayers?.[obj.userData.name ?? obj.name];
        if (order !== undefined) expect(obj.renderOrder).toBe(order);
      });
    }
    const mixer = new THREE.AnimationMixer(scene);
    const body = wrapper.getObjectByName(root)!;
    const limb = wrapper.getObjectByName(joint)!;
    const sample = (clip: string, time: number) => {
      const source = animations.find((value) => value.name === clip)!;
      mixer.stopAllAction();
      const action = mixer.clipAction(source).reset().setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      mixer.setTime(time);
      return { pos: body.position.clone(), size: body.scale.clone(), limb: limb.quaternion.clone(), limbScale: limb.scale.clone() };
    };
    const before = sample("Attack", 0);
    const impact = sample("Attack", token.impactCueMs! / 1000);
    const after = sample("Attack", animations.find((clip) => clip.name === "Attack")!.duration);
    expect(before.limb.angleTo(impact.limb) + before.limbScale.distanceTo(impact.limbScale)).toBeGreaterThan(0.22);
    expect(before.pos.distanceTo(after.pos)).toBeLessThan(0.01);
    const death = sample("Death", animations.find((clip) => clip.name === "Death")!.duration);
    if (skin) expect(death.size.y).toBeLessThan(before.size.y * 0.3);
    else expect(death.pos.y).toBeLessThan(before.pos.y - 0.25);
  });
});
