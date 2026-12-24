import { describe, expect, test } from "vitest";
import { encounterBudget } from "@/lib/ai/encounter";
import {
  arenaDifficultyLabel,
  arenaDifficultyMultiplier,
  isArenaDifficulty,
} from "./arena-difficulty";

describe("arena-difficulty", () => {
  test("validates supported difficulties and rejects invalid values", () => {
    expect(isArenaDifficulty("explorer")).toBe(true);
    expect(isArenaDifficulty("adventurer")).toBe(true);
    expect(isArenaDifficulty("heroic")).toBe(true);
    expect(isArenaDifficulty("nightmare")).toBe(true);
    expect(isArenaDifficulty("hard")).toBe(false);
    expect(isArenaDifficulty("standard")).toBe(false);
  });

  test("scales encounter budget monotonically from explorer to nightmare", () => {
    const levels = [3, 3, 3, 3];
    const explorer = encounterBudget(levels, 2, "explorer");
    const adventurer = encounterBudget(levels, 2, "adventurer");
    const heroic = encounterBudget(levels, 2, "heroic");
    const nightmare = encounterBudget(levels, 2, "nightmare");

    expect(adventurer).toBeCloseTo(encounterBudget(levels, 2), 6);
    expect(explorer).toBeCloseTo(adventurer * arenaDifficultyMultiplier("explorer"), 6);
    expect(heroic).toBeCloseTo(adventurer * arenaDifficultyMultiplier("heroic"), 6);
    expect(nightmare).toBeCloseTo(adventurer * arenaDifficultyMultiplier("nightmare"), 6);
    expect(explorer).toBeLessThan(adventurer);
    expect(adventurer).toBeLessThan(heroic);
    expect(heroic).toBeLessThan(nightmare);
    expect(arenaDifficultyLabel("nightmare")).toBe("Pesadelo");
  });
});
