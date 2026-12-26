import { describe, expect, test } from "vitest";
import type { CharacterBuild, CombatEvent, Combatant } from "@/lib/rules/types";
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

  test("impact attributes only actual damage to opponents, not falling damage or companions", () => {
    const teams: Pick<Combatant, "id" | "team">[] = [
      { id: "pc-1", team: "party" }, { id: "pc-2", team: "party" }, { id: "dino", team: "party" },
      { id: "wolf", team: "monsters" }, { id: "wolf-2", team: "monsters" },
    ];
    const log: CombatEvent[] = [
      { type: "fall", actorId: "pc-1", dealt: 2, total: 2, message: "queda própria" },
      { type: "save", actorId: "wolf", targetId: "wolf", total: 12, message: "Reflexos" },
      { type: "fall-impact", actorId: "pc-1", targetId: "wolf", total: 11, dealt: 11, message: "impacto" },
      { type: "fall-impact", actorId: "pc-1", targetId: "dino", total: 8, dealt: 0, message: "Evasão" },
      { type: "fall-impact", actorId: "pc-1", targetId: "pc-2", total: 7, dealt: 3, message: "fogo amigo" },
      { type: "fall-impact", actorId: "pc-1", targetId: "wolf-2", total: 8, dealt: 3, message: "Reflexos/RD" },
      { type: "fall-impact", actorId: "wolf", targetId: "pc-1", total: 5, dealt: 5, message: "ataque inimigo" },
      { type: "fall-impact", actorId: "pc-1", targetId: "pc-1", total: 4, dealt: 4, message: "próprio" },
      { type: "fall-impact", actorId: "pc-1", targetId: "unknown", total: 4, dealt: 4, message: "alvo não verificável" },
      { type: "fall-impact", actorId: "pc-1", targetId: "wolf", total: 9, message: "sem dano efetivo" },
    ];
    expect(tallyDamage(log, ["pc-1", "pc-2"], teams)).toEqual({ "pc-1": 14, "pc-2": 0 });
    expect(tallyDamage(structuredClone(log), ["pc-1", "pc-2"], teams)).toEqual({ "pc-1": 14, "pc-2": 0 });
    // Não altera a convenção histórica de eventos de ataque e não deduz dano do total bruto do impacto.
    expect(tallyDamage([...log, damage("pc-2", 4)], ["pc-1", "pc-2"], teams)).toEqual({ "pc-1": 14, "pc-2": 4 });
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
