import { describe, expect, test } from "vitest";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { CombatEvent, Combatant } from "@/lib/rules/types";
import { buildAttackFx } from "./attack-fx";

function unit(id: string, team: Combatant["team"], hp = 10): Combatant {
  const c = makeCombatant({
    id,
    name: id,
    team,
    position: { x: 0, y: 0 },
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    hp: 10,
    bab: 1,
    attacks: [],
  });
  c.hp = hp;
  return c;
}

const combatants = [unit("pc", "party"), unit("gob", "monsters")];

describe("buildAttackFx", () => {
  test("a hit followed by damage becomes one hit effect", () => {
    const events: CombatEvent[] = [
      { type: "hit", actorId: "pc", targetId: "gob", attackKind: "melee", dice: [{ sides: 20, value: 15 }], message: "" },
      { type: "damage", actorId: "pc", targetId: "gob", total: 6, message: "" },
    ];
    expect(buildAttackFx(events, combatants)).toEqual([
      {
        actorId: "pc",
        targetId: "gob",
        attackKind: "melee",
        outcome: "hit",
        damage: 6,
        killed: false,
      },
    ]);
  });

  test("a miss becomes a miss effect without damage", () => {
    const events: CombatEvent[] = [
      { type: "miss", actorId: "gob", targetId: "pc", attackKind: "natural", dice: [{ sides: 20, value: 3 }], message: "" },
    ];
    expect(buildAttackFx(events, combatants)).toEqual([
      {
        actorId: "gob",
        targetId: "pc",
        attackKind: "natural",
        outcome: "miss",
        damage: undefined,
        killed: false,
      },
    ]);
  });

  test("a confirmed critical upgrades the outcome and keeps the damage", () => {
    const events: CombatEvent[] = [
      { type: "hit", actorId: "pc", targetId: "gob", attackKind: "ranged", dice: [{ sides: 20, value: 20 }], message: "" },
      { type: "crit", actorId: "pc", targetId: "gob", dice: [{ sides: 20, value: 18 }], message: "" },
      { type: "damage", actorId: "pc", targetId: "gob", total: 12, message: "" },
    ];
    const [fx] = buildAttackFx(events, combatants);
    expect(fx.outcome).toBe("crit");
    expect(fx.attackKind).toBe("ranged");
    expect(fx.damage).toBe(12);
  });

  test("sneak attack damage is already included in the damage event", () => {
    const events: CombatEvent[] = [
      { type: "hit", actorId: "pc", targetId: "gob", attackKind: "melee", dice: [{ sides: 20, value: 14 }], message: "" },
      { type: "sneak", actorId: "pc", targetId: "gob", total: 4, message: "" },
      { type: "damage", actorId: "pc", targetId: "gob", total: 9, message: "" },
    ];
    const fx = buildAttackFx(events, combatants);
    expect(fx).toHaveLength(1);
    expect(fx[0].damage).toBe(9);
  });

  test("marks the target as killed when it ends dead", () => {
    const events: CombatEvent[] = [
      { type: "hit", actorId: "pc", targetId: "gob", attackKind: "melee", dice: [{ sides: 20, value: 19 }], message: "" },
      { type: "damage", actorId: "pc", targetId: "gob", total: 20, message: "" },
    ];
    const dead = [unit("pc", "party"), unit("gob", "monsters", -10)];
    dead[1].conditions = ["dead"];
    expect(buildAttackFx(events, dead)[0].killed).toBe(true);
  });

  test("a down event marks the blow that dropped a dying target", () => {
    const events: CombatEvent[] = [
      { type: "hit", actorId: "pc", targetId: "gob", attackKind: "melee", dice: [{ sides: 20, value: 16 }], message: "" },
      { type: "damage", actorId: "pc", targetId: "gob", total: 8, message: "" },
      { type: "down", targetId: "gob", message: "gob caiu, morrendo (PV -3)." },
    ];
    const dying = [unit("pc", "party"), unit("gob", "monsters", -3)];
    dying[1].conditions = ["dying", "unconscious"];
    expect(buildAttackFx(events, dying)[0].killed).toBe(true);
  });

  test("only the blow followed by the down event knocks the target over", () => {
    const events: CombatEvent[] = [
      { type: "hit", actorId: "pc", targetId: "gob", attackKind: "melee", dice: [{ sides: 20, value: 16 }], message: "" },
      { type: "damage", actorId: "pc", targetId: "gob", total: 8, message: "" },
      { type: "down", targetId: "gob", message: "" },
      { type: "hit", actorId: "pc", targetId: "gob", attackKind: "melee", dice: [{ sides: 20, value: 18 }], message: "" },
      { type: "damage", actorId: "pc", targetId: "gob", total: 9, message: "" },
    ];
    const dead = [unit("pc", "party"), unit("gob", "monsters", -12)];
    dead[1].conditions = ["dead"];
    const fx = buildAttackFx(events, dead);
    expect(fx.map((entry) => entry.killed)).toEqual([true, false]);
  });

  test("several attacks in a batch become separate effects in order", () => {
    const events: CombatEvent[] = [
      { type: "turn", message: "" },
      { type: "hit", actorId: "gob", targetId: "pc", attackKind: "melee", dice: [{ sides: 20, value: 12 }], message: "" },
      { type: "damage", actorId: "gob", targetId: "pc", total: 3, message: "" },
      { type: "miss", actorId: "gob", targetId: "pc", attackKind: "melee", dice: [{ sides: 20, value: 2 }], message: "" },
    ];
    const fx = buildAttackFx(events, combatants);
    expect(fx.map((f) => f.outcome)).toEqual(["hit", "miss"]);
  });

  test("ignores misses without an attacker, like out of reach", () => {
    const events: CombatEvent[] = [
      { type: "miss", message: "Goblin está fora de alcance." },
      { type: "miss", message: "Romper Mortos-Vivos só afeta mortos-vivos." },
    ];
    expect(buildAttackFx(events, combatants)).toEqual([]);
  });

  test("spell damage without an attack roll still shows the damage on the target", () => {
    const events: CombatEvent[] = [
      { type: "cast", actorId: "pc", message: "" },
      { type: "damage", targetId: "gob", total: 5, message: "" },
    ];
    expect(buildAttackFx(events, combatants)).toEqual([
      {
        actorId: undefined,
        targetId: "gob",
        attackKind: undefined,
        outcome: "hit",
        damage: 5,
        killed: false,
      },
    ]);
  });

  test("uses effective dealt damage and marks DR reduction when absorbed", () => {
    const events: CombatEvent[] = [
      { type: "hit", actorId: "pc", targetId: "gob", attackKind: "melee", dice: [{ sides: 20, value: 15 }], message: "" },
      { type: "damage", actorId: "pc", targetId: "gob", total: 12, dealt: 2, drLabel: "RD 10/mágico", message: "" },
    ];
    expect(buildAttackFx(events, combatants)).toEqual([
      {
        actorId: "pc",
        targetId: "gob",
        attackKind: "melee",
        outcome: "hit",
        damage: 2,
        drReduced: true,
        drLabel: "RD 10/mágico",
        killed: false,
      },
    ]);
  });
});
