import { describe, expect, test } from "vitest";
import { buildEncounter, partyStartPositions } from "./encounter";
import { getMonster } from "@/lib/data/srd";
import { chooseMonsterAction, playMonsterTurns } from "./tactics";
import { combatantFromBuild } from "@/lib/game/build-character";
import { applyAction, currentActor, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant, numberedMonsterNames } from "@/lib/rules/combat/factory";
import { pathCostFeet } from "@/lib/rules/grid";
import type { CharacterBuild } from "@/lib/rules/types";

const fighter: CharacterBuild = {
  id: "pc-a",
  name: "Aela",
  raceId: "human",
  classId: "fighter",
  level: 1,
  alignment: "NB",
  baseScores: { str: 15, dex: 14, con: 13, int: 10, wis: 12, cha: 8 },
  skillRanks: {},
  feats: ["toughness"],
  weaponId: "longsword",
  armorId: "chainmail",
  shieldId: "heavy-steel",
  spells: [],
  xp: 0,
};

describe("buildEncounter", () => {
  test("stage 1 for a level 1 party stays within the party budget", () => {
    const encounter = buildEncounter({ partyLevels: [1, 1, 1], stage: 1, seed: 1 });
    const power = encounter.monsterIds.reduce((sum, id) => sum + getMonster(id).cr, 0);
    expect(power).toBeGreaterThan(0);
    expect(encounter.el).toBeGreaterThan(0);
    expect(encounter.el).toBeLessThanOrEqual(2);
  });

  test("later stages raise the EL", () => {
    const first = buildEncounter({ partyLevels: [1], stage: 1, seed: 1 });
    const later = buildEncounter({ partyLevels: [1], stage: 5, seed: 1 });
    expect(later.el).toBeGreaterThan(first.el);
  });

  test("monsters carry the monster id as miniature id", () => {
    const encounter = buildEncounter({ partyLevels: [1, 1, 1], stage: 1, seed: 1 });
    encounter.monsters.forEach((monster, index) => {
      expect(monster.miniId).toBe(encounter.monsterIds[index]);
    });
  });

  test("picks a stable background scenario from the seed", () => {
    const first = buildEncounter({ partyLevels: [1], stage: 1, seed: 1 });
    const again = buildEncounter({ partyLevels: [1], stage: 1, seed: 1 });
    const other = buildEncounter({ partyLevels: [1], stage: 1, seed: 2 });
    expect(first.map.background).toMatch(/^\/maps\/.+\.jpg$/);
    expect(again.map.background).toBe(first.map.background);
    expect(other.map.background).not.toBe(first.map.background);
  });

  test("six heroes get unique start squares inside the map and off walls", () => {
    const spots = partyStartPositions(6);
    const keys = spots.map((spot) => `${spot.x},${spot.y}`);
    expect(new Set(keys).size).toBe(6);
    for (const spot of spots) {
      expect(spot.x).toBeGreaterThanOrEqual(0);
      expect(spot.y).toBeGreaterThanOrEqual(0);
      expect(spot.x).toBeLessThan(16);
      expect(spot.y).toBeLessThan(12);
      expect(["7,5", "7,6", "8,5", "8,6"]).not.toContain(`${spot.x},${spot.y}`);
    }
    expect(spots[5]).toEqual({ x: 2, y: 2 });
  });

  test("only appends numeric suffixes when multiple monsters share the same name", () => {
    expect(
      numberedMonsterNames([
        "Orc guerreiro de 1º nível",
        "Stirge",
        "Hobgoblin guerreiro de 1º nível",
      ]),
    ).toEqual(["Orc guerreiro de 1º nível", "Stirge", "Hobgoblin guerreiro de 1º nível"]);

    expect(numberedMonsterNames(["Lobo", "Lobo", "Goblin"])).toEqual([
      "Lobo 1",
      "Lobo 2",
      "Goblin",
    ]);

    const encounter = buildEncounter({ partyLevels: [1, 1], stage: 1, seed: 7 });
    const counts = new Map<string, number>();
    for (const id of encounter.monsterIds) {
      const baseName = getMonster(id).name;
      counts.set(baseName, (counts.get(baseName) ?? 0) + 1);
    }
    encounter.monsters.forEach((monster, index) => {
      const baseName = getMonster(encounter.monsterIds[index]!).name;
      if ((counts.get(baseName) ?? 0) === 1) {
        expect(monster.name).toBe(baseName);
      } else {
        expect(monster.name).toMatch(new RegExp(`^${baseName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\d+$`));
      }
    });
  });
});

describe("monster tactics", () => {
  test("chooses a legal action on the monster turn", () => {
    const encounter = buildEncounter({ partyLevels: [1], stage: 1, seed: 9 });
    const pc = combatantFromBuild(fighter, partyStartPositions(1)[0]);
    let state = startCombat({
      seed: 9,
      party: [pc],
      monsters: encounter.monsters,
      map: encounter.map,
    });
    if (currentActor(state).team === "party") {
      state = applyAction(state, { type: "end-turn", actorId: currentActor(state).id });
    }
    if (currentActor(state).team === "monsters") {
      const action = chooseMonsterAction(state);
      expect(action.actorId).toBe(currentActor(state).id);
    }
  });

  test("playMonsterTurns yields back to the party or ends combat", () => {
    const encounter = buildEncounter({ partyLevels: [1], stage: 1, seed: 4 });
    const pc = combatantFromBuild(fighter, partyStartPositions(1)[0]);
    let state = startCombat({
      seed: 4,
      party: [pc],
      monsters: encounter.monsters,
      map: encounter.map,
    });
    if (currentActor(state).team === "party") {
      state = applyAction(state, { type: "end-turn", actorId: currentActor(state).id });
    }
    state = playMonsterTurns(state);
    expect(
      state.status !== "active" || currentActor(state).team === "party",
    ).toBe(true);
  });

  test("charge is never offered below 10 feet and ending a turn does not throw", () => {
    const encounter = buildEncounter({ partyLevels: [1], stage: 1, seed: 11 });
    const pc = combatantFromBuild(fighter, { x: 5, y: 5 });
    const state = startCombat({
      seed: 11,
      party: [pc],
      monsters: encounter.monsters,
      map: encounter.map,
    });
    const monster = state.combatants.find((c) => c.team === "monsters")!;
    monster.position = { x: 7, y: 5 };
    state.combatants.find((c) => c.id === "pc-a")!.position = { x: 5, y: 5 };
    state.initiative = [
      { id: monster.id, total: 20, dex: 12 },
      ...state.initiative.filter((entry) => entry.id !== monster.id),
    ];
    state.turnIndex = 0;
    const charges = getLegalActions(state, monster.id).filter((a) => a.type === "charge");
    expect(charges.every((a) => a.path && pathCostFeet(a.path) >= 10)).toBe(true);
    expect(() => playMonsterTurns(state)).not.toThrow();
  });

  test("a healthy monster advances with a normal move, not a withdraw", () => {
    const melee = {
      id: "club",
      name: "Clava",
      kind: "melee" as const,
      damage: "1d6",
      damageType: "bludgeoning" as const,
      critRange: 20,
      critMultiplier: 2,
      rangeIncrement: 0,
      reachFeet: 5,
      attackBonus: 0,
      damageBonus: 0,
    };
    const bow = {
      ...melee,
      id: "shortbow",
      name: "Arco curto",
      kind: "ranged" as const,
      damageType: "piercing" as const,
      rangeIncrement: 1,
    };
    const pc = makeCombatant({
      id: "pc-a",
      name: "Aela",
      team: "party",
      position: { x: 1, y: 5 },
      abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
      hp: 12,
      bab: 1,
      attacks: [melee],
    });
    const monster = makeCombatant({
      id: "m-1",
      name: "Orc",
      team: "monsters",
      kind: "monster",
      position: { x: 13, y: 5 },
      abilities: { str: 15, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
      hp: 12,
      bab: 1,
      intelligence: 10,
      speed: 30,
      attacks: [bow],
    });
    const state = startCombat({
      seed: 2,
      party: [pc],
      monsters: [monster],
      map: { width: 16, height: 12, walls: [] },
    });
    state.initiative = [
      { id: monster.id, total: 20, dex: 12 },
      { id: pc.id, total: 1, dex: 12 },
    ];
    state.turnIndex = 0;
    const legal = getLegalActions(state, monster.id);
    expect(legal.some((a) => a.type === "charge")).toBe(false);
    expect(legal.some((a) => a.type === "withdraw")).toBe(true);
    const action = chooseMonsterAction(state);
    expect(action.type).toBe("move");
    expect(action.path).toBeDefined();
    expect(pathCostFeet(action.path!)).toBeLessThanOrEqual(monster.speed);
  });
});
