import { describe, expect, test } from "vitest";
import { combatantFromBuild } from "@/lib/game/build-character";
import {
  createPhysicalDiamondInstance,
  HOLY_WATER_ITEM_ID,
} from "@/lib/rules/spells/p5-resurrection";
import {
  applyStoryLegacyDeathValidation,
  buildNextFightCompanionCombatantsWithPenalties,
  buildSyntheticDeadDinoStoryFixture,
  DRUID_REPLACEMENT_RITUAL_SECONDS,
  evaluateStoryDeadCompanionReturn,
  executeDruidReplacementRitual,
  executeSanctuaryDiamondPurchase,
  executeStoryClericCompanionResurrection,
  executeStoryTempleCompanionService,
  grantCoopCompanionResurrectionConsent,
  markCoopClockAdvanceReady,
  STORY_COMPANION_RETURN_INTEGRATION_MANIFEST,
  syntheticResurrectionDiamonds5k,
  validateHistoricalStoryCompanions,
} from "./index";

describe("Modo História — Retorno de Companheiro Morto (P5-A isolado · D1–D5)", () => {
  test("D4: morto legado sem causa/tempo/corpo fica bloqueado em Clérigo e Templo até confirmação explícita (sem mutação silenciosa)", () => {
    const fx = buildSyntheticDeadDinoStoryFixture({
      chapterId: "ch02-moinho-abandonado",
      legacyUnverifiedDeath: true,
      ramzaDiamonds: syntheticResurrectionDiamonds5k(),
    });

    const evalBefore = evaluateStoryDeadCompanionReturn({
      save: fx.save,
      returnState: fx.returnState,
      companionId: fx.dinoId,
    });

    expect(evalBefore.legacyAssessment.status).toBe("unverified-legacy");
    expect(evalBefore.legacyAssessment.requiresExplicitValidation).toBe(true);
    expect(evalBefore.primaryCtaLabelPt).toBe("Validar morte e ver opções");
    expect(evalBefore.clericCandidates[0]!.raiseDead.eligible).toBe(false);
    expect(evalBefore.clericCandidates[0]!.raiseDead.blocks.map((b) => b.code)).toContain(
      "legacy-death-metadata-unverified",
    );
    expect(evalBefore.temple.eligible).toBe(false);
    expect(evalBefore.temple.blocks.map((b) => b.code)).toContain(
      "legacy-death-metadata-unverified",
    );
    // O save original não foi mutado pela avaliação
    expect(fx.returnState.deathMetadataByCompanionId[fx.dinoId]).toBeUndefined();

    // Tentativa sem confirmação explícita lança erro
    expect(() =>
      applyStoryLegacyDeathValidation({
        save: fx.save,
        returnState: fx.returnState,
        companionId: fx.dinoId,
        ledgerKey: "legacy-val-1",
        validation: {
          deathAtElapsedSeconds: 3_600,
          deathCause: "hp-damage",
          bodyState: "whole",
          validatedBy: "owner",
          explicitUserConfirmed: false,
        },
      }),
    ).toThrow(/confirmação explícita/i);

    // Validação explícita confirma os metadados e libera avaliação
    const validated = applyStoryLegacyDeathValidation({
      save: fx.save,
      returnState: fx.returnState,
      companionId: fx.dinoId,
      ledgerKey: "legacy-val-1",
      validation: {
        deathAtElapsedSeconds: 3_600,
        deathCause: "hp-damage",
        bodyState: "whole",
        validatedBy: "owner",
        validatedByUserId: "user-summit-synth",
        explicitUserConfirmed: true,
      },
      timestamp: "2026-12-27T12:20:00.000Z",
    });
    expect(validated.replayed).toBe(false);
    expect(validated.save.revision).toBe(fx.save.revision + 1);

    // Idempotência da validação
    const replayed = applyStoryLegacyDeathValidation({
      save: validated.save,
      returnState: validated.returnState,
      companionId: fx.dinoId,
      ledgerKey: "legacy-val-1",
      validation: {
        deathAtElapsedSeconds: 3_600,
        deathCause: "hp-damage",
        bodyState: "whole",
        validatedBy: "owner",
        explicitUserConfirmed: true,
      },
    });
    expect(replayed.replayed).toBe(true);
    expect(replayed.save.revision).toBe(validated.save.revision);

    const evalAfter = evaluateStoryDeadCompanionReturn({
      save: validated.save,
      returnState: validated.returnState,
      companionId: fx.dinoId,
    });
    expect(evalAfter.legacyAssessment.status).toBe("validated-legacy");
    expect(evalAfter.clericCandidates[0]!.raiseDead.eligible).toBe(true);
    expect(evalAfter.temple.eligible).toBe(true);
  });

  test("Pilar 1 + D1 + D5: Clérigo conjura Reviver os Mortos (5º) com diamantes físicos, avança +60s, preserva slots/PV e penalidade persiste após reload e na próxima luta", () => {
    const fx = buildSyntheticDeadDinoStoryFixture({
      ramzaDiamonds: syntheticResurrectionDiamonds5k(),
    });
    const guntherBeforeHp = fx.save.partyVitals![fx.guntherId]!.currentHp;
    const ramzaBeforeHp = fx.save.partyVitals![fx.ramzaId]!.currentHp;
    const clockBefore = fx.save.journeyClock!.elapsedSeconds;

    const result = executeStoryClericCompanionResurrection({
      save: fx.save,
      returnState: fx.returnState,
      companionId: fx.dinoId,
      casterHeroId: fx.ramzaId,
      spellId: "raise-dead",
      ledgerKey: "res-raise-dead-1",
      timestamp: "2026-12-27T12:25:00.000Z",
    });

    expect(result.replayed).toBe(false);
    expect(result.save.journeyClock!.elapsedSeconds).toBe(clockBefore + 60);
    // Slot exato de 5º gasto + slot de 1º previamente gasto PRESERVADO (zero reset!)
    const ramzaSpent = result.save.partyVitals![fx.ramzaId]!.spentPreparedEntryIds ?? [];
    expect(ramzaSpent).toContain("cleric:1:0");
    expect(ramzaSpent.some((id) => id.includes("5"))).toBe(true);
    // Nenhum PV de herói foi curado/resetado
    expect(result.save.partyVitals![fx.guntherId]!.currentHp).toBe(guntherBeforeHp);
    expect(result.save.partyVitals![fx.ramzaId]!.currentHp).toBe(ramzaBeforeHp);
    // Diamante físico consumido; ouro intacto
    const ramzaAfter = result.save.party.find((h) => h.id === fx.ramzaId)!;
    expect(ramzaAfter.inventoryInstances).toHaveLength(0);
    expect(ramzaAfter.goldCp).toBe(600_000);

    // Dino volta vivo com PV = 5 (5 DV após −1 DV permanente) e sem condição dead
    const dinoAfter = result.save.companions!.find((c) => c.id === fx.dinoId)!;
    expect(dinoAfter.status).toBe("active");
    expect(dinoAfter.vitals.currentHp).toBe(5);
    expect(dinoAfter.vitals.conditions).not.toContain("dead");
    expect(result.returnState.deathMetadataByCompanionId[fx.dinoId]?.deathLostHd).toBe(1);

    // Retry idempotente não gasta segundo slot nem avança relógio de novo
    const retry = executeStoryClericCompanionResurrection({
      save: result.save,
      returnState: result.returnState,
      companionId: fx.dinoId,
      casterHeroId: fx.ramzaId,
      spellId: "raise-dead",
      ledgerKey: "res-raise-dead-1",
    });
    expect(retry.replayed).toBe(true);
    expect(retry.save.journeyClock!.elapsedSeconds).toBe(clockBefore + 60);

    // Round-trip JSON (reload F5) + entrada na próxima luta preservam PV=5, 5 DV, BBA +3 e veneno CD 14!
    const reloadedSave = JSON.parse(JSON.stringify(result.save));
    const reloadedReturn = JSON.parse(JSON.stringify(result.returnState));
    const partyUnits = reloadedSave.party.map((b: (typeof result.save.party)[number], i: number) =>
      combatantFromBuild(b, { x: 1 + i, y: 1 }),
    );
    const nextFight = buildNextFightCompanionCombatantsWithPenalties({
      save: reloadedSave,
      returnState: reloadedReturn,
      partyCombatants: partyUnits,
      map: { width: 12, height: 12, walls: [] },
    });
    expect(nextFight.companions).toHaveLength(1);
    const dinoFight = nextFight.companions[0]!;
    expect(dinoFight.hp).toBe(5);
    expect(dinoFight.hitDiceCount).toBe(5);
    expect(dinoFight.bab).toBe(3);
    expect(dinoFight.deathLostLevels).toBe(1);
    const poison = dinoFight.abilitiesSpec?.find((s) => s.effect.kind === "poison")?.effect;
    expect(poison?.kind === "poison" ? poison.saveDc : null).toBe(14);
  });

  test("Pilar 1 (7º): Ressurreição consome 10.000 PO diamantes + água benta, avança +600s e devolve Dino com PV cheio reduzido por −1 DV", () => {
    const fx = buildSyntheticDeadDinoStoryFixture({
      ramzaDiamonds: [
        createPhysicalDiamondInstance({ instanceId: "d10k", itemId: "diamond-10000gp" }),
      ],
      ramzaHasHolyWater: true,
      deathMetadata: {
        deathAtElapsedSeconds: 0,
        deathCause: "death-effect",
        bodyState: "partial",
      },
    });

    const evalBefore = evaluateStoryDeadCompanionReturn({
      save: fx.save,
      returnState: fx.returnState,
      companionId: fx.dinoId,
    });
    // 5º bloqueado por death-effect + corpo parcial; 7º liberado!
    expect(evalBefore.clericCandidates[0]!.raiseDead.eligible).toBe(false);
    expect(evalBefore.clericCandidates[0]!.resurrection.eligible).toBe(true);

    const res = executeStoryClericCompanionResurrection({
      save: fx.save,
      returnState: fx.returnState,
      companionId: fx.dinoId,
      casterHeroId: fx.ramzaId,
      spellId: "resurrection",
      ledgerKey: "res-7th-1",
    });

    expect(res.save.journeyClock!.elapsedSeconds).toBe(fx.save.journeyClock!.elapsedSeconds + 600);
    const dinoAfter = res.save.companions!.find((c) => c.id === fx.dinoId)!;
    expect(dinoAfter.status).toBe("active");
    expect(dinoAfter.vitals.currentHp).toBe(dinoAfter.vitals.maxHp);
    expect(dinoAfter.vitals.maxHp).toBeLessThan(39); // reduzido por −1 DV
    const ramzaAfter = res.save.party.find((h) => h.id === fx.ramzaId)!;
    expect(ramzaAfter.bag).not.toContain(HOLY_WATER_ITEM_ID);
    expect(ramzaAfter.inventoryInstances).toHaveLength(0);
  });

  test("Pilar 2 + D3: Ritual de 24h do Druida cria NOVO animal com ID distinto, arquiva Dino morto, expira buffs, sem descanso/reset grátis", () => {
    const fx = buildSyntheticDeadDinoStoryFixture({
      chapterId: "ch06-floresta-esquecida",
    });
    const clockBefore = fx.save.journeyClock!.elapsedSeconds;
    const guntherHpBefore = fx.save.partyVitals![fx.guntherId]!.currentHp;
    const ramzaSpentBefore = [...(fx.save.partyVitals![fx.ramzaId]!.spentPreparedEntryIds ?? [])];

    // Recusa repetir nome do falecido sem confirmação extra explícita
    expect(() =>
      executeDruidReplacementRitual({
        save: fx.save,
        returnState: fx.returnState,
        request: {
          companionId: fx.dinoId,
          ownerHeroId: fx.summitId,
          newSpeciesId: "wolf",
          newName: "Dino Sauro (Sintético)",
          knownTricks: ["attack", "defend", "heel"],
          bonusTricks: ["flank"],
          confirmedSeparateNewAnimal: true,
          ledgerKey: "ritual-dup-name",
        },
      }),
    ).toThrow(/coincide com o companheiro falecido/i);

    // Interrupção após 6h: avança 6h no relógio e NÃO cria companheiro!
    const interrupted = executeDruidReplacementRitual({
      save: fx.save,
      returnState: fx.returnState,
      request: {
        companionId: fx.dinoId,
        ownerHeroId: fx.summitId,
        newSpeciesId: "wolf",
        newName: "Presa Cinzenta",
        knownTricks: ["attack", "defend", "heel"],
        bonusTricks: ["flank"],
        confirmedSeparateNewAnimal: true,
        interruptedAfterSeconds: 6 * 3600,
        ledgerKey: "ritual-interrupted-1",
      },
    });
    expect(interrupted.save.journeyClock!.elapsedSeconds).toBe(clockBefore + 6 * 3600);
    expect(interrupted.save.companions).toHaveLength(1);
    expect(interrupted.createdCompanion).toBeUndefined();

    // Execução completa de 24h ininterruptas
    const done = executeDruidReplacementRitual({
      save: fx.save,
      returnState: fx.returnState,
      request: {
        companionId: fx.dinoId,
        ownerHeroId: fx.summitId,
        newSpeciesId: "wolf",
        newName: "Presa Cinzenta",
        knownTricks: ["attack", "defend", "heel"],
        bonusTricks: ["flank", "guard"],
        confirmedSeparateNewAnimal: true,
        ledgerKey: "ritual-complete-1",
      },
      timestamp: "2026-12-28T12:15:00.000Z",
    });

    expect(done.replayed).toBe(false);
    expect(done.save.journeyClock!.elapsedSeconds).toBe(
      clockBefore + DRUID_REPLACEMENT_RITUAL_SECONDS,
    );
    expect(done.createdCompanion).toBeDefined();
    expect(done.createdCompanion!.id).not.toBe(fx.dinoId);
    expect(done.createdCompanion!.name).toBe("Presa Cinzenta");
    expect(done.createdCompanion!.speciesId).toBe("wolf");
    expect(done.createdCompanion!.status).toBe("active");

    // Dino antigo permanece arquivado como morto com referência explícita
    const archivedDino = done.save.companions!.find((c) => c.id === fx.dinoId)!;
    expect(archivedDino.status).toBe("dead");
    expect(done.returnState.deathMetadataByCompanionId[fx.dinoId]?.replacedByCompanionId).toBe(
      done.createdCompanion!.id,
    );
    expect(
      done.returnState.deathMetadataByCompanionId[done.createdCompanion!.id]?.replacesCompanionId,
    ).toBe(fx.dinoId);

    // Validação histórica SQL-aligned aceita 1 morto + 1 ativo
    expect(validateHistoricalStoryCompanions(done.save.companions).valid).toBe(true);

    // D3: Buff Pele de Árvore de Summit (4800s) expirou nas 24h, e NENHUM PV ou slot foi resetado!
    expect(done.save.partyVitals![fx.summitId]!.activeEffects ?? []).toHaveLength(0);
    expect(done.save.partyVitals![fx.guntherId]!.currentHp).toBe(guntherHpBefore);
    expect(done.save.partyVitals![fx.ramzaId]!.spentPreparedEntryIds).toEqual(ramzaSpentBefore);

    // Próxima luta recebe APENAS Presa Cinzenta (novo animal), nunca o Dino morto
    const partyUnits = done.save.party.map((b, i) => combatantFromBuild(b, { x: 1 + i, y: 1 }));
    const nextFight = buildNextFightCompanionCombatantsWithPenalties({
      save: done.save,
      returnState: done.returnState,
      partyCombatants: partyUnits,
      map: { width: 12, height: 12, walls: [] },
    });
    expect(nextFight.companions).toHaveLength(1);
    expect(nextFight.companions[0]!.name).toBe("Presa Cinzenta");
    expect(nextFight.companions[0]!.deathLostLevels ?? 0).toBe(0);

    // Tentar reviver o Dino antigo agora fica bloqueado por unicidade de companheiro ativo!
    const evalOldDino = evaluateStoryDeadCompanionReturn({
      save: done.save,
      returnState: done.returnState,
      companionId: fx.dinoId,
    });
    expect(evalOldDino.alreadyReplacedByName).toBe("Presa Cinzenta");
    expect(evalOldDino.clericCandidates[0]!.raiseDead.blocks.map((b) => b.code)).toContain(
      "owner-already-has-active-companion",
    );
  });

  test("Pilar 3 + D2 + D1: Templo elegível cobra 5.450 PO + viagem no relógio; bloqueia Cap. 10 (cerco) e prazo estourado pela viagem; permite compra de diamante físico", () => {
    // 1) Capítulo 10 (Cidade Sitiada) → BLOQUEADO sem teleporte
    const siegeFx = buildSyntheticDeadDinoStoryFixture({
      chapterId: "ch10-cidade-sitiada",
      summitGoldCp: 1_000_000,
    });
    const siegeEval = evaluateStoryDeadCompanionReturn({
      save: siegeFx.save,
      returnState: siegeFx.returnState,
      companionId: siegeFx.dinoId,
    });
    expect(siegeEval.temple.eligible).toBe(false);
    expect(siegeEval.temple.blocks.map((b) => b.code)).toContain("temple-inaccessible-chapter");

    // 2) Capítulo 8 (+48h de viagem): morto há 8 dias → 8d + 2d = 10d > 9d (CL 9) → bloqueado!
    const tooFarFx = buildSyntheticDeadDinoStoryFixture({
      chapterId: "ch08-torre-de-racha-pedra",
      elapsedSeconds: 8 * 24 * 3600,
      deathMetadata: {
        deathAtElapsedSeconds: 0,
        deathCause: "hp-damage",
        bodyState: "whole",
      },
      summitGoldCp: 1_000_000,
    });
    const tooFarEval = evaluateStoryDeadCompanionReturn({
      save: tooFarFx.save,
      returnState: tooFarFx.returnState,
      companionId: tooFarFx.dinoId,
    });
    const raiseSvc = tooFarEval.temple.services.find((s) => s.serviceKind === "raise-dead")!;
    expect(raiseSvc.eligible).toBe(false);
    expect(raiseSvc.blocks.map((b) => b.code)).toContain("time-limit-exceeded-after-travel");

    // 3) Capítulo 4: Irmã Celina oferece Repouso Tranquilo (60 PO) e Valdória oferece Reviver os Mortos (5.450 PO, +12h)
    const ch4Fx = buildSyntheticDeadDinoStoryFixture({
      chapterId: "ch04-cripta-sem-descanso",
      summitGoldCp: 600_000, // 6.000 PO
      ramzaGoldCp: 0,
      guntherGoldCp: 0,
    });
    const reposeRes = executeStoryTempleCompanionService({
      save: ch4Fx.save,
      returnState: ch4Fx.returnState,
      companionId: ch4Fx.dinoId,
      serviceKind: "gentle-repose",
      paymentMode: "gold-only",
      ledgerKey: "temple-repose-1",
    });
    expect(reposeRes.save.party.find((h) => h.id === ch4Fx.summitId)!.goldCp).toBe(600_000 - 6_000);
    expect(
      reposeRes.returnState.deathMetadataByCompanionId[ch4Fx.dinoId]?.gentleReposeUntilElapsedSeconds,
    ).toBeGreaterThan(0);

    // Reviver os Mortos no templo cobra exatos 5.450 PO e avança +12h + 60s sem curar Gunther nem resetar slots de Ramza!
    const templeRaise = executeStoryTempleCompanionService({
      save: ch4Fx.save,
      returnState: ch4Fx.returnState,
      companionId: ch4Fx.dinoId,
      serviceKind: "raise-dead",
      paymentMode: "gold-only",
      ledgerKey: "temple-raise-1",
    });
    expect(templeRaise.save.party.find((h) => h.id === ch4Fx.summitId)!.goldCp).toBe(
      600_000 - 545_000,
    );
    expect(templeRaise.save.journeyClock!.elapsedSeconds).toBe(
      ch4Fx.save.journeyClock!.elapsedSeconds + 12 * 3600 + 60,
    );
    expect(templeRaise.save.partyVitals![ch4Fx.guntherId]!.currentHp).toBe(62);
    expect(templeRaise.save.partyVitals![ch4Fx.ramzaId]!.spentPreparedEntryIds).toContain(
      "cleric:1:0",
    );
    expect(templeRaise.revivedCompanion?.vitals.currentHp).toBe(5);

    // 4) D1 + D2: Compra explícita de diamante físico (5.000 PO) em santuário elegível
    const buyRes = executeSanctuaryDiamondPurchase({
      save: ch4Fx.save,
      returnState: ch4Fx.returnState,
      buyerHeroId: ch4Fx.summitId,
      diamondItemId: "diamond-5000gp",
      quantity: 1,
      ledgerKey: "buy-diamond-5k-1",
    });
    const summitAfterBuy = buyRes.save.party.find((h) => h.id === ch4Fx.summitId)!;
    expect(summitAfterBuy.goldCp).toBe(100_000);
    expect(summitAfterBuy.inventoryInstances?.some((i) => i.itemId === "diamond-5000gp")).toBe(true);
  });

  test("Co-op ACL: protege ownership, consentimento do dono do companheiro e prontidão do grupo para +24h", () => {
    const fx = buildSyntheticDeadDinoStoryFixture({
      ramzaDiamonds: syntheticResurrectionDiamonds5k(),
    });

    // Gunther não pode conjurar por Ramza nem executar ritual de 24h por Summit
    const guntherView = evaluateStoryDeadCompanionReturn({
      save: fx.save,
      returnState: fx.returnState,
      companionId: fx.dinoId,
      coop: { actingUserId: "user-gunther-synth", onlineOtherUserIds: ["user-summit-synth", "user-ramza-synth"] },
    });
    expect(guntherView.clericCandidates[0]!.raiseDead.blocks.map((b) => b.code)).toContain(
      "ownership-denied",
    );
    expect(guntherView.druidRitual.blocks.map((b) => b.code)).toContain("ownership-denied");
    expect(guntherView.temple.blocks.map((b) => b.code)).toContain("ownership-denied");

    // Ramza tenta reviver Dino de Summit sem consentimento → bloqueado até Summit conceder consentimento
    const ramzaBlocked = evaluateStoryDeadCompanionReturn({
      save: fx.save,
      returnState: fx.returnState,
      companionId: fx.dinoId,
      coop: { actingUserId: "user-ramza-synth" },
    });
    expect(ramzaBlocked.clericCandidates[0]!.raiseDead.eligible).toBe(false);
    expect(ramzaBlocked.clericCandidates[0]!.raiseDead.blocks.map((b) => b.code)).toContain(
      "owner-consent-required",
    );

    const withConsent = grantCoopCompanionResurrectionConsent({
      save: fx.save,
      returnState: fx.returnState,
      companionId: fx.dinoId,
      spellId: "raise-dead",
      grantingUserId: "user-summit-synth",
    });
    const ramzaAllowed = evaluateStoryDeadCompanionReturn({
      save: fx.save,
      returnState: withConsent,
      companionId: fx.dinoId,
      coop: { actingUserId: "user-ramza-synth" },
    });
    expect(ramzaAllowed.clericCandidates[0]!.raiseDead.eligible).toBe(true);

    // Summit no ritual de 24h com Ramza online → exige prontidão de Ramza
    const summitAwaiting = evaluateStoryDeadCompanionReturn({
      save: fx.save,
      returnState: fx.returnState,
      companionId: fx.dinoId,
      coop: { actingUserId: "user-summit-synth", onlineOtherUserIds: ["user-ramza-synth"] },
    });
    expect(summitAwaiting.druidRitual.eligible).toBe(false);
    expect(summitAwaiting.druidRitual.blocks.map((b) => b.code)).toContain(
      "coop-clock-readiness-required",
    );

    const withReady = markCoopClockAdvanceReady({
      save: fx.save,
      returnState: fx.returnState,
      actionKind: "druid-ritual-24h",
      companionId: fx.dinoId,
      userId: "user-ramza-synth",
    });
    const summitReady = evaluateStoryDeadCompanionReturn({
      save: fx.save,
      returnState: withReady,
      companionId: fx.dinoId,
      coop: { actingUserId: "user-summit-synth", onlineOtherUserIds: ["user-ramza-synth"] },
    });
    expect(summitReady.druidRitual.eligible).toBe(true);
    expect(STORY_COMPANION_RETURN_INTEGRATION_MANIFEST.sharedFilesUntouched).toContain(
      "lib/rules/combat/engine.ts",
    );
  });
});
