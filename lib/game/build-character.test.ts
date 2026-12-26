import { describe, expect, test } from "vitest";
import { DEITY_CAUSE_ID, KNOWLEDGE_SKILL_IDS } from "@/lib/data/srd";
import { multiclassProficiencies } from "./multiclass";
import { shopItems } from "./shop";
import {
  combatantFromBuild,
  defaultSpellsForClass,
  findSkillLine,
  spellSlotsFor,
  summarizeBuild,
  validateBuild,
} from "./build-character";
import type { CharacterBuild } from "@/lib/rules/types";

const fighter: CharacterBuild = {
  id: "c1",
  name: "Bruenor",
  raceId: "dwarf",
  classId: "fighter",
  level: 1,
  alignment: "LB",
  baseScores: { str: 15, dex: 13, con: 14, int: 10, wis: 12, cha: 8 },
  skillRanks: { climb: 4 },
  feats: ["toughness", "weapon-focus"],
  weaponId: "battleaxe",
  armorId: "chainmail",
  shieldId: "heavy-steel",
  spells: [],
  xp: 0,
};

describe("validateBuild", () => {
  test("accepts a legal 25-point fighter", () => {
    expect(validateBuild(fighter)).toEqual([]);
  });

  test("rejects incomplete point buy", () => {
    const bad = { ...fighter, baseScores: { ...fighter.baseScores, str: 8 } };
    expect(validateBuild(bad).length).toBeGreaterThan(0);
  });

  test("validates all campaign point-buy tiers (15, 22, 25, 28, 32) and rejects mismatches", () => {
    const validByTier = [
      { pointBuyBudget: 15 as const, baseScores: { str: 13, dex: 12, con: 11, int: 10, wis: 9, cha: 8 } },
      { pointBuyBudget: 22 as const, baseScores: { str: 15, dex: 13, con: 12, int: 11, wis: 10, cha: 8 } },
      { pointBuyBudget: 25 as const, baseScores: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 } },
      { pointBuyBudget: 28 as const, baseScores: { str: 16, dex: 14, con: 13, int: 12, wis: 11, cha: 8 } },
      { pointBuyBudget: 32 as const, baseScores: { str: 16, dex: 15, con: 14, int: 13, wis: 11, cha: 8 } },
    ];
    for (const entry of validByTier) {
      expect(validateBuild({ ...fighter, ...entry })).toEqual([]);
    }

    // 32 points without declaring pointBuyBudget still validates against default 25
    expect(
      validateBuild({
        ...fighter,
        baseScores: { str: 16, dex: 15, con: 14, int: 13, wis: 11, cha: 8 },
      }),
    ).toContain("A compra de pontos deve somar exatamente 25.");

    // 25 points with pointBuyBudget 32 fails against 32
    expect(validateBuild({ ...fighter, pointBuyBudget: 32 })).toContain(
      "A compra de pontos deve somar exatamente 32.",
    );

    // Unsupported tier value is rejected
    expect(
      validateBuild({
        ...fighter,
        pointBuyBudget: 30 as unknown as 32,
      }),
    ).toContain("Nível de campanha inválido para compra de pontos.");
  });

  test("rejects an unknown token", () => {
    expect(validateBuild({ ...fighter, tokenId: "dragon" })).toContain("Escolha um token válido.");
  });

  test("accepts a known token", () => {
    expect(validateBuild({ ...fighter, tokenId: "ranger" })).toEqual([]);
  });

  test("keeps paladins lawful good and barbarians away from lawful", () => {
    expect(validateBuild({ ...fighter, classId: "paladin", alignment: "N" })).toContain(
      "Paladino precisa ser Leal e Bom.",
    );
    expect(validateBuild({ ...fighter, classId: "barbarian", alignment: "LB" })).toContain(
      "Bárbaro não pode ser Leal.",
    );
    expect(validateBuild({ ...fighter, classId: "ranger" })).toContain("Escolha o Inimigo Predileto.");
  });

  test("requires prepared spells to fill the daily slots", () => {
    const wizard: CharacterBuild = {
      ...fighter,
      name: "Morden",
      raceId: "human",
      classId: "wizard",
      baseScores: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 },
      weaponId: "quarterstaff",
      armorId: null,
      shieldId: null,
      feats: ["toughness"],
      spells: ["magic-missile"],
    };
    expect(validateBuild(wizard).some((error) => error.includes("magia"))).toBe(true);
    wizard.spells = ["ray-of-frost", "ray-of-frost", "ray-of-frost", "magic-missile", "sleep"];
    expect(validateBuild(wizard)).toEqual([]);
  });

  test("a higher slot can hold a lower prepared spell", () => {
    const wizard: CharacterBuild = {
      ...fighter,
      name: "Morden",
      raceId: "human",
      classId: "wizard",
      level: 3,
      baseScores: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 },
      weaponId: "quarterstaff",
      armorId: null,
      shieldId: null,
      feats: ["toughness", "dodge"],
      spells: [
        "ray-of-frost",
        "ray-of-frost",
        "ray-of-frost",
        "ray-of-frost",
        "magic-missile",
        "sleep",
        "mage-armor",
        "magic-missile",
        "scorching-ray",
      ],
    };
    expect(validateBuild(wizard)).toEqual([]);
  });

  test("a pending ability point after play does not invalidate the sheet", () => {
    expect(validateBuild({ ...fighter, level: 4, xp: 6000 })).toEqual([]);
  });

  test("validates extra level ability increases against level budget", () => {
    expect(validateBuild({ ...fighter, level: 16, xp: 120000, levelScores: { str: 2, con: 2 } })).toEqual([]);
    expect(validateBuild({ ...fighter, level: 1, levelScores: { str: 1 } })).toContain(
      "Os pontos extras de nível passaram do limite permitido.",
    );
    expect(validateBuild({ ...fighter, level: 16, xp: 120000, levelScores: { str: 3, con: 2 } })).toContain(
      "Os pontos extras de nível passaram do limite permitido.",
    );
    expect(validateBuild({ ...fighter, level: 16, xp: 120000, levelScores: { str: -1 } })).toContain(
      "Pontos extras de nível inválidos.",
    );
  });
});

describe("summarizeBuild", () => {
  test("dwarf fighter gets Con +2 and chainmail AC", () => {
    const summary = summarizeBuild(fighter);
    expect(summary.scores.con).toBe(16);
    expect(summary.hp).toBe(16);
    expect(summary.ac).toBe(18);
    expect(summary.touchAc).toBe(11);
    expect(summary.flatFootedAc).toBe(17);
    expect(summary.attack).toBe(4);
    expect(summary.saves).toEqual({ fort: 5, ref: 1, will: 1 });
    const climb = summary.skills.find((skill) => skill.id === "climb");
    expect(climb?.total).toBe(-1);
  });

  test("applies save feats and stacked Vitalidade", () => {
    const hardy = summarizeBuild({
      ...fighter,
      feats: ["great-fortitude", "lightning-reflexes", "iron-will"],
    });
    expect(hardy.saves).toEqual({ fort: 7, ref: 3, will: 3 });
    const tough = summarizeBuild({ ...fighter, feats: ["toughness", "toughness"] });
    expect(tough.hp).toBe(19);
  });

  test("keeps a legacy hero readable without bag or gear", () => {
    const summary = summarizeBuild(fighter);
    expect(summary.weaponLabel).toBe("Machado de batalha");
    expect(summary.skills.some((skill) => skill.name === "Escalar")).toBe(true);
  });

  test("does not stack armor bonuses of the same type", () => {
    const withBracers = summarizeBuild({
      ...fighter,
      gear: { arms: "bracers-armor-1" },
    });
    expect(withBracers.ac).toBe(summarizeBuild(fighter).ac);
    const naked = summarizeBuild({
      ...fighter,
      armorId: null,
      shieldId: null,
      gear: { arms: "bracers-armor-1", ring1: "ring-protection-1", ring2: "ring-protection-1" },
    });
    expect(naked.armorBonus).toBe(1);
    expect(naked.deflection).toBe(1);
  });

  test("uses the higher shield bonus and weapon enhancement", () => {
    const shielded = summarizeBuild({
      ...fighter,
      gear: { ring1: "ring-force-shield" },
    });
    expect(shielded.shieldBonus).toBe(2);
    const enhanced = summarizeBuild({
      ...fighter,
      weaponId: "plus1-battleaxe",
      gear: { hands: "gauntlets-ogre-power" },
    });
    expect(enhanced.attack).toBe(summarizeBuild(fighter).attack + 2);
    expect(enhanced.weaponDamage).toBe(1);
    expect(enhanced.scores.str).toBe(17);
  });

  test("weapon specialization and greater focus change attack and damage", () => {
    const focused = summarizeBuild({
      ...fighter,
      level: 12,
      feats: [
        "weapon-focus",
        "weapon-specialization",
        "greater-weapon-focus",
        "greater-weapon-specialization",
      ],
      weaponFocusId: "battleaxe",
    });
    const plain = summarizeBuild({ ...fighter, level: 12, feats: ["toughness", "dodge"] });
    expect(focused.attack).toBe(plain.attack + 2);
    expect(focused.damage).toBe(plain.damage + 4);
  });

  test("level scores raise the sheet, feats and spells", () => {
    const raised = summarizeBuild({ ...fighter, level: 4, levelScores: { str: 1 } });
    expect(raised.scores.str).toBe(summarizeBuild({ ...fighter, level: 4 }).scores.str + 1);
  });
});

describe("combatantFromBuild", () => {
  test("creates a party token with the chosen weapon", () => {
    const token = combatantFromBuild(fighter, { x: 1, y: 1 });
    expect(token.team).toBe("party");
    expect(token.attacks[0].id).toBe("battleaxe");
    expect(token.maxHp).toBe(token.hp);
  });

  test("uses the class default token when none is chosen", () => {
    const token = combatantFromBuild(fighter, { x: 1, y: 1 });
    expect(token.miniId).toBe("solar-fighter-m");
  });

  test("uses the chosen token", () => {
    const token = combatantFromBuild({ ...fighter, tokenId: "ranger" }, { x: 1, y: 1 });
    expect(token.miniId).toBe("ranger");
  });

  test("a human in medium armor moves 20 ft", () => {
    const token = combatantFromBuild(
      { ...fighter, raceId: "human", armorId: "chainmail" },
      { x: 1, y: 1 },
    );
    expect(token.speed).toBe(20);
  });

  test("a human in light armor keeps 30 ft", () => {
    const token = combatantFromBuild(
      { ...fighter, raceId: "human", armorId: "leather" },
      { x: 1, y: 1 },
    );
    expect(token.speed).toBe(30);
  });

  test("a dwarf in heavy armor keeps 20 ft", () => {
    const token = combatantFromBuild(
      { ...fighter, raceId: "dwarf", armorId: "full-plate" },
      { x: 1, y: 1 },
    );
    expect(token.speed).toBe(20);
  });

  test("a level 1 wizard with Int 15 has 3 cantrips, 2 first-level slots and finite preparations", () => {
    const wizard: CharacterBuild = {
      ...fighter,
      name: "Morden",
      raceId: "human",
      classId: "wizard",
      baseScores: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 },
      weaponId: "quarterstaff",
      armorId: null,
      shieldId: null,
      spells: ["ray-of-frost", "ray-of-frost", "ray-of-frost", "magic-missile", "sleep"],
    };
    expect(spellSlotsFor("wizard", 1, 15)).toEqual([3, 2]);
    const token = combatantFromBuild(wizard, { x: 0, y: 0 });
    expect(token.spellSlots).toEqual([
      { level: 0, remaining: 3, max: 3 },
      { level: 1, remaining: 2, max: 2 },
    ]);
    expect(token.spells).toEqual([
      { id: "ray-of-frost", remaining: 3 },
      { id: "magic-missile", remaining: 1 },
      { id: "sleep", remaining: 1 },
    ]);
    expect(token.spellcasting).toBe("prepared");
    expect(token.spellAbility).toBe("int");
  });

  test("an old wizard spell list is fitted to the daily slots without becoming infinite or injecting suggestions", () => {
    const wizard: CharacterBuild = {
      ...fighter,
      name: "Nara",
      raceId: "elf",
      classId: "wizard",
      baseScores: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 },
      weaponId: "quarterstaff",
      armorId: null,
      shieldId: null,
      spells: ["ray-of-frost", "magic-missile", "mage-armor", "sleep"],
    };
    const token = combatantFromBuild(wizard, { x: 0, y: 0 });
    const total = token.spells.reduce((sum, spell) => sum + spell.remaining, 0);
    // 1 truque (ray-of-frost) + 2 de 1º círculo (magic-missile, mage-armor); sleep excede o limite e
    // os 2 espaços de 0º círculo vagos NÃO são completados com sugestões.
    expect(total).toBe(3);
    expect(token.spells).toEqual([
      { id: "ray-of-frost", remaining: 1 },
      { id: "magic-missile", remaining: 1 },
      { id: "mage-armor", remaining: 1 },
    ]);
    expect(token.spells.every((spell) => spell.remaining < 99)).toBe(true);
  });

  test("truly unconfigured legacy caster without grimoire and with empty spells falls back to class defaults", () => {
    const unconfiguredLegacy: CharacterBuild = {
      ...fighter,
      name: "Nara Legada",
      raceId: "elf",
      classId: "wizard",
      baseScores: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 },
      weaponId: "quarterstaff",
      armorId: null,
      shieldId: null,
      spells: [],
    };
    const token = combatantFromBuild(unconfiguredLegacy, { x: 0, y: 0 });
    expect(token.spells.reduce((sum, spell) => sum + spell.remaining, 0)).toBe(5);
  });

  test("a halfling in medium armor moves 15 ft", () => {
    const token = combatantFromBuild(
      { ...fighter, raceId: "halfling", armorId: "chainmail" },
      { x: 1, y: 1 },
    );
    expect(token.speed).toBe(15);
  });

  test("carries spare weapons and potions into combat by item id", () => {
    const token = combatantFromBuild(
      { ...fighter, bag: ["plus1-battleaxe", "potion-cure-light", "torch"] },
      { x: 1, y: 1 },
    );
    expect(token.weaponItemId).toBe("battleaxe");
    expect(token.spareWeapons?.map((weapon) => weapon.itemId)).toEqual(["plus1-battleaxe"]);
    expect(token.spareWeapons?.[0]?.ready).toBe(false);
    expect(token.consumables).toEqual(["potion-cure-light"]);
  });

  test("carries the sheathed weapon as ready and keeps Weapon Focus on the bow", () => {
    const token = combatantFromBuild(
      {
        ...fighter,
        classId: "ranger",
        favoredEnemy: "humanoid",
        feats: ["weapon-focus"],
        weaponId: "longbow",
        secondaryWeaponId: "dagger",
        armorId: "leather",
        shieldId: null,
        bag: ["dagger", "mace"],
      },
      { x: 1, y: 1 },
    );
    expect(token.weaponItemId).toBe("longbow");
    expect(token.spareWeapons?.map((weapon) => [weapon.itemId, weapon.ready])).toEqual([
      ["dagger", true],
      ["mace", false],
    ]);
    const bow = token.attacks[0]!;
    const dagger = token.spareWeapons?.find((weapon) => weapon.itemId === "dagger")?.attack;
    expect(bow.attackBonus).toBe(1);
    expect(dagger?.attackBonus).toBe(0);
  });
});

describe("skill and finesse feats", () => {
  test("Acrobatic adds +2 to Jump and Tumble", () => {
    const plain = summarizeBuild(fighter);
    const trained = summarizeBuild({ ...fighter, feats: [...fighter.feats, "acrobatic"] });
    expect(trained.skills.find((skill) => skill.id === "jump")!.total).toBe(
      plain.skills.find((skill) => skill.id === "jump")!.total + 2,
    );
    expect(trained.skills.find((skill) => skill.id === "tumble")!.total).toBe(
      plain.skills.find((skill) => skill.id === "tumble")!.total + 2,
    );
  });

  test("Skill Focus adds +3 to the chosen skill", () => {
    const plain = summarizeBuild(fighter);
    const focused = summarizeBuild({ ...fighter, feats: ["skill-focus"], skillFocusId: "climb" });
    expect(focused.skills.find((skill) => skill.id === "climb")!.total).toBe(
      plain.skills.find((skill) => skill.id === "climb")!.total + 3,
    );
  });

  test("Weapon Finesse uses Dexterity on the sheet when it is higher", () => {
    const rogue: CharacterBuild = {
      ...fighter,
      name: "Lidda",
      raceId: "halfling",
      classId: "rogue",
      baseScores: { str: 10, dex: 16, con: 13, int: 12, wis: 10, cha: 8 },
      feats: ["weapon-finesse"],
      weaponId: "dagger",
      armorId: "leather",
      shieldId: null,
    };
    const summary = summarizeBuild(rogue);
    expect(summary.attackParts?.some((part) => part.label === "Destreza")).toBe(true);
  });

  test("calculates daily Turn Undead uses for Cleric/Paladin 4+ and stacks Extra Turning", () => {
    expect(summarizeBuild(fighter).turnUndeadPerDay).toBeUndefined();
    expect(
      summarizeBuild({ ...fighter, classId: "paladin", level: 3 }).turnUndeadPerDay,
    ).toBeUndefined();
    expect(
      summarizeBuild({
        ...fighter,
        raceId: "human",
        classId: "paladin",
        level: 4,
        baseScores: { str: 14, dex: 10, con: 12, int: 10, wis: 12, cha: 14 },
      }).turnUndeadPerDay,
    ).toBe(5);

    const cleric: CharacterBuild = {
      ...fighter,
      name: "Jozan",
      raceId: "human",
      classId: "cleric",
      level: 6,
      baseScores: { str: 12, dex: 10, con: 14, int: 10, wis: 15, cha: 14 },
      feats: ["extend-spell", "persistent-spell", "divine-metamagic", "extra-turning"],
      divineMetamagicFeatId: "persistent-spell",
      weaponId: "mace",
    };
    expect(summarizeBuild(cleric).turnUndeadPerDay).toBe(9); // 3 base + 2 Cha + 4 Extra Turning
    expect(
      summarizeBuild({
        ...cleric,
        feats: ["extra-turning", "extra-turning"],
      }).turnUndeadPerDay,
    ).toBe(13);
  });

  test("tracks the 10 Knowledge subskills, Knowledge domain class skills, legacy knowledge ranks, and exploration lookup", () => {
    const cleric: CharacterBuild = {
      ...fighter,
      name: "Helena",
      raceId: "human",
      classId: "cleric",
      level: 6,
      skillRanks: { "knowledge-religion": 6, "knowledge-planes": 4 },
      weaponId: "mace",
    };
    const summary = summarizeBuild(cleric);
    expect(summary.skills.find((s) => s.id === "knowledge-religion")?.classSkill).toBe(true);
    expect(summary.skills.find((s) => s.id === "knowledge-arcana")?.classSkill).toBe(true);
    expect(summary.skills.find((s) => s.id === "knowledge-history")?.classSkill).toBe(true);
    expect(summary.skills.find((s) => s.id === "knowledge-planes")?.classSkill).toBe(true);
    expect(summary.skills.find((s) => s.id === "knowledge-nature")?.classSkill).toBe(false);

    // Knowledge domain grants all 10 Knowledge subskills as class skills
    const knowledgeCleric = summarizeBuild({ ...cleric, domains: ["domain:knowledge"] });
    for (const id of KNOWLEDGE_SKILL_IDS) {
      expect(knowledgeCleric.skills.find((s) => s.id === id)?.classSkill).toBe(true);
    }

    // findSkillLine("knowledge") resolves to the best trained Knowledge specialty for campaign checks
    expect(findSkillLine(summary.skills, "knowledge")?.id).toBe("knowledge-religion");
    expect(findSkillLine(summary.skills, "knowledge")?.ranks).toBe(6);

    // Legacy saved sheets with generic skillRanks.knowledge keep their ranks visible
    const legacySummary = summarizeBuild({ ...cleric, skillRanks: { knowledge: 5 } });
    const legacyLine = legacySummary.skills.find((s) => s.id === "knowledge");
    expect(legacyLine?.ranks).toBe(5);
    expect(findSkillLine(legacySummary.skills, "knowledge")?.ranks).toBe(5);
  });

  test("validates Cleric domains, applies Travel/Trickery/Plant class skills, and grants Sun Greater Turning", () => {
    const cleric: CharacterBuild = {
      ...fighter,
      name: "Pelorino",
      raceId: "human",
      classId: "cleric",
      level: 1,
      baseScores: { str: 12, dex: 13, con: 14, int: 8, wis: 15, cha: 10 },
      feats: ["toughness", "dodge"],
      weaponId: "mace",
      spells: defaultSpellsForClass("cleric", 1, 15),
      domains: ["domain:sun", "domain:travel"],
    };

    expect(validateBuild(cleric)).toEqual([]);
    const summary = summarizeBuild(cleric);
    expect(summary.greaterTurningPerDay).toBe(1);
    expect(summary.skills.find((s) => s.id === "survival")?.classSkill).toBe(true);

    const trickery = summarizeBuild({ ...cleric, domains: ["domain:trickery", "domain:plant"] });
    expect(trickery.skills.find((s) => s.id === "bluff")?.classSkill).toBe(true);
    expect(trickery.skills.find((s) => s.id === "disguise")?.classSkill).toBe(true);
    expect(trickery.skills.find((s) => s.id === "hide")?.classSkill).toBe(true);
    expect(trickery.skills.find((s) => s.id === "knowledge-nature")?.classSkill).toBe(true);

    // Rejects domains on non-Clerics/non-Contemplatives, duplicates, >2 domains, or invalid IDs
    expect(validateBuild({ ...fighter, domains: ["domain:sun"] })).toContain(
      "Apenas Clérigos ou Contemplativos escolhem domínios divinos.",
    );
    expect(validateBuild({ ...cleric, domains: ["domain:sun", "domain:sun"] })).toContain(
      "Escolha domínios diferentes para o personagem.",
    );
    expect(
      validateBuild({ ...cleric, domains: ["domain:sun", "domain:healing", "domain:war"] }),
    ).toContain("Você pode escolher no máximo 2 domínios divinos.");
    expect(validateBuild({ ...cleric, domains: ["domain:fake"] })).toContain(
      "Domínio inválido: domain:fake",
    );
  });

  test("validates deities for Clerics and lay worshippers and applies War domain favored weapon benefits", () => {
    const clericBase: CharacterBuild = {
      ...fighter,
      name: "Valen",
      raceId: "human",
      classId: "cleric",
      level: 1,
      alignment: "LB",
      baseScores: { str: 14, dex: 10, con: 13, int: 10, wis: 15, cha: 10 },
      feats: ["toughness", "improved-initiative"],
      weaponId: "longsword",
      armorId: "chainmail",
      shieldId: "light-wooden",
      spells: defaultSpellsForClass("cleric", 1, 15),
      deityId: "heironeous",
      domains: ["domain:war", "domain:good"],
    };

    expect(validateBuild(clericBase)).toEqual([]);

    // War domain grants proficiency + Weapon Focus (+1 attack) with Heironeous's longsword
    const prof = multiclassProficiencies(clericBase);
    expect(prof.extraWeaponProficiencies.has("longsword")).toBe(true);
    expect(shopItems("cleric", ["longsword"]).some((item) => item.id === "longsword")).toBe(true);
    const warSummary = summarizeBuild(clericBase);
    const maceSummary = summarizeBuild({ ...clericBase, weaponId: "mace" });
    expect(warSummary.attack).toBe(maceSummary.attack + 1);

    // Invalid deity ID
    expect(validateBuild({ ...clericBase, deityId: "fake-deity" })).toContain(
      "Escolha uma divindade válida.",
    );

    // Non-cleric cannot use Cleric-only Cause/Ideal ID, but CAN worship racial deities as lay follower
    expect(validateBuild({ ...fighter, deityId: DEITY_CAUSE_ID })).toContain(
      "Devoção a uma Causa ou Ideal é exclusiva de Clérigos.",
    );
    expect(validateBuild({ ...fighter, raceId: "human", deityId: "moradin" })).toEqual([]);

    // Cleric racial deity restriction
    expect(
      validateBuild({
        ...clericBase,
        raceId: "human",
        deityId: "moradin",
        domains: ["domain:earth", "domain:protection"],
      }),
    ).toContain("Clérigos de Moradin precisam ser da raça Anão.");

    // Cleric alignment vs deity one-step rule
    expect(
      validateBuild({
        ...clericBase,
        alignment: "CM",
        deityId: "pelor",
        domains: ["domain:sun", "domain:healing"],
      }).some((err) => err.includes("Pelor")),
    ).toBe(true);

    // Cleric domain outside deity's domains
    expect(
      validateBuild({
        ...clericBase,
        alignment: "NB",
        deityId: "pelor",
        domains: ["domain:sun", "domain:travel"],
      }),
    ).toContain("Domínio da Viagem não pertence aos domínios de Pelor.");

    // Alignment domain mismatch
    expect(
      validateBuild({
        ...clericBase,
        alignment: "LN",
        deityId: "heironeous",
        domains: ["domain:good", "domain:war"],
      }),
    ).toContain("Domínio do Bem exige tendência Boa.");
  });
});

