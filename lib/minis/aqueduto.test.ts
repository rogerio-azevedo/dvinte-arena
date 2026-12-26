import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { test, expect } from "vitest";
import models from "../../assets/monsters/aqueduto/manifest.json";
import { getMonster } from "@/lib/data/srd/monsters";
import { resolveMonsterToken, kaykitAttackClip } from "./kaykit";
import { miniSpec, sizeGridSquares } from "./manifest";
import { normalizeModel } from "./figure";

test.each(models)("$id matches the live footprint, transparent layers and pseudopod contact", async (m) => {
  const cube = m.id === "cubo-gelatinoso";
  const id = cube ? "gelatinous-cube" : "ochre-jelly";
  const sheet = getMonster(id),
    token = resolveMonsterToken(id)!,
    spec = miniSpec(id)!;
  expect(sheet.size).toBe(m.size);
  expect(sizeGridSquares(sheet.size)).toBe(m.footprintCells);
  expect(spec.url).toBe(m.url);
  expect(sheet.attacks[0].id).toBe("slam");
  expect(kaykitAttackClip(id, "natural", "slam")).toBe("Attack");
  expect(token.impactCueMs).toBe(m.impactCueMs);
  expect(spec.height * spec.scale).toBeCloseTo(m.targetHeight, 2);
  const data = readFileSync("public" + spec.url);
  expect(createHash("sha256").update(data).digest("hex")).toBe(m.sha256);
  const { scene, animations } = await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer, "");
  const wrapper = normalizeModel(scene, spec.height * spec.scale, 0, spec.alphaLayers);
  const skin = scene.getObjectByName(cube ? "CubeSkin" : "JellySkin") as T.Mesh<
    T.BufferGeometry,
    T.MeshStandardMaterial
  >;
  expect(skin.material.transparent).toBe(true);
  expect(skin.material.depthWrite).toBe(false);
  expect(skin.renderOrder).toBe(2);
  const mixer = new T.AnimationMixer(scene);
  for (const clip of animations) {
    const a = mixer.clipAction(clip);
    a.clampWhenFinished = true;
    a.setLoop(T.LoopOnce, 1).play();
    const times = Array.from({ length: 81 }, (_, i) => (clip.duration * i) / 80);
    if (clip.name === "Attack") times.push(m.impactCueMs / 1000);
    times.sort((a, b) => a - b);
    const samples = times.map((t) => {
      mixer.setTime(t);
      wrapper.updateMatrixWorld(true);
      const b = new T.Box3().setFromObject(wrapper, true);
      expect(Math.abs(b.min.y)).toBeLessThan(0.01);
      if (clip.name !== "Attack")
        expect(Math.max(b.max.x - b.min.x, b.max.z - b.min.z)).toBeLessThan(m.footprintCells);
      return b;
    });
    const last = samples.at(-1)!;
    if (clip.name === "Attack") {
      const reach = samples.map((b) => b.max.z);
      expect(times[reach.indexOf(Math.max(...reach))]).toBe(m.impactCueMs / 1000);
      expect(Math.max(...reach) - reach[0]).toBeGreaterThan(0.75);
    }
    if (clip.name === "Death") expect(last.max.y).toBeLessThan(m.targetHeight * 0.25);
    else expect(last.max.z).toBeCloseTo(samples[0].max.z, 3);
    mixer.stopAllAction();
  }
});
