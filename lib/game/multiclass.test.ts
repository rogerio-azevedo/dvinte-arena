import { describe, expect, test } from "vitest";
import { PRESTIGE_CLASSES } from "@/lib/data/srd";
import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import { equipItem } from "@/lib/game/inventory";
import {
  checkPrestigeRequirements,
  effectiveCasterProgressions,
  effectiveDomains,
  formatClassSummaryPt,
  maxSelectableDomains,
  multiclassBab,
  multiclassBaseSaves,
  multiclassBonusFeatCount,
  multiclassSneakDice,
} from "@/lib/game/multiclass";
import { applyClassLevelCommand } from "@/lib/server/classes";
import { applyGrimoireCommand, dailyGrimoireSlots } from "@/lib/server/grimoire";
import type { CharacterBuild } from "@/lib/rules/types";

const baseHero: CharacterBuild = {
  id: "multi-hero",
  name: "Kael",
  raceId: "human",
  classId: "wizard",
  level: 3,
  alignment: "NB",
  baseScores: { str: 10, dex: 14, con: 12, int: 18, wis: 18, cha: 14 },
  skillRanks: { knowledge: 8, spellcraft: 8, concentration: 8 },
  feats: ["combat-casting", "spell-focus", "skill-focus"],
  weaponId: "quarterstaff",
  armorId: null,
  shieldId: null,
  spells: [],
  xp: 3000,
};

describe("Fase 4B — Multiclasse e Classes de Prestígio (15 SRD 3.5 + 2 Complete Divine + 1 Complete Warrior)", () => {
  test("registra as 15 Classes de Prestígio do SRD 3.5 + variantes validadas (Complete Divine, Complete Warrior, Complete Arcane, Fiendish Codex II)", () => {
    expect(PRESTIGE_CLASSES).toHaveLength(20);
    const ids = PRESTIGE_CLASSES.map((p) => p.id).sort();
    expect(ids).toEqual([
      "arcane-archer",
      "arcane-trickster",
      "archmage",
      "assassin",
      "blackguard",
      "church-inquisitor",
      "dragon-disciple",
      "duelist",
      "dwarven-defender",
      "eldritch-knight",
      "green-star-adept",
      "hellfire-warlock",
      "hierophant",
      "horizon-walker",
      "justiciar",
      "loremaster",
      "mystic-theurge",
      "radiant-servant-of-pelor",
      "shadowdancer",
      "thaumaturgist",
    ]);
  });

  test("Teurgo Místico (Mago 3 / Clérigo 3 / Teurgo Místico 10): validação de requisitos + avanço dual arcano/divino até 7º círculo", () => {
    // Mago 3 / Clérigo 1 ainda não tem 2º círculo divino -> bloqueado!
    const tooEarly: CharacterBuild = {
      ...baseHero,
      level: 4,
      classes: [
        { classId: "wizard", level: 3 },
        { classId: "cleric", level: 1 },
      ],
    };
    expect(checkPrestigeRequirements(tooEarly, "mystic-theurge").eligible).toBe(false);
    expect(
      applyClassLevelCommand(tooEarly, { action: "add-level", classId: "mystic-theurge" }).ok,
    ).toBe(false);

    // Mago 3 / Clérigo 3 com Conhecimento 6 -> elegível!
    const ready: CharacterBuild = {
      ...baseHero,
      level: 6,
      classes: [
        { classId: "wizard", level: 3 },
        { classId: "cleric", level: 3 },
      ],
    };
    expect(checkPrestigeRequirements(ready, "mystic-theurge").eligible).toBe(true);

    // Adiciona 1 nível via comando do servidor
    const step1 = applyClassLevelCommand(ready, { action: "add-level", classId: "mystic-theurge" });
    expect(step1.ok).toBe(true);
    if (!step1.ok) return;
    expect(step1.build.level).toBe(7);
    expect(formatClassSummaryPt(step1.build)).toBe("Mago 3 / Clérigo 3 / Teurgo Místico 1");

    // Não permite remover nível de Clérigo se quebrar requisito do Teurgo Místico!
    const badRemove = applyClassLevelCommand(step1.build, {
      action: "remove-level",
      classId: "cleric",
    });
    expect(badRemove.ok).toBe(false);

    // Teurgo Místico completo (Mago 3 / Clérigo 3 / Teurgo Místico 10 = Nv 16)
    const theurge16: CharacterBuild = {
      ...ready,
      level: 16,
      classes: [
        { classId: "wizard", level: 3 },
        { classId: "cleric", level: 3 },
        { classId: "mystic-theurge", level: 10 },
      ],
    };
    expect(multiclassBab(theurge16)).toBe(1 + 2 + 5); // +8
    expect(multiclassBaseSaves(theurge16)).toEqual({ fort: 7, ref: 5, will: 13 });

    const progs = effectiveCasterProgressions(theurge16);
    const wizProg = progs.find((p) => p.listId === "wizard")!;
    const clrProg = progs.find((p) => p.listId === "cleric")!;
    expect(wizProg.effectiveTableLevel).toBe(13);
    expect(wizProg.maxUnlockedCircle).toBe(7);
    expect(clrProg.effectiveTableLevel).toBe(13);
    expect(clrProg.maxUnlockedCircle).toBe(7);

    // Pode inscrever e preparar magia arcana de 7º círculo (prismatic-spray) E divina de 7º (destruction)!
    const wizScribed = applyGrimoireCommand(theurge16, {
      action: "learn",
      spellId: "prismatic-spray",
      listId: "wizard",
    });
    expect(wizScribed.ok).toBe(true);
    if (!wizScribed.ok) return;
    const wizPrep = applyGrimoireCommand(wizScribed.build, {
      action: "prepare",
      spellId: "prismatic-spray",
      listId: "wizard",
    });
    expect(wizPrep.ok).toBe(true);
    if (!wizPrep.ok) return;

    const clrPrep = applyGrimoireCommand(wizPrep.build, {
      action: "prepare",
      spellId: "destruction",
      listId: "cleric",
    });
    expect(clrPrep.ok).toBe(true);
    expect(dailyGrimoireSlots(theurge16, "wizard")[7]).toBeGreaterThanOrEqual(1);
    expect(dailyGrimoireSlots(theurge16, "cleric")[7]).toBeGreaterThanOrEqual(1);
  });

  test("Cavaleiro Arcano (Guerreiro 1 / Mago 5 / Cavaleiro Arcano 10) e Trapaceiro Arcano (Ladino 3 / Mago 5 / Trapaceiro 4)", () => {
    // Mago puro não tem armas marciais -> rejeitado no Cavaleiro Arcano
    const pureWiz: CharacterBuild = { ...baseHero, level: 5 };
    expect(checkPrestigeRequirements(pureWiz, "eldritch-knight").eligible).toBe(false);

    const ek16: CharacterBuild = {
      ...baseHero,
      classId: "fighter",
      level: 16,
      weaponId: "longsword",
      bag: ["greatsword"],
      classes: [
        { classId: "fighter", level: 1 },
        { classId: "wizard", level: 5 },
        { classId: "eldritch-knight", level: 10 },
      ],
    };
    expect(multiclassBab(ek16)).toBe(1 + 2 + 10); // +13
    const wizProg = effectiveCasterProgressions(ek16).find((p) => p.listId === "wizard")!;
    expect(wizProg.effectiveTableLevel).toBe(14); // 5 + 9/10 do Cavaleiro Arcano
    expect(multiclassBonusFeatCount(ek16)).toBe(3); // Guerreiro 1 + Mago 5 + Cavaleiro Arcano 1
    expect(equipItem(ek16, "greatsword").ok).toBe(true); // Proficiência marcial mantida

    // Trapaceiro Arcano soma Ataque Furtivo (+2d6 Ladino + +2d6 Trapaceiro = +4d6) e avança Mago 100%
    const trickster: CharacterBuild = {
      ...baseHero,
      classId: "rogue",
      level: 12,
      alignment: "CN",
      skillRanks: {
        "decipher-script": 7,
        "disable-device": 7,
        "escape-artist": 7,
        knowledge: 4,
      },
      classes: [
        { classId: "rogue", level: 3 },
        { classId: "wizard", level: 5 },
        { classId: "arcane-trickster", level: 4 },
      ],
    };
    expect(multiclassSneakDice(trickster)).toBe(4);
    const combatant = combatantFromBuild(trickster, { x: 1, y: 1 });
    expect(combatant.sneakAttackDice).toBe(4);
    expect(combatant.casterLevel).toBe(9); // Mago 5 + Trapaceiro 4
  });

  test("Assassino e Algoz: tendência maligna, listas próprias no grimório e Bênção Sombria", () => {
    const goodRogue: CharacterBuild = {
      ...baseHero,
      classId: "rogue",
      level: 5,
      alignment: "NB",
      skillRanks: { disguise: 4, hide: 8, "move-silently": 8 },
    };
    expect(checkPrestigeRequirements(goodRogue, "assassin").eligible).toBe(false);

    const evilAssassin: CharacterBuild = {
      ...goodRogue,
      alignment: "NM",
      level: 8,
      classes: [
        { classId: "rogue", level: 5 },
        { classId: "assassin", level: 3 },
      ],
    };
    const asnProg = effectiveCasterProgressions(evilAssassin).find((p) => p.listId === "assassin")!;
    expect(asnProg.caster).toBe("arcane");
    expect(asnProg.casting).toBe("spontaneous");
    expect(asnProg.maxUnlockedCircle).toBe(2);

    // Assassino aprende Invisibilidade (2º círculo na lista de Assassino!)
    const learnInvis = applyGrimoireCommand(evilAssassin, {
      action: "learn",
      spellId: "invisibility",
      listId: "assassin",
    });
    expect(learnInvis.ok).toBe(true);
    // combatantFromBuild não falha com lista própria de prestígio
    const asnCombatant = combatantFromBuild(evilAssassin, { x: 1, y: 1 });
    expect(asnCombatant.sneakAttackDice).toBe(3 + 2); // Ladino 5 (+3d6) + Assassino 3 (+2d6)

    // Algoz (Guerreiro 6 / Algoz 4, Car 16/+3): Bênção Sombria soma +3 nos 3 saves + lista divina própria
    const blackguard: CharacterBuild = {
      ...baseHero,
      classId: "fighter",
      level: 10,
      alignment: "LM",
      baseScores: { str: 16, dex: 12, con: 14, int: 10, wis: 14, cha: 16 },
      skillRanks: { hide: 5, knowledge: 2 },
      feats: ["power-attack", "cleave", "improved-sunder"],
      weaponId: "greatsword",
      classes: [
        { classId: "fighter", level: 6 },
        { classId: "blackguard", level: 4 },
      ],
    };
    const bgSummary = summarizeBuild(blackguard);
    // Fort base: Fighter 6 (+5) + Blackguard 4 (+4) = 9; Con +2; Bênção Sombria +3 => 14
    expect(bgSummary.saves.fort).toBe(14);
    expect(multiclassSneakDice(blackguard)).toBe(1);
    const bgPrep = applyGrimoireCommand(blackguard, {
      action: "prepare",
      spellId: "cause-fear",
      listId: "blackguard",
    });
    expect(bgPrep.ok).toBe(true);
  });

  test("Passivos e requisitos de Discípulo do Dragão, Duelista, Defensor Anão, Dançarino das Sombras, Arqueiro Arcano e Hierofante", () => {
    // Discípulo do Dragão 10 (Feiticeiro 5 / Discípulo 10): +8 For, +2 Con, +2 Int, +2 Car, +4 Nat AC
    const dd15: CharacterBuild = {
      ...baseHero,
      classId: "sorcerer",
      level: 15,
      baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 16 },
      classes: [
        { classId: "sorcerer", level: 5 },
        { classId: "dragon-disciple", level: 10 },
      ],
    };
    const ddSummary = summarizeBuild(dd15);
    expect(ddSummary.scores.str).toBe(22);
    expect(ddSummary.scores.con).toBe(16);
    expect(ddSummary.scores.int).toBe(12);
    expect(ddSummary.scores.cha).toBe(18);
    expect(ddSummary.naturalArmor).toBe(4);

    // Duelista 5 sem armadura (Int 16/+3) -> +3 CA (Defesa Astuta)
    const duelist: CharacterBuild = {
      ...baseHero,
      classId: "fighter",
      level: 11,
      baseScores: { str: 12, dex: 16, con: 12, int: 16, wis: 10, cha: 10 },
      feats: ["dodge", "mobility", "weapon-finesse"],
      skillRanks: { perform: 3, tumble: 5 },
      weaponId: "rapier",
      armorId: null,
      shieldId: null,
      classes: [
        { classId: "fighter", level: 6 },
        { classId: "duelist", level: 5 },
      ],
    };
    // 10 + 3 (Des) + 1 (Esquiva) + 3 (Defesa Astuta) = 17
    expect(summarizeBuild(duelist).ac).toBe(17);

    // Defensor Anão exige raça dwarf + Leal + BBA +7
    const humanDefenderCandidate: CharacterBuild = {
      ...baseHero,
      raceId: "human",
      classId: "fighter",
      level: 7,
      alignment: "LB",
      feats: ["dodge", "endurance", "toughness"],
    };
    expect(checkPrestigeRequirements(humanDefenderCandidate, "dwarven-defender").eligible).toBe(false);
    const dwarfCandidate: CharacterBuild = { ...humanDefenderCandidate, raceId: "dwarf" };
    expect(checkPrestigeRequirements(dwarfCandidate, "dwarven-defender").eligible).toBe(true);

    // Dançarino das Sombras 2 -> Evasão + Esquiva Sobrenatural
    const sd: CharacterBuild = {
      ...baseHero,
      classId: "fighter",
      level: 9,
      classes: [
        { classId: "fighter", level: 7 },
        { classId: "shadowdancer", level: 2 },
      ],
    };
    const sdCombatant = combatantFromBuild(sd, { x: 1, y: 1 });
    expect(sdCombatant.evasion).toBe(true);
    expect(sdCombatant.uncannyDodge).toBe(true);

    // Arqueiro Arcano exige elf/half-elf + BBA +6 + 3 talentos + 1º círculo arcano
    const archer: CharacterBuild = {
      ...baseHero,
      raceId: "elf",
      classId: "fighter",
      level: 7,
      feats: ["point-blank-shot", "precise-shot", "weapon-focus"],
      classes: [
        { classId: "fighter", level: 6 },
        { classId: "wizard", level: 1 },
      ],
    };
    expect(checkPrestigeRequirements(archer, "arcane-archer").eligible).toBe(true);

    // Hierofante 5: soma +5 ao Nível de Conjurador divino sem adicionar espaços novos
    const hierophant: CharacterBuild = {
      ...baseHero,
      classId: "cleric",
      level: 18,
      classes: [
        { classId: "cleric", level: 13 },
        { classId: "hierophant", level: 5 },
      ],
    };
    const clrProg = effectiveCasterProgressions(hierophant).find((p) => p.listId === "cleric")!;
    expect(clrProg.effectiveTableLevel).toBe(13);
    expect(clrProg.casterLevel).toBe(18);
  });

  test("valida especialidades específicas de Conhecimento nas Classes de Prestígio e preserva saves legados", () => {
    // Teurgo Místico exige Arcano 6 E Religião 6 — ter só Arcano 6 não basta!
    const onlyArcana: CharacterBuild = {
      ...baseHero,
      level: 6,
      skillRanks: { "knowledge-arcana": 6, spellcraft: 6 },
      classes: [
        { classId: "wizard", level: 3 },
        { classId: "cleric", level: 3 },
      ],
    };
    const theurgeMissing = checkPrestigeRequirements(onlyArcana, "mystic-theurge");
    expect(theurgeMissing.eligible).toBe(false);
    expect(theurgeMissing.missing).toContain("Perícia Conhecimento (Religião): 6 grad. (atual: 0)");

    const bothTheurge: CharacterBuild = {
      ...onlyArcana,
      skillRanks: { "knowledge-arcana": 6, "knowledge-religion": 6 },
    };
    expect(checkPrestigeRequirements(bothTheurge, "mystic-theurge").eligible).toBe(true);

    // Mestre do Conhecimento exige 2 especialidades distintas de Conhecimento com 10 grad. cada
    const loremasterBase: CharacterBuild = {
      ...baseHero,
      level: 7,
      feats: ["skill-focus"],
      skillFocusId: "knowledge-arcana",
      classes: [{ classId: "wizard", level: 7 }],
    };
    const oneKnowledge = checkPrestigeRequirements(
      { ...loremasterBase, skillRanks: { "knowledge-arcana": 10 } },
      "loremaster",
    );
    expect(oneKnowledge.eligible).toBe(false);
    expect(oneKnowledge.missing[0]).toContain("2 perícias de Conhecimento com 10 grad. cada (atual: 1/2)");

    expect(
      checkPrestigeRequirements(
        { ...loremasterBase, skillRanks: { "knowledge-arcana": 10, "knowledge-planes": 10 } },
        "loremaster",
      ).eligible,
    ).toBe(true);

    // Algoz exige Conhecimento (Religião) 2 e Furtividade 5 (Guerreiro 7 atinge limite cruzado 5)
    const bgBase: CharacterBuild = {
      ...baseHero,
      classId: "fighter",
      level: 7,
      alignment: "LM",
      feats: ["power-attack", "cleave", "improved-sunder"],
      classes: [{ classId: "fighter", level: 7 }],
    };
    expect(
      checkPrestigeRequirements(
        { ...bgBase, skillRanks: { hide: 5, "knowledge-arcana": 2 } },
        "blackguard",
      ).eligible,
    ).toBe(false);
    expect(
      checkPrestigeRequirements(
        { ...bgBase, skillRanks: { hide: 5, "knowledge-religion": 2 } },
        "blackguard",
      ).eligible,
    ).toBe(true);

    // Andarilho do Horizonte exige Conhecimento (Geografia) 8
    const hwBase: CharacterBuild = {
      ...baseHero,
      classId: "ranger",
      level: 5,
      feats: ["endurance"],
      classes: [{ classId: "ranger", level: 5 }],
    };
    expect(
      checkPrestigeRequirements({ ...hwBase, skillRanks: { "knowledge-nature": 8 } }, "horizon-walker")
        .eligible,
    ).toBe(false);
    expect(
      checkPrestigeRequirements(
        { ...hwBase, skillRanks: { "knowledge-geography": 8 } },
        "horizon-walker",
      ).eligible,
    ).toBe(true);
  });

  test("Inquisidor da Igreja (Complete Divine): requisitos, +10/10 divino e Domínio da Inquisição automático", () => {
    const cleric3Lg: CharacterBuild = {
      ...baseHero,
      classId: "cleric",
      level: 3,
      alignment: "LB",
      baseScores: { str: 12, dex: 10, con: 14, int: 14, wis: 18, cha: 14 },
      skillRanks: {
        "knowledge-arcana": 4,
        "knowledge-religion": 4,
        spellcraft: 4,
      },
      feats: ["extend-spell", "persistent-spell", "divine-metamagic"],
      weaponId: "mace",
      classes: [{ classId: "cleric", level: 3 }],
    };

    // Clérigo 3 LB com Arcano 4, Religião 4, Identificar Magia 4, Vontade base +3 e 2º círculo divino -> elegível!
    expect(checkPrestigeRequirements(cleric3Lg, "church-inquisitor").eligible).toBe(true);
    // LN também é permitido; NB é bloqueado
    expect(
      checkPrestigeRequirements({ ...cleric3Lg, alignment: "LN" }, "church-inquisitor").eligible,
    ).toBe(true);
    expect(
      checkPrestigeRequirements({ ...cleric3Lg, alignment: "NB" }, "church-inquisitor").eligible,
    ).toBe(false);
    // Clérigo 2 só tem 1º círculo divino -> bloqueado
    expect(
      checkPrestigeRequirements(
        { ...cleric3Lg, level: 2, classes: [{ classId: "cleric", level: 2 }] },
        "church-inquisitor",
      ).eligible,
    ).toBe(false);
    // Faltar Conhecimento (Arcano) bloqueia
    expect(
      checkPrestigeRequirements(
        { ...cleric3Lg, skillRanks: { "knowledge-religion": 4, spellcraft: 4 } },
        "church-inquisitor",
      ).eligible,
    ).toBe(false);

    // Adiciona 1º nível via comando de servidor
    const step1 = applyClassLevelCommand(cleric3Lg, {
      action: "add-level",
      classId: "church-inquisitor",
    });
    expect(step1.ok).toBe(true);
    if (!step1.ok) return;
    expect(formatClassSummaryPt(step1.build)).toBe("Clérigo 3 / Inquisidor da Igreja 1");
    expect(effectiveDomains(step1.build)).toContain("domain:inquisition");

    // Não permite remover nível de Clérigo se quebrar requisito de 2º círculo divino
    expect(
      applyClassLevelCommand(step1.build, { action: "remove-level", classId: "cleric" }).ok,
    ).toBe(false);

    // Clérigo 3 / Inquisidor da Igreja 10: BBA +9, Fort +6, Ref +4, Von +10, NC divino 13 (7º círculo)
    const inquisitor13: CharacterBuild = {
      ...cleric3Lg,
      level: 13,
      classes: [
        { classId: "cleric", level: 3 },
        { classId: "church-inquisitor", level: 10 },
      ],
    };
    expect(multiclassBab(inquisitor13)).toBe(2 + 7);
    expect(multiclassBaseSaves(inquisitor13)).toEqual({ fort: 6, ref: 4, will: 10 });
    const clrProg = effectiveCasterProgressions(inquisitor13).find((p) => p.listId === "cleric")!;
    expect(clrProg.effectiveTableLevel).toBe(13);
    expect(clrProg.casterLevel).toBe(13);
    expect(clrProg.maxUnlockedCircle).toBe(7);

    // Domínio da Inquisição automático permite preparar Detect Thoughts (3º círculo via domain:inquisition)
    const prepInq = applyGrimoireCommand(inquisitor13, {
      action: "prepare",
      spellId: "detect-thoughts",
      listId: "cleric",
    });
    expect(prepInq.ok).toBe(true);
    expect(dailyGrimoireSlots(inquisitor13, "cleric")[3]).toBeGreaterThanOrEqual(4);
  });

  test("Servo Radiante de Pelor (Complete Divine): requisitos, +10/10 divino, Expulsão Maior, Aura de Proteção e 3º domínio", () => {
    const cleric6Ng: CharacterBuild = {
      ...baseHero,
      classId: "cleric",
      level: 6,
      alignment: "NB",
      baseScores: { str: 12, dex: 10, con: 14, int: 10, wis: 18, cha: 16 },
      skillRanks: { heal: 5, "knowledge-religion": 9 },
      feats: ["extra-turning", "extend-spell", "persistent-spell", "divine-metamagic"],
      domains: ["domain:sun", "domain:healing"],
      weaponId: "mace",
      bag: ["greatsword"],
      classes: [{ classId: "cleric", level: 6 }],
    };

    // Clérigo 6 NB com Domínio do Sol, Expulsão Adicional, Cura 5, Religião 9, Vontade base +5 -> elegível!
    expect(checkPrestigeRequirements(cleric6Ng, "radiant-servant-of-pelor").eligible).toBe(true);

    // Sem Domínio do Sol -> bloqueado!
    const noSun = checkPrestigeRequirements(
      { ...cleric6Ng, domains: ["domain:healing", "domain:good"] },
      "radiant-servant-of-pelor",
    );
    expect(noSun.eligible).toBe(false);
    expect(noSun.missing).toContain("Acesso ao Domínio do Sol");

    // Tendência diferente de NB -> bloqueado!
    expect(
      checkPrestigeRequirements({ ...cleric6Ng, alignment: "LB" }, "radiant-servant-of-pelor")
        .eligible,
    ).toBe(false);

    // Sem Expulsão Adicional -> bloqueado!
    expect(
      checkPrestigeRequirements(
        { ...cleric6Ng, feats: ["extend-spell"] },
        "radiant-servant-of-pelor",
      ).eligible,
    ).toBe(false);

    // Clérigo 5 tem Vontade base +4 (< +5) -> bloqueado!
    expect(
      checkPrestigeRequirements(
        { ...cleric6Ng, level: 5, classes: [{ classId: "cleric", level: 5 }] },
        "radiant-servant-of-pelor",
      ).eligible,
    ).toBe(false);

    // Adiciona 1º nível -> ganha Expulsão Maior Adicional (3 + Car +3 = 6/dia) e armas marciais
    const step1 = applyClassLevelCommand(cleric6Ng, {
      action: "add-level",
      classId: "radiant-servant-of-pelor",
    });
    expect(step1.ok).toBe(true);
    if (!step1.ok) return;
    expect(formatClassSummaryPt(step1.build)).toBe("Clérigo 6 / Servo Radiante de Pelor 1");
    expect(summarizeBuild(step1.build).greaterTurningPerDay).toBe(6); // 3 + Car (+3)
    expect(equipItem(step1.build, "greatsword").ok).toBe(true); // Proficiência marcial do Servo Radiante

    // Não permite remover Domínio do Sol enquanto possui níveis em Servo Radiante de Pelor
    const dropSun = applyGrimoireCommand(step1.build, {
      action: "set-domains",
      domains: ["domain:healing", "domain:good"],
    });
    expect(dropSun.ok).toBe(false);

    // Nível 3 de Servo Radiante -> Aura de Proteção (+2 moral em Vontade)
    const rsop3: CharacterBuild = {
      ...cleric6Ng,
      level: 9,
      classes: [
        { classId: "cleric", level: 6 },
        { classId: "radiant-servant-of-pelor", level: 3 },
      ],
    };
    const rsop3Summary = summarizeBuild(rsop3);
    // Will base: Cleric 6 (+5) + RSoP 3 (+3) = 8; Wis +4; Aura de Proteção +2 => 14
    expect(rsop3Summary.saves.will).toBe(14);
    expect(rsop3Summary.saveParts.will).toContainEqual({ label: "Aura de Proteção", value: 2 });
    expect(combatantFromBuild(rsop3, { x: 1, y: 1 }).saves.will).toBe(14);
    expect(maxSelectableDomains(rsop3)).toBe(2);

    // Nível 5 de Servo Radiante -> Domínio Adicional (permite 3º domínio, incluindo Glória ou Purificação)
    const rsop5: CharacterBuild = {
      ...cleric6Ng,
      level: 11,
      classes: [
        { classId: "cleric", level: 6 },
        { classId: "radiant-servant-of-pelor", level: 5 },
      ],
    };
    expect(maxSelectableDomains(rsop5)).toBe(3);
    const withGlory = applyGrimoireCommand(rsop5, {
      action: "set-domains",
      domains: ["domain:sun", "domain:healing", "domain:glory"],
    });
    expect(withGlory.ok).toBe(true);
    if (!withGlory.ok) return;

    // Pode preparar magia do Domínio da Glória (ex.: bless-weapon no 2º círculo)
    const prepGlory = applyGrimoireCommand(withGlory.build, {
      action: "prepare",
      spellId: "bless-weapon",
      listId: "cleric",
    });
    expect(prepGlory.ok).toBe(true);

    // Não permite remover o 5º nível de Servo Radiante antes de reduzir o 3º domínio / Domínio da Glória
    const drop5th = applyClassLevelCommand(withGlory.build, {
      action: "remove-level",
      classId: "radiant-servant-of-pelor",
    });
    expect(drop5th.ok).toBe(false);

    // Nível 10 de Servo Radiante (Clérigo 6 / Servo Radiante 10): NC divino 16 (8º círculo), BBA +11, Fort +12, Ref +5, Von +12
    const rsop10: CharacterBuild = {
      ...cleric6Ng,
      level: 16,
      classes: [
        { classId: "cleric", level: 6 },
        { classId: "radiant-servant-of-pelor", level: 10 },
      ],
    };
    expect(multiclassBab(rsop10)).toBe(4 + 7);
    expect(multiclassBaseSaves(rsop10)).toEqual({ fort: 12, ref: 5, will: 12 });
    const rsopProg = effectiveCasterProgressions(rsop10).find((p) => p.listId === "cleric")!;
    expect(rsopProg.effectiveTableLevel).toBe(16);
    expect(rsopProg.casterLevel).toBe(16);
    expect(rsopProg.maxUnlockedCircle).toBe(8);
  });
});
