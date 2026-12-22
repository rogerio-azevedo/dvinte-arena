import { describe, expect, test } from "vitest";
import { buildEncounter, encounterBudget } from "./encounter";
import { crPower, getMonster } from "@/lib/data/srd";

function encounterPower(monsterIds: string[]): number {
  return monsterIds.reduce((sum, id) => sum + crPower(getMonster(id).cr), 0);
}

describe("catalog encounters", () => {
  test("a high-level party faces monsters above CR 4", () => {
    const encounter = buildEncounter({ partyLevels: [8, 8, 8], stage: 6, seed: 3 });
    expect(encounter.el).toBeGreaterThan(5);
    const crs = encounter.monsterIds.map((id) => getMonster(id).cr);
    expect(Math.max(...crs)).toBeGreaterThan(4);
  });

  test("later stages can draw from the wider SRD roster", () => {
    const ids = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const encounter = buildEncounter({ partyLevels: [5, 5, 5], stage: 4, seed });
      encounter.monsterIds.forEach((id) => ids.add(id));
    }
    expect(ids.size).toBeGreaterThan(4);
    expect([...ids].some((id) => !["goblin", "orc", "wolf", "owlbear", "ogre", "bugbear"].includes(id))).toBe(
      true,
    );
  });

  test("the board never spawns more monsters than it can place", () => {
    const encounter = buildEncounter({ partyLevels: [10, 10, 10], stage: 8, seed: 9 });
    expect(encounter.monsters.length).toBeGreaterThan(0);
    expect(encounter.monsters.length).toBeLessThanOrEqual(12);
    expect(encounter.monsters.every((monster) => monster.attacks.length > 0)).toBe(true);
  });

  test("stage 1 stays on low-CR creatures", () => {
    const encounter = buildEncounter({ partyLevels: [1, 1, 1], stage: 1, seed: 1 });
    const crs = encounter.monsterIds.map((id) => getMonster(id).cr);
    expect(Math.max(...crs)).toBeLessThanOrEqual(1);
    expect(crs.every((cr) => cr <= 0.5)).toBe(true);
  });

  test("a level 2 and a level 1 on stage 1 stay inside a small budget", () => {
    const levels = [2, 1];
    const budget = encounterBudget(levels, 1);
    expect(budget).toBeLessThan(1);
    for (let seed = 1; seed <= 200; seed++) {
      const encounter = buildEncounter({ partyLevels: levels, stage: 1, seed });
      expect(encounterPower(encounter.monsterIds)).toBeLessThanOrEqual(budget + 1e-9);
      expect(encounter.monsters.length).toBeGreaterThan(0);
      expect(encounter.monsters.length).toBeLessThanOrEqual(3);
      expect(encounter.monsterIds.every((id) => !getMonster(id).aquatic)).toBe(true);
    }
  });

  test("the same levels with more characters get a stronger encounter", () => {
    let pair = 0;
    let full = 0;
    for (let seed = 1; seed <= 20; seed++) {
      pair += encounterPower(buildEncounter({ partyLevels: [1, 1], stage: 1, seed }).monsterIds);
      full += encounterPower(buildEncounter({ partyLevels: [1, 1, 1, 1], stage: 1, seed }).monsterIds);
    }
    expect(full).toBeGreaterThan(pair);
  });

  test("aquatic creatures are never drawn for the arena", () => {
    const ids = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      for (let stage = 1; stage <= 8; stage++) {
        const encounter = buildEncounter({ partyLevels: [6, 6, 6, 6], stage, seed });
        encounter.monsterIds.forEach((id) => ids.add(id));
      }
    }
    expect(ids.size).toBeGreaterThan(4);
    expect([...ids].every((id) => !getMonster(id).aquatic)).toBe(true);
  });

  test("encounters stay valid from level 1 to 20", () => {
    for (let level = 1; level <= 20; level += 1) {
      const encounter = buildEncounter({ partyLevels: [level], stage: 1, seed: level * 7 });
      expect(encounter.monsters.length).toBeGreaterThan(0);
      expect(encounter.monsters.every((monster) => monster.attacks.length > 0 && monster.hp > 0)).toBe(true);
    }
  });
});
