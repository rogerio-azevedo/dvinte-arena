import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { test, expect } from "vitest";
import models from "../../assets/monsters/desfiladeiro/manifest.json";
import { getMonster } from "@/lib/data/srd/monsters";
import { normalizeModel } from "./figure";
import { miniSpec, sizeGridSquares } from "./manifest";
import { resolveMonsterToken, kaykitAttackClip } from "./kaykit";

test.each(models)("$id keeps the sheet size, flight offset, contact timing and landing", async (m) => {
  const id = m.monsterIds[0],
    token = resolveMonsterToken(id)!,
    spec = miniSpec(id)!,
    bat = id === "dire-bat";
  const cells = sizeGridSquares(getMonster(id).size);
  expect(cells).toBe(bat ? 2 : 1);
  expect(spec.url).toBe(m.url);
  expect(spec.elevation ?? 0).toBe(m.elevation);
  expect(token.impactCueMs).toBe(m.impact);
  expect(kaykitAttackClip(id, "natural", bat ? "bite" : "claw")).toBe("Attack");
  const data = readFileSync("public" + spec.url);
  expect(createHash("sha256").update(data).digest("hex")).toBe(m.sha256);
  expect(
    data.equals(readFileSync("assets/monsters/" + (bat ? "morcego-atroz.glb" : "batch2/glbs/gargula.glb"))),
  ).toBe(true);
  const { scene, animations } = await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer, "");
  const figure = normalizeModel(scene, spec.height * spec.scale);
  figure.position.y = m.elevation;
  const bounds = () => new T.Box3().setFromObject(figure, true);
  const rest = bounds().getSize(new T.Vector3());
  expect(Math.max(rest.z, rest.x)).toBeLessThanOrEqual(cells);
  const mixer = new T.AnimationMixer(scene);
  const wing = scene.getObjectByName(bat ? "Bat_Wing_L" : "GargWingL")!;
  const marker = scene.getObjectByName(bat ? "Bite" : "Claw_L")!;
  const origin = scene.position.clone();
  expect(animations.map((c) => c.name)).toEqual(["Idle", "Walk", "Attack", "Hit", "Death"]);
  for (const clip of animations) {
    const times = Array.from({ length: 81 }, (_, i) => (clip.duration * i) / 80);
    if (clip.name === "Attack") {
      times.push(m.impact / 1000);
      times.sort((a, b) => a - b);
    }
    const a = mixer.clipAction(clip);
    a.clampWhenFinished = true;
    a.setLoop(T.LoopOnce, 1).play();
    const path = times.map((time) => {
      mixer.setTime(time);
      figure.updateMatrixWorld(true);
      const b = bounds();
      expect(b.min.y).toBeGreaterThan(-0.003);
      if (clip.name === "Walk") expect(b.min.y).toBeGreaterThan(0.02);
      if (clip.name === "Idle") expect(b.max.x - b.min.x).toBeLessThanOrEqual(cells);
      expect(scene.position.distanceTo(origin)).toBeLessThan(1e-6);
      return { wing: wing.quaternion.clone(), tip: marker.getWorldPosition(new T.Vector3()) };
    });
    const end = path.at(-1)!;
    if (clip.name === "Death") {
      expect(bounds().min.y).toBeLessThan(0.02);
      expect(bounds().max.y).toBeLessThan(0.6);
    } else {
      expect(path[0].tip.distanceTo(end.tip)).toBeLessThan(0.002);
      if (clip.name === "Walk")
        expect(Math.max(...path.map((p) => p.wing.angleTo(end.wing)))).toBeGreaterThan(0.5);
      if (clip.name === "Attack") {
        const z = path.map((p) => p.tip.z);
        expect(times[z.indexOf(Math.max(...z))]).toBe(m.impact / 1000);
        expect(Math.max(...z) - z[0]).toBeGreaterThan(0.3);
      }
    }
    mixer.stopAllAction();
  }
});
