import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { describe, expect, test } from "vitest";
import { CAPITAO_ORC_TOKEN, ESPECTRO_TOKEN, GUARDIAO_KOBOLD_TOKEN, ZUMBI_HUMANO_TOKEN } from "./monster-tokens";
import { normalizeModel } from "./figure";
import { miniSpec, sizeGridSquares } from "./manifest";

const tokens = [GUARDIAO_KOBOLD_TOKEN, CAPITAO_ORC_TOKEN, ZUMBI_HUMANO_TOKEN, ESPECTRO_TOKEN];
describe("render e animação dos tokens do lote 3", () => {
  test.each(tokens)("$id preserva porte, cue, origem e pose final de derrota", async (token) => {
    const binary = readFileSync(resolve("public", "." + token.url));
    const original = readFileSync(resolve("assets/monsters/batch3/glbs", basename(token.url)));
    expect(binary.equals(original)).toBe(true);

    const { scene, animations } = await new GLTFLoader().parseAsync(new Uint8Array(binary).buffer, "");
    const spec = miniSpec(token.monsterIds[0] ?? token.id)!;
    const wrapper = normalizeModel(scene, spec.scale * spec.height, 0, spec.alphaLayers);
    wrapper.position.y = spec.elevation ?? 0;
    const bounds = () => new THREE.Box3().setFromObject(wrapper, true);
    expect(bounds().min.y).toBeCloseTo(spec.elevation ?? 0, 3);
    expect(Math.abs(bounds().getSize(new THREE.Vector3()).y - token.targetHeight)).toBeLessThan(0.02);
    expect(sizeGridSquares(token.size)).toBe(1);
    expect(animations.map((clip) => clip.name).sort()).toEqual(["Attack", "Death", "Hit", "Idle", "Walk"]);
    expect(animations.every((clip) => clip.validate() && !clip.tracks.some((track) => track.name.startsWith("root.")))).toBe(true);

    const mixer = new THREE.AnimationMixer(scene);
    const hand = scene.getObjectByName("handslotr")!;
    const sample = (name: string, t: number) => {
      mixer.stopAllAction();
      const clip = THREE.AnimationClip.findByName(animations, name)!;
      const action = mixer.clipAction(clip).reset().setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      mixer.setTime(t);
      wrapper.updateMatrixWorld(true);
      return hand.getWorldPosition(new THREE.Vector3());
    };
    const windup = sample("Attack", 0);
    const impact = sample("Attack", token.impactCueMs! / 1000);
    expect(impact.distanceTo(windup)).toBeGreaterThan(0.07);

    if (token === ESPECTRO_TOKEN) {
      const mist = scene.getObjectByName("Hover_Shell")!;
      sample("Walk", 0);
      const y = mist.position.y;
      sample("Walk", 0.35);
      expect(Math.abs(mist.position.y - y)).toBeGreaterThan(0.015);
      let translucentLayers = 0;
      scene.traverse((node) => {
        const layer = spec.alphaLayers?.[node.userData.name ?? node.name];
        if (layer !== undefined) {
          expect(node.renderOrder).toBe(layer);
          expect(node.castShadow).toBe(false);
          translucentLayers++;
        }
      });
      expect(translucentLayers).toBeGreaterThan(2);
    }

    const death = THREE.AnimationClip.findByName(animations, "Death")!;
    sample("Death", death.duration);
    const collapsed = bounds();
    expect(Math.abs(collapsed.min.y)).toBeLessThan(0.018);
    expect(collapsed.max.y).toBeLessThan(token.targetHeight * 0.92);
    mixer.update(0.045);
    expect(bounds().min.y).toBeCloseTo(collapsed.min.y, 4);
    expect(bounds().max.y).toBeCloseTo(collapsed.max.y, 4);
  });
});
