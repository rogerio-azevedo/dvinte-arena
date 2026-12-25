import { describe, expect, test } from "vitest";
import { CLASSES, getRace } from "@/lib/data/srd";
import type { ClassDef } from "@/lib/data/srd/classes";
import { validateBuild } from "@/lib/game/build-character";
import { generateCharacter } from "@/lib/game/generate-character";
import {
  POINT_BUY_TIERS,
  applyRacialScores,
  pointBuyTotal,
  xpForLevel,
} from "@/lib/rules/character";
import {
  HERO_ARCHETYPES,
  assignPoolForClass,
  autoDistributeForClass,
  hydrateArchetype,
  smartScoresForClass,
} from "./archetypes";

describe("smartScoresForClass, autoDistributeForClass & HERO_ARCHETYPES", () => {
  test("hits exact budget, valid 8–18 range and coherent class priorities for every selectable class × 5 tiers", () => {
    for (const cls of CLASSES) {
      for (const tier of POINT_BUY_TIERS) {
        const result = autoDistributeForClass(cls.id, tier.points);
        const scores = smartScoresForClass(cls.id, tier.points);

        expect(scores, `${cls.id} ${tier.points}`).toEqual(result.scores);
        expect(pointBuyTotal(scores), `${cls.id} ${tier.points}`).toBe(tier.points);
        expect(result.totalCost, `${cls.id} ${tier.points}`).toBe(tier.points);
        expect(result.isFallback, `${cls.id} should have curated or derived profile`).toBe(false);

        const values = Object.values(scores);
        for (const val of values) {
          expect(val).toBeGreaterThanOrEqual(8);
          expect(val).toBeLessThanOrEqual(18);
        }
        const primary = result.priority[0]!;
        expect(scores[primary], `${cls.id} primary ${primary}`).toBe(Math.max(...values));
      }
    }

    const wizard25 = smartScoresForClass("wizard", 25);
    expect(wizard25.int).toBe(16);
    expect(wizard25.str).toBe(8);

    const cleric25 = smartScoresForClass("cleric", 25);
    expect(cleric25.wis).toBe(15);
    expect(cleric25.cha).toBe(12);

    const druid32 = smartScoresForClass("druid", 32);
    expect(druid32.wis).toBe(18);
    expect(druid32.con).toBe(14);
    expect(druid32.dex).toBe(14);

    const warlock32 = smartScoresForClass("warlock", 32);
    expect(warlock32.cha).toBe(18);
    expect(warlock32.dex).toBe(14);
    expect(warlock32.con).toBe(14);
    expect(warlock32.str).toBe(8);

    const binder32 = smartScoresForClass("binder", 32);
    expect(binder32.cha).toBe(16);
    expect(binder32.con).toBe(14);
    expect(pointBuyTotal(binder32)).toBe(32);
  });

  test("Callie Pé-Leve reference case: Halfling Rogue 3 with Forte (32 pts) prioritizes DEX, CON and INT", () => {
    const base = smartScoresForClass("rogue", 32);
    expect(base).toEqual({
      str: 10,
      dex: 18,
      con: 14,
      int: 14,
      wis: 10,
      cha: 8,
    });
    expect(pointBuyTotal(base)).toBe(32);

    const halflingFinal = applyRacialScores(base, getRace("halfling").abilityMods);
    expect(halflingFinal).toEqual({
      str: 8,
      dex: 20,
      con: 14,
      int: 14,
      wis: 10,
      cha: 8,
    });
  });

  test("derives priority from real ClassDef metadata for new supplementary classes instead of Fighter fallback", () => {
    const psionMock: ClassDef = {
      id: "psion-test",
      name: "Psion",
      hitDie: 4,
      bab: "half",
      fort: "poor",
      ref: "poor",
      will: "good",
      skillPoints: 2,
      classSkills: ["concentration"],
      weaponProficiency: "simple",
      armorProficiency: "none",
      shield: false,
      bonusFeatLevels: [],
      sneakAttack: Array.from({ length: 20 }, () => 0),
      caster: "none",
      spellAbility: "int",
      spellsPerDay: {},
      startingGold: 75,
    };

    for (const tier of POINT_BUY_TIERS) {
      const dist = autoDistributeForClass(psionMock.id, tier.points, psionMock);
      expect(dist.source).toBe("derived-metadata");
      expect(dist.isFallback).toBe(false);
      expect(dist.totalCost).toBe(tier.points);
      expect(dist.priority[0]).toBe("int");
      expect(dist.scores.int).toBeGreaterThan(dist.scores.str);
    }
  });

  test("uses explicit balanced fallback without promising optimization when class lacks metadata", () => {
    for (const tier of POINT_BUY_TIERS) {
      const dist = autoDistributeForClass("classe-suplementar-sem-metadados", tier.points);
      expect(dist.profile).toBe("balanced-fallback");
      expect(dist.source).toBe("balanced-fallback");
      expect(dist.isFallback).toBe(true);
      expect(dist.primaryAbilities).toEqual([]);
      expect(dist.secondaryAbilities).toEqual([]);
      expect(dist.focusLabelPt).toContain("equilibrada");
      expect(dist.focusLabelPt).toContain("sem perfil específico");
      expect(dist.totalCost).toBe(tier.points);
      expect(pointBuyTotal(dist.scores)).toBe(tier.points);

      const vals = Object.values(dist.scores);
      expect(Math.max(...vals) - Math.min(...vals)).toBeLessThanOrEqual(2);
      // Nunca deve assumir fallback de Guerreiro (FOR no topo)
      expect(dist.scores.str).toBe(Math.min(...vals));
    }
  });

  test("assignPoolForClass (4d6) respects supplementary classes and neutral fallback", () => {
    const pool = [17, 15, 14, 12, 10, 8];
    const warlockRoll = assignPoolForClass("warlock", pool);
    expect(warlockRoll.scores.cha).toBe(17);
    expect(warlockRoll.scores.dex).toBe(15);
    expect(warlockRoll.scores.str).toBe(8);

    const binderRoll = assignPoolForClass("binder", pool);
    expect(binderRoll.scores.cha).toBe(17);
    expect(binderRoll.scores.con).toBe(15);

    const unknownRoll = assignPoolForClass("classe-sem-metadados", pool);
    expect(unknownRoll.scores.str).toBe(8);
    expect(unknownRoll.scores.con).toBe(17);
  });

  test("preserves legacy seeded generateCharacter determinism", () => {
    const first = generateCharacter({ level: 3, classId: "rogue", raceId: "halfling", seed: 409 });
    const second = generateCharacter({ level: 3, classId: "rogue", raceId: "halfling", seed: 409 });
    expect(first).toEqual(second);
    expect(pointBuyTotal(first.baseScores)).toBe(25);
    expect(first.baseScores).toEqual({ str: 8, dex: 15, con: 13, int: 14, wis: 12, cha: 10 });
  });

  test("every starter archetype hydrates to a 100% legal CharacterBuild at level 1 and level 10 across budgets", () => {
    for (const archetype of HERO_ARCHETYPES) {
      for (const level of [1, 10]) {
        for (const budget of [25, 32] as const) {
          const state = hydrateArchetype(archetype, level, budget);
          const levelScores = Object.fromEntries(
            Object.entries(state.levelBonuses).filter(([, value]) => value > 0),
          );
          const errors = validateBuild({
            id: `arch-${archetype.id}-${level}-${budget}`,
            name: state.name,
            raceId: state.raceId,
            classId: state.classId,
            level,
            alignment: state.alignment,
            pointBuyBudget: budget,
            baseScores: state.scores,
            levelScores: Object.keys(levelScores).length > 0 ? levelScores : undefined,
            skillRanks: state.skillRanks,
            feats: state.feats,
            weaponId: state.weaponId,
            armorId: state.armorId,
            shieldId: state.shieldId,
            bag: state.bag,
            spells: state.spells,
            deityId: state.deityId || undefined,
            domains: state.domains.length > 0 ? state.domains : undefined,
            favoredEnemy: state.classId === "ranger" ? state.favoredEnemy : undefined,
            weaponFocusId: state.weaponFocusId || undefined,
            spellFocusSchool: state.spellFocusSchool || undefined,
            skillFocusId: state.skillFocusId || undefined,
            xp: xpForLevel(level),
            tokenId: state.tokenId,
            profile: state.profile,
            portrait: state.portrait,
          });
          expect(errors, `${archetype.id} lv${level} pb${budget}`).toEqual([]);
        }
      }
    }
  });
});
