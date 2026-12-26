import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { test, expect } from "vitest";
import { getMonster } from "@/lib/data/srd";
import { ESQUELETO_DA_VIGILIA_TOKEN as token } from "./monster-tokens";
import { resolveMonsterToken, kaykitAttackClip } from "./kaykit";
import { sizeGridSquares, miniSpec } from "./manifest";
import { normalizeModel } from "./figure";

test("the crypt watch uses its sheet weapon and keeps Claw as a separate clip", async () => {
  const id = "human-warrior-skeleton";
  const sheet = getMonster(id);
  expect(resolveMonsterToken(id)).toBe(token);
  expect(sheet.size).toBe("medium");
  expect(sizeGridSquares(sheet.size)).toBe(1);
  expect(sheet.attacks.map((a) => a.id)).toEqual(["scimitar"]);
  expect(kaykitAttackClip(id, "melee", "scimitar")).toBe("Attack");
  expect(kaykitAttackClip(id, "natural", "claw")).toBe("Claw");
  const spec = miniSpec(id)!;
  const file = "public" + spec.url;
  const bytes = readFileSync(file);
  const digest = createHash("sha256").update(bytes).digest("hex");
  expect(readFileSync("assets/monsters/batch5/SHA256SUMS", "utf8")).toContain(digest + "  " + file);
  const { scene, animations } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
  const wrapper = normalizeModel(scene, spec.height * spec.scale);
  const h = new T.Box3().setFromObject(wrapper, true).getSize(new T.Vector3()).y;
  expect(Math.abs(h - 1.02)).toBeLessThan(0.015);
  expect(animations.map((c) => c.name)).toEqual(["Idle", "Walk", "Attack", "Claw", "Hit", "Death"]);
  const mixer = new T.AnimationMixer(scene);
  const shield = scene.getObjectByName("Shield")!,
    tip = scene.getObjectByName("ClawTip")!;
  expect(shield.parent?.name).toBe("Rig_Elbow_L");
  expect(scene.getObjectByName("Scimitar")?.parent?.name).toBe("Rig_Hand_R");
  const feet = ["L", "R"].map((s) => scene.getObjectByName("Rig_Foot_" + s)!);
  for (const clip of animations) {
    const action = mixer.clipAction(clip);
    action.clampWhenFinished = true;
    action.setLoop(T.LoopOnce, 1).play();
    const reach = [];
    const contact = clip.name === "Claw" ? tip : scene.getObjectByName("Contact")!;
    for (let i = 0; i <= 100; i++) {
      mixer.setTime((i * clip.duration) / 100);
      wrapper.updateMatrixWorld(true);
      const box = new T.Box3().setFromObject(wrapper, true);
      expect(Math.abs(box.min.y)).toBeLessThan(0.012);
      if (clip.name !== "Death") {
        expect(Math.abs(Math.min(...feet.map((f) => new T.Box3().setFromObject(f, true).min.y)))).toBeLessThan(
          0.012,
        );
      } else if (i === 100) {
        expect(box.max.y).toBeLessThan(0.65 * h);
        expect(scene.getObjectByName("SoulR")!.scale.x).toBeLessThan(0.01);
      }
      const finger = shield.worldToLocal(tip.getWorldPosition(new T.Vector3()));
      expect(finger.z).toBeLessThan(-0.057);
      reach.push(contact.getWorldPosition(new T.Vector3()).z);
    }
    if (clip.name === "Attack" || clip.name === "Claw") {
      expect(reach.indexOf(Math.max(...reach)) * clip.duration * 10).toBeCloseTo(token.impactCueMs!, 2);
      expect(reach[42] - reach[0]).toBeGreaterThan(0.28);
      expect(reach[100]).toBeCloseTo(reach[0], 4);
    }
    action.stop();
  }
});
