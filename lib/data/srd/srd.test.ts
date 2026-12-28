import { describe, expect, test } from "vitest";
import { CLASSES, FEATS, MONSTERS, RACES, WEAPONS } from "./index";
import { SPELLS } from "@/lib/rules/spells/catalog";
import { combinedEl, crPower, encounterXp, xpForCr } from "./xp";

describe("SRD subset", () => {
  test("has the 7 PHB races", () => {
    expect(RACES).toHaveLength(7);
  });

  test("lists the Player's Handbook feats and keeps the original ids", () => {
    expect(FEATS).toHaveLength(112);
    expect(new Set(FEATS.map((feat) => feat.id)).size).toBe(112);
    expect(FEATS.map((feat) => feat.id)).toEqual(
      expect.arrayContaining([
        "power-attack",
        "dodge",
        "improved-initiative",
        "toughness",
        "weapon-focus",
        "combat-reflexes",
        "point-blank-shot",
        "combat-casting",
        "great-fortitude",
        "lightning-reflexes",
        "iron-will",
        "extend-spell",
        "extra-turning",
        "persistent-spell",
        "divine-metamagic",
        "natural-bond",
      ]),
    );
    expect(FEATS.find((feat) => feat.id === "point-blank-shot")?.effect).toBe("arena");
    expect(FEATS.find((feat) => feat.id === "great-fortitude")?.effect).toBe("arena");
    expect(FEATS.find((feat) => feat.id === "toughness")?.repeatable).toBe(true);
    expect(FEATS.find((feat) => feat.id === "extra-turning")?.repeatable).toBe(true);
    expect(FEATS.find((feat) => feat.id === "extra-turning")?.effect).toBe("sheet");
    expect(FEATS.find((feat) => feat.id === "extend-spell")?.effect).toBe("sheet");
    expect(FEATS.find((feat) => feat.id === "persistent-spell")?.effect).toBe("sheet");
    expect(FEATS.find((feat) => feat.id === "divine-metamagic")?.effect).toBe("sheet");
    expect(FEATS.find((feat) => feat.id === "improved-grapple")?.effect).toBe("arena");
    expect(FEATS.find((feat) => feat.id === "improved-trip")?.effect).toBe("arena");
    expect(FEATS.find((feat) => feat.id === "agile")?.effect).toBe("arena");
    expect(FEATS.find((feat) => feat.id === "improved-unarmed-strike")?.effect).toBe("arena");
    expect(FEATS.find((feat) => feat.id === "track")?.effect).toBe("sheet");
    expect(FEATS.find((feat) => feat.id === "natural-spell")?.effect).toBe("arena");
    expect(FEATS.find((feat) => feat.id === "natural-bond")?.effect).toBe("arena");
    expect(FEATS.find((feat) => feat.id === "natural-bond")?.prereq?.animalCompanion).toBe(true);
    expect(FEATS.filter((feat) => feat.effect === "arena")).toHaveLength(38);
    expect(FEATS.filter((feat) => feat.effect === "sheet")).toHaveLength(17);
    expect(FEATS.filter((feat) => feat.effect === "none")).toHaveLength(57);
  });

  test("has all eleven SRD 3.5 base classes plus validated supplemental classes (Warlock, Binder)", () => {
    expect(CLASSES.map((c) => c.id).sort()).toEqual([
      "barbarian",
      "bard",
      "binder",
      "cleric",
      "druid",
      "fighter",
      "monk",
      "paladin",
      "ranger",
      "rogue",
      "sorcerer",
      "warlock",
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

  test("challenge power doubles every two CR and fractions stay fractional", () => {
    expect(crPower(1 / 4)).toBeCloseTo(0.25);
    expect(crPower(1 / 3)).toBeCloseTo(1 / 3);
    expect(crPower(1)).toBeCloseTo(1);
    expect(crPower(3)).toBeCloseTo(2);
  });

  test("combined EL adds monster power instead of keeping only the strongest", () => {
    expect(combinedEl([1, 1])).toBe(3);
    expect(combinedEl([1, 0.5, 1 / 3, 1 / 3])).toBeGreaterThan(2);
  });

  test("encounter XP is split by party size", () => {
    expect(encounterXp([1, 1], 1, 2)).toBe(encounterXp([1], 1, 1));
  });

  test("XP awards follow DMG table 2-6", () => {
    expect(xpForCr(1, 1)).toBe(300);
    expect(xpForCr(1, 4)).toBe(300);
    expect(xpForCr(3, 5)).toBe(750);
    expect(xpForCr(6, 10)).toBe(750);
    expect(xpForCr(10, 10)).toBe(3000);
    expect(xpForCr(1, 10)).toBe(0);
    expect(xpForCr(11, 1)).toBe(0);
    expect(xpForCr(20, 20)).toBe(6000);
    expect(xpForCr(0.5, 1)).toBe(150);
  });
});
