import { describe, expect, test } from "vitest";
import { buildEncounter } from "./encounter";
import { getMonster } from "@/lib/data/srd";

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
});
