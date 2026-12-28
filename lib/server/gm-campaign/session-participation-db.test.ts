import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import type {
  GmEncounterDraft,
  GmSessionSnapshot,
  PlayerSessionSnapshot,
} from "@/lib/game/gm-campaign/types";
import { currentActor } from "@/lib/rules/combat/engine";

const TEST_DB_URL = process.env.PARTICIPATION_QA_DATABASE_URL?.trim();
const HAS_QA_DB = Boolean(TEST_DB_URL);

function isLoopbackUrl(raw: string): boolean {
  try {
    const h = new URL(raw).hostname.toLowerCase();
    return h === "localhost" || h === "127.0.0.1" || h === "::1";
  } catch {
    return false;
  }
}

function extractCookies(response: Response): string {
  const setCookies = response.headers.getSetCookie?.() ?? [];
  return setCookies.map((c) => c.split(";")[0]!).join("; ");
}

describe.skipIf(!HAS_QA_DB)(
  "Participação na sessão e ausência total — Suíte E2E em PostgreSQL descartável (Implementação A)",
  () => {
    const ORIGIN = "http://localhost:3331";
    const PASS = "AusenciaTotalQa!2026";
    const GM_EMAIL = `gm.part.${randomUUID().slice(0, 8)}@dvinte.local`;
    const ANDRE_EMAIL = `andre.part.${randomUUID().slice(0, 8)}@dvinte.local`;
    const JARDEL_EMAIL = `jardel.part.${randomUUID().slice(0, 8)}@dvinte.local`;
    const OUTSIDER_EMAIL = `outsider.part.${randomUUID().slice(0, 8)}@dvinte.local`;

    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let sessoesRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/route");
    let snapshotRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/snapshot/route");
    let commandsRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/commands/route");
    let presenceRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/presence/route");
    let participationRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/participation/route");
    let pcControlRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/pc-control/route");
    let settlementRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/settlement/route");
    let absencePrefRoute: typeof import("@/app/api/mesa/[campaignId]/absence-preference/route");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");
    let delegationDomain: typeof import("@/lib/game/gm-copilot/delegation");

    let gmUserId = "";
    let gmCookie = "";
    let andreUserId = "";
    let andreCookie = "";
    let jardelUserId = "";
    let jardelCookie = "";
    let outsiderCookie = "";

    let campaignId = "";
    let kaelHeroId = "";
    let lyraHeroId = "";
    let encounter1RevId = "";
    let encounter2RevId = "";

    function req(
      urlPath: string,
      opts: { method?: string; cookie?: string; json?: unknown } = {},
    ): Request {
      const headers = new Headers({ host: "localhost:3331", origin: ORIGIN });
      if (opts.cookie) headers.set("cookie", opts.cookie);
      let body: BodyInit | undefined;
      if (opts.json !== undefined) {
        headers.set("content-type", "application/json");
        body = JSON.stringify(opts.json);
      }
      return new Request(`${ORIGIN}${urlPath}`, {
        method: opts.method ?? "GET",
        headers,
        body,
      });
    }

    async function readGmSnap(sid: string): Promise<GmSessionSnapshot> {
      const res = await snapshotRoute.GET(
        req(`/api/mesa/${campaignId}/sessoes/${sid}/snapshot`, { cookie: gmCookie }),
        { params: Promise.resolve({ campaignId, sessionId: sid }) },
      );
      expect(res.status).toBe(200);
      return (await res.json()) as GmSessionSnapshot;
    }

    async function readPlayerSnap(
      cookie: string,
      sid: string,
    ): Promise<PlayerSessionSnapshot> {
      const res = await snapshotRoute.GET(
        req(`/api/mesa/${campaignId}/sessoes/${sid}/snapshot`, { cookie }),
        { params: Promise.resolve({ campaignId, sessionId: sid }) },
      );
      expect(res.status).toBe(200);
      return (await res.json()) as PlayerSessionSnapshot;
    }

    async function sendCmd(
      cookie: string,
      sid: string,
      expectedRevision: number,
      command: Record<string, unknown>,
      idempotencyKey = `k_${randomUUID().slice(0, 12)}`,
    ) {
      return commandsRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sid}/commands`, {
          method: "POST",
          cookie,
          json: { expectedRevision, idempotencyKey, command },
        }),
        { params: Promise.resolve({ campaignId, sessionId: sid }) },
      );
    }

    async function sendHeartbeat(
      cookie: string,
      sid: string,
      status: "active" | "leave" = "active",
      clientTabId = `tab_${randomUUID().slice(0, 10)}`,
    ) {
      return presenceRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sid}/presence`, {
          method: "POST",
          cookie,
          json: { clientTabId, status, visibilityState: "visible" },
        }),
        { params: Promise.resolve({ campaignId, sessionId: sid }) },
      );
    }

    async function resolveAllPendingInitiative(sid: string) {
      let snap = await readGmSnap(sid);
      for (let guard = 0; guard < 12; guard += 1) {
        const pending = snap.encounter?.combat.interactiveRolls?.pending ?? [];
        if (pending.length === 0) break;
        const nextReq = pending[0]!;
        const lease = (snap.activePcControlLeases ?? []).find(
          (l) => l.combatantId === nextReq.actorId,
        );
        if (lease?.controller === "game_ai") {
          const r = await sendCmd(gmCookie, sid, snap.revision, {
            type: "ai_step_action",
            actorId: nextReq.actorId,
          });
          expect(r.status).toBe(200);
        } else if (lease?.controller === "gm_manual") {
          const r = await sendCmd(gmCookie, sid, snap.revision, {
            type: "combat_action",
            action: {
              type: "resolve-roll",
              actorId: nextReq.actorId,
              rollRequestId: nextReq.id,
            },
          });
          expect(r.status).toBe(200);
        } else {
          const cookie =
            nextReq.authorizedOwnerUserId === andreUserId
              ? andreCookie
              : nextReq.authorizedOwnerUserId === jardelUserId
                ? jardelCookie
                : gmCookie;
          const r = await sendCmd(cookie, sid, snap.revision, {
            type: "combat_action",
            action: {
              type: "resolve-roll",
              actorId: nextReq.actorId,
              rollRequestId: nextReq.id,
            },
          });
          expect(r.status).toBe(200);
        }
        snap = await readGmSnap(sid);
      }
      expect(snap.encounter?.combat.interactiveRolls?.pending ?? []).toHaveLength(0);
    }

    async function forceTurnTo(sid: string, runId: string, combatantId: string) {
      await resolveAllPendingInitiative(sid);
      const [row] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.id, runId));
      const data = structuredClone(row!.data);
      const idx = data.combat.initiative.findIndex((i) => i.id === combatantId);
      expect(idx).toBeGreaterThanOrEqual(0);
      data.combat.turnIndex = idx;
      delete data.combat.pendingAoo;
      const actor = data.combat.combatants.find((c) => c.id === combatantId)!;
      actor.flatFooted = false;
      actor.usedStandard = false;
      actor.usedMove = false;
      actor.usedFullRound = false;
      actor.fiveFootStepUsed = false;
      actor.movedThisTurn = false;
      actor.movedFeet = 0;
      actor.position = { x: 2, y: 2 };
      const foe = data.combat.combatants.find((c) => c.team === "monsters")!;
      foe.position = { x: 3, y: 2 };
      foe.hp = foe.maxHp;
      await db
        .update(schema.gmEncounterRun)
        .set({ data, updatedAt: new Date() })
        .where(eq(schema.gmEncounterRun.id, runId));
    }

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error(
          "PARTICIPATION_QA_DATABASE_URL precisa apontar para Postgres loopback descartável.",
        );
      }
      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.BETTER_AUTH_URL = ORIGIN;
      process.env.BETTER_AUTH_SECRET =
        process.env.BETTER_AUTH_SECRET ||
        "qa-session-participation-secret-at-least-32-chars-2026";
      process.env.GM_CAMPAIGN_ENABLED = "true";
      process.env.GM_PC_TEMPORARY_CONTROL_ENABLED = "true";

      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      authRoutes = await import("@/app/api/auth/[...all]/route");
      sessoesRoute = await import("@/app/api/mesa/[campaignId]/sessoes/route");
      snapshotRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/snapshot/route"
      );
      commandsRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/commands/route"
      );
      presenceRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/presence/route"
      );
      participationRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/participation/route"
      );
      pcControlRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/pc-control/route"
      );
      settlementRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/settlement/route"
      );
      absencePrefRoute = await import(
        "@/app/api/mesa/[campaignId]/absence-preference/route"
      );
      gmStore = await import("@/lib/server/gm-campaign/store");
      delegationDomain = await import("@/lib/game/gm-copilot/delegation");

      const createAccount = async (name: string, email: string) => {
        const res = await authRoutes.POST(
          new Request(`${ORIGIN}/api/auth/sign-up/email`, {
            method: "POST",
            headers: { "content-type": "application/json", origin: ORIGIN },
            body: JSON.stringify({ name, email, password: PASS }),
          }),
        );
        expect(res.status).toBe(200);
        const body = (await res.json()) as { user: { id: string } };
        return { userId: body.user.id, cookie: extractCookies(res) };
      };

      const gm = await createAccount("Mestre QA", GM_EMAIL);
      gmUserId = gm.userId;
      gmCookie = gm.cookie;

      const andre = await createAccount("André Sintético", ANDRE_EMAIL);
      andreUserId = andre.userId;
      andreCookie = andre.cookie;

      const jardel = await createAccount("Jardel Sintético", JARDEL_EMAIL);
      jardelUserId = jardel.userId;
      jardelCookie = jardel.cookie;

      const outsider = await createAccount("Intruso Sintético", OUTSIDER_EMAIL);
      outsiderCookie = outsider.cookie;

      const camp = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha QA Participação & Ausência Total",
        description: "Fixture sintética isolada em PostgreSQL descartável",
        alias: "Mestre",
        settings: {
          version: 1,
          showEnemyHpToPlayers: false,
          allowPlayerFreeRoll: true,
          defaultAiDifficulty: "adventurer",
          absenceControlPolicy: {
            allowTemporaryControl: true,
            allowGmManual: true,
            allowLocalAi: true,
            allowExternalCopilot: false,
            defaultResources: {
              allowConsumables: false,
              allowSpellSlots: false,
              allowDailyAbilities: false,
              allowArtifactPowers: false,
            },
            returnBehavior: "auto_return",
          },
        },
      });
      campaignId = camp.id;

      const inv = await gmStore.createGmInvite(gmUserId, campaignId, {
        expiresInHours: 24,
        maxUses: 5,
      });

      const { upsertCharacter } = await import("@/lib/server/characters");
      const kaelBuild = {
        ...generateCharacter({
          classId: "fighter",
          raceId: "human",
          level: 5,
          weaponId: "longsword",
          seed: 20261227,
          name: "Kael Sintético",
        }),
        id: randomUUID(),
      };
      expect((await upsertCharacter(andreUserId, kaelBuild)).ok).toBe(true);
      const accAndre = await gmStore.acceptGmInvite(andreUserId, "André", inv.token, {
        alias: "André",
        characterId: kaelBuild.id,
      });
      kaelHeroId = accAndre.heroId!;

      const lyraBuild = {
        ...generateCharacter({
          classId: "cleric",
          raceId: "human",
          level: 5,
          seed: 20261228,
          name: "Lyra Sintética",
        }),
        id: randomUUID(),
      };
      expect((await upsertCharacter(jardelUserId, lyraBuild)).ok).toBe(true);
      const accJardel = await gmStore.acceptGmInvite(jardelUserId, "Jardel", inv.token, {
        alias: "Jardel",
        characterId: lyraBuild.id,
      });
      lyraHeroId = accJardel.heroId!;

      const makeDraft = (title: string): GmEncounterDraft => ({
        schemaVersion: 1,
        title,
        objective: "Validar participação e dificuldade",
        publicDescription: "Quadro tático sintético",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
        mapPresetId: "blank:grid:12x10",
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "o-1",
            label: "Guarda Orc 1",
            source: { kind: "srd", templateId: "orc" },
            team: "monsters",
            position: { x: 6, y: 2 },
            control: "auto",
          },
          {
            unitId: "o-2",
            label: "Guarda Orc 2",
            source: { kind: "srd", templateId: "orc" },
            team: "monsters",
            position: { x: 7, y: 3 },
            control: "auto",
          },
          {
            unitId: "o-3",
            label: "Guarda Orc 3",
            source: { kind: "srd", templateId: "orc" },
            team: "monsters",
            position: { x: 8, y: 4 },
            control: "auto",
          },
          {
            unitId: "o-4",
            label: "Guarda Orc 4",
            source: { kind: "srd", templateId: "orc" },
            team: "monsters",
            position: { x: 8, y: 6 },
            control: "auto",
          },
        ],
        partySpawns: [
          { x: 2, y: 2 },
          { x: 2, y: 5 },
        ],
      });

      const enc1 = await gmStore.saveGmEncounterDraft(
        gmUserId,
        campaignId,
        makeDraft("Encontro 1 · Emboscada na Estrada"),
      );
      encounter1RevId = (
        await gmStore.publishGmEncounter(gmUserId, campaignId, enc1.id)
      ).revisionId;

      const enc2 = await gmStore.saveGmEncounterDraft(
        gmUserId,
        campaignId,
        makeDraft("Encontro 2 · Portão da Fortaleza"),
      );
      encounter2RevId = (
        await gmStore.publishGmEncounter(gmUserId, campaignId, enc2.id)
      ).revisionId;
    });

    it("Cenário 1 & 2: abertura com ausência total (Seguir sem), formação/dificuldade efetiva, confirmação de exclusão, 2 encontros, descanso preservando vitais e política de recompensas", async () => {
      // Ajusta PV registrado de Kael para garantir que descanso e encontros o preservem intacto
      const [kaelBefore] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, kaelHeroId));
      const kaelRecordedHp = Math.max(1, kaelBefore!.vitals.currentHp - 7);
      const kaelInitialXp = kaelBefore!.build.xp ?? 0;
      const kaelInitialGoldCp = kaelBefore!.build.goldCp ?? 0;
      await db
        .update(schema.gmHero)
        .set({
          vitals: { ...kaelBefore!.vitals, currentHp: kaelRecordedHp },
        })
        .where(eq(schema.gmHero.id, kaelHeroId));

      // Abre sessão marcando Kael como fora da sessão (Seguir sem)
      const openRes = await sessoesRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            title: "Sessão 1 · Seguir sem Kael",
            mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
            initialParticipation: [
              {
                heroId: kaelHeroId,
                mode: "absent_excluded",
                reason: "André avisou ausência total hoje",
              },
            ],
          },
        }),
        { params: Promise.resolve({ campaignId }) },
      );
      expect(openRes.status).toBe(200);
      const { sessionId } = (await openRes.json()) as { sessionId: string };

      const gmSnap = await readGmSnap(sessionId);
      // Formação da cena contém apenas Lyra
      expect(gmSnap.scene.party.map((h) => h.id)).toEqual([lyraHeroId]);
      expect(gmSnap.scene.placements[kaelHeroId]).toBeUndefined();
      expect(gmSnap.scene.placements[lyraHeroId]).toBeDefined();

      // Dificuldade efetiva reflete 1 herói vs 2 no roster completo
      const encMeta = gmSnap.publishedEncounters.find(
        (e) => e.revisionId === encounter1RevId,
      )!;
      expect(encMeta.excludedHeroIds).toEqual([kaelHeroId]);
      expect(encMeta.effectiveDifficulty?.partyCount).toBe(1);
      expect(encMeta.fullRosterDifficulty?.partyCount).toBe(2);
      expect(encMeta.effectiveDifficulty!.partyPower).toBeLessThan(
        encMeta.fullRosterDifficulty!.partyPower,
      );

      // Iniciar encontro SEM confirmar a exclusão é rejeitado (409 EXCLUSION_CONFIRMATION_REQUIRED)
      const startUnconfirmed = await sendCmd(gmCookie, sessionId, gmSnap.revision, {
        type: "start_encounter",
        revisionId: encounter1RevId,
        seed: 1001,
      });
      expect(startUnconfirmed.status).toBe(409);

      // Iniciar Encontro 1 COM confirmação explícita de exclusão -> somente Lyra entra
      const start1 = await sendCmd(gmCookie, sessionId, gmSnap.revision, {
        type: "start_encounter",
        revisionId: encounter1RevId,
        seed: 1001,
        confirmExcludedHeroIds: [kaelHeroId],
      });
      expect(start1.status).toBe(200);

      const snapEnc1 = await readGmSnap(sessionId);
      const enc1PartyIds = snapEnc1.encounter!.combat.combatants
        .filter((c) => c.team === "party")
        .map((c) => c.id);
      expect(enc1PartyIds).toEqual([lyraHeroId]);

      // Encerra Encontro 1 e retorna à cena
      const finish1 = await sendCmd(gmCookie, sessionId, snapEnc1.revision, {
        type: "finish_encounter",
        outcome: "party_won",
        returnToScene: true,
      });
      expect(finish1.status).toBe(200);

      // Descanso longo do grupo preserva PV de Kael (excluído) intacto
      const snapBetween = await readGmSnap(sessionId);
      const restRes = await sendCmd(gmCookie, sessionId, snapBetween.revision, {
        type: "rest_party",
        fullHeal: true,
        clearConditions: true,
      });
      expect(restRes.status).toBe(200);

      const [kaelAfterRest] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, kaelHeroId));
      expect(kaelAfterRest!.ownerId).toBe(andreUserId);
      expect(kaelAfterRest!.vitals.currentHp).toBe(kaelRecordedHp);

      // Encontro 2 confirma exclusão novamente e mantém somente Lyra
      const snapPreEnc2 = await readGmSnap(sessionId);
      const start2 = await sendCmd(gmCookie, sessionId, snapPreEnc2.revision, {
        type: "start_encounter",
        revisionId: encounter2RevId,
        seed: 1002,
        confirmExcludedHeroIds: [kaelHeroId],
      });
      expect(start2.status).toBe(200);
      const snapEnc2 = await readGmSnap(sessionId);
      expect(
        snapEnc2.encounter!.combat.combatants
          .filter((c) => c.team === "party")
          .map((c) => c.id),
      ).toEqual([lyraHeroId]);

      const finish2 = await sendCmd(gmCookie, sessionId, snapEnc2.revision, {
        type: "finish_encounter",
        outcome: "party_won",
        returnToScene: true,
      });
      expect(finish2.status).toBe(200);

      // Política de recompensas ainda NÃO configurada na campanha -> 409 exige revisão/confirmação!
      const settleUnconfigured = await settlementRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/settlement`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            settlementKey: "sess1-final-rewards",
            xpEach: 600,
            goldGpEach: 100,
            items: ["Anel de Sinete"],
            notes: "Dois encontros concluídos sem Kael",
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(settleUnconfigured.status).toBe(409);

      // Configura política de recompensa da campanha: ausente fora da sessão recebe 0 XP / 0 loot
      const campBeforePolicy = await gmStore.getGmCampaignDetail(gmUserId, campaignId);
      await gmStore.updateGmCampaign(gmUserId, campaignId, {
        settings: {
          ...campBeforePolicy.settings,
          absenceRewardPolicy: {
            excludedXp: "none",
            excludedLoot: "none",
            coveredXp: "full",
            coveredLoot: "full",
            lateJoinXp: "half",
            lateJoinLoot: "gold_only",
          },
        },
        expectedRevision: campBeforePolicy.revision,
      });

      const [lyraBeforeSettle] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, lyraHeroId));

      const settleRes = await settlementRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/settlement`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            settlementKey: "sess1-final-rewards",
            xpEach: 600,
            goldGpEach: 100,
            items: ["Anel de Sinete"],
            notes: "Recompensa oficial da sessão 1",
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(settleRes.status).toBe(200);
      const settled = (await settleRes.json()) as {
        alreadyApplied: boolean;
        settlement: { appliedToHeroIds: string[]; distribution?: { entries: unknown[] } };
      };
      expect(settled.alreadyApplied).toBe(false);
      expect(settled.settlement.appliedToHeroIds).toEqual([lyraHeroId]);
      expect(settled.settlement.distribution?.entries).toHaveLength(2);

      // Replay idempotente não duplica recompensas
      const replayRes = await settlementRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/settlement`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            settlementKey: "sess1-final-rewards",
            xpEach: 600,
            goldGpEach: 100,
            items: ["Anel de Sinete"],
            notes: "Replay",
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(replayRes.status).toBe(200);
      expect(((await replayRes.json()) as { alreadyApplied: boolean }).alreadyApplied).toBe(true);

      const [lyraAfterSettle] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, lyraHeroId));
      const [kaelAfterSettle] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, kaelHeroId));

      expect(lyraAfterSettle!.build.xp).toBe((lyraBeforeSettle!.build.xp ?? 0) + 600);
      expect(lyraAfterSettle!.build.goldCp).toBe(
        (lyraBeforeSettle!.build.goldCp ?? 0) + 100 * 100,
      );
      expect(kaelAfterSettle!.build.xp ?? 0).toBe(kaelInitialXp);
      expect(kaelAfterSettle!.build.goldCp ?? 0).toBe(kaelInitialGoldCp);
      expect(kaelAfterSettle!.ownerId).toBe(andreUserId);

      // Alterar política depois NÃO altera registros já liquidados
      const campMid = await gmStore.getGmCampaignDetail(gmUserId, campaignId);
      await gmStore.updateGmCampaign(gmUserId, campaignId, {
        settings: {
          ...campMid.settings,
          absenceRewardPolicy: {
            excludedXp: "full",
            excludedLoot: "full",
            coveredXp: "full",
            coveredLoot: "full",
            lateJoinXp: "half",
            lateJoinLoot: "gold_only",
          },
        },
        expectedRevision: campMid.revision,
      });
      const listRes = await settlementRoute.GET(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/settlement`, { cookie: gmCookie }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      const listBody = (await listRes.json()) as Array<{ appliedToHeroIds: string[] }>;
      expect(listBody[0]!.appliedToHeroIds).toEqual([lyraHeroId]);
    });

    it("Cenário 3: ausência total com cobertura autorizada (IA local) por 2 encontros, revogação de consentimento fail-closed e retomada no retorno do dono", async () => {
      // Sem opt-in prévio de André, abrir sessão com cobertura falha fechado (403)!
      const openDenied = await sessoesRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            title: "Sessão 2 Negada",
            initialParticipation: [
              {
                heroId: kaelHeroId,
                mode: "absent_covered",
                coverage: {
                  controller: "game_ai",
                  aiTactic: "defensive",
                  allowedResources: {
                    allowConsumables: false,
                    allowSpellSlots: false,
                    allowDailyAbilities: false,
                    allowArtifactPowers: false,
                  },
                },
              },
            ],
          },
        }),
        { params: Promise.resolve({ campaignId }) },
      );
      expect(openDenied.status).toBe(403);

      // André concede opt-in prévio para Manual e IA local (recursos conservadores)
      const prefRes = await absencePrefRoute.PATCH(
        req(`/api/mesa/${campaignId}/absence-preference`, {
          method: "PATCH",
          cookie: andreCookie,
          json: {
            allowGmManual: true,
            allowLocalAi: true,
            allowExternalCopilot: false,
            resources: {
              allowConsumables: false,
              allowSpellSlots: false,
              allowDailyAbilities: false,
              allowArtifactPowers: false,
            },
            preferredAiTactic: "defensive",
          },
        }),
        { params: Promise.resolve({ campaignId }) },
      );
      expect(prefRes.status).toBe(200);

      // Abre Sessão 2 com cobertura autorizada por IA local (funciona mesmo dentro da janela inicial indeterminate!)
      const openRes = await sessoesRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            title: "Sessão 2 · Cobertura Autorizada",
            mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
            initialParticipation: [
              {
                heroId: kaelHeroId,
                mode: "absent_covered",
                coverage: {
                  controller: "game_ai",
                  aiTactic: "defensive",
                  allowedResources: {
                    allowConsumables: false,
                    allowSpellSlots: false,
                    allowDailyAbilities: false,
                    allowArtifactPowers: false,
                  },
                },
                reason: "André ausente hoje com cobertura por IA local autorizada",
              },
            ],
          },
        }),
        { params: Promise.resolve({ campaignId }) },
      );
      expect(openRes.status).toBe(200);
      const { sessionId } = (await openRes.json()) as { sessionId: string };

      // Inicia Encontro 1 -> Kael entra na luta e recebe lease automática `session_total_absence`
      let gmSnap = await readGmSnap(sessionId);
      const start1 = await sendCmd(gmCookie, sessionId, gmSnap.revision, {
        type: "start_encounter",
        revisionId: encounter1RevId,
        seed: 2001,
      });
      expect(start1.status).toBe(200);
      const start1Body = (await start1.json()) as {
        runId: string;
        createdCoverageLeaseIds: string[];
      };
      expect(start1Body.createdCoverageLeaseIds).toHaveLength(1);

      gmSnap = await readGmSnap(sessionId);
      expect(gmSnap.activePcControlLeases).toHaveLength(1);
      expect(gmSnap.activePcControlLeases![0]!.grantOrigin).toBe("session_total_absence");
      expect(gmSnap.activePcControlLeases![0]!.controller).toBe("game_ai");

      // IA local resolve iniciativa e executa ação no turno de Kael (mesmo dentro dos primeiros 30s!)
      await forceTurnTo(sessionId, start1Body.runId, kaelHeroId);
      gmSnap = await readGmSnap(sessionId);
      const aiStep1 = await sendCmd(gmCookie, sessionId, gmSnap.revision, {
        type: "ai_step_action",
        actorId: kaelHeroId,
      });
      expect(aiStep1.status).toBe(200);

      // Encerra Encontro 1 -> lease do encontro 1 é concluída, mas decisão de sessão persiste
      gmSnap = await readGmSnap(sessionId);
      const finish1 = await sendCmd(gmCookie, sessionId, gmSnap.revision, {
        type: "finish_encounter",
        outcome: "party_won",
        returnToScene: true,
      });
      expect(finish1.status).toBe(200);

      gmSnap = await readGmSnap(sessionId);
      expect(gmSnap.activePcControlLeases).toHaveLength(0);
      expect(
        gmSnap.sessionParticipation?.find((p) => p.gmHeroId === kaelHeroId)?.mode,
      ).toBe("absent_covered");

      // Inicia Encontro 2 -> nova lease por encontro é criada automaticamente após revalidação!
      const start2 = await sendCmd(gmCookie, sessionId, gmSnap.revision, {
        type: "start_encounter",
        revisionId: encounter2RevId,
        seed: 2002,
      });
      expect(start2.status).toBe(200);
      const start2Body = (await start2.json()) as {
        runId: string;
        createdCoverageLeaseIds: string[];
      };
      expect(start2Body.createdCoverageLeaseIds).toHaveLength(1);
      expect(start2Body.createdCoverageLeaseIds[0]).not.toBe(
        start1Body.createdCoverageLeaseIds[0],
      );

      await forceTurnTo(sessionId, start2Body.runId, kaelHeroId);
      const staleGmRev = (await readGmSnap(sessionId)).revision;

      // André chega tarde durante o Encontro 2 (heartbeat active) -> revoga lease, encerra absent_covered, invalida comando obsoleto!
      const hbAndre = await sendHeartbeat(andreCookie, sessionId, "active");
      expect(hbAndre.status).toBe(200);

      // Comando atrasado do GM/IA usando revisão anterior falha com 409!
      const staleAi = await sendCmd(gmCookie, sessionId, staleGmRev, {
        type: "ai_step_action",
        actorId: kaelHeroId,
      });
      expect(staleAi.status).toBe(409);

      // Mesmo com revisão atualizada, IA do Mestre é bloqueada e André retoma Kael imediatamente
      gmSnap = await readGmSnap(sessionId);
      expect(gmSnap.activePcControlLeases).toHaveLength(0);
      expect(
        gmSnap.sessionParticipation?.find((p) => p.gmHeroId === kaelHeroId)?.mode,
      ).toBe("available");

      const andreTurn = await sendCmd(andreCookie, sessionId, gmSnap.revision, {
        type: "combat_action",
        action: { type: "total-defense", actorId: kaelHeroId },
      });
      expect(andreTurn.status).toBe(200);

      // Fail-closed: revogação do consentimento entre encontros impede criação de cobertura no próximo encontro
      const openedRevoke = await gmStore.openGmSession(gmUserId, campaignId, {
        title: "Sessão 2B · Revogação de Consentimento Entre Encontros",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
        initialParticipation: [
          {
            heroId: kaelHeroId,
            mode: "absent_covered",
            coverage: {
              controller: "game_ai",
              aiTactic: "defensive",
              allowedResources: {
                allowConsumables: false,
                allowSpellSlots: false,
                allowDailyAbilities: false,
                allowArtifactPowers: false,
              },
            },
          },
        ],
      });
      // André revoga opt-in de IA local antes do próximo encontro iniciar
      const revokePrefRes = await absencePrefRoute.PATCH(
        req(`/api/mesa/${campaignId}/absence-preference`, {
          method: "PATCH",
          cookie: andreCookie,
          json: {
            allowGmManual: true,
            allowLocalAi: false,
            allowExternalCopilot: false,
            resources: {
              allowConsumables: false,
              allowSpellSlots: false,
              allowDailyAbilities: false,
              allowArtifactPowers: false,
            },
            preferredAiTactic: "defensive",
          },
        }),
        { params: Promise.resolve({ campaignId }) },
      );
      expect(revokePrefRes.status).toBe(200);

      const snapRevoked = await readGmSnap(openedRevoke.sessionId);
      const startAfterRevoke = await sendCmd(
        gmCookie,
        openedRevoke.sessionId,
        snapRevoked.revision,
        {
          type: "start_encounter",
          revisionId: encounter1RevId,
          seed: 2003,
        },
      );
      expect(startAfterRevoke.status).toBe(200);
      const startAfterRevokeBody = (await startAfterRevoke.json()) as {
        createdCoverageLeaseIds: string[];
        skippedCoverageNotices?: string[];
      };
      expect(startAfterRevokeBody.createdCoverageLeaseIds).toEqual([]);
      expect(startAfterRevokeBody.skippedCoverageNotices?.length).toBeGreaterThan(0);

      // Restaura opt-in de André para os cenários seguintes
      await absencePrefRoute.PATCH(
        req(`/api/mesa/${campaignId}/absence-preference`, {
          method: "PATCH",
          cookie: andreCookie,
          json: {
            allowGmManual: true,
            allowLocalAi: true,
            allowExternalCopilot: false,
            resources: {
              allowConsumables: false,
              allowSpellSlots: false,
              allowDailyAbilities: false,
              allowArtifactPowers: false,
            },
            preferredAiTactic: "defensive",
          },
        }),
        { params: Promise.resolve({ campaignId }) },
      );
    });

    it("Cenário 4: ausência total decidida DURANTE combate preserva a luta atual e exclui apenas a partir do próximo encontro", async () => {
      const opened = await gmStore.openGmSession(gmUserId, campaignId, {
        title: "Sessão 3 · Exclusão Durante Combate",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
      });
      const sessionId = opened.sessionId;

      let gmSnap = await readGmSnap(sessionId);
      const start1 = await sendCmd(gmCookie, sessionId, gmSnap.revision, {
        type: "start_encounter",
        revisionId: encounter1RevId,
        seed: 3001,
      });
      expect(start1.status).toBe(200);
      const { runId } = (await start1.json()) as { runId: string };
      await forceTurnTo(sessionId, runId, kaelHeroId);

      // GM decide "Seguir sem o personagem" DURANTE combate ativo
      gmSnap = await readGmSnap(sessionId);
      const partRes = await participationRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/participation`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            action: "set_mode",
            heroId: kaelHeroId,
            mode: "absent_excluded",
            reason: "André precisou sair no meio da luta",
            expectedRevision: gmSnap.revision,
            idempotencyKey: `mid_${randomUUID().slice(0, 8)}`,
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(partRes.status).toBe(200);

      // Unidade NÃO foi removida da iniciativa nem do combate atual!
      gmSnap = await readGmSnap(sessionId);
      expect(
        gmSnap.encounter!.combat.combatants.some((c) => c.id === kaelHeroId),
      ).toBe(true);
      expect(
        gmSnap.encounter!.combat.initiative.some((i) => i.id === kaelHeroId),
      ).toBe(true);
      const kaelPart = gmSnap.sessionParticipation?.find(
        (p) => p.gmHeroId === kaelHeroId,
      );
      expect(kaelPart?.mode).toBe("absent_excluded");
      expect(kaelPart?.deferredExclusionActive).toBe(true);

      // Mestre pode passar o turno do ausente com razão registrada mesmo com presença indeterminada
      const skipRes = await sendCmd(gmCookie, sessionId, gmSnap.revision, {
        type: "gm_intervene",
        intervention: {
          kind: "skip_turn",
          reason: "André saiu; passando turno até o fim desta luta",
        },
      });
      expect(skipRes.status).toBe(200);

      // Ao encerrar o encontro e voltar à cena, exclusão passa a valer na formação e no Encontro 2
      gmSnap = await readGmSnap(sessionId);
      const finish1 = await sendCmd(gmCookie, sessionId, gmSnap.revision, {
        type: "finish_encounter",
        outcome: "party_won",
        returnToScene: true,
      });
      expect(finish1.status).toBe(200);

      gmSnap = await readGmSnap(sessionId);
      expect(gmSnap.scene.party.map((h) => h.id)).toEqual([lyraHeroId]);
      expect(
        gmSnap.sessionParticipation?.find((p) => p.gmHeroId === kaelHeroId)
          ?.deferredExclusionActive,
      ).toBe(false);

      const start2 = await sendCmd(gmCookie, sessionId, gmSnap.revision, {
        type: "start_encounter",
        revisionId: encounter2RevId,
        seed: 3002,
        confirmExcludedHeroIds: [kaelHeroId],
      });
      expect(start2.status).toBe(200);
      const snapEnc2 = await readGmSnap(sessionId);
      expect(
        snapEnc2.encounter!.combat.combatants
          .filter((c) => c.team === "party")
          .map((c) => c.id),
      ).toEqual([lyraHeroId]);
    });

    it("Cenário 5 & 6: ingresso tardio antes e durante encontro (reinclusão segura + reforço explícito), desconexão breve/pontual, projeção segura e regressão de NPCs", async () => {
      // Restaura política com half XP / gold_only para chegada tardia
      const campNow = await gmStore.getGmCampaignDetail(gmUserId, campaignId);
      await gmStore.updateGmCampaign(gmUserId, campaignId, {
        settings: {
          ...campNow.settings,
          absenceRewardPolicy: {
            excludedXp: "none",
            excludedLoot: "none",
            coveredXp: "full",
            coveredLoot: "full",
            lateJoinXp: "half",
            lateJoinLoot: "gold_only",
          },
        },
        expectedRevision: campNow.revision,
      });

      // Abre Sessão 4A: chegada tardia FORA de combate -> reinclusão segura na formação antes do encontro
      const openPreRes = await sessoesRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            title: "Sessão 4A · Chegada Tardia Antes do Encontro",
            mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
            initialParticipation: [
              { heroId: kaelHeroId, mode: "absent_excluded", reason: "Atraso inicial" },
            ],
          },
        }),
        { params: Promise.resolve({ campaignId }) },
      );
      expect(openPreRes.status).toBe(200);
      const { sessionId: preSessionId } = (await openPreRes.json()) as { sessionId: string };
      expect((await sendHeartbeat(andreCookie, preSessionId, "active")).status).toBe(200);
      let preSnap = await readGmSnap(preSessionId);
      expect(preSnap.lateArrivalNotices?.some((n) => n.gmHeroId === kaelHeroId && !n.inActiveCombat)).toBe(true);
      const rejoinSceneRes = await participationRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${preSessionId}/participation`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            action: "rejoin",
            heroId: kaelHeroId,
            expectedRevision: preSnap.revision,
            idempotencyKey: `rej_scene_${randomUUID().slice(0, 8)}`,
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId: preSessionId }) },
      );
      expect(rejoinSceneRes.status).toBe(200);
      preSnap = await readGmSnap(preSessionId);
      expect(preSnap.scene.party.map((h) => h.id).sort()).toEqual(
        [kaelHeroId, lyraHeroId].sort(),
      );
      expect(preSnap.scene.placements[kaelHeroId]).toBeDefined();
      expect(preSnap.lateArrivalNotices ?? []).toHaveLength(0);

      // Abre Sessão 4 sem Kael (chegada tardia durante combate + reforço + pontual)
      const openRes = await sessoesRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            title: "Sessão 4 · Chegada Tardia & Pontual",
            mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
            initialParticipation: [
              { heroId: kaelHeroId, mode: "absent_excluded", reason: "Atraso previsto" },
            ],
          },
        }),
        { params: Promise.resolve({ campaignId }) },
      );
      expect(openRes.status).toBe(200);
      const { sessionId } = (await openRes.json()) as { sessionId: string };

      // Inicia Encontro 1 sem Kael
      let gmSnap = await readGmSnap(sessionId);
      const start1 = await sendCmd(gmCookie, sessionId, gmSnap.revision, {
        type: "start_encounter",
        revisionId: encounter1RevId,
        seed: 4001,
        confirmExcludedHeroIds: [kaelHeroId],
      });
      expect(start1.status).toBe(200);
      const { runId: run1Id } = (await start1.json()) as { runId: string };
      await resolveAllPendingInitiative(sessionId);

      // André chega tarde DURANTE o Encontro 1 -> avisa o Mestre sem vazar alertas a Jardel
      expect((await sendHeartbeat(andreCookie, sessionId, "active")).status).toBe(200);
      expect((await sendHeartbeat(jardelCookie, sessionId, "active")).status).toBe(200);

      gmSnap = await readGmSnap(sessionId);
      expect(gmSnap.lateArrivalNotices?.some((n) => n.gmHeroId === kaelHeroId)).toBe(true);
      const jardelSnap = await readPlayerSnap(jardelCookie, sessionId);
      expect(jardelSnap.lateArrivalNotices).toBeUndefined();

      // Segurança: jogador não-mestre e intruso não podem alterar participação
      const playerDenied = await participationRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/participation`, {
          method: "POST",
          cookie: jardelCookie,
          json: {
            action: "rejoin",
            heroId: kaelHeroId,
            expectedRevision: gmSnap.revision,
            idempotencyKey: `deny_${randomUUID().slice(0, 8)}`,
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(playerDenied.status).toBe(403);

      const outsiderDenied = await participationRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/participation`, {
          method: "POST",
          cookie: outsiderCookie,
          json: {
            action: "rejoin",
            heroId: kaelHeroId,
            expectedRevision: gmSnap.revision,
            idempotencyKey: `out_${randomUUID().slice(0, 8)}`,
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(outsiderDenied.status).toBe(404);

      // Mestre insere Kael como reforço explícito no combate preservando turno atual
      const activeBeforeReinforce = currentActor(gmSnap.encounter!.combat).id;
      const reinforceRes = await participationRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/participation`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            action: "reinforce_combat",
            heroId: kaelHeroId,
            reason: "André chegou e reforçou a batalha",
            expectedRevision: gmSnap.revision,
            idempotencyKey: `reinf_${randomUUID().slice(0, 8)}`,
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(reinforceRes.status).toBe(200);

      gmSnap = await readGmSnap(sessionId);
      expect(
        gmSnap.encounter!.combat.combatants.some((c) => c.id === kaelHeroId),
      ).toBe(true);
      expect(currentActor(gmSnap.encounter!.combat).id).toBe(activeBeforeReinforce);
      expect(gmSnap.lateArrivalNotices ?? []).toHaveLength(0);

      // Desconexão breve (presença indeterminada) NÃO muda participação e bloqueia tomada pontual
      await db
        .update(schema.gmSessionPresence)
        .set({
          lastHeartbeatAt: new Date(Date.now() - 55_000),
          disconnectedAt: null,
        })
        .where(
          and(
            eq(schema.gmSessionPresence.sessionId, sessionId),
            eq(schema.gmSessionPresence.userId, andreUserId),
          ),
        );

      gmSnap = await readGmSnap(sessionId);
      const andreMember = gmSnap.members.find((m) => m.userId === andreUserId)!;
      expect(andreMember.presenceState).toBe("indeterminate");
      expect(andreMember.participation?.mode).toBe("available");

      const punctualIndet = await pcControlRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/pc-control`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            combatantId: kaelHeroId,
            controller: "gm_manual",
            reason: "Tentativa precipitada em presença indeterminada",
            scopeKind: "single_turn",
            allowedResources: {
              allowConsumables: false,
              allowSpellSlots: false,
              allowDailyAbilities: false,
              allowArtifactPowers: false,
            },
            expectedRevision: gmSnap.revision,
            idempotencyKey: `indet_${randomUUID().slice(0, 8)}`,
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(punctualIndet.status).toBe(409);

      // Após ausência confirmada (> 75s), tomada pontual 1 turno funciona com grantOrigin = punctual_absence
      await db
        .update(schema.gmSessionPresence)
        .set({
          lastHeartbeatAt: new Date(Date.now() - 90_000),
          disconnectedAt: null,
        })
        .where(
          and(
            eq(schema.gmSessionPresence.sessionId, sessionId),
            eq(schema.gmSessionPresence.userId, andreUserId),
          ),
        );
      await forceTurnTo(sessionId, run1Id, kaelHeroId);
      gmSnap = await readGmSnap(sessionId);
      const punctualOk = await pcControlRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/pc-control`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            combatantId: kaelHeroId,
            controller: "gm_manual",
            reason: "Ausência pontual confirmada",
            scopeKind: "single_turn",
            allowedResources: {
              allowConsumables: false,
              allowSpellSlots: false,
              allowDailyAbilities: false,
              allowArtifactPowers: false,
            },
            expectedRevision: gmSnap.revision,
            idempotencyKey: `punct_${randomUUID().slice(0, 8)}`,
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(punctualOk.status).toBe(200);
      const punctualBody = (await punctualOk.json()) as {
        lease: { grantOrigin: string };
      };
      expect(punctualBody.lease.grantOrigin).toBe("punctual_absence");

      // Retorno na mesma rodada revoga lease pontual e invalida comando atrasado do GM
      const revBeforeReturn = (await readGmSnap(sessionId)).revision;
      expect((await sendHeartbeat(andreCookie, sessionId, "active")).status).toBe(200);
      const delayedGmCmd = await sendCmd(gmCookie, sessionId, revBeforeReturn, {
        type: "combat_action",
        action: { type: "total-defense", actorId: kaelHeroId },
      });
      expect(delayedGmCmd.status).toBe(409);

      // Encerra encontro e verifica recompensa de chegada tardia (half XP + gold_only)
      gmSnap = await readGmSnap(sessionId);
      expect(
        (
          await sendCmd(gmCookie, sessionId, gmSnap.revision, {
            type: "finish_encounter",
            outcome: "party_won",
            returnToScene: true,
          })
        ).status,
      ).toBe(200);

      const [kaelBeforeLateSettle] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, kaelHeroId));

      const lateSettleRes = await settlementRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/settlement`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            settlementKey: "sess4-late-join-settle",
            xpEach: 400,
            goldGpEach: 80,
            items: ["Mapa de Campanha"],
            canonicalItemIds: ["sunrod"],
            notes: "Kael entrou tarde",
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(lateSettleRes.status).toBe(200);
      const [kaelAfterLateSettle] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, kaelHeroId));
      expect(kaelAfterLateSettle!.build.xp).toBe(
        (kaelBeforeLateSettle!.build.xp ?? 0) + 200,
      );
      expect(kaelAfterLateSettle!.build.goldCp).toBe(
        (kaelBeforeLateSettle!.build.goldCp ?? 0) + 80 * 100,
      );
      // gold_only: não adicionou item canônico à mochila de Kael
      expect(kaelAfterLateSettle!.build.bag?.length ?? 0).toBe(
        kaelBeforeLateSettle!.build.bag?.length ?? 0,
      );

      // Regressão: set_unit_control continua bloqueando PCs e delegação MCP de NPCs mantém bloqueio de PC com dono
      gmSnap = await readGmSnap(sessionId);
      const startReg = await sendCmd(gmCookie, sessionId, gmSnap.revision, {
        type: "start_encounter",
        revisionId: encounter2RevId,
        seed: 4002,
      });
      expect(startReg.status).toBe(200);
      gmSnap = await readGmSnap(sessionId);
      const setCtrlPc = await sendCmd(gmCookie, sessionId, gmSnap.revision, {
        type: "set_unit_control",
        combatantId: kaelHeroId,
        control: "auto",
      });
      expect(setCtrlPc.status).toBe(400);

      const delCheck = delegationDomain.validateDelegatedCombatants(
        gmSnap.encounter!.combat.combatants,
        [kaelHeroId],
      );
      expect(delCheck.ok).toBe(false);
      if (!delCheck.ok) {
        expect(delCheck.code).toBe("PLAYER_HERO_DELEGATION_FORBIDDEN");
      }

      // Caminho alternativo de ingresso tardio em combate: `rejoin` (próxima transição segura) + cobertura `gm_manual`
      const openedSafeRejoin = await gmStore.openGmSession(gmUserId, campaignId, {
        title: "Sessão 5 · Reinclusão Próxima Transição & Cobertura Manual",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
        initialParticipation: [
          { heroId: kaelHeroId, mode: "absent_excluded", reason: "Fora no encontro 1" },
        ],
      });
      let s5Snap = await readGmSnap(openedSafeRejoin.sessionId);
      const s5Start = await sendCmd(gmCookie, openedSafeRejoin.sessionId, s5Snap.revision, {
        type: "start_encounter",
        revisionId: encounter1RevId,
        seed: 5001,
        confirmExcludedHeroIds: [kaelHeroId],
      });
      expect(s5Start.status).toBe(200);
      await resolveAllPendingInitiative(openedSafeRejoin.sessionId);

      // André chega tarde durante o combate -> GM agenda reinclusão segura (`rejoin`, sem alterar a luta atual)
      expect(
        (await sendHeartbeat(andreCookie, openedSafeRejoin.sessionId, "active")).status,
      ).toBe(200);
      s5Snap = await readGmSnap(openedSafeRejoin.sessionId);
      const schedRejoin = await participationRoute.POST(
        req(
          `/api/mesa/${campaignId}/sessoes/${openedSafeRejoin.sessionId}/participation`,
          {
            method: "POST",
            cookie: gmCookie,
            json: {
              action: "rejoin",
              heroId: kaelHeroId,
              expectedRevision: s5Snap.revision,
              idempotencyKey: `sched_${randomUUID().slice(0, 8)}`,
            },
          },
        ),
        { params: Promise.resolve({ campaignId, sessionId: openedSafeRejoin.sessionId }) },
      );
      expect(schedRejoin.status).toBe(200);

      // Combate atual segue apenas com Lyra (sem mutação inesperada)
      s5Snap = await readGmSnap(openedSafeRejoin.sessionId);
      expect(
        s5Snap.encounter!.combat.combatants.some((c) => c.id === kaelHeroId),
      ).toBe(false);

      // Ao encerrar o combate e retornar à cena, Kael reentra automaticamente na formação efetiva!
      expect(
        (
          await sendCmd(gmCookie, openedSafeRejoin.sessionId, s5Snap.revision, {
            type: "finish_encounter",
            outcome: "party_won",
            returnToScene: true,
          })
        ).status,
      ).toBe(200);
      s5Snap = await readGmSnap(openedSafeRejoin.sessionId);
      expect(s5Snap.scene.party.map((h) => h.id).sort()).toEqual(
        [kaelHeroId, lyraHeroId].sort(),
      );
      expect(s5Snap.scene.placements[kaelHeroId]).toBeDefined();

      // Verifica também cobertura `gm_manual` em ausência total (reuso de controlador manual)
      const openedManualCov = await gmStore.openGmSession(gmUserId, campaignId, {
        title: "Sessão 6 · Cobertura Manual",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
        initialParticipation: [
          {
            heroId: kaelHeroId,
            mode: "absent_covered",
            coverage: {
              controller: "gm_manual",
              allowedResources: {
                allowConsumables: false,
                allowSpellSlots: false,
                allowDailyAbilities: false,
                allowArtifactPowers: false,
              },
            },
            reason: "Cobertura manual previamente autorizada",
          },
        ],
      });
      let s6Snap = await readGmSnap(openedManualCov.sessionId);
      const s6Start = await sendCmd(gmCookie, openedManualCov.sessionId, s6Snap.revision, {
        type: "start_encounter",
        revisionId: encounter1RevId,
        seed: 6001,
      });
      expect(s6Start.status).toBe(200);
      const s6StartBody = (await s6Start.json()) as {
        runId: string;
        createdCoverageLeaseIds: string[];
      };
      expect(s6StartBody.createdCoverageLeaseIds).toHaveLength(1);
      await forceTurnTo(openedManualCov.sessionId, s6StartBody.runId, kaelHeroId);
      s6Snap = await readGmSnap(openedManualCov.sessionId);
      const manualAct = await sendCmd(gmCookie, openedManualCov.sessionId, s6Snap.revision, {
        type: "combat_action",
        action: { type: "total-defense", actorId: kaelHeroId },
      });
      expect(manualAct.status).toBe(200);
    });
  },
);
