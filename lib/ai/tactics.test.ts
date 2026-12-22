import { expect, test } from "vitest";
import { applyAction, canChargeFrom, currentActor, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { chooseMonsterAction, stepMonsterAction } from "./tactics";
import type { ArenaMap, AttackProfile } from "@/lib/rules/types";

const club: AttackProfile = {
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
};

function monsterTurn(monsterAt: { x: number; y: number }, pcAt: { x: number; y: number }) {
  const fighter = makeCombatant({
    id: "pc-1",
    name: "Thorin",
    team: "party",
    position: pcAt,
    abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
    hp: 12,
    bab: 1,
    attacks: [club],
  });
  const goblin = makeCombatant({
    id: "m-1",
    name: "Goblin",
    team: "monsters",
    kind: "monster",
    position: monsterAt,
    abilities: { str: 11, dex: 13, con: 12, int: 10, wis: 9, cha: 6 },
    hp: 5,
    bab: 1,
    armorBonus: 2,
    size: "small",
    intelligence: 10,
    speed: 30,
    attacks: [club],
  });
  const state = startCombat({
    seed: 3,
    party: [fighter],
    monsters: [goblin],
    map: openMap,
  });
  state.combatants.find((c) => c.id === "pc-1")!.flatFooted = false;
  state.combatants.find((c) => c.id === "m-1")!.flatFooted = false;
  state.initiative = [
    { id: "m-1", total: 20, dex: 13 },
    { id: "pc-1", total: 1, dex: 12 },
  ];
  state.turnIndex = 0;
  return state;
}

const openMap: ArenaMap = { width: 12, height: 12, walls: [] };

test("monster charge that drops the last PC ends combat instead of skipping the turn", () => {
  const fighter = makeCombatant({
    id: "pc-1",
    name: "Thorin",
    team: "party",
    position: { x: 5, y: 5 },
    abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
    hp: 1,
    bab: 1,
    armorBonus: 0,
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
        damage: "1d8",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 20,
        damageBonus: 4,
      },
    ],
  });
  const state = startCombat({
    seed: 3,
    party: [fighter],
    monsters: [goblin],
    map: openMap,
  });
  state.combatants.find((c) => c.id === "pc-1")!.flatFooted = false;
  state.combatants.find((c) => c.id === "m-1")!.flatFooted = false;
  state.initiative = [
    { id: "m-1", total: 20, dex: 13 },
    { id: "pc-1", total: 1, dex: 12 },
  ];
  state.turnIndex = 0;
  expect(currentActor(state).id).toBe("m-1");
  const next = stepMonsterAction(state, { aooMode: "prompt" });
  expect(next.status).toBe("party_lost");
  expect(next.combatants.find((c) => c.id === "m-1")!.position).not.toEqual({ x: 8, y: 5 });
  expect(next.combatants.find((c) => c.id === "pc-1")!.hp).toBeLessThan(1);
});

test("a prone monster stands up before attacking", () => {
  const state = monsterTurn({ x: 6, y: 5 }, { x: 5, y: 5 });
  state.combatants.find((c) => c.id === "m-1")!.conditions.push("prone");
  expect(chooseMonsterAction(state).type).toBe("stand-up");
});

test("after attacking, a monster ends the turn instead of walking away", () => {
  const state = monsterTurn({ x: 6, y: 5 }, { x: 5, y: 5 });
  const afterAttack = applyAction(
    state,
    { type: "attack", actorId: "m-1", targetId: "pc-1", attackId: "club" },
    { aooMode: "prompt" },
  );
  expect(chooseMonsterAction(afterAttack).type).toBe("end-turn");
});

test("a monster prefers a five-foot step when that step reaches the target", () => {
  const state = monsterTurn({ x: 5, y: 5 }, { x: 7, y: 5 });
  state.combatants.find((c) => c.id === "m-1")!.intelligence = 2;
  const action = chooseMonsterAction(state);
  expect(action.type).toBe("five-foot-step");
  expect(action.destination).toBeTruthy();
  const dest = action.destination!;
  expect(Math.max(Math.abs(dest.x - 7), Math.abs(dest.y - 5))).toBe(1);
});

test("a mindless monster takes the short path and a cunning one seeks the flank", () => {
  function battle(intelligence: number) {
    const state = monsterTurn({ x: 8, y: 5 }, { x: 5, y: 5 });
    const actor = state.combatants.find((c) => c.id === "m-1")!;
    actor.intelligence = intelligence;
    actor.abilities.int = intelligence;
    state.map.walls = ["7,5"];
    const ally = makeCombatant({
      id: "m-2",
      name: "Aliado",
      team: "monsters",
      kind: "monster",
      position: { x: 6, y: 5 },
      abilities: actor.abilities,
      hp: 5,
      bab: 1,
      intelligence,
      attacks: actor.attacks,
    });
    ally.flatFooted = false;
    state.combatants.push(ally);
    state.initiative.push({ id: "m-2", total: 0, dex: 10 });
    return state;
  }

  const brute = chooseMonsterAction(battle(0));
  expect(brute.type).toBe("move");
  expect(brute.destination).not.toEqual({ x: 4, y: 5 });
  expect(
    Math.max(Math.abs(brute.destination!.x - 5), Math.abs(brute.destination!.y - 5)),
  ).toBe(1);

  const ghoul = chooseMonsterAction(battle(13));
  expect(ghoul.destination).toEqual({ x: 4, y: 5 });
});

test("only a creature smart enough to plan uses a step to line up a charge", () => {
  function battle(intelligence: number) {
    const state = monsterTurn({ x: 5, y: 5 }, { x: 9, y: 5 });
    const actor = state.combatants.find((c) => c.id === "m-1")!;
    actor.intelligence = intelligence;
    actor.abilities.int = intelligence;
    state.map.walls = ["7,5"];
    return { state, actor, enemy: state.combatants.find((c) => c.id === "pc-1")! };
  }

  const zombie = battle(0);
  const direct = chooseMonsterAction(zombie.state);
  expect(direct.type).toBe("move");
  expect(
    Math.max(Math.abs(direct.destination!.x - 9), Math.abs(direct.destination!.y - 5)),
  ).toBe(1);

  const trog = battle(6);
  const setup = chooseMonsterAction(trog.state);
  expect(setup.type).toBe("five-foot-step");
  expect(canChargeFrom(trog.state, trog.actor, setup.destination!, trog.enemy)).toBe(true);
});

test("when closing in, a monster moves into a square that can attack", () => {
  const state = monsterTurn({ x: 4, y: 5 }, { x: 8, y: 5 });
  state.map.walls = ["6,4", "6,5", "6,6", "7,5"];
  const action = chooseMonsterAction(state);
  expect(action.type).toBe("move");
  expect(action.destination).toBeTruthy();
  const dest = action.destination!;
  expect(Math.max(Math.abs(dest.x - 8), Math.abs(dest.y - 5))).toBe(1);
});
