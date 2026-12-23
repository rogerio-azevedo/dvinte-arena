import { describe, expect, test } from "vitest";
import type { CharacterBuild } from "@/lib/rules/types";
import { budgetCp, formatCp, kitItemIds, purchaseFromKit, spentCp, validatePurchase } from "./shop";

const hero: CharacterBuild = {
  id: "c1",
  name: "Nara",
  raceId: "human",
  classId: "fighter",
  level: 1,
  alignment: "NB",
  baseScores: { str: 15, dex: 14, con: 13, int: 10, wis: 12, cha: 8 },
  skillRanks: {},
  feats: ["toughness"],
  weaponId: "longsword",
  armorId: "chain-shirt",
  shieldId: "heavy-steel",
  spells: [],
  xp: 0,
  goldCp: 1500,
};

describe("shop", () => {
  test("level 1 uses the class average and later levels use the wealth table", () => {
    expect(budgetCp("fighter", 1)).toBe(15000);
    expect(budgetCp("wizard", 1)).toBe(7500);
    expect(budgetCp("cleric", 1)).toBe(12500);
    expect(budgetCp("rogue", 1)).toBe(12500);
    expect(budgetCp("fighter", 2)).toBe(90000);
    expect(budgetCp("wizard", 10)).toBe(4_900_000);
  });

  test("suggested kits fit the level 1 budget", () => {
    for (const classId of [
      "fighter",
      "cleric",
      "rogue",
      "wizard",
      "ranger",
      "barbarian",
      "paladin",
      "sorcerer",
      "bard",
      "druid",
      "monk",
    ]) {
      const bought = purchaseFromKit(classId, 1);
      expect(spentCp(kitItemIds(classId))).toBeLessThanOrEqual(budgetCp(classId, 1));
      expect(bought.goldCp).toBe(budgetCp(classId, 1) - spentCp(kitItemIds(classId)));
    }
  });

  test("accepts a kit whose change matches the budget", () => {
    expect(validatePurchase(hero)).toBeNull();
  });

  test("rejects a purchase above the budget", () => {
    expect(validatePurchase({ ...hero, armorId: "full-plate", goldCp: 0 })).toMatch(/dinheiro/);
  });

  test("rejects a forged change", () => {
    expect(validatePurchase({ ...hero, goldCp: 99999 })).toMatch(/troco/);
  });

  test("formats copper, silver and gold", () => {
    expect(formatCp(1)).toBe("1 PC");
    expect(formatCp(50)).toBe("5 PP");
    expect(formatCp(1500)).toBe("15 PO");
  });
});
