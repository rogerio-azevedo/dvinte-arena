import { describe, expect, test, vi } from "vitest";
import { getSpellShard } from "@/lib/data/compendium/shards";
import {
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
  isR2InflictMassSpellId,
  isR2SpellId,
  isShatterBrittleMaterial,
  resolveFlameStrikePlan,
  resolveInflictMassPlan,
  resolveShatterPlan,
  splitFlameStrikeDamage,
  validateR2CastOrigin,
} from "./index";
import {
  R2_OPEN_MAP,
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

    // Selo honesto: Shatter e Inflict Mass permanecem "reference" até integração e homologação.
    expect(R2_SPELL_SPECS.shatter.honestCatalogSupport).toBe("reference");
    for (const id of R2_INFLICT_MASS_IDS) {
      expect(R2_SPELL_SPECS[id].honestCatalogSupport).toBe("reference");
    }
    expect(R2_CATALOG_SPELL_DEFS.every((d) => d.support === "reference")).toBe(true);

    // Audita a discrepância conhecida no parser do shard para Moderate/Serious/Critical Mass.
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

    // Aliases locais funcionam sem editar canonical-id.ts
    expect(canonicalizeR2SpellId("despedacar")).toBe("shatter");
    expect(canonicalizeR2SpellId("mass-inflict-serious-wounds")).toBe("inflict-serious-wounds-mass");
    expect(canonicalizeR2SpellId("coluna-de-chamas")).toBe("flame-strike");
    expect(isR2SpellId("mass-inflict-critical-wounds")).toBe(true);
    expect(isR2InflictMassSpellId("inflict-serious-wounds-mass")).toBe(true);
    expect(isR2InflictMassSpellId("flame-strike")).toBe(false);
  });
});

describe("R2 Origem, NC, CD, Forma, Antimagia, AoO e Idempotência", () => {
  test("valida NC mínimo/máximo, níveis negativos, CD por lista (Clérigo 5 vs Druida 4) e Foco em Magia", () => {
    const cleric13 = makeSyntheticCleric13({
      feats: ["spell-focus"],
      spellFocusSchool: "evocation",
    });
    const druid8 = makeSyntheticDruid8();
    const state = makeSyntheticState([cleric13, druid8]);

    // Clérigo 13 com Flame Strike (5º círculo) + WIS 22 (+6) + Foco Evocação (+1) => CD 22
    const cFs = validateR2CastOrigin(state, cleric13, "flame-strike", {
      preparedEntryId: "prep:syn-c13:5:flame-strike:0",
    });
    expect(cFs.ok).toBe(true);
    if (cFs.ok) {
      expect(cFs.origin.effectiveCircle).toBe(5);
      expect(cFs.origin.effectiveCasterLevel).toBe(13);
      expect(cFs.origin.saveDc).toBe(22);
    }

    // Druida 8 com Flame Strike (4º círculo) + WIS 20 (+5) => CD 19 (NÃO 5º círculo!)
    const dFs = validateR2CastOrigin(state, druid8, "flame-strike", {
      preparedEntryId: "prep:syn-d8:4:flame-strike:0",
    });
    expect(dFs.ok).toBe(true);
    if (dFs.ok) {
      expect(dFs.origin.effectiveCircle).toBe(4);
      expect(dFs.origin.effectiveCasterLevel).toBe(8);
      expect(dFs.origin.saveDc).toBe(19);
    }

    // Níveis negativos reduzem NC efetivo (piso mínimo 1)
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

  test("rejeita origens ilegítimas (Druida 8 em Shatter/Inflict/5º+, Clérigo 13 em 8º+, WIS baixa, domínio indevido, preparo gasto)", () => {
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
      ],
    });
    const lowWisCleric = makeSyntheticCleric13({
      abilities: { str: 14, dex: 12, con: 14, int: 12, wis: 16, cha: 12 }, // WIS 16 < 17 p/ 7º círculo
    });
    const state = makeSyntheticState([druid8, cleric13, lowWisCleric]);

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

    // Clérigo 13: Flame Strike não pode ocupar 4º círculo clerical, nem 8º círculo desbloqueado, nem domínio em Inflict Serious Mass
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

    const r6 = validateR2CastOrigin(state, cleric13, "inflict-serious-wounds-mass", {
      preparedEntryId: "bad:c13:dom-serious",
    });
    expect(r6.ok).toBe(false);
    if (!r6.ok) expect(r6.code).toBe("INVALID_ORIGIN");

    // Preparo já gasto falha fechado
    const r7 = validateR2CastOrigin(state, cleric13, "inflict-serious-wounds-mass", {
      preparedEntryId: "prep:syn-c13:7:spent:inflict-serious",
    });
    expect(r7.ok).toBe(false);
    if (!r7.ok) expect(r7.code).toBe("PREPARED_ENTRY_UNAVAILABLE");

    // WIS 16 insuficiente para 7º círculo (exige 17)
    const r8 = validateR2CastOrigin(state, lowWisCleric, "inflict-serious-wounds-mass", {
      preparedEntryId: "prep:syn-c13:7:inflict-serious-wounds-mass:0",
    });
    expect(r8.ok).toBe(false);
    if (!r8.ok) expect(r8.code).toBe("ABILITY_TOO_LOW");

    // Anyspell arcano de Shatter (Mago 2 em D3) funciona com NC divino, CD SAB e dmmEligible=false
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

  test("conversão espontânea de Inflict Mass exige Clérigo que repreende mortos-vivos e espaço normal >= círculo", () => {
    const turnCleric = makeSyntheticCleric13();
    const rebukeCleric = makeSyntheticRebukeCleric(15);
    const state = makeSyntheticState([turnCleric, rebukeCleric]);

    // Clérigo de Pelor (Turn / NB) NUNCA pode converter espontaneamente em Inflict Mass
    const denyTurn = validateR2CastOrigin(state, turnCleric, "inflict-serious-wounds-mass", {
      castMode: "spontaneous-inflict-conversion",
      preparedEntryId: "prep:syn-c13:7:inflict-serious-wounds-mass:0",
    });
    expect(denyTurn.ok).toBe(false);
    if (!denyTurn.ok) expect(denyTurn.code).toBe("SPONTANEOUS_CONVERSION_FORBIDDEN");

    // Clérigo Repreensão não pode sacrificar espaço de domínio nem espaço de círculo inferior
    const denyDomain = validateR2CastOrigin(state, rebukeCleric, "inflict-serious-wounds-mass", {
      castMode: "spontaneous-inflict-conversion",
      preparedEntryId: "prep:rebuke:7:dom:non-convertible",
    });
    expect(denyDomain.ok).toBe(false);
    if (!denyDomain.ok) expect(denyDomain.code).toBe("SPONTANEOUS_CONVERSION_FORBIDDEN");

    const denyLowCircle = validateR2CastOrigin(state, rebukeCleric, "inflict-serious-wounds-mass", {
      castMode: "spontaneous-inflict-conversion",
      preparedEntryId: "prep:rebuke:5:normal:bless-placeholder",
    });
    expect(denyLowCircle.ok).toBe(false);
    if (!denyLowCircle.ok) expect(denyLowCircle.code).toBe("INVALID_ORIGIN");

    // Clérigo Repreensão PODE sacrificar espaço normal de 7º ou 8º círculo para Inflict Serious Mass (7º)
    const allowNormal = validateR2CastOrigin(state, rebukeCleric, "inflict-serious-wounds-mass", {
      castMode: "spontaneous-inflict-conversion",
      preparedEntryId: "prep:rebuke:7:normal:sacrifiable",
    });
    expect(allowNormal.ok).toBe(true);
    if (allowNormal.ok) {
      expect(allowNormal.origin.castMode).toBe("spontaneous-inflict-conversion");
      expect(allowNormal.origin.effectiveCircle).toBe(7);
      expect(allowNormal.origin.slotCircleSpent).toBe(7);
      expect(allowNormal.origin.sacrificedSpellId).toBe("spell-heal");
    }

    // Não permite conversão espontânea para Flame Strike ou Shatter
    const denyFlame = validateR2CastOrigin(state, rebukeCleric, "flame-strike", {
      castMode: "spontaneous-inflict-conversion",
      preparedEntryId: "prep:rebuke:7:normal:sacrifiable",
    });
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
      expect(resWithNatSpell.aooContract.defensiveConcentrationDc).toBe(19); // 15 + 4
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
  test("Caso 1 (área 5 pés): respeita materiais frágeis, 1 lb/NC, mágico, atendido RM/Vontade, sem inferência por nome e sem dano em criatura", () => {
    const randomSpy = vi.spyOn(Math, "random");
    const cleric3 = makeSyntheticCleric3({ position: { x: 4, y: 4 } }); // CL 3 => alcance 30 pés, limite área 3 lb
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
        weightLb: 4, // > 3 lb (CL 3)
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
        // material, weightLb e isMagical ausentes! NUNCA inferir pelo nome!
      }),
      makeShatterObject({
        objectId: "obj-far-vase",
        name: "Vaso Fora do Raio",
        position: { x: 9, y: 4 }, // 15 pés da origem (6,4)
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

    // Sem rolagens de RM do portador => needs-rolls e ZERO eventos emitidos!
    const step1 = resolveShatterPlan({
      state,
      actor: cleric3,
      mode: "area-brittle-objects",
      origin: { preparedEntryId: "prep:syn-c3:2:shatter:0" },
      originPosition: { x: 6, y: 4 },
      objects,
    });
    expect(step1.ok).toBe(true);
    if (step1.ok) {
      expect(step1.status).toBe("needs-rolls");
      expect(step1.events).toEqual([]);
      expect(step1.shouldSpendSlot).toBe(false);
      if (step1.status === "needs-rolls") {
        expect(step1.requiredRolls).toHaveLength(1);
        expect(step1.requiredRolls[0]!.kind).toBe("spell-resistance");
      }
    }

    // Fornecendo RM vencida (12 + 3 = 15 >= 15) + Vontade bem-sucedida (10 + 6 = 16 >= CD 15)
    const step2 = resolveShatterPlan({
      state,
      actor: cleric3,
      mode: "area-brittle-objects",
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
      // Mistura objetos resolvidos + objeto sem metadado => resolução parcial honesta!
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
      // Nenhum evento de dano em criatura emitido no modo área!
      expect(step2.events.some((e) => e.type === "damage")).toBe(false);
    }

    // Sem objetos modelados na cena => adjudicação GM limpa sem gasto indevido
    const noObjects = resolveShatterPlan({
      state,
      actor: cleric3,
      mode: "area-brittle-objects",
      origin: { preparedEntryId: "prep:syn-c3:2:shatter:0" },
      originPosition: { x: 6, y: 4 },
      objects: [],
    });
    expect(noObjects.ok).toBe(true);
    if (noObjects.ok && noObjects.status !== "needs-rolls") {
      expect(noObjects.status).toBe("gm-adjudication");
      expect(noObjects.shouldSpendSlot).toBe(false);
      expect(noObjects.events[0]!.manualAdjudication).toBe(true);
    }
    expect(randomSpy).not.toHaveBeenCalled();
    randomSpy.mockRestore();
  });

  test("Caso 2 (objeto sólido único): 10 lb/NC, qualquer composição não-mágica, RM/Vontade se atendido, durabilidade não modelada vira parcial GM", () => {
    const cleric13 = makeSyntheticCleric13(); // CL 13 => 130 lb limite, alcance 55 pés
    const guard = makeTargetCombatant("guard-1", "Guarda", { x: 7, y: 4 }, {
      saves: { fort: 6, ref: 3, will: 2 },
    });
    const state = makeSyntheticState([cleric13, guard]);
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
      durabilityModeled: false, // motor não quebra equipamento ainda!
    });

    const heavyAnvil = makeShatterObject({
      objectId: "obj-anvil",
      name: "Bigorna Gigante",
      position: { x: 7, y: 4 },
      material: "metal",
      weightLb: 150, // > 130 lb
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

    // Escudo atendido falha em Vontade (roll 2 + 2 = 4 < CD 18), mas durabilityModeled=false => resolução parcial + GM!
    const shieldRes = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "single-solid-object",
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

    // Bigorna > 130 lb => intocada
    const anvilRes = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "single-solid-object",
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetObjectId: "obj-anvil",
      objects: [heavyAnvil],
    });
    expect(anvilRes.ok).toBe(true);
    if (anvilRes.ok && anvilRes.status !== "needs-rolls") {
      expect(anvilRes.status).toBe("resolved");
      expect(anvilRes.objectOutcomes![0]!.verdict).toBe("unaffected-overweight");
    }

    // Espada mágica => imune
    const magicRes = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "single-solid-object",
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
    const cleric13 = makeSyntheticCleric13(); // CL 13 -> cap 10d6 (NÃO 13d6!), CD 10+2+6 = 18
    expect(computeShatterCrystallineDiceCount(13)).toBe(10);
    expect(computeShatterCrystallineDiceCount(3)).toBe(3);

    const crystalConstruct = makeTargetCombatant("crysmal-1", "Crysmal Sintético", { x: 8, y: 4 }, {
      construct: true,
      creatureType: "Construct",
      saves: { fort: 4, ref: 4, will: 4 },
      spellResistance: 20,
      damageResistances: { sonic: 5 },
      damageReduction: 10, // RD física deve ser ignorada por dano sônico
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
    const stateBefore = structuredClone(state);

    // 1. Sem metadado cristalino => GM adjudication (ZERO dano mesmo com nome "Elemental de Cristal"!)
    const noMeta = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "crystalline-creature",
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

    // 2. Explicitamente não-cristalina => falha fechada, slot não gasto
    const notCrys = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "crystalline-creature",
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetCreatureId: fakeNamedOrc.id,
      crystallineByCombatantId: { [fakeNamedOrc.id]: { isCrystalline: false } },
    });
    expect(notCrys.ok).toBe(false);
    if (!notCrys.ok) {
      expect(notCrys.code).toBe("TARGET_NOT_CRYSTALLINE");
      expect(notCrys.shouldSpendSlot).toBe(false);
    }

    // 3. Constructo cristalino com RM 20: passa RM (7+13=20), passa Fortitude (15+4=19 >= CD 18 -> metade), 10d6 = 35 -> metade 17 -> resist sônica 5 -> 12 dano!
    const resolved = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "crystalline-creature",
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetCreatureId: crystalConstruct.id,
      crystallineByCombatantId: { [crystalConstruct.id]: { isCrystalline: true } },
      rolls: {
        srChecks: [{ rollSourceId: "sr-crys-1", targetId: crystalConstruct.id, naturalRoll: 7 }],
        damageRoll: { rollSourceId: "dmg-crys-1", dieSides: 6, rolls: [4, 4, 4, 4, 4, 3, 3, 3, 3, 3] }, // 35
        saves: [{ rollSourceId: "fort-crys-1", targetId: crystalConstruct.id, saveType: "fort", naturalRoll: 15 }],
      },
    });
    expect(resolved.ok).toBe(true);
    if (resolved.ok && resolved.status === "resolved") {
      const out = resolved.crystallineOutcome!;
      expect(out.diceCount).toBe(10);
      expect(out.rawDamage).toBe(35);
      expect(out.postSaveDamage).toBe(17);
      expect(out.finalDamage).toBe(12); // 17 - 5 sonic resistance, ignorando RD 10
      expect(out.save!.passed).toBe(true);
      expect(out.sr!.resisted).toBe(false);
      expect(resolved.shouldSpendSlot).toBe(true);
      expect(resolved.events.filter((e) => e.type === "damage")).toHaveLength(1);
    }

    // 4. Imunidade à Magia contra Shatter (2º círculo, RM: Sim) => bloqueio imbatível, gasta slot (cast legítimo resistido)
    const immRes = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "crystalline-creature",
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

    // 5. Silêncio mágico zera dano sônico
    const silencedRes = resolveShatterPlan({
      state,
      actor: cleric13,
      mode: "crystalline-creature",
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

    // 6. Estado original intocado (pureza absoluta)
    expect(state).toEqual(stateBefore);
  });
});

describe("R2 Inflict Wounds, Mass — família 4 IDs (destaque Serious 7º)", () => {
  test("resolve grupo misto (vivo, morto-vivo ferido, morto-vivo cheio, construto, Death Ward, AMF) com um único roll autoritativo", () => {
    const randomSpy = vi.spyOn(Math, "random");
    const cleric13 = makeSyntheticCleric13({ position: { x: 4, y: 4 } }); // CL 13, CD Serious = 10+7+6 = 23, alcance 55 pés
    const livingFail = makeTargetCombatant("liv-fail", "Bandido Vivo", { x: 8, y: 4 }, {
      saves: { fort: 4, ref: 4, will: 3 },
      hp: 80,
      damageResistances: { fire: 30, cold: 30 }, // energia negativa ignora resistências elementais
      damageReduction: 15, // energia negativa ignora RD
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
      maxHp: 50, // falta 20 PV -> cura capada em 20 (sem sobrecura)
    });
    const construct = makeTargetCombatant("con-golem", "Golem de Ferro", { x: 9, y: 5 }, {
      construct: true,
      creatureType: "Construct",
      hp: 120,
    });
    const deathWarded = makeTargetCombatant("dw-paladin", "Guardião Protegido", { x: 8, y: 6 }, {
      deathAndNegativeEnergyImmune: true, // Soulfire / Proteção contra a Morte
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

    // Sem rolagens => needs-rolls com ZERO eventos!
    const pending = resolveInflictMassPlan({
      state,
      actor: cleric13,
      spellId: "inflict-serious-wounds-mass",
      targetIds,
      origin: { preparedEntryId: "prep:syn-c13:7:inflict-serious-wounds-mass:0" },
    });
    expect(pending.ok).toBe(true);
    if (pending.ok && pending.status === "needs-rolls") {
      expect(pending.events).toEqual([]);
      expect(pending.shouldSpendSlot).toBe(false);
      expect(pending.requiredRolls.some((r) => r.kind === "damage" && r.formula === "3d8+13")).toBe(true);
      expect(pending.requiredRolls.some((r) => r.kind === "spell-resistance" && r.targetId === livingPass.id)).toBe(true);
      expect(pending.requiredRolls.some((r) => r.kind === "save" && r.targetId === livingFail.id)).toBe(true);
      // Construto, Death Ward e AMF NÃO pedem rolagem de RM nem TR!
      expect(pending.requiredRolls.some((r) => "targetId" in r && r.targetId === construct.id)).toBe(false);
      expect(pending.requiredRolls.some((r) => "targetId" in r && r.targetId === deathWarded.id)).toBe(false);
      expect(pending.requiredRolls.some((r) => "targetId" in r && r.targetId === amfTarget.id)).toBe(false);
    }

    // Com rolagens autoritativas: 3d8 = [6, 7, 5] = 18 + 13 = 31 (ímpar!)
    const resolved = resolveInflictMassPlan({
      state,
      actor: cleric13,
      spellId: "inflict-serious-wounds-mass",
      targetIds,
      origin: { preparedEntryId: "prep:syn-c13:7:inflict-serious-wounds-mass:0" },
      rolls: {
        damageRoll: { rollSourceId: "inflict-dmg-1", dieSides: 8, rolls: [6, 7, 5] },
        srChecks: [{ rollSourceId: "sr-lp-1", targetId: livingPass.id, naturalRoll: 10 }], // 10 + 13 = 23 >= 22 (vence RM)
        saves: [
          { rollSourceId: "will-lf-1", targetId: livingFail.id, saveType: "will", naturalRoll: 5 }, // 5 + 3 = 8 < 23 (falha)
          { rollSourceId: "will-lp-1", targetId: livingPass.id, saveType: "will", naturalRoll: 12 }, // 12 + 12 = 24 >= 23 (passa -> metade 15)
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
      expect(byId.get(livingPass.id)!.finalDamage).toBe(15); // floor(31 / 2)
      expect(byId.get(undeadDamaged.id)!.verdict).toBe("healed-undead");
      expect(byId.get(undeadDamaged.id)!.finalHealing).toBe(31);
      expect(byId.get(undeadDamaged.id)!.effectiveHpRestored).toBe(20); // capado em maxHp 50
      expect(byId.get(construct.id)!.verdict).toBe("immune-construct");
      expect(byId.get(construct.id)!.finalDamage).toBe(0);
      expect(byId.get(deathWarded.id)!.verdict).toBe("immune-death-ward");
      expect(byId.get(amfTarget.id)!.verdict).toBe("suppressed-antimagic");

      // Exatamente 1 evento de dano por alvo vivo atingido e 1 evento de cura para o morto-vivo (sem duplicação/agregação)
      expect(resolved.events.filter((e) => e.type === "damage" && e.targetId === livingFail.id)).toHaveLength(1);
      expect(resolved.events.filter((e) => e.type === "damage" && e.targetId === livingPass.id)).toHaveLength(1);
      expect(resolved.events.filter((e) => e.type === "heal" && e.targetId === undeadDamaged.id)).toHaveLength(1);
    }

    expect(state).toEqual(snapshot);
    expect(randomSpy).not.toHaveBeenCalled();
    randomSpy.mockRestore();
  });

  test("caps de NC nos 4 IDs (+25/+30/+35/+40), dispersão P1B 30 pés (incl. 3D), duplicatas, anti-cura arbitrária e 20/1 natural", () => {
    const highCleric = makeSyntheticRebukeCleric(45); // CL 45 para testar todos os tetos!
    const living = makeTargetCombatant("v1", "Vampiro Aliado (Vivo!)", { x: 6, y: 4 }, {
      team: "party",
      undead: false,
      creatureType: "Humanoid", // Nome enganoso "Vampiro", mas é Humanoide vivo -> NUNCA cura!
      saves: { fort: 2, ref: 2, will: 30 }, // bônus altíssimo para testar 1 natural
    });
    const farSpreadTarget = makeTargetCombatant("v2", "Alvo Distante", { x: 13, y: 4 }); // 35 pés de v1 (x=6 -> x=13)
    const highAltTarget = makeTargetCombatant("v3", "Alvo em Voo Alto", { x: 11, y: 4 }, {
      // horizontal = 25 pés de v1, altitude 30 pés -> 3D distance = 5 * (6 + floor(5/2)) = 40 pés > 30!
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

    // 1. Dispersão > 30 pés (2D e 3D) rejeitada pelo reuso de P1B
    const spread2d = resolveInflictMassPlan({
      state,
      actor: highCleric,
      spellId: "inflict-light-wounds-mass",
      targetIds: [living.id, farSpreadTarget.id],
      origin: { preparedEntryId: "prep:rebuke:5:dom:inflict-light-mass", domainId: "domain:destruction" },
    });
    expect(spread2d.ok).toBe(false);
    if (!spread2d.ok) expect(spread2d.code).toBe("SPREAD_EXCEEDED");

    const spread3d = resolveInflictMassPlan({
      state,
      actor: highCleric,
      spellId: "inflict-light-wounds-mass",
      targetIds: [living.id, highAltTarget.id],
      origin: { preparedEntryId: "prep:rebuke:5:dom:inflict-light-mass", domainId: "domain:destruction" },
    });
    expect(spread3d.ok).toBe(false);
    if (!spread3d.ok) expect(spread3d.code).toBe("SPREAD_EXCEEDED");

    // 2. Duplicata e classificação ambígua rejeitadas
    const dupRes = resolveInflictMassPlan({
      state,
      actor: highCleric,
      spellId: "inflict-light-wounds-mass",
      targetIds: [living.id, living.id],
      origin: { preparedEntryId: "prep:rebuke:5:dom:inflict-light-mass", domainId: "domain:destruction" },
    });
    expect(dupRes.ok).toBe(false);
    if (!dupRes.ok) expect(dupRes.code).toBe("DUPLICATE_TARGET");

    const ambRes = resolveInflictMassPlan({
      state,
      actor: highCleric,
      spellId: "inflict-light-wounds-mass",
      targetIds: [ambiguous.id],
      origin: { preparedEntryId: "prep:rebuke:5:dom:inflict-light-mass", domainId: "domain:destruction" },
    });
    expect(ambRes.ok).toBe(false);
    if (!ambRes.ok) expect(ambRes.code).toBe("AMBIGUOUS_CREATURE_CLASSIFICATION");

    // 3. Testa os 4 caps (+25, +30, +35, +40) + anti-cura arbitrária (aliado vivo sofre dano!) + 1 natural falha automática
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
        origin: { preparedEntryId: "prep:rebuke:5:dom:inflict-light-mass", domainId: "domain:destruction" },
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
        origin: c.origin,
        rolls: {
          damageRoll: { rollSourceId: `roll-${c.id}`, dieSides: 8, rolls: c.rolls },
          saves: [{ rollSourceId: `save-${c.id}`, targetId: living.id, saveType: "will", naturalRoll: 1 }], // 1 natural = falha auto!
        },
      });
      expect(res.ok).toBe(true);
      if (res.ok && res.status === "resolved") {
        expect(res.sharedRoll.clBonus).toBe(c.expectedCap);
        const diceSum = c.rolls.reduce((a, b) => a + b, 0);
        expect(res.outcomes[0]!.verdict).toBe("damaged-living"); // NUNCA cura aliado vivo!
        expect(res.outcomes[0]!.finalHealing).toBe(0);
        expect(res.outcomes[0]!.save!.passed).toBe(false);
        expect(res.outcomes[0]!.save!.natural).toBe(1);
        expect(res.outcomes[0]!.finalDamage).toBe(diceSum + c.expectedCap);
      }
    }
  });
});

describe("R2 Flame Strike (Coluna de Chamas) — divisão fogo/divino, cilindro 3D e Evasão", () => {
  test("splitFlameStrikeDamage conserva total exato em ímpares e pares sem duplicação de RNG", () => {
    for (const total of [0, 1, 2, 17, 34, 35, 47, 90]) {
      const split = splitFlameStrikeDamage(total);
      expect(split.fireDamage + split.divineDamage).toBe(total);
      expect(split.divineDamage).toBe(Math.floor(total / 2));
    }
    expect(computeFlameStrikeDiceCount(8)).toBe(8);
    expect(computeFlameStrikeDiceCount(13)).toBe(13);
    expect(computeFlameStrikeDiceCount(20)).toBe(15); // cap 15d6
  });

  test("resistência/imunidade/Proteção/vulnerabilidade a fogo aplicam-se SOMENTE à metade fogo; metade divina 100% intacta", () => {
    const split35 = splitFlameStrikeDamage(35); // fire 18, divine 17

    // 1. Imunidade a fogo -> 0 fogo + 17 divino = 17
    const fireImmune = makeTargetCombatant("t-imm", "Demônio de Fogo", { x: 8, y: 4 }, {
      damageImmunities: ["fire"],
    });
    const bImm = evaluateFlameStrikeEnergyBreakdown(fireImmune, split35);
    expect(bImm.fireFinal).toBe(0);
    expect(bImm.divineFinal).toBe(17);
    expect(bImm.totalFinal).toBe(17);
    expect(bImm.suppressesFireRegeneration).toBe(false);

    // 2. Resistência a fogo 10 inata + Resistir a Energia 20 (prevalece 20, nunca soma 30!) -> fire 0, divine 17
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

    // 3. Proteção contra Energia (fogo: 12) + Resistência a fogo 10 -> Proteção absorve 12 primeiro (descarrega!), restam 6 fogo, Resistência absorve 6 -> 0 fogo + 17 divino!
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

    // 4. Vulnerabilidade a fogo (+50%) aplica-se SOMENTE à metade fogo (18 + 9 = 27), NUNCA ao divino (17)!
    const fireVuln = makeTargetCombatant("t-vuln", "Criatura de Gelo", { x: 8, y: 4 }, {
      damageVulnerabilities: ["fire"],
    });
    const bVuln = evaluateFlameStrikeEnergyBreakdown(fireVuln, split35);
    expect(bVuln.fireFinal).toBe(27);
    expect(bVuln.divineFinal).toBe(17);
    expect(bVuln.totalFinal).toBe(44);
    expect(bVuln.suppressesFireRegeneration).toBe(true);
  });

  test("resolução completa com 1 roll autoritativo, Evasão/Evasão Aprimorada, armadura pesada, RM (sem nat 20 auto), Imunidade à Magia, aliados e cilindro 3D com teto", () => {
    const randomSpy = vi.spyOn(Math, "random");
    const druid8 = makeSyntheticDruid8({ position: { x: 2, y: 4 } }); // CL 8 => 8d6, CD 19, alcance Médio 180 pés
    const origin = { x: 10, y: 4 }; // 40 pés de distância

    // Alvos no cilindro (raio 10 pés, altura 40 pés, teto opcional)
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
      armorCategory: "heavy", // PHB 3.5: Evasão NÃO funciona em armadura pesada!
    });
    const impEvasionMonk = makeTargetCombatant("e-impev", "Monge Evasão Aprimorada", { x: 9, y: 4 }, {
      saves: { fort: 6, ref: 2, will: 6 },
      improvedEvasion: true,
      armorCategory: "none",
    });
    const highSrFiend = makeTargetCombatant("e-sr", "Demônio RM 35", { x: 10, y: 3 }, {
      spellResistance: 35, // mesmo com 20 natural: 20 + 8 = 28 < 35 -> RESISTE (SRD 3.5: sem auto-sucesso em RM!)
    });
    const spellImmuneEnemy = makeTargetCombatant("e-si", "Clérigo Imune a Coluna", { x: 11, y: 5 }, {
      activeEffects: [
        {
          id: "eff-si-fs",
          effectSpecId: "spell:spell-immunity",
          appliedRound: 1,
          conditions: [],
          spellImmunitySpellIds: ["flame-strike"], // Druida 4 <= 4º círculo -> elegível!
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
        elevationFeet: 35, // ocupa [35, 40] -> DENTRO do cilindro [0, 40]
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
        elevationFeet: 45, // ocupa [45, 50] -> ACIMA do cilindro [0, 40]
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

    // 1. Não permite selecionar alvo não-percebido diretamente como `focusTargetId`
    const denyUnperceivedFocus = resolveFlameStrikePlan({
      state,
      actor: druid8,
      focusTargetId: unseenEnemy.id,
      origin: { preparedEntryId: "prep:syn-d8:4:flame-strike:0" },
      perceivedTargetIds: perceivedIds,
    });
    expect(denyUnperceivedFocus.ok).toBe(false);
    if (!denyUnperceivedFocus.ok) expect(denyUnperceivedFocus.code).toBe("TARGET_NOT_PERCEIVED");

    // 2. Teto baixo (20 pés) corta o cilindro e poupa quem voa a 35 pés
    const indoorMap = { ...R2_OPEN_MAP, ceilingFeet: 20 };
    const indoorCheck = collectFlameStrikeCylinderTargets({
      state: makeSyntheticState(allUnits, indoorMap),
      actor: druid8,
      originPosition: origin,
      rangeFeet: 180,
      perceivedTargetIds: perceivedIds,
    });
    expect(indoorCheck.ok).toBe(true);
    if (indoorCheck.ok) {
      expect(indoorCheck.cylinder.clippedByCeiling).toBe(true);
      expect(indoorCheck.cylinder.effectiveTopElevationFeet).toBe(20);
      expect(indoorCheck.targets.some((t) => t.combatant.id === flyingInside.id)).toBe(false);
    }

    // 3. Resolução completa em céu aberto com 1 ÚNICO roll autoritativo 8d6 = 35
    const resolved = resolveFlameStrikePlan({
      state,
      actor: druid8,
      originPosition: origin,
      origin: { preparedEntryId: "prep:syn-d8:4:flame-strike:0" },
      perceivedTargetIds: perceivedIds,
      rolls: {
        damageRoll: { rollSourceId: "fs-dmg-8d6", dieSides: 6, rolls: [5, 5, 5, 5, 4, 4, 4, 3] }, // 35
        srChecks: [{ rollSourceId: "sr-fiend-nat20", targetId: highSrFiend.id, naturalRoll: 20 }], // 20 + 8 = 28 < 35 -> resiste!
        saves: [
          { rollSourceId: "ref-res", targetId: fireResistEnemy.id, saveType: "ref", naturalRoll: 4 }, // 6 < 19 falha -> 35 (18 fogo - 10 = 8, + 17 divino = 25)
          { rollSourceId: "ref-ev", targetId: evasionRogue.id, saveType: "ref", naturalRoll: 10 }, // 20 >= 19 passa + Evasão -> 0
          { rollSourceId: "ref-hev", targetId: heavyArmorEvasion.id, saveType: "ref", naturalRoll: 10 }, // 20 >= 19 passa, armadura pesada SEM Evasão -> 17 (9 fogo + 8 divino)
          { rollSourceId: "ref-impev", targetId: impEvasionMonk.id, saveType: "ref", naturalRoll: 2 }, // 4 < 19 falha + Evasão Aprimorada -> metade 17 (9 fogo + 8 divino)
          { rollSourceId: "ref-ally", targetId: allyInArea.id, saveType: "ref", naturalRoll: 5 }, // 9 < 19 falha -> 35 (fogo amigo!)
          { rollSourceId: "ref-stealth", targetId: unseenEnemy.id, saveType: "ref", naturalRoll: 20 }, // 20 natural -> passa -> 17
          { rollSourceId: "ref-fly", targetId: flyingInside.id, saveType: "ref", naturalRoll: 3 }, // falha -> 35
        ],
      },
    });
    expect(resolved.ok).toBe(true);
    if (resolved.ok && resolved.status === "resolved") {
      expect(resolved.rangeFeet).toBe(180);
      expect(resolved.sharedRoll.diceCount).toBe(8);
      expect(resolved.sharedRoll.rawTotal).toBe(35);

      const byId = new Map(resolved.outcomes.map((o) => [o.targetId, o]));
      // Águia a 45 pés está fora do cilindro de 40 pés!
      expect(byId.has(flyingAbove.id)).toBe(false);
      // Gárgula a 35 pés foi atingida!
      expect(byId.get(flyingInside.id)!.finalDamage).toBe(35);
      // Inimigo com resistência fogo 10: 18 - 10 = 8 fogo + 17 divino = 25
      expect(byId.get(fireResistEnemy.id)!.energyBreakdown.fireFinal).toBe(8);
      expect(byId.get(fireResistEnemy.id)!.energyBreakdown.divineFinal).toBe(17);
      expect(byId.get(fireResistEnemy.id)!.finalDamage).toBe(25);
      // Ladino com Evasão (armadura leve): 0 dano
      expect(byId.get(evasionRogue.id)!.verdict).toBe("evaded");
      expect(byId.get(evasionRogue.id)!.finalDamage).toBe(0);
      // Guerreiro armadura pesada: Evasão desabilitada -> 17 (9 fogo + 8 divino)
      expect(byId.get(heavyArmorEvasion.id)!.evasionApplied).toBeUndefined();
      expect(byId.get(heavyArmorEvasion.id)!.finalDamage).toBe(17);
      // Monge Evasão Aprimorada falha -> metade 17
      expect(byId.get(impEvasionMonk.id)!.evasionApplied).toBe("improved-evasion");
      expect(byId.get(impEvasionMonk.id)!.finalDamage).toBe(17);
      // Demônio RM 35: 20 natural + 8 = 28 < 35 -> RESISTIU!
      expect(byId.get(highSrFiend.id)!.verdict).toBe("resisted-sr");
      expect(byId.get(highSrFiend.id)!.finalDamage).toBe(0);
      // Clérigo com Spell Immunity contra Flame Strike -> RESISTIU!
      expect(byId.get(spellImmuneEnemy.id)!.verdict).toBe("resisted-sr");
      expect(byId.get(spellImmuneEnemy.id)!.sr!.immuneBySpellImmunity).toBe(true);
      // Aliado dentro do cilindro sofre fogo amigo com flag explícita
      expect(byId.get(allyInArea.id)!.isAlly).toBe(true);
      expect(byId.get(allyInArea.id)!.finalDamage).toBe(35);
      // Assassino furtivo na área ainda é atingido (20 natural -> 17) e carrega perceivedByCaster: false
      expect(byId.get(unseenEnemy.id)!.perceivedByCaster).toBe(false);
      expect(byId.get(unseenEnemy.id)!.finalDamage).toBe(17);
      expect(byId.get(unseenEnemy.id)!.save!.natural).toBe(20);

      // Exatamente 1 evento de dano por alvo que sofreu/evadiu, usando o mesmo rollSourceId
      const dmgEvents = resolved.events.filter((e) => e.type === "damage");
      expect(dmgEvents).toHaveLength(7);
      expect(dmgEvents.every((e) => e.rollSourceId === "fs-dmg-8d6")).toBe(true);
    }

    expect(state).toEqual(snapshot);
    expect(randomSpy).not.toHaveBeenCalled();
    randomSpy.mockRestore();
  });
});

describe("R2 Contratos de Segurança — Retry/Idempotência e Validação Estrita de Rolagens", () => {
  test("bloqueia retry duplicado (actionId já processado) e rejeita payloads de rolagem inválidos sem emitir eventos", () => {
    const cleric13 = makeSyntheticCleric13();
    const target = makeTargetCombatant("t-1", "Alvo", { x: 7, y: 4 });
    const state = makeSyntheticState([cleric13, target]);

    const dup = resolveFlameStrikePlan({
      state,
      actor: cleric13,
      originPosition: { x: 7, y: 4 },
      origin: { preparedEntryId: "prep:syn-c13:5:flame-strike:0" },
      actionId: "act-r2-001",
      processedActionIds: new Set(["act-r2-001"]),
    });
    expect(dup.ok).toBe(false);
    if (!dup.ok) {
      expect(dup.code).toBe("DUPLICATE_ACTION");
      expect(dup.shouldSpendSlot).toBe(false);
      expect(dup.events).toEqual([]);
    }

    // Roll com quantidade errada de dados (8 em vez de 13 no NC 13) -> INVALID_ROLL_PAYLOAD
    const badDiceCount = resolveFlameStrikePlan({
      state,
      actor: cleric13,
      originPosition: { x: 7, y: 4 },
      origin: { preparedEntryId: "prep:syn-c13:5:flame-strike:0" },
      rolls: {
        damageRoll: { rollSourceId: "bad-1", dieSides: 6, rolls: [3, 3, 3, 3, 3, 3, 3, 3] },
        saves: [{ rollSourceId: "s-1", targetId: target.id, saveType: "ref", naturalRoll: 5 }],
      },
    });
    expect(badDiceCount.ok).toBe(false);
    if (!badDiceCount.ok) {
      expect(badDiceCount.code).toBe("INVALID_ROLL_PAYLOAD");
      expect(badDiceCount.events).toEqual([]);
    }

    // Roll sem rollSourceId ou d20 fora de 1..20 -> INVALID_ROLL_PAYLOAD
    const badD20 = resolveInflictMassPlan({
      state,
      actor: cleric13,
      spellId: "inflict-serious-wounds-mass",
      targetIds: [target.id],
      origin: { preparedEntryId: "prep:syn-c13:7:inflict-serious-wounds-mass:0" },
      rolls: {
        damageRoll: { rollSourceId: "ok-1", dieSides: 8, rolls: [4, 5, 6] },
        saves: [{ rollSourceId: "bad-d20", targetId: target.id, saveType: "will", naturalRoll: 21 }],
      },
    });
    expect(badD20.ok).toBe(false);
    if (!badD20.ok) {
      expect(badD20.code).toBe("INVALID_ROLL_PAYLOAD");
      expect(badD20.events).toEqual([]);
    }
  });

  test("geometria por contexto (parede bloqueia LoE, limite de alcance Curto/Médio), RM 1 natural vence se total >= RM, Evasão bloqueada quando indefeso e morto-vivo involuntário", () => {
    const cleric13 = makeSyntheticCleric13({
      position: { x: 2, y: 2 },
      feats: ["spell-penetration", "greater-spell-penetration"], // +4 penetração -> CL 13 + 4 = +17
    });
    const walledMap = {
      width: 60,
      height: 60,
      walls: ["4,2", "4,1", "4,3"],
    };
    const behindWall = makeTargetCombatant("behind-wall", "Atrás da Parede", { x: 6, y: 2 });
    const outOfCloseRange = makeTargetCombatant("too-far", "Muito Longe", { x: 14, y: 2 }); // 60 pés > 55 pés Curto
    const lowSrTarget = makeTargetCombatant("low-sr", "Alvo RM 18", { x: 6, y: 6 }, {
      spellResistance: 18, // 1 natural + 13 + 4 = 18 >= 18 -> VENCE RM mesmo com 1 natural (SRD 3.5)!
      evasion: true,
      armorCategory: "light",
      conditions: ["paralyzed", "helpless"], // indefeso -> Evasão DESABILITADA!
      saves: { fort: 4, ref: 15, will: 4 },
    });
    const unwillingUndead = makeTargetCombatant("unw-undead", "Lich Involuntário", { x: 7, y: 6 }, {
      undead: true,
      creatureType: "Undead",
      hp: 40,
      maxHp: 80,
      saves: { fort: 4, ref: 4, will: 15 },
    });

    // Parede bloqueia LoE em Shatter e Inflict Mass
    const wallState = makeSyntheticState([cleric13, behindWall], walledMap);
    const shatterWall = resolveShatterPlan({
      state: wallState,
      actor: cleric13,
      mode: "crystalline-creature",
      origin: { preparedEntryId: "prep:syn-c13:2:shatter:0" },
      targetCreatureId: behindWall.id,
      crystallineByCombatantId: { [behindWall.id]: { isCrystalline: true } },
    });
    expect(shatterWall.ok).toBe(false);
    if (!shatterWall.ok) expect(["NO_LINE_OF_SIGHT", "NO_LINE_OF_EFFECT"]).toContain(shatterWall.code);

    const openState = makeSyntheticState([cleric13, outOfCloseRange, lowSrTarget, unwillingUndead]);

    // Alcance Curto no NC 13 é 55 pés; alvo a 60 pés falha fechado
    const farRes = resolveInflictMassPlan({
      state: openState,
      actor: cleric13,
      spellId: "inflict-serious-wounds-mass",
      targetIds: [outOfCloseRange.id],
      origin: { preparedEntryId: "prep:syn-c13:7:inflict-serious-wounds-mass:0" },
    });
    expect(farRes.ok).toBe(false);
    if (!farRes.ok) expect(farRes.code).toBe("OUT_OF_RANGE");

    // Flame Strike: 1 natural no teste de RM com +17 vence RM 18; alvo indefeso passa em Reflexos mas NÃO usa Evasão (sofre metade)!
    const fsRes = resolveFlameStrikePlan({
      state: openState,
      actor: cleric13,
      originPosition: { x: 6, y: 6 },
      origin: { preparedEntryId: "prep:syn-c13:5:flame-strike:0" },
      rolls: {
        damageRoll: {
          rollSourceId: "fs-13d6",
          dieSides: 6,
          rolls: [4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 2, 2, 2], // 46
        },
        srChecks: [{ rollSourceId: "sr-nat1-pass", targetId: lowSrTarget.id, naturalRoll: 1 }], // 1 + 17 = 18 >= 18!
        saves: [
          { rollSourceId: "ref-helpless", targetId: lowSrTarget.id, saveType: "ref", naturalRoll: 12 }, // 12 + 15 = 27 >= 21 passa, mas indefeso -> metade 23!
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
      expect(hel.finalDamage).toBe(23); // floor(46 / 2), não 0!
    }

    // Inflict Serious Mass em morto-vivo involuntário que passa em Vontade -> recusa cura (0 PV)
    const unwRes = resolveInflictMassPlan({
      state: openState,
      actor: cleric13,
      spellId: "inflict-serious-wounds-mass",
      targetIds: [unwillingUndead.id],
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

    // Shatter objeto não-sólido e objeto não-atendido modelado (quebra autorizada)
    const shatterSolid = resolveShatterPlan({
      state: openState,
      actor: cleric13,
      mode: "single-solid-object",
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
});
