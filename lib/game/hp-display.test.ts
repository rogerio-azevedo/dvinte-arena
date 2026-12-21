import { describe, expect, test } from "vitest";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { CombatState, Combatant } from "@/lib/rules/types";
import { withDisplayedHp } from "./hp-display";

function unit(id: string, hp: number): Combatant {
  const combatant = makeCombatant({
    id,
    name: id,
    team: id === "pc" ? "party" : "monsters",
    position: { x: 0, y: 0 },
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    hp: 10,
    bab: 1,
    attacks: [],
  });
  combatant.hp = hp;
  return combatant;
}

function combat(combatants: Combatant[]): CombatState {
  return {
    seed: 1,
    rngState: 1,
    round: 1,
    turnIndex: 0,
    initiative: combatants.map((c) => ({ id: c.id, total: 10, dex: 10 })),
    combatants,
    map: { width: 8, height: 8, walls: [] },
    log: [],
    status: "active",
    actionLog: [],
    lastMove: { actorId: "pc", path: [{ x: 0, y: 0 }, { x: 1, y: 0 }] },
  };
}

describe("withDisplayedHp", () => {
  test("returns the same combat when nothing is held", () => {
    const state = combat([unit("pc", 10), unit("gob", 4)]);
    expect(withDisplayedHp(state, {})).toBe(state);
  });

  test("overrides only the held combatants and keeps log and lastMove", () => {
    const state = combat([unit("pc", 10), unit("gob", 4)]);
    const shown = withDisplayedHp(state, { gob: 10 });
    expect(shown).not.toBe(state);
    expect(shown.combatants.find((c) => c.id === "gob")?.hp).toBe(10);
    expect(shown.combatants.find((c) => c.id === "pc")?.hp).toBe(10);
    expect(shown.log).toBe(state.log);
    expect(shown.lastMove).toBe(state.lastMove);
    expect(state.combatants.find((c) => c.id === "gob")?.hp).toBe(4);
  });
});
