import { describe, expect, test } from "vitest";
import {
  applyAction,
  currentActor,
  getAttackOverlay,
  getLegalActions,
  getSpellOverlay,
  startCombat,
} from "./engine";
import { makeCombatant } from "./factory";
import { distanceFeet, linePath, pathCostFeet } from "../grid";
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

  test("Combat Reflexes still grants only one opportunity against the same mover's movement", () => {
    const state = threatenedPassDuel();
    const move = getLegalActions(state, "m-1").find(
      (action) =>
        action.type === "move" &&
        action.destination?.x === 3 &&
        action.destination?.y === 5,
    );
    expect(move).toBeTruthy();
    const paused = applyAction(state, move!, { aooMode: "prompt" });
    expect(paused.pendingAoo?.reactorId).toBe("pc-1");
    const next = applyAction(
      paused,
      { type: "aoo", actorId: "pc-1", targetId: "m-1" },
      { aooMode: "prompt" },
    );
    expect(next.pendingAoo).toBeUndefined();
    expect(next.log.filter((e) => e.type === "aoo")).toHaveLength(1);
    expect(next.combatants.find((c) => c.id === "m-1")!.position).toEqual({ x: 3, y: 5 });
  });

  test("declining an opportunity still spends that mover's movement opportunity", () => {
    const state = threatenedPassDuel();
    const move = getLegalActions(state, "m-1").find(
      (action) =>
        action.type === "move" &&
        action.destination?.x === 3 &&
        action.destination?.y === 5,
    );
    expect(move).toBeTruthy();
    const paused = applyAction(state, move!, { aooMode: "prompt" });
    const next = applyAction(
      paused,
      { type: "decline-aoo", actorId: "pc-1" },
      { aooMode: "prompt" },
    );
    expect(next.pendingAoo).toBeUndefined();
    expect(next.log.some((e) => e.type === "aoo")).toBe(false);
    expect(next.combatants.find((c) => c.id === "m-1")!.position).toEqual({ x: 3, y: 5 });
  });
});

function threatenedPassDuel() {
  const state = adjacentDuel(8, "m-1");
  const fighter = state.combatants.find((c) => c.id === "pc-1")!;
  const goblin = state.combatants.find((c) => c.id === "m-1")!;
  fighter.feats = ["combat-reflexes"];
  fighter.aooRemaining = 2;
  goblin.speed = 30;
  state.map.walls = ["5,4", "5,6"];
  return state;
}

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

function chargeDuel(goblinAt: { x: number; y: number }) {
  const state = duel(5);
  const fighter = state.combatants.find((c) => c.id === "pc-1")!;
  const goblin = state.combatants.find((c) => c.id === "m-1")!;
  fighter.position = { x: 5, y: 5 };
  goblin.position = goblinAt;
  fighter.flatFooted = false;
  goblin.flatFooted = false;
  state.initiative = [
    { id: "pc-1", total: 20, dex: 12 },
    { id: "m-1", total: 1, dex: 13 },
  ];
  state.turnIndex = 0;
  return state;
}

function pathFollowsLine(path: { x: number; y: number }[]): boolean {
  if (path.length < 2) return false;
  const line = linePath(path[0], path[path.length - 1]);
  return Boolean(
    line &&
      line.length === path.length &&
      line.every((step, index) => step.x === path[index].x && step.y === path[index].y),
  );
}

describe("charge", () => {
  test("does not list a charge when the closest attack square is under 10 feet", () => {
    const charges = getLegalActions(chargeDuel({ x: 7, y: 5 }), "pc-1").filter(
      (a) => a.type === "charge",
    );
    expect(charges).toHaveLength(0);
  });

  test("does not list a charge against an adjacent target", () => {
    const charges = getLegalActions(chargeDuel({ x: 6, y: 5 }), "pc-1").filter(
      (a) => a.type === "charge",
    );
    expect(charges).toHaveLength(0);
  });

  test("a legal 10-foot charge can be applied", () => {
    const state = chargeDuel({ x: 8, y: 5 });
    const charge = getLegalActions(state, "pc-1").find((a) => a.type === "charge");
    expect(charge).toBeTruthy();
    expect(charge?.destination).toBeTruthy();
    expect(
      Math.max(
        Math.abs(charge!.destination!.x - 8),
        Math.abs(charge!.destination!.y - 5),
      ),
    ).toBe(1);
    expect(charge?.path && pathCostFeet(charge.path)).toBe(10);
    expect(() => applyAction(state, charge!)).not.toThrow();
  });

  test("charge paths are straight lines to the closest attack square", () => {
    const charges = getLegalActions(chargeDuel({ x: 8, y: 5 }), "pc-1").filter(
      (a) => a.type === "charge",
    );
    expect(charges.length).toBeGreaterThan(0);
    expect(charges.every((a) => a.path && pathFollowsLine(a.path))).toBe(true);
    expect(
      charges.every(
        (a) =>
          a.destination &&
          Math.max(Math.abs(a.destination.x - 8), Math.abs(a.destination.y - 5)) === 1 &&
          a.path &&
          pathCostFeet(a.path) === 10,
      ),
    ).toBe(true);
  });

  test("blocked closest attack squares prevent the charge", () => {
    const state = chargeDuel({ x: 8, y: 5 });
    state.map.walls = ["7,4", "7,5", "7,6"];
    const charges = getLegalActions(state, "pc-1").filter((a) => a.type === "charge");
    expect(charges).toHaveLength(0);
  });

  test("a charge that cannot stay on a straight line is not offered", () => {
    const charges = getLegalActions(chargeDuel({ x: 7, y: 7 }), "pc-1").filter(
      (a) => a.type === "charge",
    );
    expect(charges).toHaveLength(0);
  });

  test("a diagonal charge stays on the diagonal", () => {
    const charges = getLegalActions(chargeDuel({ x: 8, y: 8 }), "pc-1").filter(
      (a) => a.type === "charge",
    );
    expect(charges.length).toBeGreaterThan(0);
    expect(charges.every((a) => a.path && pathFollowsLine(a.path))).toBe(true);
    expect(
      charges.some(
        (a) => a.destination && a.destination.x !== a.path![0]!.x && a.destination.y !== a.path![0]!.y,
      ),
    ).toBe(true);
  });

  test("a bent charge path is replaced by the straight legal path", () => {
    const state = chargeDuel({ x: 8, y: 5 });
    const charge = getLegalActions(state, "pc-1").find((a) => a.type === "charge");
    expect(charge?.path).toBeTruthy();
    const bent = {
      ...charge!,
      path: [
        charge!.path![0]!,
        { x: charge!.path![0]!.x, y: charge!.path![0]!.y + 1 },
        ...charge!.path!.slice(1),
      ],
    };
    const next = applyAction(state, bent);
    const walked = next.log.find((entry) => entry.type === "move" && entry.actorId === "pc-1");
    expect(walked?.path).toEqual(charge!.path);
    expect(next.combatants.find((c) => c.id === "pc-1")!.position).toEqual(charge!.destination);
  });

  test("a five-foot step can be followed by a charge, and a normal move cannot", () => {
    const state = chargeDuel({ x: 8, y: 5 });
    const step = getLegalActions(state, "pc-1").find(
      (a) => a.type === "five-foot-step" && a.destination?.x === 5 && a.destination?.y === 4,
    );
    expect(step).toBeTruthy();
    const afterStep = applyAction(state, step!);
    expect(getLegalActions(afterStep, "pc-1").some((a) => a.type === "charge")).toBe(true);
    const move = getLegalActions(state, "pc-1").find(
      (a) => a.type === "move" && a.destination?.x === 5 && a.destination?.y === 4,
    );
    expect(move).toBeTruthy();
    const afterMove = applyAction(state, move!);
    expect(getLegalActions(afterMove, "pc-1").some((a) => a.type === "charge")).toBe(false);
  });

  test("a charge spends the turn, so no five-foot step remains", () => {
    const state = chargeDuel({ x: 8, y: 5 });
    const charge = getLegalActions(state, "pc-1").find((a) => a.type === "charge");
    const next = applyAction(state, charge!);
    expect(getLegalActions(next, "pc-1").some((a) => a.type === "five-foot-step")).toBe(false);
  });
});

describe("reach overlay", () => {
  test("shows melee squares, the charge landing and the target", () => {
    const state = chargeDuel({ x: 8, y: 5 });
    const overlay = getAttackOverlay(state, "pc-1");
    expect(overlay.melee).toHaveLength(8);
    expect(overlay.ranged).toHaveLength(0);
    expect(overlay.charge).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ x: 7, y: 5 }),
        expect.objectContaining({ x: 8, y: 5 }),
      ]),
    );
    state.combatants.find((c) => c.id === "pc-1")!.usedStandard = true;
    expect(getAttackOverlay(state, "pc-1")).toEqual({ melee: [], ranged: [], charge: [] });
  });

  test("a wall hides ranged squares and a touch spell behind it", () => {
    const state = chargeDuel({ x: 8, y: 5 });
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    fighter.attacks = [
      {
        ...fighter.attacks[0]!,
        id: "shortbow",
        kind: "ranged",
        rangeIncrement: 60,
        reachFeet: 0,
      },
    ];
    fighter.spells = [{ id: "ray-of-frost", remaining: 1 }];
    state.map.walls = ["6,5"];
    const overlay = getAttackOverlay(state, "pc-1");
    expect(overlay.ranged.some((pos) => pos.x === 8 && pos.y === 5)).toBe(false);
    expect(overlay.ranged.some((pos) => pos.x === 5 && pos.y === 4)).toBe(true);
    expect(getSpellOverlay(state, "pc-1", "ray-of-frost").some((pos) => pos.x === 8 && pos.y === 5)).toBe(
      false,
    );
    expect(getSpellOverlay(state, "pc-1", "shield")).toHaveLength(0);
  });
});

describe("spell reach", () => {
  test("a touch heal cannot reach an ally across the map", () => {
    const state = adjacentDuel(2, "pc-1");
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    fighter.spells = [{ id: "cure-light-wounds", remaining: 1 }];
    fighter.casterLevel = 1;
    const ally = makeCombatant({
      id: "pc-2",
      name: "Mira",
      team: "party",
      position: { x: 1, y: 1 },
      abilities: fighter.abilities,
      hp: 5,
      bab: 1,
      attacks: fighter.attacks,
    });
    state.combatants.push(ally);
    state.initiative.push({ id: "pc-2", total: 0, dex: 10 });
    const casts = getLegalActions(state, "pc-1").filter((a) => a.spellId === "cure-light-wounds");
    expect(casts.some((a) => a.targetId === "pc-2")).toBe(false);
    expect(casts.some((a) => a.targetId === "pc-1")).toBe(true);
    expect(distanceFeet(fighter.position, ally.position)).toBeGreaterThan(5);
  });

  test("an enemy spell cannot be aimed through a wall", () => {
    const state = adjacentDuel(2, "pc-1");
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    fighter.position = { x: 2, y: 5 };
    goblin.position = { x: 5, y: 5 };
    fighter.spells = [{ id: "ray-of-frost", remaining: 1 }];
    state.map.walls = ["3,5"];
    expect(getLegalActions(state, "pc-1").some((a) => a.spellId === "ray-of-frost")).toBe(false);
    state.map.walls = [];
    expect(
      getLegalActions(state, "pc-1").some((a) => a.spellId === "ray-of-frost" && a.targetId === "m-1"),
    ).toBe(true);
  });
});

describe("disabled actions", () => {
  test("a five-foot step does not drop a disabled character", () => {
    const state = adjacentDuel(4, "pc-1");
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    fighter.hp = 0;
    fighter.conditions = ["disabled"];
    const step = getLegalActions(state, "pc-1").find((a) => a.type === "five-foot-step");
    expect(step).toBeTruthy();
    const next = applyAction(state, step!);
    const after = next.combatants.find((c) => c.id === "pc-1")!;
    expect(after.hp).toBe(0);
    expect(after.conditions).not.toContain("dying");
  });

  test("a standard attack drops a disabled character to dying", () => {
    const state = adjacentDuel(4, "pc-1");
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    fighter.hp = 0;
    fighter.conditions = ["disabled"];
    const next = applyAction(state, {
      type: "attack",
      actorId: "pc-1",
      targetId: "m-1",
      attackId: "longsword",
    });
    const after = next.combatants.find((c) => c.id === "pc-1")!;
    expect(after.hp).toBe(-1);
    expect(after.conditions).toContain("dying");
  });
});

describe("attack breakdown", () => {
  test("soft cover is stored on the attack and omitted for a touch attack", () => {
    const state = adjacentDuel(3, "pc-1");
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    fighter.position = { x: 5, y: 5 };
    goblin.position = { x: 8, y: 5 };
    const ally = makeCombatant({
      id: "pc-2",
      name: "Mira",
      team: "party",
      position: { x: 6, y: 5 },
      abilities: fighter.abilities,
      hp: 8,
      bab: 1,
      attacks: fighter.attacks,
    });
    state.combatants.push(ally);
    state.initiative.push({ id: "pc-2", total: 0, dex: 10 });
    fighter.attacks = [
      {
        ...fighter.attacks[0]!,
        kind: "ranged",
        rangeIncrement: 60,
        reachFeet: 0,
      },
    ];
    const ranged = applyAction(state, {
      type: "attack",
      actorId: "pc-1",
      targetId: "m-1",
      attackId: "longsword",
    });
    const rangedEvent = ranged.log.find((entry) => entry.type === "hit" || entry.type === "miss");
    expect(rangedEvent?.cover).toBe(4);
    expect(rangedEvent?.message).toContain("cobertura +4");
    expect(rangedEvent?.modifiers?.some((mod) => mod.label === "Destreza" && mod.value > 0)).toBe(true);

    fighter.attacks = [{ ...fighter.attacks[0]!, kind: "touch", reachFeet: 15, rangeIncrement: 0 }];
    const touch = applyAction(state, {
      type: "attack",
      actorId: "pc-1",
      targetId: "m-1",
      attackId: "longsword",
    });
    const touchEvent = touch.log.find((entry) => entry.type === "hit" || entry.type === "miss");
    expect(touchEvent?.cover).toBe(0);
    expect(touchEvent?.message).not.toContain("cobertura");
  });
});

describe("withdraw", () => {
  test("withdraw is unavailable after a standard action", () => {
    const state = adjacentDuel(5, "pc-1");
    const afterAttack = applyAction(state, {
      type: "attack",
      actorId: "pc-1",
      targetId: "m-1",
      attackId: "longsword",
    });
    const withdraws = getLegalActions(afterAttack, "pc-1").filter(
      (a) => a.type === "withdraw",
    );
    expect(withdraws).toHaveLength(0);
  });
});

describe("move log", () => {
  test("a completed move records the walked path on the log event", () => {
    const state = duel(8);
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    fighter.position = { x: 2, y: 5 };
    goblin.position = { x: 8, y: 5 };
    fighter.flatFooted = false;
    goblin.flatFooted = false;
    state.initiative = [
      { id: "pc-1", total: 20, dex: 12 },
      { id: "m-1", total: 1, dex: 13 },
    ];
    state.turnIndex = 0;
    const move = getLegalActions(state, "pc-1").find(
      (action) =>
        action.type === "move" &&
        action.destination?.x === 4 &&
        action.destination?.y === 5,
    );
    expect(move?.path?.length).toBeGreaterThan(1);
    const next = applyAction(state, move!);
    const event = next.log.find((entry) => entry.type === "move" && entry.actorId === "pc-1");
    expect(event?.path).toEqual(move!.path);
  });

  function leavingThreatMove() {
    const state = adjacentDuel(8, "m-1");
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    goblin.position = { x: 5, y: 6 };
    const move = getLegalActions(state, "m-1").find(
      (action) =>
        action.type === "move" &&
        action.destination?.x === 7 &&
        action.destination?.y === 6,
    );
    expect(move).toBeTruthy();
    return { state, move: move! };
  }

  test("an interrupted move records the squares already walked", () => {
    const { state, move } = leavingThreatMove();
    const paused = applyAction(state, move, { aooMode: "prompt" });
    expect(paused.pendingAoo?.moverId).toBe("m-1");
    const event = paused.log.find((entry) => entry.type === "move" && entry.actorId === "m-1");
    expect(event?.path).toEqual(move.path!.slice(0, 2));
    expect(event?.path?.at(-1)).toEqual(paused.combatants.find((c) => c.id === "m-1")!.position);
  });

  test("finishing a paused move records the remaining path", () => {
    const { state, move } = leavingThreatMove();
    const paused = applyAction(state, move, { aooMode: "prompt" });
    const next = applyAction(
      paused,
      { type: "decline-aoo", actorId: "pc-1" },
      { aooMode: "prompt" },
    );
    const moves = next.log.filter((event) => event.type === "move" && event.actorId === "m-1");
    expect(moves).toHaveLength(2);
    expect(moves[0]?.path).toEqual(move.path!.slice(0, 2));
    expect(moves[1]?.path).toEqual(move.path!.slice(1));
    expect(moves[1]?.path?.at(-1)).toEqual({ x: 7, y: 6 });
  });
});

describe("combat log", () => {
  test("a charge is announced before the walk, with distance and the attack trade", () => {
    const state = chargeDuel({ x: 8, y: 5 });
    const charge = getLegalActions(state, "pc-1").find((action) => action.type === "charge");
    expect(charge).toBeTruthy();
    const next = applyAction(state, charge!);
    const announce = next.log.find((entry) => entry.type === "charge");
    const walk = next.log.find((entry) => entry.type === "move" && entry.actorId === "pc-1");
    expect(announce?.message).toContain("Thorin investe contra Goblin");
    expect(announce?.message).toContain("3 m em linha reta");
    expect(announce?.message).toContain("máximo 18 m, dobro do deslocamento");
    expect(announce?.message).toContain("+2 no ataque, -2 na CA");
    expect(next.log.indexOf(announce!)).toBeLessThan(next.log.indexOf(walk!));
  });

  test("a normal move names meters, squares and the speed limit", () => {
    const state = duel(8);
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    fighter.position = { x: 2, y: 5 };
    goblin.position = { x: 8, y: 5 };
    fighter.flatFooted = false;
    goblin.flatFooted = false;
    state.initiative = [
      { id: "pc-1", total: 20, dex: 12 },
      { id: "m-1", total: 1, dex: 13 },
    ];
    state.turnIndex = 0;
    const move = getLegalActions(state, "pc-1").find(
      (action) =>
        action.type === "move" && action.destination?.x === 4 && action.destination?.y === 5,
    );
    const next = applyAction(state, move!);
    const event = next.log.find((entry) => entry.type === "move" && entry.actorId === "pc-1");
    expect(event?.message).toBe("Thorin anda 4,5 m (2 quadrados, máximo 9 m).");
  });

  test("a five-foot step says it does not provoke", () => {
    const state = adjacentDuel(4, "pc-1");
    const step = getLegalActions(state, "pc-1").find((action) => action.type === "five-foot-step");
    expect(step).toBeTruthy();
    const next = applyAction(state, step!);
    const event = next.log.find((entry) => entry.type === "move" && entry.actorId === "pc-1");
    expect(event?.message).toBe(
      "Thorin dá um passo de ajuste de 1,5 m (não provoca ataque de oportunidade).",
    );
  });

  test("withdraw is announced before the walk", () => {
    const state = adjacentDuel(5, "pc-1");
    const withdraw = getLegalActions(state, "pc-1").find((action) => action.type === "withdraw");
    expect(withdraw?.path?.length).toBeGreaterThan(1);
    const next = applyAction(state, withdraw!);
    const announce = next.log.find((entry) => entry.type === "withdraw");
    const walk = next.log.find((entry) => entry.type === "move" && entry.actorId === "pc-1");
    expect(announce?.message).toMatch(/^Thorin recua \d+(,\d)? m \(o primeiro quadrado não provoca\)\.$/);
    expect(next.log.indexOf(announce!)).toBeLessThan(next.log.indexOf(walk!));
  });

  test("an attack line lists the d20 and the modifiers", () => {
    const state = adjacentDuel(3, "pc-1");
    const next = applyAction(state, {
      type: "attack",
      actorId: "pc-1",
      targetId: "m-1",
      attackId: "longsword",
    });
    const event = next.log.find((entry) => entry.type === "hit" || entry.type === "miss");
    expect(event?.message).toMatch(/d20 \d+ \+ BBA 1 \+ Força 3/);
    expect(event?.message).toMatch(/vs CA \d+/);
  });

  test("an opportunity attack says how many were used this round", () => {
    const state = adjacentDuel(8, "pc-1");
    const next = applyAction(state, {
      type: "move",
      actorId: "pc-1",
      path: [
        { x: 5, y: 5 },
        { x: 4, y: 5 },
      ],
    });
    const event = next.log.find((entry) => entry.type === "aoo");
    expect(event?.message).toContain("1º de 1 na rodada");
    expect(event?.message).not.toContain("Reflexos de Combate");
  });

  test("Combat Reflexes is named on the opportunity count", () => {
    const state = adjacentDuel(8, "m-1");
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    fighter.feats = ["combat-reflexes"];
    fighter.abilities.dex = 14;
    fighter.aooRemaining = 3;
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
      { aooMode: "auto" },
    );
    const event = next.log.find((entry) => entry.type === "aoo");
    expect(event?.message).toContain("1º de 3 na rodada, por Reflexos de Combate");
  });

  test("a spent opportunity is logged instead of staying silent", () => {
    const state = adjacentDuel(8, "pc-1");
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    goblin.aooRemaining = 0;
    const next = applyAction(state, {
      type: "move",
      actorId: "pc-1",
      path: [
        { x: 5, y: 5 },
        { x: 4, y: 5 },
      ],
    });
    expect(next.log.some((entry) => entry.type === "aoo")).toBe(false);
    expect(next.log.some((entry) => entry.message === "Goblin não pode reagir: já usou 1 de 1 na rodada.")).toBe(
      true,
    );
  });

  test("dropping to dying or death writes a down event", () => {
    let sawDying = false;
    let sawDead = false;
    for (let seed = 1; seed < 80 && !(sawDying && sawDead); seed++) {
      const attempt = adjacentDuel(seed, "pc-1");
      const goblin = attempt.combatants.find((c) => c.id === "m-1")!;
      goblin.hp = 1;
      const next = applyAction(attempt, {
        type: "attack",
        actorId: "pc-1",
        targetId: "m-1",
        attackId: "longsword",
      });
      const after = next.combatants.find((c) => c.id === "m-1")!;
      const down = next.log.find((entry) => entry.type === "down" && entry.targetId === "m-1");
      if (after.hp < 0 && after.hp > -10) {
        expect(down?.message).toBe("Goblin caiu, morrendo.");
        sawDying = true;
      }
      if (after.hp <= -10 || after.conditions.includes("dead")) {
        expect(down?.message).toBe("Goblin morreu.");
        sawDead = true;
      }
    }
    expect(sawDying).toBe(true);
    expect(sawDead).toBe(true);
  });
});

describe("sneak attack", () => {
  function rogueSwing(seed: number, target: "goblin" | "skeleton") {
    const state = duel(seed);
    const rogue = state.combatants.find((c) => c.id === "pc-1")!;
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    rogue.name = "Liriel";
    rogue.sneakAttackDice = 1;
    rogue.position = { x: 4, y: 5 };
    rogue.flatFooted = false;
    goblin.position = { x: 5, y: 5 };
    goblin.flatFooted = false;
    goblin.armorBonus = 0;
    goblin.naturalArmor = 0;
    if (target === "skeleton") {
      goblin.name = "Human Warrior Skeleton";
      goblin.undead = true;
    }
    const ally = makeCombatant({
      id: "pc-2",
      name: "Thorin",
      team: "party",
      position: { x: 6, y: 5 },
      abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
      hp: 12,
      bab: 1,
      attacks: rogue.attacks,
    });
    ally.flatFooted = false;
    if (target === "goblin") state.combatants.push(ally);
    state.initiative = [
      { id: "pc-1", total: 20, dex: 12 },
      { id: "m-1", total: 1, dex: 13 },
      ...(target === "goblin" ? [{ id: "pc-2", total: 0, dex: 12 }] : []),
    ];
    state.turnIndex = 0;
    return applyAction(state, {
      type: "attack",
      actorId: "pc-1",
      targetId: "m-1",
      attackId: "longsword",
    });
  }

  test("flanking a living target adds sneak attack damage", () => {
    let found = false;
    for (let seed = 1; seed < 30 && !found; seed++) {
      const next = rogueSwing(seed, "goblin");
      const hit = next.log.find((entry) => entry.type === "hit" && entry.actorId === "pc-1");
      if (!hit) continue;
      found = true;
      expect(next.log.some((entry) => entry.type === "sneak")).toBe(true);
      expect(next.log.some((entry) => entry.type === "sneak-denied")).toBe(false);
    }
    expect(found).toBe(true);
  });

  test("an undead target denies sneak attack and the log says why", () => {
    let found = false;
    for (let seed = 1; seed < 30 && !found; seed++) {
      const next = rogueSwing(seed, "skeleton");
      const hit = next.log.find((entry) => entry.type === "hit" && entry.actorId === "pc-1");
      if (!hit) continue;
      found = true;
      expect(next.log.some((entry) => entry.type === "sneak")).toBe(false);
      expect(
        next.log.some((entry) => entry.message === "Sem furtivo: Human Warrior Skeleton é imune (morto-vivo)."),
      ).toBe(true);
    }
    expect(found).toBe(true);
  });

  test("a hit without surprise or flanking explains the missing sneak attack", () => {
    let found = false;
    for (let seed = 1; seed < 40 && !found; seed++) {
      const state = duel(seed);
      const rogue = state.combatants.find((c) => c.id === "pc-1")!;
      const target = state.combatants.find((c) => c.id === "m-1")!;
      rogue.sneakAttackDice = 1;
      rogue.position = { x: 4, y: 5 };
      rogue.flatFooted = false;
      target.position = { x: 5, y: 5 };
      target.flatFooted = false;
      target.armorBonus = 0;
      state.initiative = [
        { id: "pc-1", total: 20, dex: 12 },
        { id: "m-1", total: 1, dex: 13 },
      ];
      state.turnIndex = 0;
      const swung = applyAction(state, {
        type: "attack",
        actorId: "pc-1",
        targetId: "m-1",
        attackId: "longsword",
      });
      if (!swung.log.some((entry) => entry.type === "hit")) continue;
      found = true;
      expect(swung.log.some((entry) => entry.type === "sneak")).toBe(false);
      expect(
        swung.log.some((entry) => entry.message === "Sem furtivo: o alvo não está flanqueado nem surpreso."),
      ).toBe(true);
    }
    expect(found).toBe(true);
  });

  test("a character who falls still shows remaining hit points", () => {
    let found = false;
    for (let seed = 1; seed < 40 && !found; seed++) {
      const state = adjacentDuel(seed, "m-1");
      const fighter = state.combatants.find((c) => c.id === "pc-1")!;
      fighter.hp = 1;
      const next = applyAction(state, {
        type: "attack",
        actorId: "m-1",
        targetId: "pc-1",
        attackId: "morningstar",
      });
      const after = next.combatants.find((c) => c.id === "pc-1")!;
      const down = next.log.find((entry) => entry.type === "down" && entry.targetId === "pc-1");
      if (!down) continue;
      found = true;
      expect(down.message).toContain(`PV ${after.hp}`);
    }
    expect(found).toBe(true);
  });
});

describe("spellcasting", () => {
  function casterFight(seed = 3) {
    const wizard = makeCombatant({
      id: "wiz",
      name: "Mago",
      team: "party",
      position: { x: 2, y: 5 },
      abilities: { str: 10, dex: 12, con: 12, int: 15, wis: 10, cha: 10 },
      hp: 8,
      bab: 0,
      spells: [
        { id: "ray-of-frost", remaining: 1 },
        { id: "sleep", remaining: 1 },
        { id: "magic-missile", remaining: 1 },
        { id: "burning-hands", remaining: 1 },
      ],
      spellSlots: [
        { level: 0, remaining: 1, max: 1 },
        { level: 1, remaining: 1, max: 1 },
      ],
      casterLevel: 1,
      attacks: [],
    });
    wizard.spellcasting = "prepared";
    wizard.spellAbility = "int";
    const near = makeCombatant({
      id: "near",
      name: "Perto",
      team: "monsters",
      position: { x: 4, y: 5 },
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      hp: 6,
      maxHp: 6,
      bab: 0,
      attacks: [],
    } as Parameters<typeof makeCombatant>[0]);
    const far = makeCombatant({
      id: "far",
      name: "Longe",
      team: "monsters",
      position: { x: 8, y: 5 },
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      hp: 8,
      bab: 0,
      attacks: [],
    });
    const behind = makeCombatant({
      id: "behind",
      name: "Atrás",
      team: "monsters",
      position: { x: 1, y: 5 },
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      hp: 6,
      bab: 0,
      attacks: [],
    });
    for (const monster of [near, far, behind]) {
      monster.saves.will = -20;
      monster.saves.ref = -20;
    }
    const state = startCombat({
      seed,
      party: [wizard],
      monsters: [near, far, behind],
      map: openMap,
    });
    state.initiative = [
      { id: "wiz", total: 20, dex: 12 },
      { id: "near", total: 3, dex: 10 },
      { id: "far", total: 2, dex: 10 },
      { id: "behind", total: 1, dex: 10 },
    ];
    state.turnIndex = 0;
    return state;
  }

  test("sleep aims at an enemy and only catches creatures within 3 m, unless they pass Will", () => {
    const state = casterFight();
    const legal = getLegalActions(state, "wiz");
    expect(legal.some((action) => action.type === "cast" && action.spellId === "sleep" && !action.targetId)).toBe(
      false,
    );
    expect(legal.some((action) => action.spellId === "sleep" && action.targetId === "far")).toBe(true);

    const saved = structuredClone(state);
    saved.combatants.find((c) => c.id === "far")!.saves.will = 100;
    const resisted = applyAction(saved, { type: "cast", actorId: "wiz", spellId: "sleep", targetId: "far" });
    expect(resisted.combatants.find((c) => c.id === "far")!.conditions).not.toContain("sleeping");
    expect(resisted.log.some((entry) => entry.type === "save" && entry.targetId === "far")).toBe(true);

    const slept = applyAction(state, { type: "cast", actorId: "wiz", spellId: "sleep", targetId: "near" });
    expect(slept.combatants.find((c) => c.id === "near")!.conditions).toContain("sleeping");
    expect(slept.combatants.find((c) => c.id === "far")!.conditions).not.toContain("sleeping");
    expect(slept.combatants.find((c) => c.id === "behind")!.conditions).not.toContain("sleeping");
    expect(slept.log.some((entry) => entry.type === "save" && entry.dc === 13)).toBe(true);
  });

  test("a cone follows the chosen enemy and does not hit someone behind the caster", () => {
    const state = casterFight();
    const burned = applyAction(state, {
      type: "cast",
      actorId: "wiz",
      spellId: "burning-hands",
      targetId: "near",
    });
    const near = burned.combatants.find((c) => c.id === "near")!;
    const behind = burned.combatants.find((c) => c.id === "behind")!;
    expect(near.hp).toBeLessThan(6);
    expect(behind.hp).toBe(6);
  });

  test("dazed lasts one lost turn and then ends", () => {
    const state = duel(4);
    const first = currentActor(state);
    const other = state.combatants.find((c) => c.id !== first.id)!;
    other.conditions = ["dazed"];
    const next = applyAction(state, { type: "end-turn", actorId: first.id });
    const after = next.combatants.find((c) => c.id === other.id)!;
    expect(after.conditions).not.toContain("dazed");
    expect(next.log.some((entry) => entry.type === "daze" && entry.actorId === other.id)).toBe(true);
    expect(currentActor(next).id).toBe(first.id);
  });

  test("a prepared spell is spent once, and a cantrip is not infinite", () => {
    const state = casterFight();
    const once = applyAction(state, {
      type: "cast",
      actorId: "wiz",
      spellId: "ray-of-frost",
      targetId: "near",
    });
    const spent = once.combatants.find((c) => c.id === "wiz")!;
    expect(spent.spells.find((s) => s.id === "ray-of-frost")!.remaining).toBe(0);
    spent.usedStandard = false;
    expect(getLegalActions(once, "wiz").some((action) => action.spellId === "ray-of-frost")).toBe(false);
    expect(() =>
      applyAction(once, { type: "cast", actorId: "wiz", spellId: "ray-of-frost", targetId: "near" }),
    ).toThrow(/ilegal|espaços|preparadas/i);
  });

  test("a spontaneous caster spends the spell level slot, not the known spell", () => {
    const state = casterFight();
    const wiz = state.combatants.find((c) => c.id === "wiz")!;
    wiz.spellcasting = "spontaneous";
    wiz.spells = [{ id: "magic-missile", remaining: 1 }];
    wiz.spellSlots = [{ level: 1, remaining: 2, max: 2 }];
    const first = applyAction(state, { type: "cast", actorId: "wiz", spellId: "magic-missile", targetId: "near" });
    const mid = first.combatants.find((c) => c.id === "wiz")!;
    expect(mid.spells[0]!.remaining).toBe(1);
    expect(mid.spellSlots[0]!.remaining).toBe(1);
    const midState = first;
    const caster = midState.combatants.find((c) => c.id === "wiz")!;
    caster.usedStandard = false;
    midState.turnIndex = midState.initiative.findIndex((entry) => entry.id === "wiz");
    const again = applyAction(midState, { type: "cast", actorId: "wiz", spellId: "magic-missile", targetId: "near" });
    const done = again.combatants.find((c) => c.id === "wiz")!;
    expect(done.spellSlots[0]!.remaining).toBe(0);
    done.usedStandard = false;
    expect(getLegalActions(again, "wiz").some((action) => action.spellId === "magic-missile")).toBe(false);
  });

  test("protection, healing and daze take effect", () => {
    const state = casterFight();
    const wiz = state.combatants.find((c) => c.id === "wiz")!;
    wiz.spells = [
      { id: "bulls-strength", remaining: 1 },
      { id: "cure-minor-wounds", remaining: 1 },
      { id: "shield-of-faith", remaining: 1 },
      { id: "resistance", remaining: 1 },
      { id: "daze", remaining: 1 },
    ];
    wiz.hp = 4;
    const strong = applyAction(state, { type: "cast", actorId: "wiz", spellId: "bulls-strength", targetId: "wiz" });
    expect(strong.combatants.find((c) => c.id === "wiz")!.abilityBonus?.str).toBe(4);
    const healed = applyAction(
      { ...strong, combatants: strong.combatants.map((c) => (c.id === "wiz" ? { ...c, usedStandard: false } : c)) },
      { type: "cast", actorId: "wiz", spellId: "cure-minor-wounds", targetId: "wiz" },
    );
    expect(healed.combatants.find((c) => c.id === "wiz")!.hp).toBe(5);
    const shielded = applyAction(
      { ...healed, combatants: healed.combatants.map((c) => (c.id === "wiz" ? { ...c, usedStandard: false } : c)) },
      { type: "cast", actorId: "wiz", spellId: "shield-of-faith", targetId: "wiz" },
    );
    expect(shielded.combatants.find((c) => c.id === "wiz")!.deflection).toBe(2);
    const near = state.combatants.find((c) => c.id === "near")!;
    near.position = { x: 3, y: 5 };
    const dazed = applyAction(state, { type: "cast", actorId: "wiz", spellId: "daze", targetId: "near" });
    expect(dazed.combatants.find((c) => c.id === "near")!.conditions).toContain("dazed");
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
