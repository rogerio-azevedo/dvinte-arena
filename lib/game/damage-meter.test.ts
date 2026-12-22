import { describe, expect, test } from "vitest";
import type { CharacterBuild, CombatEvent } from "@/lib/rules/types";
import { damageRows, heldDamageLog, mergeTally, tallyDamage } from "./damage-meter";

const builds = [
  { id: "pc-1", name: "Thorin" },
  { id: "pc-2", name: "Liriel" },
] as CharacterBuild[];

function damage(actorId: string, total: number, dealt?: number): CombatEvent {
  return { type: "damage", actorId, targetId: "m-1", total, dealt, message: "" };
}

describe("tallyDamage", () => {
  test("sums each hero's damage and ignores monsters", () => {
    const log: CombatEvent[] = [
      damage("pc-1", 8, 8),
      damage("m-1", 5, 5),
      { type: "sneak", actorId: "pc-2", total: 4, message: "" },
      damage("pc-2", 11, 11),
      damage("pc-1", 3, 3),
    ];
    expect(tallyDamage(log, ["pc-1", "pc-2"])).toEqual({ "pc-1": 11, "pc-2": 11 });
  });

  test("falls back to total when an old event has no dealt", () => {
    expect(tallyDamage([damage("pc-1", 7)], ["pc-1"])).toEqual({ "pc-1": 7 });
  });

  test("prefers dealt over the rolled total", () => {
    expect(tallyDamage([damage("pc-1", 8, 3)], ["pc-1"])).toEqual({ "pc-1": 3 });
  });
});

describe("mergeTally", () => {
  test("adds the finished fight onto the arena total", () => {
    expect(mergeTally({ "pc-1": 10, "pc-2": 4 }, { "pc-1": 6, "pc-3": 2 })).toEqual({
      "pc-1": 16,
      "pc-2": 4,
      "pc-3": 2,
    });
  });
});

describe("damageRows", () => {
  test("ranks heroes by damage and keeps a zero for anyone who has not hit", () => {
    const rows = damageRows({ "pc-2": 12 }, builds);
    expect(rows.map((row) => row.id)).toEqual(["pc-2", "pc-1"]);
    expect(rows[0]).toMatchObject({ name: "Liriel", damage: 12, share: 1, bar: 1 });
    expect(rows[1]).toMatchObject({ name: "Thorin", damage: 0, share: 0, bar: 0 });
  });

  test("keeps every share at zero when the party has dealt no damage", () => {
    const rows = damageRows({}, builds);
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.damage === 0 && row.share === 0 && row.bar === 0)).toBe(true);
  });
});

describe("heldDamageLog", () => {
  const previous: CombatEvent[] = [damage("pc-1", 4, 4)];
  const next: CombatEvent[] = [...previous, damage("pc-1", 6, 6)];

  test("keeps the previous log while the fight is still being presented", () => {
    expect(heldDamageLog(previous, next, true)).toBe(previous);
  });

  test("releases the new log after the animation finishes", () => {
    expect(heldDamageLog(previous, next, false)).toBe(next);
  });

  test("does not keep the previous fight when a new stage starts", () => {
    expect(heldDamageLog(next, previous, true)).toBe(previous);
  });
});
