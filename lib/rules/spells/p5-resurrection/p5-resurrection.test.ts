import { describe, expect, test } from "vitest";
import {
  combatantFromAnimalCompanion,
  computeAnimalCompanionSheet,
  recordAnimalCompanionDeath,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import type { CharacterBuild } from "@/lib/rules/types";
import {
  applyCompanionDeathPenaltiesToCombatant,
  applyMaterialConsumptionToBuild,
  assessDeathMetadata,
  createPhysicalDiamondInstance,
  evaluateClericResurrection,
  evaluateCompanionResurrectionPenalty,
  evaluateHeroResurrectionPenalty,
  evaluateResurrectionDeadline,
  evaluateResurrectionMaterialComponents,
  HOLY_WATER_ITEM_ID,
  listDivineResurrectionScrolls,
  P5_BOUNDARY_SPECS,
  P5_RESURRECTION_INTEGRATION_STATUS,
  P5_RESURRECTION_SPECS,
  planClericResurrection,
  validateLegacyDeathMetadata,
  type DeathMetadataRecord,
} from "./index";

function makeSyntheticSummit(): CharacterBuild {
  return {
    id: "synth-summit",
    name: "Summit Porter (Sintético)",
    raceId: "human",
    classId: "druid",
    level: 13,
    classes: [
      { classId: "druid", level: 8 },
      { classId: "warshaper", level: 5 },
    ],
    alignment: "N",
    baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 18, cha: 10 },
    skillRanks: { "handle-animal": 11 },
    feats: ["natural-spell"],
    weaponId: "quarterstaff",
    armorId: "leather",
    shieldId: null,
    spells: [],
    xp: 78_000,
    ownerId: "user-summit",
    goldCp: 120_000,
    inventoryInstances: [],
    bag: [],
  };
}

function makeSyntheticRamza(options?: {
  preparedCircle5?: string[];
  preparedCircle7?: string[];
  wis?: number;
  clericLevel?: number;
  diamonds?: CharacterBuild["inventoryInstances"];
  bag?: string[];
}): CharacterBuild {
  const clericLevel = options?.clericLevel ?? 13;
  return {
    id: "synth-ramza",
    name: "Ramza (Sintético)",
    raceId: "human",
    classId: "cleric",
    level: clericLevel,
    classes: [{ classId: "cleric", level: clericLevel }],
    alignment: "NB",
    baseScores: {
      str: 14,
      dex: 10,
      con: 14,
      int: 12,
      wis: options?.wis ?? 20,
      cha: 14,
    },
    skillRanks: { heal: 10, concentration: 14 },
    feats: [],
    weaponId: "mace",
    armorId: "full-plate",
    shieldId: null,
    spells: [],
    grimoire: {
      preparedSpells: {
        "5": options?.preparedCircle5 ?? ["raise-dead"],
        "7": options?.preparedCircle7 ?? ["resurrection"],
      },
      revision: 1,
    },
    xp: 78_000,
    ownerId: "user-ramza",
    goldCp: 800_000,
    inventoryInstances: options?.diamonds ?? [],
    bag: options?.bag ?? [],
  };
}

function makeDeadSyntheticDino(ownerHero: CharacterBuild, speciesId = "fleshraker"): AnimalCompanionRecord {
  const draft: AnimalCompanionRecord = {
    id: "story_comp_synth_dino",
    ownerContext: "character",
    ownerEntityId: ownerHero.id,
    ownerUserId: ownerHero.ownerId ?? "user-summit",
    kind: "animal-companion",
    name: "Dino Sauro (Sintético)",
    speciesId,
    miniId: speciesId === "fleshraker" ? "fleshraker-dino" : speciesId,
    status: "active",
    knownTricks: ["attack", "defend", "heel"],
    bonusTricks: ["flank", "guard"],
    feats: ["improved-initiative"],
    skillRanks: { spot: 4, listen: 4 },
    vitals: {
      currentHp: 39,
      maxHp: 39,
      nonlethalDamage: 0,
      conditions: [],
      updatedAt: "2026-12-27T12:00:00.000Z",
    },
    revision: 1,
    createdAt: "2026-12-27T10:00:00.000Z",
    updatedAt: "2026-12-27T12:00:00.000Z",
  };
  return recordAnimalCompanionDeath(draft, "2026-12-27T12:15:00.000Z");
}

describe("P5-A — Módulo puro de ressurreição SRD 3.5", () => {
  test("mantém status de integração isolado sem alterar motor compartilhado e respeita fronteiras P5/P6", () => {
    expect(P5_RESURRECTION_INTEGRATION_STATUS.runtimeRegistered).toBe(false);
    expect(P5_RESURRECTION_INTEGRATION_STATUS.catalogPromoted).toBe(false);
    expect(P5_RESURRECTION_INTEGRATION_STATUS.sharedEngineTouched).toBe(false);
    expect(P5_RESURRECTION_SPECS["raise-dead"].clericCircle).toBe(5);
    expect(P5_RESURRECTION_SPECS["raise-dead"].diamondCostGp).toBe(5_000);
    expect(P5_RESURRECTION_SPECS["raise-dead"].castingTimeSeconds).toBe(60);
    expect(P5_RESURRECTION_SPECS.resurrection.clericCircle).toBe(7);
    expect(P5_RESURRECTION_SPECS.resurrection.diamondCostGp).toBe(10_000);
    expect(P5_RESURRECTION_SPECS.resurrection.castingTimeSeconds).toBe(600);
    expect(P5_RESURRECTION_SPECS.resurrection.requiresHolyWater).toBe(true);
    expect(P5_RESURRECTION_SPECS["true-resurrection"].clericCircle).toBe(9);
    expect(P5_RESURRECTION_SPECS["true-resurrection"].diamondCostGp).toBe(25_000);
    expect(P5_BOUNDARY_SPECS.reincarnate.handling).toBe("adjudication-only");
    expect(P5_BOUNDARY_SPECS["gentle-repose"].handling).toBe("preservation-hook");
  });

  test("D4: morto legado sem causa/corpo/relógio fica bloqueado e NUNCA recebe atribuição silenciosa", () => {
    const summit = makeSyntheticSummit();
    const dino = makeDeadSyntheticDino(summit);
    const ramza = makeSyntheticRamza({
      diamonds: [createPhysicalDiamondInstance({ instanceId: "d1", itemId: "diamond-5000gp" })],
    });

    const assessment = assessDeathMetadata(true, undefined);
    expect(assessment.status).toBe("unverified-legacy");
    expect(assessment.requiresExplicitValidation).toBe(true);
    expect(assessment.missingFields).toEqual([
      "deathAtElapsedSeconds",
      "deathCause",
      "bodyState",
    ]);

    const evalRes = evaluateClericResurrection({
      spellId: "raise-dead",
      casterBuild: ramza,
      targetKind: "animal-companion",
      targetCompanion: dino,
      targetOwnerBuild: summit,
      targetDeathMetadata: undefined,
      ownerHasOtherActiveCompanion: false,
      currentElapsedSeconds: 7200,
      outOfCombatAllowed: true,
    });
    expect(evalRes.eligible).toBe(false);
    expect(evalRes.blocks.map((b) => b.code)).toContain("legacy-death-metadata-unverified");

    // Tentativa sem confirmação explícita é rejeitada
    const unconfirmed = validateLegacyDeathMetadata(undefined, {
      deathAtElapsedSeconds: 3600,
      deathCause: "hp-damage",
      bodyState: "whole",
      currentElapsedSeconds: 7200,
      validatedBy: "owner",
      explicitUserConfirmed: false,
    });
    expect(unconfirmed.ok).toBe(false);

    // Tentativa com relógio futuro é rejeitada
    const future = validateLegacyDeathMetadata(undefined, {
      deathAtElapsedSeconds: 9999,
      deathCause: "hp-damage",
      bodyState: "whole",
      currentElapsedSeconds: 7200,
      validatedBy: "owner",
      explicitUserConfirmed: true,
    });
    expect(future.ok).toBe(false);

    // Validação explícita libera a avaliação
    const validated = validateLegacyDeathMetadata(undefined, {
      deathAtElapsedSeconds: 3600,
      deathCause: "hp-damage",
      bodyState: "whole",
      currentElapsedSeconds: 7200,
      validatedBy: "owner",
      validatedByUserId: "user-summit",
      explicitUserConfirmed: true,
      notePt: "Dino caiu por dano letal no Cap. 5.",
    });
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;
    expect(assessDeathMetadata(true, validated.metadata).status).toBe("validated-legacy");

    const afterEval = evaluateClericResurrection({
      spellId: "raise-dead",
      casterBuild: ramza,
      targetKind: "animal-companion",
      targetCompanion: dino,
      targetOwnerBuild: summit,
      targetDeathMetadata: validated.metadata,
      ownerHasOtherActiveCompanion: false,
      currentElapsedSeconds: 7200,
      outOfCombatAllowed: true,
    });
    expect(afterEval.eligible).toBe(true);
  });

  test("D1: exige diamantes físicos somáveis (rejeita ouro solto, bolsa de componentes e pó de diamante) e consome atomicamente", () => {
    const summit = makeSyntheticSummit();
    const dino = makeDeadSyntheticDino(summit);
    const meta: DeathMetadataRecord = {
      deathAtElapsedSeconds: 3600,
      deathCause: "hp-damage",
      bodyState: "whole",
    };

    // Ramza tem 8.000 PO em ouro + pó de diamante de 100 PO (50 unidades = 5.000 PO em pó!), mas ZERO diamantes inteiros
    const ramzaNoDiamonds = makeSyntheticRamza({
      diamonds: [
        {
          instanceId: "dust-1",
          itemId: "diamond-dust-100gp",
          quantity: 50,
          identified: true,
          origin: "shop",
          rulesVersion: "srd-3.5-v1",
          resolved: {
            namePt: "Pó de Diamante (100 PO)",
            slot: "goods",
            summaryPt: "Pó de diamante",
            magical: false,
            priceCp: 10_000,
            weightLb: 0,
            support: "automated",
            bonuses: [],
            baseId: "diamond-dust-100gp",
            tradeGood: true,
            consumable: true,
          },
        },
      ],
      bag: ["spell-component-pouch"],
    });

    const checkEmpty = evaluateResurrectionMaterialComponents("raise-dead", [ramzaNoDiamonds]);
    expect(checkEmpty.hasSufficientDiamonds).toBe(false);
    expect(checkEmpty.availableDiamondCp).toBe(0);
    expect(checkEmpty.shortfallDiamondCp).toBe(500_000);

    const blocked = evaluateClericResurrection({
      spellId: "raise-dead",
      casterBuild: ramzaNoDiamonds,
      targetKind: "animal-companion",
      targetCompanion: dino,
      targetOwnerBuild: summit,
      targetDeathMetadata: meta,
      ownerHasOtherActiveCompanion: false,
      currentElapsedSeconds: 7200,
      outOfCombatAllowed: true,
    });
    expect(blocked.eligible).toBe(false);
    expect(blocked.blocks.map((b) => b.code)).toContain("missing-physical-diamonds");

    // Agora com 5 diamantes físicos de 1.000 PO somando 5.000 PO
    const ramzaWithGems = makeSyntheticRamza({
      diamonds: [
        createPhysicalDiamondInstance({ instanceId: "gem-a", itemId: "diamond-1000gp", quantity: 3 }),
        createPhysicalDiamondInstance({ instanceId: "gem-b", itemId: "diamond-1000gp", quantity: 3 }),
      ],
    });
    const plan = planClericResurrection({
      spellId: "raise-dead",
      casterBuild: ramzaWithGems,
      targetKind: "animal-companion",
      targetCompanion: dino,
      targetOwnerBuild: summit,
      targetDeathMetadata: meta,
      ownerHasOtherActiveCompanion: false,
      currentElapsedSeconds: 7200,
      outOfCombatAllowed: true,
    });
    expect(plan.castingTimeSeconds).toBe(60);
    expect(plan.materialConsumptions.reduce((s, c) => s + c.valueCpConsumed, 0)).toBe(500_000);

    const afterConsume = applyMaterialConsumptionToBuild(ramzaWithGems, plan.materialConsumptions);
    const remaining = evaluateResurrectionMaterialComponents("raise-dead", [afterConsume]);
    expect(remaining.availableDiamondCp).toBe(100_000); // Sobrou exatamente 1 diamante de 1.000 PO!
    expect(afterConsume.goldCp).toBe(ramzaWithGems.goldCp); // Ouro intacto!
  });

  test("SRD 3.5: bloqueia conversão espontânea, prazo 1 dia/NC, corpo parcial/efeito de morte em 5º e libera em Ressurreição 7º", () => {
    const summit = makeSyntheticSummit();
    const dino = makeDeadSyntheticDino(summit);
    const ramza = makeSyntheticRamza({
      diamonds: [
        createPhysicalDiamondInstance({ instanceId: "d10k", itemId: "diamond-10000gp" }),
      ],
      bag: [HOLY_WATER_ITEM_ID],
    });

    // 1) Conversão espontânea proibida
    const spont = evaluateClericResurrection({
      spellId: "raise-dead",
      casterBuild: ramza,
      targetKind: "animal-companion",
      targetCompanion: dino,
      targetOwnerBuild: summit,
      targetDeathMetadata: {
        deathAtElapsedSeconds: 0,
        deathCause: "hp-damage",
        bodyState: "whole",
      },
      ownerHasOtherActiveCompanion: false,
      currentElapsedSeconds: 3600,
      outOfCombatAllowed: true,
      attemptedSpontaneousCureConversion: true,
    });
    expect(spont.eligible).toBe(false);
    expect(spont.blocks.map((b) => b.code)).toContain("spontaneous-cure-conversion-forbidden");

    // 2) Prazo excedido: NC 13 → limite 13 dias; 14 dias depois bloqueia Raise Dead, mas Ressurreição (7º) permite!
    const fourteenDays = 14 * 24 * 3600;
    const expiredRaise = evaluateClericResurrection({
      spellId: "raise-dead",
      casterBuild: ramza,
      targetKind: "animal-companion",
      targetCompanion: dino,
      targetOwnerBuild: summit,
      targetDeathMetadata: {
        deathAtElapsedSeconds: 0,
        deathCause: "death-effect",
        bodyState: "partial",
      },
      ownerHasOtherActiveCompanion: false,
      currentElapsedSeconds: fourteenDays,
      outOfCombatAllowed: true,
    });
    expect(expiredRaise.eligible).toBe(false);
    expect(expiredRaise.blocks.map((b) => b.code)).toEqual(
      expect.arrayContaining(["time-limit-exceeded", "cause-death-effect", "body-not-whole"]),
    );

    // Gentle Repose pausa a decomposição no cálculo de prazo
    const withGentleRepose = evaluateResurrectionDeadline({
      spellId: "raise-dead",
      casterLevel: 13,
      currentElapsedSeconds: fourteenDays,
      metadata: {
        deathAtElapsedSeconds: 0,
        deathCause: "hp-damage",
        bodyState: "whole",
        gentleReposeUntilElapsedSeconds: 5 * 24 * 3600,
      },
    });
    expect(withGentleRepose.withinLimit).toBe(true); // 14d - 5d = 9d <= 13d

    // Ressurreição (7º) aceita 14 dias, death-effect e corpo parcial (com água benta + 10.000 PO diamantes)
    const res7 = evaluateClericResurrection({
      spellId: "resurrection",
      casterBuild: ramza,
      targetKind: "animal-companion",
      targetCompanion: dino,
      targetOwnerBuild: summit,
      targetDeathMetadata: {
        deathAtElapsedSeconds: 0,
        deathCause: "death-effect",
        bodyState: "partial",
      },
      ownerHasOtherActiveCompanion: false,
      currentElapsedSeconds: fourteenDays,
      outOfCombatAllowed: true,
    });
    expect(res7.eligible).toBe(true);
    expect(res7.castingTimeSeconds).toBe(600);
    expect(res7.penaltyPreview?.hpOnReturn).toBe(res7.penaltyPreview?.nextMaxHp);

    // Sem água benta, Ressurreição (7º) bloqueia
    const ramzaNoWater = makeSyntheticRamza({
      diamonds: [createPhysicalDiamondInstance({ instanceId: "d10k", itemId: "diamond-10000gp" })],
      bag: [],
    });
    const res7NoWater = evaluateClericResurrection({
      spellId: "resurrection",
      casterBuild: ramzaNoWater,
      targetKind: "animal-companion",
      targetCompanion: dino,
      targetOwnerBuild: summit,
      targetDeathMetadata: {
        deathAtElapsedSeconds: 0,
        deathCause: "hp-damage",
        bodyState: "whole",
      },
      ownerHasOtherActiveCompanion: false,
      currentElapsedSeconds: 3600,
      outOfCombatAllowed: true,
    });
    expect(res7NoWater.eligible).toBe(false);
    expect(res7NoWater.blocks.map((b) => b.code)).toContain("missing-holy-water");
  });

  test("D5: penalidade mecânica real em Fleshraker (6 DV → 5 DV, PV=5 em 5º vs cheio em 7º, BBA/TR/CD veneno) e bloqueio CON ≤ 2 em 1 DV", () => {
    const summit = makeSyntheticSummit();
    const dino = makeDeadSyntheticDino(summit, "fleshraker");
    const baseSheet = computeAnimalCompanionSheet(summit, dino);
    expect(baseSheet.totalHd).toBe(6); // Fleshraker base 4 DV + 2 bônus (Druida efetivo 5)
    const basePoisonDc = baseSheet.abilitiesSpec.find((s) => s.effect.kind === "poison")?.effect;
    expect(basePoisonDc?.kind).toBe("poison");

    const raisePenalty = evaluateCompanionResurrectionPenalty({
      ownerBuild: summit,
      companion: dino,
      deathMetadata: { deathAtElapsedSeconds: 0, deathCause: "hp-damage", bodyState: "whole" },
      spellId: "raise-dead",
    });
    expect(raisePenalty.survivable).toBe(true);
    expect(raisePenalty.deltaLostHd).toBe(1);
    expect(raisePenalty.effectiveTotalHdAfter).toBe(5);
    expect(raisePenalty.nextMaxHp).toBeLessThan(baseSheet.maxHp);
    expect(raisePenalty.hpOnReturn).toBe(5); // SRD Raise Dead: PV = DVs atuais!
    expect(raisePenalty.nextBab).toBe(Math.floor(5 * 0.75)); // +3
    expect(raisePenalty.nextSaves.fort).toBe(2 + Math.floor(5 / 2) + 2); // 6 vs 7 antes
    expect(raisePenalty.nextPoisonSaveDc).toBe(10 + Math.floor(5 / 2) + 2); // CD 14 (antes CD 15!)
    expect(raisePenalty.restorationImmutable).toBe(true);

    // Aplicação direta ao Combatant pronto para a próxima luta
    const combatant = combatantFromAnimalCompanion(
      baseSheet,
      { ...dino, status: "active", vitals: { ...dino.vitals, currentHp: raisePenalty.hpOnReturn, conditions: [] } },
      { id: summit.id, team: "party", ownerId: summit.ownerId },
      { x: 1, y: 1 },
    );
    const penalizedUnit = applyCompanionDeathPenaltiesToCombatant(combatant, raisePenalty);
    expect(penalizedUnit.hitDiceCount).toBe(5);
    expect(penalizedUnit.maxHp).toBe(raisePenalty.nextMaxHp);
    expect(penalizedUnit.hp).toBe(5);
    expect(penalizedUnit.bab).toBe(3);
    expect(penalizedUnit.deathLostLevels).toBe(1);
    const unitPoison = penalizedUnit.abilitiesSpec?.find((s) => s.effect.kind === "poison")?.effect;
    expect(unitPoison?.kind === "poison" ? unitPoison.saveDc : null).toBe(14);

    // Companheiro 1 DV (Águia com Druida 1) → perde −2 CON; se já tiver CON ≤ 2, bloqueia!
    const lowDruid: CharacterBuild = { ...summit, level: 1, classes: [{ classId: "druid", level: 1 }] };
    const eagle = makeDeadSyntheticDino(lowDruid, "eagle");
    const eagleSheet = computeAnimalCompanionSheet(lowDruid, eagle);
    expect(eagleSheet.totalHd).toBe(1);

    const firstEaglePenalty = evaluateCompanionResurrectionPenalty({
      ownerBuild: lowDruid,
      companion: eagle,
      deathMetadata: { deathAtElapsedSeconds: 0, deathCause: "hp-damage", bodyState: "whole" },
      spellId: "raise-dead",
    });
    expect(firstEaglePenalty.survivable).toBe(true);
    expect(firstEaglePenalty.deltaLostHd).toBe(0);
    expect(firstEaglePenalty.deltaLostCon).toBe(2);
    expect(firstEaglePenalty.effectiveConAfter).toBe(eagleSheet.abilities.con - 2);

    const lethalConPenalty = evaluateCompanionResurrectionPenalty({
      ownerBuild: lowDruid,
      companion: eagle,
      deathMetadata: {
        deathAtElapsedSeconds: 0,
        deathCause: "hp-damage",
        bodyState: "whole",
        deathLostCon: eagleSheet.abilities.con - 2,
      },
      spellId: "raise-dead",
    });
    expect(lethalConPenalty.survivable).toBe(false);
    expect(lethalConPenalty.blockReason?.code).toBe("con-too-low-for-penalty");
  });

  test("D5 (Heróis): calcula perda de nível, perda determinística de 50% de magias em Raise Dead e preservação em Resurrection", () => {
    const ramza = makeSyntheticRamza();
    const entries = ["cleric:1:0", "cleric:2:0", "cleric:3:0", "cleric:4:0", "cleric:5:0", "cleric:6:0"];

    const raiseHero = evaluateHeroResurrectionPenalty({
      heroBuild: ramza,
      spellId: "raise-dead",
      rngSeed: 4242,
      preparedEntryIdsRemaining: entries,
    });
    expect(raiseHero.survivable).toBe(true);
    expect(raiseHero.deltaLostLevels).toBe(1);
    expect(raiseHero.effectiveLevelAfter).toBe(12);
    expect(raiseHero.hpOnReturn).toBe(12);
    expect(raiseHero.restorationImmutable).toBe(true);
    // Determinístico com mesma seed
    const raiseHeroRepeat = evaluateHeroResurrectionPenalty({
      heroBuild: ramza,
      spellId: "raise-dead",
      rngSeed: 4242,
      preparedEntryIdsRemaining: entries,
    });
    expect(raiseHeroRepeat.lostPreparedEntryIds).toEqual(raiseHero.lostPreparedEntryIds);

    const resHero = evaluateHeroResurrectionPenalty({
      heroBuild: ramza,
      spellId: "resurrection",
      rngSeed: 4242,
      preparedEntryIdsRemaining: entries,
    });
    expect(resHero.hpOnReturn).toBe(resHero.nextMaxHp);
    expect(resHero.lostPreparedEntryIds).toEqual([]);
  });

  test("pergaminho divino íntegro permite conjuração sem exigir diamantes extras e valida ownership/consentimento Co-op", () => {
    const summit = makeSyntheticSummit();
    const dino = makeDeadSyntheticDino(summit);
    const meta: DeathMetadataRecord = {
      deathAtElapsedSeconds: 1200,
      deathCause: "hp-damage",
      bodyState: "whole",
    };

    const ramzaWithScroll = makeSyntheticRamza({
      preparedCircle5: [],
      preparedCircle7: [],
      diamonds: [
        {
          instanceId: "scroll-rd-1",
          itemId: "scroll-divine-raise-dead-cl9",
          quantity: 1,
          charges: 1,
          maxCharges: 1,
          identified: true,
          paidCp: 612_500,
          origin: "shop",
          rulesVersion: "srd-3.5-v1",
          resolved: {
            namePt: "Pergaminho de Reviver os Mortos (divino, NC 9)",
            slot: "consumable",
            summaryPt: "Pergaminho divino de 5º círculo (NC 9)",
            magical: true,
            priceCp: 612_500,
            weightLb: 0,
            support: "reference",
            bonuses: [],
            baseId: "raise-dead",
            consumable: true,
          },
        },
      ],
    });

    const scrolls = listDivineResurrectionScrolls([ramzaWithScroll], "raise-dead", 13);
    expect(scrolls).toHaveLength(1);
    expect(scrolls[0]!.materialPriceVerified).toBe(true);

    // Em Co-op sem consentimento do dono do companheiro → bloqueia explicitamente
    const awaitingConsent = evaluateClericResurrection({
      spellId: "raise-dead",
      casterBuild: ramzaWithScroll,
      targetKind: "animal-companion",
      targetCompanion: dino,
      targetOwnerBuild: summit,
      targetDeathMetadata: meta,
      ownerHasOtherActiveCompanion: false,
      currentElapsedSeconds: 3600,
      outOfCombatAllowed: true,
      strictScrollMaterialIntegrity: true,
      coopContext: {
        actingUserId: "user-ramza",
        ownerConsentGranted: false,
      },
    });
    expect(awaitingConsent.eligible).toBe(false);
    expect(awaitingConsent.requiresCoopOwnerConsent).toBe(true);
    expect(awaitingConsent.blocks.map((b) => b.code)).toContain("owner-consent-required");

    // Com consentimento do dono do companheiro → libera e consome apenas o pergaminho
    const plan = planClericResurrection({
      spellId: "raise-dead",
      casterBuild: ramzaWithScroll,
      targetKind: "animal-companion",
      targetCompanion: dino,
      targetOwnerBuild: summit,
      targetDeathMetadata: meta,
      ownerHasOtherActiveCompanion: false,
      currentElapsedSeconds: 3600,
      outOfCombatAllowed: true,
      strictScrollMaterialIntegrity: true,
      coopContext: {
        actingUserId: "user-ramza",
        ownerConsentGranted: true,
      },
    });
    expect(plan.source.kind).toBe("scroll");
    expect(plan.materialConsumptions).toHaveLength(1);
    expect(plan.materialConsumptions[0]!.kind).toBe("scroll");
  });
});
