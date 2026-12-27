import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  applyStoryLegacyDeathValidation,
  buildSyntheticDeadDinoStoryFixture,
  createInitialStoryCompanionReturnState,
  evaluateStoryDeadCompanionReturn,
  executeDruidReplacementRitual,
  executeSanctuaryDiamondPurchase,
  executeStoryClericCompanionResurrection,
  executeStoryTempleCompanionService,
  getEffectiveStoryCompanionReturnState,
  recordFreshStoryCompanionDeaths,
  syntheticResurrectionDiamonds5k,
} from "./index";
import { describePartyReadinessSummary } from "@/lib/campaign/out-of-combat";
import { applyCompletedJourneyRest } from "@/lib/campaign/rest";
import {
  parseCampaignSave,
  restartChapterFromCheckpoint,
  startChapterCombat,
} from "@/lib/campaign/storage";
import { onlineInput } from "@/lib/server/campaign/input";
import {
  projectCoopStateForPlayer,
  restore,
  snapshot,
  transition,
} from "@/lib/server/campaign/rules";

const FIXED_NOW = "2026-12-27T18:00:00.000Z";

function sha256Json(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

describe("P5-A1 Story Mode integration — Solo, Co-op, F5 reload and next fight", () => {
  it("Solo E2E: legacy dead Dino -> D4 validation -> buy diamond -> Cleric Raise Dead -> F5 reload -> next fight with −1 DV & poison DC 14", () => {
    const fx = buildSyntheticDeadDinoStoryFixture({
      chapterId: "ch01-caravana-perdida",
      legacyUnverifiedDeath: true,
      ramzaDiamonds: [],
      summitGoldCp: 600_000, // 6.000 PO
      ramzaGoldCp: 50_000, // 500 PO
      guntherGoldCp: 50_000, // 500 PO (total 7.000 PO)
    });

    // 1) F5 reload antes de qualquer ação: D4 nunca preenche metadados silenciosamente
    const reloadedBefore = parseCampaignSave(JSON.stringify(fx.save)).save;
    const evalBefore = evaluateStoryDeadCompanionReturn({
      save: reloadedBefore,
      returnState: getEffectiveStoryCompanionReturnState(reloadedBefore),
      companionId: fx.dinoId,
    });
    expect(evalBefore.legacyAssessment.requiresExplicitValidation).toBe(true);
    expect(evalBefore.clericCandidates[0]?.raiseDead.eligible).toBe(false);
    expect(
      evalBefore.clericCandidates[0]?.raiseDead.blocks.some(
        (b) => b.code === "legacy-death-metadata-unverified",
      ),
    ).toBe(true);
    expect(describePartyReadinessSummary(reloadedBefore).deadNames).toContain(
      "Dino Sauro (Sintético)",
    );

    // Tentar ressuscitar sem validação D4 falha fechado
    expect(() =>
      executeStoryClericCompanionResurrection({
        save: reloadedBefore,
        returnState: getEffectiveStoryCompanionReturnState(reloadedBefore),
        companionId: fx.dinoId,
        casterHeroId: fx.ramzaId,
        spellId: "raise-dead",
        ledgerKey: "solo:blocked-before-d4",
        timestamp: FIXED_NOW,
      }),
    ).toThrow(/legad|validação|metadad|confirm/i);

    // 2) Validação explícita D4 pelo jogador
    const validated = applyStoryLegacyDeathValidation({
      save: reloadedBefore,
      returnState: getEffectiveStoryCompanionReturnState(reloadedBefore),
      companionId: fx.dinoId,
      ledgerKey: "solo:d4-validate:1",
      validation: {
        deathAtElapsedSeconds: reloadedBefore.journeyClock!.elapsedSeconds - 1_800,
        deathCause: "hp-damage",
        bodyState: "whole",
        validatedBy: "owner",
        explicitUserConfirmed: true,
        notePt: "Caiu em combate físico anterior",
      },
      timestamp: FIXED_NOW,
    });
    expect(
      validated.save.companionReturnState?.deathMetadataByCompanionId[fx.dinoId]
        ?.legacyValidation,
    ).toBeDefined();

    // Ainda bloqueado por ausência de diamante físico (D1 — ouro solto não substitui diamante)
    const evalAfterD4 = evaluateStoryDeadCompanionReturn({
      save: validated.save,
      returnState: getEffectiveStoryCompanionReturnState(validated.save),
      companionId: fx.dinoId,
    });
    expect(
      evalAfterD4.clericCandidates[0]?.raiseDead.blocks.some(
        (b) => b.code === "missing-physical-diamonds",
      ),
    ).toBe(true);

    // 3) Compra de diamante físico (5.000 PO) no santuário do Cap. 1 (com viagem no relógio)
    const clockBeforeBuy = validated.save.journeyClock!.elapsedSeconds;
    const bought = executeSanctuaryDiamondPurchase({
      save: validated.save,
      returnState: getEffectiveStoryCompanionReturnState(validated.save),
      buyerHeroId: fx.ramzaId,
      diamondItemId: "diamond-5000gp",
      quantity: 1,
      ledgerKey: "solo:buy-diamond:1",
      timestamp: FIXED_NOW,
    });
    expect(bought.save.journeyClock!.elapsedSeconds).toBeGreaterThan(clockBeforeBuy);
    const totalGoldAfterBuy = bought.save.party.reduce((s, h) => s + (h.goldCp ?? 0), 0);
    expect(totalGoldAfterBuy).toBe(200_000); // 7.000 PO - 5.000 PO = 2.000 PO
    const ramzaAfterBuy = bought.save.party.find((h) => h.id === fx.ramzaId)!;
    expect(
      (ramzaAfterBuy.inventoryInstances ?? []).some(
        (i) => i.itemId === "diamond-5000gp" && i.quantity >= 1,
      ),
    ).toBe(true);

    // 4) Ramza conjura Reviver os Mortos (5º círculo, +60s, consome diamante e espaço preparado)
    const clockBeforeCast = bought.save.journeyClock!.elapsedSeconds;
    const raised = executeStoryClericCompanionResurrection({
      save: bought.save,
      returnState: getEffectiveStoryCompanionReturnState(bought.save),
      companionId: fx.dinoId,
      casterHeroId: fx.ramzaId,
      spellId: "raise-dead",
      ledgerKey: "solo:raise-dead:1",
      timestamp: FIXED_NOW,
    });
    expect(raised.save.journeyClock!.elapsedSeconds).toBe(clockBeforeCast + 60);
    const dinoRaised = raised.save.companions!.find((c) => c.id === fx.dinoId)!;
    expect(dinoRaised.status).toBe("active");
    expect(dinoRaised.vitals.currentHp).toBe(5); // 6 DV base -> 5 DV após −1 DV => PV = 5
    expect(
      raised.save.companionReturnState?.deathMetadataByCompanionId[fx.dinoId]?.deathLostHd,
    ).toBe(1);
    // Zero descanso grátis: Gunther continua ferido (62 PV) e slots anteriores de Ramza continuam gastos
    expect(raised.save.partyVitals?.[fx.guntherId]?.currentHp).toBe(62);
    const ramzaSpent = raised.save.partyVitals?.[fx.ramzaId]?.spentPreparedEntryIds ?? [];
    expect(ramzaSpent).toContain("cleric:1:0");
    expect(ramzaSpent.length).toBeGreaterThanOrEqual(2);

    // 5) F5 Reload após ressurreição preserva todos os fatores (PV, DV perdido, slot gasto, diamante consumido)
    const afterF5 = parseCampaignSave(JSON.stringify(raised.save)).save;
    expect(afterF5.companions!.find((c) => c.id === fx.dinoId)?.vitals.currentHp).toBe(5);
    expect(
      afterF5.companionReturnState?.deathMetadataByCompanionId[fx.dinoId]?.deathLostHd,
    ).toBe(1);

    // 6) Próxima luta (startChapterCombat): Dino entra com 5 DV, 5 PV, BBA 3 e Veneno CD 14 (10 + floor(5/2) + 2)
    const inCombat = startChapterCombat(afterF5, "ch01-caravana-perdida", FIXED_NOW);
    expect(inCombat.phase).toBe("combat");
    const combat = inCombat.activeCombat!;
    const dinoUnit = combat.combatants.find((c) => c.companionMeta?.companionId === fx.dinoId);
    expect(dinoUnit).toBeDefined();
    expect(dinoUnit!.hp).toBe(5);
    expect(dinoUnit!.hitDiceCount).toBe(5);
    expect(dinoUnit!.level).toBe(5);
    expect(dinoUnit!.bab).toBe(3);
    const poisonSpec = dinoUnit!.abilitiesSpec?.find((a) => a.effect.kind === "poison");
    expect(poisonSpec?.effect.kind === "poison" ? poisonSpec.effect.saveDc : null).toBe(14);

    // Gunther e Ramza preservam desgaste real na próxima luta (sem reset gratuito)
    const guntherUnit = combat.combatants.find((c) => c.id === fx.guntherId)!;
    expect(guntherUnit.hp).toBe(62);
    const ramzaUnit = combat.combatants.find((c) => c.id === fx.ramzaId)!;
    const spentRaiseEntry = ramzaUnit.preparedEntries?.find((e) => e.spellId === "raise-dead");
    expect(spentRaiseEntry?.spent).toBe(true);
  });

  it("Solo E2E: Temple service in Cap. 4 charges 5,450 gp, persists across checkpoint/retry, and Cap. 9 blocks temple/diamonds", () => {
    const fx = buildSyntheticDeadDinoStoryFixture({
      chapterId: "ch04-cripta-sem-descanso",
      legacyUnverifiedDeath: true,
      summitGoldCp: 600_000,
      ramzaDiamonds: [],
    });
    const validated = applyStoryLegacyDeathValidation({
      save: fx.save,
      returnState: getEffectiveStoryCompanionReturnState(fx.save),
      companionId: fx.dinoId,
      ledgerKey: "solo:cap4:d4",
      validation: {
        deathAtElapsedSeconds: fx.save.journeyClock!.elapsedSeconds - 600,
        deathCause: "hp-damage",
        bodyState: "whole",
        validatedBy: "owner",
        explicitUserConfirmed: true,
      },
      timestamp: FIXED_NOW,
    });

    const goldBefore = validated.save.party.reduce((s, h) => s + (h.goldCp ?? 0), 0);
    const templeResult = executeStoryTempleCompanionService({
      save: validated.save,
      returnState: getEffectiveStoryCompanionReturnState(validated.save),
      companionId: fx.dinoId,
      serviceKind: "raise-dead",
      paymentMode: "gold-only",
      ledgerKey: "solo:cap4:temple-raise",
      timestamp: FIXED_NOW,
    });
    const goldAfter = templeResult.save.party.reduce((s, h) => s + (h.goldCp ?? 0), 0);
    expect(goldBefore - goldAfter).toBe(545_000); // 5.450 PO exatos
    expect(templeResult.save.companions!.find((c) => c.id === fx.dinoId)?.status).toBe("active");
    expect(templeResult.save.partyVitals?.[fx.guntherId]?.currentHp).toBe(62);
    expect(
      templeResult.save.companionReturnState?.deathMetadataByCompanionId[fx.dinoId]?.deathLostHd,
    ).toBe(1);

    // Checkpoint + retry preserva companionReturnStateSnapshot (penalidade não desaparece ao tentar de novo)
    const combatStart = startChapterCombat(
      templeResult.save,
      "ch01-caravana-perdida",
      FIXED_NOW,
    );
    expect(
      combatStart.checkpoint?.companionReturnStateSnapshot?.deathMetadataByCompanionId[fx.dinoId]
        ?.deathLostHd,
    ).toBe(1);
    const retried = restartChapterFromCheckpoint(combatStart, FIXED_NOW);
    const dinoAfterRetry = retried.activeCombat!.combatants.find(
      (c) => c.companionMeta?.companionId === fx.dinoId,
    );
    expect(dinoAfterRetry?.hitDiceCount).toBe(5);
    expect(dinoAfterRetry?.hp).toBe(5);

    // Cap. 9 bloqueia templo e compra de diamantes (sem teleporte)
    const cap9Fx = buildSyntheticDeadDinoStoryFixture({
      chapterId: "ch09-passagem-inundada",
      summitGoldCp: 1_000_000,
    });
    const cap9Eval = evaluateStoryDeadCompanionReturn({
      save: cap9Fx.save,
      returnState: getEffectiveStoryCompanionReturnState(cap9Fx.save),
      companionId: cap9Fx.dinoId,
    });
    expect(cap9Eval.temple.sanctuary.accessible).toBe(false);
    expect(cap9Eval.temple.canBuyPhysicalDiamonds).toBe(false);
  });

  it("Solo E2E: Druid 24h replacement ritual archives dead Dino, survives F5 parseStoryCompanions, and spawns only the new animal", () => {
    const fx = buildSyntheticDeadDinoStoryFixture({
      chapterId: "ch09-passagem-inundada",
      legacyUnverifiedDeath: true,
    });
    const clockBefore = fx.save.journeyClock!.elapsedSeconds;

    const ritual = executeDruidReplacementRitual({
      save: fx.save,
      returnState: getEffectiveStoryCompanionReturnState(fx.save),
      request: {
        companionId: fx.dinoId,
        ownerHeroId: fx.summitId,
        newSpeciesId: "wolf",
        newName: "Fenrir das Cinzas",
        knownTricks: ["attack", "defend", "heel"],
        bonusTricks: [],
        confirmedSeparateNewAnimal: true,
        ledgerKey: "solo:druid-24h:1",
      },
      timestamp: FIXED_NOW,
    });

    // +24h no relógio, buff Pele de Árvore expirado, zero cura/reset gratuito em Gunther e Ramza
    expect(ritual.save.journeyClock!.elapsedSeconds).toBe(clockBefore + 86_400);
    expect(ritual.save.partyVitals?.[fx.guntherId]?.currentHp).toBe(62);
    expect(ritual.save.partyVitals?.[fx.summitId]?.activeEffects ?? []).toHaveLength(0);
    expect(ritual.save.partyVitals?.[fx.ramzaId]?.spentPreparedEntryIds).toContain("cleric:1:0");

    // F5 Reload preserva histórico: Dino morto arquivado + Fenrir ativo (parser partial-unique!)
    const reloaded = parseCampaignSave(JSON.stringify(ritual.save)).save;
    expect(reloaded.companions).toHaveLength(2);
    const archivedDino = reloaded.companions!.find((c) => c.id === fx.dinoId);
    const newWolf = reloaded.companions!.find((c) => c.name === "Fenrir das Cinzas");
    expect(archivedDino?.status).toBe("dead");
    expect(newWolf?.status).toBe("active");
    expect(newWolf?.id).not.toBe(fx.dinoId);
    expect(
      reloaded.companionReturnState?.deathMetadataByCompanionId[fx.dinoId]?.replacedByCompanionId,
    ).toBe(newWolf?.id);

    // Próxima luta spawna SOMENTE o novo lobo (nunca o Dino morto arquivado)
    const combatSave = startChapterCombat(reloaded, "ch01-caravana-perdida", FIXED_NOW);
    const compUnits = combatSave.activeCombat!.combatants.filter((c) => Boolean(c.companionMeta));
    expect(compUnits).toHaveLength(1);
    expect(compUnits[0]!.name).toBe("Fenrir das Cinzas");
    expect(compUnits[0]!.companionMeta?.companionId).toBe(newWolf!.id);
  });

  it("Co-op server pipeline: Zod validation, ownership, consent & readiness CAS revision sync, restore & projection privacy", () => {
    const fx = buildSyntheticDeadDinoStoryFixture({
      chapterId: "ch01-caravana-perdida",
      legacyUnverifiedDeath: true,
      ramzaDiamonds: [],
      ramzaGoldCp: 600_000,
      summitGoldCp: 50_000,
    });

    const wrapReq = (command: unknown) => ({
      key: "00000000-0000-4000-8000-000000000001",
      expectedRevision: 1,
      sessionId: null,
      command,
    });

    // 1) Validação Zod (rejeita confirmação falsa em D4 e D3)
    expect(
      onlineInput.safeParse(
        wrapReq({
          type: "companion-return-validate-legacy",
          companionId: fx.dinoId,
          deathAtElapsedSeconds: 3600,
          deathCause: "hp-damage",
          bodyState: "whole",
          explicitUserConfirmed: false,
        }),
      ).success,
    ).toBe(false);
    expect(
      onlineInput.safeParse(
        wrapReq({
          type: "companion-return-druid-ritual",
          companionId: fx.dinoId,
          ownerHeroId: fx.summitId,
          newSpeciesId: "wolf",
          newName: "Fenrir",
          knownTricks: ["attack"],
          bonusTricks: [],
          confirmedSeparateNewAnimal: false,
        }),
      ).success,
    ).toBe(false);
    expect(
      onlineInput.safeParse(
        wrapReq({
          type: "companion-return-buy-diamond",
          buyerHeroId: fx.ramzaId,
          diamondItemId: "diamond-5000gp",
          quantity: 1,
        }),
      ).success,
    ).toBe(true);

    const p1 = "user-summit-synth";
    const p2 = "user-ramza-synth";

    // 2) Ownership: p2 (Ramza) NÃO pode validar morte legada do Dino de p1
    expect(() =>
      transition(
        fx.save,
        p2,
        false,
        {
          type: "companion-return-validate-legacy",
          companionId: fx.dinoId,
          deathAtElapsedSeconds: fx.save.journeyClock!.elapsedSeconds - 600,
          deathCause: "hp-damage",
          bodyState: "whole",
          explicitUserConfirmed: true,
        },
        FIXED_NOW,
        { requestKey: "req-unauth-d4" },
      ),
    ).toThrow();

    // 3) p1 (dono) valida morte legada
    const s1 = transition(
      fx.save,
      p1,
      true,
      {
        type: "companion-return-validate-legacy",
        companionId: fx.dinoId,
        deathAtElapsedSeconds: fx.save.journeyClock!.elapsedSeconds - 600,
        deathCause: "hp-damage",
        bodyState: "whole",
        explicitUserConfirmed: true,
      },
      FIXED_NOW,
      { requestKey: "req-p1-d4" },
    );

    // 4) p2 compra diamante físico com o próprio ouro
    const s2 = transition(
      s1,
      p2,
      false,
      {
        type: "companion-return-buy-diamond",
        buyerHeroId: fx.ramzaId,
        diamondItemId: "diamond-5000gp",
        quantity: 1,
      },
      FIXED_NOW,
      { requestKey: "req-p2-diamond" },
    );

    // 5) p2 tenta conjurar Reviver os Mortos SEM consentimento do dono -> bloqueado
    expect(() =>
      transition(
        s2,
        p2,
        false,
        {
          type: "companion-return-cleric-resurrect",
          companionId: fx.dinoId,
          casterHeroId: fx.ramzaId,
          spellId: "raise-dead",
        },
        FIXED_NOW,
        { requestKey: "req-p2-no-consent" },
      ),
    ).toThrow(/consentimento/i);

    // 6) p1 concede consentimento -> saveRevision sincroniza com s3.revision (CAS)
    const s3 = transition(
      s2,
      p1,
      true,
      {
        type: "companion-return-coop-consent",
        companionId: fx.dinoId,
        spellId: "raise-dead",
      },
      FIXED_NOW,
      { requestKey: "req-p1-consent" },
    );
    expect(
      s3.companionReturnState?.coopResurrectionConsents[`${fx.dinoId}:raise-dead`]?.saveRevision,
    ).toBe(s3.revision);

    // 7) p2 conjura Reviver os Mortos agora com consentimento válido -> SUCESSO
    const s4 = transition(
      s3,
      p2,
      false,
      {
        type: "companion-return-cleric-resurrect",
        companionId: fx.dinoId,
        casterHeroId: fx.ramzaId,
        spellId: "raise-dead",
      },
      FIXED_NOW,
      { requestKey: "req-p2-cast-ok" },
    );
    expect(s4.companions!.find((c) => c.id === fx.dinoId)?.status).toBe("active");
    expect(s4.companions!.find((c) => c.id === fx.dinoId)?.vitals.currentHp).toBe(5);

    // 8) restore() estrito + projectCoopStateForPlayer() preserva estado público e oculta checkpoint snapshot
    const snapped = snapshot(s4);
    const restored = restore(
      snapped,
      s4.revision,
      s4.party.map((hero) => ({ userId: hero.ownerId!, classId: hero.classId, hero })),
    );
    expect(
      restored.companionReturnState?.deathMetadataByCompanionId[fx.dinoId]?.deathLostHd,
    ).toBe(1);
    const projected = projectCoopStateForPlayer(s4, p2);
    expect(
      projected.progress.companionReturnState?.deathMetadataByCompanionId[fx.dinoId]?.deathLostHd,
    ).toBe(1);
    expect(
      (projected.progress.checkpoint as { companionReturnStateSnapshot?: unknown } | null)
        ?.companionReturnStateSnapshot,
    ).toBeUndefined();

    // 9) Co-op Ritual de 24h exige prontidão do colega online (p2) antes de p1 executar
    expect(() =>
      transition(
        fx.save,
        p1,
        true,
        {
          type: "companion-return-druid-ritual",
          companionId: fx.dinoId,
          ownerHeroId: fx.summitId,
          newSpeciesId: "wolf",
          newName: "Lobo Co-op",
          knownTricks: ["attack", "defend", "heel"],
          bonusTricks: [],
          confirmedSeparateNewAnimal: true,
        },
        FIXED_NOW,
        { onlineOtherUserIds: [p2], requestKey: "req-coop-ritual-unready" },
      ),
    ).toThrow(/prontidão|online/i);

    const r1 = transition(
      fx.save,
      p2,
      false,
      {
        type: "companion-return-coop-ready",
        companionId: fx.dinoId,
        actionKind: "druid-ritual-24h",
      },
      FIXED_NOW,
      { requestKey: "req-p2-ready" },
    );
    expect(r1.companionReturnState?.coopClockReadiness?.saveRevision).toBe(r1.revision);
    expect(r1.companionReturnState?.coopClockReadiness?.readyUserIds).toContain(p2);

    const r2 = transition(
      r1,
      p1,
      true,
      {
        type: "companion-return-druid-ritual",
        companionId: fx.dinoId,
        ownerHeroId: fx.summitId,
        newSpeciesId: "wolf",
        newName: "Lobo Co-op",
        knownTricks: ["attack", "defend", "heel"],
        bonusTricks: [],
        confirmedSeparateNewAnimal: true,
      },
      FIXED_NOW,
      { onlineOtherUserIds: [p2], requestKey: "req-p1-ritual-ok" },
    );
    expect(r2.companions!.find((c) => c.name === "Lobo Co-op")?.status).toBe("active");
    expect(r2.companions!.find((c) => c.id === fx.dinoId)?.status).toBe("dead");
  });

  it("recordFreshStoryCompanionDeaths records alive->dead transitions while keeping pre-existing legacy deaths unverified (D4)", () => {
    const fx = buildSyntheticDeadDinoStoryFixture({ legacyUnverifiedDeath: true });
    const legacyDino = fx.save.companions![0]!;
    const freshWolf = {
      ...structuredClone(legacyDino),
      id: "synthetic-fresh-wolf",
      name: "Lobo Novo",
      status: "active" as const,
      vitals: {
        currentHp: 18,
        maxHp: 18,
        nonlethalDamage: 0,
        conditions: [],
        updatedAt: FIXED_NOW,
      },
    };
    const deadFreshWolf = {
      ...structuredClone(freshWolf),
      status: "dead" as const,
      vitals: { ...freshWolf.vitals, currentHp: -12, conditions: ["dead" as const] },
    };

    const nextState = recordFreshStoryCompanionDeaths(
      [legacyDino, freshWolf],
      [legacyDino, deadFreshWolf],
      createInitialStoryCompanionReturnState(),
      14_400,
    );

    // Novo morto ganha metadados completos de relógio/causa/corpo
    expect(nextState?.deathMetadataByCompanionId["synthetic-fresh-wolf"]).toMatchObject({
      deathAtElapsedSeconds: 14_400,
      deathCause: "hp-damage",
      bodyState: "whole",
    });
    // Morto legado pré-existente NÃO é tocado (D4 estrito!)
    expect(nextState?.deathMetadataByCompanionId[fx.dinoId]).toBeUndefined();
  });

  it("Co-op 3-account QA matrix: P3 ACL denials, anti-gold-theft, stale-consent CAS, 3-player online readiness & idempotency replay", () => {
    const fx = buildSyntheticDeadDinoStoryFixture({
      chapterId: "ch04-cripta-sem-descanso",
      legacyUnverifiedDeath: true,
      ramzaDiamonds: [],
      summitGoldCp: 100_000, // 1.000 PO (insuficiente para 5.450 PO sem roubar de P3)
      ramzaGoldCp: 600_000, // 6.000 PO
      guntherGoldCp: 1_000_000, // 10.000 PO (P3 — NUNCA pode ser debitado sem autorização)
    });

    const p1 = "user-summit-synth";
    const p2 = "user-ramza-synth";
    const p3 = "user-gunther-synth";

    // 1) P3 (Gunther) recebe denied em TODAS as ações sobre o Dino de P1 ou herói de P2
    const p3DeniedCommands = [
      {
        type: "companion-return-validate-legacy" as const,
        companionId: fx.dinoId,
        deathAtElapsedSeconds: 3_600,
        deathCause: "hp-damage" as const,
        bodyState: "whole" as const,
        explicitUserConfirmed: true as const,
      },
      {
        type: "companion-return-coop-consent" as const,
        companionId: fx.dinoId,
        spellId: "raise-dead" as const,
      },
      {
        type: "companion-return-temple-service" as const,
        companionId: fx.dinoId,
        serviceKind: "raise-dead" as const,
        paymentMode: "gold-only" as const,
      },
      {
        type: "companion-return-druid-ritual" as const,
        companionId: fx.dinoId,
        ownerHeroId: fx.summitId,
        newSpeciesId: "wolf",
        newName: "Lobo Invasor",
        knownTricks: ["attack" as const],
        bonusTricks: [],
        confirmedSeparateNewAnimal: true as const,
      },
      {
        type: "companion-return-cleric-resurrect" as const,
        companionId: fx.dinoId,
        casterHeroId: fx.ramzaId,
        spellId: "raise-dead" as const,
      },
      {
        type: "companion-return-buy-diamond" as const,
        buyerHeroId: fx.ramzaId,
        diamondItemId: "diamond-5000gp" as const,
        quantity: 1,
      },
    ];
    for (const cmd of p3DeniedCommands) {
      expect(() =>
        transition(fx.save, p3, false, cmd, FIXED_NOW, {
          onlineOtherUserIds: [p1, p2],
          requestKey: `p3-denied-${cmd.type}`,
        }),
      ).toThrow();
    }

    // 2) P1 valida morte legada; serviço de templo em ouro NÃO pode puxar os 10.000 PO de P3
    const sValidated = transition(
      fx.save,
      p1,
      true,
      {
        type: "companion-return-validate-legacy",
        companionId: fx.dinoId,
        deathAtElapsedSeconds: fx.save.journeyClock!.elapsedSeconds - 600,
        deathCause: "hp-damage",
        bodyState: "whole",
        explicitUserConfirmed: true,
      },
      FIXED_NOW,
      { requestKey: "p1-d4-3acc" },
    );
    const evalP1 = evaluateStoryDeadCompanionReturn({
      save: sValidated,
      returnState: getEffectiveStoryCompanionReturnState(sValidated),
      companionId: fx.dinoId,
      coop: { actingUserId: p1, onlineOtherUserIds: [p2, p3] },
    });
    const raiseSvc = evalP1.temple.services.find((s) => s.serviceKind === "raise-dead")!;
    expect(raiseSvc.availablePartyGoldCp).toBe(100_000); // Apenas saldo de P1 (nunca P2/P3!)
    expect(raiseSvc.eligible).toBe(false);
    expect(raiseSvc.blocks.some((b) => b.code === "insufficient-funds")).toBe(true);
    expect(raiseSvc.blocks.some((b) => b.code === "coop-travel-readiness-required")).toBe(true);
    // Mesmo com colegas online, P2 (Ramza) vê compra de diamante físico disponível no santuário
    const evalP2 = evaluateStoryDeadCompanionReturn({
      save: sValidated,
      returnState: getEffectiveStoryCompanionReturnState(sValidated),
      companionId: fx.dinoId,
      coop: { actingUserId: p2, onlineOtherUserIds: [p1, p3] },
    });
    expect(evalP2.temple.canBuyPhysicalDiamonds).toBe(true);
    // P1 (dono do Dino) também vê `owner-consent-required` no card do Clérigo de P2 para poder clicar no botão de consentimento
    expect(
      evalP1.clericCandidates[0]?.raiseDead.blocks.some(
        (b) => b.code === "owner-consent-required",
      ),
    ).toBe(true);

    // 3) Stale-consent CAS: P2 compra diamante, P1 concede consentimento na rev N,
    //    mas P3 avança revisão (N -> N+1) antes de P2 conjurar -> consentimento antigo é invalidado!
    const sDiamond = transition(
      sValidated,
      p2,
      false,
      {
        type: "companion-return-buy-diamond",
        buyerHeroId: fx.ramzaId,
        diamondItemId: "diamond-5000gp",
        quantity: 1,
      },
      FIXED_NOW,
      { requestKey: "p2-buy-diamond-3acc" },
    );
    const sConsentStale = transition(
      sDiamond,
      p1,
      true,
      {
        type: "companion-return-coop-consent",
        companionId: fx.dinoId,
        spellId: "raise-dead",
      },
      FIXED_NOW,
      { requestKey: "p1-consent-stale" },
    );
    // P3 dispara comando que incrementa revision (rev N -> N+1)
    const sAfterP3Bump = transition(
      sConsentStale,
      p3,
      false,
      {
        type: "companion-return-coop-ready",
        companionId: fx.dinoId,
        actionKind: "temple-travel",
      },
      FIXED_NOW,
      { requestKey: "p3-bump-rev" },
    );
    expect(() =>
      transition(
        sAfterP3Bump,
        p2,
        false,
        {
          type: "companion-return-cleric-resurrect",
          companionId: fx.dinoId,
          casterHeroId: fx.ramzaId,
          spellId: "raise-dead",
        },
        FIXED_NOW,
        { requestKey: "p2-cast-with-stale-consent" },
      ),
    ).toThrow(/consentimento/i);

    // Novo consentimento de P1 na revisão atual desbloqueia conjuração de P2
    const sConsentFresh = transition(
      sAfterP3Bump,
      p1,
      true,
      {
        type: "companion-return-coop-consent",
        companionId: fx.dinoId,
        spellId: "raise-dead",
      },
      FIXED_NOW,
      { requestKey: "p1-consent-fresh" },
    );
    const sRaised = transition(
      sConsentFresh,
      p2,
      false,
      {
        type: "companion-return-cleric-resurrect",
        companionId: fx.dinoId,
        casterHeroId: fx.ramzaId,
        spellId: "raise-dead",
      },
      FIXED_NOW,
      { requestKey: "p2-cast-fresh-ok" },
    );
    expect(sRaised.companions!.find((c) => c.id === fx.dinoId)?.status).toBe("active");
    // Ouro de P3 permanece 100% intocado
    expect(sRaised.party.find((h) => h.id === fx.guntherId)?.goldCp).toBe(1_000_000);

    // 4) Prontidão 3 jogadores online ([p2, p3]) no Ritual de 24h:
    //    exige TANTO P2 quanto P3 acumulando readyUserIds entre revisões!
    const rP2Ready = transition(
      fx.save,
      p2,
      false,
      {
        type: "companion-return-coop-ready",
        companionId: fx.dinoId,
        actionKind: "druid-ritual-24h",
      },
      FIXED_NOW,
      { requestKey: "r-p2-ready" },
    );
    // Só P2 pronto -> P1 ainda bloqueado esperando P3!
    expect(() =>
      transition(
        rP2Ready,
        p1,
        true,
        {
          type: "companion-return-druid-ritual",
          companionId: fx.dinoId,
          ownerHeroId: fx.summitId,
          newSpeciesId: "wolf",
          newName: "Lobo 3 Contas",
          knownTricks: ["attack", "defend", "heel"],
          bonusTricks: [],
          confirmedSeparateNewAnimal: true,
        },
        FIXED_NOW,
        { onlineOtherUserIds: [p2, p3], requestKey: "r-p1-wait-p3" },
      ),
    ).toThrow(/prontidão|online/i);

    const rBothReady = transition(
      rP2Ready,
      p3,
      false,
      {
        type: "companion-return-coop-ready",
        companionId: fx.dinoId,
        actionKind: "druid-ritual-24h",
      },
      FIXED_NOW,
      { requestKey: "r-p3-ready" },
    );
    expect(rBothReady.companionReturnState?.coopClockReadiness?.readyUserIds).toEqual(
      expect.arrayContaining([p2, p3]),
    );
    expect(rBothReady.companionReturnState?.coopClockReadiness?.saveRevision).toBe(
      rBothReady.revision,
    );

    const rCompleted = transition(
      rBothReady,
      p1,
      true,
      {
        type: "companion-return-druid-ritual",
        companionId: fx.dinoId,
        ownerHeroId: fx.summitId,
        newSpeciesId: "wolf",
        newName: "Lobo 3 Contas",
        knownTricks: ["attack", "defend", "heel"],
        bonusTricks: [],
        confirmedSeparateNewAnimal: true,
      },
      FIXED_NOW,
      { onlineOtherUserIds: [p2, p3], requestKey: "r-p1-all-ready" },
    );
    expect(rCompleted.companions!.find((c) => c.name === "Lobo 3 Contas")?.status).toBe("active");
    expect(rCompleted.companions!.find((c) => c.id === fx.dinoId)?.status).toBe("dead");

    // 5) Idempotência por ledgerKey em compra de diamante e ritual (zero cobrança ou relógio duplo)
    const buyOnce = executeSanctuaryDiamondPurchase({
      save: sValidated,
      returnState: getEffectiveStoryCompanionReturnState(sValidated),
      buyerHeroId: fx.ramzaId,
      diamondItemId: "diamond-5000gp",
      quantity: 1,
      ledgerKey: "idem:buy:1",
      coop: { actingUserId: p2 },
      timestamp: FIXED_NOW,
    });
    const buyReplay = executeSanctuaryDiamondPurchase({
      save: buyOnce.save,
      returnState: buyOnce.returnState,
      buyerHeroId: fx.ramzaId,
      diamondItemId: "diamond-5000gp",
      quantity: 1,
      ledgerKey: "idem:buy:1",
      coop: { actingUserId: p2 },
      timestamp: FIXED_NOW,
    });
    expect(buyReplay.replayed).toBe(true);
    expect(buyReplay.save).toBe(buyOnce.save);
  });

  it("Rest never resurrects dead Dino or clears D5 penalty; Gentle Repose (60 gp) pauses decay; Temple own-diamonds charges 450 gp; global builds stay immutable", () => {
    const fx = buildSyntheticDeadDinoStoryFixture({
      chapterId: "ch04-cripta-sem-descanso",
      ramzaDiamonds: syntheticResurrectionDiamonds5k(),
      summitGoldCp: 100_000, // 1.000 PO
      ramzaGoldCp: 50_000, // 500 PO
    });
    const globalSnapshotHashBefore = sha256Json(fx.save.party);

    // 1) Descanso de 8h e 24h NUNCA ressuscitará Dino morto
    const afterNightRest = applyCompletedJourneyRest(fx.save, {
      mode: "night-8h",
      ledgerKey: "qa:rest-dead-8h",
    });
    expect(afterNightRest.save.companions!.find((c) => c.id === fx.dinoId)?.status).toBe("dead");
    expect(
      afterNightRest.save.companions!.find((c) => c.id === fx.dinoId)?.vitals.currentHp,
    ).toBeLessThanOrEqual(-10);

    // 2) Irmã Celina no Cap. 4 oferece Repouso Tranquilo (60 PO = 6.000 cp) pausando a decomposição
    const goldBeforeRepose = fx.save.party.reduce((s, h) => s + (h.goldCp ?? 0), 0);
    const repose = executeStoryTempleCompanionService({
      save: fx.save,
      returnState: getEffectiveStoryCompanionReturnState(fx.save),
      companionId: fx.dinoId,
      serviceKind: "gentle-repose",
      paymentMode: "gold-only",
      ledgerKey: "qa:cap4:gentle-repose",
      timestamp: FIXED_NOW,
    });
    const goldAfterRepose = repose.save.party.reduce((s, h) => s + (h.goldCp ?? 0), 0);
    expect(goldBeforeRepose - goldAfterRepose).toBe(6_000); // 60 PO exatos
    expect(
      repose.save.companionReturnState?.deathMetadataByCompanionId[fx.dinoId]
        ?.gentleReposeUntilElapsedSeconds,
    ).toBeGreaterThan(repose.save.journeyClock!.elapsedSeconds);

    // 3) Templo com diamantes próprios cobra APENAS 450 PO (45.000 cp) + consome diamante físico de 5.000 PO
    const goldBeforeOwnDia = repose.save.party.reduce((s, h) => s + (h.goldCp ?? 0), 0);
    const templeOwnDia = executeStoryTempleCompanionService({
      save: repose.save,
      returnState: getEffectiveStoryCompanionReturnState(repose.save),
      companionId: fx.dinoId,
      serviceKind: "raise-dead",
      paymentMode: "own-diamonds-plus-fee",
      ledgerKey: "qa:cap4:temple-own-diamonds",
      timestamp: FIXED_NOW,
    });
    const goldAfterOwnDia = templeOwnDia.save.party.reduce((s, h) => s + (h.goldCp ?? 0), 0);
    expect(goldBeforeOwnDia - goldAfterOwnDia).toBe(45_000); // 450 PO honorário apenas
    expect(templeOwnDia.save.companions!.find((c) => c.id === fx.dinoId)?.status).toBe("active");
    expect(
      templeOwnDia.save.companionReturnState?.deathMetadataByCompanionId[fx.dinoId]?.deathLostHd,
    ).toBe(1);

    // 4) Descanso de 24h após ressurreição NÃO remove deathLostHd (D5 irreparável por descanso!)
    const restAfterRaise = applyCompletedJourneyRest(templeOwnDia.save, {
      mode: "bed-rest-24h",
      ledgerKey: "qa:rest-after-raise-24h",
    });
    expect(
      restAfterRaise.save.companionReturnState?.deathMetadataByCompanionId[fx.dinoId]?.deathLostHd,
    ).toBe(1);

    // 5) Fichas originais passadas na entrada nunca foram mutadas in-place (imutabilidade pura)
    expect(sha256Json(fx.save.party)).toBe(globalSnapshotHashBefore);
  });
});
