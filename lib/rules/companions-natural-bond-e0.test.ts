import { describe, expect, test } from "vitest";
import { createStoryCompanionSnapshot, syncStoryCompanionsFromCombat } from "@/lib/campaign/companions";
import { findCompendiumEntry, searchCompendium } from "@/lib/data/compendium";
import { FEATS } from "@/lib/data/srd";
import { combatantFromBuild } from "@/lib/game/build-character";
import { featBlockReason, hasAnimalCompanion, replaceFeats } from "@/lib/game/feats";
import { generateCharacter } from "@/lib/game/generate-character";
import { abilityModifier } from "@/lib/rules/character";
import { startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import {
  NATURAL_BOND_FEAT_ID,
  auditOwnerNaturalBondStatus,
  buildCompanionCombatantsForParty,
  combatantFromAnimalCompanion,
  computeAnimalCompanionSheet,
  computeEffectiveDruidCompanionLevel,
  planExplicitNaturalBondCorrection,
  reconcileCompanionVitalsForMaxHp,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import type { ArenaMap, CharacterBuild } from "@/lib/rules/types";
import {
  buildSandboxCompanionSnapshot,
  newSandboxInstanceId,
} from "@/lib/server/arena-sandbox/snapshot";
import { projectCompanionForViewer } from "@/lib/server/companions/store";
import {
  characterBlueprintSchema,
  compileAndValidateCharacterBlueprint,
} from "@/lib/server/gm-copilot/character-build";
import {
  characterCatalogFilterSchema,
  queryCharacterCatalog,
} from "@/lib/server/gm-copilot/character-catalog";

function openMap(): ArenaMap {
  return { width: 12, height: 10, walls: [] };
}

function makeSyntheticSummit(opts?: {
  druidLevel?: number;
  warshaperLevel?: number;
  feats?: string[];
  withLegacyMention?: boolean;
}): CharacterBuild {
  const druidLevel = opts?.druidLevel ?? 8;
  const warshaperLevel = opts?.warshaperLevel ?? 5;
  return {
    id: "hero-summit-e0",
    name: "Summit Sintético (E0)",
    ownerId: "player-jardel-e0",
    raceId: "human",
    classId: "druid",
    level: druidLevel + warshaperLevel,
    classes: [
      { classId: "druid", level: druidLevel },
      ...(warshaperLevel > 0 ? [{ classId: "warshaper", level: warshaperLevel }] : []),
    ],
    alignment: "NB",
    baseScores: { str: 16, dex: 16, con: 14, int: 12, wis: 14, cha: 8 },
    levelScores: { wis: 3 },
    skillRanks: {},
    feats: opts?.feats ?? [
      "natural-spell",
      "toughness",
      "improved-initiative",
      "dodge",
      "combat-casting",
      "iron-will",
    ],
    weaponId: "quarterstaff",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 78000,
    ...(opts?.withLegacyMention
      ? {
          legacyImport: {
            schemaVersion: 1,
            sourceSystem: "dvinte-legacy",
            sourceRef: "synthetic/summit-e0",
            authorizedByUserId: "gm-e0",
            authorizedCampaignId: "camp-e0",
            authorizedAt: "2026-12-27T00:00:00.000Z",
            abilityPolicy: "legacy-declared",
            abilityAuditNote: "Atributos sintéticos para auditoria de Vínculo Natural.",
            canonicalMaxHp: 94,
            allowIncompleteChoices: true,
            legacyAnnotations: ["Talento declarado na mesa legada: Vínculo Natural (Natural Bond)."],
            pendingReviewItems: [
              {
                area: "feats",
                summary: "Confirmar talento Vínculo Natural (Natural Bond) no companheiro Dino Sauro.",
              },
              {
                area: "equipment",
                summary: "Pendência não relacionada (deve permanecer intacta).",
              },
            ],
          },
        }
      : {}),
  };
}

function makeDinoRecord(overrides?: Partial<AnimalCompanionRecord>): AnimalCompanionRecord {
  const now = "2026-12-27T21:40:00.000Z";
  return {
    id: "comp-dino-e0",
    ownerContext: "character",
    ownerEntityId: "hero-summit-e0",
    ownerUserId: "player-jardel-e0",
    kind: "animal-companion",
    name: "Dino Sauro",
    speciesId: "fleshraker",
    miniId: "fleshraker-dino",
    status: "active",
    knownTricks: ["attack", "defend", "heel", "stay", "down", "flank"],
    bonusTricks: ["guard", "track"],
    feats: ["improved-initiative"],
    skillRanks: { listen: 4, spot: 5 },
    bardingArmorId: null,
    vitals: {
      currentHp: 39,
      maxHp: 39,
      nonlethalDamage: 0,
      conditions: [],
      updatedAt: now,
    },
    revision: 1,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("Fatia E0 — Talento canônico Vínculo Natural (Natural Bond), catálogo MCP/Compêndio, reconciliação legada e PV 39/52", () => {
  test("1. Catálogo MCP, Compêndio e SRD expõem `natural-bond` para 'Natural Bond' e 'Vínculo Natural', sem aliases inventados nem concessão gratuita", () => {
    // SRD feats
    const featDef = FEATS.find((f) => f.id === NATURAL_BOND_FEAT_ID);
    expect(featDef).toMatchObject({
      id: "natural-bond",
      name: "Vínculo Natural",
      aliases: ["Natural Bond"],
      effect: "arena",
      prereq: { animalCompanion: true },
    });

    // Compêndio (non-OGL supplement mechanics-only, Complete Adventurer p. 111)
    const compEntry = findCompendiumEntry("natural-bond", "feat");
    expect(compEntry).toBeDefined();
    expect(compEntry?.editionScope).toBe("dvinte-variant");
    expect(compEntry?.support).toBe("automated");
    expect(compEntry?.source.license).toBe("non-ogl-supplement-mechanics");
    expect(compEntry?.source.oglStatus).toBe("mechanics-only-non-ogl");
    expect(searchCompendium({ query: "Natural Bond", kinds: ["feat"] }).items[0]?.id).toBe(
      "natural-bond",
    );
    expect(searchCompendium({ query: "Vínculo Natural", kinds: ["feat"] }).items[0]?.id).toBe(
      "natural-bond",
    );

    // Catálogo MCP `get_character_catalog(category='feats')`
    const mcpEn = queryCharacterCatalog(
      characterCatalogFilterSchema.parse({ category: "feats", search: "Natural Bond" }),
    ) as { items: Array<{ id: string; name: string; supportStatus: string }> };
    const mcpPt = queryCharacterCatalog(
      characterCatalogFilterSchema.parse({ category: "feats", search: "Vínculo Natural" }),
    ) as { items: Array<{ id: string; name: string; supportStatus: string }> };
    expect(mcpEn.items).toHaveLength(1);
    expect(mcpEn.items[0]).toMatchObject({
      id: "natural-bond",
      name: "Vínculo Natural",
      supportStatus: "executable",
    });
    expect(mcpPt.items).toHaveLength(1);
    expect(mcpPt.items[0]?.id).toBe("natural-bond");

    // Filtros por classe/nível no catálogo MCP respeitam pré-requisito Companheiro Animal
    const mcpDruid = queryCharacterCatalog(
      characterCatalogFilterSchema.parse({ category: "feats", classId: "druid", level: 1, search: "Natural Bond" }),
    ) as { items: Array<{ id: string }> };
    const mcpRanger3 = queryCharacterCatalog(
      characterCatalogFilterSchema.parse({ category: "feats", classId: "ranger", level: 3, search: "Natural Bond" }),
    ) as { items: Array<{ id: string }> };
    const mcpRanger4 = queryCharacterCatalog(
      characterCatalogFilterSchema.parse({ category: "feats", classId: "ranger", level: 4, search: "Natural Bond" }),
    ) as { items: Array<{ id: string }> };
    expect(mcpDruid.items).toHaveLength(1);
    expect(mcpRanger3.items).toHaveLength(0);
    expect(mcpRanger4.items).toHaveLength(1);

    // Geração automática de Druida NÃO concede `natural-bond` de graça
    const generatedDruid = generateCharacter({ level: 8, classId: "druid", seed: 2026 });
    expect(generatedDruid.feats).not.toContain("natural-bond");

    // Validador MCP aceita `natural-bond` canônico em Druida e rejeita em Guerreiro ou alias não canônico
    const validDruidBp = characterBlueprintSchema.parse({
      name: "Druida Teste E0",
      mode: "custom",
      raceId: "human",
      classId: "druid",
      level: 4,
      alignment: "NB",
      pointBuyBudget: 28,
      baseScores: { str: 10, dex: 14, con: 14, int: 10, wis: 16, cha: 10 },
      levelScores: { wis: 1 },
      feats: ["natural-bond", "toughness", "dodge"],
      skillRanks: {
        concentration: 7,
        spot: 7,
        listen: 7,
        spellcraft: 7,
        survival: 7,
      },
      weaponId: "quarterstaff",
      armorId: "leather",
      shieldId: null,
    });
    const compiledOk = compileAndValidateCharacterBlueprint(validDruidBp, { seed: 101 });
    expect(compiledOk.errors).toEqual([]);
    expect(compiledOk.valid).toBe(true);
    expect(compiledOk.build?.feats).toContain("natural-bond");

    const invalidAliasBp = { ...validDruidBp, feats: ["Natural Bond", "toughness", "dodge"] };
    const compiledAlias = compileAndValidateCharacterBlueprint(invalidAliasBp, { seed: 101 });
    expect(compiledAlias.valid).toBe(false);
    expect(compiledAlias.errors.some((e) => e.code === "UNKNOWN_FEAT")).toBe(true);

    const invalidFighterBp = characterBlueprintSchema.parse({
      name: "Guerreiro Sem Companheiro",
      mode: "custom",
      raceId: "human",
      classId: "fighter",
      level: 1,
      alignment: "LN",
      pointBuyBudget: 28,
      baseScores: { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 10 },
      feats: ["natural-bond", "toughness", "dodge"],
      skillRanks: { climb: 4, jump: 4, swim: 4 },
      weaponId: "longsword",
      armorId: "chain-shirt",
      shieldId: null,
    });
    const compiledFighter = compileAndValidateCharacterBlueprint(invalidFighterBp, { seed: 102 });
    expect(compiledFighter.valid).toBe(false);
    expect(compiledFighter.errors.some((e) => e.code === "FEAT_PREREQUISITE_FAILED")).toBe(true);
  });

  test("2. Summit (Druida 8 / Metamorfo 5) + Fleshraker (-3) + `natural-bond`: 8 DV, 52 PV, FOR 19, DES 21, AN +10, Devoção e Vigor do Urso 68 PV", () => {
    const summitWithBond = makeSyntheticSummit({
      feats: [
        "natural-bond",
        "natural-spell",
        "toughness",
        "improved-initiative",
        "dodge",
        "combat-casting",
      ],
    });
    expect(hasAnimalCompanion(summitWithBond)).toBe(true);
    expect(featBlockReason(summitWithBond, "natural-bond", summitWithBond.feats)).toBeNull();
    expect(
      replaceFeats(summitWithBond, { feats: summitWithBond.feats }).ok,
    ).toBe(true);

    const dino = makeDinoRecord();
    const sheet = computeAnimalCompanionSheet(summitWithBond, dino);

    expect(sheet.levelSummary.druidLevel).toBe(8);
    expect(sheet.levelSummary.speciesAdjustment).toBe(-3);
    expect(sheet.levelSummary.naturalBondBonus).toBe(3);
    expect(sheet.levelSummary.effectiveDruidLevel).toBe(8);
    expect(sheet.baseHd).toBe(4);
    expect(sheet.bonusHd).toBe(4);
    expect(sheet.totalHd).toBe(8);
    expect(sheet.canonicalMaxHp).toBe(52);
    expect(sheet.maxHp).toBe(52);
    expect(sheet.abilities.str).toBe(19);
    expect(sheet.abilities.dex).toBe(21);
    expect(sheet.abilities.con).toBe(15);
    expect(sheet.naturalArmor).toBe(10);
    expect(sheet.bab).toBe(6);
    expect(sheet.specialAbilities).toContain("devotion");
    expect(sheet.devotionEnchantmentSaveBonus).toBe(4);
    expect(sheet.ac).toBe(25); // 10 + 5 DES + 10 AN (sem barda)
    // Veneno do Fleshraker escala pelos 8 DV: CD 10 + floor(8/2) + 2 CON = 16
    const poison = sheet.abilitiesSpec.find((a) => a.effect.kind === "poison");
    expect(poison?.effect.kind === "poison" ? poison.effect.saveDc : null).toBe(16);

    // Vigor do Urso (+4 melhoria CON -> CON 19, mod +4 vs +2 = +2 PV/DV × 8 DV = +16 PV -> 68 PV)
    const conModGain = abilityModifier(sheet.abilities.con + 4) - abilityModifier(sheet.abilities.con);
    expect(conModGain).toBe(2);
    expect(sheet.maxHp + conModGain * sheet.totalHd).toBe(68);

    // Teto oficial: Druida 8 puro + Lobo (ajuste 0) + `natural-bond` nunca excede nível total 8
    const pureDruid8 = makeSyntheticSummit({
      druidLevel: 8,
      warshaperLevel: 0,
      feats: ["natural-bond", "toughness", "dodge", "iron-will"],
    });
    const wolfEff = computeEffectiveDruidCompanionLevel(pureDruid8, "wolf");
    expect(wolfEff.naturalBondBonus).toBe(0);
    expect(wolfEff.effectiveDruidLevel).toBe(8);
  });

  test("3. Talento apenas no legado / não canônico: exibe divergência exata e planeja correção explícita sem mutar ficha real nem conceder slot grátis", () => {
    // Caso A: Summit legado com 5/6 talentos preenchidos (1 espaço livre) e Vínculo Natural apenas em notas/pendências legadas
    const legacySummit = makeSyntheticSummit({
      feats: ["natural-spell", "toughness", "improved-initiative", "dodge", "combat-casting"],
      withLegacyMention: true,
    });
    const dinoHealthy39 = makeDinoRecord({
      vitals: { currentHp: 39, maxHp: 39, nonlethalDamage: 0, conditions: [], updatedAt: "2026-12-27T21:40:00.000Z" },
      legacyAudit: {
        authorizedByUserId: "gm-e0",
        authorizedAt: "2026-12-27T00:00:00.000Z",
        pendingReviewNotesPt: ["Natural Bond aguardando confirmação."],
      },
    });
    const snapshotOwnerBefore = JSON.stringify(legacySummit);
    const snapshotDinoBefore = JSON.stringify(dinoHealthy39);

    const audit = auditOwnerNaturalBondStatus(legacySummit, dinoHealthy39);
    expect(audit.status).toBe("legacy-only-mention");
    expect(audit.hasCanonicalFeat).toBe(false);
    expect(audit.eligibleForFeat).toBe(true);
    expect(audit.featSlots).toEqual({ used: 5, max: 6, freeSlots: 1 });
    expect(audit.legacyEvidence.length).toBeGreaterThanOrEqual(3);
    expect(audit.requiresExplicitConfirmation).toBe(true);
    expect(audit.companionDivergence?.current).toMatchObject({
      effectiveDruidLevel: 5,
      totalHd: 6,
      maxHp: 39,
      str: 18,
      dex: 20,
      naturalArmor: 8,
      hasDevotion: false,
      bearsEnduranceMaxHp: 51,
    });
    expect(audit.companionDivergence?.withNaturalBond).toMatchObject({
      effectiveDruidLevel: 8,
      totalHd: 8,
      maxHp: 52,
      str: 19,
      dex: 21,
      naturalArmor: 10,
      hasDevotion: true,
      devotionEnchantmentSaveBonus: 4,
      bearsEnduranceMaxHp: 68,
    });
    expect(audit.companionDivergence?.persistedVitals).toMatchObject({
      currentHp: 39,
      maxHp: 39,
      preservedDamage: 0,
      progressionDeltaIfApplied: 13,
      reconciledCurrentHpIfApplied: 52,
      reconciledMaxHpIfApplied: 52,
      looksLikeStaleUnreconciledPreBondHp: true,
    });

    // Sem confirmação explícita -> bloqueado
    const unconfirmed = planExplicitNaturalBondCorrection({
      ownerBuild: legacySummit,
      companionRecord: dinoHealthy39,
      confirmApply: false,
    });
    expect(unconfirmed.ok).toBe(false);
    if (!unconfirmed.ok) expect(unconfirmed.code).toBe("CONFIRMATION_REQUIRED");

    // Com confirmação explícita e 1 espaço livre -> usa o espaço real existente e reconcilia Dino para 52/52
    const plannedOpenSlot = planExplicitNaturalBondCorrection({
      ownerBuild: legacySummit,
      companionRecord: dinoHealthy39,
      confirmApply: true,
      nowIso: "2026-12-27T22:00:00.000Z",
    });
    expect(plannedOpenSlot.ok).toBe(true);
    if (!plannedOpenSlot.ok) return;
    expect(plannedOpenSlot.strategy).toBe("use-open-slot");
    expect(plannedOpenSlot.nextOwnerBuild.feats).toHaveLength(6);
    expect(plannedOpenSlot.nextOwnerBuild.feats).toContain("natural-bond");
    expect(plannedOpenSlot.resolvedPendingReviewSummaries).toHaveLength(1);
    expect(plannedOpenSlot.nextOwnerBuild.legacyImport?.pendingReviewItems).toHaveLength(1);
    expect(plannedOpenSlot.nextCompanionRecord?.vitals.maxHp).toBe(52);
    expect(plannedOpenSlot.nextCompanionRecord?.vitals.currentHp).toBe(52);
    expect(plannedOpenSlot.nextCompanionRecord?.legacyAudit?.pendingReviewNotesPt).toEqual([]);

    // ZERO mutação nas fichas originais!
    expect(JSON.stringify(legacySummit)).toBe(snapshotOwnerBefore);
    expect(JSON.stringify(dinoHealthy39)).toBe(snapshotDinoBefore);

    // Caso B: Todos os 6 espaços ocupados -> NÃO concede talento grátis; exige `replaceFeatId` explícito
    const fullSlotsSummit = makeSyntheticSummit();
    const blockedFull = planExplicitNaturalBondCorrection({
      ownerBuild: fullSlotsSummit,
      companionRecord: dinoHealthy39,
      confirmApply: true,
    });
    expect(blockedFull.ok).toBe(false);
    if (!blockedFull.ok) expect(blockedFull.code).toBe("NO_FREE_FEAT_SLOT");

    const swapped = planExplicitNaturalBondCorrection({
      ownerBuild: fullSlotsSummit,
      companionRecord: dinoHealthy39,
      confirmApply: true,
      replaceFeatId: "iron-will",
    });
    expect(swapped.ok).toBe(true);
    if (!swapped.ok) return;
    expect(swapped.strategy).toBe("swap-existing-feat");
    expect(swapped.removedFeatId).toBe("iron-will");
    expect(swapped.nextOwnerBuild.feats).toHaveLength(6);
    expect(swapped.nextOwnerBuild.feats).toContain("natural-bond");
    expect(swapped.nextOwnerBuild.feats).not.toContain("iron-will");

    // Caso C: String legada não canônica em `feats` ("Vínculo Natural") -> detectada e normalizada 1-para-1 sem slot grátis
    const nonCanonicalSummit = makeSyntheticSummit({
      feats: ["Vínculo Natural", "natural-spell", "toughness", "improved-initiative", "dodge", "iron-will"],
    });
    const nonCanonAudit = auditOwnerNaturalBondStatus(nonCanonicalSummit, dinoHealthy39);
    expect(nonCanonAudit.status).toBe("legacy-noncanonical-feat-id");
    expect(nonCanonAudit.nonCanonicalFeatEntries).toEqual(["Vínculo Natural"]);
    const normalized = planExplicitNaturalBondCorrection({
      ownerBuild: nonCanonicalSummit,
      companionRecord: dinoHealthy39,
      confirmApply: true,
    });
    expect(normalized.ok).toBe(true);
    if (!normalized.ok) return;
    expect(normalized.strategy).toBe("normalize-noncanonical-entry");
    expect(normalized.nextOwnerBuild.feats).toHaveLength(6);
    expect(normalized.nextOwnerBuild.feats).toContain("natural-bond");
    expect(normalized.nextOwnerBuild.feats).not.toContain("Vínculo Natural");
  });

  test("4. PV persistidos (39/39 vs 30/39 vs 39/52): preserva dano real, aplica diferença de progressão e propaga corretamente para projeção, História, Sandbox e próximo combate", () => {
    const summitWithBond = makeSyntheticSummit({
      feats: [
        "natural-bond",
        "natural-spell",
        "toughness",
        "improved-initiative",
        "dodge",
        "combat-casting",
      ],
    });
    const ownerCombatant = combatantFromBuild(summitWithBond, { x: 2, y: 4 });

    // (a) Persistido 39/39 pré-Vínculo Natural (0 de dano real) -> NÃO fica 39/52; sobe para 52/52 na projeção, História e próximo combate!
    const dinoPreBondHealthy = makeDinoRecord({
      vitals: { currentHp: 39, maxHp: 39, nonlethalDamage: 0, conditions: [], updatedAt: "2026-12-27T21:00:00.000Z" },
    });
    const sheetHealthy = computeAnimalCompanionSheet(summitWithBond, dinoPreBondHealthy);
    expect(projectCompanionForViewer(dinoPreBondHealthy, sheetHealthy, "player").currentHp).toBe(52);
    expect(projectCompanionForViewer(dinoPreBondHealthy, sheetHealthy, "player").maxHp).toBe(52);

    const nextCombatHealthy = buildCompanionCombatantsForParty({
      partyCombatants: [ownerCombatant],
      ownerBuilds: [summitWithBond],
      companions: [dinoPreBondHealthy],
      map: openMap(),
    });
    expect(nextCombatHealthy.companions[0]?.maxHp).toBe(52);
    expect(nextCombatHealthy.companions[0]?.hp).toBe(52);

    const storyHealthy = createStoryCompanionSnapshot({
      sourceCompanion: dinoPreBondHealthy,
      ownerHero: summitWithBond,
      ownerUserId: "player-jardel-e0",
      timestamp: "2026-12-27T22:00:00.000Z",
    });
    expect(storyHealthy?.vitals.maxHp).toBe(52);
    expect(storyHealthy?.vitals.currentHp).toBe(52);

    // (b) Persistido 30/39 pré-Vínculo Natural (9 de dano real) -> sobe para 43/52 preservando EXATAMENTE os 9 de dano real!
    const dinoPreBondWounded = makeDinoRecord({
      vitals: { currentHp: 30, maxHp: 39, nonlethalDamage: 0, conditions: [], updatedAt: "2026-12-27T21:00:00.000Z" },
    });
    const sheetWounded = computeAnimalCompanionSheet(summitWithBond, dinoPreBondWounded);
    expect(projectCompanionForViewer(dinoPreBondWounded, sheetWounded, "player").currentHp).toBe(43);
    const combatantWounded = combatantFromAnimalCompanion(
      sheetWounded,
      dinoPreBondWounded,
      ownerCombatant,
      { x: 3, y: 4 },
    );
    expect(combatantWounded.maxHp).toBe(52);
    expect(combatantWounded.hp).toBe(43);
    const storyWounded = createStoryCompanionSnapshot({
      sourceCompanion: dinoPreBondWounded,
      ownerHero: summitWithBond,
      ownerUserId: "player-jardel-e0",
      timestamp: "2026-12-27T22:00:00.000Z",
    });
    expect(storyWounded?.vitals.maxHp).toBe(52);
    expect(storyWounded?.vitals.currentHp).toBe(43);

    // (c) Persistido 39/52 com maxHp já em 52 (13 de dano real sofrido) -> permanece 39/52 (ZERO cura grátis!)
    const dinoRealDamage39of52 = makeDinoRecord({
      vitals: { currentHp: 39, maxHp: 52, nonlethalDamage: 0, conditions: [], updatedAt: "2026-12-27T21:30:00.000Z" },
    });
    const rec39of52 = reconcileCompanionVitalsForMaxHp(dinoRealDamage39of52.vitals, 52);
    expect(rec39of52.progressionDelta).toBe(0);
    expect(rec39of52.preservedDamage).toBe(13);
    expect(rec39of52.nextCurrentHp).toBe(39);
    expect(projectCompanionForViewer(dinoRealDamage39of52, sheetWounded, "player").currentHp).toBe(39);
    const nextCombat39of52 = combatantFromAnimalCompanion(
      sheetWounded,
      dinoRealDamage39of52,
      ownerCombatant,
      { x: 3, y: 4 },
    );
    expect(nextCombat39of52.maxHp).toBe(52);
    expect(nextCombat39of52.hp).toBe(39);

    // (d) Remoção de `natural-bond` com 9 de dano real (43/52 -> 30/39): preserva dano sem cura grátis
    const recDown = reconcileCompanionVitalsForMaxHp(
      { currentHp: 43, maxHp: 52, nonlethalDamage: 0, conditions: [], updatedAt: "2026-12-27T21:30:00.000Z" },
      39,
    );
    expect(recDown.progressionDelta).toBe(-13);
    expect(recDown.preservedDamage).toBe(9);
    expect(recDown.nextCurrentHp).toBe(30);
    expect(recDown.nextMaxHp).toBe(39);

    // (e) Companheiro morto (-12/39) JAMAIS é curado ou ressuscitado pela reconciliação de progressão
    const recDead = reconcileCompanionVitalsForMaxHp(
      {
        currentHp: -12,
        maxHp: 39,
        nonlethalDamage: 0,
        conditions: ["dead"],
        deathRecordedAt: "2026-12-27T20:00:00.000Z",
        updatedAt: "2026-12-27T20:00:00.000Z",
      },
      52,
    );
    expect(recDead.progressionDelta).toBe(0);
    expect(recDead.nextCurrentHp).toBe(-12);
    expect(recDead.vitals.conditions).toContain("dead");
    expect(recDead.vitals.deathRecordedAt).toBe("2026-12-27T20:00:00.000Z");

    // (f) Pós-combate em História (`syncStoryCompanionsFromCombat`) com ganho de progressão preserva dano real do combate
    const dummyEnemy = makeCombatant({
      id: "enemy-e0",
      name: "Orc",
      team: "monsters",
      kind: "monster",
      miniId: "orc",
      position: { x: 10, y: 4 },
      hp: 20,
      bab: 1,
      abilities: { str: 12, dex: 10, con: 12, int: 8, wis: 10, cha: 8 },
      attacks: [],
    });
    const summitNoBond = makeSyntheticSummit();
    const sheetNoBond = computeAnimalCompanionSheet(summitNoBond, dinoPreBondHealthy);
    const dinoInFight = combatantFromAnimalCompanion(sheetNoBond, dinoPreBondHealthy, ownerCombatant, { x: 3, y: 4 });
    const combat = startCombat({
      seed: 901,
      party: [ownerCombatant, dinoInFight],
      monsters: [dummyEnemy],
      map: openMap(),
    });
    // Dino levou 11 de dano real durante o combate (39 -> 28/39)
    combat.combatants.find((c) => c.id === dinoInFight.id)!.hp = 28;
    // Dono agora possui `natural-bond` -> pós-combate reconcilia para 41/52 (exatos 11 de dano preservados)
    const syncedAfterFight = syncStoryCompanionsFromCombat(
      [dinoPreBondHealthy],
      [summitWithBond],
      combat,
      "2026-12-27T22:10:00.000Z",
    );
    expect(syncedAfterFight?.[0]?.vitals.maxHp).toBe(52);
    expect(syncedAfterFight?.[0]?.vitals.currentHp).toBe(41);

    // (g) Arena Sandbox entra limpa em 52/52 sem mutar o registro global (30/39)
    const sandbox = buildSandboxCompanionSnapshot({
      sourceCompanion: dinoPreBondWounded,
      sandboxOwnerId: newSandboxInstanceId(),
      ownerId: "player-jardel-e0",
      ownerBuild: summitWithBond,
    });
    expect(sandbox.companion.vitals.maxHp).toBe(52);
    expect(sandbox.companion.vitals.currentHp).toBe(52);
    expect(dinoPreBondWounded.vitals.currentHp).toBe(30);
    expect(dinoPreBondWounded.vitals.maxHp).toBe(39);
  });
});
