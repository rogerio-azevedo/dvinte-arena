import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { test, expect } from "vitest";
import { getMonster } from "@/lib/data/srd";
import { adaptiveMonster } from "@/lib/campaign/adaptive";
import { CARNICAL_TOKEN as token } from "./monster-tokens";
import { resolveMonsterToken, kaykitAttackClip } from "./kaykit";
import { sizeGridSquares, miniSpec } from "./manifest";
import { normalizeModel } from "./figure";

test("the crypt hunter keeps its claw attack while the bestiary follows each natural slot", () => {
  const ghoul = getMonster("ghoul");
  expect(ghoul.attacks.map((a) => a.id)).toEqual(["bite", "claw-left", "claw-right"]);
  expect(ghoul.attacks.map((a) => kaykitAttackClip(ghoul.id, a.kind, a.id))).toEqual([
    "Ghoul_Bite",
    "Ghoul_Left",
    "Claw_Swipe",
  ]);
  for (const variantCr of [0.25, 1, 7, 13]) {
    const hunter = adaptiveMonster({ templateId: "ghoul", variantCr, name: "Carniçal" });
    expect(hunter.attacks).toHaveLength(1);
    expect(hunter.attacks[0]).toMatchObject({ id: "claw", kind: "natural" });
    expect(kaykitAttackClip(hunter.id, "natural", "claw")).toBe("Claw_Swipe");
  }
});

test("the attacking hand or jaw peaks at the cue, feet stay grounded and attacks return to rest", async () => {
  expect(resolveMonsterToken("ghoul")).toBe(token);
  expect(token.size).toBe("medium");
  expect(sizeGridSquares(token.size)).toBe(1);
  const spec = miniSpec("ghoul")!;
  const { scene, animations } = await new GLTFLoader().parseAsync(
    Uint8Array.from(readFileSync("public" + spec.url)).buffer,
    "",
  );
  const wrapper = normalizeModel(scene, spec.height * spec.scale);
  const h = new T.Box3().setFromObject(wrapper, true).getSize(new T.Vector3()).y;
  expect(Math.abs(h - 0.96)).toBeLessThan(0.01);
  const tips: Record<string, string> = { Claw_Swipe: "TipR", Ghoul_Left: "TipL", Ghoul_Bite: "BiteTip" };
  expect(animations.map((c) => c.name)).toEqual(["Idle_A", "Walking_A", ...Object.keys(tips), "Hit_A", "Death_A"]);
  const feet = ["L", "R"].map((s) => scene.getObjectByName("Foot" + s)!);
  const mixer = new T.AnimationMixer(scene);
  for (const clip of animations) {
    const action = mixer.clipAction(clip);
    action.clampWhenFinished = true;
    action.setLoop(T.LoopOnce, 1).play();
    const contact = scene.getObjectByName(tips[clip.name] ?? "Pelvis")!;
    const reach = [];
    for (let i = 0; i <= 100; i++) {
      mixer.setTime((i * clip.duration) / 100);
      wrapper.updateMatrixWorld(true);
      const b = new T.Box3().setFromObject(wrapper, true);
      expect(Math.abs(b.min.y)).toBeLessThan(0.012);
      if (clip.name !== "Death_A") {
        expect(Math.abs(Math.min(...feet.map((f) => new T.Box3().setFromObject(f, true).min.y)))).toBeLessThan(
          0.012,
        );
      } else if (i === 100) expect(b.max.y).toBeLessThan(0.67 * h);
      if (clip.name === "Ghoul_Bite" && (i === 36 || i === 50)) {
        const open = scene.getObjectByName("Jaw")!.rotation.x;
        if (i === 36) expect(open).toBeGreaterThan(0.75);
        else expect(open).toBeLessThan(0.1);
      }
      reach.push(contact.getWorldPosition(new T.Vector3()).z);
    }
    if (tips[clip.name]) {
      expect(reach[50] - reach[0]).toBeGreaterThan(0.25);
      expect(reach.indexOf(Math.max(...reach)) * clip.duration * 10).toBeCloseTo(token.impactCueMs!, 2);
      expect(reach[100]).toBeCloseTo(reach[0], 4);
    }
    action.stop();
  }
});
