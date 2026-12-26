import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { test, expect } from "vitest";
import models from "../../assets/monsters/torre/manifest.json";
import { getMonster } from "@/lib/data/srd/monsters";
import { resolveMonsterToken, kaykitAttackClip } from "./kaykit";
import { miniSpec, sizeGridSquares } from "./manifest";
import { normalizeModel } from "./figure";

test("Racha-Pedra stands on four cells and the greatclub strikes at 950 ms", async () => {
  const sheet = getMonster("ogre"),
    token = resolveMonsterToken(sheet.id)!,
    spec = miniSpec(sheet.id)!;
  expect(sheet.attacks.map((a) => a.id)).toEqual(["greatclub"]);
  expect(sheet.reachFeet).toBe(10);
  expect(sizeGridSquares(sheet.size)).toBe(2);
  const smash = kaykitAttackClip(sheet.id, "melee", sheet.attacks[0].id);
  expect(smash).toBe("Club_Heavy_Smash");
  expect(token.impactCueMs).toBe(950);
  expect(spec.height * spec.scale).toBeCloseTo(1.755, 4);
  const data = readFileSync("public" + spec.url);
  expect(createHash("sha256").update(data).digest("hex")).toBe(models[0].sha256);
  expect(data.equals(readFileSync("assets/monsters/ogro-racha-pedra.glb"))).toBe(true);
  const { scene, animations } = await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer, "");
  const wrapper = normalizeModel(scene, spec.height * spec.scale);
  const marker = scene.getObjectByName("Contact")!;
  expect(marker.parent?.name).toBe("Greatclub");
  expect(marker.parent?.parent?.name).toBe("handslotr");
  const mixer = new T.AnimationMixer(scene),
    bounds = () => new T.Box3().setFromObject(wrapper, true);
  expect(animations.map((a) => a.name)).toEqual(models[0].clips);
  for (const clip of animations) {
    const a = mixer.clipAction(clip);
    a.clampWhenFinished = true;
    a.setLoop(T.LoopOnce, 1).play();
    const reach = [];
    for (let i = 0; i <= 120; i++) {
      mixer.setTime((clip.duration * i) / 120);
      wrapper.updateMatrixWorld(true);
      const b = bounds();
      expect(Math.abs(b.min.y)).toBeLessThan(0.01);
      if (clip.name === token.clips.idle || clip.name === token.clips.walk)
        expect(b.max.x - b.min.x).toBeLessThan(2);
      reach.push(marker.getWorldPosition(new T.Vector3()).z);
    }
    if (clip.name === smash) {
      expect((reach.indexOf(Math.max(...reach)) * clip.duration * 1000) / 120).toBeCloseTo(950, 2);
      expect(Math.max(...reach) - reach[0]).toBeGreaterThan(1.4);
    }
    if (clip.name !== token.clips.death) expect(reach[0]).toBeCloseTo(reach.at(-1)!, 4);
    else {
      expect(bounds().max.y).toBeLessThan(1.15);
      for (const name of ["FootL", "FootR", "Greatclub"])
        expect(new T.Box3().setFromObject(scene.getObjectByName(name)!, true).min.y).toBeLessThan(0.05);
    }
    mixer.stopAllAction();
  }
});
