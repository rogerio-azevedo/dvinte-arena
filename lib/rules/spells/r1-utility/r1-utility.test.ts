import { describe, expect, it } from "vitest";
import { getSpellShard } from "@/lib/data/compendium/shards";
import {
  getHonestCatalogSupportForSpell,
  isSpellRuntimeExecutable,
} from "@/lib/rules/spells/runtime-contract";
import {
  PURIFY_FOOD_INVARIANTS,
  R1_ALL_SPELL_IDS,
  R1_INTEGRATION_STATUS,
  R1_PRIMARY_SPELL_IDS,
  R1_SRD_SNAPSHOT_PIN,
  R1_UTILITY_SPELLS,
  READ_MAGIC_INVARIANTS,
  advanceDetectMagicScan,
  buildR1IdempotencyKey,
  cancelDetectMagicScan,
  cancelPurifyFoodAndDrink,
  cancelReadMagicAction,
  classifyDetectMagicAuraSource,
  classifyMagicItemAuraStrength,
  classifySpellAuraStrength,
  computeCreateWaterMaxGallons,
  computePurifyMaxVolumeCubicFeet,
  computeR1SpellMaxDurationSeconds,
  computeR1SpellRangeFeet,
  computeReadMagicGlyphOrSymbolDc,
  computeReadMagicRequiredMinutes,
  createAuthoritativeRollOutcome,
  createHostConfirmedCastOrigin,
  createR1PureUtilityAdapter,
  createServerAuthorizedDetectMagicSlice,
  createServerAuthorizedInscription,
  createServerAuthorizedPoisonTarget,
  cubicFeetToGallons,
  dispatchR1UtilityProposal,
  evaluateDivinationBarriers,
  evaluateReadMagicInscription,
  gallonsToCubicFeet,
  gallonsToWaterWeightLbs,
  getR1SpellSpec,
  resolveCreateWater,
  resolveDetectPoison,
  resolvePurifyFoodAndDrink,
  startDetectMagicScan,
  startReadMagicEffect,
  validateAuthoritativeRollOutcome,
  validateR1CastEligibility,
  type DetectMagicAuthorizedCandidate,
  type R1AuthoritativeRollOutcome,
  type R1AuthoritativeSlotDebitLedger,
  type R1HostConfirmedCastOrigin,
  type R1RollRequest,
} from "./index";
import {
  makeAuthoritativeClock,
  makeStubAuthoritativeRollOutcome,
  makeStubSlotDebitLedger,
  makeSyntheticCleric13Caster,
  makeSyntheticDruid8Caster,
  makeSyntheticPaladin6Caster,
} from "./fixtures";

describe("R1 Utility Spells — SRD 3.5 snapshot & honest governance", () => {
  it("concorda campo a campo com o snapshot SRD 3.5 fixado e mantém selo honesto reference sem promover runtime", () => {
    const shard = getSpellShard();
    const byId = new Map(shard.map((entry) => [entry.id, entry]));

    for (const id of R1_ALL_SPELL_IDS) {
      const spec = R1_UTILITY_SPELLS[id];
      const srd = byId.get(id);
      expect(srd, `snapshot SRD deve conter ${id}`).toBeDefined();
      expect(spec.support).toBe("reference");
      expect(spec.catalogPromoted).toBe(false);
      expect(spec.source.pinnedCommit).toBe(R1_SRD_SNAPSHOT_PIN.pinnedCommit);
      expect(spec.source.upstreamFile).toBe(srd!.source.file);
      expect(spec.source.anchor).toBe(srd!.source.anchor);
      expect(spec.school).toBe(srd!.school);
      expect(spec.levelsByList).toEqual(srd!.levelsByList);
      expect(spec.components.verbal).toBe(srd!.components.verbal);
      expect(spec.components.somatic).toBe(srd!.components.somatic);
      expect(spec.components.material).toBe(srd!.components.material);
      expect(spec.components.focus).toBe(srd!.components.focus);
      expect(spec.components.divineFocus).toBe(srd!.components.divineFocus);
      expect(spec.components.xpCost).toBe(srd!.components.xpCost);

      // Contrato existente permanece intacto e não promovido
      expect(isSpellRuntimeExecutable(id)).toBe(false);
      expect(getHonestCatalogSupportForSpell(id)).toBe("reference");
    }

    expect(R1_PRIMARY_SPELL_IDS).toEqual([
      "detect-magic",
      "read-magic",
      "purify-food-and-drink",
    ]);
    expect(R1_INTEGRATION_STATUS.runtimeRegistered).toBe(false);
    expect(R1_INTEGRATION_STATUS.catalogPromoted).toBe(false);
    expect(R1_INTEGRATION_STATUS.requiresAuthoritativeRng).toBe(true);
    expect(R1_INTEGRATION_STATUS.requiresServerSealedProjection).toBe(true);
    expect(R1_INTEGRATION_STATUS.requiresServerSealedRollOutcomes).toBe(true);
    expect(R1_INTEGRATION_STATUS.requiresServerSealedSlotLedgerForContinuation).toBe(true);
    expect(R1_INTEGRATION_STATUS.persistsStateDirectly).toBe(false);
  });

  it("resolve aliases canônicos e escala alcance/duração para Clérigo NC 13 e Druida NC 8", () => {
    expect(getR1SpellSpec("detectar magia")?.id).toBe("detect-magic");
    expect(getR1SpellSpec("ler magias")?.id).toBe("read-magic");
    expect(getR1SpellSpec("purify food and drink")?.id).toBe("purify-food-and-drink");

    expect(computeR1SpellRangeFeet("detect-magic", 13)).toBe(60);
    expect(computeR1SpellRangeFeet("detect-magic", 8)).toBe(60);
    expect(computeR1SpellMaxDurationSeconds("detect-magic", 13)).toBe(780);
    expect(computeR1SpellMaxDurationSeconds("detect-magic", 8)).toBe(480);

    expect(computeR1SpellRangeFeet("read-magic", 13)).toBe(0);
    expect(computeR1SpellMaxDurationSeconds("read-magic", 13)).toBe(7800);
    expect(computeR1SpellMaxDurationSeconds("read-magic", 8)).toBe(4800);

    expect(computeR1SpellRangeFeet("purify-food-and-drink", 13)).toBe(10);
    expect(computeR1SpellRangeFeet("purify-food-and-drink", 8)).toBe(10);
    expect(computeR1SpellMaxDurationSeconds("purify-food-and-drink", 13)).toBe(0);
    expect(computePurifyMaxVolumeCubicFeet(13)).toBe(13);
    expect(computePurifyMaxVolumeCubicFeet(8)).toBe(8);

    expect(computeR1SpellRangeFeet("detect-poison", 13)).toBe(55);
    expect(computeR1SpellRangeFeet("detect-poison", 8)).toBe(45);
    expect(computeR1SpellRangeFeet("create-water", 13)).toBe(55);
    expect(computeR1SpellRangeFeet("create-water", 8)).toBe(45);
    expect(computeCreateWaterMaxGallons(13)).toBe(26);
    expect(computeCreateWaterMaxGallons(8)).toBe(16);
  });
});

describe("Regressões críticas — Natural 20/1 (save-only), elegibilidade estrita e chaves injetivas", () => {
  it("aplica 20 natural = sucesso automático e 1 natural = falha automática SOMENTE em saving throws, nunca em perícia/SAB/RM", () => {
    const makeReq = (kind: R1RollRequest["kind"], dc: number, bonus: number): R1RollRequest => ({
      requestId: `req-${kind}-${dc}-${bonus}`,
      castId: "cast-nat-test",
      spellId: "purify-food-and-drink",
      preparedOccurrenceId: "prep:1",
      kind,
      saveType: kind === "save" ? "will" : undefined,
      skillId: kind === "skill" ? "spellcraft" : undefined,
      ability: kind === "ability" ? "wis" : undefined,
      actorId: "actor-1",
      actorName: "Ator Sintético",
      dc,
      dcVisibility: "gm-only",
      bonus,
      modifiers: [],
      purposePt: "Teste SRD 3.5",
      targetRefId: "target-1",
      expectedContextVersion: 1,
      hostRevision: 1,
      requiresAuthoritativeRng: true,
    });

    // SAVING THROW: CD 25, bônus 0, nat 20 (total 20) -> PASSA automaticamente
    const saveReqHard = makeReq("save", 25, 0);
    const saveNat20 = makeStubAuthoritativeRollOutcome(saveReqHard, 20, 100);
    const resSaveNat20 = validateAuthoritativeRollOutcome(saveReqHard, saveNat20);
    expect(resSaveNat20.valid).toBe(true);
    expect(resSaveNat20.passed).toBe(true);
    expect(resSaveNat20.automaticResult).toBe("natural-20-save-success");

    // SAVING THROW: CD 10, bônus 20, nat 1 (total 21) -> FALHA automaticamente
    const saveReqEasy = makeReq("save", 10, 20);
    const saveNat1 = makeStubAuthoritativeRollOutcome(saveReqEasy, 1, 100);
    const resSaveNat1 = validateAuthoritativeRollOutcome(saveReqEasy, saveNat1);
    expect(resSaveNat1.valid).toBe(true);
    expect(resSaveNat1.passed).toBe(false);
    expect(resSaveNat1.automaticResult).toBe("natural-1-save-failure");

    // SKILL, ABILITY (SAB) e SPELL-RESISTANCE: SEM 20/1 automático!
    for (const nonSaveKind of ["skill", "ability", "spell-resistance"] as const) {
      const hardReq = makeReq(nonSaveKind, 25, 0);
      const nat20Res = validateAuthoritativeRollOutcome(
        hardReq,
        makeStubAuthoritativeRollOutcome(hardReq, 20, 100),
      );
      expect(nat20Res.valid).toBe(true);
      expect(nat20Res.passed).toBe(false);
      expect(nat20Res.automaticResult).toBeUndefined();

      const easyReq = makeReq(nonSaveKind, 10, 20);
      const nat1Res = validateAuthoritativeRollOutcome(
        easyReq,
        makeStubAuthoritativeRollOutcome(easyReq, 1, 100),
      );
      expect(nat1Res.valid).toBe(true);
      expect(nat1Res.passed).toBe(true);
      expect(nat1Res.automaticResult).toBeUndefined();
    }

    // Objeto plano vindo do cliente (sem selo do servidor) é rejeitado mesmo com matemática correta
    const forgedClientOutcome = {
      __r1RollOutcomeBrand: "server-authoritative-roll-outcome",
      outcomeId: "forged-1",
      castId: saveReqHard.castId,
      requestId: saveReqHard.requestId,
      actorId: saveReqHard.actorId,
      naturalD20: 20,
      bonus: 0,
      total: 20,
      expectedContextVersion: 1,
      expectedHostRevision: 1,
      resolutionSource: "manual",
      resolvedAtGameSeconds: 100,
    } as unknown as R1AuthoritativeRollOutcome;
    expect(validateAuthoritativeRollOutcome(saveReqHard, forgedClientOutcome).valid).toBe(false);

    // Outcome já consumido (single-use) e outcome de outro castId são rejeitados
    expect(
      validateAuthoritativeRollOutcome(saveReqHard, saveNat20, {
        consumedOutcomeIds: new Set([saveNat20.outcomeId]),
      }).valid,
    ).toBe(false);

    const otherCastOutcome = createAuthoritativeRollOutcome({
      outcomeId: "srv-other-cast",
      castId: "cast-OUTRO",
      requestId: saveReqHard.requestId,
      actorId: saveReqHard.actorId,
      naturalD20: 20,
      bonus: 0,
      total: 20,
      expectedContextVersion: 1,
      expectedHostRevision: 1,
      resolutionSource: "manual",
      resolvedAtGameSeconds: 100,
    });
    expect(validateAuthoritativeRollOutcome(saveReqHard, otherCastOutcome).valid).toBe(false);
  });

  it("valida classe/lista/círculo/origem exatos e recusa flags arbitrárias de domínio/metamagia/círculo inválido", () => {
    // Regressão direta: Paladino com preparedCircle: 0 para Ler Magias (exige círculo 1!)
    const paladinCircle0 = makeSyntheticPaladin6Caster("read-magic", { preparedCircle: 0 });
    const badPaladin = validateR1CastEligibility("read-magic", paladinCircle0);
    expect(badPaladin.allowed).toBe(false);
    expect(badPaladin.rejectionCode).toBe("prepared-circle-below-required");

    // Paladino círculo 1 (preparado) -> permitido
    const paladinCircle1 = makeSyntheticPaladin6Caster("read-magic", { preparedCircle: 1 });
    const okPaladin = validateR1CastEligibility("read-magic", paladinCircle1);
    expect(okPaladin.allowed).toBe(true);
    expect(okPaladin.requiredCircle).toBe(1);

    // Círculo inválido (-1, 1.5, 10) -> recusado
    expect(
      validateR1CastEligibility("detect-magic", makeSyntheticCleric13Caster("detect-magic", { preparedCircle: -1 })).rejectionCode,
    ).toBe("invalid-prepared-circle");
    expect(
      validateR1CastEligibility("detect-magic", makeSyntheticCleric13Caster("detect-magic", { preparedCircle: 1.5 })).rejectionCode,
    ).toBe("invalid-prepared-circle");
    expect(
      validateR1CastEligibility("detect-magic", makeSyntheticCleric13Caster("detect-magic", { preparedCircle: 10 })).rejectionCode,
    ).toBe("invalid-prepared-circle");

    // Prototype pollution na lista -> recusado
    expect(
      validateR1CastEligibility("detect-magic", makeSyntheticCleric13Caster("detect-magic", { casterClassList: "toString" })).rejectionCode,
    ).toBe("spell-not-on-class-list");

    // Origem incompatível com a lista (Clérigo declarando espontâneo) -> recusado
    expect(
      validateR1CastEligibility(
        "detect-magic",
        makeSyntheticCleric13Caster("detect-magic", { castingOrigin: "spontaneous" }),
      ).rejectionCode,
    ).toBe("invalid-casting-origin-for-list");

    // Flag arbitrária isDomainSlot: true -> recusada (nenhuma magia R1 está em lista de domínio)
    expect(
      validateR1CastEligibility(
        "detect-magic",
        makeSyntheticCleric13Caster("detect-magic", { isDomainSlot: true }),
      ).rejectionCode,
    ).toBe("domain-slot-unconfirmed-or-ineligible");

    // Círculo superior (1º) sem confirmação do host -> recusado
    expect(
      validateR1CastEligibility(
        "detect-magic",
        makeSyntheticCleric13Caster("detect-magic", { preparedCircle: 1 }),
      ).rejectionCode,
    ).toBe("unconfirmed-slot-circle-mismatch");

    // Metamagia declarada sem confirmação selada -> recusada
    expect(
      validateR1CastEligibility(
        "detect-magic",
        makeSyntheticCleric13Caster("detect-magic", {
          preparedCircle: 1,
          metamagicFeats: ["silent-spell"],
        }),
      ).rejectionCode,
    ).toBe("unconfirmed-metamagic-flags");

    // Confirmação de host FORJADA (objeto plano do cliente) -> recusada
    const forgedOrigin = {
      __r1HostOriginBrand: "host-confirmed-cast-origin",
      casterId: "synth-cleric-13",
      preparedOccurrenceId: "prep:synth-cleric-13:0:detect-magic:1",
      spellId: "detect-magic",
      casterClassList: "cleric",
      castingOrigin: "prepared",
      slotKind: "normal",
      effectiveCircle: 1,
      metamagicFeats: ["silent-spell"],
      metamagicLevelAdjustment: 1,
      hostRevision: 7,
    } as unknown as R1HostConfirmedCastOrigin;
    expect(
      validateR1CastEligibility(
        "detect-magic",
        makeSyntheticCleric13Caster("detect-magic", {
          preparedCircle: 1,
          metamagicFeats: ["silent-spell"],
          hostConfirmedOrigin: forgedOrigin,
        }),
        { expectedHostRevision: 7 },
      ).rejectionCode,
    ).toBe("unverified-host-origin");

    // Confirmação selada pelo host (Magia Silenciosa +1 -> círculo 1, sem componente verbal) -> permitida!
    const validOrigin = createHostConfirmedCastOrigin({
      casterId: "synth-cleric-13",
      preparedOccurrenceId: "prep:synth-cleric-13:0:detect-magic:1",
      spellId: "detect-magic",
      casterClassList: "cleric",
      castingOrigin: "prepared",
      slotKind: "normal",
      effectiveCircle: 1,
      metamagicFeats: ["silent-spell"],
      metamagicLevelAdjustment: 1,
      hostRevision: 7,
    });
    const silentCleric = makeSyntheticCleric13Caster("detect-magic", {
      preparedCircle: 1,
      metamagicFeats: ["silent-spell"],
      hostConfirmedOrigin: validOrigin,
      components: {
        canSpeak: false,
        canGesture: true,
        hasCrystalOrMineralPrismFocus: true,
      },
    });
    const allowedSilent = validateR1CastEligibility("detect-magic", silentCleric, {
      expectedHostRevision: 7,
    });
    expect(allowedSilent.allowed).toBe(true);
    expect(allowedSilent.effectiveCircle).toBe(1);
    expect(allowedSilent.confirmedMetamagicFeats).toEqual(["silent-spell"]);
  });

  it("gera chaves de idempotência matematicamente injetivas sem colisões de separador ou tipo", () => {
    expect(buildR1IdempotencyKey(["a:b"])).not.toBe(buildR1IdempotencyKey(["a_b"]));
    expect(buildR1IdempotencyKey(["a", "b"])).not.toBe(buildR1IdempotencyKey(["a|b"]));
    expect(buildR1IdempotencyKey(["a:", "b"])).not.toBe(buildR1IdempotencyKey(["a", ":b"]));
    expect(buildR1IdempotencyKey([1])).not.toBe(buildR1IdempotencyKey(["1"]));
    expect(buildR1IdempotencyKey(["a)(s1:b"])).not.toBe(buildR1IdempotencyKey(["a", "b"]));
    expect(buildR1IdempotencyKey(["a:b", 42])).toBe(buildR1IdempotencyKey(["a:b", 42]));
  });
});

describe("R1 — Detect Magic (projeção selada, freeze da 3ª rodada, CAS, barreiras, fog e anti-vazamento)", () => {
  it("classifica exatamente a tabela de potência SRD 3.5, dupla categoria, invocados vs nativos e aura residual", () => {
    expect(classifySpellAuraStrength(0)).toBe("faint");
    expect(classifySpellAuraStrength(3)).toBe("faint");
    expect(classifySpellAuraStrength(4)).toBe("moderate");
    expect(classifySpellAuraStrength(6)).toBe("moderate");
    expect(classifySpellAuraStrength(7)).toBe("strong");
    expect(classifySpellAuraStrength(9)).toBe("strong");
    expect(classifySpellAuraStrength(10)).toBe("overwhelming");

    expect(classifyMagicItemAuraStrength(5)).toBe("faint");
    expect(classifyMagicItemAuraStrength(6)).toBe("moderate");
    expect(classifyMagicItemAuraStrength(11)).toBe("moderate");
    expect(classifyMagicItemAuraStrength(12)).toBe("strong");
    expect(classifyMagicItemAuraStrength(20)).toBe("strong");
    expect(classifyMagicItemAuraStrength(21)).toBe("overwhelming");

    const dual = classifyDetectMagicAuraSource({
      kind: "functioning-spell",
      spellLevel: 2,
      itemCasterLevel: 15,
      school: "abjuration",
      gmLabelPt: "Amuleto sob proteção",
    });
    expect(dual.strength).toBe("strong");
    expect(dual.spellcraftDc).toBe(17);

    const nativeOutsider = classifyDetectMagicAuraSource({
      kind: "creature-innate-nonmagical",
      creatureCategory: "native-outsider",
      gmLabelPt: "Extraplanar nativo",
    });
    expect(nativeOutsider.isMagical).toBe(false);

    const summonedElemental = classifyDetectMagicAuraSource({
      kind: "summoned-creature",
      summoningSpellLevel: 5,
      gmLabelPt: "Elemental invocado",
    });
    expect(summonedElemental.isMagical).toBe(true);
    expect(summonedElemental.school).toBe("conjuration");

    const lingeringUncertain = classifyDetectMagicAuraSource({
      kind: "lingering-spell",
      originalSpellLevel: 5,
      elapsedSinceEndSeconds: 180,
      school: "evocation",
      gmLabelPt: "Resíduo incerto",
    });
    expect(lingeringUncertain.requiresGmAdjudication).toBe(true);
    expect(lingeringUncertain.adjudication?.code).toBe("lingering-duration-uncertain");

    const lingeringAuthoritative = classifyDetectMagicAuraSource({
      kind: "lingering-spell",
      originalSpellLevel: 5,
      elapsedSinceEndSeconds: 180,
      rolledLingeringDurationSeconds: 240,
      school: "evocation",
      gmLabelPt: "Resíduo autoritativo",
    });
    expect(lingeringAuthoritative.strength).toBe("dim");
  });

  it("aplica limiares SRD 3.5 de barreiras (chumbo, metal, pedra, madeira, terra, cumulativa, AMF e material desconhecido)", () => {
    expect(evaluateDivinationBarriers([{ id: "b1", material: "lead", thicknessInches: 0.05 }]).blocked).toBe(true);
    expect(evaluateDivinationBarriers([{ id: "b2", material: "common-metal", thicknessInches: 0.9 }]).blocked).toBe(false);
    expect(evaluateDivinationBarriers([{ id: "b3", material: "common-metal", thicknessInches: 1 }]).blocked).toBe(true);
    expect(evaluateDivinationBarriers([{ id: "b4", material: "stone", thicknessInches: 11.9 }]).blocked).toBe(false);
    expect(evaluateDivinationBarriers([{ id: "b5", material: "stone", thicknessInches: 12 }]).blocked).toBe(true);
    expect(evaluateDivinationBarriers([{ id: "b6", material: "wood", thicknessInches: 35 }]).blocked).toBe(false);
    expect(evaluateDivinationBarriers([{ id: "b7", material: "wood", thicknessInches: 36 }]).blocked).toBe(true);
    expect(evaluateDivinationBarriers([{ id: "b8", material: "dirt", thicknessInches: 36 }]).blocked).toBe(true);
    expect(
      evaluateDivinationBarriers([
        { id: "c1", material: "stone", thicknessInches: 6 },
        { id: "c2", material: "wood", thicknessInches: 18 },
      ]).reason,
    ).toBe("cumulative-barrier-threshold");
    expect(
      evaluateDivinationBarriers([{ id: "u1", material: "unknown-material", thicknessInches: 2 }])
        .requiresGmAdjudication,
    ).toBe(true);
  });

  it("recusa marcador projectionOrigin plano do cliente, congela 3ª rodada (candidatos/ordem/handles/requestIds), bloqueia mutação/movimento/giro/tempo e aplica CAS sem dupla resolução", () => {
    const cleric13 = makeSyntheticCleric13Caster("detect-magic");
    const baseCandidates: DetectMagicAuthorizedCandidate[] = [
      {
        candidateId: "secret-db-item-01",
        accessScope: "authorized-cone-visible",
        position: { x: 6, y: 2, elevationFeet: 0 },
        hasLineOfEffect: true,
        inLineOfSight: true,
        authorizedLocationLabelPt: "Altar a 6 m a leste",
        source: {
          kind: "magic-item",
          itemCasterLevel: 14, // strong, DC 22
          school: "abjuration",
          gmLabelPt: "Relicário Secreto do Sumo Sacerdote",
        },
      },
      {
        candidateId: "visible-orb-02",
        accessScope: "authorized-cone-visible",
        position: { x: 5, y: 3, elevationFeet: 0 },
        hasLineOfEffect: true,
        inLineOfSight: true,
        authorizedLocationLabelPt: "Orbe sobre pedestal",
        source: {
          kind: "functioning-spell",
          spellLevel: 3, // faint, DC 18
          school: "illusion",
          gmLabelPt: "Orbe Ilusório",
        },
      },
      {
        candidateId: "chest-hidden-ring-03",
        accessScope: "authorized-behind-thin-barrier",
        position: { x: 4, y: 3, elevationFeet: 0 },
        hasLineOfEffect: true,
        inLineOfSight: true,
        barriers: [{ id: "chest-lid", material: "wood", thicknessInches: 2 }],
        authorizedLocationLabelPt: "Baú fechado em (4, 3)",
        source: {
          kind: "functioning-spell",
          spellLevel: 2,
          school: "divination",
          gmLabelPt: "Anel no baú",
        },
      },
      {
        candidateId: "lead-blocked-04",
        accessScope: "authorized-cone-visible",
        position: { x: 5, y: 2, elevationFeet: 0 },
        hasLineOfEffect: true,
        inLineOfSight: false,
        barriers: [{ id: "lead-box", material: "lead", thicknessInches: 0.1 }],
        source: {
          kind: "magic-item",
          itemCasterLevel: 21,
          school: "necromancy",
          gmLabelPt: "Filactério em caixa de chumbo",
        },
      },
      {
        candidateId: "fog-npc-secret-05",
        accessScope: "fog-unexplored",
        position: { x: 7, y: 2, elevationFeet: 0 },
        hasLineOfEffect: true,
        inLineOfSight: false,
        source: {
          kind: "functioning-spell",
          spellLevel: 8,
          school: "evocation",
          gmLabelPt: "NPC secreto em névoa não explorada",
        },
      },
    ];

    // 1) Objeto plano com projectionOrigin: "server-authorized-slice" vindo do cliente -> RECUSADO!
    const spoofedSlice = {
      __r1DetectMagicSliceBrand: "server-sealed-detect-magic-slice",
      projectionOrigin: "server-authorized-slice",
      contextVersion: 10,
      hostRevision: 100,
      spatialMode: "grid-cone",
      sliceFingerprint: "fake",
      candidates: baseCandidates,
    } as unknown as ReturnType<typeof createServerAuthorizedDetectMagicSlice>;

    const rejectedSpoof = startDetectMagicScan({
      commandId: "cmd-spoof",
      castId: "cast-dm-spoof",
      scanId: "scan-spoof",
      hostRevision: 100,
      caster: cleric13,
      clock: makeAuthoritativeClock(100, 1),
      coneFacingDeg: 0,
      authorizedSlice: spoofedSlice,
    });
    expect(rejectedSpoof.status).toBe("rejected");
    expect(rejectedSpoof.rejectionCode).toBe("unverified-server-projection");
    expect(rejectedSpoof.slotCostDelta).toBe(0);

    // 2) Fatia selada pelo servidor -> progride Rodada 1 -> 2 -> 3
    const sealedSlice = createServerAuthorizedDetectMagicSlice({
      contextVersion: 10,
      hostRevision: 100,
      spatialMode: "grid-cone",
      candidates: baseCandidates,
    });

    const r1 = startDetectMagicScan({
      commandId: "cmd-dm-1",
      castId: "cast-dm-1",
      scanId: "scan-1",
      hostRevision: 100,
      caster: cleric13,
      clock: makeAuthoritativeClock(100, 1),
      coneFacingDeg: 0,
      authorizedSlice: sealedSlice,
    });
    expect(r1.status).toBe("resolved");
    expect(r1.slotCostDelta).toBe(1);
    expect(r1.playerView.hasMagicalAuras).toBe(true);
    expect(r1.playerView.auraCount).toBeUndefined();
    const r1Json = JSON.stringify(r1.playerView);
    expect(r1Json).not.toContain("Relicário");
    expect(r1Json).not.toContain("Filactério");
    expect(r1Json).not.toContain("chumbo");
    expect(r1Json).not.toContain("fog-npc-secret-05");

    const r2 = advanceDetectMagicScan(r1.nextState!, {
      commandId: "cmd-dm-2",
      action: "concentrate-next-round",
      expectedStateVersion: 1,
      expectedHostRevision: 100,
      caster: cleric13,
      clock: makeAuthoritativeClock(106, 2),
      coneFacingDeg: 0,
      authorizedSlice: sealedSlice,
    });
    expect(r2.playerView.auraCount).toBe(3); // chumbo e fog excluídos!
    expect(r2.playerView.mostPotentAuraStrength).toBe("strong");

    const r3 = advanceDetectMagicScan(r2.nextState!, {
      commandId: "cmd-dm-3",
      action: "concentrate-next-round",
      expectedStateVersion: 2,
      expectedHostRevision: 100,
      caster: cleric13,
      clock: makeAuthoritativeClock(112, 3),
      coneFacingDeg: 0,
      authorizedSlice: sealedSlice,
    });
    expect(r3.status).toBe("awaiting-rolls");
    expect(r3.slotCostDelta).toBe(0);
    expect(r3.nextState?.frozenRound3).toBeDefined();
    expect(r3.rollRequests).toHaveLength(2); // aura-1 (DC 22) e aura-2 (DC 18); aura-3 está atrás de madeira (sem LoS)
    const [reqAura1, reqAura2] = r3.rollRequests;
    expect(reqAura1!.castId).toBe("cast-dm-1");
    expect(reqAura1!.dc).toBe(22);
    expect(reqAura2!.dc).toBe(18);

    // 3) Tentativas de burlar o snapshot congelado da 3ª rodada são TODAS recusadas:
    // 3a) Reordenar candidatos mantendo mesmo contextVersion=10 e hostRevision=100
    const reorderedSlice = createServerAuthorizedDetectMagicSlice({
      contextVersion: 10,
      hostRevision: 100,
      spatialMode: "grid-cone",
      candidates: [baseCandidates[1]!, baseCandidates[0]!, ...baseCandidates.slice(2)],
    });
    const out1 = makeStubAuthoritativeRollOutcome(reqAura1!, 10, 112); // 10+12=22 >= 22
    const rejectReorder = advanceDetectMagicScan(r3.nextState!, {
      commandId: "cmd-dm-3-reorder",
      action: "resolve-round3-rolls",
      expectedStateVersion: 3,
      expectedHostRevision: 100,
      caster: cleric13,
      clock: makeAuthoritativeClock(112, 3),
      coneFacingDeg: 0,
      authorizedSlice: reorderedSlice,
      authoritativeRollOutcomes: [out1],
    });
    expect(rejectReorder.status).toBe("rejected");
    expect(rejectReorder.rejectionCode).toBe("frozen-slice-mismatch");

    // 3b) Mudar coneFacingDeg sem revalidar concentração
    const rejectTurn = advanceDetectMagicScan(r3.nextState!, {
      commandId: "cmd-dm-3-turn",
      action: "resolve-round3-rolls",
      expectedStateVersion: 3,
      expectedHostRevision: 100,
      caster: cleric13,
      clock: makeAuthoritativeClock(112, 3),
      coneFacingDeg: 90,
      authorizedSlice: sealedSlice,
      authoritativeRollOutcomes: [out1],
    });
    expect(rejectTurn.rejectionCode).toBe("cone-facing-changed-revalidation-required");

    // 3c) Mover posição do conjurador
    const rejectMove = advanceDetectMagicScan(r3.nextState!, {
      commandId: "cmd-dm-3-move",
      action: "resolve-round3-rolls",
      expectedStateVersion: 3,
      expectedHostRevision: 100,
      caster: makeSyntheticCleric13Caster("detect-magic", { position: { x: 3, y: 2, elevationFeet: 0 } }),
      clock: makeAuthoritativeClock(112, 3),
      coneFacingDeg: 0,
      authorizedSlice: sealedSlice,
      authoritativeRollOutcomes: [out1],
    });
    expect(rejectMove.rejectionCode).toBe("caster-moved-revalidation-required");

    // 3d) Mudar tempo narrativo
    const rejectClock = advanceDetectMagicScan(r3.nextState!, {
      commandId: "cmd-dm-3-clock",
      action: "resolve-round3-rolls",
      expectedStateVersion: 3,
      expectedHostRevision: 100,
      caster: cleric13,
      clock: makeAuthoritativeClock(118, 4),
      coneFacingDeg: 0,
      authorizedSlice: sealedSlice,
      authoritativeRollOutcomes: [out1],
    });
    expect(rejectClock.rejectionCode).toBe("clock-changed-revalidation-required");

    // 3e) Outcome plano vindo do cliente -> recusado, stateVersion permanece 3
    const clientFakeOutcome = {
      ...out1,
    } as unknown as R1AuthoritativeRollOutcome; // spread perde o Symbol privado!
    const rejectClientOutcome = advanceDetectMagicScan(r3.nextState!, {
      commandId: "cmd-dm-3-fake",
      action: "resolve-round3-rolls",
      expectedStateVersion: 3,
      expectedHostRevision: 100,
      caster: cleric13,
      clock: makeAuthoritativeClock(112, 3),
      coneFacingDeg: 0,
      authorizedSlice: sealedSlice,
      authoritativeRollOutcomes: [clientFakeOutcome],
    });
    expect(rejectClientOutcome.status).toBe("rejected");
    expect(rejectClientOutcome.rejectionCode).toBe("no-valid-authoritative-roll-outcomes");
    expect(rejectClientOutcome.nextState?.stateVersion).toBe(3);

    // 4) Resolução parcial válida (aura-1): avança CAS (v3 -> v4), emite eventos com slotCostDelta = 0
    const r3Step1 = advanceDetectMagicScan(r3.nextState!, {
      commandId: "cmd-dm-3-p1",
      action: "resolve-round3-rolls",
      expectedStateVersion: 3,
      expectedHostRevision: 100,
      caster: cleric13,
      clock: makeAuthoritativeClock(112, 3),
      coneFacingDeg: 0,
      authorizedSlice: sealedSlice,
      authoritativeRollOutcomes: [out1],
    });
    expect(r3Step1.status).toBe("awaiting-rolls");
    expect(r3Step1.slotCostDelta).toBe(0);
    expect(r3Step1.nextState?.stateVersion).toBe(4);
    expect(r3Step1.newlyConsumedOutcomeIds).toEqual([out1.outcomeId]);
    expect(r3Step1.playerView.auras![0]!.identifiedSchool).toBe("abjuration");
    expect(r3Step1.playerView.auras![1]!.schoolStatus).toBe("awaiting-spellcraft-roll");
    expect(r3Step1.proposedEvents).toHaveLength(2);
    expect(r3Step1.proposedEvents.every((ev) => ev.slotCostDelta === 0)).toBe(true);

    // Tentativa de reaplicar com expectedStateVersion=3 (CAS antigo) -> RECUSADA
    const staleCas = advanceDetectMagicScan(r3Step1.nextState!, {
      commandId: "cmd-dm-3-stale",
      action: "resolve-round3-rolls",
      expectedStateVersion: 3,
      expectedHostRevision: 100,
      caster: cleric13,
      clock: makeAuthoritativeClock(112, 3),
      coneFacingDeg: 0,
      authorizedSlice: sealedSlice,
      authoritativeRollOutcomes: [out1],
    });
    expect(staleCas.rejectionCode).toBe("stale-state-version");

    // Tentativa de reutilizar outcomeId de aura-1 em aura-2 -> RECUSADA (uso único!)
    const reusedOutcomeId = makeStubAuthoritativeRollOutcome(reqAura2!, 10, 112, {
      outcomeId: out1.outcomeId,
    });
    const rejectReuse = advanceDetectMagicScan(r3Step1.nextState!, {
      commandId: "cmd-dm-3-reuse",
      action: "resolve-round3-rolls",
      expectedStateVersion: 4,
      expectedHostRevision: 100,
      caster: cleric13,
      clock: makeAuthoritativeClock(112, 3),
      coneFacingDeg: 0,
      authorizedSlice: sealedSlice,
      authoritativeRollOutcomes: [reusedOutcomeId],
    });
    expect(rejectReuse.rejectionCode).toBe("no-valid-authoritative-roll-outcomes");

    // 5) Resolver aura-2 com nat 1 + 12 = 13 < 18 (falha normal em skill) e nat 1 em DC 10 passaria (sem auto-falha em perícia)
    const out2 = makeStubAuthoritativeRollOutcome(reqAura2!, 1, 112); // 1 + 12 = 13 < 18
    const r3Done = advanceDetectMagicScan(r3Step1.nextState!, {
      commandId: "cmd-dm-3-p2",
      action: "resolve-round3-rolls",
      expectedStateVersion: 4,
      expectedHostRevision: 100,
      caster: cleric13,
      clock: makeAuthoritativeClock(112, 3),
      coneFacingDeg: 0,
      authorizedSlice: sealedSlice,
      authoritativeRollOutcomes: [out2],
    });
    expect(r3Done.status).toBe("resolved");
    expect(r3Done.slotCostDelta).toBe(0);
    expect(r3Done.nextState?.stateVersion).toBe(5);
    expect(r3Done.nextState?.frozenRound3?.allRollsResolved).toBe(true);
    expect(r3Done.playerView.auras![1]!.schoolStatus).toBe("failed-check");

    // 6) Dupla resolução após conclusão -> RECUSADA!
    const doubleResolve = advanceDetectMagicScan(r3Done.nextState!, {
      commandId: "cmd-dm-3-double",
      action: "resolve-round3-rolls",
      expectedStateVersion: 5,
      expectedHostRevision: 100,
      caster: cleric13,
      clock: makeAuthoritativeClock(112, 3),
      coneFacingDeg: 0,
      authorizedSlice: sealedSlice,
      authoritativeRollOutcomes: [out2],
    });
    expect(doubleResolve.status).toBe("rejected");
    expect(doubleResolve.rejectionCode).toBe("round3-already-resolved");

    // Dissipação (D) sem custo extra
    const dismissed = cancelDetectMagicScan(r3Done.nextState!, {
      commandId: "cmd-dm-cancel",
      expectedStateVersion: 5,
      expectedHostRevision: 100,
      casterId: cleric13.casterId,
      clock: makeAuthoritativeClock(118, 4),
      reason: "dismissed",
    });
    expect(dismissed.status).toBe("cancelled");
    expect(dismissed.slotCostDelta).toBe(0);
    expect(dismissed.castFinalized).toBe(true);
  });

  it("revalida intervalo de 6s, movimento/rotação, Spellcraft treinado, Forma Selvagem sem Magia Natural e AMF", () => {
    const druidNoNatSpell = makeSyntheticDruid8Caster("detect-magic", {
      components: {
        canSpeak: true,
        canGesture: true,
        hasCrystalOrMineralPrismFocus: true,
        inWildShape: true,
        hasNaturalSpell: false,
      },
    });
    const emptySlice = createServerAuthorizedDetectMagicSlice({
      contextVersion: 1,
      hostRevision: 10,
      spatialMode: "theater-authorized",
      candidates: [],
    });
    const wsBlocked = startDetectMagicScan({
      commandId: "cmd-ws",
      castId: "cast-ws",
      scanId: "scan-ws",
      hostRevision: 10,
      caster: druidNoNatSpell,
      clock: makeAuthoritativeClock(0, 1),
      coneFacingDeg: 0,
      authorizedSlice: emptySlice,
    });
    expect(wsBlocked.rejectionCode).toBe("wild-shape-requires-natural-spell");

    const druid8 = makeSyntheticDruid8Caster("detect-magic", {
      skills: { spellcraftRanks: 0, spellcraftBonus: 1 },
    });
    const slice1 = createServerAuthorizedDetectMagicSlice({
      contextVersion: 1,
      hostRevision: 10,
      spatialMode: "theater-authorized",
      candidates: [
        {
          candidateId: "c-1",
          accessScope: "authorized-cone-visible",
          inCone: true,
          distanceFeet: 20,
          hasLineOfEffect: true,
          inLineOfSight: true,
          source: { kind: "functioning-spell", spellLevel: 1, school: "divination", gmLabelPt: "Marca" },
        },
      ],
    });
    const s1 = startDetectMagicScan({
      commandId: "cmd-d1",
      castId: "cast-d1",
      scanId: "scan-d1",
      hostRevision: 10,
      caster: druid8,
      clock: makeAuthoritativeClock(10, 1),
      coneFacingDeg: 0,
      authorizedSlice: slice1,
    });

    // < 6s recusado
    expect(
      advanceDetectMagicScan(s1.nextState!, {
        commandId: "cmd-d-fast",
        action: "concentrate-next-round",
        expectedStateVersion: 1,
        expectedHostRevision: 10,
        caster: druid8,
        clock: makeAuthoritativeClock(13, 2),
        coneFacingDeg: 0,
        authorizedSlice: slice1,
      }).rejectionCode,
    ).toBe("round-interval-not-elapsed");

    // Girar sem atualizar contextVersion recusado
    expect(
      advanceDetectMagicScan(s1.nextState!, {
        commandId: "cmd-d-turn-stale",
        action: "concentrate-next-round",
        expectedStateVersion: 1,
        expectedHostRevision: 10,
        caster: druid8,
        clock: makeAuthoritativeClock(16, 2),
        coneFacingDeg: 90,
        authorizedSlice: slice1,
      }).rejectionCode,
    ).toBe("revalidation-context-required");

    // AMF suprime e reinicia rodada
    const inAmf = advanceDetectMagicScan(s1.nextState!, {
      commandId: "cmd-d-amf",
      action: "concentrate-next-round",
      expectedStateVersion: 1,
      expectedHostRevision: 10,
      caster: makeSyntheticDruid8Caster("detect-magic", { inAntimagicField: true }),
      clock: makeAuthoritativeClock(16, 2),
      coneFacingDeg: 0,
      authorizedSlice: slice1,
    });
    expect(inAmf.playerView.suppressedByAntimagic).toBe(true);
    expect(inAmf.nextState?.consecutiveStudyRounds).toBe(1);

    // Expiração após 480s (Druida NC 8 = 8 min)
    const expired = advanceDetectMagicScan(inAmf.nextState!, {
      commandId: "cmd-d-exp",
      action: "concentrate-next-round",
      expectedStateVersion: 2,
      expectedHostRevision: 10,
      caster: druid8,
      clock: makeAuthoritativeClock(490, 3),
      coneFacingDeg: 0,
      authorizedSlice: slice1,
    });
    expect(expired.status).toBe("cancelled");
    expect(expired.nextState?.endReason).toBe("duration-expired");
  });
});

describe("R1 — Read Magic (foco prisma, inscrição selada, sem magia/Anyspell grátis, runas, maldição e glifos)", () => {
  it("exige foco prisma, recusa inscrição não selada pelo servidor e mantém invariantes imutáveis", () => {
    const clericNoFocus = makeSyntheticCleric13Caster("read-magic", {
      components: { canSpeak: true, canGesture: true, hasCrystalOrMineralPrismFocus: false },
    });
    expect(
      startReadMagicEffect({
        commandId: "cmd-rm-nf",
        castId: "cast-rm-nf",
        effectId: "rm-nf",
        contextVersion: 1,
        hostRevision: 1,
        caster: clericNoFocus,
        clock: makeAuthoritativeClock(0, 1),
      }).rejectionCode,
    ).toBe("missing-required-focus");

    const cleric13 = makeSyntheticCleric13Caster("read-magic");
    const started = startReadMagicEffect({
      commandId: "cmd-rm-1",
      castId: "cast-rm-1",
      effectId: "rm-1",
      contextVersion: 1,
      hostRevision: 10,
      caster: cleric13,
      clock: makeAuthoritativeClock(100, 1),
    });
    expect(started.status).toBe("resolved");
    expect(started.slotCostDelta).toBe(1);

    // Inscrição plana (não selada) tentando falsificar accessAuthorized -> recusada
    const spoofedInscription = {
      __r1InscriptionBrand: "server-sealed-inscription",
      inscriptionId: "scroll-1",
      objectLabelPt: "Pergaminho forjado",
      kind: "scroll",
      hasMagicalWritingMetadata: true,
      accessAuthorized: true,
      inLineOfSight: true,
      decipheredSummaryPt: "Texto forjado",
    } as unknown as ReturnType<typeof createServerAuthorizedInscription>;

    expect(
      evaluateReadMagicInscription({
        commandId: "cmd-rm-spoof",
        castId: "cast-rm-1",
        contextVersion: 2,
        hostRevision: 10,
        caster: cleric13,
        clock: makeAuthoritativeClock(120, 2),
        activeState: started.nextState,
        inscription: spoofedInscription,
      }).rejectionCode,
    ).toBe("unverified-server-projection");

    const scroll = createServerAuthorizedInscription({
      inscriptionId: "scroll-arcane-polymorph-01",
      objectLabelPt: "Pergaminho arcano no cofre",
      kind: "scroll",
      hasMagicalWritingMetadata: true,
      accessAuthorized: true,
      inLineOfSight: true,
      wordCount: 500,
      decipheredSummaryPt: "Inscrição arcana correspondente a Metamorfose (NC 7).",
    });

    const deciphered = evaluateReadMagicInscription({
      commandId: "cmd-rm-read",
      castId: "cast-rm-1",
      contextVersion: 2,
      hostRevision: 10,
      caster: cleric13,
      clock: makeAuthoritativeClock(160, 2),
      activeState: started.nextState,
      inscription: scroll,
    });
    expect(deciphered.status).toBe("resolved");
    expect(deciphered.playerView.invariants).toEqual(READ_MAGIC_INVARIANTS);
    expect(deciphered.playerView.invariants.grantsLearnedSpell).toBe(false);
    expect(deciphered.playerView.invariants.grantsAnyspellEligibility).toBe(false);
    expect(computeReadMagicRequiredMinutes({ wordCount: 501 })).toBe(3);

    // Familiaridade prévia permite reler apenas a mesma inscrição após expirar
    const clericFamiliar = makeSyntheticCleric13Caster("read-magic", {
      knownInscriptionIds: [scroll.inscriptionId],
    });
    const reread = evaluateReadMagicInscription({
      commandId: "cmd-rm-reread",
      castId: "cast-rm-1",
      contextVersion: 3,
      hostRevision: 11,
      caster: clericFamiliar,
      clock: makeAuthoritativeClock(9000, 3),
      activeState: started.nextState,
      inscription: scroll,
    });
    expect(reread.status).toBe("resolved");
    expect(reread.playerView.usedPriorFamiliarity).toBe(true);
  });

  it("bloqueia runa desconhecida sem interação, pergaminho amaldiçoado sem vazamento, objeto ausente e resolve símbolo com CAS sem dupla resolução", () => {
    const cleric13 = makeSyntheticCleric13Caster("read-magic");
    const started = startReadMagicEffect({
      commandId: "cmd-rm-2",
      castId: "cast-rm-2",
      effectId: "rm-2",
      contextVersion: 1,
      hostRevision: 20,
      caster: cleric13,
      clock: makeAuthoritativeClock(0, 1),
    });

    expect(
      evaluateReadMagicInscription({
        commandId: "cmd-rm-missing",
        castId: "cast-rm-2",
        contextVersion: 2,
        hostRevision: 20,
        caster: cleric13,
        clock: makeAuthoritativeClock(10, 2),
        activeState: started.nextState,
        inscription: null,
      }).status,
    ).toBe("gm-adjudication-required");

    const unknownRune = createServerAuthorizedInscription({
      inscriptionId: "rune-door-01",
      objectLabelPt: "Runa brilhante no portal",
      kind: "unknown-rune",
      hasMagicalWritingMetadata: true,
      accessAuthorized: true,
      inLineOfSight: true,
      hazardKind: "reading-triggered-trap",
    });
    expect(
      evaluateReadMagicInscription({
        commandId: "cmd-rm-rune",
        castId: "cast-rm-2",
        contextVersion: 2,
        hostRevision: 20,
        caster: cleric13,
        clock: makeAuthoritativeClock(10, 2),
        activeState: started.nextState,
        inscription: unknownRune,
      }).status,
    ).toBe("interaction-required");

    const cursed = createServerAuthorizedInscription({
      inscriptionId: "scroll-cursed-01",
      objectLabelPt: "Pergaminho amarelado",
      kind: "scroll",
      hasMagicalWritingMetadata: true,
      accessAuthorized: true,
      inLineOfSight: true,
      hazardKind: "cursed-scroll",
      decipheredSummaryPt: "Texto amaldiçoado",
    });
    const cursedRes = evaluateReadMagicInscription({
      commandId: "cmd-rm-cursed",
      castId: "cast-rm-2",
      contextVersion: 2,
      hostRevision: 20,
      caster: cleric13,
      clock: makeAuthoritativeClock(10, 2),
      activeState: started.nextState,
      inscription: cursed,
    });
    expect(cursedRes.status).toBe("gm-adjudication-required");
    expect(cursedRes.gmPrivateAudit.mayTriggerOnRead).toBe(true);
    expect(JSON.stringify(cursedRes.playerView)).not.toContain("amaldiçoado");

    expect(computeReadMagicGlyphOrSymbolDc("glyph-of-warding")).toBe(13);
    expect(computeReadMagicGlyphOrSymbolDc("greater-glyph-of-warding")).toBe(16);
    expect(computeReadMagicGlyphOrSymbolDc("symbol-spell", 8)).toBe(18);

    const symbolInscription = createServerAuthorizedInscription({
      inscriptionId: "symbol-death-01",
      objectLabelPt: "Símbolo na lápide",
      kind: "symbol-spell",
      symbolSpellLevel: 8,
      hasMagicalWritingMetadata: true,
      accessAuthorized: true,
      inLineOfSight: true,
      identifiedInscriptionLabelPt: "Símbolo da Morte",
    });
    const awaiting = evaluateReadMagicInscription({
      commandId: "cmd-rm-sym",
      castId: "cast-rm-2",
      contextVersion: 3,
      hostRevision: 20,
      caster: cleric13,
      clock: makeAuthoritativeClock(20, 3),
      activeState: started.nextState,
      inscription: symbolInscription,
    });
    expect(awaiting.status).toBe("awaiting-rolls");
    const symOutcome = makeStubAuthoritativeRollOutcome(awaiting.rollRequests[0]!, 8, 20);
    const resolved = evaluateReadMagicInscription({
      commandId: "cmd-rm-sym-res",
      castId: "cast-rm-2",
      contextVersion: 3,
      hostRevision: 20,
      expectedStateVersion: 1,
      caster: cleric13,
      clock: makeAuthoritativeClock(20, 3),
      activeState: started.nextState,
      inscription: symbolInscription,
      authoritativeRollOutcome: symOutcome,
    });
    expect(resolved.status).toBe("resolved");
    expect(resolved.playerView.identifiedGlyphOrSymbolPt).toBe("Símbolo da Morte");
    expect(resolved.nextState?.stateVersion).toBe(2);

    // Tentativa de resolver o mesmo glifo/símbolo novamente no mesmo cast -> bloqueada!
    const doubleGlyph = evaluateReadMagicInscription({
      commandId: "cmd-rm-sym-dup",
      castId: "cast-rm-2",
      contextVersion: 3,
      hostRevision: 20,
      expectedStateVersion: 2,
      caster: cleric13,
      clock: makeAuthoritativeClock(20, 3),
      activeState: resolved.nextState,
      inscription: symbolInscription,
      authoritativeRollOutcome: symOutcome,
    });
    expect(doubleGlyph.rejectionCode).toBe("glyph-already-resolved");

    const cancelled = cancelReadMagicAction({
      commandId: "cmd-rm-cancel",
      castId: "cast-rm-2",
      contextVersion: 4,
      hostRevision: 20,
      casterId: cleric13.casterId,
      clock: makeAuthoritativeClock(25, 4),
      activeState: resolved.nextState,
    });
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.slotCostDelta).toBe(0);
  });
});

describe("R1 — Purify Food and Drink (ledger autoritativo, uso único, natural 20/1 no Vontade, exclusões)", () => {
  it("purifica comida/água elegível, respeita alcance fixo 10 pés, exclusões absolutas e exige adjudicação GM sem modelo", () => {
    const cleric13 = makeSyntheticCleric13Caster("purify-food-and-drink");
    const druid8 = makeSyntheticDruid8Caster("purify-food-and-drink");

    expect(gallonsToCubicFeet(8)).toBe(1);
    expect(cubicFeetToGallons(13)).toBe(104);
    expect(gallonsToWaterWeightLbs(8)).toBe(64);

    const ok = resolvePurifyFoodAndDrink({
      commandId: "cmd-pf-1",
      castId: "cast-pf-1",
      contextVersion: 1,
      hostRevision: 10,
      caster: druid8,
      clock: makeAuthoritativeClock(600, 1),
      target: {
        targetId: "barrel-water-01",
        labelPt: "Barril de água salobra",
        modelPresent: true,
        category: "contaminated-water",
        contaminations: ["spoiled", "poisoned"],
        volumeGallons: 48,
        distanceFeet: 10,
        hasLineOfEffect: true,
        attendance: "unattended-nonmagical",
      },
    });
    expect(ok.status).toBe("resolved");
    expect(ok.slotCostDelta).toBe(1);
    expect(ok.castFinalized).toBe(true);
    expect(ok.playerView.invariants).toEqual(PURIFY_FOOD_INVARIANTS);

    // Exclusões absolutas (criatura, poção mágica, objeto não alimentar, alcance > 10 pés)
    expect(
      resolvePurifyFoodAndDrink({
        commandId: "cmd-pf-creature",
        castId: "cast-pf-c",
        contextVersion: 1,
        hostRevision: 10,
        caster: cleric13,
        clock: makeAuthoritativeClock(10, 1),
        target: {
          targetId: "ally-poisoned",
          labelPt: "Aliado envenenado",
          modelPresent: true,
          category: "creature",
          volumeCubicFeet: 3,
          distanceFeet: 5,
          hasLineOfEffect: true,
          attendance: "attended-willing",
        },
      }).rejectionCode,
    ).toBe("invalid-target-creature");

    expect(
      resolvePurifyFoodAndDrink({
        commandId: "cmd-pf-potion",
        castId: "cast-pf-p",
        contextVersion: 1,
        hostRevision: 10,
        caster: cleric13,
        clock: makeAuthoritativeClock(10, 1),
        target: {
          targetId: "potion-clw",
          labelPt: "Poção mágica",
          modelPresent: true,
          category: "magic-potion",
          volumeCubicFeet: 0.05,
          distanceFeet: 5,
          hasLineOfEffect: true,
          attendance: "unattended-nonmagical",
        },
      }).rejectionCode,
    ).toBe("invalid-target-magic-potion");

    expect(
      resolvePurifyFoodAndDrink({
        commandId: "cmd-pf-nomodel",
        castId: "cast-pf-nm",
        contextVersion: 1,
        hostRevision: 10,
        caster: cleric13,
        clock: makeAuthoritativeClock(10, 1),
        target: null,
      }).status,
    ).toBe("gm-adjudication-required");
  });

  it("exige ledger autoritativo selado para continuação, impede reuso entre casts/outcomes e aplica 20/1 natural somente no Vontade (não na RM)", () => {
    const cleric13 = makeSyntheticCleric13Caster("purify-food-and-drink"); // CD = 10 + 0 + 5 = 15
    const enemyFlask = {
      targetId: "flask-unholy-01",
      labelPt: "Frasco de água profana",
      modelPresent: true,
      category: "unholy-water" as const,
      volumeCubicFeet: 0.1,
      distanceFeet: 10,
      hasLineOfEffect: true,
      attendance: "attended-unwilling" as const,
      bearerActorId: "enemy-cultist-1",
      bearerActorName: "Cultista Sintético",
      objectWillSaveBonus: 20, // +20 contra CD 15: nat 1 DEVE falhar!
      spellResistance: 35, // CL 13 + nat 20 = 33 < 35: nat 20 em RM NÃO passa!
    };

    // 1) Forjar isRollContinuation: true sem ledger -> RECUSADO!
    const forgedBool = resolvePurifyFoodAndDrink({
      commandId: "cmd-pf-forge-bool",
      castId: "cast-pf-u1",
      contextVersion: 5,
      hostRevision: 50,
      caster: makeSyntheticCleric13Caster("purify-food-and-drink", { hasSpellSlotAvailable: false }),
      clock: makeAuthoritativeClock(300, 5),
      target: enemyFlask,
      isRollContinuation: true,
    });
    expect(forgedBool.status).toBe("rejected");
    expect(forgedBool.rejectionCode).toBe("missing-authoritative-slot-ledger");
    expect(forgedBool.slotCostDelta).toBe(0);

    // 2) Passo 1 legítimo -> emite pedido de RM vinculado ao castId e debita 1 slot
    const step1 = resolvePurifyFoodAndDrink({
      commandId: "cmd-pf-u1-s1",
      castId: "cast-pf-u1",
      contextVersion: 5,
      hostRevision: 50,
      caster: cleric13,
      clock: makeAuthoritativeClock(300, 5),
      target: enemyFlask,
    });
    expect(step1.status).toBe("awaiting-rolls");
    expect(step1.slotCostDelta).toBe(1);
    const srReq = step1.rollRequests[0]!;
    expect(srReq.kind).toBe("spell-resistance");
    expect(srReq.castId).toBe("cast-pf-u1");

    // 3) Ledger plano (não selado) -> RECUSADO!
    const forgedLedger = {
      __r1SlotLedgerBrand: "server-authoritative-slot-ledger",
      ledgerId: "fake-ledger",
      castId: "cast-pf-u1",
      spellId: "purify-food-and-drink",
      casterId: cleric13.casterId,
      preparedOccurrenceId: cleric13.preparedOccurrenceId,
      casterClassList: cleric13.casterClassList,
      preparedCircle: cleric13.preparedCircle,
      targetRefId: enemyFlask.targetId,
      slotDebited: true,
      debitedAtGameSeconds: 300,
      contextVersion: 5,
      hostRevision: 50,
      pendingRequestIds: [srReq.requestId],
      consumedOutcomeIds: [],
      finalized: false,
    } as unknown as R1AuthoritativeSlotDebitLedger;

    expect(
      resolvePurifyFoodAndDrink({
        commandId: "cmd-pf-forge-ledger",
        castId: "cast-pf-u1",
        contextVersion: 5,
        hostRevision: 50,
        caster: cleric13,
        clock: makeAuthoritativeClock(300, 5),
        target: enemyFlask,
        continuationLedger: forgedLedger,
        authoritativeRollOutcomes: [makeStubAuthoritativeRollOutcome(srReq, 20, 300)],
      }).rejectionCode,
    ).toBe("unverified-continuation-ledger");

    // 4) RM 35 com CL 13 e nat 20 (total 33 < 35) -> FALHA em superar RM (sem sucesso automático em 20 natural!)
    const ledgerAfterStep1 = makeStubSlotDebitLedger({
      ledgerId: "ledger-u1-1",
      castId: "cast-pf-u1",
      spellId: "purify-food-and-drink",
      casterId: cleric13.casterId,
      preparedOccurrenceId: cleric13.preparedOccurrenceId,
      casterClassList: cleric13.casterClassList,
      preparedCircle: cleric13.preparedCircle,
      targetRefId: enemyFlask.targetId,
      debitedAtGameSeconds: 300,
      contextVersion: 5,
      hostRevision: 50,
      pendingRequestIds: [srReq.requestId],
    });
    const srNat20Fail = makeStubAuthoritativeRollOutcome(srReq, 20, 300);
    const srResisted = resolvePurifyFoodAndDrink({
      commandId: "cmd-pf-u1-sr20",
      castId: "cast-pf-u1",
      contextVersion: 5,
      hostRevision: 50,
      caster: makeSyntheticCleric13Caster("purify-food-and-drink", { hasSpellSlotAvailable: false }),
      clock: makeAuthoritativeClock(300, 5),
      target: enemyFlask,
      continuationLedger: ledgerAfterStep1,
      authoritativeRollOutcomes: [srNat20Fail],
    });
    expect(srResisted.status).toBe("resolved");
    expect(srResisted.slotCostDelta).toBe(0);
    expect(srResisted.castFinalized).toBe(true);
    expect(srResisted.playerView.outcomeKind).toBe("resisted-by-spell-resistance");
    expect(srResisted.newlyConsumedOutcomeIds).toEqual([srNat20Fail.outcomeId]);

    // 5) Novo cast (cast-pf-u2) com RM 18: SR passa, depois Vontade com bônus +20 rola nat 1 -> FALHA automaticamente!
    const flaskSr18 = { ...enemyFlask, spellResistance: 18 };
    const u2s1 = resolvePurifyFoodAndDrink({
      commandId: "cmd-pf-u2-s1",
      castId: "cast-pf-u2",
      contextVersion: 6,
      hostRevision: 51,
      caster: cleric13,
      clock: makeAuthoritativeClock(310, 6),
      target: flaskSr18,
    });
    const u2SrReq = u2s1.rollRequests[0]!;
    const u2Ledger1 = makeStubSlotDebitLedger({
      ledgerId: "ledger-u2-1",
      castId: "cast-pf-u2",
      spellId: "purify-food-and-drink",
      casterId: cleric13.casterId,
      preparedOccurrenceId: cleric13.preparedOccurrenceId,
      casterClassList: cleric13.casterClassList,
      preparedCircle: cleric13.preparedCircle,
      targetRefId: flaskSr18.targetId,
      debitedAtGameSeconds: 310,
      contextVersion: 6,
      hostRevision: 51,
      pendingRequestIds: [u2SrReq.requestId],
    });

    // Tentar reaproveitar o outcome do cast-pf-u1 dentro do cast-pf-u2 -> RECUSADO!
    expect(
      resolvePurifyFoodAndDrink({
        commandId: "cmd-pf-cross-cast",
        castId: "cast-pf-u2",
        contextVersion: 6,
        hostRevision: 51,
        caster: cleric13,
        clock: makeAuthoritativeClock(310, 6),
        target: flaskSr18,
        continuationLedger: u2Ledger1,
        authoritativeRollOutcomes: [srNat20Fail],
      }).rejectionCode,
    ).toBe("missing-authoritative-roll-outcome");

    // RM passa (8 + 13 = 21 >= 18) -> emite pedido de Vontade
    const u2SrPass = makeStubAuthoritativeRollOutcome(u2SrReq, 8, 310);
    const u2s2 = resolvePurifyFoodAndDrink({
      commandId: "cmd-pf-u2-s2",
      castId: "cast-pf-u2",
      contextVersion: 6,
      hostRevision: 51,
      caster: makeSyntheticCleric13Caster("purify-food-and-drink", { hasSpellSlotAvailable: false }),
      clock: makeAuthoritativeClock(310, 6),
      target: flaskSr18,
      continuationLedger: u2Ledger1,
      authoritativeRollOutcomes: [u2SrPass],
    });
    expect(u2s2.status).toBe("awaiting-rolls");
    expect(u2s2.slotCostDelta).toBe(0);
    expect(u2s2.resolvedSubsteps?.spellResistancePassed).toBe(true);
    expect(u2s2.newlyConsumedOutcomeIds).toEqual([u2SrPass.outcomeId]);
    const u2WillReq = u2s2.rollRequests[0]!;
    expect(u2WillReq.kind).toBe("save");

    const u2Ledger2 = makeStubSlotDebitLedger({
      ledgerId: "ledger-u2-2",
      castId: "cast-pf-u2",
      spellId: "purify-food-and-drink",
      casterId: cleric13.casterId,
      preparedOccurrenceId: cleric13.preparedOccurrenceId,
      casterClassList: cleric13.casterClassList,
      preparedCircle: cleric13.preparedCircle,
      targetRefId: flaskSr18.targetId,
      debitedAtGameSeconds: 310,
      contextVersion: 6,
      hostRevision: 51,
      pendingRequestIds: [u2WillReq.requestId],
      consumedOutcomeIds: [u2SrPass.outcomeId],
      spellResistanceAlreadyPassed: true,
    });

    // Tentar reutilizar o outcomeId da RM no passo de Vontade -> RECUSADO (uso único)!
    const reusedSrOutcomeId = makeStubAuthoritativeRollOutcome(u2WillReq, 1, 310, {
      outcomeId: u2SrPass.outcomeId,
    });
    expect(
      resolvePurifyFoodAndDrink({
        commandId: "cmd-pf-u2-reuse-id",
        castId: "cast-pf-u2",
        contextVersion: 6,
        hostRevision: 51,
        caster: cleric13,
        clock: makeAuthoritativeClock(310, 6),
        target: flaskSr18,
        continuationLedger: u2Ledger2,
        authoritativeRollOutcomes: [reusedSrOutcomeId],
      }).rejectionCode,
    ).toBe("invalid-authoritative-roll-outcome");

    // Vontade bônus +20 vs CD 15 rolando NAT 1 (total 21) -> FALHA automática SRD 3.5 -> água profana estragada!
    const willNat1 = makeStubAuthoritativeRollOutcome(u2WillReq, 1, 310);
    const spoiledOnNat1 = resolvePurifyFoodAndDrink({
      commandId: "cmd-pf-u2-nat1",
      castId: "cast-pf-u2",
      contextVersion: 6,
      hostRevision: 51,
      caster: makeSyntheticCleric13Caster("purify-food-and-drink", { hasSpellSlotAvailable: false }),
      clock: makeAuthoritativeClock(310, 6),
      target: flaskSr18,
      continuationLedger: u2Ledger2,
      authoritativeRollOutcomes: [willNat1],
    });
    expect(spoiledOnNat1.status).toBe("resolved");
    expect(spoiledOnNat1.slotCostDelta).toBe(0);
    expect(spoiledOnNat1.castFinalized).toBe(true);
    expect(spoiledOnNat1.playerView.outcomeKind).toBe("spoiled-unholy-or-significant");
    expect(spoiledOnNat1.gmPrivateAudit.willSaveAutomaticResult).toBe("natural-1-save-failure");

    // Ledger já finalizado bloqueia dupla resolução
    const finalizedLedger = makeStubSlotDebitLedger({
      ledgerId: "ledger-u2-final",
      castId: "cast-pf-u2",
      spellId: "purify-food-and-drink",
      casterId: cleric13.casterId,
      preparedOccurrenceId: cleric13.preparedOccurrenceId,
      casterClassList: cleric13.casterClassList,
      preparedCircle: cleric13.preparedCircle,
      targetRefId: flaskSr18.targetId,
      debitedAtGameSeconds: 310,
      contextVersion: 6,
      hostRevision: 51,
      pendingRequestIds: [],
      consumedOutcomeIds: [u2SrPass.outcomeId, willNat1.outcomeId],
      spellResistanceAlreadyPassed: true,
      finalized: true,
    });
    expect(
      resolvePurifyFoodAndDrink({
        commandId: "cmd-pf-u2-double",
        castId: "cast-pf-u2",
        contextVersion: 6,
        hostRevision: 51,
        caster: cleric13,
        clock: makeAuthoritativeClock(310, 6),
        target: flaskSr18,
        continuationLedger: finalizedLedger,
      }).rejectionCode,
    ).toBe("cast-already-finalized");

    // Vontade bônus 0 vs CD 25 rolando NAT 20 (total 20) -> SUCESSO automático SRD 3.5 -> efeito anulado!
    const highDcCleric = makeSyntheticCleric13Caster("purify-food-and-drink", {
      spellcastingAbilityMod: 10,
      spellDcMiscBonus: 5, // CD = 10 + 0 + 10 + 5 = 25
    });
    const weakBearerFlask = {
      ...enemyFlask,
      spellResistance: 0,
      objectWillSaveBonus: 0,
    };
    const u3s1 = resolvePurifyFoodAndDrink({
      commandId: "cmd-pf-u3-s1",
      castId: "cast-pf-u3",
      contextVersion: 7,
      hostRevision: 52,
      caster: highDcCleric,
      clock: makeAuthoritativeClock(320, 7),
      target: weakBearerFlask,
    });
    const u3WillReq = u3s1.rollRequests[0]!;
    expect(u3WillReq.dc).toBe(25);
    const u3Ledger = makeStubSlotDebitLedger({
      ledgerId: "ledger-u3-1",
      castId: "cast-pf-u3",
      spellId: "purify-food-and-drink",
      casterId: highDcCleric.casterId,
      preparedOccurrenceId: highDcCleric.preparedOccurrenceId,
      casterClassList: highDcCleric.casterClassList,
      preparedCircle: highDcCleric.preparedCircle,
      targetRefId: weakBearerFlask.targetId,
      debitedAtGameSeconds: 320,
      contextVersion: 7,
      hostRevision: 52,
      pendingRequestIds: [u3WillReq.requestId],
    });
    const willNat20 = makeStubAuthoritativeRollOutcome(u3WillReq, 20, 320);
    const negatedOnNat20 = resolvePurifyFoodAndDrink({
      commandId: "cmd-pf-u3-nat20",
      castId: "cast-pf-u3",
      contextVersion: 7,
      hostRevision: 52,
      caster: highDcCleric,
      clock: makeAuthoritativeClock(320, 7),
      target: weakBearerFlask,
      continuationLedger: u3Ledger,
      authoritativeRollOutcomes: [willNat20],
    });
    expect(negatedOnNat20.status).toBe("resolved");
    expect(negatedOnNat20.playerView.outcomeKind).toBe("negated-by-will-save");
    expect(negatedOnNat20.gmPrivateAudit.willSaveAutomaticResult).toBe("natural-20-save-success");

    const cancelled = cancelPurifyFoodAndDrink({
      commandId: "cmd-pf-cancel",
      castId: "cast-pf-cancel",
      contextVersion: 8,
      hostRevision: 53,
      caster: cleric13,
      clock: makeAuthoritativeClock(325, 8),
    });
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.slotCostDelta).toBe(0);
  });
});

describe("R1 Expansão secundária (Detect Poison & Create Water) e Contrato de Adapter Puro", () => {
  it("resolve Detectar Veneno com alvo selado, ledger de continuação e fallback SAB -> Ofícios (alquimia) CD 20", () => {
    const druid8 = makeSyntheticDruid8Caster("detect-poison");

    const gobletLead = createServerAuthorizedPoisonTarget({
      targetId: "goblet-lead",
      labelPt: "Cálice metálico",
      targetKind: "object",
      accessScope: "authorized-target",
      hasPoisonMetadata: true,
      isPoisonedOrPoisonous: true,
      exactPoisonNamePt: "Extrato de Lótus Negra",
      distanceFeet: 20,
      hasLineOfEffect: true,
      barriers: [{ id: "lead-lining", material: "lead", thicknessInches: 0.05 }],
    });
    const hiddenByLead = resolveDetectPoison({
      commandId: "cmd-dp-lead",
      castId: "cast-dp-lead",
      contextVersion: 1,
      hostRevision: 10,
      caster: druid8,
      clock: makeAuthoritativeClock(50, 1),
      target: gobletLead,
    });
    expect(hiddenByLead.playerView.poisonDetected).toBe(false);
    expect(JSON.stringify(hiddenByLead.playerView)).not.toContain("Lótus");

    const poisonedTarget = createServerAuthorizedPoisonTarget({
      targetId: "goblet-open",
      labelPt: "Taça de vinho",
      targetKind: "object",
      accessScope: "authorized-target",
      hasPoisonMetadata: true,
      isPoisonedOrPoisonous: true,
      exactPoisonNamePt: "Arsênico",
      distanceFeet: 45,
      hasLineOfEffect: true,
    });

    const step1 = resolveDetectPoison({
      commandId: "cmd-dp-1",
      castId: "cast-dp-1",
      contextVersion: 2,
      hostRevision: 11,
      caster: druid8,
      clock: makeAuthoritativeClock(60, 2),
      target: poisonedTarget,
      identifyPreference: "wisdom-first",
    });
    expect(step1.status).toBe("awaiting-rolls");
    expect(step1.slotCostDelta).toBe(1);
    const wisReq = step1.rollRequests[0]!;

    const dpLedger1 = makeStubSlotDebitLedger({
      ledgerId: "dp-ledger-1",
      castId: "cast-dp-1",
      spellId: "detect-poison",
      casterId: druid8.casterId,
      preparedOccurrenceId: druid8.preparedOccurrenceId,
      casterClassList: druid8.casterClassList,
      preparedCircle: druid8.preparedCircle,
      targetRefId: poisonedTarget.targetId,
      debitedAtGameSeconds: 60,
      contextVersion: 2,
      hostRevision: 11,
      pendingRequestIds: [wisReq.requestId],
    });
    const wisFail = makeStubAuthoritativeRollOutcome(wisReq, 10, 60);
    const step2 = resolveDetectPoison({
      commandId: "cmd-dp-2",
      castId: "cast-dp-1",
      contextVersion: 2,
      hostRevision: 11,
      caster: makeSyntheticDruid8Caster("detect-poison", { hasSpellSlotAvailable: false }),
      clock: makeAuthoritativeClock(60, 2),
      target: poisonedTarget,
      identifyPreference: "wisdom-first",
      continuationLedger: dpLedger1,
      authoritativeRollOutcomes: [wisFail],
    });
    expect(step2.status).toBe("awaiting-rolls");
    expect(step2.slotCostDelta).toBe(0);
    expect(step2.resolvedSubsteps?.wisdomCheckFailed).toBe(true);
    const craftReq = step2.rollRequests[0]!;

    const dpLedger2 = makeStubSlotDebitLedger({
      ledgerId: "dp-ledger-2",
      castId: "cast-dp-1",
      spellId: "detect-poison",
      casterId: druid8.casterId,
      preparedOccurrenceId: druid8.preparedOccurrenceId,
      casterClassList: druid8.casterClassList,
      preparedCircle: druid8.preparedCircle,
      targetRefId: poisonedTarget.targetId,
      debitedAtGameSeconds: 60,
      contextVersion: 2,
      hostRevision: 11,
      pendingRequestIds: [craftReq.requestId],
      consumedOutcomeIds: [wisFail.outcomeId],
      wisdomCheckAlreadyFailed: true,
    });
    const craftPass = makeStubAuthoritativeRollOutcome(craftReq, 16, 60);
    const step3 = resolveDetectPoison({
      commandId: "cmd-dp-3",
      castId: "cast-dp-1",
      contextVersion: 2,
      hostRevision: 11,
      caster: makeSyntheticDruid8Caster("detect-poison", { hasSpellSlotAvailable: false }),
      clock: makeAuthoritativeClock(60, 2),
      target: poisonedTarget,
      identifyPreference: "wisdom-first",
      continuationLedger: dpLedger2,
      authoritativeRollOutcomes: [craftPass],
    });
    expect(step3.status).toBe("resolved");
    expect(step3.castFinalized).toBe(true);
    expect(step3.playerView.identifiedPoisonNamePt).toBe("Arsênico");
  });

  it("resolve Criar Água (2 gal/NC), proíbe dentro de criatura e despacha via contrato de adapter puro", () => {
    const cleric13 = makeSyntheticCleric13Caster("create-water");
    expect(
      resolveCreateWater({
        commandId: "cmd-cw-c",
        castId: "cast-cw-c",
        contextVersion: 1,
        hostRevision: 10,
        caster: cleric13,
        clock: makeAuthoritativeClock(10, 1),
        destination: {
          destinationId: "enemy-lungs",
          labelPt: "Interior de criatura",
          modelPresent: true,
          insideCreature: true,
          hasLineOfEffect: true,
          distanceFeet: 10,
        },
      }).rejectionCode,
    ).toBe("conjuration-inside-creature-forbidden");

    const adapter = createR1PureUtilityAdapter();
    expect(adapter.status.runtimeRegistered).toBe(false);
    expect(adapter.status.catalogPromoted).toBe(false);

    const input = {
      commandId: "cmd-cw-ok",
      castId: "cast-cw-ok",
      contextVersion: 1,
      hostRevision: 10,
      caster: cleric13,
      clock: makeAuthoritativeClock(10, 1),
      destination: {
        destinationId: "camp-cask",
        labelPt: "Tonel vazio",
        modelPresent: true,
        insideCreature: false,
        hasLineOfEffect: true,
        distanceFeet: 55,
        receptacleCapacityGallons: 30,
        dispersionMultiplier: 2,
      },
    };
    const direct = resolveCreateWater(input);
    const viaAdapter = adapter.evaluate({ kind: "create-water:resolve", input });
    const viaDispatch = dispatchR1UtilityProposal({ kind: "create-water:resolve", input });
    expect(direct.playerView.createdGallons).toBe(26);
    expect(viaAdapter).toEqual(direct);
    expect(viaDispatch).toEqual(direct);
  });
});
