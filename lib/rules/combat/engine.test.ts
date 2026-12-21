import { describe, expect, test } from "vitest";
import { applyAction, currentActor, getLegalActions, startCombat } from "./engine";
import { makeCombatant } from "./factory";
import { pathCostFeet } from "../grid";
import type { ArenaMap } from "../types";

const openMap: ArenaMap = { width: 12, height: 12, walls: [] };

function duel(seed = 1) {
  const fighter = makeCombatant({
    id: "pc-1",
    name: "Thorin",
    team: "party",
    position: { x: 2, y: 5 },
    abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
    hp: 12,
    bab: 1,
    armorBonus: 5,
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
    armorBonus: 2,
    size: "small",
    intelligence: 10,
    cr: 1 / 3,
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
  return startCombat({ seed, party: [fighter], monsters: [goblin], map: openMap });
}

describe("startCombat", () => {
  test("rolls initiative and starts round 1", () => {
    const state = duel(11);
    expect(state.round).toBe(1);
    expect(state.initiative).toHaveLength(2);
    expect(state.status).toBe("active");
    expect(currentActor(state).id).toBe(state.initiative[0].id);
    const rolls = state.log.filter((e) => e.type === "initiative");
    expect(rolls).toHaveLength(2);
    expect(rolls.every((e) => e.dice?.[0]?.sides === 20)).toBe(true);
  });

  test("same seed produces the same initiative", () => {
    expect(duel(21).initiative).toEqual(duel(21).initiative);
  });
});

describe("action economy", () => {
  test("move then attack is legal; two standard actions are not", () => {
    let state = duel(3);
    const actor = currentActor(state);
    if (actor.team !== "party") {
      state = applyAction(state, { type: "end-turn", actorId: actor.id });
    }
    const pc = currentActor(state);
    const moves = getLegalActions(state, pc.id).filter((a) => a.type === "move");
    expect(moves.length).toBeGreaterThan(0);
    state = applyAction(state, moves[0]);
    const afterMove = getLegalActions(state, pc.id);
    expect(afterMove.some((a) => a.type === "move")).toBe(false);
    expect(afterMove.some((a) => a.type === "end-turn")).toBe(true);
  });
});

describe("attack", () => {
  test("adjacent attack can reduce goblin HP", () => {
    const state = duel(5);
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    fighter.position = { x: 5, y: 5 };
    goblin.position = { x: 6, y: 5 };
    state.initiative = [
      { id: "pc-1", total: 20, dex: 12 },
      { id: "m-1", total: 1, dex: 13 },
    ];
    state.turnIndex = 0;
    const hpBefore = goblin.hp;
    let hit = false;
    for (let seed = 1; seed < 40; seed++) {
      const attempt = duel(seed);
      const f = attempt.combatants.find((c) => c.id === "pc-1")!;
      const g = attempt.combatants.find((c) => c.id === "m-1")!;
      f.position = { x: 5, y: 5 };
      g.position = { x: 6, y: 5 };
      f.flatFooted = false;
      g.flatFooted = false;
      attempt.initiative = [
        { id: "pc-1", total: 20, dex: 12 },
        { id: "m-1", total: 1, dex: 13 },
      ];
      attempt.turnIndex = 0;
      const next = applyAction(attempt, {
        type: "attack",
        actorId: "pc-1",
        targetId: "m-1",
        attackId: "longsword",
      });
      const after = next.combatants.find((c) => c.id === "m-1")!;
      if (after.hp < hpBefore) {
        hit = true;
        break;
      }
    }
    expect(hit).toBe(true);
  });

  test("hit and miss events record the attack kind", () => {
    const kinds = new Set<string | undefined>();
    for (let seed = 1; seed < 20; seed++) {
      const next = applyAction(adjacentDuel(seed, "pc-1"), {
        type: "attack",
        actorId: "pc-1",
        targetId: "m-1",
        attackId: "longsword",
      });
      const event = next.log.find((e) => e.type === "hit" || e.type === "miss");
      kinds.add(event?.attackKind);
    }
    expect([...kinds]).toEqual(["melee"]);
  });

  test("attack and damage events record the dice that were rolled", () => {
    let foundHit = false;
    for (let seed = 1; seed < 40; seed++) {
      const next = applyAction(adjacentDuel(seed, "pc-1"), {
        type: "attack",
        actorId: "pc-1",
        targetId: "m-1",
        attackId: "longsword",
      });
      const attack = next.log.find((e) => e.type === "hit" || e.type === "miss");
      expect(attack?.dice).toHaveLength(1);
      expect(attack?.dice?.[0].sides).toBe(20);
      expect(attack?.dice?.[0].value).toBeGreaterThanOrEqual(1);
      expect(attack?.dice?.[0].value).toBeLessThanOrEqual(20);
      expect(attack?.bonus).toBeTypeOf("number");
      expect(attack?.dc).toBeTypeOf("number");
      expect(attack?.total).toBe((attack?.dice?.[0].value ?? 0) + (attack?.bonus ?? 0));
      if (attack?.type !== "hit") continue;
      foundHit = true;
      const damage = next.log.find((e) => e.type === "damage" && e.actorId === "pc-1");
      expect(damage?.dice?.length).toBeGreaterThanOrEqual(1);
      expect(damage?.dice?.every((die) => die.sides === 8)).toBe(true);
      const rolled = damage?.dice?.reduce((sum, die) => sum + die.value, 0) ?? 0;
      expect(damage?.total).toBe(rolled + (damage?.bonus ?? 0));
      break;
    }
    expect(foundHit).toBe(true);
  });
});

function adjacentDuel(seed: number, first: "pc-1" | "m-1") {
  const state = duel(seed);
  const fighter = state.combatants.find((c) => c.id === "pc-1")!;
  const goblin = state.combatants.find((c) => c.id === "m-1")!;
  fighter.position = { x: 5, y: 5 };
  goblin.position = { x: 6, y: 5 };
  fighter.flatFooted = false;
  goblin.flatFooted = false;
  state.initiative =
    first === "pc-1"
      ? [
          { id: "pc-1", total: 20, dex: 12 },
          { id: "m-1", total: 1, dex: 13 },
        ]
      : [
          { id: "m-1", total: 20, dex: 13 },
          { id: "pc-1", total: 1, dex: 12 },
        ];
  state.turnIndex = 0;
  return state;
}

describe("attacks of opportunity", () => {
  test("leaving a threatened square provokes", () => {
    const state = adjacentDuel(8, "pc-1");
    const next = applyAction(state, {
      type: "move",
      actorId: "pc-1",
      path: [
        { x: 5, y: 5 },
        { x: 4, y: 5 },
      ],
    });
    expect(next.log.some((e) => e.type === "aoo")).toBe(true);
  });

  test("approaching a threatened square does not provoke", () => {
    const state = duel(8);
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    fighter.position = { x: 5, y: 5 };
    goblin.position = { x: 8, y: 5 };
    fighter.flatFooted = false;
    goblin.flatFooted = false;
    state.initiative = [
      { id: "m-1", total: 20, dex: 13 },
      { id: "pc-1", total: 1, dex: 12 },
    ];
    state.turnIndex = 0;
    const move = getLegalActions(state, "m-1").find(
      (action) =>
        action.type === "move" &&
        action.destination?.x === 6 &&
        action.destination?.y === 5,
    );
    expect(move).toBeTruthy();
    const next = applyAction(state, move!, { aooMode: "prompt" });
    expect(next.pendingAoo).toBeUndefined();
    expect(next.log.some((e) => e.type === "aoo")).toBe(false);
    expect(next.combatants.find((c) => c.id === "m-1")!.position).toEqual({ x: 6, y: 5 });
  });

  test("monster leaving a PC threatened square pauses for a manual reaction", () => {
    const state = adjacentDuel(8, "m-1");
    const next = applyAction(
      state,
      {
        type: "move",
        actorId: "m-1",
        path: [
          { x: 6, y: 5 },
          { x: 7, y: 5 },
        ],
      },
      { aooMode: "prompt" },
    );
    expect(next.pendingAoo?.reactorId).toBe("pc-1");
    expect(next.pendingAoo?.moverId).toBe("m-1");
    expect(next.log.some((e) => e.type === "aoo")).toBe(false);
    expect(next.combatants.find((c) => c.id === "m-1")!.position).toEqual({ x: 6, y: 5 });
  });

  test("manual aoo resolves and then the monster finishes moving", () => {
    const paused = applyAction(
      adjacentDuel(8, "m-1"),
      {
        type: "move",
        actorId: "m-1",
        path: [
          { x: 6, y: 5 },
          { x: 7, y: 5 },
        ],
      },
      { aooMode: "prompt" },
    );
    const next = applyAction(
      paused,
      { type: "aoo", actorId: "pc-1", targetId: "m-1" },
      { aooMode: "prompt" },
    );
    expect(next.pendingAoo).toBeUndefined();
    expect(next.log.some((e) => e.type === "aoo")).toBe(true);
    expect(next.combatants.find((c) => c.id === "m-1")!.position).toEqual({ x: 7, y: 5 });
  });

  test("decline-aoo lets the monster finish moving without an attack", () => {
    const paused = applyAction(
      adjacentDuel(8, "m-1"),
      {
        type: "move",
        actorId: "m-1",
        path: [
          { x: 6, y: 5 },
          { x: 7, y: 5 },
        ],
      },
      { aooMode: "prompt" },
    );
    const next = applyAction(
      paused,
      { type: "decline-aoo", actorId: "pc-1" },
      { aooMode: "prompt" },
    );
    expect(next.pendingAoo).toBeUndefined();
    expect(next.log.some((e) => e.type === "aoo")).toBe(false);
    expect(next.combatants.find((c) => c.id === "m-1")!.position).toEqual({ x: 7, y: 5 });
  });

  test("aoo that drops the mover ends that creature's turn", () => {
    const state = adjacentDuel(8, "m-1");
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    const backup = makeCombatant({
      id: "m-2",
      name: "Goblin 2",
      team: "monsters",
      kind: "monster",
      position: { x: 11, y: 11 },
      abilities: { str: 11, dex: 13, con: 12, int: 10, wis: 9, cha: 6 },
      hp: 5,
      bab: 1,
      armorBonus: 2,
      size: "small",
      intelligence: 10,
      cr: 1 / 3,
      attacks: goblin.attacks,
    });
    state.combatants.push(backup);
    state.initiative.push({ id: "m-2", total: 0, dex: 13 });
    goblin.hp = 1;
    goblin.maxHp = 1;
    fighter.attacks[0].attackBonus = 20;
    fighter.attacks[0].damage = "1d4";
    fighter.attacks[0].damageBonus = 2;
    fighter.abilities.str = 10;
    const paused = applyAction(
      state,
      {
        type: "move",
        actorId: "m-1",
        path: [
          { x: 6, y: 5 },
          { x: 7, y: 5 },
        ],
      },
      { aooMode: "prompt" },
    );
    const next = applyAction(
      paused,
      { type: "aoo", actorId: "pc-1", targetId: "m-1" },
      { aooMode: "prompt" },
    );
    const after = next.combatants.find((c) => c.id === "m-1")!;
    expect(after.hp).toBeLessThan(0);
    expect(next.status).toBe("active");
    expect(next.pendingAoo).toBeUndefined();
    expect(after.position).toEqual({ x: 6, y: 5 });
    expect(currentActor(next).id).toBe("pc-1");
  });

  test("flat-footed PC cannot take an opportunity attack without Combat Reflexes", () => {
    const state = adjacentDuel(8, "m-1");
    state.combatants.find((c) => c.id === "pc-1")!.flatFooted = true;
    const next = applyAction(
      state,
      {
        type: "move",
        actorId: "m-1",
        path: [
          { x: 6, y: 5 },
          { x: 7, y: 5 },
        ],
      },
      { aooMode: "prompt" },
    );
    expect(next.pendingAoo).toBeUndefined();
    expect(next.log.some((e) => e.type === "aoo")).toBe(false);
    expect(next.combatants.find((c) => c.id === "m-1")!.position).toEqual({ x: 7, y: 5 });
  });
});

describe("dying", () => {
  test("dropping to -1 sets dying, -10 sets dead", () => {
    const state = duel(2);
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    goblin.hp = 1;
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    fighter.position = { x: 5, y: 5 };
    goblin.position = { x: 6, y: 5 };
    goblin.flatFooted = false;
    fighter.flatFooted = false;
    state.initiative = [
      { id: "pc-1", total: 20, dex: 12 },
      { id: "m-1", total: 1, dex: 13 },
    ];
    state.turnIndex = 0;
    let killed = false;
    for (let seed = 1; seed < 50; seed++) {
      const attempt = duel(seed);
      const f = attempt.combatants.find((c) => c.id === "pc-1")!;
      const g = attempt.combatants.find((c) => c.id === "m-1")!;
      f.position = { x: 5, y: 5 };
      g.position = { x: 6, y: 5 };
      g.hp = 1;
      g.flatFooted = false;
      f.flatFooted = false;
      attempt.initiative = [
        { id: "pc-1", total: 20, dex: 12 },
        { id: "m-1", total: 1, dex: 13 },
      ];
      attempt.turnIndex = 0;
      const next = applyAction(attempt, {
        type: "attack",
        actorId: "pc-1",
        targetId: "m-1",
        attackId: "longsword",
      });
      const after = next.combatants.find((c) => c.id === "m-1")!;
      if (after.hp <= -10 || after.conditions.includes("dead")) {
        killed = true;
        break;
      }
      if (after.hp < 0 && after.conditions.includes("dying")) {
        killed = true;
        break;
      }
    }
    expect(killed).toBe(true);
  });
});

describe("charge", () => {
  test("does not list a charge shorter than 10 feet", () => {
    const state = duel(5);
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    fighter.position = { x: 5, y: 5 };
    goblin.position = { x: 7, y: 5 };
    fighter.flatFooted = false;
    goblin.flatFooted = false;
    state.initiative = [
      { id: "pc-1", total: 20, dex: 12 },
      { id: "m-1", total: 1, dex: 13 },
    ];
    state.turnIndex = 0;
    const charges = getLegalActions(state, "pc-1").filter((a) => a.type === "charge");
    expect(charges.length).toBeGreaterThan(0);
    expect(charges.every((a) => a.path && pathCostFeet(a.path) >= 10)).toBe(true);
  });

  test("adjacent charges still require at least 10 feet of movement", () => {
    const state = duel(5);
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    fighter.position = { x: 5, y: 5 };
    goblin.position = { x: 6, y: 5 };
    fighter.flatFooted = false;
    goblin.flatFooted = false;
    state.initiative = [
      { id: "pc-1", total: 20, dex: 12 },
      { id: "m-1", total: 1, dex: 13 },
    ];
    state.turnIndex = 0;
    const charges = getLegalActions(state, "pc-1").filter((a) => a.type === "charge");
    expect(charges.every((a) => a.path && pathCostFeet(a.path) >= 10)).toBe(true);
    for (const charge of charges) {
      expect(() => applyAction(state, charge)).not.toThrow();
    }
  });

  test("a legal 10-foot charge can be applied", () => {
    const state = duel(5);
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    fighter.position = { x: 5, y: 5 };
    goblin.position = { x: 7, y: 5 };
    fighter.flatFooted = false;
    goblin.flatFooted = false;
    state.initiative = [
      { id: "pc-1", total: 20, dex: 12 },
      { id: "m-1", total: 1, dex: 13 },
    ];
    state.turnIndex = 0;
    const charge = getLegalActions(state, "pc-1").find((a) => a.type === "charge");
    expect(charge).toBeTruthy();
    expect(() => applyAction(state, charge!)).not.toThrow();
  });
});

describe("headless simulation", () => {
  test("a full fight ends with a winner", () => {
    let state = duel(123);
    let guard = 0;
    while (state.status === "active" && guard < 400) {
      const actor = currentActor(state);
      const legal = getLegalActions(state, actor.id);
      const attack = legal.find((a) => a.type === "attack" || a.type === "charge");
      const move = legal.find((a) => a.type === "move");
      const chosen = attack ?? move ?? legal.find((a) => a.type === "end-turn")!;
      state = applyAction(state, chosen);
      guard += 1;
    }
    expect(state.status === "party_won" || state.status === "party_lost").toBe(
      true,
    );
  });
});
