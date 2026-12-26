import * as THREE from "three";
import { describe, expect, test } from "vitest";
import { resolveWhirlwindClip } from "@/lib/minis/kaykit";
import {
  computeWhirlwindImpactSchedule,
  createWhirlwindSlashArc,
  whirlwindArcRadii,
} from "./whirlwind";

describe("Whirlwind 3D FX & clip resolution", () => {
  test("prefers Melee_2H_Attack_Spinning on KayKit rigs and falls back to procedural 360° on rigs without Spin clip", () => {
    expect(
      resolveWhirlwindClip([
        "Idle_A",
        "Melee_1H_Attack_Slice_Horizontal",
        "Melee_2H_Attack_Spin",
        "Melee_2H_Attack_Spinning",
      ]),
    ).toBe("Melee_2H_Attack_Spinning");

    expect(
      resolveWhirlwindClip(["Idle_A", "Walking_A", "Melee_1H_Attack_Slice_Horizontal", "Melee_2H_Attack_Chop"]),
    ).toBeNull();

    expect(resolveWhirlwindClip(undefined)).toBeNull();
  });

  test("scales slash arc radii accurately from 1.5m (5 ft) to 3m (10 ft) reach weapons", () => {
    const sword = whirlwindArcRadii(5, 0.36);
    const glaive = whirlwindArcRadii(10, 0.36);
    const largeReach = whirlwindArcRadii(15, 0.85);

    expect(sword.reachCells).toBe(1);
    expect(glaive.reachCells).toBe(2);
    expect(glaive.outerRadius - sword.outerRadius).toBeCloseTo(1.0, 4);
    expect(largeReach.outerRadius).toBeGreaterThan(glaive.outerRadius);
    expect(sword.innerRadius).toBeLessThan(sword.outerRadius);
    expect(glaive.innerRadius).toBeLessThan(glaive.outerRadius);
  });

  test("schedules targets around actor in exact clockwise 360° order within [0.08, 0.92]", () => {
    const actor = { x: 0, z: 0 };
    // startYaw = 0 faces +Z (South); clockwise from above goes South -> West (-X) -> North (-Z) -> East (+X)
    const schedule = computeWhirlwindImpactSchedule(actor, 0, [
      { targetId: "east", x: 1, z: 0 },
      { targetId: "north", x: 0, z: -1 },
      { targetId: "west", x: -1, z: 0 },
      { targetId: "south", x: 0, z: 1 },
    ]);

    expect(schedule.map((s) => s.targetId)).toEqual(["south", "west", "north", "east"]);
    for (const entry of schedule) {
      expect(entry.triggerT).toBeGreaterThanOrEqual(0.08);
      expect(entry.triggerT).toBeLessThanOrEqual(0.92);
    }
    expect(schedule[0]!.triggerT).toBeCloseTo(0.08, 4);
    expect(schedule[1]!.triggerT).toBeCloseTo(0.08 + 0.25 * 0.84, 4);
    expect(schedule[2]!.triggerT).toBeCloseTo(0.08 + 0.5 * 0.84, 4);
    expect(schedule[3]!.triggerT).toBeCloseTo(0.08 + 0.75 * 0.84, 4);
  });

  test("creates, updates, and cleanly disposes the 360° slash arc mesh group", () => {
    const radii = whirlwindArcRadii(10, 0.36);
    const arc = createWhirlwindSlashArc({
      innerRadius: radii.innerRadius,
      outerRadius: radii.outerRadius,
      hasCrit: true,
    });
    const center = new THREE.Vector3(2, 0, -1);

    arc.update(0.05, center, 0, 0.55);
    expect(arc.group.position.x).toBe(2);
    expect(arc.group.position.z).toBe(-1);

    arc.update(0.5, center, -Math.PI, 0.55);
    arc.update(0.95, center, -Math.PI * 1.9, 0.55);

    expect(() => arc.dispose()).not.toThrow();
  });
});
