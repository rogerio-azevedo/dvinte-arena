import { describe, expect, test } from "vitest";
import { ARMORS, CLASSES, FEATS, SHIELDS, SKILLS, WEAPONS, getClass, getRace, getCatalogItem, resolveLoadout } from "@/lib/data/srd";
import { applyLevelScores, applyRacialScores, pointBuyTotal, xpForLevel } from "@/lib/rules/character";
import { hasArenaSpellList, skillBudgetFor, validateBuild, combatantFromBuild } from "./build-character";
import { featSlotsFor, replaceFeats } from "./feats";
import { generateCharacter } from "./generate-character";
import { budgetCp, priceCp, shopItems, spentCp, ownedIds, validatePurchase } from "./shop";
import { multiclassProficiencies } from "./multiclass";
import { equipItem } from "./inventory";

const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
const ALIGNMENTS = ["LB", "NB", "CB", "LN", "N", "CN", "LM", "NM", "CM"];

function skillBudget(build: ReturnType<typeof generateCharacter>): number {
  const race = getRace(build.raceId);
  const intScore = applyLevelScores(applyRacialScores(build.baseScores, race.abilityMods), build.levelScores).int;
  return skillBudgetFor(build.raceId, build.classId, build.level, intScore);
}

describe("generateCharacter", () => {
  test("explicit legal Druid scimitar uses canonical price, ownership and actual loadout (Mesa NPC path)", () => {
    const input = {classId:"druid",raceId:"human",level:13,seed:1301,weaponId:"scimitar",armorId:null,shieldId:null};
    const build = generateCharacter(input);
    expect(build.weaponId).toBe("scimitar");
    expect(priceCp("scimitar")).toBe(1500);
    expect(getCatalogItem("scimitar")).toMatchObject({slot:"weapon",price:15,proficiency:"martial",baseId:"scimitar"});
    expect(build.goldCp).toBe(budgetCp("druid",13)-spentCp(ownedIds(build)));
    expect(validatePurchase(build)).toBeNull();
    expect(multiclassProficiencies(build).extraWeaponProficiencies.has("scimitar")).toBe(true);
    expect(shopItems("druid").some(item=>item.id==="scimitar")).toBe(true);
    expect(shopItems("wizard").some(item=>item.id==="scimitar")).toBe(false);
    expect(()=>generateCharacter({...input,classId:"wizard"})).toThrow(/profici.ncia/i);
    const wizard=generateCharacter({classId:"wizard",level:13,seed:1301});
    expect(equipItem({...wizard,bag:["scimitar"]},"scimitar","weapon").ok).toBe(false);
    const druid=generateCharacter({...input,weaponId:"quarterstaff"});
    expect(equipItem({...druid,bag:["scimitar"]},"scimitar","weapon")).toMatchObject({ok:true,build:{weaponId:"scimitar"}});
    expect(resolveLoadout(build).weapon).toMatchObject({id:"scimitar",damageMedium:"1d6",damageSmall:"1d4",critRange:18,critMultiplier:2,damageType:"slashing",twoHanded:false});
    expect(combatantFromBuild(build,{x:1,y:1}).attacks[0]).toMatchObject({critRange:18,critMultiplier:2,damageType:"slashing"});
    expect(WEAPONS.some(w=>w.id==="scimitar")).toBe(false); // preserve seed's historical random gear pool
    expect(()=>generateCharacter({...input,weaponId:"invalid-qa-item"})).toThrow(/Item desconhecido/);
  });

  test("honors chosen class and level and produces a valid build", () => {
    const build = generateCharacter({ classId: "fighter", level: 1, seed: 1 });
    expect(build.classId).toBe("fighter");
    expect(build.level).toBe(1);
    expect(validateBuild(build)).toEqual([]);
  });

  test("picks a known class when only the level is given", () => {
    const build = generateCharacter({ level: 2, seed: 9 });
    expect(CLASSES.map((item) => item.id)).toContain(build.classId);
    expect(build.level).toBe(2);
    expect(validateBuild(build)).toEqual([]);
  });

  test("assigns the standard array with the class primary as the highest score", () => {
    const wizard = generateCharacter({ classId: "wizard", level: 1, seed: 3 });
    const fighter = generateCharacter({ classId: "fighter", level: 1, seed: 3 });
    const cleric = generateCharacter({ classId: "cleric", level: 1, seed: 3 });
    const rogue = generateCharacter({ classId: "rogue", level: 1, seed: 3 });

    expect(Object.values(wizard.baseScores).sort((a, b) => b - a)).toEqual(STANDARD_ARRAY);
    expect(pointBuyTotal(wizard.baseScores)).toBe(25);
    expect(wizard.baseScores.int).toBe(15);
    expect(fighter.baseScores.str).toBe(15);
    expect(cleric.baseScores.wis).toBe(15);
    expect(rogue.baseScores.dex).toBe(15);
  });

  test("is deterministic for the same seed and changes with another seed", () => {
    const a = generateCharacter({ classId: "rogue", level: 1, seed: 42 });
    const b = generateCharacter({ classId: "rogue", level: 1, seed: 42 });
    const c = generateCharacter({ classId: "rogue", level: 1, seed: 43 });
    expect(a).toEqual(b);
    expect({ ...a, id: "" }).not.toEqual({ ...c, id: "" });
  });

  test("fills race, name, alignment, skills, feats, gear and spells legally", () => {
    for (const classId of CLASSES.map((item) => item.id)) {
      for (const level of [1, 2, 3]) {
        const build = generateCharacter({ classId, level, seed: level * 17 });
        const race = getRace(build.raceId);
        const cls = getClass(build.classId);
        const weapon = WEAPONS.find((item) => item.id === build.weaponId);
        const armor = ARMORS.find((item) => item.id === (build.armorId ?? "none"));

        expect(build.name.trim().length).toBeGreaterThan(0);
        expect(ALIGNMENTS).toContain(build.alignment);
        expect(build.xp).toBe(xpForLevel(level));
        expect(validateBuild(build)).toEqual([]);
        expect(weapon).toBeTruthy();
        if (cls.weaponProficiency === "simple") {
          expect(weapon?.proficiency).toBe("simple");
        }
        expect(armor).toBeTruthy();
        if (cls.armorProficiency === "none") expect(armor?.id).toBe("none");
        if (cls.armorProficiency === "light") expect(armor?.kind).toBe("light");
        if (cls.armorProficiency === "medium") expect(armor?.kind).not.toBe("heavy");
        if (!cls.shield) expect(build.shieldId === null || build.shieldId === "none").toBe(true);
        if (build.shieldId && build.shieldId !== "none") {
          expect(SHIELDS.some((item) => item.id === build.shieldId)).toBe(true);
        }
        if (weapon?.twoHanded) expect(build.shieldId ?? null).toBeNull();

        expect(build.feats).toHaveLength(featSlotsFor(race.id, cls.id, level));
        expect(new Set(build.feats).size).toBe(build.feats.length);
        for (const feat of build.feats) {
          expect(FEATS.some((item) => item.id === feat)).toBe(true);
        }
        expect(
          replaceFeats(build, {
            feats: build.feats,
            weaponFocusId: build.weaponFocusId ?? build.weaponId,
            spellFocusSchool: build.spellFocusSchool ?? "evocation",
            skillFocusId: build.skillFocusId ?? "climb",
            divineMetamagicFeatId: build.divineMetamagicFeatId,
          }).ok,
        ).toBe(true);
        for (const feat of build.feats) {
          expect(FEATS.find((item) => item.id === feat)?.effect).not.toBe("none");
        }

        const ranks = Object.values(build.skillRanks).reduce((sum, value) => sum + value, 0);
        expect(ranks).toBe(skillBudget(build));
        for (const [skillId, rank] of Object.entries(build.skillRanks)) {
          expect(SKILLS.some((item) => item.id === skillId)).toBe(true);
          const max = cls.classSkills.includes(skillId) ? level + 3 : Math.floor((level + 3) / 2);
          expect(rank).toBeGreaterThan(0);
          expect(rank).toBeLessThanOrEqual(max);
        }

        if (cls.caster === "none" || !hasArenaSpellList(cls.id)) expect(build.spells).toEqual([]);
        else expect(build.spells.length).toBeGreaterThan(0);
      }
    }
  });

  test("gives armor to classes that can wear it", () => {
    for (const classId of ["fighter", "cleric", "rogue"]) {
      for (let seed = 1; seed <= 40; seed += 1) {
        const build = generateCharacter({ classId, level: 1, seed });
        expect(build.armorId).toBeTruthy();
        expect(build.armorId).not.toBe("none");
      }
    }
    const wizard = generateCharacter({ classId: "wizard", level: 1, seed: 11 });
    expect(wizard.armorId === null || wizard.armorId === "none").toBe(true);
  });

  test("keeps generated gear inside the budget the server checks", async () => {
    const { equipmentForSave } = await import("./equipment-guard");
    for (const classId of CLASSES.map((item) => item.id)) {
      for (const level of [1, 2, 3]) {
        for (let seed = 1; seed <= 40; seed += 1) {
          const build = generateCharacter({ classId, level, seed });
          const saved = equipmentForSave(null, build);
          expect(saved.ok, `${classId} ${level} ${seed}`).toBe(true);
        }
      }
    }
  });

  test("rejects levels outside 1 to 20", () => {
    expect(() => generateCharacter({ level: 0, seed: 1 })).toThrow(/1 e 20/i);
    expect(() => generateCharacter({ level: 21, seed: 1 })).toThrow(/1 e 20/i);
  });

  test("builds a valid hero of every class from level 1 to 20", () => {
    for (const classId of CLASSES.map((item) => item.id)) {
      for (let level = 1; level <= 20; level += 1) {
        const build = generateCharacter({ classId, level, seed: level * 31 });
        expect(validateBuild(build), `${classId} ${level}`).toEqual([]);
        expect(build.level).toBe(level);
        expect(build.feats).toHaveLength(featSlotsFor(build.raceId, classId, level));
      }
    }
  });
});
