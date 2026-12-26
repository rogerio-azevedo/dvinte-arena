import { createHash, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createDryRunSession,
  executeDryRunAction,
  executeDryRunAiStep,
  setDryRunControlPreset,
} from "@/lib/game/gm-campaign/dry-run";
import type {
  GmEncounterDraft,
  GmSessionSnapshot,
  PlayerSessionSnapshot,
} from "@/lib/game/gm-campaign/types";
import { generateCharacter } from "@/lib/game/generate-character";
import { currentActor } from "@/lib/rules/combat/engine";

const TEST_DB_URL = process.env.PC_CONTROL_QA_DATABASE_URL?.trim();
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

function sha256Json(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

describe.skipIf(!HAS_QA_DB)(
  "Controle temporário de PC ausente — Suíte de aceitação E2E + Postgres descartável (Cenários 1–12 & 14)",
  () => {
    const ORIGIN = "http://localhost:3000";
    const PASS = "PcControlQa!2026";
    const GM_EMAIL = `gm.pc.${randomUUID().slice(0, 8)}@dvinte.local`;
    const ANDRE_EMAIL = `andre.pc.${randomUUID().slice(0, 8)}@dvinte.local`;
    const JARDEL_EMAIL = `jardel.pc.${randomUUID().slice(0, 8)}@dvinte.local`;
    const OUTSIDER_EMAIL = `outsider.pc.${randomUUID().slice(0, 8)}@dvinte.local`;

    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let snapshotRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/snapshot/route");
    let commandsRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/commands/route");
    let presenceRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/presence/route");
    let pcControlRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/pc-control/route");
    let pcControlLeaseRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/pc-control/[leaseId]/route");
    let absencePrefRoute: typeof import("@/app/api/mesa/[campaignId]/absence-preference/route");
    let dryRunRoute: typeof import("@/app/api/mesa/[campaignId]/encontros/[encounterId]/route");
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
    let encounterId = "";
    let encounterRevId = "";
    let sessionId = "";
    let encounterRunId = "";

    function req(
      urlPath: string,
      opts: { method?: string; cookie?: string; json?: unknown } = {},
    ): Request {
      const headers = new Headers({ host: "localhost:3000", origin: ORIGIN });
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

    async function readGmSnap(sid = sessionId): Promise<GmSessionSnapshot> {
      const res = await snapshotRoute.GET(
        req(`/api/mesa/${campaignId}/sessoes/${sid}/snapshot`, { cookie: gmCookie }),
        { params: Promise.resolve({ campaignId, sessionId: sid }) },
      );
      expect(res.status).toBe(200);
      return (await res.json()) as GmSessionSnapshot;
    }

    async function readPlayerSnap(
      cookie: string,
      sid = sessionId,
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
      expectedRevision: number,
      command: Record<string, unknown>,
      idempotencyKey = `k_${randomUUID().slice(0, 12)}`,
      sid = sessionId,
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

    async function setSessionOpenedAgo(sid: string, msAgo: number) {
      await db
        .update(schema.gmSession)
        .set({ openedAt: new Date(Date.now() - msAgo) })
        .where(eq(schema.gmSession.id, sid));
    }

    async function forceTurnToCombatant(runId: string, combatantId: string) {
      const [row] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.id, runId));
      const data = structuredClone(row!.data);
      const idx = data.combat.initiative.findIndex((i) => i.id === combatantId);
      expect(idx).toBeGreaterThanOrEqual(0);
      data.combat.turnIndex = idx;
      delete data.combat.pendingAoo;
      const c = data.combat.combatants.find((x) => x.id === combatantId)!;
      c.flatFooted = false; // This fixture skips the normal start-of-turn processing.
      c.usedStandard = false;
      c.usedMove = false;
      c.usedFullRound = false;
      c.fiveFootStepUsed = false;
      c.movedThisTurn = false;
      c.movedFeet = 0;
      c.position = { x: 2, y: 2 };
      const enemy = data.combat.combatants.find((x) => x.team === "monsters")!;
      enemy.position = { x: 3, y: 2 };
      enemy.hp = enemy.maxHp;
      await db
        .update(schema.gmEncounterRun)
        .set({ data, updatedAt: new Date() })
        .where(eq(schema.gmEncounterRun.id, runId));
    }

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("PC_CONTROL_QA_DATABASE_URL precisa apontar para Postgres loopback.");
      }
      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.BETTER_AUTH_URL = ORIGIN;
      process.env.BETTER_AUTH_SECRET =
        process.env.BETTER_AUTH_SECRET || "qa-pc-control-secret-at-least-32-chars-2026";
      process.env.GM_CAMPAIGN_ENABLED = "true";
      process.env.GM_PC_TEMPORARY_CONTROL_ENABLED = "true";

      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      authRoutes = await import("@/app/api/auth/[...all]/route");
      snapshotRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/snapshot/route"
      );
      commandsRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/commands/route"
      );
      presenceRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/presence/route"
      );
      pcControlRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/pc-control/route"
      );
      pcControlLeaseRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/pc-control/[leaseId]/route"
      );
      absencePrefRoute = await import(
        "@/app/api/mesa/[campaignId]/absence-preference/route"
      );
      dryRunRoute = await import(
        "@/app/api/mesa/[campaignId]/encontros/[encounterId]/route"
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

      const outsider = await createAccount("Intruso QA", OUTSIDER_EMAIL);
      outsiderCookie = outsider.cookie;

      const camp = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha QA Controle Temporário",
        description: "Fixture sintética isolada",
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
      // An AoO fixture must wield a melee weapon. Quick generation can randomly
      // produce a ranged-only fighter, for whom the engine correctly rejects AoO.
      const { upsertCharacter } = await import("@/lib/server/characters");
      const kaelBuild = {
        ...generateCharacter({ classId: "fighter", raceId: "human", level: 8,
          weaponId: "longsword", seed: 20261224, name: "Kael Sintético" }),
        id: randomUUID(),
      };
      const savedKael = await upsertCharacter(andreUserId, kaelBuild);
      expect(savedKael.ok).toBe(true);
      const accAndre = await gmStore.acceptGmInvite(andreUserId, "André", inv.token, {
        alias: "André", characterId: kaelBuild.id,
      });
      kaelHeroId = accAndre.heroId!;

      await gmStore.acceptGmInvite(jardelUserId, "Jardel", inv.token, {
        alias: "Jardel",
        quickClassId: "cleric",
        quickLevel: 8,
        quickName: "Lyra Sintética",
      });

      const draft: GmEncounterDraft = {
        schemaVersion: 1,
        title: "Quatro Construtos Sintéticos",
        objective: "Validar ausência e ensaio",
        publicDescription: "Quadro tático de teste",
        mapRef: { kind: "blank", mode: "grid", width: 14, height: 10 },
        mapPresetId: "blank:grid:14x10",
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "c-1",
            label: "Construto 1",
            source: { kind: "srd", templateId: "orc" },
            team: "monsters",
            position: { x: 4, y: 2 },
            control: "auto",
          },
          {
            unitId: "c-2",
            label: "Construto 2",
            source: { kind: "srd", templateId: "orc" },
            team: "monsters",
            position: { x: 5, y: 3 },
            control: "auto",
          },
          {
            unitId: "c-3",
            label: "Construto 3",
            source: { kind: "srd", templateId: "orc" },
            team: "monsters",
            position: { x: 6, y: 4 },
            control: "auto",
          },
          {
            unitId: "c-4",
            label: "Construto 4",
            source: { kind: "srd", templateId: "orc" },
            team: "monsters",
            position: { x: 7, y: 5 },
            control: "auto",
          },
        ],
        partySpawns: [
          { x: 2, y: 2 },
          { x: 2, y: 5 },
        ],
      };

      const saved = await gmStore.saveGmEncounterDraft(gmUserId, campaignId, draft);
      encounterId = saved.id;
      const pub = await gmStore.publishGmEncounter(gmUserId, campaignId, encounterId);
      encounterRevId = pub.revisionId;

      const opened = await gmStore.openGmSession(gmUserId, campaignId, {
        title: "Sessão QA Controle Temporário",
        mapRef: { kind: "blank", mode: "grid", width: 14, height: 10 },
      });
      sessionId = opened.sessionId;

      const startSnap = await readGmSnap();
      const startRes = await sendCmd(gmCookie, startSnap.revision, {
        type: "start_encounter",
        revisionId: encounterRevId,
        seed: 20261224,
      });
      expect(startRes.status).toBe(200);

      // Resolve iniciativa interativa canônica dos jogadores antes dos testes de turno
      let initSnap = await readGmSnap();
      for (const req of initSnap.encounter?.combat.interactiveRolls?.pending ?? []) {
        const cookie =
          req.authorizedOwnerUserId === andreUserId
            ? andreCookie
            : req.authorizedOwnerUserId === jardelUserId
              ? jardelCookie
              : gmCookie;
        const r = await sendCmd(cookie, initSnap.revision, {
          type: "combat_action",
          action: { type: "resolve-roll", actorId: req.actorId, rollRequestId: req.id },
        });
        expect(r.status).toBe(200);
        initSnap = await readGmSnap();
      }

      const [sessRow] = await db
        .select({ activeRunId: schema.gmSession.activeRunId })
        .from(schema.gmSession)
        .where(eq(schema.gmSession.id, sessionId));
      encounterRunId = sessRow!.activeRunId!;
    });

    afterAll(async () => {
      process.env.GM_PC_TEMPORARY_CONTROL_ENABLED = "false";
    });

    it("Cenário 11 — Ensaio com Kael sintético e 4 construtos preserva hash idêntico no Postgres", async () => {
      const snapshotDbState = async () => {
        const heroes = await db
          .select()
          .from(schema.gmHero)
          .where(eq(schema.gmHero.campaignId, campaignId));
        const runs = await db
          .select()
          .from(schema.gmEncounterRun)
          .where(eq(schema.gmEncounterRun.campaignId, campaignId));
        const sessions = await db
          .select()
          .from(schema.gmSession)
          .where(eq(schema.gmSession.campaignId, campaignId));
        return sha256Json({ heroes, runs, sessions });
      };

      const hashBefore = await snapshotDbState();
      const res = await dryRunRoute.POST(
        req(`/api/mesa/${campaignId}/encontros/${encounterId}`, {
          method: "POST",
          cookie: gmCookie,
          json: { action: "dry-run" },
        }),
        { params: Promise.resolve({ campaignId, encounterId }) },
      );
      expect(res.status).toBe(200);
      const dryPayload = await res.json();
      expect(dryPayload.isSimulation).toBe(true);
      expect(dryPayload.run.combat.combatants.every((c: { ownerId?: string }) => !c.ownerId)).toBe(
        true,
      );

      // Joga ações de heróis e monstros na simulação isolada
      let dryState = setDryRunControlPreset(createDryRunSession(dryPayload), "all_units");
      const firstActor = currentActor(dryState.run.combat);
      dryState = executeDryRunAction(dryState, { type: "end-turn", actorId: firstActor.id }).state;
      dryState = executeDryRunAiStep(dryState, { singleAction: false }).state;

      const hashAfter = await snapshotDbState();
      expect(hashAfter).toBe(hashBefore);
    });

    it("Cenários 1 & 2 — Sem lease, presença indeterminada, multiaba e anti-spoofing de presença", async () => {
      await forceTurnToCombatant(encounterRunId, kaelHeroId);

      // Sessão recém-aberta (<30s): André nunca enviou heartbeat -> Indeterminado!
      const snapInitial = await readGmSnap();
      const andreInitial = snapInitial.members.find((m) => m.userId === andreUserId);
      expect(andreInitial?.presenceState).toBe("indeterminate");
      expect(snapInitial.encounter?.legalActions).toEqual([]);

      // GM tenta agir ou rodar IA sem lease -> proibido
      const gmAttackNoLease = await sendCmd(gmCookie, snapInitial.revision, {
        type: "combat_action",
        action: { type: "end-turn", actorId: kaelHeroId },
      });
      expect(gmAttackNoLease.status).toBe(403);

      const gmAiNoLease = await sendCmd(gmCookie, snapInitial.revision, {
        type: "ai_play_unit_turn",
        actorId: kaelHeroId,
      });
      expect(gmAiNoLease.status).toBe(400);

      // set_unit_control continua estritamente bloqueado para PC
      const setControlRes = await sendCmd(gmCookie, snapInitial.revision, {
        type: "set_unit_control",
        combatantId: kaelHeroId,
        control: "auto",
      });
      expect(setControlRes.status).toBe(400);

      // Spoofing: Jardel tenta passar userId de André no heartbeat -> rejeitado (400 strict)
      const spoofRes = await presenceRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/presence`, {
          method: "POST",
          cookie: jardelCookie,
          json: {
            clientTabId: "tab_spoof_01",
            status: "active",
            userId: andreUserId,
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(spoofRes.status).toBe(400);

      // André abre 2 abas; fecha aba 1 (leave), mas aba 2 segue ativa -> permanece Online!
      const tab1 = await presenceRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/presence`, {
          method: "POST",
          cookie: andreCookie,
          json: { clientTabId: "tab_andre_01", status: "active", visibilityState: "visible" },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(tab1.status).toBe(200);
      const tab2 = await presenceRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/presence`, {
          method: "POST",
          cookie: andreCookie,
          json: { clientTabId: "tab_andre_02", status: "active", visibilityState: "visible" },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(tab2.status).toBe(200);
      await presenceRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/presence`, {
          method: "POST",
          cookie: andreCookie,
          json: { clientTabId: "tab_andre_01", status: "leave", visibilityState: "hidden" },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );

      const snapOnline = await readGmSnap();
      expect(snapOnline.members.find((m) => m.userId === andreUserId)?.presenceState).toBe(
        "online",
      );

      // André dá opt-in Manual + IA local
      const prefRes = await absencePrefRoute.PATCH(
        req(`/api/mesa/${campaignId}/absence-preference`, {
          method: "PATCH",
          cookie: andreCookie,
          json: {
            allowGmManual: true,
            allowLocalAi: true,
            resources: {
              allowConsumables: false,
              allowSpellSlots: false,
              allowDailyAbilities: false,
              allowArtifactPowers: false,
            },
            preferredAiTactic: "balanced",
          },
        }),
        { params: Promise.resolve({ campaignId }) },
      );
      expect(prefRes.status).toBe(200);

      // Enquanto André está Online, GM NÃO pode assumir controle temporário (409)
      const takeoverWhileOnline = await pcControlRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/pc-control`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            combatantId: kaelHeroId,
            controller: "gm_manual",
            reason: "Teste bloqueio online",
            scopeKind: "single_turn",
            expectedRevision: snapOnline.revision,
            idempotencyKey: `lease_online_${randomUUID().slice(0, 8)}`,
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(takeoverWhileOnline.status).toBe(409);

      // Dono autorizado age normalmente no seu turno
      const andreSnap = await readPlayerSnap(andreCookie);
      const stepAct = andreSnap.encounter?.legalActions.find(
        (a) => a.type === "five-foot-step" || a.type === "attack",
      );
      expect(stepAct).toBeDefined();
      const andreActRes = await sendCmd(andreCookie, andreSnap.revision, {
        type: "combat_action",
        action: stepAct!,
      });
      expect(andreActRes.status).toBe(200);
    });

    it("Cenários 3, 4, 5 & 12 — Lease manual GM, log auditado, retorno automático (409 obsoleto), concorrência, idempotência e preservação de ownerId", async () => {
      await forceTurnToCombatant(encounterRunId, kaelHeroId);
      await setSessionOpenedAgo(sessionId, 120_000);

      // Aba 2 de André envia leave -> agora André está comprovadamente Ausente!
      await presenceRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/presence`, {
          method: "POST",
          cookie: andreCookie,
          json: { clientTabId: "tab_andre_02", status: "leave", visibilityState: "hidden" },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );

      const snapAbsent = await readGmSnap();
      expect(snapAbsent.members.find((m) => m.userId === andreUserId)?.presenceState).toBe(
        "absent",
      );

      // GM cria lease Manual (single_turn)
      const leaseIdem = `lease_man_${randomUUID().slice(0, 8)}`;
      const grantRes = await pcControlRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/pc-control`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            combatantId: kaelHeroId,
            controller: "gm_manual",
            reason: "André saiu da chamada",
            scopeKind: "single_turn",
            expectedRevision: snapAbsent.revision,
            idempotencyKey: leaseIdem,
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(grantRes.status).toBe(200);
      const grantBody = (await grantRes.json()) as {
        revision: number;
        lease: { id: string; controller: string };
      };
      expect(grantBody.lease.controller).toBe("gm_manual");

      // Retry idempotente com a mesma chave retorna recibo determinístico
      const grantReplay = await pcControlRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/pc-control`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            combatantId: kaelHeroId,
            controller: "gm_manual",
            reason: "André saiu da chamada",
            scopeKind: "single_turn",
            expectedRevision: snapAbsent.revision,
            idempotencyKey: leaseIdem,
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(grantReplay.status).toBe(200);
      expect(((await grantReplay.json()) as { lease: { id: string } }).lease.id).toBe(
        grantBody.lease.id,
      );

      // Tentar abrir 2ª lease simultânea no mesmo PC é negado (409 + índice único parcial)
      const dupLeaseRes = await pcControlRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/pc-control`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            combatantId: kaelHeroId,
            controller: "game_ai",
            reason: "Duplicata",
            scopeKind: "single_turn",
            expectedRevision: grantBody.revision,
            idempotencyKey: `dup_${randomUUID().slice(0, 8)}`,
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(dupLeaseRes.status).toBe(409);

      // GM tenta recurso bloqueado (use-item) mesmo com lease ativa -> 403!
      const forbiddenItemRes = await sendCmd(gmCookie, grantBody.revision, {
        type: "combat_action",
        action: { type: "use-item", actorId: kaelHeroId, itemId: "potion-cure-light-wounds" },
      });
      expect(forbiddenItemRes.status).toBe(403);

      // GM executa 1 ação legal de movimento/ataque por Kael com idempotencyKey
      const snapLeased = await readGmSnap();
      const legalMove = snapLeased.encounter!.legalActions.find(
        (a) => a.type === "five-foot-step",
      );
      expect(legalMove).toBeDefined();

      // Concorrência (Cenário 5): 2 comandos concorrentes na MESMA revisão -> exatamente 1 vence, outro 409!
      const [raceA, raceB] = await Promise.all([
        sendCmd(
          gmCookie,
          snapLeased.revision,
          { type: "combat_action", action: legalMove! },
          `race_a_${randomUUID().slice(0, 8)}`,
        ),
        sendCmd(
          gmCookie,
          snapLeased.revision,
          { type: "combat_action", action: { type: "total-defense", actorId: kaelHeroId } },
          `race_b_${randomUUID().slice(0, 8)}`,
        ),
      ]);
      const statuses = [raceA.status, raceB.status].sort();
      expect(statuses).toEqual([200, 409]);

      const snapAfterStep = await readGmSnap();
      const kaelPosAfterMove = snapAfterStep.encounter!.combat.combatants.find(
        (c) => c.id === kaelHeroId,
      )!.position;
      const publicLogs = snapAfterStep.events.filter((e) => e.visibility === "public");
      expect(publicLogs.some((e) => e.summary.includes("[Mestre temporário"))).toBe(true);

      // Cenário 4: André retorna à mesa (heartbeat active) -> revoga lease e incrementa revisão!
      const staleRevisionBeforeReturn = snapAfterStep.revision;
      const returnRes = await presenceRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/presence`, {
          method: "POST",
          cookie: andreCookie,
          json: { clientTabId: "tab_andre_return", status: "active", visibilityState: "visible" },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(returnRes.status).toBe(200);
      const returnBody = (await returnRes.json()) as {
        reclaimedLeases: Array<{ leaseId: string }>;
      };
      expect(returnBody.reclaimedLeases.some((l) => l.leaseId === grantBody.lease.id)).toBe(true);

      // Comando obsoleto do GM com revisão anterior recebe 409 Conflict!
      const staleGmRes = await sendCmd(gmCookie, staleRevisionBeforeReturn, {
        type: "combat_action",
        action: { type: "end-turn", actorId: kaelHeroId },
      });
      expect(staleGmRes.status).toBe(409);

      // Ações já resolvidas do Kael permanecem intactas (posição/deslocamento não resetou!)
      const andreAfterReturn = await readPlayerSnap(andreCookie);
      const kaelNow = andreAfterReturn.encounter!.combat.combatants.find(
        (c) => c.id === kaelHeroId,
      )!;
      expect(kaelNow.position).toEqual(kaelPosAfterMove);
      expect(andreAfterReturn.recentlyReclaimedNotices?.length).toBeGreaterThan(0);

      // ownerId de gm_hero NUNCA mudou
      const [heroDb] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, kaelHeroId));
      expect(heroDb?.ownerId).toBe(andreUserId);
    });

    it("Cenários 6 & 7 — IA local conservadora, AoO pendente de PC ausente e retorno do dono sem duplicidade", async () => {
      await forceTurnToCombatant(encounterRunId, kaelHeroId);

      // André sai da aba novamente -> Ausente
      await presenceRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/presence`, {
          method: "POST",
          cookie: andreCookie,
          json: { clientTabId: "tab_andre_return", status: "leave", visibilityState: "hidden" },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );

      // GM ativa lease Automático (IA local, single_turn)
      const snap0 = await readGmSnap();
      const aiLeaseRes = await pcControlRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/pc-control`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            combatantId: kaelHeroId,
            controller: "game_ai",
            reason: "Turno automático IA",
            scopeKind: "single_turn",
            aiTactic: "defensive",
            expectedRevision: snap0.revision,
            idempotencyKey: `ai_lease_${randomUUID().slice(0, 8)}`,
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(aiLeaseRes.status).toBe(200);
      const aiLease = (await aiLeaseRes.json()) as { revision: number; lease: { id: string } };

      // Com lease `game_ai`, comando manual `combat_action` do GM é rejeitado (409 controller mismatch)!
      const manualWrongMode = await sendCmd(gmCookie, aiLease.revision, {
        type: "combat_action",
        action: { type: "end-turn", actorId: kaelHeroId },
      });
      expect(manualWrongMode.status).toBe(409);

      // GM dispara Turno IA -> executa com segurança e encerra lease single_turn ao fim do turno!
      const aiTurnRes = await sendCmd(gmCookie, aiLease.revision, {
        type: "ai_play_unit_turn",
        actorId: kaelHeroId,
      });
      expect(aiTurnRes.status).toBe(200);

      const snapAfterAi = await readGmSnap();
      expect(currentActor(snapAfterAi.encounter!.combat).id).not.toBe(kaelHeroId);
      expect(snapAfterAi.activePcControlLeases).toEqual([]);
      expect(
        snapAfterAi.events.some(
          (e) => e.visibility === "public" && e.summary.includes("[IA local · Kael Sintético"),
        ),
      ).toBe(true);

      // Cenário 7: AoO pendente no Kael ausente + retorno do dono
      const [runRow] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.id, encounterRunId));
      const runWithAoo = structuredClone(runRow!.data);
      const kaelC = runWithAoo.combat.combatants.find((c) => c.id === kaelHeroId)!;
      const enemyC = runWithAoo.combat.combatants.find((c) => c.id === "c-1")!;
      runWithAoo.combat.turnIndex = runWithAoo.combat.initiative.findIndex((i) => i.id === "c-1");
      kaelC.position = { x: 2, y: 2 };
      expect(kaelC.attacks.some((attack) => attack.kind === "melee")).toBe(true);
      kaelC.flatFooted = false;
      kaelC.conditions = [];
      kaelC.aooRemaining = 1;
      enemyC.position = { x: 3, y: 2 };
      enemyC.hp = enemyC.maxHp;
      enemyC.usedMove = false;
      enemyC.movedThisTurn = false;
      enemyC.movedFeet = 0;
      runWithAoo.combat.pendingAoo = {
        reactorId: kaelHeroId,
        moverId: "c-1",
        from: { x: 3, y: 2 },
        reason: "movement",
        remainingPath: [{ x: 4, y: 2 }],
        remainingReactorIds: [],
        interrupted: {
          type: "move",
          actorId: "c-1",
          destination: { x: 4, y: 2 },
          path: [
            { x: 3, y: 2 },
            { x: 4, y: 2 },
          ],
        },
        moveOpts: {},
      };
      await db
        .update(schema.gmEncounterRun)
        .set({ data: runWithAoo, updatedAt: new Date() })
        .where(eq(schema.gmEncounterRun.id, encounterRunId));

      // GM cria lease `gm_manual` para o AoO pendente
      const snapAoo = await readGmSnap();
      const aooLeaseRes = await pcControlRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/pc-control`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            combatantId: kaelHeroId,
            controller: "gm_manual",
            reason: "AoO de Kael ausente",
            scopeKind: "single_turn",
            expectedRevision: snapAoo.revision,
            idempotencyKey: `aoo_lease_${randomUUID().slice(0, 8)}`,
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(aooLeaseRes.status).toBe(200);
      const aooLeaseRev = ((await aooLeaseRes.json()) as { revision: number }).revision;

      // André retorna ANTES de o GM clicar no AoO!
      await presenceRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/presence`, {
          method: "POST",
          cookie: andreCookie,
          json: { clientTabId: "tab_andre_aoo", status: "active", visibilityState: "visible" },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );

      // Tentativa obsoleta do GM recebe 409 (sem ação duplicada)
      const gmStaleAoo = await sendCmd(gmCookie, aooLeaseRev, {
        type: "combat_action",
        action: { type: "aoo", actorId: kaelHeroId, targetId: "c-1" },
      });
      expect(gmStaleAoo.status).toBe(409);

      // André resolve o próprio AoO uma única vez
      const andreAooSnap = await readPlayerSnap(andreCookie);
      expect(andreAooSnap.encounter?.combat.pendingAoo?.reactorId).toBe(kaelHeroId);
      expect(andreAooSnap.encounter?.legalActions.some((a) => a.type === "aoo")).toBe(true);
      const andreAooRes = await sendCmd(andreCookie, andreAooSnap.revision, {
        type: "combat_action",
        action: { type: "aoo", actorId: kaelHeroId, targetId: "c-1" },
      });
      expect(andreAooRes.status, await andreAooRes.clone().text()).toBe(200);

      // Reenvio de AoO já resolvido é rejeitado (sem AoO duplicado)
      const afterAooSnap = await readPlayerSnap(andreCookie);
      expect(afterAooSnap.encounter?.combat.pendingAoo).toBeUndefined();
      const dupAoo = await sendCmd(andreCookie, afterAooSnap.revision, {
        type: "combat_action",
        action: { type: "aoo", actorId: kaelHeroId, targetId: "c-1" },
      });
      expect(dupAoo.status).toBeGreaterThanOrEqual(400);

      // Cenário 7b: AoO pendente de PC ausente resolvido pela IA local (lease game_ai)
      await presenceRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/presence`, {
          method: "POST",
          cookie: andreCookie,
          json: { clientTabId: "tab_andre_aoo", status: "leave", visibilityState: "hidden" },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      const [runRow2] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.id, encounterRunId));
      const runWithAoo2 = structuredClone(runRow2!.data);
      const kaelC2 = runWithAoo2.combat.combatants.find((c) => c.id === kaelHeroId)!;
      const enemyC2 = runWithAoo2.combat.combatants.find((c) => c.id === "c-1")!;
      runWithAoo2.combat.turnIndex = runWithAoo2.combat.initiative.findIndex((i) => i.id === "c-1");
      kaelC2.position = { x: 2, y: 2 };
      expect(kaelC2.attacks.some((attack) => attack.kind === "melee")).toBe(true);
      kaelC2.flatFooted = false;
      kaelC2.conditions = [];
      kaelC2.aooRemaining = 1;
      enemyC2.position = { x: 3, y: 2 };
      enemyC2.hp = enemyC2.maxHp;
      enemyC2.usedMove = false;
      enemyC2.movedThisTurn = false;
      enemyC2.movedFeet = 0;
      runWithAoo2.combat.pendingAoo = {
        reactorId: kaelHeroId,
        moverId: "c-1",
        from: { x: 3, y: 2 },
        reason: "movement",
        remainingPath: [{ x: 4, y: 2 }],
        remainingReactorIds: [],
        interrupted: {
          type: "move",
          actorId: "c-1",
          destination: { x: 4, y: 2 },
          path: [
            { x: 3, y: 2 },
            { x: 4, y: 2 },
          ],
        },
        moveOpts: {},
      };
      await db
        .update(schema.gmEncounterRun)
        .set({ data: runWithAoo2, updatedAt: new Date() })
        .where(eq(schema.gmEncounterRun.id, encounterRunId));

      const snapAooAi = await readGmSnap();
      const aooAiLeaseRes = await pcControlRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/pc-control`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            combatantId: kaelHeroId,
            controller: "game_ai",
            reason: "AoO via IA local",
            scopeKind: "single_turn",
            expectedRevision: snapAooAi.revision,
            idempotencyKey: `aoo_ai_${randomUUID().slice(0, 8)}`,
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(aooAiLeaseRes.status).toBe(200);
      const aooAiLeaseRev = ((await aooAiLeaseRes.json()) as { revision: number }).revision;
      const aiResolveAoo = await sendCmd(gmCookie, aooAiLeaseRev, {
        type: "ai_step_action",
        actorId: kaelHeroId,
      });
      expect(aiResolveAoo.status).toBe(200);
      const snapAfterAiAoo = await readGmSnap();
      expect(snapAfterAiAoo.encounter?.combat.pendingAoo).toBeUndefined();
      expect(snapAfterAiAoo.activePcControlLeases).toEqual([]);
    });

    it("Cenários 8, 9, 10 & 14 — Troca de política, pausa, flag off/rollback, guarda MCP 3C intacta e ataques maliciosos negados", async () => {
      await forceTurnToCombatant(encounterRunId, kaelHeroId);

      // Cenário 9: Invariante Fatia 3C de MCP continua proibindo PC com ownerId!
      const snapNow = await readGmSnap();
      const delCheck = delegationDomain.validateDelegatedCombatants(
        snapNow.encounter!.combat.combatants,
        [kaelHeroId],
      );
      expect(delCheck.ok).toBe(false);
      if (!delCheck.ok) {
        expect(delCheck.code).toBe("PLAYER_HERO_DELEGATION_FORBIDDEN");
      }

      // André sai da mesa -> ausente
      await presenceRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/presence`, {
          method: "POST",
          cookie: andreCookie,
          json: { clientTabId: "tab_andre_aoo", status: "leave", visibilityState: "hidden" },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );

      // Cenário 10: Jogador malicioso (Jardel e Intruso) tenta criar lease ou agir no Kael -> 403/404!
      const jardelCreateLease = await pcControlRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/pc-control`, {
          method: "POST",
          cookie: jardelCookie,
          json: {
            combatantId: kaelHeroId,
            controller: "gm_manual",
            reason: "Tentativa indevida",
            scopeKind: "single_turn",
            expectedRevision: snapNow.revision,
            idempotencyKey: `mal_${randomUUID().slice(0, 8)}`,
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(jardelCreateLease.status).toBe(403);

      const outsiderCreateLease = await pcControlRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/pc-control`, {
          method: "POST",
          cookie: outsiderCookie,
          json: {
            combatantId: kaelHeroId,
            controller: "gm_manual",
            reason: "Intruso",
            scopeKind: "single_turn",
            expectedRevision: snapNow.revision,
            idempotencyKey: `out_${randomUUID().slice(0, 8)}`,
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(outsiderCreateLease.status).toBe(404);

      const jardelActKael = await sendCmd(jardelCookie, snapNow.revision, {
        type: "combat_action",
        action: { type: "end-turn", actorId: kaelHeroId },
      });
      expect(jardelActKael.status).toBe(403);

      // GM cria lease `until_return` válida
      const leaseRes = await pcControlRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/pc-control`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            combatantId: kaelHeroId,
            controller: "gm_manual",
            reason: "Teste invalidação e rollback",
            scopeKind: "until_return",
            expectedRevision: snapNow.revision,
            idempotencyKey: `inv_${randomUUID().slice(0, 8)}`,
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(leaseRes.status).toBe(200);
      const activeLease = (await leaseRes.json()) as {
        revision: number;
        lease: { id: string };
      };

      // Jardel tenta revogar/reclamar lease do Kael -> 403!
      const jardelRevoke = await pcControlLeaseRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/pc-control/${activeLease.lease.id}`, {
          method: "POST",
          cookie: jardelCookie,
          json: { action: "reclaim" },
        }),
        {
          params: Promise.resolve({
            campaignId,
            sessionId,
            leaseId: activeLease.lease.id,
          }),
        },
      );
      expect(jardelRevoke.status).toBe(403);

      // Cenário 14 (rollback / flag off): desligar flag bloqueia imediatamente uso de lease existente E criação de nova!
      process.env.GM_PC_TEMPORARY_CONTROL_ENABLED = "false";
      const actWithFlagOff = await sendCmd(gmCookie, activeLease.revision, {
        type: "combat_action",
        action: { type: "end-turn", actorId: kaelHeroId },
      });
      expect(actWithFlagOff.status).toBe(403);

      // Mas o dono ainda consegue retomar/revogar mesmo com flag off (rollback seguro!)
      const ownerReclaimFlagOff = await pcControlLeaseRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/pc-control/${activeLease.lease.id}`, {
          method: "POST",
          cookie: andreCookie,
          json: { action: "reclaim" },
        }),
        {
          params: Promise.resolve({
            campaignId,
            sessionId,
            leaseId: activeLease.lease.id,
          }),
        },
      );
      expect(ownerReclaimFlagOff.status).toBe(200);

      // Reativa flag e testa troca de preferência do jogador (Cenário 8) -> revoga lease ativa e incrementa revisão!
      process.env.GM_PC_TEMPORARY_CONTROL_ENABLED = "true";
      const snapForPref = await readGmSnap();
      const lease2Res = await pcControlRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/pc-control`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            combatantId: kaelHeroId,
            controller: "gm_manual",
            reason: "Teste troca de política",
            scopeKind: "until_return",
            expectedRevision: snapForPref.revision,
            idempotencyKey: `pol_${randomUUID().slice(0, 8)}`,
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(lease2Res.status).toBe(200);
      const lease2Rev = ((await lease2Res.json()) as { revision: number }).revision;

      // André desliga opt-in Manual -> revoga lease imediatamente!
      const changePref = await absencePrefRoute.PATCH(
        req(`/api/mesa/${campaignId}/absence-preference`, {
          method: "PATCH",
          cookie: andreCookie,
          json: {
            allowGmManual: false,
            allowLocalAi: false,
            resources: {
              allowConsumables: false,
              allowSpellSlots: false,
              allowDailyAbilities: false,
              allowArtifactPowers: false,
            },
            preferredAiTactic: "balanced",
          },
        }),
        { params: Promise.resolve({ campaignId }) },
      );
      expect(changePref.status).toBe(200);
      expect(((await changePref.json()) as { revokedLeaseCount: number }).revokedLeaseCount).toBe(1);

      // Comando stale do GM é rejeitado (409)
      const afterPrefChange = await sendCmd(gmCookie, lease2Rev, {
        type: "combat_action",
        action: { type: "end-turn", actorId: kaelHeroId },
      });
      expect(afterPrefChange.status).toBe(409);

      // Testa também pausa da sessão revogando lease ativa
      await absencePrefRoute.PATCH(
        req(`/api/mesa/${campaignId}/absence-preference`, {
          method: "PATCH",
          cookie: andreCookie,
          json: {
            allowGmManual: true,
            allowLocalAi: true,
            resources: {
              allowConsumables: false,
              allowSpellSlots: false,
              allowDailyAbilities: false,
              allowArtifactPowers: false,
            },
            preferredAiTactic: "balanced",
          },
        }),
        { params: Promise.resolve({ campaignId }) },
      );
      const snapPrePause = await readGmSnap();
      const leasePauseRes = await pcControlRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sessionId}/pc-control`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            combatantId: kaelHeroId,
            controller: "gm_manual",
            reason: "Teste revogação em pausa",
            scopeKind: "until_return",
            expectedRevision: snapPrePause.revision,
            idempotencyKey: `pause_l_${randomUUID().slice(0, 8)}`,
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(leasePauseRes.status).toBe(200);
      const leasePauseRev = ((await leasePauseRes.json()) as { revision: number }).revision;
      const pauseRes = await sendCmd(gmCookie, leasePauseRev, {
        type: "pause_session",
        reason: "Pausa para aguardar grupo",
      });
      expect(pauseRes.status).toBe(200);
      const snapPaused = await readGmSnap();
      expect(snapPaused.activePcControlLeases).toEqual([]);
      await sendCmd(gmCookie, snapPaused.revision, { type: "resume_session" });

      // Verificação final de integridade: ownerId e membership de André intactos
      const [heroFinal] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, kaelHeroId));
      const [memberFinal] = await db
        .select()
        .from(schema.gmMember)
        .where(
          and(
            eq(schema.gmMember.campaignId, campaignId),
            eq(schema.gmMember.userId, andreUserId),
          ),
        );
      expect(heroFinal?.ownerId).toBe(andreUserId);
      expect(memberFinal?.status).toBe("active");
    });
  },
);
