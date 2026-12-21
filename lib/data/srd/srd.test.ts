import { describe, expect, test } from "vitest";
import { CLASSES, MONSTERS, RACES, WEAPONS } from "./index";
import { SPELLS } from "@/lib/rules/spells/catalog";
import { combinedEl, encounterXp } from "./xp";

describe("SRD subset", () => {
  test("has the 7 PHB races", () => {
    expect(RACES).toHaveLength(7);
  });

  test("has the 4 MVP classes", () => {
    expect(CLASSES.map((c) => c.id).sort()).toEqual([
      "cleric",
      "fighter",
      "rogue",
      "wizard",
    ]);
  });

  test("loads the SRD monster catalog, including high CR creatures", () => {
    expect(MONSTERS.length).toBeGreaterThan(400);
    expect(MONSTERS.some((m) => m.cr >= 0.25 && m.cr <= 4)).toBe(true);
    expect(MONSTERS.some((m) => m.cr >= 8)).toBe(true);
  });

  test("has weapons and a short spell list", () => {
    expect(WEAPONS.length).toBeGreaterThan(5);
    expect(SPELLS.map((s) => s.id)).toEqual(
      expect.arrayContaining(["magic-missile", "sleep", "cure-light-wounds"]),
    );
  });

  test("two CR 1 monsters combine toward EL 3", () => {
    expect(combinedEl([1, 1])).toBeGreaterThanOrEqual(2);
  });

  test("encounter XP is split by party size", () => {
    expect(encounterXp([1, 1], 1, 2)).toBe(encounterXp([1], 1, 1));
  });
});
