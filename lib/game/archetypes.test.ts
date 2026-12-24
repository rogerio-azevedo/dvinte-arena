import { describe, expect, test } from "vitest";
import { CLASSES } from "@/lib/data/srd";
import { validateBuild } from "@/lib/game/build-character";
import { POINT_BUY_TIERS, pointBuyTotal, xpForLevel } from "@/lib/rules/character";
import { HERO_ARCHETYPES, hydrateArchetype, smartScoresForClass } from "./archetypes";

describe("smartScoresForClass & HERO_ARCHETYPES", () => {
  test("smartScoresForClass hits exact budget for every class and every campaign tier", () => {
    for (const cls of CLASSES) {
      for (const tier of POINT_BUY_TIERS) {
        const scores = smartScoresForClass(cls.id, tier.points);
        expect(pointBuyTotal(scores)).toBe(tier.points);
      }
    }
    const wizardScores = smartScoresForClass("wizard", 25);
    expect(wizardScores.int).toBe(15);
    expect(wizardScores.str).toBe(8);
    const clericScores = smartScoresForClass("cleric", 25);
    expect(clericScores.wis).toBe(15);
  });

  test("every starter archetype hydrates to a 100% legal CharacterBuild at level 1 and level 10", () => {
    for (const archetype of HERO_ARCHETYPES) {
      for (const level of [1, 10]) {
        const state = hydrateArchetype(archetype, level, 25);
        const levelScores = Object.fromEntries(
          Object.entries(state.levelBonuses).filter(([, value]) => value > 0),
        );
        const errors = validateBuild({
          id: `arch-${archetype.id}-${level}`,
          name: state.name,
          raceId: state.raceId,
          classId: state.classId,
          level,
          alignment: state.alignment,
          pointBuyBudget: 25,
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
        expect(errors, `${archetype.id} lv${level}`).toEqual([]);
      }
    }
  });
});
