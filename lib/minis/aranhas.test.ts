import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { expect, test } from "vitest";
import sizes from "../../assets/monsters/aranhas/portes.json";
import models from "../../assets/monsters/aranhas/manifest.json";
import { normalizeModel } from "./figure";
import { miniSpec, sizeGridSquares } from "./manifest";
import { resolveMonsterToken } from "./kaykit";
import { combatantVisualMiniId } from "./monster-tokens";

test("only the named forest boss receives the crown, keeping ordinary spiders intact", () => {
  const boss = {
    id: "valdoria-ch06-predator-enemy-1",
    team: "monsters",
    miniId: "monstrous-spider-large",
    name: "A Tecelã das Raízes",
  };
  expect(combatantVisualMiniId(boss)).toBe("tecela-das-raizes");
  for (const other of [
    { team: "heroes" },
    { name: "Predadora da Floresta" },
    { id: "arena-enemy-1" },
    { miniId: "monstrous-spider-medium" },
  ]) {
    const actor = { ...boss, ...other };
    expect(combatantVisualMiniId(actor)).toBe(actor.miniId);
  }
});
test.each([...models, ...sizes])("monstrous spider $id has a grounded gait and a timed bite", async (m) => {
  const token = resolveMonsterToken(m.monsterIds[0] ?? m.id)!;
  expect(token.id).toBe(m.id);
  expect(token.impactCueMs).toBe(m.cue);
  const spec = miniSpec(m.id)!;
  expect(spec.url).toBe(token.url);
  const cells = sizeGridSquares(token.size);
  expect(cells).toBe(
    (
      { tiny: 1, small: 1, medium: 1, large: 2, huge: 3, gargantuan: 4, colossal: 6 } as Record<
        string,
        number
      >
    )[token.size],
  );
  expect(spec.height * spec.scale).toBeCloseTo(m.targetHeight, sizes.some((x) => x.id === m.id) ? 3 : 4);
  const bytes = readFileSync("public" + token.url);
  expect(createHash("sha256").update(bytes).digest("hex")).toBe(m.sha256);
  const { scene, animations } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
  expect(animations.map((c) => c.name)).toEqual(["Idle", "Walk", "Attack", "Hit", "Death"]);
  const wrapper = normalizeModel(scene, m.targetHeight);
  const root = scene.position.clone();
  const mixer = new T.AnimationMixer(scene);
  const world = (n: string) => scene.getObjectByName(n)!.getWorldPosition(new T.Vector3());
  const feet = ["L", "R"].flatMap((side) => [1, 2, 3, 4].map((i) => "Leg_" + side + i + "_Foot"));
  const bounds = () => new T.Box3().setFromObject(wrapper, true);
  for (let i = 0; i < 36; i++) {
    wrapper.rotation.y = (i * Math.PI) / 18;
    const b = bounds().getSize(new T.Vector3());
    expect(Math.max(b.x, b.z)).toBeLessThanOrEqual(token.size === "tiny" ? 0.6 : cells);
  }
  wrapper.rotation.y = 0;
  for (const clip of animations) {
    const action = mixer.clipAction(clip);
    action.clampWhenFinished = true;
    action.setLoop(T.LoopOnce, 1).play();
    const times = Array.from({ length: 51 }, (_, i) => (i / 50) * clip.duration);
    if (clip.name === "Attack") times.push(m.cue / 1000);
    times.sort((a, b) => a - b);
    const reach: number[] = [],
      other: number[] = [],
      lift: number[][] = [];
    for (const time of times) {
      mixer.setTime(time);
      wrapper.updateMatrixWorld(true);
      expect(scene.position.distanceTo(root)).toBeLessThan(0.00001);
      const b = bounds();
      expect(b.min.y, clip.name + " " + time).toBeGreaterThan(-0.003);
      expect(b.min.y, clip.name + " " + time).toBeLessThan(0.022);
      reach.push(world("Contact_L").z);
      other.push(world("Contact_R").z);
      lift.push(feet.map((n) => world(n).y));
    }
    if (clip.name === "Attack")
      for (const side of [reach, other])
        expect(times[side.indexOf(Math.max(...side))]).toBeCloseTo(m.cue / 1000, 6);
    if (clip.name === "Walk")
      for (let i = 0; i < 8; i++) {
        const y = lift.map((p) => p[i]);
        expect(Math.max(...y) - Math.min(...y)).toBeGreaterThan(0.04);
        expect(y[0]).toBeCloseTo(y.at(-1)!, 4);
      }
    if (clip.name === "Death") expect(bounds().max.y).toBeLessThan(0.83 * m.targetHeight);
    mixer.stopAllAction();
  }
});
