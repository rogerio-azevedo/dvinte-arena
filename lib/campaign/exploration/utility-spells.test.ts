import { describe, expect, test } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { createInitialJourneyClock, createInitialJourneyResources, JOURNEY_RESOURCES_VERSION } from "@/lib/campaign/journey-resources";
import { parseCampaignSave } from "@/lib/campaign/storage";
import { VALDORIA_CHAPTERS } from "@/lib/campaign/valdoria";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import { initialHeroVitals } from "@/lib/game/gm-campaign/engine";
import { transition, projectCoopStateForPlayer } from "@/lib/server/campaign/rules";
import { R1_INTEGRATION_STATUS } from "@/lib/rules/spells/r1-utility";
import type { CharacterBuild } from "@/lib/rules/types";
import {
  listHeroOwnedPurifySupplies,
  listHeroOwnedScrollInscriptions,
} from "./utility-spells-catalog";
import {
  advanceExplorationDetectMagic,
  canUseExplorationUtilitySpells,
  cancelExplorationDetectMagic,
  castExplorationPurifyFood,
  castExplorationDetectPoison,
  evaluateExplorationReadMagic,
  listExplorationUtilitySpellOptions,
  projectExplorationUtilityForViewer,
  recordAuthoritativeOwnSupplyContamination,
  resolveExplorationUtilityRoll,
  sanitizeExplorationUtilityStateForViewer,
  startExplorationDetectMagic,
  startExplorationReadMagic,
} from "./utility-spells";

const NOW = "2026-12-26T20:00:00.000Z";
const NOW_MS = Date.parse(NOW);

function makeSyntheticCleric13(overrides: Partial<CharacterBuild> = {}): CharacterBuild {
  const base = generateCharacter({ level: 13, classId: "cleric", seed: 4101 });
  return {
    ...base,
    id: "synth-cleric-13",
    ownerId: "user-cleric",
    name: "Clérigo Sintético NC13",
    alignment: "NB",
    deityId: "pelor",
    domains: ["domain:sun", "domain:good"],
    skillRanks: { ...(base.skillRanks ?? {}), spellcraft: 12 },
    bag: ["spell-component-pouch", "waterskin", "scroll-arcane-fireball-cl5"],
    grimoire: {
      ...(base.grimoire ?? {}),
      preparedSpells: {
        "0": ["detect-magic", "read-magic", "purify-food-and-drink", "purify-food-and-drink"],
        "1": ["bless", "cure-light-wounds"],
      },
    },
    ...overrides,
  };
}

function makeSyntheticDruid8(overrides: Partial<CharacterBuild> = {}): CharacterBuild {
  const base = generateCharacter({ level: 8, classId: "druid", seed: 4102 });
  return {
    ...base,
    id: "synth-druid-8",
    ownerId: "user-druid",
    name: "Druida Sintética NC8",
    alignment: "N",
    skillRanks: { ...(base.skillRanks ?? {}), spellcraft: 8 },
    bag: ["crystal-prism", "rations", "scroll-divine-cure-light-wounds-cl1"],
    grimoire: {
      ...(base.grimoire ?? {}),
      preparedSpells: {
        "0": ["detect-magic", "read-magic", "purify-food-and-drink", "purify-food-and-drink"],
        "1": ["entangle"],
      },
    },
    ...overrides,
  };
}

function makeSyntheticPaladin6(overrides: Partial<CharacterBuild> = {}): CharacterBuild {
  const base = generateCharacter({ level: 6, classId: "paladin", seed: 4103 });
  return {
    ...base,
    id: "synth-paladin-6",
    ownerId: "user-paladin",
    name: "Paladino Sintético NC6",
    alignment: "LB",
    baseScores: { ...base.baseScores, wis: 14 },
    bag: ["crystal-prism"],
    grimoire: {
      ...(base.grimoire ?? {}),
      preparedSpells: {
        "1": ["read-magic"],
      },
    },
    ...overrides,
  };
}

function makeStorySave(params: {
  party: CharacterBuild[];
  chapterId?: string;
  stageId?: string;
  phase?: CampaignSaveV1["phase"];
  withClock?: boolean;
  journeyEvents?: string[];
}): CampaignSaveV1 {
  const chapterId = params.chapterId ?? "ch04-cripta-sem-descanso";
  const stageId = params.stageId ?? "crypt-riddle";
  const idx = VALDORIA_CHAPTERS.findIndex((c) => c.id === chapterId);
  const completedChapterIds = idx > 0 ? VALDORIA_CHAPTERS.slice(0, idx).map((c) => c.id) : [];
  return {
    schemaVersion: 1,
    mode: "local-pilot",
    campaignId: "valdoria",
    revision: 1,
    updatedAt: NOW,
    phase: params.phase ?? "chapter_scene",
    activeChapterId: chapterId,
    prologueCompleted: true,
    party: params.party,
    completedChapterIds,
    claimedRewards: {},
    journeys: {
      [chapterId]: {
        chapterId,
        stageId,
        completed: false,
        completedStageIds: [],
        choices: {},
        events: params.journeyEvents ?? [],
        encounterAttempts: {},
        rewards: {},
      },
    },
    journeyResourcesVersion: JOURNEY_RESOURCES_VERSION,
    ...(params.withClock === false ? {} : { journeyClock: createInitialJourneyClock() }),
    journeyResources: createInitialJourneyResources(),
    partyVitals: Object.fromEntries(
      params.party.map((h) => [h.id, initialHeroVitals(h, NOW)]),
    ),
    settings: { version: 1, difficulty: "adventurer", startingLevel: 13 },
    checkpoint: null,
    activeCombat: null,
    chapterAttempts: {},
    lastEncounterSummary: null,
  };
}

describe("Runtime real de exploração · utilitárias R1 (Detectar Magia, Ler Magias, Purificar Alimentos)", () => {
  test("governança: não marca catálogo promovido nem altera R1_INTEGRATION_STATUS", () => {
    expect(R1_INTEGRATION_STATUS.catalogPromoted).toBe(false);
    expect(R1_INTEGRATION_STATUS.runtimeRegistered).toBe(false);
  });

  test("gates OOC/combate/relógio oficial ausente e elegibilidade (foco prisma + Forma Selvagem)", () => {
    const cleric = makeSyntheticCleric13();
    const druidNoFocus = makeSyntheticDruid8({ bag: [] });
    const saveNoClock = makeStorySave({ party: [cleric, druidNoFocus], withClock: false });

    const clockGate = canUseExplorationUtilitySpells(saveNoClock, cleric.id);
    expect(clockGate.allowed).toBe(false);
    expect(clockGate.code).toBe("missing-journey-clock");
    expect(() =>
      startExplorationDetectMagic(saveNoClock, { heroId: cleric.id, coneFacingDeg: 0 }, NOW),
    ).toThrow(/Relógio oficial da Jornada ausente/i);

    const combatSave = makeStorySave({ party: [cleric], phase: "combat" });
    const combatGate = canUseExplorationUtilitySpells(combatSave, cleric.id);
    expect(combatGate.allowed).toBe(false);
    expect(combatGate.code).toBe("phase-blocked");

    const okSave = makeStorySave({ party: [cleric, druidNoFocus] });
    const druidOpts = listExplorationUtilitySpellOptions(okSave, druidNoFocus.id);
    const readOpt = druidOpts.find((o) => o.spellId === "read-magic");
    expect(readOpt?.eligible).toBe(false);
    expect(readOpt?.blockedReasonPt).toMatch(/prisma|foco/i);

    // Forma Selvagem sem Magia Natural bloqueia; com Magia Natural libera
    const wsVitals = initialHeroVitals(druidNoFocus, NOW);
    wsVitals.activeTransformation = {
      activationId: "ws-test-1",
      formRevision: 1,
      sourceKind: "wild-shape",
      sourceLabelPt: "Forma Selvagem",
      formId: "wolf",
      formNamePt: "Lobo",
      formType: "Animal",
      formHd: 2,
      catalogRevision: "1",
      totalDurationSeconds: 28_800,
      remainingDurationSeconds: 28_800,
      startedRound: 1,
      canVoluntarilyRevert: true,
      equipmentMelds: true,
      allowsNormalSpellcasting: false,
      initialHealApplied: true,
      dispellable: false,
      sourceLevel: 8,
      visualAssetStatus: "fallback",
      baseSnapshot: {
        size: "medium",
        reachFeet: 5,
        speed: 30,
        abilities: druidNoFocus.baseScores,
        saves: { fort: 6, ref: 3, will: 8 },
        armorBonus: 0,
        shieldBonus: 0,
        naturalArmor: 0,
        maxDex: null,
        attacks: [],
      },
    };
    const wsSave: CampaignSaveV1 = {
      ...okSave,
      partyVitals: { ...okSave.partyVitals, [druidNoFocus.id]: wsVitals },
    };
    const wsDetectOpt = listExplorationUtilitySpellOptions(wsSave, druidNoFocus.id).find(
      (o) => o.spellId === "detect-magic",
    );
    expect(wsDetectOpt?.eligible).toBe(false);
    expect(wsDetectOpt?.blockedReasonPt).toMatch(/Magia Natural|Natural Spell/i);

    const druidNatural = makeSyntheticDruid8({
      feats: [...druidNoFocus.feats, "natural-spell"],
    });
    const wsNaturalSave = makeStorySave({ party: [druidNatural] });
    wsNaturalSave.partyVitals![druidNatural.id]!.activeTransformation = wsVitals.activeTransformation;
    expect(
      listExplorationUtilitySpellOptions(wsNaturalSave, druidNatural.id).find(
        (o) => o.spellId === "detect-magic",
      )?.eligible,
    ).toBe(true);
  });

  test("Detectar Magia: 1→2→3 rodadas no relógio oficial, barreiras/fog sem vazamento, Spellcraft sem re-rolar, invalidação e dissipar (D)", () => {
    const cleric = makeSyntheticCleric13();
    const druid = makeSyntheticDruid8();
    const save0 = makeStorySave({
      party: [cleric, druid],
      chapterId: "ch04-cripta-sem-descanso",
      stageId: "crypt-riddle",
    });

    // Rodada 1: debita exatamente 1 preparo e avança +6s no relógio oficial
    const r1 = startExplorationDetectMagic(
      save0,
      { heroId: cleric.id, coneFacingDeg: 0, nowMs: NOW_MS },
      NOW,
    );
    expect(r1.result.slotCostDelta).toBe(1);
    expect(r1.result.playerView.studyRound).toBe(1);
    expect(r1.result.playerView.hasMagicalAuras).toBe(true);
    expect(r1.save.journeyClock?.elapsedSeconds).toBe(6);
    expect(r1.save.partyVitals?.[cleric.id]?.spentPreparedEntryIds?.length).toBe(1);

    // Visão de jogador NUNCA vaza chumbo ou fog não explorada; auditoria GM registra tudo
    const playerProj1 = projectExplorationUtilityForViewer(r1.save, {
      viewerRole: "player",
      viewerUserId: cleric.ownerId,
      viewerHeroId: cleric.id,
    });
    const serializedPlayer1 = JSON.stringify(playerProj1);
    expect(serializedPlayer1).not.toContain("crypt-lead-vault-secret");
    expect(serializedPlayer1).not.toContain("Ossuário oculto");
    expect(serializedPlayer1).not.toContain("chumbo");
    expect(serializedPlayer1).not.toContain("crypt-fog-hidden-stalker");
    expect(serializedPlayer1).not.toContain("Ameaça oculta");
    expect(playerProj1.gmPrivate).toBeUndefined();

    const otherPlayerProj = projectExplorationUtilityForViewer(r1.save, {
      viewerRole: "player",
      viewerUserId: druid.ownerId,
      viewerHeroId: druid.id,
    });
    expect(otherPlayerProj.activeDetectMagic).toBeNull();
    expect(otherPlayerProj.journal).toEqual([]);

    const gmProj1 = projectExplorationUtilityForViewer(r1.save, {
      viewerRole: "gm",
      viewerHeroId: cleric.id,
    });
    expect(
      gmProj1.gmPrivate?.detectMagicAudit?.candidateDispositions.some(
        (d) => d.candidateId === "crypt-lead-vault-secret" && d.disposition === "blocked-by-barrier",
      ),
    ).toBe(true);
    expect(
      gmProj1.gmPrivate?.detectMagicAudit?.candidateDispositions.some(
        (d) => d.candidateId === "crypt-fog-hidden-stalker" && d.disposition === "excluded-access-scope",
      ),
    ).toBe(true);

    // Rodada 2: sem custo de slot, +6s (total 12s), 2 auras (selo + cofre de madeira fina), mais forte moderada
    const r2 = advanceExplorationDetectMagic(
      r1.save,
      {
        heroId: cleric.id,
        expectedStateVersion: r1.result.nextState!.stateVersion,
        coneFacingDeg: 0,
        nowMs: NOW_MS + 6000,
      },
      NOW,
    );
    expect(r2.result.slotCostDelta).toBe(0);
    expect(r2.result.playerView.studyRound).toBe(2);
    expect(r2.result.playerView.auraCount).toBe(2);
    expect(r2.result.playerView.mostPotentAuraStrength).toBe("moderate");
    expect(r2.save.journeyClock?.elapsedSeconds).toBe(12);
    expect(r2.save.partyVitals?.[cleric.id]?.spentPreparedEntryIds?.length).toBe(1);

    // Rodada 3: congela snapshot, +6s (total 18s), 1 pedido de Spellcraft para o selo visível; cofre sem LoS não pede escola
    const r3 = advanceExplorationDetectMagic(
      r2.save,
      {
        heroId: cleric.id,
        expectedStateVersion: r2.result.nextState!.stateVersion,
        coneFacingDeg: 0,
        nowMs: NOW_MS + 12_000,
      },
      NOW,
    );
    expect(r3.result.slotCostDelta).toBe(0);
    expect(r3.result.playerView.studyRound).toBe(3);
    expect(r3.save.journeyClock?.elapsedSeconds).toBe(18);
    expect(r3.result.rollRequests).toHaveLength(1);
    expect(r3.result.playerView.auras?.find((a) => !a.inLineOfSight)?.schoolStatus).toBe(
      "not-in-line-of-sight",
    );

    const playerProj3 = projectExplorationUtilityForViewer(r3.save, {
      viewerRole: "player",
      viewerUserId: cleric.ownerId,
      viewerHeroId: cleric.id,
    });
    expect(playerProj3.pendingRolls).toHaveLength(1);
    // CD secreta (gm-only) e seed/binding nunca chegam ao jogador
    expect(playerProj3.pendingRolls[0]!.dc).toBeUndefined();
    expect(playerProj3.pendingRolls[0]!.binding).toBeUndefined();

    // Resolve Spellcraft uma única vez (canônico, sem pré-rolagem nem re-rolagem)
    const pendingRollId = r3.save.exploration!.utilitySpells!.pendingRolls[0]!.id;
    const afterRoll = resolveExplorationUtilityRoll(
      r3.save,
      {
        rollRequestId: pendingRollId,
        requesterUserId: cleric.ownerId,
        expectedRollVersion: 1,
        nowMs: NOW_MS + 13_000,
        testNaturalD20Override: 15, // 15 + spellcraftBonus >= DC 18
      },
      NOW,
    );
    const resolvedRoll = afterRoll.exploration!.utilitySpells!.resolvedRolls.find(
      (r) => r.id === pendingRollId,
    );
    expect(resolvedRoll?.status).toBe("resolved");
    expect(resolvedRoll?.result?.passed).toBe(true);
    expect(
      afterRoll.exploration!.utilitySpells!.activeDetectMagicByHero[cleric.id]!.lastPlayerView.auras?.find(
        (a) => a.inLineOfSight,
      )?.identifiedSchool,
    ).toBe("abjuration");

    // Re-invocar o mesmo rollRequestId é idempotente e não re-rola
    const replayRoll = resolveExplorationUtilityRoll(
      afterRoll,
      {
        rollRequestId: pendingRollId,
        requesterUserId: cleric.ownerId,
        nowMs: NOW_MS + 14_000,
        testNaturalD20Override: 1,
      },
      NOW,
    );
    expect(replayRoll).toBe(afterRoll);

    // Giro do cone reinicia estudo na 1ª rodada sem gastar novo slot
    const stateAfterRoll =
      afterRoll.exploration!.utilitySpells!.activeDetectMagicByHero[cleric.id]!.state;
    const rotated = advanceExplorationDetectMagic(
      afterRoll,
      {
        heroId: cleric.id,
        expectedStateVersion: stateAfterRoll.stateVersion,
        coneFacingDeg: 180,
        nowMs: NOW_MS + 18_000,
      },
      NOW,
    );
    expect(rotated.result.slotCostDelta).toBe(0);
    expect(rotated.result.playerView.studyRound).toBe(1);
    expect(rotated.result.playerView.hasMagicalAuras).toBe(false);

    // Dissipar (D) encerra sem custo extra
    const cancelled = cancelExplorationDetectMagic(
      rotated.save,
      {
        heroId: cleric.id,
        expectedStateVersion: rotated.result.nextState!.stateVersion,
        nowMs: NOW_MS + 19_000,
      },
      NOW,
    );
    expect(cancelled.result.slotCostDelta).toBe(0);
    expect(cancelled.result.nextState?.active).toBe(false);
    expect(cancelled.save.partyVitals?.[cleric.id]?.spentPreparedEntryIds?.length).toBe(1);
  });

  test("Detectar Magia: avanço de relógio externo invalida snapshot da 3ª rodada e mudança de cena encerra concentração", () => {
    const cleric = makeSyntheticCleric13();
    const save0 = makeStorySave({ party: [cleric] });
    const r1 = startExplorationDetectMagic(save0, { heroId: cleric.id, coneFacingDeg: 0, nowMs: NOW_MS }, NOW);
    const r2 = advanceExplorationDetectMagic(
      r1.save,
      { heroId: cleric.id, expectedStateVersion: r1.result.nextState!.stateVersion, coneFacingDeg: 0, nowMs: NOW_MS + 6000 },
      NOW,
    );
    const r3 = advanceExplorationDetectMagic(
      r2.save,
      { heroId: cleric.id, expectedStateVersion: r2.result.nextState!.stateVersion, coneFacingDeg: 0, nowMs: NOW_MS + 12_000 },
      NOW,
    );

    // Avança relógio oficial antes da rolagem -> snapshot invalidado!
    const drifted: CampaignSaveV1 = {
      ...r3.save,
      journeyClock: { ...r3.save.journeyClock!, elapsedSeconds: r3.save.journeyClock!.elapsedSeconds + 6 },
    };
    const rollId = drifted.exploration!.utilitySpells!.pendingRolls[0]!.id;
    const afterDrifted = resolveExplorationUtilityRoll(
      drifted,
      { rollRequestId: rollId, requesterUserId: cleric.ownerId, nowMs: NOW_MS + 15_000 },
      NOW,
    );
    expect(
      afterDrifted.exploration!.utilitySpells!.resolvedRolls.find((r) => r.id === rollId)?.cancelReason,
    ).toBe("snapshot-invalidated");

    // Mudança de cena/estágio invalida concentração ativa sem custo extra
    const movedScene: CampaignSaveV1 = {
      ...r1.save,
      activeChapterId: "ch09-passagem-inundada",
      journeys: {
        ...r1.save.journeys,
        "ch09-passagem-inundada": {
          chapterId: "ch09-passagem-inundada",
          stageId: "aqueduct-arrival",
          completed: false,
          completedStageIds: [],
          choices: {},
          events: [],
          encounterAttempts: {},
          rewards: {},
        },
      },
    };
    const invalidated = advanceExplorationDetectMagic(
      movedScene,
      { heroId: cleric.id, expectedStateVersion: r1.result.nextState!.stateVersion, coneFacingDeg: 0, nowMs: NOW_MS + 6000 },
      NOW,
    );
    expect(invalidated.result.status).toBe("cancelled");
    expect(invalidated.result.slotCostDelta).toBe(0);
    expect(invalidated.save.partyVitals?.[cleric.id]?.spentPreparedEntryIds?.length).toBe(1);
  });

  test("Ler Magias: Paladino círculo 1 (nunca 0), foco obrigatório, cena + pergaminho próprio, familiaridade permanente, sem Anyspell/aprender, glifo e pergaminho amaldiçoado sem vazamento", () => {
    // 1) Paladino nível 6 prepara Ler Magias no 1º círculo -> permitido; forjar círculo 0 -> rejeitado!
    const paladinOk = makeSyntheticPaladin6();
    const palSaveOk = makeStorySave({ party: [paladinOk] });
    const palStarted = startExplorationReadMagic(palSaveOk, { heroId: paladinOk.id }, NOW);
    expect(palStarted.result.slotCostDelta).toBe(1);
    expect(palStarted.result.playerView.active).toBe(true);

    const paladinCircle0 = makeSyntheticPaladin6({
      grimoire: { preparedSpells: { "0": ["read-magic"] } },
    });
    const palSaveBad = makeStorySave({ party: [paladinCircle0] });
    expect(() => startExplorationReadMagic(palSaveBad, { heroId: paladinCircle0.id }, NOW)).toThrow();

    // 2) Clérigo 13 + Druida 8 na cripta
    const cleric = makeSyntheticCleric13();
    const druid = makeSyntheticDruid8();
    const save0 = makeStorySave({
      party: [cleric, druid],
      chapterId: "ch04-cripta-sem-descanso",
      stageId: "crypt-riddle",
    });

    const rmStart = startExplorationReadMagic(save0, { heroId: cleric.id }, NOW);
    expect(rmStart.result.slotCostDelta).toBe(1);
    expect(rmStart.save.journeyClock?.elapsedSeconds).toBe(6);

    // Decifra inscrição da laje (+60s leitura = 66s) e registra familiaridade permanente
    const slab = evaluateExplorationReadMagic(
      rmStart.save,
      { heroId: cleric.id, inscriptionId: "crypt-rite-slab-inscription", nowMs: NOW_MS + 6000 },
      NOW,
    );
    expect(slab.result.status).toBe("resolved");
    expect(slab.result.playerView.deciphered).toBe(true);
    expect(slab.result.playerView.invariants).toEqual({
      grantsLearnedSpell: false,
      grantsSpellbookCopy: false,
      grantsAnyspellEligibility: false,
      substitutesSpellcraft: false,
      grantsScrollUseAuthorization: false,
    });
    expect(slab.save.journeyClock?.elapsedSeconds).toBe(66);
    expect(slab.save.exploration?.utilitySpells?.knownInscriptionsByHero[cleric.id]).toContain(
      "crypt-rite-slab-inscription",
    );

    // Lê pergaminho PRÓPRIO sem aprender magia nem tocar grimório/Anyspell
    const ownScrollId = `own-bag-scroll:${cleric.id}:scroll-arcane-fireball-cl5`;
    const ownScroll = evaluateExplorationReadMagic(
      slab.save,
      { heroId: cleric.id, inscriptionId: ownScrollId, nowMs: NOW_MS + 7000 },
      NOW,
    );
    expect(ownScroll.result.playerView.deciphered).toBe(true);
    expect(ownScroll.result.playerView.invariants.grantsAnyspellEligibility).toBe(false);
    expect(ownScroll.save.party.find((h) => h.id === cleric.id)?.grimoire).toEqual(cleric.grimoire);

    // Recusa ler pergaminho do inventário de OUTRO herói (Druida)
    const otherScrollId = `own-bag-scroll:${druid.id}:scroll-divine-cure-light-wounds-cl1`;
    expect(() =>
      evaluateExplorationReadMagic(
        ownScroll.save,
        { heroId: cleric.id, inscriptionId: otherScrollId, nowMs: NOW_MS + 8000 },
        NOW,
      ),
    ).toThrow(/inacessível|inexistente/i);

    // Familiaridade pessoal funciona mesmo após expiração de Ler Magias sem gastar novo slot
    const afterExpiry: CampaignSaveV1 = {
      ...ownScroll.save,
      journeyClock: { ...ownScroll.save.journeyClock!, elapsedSeconds: 90_000 },
    };
    const famRead = evaluateExplorationReadMagic(
      afterExpiry,
      { heroId: cleric.id, inscriptionId: "crypt-rite-slab-inscription", nowMs: NOW_MS + 90_000_000 },
      NOW,
    );
    expect(famRead.result.playerView.deciphered).toBe(true);
    expect(famRead.result.playerView.usedPriorFamiliarity).toBe(true);
    expect(famRead.result.slotCostDelta).toBe(0);

    // Glifo de proteção pede Spellcraft (CD 13 gm-only) e não desarma armadilha
    const glyphEval = evaluateExplorationReadMagic(
      rmStart.save,
      { heroId: cleric.id, inscriptionId: "crypt-ward-glyph-01", nowMs: NOW_MS + 9000 },
      NOW,
    );
    expect(glyphEval.result.status).toBe("awaiting-rolls");
    const glyphRollId = glyphEval.save.exploration!.utilitySpells!.pendingRolls[0]!.id;
    const afterGlyphRoll = resolveExplorationUtilityRoll(
      glyphEval.save,
      {
        rollRequestId: glyphRollId,
        requesterUserId: cleric.ownerId,
        nowMs: NOW_MS + 10_000,
        testNaturalD20Override: 10,
      },
      NOW,
    );
    expect(
      afterGlyphRoll.exploration!.utilitySpells!.lastReadMagicViewByHero?.[cleric.id]?.disarmedOrBypassed,
    ).toBe(false);

    // Pergaminho amaldiçoado desbloqueado dispara adjudicação GM sem vazar "cursed" no DTO do jogador
    const unlockedCursedSave = makeStorySave({
      party: [cleric],
      journeyEvents: ["crypt-altar-unlocked"],
    });
    const rmCursedStart = startExplorationReadMagic(unlockedCursedSave, { heroId: cleric.id }, NOW);
    const cursedEval = evaluateExplorationReadMagic(
      rmCursedStart.save,
      { heroId: cleric.id, inscriptionId: "crypt-altar-sealed-scroll", nowMs: NOW_MS + 11_000 },
      NOW,
    );
    expect(cursedEval.result.status).toBe("gm-adjudication-required");
    const playerDtoCursed = projectExplorationUtilityForViewer(cursedEval.save, {
      viewerRole: "player",
      viewerUserId: cleric.ownerId,
      viewerHeroId: cleric.id,
    });
    const playerJson = JSON.stringify(playerDtoCursed);
    expect(playerJson).not.toContain("cursed-scroll");
    expect(playerJson).not.toContain("maldição");
    expect(playerJson).not.toContain("Dispara maldição");
  });

  test("Purificar Alimentos: volume parcial vs integral, inventário próprio, falta de volume -> manual sem gastar slot, RM + Vontade (nat 20/nat 1) com débito único e persistência pós-reload", () => {
    const cleric = makeSyntheticCleric13();
    const druid = makeSyntheticDruid8();
    const save0 = makeStorySave({
      party: [cleric, druid],
      chapterId: "ch09-passagem-inundada",
      stageId: "aqueduct-arrival",
    });

    // 1) Tonel sem metadado de volume -> fluxo manual honesto, ZERO slot gasto, ZERO tempo avançado
    const unmodeled = castExplorationPurifyFood(
      save0,
      { heroId: druid.id, targetId: "aqueduct-unmodeled-barrel", nowMs: NOW_MS },
      NOW,
    );
    expect(unmodeled.result.status).toBe("gm-adjudication-required");
    expect(unmodeled.result.slotCostDelta).toBe(0);
    expect(unmodeled.save.journeyClock?.elapsedSeconds).toBe(0);
    expect(unmodeled.save.partyVitals?.[druid.id]?.spentPreparedEntryIds ?? []).toHaveLength(0);

    // 2) Reservatório de 10 pés cúbicos: Druida NC 8 purifica 8 pés cúbicos parciais (restam 2)
    const partial = castExplorationPurifyFood(
      unmodeled.save,
      { heroId: druid.id, targetId: "aqueduct-contaminated-basin", allowPartialVolume: true, nowMs: NOW_MS },
      NOW,
    );
    expect(partial.result.status).toBe("resolved");
    expect(partial.result.slotCostDelta).toBe(1);
    expect(partial.result.playerView.purifiedVolumeCubicFeet).toBe(8);
    expect(partial.result.playerView.remainingUntreatedCubicFeet).toBe(2);
    expect(partial.result.playerView.invariants.healsCreature).toBe(false);
    expect(partial.result.playerView.invariants.affectsMagicPotions).toBe(false);
    expect(partial.save.journeyClock?.elapsedSeconds).toBe(6);

    // Clérigo NC 13 em save limpo purifica integralmente os 10 pés cúbicos
    const fullCleric = castExplorationPurifyFood(
      save0,
      { heroId: cleric.id, targetId: "aqueduct-contaminated-basin", nowMs: NOW_MS },
      NOW,
    );
    expect(fullCleric.result.playerView.purifiedVolumeCubicFeet).toBe(10);
    expect(fullCleric.result.playerView.remainingUntreatedCubicFeet).toBe(0);

    // 3) Frasco de água profana retido (RM 18 + Vontade +6): débito único de slot + RM + Vontade nat 1 (falha auto) e nat 20 (sucesso auto)
    const unholyCast = castExplorationPurifyFood(
      save0,
      { heroId: cleric.id, targetId: "aqueduct-unholy-vial-cultist", nowMs: NOW_MS },
      NOW,
    );
    expect(unholyCast.result.status).toBe("awaiting-rolls");
    expect(unholyCast.result.slotCostDelta).toBe(1);
    expect(unholyCast.save.partyVitals?.[cleric.id]?.spentPreparedEntryIds).toHaveLength(1);

    // Supera RM (d20=10 + CL 13 = 23 >= 18) -> enfileira Vontade sem cobrar slot adicional
    const srRollId = unholyCast.save.exploration!.utilitySpells!.pendingRolls[0]!.id;
    const afterSr = resolveExplorationUtilityRoll(
      unholyCast.save,
      {
        rollRequestId: srRollId,
        requesterUserId: cleric.ownerId,
        nowMs: NOW_MS + 2000,
        testNaturalD20Override: 10,
      },
      NOW,
    );
    expect(afterSr.partyVitals?.[cleric.id]?.spentPreparedEntryIds).toHaveLength(1);
    const willRoll = afterSr.exploration!.utilitySpells!.pendingRolls[0]!;
    expect(willRoll.kind).toBe("save");

    // Ramo A: Vontade nat 1 falha automaticamente -> água profana estragada
    const willNat1 = resolveExplorationUtilityRoll(
      afterSr,
      {
        rollRequestId: willRoll.id,
        requesterUserId: cleric.ownerId,
        nowMs: NOW_MS + 3000,
        testNaturalD20Override: 1,
      },
      NOW,
    );
    expect(
      willNat1.exploration!.utilitySpells!.purifiedTargetsByKey[
        "ch09-passagem-inundada:aqueduct-arrival::aqueduct-unholy-vial-cultist"
      ]?.outcomeKind,
    ).toBe("spoiled-unholy-or-significant");
    expect(willNat1.partyVitals?.[cleric.id]?.spentPreparedEntryIds).toHaveLength(1);

    // Ramo B: Vontade nat 20 passa automaticamente -> efeito anulado
    const willNat20 = resolveExplorationUtilityRoll(
      afterSr,
      {
        rollRequestId: willRoll.id,
        requesterUserId: cleric.ownerId,
        nowMs: NOW_MS + 3000,
        testNaturalD20Override: 20,
      },
      NOW,
    );
    expect(
      willNat20.exploration!.utilitySpells!.purifiedTargetsByKey[
        "ch09-passagem-inundada:aqueduct-arrival::aqueduct-unholy-vial-cultist"
      ],
    ).toBeUndefined();
    expect(
      willNat20.exploration!.utilitySpells!.journal.some((j) => j.kind === "purify-food-negated-by-will-save"),
    ).toBe(true);

    // 4) Persistência após reload JSON completo: slot gasto jamais é recomposto!
    const reloaded = parseCampaignSave(JSON.stringify(willNat1), [cleric, druid]);
    expect(reloaded.source).toBe("restored");
    expect(reloaded.save.partyVitals?.[cleric.id]?.spentPreparedEntryIds).toEqual(
      willNat1.partyVitals?.[cleric.id]?.spentPreparedEntryIds,
    );
    expect(reloaded.save.journeyClock?.elapsedSeconds).toBe(willNat1.journeyClock?.elapsedSeconds);
    expect(
      reloaded.save.exploration?.utilitySpells?.purifiedTargetsByKey[
        "ch09-passagem-inundada:aqueduct-arrival::aqueduct-unholy-vial-cultist"
      ]?.outcomeKind,
    ).toBe("spoiled-unholy-or-significant");
  });

  test("Regressão 1 (origem espacial do host): recusa posição enviada pelo cliente antes de debitar/clock, cai para manual sem modelo espacial e invalida por movimento canônico", () => {
    const cleric = makeSyntheticCleric13();
    const saveCrypt = makeStorySave({
      party: [cleric],
      chapterId: "ch04-cripta-sem-descanso",
      stageId: "crypt-riddle",
    });

    // Cliente tentando injetar position em start -> recusado antes de debitar slot ou avançar relógio!
    expect(() =>
      startExplorationDetectMagic(
        saveCrypt,
        {
          heroId: cleric.id,
          coneFacingDeg: 0,
          position: { x: 10, y: 2, elevationFeet: 0 },
        } as Parameters<typeof startExplorationDetectMagic>[1],
        NOW,
      ),
    ).toThrow(/origem espacial|host/i);
    expect(saveCrypt.journeyClock?.elapsedSeconds).toBe(0);
    expect(saveCrypt.partyVitals?.[cleric.id]?.spentPreparedEntryIds ?? []).toHaveLength(0);

    // Start válido usa posição oficial da cena (2, 2, 0), nunca arbitrária
    const r1 = startExplorationDetectMagic(
      saveCrypt,
      { heroId: cleric.id, coneFacingDeg: 0, nowMs: NOW_MS },
      NOW,
    );
    expect(r1.result.nextState?.casterPosition).toEqual({ x: 2, y: 2, elevationFeet: 0 });

    // Cliente tentando injetar position em advance -> recusado antes de alterar clock/estado!
    expect(() =>
      advanceExplorationDetectMagic(
        r1.save,
        {
          heroId: cleric.id,
          expectedStateVersion: r1.result.nextState!.stateVersion,
          coneFacingDeg: 0,
          position: { x: 10, y: 2, elevationFeet: 0 },
        } as Parameters<typeof advanceExplorationDetectMagic>[1],
        NOW,
      ),
    ).toThrow(/origem espacial|host/i);
    expect(r1.save.journeyClock?.elapsedSeconds).toBe(6);

    // Cena sem perfil/modelo espacial e sem posição canônica de ator -> fluxo manual honesto (slotCostDelta 0, clock 0)
    const unmodeledScene = makeStorySave({
      party: [cleric],
      chapterId: "ch02-moinho-abandonado",
      stageId: "mill-unmodeled-stage",
    });
    const manualRes = startExplorationDetectMagic(
      unmodeledScene,
      { heroId: cleric.id, coneFacingDeg: 0, nowMs: NOW_MS },
      NOW,
    );
    expect(manualRes.result.status).toBe("gm-adjudication-required");
    expect(manualRes.result.slotCostDelta).toBe(0);
    expect(manualRes.save.journeyClock?.elapsedSeconds).toBe(0);
    expect(manualRes.save.partyVitals?.[cleric.id]?.spentPreparedEntryIds ?? []).toHaveLength(0);

    // Movimento canônico via posicionamento de acampamento reinicia contagem para 1ª rodada sem gasto extra
    const withCampPos: CampaignSaveV1 = {
      ...r1.save,
      activeCamp: {
        stageId: "camp-test",
        phase: "watch",
        placements: {
          [cleric.id]: {
            heroId: cleric.id,
            position: { x: 4, y: 2 },
            facing: 0,
            stance: "watch",
          },
        },
        partyAlerted: false,
        vision: {
          enabled: false,
          mode: "off",
          ambientLight: "dim",
          lightSources: [],
          exploredByHero: {},
          gmOverride: { forcedVisible: [], forcedHidden: [] },
        },
        log: [],
        triggeredCueIds: [],
        resolvedCueIds: [],
        updatedAt: NOW,
      } as unknown as NonNullable<CampaignSaveV1["activeCamp"]>,
    };
    const afterMove = advanceExplorationDetectMagic(
      withCampPos,
      {
        heroId: cleric.id,
        expectedStateVersion: r1.result.nextState!.stateVersion,
        coneFacingDeg: 0,
        nowMs: NOW_MS + 6000,
      },
      NOW,
    );
    expect(afterMove.result.slotCostDelta).toBe(0);
    expect(afterMove.result.nextState?.casterPosition).toEqual({ x: 4, y: 2, elevationFeet: 0 });
    expect(afterMove.result.playerView.studyRound).toBe(1);
  });

  test("Regressão 2 (inventário real reconciliado, zero contaminação inventada e continuação de volume parcial)", () => {
    const cleric = makeSyntheticCleric13({
      bag: ["spell-component-pouch", "waterskin", "scroll-arcane-fireball-cl5"],
      inventoryInstances: [
        {
          instanceId: "qa-waterskin-1",
          itemId: "waterskin",
          quantity: 1,
          identified: true,
          origin: "starting",
          rulesVersion: "srd-3.5-v1",
        },
        {
          instanceId: "qa-scroll-1",
          itemId: "scroll-arcane-fireball-cl5",
          quantity: 1,
          charges: 1,
          identified: true,
          origin: "starting",
          rulesVersion: "srd-3.5-v1",
        },
      ],
    });

    // 1) bag + inventoryInstances NÃO duplica waterskin nem scroll
    const supplies = listHeroOwnedPurifySupplies(cleric);
    expect(supplies).toHaveLength(1);
    expect(supplies[0]!.targetId).toBe(`own-supply:${cleric.id}:qa-waterskin-1`);
    expect(supplies[0]!.contaminationState).toBe("clean-or-unknown");
    expect(supplies[0]!.contaminations).toBeUndefined();
    expect(supplies[0]!.modelPresent).toBe(false);

    const scrolls = listHeroOwnedScrollInscriptions(cleric);
    expect(scrolls).toHaveLength(1);
    expect(scrolls[0]!.inscriptionId).toBe(`own-scroll:${cleric.id}:qa-scroll-1`);

    // Excedente real na bag (2 waterskins na bag, 1 instância) reconcilia para 1 instância + 1 legado
    const extraBagCleric = makeSyntheticCleric13({
      bag: ["waterskin", "waterskin"],
      inventoryInstances: [
        {
          instanceId: "qa-waterskin-1",
          itemId: "waterskin",
          quantity: 1,
          identified: true,
          origin: "starting",
          rulesVersion: "srd-3.5-v1",
        },
      ],
    });
    const reconciledExtra = listHeroOwnedPurifySupplies(extraBagCleric);
    expect(reconciledExtra).toHaveLength(2);
    expect(reconciledExtra.reduce((acc, s) => acc + (s.quantity ?? 1), 0)).toBe(2);

    // 2) Água limpa/desconhecida na mochila -> fluxo manual honesto sem debitar slot nem consumir/criar item!
    const save0 = makeStorySave({
      party: [cleric],
      chapterId: "ch09-passagem-inundada",
      stageId: "aqueduct-arrival",
    });
    const cleanCast = castExplorationPurifyFood(
      save0,
      { heroId: cleric.id, targetId: `own-supply:${cleric.id}:qa-waterskin-1`, nowMs: NOW_MS },
      NOW,
    );
    expect(cleanCast.result.status).toBe("gm-adjudication-required");
    expect(cleanCast.result.slotCostDelta).toBe(0);
    expect(cleanCast.save.journeyClock?.elapsedSeconds).toBe(0);
    expect(cleanCast.save.partyVitals?.[cleric.id]?.spentPreparedEntryIds ?? []).toHaveLength(0);
    expect(cleanCast.save.party[0]!.bag).toEqual(cleric.bag);
    expect(cleanCast.save.party[0]!.inventoryInstances).toEqual(cleric.inventoryInstances);

    // 3) Volume parcial (Druida NC 8 no reservatório 10 cu. ft.) permite tratar legalmente os 2 cu. ft. restantes!
    const druidBase = makeSyntheticDruid8();
    const druid = makeSyntheticDruid8({
      grimoire: {
        ...(druidBase.grimoire ?? {}),
        preparedSpells: {
          "0": [
            "detect-magic",
            "read-magic",
            "purify-food-and-drink",
            "purify-food-and-drink",
            "purify-food-and-drink",
          ],
          "1": ["entangle"],
        },
      },
    });
    const saveAqueduct = makeStorySave({
      party: [druid],
      chapterId: "ch09-passagem-inundada",
      stageId: "aqueduct-arrival",
    });
    const firstPart = castExplorationPurifyFood(
      saveAqueduct,
      {
        heroId: druid.id,
        targetId: "aqueduct-contaminated-basin",
        allowPartialVolume: true,
        nowMs: NOW_MS,
      },
      NOW,
    );
    expect(firstPart.result.playerView.purifiedVolumeCubicFeet).toBe(8);
    expect(firstPart.result.playerView.remainingUntreatedCubicFeet).toBe(2);
    expect(firstPart.save.partyVitals?.[druid.id]?.spentPreparedEntryIds).toHaveLength(1);

    const secondPart = castExplorationPurifyFood(
      firstPart.save,
      {
        heroId: druid.id,
        targetId: "aqueduct-contaminated-basin",
        nowMs: NOW_MS + 6000,
      },
      NOW,
    );
    expect(secondPart.result.status).toBe("resolved");
    expect(secondPart.result.playerView.purifiedVolumeCubicFeet).toBe(2);
    expect(secondPart.result.playerView.remainingUntreatedCubicFeet).toBe(0);
    expect(secondPart.save.partyVitals?.[druid.id]?.spentPreparedEntryIds).toHaveLength(2);
    const basinRec =
      secondPart.save.exploration!.utilitySpells!.purifiedTargetsByKey[
        "ch09-passagem-inundada:aqueduct-arrival::aqueduct-contaminated-basin"
      ]!;
    expect(basinRec.purifiedVolumeCubicFeet).toBe(10);
    expect(basinRec.remainingUntreatedCubicFeet).toBe(0);

    // 3ª tentativa após volume restante == 0 é recusada sem gastar novo espaço
    expect(() =>
      castExplorationPurifyFood(
        secondPart.save,
        { heroId: druid.id, targetId: "aqueduct-contaminated-basin", nowMs: NOW_MS + 12_000 },
        NOW,
      ),
    ).toThrow(/completamente purificado/i);
  });

  test("Regressão 3 (privacidade purifiedTargetsByKey + igualdade estrita de DTO para outro jogador)", () => {
    const cleric = makeSyntheticCleric13({
      bag: ["waterskin"],
      inventoryInstances: [
        {
          instanceId: "qa-private-waterskin",
          itemId: "waterskin",
          quantity: 1,
          identified: true,
          origin: "starting",
          rulesVersion: "srd-3.5-v1",
        },
      ],
    });
    const druid = makeSyntheticDruid8();
    const baseSave = makeStorySave({
      party: [cleric, druid],
      chapterId: "ch09-passagem-inundada",
      stageId: "aqueduct-arrival",
    });

    // Primeiro, purifica um suprimento público da cena (visível a ambos)
    const scenePurified = castExplorationPurifyFood(
      baseSave,
      {
        heroId: druid.id,
        targetId: "aqueduct-contaminated-basin",
        allowPartialVolume: true,
        nowMs: NOW_MS,
      },
      NOW,
    ).save;

    const viewerBOpts = {
      viewerRole: "player" as const,
      viewerUserId: druid.ownerId,
      viewerHeroId: druid.id,
    };
    const sanitizedBBefore = sanitizeExplorationUtilityStateForViewer(
      scenePurified.exploration?.utilitySpells,
      viewerBOpts,
    );
    const dtoBBefore = projectExplorationUtilityForViewer(scenePurified, viewerBOpts);

    // Agora o host marca contaminação real no odre privado de Cleric e Cleric o purifica
    const ownTargetId = `own-supply:${cleric.id}:qa-private-waterskin`;
    const contaminatedSave = recordAuthoritativeOwnSupplyContamination(
      scenePurified,
      {
        heroId: cleric.id,
        targetId: ownTargetId,
        contaminations: ["poisoned"],
        sourceReasonPt: "Poço envenenado",
      },
      NOW,
    );
    const afterPrivatePurify = castExplorationPurifyFood(
      contaminatedSave,
      { heroId: cleric.id, targetId: ownTargetId, nowMs: NOW_MS + 6000 },
      NOW,
    ).save;

    // Igualdade estrita de DTO para outro jogador (Druida) independentemente do recurso privado do Clérigo!
    const sanitizedBAfter = sanitizeExplorationUtilityStateForViewer(
      afterPrivatePurify.exploration?.utilitySpells,
      viewerBOpts,
    );
    const dtoBAfter = projectExplorationUtilityForViewer(afterPrivatePurify, viewerBOpts);
    expect(sanitizedBAfter).toEqual(sanitizedBBefore);
    expect(dtoBAfter).toEqual(dtoBBefore);
    expect(JSON.stringify(sanitizedBAfter)).not.toContain("qa-private-waterskin");
    expect(JSON.stringify(sanitizedBAfter)).not.toContain(cleric.id);

    // Dono (Clérigo) vê seu próprio odre purificado + cena autorizada
    const sanitizedOwnerA = sanitizeExplorationUtilityStateForViewer(
      afterPrivatePurify.exploration?.utilitySpells,
      { viewerRole: "player", viewerUserId: cleric.ownerId, viewerHeroId: cleric.id },
    );
    expect(
      Object.values(sanitizedOwnerA!.purifiedTargetsByKey).some((r) => r.targetId === ownTargetId),
    ).toBe(true);
    expect(
      Object.values(sanitizedOwnerA!.purifiedTargetsByKey).some(
        (r) => r.targetId === "aqueduct-contaminated-basin",
      ),
    ).toBe(true);

    // GM recebe vista integral
    const sanitizedGm = sanitizeExplorationUtilityStateForViewer(
      afterPrivatePurify.exploration?.utilitySpells,
      { viewerRole: "gm" },
    );
    expect(
      Object.values(sanitizedGm!.purifiedTargetsByKey).some((r) => r.targetId === ownTargetId),
    ).toBe(true);
    expect(
      Object.values(sanitizedGm!.purifiedTargetsByKey).some(
        (r) => r.targetId === "aqueduct-contaminated-basin",
      ),
    ).toBe(true);
  });
});

test("Detectar Magia advances old Luminous Armor expiry cross-hero exactly once, with selected slot",()=>{
 const cleric=makeSyntheticCleric13();
 const druid=makeSyntheticDruid8();
 const save=makeStorySave({party:[cleric,druid],chapterId:"ch04-cripta-sem-descanso",stageId:"crypt-riddle"});
 const v=save.partyVitals![druid.id]!;
 v.activeEffects=[{id:"luminous-expire",sourceActorId:cleric.id,effectSpecId:"spell:luminous-armor-greater",appliedRound:1,conditions:[],durationKind:"hours",durationSeconds:46800,remainingSeconds:6,armorBonus:8,meleeAttackerPenalty:-4,sacrificeOnEnd:{ability:"str",dice:"1d3"}}];
 const oldCasterHp=save.partyVitals![cleric.id]!.currentHp;
 const oldTargetHp=v.currentHp;
 const r=startExplorationDetectMagic(save,{heroId:cleric.id,coneFacingDeg:0,nowMs:NOW_MS},NOW);
 expect(r.result.slotCostDelta).toBe(1);
 expect(r.save.journeyClock?.elapsedSeconds).toBe(6);
 expect(r.save.partyVitals?.[cleric.id]?.spentPreparedEntryIds).toHaveLength(1);
 const damage=r.save.partyVitals?.[cleric.id]?.abilityDamage?.str??0;
 expect(damage).toBeGreaterThanOrEqual(1);expect(damage).toBeLessThanOrEqual(3);
 expect(r.save.partyVitals?.[cleric.id]?.currentHp).toBe(oldCasterHp);
 expect(r.save.partyVitals?.[druid.id]?.currentHp).toBe(oldTargetHp);
 expect(r.save.partyVitals?.[druid.id]?.activeEffects).toEqual([]);
 expect(r.save.journeyResources?.ledger.filter(e=>e.key.startsWith("sanctified:"))).toHaveLength(1);
 expect(v.activeEffects).toHaveLength(1); // immutable source
});


describe("Detectar Veneno: piloto de suprimentos Story",()=>{
  const basin="aqueduct-contaminated-basin";
  const fixture=()=>{
    const base=makeSyntheticCleric13(),cleric=makeSyntheticCleric13({grimoire:{...base.grimoire!,preparedSpells:{"0":["detect-poison","detect-poison","purify-food-and-drink"]}}});
    const peer=makeSyntheticDruid8();
    const save=makeStorySave({party:[cleric,peer],chapterId:"ch09-passagem-inundada",stageId:"aqueduct-arrival"});
    return {save,cleric,peer};
  };
  const prepare=(save:CampaignSaveV1,heroId:string,id="detect-poison")=>listExplorationUtilitySpellOptions(save,heroId).find(o=>o.spellId===id)!.preparedEntryId;
  test("presença positiva, purificação integral, ausência confirmada, reload e débito exato",()=>{
    const {save,cleric,peer}=fixture(),firstId=prepare(save,cleric.id);
    const first=castExplorationDetectPoison(save,{heroId:cleric.id,preparedEntryId:firstId,targetId:basin},NOW);
    expect(first.result).toMatchObject({status:"resolved",slotCostDelta:1,playerView:{poisonDetected:true,poisonIdentificationStatus:"not-requested"}});
    expect(first.save.partyVitals?.[cleric.id]?.spentPreparedEntryIds).toEqual([firstId]);
    expect(first.save.journeyClock?.elapsedSeconds).toBe(6);
    const own=projectExplorationUtilityForViewer(first.save,{viewerRole:"player",viewerHeroId:cleric.id,viewerUserId:cleric.ownerId});
    const other=projectExplorationUtilityForViewer(first.save,{viewerRole:"player",viewerHeroId:peer.id,viewerUserId:peer.ownerId});
    expect(own.journal.some(j=>j.summaryPt.includes("Presença de veneno"))).toBe(true);
    expect(other.journal.some(j=>j.spellId==="detect-poison")).toBe(false);
    expect(JSON.stringify(first.save.journeyResources)).not.toContain("Presença de veneno");
    expect(()=>castExplorationDetectPoison(first.save,{heroId:cleric.id,preparedEntryId:firstId,targetId:basin},NOW)).toThrow();
    const purifyId=prepare(first.save,cleric.id,"purify-food-and-drink");
    const cleaned=castExplorationPurifyFood(first.save,{heroId:cleric.id,preparedEntryId:purifyId,targetId:basin},NOW).save;
    const secondId=prepare(cleaned,cleric.id);
    expect(secondId).not.toBe(firstId);
    const second=castExplorationDetectPoison(cleaned,{heroId:cleric.id,preparedEntryId:secondId,targetId:basin},NOW);
    expect(second.result).toMatchObject({status:"resolved",slotCostDelta:1,playerView:{poisonDetected:false}});
    expect(second.save.journeyClock?.elapsedSeconds).toBe(18);
    const reload=parseCampaignSave(JSON.stringify(second.save),[cleric,peer]).save;
    expect(reload.partyVitals?.[cleric.id]?.spentPreparedEntryIds).toEqual([firstId,purifyId,secondId]);
    expect(reload.exploration?.utilitySpells?.journal.filter(j=>j.spellId==="detect-poison")).toHaveLength(2);
    expect(reload.party[0]!.bag).toEqual(save.party[0]!.bag);
  });
  test("co-op efetivo: somente dono do preparo, projeção de resultado privada e inventário próprio autoritativo",()=>{
    const {save,cleric,peer}=fixture();
    cleric.inventoryInstances=[{instanceId:"synthetic-water",itemId:"waterskin",quantity:1,identified:true,origin:"starting",rulesVersion:"srd-3.5-v1"}];
    const water=`own-supply:${cleric.id}:synthetic-water`;
    const marked=recordAuthoritativeOwnSupplyContamination(save,{heroId:cleric.id,targetId:water,contaminations:["poisoned"]},NOW);
    const entry=prepare(marked,cleric.id),cmd={type:"utility-detect-poison" as const,preparedEntryId:entry,targetId:water};
    expect(()=>transition(marked,peer.ownerId!,false,cmd,NOW)).toThrow();
    const after=transition(marked,cleric.ownerId!,true,cmd,NOW);
    expect(after.partyVitals?.[cleric.id]?.spentPreparedEntryIds).toEqual([entry]);
    expect(JSON.stringify(projectCoopStateForPlayer(after,cleric.ownerId!))).toContain("Presença de veneno");
    expect(JSON.stringify(projectCoopStateForPlayer(after,peer.ownerId!))).not.toContain("Presença de veneno");
    expect(JSON.stringify(projectCoopStateForPlayer(after,peer.ownerId!))).not.toContain(water);
    expect(after.party[0]!.inventoryInstances).toEqual(cleric.inventoryInstances);
  });
  test("co-op: escolhas privadas positiva/negativa são indistinguíveis para o outro jogador, inclusive chaves do ledger",()=>{
    const {save,cleric,peer}=fixture();
    cleric.inventoryInstances=["synthetic-poisoned-private","synthetic-clean-private"].map(instanceId=>({instanceId,itemId:"waterskin",quantity:1,identified:true,origin:"starting" as const,rulesVersion:"srd-3.5-v1" as const}));
    const positive=`own-supply:${cleric.id}:synthetic-poisoned-private`,negative=`own-supply:${cleric.id}:synthetic-clean-private`;
    const withPoison=recordAuthoritativeOwnSupplyContamination(save,{heroId:cleric.id,targetId:positive,contaminations:["poisoned"]},NOW);
    const marked=recordAuthoritativeOwnSupplyContamination(withPoison,{heroId:cleric.id,targetId:negative,contaminations:[]},NOW);
    const preparedEntryId=prepare(marked,cleric.id);
    const castTarget=(targetId:string)=>transition(marked,cleric.ownerId!,true,{type:"utility-detect-poison",preparedEntryId,targetId},NOW);
    const a=castTarget(positive),b=castTarget(negative);
    const viewA=projectCoopStateForPlayer(a,peer.ownerId!),viewB=projectCoopStateForPlayer(b,peer.ownerId!);
    expect(viewA).toEqual(viewB);
    for(const after of [a,b]){
      const ledger=JSON.stringify(after.journeyResources);
      expect(ledger).not.toContain(positive);expect(ledger).not.toContain(negative);expect(ledger).not.toContain("r1v2[");
      expect(after.journeyResources?.ledger.some(e=>e.key.startsWith("r1-util:dp-cast:"))).toBe(true);
      expect(after.partyVitals?.[cleric.id]?.spentPreparedEntryIds).toEqual([preparedEntryId]);
      expect(after.journeyClock?.elapsedSeconds).toBe(6);
    }
    const ownerA=JSON.stringify(projectCoopStateForPlayer(a,cleric.ownerId!)),ownerB=JSON.stringify(projectCoopStateForPlayer(b,cleric.ownerId!));
    expect(ownerA).toContain(positive);expect(ownerA).toContain("Presença de veneno");
    expect(ownerB).toContain(negative);expect(ownerB).toContain("Nenhum veneno detectado");
    expect(JSON.stringify(viewA)).not.toContain(positive);expect(JSON.stringify(viewB)).not.toContain(negative);
  });
  test("metadado desconhecido não prova ausência, nenhum gasto; IDs alheios e preparo errado recusados",()=>{
    const {save,cleric,peer}=fixture(),entry=prepare(save,cleric.id);
    const manual=castExplorationDetectPoison(save,{heroId:cleric.id,preparedEntryId:entry,targetId:"aqueduct-unmodeled-barrel"},NOW);
    expect(manual.result).toMatchObject({status:"gm-adjudication-required",slotCostDelta:0});
    expect(manual.result.playerView.poisonDetected).toBeUndefined();
    expect(manual.save.journeyClock?.elapsedSeconds).toBe(0);
    expect(manual.save.partyVitals?.[cleric.id]?.spentPreparedEntryIds??[]).toHaveLength(0);
    for(const targetId of ["not-present",`own-bag-supply:${peer.id}:rations`])expect(()=>castExplorationDetectPoison(save,{heroId:cleric.id,preparedEntryId:entry,targetId},NOW)).toThrow();
    expect(()=>castExplorationDetectPoison(save,{heroId:cleric.id,preparedEntryId:prepare(save,cleric.id,"purify-food-and-drink"),targetId:basin},NOW)).toThrow();
    expect(()=>castExplorationDetectPoison({...save,activeCombat:({} as CampaignSaveV1["activeCombat"]),phase:"combat" as CampaignSaveV1["phase"]},{heroId:cleric.id,preparedEntryId:entry,targetId:basin},NOW)).toThrow();
    expect(save.journeyClock?.elapsedSeconds).toBe(0);
  });
});
