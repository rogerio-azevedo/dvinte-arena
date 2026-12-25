import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";

const TEST_DB_URL =
  process.env.HERO_BINDING_QA_DATABASE_URL?.trim() ||
  process.env.GM_PARITY_QA_DATABASE_URL?.trim() ||
  process.env.MCP_QA_DATABASE_URL?.trim();
const HAS_QA_DB = Boolean(TEST_DB_URL);

function isLoopbackUrl(raw: string): boolean {
  try {
    const h = new URL(raw).hostname.toLowerCase();
    return h === "localhost" || h === "127.0.0.1" || h === "::1";
  } catch {
    return false;
  }
}

describe.skipIf(!HAS_QA_DB)(
  "Hotfix close_session & Reparo Auditado de Encontros Órfãos Legados (DB descartável)",
  () => {
    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let store: typeof import("./store");
    let organizerStore: typeof import("./organizer-store");
    let bindingStore: typeof import("./hero-binding-store");

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("Use apenas um Postgres loopback descartável para testes QA.");
      }
      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.GM_CAMPAIGN_ENABLED = "true";
      process.env.GM_HERO_BINDING_ENABLED = "true";
      delete process.env.GM_HERO_BINDING_CAMPAIGN_ALLOWLIST;
      process.env.GM_PC_TEMPORARY_CONTROL_ENABLED = "true";

      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      store = await import("./store");
      organizerStore = await import("./organizer-store");
      bindingStore = await import("./hero-binding-store");
    });

    async function seedCampaignWithHeroAndRoster(tag: string) {
      const gmId = `gm-${tag}-${randomUUID().slice(0, 6)}`;
      const playerId = `pl-${tag}-${randomUUID().slice(0, 6)}`;
      const now = new Date();
      await db.insert(schema.user).values([
        {
          id: gmId,
          name: `GM ${tag}`,
          email: `${gmId}@example.test`,
          emailVerified: true,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: playerId,
          name: `Player ${tag}`,
          email: `${playerId}@example.test`,
          emailVerified: true,
          createdAt: now,
          updatedAt: now,
        },
      ]);

      const camp = await store.createGmCampaign(gmId, {
        title: `Campanha ${tag}`,
        description: "Regressão close_session",
        alias: `Mestre ${tag}`,
        settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      });

      const oldBuild = generateCharacter({
        classId: "fighter",
        raceId: "human",
        level: 3,
        name: `HeroiAntigo-${tag}`,
        seed: 101,
      });
      const globalCharId = `char-${randomUUID().slice(0, 8)}`;
      const fullGlobalBuild = { ...oldBuild, id: globalCharId, ownerId: playerId };
      await db.insert(schema.character).values({
        id: globalCharId,
        ownerId: playerId,
        name: fullGlobalBuild.name,
        raceId: fullGlobalBuild.raceId,
        classId: fullGlobalBuild.classId,
        level: fullGlobalBuild.level,
        xp: fullGlobalBuild.xp,
        build: fullGlobalBuild,
      });

      const invite = await store.createGmInvite(gmId, camp.id, {
        expiresInHours: 24,
        maxUses: 2,
      });
      const accepted = await store.acceptGmInvite(playerId, `Jogador ${tag}`, invite.token, {
        alias: `Jogador ${tag}`,
        characterId: globalCharId,
      });

      const targetRoster = await organizerStore.createRosterHero(gmId, camp.id, {
        name: `HeroiNovo-${tag}`,
        playerLabel: `Jogador ${tag}`,
        raceId: "human",
        classId: "warlock",
        level: 3,
        publicSummary: "Ficha nova para vínculo",
      });

      const enc = await store.saveGmEncounterDraft(gmId, camp.id, {
        schemaVersion: 1,
        title: `Emboscada ${tag}`,
        objective: "",
        publicDescription: "",
        mapRef: { kind: "blank", mode: "grid", width: 10, height: 10 },
        mapPresetId: "blank:grid",
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "u-gob-1",
            label: "Goblin Batedor",
            source: { kind: "srd", templateId: "goblin" },
            team: "monsters",
            position: { x: 6, y: 5 },
            control: "auto",
          },
        ],
      });
      const published = await store.publishGmEncounter(gmId, camp.id, enc.id);

      return {
        gmId,
        playerId,
        campaignId: camp.id,
        globalCharId,
        oldHeroId: accepted.heroId!,
        targetRosterId: targetRoster.id,
        encounterId: enc.id,
        revisionId: published.revisionId,
      };
    }

    it("combat -> close_session e paused -> close_session finalizam gmEncounterRun com desfecho custom, preservam histórico, encerram leases/delegações e desbloqueiam vínculo", async () => {
      for (const mode of ["combat", "paused"] as const) {
        const ctx = await seedCampaignWithHeroAndRoster(mode);
        const sess = await store.openGmSession(ctx.gmId, ctx.campaignId, {
          title: `Sessão ${mode}`,
          mapRef: { kind: "blank", mode: "grid", width: 10, height: 10 },
        });
        const snap0 = await store.readGmSessionSnapshot(ctx.gmId, ctx.campaignId, sess.sessionId);

        const started = await store.executeGmSessionCommand(
          ctx.gmId,
          ctx.campaignId,
          sess.sessionId,
          {
            expectedRevision: snap0.revision,
            idempotencyKey: `start_${mode}_1`,
            command: {
              type: "start_encounter",
              revisionId: ctx.revisionId,
              seed: 42,
            },
          },
        );
        let rev = started.revision as number;

        const [runBefore] = await db
          .select()
          .from(schema.gmEncounterRun)
          .where(eq(schema.gmEncounterRun.sessionId, sess.sessionId));
        expect(runBefore).toBeDefined();
        expect(runBefore!.status).toBe("active");
        const initialLogLen = runBefore!.data.combat.log.length;

        // Cria lease de PC ativo e delegação tática ativa para validar limpeza no close_session
        const leaseId = randomUUID();
        const delegId = randomUUID();
        const now = new Date();
        await db.insert(schema.gmPcControlLease).values({
          id: leaseId,
          campaignId: ctx.campaignId,
          sessionId: sess.sessionId,
          encounterRunId: runBefore!.id,
          gmHeroId: ctx.oldHeroId,
          combatantId: ctx.oldHeroId,
          ownerUserId: ctx.playerId,
          grantedByGmUserId: ctx.gmId,
          controller: "gm_manual",
          reason: "QA close_session",
          policyVersion: 1,
          scopeKind: "single_turn",
          allowedActionKinds: ["movement", "basic_attack"],
          allowedResourceKinds: [],
          aiTactic: "balanced",
          startRound: 1,
          startTurnIndex: 0,
          status: "active",
          expiresAt: new Date(Date.now() + 600_000),
        });
        await db.insert(schema.gmCopilotCombatDelegation).values({
          id: delegId,
          campaignId: ctx.campaignId,
          sessionId: sess.sessionId,
          encounterRunId: runBefore!.id,
          grantedByUserId: ctx.gmId,
          allowedClientId: "test-client",
          status: "active",
          delegatedCombatantIds: ["u-gob-1"],
          directiveJson: { objective: "Atacar" },
          turnStateJson: null,
          expiresAt: new Date(Date.now() + 3600_000),
          createdAt: now,
          updatedAt: now,
        });

        if (mode === "paused") {
          const paused = await store.executeGmSessionCommand(
            ctx.gmId,
            ctx.campaignId,
            sess.sessionId,
            {
              expectedRevision: rev,
              idempotencyKey: `pause_${mode}_1`,
              command: { type: "pause_session", reason: "Pausa antes de fechar" },
            },
          );
          rev = paused.revision as number;
        }

        const [heroBefore] = await db
          .select()
          .from(schema.gmHero)
          .where(eq(schema.gmHero.id, ctx.oldHeroId));

        // Encerrar sessão diretamente a partir de combat ou paused
        const closed = await store.executeGmSessionCommand(
          ctx.gmId,
          ctx.campaignId,
          sess.sessionId,
          {
            expectedRevision: rev,
            idempotencyKey: `close_${mode}_1`,
            command: { type: "close_session" },
          },
        );
        expect(closed.phase).toBe("closed");
        expect(closed.closedEncounterRunIds).toEqual([runBefore!.id]);

        const [sessAfter] = await db
          .select()
          .from(schema.gmSession)
          .where(eq(schema.gmSession.id, sess.sessionId));
        expect(sessAfter!.phase).toBe("closed");
        expect(sessAfter!.closedAt).not.toBeNull();
        expect(sessAfter!.activeRunId).toBeNull();
        expect(sessAfter!.pausedReason).toBeNull();

        const [runAfter] = await db
          .select()
          .from(schema.gmEncounterRun)
          .where(eq(schema.gmEncounterRun.id, runBefore!.id));
        expect(runAfter!.status).toBe("finished");
        expect(runAfter!.data.outcome).toBe("custom");
        expect(runAfter!.data.combat.status).not.toBe("party_won");
        expect(runAfter!.data.combat.status).not.toBe("party_lost");
        expect(runAfter!.data.combat.log.length).toBeGreaterThanOrEqual(initialLogLen);

        // Nenhuma recompensa (XP/ouro) inventada
        const [heroAfter] = await db
          .select()
          .from(schema.gmHero)
          .where(eq(schema.gmHero.id, ctx.oldHeroId));
        expect(heroAfter!.build.xp).toBe(heroBefore!.build.xp);
        expect(heroAfter!.build.goldCp).toBe(heroBefore!.build.goldCp);

        // Lease e delegação encerrados
        const [leaseAfter] = await db
          .select()
          .from(schema.gmPcControlLease)
          .where(eq(schema.gmPcControlLease.id, leaseId));
        expect(leaseAfter!.status).toBe("revoked");
        const [delegAfter] = await db
          .select()
          .from(schema.gmCopilotCombatDelegation)
          .where(eq(schema.gmCopilotCombatDelegation.id, delegId));
        expect(delegAfter!.status).toBe("completed");

        // Vínculo de herói desbloqueado imediatamente
        const preview = await bindingStore.previewHeroRosterBinding(ctx.gmId, ctx.campaignId, {
          targetUserId: ctx.playerId,
          rosterId: ctx.targetRosterId,
        });
        expect(preview.canProceed).toBe(true);
        expect(preview.blockers).toHaveLength(0);
      }
    });

    it("repara órfão legado de sessão fechada com auditoria/idempotência, sem relaxar guarda de combate ativo nem vazar entre campanhas, e permite vínculo preservando herói anterior", async () => {
      const campA = await seedCampaignWithHeroAndRoster("orphanA");
      const campB = await seedCampaignWithHeroAndRoster("activeB");
      const campC = await seedCampaignWithHeroAndRoster("orphanC");

      // Campanha A: simula exatamente o estado legado de Teste Campanha (sessão closed + active_run_id + run paused)
      const sessA = await store.openGmSession(campA.gmId, campA.campaignId, {
        title: "Sessão Legada A",
        mapRef: { kind: "blank", mode: "grid", width: 10, height: 10 },
      });
      const snapA0 = await store.readGmSessionSnapshot(campA.gmId, campA.campaignId, sessA.sessionId);
      const startedA = await store.executeGmSessionCommand(
        campA.gmId,
        campA.campaignId,
        sessA.sessionId,
        {
          expectedRevision: snapA0.revision,
          idempotencyKey: "start_a",
          command: { type: "start_encounter", revisionId: campA.revisionId, seed: 42 },
        },
      );
      await store.executeGmSessionCommand(campA.gmId, campA.campaignId, sessA.sessionId, {
        expectedRevision: startedA.revision as number,
        idempotencyKey: "pause_a",
        command: { type: "pause_session", reason: "Pausa legada" },
      });
      const [runA] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.sessionId, sessA.sessionId));
      const originalClosedAtA = new Date("2026-12-25T16:07:50.621Z");
      // Simula bug legado pré-hotfix: sessão fechada sem finalizar runA nem zerar activeRunId
      await db
        .update(schema.gmSession)
        .set({ phase: "closed", closedAt: originalClosedAtA, activeRunId: runA!.id })
        .where(eq(schema.gmSession.id, sessA.sessionId));

      // Campanha B: combate REALMENTE ATIVO (sessão aberta!)
      const sessB = await store.openGmSession(campB.gmId, campB.campaignId, {
        title: "Combate Ativo B",
        mapRef: { kind: "blank", mode: "grid", width: 10, height: 10 },
      });
      const snapB0 = await store.readGmSessionSnapshot(campB.gmId, campB.campaignId, sessB.sessionId);
      await store.executeGmSessionCommand(campB.gmId, campB.campaignId, sessB.sessionId, {
        expectedRevision: snapB0.revision,
        idempotencyKey: "start_b",
        command: { type: "start_encounter", revisionId: campB.revisionId, seed: 42 },
      });
      const [runB] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.sessionId, sessB.sessionId));

      // Campanha C: outro órfão legado isolado (não pode ser tocado pelo reparo da Campanha A)
      const sessC = await store.openGmSession(campC.gmId, campC.campaignId, {
        title: "Sessão Legada C",
        mapRef: { kind: "blank", mode: "grid", width: 10, height: 10 },
      });
      const snapC0 = await store.readGmSessionSnapshot(campC.gmId, campC.campaignId, sessC.sessionId);
      await store.executeGmSessionCommand(campC.gmId, campC.campaignId, sessC.sessionId, {
        expectedRevision: snapC0.revision,
        idempotencyKey: "start_c",
        command: { type: "start_encounter", revisionId: campC.revisionId, seed: 42 },
      });
      const [runC] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.sessionId, sessC.sessionId));
      await db
        .update(schema.gmSession)
        .set({ phase: "closed", closedAt: new Date("2026-12-25T15:00:00.000Z"), activeRunId: runC!.id })
        .where(eq(schema.gmSession.id, sessC.sessionId));

      // 1. Antes do reparo: guarda NÃO está relaxada — vínculo em A ainda é bloqueado com ACTIVE_ENCOUNTER_RUN
      const previewBeforeA = await bindingStore.previewHeroRosterBinding(campA.gmId, campA.campaignId, {
        targetUserId: campA.playerId,
        rosterId: campA.targetRosterId,
      });
      expect(previewBeforeA.canProceed).toBe(false);
      expect(previewBeforeA.blockers.map((b) => b.code)).toEqual(["ACTIVE_ENCOUNTER_RUN"]);
      expect(previewBeforeA.orphanedClosedSessionRunsCount).toBe(1);

      // 2. Reparo auditado na Campanha A
      const repair1 = await store.repairOrphanedEncounterRunsForCampaign(campA.gmId, campA.campaignId, {
        idempotencyKey: "repair_a_key_1",
        reason: "Hotfix órfão pós-sessão",
      });
      expect(repair1.idempotentReplay).toBe(false);
      expect(repair1.repairedCount).toBe(1);
      expect(repair1.repairedRuns[0]!.runId).toBe(runA!.id);
      expect(repair1.repairedRuns[0]!.clearedSessionActiveRunId).toBe(true);

      // Sessão A permanece closed com closedAt preservado e activeRunId=null
      const [sessAAfter] = await db
        .select()
        .from(schema.gmSession)
        .where(eq(schema.gmSession.id, sessA.sessionId));
      expect(sessAAfter!.phase).toBe("closed");
      expect(sessAAfter!.closedAt?.toISOString()).toBe(originalClosedAtA.toISOString());
      expect(sessAAfter!.activeRunId).toBeNull();

      // Run A finalizada com outcome=custom e log preservado
      const [runAAfter] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.id, runA!.id));
      expect(runAAfter!.status).toBe("finished");
      expect(runAAfter!.data.outcome).toBe("custom");
      expect(runAAfter!.data.combat.log.length).toBe(runA!.data.combat.log.length);

      // Evento de auditoria gravado em gm_event
      const eventsA = await db
        .select()
        .from(schema.gmEvent)
        .where(and(eq(schema.gmEvent.sessionId, sessA.sessionId), eq(schema.gmEvent.kind, "system")));
      expect(
        eventsA.some(
          (e) => (e.payload as { auditKind?: string } | null)?.auditKind === "repair_orphaned_encounter_runs",
        ),
      ).toBe(true);

      // 3. Idempotência: mesma chave retorna replay sem duplicar; chave diferente com 0 órfãos é no-op
      const repairReplay = await store.repairOrphanedEncounterRunsForCampaign(
        campA.gmId,
        campA.campaignId,
        { idempotencyKey: "repair_a_key_1", reason: "Hotfix órfão pós-sessão" },
      );
      expect(repairReplay.idempotentReplay).toBe(true);
      expect(repairReplay.repairedCount).toBe(1);

      await expect(
        store.repairOrphanedEncounterRunsForCampaign(campA.gmId, campA.campaignId, {
          idempotencyKey: "repair_a_key_1",
          reason: "Motivo diferente",
        }),
      ).rejects.toMatchObject({ status: 409, code: "IDEMPOTENCY_CONFLICT" });

      const repairSecond = await store.repairOrphanedEncounterRunsForCampaign(
        campA.gmId,
        campA.campaignId,
        { idempotencyKey: "repair_a_key_2" },
      );
      expect(repairSecond.repairedCount).toBe(0);

      // 4. Isolamento multi-campanha: Campanha B (combate ativo) e Campanha C (outro órfão) 100% intocadas!
      const [runBAfter] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.id, runB!.id));
      expect(runBAfter!.status).toBe("active");
      const [runCAfter] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.id, runC!.id));
      expect(runCAfter!.status).toBe("active");

      // Tentar reparar Campanha B (com combate aberto) NÃO toca nada e mantém vínculo bloqueado!
      const repairB = await store.repairOrphanedEncounterRunsForCampaign(campB.gmId, campB.campaignId, {
        idempotencyKey: "repair_b_should_noop",
      });
      expect(repairB.repairedCount).toBe(0);
      const previewB = await bindingStore.previewHeroRosterBinding(campB.gmId, campB.campaignId, {
        targetUserId: campB.playerId,
        rosterId: campB.targetRosterId,
      });
      expect(previewB.canProceed).toBe(false);
      expect(previewB.orphanedClosedSessionRunsCount).toBeUndefined();
      expect(previewB.blockers.some((b) => b.code === "ACTIVE_COMBAT")).toBe(true);
      expect(previewB.blockers.some((b) => b.code === "ACTIVE_ENCOUNTER_RUN")).toBe(true);

      // 5. Agora o vínculo em A passa limpo e preserva o herói anterior arquivado + ficha global intacta!
      const previewAfterA = await bindingStore.previewHeroRosterBinding(campA.gmId, campA.campaignId, {
        targetUserId: campA.playerId,
        rosterId: campA.targetRosterId,
      });
      expect(previewAfterA.canProceed).toBe(true);
      expect(previewAfterA.blockers).toHaveLength(0);

      const bindReceipt = await bindingStore.bindRosterHeroToMemberAsGm(campA.gmId, campA.campaignId, {
        targetUserId: campA.playerId,
        rosterId: campA.targetRosterId,
        expectedRosterRevision: previewAfterA.targetRoster.revision,
        expectedActiveHeroId: campA.oldHeroId,
        expectedActiveHeroRevision: previewAfterA.currentHero!.revision,
        preservePreviousHeroAsRoster: true,
        previousHeroArtifactsPolicy: "return_to_vault",
        reason: "Vínculo pós-reparo",
        idempotencyKey: "bind_after_repair_a",
      });
      expect(bindReceipt.previousHeroId).toBe(campA.oldHeroId);
      expect(bindReceipt.preservedRosterId).not.toBeNull();

      // Ficha global anterior 100% intacta
      const [globalChar] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, campA.globalCharId));
      expect(globalChar).toBeDefined();
      expect(globalChar!.deletedAt).toBeNull();
    });
  },
);
