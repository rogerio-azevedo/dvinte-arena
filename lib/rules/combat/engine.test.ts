import { describe, expect, test } from "vitest";
import {
  applyAction,
  currentActor,
  getAttackOverlay,
  getLegalActions,
  getSpellOverlay,
  publicAc,
  remainingMoveFeet,
  startCombat,
  wouldFlank,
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

function partyTurn(seed = 3) {
  let state = duel(seed);
  const actor = currentActor(state);
  if (actor.team !== "party") {
    state = applyAction(state, { type: "end-turn", actorId: actor.id });
  }
  return state;
}

function moveTo(state: ReturnType<typeof duel>, dest: { x: number; y: number }) {
  const pc = currentActor(state);
  const move = getLegalActions(state, pc.id).find(
    (action) => action.type === "move" && action.destination?.x === dest.x && action.destination.y === dest.y,
  );
  expect(move).toBeTruthy();
  return applyAction(state, move!);
}

describe("action economy", () => {
  test("move then attack is legal; two standard actions are not", () => {
    let state = partyTurn(3);
    const pc = currentActor(state);
    state = moveTo(state, { x: pc.position.x + 1, y: pc.position.y });
    const afterMove = getLegalActions(state, pc.id);
    expect(afterMove.some((a) => a.type === "move")).toBe(true);
    expect(afterMove.some((a) => a.type === "attack" || a.type === "end-turn")).toBe(true);
  });

  test("a hero can walk 5 ft three times and still attack", () => {
    let state = partyTurn(3);
    const pc = currentActor(state);
    pc.speed = 30;
    pc.position = { x: 2, y: 5 };
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    goblin.position = { x: 6, y: 5 };
    state = moveTo(state, { x: 3, y: 5 });
    state = moveTo(state, { x: 4, y: 5 });
    state = moveTo(state, { x: 5, y: 5 });
    const after = getLegalActions(state, pc.id);
    expect(after.some((action) => action.type === "attack" && action.targetId === "m-1")).toBe(true);
    expect(state.combatants.find((c) => c.id === "pc-1")!.movedFeet).toBe(15);
  });

  test("after attacking first, leftover speed can still be walked", () => {
    let state = partyTurn(5);
    const pc = currentActor(state);
    pc.speed = 30;
    pc.position = { x: 5, y: 5 };
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    goblin.position = { x: 6, y: 5 };
    goblin.hp = 40;
    goblin.maxHp = 40;
    pc.attacks[0]!.attackBonus = 20;
    state = applyAction(state, {
      type: "attack",
      actorId: "pc-1",
      targetId: "m-1",
      attackId: "longsword",
    });
    const moves = getLegalActions(state, "pc-1").filter((action) => action.type === "move");
    expect(moves.length).toBeGreaterThan(0);
    expect(moves.every((action) => action.path && pathCostFeet(action.path) <= 30)).toBe(true);
  });

  test("walking then attacking spends the rest of that move", () => {
    let state = partyTurn(5);
    const pc = currentActor(state);
    pc.speed = 30;
    pc.position = { x: 4, y: 5 };
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    goblin.position = { x: 6, y: 5 };
    goblin.hp = 40;
    goblin.maxHp = 40;
    pc.attacks[0]!.attackBonus = 20;
    state = moveTo(state, { x: 5, y: 5 });
    state = applyAction(state, {
      type: "attack",
      actorId: "pc-1",
      targetId: "m-1",
      attackId: "longsword",
    });
    expect(getLegalActions(state, "pc-1").some((action) => action.type === "move")).toBe(false);
  });

  test("speed 20 cannot walk farther than 20 ft in one move action after attacking", () => {
    let state = partyTurn(5);
    const pc = currentActor(state);
    pc.speed = 20;
    pc.position = { x: 5, y: 5 };
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    goblin.position = { x: 6, y: 5 };
    goblin.hp = 40;
    goblin.maxHp = 40;
    pc.attacks[0]!.attackBonus = 20;
    state = applyAction(state, {
      type: "attack",
      actorId: "pc-1",
      targetId: "m-1",
      attackId: "longsword",
    });
    const moves = getLegalActions(state, "pc-1").filter((action) => action.type === "move");
    expect(moves.length).toBeGreaterThan(0);
    expect(moves.every((action) => action.path && pathCostFeet(action.path) <= 20)).toBe(true);
    expect(moves.some((action) => action.path && pathCostFeet(action.path) > 20)).toBe(false);
  });

  test("after attacking first, hero can walk 5 ft square by square until speed is exhausted", () => {
    let state = partyTurn(5);
    const pc = currentActor(state);
    pc.speed = 15;
    pc.position = { x: 5, y: 5 };
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    goblin.position = { x: 6, y: 5 };
    goblin.hp = 40;
    goblin.maxHp = 40;
    goblin.aooRemaining = 0;
    state = applyAction(state, {
      type: "attack",
      actorId: "pc-1",
      targetId: "m-1",
      attackId: "longsword",
    });
    state = moveTo(state, { x: 4, y: 5 });
    expect(remainingMoveFeet(state.combatants.find((c) => c.id === "pc-1")!)).toBe(10);
    state = moveTo(state, { x: 3, y: 5 });
    expect(remainingMoveFeet(state.combatants.find((c) => c.id === "pc-1")!)).toBe(5);
    state = moveTo(state, { x: 2, y: 5 });
    expect(remainingMoveFeet(state.combatants.find((c) => c.id === "pc-1")!)).toBe(0);
    expect(getLegalActions(state, "pc-1").some((a) => a.type === "move")).toBe(false);
  });

  test("walking diagonally 1 square at a time alternates 5 / 10 / 5 / 10 ft across clicks", () => {
    let state = partyTurn(3);
    const pc = currentActor(state);
    pc.speed = 20;
    pc.position = { x: 1, y: 1 };
    state.combatants.find((c) => c.id === "m-1")!.position = { x: 9, y: 9 };

    state = moveTo(state, { x: 2, y: 2 }); // 1st diag: 5 ft
    expect(state.combatants.find((c) => c.id === "pc-1")!.movedFeet).toBe(5);
    expect(state.combatants.find((c) => c.id === "pc-1")!.diagonalsMoved).toBe(1);

    state = moveTo(state, { x: 3, y: 3 }); // 2nd diag: 10 ft -> 15 ft
    expect(state.combatants.find((c) => c.id === "pc-1")!.movedFeet).toBe(15);
    expect(state.combatants.find((c) => c.id === "pc-1")!.diagonalsMoved).toBe(2);

    state = moveTo(state, { x: 4, y: 4 }); // 3rd diag: 5 ft -> 20 ft (still within 1st move)
    const after3 = state.combatants.find((c) => c.id === "pc-1")!;
    expect(after3.movedFeet).toBe(20);
    expect(after3.usedStandard).toBe(false);

    // 4th diag costs 10 ft -> crosses speed (30 ft total) and consumes Standard Action
    state = moveTo(state, { x: 5, y: 5 });
    const after4 = state.combatants.find((c) => c.id === "pc-1")!;
    expect(after4.movedFeet).toBe(30);
    expect(after4.usedStandard).toBe(true);
    expect(remainingMoveFeet(after4)).toBe(10);
  });

  test("crossing speed in stepped movement consumes standard action and allows double-move remainder", () => {
    let state = partyTurn(3);
    const pc = currentActor(state);
    pc.speed = 15;
    pc.position = { x: 1, y: 5 };
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    goblin.position = { x: 6, y: 5 };

    state = moveTo(state, { x: 3, y: 5 }); // 10 ft
    expect(state.combatants.find((c) => c.id === "pc-1")!.usedStandard).toBe(false);

    state = moveTo(state, { x: 5, y: 5 }); // +10 ft = 20 ft > 15 ft -> double move
    const after = state.combatants.find((c) => c.id === "pc-1")!;
    expect(after.usedStandard).toBe(true);
    expect(after.standardSpentByMove).toBe(true);
    expect(remainingMoveFeet(after)).toBe(10);
    // Cannot attack after spending standard action to double-move
    expect(getLegalActions(state, "pc-1").some((a) => a.type === "attack")).toBe(false);
    // Can still finish walking the remaining 10 ft step by step
    state = moveTo(state, { x: 5, y: 4 });
    expect(remainingMoveFeet(state.combatants.find((c) => c.id === "pc-1")!)).toBe(5);
  });

  test("custom valid move path is executed verbatim while blocked paths are ignored", () => {
    const state = partyTurn(3);
    const pc = currentActor(state);
    pc.speed = 30;
    pc.position = { x: 2, y: 5 };
    state.combatants.find((c) => c.id === "m-1")!.position = { x: 9, y: 5 };

    const customPath = [
      { x: 2, y: 5 },
      { x: 2, y: 4 },
      { x: 3, y: 4 },
      { x: 4, y: 5 },
    ];
    const next = applyAction(state, {
      type: "move",
      actorId: "pc-1",
      destination: { x: 4, y: 5 },
      path: customPath,
    });
    const moveEvent = next.log.find((e) => e.type === "move" && e.actorId === "pc-1");
    expect(moveEvent?.path).toEqual(customPath);
    expect(next.combatants.find((c) => c.id === "pc-1")!.movedFeet).toBe(15);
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

  test("leaving a square next to a bow-only foe does not provoke", () => {
    const state = adjacentDuel(8, "m-1");
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    fighter.attacks = [
      {
        ...fighter.attacks[0]!,
        id: "shortbow",
        name: "Arco curto",
        kind: "ranged",
        rangeIncrement: 60,
        reachFeet: 0,
      },
    ];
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

  test("a foe with a bow and a sword takes the opportunity with the sword", () => {
    const state = adjacentDuel(8, "pc-1");
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    const sword = goblin.attacks[0]!;
    goblin.attacks = [
      {
        ...sword,
        id: "shortbow",
        name: "Arco curto",
        kind: "ranged",
        rangeIncrement: 60,
        reachFeet: 0,
      },
      { ...sword, id: "shortsword", name: "Espada curta" },
    ];
    const next = applyAction(state, {
      type: "move",
      actorId: "pc-1",
      path: [
        { x: 5, y: 5 },
        { x: 4, y: 5 },
      ],
    });
    const strike = next.log.find(
      (entry) => (entry.type === "hit" || entry.type === "miss") && entry.actorId === "m-1",
    );
    expect(next.log.some((e) => e.type === "aoo")).toBe(true);
    expect(strike?.message).toContain("Espada curta");
    expect(strike?.message).not.toContain("Arco curto");
  });
});

describe("flanking", () => {
  function flankedDuel() {
    const state = duel(4);
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    fighter.position = { x: 4, y: 5 };
    goblin.position = { x: 5, y: 5 };
    fighter.flatFooted = false;
    goblin.flatFooted = false;
    state.initiative = [
      { id: "pc-1", total: 20, dex: 12 },
      { id: "m-1", total: 1, dex: 13 },
    ];
    state.turnIndex = 0;
    return { state, fighter, goblin };
  }

  function allyOf(fighter: ReturnType<typeof duel>["combatants"][number], position: { x: number; y: number }) {
    return makeCombatant({
      id: "pc-2",
      name: "Aliado",
      team: "party",
      position,
      abilities: fighter.abilities,
      hp: 12,
      bab: 1,
      attacks: fighter.attacks,
    });
  }

  test("an ally with only a bow does not grant flanking", () => {
    const { state, fighter, goblin } = flankedDuel();
    const ally = allyOf(fighter, { x: 6, y: 5 });
    ally.attacks = [
      {
        ...fighter.attacks[0]!,
        id: "shortbow",
        name: "Arco curto",
        kind: "ranged",
        rangeIncrement: 60,
        reachFeet: 0,
      },
    ];
    ally.flatFooted = false;
    state.combatants.push(ally);
    expect(wouldFlank(state, fighter, fighter.position, goblin)).toBe(false);
  });

  test("an ally with a sword on the opposite side grants flanking", () => {
    const { state, fighter, goblin } = flankedDuel();
    const ally = allyOf(fighter, { x: 6, y: 5 });
    ally.flatFooted = false;
    state.combatants.push(ally);
    expect(wouldFlank(state, fighter, fighter.position, goblin)).toBe(true);
  });

  test("two melee on opposite corners flank, and a third without an opposite partner does not", () => {
    const { state, fighter, goblin } = flankedDuel();
    fighter.position = { x: 4, y: 4 };
    const ally = allyOf(fighter, { x: 6, y: 6 });
    ally.flatFooted = false;
    const third = makeCombatant({
      id: "pc-3",
      name: "Terceiro",
      team: "party",
      position: { x: 4, y: 6 },
      abilities: fighter.abilities,
      hp: 12,
      bab: 1,
      attacks: fighter.attacks,
    });
    third.flatFooted = false;
    state.combatants.push(ally, third);
    expect(wouldFlank(state, fighter, fighter.position, goblin)).toBe(true);
    expect(wouldFlank(state, ally, ally.position, goblin)).toBe(true);
    expect(wouldFlank(state, third, third.position, goblin)).toBe(false);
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

describe("monster death", () => {
  test("a monster dropped to 0 hit points dies and is skipped on its turn", () => {
    const state = adjacentDuel(5, "pc-1");
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    goblin.hp = 1;
    goblin.maxHp = 1;
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    fighter.attacks[0]!.attackBonus = 20;
    fighter.attacks[0]!.damage = "1d4";
    fighter.attacks[0]!.damageBonus = 4;
    const backup = makeCombatant({
      id: "m-2",
      name: "Goblin 2",
      team: "monsters",
      kind: "monster",
      position: { x: 11, y: 11 },
      abilities: goblin.abilities,
      hp: 5,
      bab: 1,
      attacks: goblin.attacks,
    });
    state.combatants.push(backup);
    state.initiative = [
      { id: "pc-1", total: 20, dex: 12 },
      { id: "m-1", total: 10, dex: 13 },
      { id: "m-2", total: 1, dex: 13 },
    ];
    const next = applyAction(state, {
      type: "attack",
      actorId: "pc-1",
      targetId: "m-1",
      attackId: "longsword",
    });
    const fallen = next.combatants.find((c) => c.id === "m-1")!;
    expect(fallen.hp).toBeLessThanOrEqual(0);
    expect(fallen.conditions).toContain("dead");
    expect(next.log.some((entry) => entry.type === "down" && entry.message === "Goblin morreu.")).toBe(
      true,
    );
    expect(getLegalActions(next, "pc-1").some((action) => action.targetId === "m-1")).toBe(false);
    const afterTurn = applyAction(next, { type: "end-turn", actorId: "pc-1" });
    expect(currentActor(afterTurn).id).toBe("m-2");
  });
});

describe("dying", () => {
  test("a monster that drops to 0 or below dies", () => {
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
      if (after.hp <= 0 && after.conditions.includes("dead")) {
        killed = true;
        break;
      }
    }
    expect(killed).toBe(true);
  });

  test("a hero dropped to -1 is dying", () => {
    const state = adjacentDuel(4, "m-1");
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    fighter.hp = 1;
    goblin.attacks[0]!.attackBonus = 20;
    goblin.attacks[0]!.damage = "1d4";
    goblin.attacks[0]!.damageBonus = 1;
    const next = applyAction(state, {
      type: "attack",
      actorId: "m-1",
      targetId: "pc-1",
      attackId: goblin.attacks[0]!.id,
    });
    const after = next.combatants.find((c) => c.id === "pc-1")!;
    expect(after.hp).toBeLessThan(0);
    expect(after.conditions).toContain("dying");
  });

  test("dying, stable, and dead heroes cannot be targeted by enemy attacks or spells, while allies can still heal or stabilize downed heroes", () => {
    const state = adjacentDuel(4, "m-1");
    const fallen = state.combatants.find((c) => c.id === "pc-1")!;
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    goblin.spells = [{ id: "magic-missile", remaining: 1 }];
    goblin.casterLevel = 1;
    goblin.spellSlots = [{ level: 1, remaining: 1, max: 1 }];
    goblin.feats = ["whirlwind-attack"];

    const cleric = makeCombatant({
      id: "pc-2",
      name: "Mira",
      team: "party",
      position: { x: 5, y: 4 },
      abilities: fallen.abilities,
      hp: 12,
      bab: 1,
      attacks: fallen.attacks,
      spells: [{ id: "cure-light-wounds", remaining: 1 }],
      casterLevel: 1,
      spellSlots: [{ level: 1, remaining: 1, max: 1 }],
    });
    cleric.flatFooted = false;
    state.combatants.push(cleric);
    state.initiative.push({ id: "pc-2", total: 2, dex: 12 });

    for (const downedState of [
      { hp: -3, conditions: ["dying", "unconscious"] as const },
      { hp: -3, conditions: ["stable", "unconscious"] as const },
      { hp: -12, conditions: ["dead"] as const },
    ]) {
      fallen.hp = downedState.hp;
      fallen.conditions = [...downedState.conditions];
      const monsterActions = getLegalActions(state, "m-1");
      expect(monsterActions.some((a) => a.targetId === "pc-1")).toBe(false);
      expect(() =>
        applyAction(state, {
          type: "attack",
          actorId: "m-1",
          targetId: "pc-1",
          attackId: goblin.attacks[0]!.id,
        }),
      ).toThrow(/Ação ilegal/);
    }

    // Charge overlay also excludes downed/dead targets
    goblin.position = { x: 8, y: 5 };
    fallen.hp = -3;
    fallen.conditions = ["dying", "unconscious"];
    const overlay = getAttackOverlay(state, "m-1");
    expect(overlay.charge.some((pos) => pos.x === fallen.position.x && pos.y === fallen.position.y)).toBe(false);

    // Whirlwind attack skips adjacent dying/dead targets
    goblin.position = { x: 6, y: 5 };
    const afterWhirlwind = applyAction(state, {
      type: "full-attack",
      actorId: "m-1",
      targetId: "pc-2",
      attackId: goblin.attacks[0]!.id,
      style: "whirlwind",
    });
    expect(afterWhirlwind.log.some((entry) => entry.targetId === "pc-1")).toBe(false);

    // Allies can still stabilize and heal a dying hero, but not a dead hero
    state.turnIndex = state.initiative.findIndex((entry) => entry.id === "pc-2");
    const clericActionsOnDying = getLegalActions(state, "pc-2");
    expect(clericActionsOnDying.some((a) => a.type === "stabilize" && a.targetId === "pc-1")).toBe(true);
    expect(
      clericActionsOnDying.some((a) => a.type === "cast" && a.spellId === "cure-light-wounds" && a.targetId === "pc-1"),
    ).toBe(true);

    fallen.hp = -12;
    fallen.conditions = ["dead"];
    const clericActionsOnDead = getLegalActions(state, "pc-2");
    expect(clericActionsOnDead.some((a) => a.targetId === "pc-1")).toBe(false);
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

  test("neither a five-foot step nor a normal move can be followed by a charge", () => {
    const state = chargeDuel({ x: 8, y: 5 });
    const step = getLegalActions(state, "pc-1").find(
      (a) => a.type === "five-foot-step" && a.destination?.x === 5 && a.destination?.y === 4,
    );
    expect(step).toBeTruthy();
    const afterStep = applyAction(state, step!);
    expect(getLegalActions(afterStep, "pc-1").some((a) => a.type === "charge")).toBe(false);
    expect(getAttackOverlay(afterStep, "pc-1").charge).toHaveLength(0);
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
    // SRD 3.5: cobertura (+4) aplica-se inclusive a ataques de toque (corpo a corpo com alcance e raios).
    expect(touchEvent?.cover).toBe(4);
    expect(touchEvent?.message).toContain("cobertura +4");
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
    expect(next.lastMove?.tag).toBe("charge");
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
    expect(event?.message).toBe("Thorin anda 3 m (2 quadrados, máximo 9 m).");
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
    let sawDead = false;
    for (let seed = 1; seed < 80 && !sawDead; seed++) {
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
      if (after.hp <= 0 || after.conditions.includes("dead")) {
        expect(down?.message).toBe("Goblin morreu.");
        sawDead = true;
      }
    }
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

describe("dealt damage", () => {
  test("an attack records the hit points lost after damage reduction", () => {
    let found = false;
    for (let seed = 1; seed < 40 && !found; seed++) {
      const state = adjacentDuel(seed, "pc-1");
      const goblin = state.combatants.find((c) => c.id === "m-1")!;
      goblin.damageReduction = 5;
      goblin.hp = 40;
      goblin.maxHp = 40;
      const before = goblin.hp;
      const next = applyAction(state, {
        type: "attack",
        actorId: "pc-1",
        targetId: "m-1",
        attackId: "longsword",
      });
      const damage = next.log.find((entry) => entry.type === "damage" && entry.actorId === "pc-1");
      if (!damage) continue;
      found = true;
      const after = next.combatants.find((c) => c.id === "m-1")!;
      expect(damage.dealt).toBe(Math.max(0, (damage.total ?? 0) - 5));
      expect(damage.dealt).toBe(before - after.hp);
      expect(damage.total).toBeGreaterThan(damage.dealt ?? 0);
      expect(damage.drLabel).toBe("RD 5");
      expect(damage.message).toContain("RD 5");
    }
    expect(found).toBe(true);
  });

  test("magical weapons and spells bypass DR/magic while mundane weapons log DR absorption", () => {
    let checkedMundane = false;
    let checkedMagic = false;
    for (let seed = 1; seed < 40 && (!checkedMundane || !checkedMagic); seed++) {
      const mundane = adjacentDuel(seed, "pc-1");
      const foeM = mundane.combatants.find((c) => c.id === "m-1")!;
      foeM.damageReduction = 10;
      foeM.damageReductionBypass = "magic";
      foeM.hp = 40;
      foeM.maxHp = 40;
      const resM = applyAction(mundane, {
        type: "attack",
        actorId: "pc-1",
        targetId: "m-1",
        attackId: "longsword",
      });
      const dmgM = resM.log.find((e) => e.type === "damage" && e.actorId === "pc-1");
      if (dmgM && !checkedMundane && (dmgM.total ?? 0) <= 10) {
        checkedMundane = true;
        expect(dmgM.dealt).toBe(0);
        expect(dmgM.drLabel).toBe("RD 10/mágico");
        expect(dmgM.message).toContain("RD 10/mágico");
      }

      const magic = adjacentDuel(seed, "pc-1");
      const hero = magic.combatants.find((c) => c.id === "pc-1")!;
      hero.attacks[0] = { ...hero.attacks[0]!, magical: true };
      const foeG = magic.combatants.find((c) => c.id === "m-1")!;
      foeG.damageReduction = 10;
      foeG.damageReductionBypass = "magic";
      foeG.hp = 40;
      foeG.maxHp = 40;
      const resG = applyAction(magic, {
        type: "attack",
        actorId: "pc-1",
        targetId: "m-1",
        attackId: "longsword",
      });
      const dmgG = resG.log.find((e) => e.type === "damage" && e.actorId === "pc-1");
      if (dmgG && !checkedMagic) {
        checkedMagic = true;
        expect(dmgG.dealt).toBe(dmgG.total);
        expect(dmgG.drLabel).toBeUndefined();
      }
    }
    expect(checkedMundane).toBe(true);
    expect(checkedMagic).toBe(true);
  });

  test("a critical sneak attack records the combined damage as dealt", () => {
    let found = false;
    for (let seed = 1; seed < 80 && !found; seed++) {
      const state = duel(seed);
      const rogue = state.combatants.find((c) => c.id === "pc-1")!;
      const goblin = state.combatants.find((c) => c.id === "m-1")!;
      rogue.sneakAttackDice = 1;
      rogue.position = { x: 4, y: 5 };
      rogue.flatFooted = false;
      goblin.position = { x: 5, y: 5 };
      goblin.flatFooted = false;
      goblin.armorBonus = 0;
      goblin.naturalArmor = 0;
      goblin.hp = 40;
      goblin.maxHp = 40;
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
      state.combatants.push(ally);
      state.initiative = [
        { id: "pc-1", total: 20, dex: 12 },
        { id: "m-1", total: 1, dex: 13 },
        { id: "pc-2", total: 0, dex: 12 },
      ];
      state.turnIndex = 0;
      const before = goblin.hp;
      const next = applyAction(state, {
        type: "attack",
        actorId: "pc-1",
        targetId: "m-1",
        attackId: "longsword",
      });
      if (!next.log.some((entry) => entry.type === "crit")) continue;
      if (!next.log.some((entry) => entry.type === "sneak")) continue;
      found = true;
      const damage = next.log.find((entry) => entry.type === "damage" && entry.actorId === "pc-1");
      const after = next.combatants.find((c) => c.id === "m-1")!;
      expect(damage?.dealt).toBe(damage?.total);
      expect(damage?.dealt).toBe(before - after.hp);
    }
    expect(found).toBe(true);
  });

  test("burning hands records dealt damage for each creature in the cone", () => {
    const wizard = makeCombatant({
      id: "wiz",
      name: "Mago",
      team: "party",
      position: { x: 2, y: 5 },
      abilities: { str: 10, dex: 12, con: 12, int: 15, wis: 10, cha: 10 },
      hp: 8,
      bab: 0,
      spells: [{ id: "burning-hands", remaining: 1 }],
      spellSlots: [{ level: 1, remaining: 1, max: 1 }],
      casterLevel: 1,
      attacks: [],
    });
    wizard.spellcasting = "prepared";
    const near = makeCombatant({
      id: "near",
      name: "Perto",
      team: "monsters",
      kind: "monster",
      position: { x: 3, y: 5 },
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      hp: 20,
      bab: 0,
      attacks: [],
    });
    const side = makeCombatant({
      id: "side",
      name: "Lado",
      team: "monsters",
      kind: "monster",
      position: { x: 3, y: 6 },
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      hp: 20,
      bab: 0,
      attacks: [],
    });
    near.saves.ref = -20;
    side.saves.ref = -20;
    const state = startCombat({
      seed: 3,
      party: [wizard],
      monsters: [near, side],
      map: openMap,
    });
    state.initiative = [
      { id: "wiz", total: 20, dex: 12 },
      { id: "near", total: 3, dex: 10 },
      { id: "side", total: 2, dex: 10 },
    ];
    state.turnIndex = 0;
    const beforeNear = state.combatants.find((c) => c.id === "near")!.hp;
    const beforeSide = state.combatants.find((c) => c.id === "side")!.hp;
    const next = applyAction(state, {
      type: "cast",
      actorId: "wiz",
      spellId: "burning-hands",
      targetId: "near",
    });
    const hits = next.log.filter((entry) => entry.type === "damage" && entry.actorId === "wiz");
    expect(hits.length).toBeGreaterThanOrEqual(1);
    for (const hit of hits) {
      const after = next.combatants.find((c) => c.id === hit.targetId)!;
      const before = hit.targetId === "near" ? beforeNear : beforeSide;
      expect(hit.dealt).toBe(hit.total);
      expect(hit.dealt).toBe(before - after.hp);
    }
  });

  test("inflict light wounds subtracts the half returned when the target saves", () => {
    let found = false;
    for (let seed = 1; seed < 80 && !found; seed++) {
      const cleric = makeCombatant({
        id: "clr",
        name: "Clérigo",
        team: "party",
        position: { x: 2, y: 5 },
        abilities: { str: 12, dex: 10, con: 12, int: 10, wis: 15, cha: 10 },
        hp: 10,
        bab: 0,
        spells: [{ id: "inflict-light-wounds", remaining: 1 }],
        spellSlots: [{ level: 1, remaining: 1, max: 1 }],
        casterLevel: 1,
        attacks: [],
      });
      cleric.spellcasting = "prepared";
      cleric.spellAbility = "wis";
      const foe = makeCombatant({
        id: "foe",
        name: "Alvo",
        team: "monsters",
        kind: "monster",
        position: { x: 3, y: 5 },
        abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
        hp: 30,
        bab: 0,
        attacks: [],
      });
      foe.saves.will = 100;
      const state = startCombat({
        seed,
        party: [cleric],
        monsters: [foe],
        map: openMap,
      });
      state.initiative = [
        { id: "clr", total: 20, dex: 10 },
        { id: "foe", total: 1, dex: 10 },
      ];
      state.turnIndex = 0;
      const before = state.combatants.find((c) => c.id === "foe")!.hp;
      const next = applyAction(state, {
        type: "cast",
        actorId: "clr",
        spellId: "inflict-light-wounds",
        targetId: "foe",
      });
      const damage = next.log.find((entry) => entry.type === "damage" && entry.actorId === "clr");
      if (!damage) continue;
      if (!next.log.some((entry) => entry.type === "save" && entry.targetId === "foe" && entry.message?.includes("resiste"))) {
        continue;
      }
      found = true;
      const after = next.combatants.find((c) => c.id === "foe")!;
      expect(damage.dealt).toBe(before - after.hp);
      expect(damage.dealt).toBeLessThan(damage.total ?? 0);
    }
    expect(found).toBe(true);
  });
});

function tripDuel(seed: number, first: "pc-1" | "m-1" = "pc-1") {
  const state = adjacentDuel(seed, first);
  const goblin = state.combatants.find((c) => c.id === "m-1")!;
  goblin.attacks[0] = { ...goblin.attacks[0], trip: true, attackBonus: 20 };
  goblin.bab = 20;
  goblin.hp = 40;
  goblin.maxHp = 40;
  const fighter = state.combatants.find((c) => c.id === "pc-1")!;
  fighter.hp = 40;
  fighter.maxHp = 40;
  fighter.attacks[0] = { ...fighter.attacks[0], trip: true, attackBonus: 20 };
  fighter.bab = 20;
  return state;
}

describe("prone and facing", () => {
  test("a trip knocks the target down and stand-up spends the move action", () => {
    let tripped = false;
    for (let seed = 1; seed < 80 && !tripped; seed++) {
      const state = tripDuel(seed, "m-1");
      const next = applyAction(state, {
        type: "attack",
        actorId: "m-1",
        targetId: "pc-1",
        attackId: "morningstar",
      });
      const fighter = next.combatants.find((c) => c.id === "pc-1")!;
      if (!fighter.conditions.includes("prone")) continue;
      tripped = true;
      const afterTurn = applyAction(next, { type: "end-turn", actorId: "m-1" });
      if (currentActor(afterTurn).id !== "pc-1") continue;
      const legal = getLegalActions(afterTurn, "pc-1");
      expect(legal.some((action) => action.type === "stand-up")).toBe(true);
      expect(legal.some((action) => action.type === "move")).toBe(false);
      expect(legal.some((action) => action.type === "five-foot-step")).toBe(false);
      expect(legal.some((action) => action.type === "withdraw")).toBe(false);
      expect(legal.some((action) => action.type === "charge")).toBe(false);
      expect(legal.some((action) => action.type === "attack")).toBe(true);
      const stood = applyAction(afterTurn, { type: "stand-up", actorId: "pc-1" });
      const risen = stood.combatants.find((c) => c.id === "pc-1")!;
      expect(risen.conditions.includes("prone")).toBe(false);
      expect(risen.movedThisTurn).toBe(true);
      expect(risen.movedFeet).toBeGreaterThanOrEqual(risen.speed);
    }
    expect(tripped).toBe(true);
  });

  test("standing up provokes an attack of opportunity", () => {
    let found = false;
    for (let seed = 1; seed < 80 && !found; seed++) {
      const state = tripDuel(seed, "m-1");
      const knocked = applyAction(state, {
        type: "attack",
        actorId: "m-1",
        targetId: "pc-1",
        attackId: "morningstar",
      });
      if (!knocked.combatants.find((c) => c.id === "pc-1")!.conditions.includes("prone")) continue;
      const turn = applyAction(knocked, { type: "end-turn", actorId: "m-1" });
      if (currentActor(turn).id !== "pc-1") continue;
      const stood = applyAction(turn, { type: "stand-up", actorId: "pc-1" });
      expect(stood.log.some((entry) => entry.type === "aoo" && entry.targetId === "pc-1")).toBe(true);
      found = true;
    }
    expect(found).toBe(true);
  });

  test("standing up can pause for a manual attack of opportunity", () => {
    const state = tripDuel(3, "m-1");
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    goblin.conditions.push("prone");
    const paused = applyAction(state, { type: "stand-up", actorId: "m-1" }, { aooMode: "prompt" });
    expect(paused.pendingAoo?.reason).toBe("levantar");
    expect(paused.combatants.find((c) => c.id === "m-1")!.conditions.includes("prone")).toBe(true);
    const declined = applyAction(paused, { type: "decline-aoo", actorId: "pc-1" }, { aooMode: "prompt" });
    expect(declined.pendingAoo).toBeUndefined();
    expect(declined.combatants.find((c) => c.id === "m-1")!.conditions.includes("prone")).toBe(false);
  });

  test("a trip during movement stops the walk on that square", () => {
    let found = false;
    for (let seed = 1; seed < 120 && !found; seed++) {
      const state = tripDuel(seed, "pc-1");
      const move = getLegalActions(state, "pc-1").find(
        (action) => action.type === "move" && action.destination?.x === 3 && action.destination?.y === 5,
      );
      expect(move).toBeTruthy();
      const next = applyAction(state, move!);
      const fighter = next.combatants.find((c) => c.id === "pc-1")!;
      if (!fighter.conditions.includes("prone")) continue;
      found = true;
      expect(fighter.position).toEqual({ x: 5, y: 5 });
      expect(fighter.movedThisTurn).toBe(true);
      expect(getLegalActions(next, "pc-1").some((action) => action.type === "move")).toBe(false);
    }
    expect(found).toBe(true);
  });

  test("face is free, stays off the legal list and does not change flanking", () => {
    const state = duel(4);
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    fighter.position = { x: 4, y: 5 };
    goblin.position = { x: 5, y: 5 };
    fighter.flatFooted = false;
    goblin.flatFooted = false;
    state.initiative = [
      { id: "pc-1", total: 20, dex: 12 },
      { id: "m-1", total: 1, dex: 13 },
    ];
    state.turnIndex = 0;
    const ally = {
      ...fighter,
      id: "pc-2",
      name: "Aliado",
      position: { x: 6, y: 5 },
    };
    state.combatants.push(ally);
    const before = wouldFlank(state, fighter, fighter.position, goblin);
    expect(getLegalActions(state, "pc-1").some((action) => action.type === "face")).toBe(false);
    const faced = applyAction(state, { type: "face", actorId: "pc-1", facing: 45 });
    const after = faced.combatants.find((c) => c.id === "pc-1")!;
    expect(after.facing).toBe(45);
    expect(after.usedMove).toBe(false);
    expect(after.usedStandard).toBe(false);
    expect(wouldFlank(faced, after, after.position, faced.combatants.find((c) => c.id === "m-1")!)).toBe(before);
    expect(() => applyAction(state, { type: "face", actorId: "pc-1", facing: Number.NaN })).toThrow(/Direção inválida/);
  });

  test("prone attacker takes -4 on melee attack rolls and logs the caído modifier", () => {
    const standing = duel(10);
    const fighter = standing.combatants.find((c) => c.id === "pc-1")!;
    const goblin = standing.combatants.find((c) => c.id === "m-1")!;
    fighter.position = { x: 4, y: 5 };
    goblin.position = { x: 5, y: 5 };
    fighter.flatFooted = false;
    goblin.flatFooted = false;
    standing.initiative = [
      { id: "pc-1", total: 20, dex: 12 },
      { id: "m-1", total: 1, dex: 13 },
    ];
    standing.turnIndex = 0;

    const prone = structuredClone(standing);
    prone.combatants.find((c) => c.id === "pc-1")!.conditions.push("prone");

    const standingRes = applyAction(standing, {
      type: "attack",
      actorId: "pc-1",
      targetId: "m-1",
      attackId: "longsword",
    });
    const proneRes = applyAction(prone, {
      type: "attack",
      actorId: "pc-1",
      targetId: "m-1",
      attackId: "longsword",
    });

    const standingLog = standingRes.log.find((e) => e.type === "hit" || e.type === "miss")!;
    const proneLog = proneRes.log.find((e) => e.type === "hit" || e.type === "miss")!;
    expect(proneLog.bonus).toBe((standingLog.bonus ?? 0) - 4);
    expect(proneLog.modifiers).toContainEqual({ label: "caído", value: -4 });
  });

  test("prone blocks bows in legal actions and overlay, while allowing crossbows without -4", () => {
    const archer = makeCombatant({
      id: "pc-bow",
      name: "Arqueiro",
      team: "party",
      position: { x: 2, y: 5 },
      abilities: { str: 12, dex: 16, con: 12, int: 10, wis: 10, cha: 10 },
      hp: 18,
      bab: 6,
      feats: ["rapid-shot", "manyshot"],
      conditions: ["prone"],
      attacks: [
        {
          id: "longbow",
          name: "Arco longo",
          kind: "ranged",
          damage: "1d8",
          damageType: "piercing",
          critRange: 20,
          critMultiplier: 3,
          rangeIncrement: 100,
          reachFeet: 5,
          attackBonus: 0,
          damageBonus: 0,
        },
      ],
    });
    const crossbowman = makeCombatant({
      id: "pc-xbow",
      name: "Besteiro",
      team: "party",
      position: { x: 2, y: 6 },
      abilities: { str: 10, dex: 16, con: 12, int: 10, wis: 10, cha: 10 },
      hp: 16,
      bab: 2,
      conditions: ["prone"],
      attacks: [
        {
          id: "light-crossbow",
          name: "Besta leve",
          kind: "ranged",
          damage: "1d8",
          damageType: "piercing",
          critRange: 19,
          critMultiplier: 2,
          rangeIncrement: 80,
          reachFeet: 5,
          attackBonus: 0,
          damageBonus: 0,
          crossbow: true,
        },
      ],
    });
    const target = makeCombatant({
      id: "m-1",
      name: "Goblin",
      team: "monsters",
      position: { x: 6, y: 5 },
      abilities: { str: 10, dex: 12, con: 10, int: 10, wis: 10, cha: 8 },
      hp: 10,
      bab: 1,
      attacks: [
        {
          id: "club",
          name: "Clava",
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

    const bowState = startCombat({ seed: 5, party: [archer], monsters: [target], map: openMap });
    bowState.initiative = [
      { id: "pc-bow", total: 20, dex: 16 },
      { id: "m-1", total: 1, dex: 12 },
    ];
    bowState.turnIndex = 0;
    const bowLegal = getLegalActions(bowState, "pc-bow");
    expect(bowLegal.some((a) => a.type === "attack" || a.type === "full-attack")).toBe(false);
    expect(bowLegal.some((a) => a.type === "stand-up")).toBe(true);
    expect(getAttackOverlay(bowState, "pc-bow")).toEqual({ melee: [], ranged: [], charge: [] });

    const xbowState = startCombat({ seed: 5, party: [crossbowman], monsters: [target], map: openMap });
    xbowState.initiative = [
      { id: "pc-xbow", total: 20, dex: 16 },
      { id: "m-1", total: 1, dex: 12 },
    ];
    xbowState.turnIndex = 0;
    const xbowLegal = getLegalActions(xbowState, "pc-xbow");
    expect(xbowLegal.some((a) => a.type === "attack" && a.targetId === "m-1")).toBe(true);
    expect(getAttackOverlay(xbowState, "pc-xbow").ranged.length).toBeGreaterThan(0);

    const shot = applyAction(xbowState, {
      type: "attack",
      actorId: "pc-xbow",
      targetId: "m-1",
      attackId: "light-crossbow",
    });
    const shotLog = shot.log.find((e) => e.type === "hit" || e.type === "miss")!;
    // BAB 2 + Dex 3 = +5 (sem penalidade de caído)
    expect(shotLog.bonus).toBe(5);
    expect(shotLog.modifiers?.some((m) => m.label === "caído")).toBe(false);
  });

  test("prone defender takes -4 AC vs melee (normal & touch) and +4 AC vs ranged (normal & ranged-touch)", () => {
    const hero = makeCombatant({
      id: "pc-1",
      name: "Mago Guerreiro",
      team: "party",
      position: { x: 4, y: 5 },
      abilities: { str: 14, dex: 14, con: 12, int: 16, wis: 10, cha: 10 },
      hp: 20,
      bab: 2,
      casterLevel: 2,
      spellcasting: "prepared",
      spellAbility: "int",
      spells: [
        { id: "ray-of-frost", remaining: 2 },
        { id: "shocking-grasp", remaining: 2 },
      ],
      spellSlots: [
        { level: 0, remaining: 2, max: 2 },
        { level: 1, remaining: 2, max: 2 },
      ],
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
        {
          id: "longbow",
          name: "Arco longo",
          kind: "ranged",
          damage: "1d8",
          damageType: "piercing",
          critRange: 20,
          critMultiplier: 3,
          rangeIncrement: 100,
          reachFeet: 5,
          attackBonus: 0,
          damageBonus: 0,
        },
      ],
    });
    const defender = makeCombatant({
      id: "m-1",
      name: "Alvo",
      team: "monsters",
      position: { x: 5, y: 5 },
      abilities: { str: 10, dex: 14, con: 12, int: 10, wis: 10, cha: 10 },
      hp: 30,
      bab: 1,
      armorBonus: 4, // CA normal em pé = 16, CA toque em pé = 12
      conditions: ["prone"],
      attacks: [
        {
          id: "club",
          name: "Clava",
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

    const base = startCombat({ seed: 9, party: [hero], monsters: [defender], map: openMap });
    for (const c of base.combatants) c.flatFooted = false;
    base.initiative = [
      { id: "pc-1", total: 20, dex: 14 },
      { id: "m-1", total: 1, dex: 14 },
    ];
    base.turnIndex = 0;

    const targetUnit = base.combatants.find((c) => c.id === "m-1")!;
    expect(publicAc(targetUnit, base, "melee")).toBe(12); // 16 - 4
    expect(publicAc(targetUnit, base, "ranged")).toBe(20); // 16 + 4

    // Melee normal contra alvo caído -> CA 12
    const meleeRes = applyAction(structuredClone(base), {
      type: "attack",
      actorId: "pc-1",
      targetId: "m-1",
      attackId: "longsword",
    });
    expect(meleeRes.log.find((e) => e.type === "hit" || e.type === "miss")!.dc).toBe(12);

    // Melee touch (Toque Chocante) contra alvo caído -> CA toque 12 - 4 = 8
    const meleeTouchRes = applyAction(structuredClone(base), {
      type: "cast",
      actorId: "pc-1",
      targetId: "m-1",
      spellId: "shocking-grasp",
    });
    expect(
      meleeTouchRes.log.find((e) => e.actorId === "pc-1" && (e.type === "hit" || e.type === "miss"))!.dc,
    ).toBe(8);

    // À distância (a 2 quadrados para evitar AoO)
    const rangedBase = structuredClone(base);
    rangedBase.combatants.find((c) => c.id === "m-1")!.position = { x: 7, y: 5 };

    // Ranged normal contra alvo caído -> CA 16 + 4 = 20
    const rangedRes = applyAction(structuredClone(rangedBase), {
      type: "attack",
      actorId: "pc-1",
      targetId: "m-1",
      attackId: "longbow",
    });
    expect(
      rangedRes.log.find((e) => e.actorId === "pc-1" && (e.type === "hit" || e.type === "miss"))!.dc,
    ).toBe(20);

    // Ranged touch (Raio de Gelo) contra alvo caído -> CA toque 12 + 4 = 16
    const rangedTouchRes = applyAction(structuredClone(rangedBase), {
      type: "cast",
      actorId: "pc-1",
      targetId: "m-1",
      spellId: "ray-of-frost",
    });
    expect(
      rangedTouchRes.log.find((e) => e.actorId === "pc-1" && (e.type === "hit" || e.type === "miss"))!.dc,
    ).toBe(16);

    // Conjurador caído: Raio de Gelo (ranged-touch) não sofre -4, Toque Chocante (melee touch) sofre -4
    const proneCasterRanged = structuredClone(rangedBase);
    proneCasterRanged.combatants.find((c) => c.id === "pc-1")!.conditions.push("prone");
    const castRay = applyAction(proneCasterRanged, {
      type: "cast",
      actorId: "pc-1",
      targetId: "m-1",
      spellId: "ray-of-frost",
    });
    const rayLog = castRay.log.find((e) => e.actorId === "pc-1" && (e.type === "hit" || e.type === "miss"))!;
    expect(rayLog.bonus).toBe(4); // BAB 2 + Dex 2
    expect(rayLog.modifiers?.some((m) => m.label === "caído")).toBe(false);

    const proneCasterMelee = structuredClone(base);
    proneCasterMelee.combatants.find((c) => c.id === "pc-1")!.conditions.push("prone");
    const castTouch = applyAction(proneCasterMelee, {
      type: "cast",
      actorId: "pc-1",
      targetId: "m-1",
      spellId: "shocking-grasp",
    });
    const touchLog = castTouch.log.find((e) => e.actorId === "pc-1" && (e.type === "hit" || e.type === "miss"))!;
    expect(touchLog.bonus).toBe(0); // BAB 2 + Str 2 - 4 caído
    expect(touchLog.modifiers).toContainEqual({ label: "caído", value: -4 });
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

describe("swap-weapon and use-item", () => {
  function armed(seed = 4) {
    const state = duel(seed);
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    fighter.shieldBonus = 2;
    fighter.wornShieldBonus = 2;
    fighter.spellShieldBonus = 0;
    fighter.weaponItemId = "longsword";
    fighter.weaponTwoHanded = false;
    fighter.spareWeapons = [
      {
        itemId: "plus1-longsword",
        twoHanded: false,
        attack: { ...fighter.attacks[0]!, id: "plus1-longsword", name: "Espada longa +1", attackBonus: 1 },
      },
      {
        itemId: "greatsword",
        twoHanded: true,
        attack: { ...fighter.attacks[0]!, id: "greatsword", name: "Espada larga", damage: "2d6" },
      },
    ];
    fighter.consumables = ["potion-cure-light"];
    fighter.usedItems = [];
    fighter.hp = 6;
    state.initiative = [
      { id: "pc-1", total: 20, dex: 12 },
      { id: "m-1", total: 1, dex: 13 },
    ];
    state.turnIndex = 0;
    return state;
  }

  test("swaps by item id and spends the move action", () => {
    const state = armed();
    const next = applyAction(state, { type: "swap-weapon", actorId: "pc-1", itemId: "plus1-longsword", drop: true });
    const fighter = next.combatants.find((c) => c.id === "pc-1")!;
    expect(fighter.attacks[0]?.id).toBe("plus1-longsword");
    expect(fighter.droppedWeapons?.some((weapon) => weapon.itemId === "longsword")).toBe(true);
    expect(fighter.usedMove).toBe(true);
    expect(fighter.shieldBonus).toBe(2);
  });

  test("drops the shield with a two-handed weapon and restores it later", () => {
    const swapped = applyAction(armed(), { type: "swap-weapon", actorId: "pc-1", itemId: "greatsword", drop: true });
    const fighter = swapped.combatants.find((c) => c.id === "pc-1")!;
    expect(fighter.shieldBonus).toBe(0);
    fighter.usedMove = false;
    fighter.movedFeet = 0;
    fighter.movedThisTurn = false;
    fighter.swapSpentMove = false;
    fighter.spellShieldBonus = 4;
    const back = applyAction(swapped, { type: "swap-weapon", actorId: "pc-1", itemId: "longsword", drop: true });
    const restored = back.combatants.find((c) => c.id === "pc-1")!;
    expect(restored.shieldBonus).toBe(4);
  });

  test("finishes a potion after the opportunity attack is declined", () => {
    const state = armed(8);
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    fighter.position = { x: 5, y: 5 };
    goblin.position = { x: 6, y: 5 };
    fighter.flatFooted = false;
    goblin.flatFooted = false;
    goblin.attacks[0]!.attackBonus = -40;
    const next = applyAction(state, {
      type: "use-item",
      actorId: "pc-1",
      itemId: "potion-cure-light",
      targetId: "pc-1",
    });
    expect(next.log.some((event) => event.type === "aoo" || event.message.includes("oportunidade"))).toBe(true);
    const healed = next.combatants.find((c) => c.id === "pc-1")!;
    expect(healed.hp).toBeGreaterThan(6);
    expect(healed.consumables).toEqual([]);
    expect(healed.usedItems).toEqual(["potion-cure-light"]);
    expect(healed.usedStandard).toBe(true);
  });
});

describe("weapon swap by the book", () => {
  const dagger = {
    itemId: "dagger",
    twoHanded: false,
    ready: true,
    attack: {
      id: "dagger",
      name: "Adaga",
      kind: "melee" as const,
      damage: "1d4",
      damageType: "piercing" as const,
      critRange: 19,
      critMultiplier: 2,
      rangeIncrement: 0,
      reachFeet: 5,
      attackBonus: 4,
      damageBonus: 0,
      light: true,
      finesse: true,
    },
  };

  function archer(seed = 4, bab = 1) {
    const state = duel(seed);
    const hero = state.combatants.find((c) => c.id === "pc-1")!;
    hero.bab = bab;
    hero.weaponItemId = "longbow";
    hero.weaponTwoHanded = true;
    hero.attacks = [
      {
        ...hero.attacks[0]!,
        id: "longbow",
        name: "Arco longo",
        kind: "ranged",
        rangeIncrement: 100,
      },
    ];
    hero.spareWeapons = [dagger];
    state.initiative = [
      { id: "pc-1", total: 20, dex: 12 },
      { id: "m-1", total: 1, dex: 13 },
    ];
    state.turnIndex = 0;
    hero.flatFooted = false;
    state.combatants.find((c) => c.id === "m-1")!.flatFooted = false;
    return state;
  }

  test("with BAB +1 the archer walks, drops the bow, draws the dagger and attacks", () => {
    const state = archer();
    state.combatants.find((c) => c.id === "m-1")!.position = { x: 4, y: 5 };
    const step = getLegalActions(state, "pc-1").find(
      (action) => action.type === "move" && action.destination?.x === 3 && action.destination.y === 5,
    );
    expect(step).toBeTruthy();
    const walked = applyAction(state, step!);
    const swapped = applyAction(walked, { type: "swap-weapon", actorId: "pc-1", itemId: "dagger", drop: true });
    const hero = swapped.combatants.find((c) => c.id === "pc-1")!;
    expect(hero.weaponItemId).toBe("dagger");
    expect(hero.droppedWeapons?.[0]?.itemId).toBe("longbow");
    expect(hero.drewWeapon).toBe(true);
    expect(getLegalActions(swapped, "pc-1").some((action) => action.type === "attack")).toBe(true);
    expect(getLegalActions(swapped, "pc-1").some((action) => action.type === "full-attack")).toBe(false);
  });

  test("sheathing the bow spends the turn and provokes, even if the reaction is declined", () => {
    const state = archer(8);
    const hero = state.combatants.find((c) => c.id === "pc-1")!;
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    hero.position = { x: 5, y: 5 };
    goblin.position = { x: 6, y: 5 };
    goblin.attacks[0]!.attackBonus = -40;
    const next = applyAction(state, { type: "swap-weapon", actorId: "pc-1", itemId: "dagger", drop: false });
    expect(next.log.some((event) => event.type === "aoo" || event.message.includes("oportunidade"))).toBe(true);
    const after = next.combatants.find((c) => c.id === "pc-1")!;
    expect(after.weaponItemId).toBe("dagger");
    expect(after.spareWeapons?.some((weapon) => weapon.itemId === "longbow")).toBe(true);
    expect(after.usedMove).toBe(true);
    expect(after.usedStandard).toBe(true);
    expect(getLegalActions(next, "pc-1").some((action) => action.type === "attack")).toBe(false);

    const prompted = archer(8);
    const reactor = prompted.combatants.find((c) => c.id === "pc-1")!;
    const mover = prompted.combatants.find((c) => c.id === "m-1")!;
    reactor.position = { x: 5, y: 5 };
    reactor.attacks[0] = { ...dagger.attack, kind: "melee" };
    mover.position = { x: 6, y: 5 };
    mover.weaponItemId = "morningstar";
    mover.spareWeapons = [{ ...dagger, ready: true }];
    prompted.initiative = [
      { id: "m-1", total: 20, dex: 13 },
      { id: "pc-1", total: 1, dex: 12 },
    ];
    prompted.turnIndex = 0;
    const paused = applyAction(
      prompted,
      { type: "swap-weapon", actorId: "m-1", itemId: "dagger", drop: false },
      { aooMode: "prompt" },
    );
    expect(paused.pendingAoo?.reactorId).toBe("pc-1");
    const declined = applyAction(paused, { type: "decline-aoo", actorId: "pc-1" }, { aooMode: "prompt" });
    expect(declined.combatants.find((c) => c.id === "m-1")!.weaponItemId).toBe("dagger");
  });

  test("BAB 0 cannot draw for free after walking", () => {
    const state = archer(4, 0);
    const step = getLegalActions(state, "pc-1").find(
      (action) => action.type === "move" && action.destination?.x === 3 && action.destination.y === 5,
    );
    const walked = applyAction(state, step!);
    const swapped = applyAction(walked, { type: "swap-weapon", actorId: "pc-1", itemId: "dagger", drop: true });
    const hero = swapped.combatants.find((c) => c.id === "pc-1")!;
    expect(hero.weaponItemId).toBe("dagger");
    expect(hero.usedStandard).toBe(true);
    expect(getLegalActions(swapped, "pc-1").some((action) => action.type === "attack")).toBe(false);
  });

  test("Quick Draw draws for free and a backpack weapon provokes", () => {
    const fast = archer();
    fast.combatants[0]!.feats = ["quick-draw"];
    fast.combatants.find((c) => c.id === "m-1")!.position = { x: 3, y: 5 };
    const drawn = applyAction(fast, { type: "swap-weapon", actorId: "pc-1", itemId: "dagger", drop: true });
    expect(remainingMoveFeet(drawn.combatants[0]!)).toBeGreaterThan(0);
    expect(getLegalActions(drawn, "pc-1").some((action) => action.type === "attack")).toBe(true);

    const packed = archer(8);
    const hero = packed.combatants.find((c) => c.id === "pc-1")!;
    const goblin = packed.combatants.find((c) => c.id === "m-1")!;
    hero.spareWeapons = [{ ...dagger, ready: false }];
    hero.position = { x: 5, y: 5 };
    goblin.position = { x: 6, y: 5 };
    goblin.attacks[0]!.attackBonus = -40;
    const next = applyAction(packed, { type: "swap-weapon", actorId: "pc-1", itemId: "dagger", drop: true });
    expect(next.log.some((event) => event.type === "aoo" || event.message.includes("oportunidade"))).toBe(true);
    expect(next.combatants.find((c) => c.id === "pc-1")!.weaponItemId).toBe("dagger");
  });

  test("a 5-foot step stays legal after drawing, and drawing after a 5-foot step still leaves the standard action", () => {
    const drawn = applyAction(archer(), { type: "swap-weapon", actorId: "pc-1", itemId: "dagger", drop: true });
    expect(getLegalActions(drawn, "pc-1").some((action) => action.type === "five-foot-step")).toBe(true);
    const hero = drawn.combatants.find((c) => c.id === "pc-1")!;
    hero.usedStandard = false;
    const picked = applyAction(drawn, { type: "swap-weapon", actorId: "pc-1", itemId: "longbow", drop: true });
    expect(picked.combatants.find((c) => c.id === "pc-1")!.weaponItemId).toBe("longbow");

    // Reverse order (D&D 3.5 RAW): 5-foot step does not spend the move action, so drawing a weapon still preserves standard action
    const start = archer();
    start.combatants.find((c) => c.id === "m-1")!.position = { x: 4, y: 5 };
    const step = getLegalActions(start, "pc-1").find(
      (action) => action.type === "five-foot-step" && action.destination?.x === 3 && action.destination.y === 5,
    );
    expect(step).toBeTruthy();
    const afterStep = applyAction(start, step!);
    const afterSwap = applyAction(afterStep, {
      type: "swap-weapon",
      actorId: "pc-1",
      itemId: "dagger",
      drop: true,
    });
    const steppedHero = afterSwap.combatants.find((c) => c.id === "pc-1")!;
    expect(steppedHero.weaponItemId).toBe("dagger");
    expect(steppedHero.usedStandard).toBe(false);
    expect(getLegalActions(afterSwap, "pc-1").some((action) => action.type === "attack")).toBe(true);
  });

  test("with the dagger in hand the archer threatens and flanks again", () => {
    const state = archer();
    const hero = state.combatants.find((c) => c.id === "pc-1")!;
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    hero.position = { x: 5, y: 5 };
    goblin.position = { x: 6, y: 5 };
    const ally = makeCombatant({
      id: "pc-2",
      name: "Aliado",
      team: "party",
      position: { x: 7, y: 5 },
      abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
      hp: 12,
      bab: 1,
      attacks: [{ ...hero.attacks[0]!, id: "longsword", name: "Espada longa", kind: "melee", rangeIncrement: 0 }],
    });
    state.combatants.push(ally);
    expect(hero.attacks[0]?.kind).toBe("ranged");
    const swapped = applyAction(state, { type: "swap-weapon", actorId: "pc-1", itemId: "dagger", drop: true });
    const armedHero = swapped.combatants.find((c) => c.id === "pc-1")!;
    expect(armedHero.attacks[0]?.kind).toBe("melee");
    expect(wouldFlank(swapped, armedHero, armedHero.position, swapped.combatants.find((c) => c.id === "m-1")!)).toBe(
      true,
    );
  });
});

describe("full attack and higher slots", () => {
  test("BAB 11 makes three melee attacks and a ranger can full-attack at range", () => {
    const state = duel(3);
    state.turnIndex = state.initiative.findIndex((entry) => entry.id === "pc-1");
    const fighter = state.combatants.find((c) => c.id === "pc-1")!;
    const goblin = state.combatants.find((c) => c.id === "m-1")!;
    fighter.bab = 11;
    fighter.attacks[0]!.attackBonus = 20;
    goblin.hp = 40;
    goblin.maxHp = 40;
    goblin.position = { x: 3, y: 5 };
    expect(getLegalActions(state, "pc-1").some((action) => action.type === "full-attack")).toBe(true);
    const next = applyAction(state, {
      type: "full-attack",
      actorId: "pc-1",
      targetId: "m-1",
      attackId: "longsword",
    });
    expect(next.log.filter((event) => event.type === "hit" || event.type === "miss").length).toBe(3);

    const ranged = duel(5);
    ranged.turnIndex = ranged.initiative.findIndex((entry) => entry.id === "pc-1");
    const archer = ranged.combatants.find((c) => c.id === "pc-1")!;
    archer.bab = 6;
    archer.attacks[0] = {
      ...archer.attacks[0]!,
      id: "longbow",
      name: "Arco longo",
      kind: "ranged",
      rangeIncrement: 100,
      reachFeet: 5,
    };
    expect(getLegalActions(ranged, "pc-1").some((action) => action.type === "full-attack")).toBe(true);
  });

  test("a spontaneous caster can spend a higher slot on a lower spell", () => {
    const state = duel(2);
    state.turnIndex = state.initiative.findIndex((entry) => entry.id === "pc-1");
    const wiz = state.combatants.find((c) => c.id === "pc-1")!;
    wiz.spellcasting = "spontaneous";
    wiz.casterLevel = 5;
    wiz.spells = [{ id: "magic-missile", remaining: 1 }];
    wiz.spellSlots = [
      { level: 1, remaining: 0, max: 1 },
      { level: 2, remaining: 1, max: 1 },
    ];
    wiz.spellAbility = "cha";
    const next = applyAction(state, {
      type: "cast",
      actorId: "pc-1",
      spellId: "magic-missile",
      targetId: "m-1",
    });
    const done = next.combatants.find((c) => c.id === "pc-1")!;
    expect(done.spellSlots.find((slot) => slot.level === 2)?.remaining).toBe(0);
  });

  test("an unconfirmed critical threat logs crit-fail with confirmation roll and deals normal damage", () => {
    let foundFail = false;
    let foundConfirm = false;
    for (let seed = 1; seed < 400 && (!foundFail || !foundConfirm); seed++) {
      const state = duel(seed);
      state.turnIndex = state.initiative.findIndex((entry) => entry.id === "pc-1");
      const hero = state.combatants.find((c) => c.id === "pc-1")!;
      const goblin = state.combatants.find((c) => c.id === "m-1")!;
      hero.position = { x: 4, y: 5 };
      goblin.position = { x: 5, y: 5 };
      goblin.armorBonus = 10; // CA alta para forçar ameaça (20 natural) com falhas de confirmação
      goblin.hp = 60;
      goblin.maxHp = 60;
      const next = applyAction(state, {
        type: "attack",
        actorId: "pc-1",
        targetId: "m-1",
        attackId: "longsword",
      });
      const hit = next.log.find((e) => e.type === "hit" && e.actorId === "pc-1");
      if (!hit || hit.dice?.[0]?.value !== 20) continue;
      const critFail = next.log.find((e) => e.type === "crit-fail" && e.actorId === "pc-1");
      const critPass = next.log.find((e) => e.type === "crit" && e.actorId === "pc-1");
      const dmg = next.log.find((e) => e.type === "damage" && e.actorId === "pc-1");
      if (critFail && !foundFail) {
        foundFail = true;
        expect(critPass).toBeUndefined();
        expect(critFail.dice).toHaveLength(1);
        expect(critFail.dc).toBe(hit.dc);
        expect(critFail.bonus).toBe(hit.bonus);
        expect(critFail.message).toContain("Crítico não confirmado:");
        expect(critFail.message).toContain("→ acerto normal.");
        expect(dmg?.dice).toHaveLength(1); // dano normal, não multiplicado
      }
      if (critPass && !foundConfirm) {
        foundConfirm = true;
        expect(critFail).toBeUndefined();
        expect(critPass.message).toContain("Crítico confirmado (×2):");
        expect(dmg?.dice).toHaveLength(2);
      }
    }
    expect(foundFail).toBe(true);
    expect(foundConfirm).toBe(true);
  });

  test("a natural 1 on a critical confirmation roll fails even when total meets target AC", () => {
    let checkedNat1 = false;
    for (let seed = 1; seed < 500 && !checkedNat1; seed++) {
      const state = duel(seed);
      state.turnIndex = state.initiative.findIndex((entry) => entry.id === "pc-1");
      const hero = state.combatants.find((c) => c.id === "pc-1")!;
      const goblin = state.combatants.find((c) => c.id === "m-1")!;
      hero.position = { x: 4, y: 5 };
      hero.bab = 20;
      goblin.position = { x: 5, y: 5 };
      goblin.armorBonus = 0;
      goblin.naturalArmor = 0;
      goblin.hp = 80;
      goblin.maxHp = 80;
      const next = applyAction(state, {
        type: "attack",
        actorId: "pc-1",
        targetId: "m-1",
        attackId: "longsword",
      });
      const critFail = next.log.find((e) => e.type === "crit-fail" && e.actorId === "pc-1");
      if (!critFail) continue;
      checkedNat1 = true;
      expect(critFail.dice?.[0]?.value).toBe(1);
      expect(critFail.natural).toBe(1);
      expect(critFail.total!).toBeGreaterThanOrEqual(critFail.dc!);
      expect(critFail.message).toContain("(1 natural)");
      expect(next.log.find((e) => e.type === "damage")?.dice).toHaveLength(1);
    }
    expect(checkedNat1).toBe(true);
  });
});
