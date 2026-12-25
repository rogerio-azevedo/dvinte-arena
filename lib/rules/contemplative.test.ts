import { describe, expect, test } from "vitest";
import { getPrestigeClass } from "@/lib/data/srd";
import { alignmentRestrictionForBuild } from "@/lib/game/alignment";
import {
  combatantFromBuild,
  defaultSpellsForClass,
  summarizeBuild,
  validateBuild,
} from "@/lib/game/build-character";
import { equipmentForSave } from "@/lib/game/equipment-guard";
import { hasTurnUndead } from "@/lib/game/feats";
import {
  applyHeroVitalsToCombatant,
  extractHeroVitals,
} from "@/lib/game/gm-campaign/engine";
import {
  checkPrestigeRequirements,
  describePrestigeClassSupport,
  effectiveCasterProgressions,
  effectiveDomains,
  maxSelectableDomains,
  multiclassBab,
  multiclassBaseSaves,
  multiclassClassSkills,
  multiclassHitPoints,
  multiclassProficiencies,
} from "@/lib/game/multiclass";
import { resolveHighestApplicableDr } from "@/lib/rules/ability-damage";
import { resolveSavingThrow } from "@/lib/rules/checks";
import {
  applyAction,
  currentActor,
  getLegalActions,
  startCombat,
} from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import {
  hasCondition,
  isImmuneToCriticalHits,
  isImmuneToNonlethal,
  isImmuneToStun,
} from "@/lib/rules/conditions";
import {
  CONTEMPLATIVE_RITUAL_ID,
  contemplativeUnlockedFeatures,
} from "@/lib/rules/contemplative";
import { createRng } from "@/lib/rules/dice";
import type { ArenaMap, AttackProfile, CharacterBuild } from "@/lib/rules/types";
import { applyClassLevelCommand } from "@/lib/server/classes";
import { compileAndValidateCharacterBlueprint } from "@/lib/server/gm-copilot/character-build";
import { queryCharacterCatalog } from "@/lib/server/gm-copilot/character-catalog";
import { applyGrimoireCommand, dailyGrimoireSlots } from "@/lib/server/grimoire";
import { sanitizeOfficialPlayableBuild } from "@/lib/server/arena-sandbox/snapshot";
import { cloneCharacterForCampaign, isValidCampaignHero } from "@/lib/campaign/party";

const OPEN_MAP: ArenaMap = { width: 14, height: 10, walls: [] };

const MUNDANE_CLUB: AttackProfile = {
  id: "club",
  name: "Clava",
  kind: "melee",
  damage: "1d8",
  damageType: "bludgeoning",
  critRange: 20,
  critMultiplier: 2,
  rangeIncrement: 0,
  reachFeet: 5,
  attackBonus: 20,
  damageBonus: 14,
};

const MAGIC_LONGSWORD: AttackProfile = {
  id: "plus1-longsword",
  name: "Espada longa +1",
  kind: "melee",
  damage: "1d8",
  damageType: "slashing",
  critRange: 19,
  critMultiplier: 2,
  rangeIncrement: 0,
  reachFeet: 5,
  attackBonus: 20,
  damageBonus: 15,
  magical: true,
};

const POISON_BITE: AttackProfile = {
  id: "venom-bite",
  name: "Mordida Venenosa",
  kind: "melee",
  damage: "1d4",
  damageType: "piercing",
  critRange: 20,
  critMultiplier: 2,
  rangeIncrement: 0,
  reachFeet: 5,
  attackBonus: 25,
  damageBonus: 0,
};

function makeCleric10Pelor(overrides: Partial<CharacterBuild> = {}): CharacterBuild {
  return {
    id: "hero-contemplative-test",
    name: "Aurelio",
    raceId: "human",
    classId: "cleric",
    level: 10,
    classes: [{ classId: "cleric", level: 10 }],
    deityId: "pelor",
    domains: ["domain:sun", "domain:healing"],
    alignment: "NB",
    pointBuyBudget: 25,
    baseScores: { str: 10, dex: 10, con: 14, int: 10, wis: 16, cha: 12 },
    levelScores: { wis: 2 },
    skillRanks: {
      "knowledge-religion": 13,
      concentration: 13,
      heal: 5,
    },
    feats: ["extra-turning", "extend-spell", "persistent-spell", "divine-metamagic", "iron-will"],
    divineMetamagicFeatId: "extend-spell",
    weaponId: "mace",
    armorId: "chain-shirt",
    shieldId: "heavy-steel",
    spells: [],
    xp: 45000,
    goldCp: 0,
    gmApprovedRituals: [CONTEMPLATIVE_RITUAL_ID],
    ...overrides,
  };
}

describe("Contemplativo (Complete Divine, pp. 30–32) — catálogo, pré-requisitos e política GM", () => {
  test("registra tabela 2–6 canônica, metadados Complete Divine e catálogo MCP", () => {
    const def = getPrestigeClass("contemplative");
    expect(def).not.toBeNull();
    expect(def!.name).toBe("Contemplativo");
    expect(def!.aliases).toEqual(expect.arrayContaining(["Contemplative", "Contemplativo"]));
    expect(def!.editionScope).toBe("dvinte-variant");
    expect(def!.sourceLabelPt).toBe("Complete Divine");
    expect(def!.sourceRefPt).toBe("pp. 30–32");
    expect(def!.maxLevels).toBe(10);
    expect(def!.hitDie).toBe(6);
    expect(def!.bab).toBe("half");
    expect(def!.fort).toBe("poor");
    expect(def!.ref).toBe("poor");
    expect(def!.will).toBe("good");
    expect(def!.skillPoints).toBe(2);
    expect(def!.weaponProficiency).toBeUndefined();
    expect(def!.armorProficiency).toBeUndefined();
    expect(def!.shield).toBeUndefined();
    expect(def!.spellcastingAdvancement).toBe("full-divine");
    expect(def!.requirements.alignment).toBeUndefined();
    expect(def!.requirements.requiresGmRitualApproval?.id).toBe(CONTEMPLATIVE_RITUAL_ID);
    expect(def!.classSkills).toEqual([
      "concentration",
      "craft",
      "diplomacy",
      "heal",
      "intimidate",
      "knowledge-religion",
      "profession",
      "sense-motive",
      "spellcraft",
    ]);

    const support = describePrestigeClassSupport(def!);
    expect(support.tier).toBe("executable");
    expect(support.summaryPt).toContain("Corpo Eterno em ficha/mesa");

    const catalog = queryCharacterCatalog({
      category: "prestige_classes",
      search: "contemplat",
      onlyExecutable: false,
      limit: 20,
    }) as { items: Array<{ id: string; sourceLabelPt?: string; sourceRefPt?: string }> };
    expect(catalog.items.some((i) => i.id === "contemplative")).toBe(true);
    const entry = catalog.items.find((i) => i.id === "contemplative")!;
    expect(entry.sourceLabelPt).toBe("Complete Divine");
    expect(entry.sourceRefPt).toBe("pp. 30–32");
  });

  test("rejeita entradas inválidas (Religião 12, entrada precoce nv 9, arcano não-divino, sem contato aprovado) e preserva restrição LB/LN do Inquisidor", () => {
    const validEntry = makeCleric10Pelor();
    expect(checkPrestigeRequirements(validEntry, "contemplative").eligible).toBe(true);

    // 1) Conhecimento (Religião) 12 -> bloqueado
    const rel12 = makeCleric10Pelor({
      skillRanks: { "knowledge-religion": 12, concentration: 13 },
    });
    const rel12Check = checkPrestigeRequirements(rel12, "contemplative");
    expect(rel12Check.eligible).toBe(false);
    expect(rel12Check.missing.some((m) => m.includes("Conhecimento (Religião)"))).toBe(true);

    // 2) Entrada precoce no nível 9 (Clérigo 9 tentando entrar como 10º nível -> máx. de classe na entrada é 12 < 13)
    const cleric9 = makeCleric10Pelor({
      level: 9,
      classes: [{ classId: "cleric", level: 9 }],
      skillRanks: { "knowledge-religion": 13 },
    });
    const earlyCheck = checkPrestigeRequirements(cleric9, "contemplative");
    expect(earlyCheck.eligible).toBe(false);
    expect(earlyCheck.missing.some((m) => m.includes("antes da entrada"))).toBe(true);

    // 3) Não conjurador divino (Mago 10 com 13 graduações em Religião e contato aprovado) -> bloqueado
    const wizard10 = makeCleric10Pelor({
      classId: "wizard",
      classes: [{ classId: "wizard", level: 10 }],
      domains: undefined,
      deityId: undefined,
    });
    const wizCheck = checkPrestigeRequirements(wizard10, "contemplative");
    expect(wizCheck.eligible).toBe(false);
    expect(wizCheck.missing.some((m) => m.includes("magias divinas de 1º círculo"))).toBe(true);

    // 4) Sem aprovação narrativa do Mestre (ausente ou ritual de outra classe) -> bloqueado
    const noRitual = makeCleric10Pelor({ gmApprovedRituals: undefined });
    expect(checkPrestigeRequirements(noRitual, "contemplative").eligible).toBe(false);
    const wrongRitual = makeCleric10Pelor({ gmApprovedRituals: ["starmetal-infusion"] });
    expect(checkPrestigeRequirements(wrongRitual, "contemplative").eligible).toBe(false);

    // 5) Tendência NB válida para Contemplativo isolado, mas NÃO revoga LB/LN do Inquisidor da Igreja existente
    expect(
      checkPrestigeRequirements(makeCleric10Pelor({ alignment: "NB" }), "contemplative").eligible,
    ).toBe(true);
    expect(
      checkPrestigeRequirements(makeCleric10Pelor({ alignment: "CM", deityId: undefined, domains: ["domain:chaos", "domain:evil"] }), "contemplative").eligible,
    ).toBe(true);

    const inquisitorWithContemplative = makeCleric10Pelor({
      level: 11,
      alignment: "NB",
      classes: [
        { classId: "cleric", level: 7 },
        { classId: "church-inquisitor", level: 3 },
        { classId: "contemplative", level: 1 },
      ],
    });
    expect(alignmentRestrictionForBuild(inquisitorWithContemplative, "NB")).toContain(
      "Inquisidor da Igreja",
    );
    expect(validateBuild(inquisitorWithContemplative).some((e) => e.includes("Inquisidor"))).toBe(
      true,
    );
  });

  test("política de aprovação narrativa: usuário comum/wizard não auto-aprova; apenas Mestre/MCP autorizado", () => {
    const baseCleric = makeCleric10Pelor({ gmApprovedRituals: undefined });

    // 1) Criação avulsa pelo jogador tentando injetar gmApprovedRituals -> bloqueada
    const createAttempt = equipmentForSave(
      null,
      { ...baseCleric, level: 1, classes: [{ classId: "cleric", level: 1 }], goldCp: 10000, gmApprovedRituals: [CONTEMPLATIVE_RITUAL_ID] },
    );
    expect(createAttempt.ok).toBe(false);
    if (!createAttempt.ok) {
      expect(createAttempt.error).toMatch(/autorização.*Mestre/i);
    }

    // 2) Atualização de ficha existente pelo jogador não altera gmApprovedRituals (preservado read-only)
    const updateAttempt = equipmentForSave(baseCleric, {
      ...baseCleric,
      gmApprovedRituals: [CONTEMPLATIVE_RITUAL_ID],
    });
    expect(updateAttempt.ok).toBe(true);
    if (updateAttempt.ok) {
      expect(updateAttempt.build.gmApprovedRituals).toBeUndefined();
    }

    // 3) Comando de classe set-ritual-approval bloqueado com 403 para jogador comum
    const playerRitualRes = applyClassLevelCommand(baseCleric, {
      action: "set-ritual-approval",
      ritualId: CONTEMPLATIVE_RITUAL_ID,
      approved: true,
    });
    expect(playerRitualRes.ok).toBe(false);
    if (!playerRitualRes.ok) {
      expect(playerRitualRes.status).toBe(403);
    }

    // 4) GM da campanha aprova ritual auditado -> libera entrada em Contemplativo; revogação bloqueada enquanto classe ativa
    const gmApprove = applyClassLevelCommand(
      baseCleric,
      { action: "set-ritual-approval", ritualId: CONTEMPLATIVE_RITUAL_ID, approved: true },
      { allowGmRitualApproval: true },
    );
    expect(gmApprove.ok).toBe(true);
    if (!gmApprove.ok) return;
    expect(gmApprove.build.gmApprovedRituals).toEqual([CONTEMPLATIVE_RITUAL_ID]);

    const addLvl1 = applyClassLevelCommand(gmApprove.build, {
      action: "add-level",
      classId: "contemplative",
    });
    expect(addLvl1.ok).toBe(true);
    if (!addLvl1.ok) return;

    const revokeWhileActive = applyClassLevelCommand(
      addLvl1.build,
      { action: "set-ritual-approval", ritualId: CONTEMPLATIVE_RITUAL_ID, approved: false },
      { allowGmRitualApproval: true },
    );
    expect(revokeWhileActive.ok).toBe(false);

    // 5) MCP Blueprint: rejeita gmApprovedRituals sem autorização GM e rejeita ID desconhecido
    const blueprint = {
      name: "Vespera",
      mode: "custom" as const,
      raceId: "human",
      classId: "cleric",
      level: 11,
      classes: [
        { classId: "cleric", level: 10 },
        { classId: "contemplative", level: 1 },
      ],
      deityId: "pelor",
      domains: ["domain:sun", "domain:healing", "domain:good"],
      alignment: "NB" as const,
      pointBuyBudget: 25 as const,
      baseScores: { str: 10, dex: 10, con: 14, int: 10, wis: 16, cha: 11 },
      levelScores: { wis: 2 },
      skillRanks: { "knowledge-religion": 13, concentration: 14, heal: 14, diplomacy: 1 },
      feats: ["extra-turning", "extend-spell", "persistent-spell", "divine-metamagic", "iron-will"],
      divineMetamagicFeatId: "extend-spell",
      weaponId: "mace",
      armorId: "chain-shirt",
      shieldId: "heavy-steel",
      gmApprovedRituals: [CONTEMPLATIVE_RITUAL_ID],
    };

    const unauthMcp = compileAndValidateCharacterBlueprint(blueprint, { seed: 401 });
    expect(unauthMcp.valid).toBe(false);
    expect(unauthMcp.errors.some((e) => e.code === "GM_RITUAL_APPROVAL_NOT_AUTHORIZED")).toBe(true);

    const unknownRitualMcp = compileAndValidateCharacterBlueprint(
      { ...blueprint, gmApprovedRituals: ["ritual-falso"] },
      { seed: 402, allowGmRitualApproval: true },
    );
    expect(unknownRitualMcp.valid).toBe(false);
    expect(unknownRitualMcp.errors.some((e) => e.code === "UNKNOWN_GM_RITUAL")).toBe(true);

    const authMcp = compileAndValidateCharacterBlueprint(blueprint, {
      seed: 403,
      allowGmRitualApproval: true,
    });
    expect(authMcp.valid, JSON.stringify(authMcp.errors)).toBe(true);
    expect(authMcp.build?.domains).toEqual(["domain:sun", "domain:healing", "domain:good"]);
  });
});

describe("Contemplativo — composição legal, domínios, slots, conjuração e Turn Undead", () => {
  test("Clérigo 6 / Servo Radiante 6 / Contemplativo 1 (NB, Pelor): PV, BBA, saves, 4 domínios, NC 13 (7º círculo), 1 slot domínio/círculo, sem ganho extra de Turn Undead", () => {
    const preContemplative = makeCleric10Pelor({
      level: 12,
      classes: [
        { classId: "cleric", level: 6 },
        { classId: "radiant-servant-of-pelor", level: 6 },
      ],
      domains: ["domain:sun", "domain:healing", "domain:glory"],
      baseScores: { str: 10, dex: 10, con: 14, int: 10, wis: 16, cha: 14 },
      levelScores: { wis: 3 }, // SAB 19 -> acessa 7º círculo no NC 13
      skillRanks: { "knowledge-religion": 13, heal: 5, concentration: 12 },
    });

    expect(checkPrestigeRequirements(preContemplative, "contemplative").eligible).toBe(true);
    const turnBefore = summarizeBuild(preContemplative).turnUndeadPerDay;
    const greaterTurnBefore = summarizeBuild(preContemplative).greaterTurningPerDay;

    const added = applyClassLevelCommand(preContemplative, {
      action: "add-level",
      classId: "contemplative",
    });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const hero13 = added.build;

    // BBA: Clérigo 6 (+4) + RSoP 6 (+4) + Contemplativo 1 (+0) = +8
    expect(multiclassBab(hero13)).toBe(8);
    // Saves base: Fort 5+5+0=10, Ref 2+2+0=4, Will 5+5+2=12 (+2 Aura de Proteção na ficha)
    expect(multiclassBaseSaves(hero13)).toEqual({ fort: 10, ref: 4, will: 12 });
    // PV: Clérigo 1 (8+2=10) + Clérigo 2..6 (5*(5+2)=35) + RSoP 1..6 (6*(4+2)=36) + Contemplativo 1 (4+2=6) = 87
    expect(multiclassHitPoints(hero13, 2, 0)).toBe(87);
    // Proficiências: Contemplativo não concede novas proficiências
    expect(multiclassProficiencies(hero13).weaponProficiency).toBe("martial"); // de RSoP
    // Perícias de classe incluem Intimidar (de Contemplativo)
    expect(multiclassClassSkills(hero13).has("intimidate")).toBe(true);

    // Turn Undead e Greater Turning NÃO aumentam ao entrar em Contemplativo
    const sum13 = summarizeBuild(hero13);
    expect(hasTurnUndead(hero13)).toBe(true);
    expect(sum13.turnUndeadPerDay).toBe(turnBefore);
    expect(sum13.greaterTurningPerDay).toBe(greaterTurnBefore);

    // Conjuração divina: NC 13, 7º círculo desbloqueado (SAB 19 >= 17)
    const clrProg = effectiveCasterProgressions(hero13).find((p) => p.listId === "cleric")!;
    expect(clrProg.effectiveTableLevel).toBe(13);
    expect(clrProg.casterLevel).toBe(13);
    expect(clrProg.maxUnlockedCircle).toBe(7);

    // Domínios selecionáveis: 2 (Clérigo) + 1 (RSoP 5) + 1 (Contemplativo 1) = 4
    expect(maxSelectableDomains(hero13)).toBe(4);
    const set4 = applyGrimoireCommand(hero13, {
      action: "set-domains",
      domains: ["domain:sun", "domain:healing", "domain:glory", "domain:good"],
    });
    expect(set4.ok).toBe(true);
    if (!set4.ok) return;

    // Rejeita duplicata
    const dup = applyGrimoireCommand(hero13, {
      action: "set-domains",
      domains: ["domain:sun", "domain:healing", "domain:glory", "domain:sun"],
    });
    expect(dup.ok).toBe(true); // set-domains deduplica; validateBuild rejeita array duplicado:
    expect(
      validateBuild({
        ...hero13,
        domains: ["domain:sun", "domain:healing", "domain:glory", "domain:sun"],
      }).some((e) => e.includes("domínios diferentes")),
    ).toBe(true);

    // Rejeita domínio fora de Pelor (ex.: Magia / Spell ou Viagem)
    const nonPelor = applyGrimoireCommand(hero13, {
      action: "set-domains",
      domains: ["domain:sun", "domain:healing", "domain:glory", "domain:magic"],
    });
    expect(nonPelor.ok).toBe(false);
    if (!nonPelor.ok) {
      expect(nonPelor.error).toContain("Pelor");
    }

    // Rejeita 5º domínio no Contemplativo 1 (só libera 5º no Contemplativo 6)
    const fiveTooEarly = applyGrimoireCommand(hero13, {
      action: "set-domains",
      domains: ["domain:sun", "domain:healing", "domain:glory", "domain:good", "domain:strength"],
    });
    expect(fiveTooEarly.ok).toBe(false);

    // Slots por círculo NÃO aumentam por quantidade de domínios (sempre +1 slot de domínio por círculo)
    // Clérigo tabela nv 13: [6, 5, 5, 4, 4, 3, 2, 1]; SAB 19 (+4): bonus [+1,+1,+1,+1,0,0,0]; domínio: +1 em 1º..7º
    const slotsWith3 = dailyGrimoireSlots(hero13, "cleric");
    const slotsWith4 = dailyGrimoireSlots(set4.build, "cleric");
    expect(slotsWith4).toEqual(slotsWith3);
    expect(slotsWith4[7]).toBe(1 + 0 + 1); // 1 base + 0 bonus (SAB 19=+4) + 1 domínio = 2

    // Preparar 7º círculo com SAB 19 passa; com SAB 16 bloqueia 7º e mantém até 6º círculo
    const prep7Ok = applyGrimoireCommand(set4.build, {
      action: "prepare",
      spellId: "sunbeam",
      listId: "cleric",
      domainSlot: true,
    });
    expect(prep7Ok.ok).toBe(true);

    const lowWisHero: CharacterBuild = {
      ...set4.build,
      baseScores: { ...set4.build.baseScores, wis: 14 },
      levelScores: { wis: 2 }, // SAB 16 -> 6º círculo máx.
    };
    expect(dailyGrimoireSlots(lowWisHero, "cleric")[7]).toBe(0);
    expect(dailyGrimoireSlots(lowWisHero, "cleric")[6]).toBeGreaterThan(0);
    const prep7Blocked = applyGrimoireCommand(lowWisHero, {
      action: "prepare",
      spellId: "sunbeam",
      listId: "cleric",
      domainSlot: true,
    });
    expect(prep7Blocked.ok).toBe(false);

    // Não permite remover nível de Contemplativo antes de reduzir o 4º domínio
    const dropCont = applyClassLevelCommand(set4.build, {
      action: "remove-level",
      classId: "contemplative",
    });
    expect(dropCont.ok).toBe(false);
  });

  test("Inquisição automática não ocupa escolha manual; Contemplativo 1 e 6 somam escolhas; escolha de progressão quando há múltiplos conjuradores divinos", () => {
    // Composição tipo Ramza (3 Clérigo + 3 Inquisidor + 6 RSoP + 1 Contemplativo): 4 escolhas + Inquisição automática = 5 efetivos
    // (mantendo a incompatibilidade de alinhamento LB/LN vs NB visível — nunca relaxada automaticamente)
    const ramzaStack = makeCleric10Pelor({
      level: 13,
      classes: [
        { classId: "cleric", level: 3 },
        { classId: "church-inquisitor", level: 3 },
        { classId: "radiant-servant-of-pelor", level: 6 },
        { classId: "contemplative", level: 1 },
      ],
      domains: ["domain:sun", "domain:healing", "domain:good", "domain:glory"],
    });
    expect(maxSelectableDomains(ramzaStack)).toBe(4);
    expect(effectiveDomains(ramzaStack)).toEqual([
      "domain:sun",
      "domain:healing",
      "domain:good",
      "domain:glory",
      "domain:inquisition",
    ]);
    expect(effectiveCasterProgressions(ramzaStack).find((p) => p.listId === "cleric")!.casterLevel).toBe(13);
    expect(alignmentRestrictionForBuild(ramzaStack, "NB")).not.toBeNull();
    expect(alignmentRestrictionForBuild(ramzaStack, "LB")).not.toBeNull();

    // Composição legal LB: Clérigo 5 / Inquisidor 5 / Contemplativo 6 (total 16) -> 4 escolhas (2+1+1) + Inquisição automática
    const legalLb16 = makeCleric10Pelor({
      level: 16,
      alignment: "LB",
      deityId: "moradin",
      classes: [
        { classId: "cleric", level: 5 },
        { classId: "church-inquisitor", level: 5 },
        { classId: "contemplative", level: 6 },
      ],
      domains: ["domain:earth", "domain:good", "domain:law", "domain:protection"],
    });
    expect(maxSelectableDomains(legalLb16)).toBe(4);
    expect(effectiveDomains(legalLb16)).toHaveLength(5);
    expect(effectiveDomains(legalLb16)).toContain("domain:inquisition");

    // Dois conjuradores divinos (Clérigo 9 / Druida 1 / Contemplativo 2 avançando Druida):
    // avança APENAS a progressão selecionada em advancesClassId
    const dualDivine = makeCleric10Pelor({
      level: 12,
      alignment: "NB",
      classes: [
        { classId: "cleric", level: 9 },
        { classId: "druid", level: 1 },
        { classId: "contemplative", level: 2, advancesClassId: "druid" },
      ],
    });
    const progs = effectiveCasterProgressions(dualDivine);
    expect(progs.find((p) => p.listId === "cleric")!.casterLevel).toBe(9);
    expect(progs.find((p) => p.listId === "druid")!.casterLevel).toBe(3);

    // Conjurador divino não-Clérigo (Druida 10 / Contemplativo 1): 1 domínio bônus sem slot de domínio extra
    const druidCont = makeCleric10Pelor({
      classId: "druid",
      level: 11,
      deityId: "ehlonna",
      domains: ["domain:sun"],
      classes: [
        { classId: "druid", level: 10 },
        { classId: "contemplative", level: 1 },
      ],
    });
    expect(maxSelectableDomains(druidCont)).toBe(1);
    const druidBaseSlots = dailyGrimoireSlots(
      { ...druidCont, domains: undefined },
      "druid",
    );
    const druidWithDomainSlots = dailyGrimoireSlots(druidCont, "druid");
    expect(druidWithDomainSlots).toEqual(druidBaseSlots);
  });
});

describe("Contemplativo — poderes por nível (1 a 10) e persistência", () => {
  test("Nv 1 Saúde Divina: imune a doenças naturais/mágicas; NÃO imune a veneno nem a efeitos mentais", () => {
    const cont1 = makeCleric10Pelor({
      level: 11,
      classes: [
        { classId: "cleric", level: 10 },
        { classId: "contemplative", level: 1 },
      ],
    });
    const c1 = combatantFromBuild(cont1, { x: 2, y: 2 });
    expect(c1.diseaseImmune).toBe(true);
    expect(c1.poisonImmune).toBeUndefined();
    expect(c1.slipperyMind).toBeUndefined();
    expect(c1.divineWholenessMax).toBeUndefined();
    expect(c1.spellResistance).toBe(0);
    expect(c1.creatureType).toBe("Humanoid");

    const rng = createRng(101);
    const diseaseSave = resolveSavingThrow(rng, c1, "fort", 25, {
      source: "disease",
      descriptor: "disease",
      sourceLabel: "Febre do Lixo",
    });
    expect(diseaseSave.immune).toBe(true);
    expect(diseaseSave.immuneReason).toContain("Saúde Divina");

    const magicalDiseaseSave = resolveSavingThrow(rng, c1, "fort", 25, {
      source: "spell",
      descriptor: "disease",
      sourceLabel: "Contágio",
    });
    expect(magicalDiseaseSave.immune).toBe(true);

    // Negativo: veneno ainda exige teste no nv 1
    const poisonSave = resolveSavingThrow(rng, c1, "fort", 30, {
      source: "poison",
      descriptor: "poison",
      sourceLabel: "Peçonha",
    });
    expect(poisonSave.immune).toBe(false);

    // Negativo: efeito mental ainda exige teste no nv 1
    const mindSave = resolveSavingThrow(rng, c1, "will", 30, {
      source: "spell",
      school: "enchantment",
      descriptor: "mind-affecting",
      sourceLabel: "Imobilizar Pessoa",
    });
    expect(mindSave.immune).toBe(false);
  });

  test("Nv 2 Mente Escorregadia: 1 única nova tentativa 1 rodada após falhar contra Encantamento (não dispara em não-encantamento)", () => {
    const hero = makeCombatant({
      id: "cont-2",
      name: "Vespera",
      team: "party",
      position: { x: 2, y: 2 },
      abilities: { str: 10, dex: 10, con: 14, int: 10, wis: 16, cha: 12 },
      hp: 60,
      bab: 7,
      attacks: [MUNDANE_CLUB],
      slipperyMind: true,
      creatureType: "Humanoid",
    });
    hero.saves.will = 20; // garante sucesso na nova tentativa contra CD 15

    const enemy = makeCombatant({
      id: "m-caster",
      name: "Encantador",
      team: "monsters",
      kind: "monster",
      position: { x: 5, y: 2 },
      abilities: { str: 10, dex: 10, con: 12, int: 10, wis: 14, cha: 10 },
      hp: 40,
      bab: 3,
      attacks: [MUNDANE_CLUB],
      spells: [
        { id: "hold-person", remaining: 2 },
        { id: "slow", remaining: 2 },
      ],
      spellSlots: [
        { level: 0, remaining: 0, max: 0 },
        { level: 1, remaining: 0, max: 0 },
        { level: 2, remaining: 2, max: 2 },
        { level: 3, remaining: 2, max: 2 },
      ],
      casterLevel: 5,
      spellcasting: "prepared",
      spellAbility: "wis",
    });

    let state = startCombat({ seed: 77, party: [hero], monsters: [enemy], map: OPEN_MAP });
    // Simula que o Contemplativo falhou no teste inicial de Hold Person na rodada 1
    const target = state.combatants.find((c) => c.id === "cont-2")!;
    target.conditions.push("paralyzed");
    target.activeEffects = [
      {
        id: "eff-hold-1",
        effectSpecId: "spell:hold-person",
        sourceActorId: "m-caster",
        appliedRound: 1,
        durationRounds: 5,
        remainingRounds: 5,
        conditions: ["paralyzed"],
        dc: 15,
        label: "Imobilizar Pessoa",
        casterLevel: 5,
        dispellable: true,
        school: "enchantment",
      },
      // Efeito NÃO-encantamento (transmutação: Lentidão) NÃO deve disparar Mente Escorregadia
      {
        id: "eff-slow-1",
        effectSpecId: "spell:slow",
        sourceActorId: "m-caster",
        appliedRound: 1,
        durationRounds: 5,
        remainingRounds: 5,
        conditions: [],
        dc: 15,
        label: "Lentidão",
        casterLevel: 5,
        dispellable: true,
        school: "transmutation",
        slowed: true,
      },
    ];

    // Avança até a rodada 2 no turno do Contemplativo
    let guard = 0;
    while (guard < 10 && !(state.round >= 2 && currentActor(state).id === "cont-2")) {
      const actor = currentActor(state);
      state = applyAction(state, { type: "end-turn", actorId: actor.id });
      guard += 1;
    }

    const contAfter = state.combatants.find((c) => c.id === "cont-2")!;
    // Mente Escorregadia removeu Hold Person e liberou o turno na rodada 2
    expect(hasCondition(contAfter, "paralyzed")).toBe(false);
    expect(contAfter.activeEffects?.some((e) => e.id === "eff-hold-1")).toBe(false);
    // Lentidão (transmutação) permaneceu intacta — não disparou Mente Escorregadia
    expect(contAfter.activeEffects?.some((e) => e.id === "eff-slow-1")).toBe(true);
    expect(state.log.some((e) => e.message.includes("Mente Escorregadia"))).toBe(true);

    // Agora valida que, se falhar na 2ª tentativa, NÃO há 3ª tentativa na rodada seguinte
    const heroFail = makeCombatant({
      id: "cont-2-fail",
      name: "Vespera",
      team: "party",
      position: { x: 2, y: 2 },
      abilities: { str: 10, dex: 10, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 60,
      bab: 7,
      attacks: [MUNDANE_CLUB],
      slipperyMind: true,
      creatureType: "Humanoid",
    });
    heroFail.saves.will = 0;
    let failState = startCombat({ seed: 88, party: [heroFail], monsters: [enemy], map: OPEN_MAP });
    const fTarget = failState.combatants.find((c) => c.id === "cont-2-fail")!;
    fTarget.conditions.push("paralyzed");
    fTarget.activeEffects = [
      {
        id: "eff-hold-hard",
        effectSpecId: "spell:hold-person",
        sourceActorId: "m-caster",
        appliedRound: 1,
        durationRounds: 5,
        remainingRounds: 5,
        conditions: ["paralyzed"],
        dc: 45, // impossível salvo 20 natural (seed 88 testado)
        label: "Imobilizar Pessoa",
        casterLevel: 5,
        dispellable: true,
        school: "enchantment",
      },
    ];
    let steps = 0;
    while (steps < 12 && failState.round < 4) {
      const actor = currentActor(failState);
      failState = applyAction(failState, { type: "end-turn", actorId: actor.id });
      steps += 1;
    }
    const slipperyLogs = failState.log.filter((e) =>
      e.message.includes("Mente Escorregadia"),
    );
    expect(slipperyLogs).toHaveLength(1);
  });

  test("Nv 3 Plenitude Divina: 4×nv PV/dia, cura apenas própria, distribuível em múltiplos usos e persistida em HeroVitals", () => {
    const cont3 = makeCleric10Pelor({
      level: 13,
      classes: [
        { classId: "cleric", level: 10 },
        { classId: "contemplative", level: 3 },
      ],
    });
    const summary3 = summarizeBuild(cont3);
    expect(summary3.divineWholenessMax).toBe(12); // 4 × 3

    const hero = combatantFromBuild(cont3, { x: 2, y: 2 });
    expect(hero.divineWholenessMax).toBe(12);
    expect(hero.divineWholenessRemaining).toBe(12);

    const ally = makeCombatant({
      id: "ally-1",
      name: "Aliado Ferido",
      team: "party",
      position: { x: 3, y: 2 },
      abilities: { str: 14, dex: 10, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 40,
      bab: 5,
      attacks: [MUNDANE_CLUB],
    });
    ally.hp = 10; // aliado ferido, herói com PV cheio

    const foe = makeCombatant({
      id: "foe-1",
      name: "Ogre",
      team: "monsters",
      kind: "monster",
      position: { x: 8, y: 2 },
      abilities: { str: 16, dex: 10, con: 14, int: 8, wis: 10, cha: 8 },
      hp: 50,
      bab: 5,
      attacks: [MUNDANE_CLUB],
    });

    let state = startCombat({ seed: 303, party: [hero, ally], monsters: [foe], map: OPEN_MAP });
    while (currentActor(state).id !== hero.id) {
      state = applyAction(state, { type: "end-turn", actorId: currentActor(state).id });
    }

    // Herói com PV cheio: Plenitude Divina NÃO fica disponível mesmo com aliado ferido ao lado (somente cura própria)
    expect(
      getLegalActions(state).some((a) => a.type === "divine-wholeness"),
    ).toBe(false);

    // Herói sofre 5 de dano -> usa 1ª parte (5 PV), sobram 7 PV na reserva diária
    const liveHero = state.combatants.find((c) => c.id === hero.id)!;
    liveHero.hp = liveHero.maxHp - 5;
    expect(
      getLegalActions(state).some((a) => a.type === "divine-wholeness"),
    ).toBe(true);

    state = applyAction(state, { type: "divine-wholeness", actorId: hero.id });
    const afterUse1 = state.combatants.find((c) => c.id === hero.id)!;
    expect(afterUse1.hp).toBe(afterUse1.maxHp);
    expect(afterUse1.divineWholenessRemaining).toBe(7);

    // Persiste reserva diária em HeroVitals e restaura no encontro seguinte sem recarregar antes do descanso
    const vitals = extractHeroVitals(afterUse1, "2026-12-25T16:30:00.000Z");
    expect(vitals.dailyClassResources?.divineWholenessRemaining).toBe(7);

    const nextEncounterHero = combatantFromBuild(cont3, { x: 2, y: 2 });
    applyHeroVitalsToCombatant(nextEncounterHero, vitals);
    expect(nextEncounterHero.divineWholenessRemaining).toBe(7);

    // 2º uso parcial com amount=4 -> sobram 3 PV
    nextEncounterHero.hp = nextEncounterHero.maxHp - 10;
    let state2 = startCombat({ seed: 304, party: [nextEncounterHero], monsters: [foe], map: OPEN_MAP });
    while (currentActor(state2).id !== nextEncounterHero.id) {
      state2 = applyAction(state2, { type: "end-turn", actorId: currentActor(state2).id });
    }
    state2 = applyAction(state2, {
      type: "divine-wholeness",
      actorId: nextEncounterHero.id,
      amount: 4,
    });
    const afterUse2 = state2.combatants.find((c) => c.id === nextEncounterHero.id)!;
    expect(afterUse2.hp).toBe(afterUse2.maxHp - 6);
    expect(afterUse2.divineWholenessRemaining).toBe(3);

    // Descanso longo (dailyClassResources: undefined) restaura pool completo 12
    const restedHero = combatantFromBuild(cont3, { x: 2, y: 2 });
    applyHeroVitalsToCombatant(restedHero, {
      ...vitals,
      dailyClassResources: undefined,
    });
    expect(restedHero.divineWholenessRemaining).toBe(12);
  });

  test("Nv 5 Corpo Divino (venenos), Nv 6 2º domínio extra, Nv 7 Alma Divina (RM 15+nv), Nv 9 Corpo Eterno (sheet-only) e Nv 10 União Mística (Extraplanar Nativo + RD 10/mágico)", () => {
    // Nv 5: Corpo Divino -> imune a veneno em combate real
    const cont5 = makeCleric10Pelor({
      level: 15,
      classes: [
        { classId: "cleric", level: 10 },
        { classId: "contemplative", level: 5 },
      ],
    });
    const hero5 = combatantFromBuild(cont5, { x: 2, y: 2 });
    expect(hero5.poisonImmune).toBe(true);
    expect(hero5.spellResistance).toBe(0); // RM só no nv 7

    const viper = makeCombatant({
      id: "viper-1",
      name: "Víbora",
      team: "monsters",
      kind: "monster",
      position: { x: 3, y: 2 },
      abilities: { str: 10, dex: 14, con: 12, int: 2, wis: 12, cha: 2 },
      hp: 30,
      bab: 10,
      attacks: [POISON_BITE],
      abilitiesSpec: [
        {
          id: "viper-poison",
          name: "Veneno de Víbora",
          trigger: "on-hit",
          attackIds: ["venom-bite"],
          cost: "free-on-hit",
          effect: {
            kind: "poison",
            saveDc: 35,
            ability: "con",
            abilityDamageDice: "1d6",
          },
        },
      ],
    });
    let poisonState = startCombat({ seed: 505, party: [hero5], monsters: [viper], map: OPEN_MAP });
    while (currentActor(poisonState).id !== viper.id) {
      poisonState = applyAction(poisonState, {
        type: "end-turn",
        actorId: currentActor(poisonState).id,
      });
    }
    poisonState = applyAction(poisonState, {
      type: "attack",
      actorId: viper.id,
      targetId: hero5.id,
      attackId: "venom-bite",
    });
    const hero5After = poisonState.combatants.find((c) => c.id === hero5.id)!;
    expect(hero5After.abilityDamage?.con ?? 0).toBe(0);
    expect(
      poisonState.log.some((e) => e.message.includes("Corpo Divino (imune a venenos)")),
    ).toBe(true);

    // Nv 6: 2º domínio adicional -> 2 (Clérigo) + 2 (Contemplativo 1/6) = 4
    const cont6 = makeCleric10Pelor({
      level: 16,
      classes: [
        { classId: "cleric", level: 10 },
        { classId: "contemplative", level: 6 },
      ],
    });
    expect(maxSelectableDomains(cont6)).toBe(4);

    // Nv 7: Alma Divina -> RM 15 + 7 = 22 (NÃO 15 + 17 = 32!)
    const cont7 = makeCleric10Pelor({
      level: 17,
      classes: [
        { classId: "cleric", level: 10 },
        { classId: "contemplative", level: 7 },
      ],
    });
    expect(summarizeBuild(cont7).spellResistance).toBe(22);
    expect(combatantFromBuild(cont7, { x: 2, y: 2 }).spellResistance).toBe(22);

    // Nv 9: Corpo Eterno marcado honestamente como sheet-only, sem alterar retroativamente atributos
    const cont9 = makeCleric10Pelor({
      level: 19,
      classes: [
        { classId: "cleric", level: 10 },
        { classId: "contemplative", level: 9 },
      ],
    });
    const feats9 = contemplativeUnlockedFeatures(9);
    const eternal = feats9.find((f) => f.id === "contemplative-eternal-body");
    expect(eternal?.status).toBe("sheet-only");
    expect(summarizeBuild(cont9).eternalBody).toBe(true);
    expect(summarizeBuild(cont9).scores.str).toBe(10); // sem retroagir

    // Nv 10: União Mística -> Extraplanar (Nativo), RM 25 (15+10), RD 10/magic, 40 PV Plenitude Divina
    const cont10 = makeCleric10Pelor({
      level: 20,
      classes: [
        { classId: "cleric", level: 10 },
        { classId: "contemplative", level: 10 },
      ],
    });
    const sum10 = summarizeBuild(cont10);
    const hero10 = combatantFromBuild(cont10, { x: 2, y: 2 });
    expect(sum10.spellResistance).toBe(25);
    expect(sum10.divineWholenessMax).toBe(40);
    expect(sum10.creatureType).toBe("Outsider (Native)");
    expect(hero10.creatureType).toBe("Outsider (Native)");
    expect(hero10.construct).toBe(false);
    expect(hero10.undead).toBe(false);
    expect(hero10.hasNoConScore).toBeUndefined();
    // Compatibilidade com hotfix SRD 3.5 de imunidades (aca6d81): Extraplanar (Nativo) continua sujeito a críticos, atordoamento e não-letal
    expect(isImmuneToCriticalHits(hero10).immune).toBe(false);
    expect(isImmuneToStun(hero10).immune).toBe(false);
    expect(isImmuneToNonlethal(hero10)).toBe(false);
    expect(hero10.damageReductions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ amount: 10, bypass: "magic" }),
      ]),
    );

    // RD 10/magic bloqueia arma mundana e é superada por arma mágica (+1)
    expect(resolveHighestApplicableDr(hero10)?.amount).toBe(10);
    expect(resolveHighestApplicableDr(hero10, { magical: true })).toBeNull();

    // Hold Person (humanoidOnly) NÃO afeta Contemplativo 10 (Outsider Native)
    const enemyCaster = makeCombatant({
      id: "enemy-caster",
      name: "Mago Hostil",
      team: "monsters",
      kind: "monster",
      position: { x: 5, y: 2 },
      abilities: { str: 10, dex: 10, con: 12, int: 18, wis: 18, cha: 12 },
      hp: 40,
      bab: 5,
      attacks: [MUNDANE_CLUB],
      spells: [
        { id: "hold-person", remaining: 2 },
        { id: "magic-missile", remaining: 2 },
      ],
      spellSlots: [
        { level: 0, remaining: 0, max: 0 },
        { level: 1, remaining: 2, max: 2 },
        { level: 2, remaining: 2, max: 2 },
      ],
      casterLevel: 1, // NC 1 nunca vence RM 25 (1 + 20 = 21 < 25)
      spellcasting: "prepared",
      spellAbility: "wis",
    });

    let unionState = startCombat({ seed: 1010, party: [hero10], monsters: [enemyCaster], map: OPEN_MAP });
    while (currentActor(unionState).id !== enemyCaster.id) {
      unionState = applyAction(unionState, {
        type: "end-turn",
        actorId: currentActor(unionState).id,
      });
    }
    unionState = applyAction(unionState, {
      type: "cast",
      actorId: enemyCaster.id,
      targetId: hero10.id,
      spellId: "hold-person",
    });
    expect(
      unionState.log.some((e) => e.message.includes("só afeta humanoides")),
    ).toBe(true);
    expect(hasCondition(unionState.combatants.find((c) => c.id === hero10.id)!, "paralyzed")).toBe(
      false,
    );

    // Magia sujeita a RM contra NC 1 é resistida por Alma Divina (RM 25)
    let srState = startCombat({ seed: 1011, party: [hero10], monsters: [enemyCaster], map: OPEN_MAP });
    while (currentActor(srState).id !== enemyCaster.id) {
      srState = applyAction(srState, {
        type: "end-turn",
        actorId: currentActor(srState).id,
      });
    }
    srState = applyAction(srState, {
      type: "cast",
      actorId: enemyCaster.id,
      targetId: hero10.id,
      spellId: "magic-missile",
    });
    expect(srState.log.some((e) => e.type === "spell-resistance")).toBe(true);
    expect(srState.combatants.find((c) => c.id === hero10.id)!.hp).toBe(hero10.maxHp);

    // Controle negativo: Outsider (Native) ainda NÃO é imune a efeitos mentais gerais (ex.: bane)
    const mentalCheck = resolveSavingThrow(createRng(99), hero10, "will", 30, {
      source: "spell",
      school: "enchantment",
      descriptor: "mind-affecting",
      sourceLabel: "Perdição",
    });
    expect(mentalCheck.immune).toBe(false);

    // Controle positivo de dano: arma mágica supera RD 10/mágico, arma mundana sofre redução de 10
    const mundaneBrute = makeCombatant({
      id: "brute-m",
      name: "Bruto Mundano",
      team: "monsters",
      kind: "monster",
      position: { x: 3, y: 2 },
      abilities: { str: 10, dex: 10, con: 14, int: 8, wis: 10, cha: 8 },
      hp: 50,
      bab: 10,
      attacks: [MUNDANE_CLUB],
    });
    const magicKnight = makeCombatant({
      id: "knight-m",
      name: "Cavaleiro Mágico",
      team: "monsters",
      kind: "monster",
      position: { x: 3, y: 2 },
      abilities: { str: 10, dex: 10, con: 14, int: 8, wis: 10, cha: 8 },
      hp: 50,
      bab: 10,
      attacks: [MAGIC_LONGSWORD],
    });
    let drState = startCombat({ seed: 1012, party: [hero10], monsters: [mundaneBrute], map: OPEN_MAP });
    while (currentActor(drState).id !== mundaneBrute.id) {
      drState = applyAction(drState, { type: "end-turn", actorId: currentActor(drState).id });
    }
    drState = applyAction(drState, {
      type: "attack",
      actorId: mundaneBrute.id,
      targetId: hero10.id,
      attackId: "club",
    });
    const dmgLogMundane = drState.log.find((e) => e.type === "damage" && e.targetId === hero10.id);
    expect(dmgLogMundane).toBeDefined();
    expect((dmgLogMundane!.total ?? 0) - (dmgLogMundane!.dealt ?? 0)).toBe(10);

    let magicDrState = startCombat({ seed: 1012, party: [hero10], monsters: [magicKnight], map: OPEN_MAP });
    while (currentActor(magicDrState).id !== magicKnight.id) {
      magicDrState = applyAction(magicDrState, {
        type: "end-turn",
        actorId: currentActor(magicDrState).id,
      });
    }
    magicDrState = applyAction(magicDrState, {
      type: "attack",
      actorId: magicKnight.id,
      targetId: hero10.id,
      attackId: "plus1-longsword",
    });
    const dmgLogMagic = magicDrState.log.find(
      (e) => e.type === "damage" && e.targetId === hero10.id,
    );
    expect(dmgLogMagic).toBeDefined();
    expect(dmgLogMagic!.dealt).toBe(dmgLogMagic!.total);
  });

  test("isolamento Arena Sandbox e Modo História: snapshot preserva gmApprovedRituals/domínios sem mutar ficha oficial", () => {
    const officialHero = makeCleric10Pelor({
      id: "camp-hero-contemplative",
      level: 13,
      classes: [
        { classId: "cleric", level: 10 },
        { classId: "contemplative", level: 3 },
      ],
      baseScores: { str: 10, dex: 10, con: 14, int: 10, wis: 16, cha: 11 },
      levelScores: { wis: 3 },
      domains: ["domain:sun", "domain:healing", "domain:good"],
      spells: defaultSpellsForClass("cleric", 13, 19),
    });

    // Arena Sandbox snapshot preserva requisitos e domínios sem alterar o original
    const sandboxBuild = sanitizeOfficialPlayableBuild(officialHero, "user-1", "Jogador");
    expect(sandboxBuild.gmApprovedRituals).toEqual([CONTEMPLATIVE_RITUAL_ID]);
    expect(sandboxBuild.domains).toEqual(["domain:sun", "domain:healing", "domain:good"]);
    expect(checkPrestigeRequirements(sandboxBuild, "contemplative").eligible).toBe(true);
    sandboxBuild.domains!.push("domain:strength");
    expect(officialHero.domains).toEqual(["domain:sun", "domain:healing", "domain:good"]);

    // Modo História clona com ID isolado e valida ficha Contemplativo
    const storyClone = cloneCharacterForCampaign(officialHero);
    expect(storyClone.id).toBe("valdoria-copy-camp-hero-contemplative");
    expect(storyClone.gmApprovedRituals).toEqual([CONTEMPLATIVE_RITUAL_ID]);
    expect(isValidCampaignHero(storyClone)).toBe(true);
  });
});
