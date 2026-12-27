import { describe, expect, test, vi } from "vitest";
import { getSpellShard } from "@/lib/data/compendium/shards";
import {
  GENERIC_UNPERCEIVED_OBJECT_ERROR,
  GENERIC_UNPERCEIVED_TARGET_ERROR,
  R2_CATALOG_SPELL_DEFS,
  R2_INFLICT_MASS_IDS,
  R2_PLANNED_COVERAGE_NOTES,
  R2_SPELL_IDS,
  R2_SPELL_SPECS,
  canonicalizeR2SpellId,
  classifyInflictMassTarget,
  collectFlameStrikeCylinderTargets,
  computeFlameStrikeDiceCount,
  computeShatterAreaWeightLimitLb,
  computeShatterCrystallineDiceCount,
  computeShatterSingleObjectWeightLimitLb,
  evaluateFlameStrikeEnergyBreakdown,
  getInflictMassTargetMenuEligibility,
  getR2SpellSpec,
  hasOnlyHiddenPendingRolls,
  isR2InflictMassSpellId,
  isR2SpellId,
  isShatterBrittleMaterial,
  previewFlameStrikeCylinderForUi,
  projectR2ResolutionForViewer,
  projectR2RollRequirementsForViewer,
  resolveFlameStrikePlan,
  resolveInflictMassPlan,
  resolveShatterPlan,
  splitFlameStrikeDamage,
  validateR2CastOrigin,
  type FlameStrikeRequest,
  type R2AuthoritativePerceptionContext,
  type R2HostVerifiedOriginContext,
} from "./index";
import {
  R2_OPEN_MAP,
  makeHostExecution,
  makeHostOrigin,
  makeHostPerception,
  makeShatterObject,
  makeSyntheticCleric13,
  makeSyntheticCleric3,
  makeSyntheticDruid8,
  makeSyntheticRebukeCleric,
  makeSyntheticState,
  makeTargetCombatant,
} from "./fixtures";

describe("R2 Specs & Compendium Cross-Check", () => {
  test("confirma todos os 6 IDs canônicos, namePt exato do shard e discrepâncias do parser em Inflict Mass", () => {
    const shardById = new Map(getSpellShard().map((s) => [s.id, s]));
    expect(R2_SPELL_IDS).toEqual([
      "shatter",
      "inflict-light-wounds-mass",
      "inflict-moderate-wounds-mass",
      "inflict-serious-wounds-mass",
      "inflict-critical-wounds-mass",
      "flame-strike",
    ]);
    expect(R2_INFLICT_MASS_IDS).toHaveLength(4);

    for (const id of R2_SPELL_IDS) {
      const shard = shardById.get(id);
      expect(shard, `shard faltando ${id}`).toBeDefined();
      const spec = getR2SpellSpec(id);
      expect(spec.namePt).toBe(shard!.namePt);
      expect(spec.nameEn).toBe(shard!.nameEn);
      expect(spec.school).toBe(shard!.school);
      expect(spec.descriptors).toEqual(shard!.descriptors);
      expect(spec.levelsByList).toEqual(shard!.levelsByList);
      expect(spec.requiresAttackRoll).toBe(false);
      expect(spec.allowsCriticalDamage).toBe(false);
      expect(R2_PLANNED_COVERAGE_NOTES[id]).toBeTruthy();
    }

    expect(R2_SPELL_SPECS.shatter.honestCatalogSupport).toBe("reference");
    for (const id of R2_INFLICT_MASS_IDS) {
      expect(R2_SPELL_SPECS[id].honestCatalogSupport).toBe("partial");
    }
    expect(R2_CATALOG_SPELL_DEFS.every((d) => d.support === (d.id === "shatter" ? "reference" : "partial"))).toBe(true);

    for (const id of [
      "inflict-moderate-wounds-mass",
      "inflict-serious-wounds-mass",
      "inflict-critical-wounds-mass",
    ] as const) {
      const shard = shardById.get(id)!;
      expect(shard.range.kind).toBe("special");
      expect(shard.savingThrow.save).toBe("none");
      expect(shard.spellResistance.applies).toBe(false);

      const spec = R2_SPELL_SPECS[id];
      expect(spec.rangeSpec.kind).toBe("close");
      expect(spec.save.type).toBe("will");
      expect(spec.save.effect).toBe("half");
      expect(spec.spellResistance.applies).toBe(true);
      expect(spec.parserDiscrepancy?.srdInheritedFrom).toBe("inflict-light-wounds-mass");
    }

    expect(canonicalizeR2SpellId("despedacar")).toBe("shatter");
    expect(canonicalizeR2SpellId("mass-inflict-serious-wounds")).toBe("inflict-serious-wounds-mass");
    expect(canonicalizeR2SpellId("coluna-de-chamas")).toBe("flame-strike");
    expect(isR2SpellId("mass-inflict-critical-wounds")).toBe(true);
    expect(isR2InflictMassSpellId("inflict-serious-wounds-mass")).toBe(true);
    expect(isR2InflictMassSpellId("flame-strike")).toBe(false);
  });
});

describe("R2 Origem Canônica, NC, CD, Forma, Antimagia e AoO", () => {
  test("valida NC mínimo/máximo, níveis negativos, CD por lista (Clérigo 5 vs Druida 4) e Foco em Magia", () => {
    const cleric13 = makeSyntheticCleric13({
      feats: ["spell-focus"],
      spellFocusSchool: "evocation",
    });
    const druid8 = makeSyntheticDruid8();
    const state = makeSyntheticState([cleric13, druid8]);

    const cFs = validateR2CastOrigin(state, cleric13, "flame-strike", {
      preparedEntryId: "prep:syn-c13:5:flame-strike:0",
    });
    expect(cFs.ok).toBe(true);
    if (cFs.ok) {
      expect(cFs.origin.effectiveCircle).toBe(5);
      expect(cFs.origin.effectiveCasterLevel).toBe(13);
      expect(cFs.origin.saveDc).toBe(22);
    }

    const dFs = validateR2CastOrigin(state, druid8, "flame-strike", {
      preparedEntryId: "prep:syn-d8:4:flame-strike:0",
    });
    expect(dFs.ok).toBe(true);
    if (dFs.ok) {
      expect(dFs.origin.effectiveCircle).toBe(4);
      expect(dFs.origin.effectiveCasterLevel).toBe(8);
      expect(dFs.origin.saveDc).toBe(19);
    }

    const drainedCleric = makeSyntheticCleric13({ negativeLevels: 15 });
    const drainedRes = validateR2CastOrigin(state, drainedCleric, "shatter", {
      preparedEntryId: "prep:syn-c13:2:shatter:0",
    });
    expect(drainedRes.ok).toBe(true);
    if (drainedRes.ok) {
      expect(drainedRes.origin.rawCasterLevel).toBe(13);
      expect(drainedRes.origin.negativeLevelPenalty).toBe(15);
      expect(drainedRes.origin.effectiveCasterLevel).toBe(1);
    }
  });

  test("rejeita origens ilegítimas, fallback legado, slot sem preparedEntryId, entry não-executável e domínio não concedido pelo host", () => {
    const druid8 = makeSyntheticDruid8({
      preparedEntries: [
        {
          entryId: "bad:d8:shatter",
          spellId: "shatter",
          progressionId: "druid",
          circle: 2,
          domainRestricted: false,
          spent: false,
          executable: true,
        },
        {
          entryId: "bad:d8:inflict",
          spellId: "inflict-serious-wounds-mass",
          progressionId: "druid",
          circle: 7,
          domainRestricted: false,
          spent: false,
          executable: true,
        },
        {
          entryId: "bad:d8:circle5-fs",
          spellId: "flame-strike",
          progressionId: "druid",
          circle: 5,
          domainRestricted: false,
          spent: false,
          executable: true,
        },
      ],
    });
    const cleric13 = makeSyntheticCleric13({
      preparedEntries: [
        ...makeSyntheticCleric13().preparedEntries!,
        {
          entryId: "bad:c13:circle4-fs",
          spellId: "flame-strike",
          progressionId: "cleric",
          circle: 4,
          domainRestricted: false,
          spent: false,
          executable: true,
        },
        {
          entryId: "bad:c13:circle8-crit",
          spellId: "inflict-critical-wounds-mass",
          progressionId: "cleric",
          circle: 8,
          domainRestricted: false,
          spent: false,
          executable: true,
        },
        {
          entryId: "bad:c13:dom-serious",
          spellId: "inflict-serious-wounds-mass",
          progressionId: "cleric",
          circle: 7,
          domainRestricted: true,
          nativeDomainCircle: 7,
          spent: false,
          executable: true,
        },
        {
          entryId: "bad:c13:not-exec",
          spellId: "shatter",
          progressionId: "cleric",
          circle: 2,
          domainRestricted: false,
          spent: false,
          executable: false,
        },
      ],
    });
    const legacyOnlyCleric = makeSyntheticCleric13({
      id: "legacy-only-cleric",
      preparedEntries: [],
      spells: [{ id: "shatter", remaining: 2 }],
    });
    const lowWisCleric = makeSyntheticCleric13({
      abilities: { str: 14, dex: 12, con: 14, int: 12, wis: 16, cha: 12 },
    });
    const state = makeSyntheticState([druid8, cleric13, legacyOnlyCleric, lowWisCleric]);

    // Fallback legado BLOQUEADO (não promove `actor.spells` sem ocorrência canônica)
    const rLegacy = validateR2CastOrigin(state, legacyOnlyCleric, "shatter", {});
    expect(rLegacy.ok).toBe(false);
    if (!rLegacy.ok) expect(rLegacy.code).toBe("PREPARED_ENTRY_UNAVAILABLE");

    // Preparado sem `preparedEntryId` explícito BLOQUEADO
    const rNoEntryId = validateR2CastOrigin(state, cleric13, "shatter", {});
    expect(rNoEntryId.ok).toBe(false);
    if (!rNoEntryId.ok) expect(rNoEntryId.code).toBe("PREPARED_ENTRY_UNAVAILABLE");

    // Preparado com `executable: false` BLOQUEADO
    const rNotExec = validateR2CastOrigin(state, cleric13, "shatter", {
      preparedEntryId: "bad:c13:not-exec",
    });
    expect(rNotExec.ok).toBe(false);
    if (!rNotExec.ok) expect(rNotExec.code).toBe("PREPARED_ENTRY_UNAVAILABLE");

    // Domínio sem `hostOrigin` verificado pelo servidor BLOQUEADO
    const rDomNoHost = validateR2CastOrigin(state, cleric13, "flame-strike", {
      preparedEntryId: "prep:syn-c13:5:dom:flame-strike",
    });
    expect(rDomNoHost.ok).toBe(false);
    if (!rDomNoHost.ok) expect(rDomNoHost.code).toBe("HOST_ORIGIN_CONTEXT_REQUIRED");

    // Domínio com `hostOrigin` cuja lista concedida NÃO contém Sol/Guerra BLOQUEADO
    const rDomWrong = validateR2CastOrigin(
      state,
      cleric13,
      "flame-strike",
      { preparedEntryId: "prep:syn-c13:5:dom:flame-strike" },
      false,
      makeHostOrigin({ grantedDomainIds: ["domain:healing", "domain:strength"] }),
    );
    expect(rDomWrong.ok).toBe(false);
    if (!rDomWrong.ok) expect(rDomWrong.code).toBe("INVALID_ORIGIN");

    // Domínio com `hostOrigin` concedendo `domain:sun` ACEITO
    const rDomOk = validateR2CastOrigin(
      state,
      cleric13,
      "flame-strike",
      { preparedEntryId: "prep:syn-c13:5:dom:flame-strike" },
      false,
      makeHostOrigin({ grantedDomainIds: ["domain:sun", "domain:healing"] }),
    );
    expect(rDomOk.ok).toBe(true);
    if (rDomOk.ok) expect(rDomOk.origin.listId).toBe("domain:sun");

    // `hostOrigin` forjado (`verifiedByHost: false`) REJEITADO
    const rForgedHost = validateR2CastOrigin(
      state,
      cleric13,
      "shatter",
      { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      false,
      { verifiedByHost: false as unknown as true, canonicalCasterLevelOverride: 20 } as R2HostVerifiedOriginContext,
    );
    expect(rForgedHost.ok).toBe(false);
    if (!rForgedHost.ok) expect(rForgedHost.code).toBe("HOST_ORIGIN_CONTEXT_REQUIRED");

    // Druida 8 não tem Shatter nem Inflict Mass nem 5º círculo
    const r1 = validateR2CastOrigin(state, druid8, "shatter", { preparedEntryId: "bad:d8:shatter" });
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.code).toBe("INVALID_ORIGIN");

    const r2 = validateR2CastOrigin(state, druid8, "inflict-serious-wounds-mass", {
      preparedEntryId: "bad:d8:inflict",
    });
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.code).toBe("INVALID_ORIGIN");

    const r3 = validateR2CastOrigin(state, druid8, "flame-strike", {
      preparedEntryId: "bad:d8:circle5-fs",
    });
    expect(r3.ok).toBe(false);
    if (!r3.ok) expect(r3.code).toBe("CIRCLE_NOT_UNLOCKED");

    // Clérigo 13: círculo 4 Flame Strike, círculo 8 não desbloqueado, domínio em Inflict Serious, preparo gasto, WIS baixa
    const r4 = validateR2CastOrigin(state, cleric13, "flame-strike", {
      preparedEntryId: "bad:c13:circle4-fs",
    });
    expect(r4.ok).toBe(false);
    if (!r4.ok) expect(r4.code).toBe("INVALID_ORIGIN");

    const r5 = validateR2CastOrigin(state, cleric13, "inflict-critical-wounds-mass", {
      preparedEntryId: "bad:c13:circle8-crit",
    });
    expect(r5.ok).toBe(false);
    if (!r5.ok) expect(r5.code).toBe("CIRCLE_NOT_UNLOCKED");

    const r6 = validateR2CastOrigin(
      state,
      cleric13,
      "inflict-serious-wounds-mass",
      { preparedEntryId: "bad:c13:dom-serious" },
      false,
      makeHostOrigin({ grantedDomainIds: ["domain:destruction", "domain:sun"] }),
    );
    expect(r6.ok).toBe(false);
    if (!r6.ok) expect(r6.code).toBe("INVALID_ORIGIN");

    const r7 = validateR2CastOrigin(state, cleric13, "inflict-serious-wounds-mass", {
      preparedEntryId: "prep:syn-c13:7:spent:inflict-serious",
    });
    expect(r7.ok).toBe(false);
    if (!r7.ok) expect(r7.code).toBe("PREPARED_ENTRY_UNAVAILABLE");

    const r8 = validateR2CastOrigin(state, lowWisCleric, "inflict-serious-wounds-mass", {
      preparedEntryId: "prep:syn-c13:7:inflict-serious-wounds-mass:0",
    });
    expect(r8.ok).toBe(false);
    if (!r8.ok) expect(r8.code).toBe("ABILITY_TOO_LOW");

    const rAny = validateR2CastOrigin(state, cleric13, "shatter", {
      preparedEntryId: "prep:syn-c13:3:anyspell:shatter",
    });
    expect(rAny.ok).toBe(true);
    if (rAny.ok) {
      expect(rAny.origin.viaAnyspell).toBe(true);
      expect(rAny.origin.dmmEligible).toBe(false);
      expect(rAny.origin.effectiveCircle).toBe(2);
      expect(rAny.origin.effectiveCasterLevel).toBe(13);
    }
  });

  test("conversão espontânea de Inflict Mass exige autorização verificada pelo host + Clérigo Repreensão + espaço normal >= círculo", () => {
    const turnCleric = makeSyntheticCleric13();
    const rebukeCleric = makeSyntheticRebukeCleric(15);
    const state = makeSyntheticState([turnCleric, rebukeCleric]);
    const authHost = makeHostOrigin({ spontaneousInflictAuthorized: true });

    // Sem `hostOrigin.spontaneousInflictAuthorized`, mesmo Clérigo Repreensão é bloqueado!
    const denyNoHost = validateR2CastOrigin(state, rebukeCleric, "inflict-serious-wounds-mass", {
      castMode: "spontaneous-inflict-conversion",
      preparedEntryId: "prep:rebuke:7:normal:sacrifiable",
    });
    expect(denyNoHost.ok).toBe(false);
    if (!denyNoHost.ok) expect(denyNoHost.code).toBe("SPONTANEOUS_CONVERSION_FORBIDDEN");

    // Clérigo de Pelor (Turn / NB) bloqueado mesmo se flag host fosse passada por engano
    const denyTurn = validateR2CastOrigin(
      state,
      turnCleric,
      "inflict-serious-wounds-mass",
      {
        castMode: "spontaneous-inflict-conversion",
        preparedEntryId: "prep:syn-c13:7:inflict-serious-wounds-mass:0",
      },
      false,
      authHost,
    );
    expect(denyTurn.ok).toBe(false);
    if (!denyTurn.ok) expect(denyTurn.code).toBe("SPONTANEOUS_CONVERSION_FORBIDDEN");

    // Espaço de domínio e círculo inferior bloqueados
    const denyDomain = validateR2CastOrigin(
      state,
      rebukeCleric,
      "inflict-serious-wounds-mass",
      {
        castMode: "spontaneous-inflict-conversion",
        preparedEntryId: "prep:rebuke:7:dom:non-convertible",
      },
      false,
      authHost,
    );
    expect(denyDomain.ok).toBe(false);
    if (!denyDomain.ok) expect(denyDomain.code).toBe("SPONTANEOUS_CONVERSION_FORBIDDEN");

    const denyLowCircle = validateR2CastOrigin(
      state,
      rebukeCleric,
      "inflict-serious-wounds-mass",
      {
        castMode: "spontaneous-inflict-conversion",
        preparedEntryId: "prep:rebuke:5:normal:bless-placeholder",
      },
      false,
      authHost,
    );
    expect(denyLowCircle.ok).toBe(false);
    if (!denyLowCircle.ok) expect(denyLowCircle.code).toBe("INVALID_ORIGIN");

    // Autorizado: espaço normal 7º -> Inflict Serious Mass 7º
    const allowNormal = validateR2CastOrigin(
      state,
      rebukeCleric,
      "inflict-serious-wounds-mass",
      {
        castMode: "spontaneous-inflict-conversion",
        preparedEntryId: "prep:rebuke:7:normal:sacrifiable",
      },
      false,
      authHost,
    );
    expect(allowNormal.ok).toBe(true);
    if (allowNormal.ok) {
      expect(allowNormal.origin.castMode).toBe("spontaneous-inflict-conversion");
      expect(allowNormal.origin.effectiveCircle).toBe(7);
      expect(allowNormal.origin.slotCircleSpent).toBe(7);
      expect(allowNormal.origin.sacrificedSpellId).toBe("spell-heal");
    }

    // Não permite conversão espontânea para Flame Strike ou Shatter
    const denyFlame = validateR2CastOrigin(
      state,
      rebukeCleric,
      "flame-strike",
      {
        castMode: "spontaneous-inflict-conversion",
        preparedEntryId: "prep:rebuke:7:normal:sacrifiable",
      },
      false,
      authHost,
    );
    expect(denyFlame.ok).toBe(false);
    if (!denyFlame.ok) expect(denyFlame.code).toBe("SPONTANEOUS_CONVERSION_FORBIDDEN");
  });

  test("Druida 8 em Forma Selvagem exige Magia Natural; Campo Antimagia bloqueia conjurador; AoO contrato sem duplicação", () => {
    const wildShapeMeta = {
      activationId: "ws-1",
      formRevision: 1,
      sourceKind: "wild-shape" as const,
      sourceLabelPt: "Forma Selvagem",
      formId: "brown-bear",
      formNamePt: "Urso Pardo",
      formType: "Animal",
      formHd: 6,
      catalogRevision: "v1",
      totalDurationSeconds: 28800,
      remainingDurationSeconds: 28000,
      startedRound: 1,
      canVoluntarilyRevert: true,
      equipmentMelds: true,
      allowsNormalSpellcasting: false,
      initialHealApplied: true,
      dispellable: false,
      sourceLevel: 8,
      visualAssetStatus: "fallback" as const,
      baseSnapshot: {
        size: "medium" as const,
        reachFeet: 5,
        speed: 30,
        abilities: { str: 14, dex: 14, con: 16, int: 12, wis: 20, cha: 10 },
        saves: { fort: 9, ref: 4, will: 11 },
        armorBonus: 0,
        shieldBonus: 0,
        naturalArmor: 0,
        maxDex: null,
        attacks: [],
      },
    };

    const druidNoNatSpell = makeSyntheticDruid8({ activeTransformation: wildShapeMeta });
    const druidWithNatSpell = makeSyntheticDruid8({
      feats: ["toughness", "natural-spell"],
      activeTransformation: wildShapeMeta,
    });
    const adjacentOrc = makeTargetCombatant("orc-adj", "Orc Adjacente", { x: 5, y: 4 });
    const amfBearer = makeTargetCombatant("amf-unit", "Portador AMF", { x: 4, y: 5 }, {
      activeEffects: [
        {
          id: "eff-amf",
          effectSpecId: "spell:antimagic-field",
          appliedRound: 1,
          conditions: [],
          antimagicFieldRadiusFeet: 10,
          dispellable: false,
        },
      ],
    });

    const resBlockedForm = validateR2CastOrigin(
      makeSyntheticState([druidNoNatSpell, adjacentOrc]),
      druidNoNatSpell,
      "flame-strike",
      { preparedEntryId: "prep:syn-d8:4:flame-strike:0" },
    );
    expect(resBlockedForm.ok).toBe(false);
    if (!resBlockedForm.ok) {
      expect(resBlockedForm.code).toBe("FORM_BLOCKS_CASTING");
      expect(resBlockedForm.shouldSpendSlot).toBe(false);
    }

    const resWithNatSpell = validateR2CastOrigin(
      makeSyntheticState([druidWithNatSpell, adjacentOrc]),
      druidWithNatSpell,
      "flame-strike",
      { preparedEntryId: "prep:syn-d8:4:flame-strike:0" },
      true,
    );
    expect(resWithNatSpell.ok).toBe(true);
    if (resWithNatSpell.ok) {
      expect(resWithNatSpell.aooContract.threatenedByIds).toEqual(["orc-adj"]);
      expect(resWithNatSpell.aooContract.provokesAoo).toBe(false);
      expect(resWithNatSpell.aooContract.requiresDefensiveConcentrationCheck).toBe(true);
      expect(resWithNatSpell.aooContract.defensiveConcentrationDc).toBe(19);
      expect(resWithNatSpell.aooContract.handledByCanonicalEngineGate).toBe(true);
    }

    const resAmf = validateR2CastOrigin(
      makeSyntheticState([druidWithNatSpell, amfBearer]),
      druidWithNatSpell,
      "flame-strike",
      { preparedEntryId: "prep:syn-d8:4:flame-strike:0" },
    );
    expect(resAmf.ok).toBe(false);
    if (!resAmf.ok) {
      expect(resAmf.code).toBe("CASTER_IN_ANTIMAGIC");
      expect(resAmf.shouldSpendSlot).toBe(false);
      expect(resAmf.events).toEqual([]);
    }
  });
});

describe("R2 Shatter (Despedaçar) — 3 casos SRD + adjudicação GM", () => {
  test("Caso 1 (área 5 pés): materiais frágeis, 1 lb/NC, mágico, atendido RM/Vontade, sem inferência por nome e sem dano em criatura", () => {
    const randomSpy = vi.spyOn(Math, "random");
    const cleric3 = makeSyntheticCleric3({ position: { x: 4, y: 4 } });
    const holder = makeTargetCombatant("holder-1", "Mago Inimigo", { x: 6, y: 4 }, {
      saves: { fort: 2, ref: 3, will: 6 },
      spellResistance: 15,
    });
    const crystalCreatureNearby = makeTargetCombatant("crys-near", "Criatura Cristalina", { x: 6, y: 4 });

    const objects = [
      makeShatterObject({
        objectId: "obj-vial",
        name: "Frasco de Vidro",
        position: { x: 6, y: 4 },
        material: "glass",
        weightLb: 1,
        isMagical: false,
        durabilityModeled: true,
      }),
      makeShatterObject({
        objectId: "obj-heavy-crystal",
        name: "Estátua de Cristal",
        position: { x: 6, y: 4 },
        material: "crystal",
        weightLb: 4,
        isMagical: false,
        durabilityModeled: true,
      }),
      makeShatterObject({
        objectId: "obj-magic-orb",
        name: "Orbe Mágico de Cristal",
        position: { x: 6, y: 4 },
        material: "crystal",
        weightLb: 2,
        isMagical: true,
        durabilityModeled: true,
      }),
      makeShatterObject({
        objectId: "obj-iron-sword",
        name: "Espada de Aço",
        position: { x: 6, y: 4 },
        material: "metal",
        weightLb: 2,
        isMagical: false,
        durabilityModeled: true,
      }),
      makeShatterObject({
        objectId: "obj-attended-potion",
        name: "Ampola de Porcelana Atendida",
        position: { x: 6, y: 4 },
        material: "porcelain",
        weightLb: 1,
        isMagical: false,
        holderCombatantId: holder.id,
        durabilityModeled: true,
      }),
      makeShatterObject({
        objectId: "obj-unmodeled-named-crystal",
        name: "Taça de Cristal Mágica? (sem metadado)",
        position: { x: 6, y: 4 },
      }),
      makeShatterObject({
        objectId: "obj-far-vase",
        name: "Vaso Fora do Raio",
        position: { x: 9, y: 4 },
        material: "ceramic",
        weightLb: 1,
        isMagical: false,
        durabilityModeled: true,
      }),
    ];

    expect(isShatterBrittleMaterial("glass")).toBe(true);
    expect(isShatterBrittleMaterial("crystal")).toBe(true);
    expect(isShatterBrittleMaterial("ceramic")).toBe(true);
    expect(isShatterBrittleMaterial("porcelain")).toBe(true);
    expect(isShatterBrittleMaterial("metal")).toBe(false);
    expect(computeShatterAreaWeightLimitLb(3)).toBe(3);

    const state = makeSyntheticState([cleric3, holder, crystalCreatureNearby]);
    const perception = makeHostPerception(cleric3, [holder.id, crystalCreatureNearby.id], {
      perceivedObjectIds: objects.map((o) => o.objectId),
    });
    const exec = makeHostExecution({ actionId: "act-shatter-area", stateRevision: "rev-10" });

    const step1 = resolveShatterPlan({
      state,
      actor: cleric3,
      mode: "area-brittle-objects",
      execution: exec,
      perception,
      origin: { preparedEntryId: "prep:syn-c3:2:shatter:0" },
      originPosition: { x: 6, y: 4 },
      objects,
    });
    expect(step1.ok).toBe(true);
    if (!step1.ok || step1.status !== "needs-rolls") throw new Error("expected needs-rolls");
    expect(step1.events).toEqual([]);
    expect(step1.shouldSpendSlot).toBe(false);
    expect(step1.requiredRolls).toHaveLength(1);
    expect(step1.requiredRolls[0]!.kind).toBe("spell-resistance");

    const step2 = resolveShatterPlan({
      state,
      actor: cleric3,
      mode: "area-brittle-objects",
      execution: { ...exec, frozenPlan: step1.frozenPlan },
      perception,
      origin: { preparedEntryId: "prep:syn-c3:2:shatter:0" },
      originPosition: { x: 6, y: 4 },
      objects,
      rolls: {
        srChecks: [{ rollSourceId: "sr-area-1", targetId: holder.id, naturalRoll: 12 }],
        saves: [{ rollSourceId: "save-area-1", targetId: holder.id, saveType: "will", naturalRoll: 10 }],
      },
    });
    expect(step2.ok).toBe(true);
    if (step2.ok && step2.status !== "needs-rolls") {
      expect(step2.status).toBe("partial");
      expect(step2.gmAdjudicationRequired).toBe(true);
      expect(step2.shouldSpendSlot).toBe(true);
      const byId = new Map(step2.objectOutcomes!.map((o) => [o.objectId, o]));
      expect(byId.get("obj-vial")!.verdict).toBe("shattered");
      expect(byId.get("obj-vial")!.applyDestroyMutation).toBe(true);
      expect(byId.get("obj-heavy-crystal")!.verdict).toBe("unaffected-overweight");
      expect(byId.get("obj-magic-orb")!.verdict).toBe("unaffected-magical");
      expect(byId.get("obj-iron-sword")!.verdict).toBe("unaffected-non-brittle");
      expect(byId.get("obj-attended-potion")!.verdict).toBe("saved");
      expect(byId.get("obj-unmodeled-named-crystal")!.verdict).toBe("gm-adjudication-missing-metadata");
      expect(byId.get("obj-unmodeled-named-crystal")!.applyDestroyMutation).toBe(false);
      expect(byId.get("obj-far-vase")!.verdict).toBe("unaffected-outside-area");
      expect(step2.events.some((e) => e.type === "damage")).toBe(false);
    }

    const noObjects = resolveShatterPlan({
      state,
      actor: cleric3,
      mode: "area-brittle-objects",
      execution: makeHostExecution(),
      perception,
      origin: { preparedEntryId: "prep:syn-c3:2:shatter:0" },
      originPosition: { x: 6, y: 4 },
      objects: [],
    });
    expect(noObjects.ok).toBe(true);
    if (noObjects.ok && noObjects.status !== "needs-rolls") {
      // Host marca adjudicação GM privada, mas consumo é uniforme (área válida sempre gasta slot/ação).
      expect(noObjects.status).toBe("gm-adjudication");
      expect(noObjects.shouldSpendSlot).toBe(true);
      expect(noObjects.shouldSpendAction).toBe(true);
      expect(noObjects.events[0]!.manualAdjudication).toBe(true);
      expect(noObjects.events[0]!.hiddenFromPlayers).toBe(true);
    }
    expect(randomSpy).not.toHaveBeenCalled();
    randomSpy.mockRestore();
  });

  test("Caso 2 (objeto sólido único): 10 lb/NC, qualquer composição não-mágica, RM/Vontade se atendido, durabilidade não modelada vira parcial GM", () => {
    const cleric13 = makeSyntheticCleric13();
    const guard = makeTargetCombatant("guard-1", "Guarda", { x: 7, y: 4 }, {
      saves: { fort: 6, ref: 3, will: 2 },
    });
    const state = makeSyntheticState([cleric13, guard]);
    const perception = makeHostPerception(cleric13, [guard.id], {
      perceivedObjectIds: ["obj-shield", "obj-anvil", "obj-magic-sword"],
    });
    expect(computeShatterSingleObjectWeightLimitLb(13)).toBe(130);

    const attendedShield = makeShatterObject({
      objectId: "obj-shield",
      name: "Escudo Pesado de Aço",
      position: { x: 7, y: 4 },
      material: "metal",
      weightLb: 15,
      isSolid: true,
      isMagical: false,
      holderCombatantId: guard.id,
      durabilityModeled: false,
    });

    const heavyAnvil = makeShatterObject({
      objectId: "obj-anvil",
      name: "Bigorna Gigante",
      position: { x: 7, y: 4 },
      material: "metal",
      weightLb: 150,
      isSolid: true,
      isMagical: false,
      durabilityModeled: true,
    });

    const magicSword = makeShatterObject({
      objectId: "obj-magic-sword",
      name: "Espada +1",
      position: { x: 7, y: 4 },
      material: "metal",
      weightLb: 4,
      isSolid: true,
      isMagical: true,
      holderCombatantId: guard.id,
    });

    const shieldRes = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "single-solid-object",
      execution: makeHostExecution(),
      perception,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetObjectId: "obj-shield",
      objects: [attendedShield],
      rolls: {
        saves: [{ rollSourceId: "will-guard-1", targetId: guard.id, saveType: "will", naturalRoll: 2 }],
      },
    });
    expect(shieldRes.ok).toBe(true);
    if (shieldRes.ok && shieldRes.status !== "needs-rolls") {
      expect(shieldRes.status).toBe("partial");
      expect(shieldRes.gmAdjudicationRequired).toBe(true);
      expect(shieldRes.objectOutcomes![0]!.verdict).toBe("partial-gm-adjudication");
      expect(shieldRes.objectOutcomes![0]!.applyDestroyMutation).toBe(false);
    }

    const anvilRes = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "single-solid-object",
      execution: makeHostExecution(),
      perception,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetObjectId: "obj-anvil",
      objects: [heavyAnvil],
    });
    expect(anvilRes.ok).toBe(true);
    if (anvilRes.ok && anvilRes.status !== "needs-rolls") {
      expect(anvilRes.status).toBe("resolved");
      expect(anvilRes.objectOutcomes![0]!.verdict).toBe("unaffected-overweight");
    }

    const magicRes = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "single-solid-object",
      execution: makeHostExecution(),
      perception,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetObjectId: "obj-magic-sword",
      objects: [magicSword],
    });
    expect(magicRes.ok).toBe(true);
    if (magicRes.ok && magicRes.status !== "needs-rolls") {
      expect(magicRes.objectOutcomes![0]!.verdict).toBe("unaffected-magical");
    }
  });

  test("Caso 3 (criatura cristalina): cap 10d6, Fortitude metade (incl. constructo cristalino), RM, Imunidade à Magia, resistência sônica e rejeição de não-cristalina", () => {
    const cleric13 = makeSyntheticCleric13();
    expect(computeShatterCrystallineDiceCount(13)).toBe(10);
    expect(computeShatterCrystallineDiceCount(3)).toBe(3);

    const crystalConstruct = makeTargetCombatant("crysmal-1", "Crysmal Sintético", { x: 8, y: 4 }, {
      construct: true,
      creatureType: "Construct",
      saves: { fort: 4, ref: 4, will: 4 },
      spellResistance: 20,
      damageResistances: { sonic: 5 },
      damageReduction: 10,
    });
    const fakeNamedOrc = makeTargetCombatant("orc-crystal-name", "Elemental de Cristal (Falso)", { x: 6, y: 4 });
    const spellImmuneCrystal = makeTargetCombatant("crysmal-imm", "Crysmal Imune", { x: 7, y: 4 }, {
      activeEffects: [
        {
          id: "eff-si",
          effectSpecId: "spell:spell-immunity",
          appliedRound: 1,
          conditions: [],
          spellImmunitySpellIds: ["shatter"],
        },
      ],
    });
    const state = makeSyntheticState([cleric13, crystalConstruct, fakeNamedOrc, spellImmuneCrystal]);
    const perception = makeHostPerception(cleric13, [
      crystalConstruct.id,
      fakeNamedOrc.id,
      spellImmuneCrystal.id,
    ]);
    const stateBefore = structuredClone(state);

    const noMeta = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "crystalline-creature",
      execution: makeHostExecution(),
      perception,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetCreatureId: fakeNamedOrc.id,
      crystallineByCombatantId: {},
    });
    expect(noMeta.ok).toBe(true);
    if (noMeta.ok && noMeta.status !== "needs-rolls") {
      expect(noMeta.status).toBe("gm-adjudication");
      expect(noMeta.shouldSpendSlot).toBe(false);
      expect(noMeta.crystallineOutcome!.finalDamage).toBe(0);
    }

    const notCrys = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "crystalline-creature",
      execution: makeHostExecution(),
      perception,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetCreatureId: fakeNamedOrc.id,
      crystallineByCombatantId: { [fakeNamedOrc.id]: { isCrystalline: false } },
    });
    expect(notCrys.ok).toBe(false);
    if (!notCrys.ok) {
      expect(notCrys.code).toBe("TARGET_NOT_CRYSTALLINE");
      expect(notCrys.shouldSpendSlot).toBe(false);
    }

    const resolved = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "crystalline-creature",
      execution: makeHostExecution(),
      perception,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetCreatureId: crystalConstruct.id,
      crystallineByCombatantId: { [crystalConstruct.id]: { isCrystalline: true } },
      rolls: {
        srChecks: [{ rollSourceId: "sr-crys-1", targetId: crystalConstruct.id, naturalRoll: 7 }],
        damageRoll: { rollSourceId: "dmg-crys-1", dieSides: 6, rolls: [4, 4, 4, 4, 4, 3, 3, 3, 3, 3] },
        saves: [{ rollSourceId: "fort-crys-1", targetId: crystalConstruct.id, saveType: "fort", naturalRoll: 15 }],
      },
    });
    expect(resolved.ok).toBe(true);
    if (resolved.ok && resolved.status === "resolved") {
      const out = resolved.crystallineOutcome!;
      expect(out.diceCount).toBe(10);
      expect(out.rawDamage).toBe(35);
      expect(out.postSaveDamage).toBe(17);
      expect(out.finalDamage).toBe(12);
      expect(out.save!.passed).toBe(true);
      expect(out.sr!.resisted).toBe(false);
      expect(resolved.shouldSpendSlot).toBe(true);
      expect(resolved.events.filter((e) => e.type === "damage")).toHaveLength(1);
    }

    const immRes = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "crystalline-creature",
      execution: makeHostExecution(),
      perception,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetCreatureId: spellImmuneCrystal.id,
      crystallineByCombatantId: { [spellImmuneCrystal.id]: { isCrystalline: true } },
    });
    expect(immRes.ok).toBe(true);
    if (immRes.ok && immRes.status === "resolved") {
      expect(immRes.crystallineOutcome!.verdict).toBe("resisted-sr");
      expect(immRes.crystallineOutcome!.sr!.immuneBySpellImmunity).toBe(true);
      expect(immRes.shouldSpendSlot).toBe(true);
    }

    const silencedRes = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "crystalline-creature",
      execution: makeHostExecution(),
      perception,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetCreatureId: crystalConstruct.id,
      crystallineByCombatantId: { [crystalConstruct.id]: { isCrystalline: true } },
      silencedCombatantIds: [crystalConstruct.id],
    });
    expect(silencedRes.ok).toBe(true);
    if (silencedRes.ok && silencedRes.status === "resolved") {
      expect(silencedRes.crystallineOutcome!.verdict).toBe("immune-silence");
      expect(silencedRes.crystallineOutcome!.finalDamage).toBe(0);
    }

    expect(state).toEqual(stateBefore);
  });
});

describe("R2 Inflict Wounds, Mass — família 4 IDs (destaque Serious 7º)", () => {
  test("resolve grupo misto (vivo, morto-vivo ferido, construto, Death Ward, AMF) com um único roll autoritativo", () => {
    const randomSpy = vi.spyOn(Math, "random");
    const cleric13 = makeSyntheticCleric13({ position: { x: 4, y: 4 } });
    const livingFail = makeTargetCombatant("liv-fail", "Bandido Vivo", { x: 8, y: 4 }, {
      saves: { fort: 4, ref: 4, will: 3 },
      hp: 80,
      damageResistances: { fire: 30, cold: 30 },
      damageReduction: 15,
    });
    const livingPass = makeTargetCombatant("liv-pass", "Clérigo Inimigo", { x: 9, y: 4 }, {
      saves: { fort: 5, ref: 4, will: 12 },
      spellResistance: 22,
      hp: 90,
    });
    const undeadDamaged = makeTargetCombatant("und-dmg", "Esqueleto Ferido", { x: 8, y: 5 }, {
      undead: true,
      creatureType: "Undead",
      hp: 30,
      maxHp: 50,
    });
    const construct = makeTargetCombatant("con-golem", "Golem de Ferro", { x: 9, y: 5 }, {
      construct: true,
      creatureType: "Construct",
      hp: 120,
    });
    const deathWarded = makeTargetCombatant("dw-paladin", "Guardião Protegido", { x: 8, y: 6 }, {
      deathAndNegativeEnergyImmune: true,
      hp: 100,
    });
    const amfTarget = makeTargetCombatant("amf-foe", "Inimigo em AMF", { x: 11, y: 6 }, {
      hp: 100,
      activeEffects: [
        {
          id: "eff-amf-2",
          effectSpecId: "spell:antimagic-field",
          appliedRound: 1,
          conditions: [],
          antimagicFieldRadiusFeet: 5,
          dispellable: false,
        },
      ],
    });

    const state = makeSyntheticState([
      cleric13,
      livingFail,
      livingPass,
      undeadDamaged,
      construct,
      deathWarded,
      amfTarget,
    ]);
    const snapshot = structuredClone(state);
    const targetIds = [
      livingFail.id,
      livingPass.id,
      undeadDamaged.id,
      construct.id,
      deathWarded.id,
      amfTarget.id,
    ];
    const perception = makeHostPerception(cleric13, targetIds);
    const exec = makeHostExecution({ actionId: "act-inflict-mix", stateRevision: "rev-20" });

    const pending = resolveInflictMassPlan({
      state,
      actor: cleric13,
      spellId: "inflict-serious-wounds-mass",
      targetIds,
      execution: exec,
      perception,
      origin: { preparedEntryId: "prep:syn-c13:7:inflict-serious-wounds-mass:0" },
    });
    expect(pending.ok).toBe(true);
    if (!pending.ok || pending.status !== "needs-rolls") throw new Error("expected needs-rolls");
    expect(pending.events).toEqual([]);
    expect(pending.shouldSpendSlot).toBe(false);
    expect(pending.requiredRolls.some((r) => r.kind === "damage" && r.formula === "3d8+13")).toBe(true);
    expect(pending.requiredRolls.some((r) => r.kind === "spell-resistance" && r.targetId === livingPass.id)).toBe(true);
    expect(pending.requiredRolls.some((r) => r.kind === "save" && r.targetId === livingFail.id)).toBe(true);
    expect(pending.requiredRolls.some((r) => "targetId" in r && r.targetId === construct.id)).toBe(false);
    expect(pending.requiredRolls.some((r) => "targetId" in r && r.targetId === deathWarded.id)).toBe(false);
    expect(pending.requiredRolls.some((r) => "targetId" in r && r.targetId === amfTarget.id)).toBe(false);

    const resolved = resolveInflictMassPlan({
      state,
      actor: cleric13,
      spellId: "inflict-serious-wounds-mass",
      targetIds,
      execution: { ...exec, frozenPlan: pending.frozenPlan },
      perception,
      origin: { preparedEntryId: "prep:syn-c13:7:inflict-serious-wounds-mass:0" },
      rolls: {
        damageRoll: { rollSourceId: "inflict-dmg-1", dieSides: 8, rolls: [6, 7, 5] },
        srChecks: [{ rollSourceId: "sr-lp-1", targetId: livingPass.id, naturalRoll: 10 }],
        saves: [
          { rollSourceId: "will-lf-1", targetId: livingFail.id, saveType: "will", naturalRoll: 5 },
          { rollSourceId: "will-lp-1", targetId: livingPass.id, saveType: "will", naturalRoll: 12 },
        ],
      },
    });
    expect(resolved.ok).toBe(true);
    if (resolved.ok && resolved.status === "resolved") {
      expect(resolved.rangeFeet).toBe(55);
      expect(resolved.maxTargets).toBe(13);
      expect(resolved.maxSpreadFeet).toBe(30);
      expect(resolved.sharedRoll.baseAmount).toBe(31);
      expect(resolved.shouldSpendSlot).toBe(true);

      const byId = new Map(resolved.outcomes.map((o) => [o.targetId, o]));
      expect(byId.get(livingFail.id)!.verdict).toBe("damaged-living");
      expect(byId.get(livingFail.id)!.finalDamage).toBe(31);
      expect(byId.get(livingPass.id)!.verdict).toBe("damaged-living");
      expect(byId.get(livingPass.id)!.finalDamage).toBe(15);
      expect(byId.get(undeadDamaged.id)!.verdict).toBe("healed-undead");
      expect(byId.get(undeadDamaged.id)!.finalHealing).toBe(31);
      expect(byId.get(undeadDamaged.id)!.effectiveHpRestored).toBe(20);
      expect(byId.get(construct.id)!.verdict).toBe("immune-construct");
      expect(byId.get(construct.id)!.finalDamage).toBe(0);
      expect(byId.get(deathWarded.id)!.verdict).toBe("immune-death-ward");
      expect(byId.get(amfTarget.id)!.verdict).toBe("suppressed-antimagic");

      expect(resolved.events.filter((e) => e.type === "damage" && e.targetId === livingFail.id)).toHaveLength(1);
      expect(resolved.events.filter((e) => e.type === "damage" && e.targetId === livingPass.id)).toHaveLength(1);
      expect(resolved.events.filter((e) => e.type === "heal" && e.targetId === undeadDamaged.id)).toHaveLength(1);
    }

    expect(state).toEqual(snapshot);
    expect(randomSpy).not.toHaveBeenCalled();
    randomSpy.mockRestore();
  });

  test("caps de NC nos 4 IDs (+25/+30/+35/+40), dispersão P1B 30 pés (incl. 3D), duplicatas, anti-cura arbitrária e 20/1 natural", () => {
    const highCleric = makeSyntheticRebukeCleric(45);
    const living = makeTargetCombatant("v1", "Vampiro Aliado (Vivo!)", { x: 6, y: 4 }, {
      team: "party",
      undead: false,
      creatureType: "Humanoid",
      saves: { fort: 2, ref: 2, will: 30 },
    });
    const farSpreadTarget = makeTargetCombatant("v2", "Alvo Distante", { x: 13, y: 4 });
    const highAltTarget = makeTargetCombatant("v3", "Alvo em Voo Alto", { x: 11, y: 4 }, {
      flight: {
        schemaVersion: 1,
        mode: "flying",
        elevationFeet: 30,
        headingDeg: 0,
        forwardMovedThisTurnFeet: 0,
        levelFeetSinceDescent: 0,
        straightFeetSinceTurn: 0,
      },
    });
    const ambiguous = makeTargetCombatant("amb-1", "Híbrido Inválido", { x: 7, y: 4 }, {
      undead: true,
      construct: true,
    });

    expect(classifyInflictMassTarget(living)).toBe("living");
    expect(classifyInflictMassTarget(ambiguous)).toBe("ambiguous");
    expect(getInflictMassTargetMenuEligibility(ambiguous).eligible).toBe(false);

    const state = makeSyntheticState([highCleric, living, farSpreadTarget, highAltTarget, ambiguous]);
    const perception = makeHostPerception(highCleric, [
      living.id,
      farSpreadTarget.id,
      highAltTarget.id,
      ambiguous.id,
    ]);
    const hostOrigin = makeHostOrigin({
      grantedDomainIds: ["domain:destruction"],
      spontaneousInflictAuthorized: true,
    });

    const spread2d = resolveInflictMassPlan({
      state,
      actor: highCleric,
      spellId: "inflict-light-wounds-mass",
      targetIds: [living.id, farSpreadTarget.id],
      execution: makeHostExecution(),
      perception,
      origin: { preparedEntryId: "prep:rebuke:5:dom:inflict-light-mass" },
      hostOrigin,
    });
    expect(spread2d.ok).toBe(false);
    if (!spread2d.ok) expect(spread2d.code).toBe("SPREAD_EXCEEDED");

    const spread3d = resolveInflictMassPlan({
      state,
      actor: highCleric,
      spellId: "inflict-light-wounds-mass",
      targetIds: [living.id, highAltTarget.id],
      execution: makeHostExecution(),
      perception,
      origin: { preparedEntryId: "prep:rebuke:5:dom:inflict-light-mass" },
      hostOrigin,
    });
    expect(spread3d.ok).toBe(false);
    if (!spread3d.ok) expect(spread3d.code).toBe("SPREAD_EXCEEDED");

    const dupRes = resolveInflictMassPlan({
      state,
      actor: highCleric,
      spellId: "inflict-light-wounds-mass",
      targetIds: [living.id, living.id],
      execution: makeHostExecution(),
      perception,
      origin: { preparedEntryId: "prep:rebuke:5:dom:inflict-light-mass" },
      hostOrigin,
    });
    expect(dupRes.ok).toBe(false);
    if (!dupRes.ok) expect(dupRes.code).toBe("DUPLICATE_TARGET");

    const ambRes = resolveInflictMassPlan({
      state,
      actor: highCleric,
      spellId: "inflict-light-wounds-mass",
      targetIds: [ambiguous.id],
      execution: makeHostExecution(),
      perception,
      origin: { preparedEntryId: "prep:rebuke:5:dom:inflict-light-mass" },
      hostOrigin,
    });
    expect(ambRes.ok).toBe(false);
    if (!ambRes.ok) expect(ambRes.code).toBe("AMBIGUOUS_CREATURE_CLASSIFICATION");

    const capCases: Array<{
      id: (typeof R2_INFLICT_MASS_IDS)[number];
      rolls: number[];
      expectedCap: number;
      origin: Parameters<typeof resolveInflictMassPlan>[0]["origin"];
    }> = [
      {
        id: "inflict-light-wounds-mass",
        rolls: [5],
        expectedCap: 25,
        origin: { preparedEntryId: "prep:rebuke:5:dom:inflict-light-mass" },
      },
      {
        id: "inflict-moderate-wounds-mass",
        rolls: [4, 4],
        expectedCap: 30,
        origin: { castMode: "spontaneous-inflict-conversion", preparedEntryId: "prep:rebuke:7:normal:sacrifiable" },
      },
      {
        id: "inflict-serious-wounds-mass",
        rolls: [3, 4, 5],
        expectedCap: 35,
        origin: { preparedEntryId: "prep:rebuke:7:inflict-serious" },
      },
      {
        id: "inflict-critical-wounds-mass",
        rolls: [2, 3, 4, 5],
        expectedCap: 40,
        origin: { preparedEntryId: "prep:rebuke:8:inflict-critical" },
      },
    ];

    for (const c of capCases) {
      const res = resolveInflictMassPlan({
        state,
        actor: highCleric,
        spellId: c.id,
        targetIds: [living.id],
        execution: makeHostExecution(),
        perception,
        origin: c.origin,
        hostOrigin,
        rolls: {
          damageRoll: { rollSourceId: `roll-${c.id}`, dieSides: 8, rolls: c.rolls },
          saves: [{ rollSourceId: `save-${c.id}`, targetId: living.id, saveType: "will", naturalRoll: 1 }],
        },
      });
      expect(res.ok).toBe(true);
      if (res.ok && res.status === "resolved") {
        expect(res.sharedRoll.clBonus).toBe(c.expectedCap);
        const diceSum = c.rolls.reduce((a, b) => a + b, 0);
        expect(res.outcomes[0]!.verdict).toBe("damaged-living");
        expect(res.outcomes[0]!.finalHealing).toBe(0);
        expect(res.outcomes[0]!.save!.passed).toBe(false);
        expect(res.outcomes[0]!.save!.natural).toBe(1);
        expect(res.outcomes[0]!.finalDamage).toBe(diceSum + c.expectedCap);
      }
    }
  });
});

describe("R2 Flame Strike (Coluna de Chamas) — divisão fogo/divino, cilindro 3D, aliados invioláveis e Evasão", () => {
  test("splitFlameStrikeDamage conserva total exato em ímpares e pares sem duplicação de RNG", () => {
    for (const total of [0, 1, 2, 17, 34, 35, 47, 90]) {
      const split = splitFlameStrikeDamage(total);
      expect(split.fireDamage + split.divineDamage).toBe(total);
      expect(split.divineDamage).toBe(Math.floor(total / 2));
    }
    expect(computeFlameStrikeDiceCount(8)).toBe(8);
    expect(computeFlameStrikeDiceCount(13)).toBe(13);
    expect(computeFlameStrikeDiceCount(20)).toBe(15);
  });

  test("resistência/imunidade/Proteção/vulnerabilidade a fogo aplicam-se SOMENTE à metade fogo; metade divina 100% intacta", () => {
    const split35 = splitFlameStrikeDamage(35);

    const fireImmune = makeTargetCombatant("t-imm", "Demônio de Fogo", { x: 8, y: 4 }, {
      damageImmunities: ["fire"],
    });
    const bImm = evaluateFlameStrikeEnergyBreakdown(fireImmune, split35);
    expect(bImm.fireFinal).toBe(0);
    expect(bImm.divineFinal).toBe(17);
    expect(bImm.totalFinal).toBe(17);
    expect(bImm.suppressesFireRegeneration).toBe(false);

    const fireResist = makeTargetCombatant("t-res", "Guerreiro Resistente", { x: 8, y: 4 }, {
      damageResistances: { fire: 10 },
      activeEffects: [
        {
          id: "eff-re-fire",
          effectSpecId: "spell:resist-energy",
          appliedRound: 1,
          conditions: [],
          energyResistance: { type: "fire", amount: 20 },
        },
      ],
    });
    const bRes = evaluateFlameStrikeEnergyBreakdown(fireResist, split35);
    expect(bRes.fireResistanceApplied).toBe(20);
    expect(bRes.fireFinal).toBe(0);
    expect(bRes.divineFinal).toBe(17);
    expect(bRes.totalFinal).toBe(17);

    const protAndResist = makeTargetCombatant("t-pr", "Alvo Protegido", { x: 8, y: 4 }, {
      damageResistances: { fire: 10 },
      activeEffects: [
        {
          id: "eff-pfe-fire",
          effectSpecId: "spell:protection-from-energy",
          appliedRound: 1,
          label: "Proteção contra Energia (Fogo)",
          conditions: [],
          energyAbsorption: { type: "fire", remaining: 12, max: 96 },
        },
      ],
    });
    const bPr = evaluateFlameStrikeEnergyBreakdown(protAndResist, split35);
    expect(bPr.fireAbsorbedByProtection).toBe(12);
    expect(bPr.absorptionDeltas).toHaveLength(1);
    expect(bPr.absorptionDeltas[0]!.discharged).toBe(true);
    expect(bPr.fireReducedByResistance).toBe(6);
    expect(bPr.fireFinal).toBe(0);
    expect(bPr.divineFinal).toBe(17);
    expect(bPr.totalFinal).toBe(17);

    const fireVuln = makeTargetCombatant("t-vuln", "Criatura de Gelo", { x: 8, y: 4 }, {
      damageVulnerabilities: ["fire"],
    });
    const bVuln = evaluateFlameStrikeEnergyBreakdown(fireVuln, split35);
    expect(bVuln.fireFinal).toBe(27);
    expect(bVuln.divineFinal).toBe(17);
    expect(bVuln.totalFinal).toBe(44);
    expect(bVuln.suppressesFireRegeneration).toBe(true);
  });

  test("REGRESSÃO SRD: Coluna de Chamas NUNCA poupa aliados nem o próprio conjurador (mesmo com propriedade extra em runtime); preview UI separa visualmente sem revelar ocultos", () => {
    const druid8 = makeSyntheticDruid8({ position: { x: 10, y: 4 }, saves: { fort: 9, ref: 4, will: 11 } }); // dentro do próprio cilindro!
    const allyInArea = makeTargetCombatant("a-self-zone", "Aliado Adjacente", { x: 11, y: 4 }, {
      team: "party",
      saves: { fort: 5, ref: 3, will: 4 },
    });
    const enemyInArea = makeTargetCombatant("e-zone", "Orc Inimigo", { x: 9, y: 4 }, {
      saves: { fort: 5, ref: 3, will: 4 },
    });
    const hiddenEnemy = makeTargetCombatant("e-hidden", "Sombra Invisível", { x: 10, y: 5 }, {
      saves: { fort: 4, ref: 4, will: 4 },
    });
    const state = makeSyntheticState([druid8, allyInArea, enemyInArea, hiddenEnemy]);
    const perception = makeHostPerception(druid8, [druid8.id, allyInArea.id, enemyInArea.id]);

    // Preview UI separa visualmente aliados/self percebidos, alerta fogo amigo e NUNCA revela o inimigo oculto
    const uiPreview = previewFlameStrikeCylinderForUi({
      state,
      actor: druid8,
      perception,
      originPosition: { x: 10, y: 4 },
      rangeFeet: 180,
    });
    expect(uiPreview.ok).toBe(true);
    if (uiPreview.ok) {
      expect(uiPreview.visibility).toBe("viewer-redacted");
      expect(uiPreview.perceivedEnemyIds).toEqual([enemyInArea.id]);
      expect(uiPreview.perceivedAllyIds).toContain(allyInArea.id);
      expect(uiPreview.perceivedAllyIds).toContain(druid8.id);
      expect(uiPreview.selfIncluded).toBe(true);
      expect(uiPreview.hasFriendlyFireWarning).toBe(true);
      expect(JSON.stringify(uiPreview)).not.toContain(hiddenEnemy.id);
    }

    // Mesmo tentando injetar `includeAllies: false` em runtime, resolver efetivo ATINGE aliado, conjurador e oculto!
    const maliciousRequest = {
      state,
      actor: druid8,
      execution: makeHostExecution(),
      perception,
      originPosition: { x: 10, y: 4 },
      origin: { preparedEntryId: "prep:syn-d8:4:flame-strike:0" },
      includeAllies: false,
      rolls: {
        damageRoll: { rollSourceId: "fs-self-ally", dieSides: 6, rolls: [4, 4, 4, 4, 4, 4, 4, 4] }, // 32
        saves: [
          { rollSourceId: "ref-self", targetId: druid8.id, saveType: "ref" as const, naturalRoll: 5 }, // falha -> 32
          { rollSourceId: "ref-ally", targetId: allyInArea.id, saveType: "ref" as const, naturalRoll: 5 }, // falha -> 32
          { rollSourceId: "ref-enemy", targetId: enemyInArea.id, saveType: "ref" as const, naturalRoll: 5 }, // falha -> 32
          { rollSourceId: "ref-hidden", targetId: hiddenEnemy.id, saveType: "ref" as const, naturalRoll: 5 }, // falha -> 32
        ],
      },
    } as unknown as FlameStrikeRequest;

    const res = resolveFlameStrikePlan(maliciousRequest);
    expect(res.ok).toBe(true);
    if (res.ok && res.status === "resolved") {
      const byId = new Map(res.outcomes.map((o) => [o.targetId, o]));
      expect(byId.get(druid8.id)!.isSelf).toBe(true);
      expect(byId.get(druid8.id)!.finalDamage).toBe(32);
      expect(byId.get(allyInArea.id)!.isAlly).toBe(true);
      expect(byId.get(allyInArea.id)!.finalDamage).toBe(32);
      expect(byId.get(enemyInArea.id)!.finalDamage).toBe(32);
      expect(byId.get(hiddenEnemy.id)!.perceivedByCaster).toBe(false);
      expect(byId.get(hiddenEnemy.id)!.finalDamage).toBe(32);
    }
  });

  test("resolução completa com 1 roll autoritativo, Evasão/Aprimorada, armadura pesada, RM, Imunidade à Magia, aliados, cilindro 3D com teto e projeção redigida", () => {
    const randomSpy = vi.spyOn(Math, "random");
    const druid8 = makeSyntheticDruid8({ position: { x: 2, y: 4 } });
    const origin = { x: 10, y: 4 };

    const fireResistEnemy = makeTargetCombatant("e-res", "Inimigo Resist Fogo 10", { x: 10, y: 4 }, {
      saves: { fort: 4, ref: 2, will: 4 },
      damageResistances: { fire: 10 },
      damageReduction: 10,
    });
    const evasionRogue = makeTargetCombatant("e-ev", "Ladino Evasão", { x: 11, y: 4 }, {
      saves: { fort: 3, ref: 10, will: 3 },
      evasion: true,
      armorCategory: "light",
    });
    const heavyArmorEvasion = makeTargetCombatant("e-hev", "Guerreiro Armadura Pesada", { x: 10, y: 5 }, {
      saves: { fort: 6, ref: 10, will: 4 },
      evasion: true,
      armorCategory: "heavy",
    });
    const impEvasionMonk = makeTargetCombatant("e-impev", "Monge Evasão Aprimorada", { x: 9, y: 4 }, {
      saves: { fort: 6, ref: 2, will: 6 },
      improvedEvasion: true,
      armorCategory: "none",
    });
    const highSrFiend = makeTargetCombatant("e-sr", "Demônio RM 35", { x: 10, y: 3 }, {
      spellResistance: 35,
    });
    const spellImmuneEnemy = makeTargetCombatant("e-si", "Clérigo Imune a Coluna", { x: 11, y: 5 }, {
      activeEffects: [
        {
          id: "eff-si-fs",
          effectSpecId: "spell:spell-immunity",
          appliedRound: 1,
          conditions: [],
          spellImmunitySpellIds: ["flame-strike"],
        },
      ],
    });
    const allyInArea = makeTargetCombatant("a-in", "Aliado no Cilindro", { x: 9, y: 5 }, {
      team: "party",
      saves: { fort: 5, ref: 4, will: 4 },
    });
    const unseenEnemy = makeTargetCombatant("e-stealth", "Assassino Furtivo", { x: 11, y: 3 }, {
      saves: { fort: 4, ref: 4, will: 4 },
    });
    const flyingInside = makeTargetCombatant("e-fly-in", "Gárgula 35 pés", { x: 10, y: 4 }, {
      saves: { fort: 5, ref: 4, will: 4 },
      flight: {
        schemaVersion: 1,
        mode: "flying",
        elevationFeet: 35,
        headingDeg: 0,
        forwardMovedThisTurnFeet: 0,
        levelFeetSinceDescent: 0,
        straightFeetSinceTurn: 0,
      },
    });
    const flyingAbove = makeTargetCombatant("e-fly-out", "Águia 45 pés", { x: 10, y: 4 }, {
      flight: {
        schemaVersion: 1,
        mode: "flying",
        elevationFeet: 45,
        headingDeg: 0,
        forwardMovedThisTurnFeet: 0,
        levelFeetSinceDescent: 0,
        straightFeetSinceTurn: 0,
      },
    });

    const allUnits = [
      druid8,
      fireResistEnemy,
      evasionRogue,
      heavyArmorEvasion,
      impEvasionMonk,
      highSrFiend,
      spellImmuneEnemy,
      allyInArea,
      unseenEnemy,
      flyingInside,
      flyingAbove,
    ];
    const state = makeSyntheticState(allUnits);
    const snapshot = structuredClone(state);
    const perceivedIds = new Set(allUnits.filter((u) => u.id !== unseenEnemy.id).map((u) => u.id));
    const perception = makeHostPerception(druid8, perceivedIds);

    // 1. Teto baixo (20 pés) corta o cilindro e poupa quem voa a 35 pés
    const indoorMap = { ...R2_OPEN_MAP, ceilingFeet: 20 };
    const indoorCheck = collectFlameStrikeCylinderTargets({
      state: makeSyntheticState(allUnits, indoorMap),
      actor: druid8,
      perception,
      originPosition: origin,
      rangeFeet: 180,
    });
    expect(indoorCheck.ok).toBe(true);
    if (indoorCheck.ok) {
      expect(indoorCheck.cylinder.clippedByCeiling).toBe(true);
      expect(indoorCheck.cylinder.effectiveTopElevationFeet).toBe(20);
      expect(indoorCheck.targets.some((t) => t.combatant.id === flyingInside.id)).toBe(false);
    }

    // 2. Fase needs-rolls projeta DTO redigido sem revelar o oculto nem CD/RM/bônus de inimigos
    const exec = makeHostExecution({ actionId: "act-fs-full", stateRevision: "rev-fs-1" });
    const pending = resolveFlameStrikePlan({
      state,
      actor: druid8,
      execution: exec,
      perception,
      originPosition: origin,
      origin: { preparedEntryId: "prep:syn-d8:4:flame-strike:0" },
    });
    expect(pending.ok).toBe(true);
    if (!pending.ok || pending.status !== "needs-rolls") throw new Error("expected needs-rolls");
    const playerPendingReqs = projectR2RollRequirementsForViewer(pending.requiredRolls, {
      viewerRole: "player",
      viewerActorId: druid8.id,
      viewerPerceivedCombatantIds: perceivedIds,
      hideDcFromPlayers: true,
    });
    const pendingSerialized = JSON.stringify(playerPendingReqs);
    expect(pendingSerialized).not.toContain(unseenEnemy.id);
    expect(pendingSerialized).not.toContain(unseenEnemy.name);
    expect(pendingSerialized).not.toContain(`"dc":19`);
    expect(pendingSerialized).not.toContain(`"effectiveSr":35`);
    expect(playerPendingReqs.every((r) => r.kind === "damage" || r.dcVisibility === "hidden")).toBe(true);

    // 3. Resolução completa com 1 ÚNICO roll autoritativo 8d6 = 35 retomando o plano congelado
    const resolved = resolveFlameStrikePlan({
      state,
      actor: druid8,
      execution: { ...exec, frozenPlan: pending.frozenPlan },
      perception,
      originPosition: origin,
      origin: { preparedEntryId: "prep:syn-d8:4:flame-strike:0" },
      rolls: {
        damageRoll: { rollSourceId: "fs-dmg-8d6", dieSides: 6, rolls: [5, 5, 5, 5, 4, 4, 4, 3] },
        srChecks: [{ rollSourceId: "sr-fiend-nat20", targetId: highSrFiend.id, naturalRoll: 20 }],
        saves: [
          { rollSourceId: "ref-res", targetId: fireResistEnemy.id, saveType: "ref", naturalRoll: 4 },
          { rollSourceId: "ref-ev", targetId: evasionRogue.id, saveType: "ref", naturalRoll: 10 },
          { rollSourceId: "ref-hev", targetId: heavyArmorEvasion.id, saveType: "ref", naturalRoll: 10 },
          { rollSourceId: "ref-impev", targetId: impEvasionMonk.id, saveType: "ref", naturalRoll: 2 },
          { rollSourceId: "ref-ally", targetId: allyInArea.id, saveType: "ref", naturalRoll: 5 },
          { rollSourceId: "ref-stealth", targetId: unseenEnemy.id, saveType: "ref", naturalRoll: 20 },
          { rollSourceId: "ref-fly", targetId: flyingInside.id, saveType: "ref", naturalRoll: 3 },
        ],
      },
    });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok || resolved.status !== "resolved") throw new Error("expected resolved");

    expect(resolved.visibility).toBe("host-private");
    expect(resolved.rangeFeet).toBe(180);
    expect(resolved.sharedRoll.diceCount).toBe(8);
    expect(resolved.sharedRoll.rawTotal).toBe(35);

    const byId = new Map(resolved.outcomes.map((o) => [o.targetId, o]));
    expect(byId.has(flyingAbove.id)).toBe(false);
    expect(byId.get(flyingInside.id)!.finalDamage).toBe(35);
    expect(byId.get(fireResistEnemy.id)!.energyBreakdown.fireFinal).toBe(8);
    expect(byId.get(fireResistEnemy.id)!.energyBreakdown.divineFinal).toBe(17);
    expect(byId.get(fireResistEnemy.id)!.finalDamage).toBe(25);
    expect(byId.get(evasionRogue.id)!.verdict).toBe("evaded");
    expect(byId.get(evasionRogue.id)!.finalDamage).toBe(0);
    expect(byId.get(heavyArmorEvasion.id)!.evasionApplied).toBeUndefined();
    expect(byId.get(heavyArmorEvasion.id)!.finalDamage).toBe(17);
    expect(byId.get(impEvasionMonk.id)!.evasionApplied).toBe("improved-evasion");
    expect(byId.get(impEvasionMonk.id)!.finalDamage).toBe(17);
    expect(byId.get(highSrFiend.id)!.verdict).toBe("resisted-sr");
    expect(byId.get(spellImmuneEnemy.id)!.verdict).toBe("resisted-sr");
    expect(byId.get(allyInArea.id)!.isAlly).toBe(true);
    expect(byId.get(allyInArea.id)!.finalDamage).toBe(35);
    expect(byId.get(unseenEnemy.id)!.perceivedByCaster).toBe(false);
    expect(byId.get(unseenEnemy.id)!.finalDamage).toBe(17);
    expect(byId.get(unseenEnemy.id)!.save!.natural).toBe(20);

    // 4. Projeção redigida para JOGADOR: ZERO vazamento do assassino oculto, ZERO CD 19, ZERO RM 35, ZERO contagem de ocultos!
    const playerDto = projectR2ResolutionForViewer(resolved, {
      viewerRole: "player",
      viewerActorId: druid8.id,
      viewerPerceivedCombatantIds: perceivedIds,
      hideDcFromPlayers: true,
    });
    const playerJson = JSON.stringify(playerDto);
    expect(playerDto.visibility).toBe("viewer-redacted");
    expect(playerDto.dcVisibility).toBe("hidden");
    expect(playerDto.saveDc).toBeUndefined();
    expect(playerDto.gmHiddenOutcomeCount).toBeUndefined();
    expect(playerJson).not.toContain(unseenEnemy.id);
    expect(playerJson).not.toContain(unseenEnemy.name);
    expect(playerJson).not.toContain("CD 19");
    expect(playerJson).not.toContain("Resistência 35");
    expect(playerJson).not.toContain(`"dc":19`);
    expect(playerJson).not.toContain(`"effectiveSr":35`);
    expect(playerDto.outcomes!.some((o) => o.targetId === fireResistEnemy.id)).toBe(true);

    // 5. Projeção para GM mantém o assassino oculto, CD 19, RM 35 e `gmHiddenOutcomeCount: 1`
    const gmDto = projectR2ResolutionForViewer(resolved, { viewerRole: "gm" });
    expect(gmDto.dcVisibility).toBe("public");
    expect(gmDto.saveDc).toBe(19);
    expect(gmDto.gmHiddenOutcomeCount).toBe(1);
    expect(gmDto.outcomes!.some((o) => o.targetId === unseenEnemy.id)).toBe(true);

    expect(state).toEqual(snapshot);
    expect(randomSpy).not.toHaveBeenCalled();
    randomSpy.mockRestore();
  });
});

describe("R2 Segurança Crítica — Percepção Obrigatória, Erro Genérico Sem Oráculo e Trava de Plano/Revisão/Rolagens", () => {
  test("percepção ausente/inválida falha fechado em todas as magias; seleção direta de oculto vs inexistente retorna erro genérico idêntico sem nome/ID", () => {
    const cleric13 = makeSyntheticCleric13();
    const hiddenCrystal = makeTargetCombatant("secret-crys-99", "Golem Secreto de Rubi", { x: 6, y: 4 });
    const hiddenHolder = makeTargetCombatant("secret-mage-88", "Arquimago Invisível", { x: 6, y: 4 });
    const hiddenUnattendedObj = makeShatterObject({
      objectId: "secret-vial-77",
      name: "Frasco Secreto Escondido",
      position: { x: 6, y: 4 },
      isSolid: true,
      weightLb: 1,
      isMagical: false,
      durabilityModeled: true,
    });
    const hiddenAttendedObj = makeShatterObject({
      objectId: "secret-wand-66",
      name: "Varinha do Arquimago Invisível",
      position: { x: 6, y: 4 },
      isSolid: true,
      weightLb: 1,
      isMagical: false,
      holderCombatantId: hiddenHolder.id,
      durabilityModeled: true,
    });

    const state = makeSyntheticState([cleric13, hiddenCrystal, hiddenHolder]);
    const emptyPerception = makeHostPerception(cleric13, [cleric13.id], { perceivedObjectIds: [] });

    // 1. Contexto de percepção ausente ou não verificado -> PERCEPTION_CONTEXT_REQUIRED
    const badPerception = {
      verifiedByHost: false as unknown as true,
      viewerActorId: cleric13.id,
      visionRevision: "v1",
      perceivedCombatantIds: [hiddenCrystal.id],
    } as R2AuthoritativePerceptionContext;

    const noPermShatter = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "crystalline-creature",
      execution: makeHostExecution(),
      perception: badPerception,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetCreatureId: hiddenCrystal.id,
    });
    expect(noPermShatter.ok).toBe(false);
    if (!noPermShatter.ok) expect(noPermShatter.code).toBe("PERCEPTION_CONTEXT_REQUIRED");

    const wrongViewerInflict = resolveInflictMassPlan({
      state,
      actor: cleric13,
      spellId: "inflict-serious-wounds-mass",
      targetIds: [hiddenCrystal.id],
      execution: makeHostExecution(),
      perception: makeHostPerception({ id: "outro-ator" }, [hiddenCrystal.id]),
      origin: { preparedEntryId: "prep:syn-c13:7:inflict-serious-wounds-mass:0" },
    });
    expect(wrongViewerInflict.ok).toBe(false);
    if (!wrongViewerInflict.ok) expect(wrongViewerInflict.code).toBe("PERCEPTION_CONTEXT_REQUIRED");

    // 2. Seleção direta de entidade oculta vs ID inexistente produz EXATAMENTE o mesmo erro genérico (zero oráculo, zero nome, zero ID!)
    const shatterHidden = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "crystalline-creature",
      execution: makeHostExecution(),
      perception: emptyPerception,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetCreatureId: hiddenCrystal.id,
      crystallineByCombatantId: { [hiddenCrystal.id]: { isCrystalline: true } },
    });
    const shatterNonexistent = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "crystalline-creature",
      execution: makeHostExecution(),
      perception: emptyPerception,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetCreatureId: "id-totalmente-inexistente",
    });
    expect(shatterHidden.ok).toBe(false);
    expect(shatterNonexistent.ok).toBe(false);
    if (!shatterHidden.ok && !shatterNonexistent.ok) {
      expect(shatterHidden.code).toBe("TARGET_NOT_PERCEIVED");
      expect(shatterHidden.error).toBe(GENERIC_UNPERCEIVED_TARGET_ERROR);
      expect(shatterHidden.error).toBe(shatterNonexistent.error);
      expect(shatterHidden.error).not.toContain(hiddenCrystal.name);
      expect(shatterHidden.error).not.toContain(hiddenCrystal.id);
    }

    // 3. Inflict Mass e Flame Strike focusTargetId também retornam erro genérico sem vazar entidade oculta
    const inflictHidden = resolveInflictMassPlan({
      state,
      actor: cleric13,
      spellId: "inflict-serious-wounds-mass",
      targetIds: [hiddenHolder.id],
      execution: makeHostExecution(),
      perception: emptyPerception,
      origin: { preparedEntryId: "prep:syn-c13:7:inflict-serious-wounds-mass:0" },
    });
    expect(inflictHidden.ok).toBe(false);
    if (!inflictHidden.ok) {
      expect(inflictHidden.code).toBe("TARGET_NOT_PERCEIVED");
      expect(inflictHidden.error).toBe(GENERIC_UNPERCEIVED_TARGET_ERROR);
      expect(inflictHidden.error).not.toContain(hiddenHolder.name);
      expect(inflictHidden.error).not.toContain(hiddenHolder.id);
    }

    const fsHiddenFocus = resolveFlameStrikePlan({
      state,
      actor: cleric13,
      execution: makeHostExecution(),
      perception: emptyPerception,
      focusTargetId: hiddenHolder.id,
      origin: { preparedEntryId: "prep:syn-c13:5:flame-strike:0" },
    });
    expect(fsHiddenFocus.ok).toBe(false);
    if (!fsHiddenFocus.ok) {
      expect(fsHiddenFocus.code).toBe("TARGET_NOT_PERCEIVED");
      expect(fsHiddenFocus.error).toBe(GENERIC_UNPERCEIVED_TARGET_ERROR);
      expect(fsHiddenFocus.error).not.toContain(hiddenHolder.name);
      expect(fsHiddenFocus.error).not.toContain(hiddenHolder.id);
    }

    // 4. Shatter objeto único atendido por oculto ou objeto solto oculto -> erro genérico sem vazar nome
    const shatterAttendedHidden = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "single-solid-object",
      execution: makeHostExecution(),
      perception: emptyPerception,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetObjectId: hiddenAttendedObj.objectId,
      objects: [hiddenAttendedObj],
    });
    expect(shatterAttendedHidden.ok).toBe(false);
    if (!shatterAttendedHidden.ok) {
      expect(shatterAttendedHidden.code).toBe("TARGET_NOT_PERCEIVED");
      expect(shatterAttendedHidden.error).not.toContain(hiddenHolder.name);
      expect(shatterAttendedHidden.error).not.toContain(hiddenAttendedObj.name);
    }

    const shatterObjHidden = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "single-solid-object",
      execution: makeHostExecution(),
      perception: emptyPerception,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetObjectId: hiddenUnattendedObj.objectId,
      objects: [hiddenUnattendedObj],
    });
    expect(shatterObjHidden.ok).toBe(false);
    if (!shatterObjHidden.ok) {
      expect(shatterObjHidden.code).toBe("TARGET_NOT_PERCEIVED");
      expect(shatterObjHidden.error).toBe(GENERIC_UNPERCEIVED_OBJECT_ERROR);
      expect(shatterObjHidden.error).not.toContain(hiddenUnattendedObj.name);
    }
  });

  test("congelamento de plano por ação/revisão bloqueia deriva de revisão/alvos, rollSourceId trocado/duplicado/reusado e aplicação dupla", () => {
    const cleric13 = makeSyntheticCleric13();
    const target = makeTargetCombatant("t-lock", "Alvo Travado", { x: 7, y: 4 });
    const extraTarget = makeTargetCombatant("t-extra", "Intruso Novo", { x: 8, y: 4 });
    const state = makeSyntheticState([cleric13, target]);
    const perception = makeHostPerception(cleric13, [cleric13.id, target.id, extraTarget.id]);

    // Fase 1: gera plano congelado
    const exec = makeHostExecution({ actionId: "act-lock-1", stateRevision: "rev-100" });
    const phase1 = resolveFlameStrikePlan({
      state,
      actor: cleric13,
      execution: exec,
      perception,
      originPosition: { x: 7, y: 4 },
      origin: { preparedEntryId: "prep:syn-c13:5:flame-strike:0" },
    });
    expect(phase1.ok).toBe(true);
    if (!phase1.ok || phase1.status !== "needs-rolls") throw new Error("expected needs-rolls");

    // Host vincula os IDs de pedidos P2 gerados ao plano congelado
    const boundFrozenPlan = {
      ...phase1.frozenPlan,
      boundRollSourceIds: {
        "damage:flame-strike": "p2-roll-dmg-100",
        "save:ref:t-lock": "p2-roll-save-100",
      },
    };

    // 1. Deriva de `stateRevision` -> PLAN_REVISION_MISMATCH
    const revDrift = resolveFlameStrikePlan({
      state,
      actor: cleric13,
      execution: { actionId: "act-lock-1", stateRevision: "rev-101", frozenPlan: boundFrozenPlan },
      perception,
      originPosition: { x: 7, y: 4 },
      origin: { preparedEntryId: "prep:syn-c13:5:flame-strike:0" },
      rolls: {
        damageRoll: { rollSourceId: "p2-roll-dmg-100", dieSides: 6, rolls: Array(13).fill(3) },
        saves: [{ rollSourceId: "p2-roll-save-100", targetId: target.id, saveType: "ref", naturalRoll: 5 }],
      },
    });
    expect(revDrift.ok).toBe(false);
    if (!revDrift.ok) {
      expect(revDrift.code).toBe("PLAN_REVISION_MISMATCH");
      expect(revDrift.events).toEqual([]);
    }

    // 2. Mutação de alvos no cilindro contra plano congelado -> FROZEN_PLAN_MISMATCH
    const driftedState = makeSyntheticState([cleric13, target, extraTarget]);
    const targetDrift = resolveFlameStrikePlan({
      state: driftedState,
      actor: cleric13,
      execution: { ...exec, frozenPlan: boundFrozenPlan },
      perception,
      originPosition: { x: 7, y: 4 },
      origin: { preparedEntryId: "prep:syn-c13:5:flame-strike:0" },
      rolls: {
        damageRoll: { rollSourceId: "p2-roll-dmg-100", dieSides: 6, rolls: Array(13).fill(3) },
        saves: [
          { rollSourceId: "p2-roll-save-100", targetId: target.id, saveType: "ref", naturalRoll: 5 },
          { rollSourceId: "p2-roll-save-extra", targetId: extraTarget.id, saveType: "ref", naturalRoll: 5 },
        ],
      },
    });
    expect(targetDrift.ok).toBe(false);
    if (!targetDrift.ok) expect(targetDrift.code).toBe("FROZEN_PLAN_MISMATCH");

    // 3. `rollSourceId` adulterado fora do binding P2 -> FROZEN_PLAN_MISMATCH
    const forgedRollId = resolveFlameStrikePlan({
      state,
      actor: cleric13,
      execution: { ...exec, frozenPlan: boundFrozenPlan },
      perception,
      originPosition: { x: 7, y: 4 },
      origin: { preparedEntryId: "prep:syn-c13:5:flame-strike:0" },
      rolls: {
        damageRoll: { rollSourceId: "forged-roll-id", dieSides: 6, rolls: Array(13).fill(3) },
        saves: [{ rollSourceId: "p2-roll-save-100", targetId: target.id, saveType: "ref", naturalRoll: 5 }],
      },
    });
    expect(forgedRollId.ok).toBe(false);
    if (!forgedRollId.ok) expect(forgedRollId.code).toBe("FROZEN_PLAN_MISMATCH");

    // 4. Mesmo `rollSourceId` reutilizado em duas rolagens na mesma ação -> DUPLICATE_ROLL_SOURCE
    const dupRollSource = resolveFlameStrikePlan({
      state,
      actor: cleric13,
      execution: makeHostExecution(),
      perception,
      originPosition: { x: 7, y: 4 },
      origin: { preparedEntryId: "prep:syn-c13:5:flame-strike:0" },
      rolls: {
        damageRoll: { rollSourceId: "same-src-id", dieSides: 6, rolls: Array(13).fill(3) },
        saves: [{ rollSourceId: "same-src-id", targetId: target.id, saveType: "ref", naturalRoll: 5 }],
      },
    });
    expect(dupRollSource.ok).toBe(false);
    if (!dupRollSource.ok) expect(dupRollSource.code).toBe("DUPLICATE_ROLL_SOURCE");

    // 5. Fase 2 legítima conclui e emite `executionReceipt`
    const phase2 = resolveFlameStrikePlan({
      state,
      actor: cleric13,
      execution: { ...exec, frozenPlan: boundFrozenPlan },
      perception,
      originPosition: { x: 7, y: 4 },
      origin: { preparedEntryId: "prep:syn-c13:5:flame-strike:0" },
      rolls: {
        damageRoll: { rollSourceId: "p2-roll-dmg-100", dieSides: 6, rolls: Array(13).fill(3) },
        saves: [{ rollSourceId: "p2-roll-save-100", targetId: target.id, saveType: "ref", naturalRoll: 5 }],
      },
    });
    expect(phase2.ok).toBe(true);
    if (!phase2.ok || phase2.status !== "resolved") throw new Error("expected resolved");
    expect(phase2.executionReceipt.actionId).toBe("act-lock-1");
    expect(phase2.executionReceipt.stateRevision).toBe("rev-100");
    expect(phase2.executionReceipt.consumedRollSourceIds).toContain("p2-roll-dmg-100");
    expect(phase2.executionReceipt.consumedRollSourceIds).toContain("p2-roll-save-100");

    // 6. Tentativa de aplicação dupla usando `appliedActionIds` -> DUPLICATE_ACTION
    const doubleApply = resolveFlameStrikePlan({
      state,
      actor: cleric13,
      execution: {
        ...exec,
        appliedActionIds: new Set([phase2.executionReceipt.actionId]),
        frozenPlan: boundFrozenPlan,
      },
      perception,
      originPosition: { x: 7, y: 4 },
      origin: { preparedEntryId: "prep:syn-c13:5:flame-strike:0" },
    });
    expect(doubleApply.ok).toBe(false);
    if (!doubleApply.ok) {
      expect(doubleApply.code).toBe("DUPLICATE_ACTION");
      expect(doubleApply.shouldSpendSlot).toBe(false);
      expect(doubleApply.events).toEqual([]);
    }

    // 7. Tentativa de replay de `rollSourceId` já consumido em nova ação -> ROLL_SOURCE_ALREADY_CONSUMED
    const replayRoll = resolveFlameStrikePlan({
      state,
      actor: cleric13,
      execution: makeHostExecution({
        consumedRollSourceIds: new Set(phase2.executionReceipt.consumedRollSourceIds),
      }),
      perception,
      originPosition: { x: 7, y: 4 },
      origin: { preparedEntryId: "prep:syn-c13:5:flame-strike:0" },
      rolls: {
        damageRoll: { rollSourceId: "p2-roll-dmg-100", dieSides: 6, rolls: Array(13).fill(3) },
        saves: [{ rollSourceId: "fresh-save-id", targetId: target.id, saveType: "ref", naturalRoll: 5 }],
      },
    });
    expect(replayRoll.ok).toBe(false);
    if (!replayRoll.ok) expect(replayRoll.code).toBe("ROLL_SOURCE_ALREADY_CONSUMED");
  });

  test("rejeita payloads de rolagem inválidos e valida geometria por contexto (parede LoE, alcance Curto, RM 1 natural, indefeso sem Evasão, morto-vivo involuntário)", () => {
    const cleric13 = makeSyntheticCleric13({
      position: { x: 2, y: 2 },
      feats: ["spell-penetration", "greater-spell-penetration"],
    });
    const walledMap = {
      width: 60,
      height: 60,
      walls: ["4,2", "4,1", "4,3"],
    };
    const behindWall = makeTargetCombatant("behind-wall", "Atrás da Parede", { x: 6, y: 2 });
    const outOfCloseRange = makeTargetCombatant("too-far", "Muito Longe", { x: 14, y: 2 });
    const lowSrTarget = makeTargetCombatant("low-sr", "Alvo RM 18", { x: 6, y: 6 }, {
      spellResistance: 18,
      evasion: true,
      armorCategory: "light",
      conditions: ["paralyzed", "helpless"],
      saves: { fort: 4, ref: 15, will: 4 },
    });
    const unwillingUndead = makeTargetCombatant("unw-undead", "Lich Involuntário", { x: 7, y: 6 }, {
      undead: true,
      creatureType: "Undead",
      hp: 40,
      maxHp: 80,
      saves: { fort: 4, ref: 4, will: 15 },
    });

    const wallState = makeSyntheticState([cleric13, behindWall], walledMap);
    const shatterWall = resolveShatterPlan({
      state: wallState,
      actor: cleric13,
      mode: "crystalline-creature",
      execution: makeHostExecution(),
      perception: makeHostPerception(cleric13, [behindWall.id]),
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetCreatureId: behindWall.id,
      crystallineByCombatantId: { [behindWall.id]: { isCrystalline: true } },
    });
    expect(shatterWall.ok).toBe(false);
    if (!shatterWall.ok) expect(["NO_LINE_OF_SIGHT", "NO_LINE_OF_EFFECT"]).toContain(shatterWall.code);

    const openState = makeSyntheticState([cleric13, outOfCloseRange, lowSrTarget, unwillingUndead]);
    const openPerception = makeHostPerception(
      cleric13,
      [cleric13.id, outOfCloseRange.id, lowSrTarget.id, unwillingUndead.id],
      { perceivedObjectIds: ["obj-liquid", "obj-lock"] },
    );

    // Payload inválido de dados (8 em vez de 13) e d20 fora de 1..20
    const badDiceCount = resolveFlameStrikePlan({
      state: openState,
      actor: cleric13,
      execution: makeHostExecution(),
      perception: openPerception,
      originPosition: { x: 6, y: 6 },
      origin: { preparedEntryId: "prep:syn-c13:5:flame-strike:0" },
      rolls: {
        damageRoll: { rollSourceId: "bad-1", dieSides: 6, rolls: [3, 3, 3, 3, 3, 3, 3, 3] },
        srChecks: [{ rollSourceId: "sr-ok", targetId: lowSrTarget.id, naturalRoll: 10 }],
        saves: [
          { rollSourceId: "s-1", targetId: lowSrTarget.id, saveType: "ref", naturalRoll: 5 },
          { rollSourceId: "s-2", targetId: unwillingUndead.id, saveType: "ref", naturalRoll: 5 },
        ],
      },
    });
    expect(badDiceCount.ok).toBe(false);
    if (!badDiceCount.ok) {
      expect(badDiceCount.code).toBe("INVALID_ROLL_PAYLOAD");
      expect(badDiceCount.events).toEqual([]);
    }

    const badD20 = resolveInflictMassPlan({
      state: openState,
      actor: cleric13,
      spellId: "inflict-serious-wounds-mass",
      targetIds: [lowSrTarget.id],
      execution: makeHostExecution(),
      perception: openPerception,
      origin: { preparedEntryId: "prep:syn-c13:7:inflict-serious-wounds-mass:0" },
      rolls: {
        damageRoll: { rollSourceId: "ok-1", dieSides: 8, rolls: [4, 5, 6] },
        srChecks: [{ rollSourceId: "sr-pass", targetId: lowSrTarget.id, naturalRoll: 10 }],
        saves: [{ rollSourceId: "bad-d20", targetId: lowSrTarget.id, saveType: "will", naturalRoll: 21 }],
      },
    });
    expect(badD20.ok).toBe(false);
    if (!badD20.ok) expect(badD20.code).toBe("INVALID_ROLL_PAYLOAD");

    const farRes = resolveInflictMassPlan({
      state: openState,
      actor: cleric13,
      spellId: "inflict-serious-wounds-mass",
      targetIds: [outOfCloseRange.id],
      execution: makeHostExecution(),
      perception: openPerception,
      origin: { preparedEntryId: "prep:syn-c13:7:inflict-serious-wounds-mass:0" },
    });
    expect(farRes.ok).toBe(false);
    if (!farRes.ok) expect(farRes.code).toBe("OUT_OF_RANGE");

    const fsRes = resolveFlameStrikePlan({
      state: openState,
      actor: cleric13,
      execution: makeHostExecution(),
      perception: openPerception,
      originPosition: { x: 6, y: 6 },
      origin: { preparedEntryId: "prep:syn-c13:5:flame-strike:0" },
      rolls: {
        damageRoll: {
          rollSourceId: "fs-13d6",
          dieSides: 6,
          rolls: [4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 2, 2, 2],
        },
        srChecks: [{ rollSourceId: "sr-nat1-pass", targetId: lowSrTarget.id, naturalRoll: 1 }],
        saves: [
          { rollSourceId: "ref-helpless", targetId: lowSrTarget.id, saveType: "ref", naturalRoll: 12 },
          { rollSourceId: "ref-lich", targetId: unwillingUndead.id, saveType: "ref", naturalRoll: 2 },
        ],
      },
    });
    expect(fsRes.ok).toBe(true);
    if (fsRes.ok && fsRes.status === "resolved") {
      const hel = fsRes.outcomes.find((o) => o.targetId === lowSrTarget.id)!;
      expect(hel.sr!.resisted).toBe(false);
      expect(hel.sr!.total).toBe(18);
      expect(hel.evasionApplied).toBeUndefined();
      expect(hel.finalDamage).toBe(23);
    }

    const unwRes = resolveInflictMassPlan({
      state: openState,
      actor: cleric13,
      spellId: "inflict-serious-wounds-mass",
      targetIds: [unwillingUndead.id],
      execution: makeHostExecution(),
      perception: openPerception,
      origin: { preparedEntryId: "prep:syn-c13:7:inflict-serious-wounds-mass:0" },
      unwillingUndeadTargetIds: [unwillingUndead.id],
      rolls: {
        saves: [{ rollSourceId: "will-lich-refuse", targetId: unwillingUndead.id, saveType: "will", naturalRoll: 15 }],
      },
    });
    expect(unwRes.ok).toBe(true);
    if (unwRes.ok && unwRes.status === "resolved") {
      expect(unwRes.outcomes[0]!.verdict).toBe("undead-refused-save");
      expect(unwRes.outcomes[0]!.effectiveHpRestored).toBe(0);
    }

    const shatterSolid = resolveShatterPlan({
      state: openState,
      actor: cleric13,
      mode: "single-solid-object",
      execution: makeHostExecution(),
      perception: openPerception,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetObjectId: "obj-liquid",
      objects: [
        makeShatterObject({
          objectId: "obj-liquid",
          name: "Poça de Água",
          position: { x: 5, y: 2 },
          isSolid: false,
          weightLb: 5,
          isMagical: false,
          durabilityModeled: true,
        }),
      ],
    });
    expect(shatterSolid.ok).toBe(true);
    if (shatterSolid.ok && shatterSolid.status === "resolved") {
      expect(shatterSolid.objectOutcomes![0]!.verdict).toBe("unaffected-non-solid");
    }

    const shatterDoorLock = resolveShatterPlan({
      state: openState,
      actor: cleric13,
      mode: "single-solid-object",
      execution: makeHostExecution(),
      perception: openPerception,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetObjectId: "obj-lock",
      objects: [
        makeShatterObject({
          objectId: "obj-lock",
          name: "Cadeado de Ferro",
          position: { x: 5, y: 2 },
          material: "metal",
          isSolid: true,
          weightLb: 3,
          isMagical: false,
          durabilityModeled: true,
        }),
      ],
    });
    expect(shatterDoorLock.ok).toBe(true);
    if (shatterDoorLock.ok && shatterDoorLock.status === "resolved") {
      expect(shatterDoorLock.objectOutcomes![0]!.verdict).toBe("shattered");
      expect(shatterDoorLock.objectOutcomes![0]!.applyDestroyMutation).toBe(true);
    }
  });

  test("REGRESSÃO PRIVACIDADE DE OBJETOS EM SHATTER: portador visível NÃO implica item visível (seleção direta, área, needs-rolls, eventos, adjudicação oculta, jogador vs GM e item realmente percebido)", () => {
    const cleric13 = makeSyntheticCleric13({ position: { x: 4, y: 4 } }); // CL 13 -> limite área 13 lb, único 130 lb
    const visibleWizard = makeTargetCombatant("vis-wizard-1", "Mago Visível", { x: 6, y: 4 }, {
      saves: { fort: 3, ref: 4, will: 6 },
      spellResistance: 20,
    });
    const hiddenHeldPhylactery = makeShatterObject({
      objectId: "secret-phylactery-42",
      name: "Filactério de Cristal Oculto no Manto",
      position: { x: 6, y: 4 },
      material: "crystal",
      weightLb: 2,
      isSolid: true,
      isMagical: false,
      holderCombatantId: visibleWizard.id,
      durabilityModeled: false, // gera sinal de adjudicação GM parcial EXCLUSIVO de objeto oculto!
    });
    const hiddenHeldUnmodeled = makeShatterObject({
      objectId: "secret-unmodeled-99",
      name: "Relíquia Oculta Sem Metadado",
      position: { x: 6, y: 4 },
      holderCombatantId: visibleWizard.id,
      // material, weightLb e isMagical ausentes -> gm-adjudication exclusiva de objeto oculto!
    });
    const visibleHeldVial = makeShatterObject({
      objectId: "visible-belt-vial-7",
      name: "Frasco de Vidro no Cinto",
      position: { x: 6, y: 4 },
      material: "glass",
      weightLb: 1,
      isSolid: true,
      isMagical: false,
      holderCombatantId: visibleWizard.id,
      durabilityModeled: true,
    });

    const state = makeSyntheticState([cleric13, visibleWizard]);

    // Conjurador vê o Mago (`visibleWizard.id`), mas NÃO percebe os itens ocultos (apenas `visibleHeldVial` quando incluído)
    const perceptionOnlyHolderNoItems = makeHostPerception(cleric13, [cleric13.id, visibleWizard.id], {
      perceivedObjectIds: [],
    });
    const perceptionHolderAndBeltVial = makeHostPerception(cleric13, [cleric13.id, visibleWizard.id], {
      perceivedObjectIds: [visibleHeldVial.objectId],
    });

    // 1. SELEÇÃO DIRETA (`single-solid-object`): item oculto segurado por criatura VISÍVEL é REJEITADO com erro genérico idêntico a ID inexistente!
    const directHiddenHeld = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "single-solid-object",
      execution: makeHostExecution(),
      perception: perceptionOnlyHolderNoItems,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetObjectId: hiddenHeldPhylactery.objectId,
      objects: [hiddenHeldPhylactery],
    });
    const directNonexistent = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "single-solid-object",
      execution: makeHostExecution(),
      perception: perceptionOnlyHolderNoItems,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetObjectId: "objeto-inexistente-xyz",
      objects: [hiddenHeldPhylactery],
    });
    expect(directHiddenHeld.ok).toBe(false);
    expect(directNonexistent.ok).toBe(false);
    if (!directHiddenHeld.ok && !directNonexistent.ok) {
      expect(directHiddenHeld.code).toBe("TARGET_NOT_PERCEIVED");
      expect(directHiddenHeld.error).toBe(GENERIC_UNPERCEIVED_OBJECT_ERROR);
      expect(directHiddenHeld.error).toBe(directNonexistent.error);
      expect(directHiddenHeld.error).not.toContain(hiddenHeldPhylactery.objectId);
      expect(directHiddenHeld.error).not.toContain(hiddenHeldPhylactery.name);
      expect(directHiddenHeld.error).not.toContain(visibleWizard.name);
      expect(directHiddenHeld.shouldSpendSlot).toBe(false);
    }

    // 2. SELEÇÃO DIRETA de objeto REALMENTE percebido segurado por criatura visível FUNCIONA normalmente!
    const directVisibleHeld = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "single-solid-object",
      execution: makeHostExecution(),
      perception: perceptionHolderAndBeltVial,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetObjectId: visibleHeldVial.objectId,
      objects: [visibleHeldVial, hiddenHeldPhylactery],
      rolls: {
        srChecks: [{ rollSourceId: "sr-vis-vial", targetId: `${visibleWizard.id}:${visibleHeldVial.objectId}`, naturalRoll: 10 }], // 23 >= 20
        saves: [{ rollSourceId: "will-vis-vial", targetId: `${visibleWizard.id}:${visibleHeldVial.objectId}`, saveType: "will", naturalRoll: 3 }], // 9 < CD 18 -> falha
      },
    });
    expect(directVisibleHeld.ok).toBe(true);
    if (!directVisibleHeld.ok || directVisibleHeld.status !== "resolved") {
      throw new Error("expected visible held vial to resolve");
    }
    expect(directVisibleHeld.objectOutcomes![0]!.verdict).toBe("shattered");
    expect(directVisibleHeld.objectOutcomes![0]!.applyDestroyMutation).toBe(true);

    // 3. ÁREA (`area-brittle-objects`) atingindo EXCLUSIVAMENTE objeto oculto segurado por criatura VISÍVEL:
    //    (a) Fase needs-rolls: host exige RM do mago; jogador NÃO vê requisito, ID, nome nem `needs-rolls`!
    const areaExec = makeHostExecution({ actionId: "act-area-hidden-held", stateRevision: "rev-priv-1" });
    const areaHiddenPending = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "area-brittle-objects",
      execution: areaExec,
      perception: perceptionOnlyHolderNoItems,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      originPosition: { x: 6, y: 4 },
      objects: [hiddenHeldPhylactery],
    });
    expect(areaHiddenPending.ok).toBe(true);
    if (!areaHiddenPending.ok || areaHiddenPending.status !== "needs-rolls") {
      throw new Error("expected host needs-rolls for hidden held phylactery");
    }
    expect(areaHiddenPending.requiredRolls).toHaveLength(1);
    expect(areaHiddenPending.requiredRolls[0]!.kind).toBe("spell-resistance");

    const playerPolicyNoObjects = {
      viewerRole: "player" as const,
      viewerActorId: cleric13.id,
      viewerPerceivedCombatantIds: [cleric13.id, visibleWizard.id],
      viewerPerceivedObjectIds: [] as string[],
      hideDcFromPlayers: true,
    };
    const playerPendingDto = projectR2ResolutionForViewer(areaHiddenPending, playerPolicyNoObjects);
    const gmPendingDto = projectR2ResolutionForViewer(areaHiddenPending, { viewerRole: "gm" });

    expect(gmPendingDto.status).toBe("needs-rolls");
    expect(gmPendingDto.requiredRolls).toHaveLength(1);
    expect(JSON.stringify(gmPendingDto)).toContain(hiddenHeldPhylactery.objectId);

    // Jogador vê `pending-host` com `requiredRolls: []` e ZERO vestígio do objeto oculto ou do pedido de RM do mago!
    expect(playerPendingDto.status).toBe("pending-host");
    expect(playerPendingDto.requiredRolls).toEqual([]);
    const playerPendingJson = JSON.stringify(playerPendingDto);
    expect(playerPendingJson).not.toContain(hiddenHeldPhylactery.objectId);
    expect(playerPendingJson).not.toContain(hiddenHeldPhylactery.name);
    expect(playerPendingJson).not.toContain(visibleWizard.id);
    expect(playerPendingJson).not.toContain(visibleWizard.name);
    expect(playerPendingJson).not.toContain("20");

    //    (b) Resolução da área atingindo o objeto oculto (`durabilityModeled: false` -> host parcial + gmAdjudicationRequired: true):
    const areaHiddenResolved = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "area-brittle-objects",
      execution: { ...areaExec, frozenPlan: areaHiddenPending.frozenPlan },
      perception: perceptionOnlyHolderNoItems,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      originPosition: { x: 6, y: 4 },
      objects: [hiddenHeldPhylactery],
      rolls: {
        srChecks: [{ rollSourceId: "sr-hid-1", targetId: `${visibleWizard.id}:${hiddenHeldPhylactery.objectId}`, naturalRoll: 10 }],
        saves: [{ rollSourceId: "will-hid-1", targetId: `${visibleWizard.id}:${hiddenHeldPhylactery.objectId}`, saveType: "will", naturalRoll: 2 }],
      },
    });
    expect(areaHiddenResolved.ok).toBe(true);
    if (!areaHiddenResolved.ok || areaHiddenResolved.status === "needs-rolls") {
      throw new Error("expected partial host resolution for hidden phylactery");
    }
    expect(areaHiddenResolved.status).toBe("partial");
    expect(areaHiddenResolved.gmAdjudicationRequired).toBe(true);
    expect(areaHiddenResolved.objectOutcomes![0]!.perceivedByCaster).toBe(false);

    const playerHiddenResDto = projectR2ResolutionForViewer(areaHiddenResolved, playerPolicyNoObjects);
    const gmHiddenResDto = projectR2ResolutionForViewer(areaHiddenResolved, { viewerRole: "gm" });

    // GM vê tudo + contagem de ocultos + sinal de adjudicação
    expect(gmHiddenResDto.status).toBe("partial");
    expect(gmHiddenResDto.gmAdjudicationRequired).toBe(true);
    expect(gmHiddenResDto.gmHiddenOutcomeCount).toBe(1);
    expect(gmHiddenResDto.objectOutcomes).toHaveLength(1);
    expect(gmHiddenResDto.events.length).toBeGreaterThanOrEqual(3);

    // Jogador NÃO recebe ID, nome, eventos, contagem nem sinal de adjudicação (`partial` / `gmAdjudicationRequired`)!
    expect(playerHiddenResDto.status).toBe("resolved");
    expect(playerHiddenResDto.gmAdjudicationRequired).toBe(false);
    expect(playerHiddenResDto.gmHiddenOutcomeCount).toBeUndefined();
    expect(playerHiddenResDto.objectOutcomes).toEqual([]);
    expect(playerHiddenResDto.events).toEqual([]);
    const playerHiddenResJson = JSON.stringify(playerHiddenResDto);
    expect(playerHiddenResJson).not.toContain(hiddenHeldPhylactery.objectId);
    expect(playerHiddenResJson).not.toContain(hiddenHeldPhylactery.name);
    expect(playerHiddenResJson).not.toContain(visibleWizard.name);
    expect(playerHiddenResJson).not.toContain("partial");
    expect(playerHiddenResJson).not.toContain("Adjudicação");

    // 4. ÁREA com objeto oculto sem metadado (`gm-adjudication` exclusiva no host):
    //    gasta slot normalmente (sem oráculo de slot) e jogador recebe `resolved` sem sinal de adjudicação!
    const areaHiddenMissingMeta = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "area-brittle-objects",
      execution: makeHostExecution(),
      perception: perceptionOnlyHolderNoItems,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      originPosition: { x: 6, y: 4 },
      objects: [hiddenHeldUnmodeled],
    });
    expect(areaHiddenMissingMeta.ok).toBe(true);
    if (!areaHiddenMissingMeta.ok || areaHiddenMissingMeta.status === "needs-rolls") {
      throw new Error("expected host gm-adjudication");
    }
    expect(areaHiddenMissingMeta.status).toBe("gm-adjudication");
    expect(areaHiddenMissingMeta.shouldSpendSlot).toBe(true);
    const playerMissingMetaDto = projectR2ResolutionForViewer(areaHiddenMissingMeta, playerPolicyNoObjects);
    expect(playerMissingMetaDto.status).toBe("resolved");
    expect(playerMissingMetaDto.gmAdjudicationRequired).toBe(false);
    expect(playerMissingMetaDto.objectOutcomes).toEqual([]);
    expect(playerMissingMetaDto.events).toEqual([]);
    expect(JSON.stringify(playerMissingMetaDto)).not.toContain(hiddenHeldUnmodeled.objectId);
    expect(JSON.stringify(playerMissingMetaDto)).not.toContain(hiddenHeldUnmodeled.name);

    // 5. ÁREA MISTA (1 item realmente percebido + 1 item oculto com adjudicação GM, ambos no mesmo portador visível!):
    const mixedAreaRes = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "area-brittle-objects",
      execution: makeHostExecution(),
      perception: perceptionHolderAndBeltVial,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      originPosition: { x: 6, y: 4 },
      objects: [visibleHeldVial, hiddenHeldPhylactery],
      rolls: {
        srChecks: [
          { rollSourceId: "sr-mix-vis", targetId: `${visibleWizard.id}:${visibleHeldVial.objectId}`, naturalRoll: 12 },
          { rollSourceId: "sr-mix-hid", targetId: `${visibleWizard.id}:${hiddenHeldPhylactery.objectId}`, naturalRoll: 12 },
        ],
        saves: [
          { rollSourceId: "will-mix-vis", targetId: `${visibleWizard.id}:${visibleHeldVial.objectId}`, saveType: "will", naturalRoll: 2 },
          { rollSourceId: "will-mix-hid", targetId: `${visibleWizard.id}:${hiddenHeldPhylactery.objectId}`, saveType: "will", naturalRoll: 2 },
        ],
      },
    });
    expect(mixedAreaRes.ok).toBe(true);
    if (!mixedAreaRes.ok || mixedAreaRes.status === "needs-rolls") {
      throw new Error("expected mixed area resolution");
    }
    // Host vê os dois itens e sabe que o oculto exige adjudicação parcial
    expect(mixedAreaRes.status).toBe("partial");
    expect(mixedAreaRes.gmAdjudicationRequired).toBe(true);

    const playerMixedDto = projectR2ResolutionForViewer(mixedAreaRes, {
      viewerRole: "player",
      viewerActorId: cleric13.id,
      viewerPerceivedCombatantIds: [cleric13.id, visibleWizard.id],
      viewerPerceivedObjectIds: [visibleHeldVial.objectId],
      hideDcFromPlayers: true,
    });
    const gmMixedDto = projectR2ResolutionForViewer(mixedAreaRes, { viewerRole: "gm" });

    // Jogador vê APENAS o frasco percebido estilhaçado (`resolved`, `gmAdjudicationRequired: false`), ZERO rastro do filactério oculto!
    expect(playerMixedDto.status).toBe("resolved");
    expect(playerMixedDto.gmAdjudicationRequired).toBe(false);
    expect(playerMixedDto.gmHiddenOutcomeCount).toBeUndefined();
    expect(playerMixedDto.objectOutcomes).toHaveLength(1);
    expect(playerMixedDto.objectOutcomes![0]!.objectId).toBe(visibleHeldVial.objectId);
    expect(playerMixedDto.objectOutcomes![0]!.verdict).toBe("shattered");
    const playerMixedJson = JSON.stringify(playerMixedDto);
    expect(playerMixedJson).not.toContain(hiddenHeldPhylactery.objectId);
    expect(playerMixedJson).not.toContain(hiddenHeldPhylactery.name);
    expect(playerMixedJson).not.toContain("CD 18");
    expect(playerMixedJson).not.toContain("Resistência 20");

    // GM vê ambos os objetos e `gmHiddenOutcomeCount: 1`
    expect(gmMixedDto.status).toBe("partial");
    expect(gmMixedDto.gmAdjudicationRequired).toBe(true);
    expect(gmMixedDto.gmHiddenOutcomeCount).toBe(1);
    expect(gmMixedDto.objectOutcomes).toHaveLength(2);
  });

  test("REGRESSÃO COMPARATIVA DE INDISTINGUIBILIDADE EM SHATTER ÁREA: mesmo conjurador/posição/percepção produz DTO de jogador bit-a-bit idêntico entre área vazia, objeto oculto sem metadado, modelo completo, fora da área e portador visível (inclusive custos)", () => {
    const cleric13 = makeSyntheticCleric13({ position: { x: 4, y: 4 } });
    const visibleHolder = makeTargetCombatant("vis-holder-cmp", "Mago Visível", { x: 6, y: 4 }, {
      saves: { fort: 3, ref: 4, will: 6 },
      spellResistance: 20,
    });
    const state = makeSyntheticState([cleric13, visibleHolder]);
    const originPos = { x: 6, y: 4 };
    const sharedExec = { actionId: "act-cmp-indist", stateRevision: "rev-cmp-1" };

    const perceptionNoItems = makeHostPerception(cleric13, [cleric13.id, visibleHolder.id], {
      perceivedObjectIds: [],
    });
    const playerPolicyNoItems = {
      viewerRole: "player" as const,
      viewerActorId: cleric13.id,
      viewerPerceivedCombatantIds: [cleric13.id, visibleHolder.id],
      viewerPerceivedObjectIds: [] as string[],
      hideDcFromPlayers: true,
    };

    const hiddenUnmodeledHeld = makeShatterObject({
      objectId: "cmp-hid-unmodeled",
      name: "Relíquia Oculta Sem Metadado",
      position: originPos,
      holderCombatantId: visibleHolder.id,
    });
    const hiddenModeledShatteredHeld = makeShatterObject({
      objectId: "cmp-hid-modeled",
      name: "Ampola Oculta Completa",
      position: originPos,
      material: "glass",
      weightLb: 1,
      isSolid: true,
      isMagical: false,
      holderCombatantId: visibleHolder.id,
      durabilityModeled: true,
    });
    const hiddenModeledPartialHeld = makeShatterObject({
      objectId: "cmp-hid-partial",
      name: "Cristal Oculto Durabilidade Não Modelada",
      position: originPos,
      material: "crystal",
      weightLb: 1,
      isSolid: true,
      isMagical: false,
      holderCombatantId: visibleHolder.id,
      durabilityModeled: false,
    });
    const hiddenOutsideArea = makeShatterObject({
      objectId: "cmp-hid-outside",
      name: "Vaso Oculto Fora do Raio",
      position: { x: 10, y: 4 }, // 20 pés da origem (6,4)
      material: "ceramic",
      weightLb: 1,
      isSolid: true,
      isMagical: false,
      durabilityModeled: true,
    });
    const perceivedBeltVial = makeShatterObject({
      objectId: "cmp-vis-belt-vial",
      name: "Frasco Visível no Cinto",
      position: originPos,
      material: "glass",
      weightLb: 1,
      isSolid: true,
      isMagical: false,
      holderCombatantId: visibleHolder.id,
      durabilityModeled: true,
    });

    // 1. Área vazia (`objects: []`)
    const resEmpty = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "area-brittle-objects",
      execution: sharedExec,
      perception: perceptionNoItems,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      originPosition: originPos,
      objects: [],
    });
    expect(resEmpty.ok).toBe(true);
    if (!resEmpty.ok || resEmpty.status === "needs-rolls") throw new Error("expected empty area host adjudication");
    expect(resEmpty.shouldSpendSlot).toBe(true);
    expect(resEmpty.shouldSpendAction).toBe(true);
    expect(resEmpty.gmAdjudicationRequired).toBe(true);
    const playerEmpty = projectR2ResolutionForViewer(resEmpty, playerPolicyNoItems);
    const gmEmpty = projectR2ResolutionForViewer(resEmpty, { viewerRole: "gm" });
    expect(gmEmpty.status).toBe("gm-adjudication");
    expect(gmEmpty.gmAdjudicationRequired).toBe(true);
    expect(gmEmpty.events).toHaveLength(1);

    // 2. Objeto oculto sem metadado segurado por portador visível
    const resHiddenUnmodeled = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "area-brittle-objects",
      execution: sharedExec,
      perception: perceptionNoItems,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      originPosition: originPos,
      objects: [hiddenUnmodeledHeld],
    });
    expect(resHiddenUnmodeled.ok).toBe(true);
    if (!resHiddenUnmodeled.ok || resHiddenUnmodeled.status === "needs-rolls") {
      throw new Error("expected hidden unmodeled host adjudication");
    }
    const playerHiddenUnmodeled = projectR2ResolutionForViewer(resHiddenUnmodeled, playerPolicyNoItems);
    const gmHiddenUnmodeled = projectR2ResolutionForViewer(resHiddenUnmodeled, { viewerRole: "gm" });
    expect(gmHiddenUnmodeled.status).toBe("gm-adjudication");
    expect(gmHiddenUnmodeled.gmAdjudicationRequired).toBe(true);
    expect(gmHiddenUnmodeled.gmHiddenOutcomeCount).toBe(1);

    // 3. Objeto oculto com modelo completo (host detecta `hasOnlyHiddenPendingRolls` e resolve ANTES de publicar!)
    const resHiddenPending = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "area-brittle-objects",
      execution: sharedExec,
      perception: perceptionNoItems,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      originPosition: originPos,
      objects: [hiddenModeledShatteredHeld],
    });
    expect(hasOnlyHiddenPendingRolls(resHiddenPending, playerPolicyNoItems)).toBe(true);
    expect(hasOnlyHiddenPendingRolls(resHiddenPending, { viewerRole: "gm" })).toBe(false);
    // Contrato interno: `pending-host` sinaliza ao orquestrador resolver antes de publicar ao jogador
    expect(projectR2ResolutionForViewer(resHiddenPending, playerPolicyNoItems).status).toBe("pending-host");

    const resHiddenModeled = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "area-brittle-objects",
      execution: sharedExec,
      perception: perceptionNoItems,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      originPosition: originPos,
      objects: [hiddenModeledShatteredHeld],
      rolls: {
        srChecks: [{ rollSourceId: "cmp-sr-1", targetId: `${visibleHolder.id}:${hiddenModeledShatteredHeld.objectId}`, naturalRoll: 12 }],
        saves: [{ rollSourceId: "cmp-will-1", targetId: `${visibleHolder.id}:${hiddenModeledShatteredHeld.objectId}`, saveType: "will", naturalRoll: 2 }],
      },
    });
    expect(resHiddenModeled.ok).toBe(true);
    if (!resHiddenModeled.ok || resHiddenModeled.status === "needs-rolls") throw new Error("expected resolved");
    const playerHiddenModeled = projectR2ResolutionForViewer(resHiddenModeled, playerPolicyNoItems);

    // 4. Objeto oculto com durabilidade não modelada (`partial` no host)
    const resHiddenPartial = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "area-brittle-objects",
      execution: sharedExec,
      perception: perceptionNoItems,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      originPosition: originPos,
      objects: [hiddenModeledPartialHeld],
      rolls: {
        srChecks: [{ rollSourceId: "cmp-sr-2", targetId: `${visibleHolder.id}:${hiddenModeledPartialHeld.objectId}`, naturalRoll: 12 }],
        saves: [{ rollSourceId: "cmp-will-2", targetId: `${visibleHolder.id}:${hiddenModeledPartialHeld.objectId}`, saveType: "will", naturalRoll: 2 }],
      },
    });
    expect(resHiddenPartial.ok).toBe(true);
    if (!resHiddenPartial.ok || resHiddenPartial.status === "needs-rolls") throw new Error("expected partial");
    const playerHiddenPartial = projectR2ResolutionForViewer(resHiddenPartial, playerPolicyNoItems);

    // 5. Objeto oculto fora da área (`> 5 pés`)
    const resHiddenOutside = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "area-brittle-objects",
      execution: sharedExec,
      perception: perceptionNoItems,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      originPosition: originPos,
      objects: [hiddenOutsideArea],
    });
    expect(resHiddenOutside.ok).toBe(true);
    if (!resHiddenOutside.ok || resHiddenOutside.status === "needs-rolls") throw new Error("expected resolved");
    const playerHiddenOutside = projectR2ResolutionForViewer(resHiddenOutside, playerPolicyNoItems);

    // PROVA CENTRAL DE INDISTINGUIBILIDADE: TODOS os 5 DTOs de jogador são BIT-A-BIT IDÊNTICOS!
    expect(playerEmpty).toEqual({
      visibility: "viewer-redacted",
      viewerRole: "player",
      ok: true,
      status: "resolved",
      spellId: "shatter",
      actionId: sharedExec.actionId,
      stateRevision: sharedExec.stateRevision,
      dcVisibility: "hidden",
      shouldSpendSlot: true,
      shouldSpendAction: true,
      gmAdjudicationRequired: false,
      objectOutcomes: [],
      events: [],
    });
    expect(playerHiddenUnmodeled).toEqual(playerEmpty);
    expect(playerHiddenModeled).toEqual(playerEmpty);
    expect(playerHiddenPartial).toEqual(playerEmpty);
    expect(playerHiddenOutside).toEqual(playerEmpty);

    // 6. Objeto REALMENTE percebido segurado pelo portador visível:
    //    DTO do jogador é BIT-A-BIT IDÊNTICO quer exista ou não um objeto oculto sem metadado junto!
    const perceptionWithBeltVial = makeHostPerception(cleric13, [cleric13.id, visibleHolder.id], {
      perceivedObjectIds: [perceivedBeltVial.objectId],
    });
    const playerPolicyWithBeltVial = {
      viewerRole: "player" as const,
      viewerActorId: cleric13.id,
      viewerPerceivedCombatantIds: [cleric13.id, visibleHolder.id],
      viewerPerceivedObjectIds: [perceivedBeltVial.objectId],
      hideDcFromPlayers: true,
    };

    const resOnlyPerceived = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "area-brittle-objects",
      execution: sharedExec,
      perception: perceptionWithBeltVial,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      originPosition: originPos,
      objects: [perceivedBeltVial],
      rolls: {
        srChecks: [{ rollSourceId: "cmp-sr-vis", targetId: `${visibleHolder.id}:${perceivedBeltVial.objectId}`, naturalRoll: 12 }],
        saves: [{ rollSourceId: "cmp-will-vis", targetId: `${visibleHolder.id}:${perceivedBeltVial.objectId}`, saveType: "will", naturalRoll: 2 }],
      },
    });
    const resPerceivedPlusHiddenUnmodeled = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "area-brittle-objects",
      execution: sharedExec,
      perception: perceptionWithBeltVial,
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      originPosition: originPos,
      objects: [perceivedBeltVial, hiddenUnmodeledHeld],
      rolls: {
        srChecks: [{ rollSourceId: "cmp-sr-vis", targetId: `${visibleHolder.id}:${perceivedBeltVial.objectId}`, naturalRoll: 12 }],
        saves: [{ rollSourceId: "cmp-will-vis", targetId: `${visibleHolder.id}:${perceivedBeltVial.objectId}`, saveType: "will", naturalRoll: 2 }],
      },
    });
    expect(resOnlyPerceived.ok).toBe(true);
    expect(resPerceivedPlusHiddenUnmodeled.ok).toBe(true);
    if (
      !resOnlyPerceived.ok ||
      resOnlyPerceived.status === "needs-rolls" ||
      !resPerceivedPlusHiddenUnmodeled.ok ||
      resPerceivedPlusHiddenUnmodeled.status === "needs-rolls"
    ) {
      throw new Error("expected resolved/partial");
    }

    const playerOnlyPerceived = projectR2ResolutionForViewer(resOnlyPerceived, playerPolicyWithBeltVial);
    const playerPerceivedPlusHidden = projectR2ResolutionForViewer(
      resPerceivedPlusHiddenUnmodeled,
      playerPolicyWithBeltVial,
    );
    const gmPerceivedPlusHidden = projectR2ResolutionForViewer(resPerceivedPlusHiddenUnmodeled, {
      viewerRole: "gm",
    });

    // Jogador vê exatamente o mesmo DTO (mesmo custo, status, outcomes e eventos) com ou sem o item oculto extra!
    expect(playerPerceivedPlusHidden).toEqual(playerOnlyPerceived);
    expect(playerOnlyPerceived.shouldSpendSlot).toBe(true);
    expect(playerOnlyPerceived.shouldSpendAction).toBe(true);
    expect(playerOnlyPerceived.status).toBe("resolved");
    expect(playerOnlyPerceived.gmAdjudicationRequired).toBe(false);
    expect(playerOnlyPerceived.objectOutcomes).toHaveLength(1);
    expect(playerOnlyPerceived.objectOutcomes![0]!.objectId).toBe(perceivedBeltVial.objectId);
    expect(playerOnlyPerceived.objectOutcomes![0]!.verdict).toBe("shattered");

    // GM vê ambos os objetos e a adjudicação do item oculto!
    expect(gmPerceivedPlusHidden.status).toBe("partial");
    expect(gmPerceivedPlusHidden.gmAdjudicationRequired).toBe(true);
    expect(gmPerceivedPlusHidden.gmHiddenOutcomeCount).toBe(1);
    expect(gmPerceivedPlusHidden.objectOutcomes).toHaveLength(2);
  });
});
