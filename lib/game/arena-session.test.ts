import { describe, expect, test } from "vitest";
import { currentActor, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { CombatState } from "@/lib/rules/types";
import {
  AOO_TIMEOUT_MS,
  IDLE_END_TURN_MS,
  expiredAooDecline,
  expiredDisabledTurn,
  expiredIdleTurn,
} from "./arena-session";

const pendingCombat = {
  pendingAoo: { reactorId: "pc-1", moverId: "m-1" },
} as unknown as CombatState;

describe("expiredAooDecline", () => {
  test("keeps the reaction window open while the board is still animating", () => {
    expect(AOO_TIMEOUT_MS).toBe(60_000);
  });

  test("declines for the reactor once the reaction window has run out", () => {
    expect(expiredAooDecline(pendingCombat, 0, AOO_TIMEOUT_MS)).toEqual({
      type: "decline-aoo",
      actorId: "pc-1",
    });
  });

  test("waits while the reactor still has time", () => {
    expect(expiredAooDecline(pendingCombat, 0, AOO_TIMEOUT_MS - 1)).toBeNull();
  });

  test("does nothing without a pending reaction", () => {
    expect(expiredAooDecline({} as CombatState, 0, AOO_TIMEOUT_MS * 2)).toBeNull();
  });
});

function disabledCombat(team: "party" | "monsters", conditions: string[]): CombatState {
  return {
    status: "active",
    turnIndex: 0,
    initiative: [{ id: "pc-1", total: 10, dex: 10 }],
    combatants: [{ id: "pc-1", team, conditions }],
  } as unknown as CombatState;
}

describe("expiredDisabledTurn", () => {
  test("ends a disabled hero's turn after the same wait as a reaction", () => {
    expect(expiredDisabledTurn(disabledCombat("party", ["disabled"]), 0, AOO_TIMEOUT_MS)).toEqual({
      type: "end-turn",
      actorId: "pc-1",
    });
  });

  test("waits, and ignores healthy heroes and monsters", () => {
    expect(expiredDisabledTurn(disabledCombat("party", ["disabled"]), 0, AOO_TIMEOUT_MS - 1)).toBeNull();
    expect(expiredDisabledTurn(disabledCombat("party", []), 0, AOO_TIMEOUT_MS)).toBeNull();
    expect(expiredDisabledTurn(disabledCombat("monsters", ["disabled"]), 0, AOO_TIMEOUT_MS)).toBeNull();
  });
});

function idleDuel() {
  const fighter = makeCombatant({
    id: "pc-1",
    name: "Thorin",
    team: "party",
    position: { x: 2, y: 5 },
    abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
    hp: 12,
    bab: 1,
    attacks: [
      {
        id: "longsword",
        name: "Espada longa",
        kind: "melee",
        damage: "1d8",
        damageType: "slashing",
        critRange: 19,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
  });
  const goblin = makeCombatant({
    id: "m-1",
    name: "Goblin",
    team: "monsters",
    kind: "monster",
    position: { x: 8, y: 5 },
    abilities: { str: 11, dex: 13, con: 12, int: 10, wis: 9, cha: 6 },
    hp: 5,
    bab: 1,
    attacks: [
      {
        id: "morningstar",
        name: "Maça-estrela",
        kind: "melee",
        damage: "1d6",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
  });
  const state = startCombat({
    seed: 3,
    party: [fighter],
    monsters: [goblin],
    map: { width: 12, height: 12, walls: [] },
  });
  state.initiative = [
    { id: "pc-1", total: 20, dex: 12 },
    { id: "m-1", total: 1, dex: 13 },
  ];
  state.turnIndex = 0;
  return state;
}

function spentTurn(state: CombatState): CombatState {
  const actor = currentActor(state);
  actor.usedStandard = true;
  actor.usedMove = true;
  actor.usedFullRound = true;
  actor.fiveFootStepUsed = true;
  actor.movedThisTurn = true;
  actor.movedFeet = actor.speed;
  return state;
}

describe("expiredIdleTurn", () => {
  test("ends the hero turn after 5 seconds when only end-turn remains", () => {
    expect(IDLE_END_TURN_MS).toBe(5000);
    const state = spentTurn(idleDuel());
    expect(getLegalActions(state, "pc-1").every((action) => action.type === "end-turn")).toBe(true);
    expect(expiredIdleTurn(state, 0, IDLE_END_TURN_MS)).toEqual({
      type: "end-turn",
      actorId: "pc-1",
    });
  });

  test("ends the turn even when a weapon swap is still available", () => {
    const state = idleDuel();
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    fighter.usedStandard = true;
    fighter.usedMove = true;
    fighter.movedThisTurn = true;
    fighter.movedFeet = fighter.speed;
    fighter.spareWeapons = [
      {
        itemId: "greatsword",
        twoHanded: true,
        attack: { ...fighter.attacks[0]!, id: "greatsword", name: "Espada larga" },
      },
    ];
    expect(getLegalActions(state, "pc-1").some((action) => action.type === "swap-weapon")).toBe(true);
    expect(expiredIdleTurn(state, 0, IDLE_END_TURN_MS)).toEqual({
      type: "end-turn",
      actorId: "pc-1",
    });
  });

  test("ends the turn after move + attack even with power-attack, combat-expertise, rage, smite or a dying ally", () => {
    const state = idleDuel();
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    fighter.feats = ["power-attack", "combat-expertise"];
    fighter.bab = 3;
    fighter.rageRemaining = 1;
    fighter.smiteRemaining = 1;
    fighter.usedStandard = true;
    fighter.usedMove = true;
    fighter.movedThisTurn = true;
    fighter.movedFeet = fighter.speed;
    const dyingAlly = makeCombatant({
      id: "pc-2",
      name: "Analuz",
      team: "party",
      position: { x: 2, y: 6 },
      abilities: { str: 10, dex: 12, con: 10, int: 10, wis: 10, cha: 10 },
      hp: -2,
      bab: 1,
      attacks: [],
      conditions: ["dying", "unconscious"],
    });
    state.combatants.push(dyingAlly);

    const legal = getLegalActions(state, "pc-1");
    expect(legal.some((action) => action.type === "power-attack")).toBe(false);
    expect(legal.some((action) => action.type === "combat-expertise")).toBe(false);
    expect(legal.some((action) => action.type === "stabilize")).toBe(false);
    expect(legal.some((action) => action.type === "rage")).toBe(true);
    expect(legal.some((action) => action.type === "smite")).toBe(true);
    expect(expiredIdleTurn(state, 0, IDLE_END_TURN_MS)).toEqual({
      type: "end-turn",
      actorId: "pc-1",
    });
  });

  test("waits, and does not skip a turn that still has actions", () => {
    const spent = spentTurn(idleDuel());
    expect(expiredIdleTurn(spent, 0, IDLE_END_TURN_MS - 1)).toBeNull();
    const fresh = idleDuel();
    expect(getLegalActions(fresh, "pc-1").some((action) => action.type !== "end-turn")).toBe(true);
    expect(expiredIdleTurn(fresh, 0, IDLE_END_TURN_MS)).toBeNull();
  });

  test("ignores monster turns and pending reactions", () => {
    const monsterTurn = spentTurn(idleDuel());
    monsterTurn.initiative = [
      { id: "m-1", total: 20, dex: 13 },
      { id: "pc-1", total: 1, dex: 12 },
    ];
    expect(expiredIdleTurn(monsterTurn, 0, IDLE_END_TURN_MS)).toBeNull();
    const pending = spentTurn(idleDuel());
    pending.pendingAoo = {
      reactorId: "pc-1",
      moverId: "m-1",
      remainingPath: [],
      remainingReactorIds: [],
      interrupted: { type: "end-turn", actorId: "m-1" },
      from: { x: 8, y: 5 },
      reason: "teste",
      moveOpts: {},
    };
    expect(expiredIdleTurn(pending, 0, IDLE_END_TURN_MS)).toBeNull();
  });
});
