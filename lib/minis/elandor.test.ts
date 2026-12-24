import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { expect, test } from "vitest";
import manifest from "../../assets/heroes/elandor/manifest.json";
import { ELANDOR } from "./elandor";
import { HERO_TOKENS, isHeroTokenId, kaykitAttackClip, heroToken } from "./kaykit";
import { miniSpec } from "./manifest";
import { combatantVisualMiniId } from "./monster-tokens";
import { socket } from "./solar-projectile";
import { previewGear } from "./token-gear";

const load = (bytes: Buffer) => new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
test.each(ELANDOR)("$id is opt-in for the sheet and the tabletop", (hero) => {
  const { id, label, weaponId, scale } = hero;
  expect(isHeroTokenId(id)).toBe(true);
  expect(HERO_TOKENS.filter((t) => t.id === id)).toHaveLength(1);
  expect(miniSpec(id)).toMatchObject({ height: 0.9, scale });
  const npc = { team: "monsters", name: label, id: "dry-run" };
  expect(combatantVisualMiniId(npc)).toBeUndefined();
  expect(combatantVisualMiniId({ ...npc, miniId: id })).toBe(id);
  expect(previewGear(id, "dagger", false).native).toEqual({ weaponId, shield: hero.role === "paladin" });
  expect(kaykitAttackClip(id, "melee", weaponId)).toBe("Attack");
  expect(kaykitAttackClip(id, "ranged-touch", weaponId)).toBe("Ranged_Magic_Shoot");
});
test.each(ELANDOR)("$id parses, stays rooted, hits and casts on cue", async (hero) => {
  const data = readFileSync("public" + heroToken(hero.id)!.url);
  const record = manifest.find((e) => e.id === hero.id)!;
  expect(record).toMatchObject({
    ...hero,
    bytes: data.length,
    sha256: createHash("sha256").update(data).digest("hex"),
  });
  const { scene, animations, parser } = await load(data);
  expect(parser.json.buffers[0].uri).toBeUndefined();
  expect(parser.json.images).toBeUndefined();
  expect(animations.map((c) => c.name)).toEqual(
    expect.arrayContaining(["Idle_A", "Walking_A", "Hit_A", "Death_A", "Attack", "Ranged_Magic_Shoot"]),
  );
  const box = new T.Box3().setFromObject(scene, true);
  expect(box.min.y).toBeCloseTo(0, 4);
  scene.scale.setScalar((0.9 * hero.scale) / (box.max.y - box.min.y));
  const mixer = new T.AnimationMixer(scene);
  const pos = (name: string) => scene.getObjectByName(name)!.getWorldPosition(new T.Vector3());
  for (const clip of animations) {
    expect(clip.validate()).toBe(true);
    expect(clip.tracks.some((t) => t.name.startsWith("Root."))).toBe(false);
    const action = mixer.clipAction(clip).setLoop(T.LoopOnce, 1).play();
    action.clampWhenFinished = true;
    let maxReach = 0;
    for (let i = 0; i <= 32; i++) {
      mixer.setTime((clip.duration * i) / 32);
      scene.updateMatrixWorld(true);
      const bounds = box.setFromObject(scene, true);
      expect(bounds.min.y).toBeGreaterThan(-0.025);
      expect(pos("Root").length()).toBeLessThan(0.0001);
      if (clip.name === "Idle_A" || clip.name === "Walking_A")
        expect(bounds.max.x - bounds.min.x).toBeLessThan(1.02);
      if (hero.role === "fighter") {
        for (const [hand, y] of [
          ["HandL", -0.118],
          ["HandR", 0.117],
        ] as const) {
          const local = scene.getObjectByName("Weapon")!.worldToLocal(pos(hand));
          expect(local.distanceTo(new T.Vector3(0, y, 0))).toBeLessThan(0.001);
        }
      }
      if (clip.name === "Attack") maxReach = Math.max(maxReach, pos("Contact").z);
    }
    if (clip.name === "Death_A") expect(pos("Head").y).toBeLessThan(0.48);
    if (clip.name === "Attack") {
      action.reset();
      mixer.setTime(hero.impactCueMs / 1000);
      const point = pos("Contact");
      expect(Math.abs(point.x)).toBeLessThan(0.02);
      expect(point.z).toBeCloseTo(maxReach, 2);
      expect(Math.abs(point.z - 1)).toBeLessThan(0.13);
      expect(Math.abs(point.y - 0.5)).toBeLessThan(0.09);
    }
    if (clip.name === "Ranged_Magic_Shoot") {
      action.reset();
      mixer.setTime(hero.spellReleaseMs / 1000);
      const origin = socket(scene, "Spell_Origin", new T.Vector3());
      expect(origin.name).toBe("Spell_Origin");
      expect(origin.from.z).toBeGreaterThan(0.2);
      if (hero.weaponId === "quarterstaff") expect(origin.from.distanceTo(pos("Orb"))).toBeLessThan(0.001);
    }
    mixer.stopAllAction();
  }
});
test("twins share face and hair, including vertex colours", async () => {
  const [a, b] = await Promise.all(manifest.slice(0, 2).map((m) => load(readFileSync(m.file))));
  for (const name of ["Face", "Hair"]) {
    const digest = (root: T.Object3D) => {
      const mesh = root.getObjectByName(name)!.children[0] as T.Mesh;
      const h = createHash("sha256");
      for (const attribute of Object.values(mesh.geometry.attributes))
        h.update(Buffer.from(attribute.array.buffer));
      return h.digest("hex");
    };
    expect(digest(a.scene)).toBe(digest(b.scene));
  }
});
