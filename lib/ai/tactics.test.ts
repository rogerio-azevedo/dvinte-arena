import { expect, test } from "vitest";
import { currentActor, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { stepMonsterAction } from "./tactics";
import type { ArenaMap } from "@/lib/rules/types";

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
