import { describe, expect, test } from "vitest";
import { isGalleryPortraitId, PORTRAIT_GALLERY, sortPortraitsByRelevance } from "@/lib/data/portraits";
import { validateBuild } from "@/lib/game/build-character";
import { applyProfileUpdate } from "@/lib/game/profile";
import {
  ageCategoryPt,
  isLowRollPoolPhb,
  racePhysicalRanges,
  rollAbilityPool4d6,
  rollPhysicalFromPhb,
  rollSingle4d6DropLowest,
  sanitizePhysicalProfile,
  suggestHeroName,
  validatePhysicalProfile,
  validatePortrait,
  validateRolledAbilities,
} from "./physical";
import type { CharacterBuild } from "./types";

describe("PHB 3.5 physical tables & generators", () => {
  test("rolls starting age, height and weight within official PHB 3.5 bounds", () => {
    const minRand = () => 0;
    const maxRand = () => 0.9999;

    const minHumanCleric = rollPhysicalFromPhb("human", "cleric", "Masculino", minRand);
    const maxHumanCleric = rollPhysicalFromPhb("human", "cleric", "Masculino", maxRand);
    // Human trained: 15 + 2d6 => 17..27
    expect(minHumanCleric.age).toBe(17);
    expect(maxHumanCleric.age).toBe(27);
    expect(minHumanCleric.heightCm).toBeLessThan(maxHumanCleric.heightCm);
    expect(minHumanCleric.weightKg).toBeLessThan(maxHumanCleric.weightKg);

    const halflingRanges = racePhysicalRanges("halfling", "Feminino");
    expect(halflingRanges.minHeightCm).toBeGreaterThanOrEqual(75);
    expect(halflingRanges.maxHeightCm).toBeLessThanOrEqual(105);
    expect(ageCategoryPt("human", 40)).toBe("Meia-idade");
    expect(ageCategoryPt("elf", 130)).toBe("Adulto");
    expect(ageCategoryPt("dwarf", 260)).toBe("Venerável");
  });

  test("rolls 4d6 drop lowest and validates rolled pools strictly", () => {
    const entry = rollSingle4d6DropLowest(() => 0.5); // all 4s
    expect(entry.dice).toEqual([4, 4, 4, 4]);
    expect(entry.kept).toEqual([4, 4, 4]);
    expect(entry.dropped).toBe(4);
    expect(entry.total).toBe(12);

    const pool = rollAbilityPool4d6(() => 0.5);
    expect(pool).toHaveLength(6);
    expect(isLowRollPoolPhb(pool)).toBe(true); // max 12 <= 13

    const validScores = { str: 12, dex: 12, con: 12, int: 12, wis: 12, cha: 12 };
    expect(validateRolledAbilities(validScores, { rolls: pool })).toBeNull();
    expect(
      validateRolledAbilities({ ...validScores, str: 18 }, { rolls: pool }),
    ).toContain("corresponder exatamente");
  });

  test("validates physical profiles, portraits and rolled-4d6 builds", () => {
    const clean = sanitizePhysicalProfile({
      gender: "  Masculino ",
      age: 40,
      heightCm: 175,
      weightKg: 70,
      eyes: "Castanhos",
      hair: "Brancos",
      skin: "Branca",
      biography: "Servo solar de Pelor.",
    });
    expect(clean?.gender).toBe("Masculino");
    expect(validatePhysicalProfile(clean)).toBeNull();
    expect(validatePhysicalProfile({ age: 0 })).toContain("idade");
    expect(validatePhysicalProfile({ heightCm: 500 })).toContain("altura");

    expect(validatePortrait({ kind: "gallery", id: "human-cleric-m-elder" }, isGalleryPortraitId)).toBeNull();
    expect(validatePortrait({ kind: "gallery", id: "nope" }, isGalleryPortraitId)).toContain("desconhecido");
    expect(
      validatePortrait(
        { kind: "upload", assetKey: "../etc/passwd", mimeType: "image/webp" },
        isGalleryPortraitId,
      ),
    ).toContain("inválida");

    const rolled = rollAbilityPool4d6(() => 0.85); // 6s -> 18s
    const rolledHero: CharacterBuild = {
      id: "r1",
      name: "Gaspar Stronghorn",
      raceId: "human",
      classId: "fighter",
      level: 1,
      alignment: "NB",
      abilityMethod: "rolled-4d6",
      rolledAbilityPool: { rolls: rolled },
      baseScores: { str: 18, dex: 18, con: 18, int: 18, wis: 18, cha: 18 },
      skillRanks: {},
      feats: ["toughness", "dodge", "improved-initiative"],
      weaponId: "longsword",
      armorId: "chainmail",
      shieldId: "heavy-steel",
      spells: [],
      xp: 0,
      profile: clean,
      portrait: { kind: "gallery", id: "human-cleric-m-elder" },
    };
    expect(validateBuild(rolledHero)).toEqual([]);

    const updated = applyProfileUpdate(rolledHero, {
      name: "Gaspar o Solar",
      profile: { ...clean, age: 42 },
    });
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.build.name).toBe("Gaspar o Solar");
      expect(updated.build.profile?.age).toBe(42);
    }
  });

  test("sorts portraits by relevance and generates race/gender themed names", () => {
    expect(PORTRAIT_GALLERY.length).toBeGreaterThanOrEqual(24);
    const ranked = sortPortraitsByRelevance({
      raceId: "human",
      classId: "cleric",
      gender: "Masculino",
    });
    expect(ranked[0]?.id).toBe("human-cleric-m-elder");
    expect(suggestHeroName("dwarf", "Feminino", () => 0)).toContain("Dagna");
  });
});
