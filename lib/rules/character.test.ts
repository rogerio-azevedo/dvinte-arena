import { describe, expect, test } from "vitest";
import {
  abilityModifier,
  armoredSpeed,
  armorClass,
  baseAttackBonus,
  baseSave,
  iterativePenalties,
  levelFromXp,
  POINT_BUY_COST,
  pointBuyTotal,
  xpForLevel,
} from "./character";

describe("abilityModifier", () => {
  test("score 10 and 11 give +0", () => {
    expect(abilityModifier(10)).toBe(0);
    expect(abilityModifier(11)).toBe(0);
  });

  test("score 18 gives +4 and score 8 gives -1", () => {
    expect(abilityModifier(18)).toBe(4);
    expect(abilityModifier(8)).toBe(-1);
  });
});

describe("pointBuyTotal", () => {
  test("all 8s cost 0", () => {
    expect(
      pointBuyTotal({ str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 }),
    ).toBe(0);
  });

  test("standard 15 costs 8 points", () => {
    expect(POINT_BUY_COST[15]).toBe(8);
  });

  test("rejects scores outside 8-18", () => {
    expect(() =>
      pointBuyTotal({ str: 7, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }),
    ).toThrow();
  });
});

describe("baseAttackBonus", () => {
  test("fighter full BAB at levels 1-3", () => {
    expect(baseAttackBonus("full", 1)).toBe(1);
    expect(baseAttackBonus("full", 2)).toBe(2);
    expect(baseAttackBonus("full", 3)).toBe(3);
  });

  test("cleric 3/4 BAB at levels 1-3", () => {
    expect(baseAttackBonus("three-quarter", 1)).toBe(0);
    expect(baseAttackBonus("three-quarter", 2)).toBe(1);
    expect(baseAttackBonus("three-quarter", 3)).toBe(2);
  });

  test("wizard half BAB at levels 1-3", () => {
    expect(baseAttackBonus("half", 1)).toBe(0);
    expect(baseAttackBonus("half", 2)).toBe(1);
    expect(baseAttackBonus("half", 3)).toBe(1);
  });
});

describe("baseSave", () => {
  test("good save starts at +2", () => {
    expect(baseSave("good", 1)).toBe(2);
    expect(baseSave("good", 2)).toBe(3);
    expect(baseSave("good", 3)).toBe(3);
  });

  test("poor save starts at +0", () => {
    expect(baseSave("poor", 1)).toBe(0);
    expect(baseSave("poor", 2)).toBe(0);
    expect(baseSave("poor", 3)).toBe(1);
  });
});

describe("armoredSpeed", () => {
  test("medium or heavy armor drops 30 ft to 20 ft", () => {
    expect(armoredSpeed(30, "medium")).toBe(20);
    expect(armoredSpeed(30, "heavy")).toBe(20);
  });

  test("medium or heavy armor drops 20 ft to 15 ft", () => {
    expect(armoredSpeed(20, "medium")).toBe(15);
    expect(armoredSpeed(20, "heavy")).toBe(15);
  });

  test("light armor and no armor keep the base speed", () => {
    expect(armoredSpeed(30, "light")).toBe(30);
    expect(armoredSpeed(20, "light")).toBe(20);
  });

  test("a dwarf keeps base speed in medium or heavy armor", () => {
    expect(armoredSpeed(20, "heavy", "dwarf")).toBe(20);
    expect(armoredSpeed(20, "medium", "dwarf")).toBe(20);
  });
});

describe("armorClass", () => {
  test("unarmored medium creature with Dex 14 has AC 12", () => {
    expect(
      armorClass({
        dexMod: 2,
        size: "medium",
        armorBonus: 0,
        shieldBonus: 0,
        naturalArmor: 0,
        deflection: 0,
        dodge: 0,
        maxDex: null,
      }),
    ).toBe(12);
  });

  test("chainmail caps Dex at +2", () => {
    expect(
      armorClass({
        dexMod: 4,
        size: "medium",
        armorBonus: 5,
        shieldBonus: 0,
        naturalArmor: 0,
        deflection: 0,
        dodge: 0,
        maxDex: 2,
      }),
    ).toBe(17);
  });

  test("small size grants +1 AC", () => {
    expect(
      armorClass({
        dexMod: 0,
        size: "small",
        armorBonus: 0,
        shieldBonus: 0,
        naturalArmor: 0,
        deflection: 0,
        dodge: 0,
        maxDex: null,
      }),
    ).toBe(11);
  });
});

describe("levelFromXp", () => {
  test("follows the PHB table through level 20", () => {
    expect(levelFromXp(0)).toBe(1);
    expect(levelFromXp(1000)).toBe(2);
    expect(levelFromXp(3000)).toBe(3);
    expect(levelFromXp(xpForLevel(10))).toBe(10);
    expect(levelFromXp(xpForLevel(20))).toBe(20);
    expect(levelFromXp(999999)).toBe(20);
  });
});

describe("iterativePenalties", () => {
  test("adds one attack at +6, +11 and +16", () => {
    expect(iterativePenalties(5)).toEqual([0]);
    expect(iterativePenalties(6)).toEqual([0, -5]);
    expect(iterativePenalties(11)).toEqual([0, -5, -10]);
    expect(iterativePenalties(16)).toEqual([0, -5, -10, -15]);
  });
});
