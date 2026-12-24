import { describe, expect, test } from "vitest";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { CombatState, Combatant, LastMove } from "@/lib/rules/types";
import { shouldAnimateMove } from "./board-anim";
import { showsHpBar, withDisplayedHp, withDisplayedPositions } from "./hp-display";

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

describe("showsHpBar", () => {
  test("shows hit points for characters and hides them for monsters by default", () => {
    expect(showsHpBar("party")).toBe(true);
    expect(showsHpBar("monsters")).toBe(false);
  });

  test("in PvP shows hit points only for the viewer's own team", () => {
    expect(showsHpBar("party", "party")).toBe(true);
    expect(showsHpBar("monsters", "party")).toBe(false);
    expect(showsHpBar("monsters", "monsters")).toBe(true);
    expect(showsHpBar("party", "monsters")).toBe(false);
  });
});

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

describe("withDisplayedPositions", () => {
  test("holds a token on its previous square and shows the move being played", () => {
    const gob = unit("gob", 4);
    gob.position = { x: 1, y: 1 };
    const state = combat([unit("pc", 10), gob]);
    const shown = withDisplayedPositions(
      state,
      { gob: { x: 4, y: 1 } },
      { actorId: "gob", path: [{ x: 4, y: 1 }, { x: 3, y: 1 }] },
    );
    expect(shown.combatants.find((c) => c.id === "gob")?.position).toEqual({ x: 4, y: 1 });
    expect(shown.combatants.find((c) => c.id === "pc")?.position).toEqual({ x: 0, y: 0 });
    expect(shown.lastMove).toEqual({
      actorId: "gob",
      path: [
        { x: 4, y: 1 },
        { x: 3, y: 1 },
      ],
    });
    expect(state.combatants.find((c) => c.id === "gob")?.position).toEqual({ x: 1, y: 1 });
  });

  test("returns the same combat when no position is held", () => {
    const state = combat([unit("pc", 10)]);
    expect(withDisplayedPositions(state, {}, state.lastMove)).toBe(state);
  });

  test("does not replay a finished walk when an attack starts and ends playback", () => {
    const walk: LastMove = {
      actorId: "gob",
      path: [
        { x: 4, y: 1 },
        { x: 2, y: 1 },
      ],
    };
    const gob = unit("gob", 4);
    gob.position = { x: 2, y: 1 };
    const state = combat([unit("pc", 10), gob]);
    state.lastMove = walk;

    let previous: LastMove | undefined = walk;
    for (const shown of [undefined, undefined]) {
      const next = withDisplayedPositions(state, {}, shown).lastMove;
      expect(next).toBeUndefined();
      expect(shouldAnimateMove(previous, next)).toBe(false);
      previous = next;
    }
  });
});
