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

const TEST_DB_URL = process.env.MESA_ABC_QA_DATABASE_URL?.trim();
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
  "Mesa A + B + C — Integração serial em PostgreSQL descartável (4 contas sintéticas)",
  () => {
    const ORIGIN = "http://localhost:3344";
    const PASS = "MesaAbcQa!2026";
    const suffix = randomUUID().slice(0, 8);
    const GM_EMAIL = `gm.abc.${suffix}@dvinte.local`;
    const P1_EMAIL = `p1.owner.${suffix}@dvinte.local`;
    const P2_EMAIL = `p2.peer.${suffix}@dvinte.local`;
    const P3_EMAIL = `p3.excl.${suffix}@dvinte.local`;

    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let sessoesRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/route");
    let snapshotRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/snapshot/route");
    let commandsRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/commands/route");
    let presenceRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/presence/route");
    let participationRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/participation/route");
    let pcControlRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/pc-control/route");
    let pcControlLeaseRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/pc-control/[leaseId]/route");
    let peerRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/peer-delegation/route");
    let peerInviteRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/peer-delegation/invites/[inviteId]/route");
    let peerLeaseRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/peer-delegation/leases/[leaseId]/route");
    let settlementRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/settlement/route");
    let absencePrefRoute: typeof import("@/app/api/mesa/[campaignId]/absence-preference/route");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");
    let absentPcTools: typeof import("@/lib/server/gm-copilot/absent-player-tools");
    let npcTools: typeof import("@/lib/server/gm-copilot/session-delegate-tools");
    let mcpConfig: typeof import("@/lib/server/gm-copilot/config");
    let scopesMod: typeof import("@/lib/game/gm-copilot/scopes");

    let gmUserId = "";
    let gmCookie = "";
    let p1UserId = "";
    let p1Cookie = "";
    let p2UserId = "";
    let p2Cookie = "";
    let p3UserId = "";
    let p3Cookie = "";

    let campaignId = "";
    let h1Id = "";
    let h2Id = "";
    let h3Id = "";
    let revId = "";

    function req(
      urlPath: string,
      opts: { method?: string; cookie?: string; json?: unknown } = {},
    ): Request {
      const headers = new Headers({ host: "localhost:3344", origin: ORIGIN });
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

    async function readPlayerSnap(cookie: string, sid: string): Promise<PlayerSessionSnapshot> {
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

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("MESA_ABC_QA_DATABASE_URL precisa ser loopback.");
      }
      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.BETTER_AUTH_URL = ORIGIN;
      process.env.BETTER_AUTH_SECRET = "qa-mesa-abc-secret-at-least-32-chars-long";
      process.env.GM_CAMPAIGN_ENABLED = "true";
      process.env.GM_PC_TEMPORARY_CONTROL_ENABLED = "true";
      process.env.GM_PEER_DELEGATION_ENABLED = "true";
      process.env.MCP_ENABLED = "true";
      process.env.MCP_LIVE_SESSION_ENABLED = "true";
      process.env.MCP_DELEGATED_COMBAT_ENABLED = "true";
      process.env.MCP_ABSENT_PLAYER_COPILOT_ENABLED = "true";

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
      pcControlLeaseRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/pc-control/[leaseId]/route"
      );
      peerRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/peer-delegation/route"
      );
      peerInviteRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/peer-delegation/invites/[inviteId]/route"
      );
      peerLeaseRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/peer-delegation/leases/[leaseId]/route"
      );
      settlementRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/settlement/route"
      );
      absencePrefRoute = await import("@/app/api/mesa/[campaignId]/absence-preference/route");
      gmStore = await import("@/lib/server/gm-campaign/store");
      absentPcTools = await import("@/lib/server/gm-copilot/absent-player-tools");
      npcTools = await import("@/lib/server/gm-copilot/session-delegate-tools");
      mcpConfig = await import("@/lib/server/gm-copilot/config");
      scopesMod = await import("@/lib/game/gm-copilot/scopes");

      const signUp = async (name: string, email: string) => {
        const res = await authRoutes.POST(
          req("/api/auth/sign-up/email", {
            method: "POST",
            json: { name, email, password: PASS },
          }),
        );
        expect(res.status).toBe(200);
        const data = (await res.json()) as { user: { id: string } };
        return { userId: data.user.id, cookie: extractCookies(res) };
      };

      const gm = await signUp("Mestre ABC", GM_EMAIL);
      gmUserId = gm.userId;
      gmCookie = gm.cookie;
      const p1 = await signUp("Dono Ramza", P1_EMAIL);
      p1UserId = p1.userId;
      p1Cookie = p1.cookie;
      const p2 = await signUp("Colega Agrias", P2_EMAIL);
      p2UserId = p2.userId;
      p2Cookie = p2.cookie;
      const p3 = await signUp("Excluido Orlandeau", P3_EMAIL);
      p3UserId = p3.userId;
      p3Cookie = p3.cookie;

      const camp = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha Integracao ABC",
        description: "QA 4 contas A+B+C",
        alias: "Mestre ABC",
        settings: {
          version: 1,
          showEnemyHpToPlayers: false,
          hideSaveDcFromPlayers: true,
          allowPlayerFreeRoll: true,
          defaultAiDifficulty: "adventurer",
          absenceControlPolicy: {
            allowTemporaryControl: true,
            allowGmManual: true,
            allowLocalAi: true,
            allowExternalCopilot: true,
            defaultResources: {
              allowConsumables: false,
              allowSpellSlots: false,
              allowDailyAbilities: false,
              allowArtifactPowers: false,
            },
            returnBehavior: "auto_return",
          },
          absenceRewardPolicy: {
            excludedXp: "none",
            excludedLoot: "none",
            coveredXp: "half",
            coveredLoot: "full",
            lateJoinXp: "full",
            lateJoinLoot: "full",
          },
        },
      });
      campaignId = camp.id;

      const inv = await gmStore.createGmInvite(gmUserId, campaignId, {
        expiresInHours: 24,
        maxUses: 5,
      });

      const charsMod = await import("@/lib/server/characters");
      const addPlayer = async (
        userId: string,
        alias: string,
        heroName: string,
        classId: "fighter" | "wizard" | "cleric",
        seed: number,
      ) => {
        const build = {
          ...generateCharacter({ classId, raceId: "human", level: 5, seed, name: heroName }),
          id: randomUUID(),
          ownerId: userId,
          name: heroName,
        };
        const saved = await charsMod.upsertCharacter(userId, build);
        expect(saved.ok).toBe(true);
        const joined = await gmStore.acceptGmInvite(userId, alias, inv.token, {
          alias,
          characterId: build.id,
        });
        return joined.heroId!;
      };

      h1Id = await addPlayer(p1UserId, "Dono Ramza", "Ramza", "wizard", 101);
      h2Id = await addPlayer(p2UserId, "Colega Agrias", "Agrias", "fighter", 202);
      h3Id = await addPlayer(p3UserId, "Excluido Orlandeau", "Orlandeau", "cleric", 303);

      const draft: GmEncounterDraft = {
        schemaVersion: 1,
        title: "Encontro Integracao ABC",
        objective: "Validar A+B+C",
        publicDescription: "Sala de teste",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
        mapPresetId: "blank:grid:12x10",
        aiDifficulty: "adventurer",
        partySpawns: [
          { x: 2, y: 4 },
          { x: 2, y: 5 },
          { x: 2, y: 6 },
        ],
        units: [
          {
            unitId: "goblin-abc-1",
            label: "Goblin ABC",
            source: { kind: "srd", templateId: "goblin-1st-level-warrior" },
            team: "monsters",
            position: { x: 8, y: 5 },
            control: "manual",
          },
        ],
      };
      const savedDraft = await gmStore.saveGmEncounterDraft(gmUserId, campaignId, draft);
      const published = await gmStore.publishGmEncounter(gmUserId, campaignId, savedDraft.id);
      revId = published.revisionId;
    });

    it("1. Mesa A + B com 4 contas: exclusão na abertura, bloqueio de delegação de excluído, convite/aceite com dono ONLINE, ACL 4ª conta, anti-subdelegação, exclusividade mútua, ação delegada, retomada, reentrada tardia e recompensa auditada", async () => {
      // Abrir sessão marcando P3 (Orlandeau) como absent_excluded desde o início
      const openRes = await sessoesRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            title: "Sessão ABC 1",
            mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
            initialParticipation: [
              { heroId: h3Id, mode: "absent_excluded", reason: "Jogador P3 faltou hoje" },
            ],
          },
        }),
        { params: Promise.resolve({ campaignId }) },
      );
      expect(openRes.status).toBe(200);
      const { sessionId: sid } = (await openRes.json()) as { sessionId: string };

      // P1 e P2 ficam ONLINE via heartbeat
      for (const [cookie, tab] of [
        [p1Cookie, "tab-p1"],
        [p2Cookie, "tab-p2"],
      ] as const) {
        const hb = await presenceRoute.POST(
          req(`/api/mesa/${campaignId}/sessoes/${sid}/presence`, {
            method: "POST",
            cookie,
            json: { clientTabId: `${tab}-0001`, status: "active", visibilityState: "visible" },
          }),
          { params: Promise.resolve({ campaignId, sessionId: sid }) },
        );
        expect(hb.status).toBe(200);
      }

      // P3 (excluído) tenta criar delegação voluntária -> bloqueado 409!
      let gmSnap = await readGmSnap(sid);
      const p3OfferWhileExcluded = await peerRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sid}/peer-delegation`, {
          method: "POST",
          cookie: p3Cookie,
          json: {
            gmHeroId: h3Id,
            recipientUserId: p2UserId,
            scopeKind: "until_reclaimed",
            ttlMinutes: 60,
            inviteTtlMinutes: 10,
            allowedResources: {
              allowConsumables: false,
              allowSpellSlots: false,
              allowDailyAbilities: false,
              allowArtifactPowers: false,
            },
            expectedRevision: gmSnap.revision,
            idempotencyKey: "p3_excl_offer",
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId: sid }) },
      );
      expect(p3OfferWhileExcluded.status).toBe(409);

      // Iniciar encontro confirmando exclusão de Orlandeau (h3Id)
      const startRes = await sendCmd(gmCookie, sid, gmSnap.revision, {
        type: "start_encounter",
        revisionId: revId,
        seed: 777,
        confirmExcludedHeroIds: [h3Id],
      });
      expect(startRes.status).toBe(200);

      gmSnap = await readGmSnap(sid);
      const combatIds = gmSnap.encounter!.combat.combatants.map((c) => c.id);
      expect(combatIds).toContain(h1Id);
      expect(combatIds).toContain(h2Id);
      expect(combatIds).not.toContain(h3Id);

      // Resolver iniciativa interativa (se houver)
      if (gmSnap.encounter!.combat.interactiveRolls?.phase === "initiative") {
        for (const reqItem of gmSnap.encounter!.combat.interactiveRolls.pending) {
          const cookie =
            reqItem.authorizedOwnerUserId === p1UserId
              ? p1Cookie
              : reqItem.authorizedOwnerUserId === p2UserId
                ? p2Cookie
                : gmCookie;
          const cur = await readGmSnap(sid);
          await sendCmd(cookie, sid, cur.revision, {
            type: "combat_action",
            action: { type: "resolve-roll", actorId: reqItem.actorId, rollRequestId: reqItem.id },
          });
        }
      }

      // P1 (ONLINE!) oferece delegação voluntária de Ramza (h1Id) para Colega P2 (sem spellSlots!)
      gmSnap = await readGmSnap(sid);
      const offerRes = await peerRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sid}/peer-delegation`, {
          method: "POST",
          cookie: p1Cookie,
          json: {
            gmHeroId: h1Id,
            recipientUserId: p2UserId,
            scopeKind: "until_encounter_end",
            ttlMinutes: 60,
            inviteTtlMinutes: 10,
            allowedResources: {
              allowConsumables: false,
              allowSpellSlots: false,
              allowDailyAbilities: false,
              allowArtifactPowers: false,
            },
            note: "Jogue Ramza para mim por este combate",
            expectedRevision: gmSnap.revision,
            idempotencyKey: "p1_offer_p2_1",
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId: sid }) },
      );
      expect(offerRes.status).toBe(200);
      const { invite } = (await offerRes.json()) as { invite: { id: string } };

      // 4ª conta (P3) tenta aceitar o convite de P2 -> 403!
      gmSnap = await readGmSnap(sid);
      const p3Steal = await peerInviteRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sid}/peer-delegation/invites/${invite.id}`, {
          method: "POST",
          cookie: p3Cookie,
          json: {
            action: "accept",
            expectedRevision: gmSnap.revision,
            idempotencyKey: "p3_steal_inv",
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId: sid, inviteId: invite.id }) },
      );
      expect(p3Steal.status).toBe(403);

      // P2 aceita convite -> lease ativa criada!
      gmSnap = await readGmSnap(sid);
      const acceptRes = await peerInviteRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sid}/peer-delegation/invites/${invite.id}`, {
          method: "POST",
          cookie: p2Cookie,
          json: {
            action: "accept",
            expectedRevision: gmSnap.revision,
            idempotencyKey: "p2_accept_inv",
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId: sid, inviteId: invite.id }) },
      );
      expect(acceptRes.status).toBe(200);
      const { lease: peerLease } = (await acceptRes.json()) as { lease: { id: string } };

      // Aceite duplo com outra idempotencyKey -> 409!
      gmSnap = await readGmSnap(sid);
      const doubleAccept = await peerInviteRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sid}/peer-delegation/invites/${invite.id}`, {
          method: "POST",
          cookie: p2Cookie,
          json: {
            action: "accept",
            expectedRevision: gmSnap.revision,
            idempotencyKey: "p2_double_accept",
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId: sid, inviteId: invite.id }) },
      );
      expect(doubleAccept.status).toBe(409);

      // Dono P1 continua enviando heartbeat ONLINE -> delegação voluntária NÃO é revogada!
      const hbAgain = await presenceRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sid}/presence`, {
          method: "POST",
          cookie: p1Cookie,
          json: { clientTabId: "tab-p1-0001", status: "active", visibilityState: "visible" },
        }),
        { params: Promise.resolve({ campaignId, sessionId: sid }) },
      );
      expect(hbAgain.status).toBe(200);
      const p2Snap = await readPlayerSnap(p2Cookie, sid);
      expect(p2Snap.peerDelegation?.activeLeases.some((l) => l.id === peerLease.id)).toBe(true);
      // 4ª conta (P3) NÃO vê convites/leases privadas de P1↔P2
      const p3Snap = await readPlayerSnap(p3Cookie, sid);
      expect(p3Snap.peerDelegation?.activeLeases ?? []).toHaveLength(0);

      // Anti-subdelegação: P2 tenta re-delegar Ramza (h1Id) para P3 -> 403!
      gmSnap = await readGmSnap(sid);
      expect(gmSnap.peerDelegation?.activeLeases.some((l) => l.id === peerLease.id)).toBe(true);
      const subDel = await peerRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sid}/peer-delegation`, {
          method: "POST",
          cookie: p2Cookie,
          json: {
            gmHeroId: h1Id,
            recipientUserId: p3UserId,
            scopeKind: "until_encounter_end",
            ttlMinutes: 30,
            inviteTtlMinutes: 5,
            allowedResources: {
              allowConsumables: false,
              allowSpellSlots: false,
              allowDailyAbilities: false,
              allowArtifactPowers: false,
            },
            expectedRevision: gmSnap.revision,
            idempotencyKey: "p2_subdelegate",
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId: sid }) },
      );
      expect(subDel.status).toBe(403);

      // Avançar turnos até ser a vez de Ramza (h1Id)
      for (let guard = 0; guard < 12; guard++) {
        gmSnap = await readGmSnap(sid);
        const act = currentActor(gmSnap.encounter!.combat);
        if (act.id === h1Id) break;
        const cookie = act.ownerId === p2UserId ? p2Cookie : gmCookie;
        const end = await sendCmd(cookie, sid, gmSnap.revision, {
          type: "combat_action",
          action: { type: "end-turn", actorId: act.id },
        });
        expect(end.status).toBe(200);
      }
      gmSnap = await readGmSnap(sid);
      expect(currentActor(gmSnap.encounter!.combat).id).toBe(h1Id);

      // No turno de Ramza: P1 (dono) NÃO pode agir sem retomar controle -> 409!
      const ownerRace = await sendCmd(p1Cookie, sid, gmSnap.revision, {
        type: "combat_action",
        action: { type: "end-turn", actorId: h1Id },
      });
      expect(ownerRace.status).toBe(409);

      // P3 (4ª conta) tenta agir por Ramza -> 403!
      const p3Hijack = await sendCmd(p3Cookie, sid, gmSnap.revision, {
        type: "combat_action",
        action: { type: "end-turn", actorId: h1Id },
      });
      expect(p3Hijack.status).toBe(403);

      // Colega P2 vê legalActions para Ramza e executa ação conservadora (end-turn) via /commands!
      const p2TurnSnap = await readPlayerSnap(p2Cookie, sid);
      expect(p2TurnSnap.encounter!.legalActions.length).toBeGreaterThan(0);
      const p1TurnSnap = await readPlayerSnap(p1Cookie, sid);
      expect(p1TurnSnap.encounter!.legalActions).toHaveLength(0);

      const peerAct = await sendCmd(p2Cookie, sid, gmSnap.revision, {
        type: "combat_action",
        action: { type: "end-turn", actorId: h1Id },
      });
      expect(peerAct.status).toBe(200);

      // Chegada tardia de P3 (Orlandeau): envia heartbeat -> GM vê lateArrivalNotices e faz reinforce_combat!
      const p3LateHb = await presenceRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sid}/presence`, {
          method: "POST",
          cookie: p3Cookie,
          json: { clientTabId: "tab-p3-late-0001", status: "active", visibilityState: "visible" },
        }),
        { params: Promise.resolve({ campaignId, sessionId: sid }) },
      );
      expect(p3LateHb.status).toBe(200);
      gmSnap = await readGmSnap(sid);
      expect(gmSnap.lateArrivalNotices?.some((n) => n.gmHeroId === h3Id)).toBe(true);

      const reinforceRes = await participationRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sid}/participation`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            heroId: h3Id,
            action: "reinforce_combat",
            reason: "Jogador chegou atrasado",
            expectedRevision: gmSnap.revision,
            idempotencyKey: "reinforce_h3",
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId: sid }) },
      );
      expect(reinforceRes.status).toBe(200);
      gmSnap = await readGmSnap(sid);
      expect(gmSnap.encounter!.combat.combatants.some((c) => c.id === h3Id)).toBe(true);

      // Dono P1 retoma controle voluntariamente -> lease encerrada!
      const reclaimRes = await peerLeaseRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sid}/peer-delegation/leases/${peerLease.id}`, {
          method: "POST",
          cookie: p1Cookie,
          json: {
            action: "reclaim",
            expectedRevision: gmSnap.revision,
            idempotencyKey: "p1_reclaim_peer",
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId: sid, leaseId: peerLease.id }) },
      );
      expect(reclaimRes.status).toBe(200);

      // Encerrar encontro e liquidar recompensas auditadas (gm_settlement.distribution)
      gmSnap = await readGmSnap(sid);
      const finishRes = await sendCmd(gmCookie, sid, gmSnap.revision, {
        type: "finish_encounter",
        outcome: "party_won",
        returnToScene: true,
      });
      expect(finishRes.status).toBe(200);

      gmSnap = await readGmSnap(sid);
      const settleRes = await settlementRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sid}/settlement`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            settlementKey: "settle_abc_1",
            xpEach: 300,
            goldGpEach: 100,
            items: ["Poção de Cura Leve"],
            notes: "Recompensa da sessão ABC",
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId: sid }) },
      );
      expect(settleRes.status).toBe(200);

      const [settlementRow] = await db
        .select()
        .from(schema.gmSettlement)
        .where(eq(schema.gmSettlement.sessionId, sid));
      expect(settlementRow).toBeDefined();
      expect(settlementRow!.distribution).toBeTruthy();

      // Fechar sessão
      gmSnap = await readGmSnap(sid);
      const closeRes = await sendCmd(gmCookie, sid, gmSnap.revision, {
        type: "close_session",
      });
      expect(closeRes.status).toBe(200);
    });

    it("2. Mesa C + B exclusividade mútua + revogação de membro: Copiloto MCP (escopo independente session:combat:delegate:absent-player), filtro de clientes em GET /pc-control, bloqueio NPC->PC e revogação de colega encerra peer lease", async () => {
      // Verifica que o novo escopo foi integrado ao catálogo central sem contaminar o escopo NPC
      expect(scopesMod.GM_COPILOT_SCOPES).toContain("session:combat:delegate:absent-player");
      expect(scopesMod.GM_COPILOT_SCOPES).toContain("session:combat:delegate");

      // P1 faz opt-in explícito incluindo allowExternalCopilot = true (recursos conservadores!)
      const prefRes = await absencePrefRoute.PATCH(
        req(`/api/mesa/${campaignId}/absence-preference`, {
          method: "PATCH",
          cookie: p1Cookie,
          json: {
            allowGmManual: true,
            allowLocalAi: true,
            allowExternalCopilot: true,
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

      // Criar 2 clientes OAuth no PG descartável:
      // - clientNpcOnly: possui apenas session:read + session:combat:delegate
      // - clientAbsentPc: possui session:read + session:combat:delegate:absent-player
      const resource = mcpConfig.getMcpResourceUrl();
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 24 * 3600 * 1000);
      const clientNpcOnly = `client_npc_${suffix}`;
      const clientAbsentPc = `client_pc_${suffix}`;

      await db.insert(schema.oauthClient).values([
        {
          id: randomUUID(),
          clientId: clientNpcOnly,
          name: "Copiloto NPC Apenas",
          redirectUris: ["https://example.invalid/cb"],
          scopes: ["campaign:read", "session:read", "session:combat:delegate"],
          disabled: false,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: randomUUID(),
          clientId: clientAbsentPc,
          name: "Copiloto PC Ausente QA",
          redirectUris: ["https://example.invalid/cb2"],
          scopes: [
            "campaign:read",
            "session:read",
            "session:combat:delegate",
            "session:combat:delegate:absent-player",
          ],
          disabled: false,
          createdAt: now,
          updatedAt: now,
        },
      ]);
      await db.insert(schema.oauthConsent).values([
        {
          id: randomUUID(),
          userId: gmUserId,
          clientId: clientNpcOnly,
          scopes: ["campaign:read", "session:read", "session:combat:delegate"],
          createdAt: now,
          updatedAt: now,
        },
        {
          id: randomUUID(),
          userId: gmUserId,
          clientId: clientAbsentPc,
          scopes: [
            "campaign:read",
            "session:read",
            "session:combat:delegate:absent-player",
          ],
          createdAt: now,
          updatedAt: now,
        },
      ]);
      const grantNpcId = randomUUID();
      const grantPcId = randomUUID();
      await db.insert(schema.gmCopilotGrant).values([
        {
          id: grantNpcId,
          userId: gmUserId,
          clientId: clientNpcOnly,
          clientName: "Copiloto NPC Apenas",
          campaignId,
          resource,
          scopes: ["campaign:read", "session:read", "session:combat:delegate"],
          expiresAt,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: grantPcId,
          userId: gmUserId,
          clientId: clientAbsentPc,
          clientName: "Copiloto PC Ausente QA",
          campaignId,
          resource,
          scopes: ["campaign:read", "session:read", "session:combat:delegate:absent-player"],
          expiresAt,
          createdAt: now,
          updatedAt: now,
        },
      ]);

      // Abrir Sessão 2 (backdated openedAt + presença disconnected para P1 ficar ausente confirmado)
      const openRes = await sessoesRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            title: "Sessão ABC 2 — Copiloto & Revogação",
            mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
          },
        }),
        { params: Promise.resolve({ campaignId }) },
      );
      expect(openRes.status).toBe(200);
      const { sessionId: sid } = (await openRes.json()) as { sessionId: string };

      // Inicia combate
      let gmSnap = await readGmSnap(sid);
      const startRes = await sendCmd(gmCookie, sid, gmSnap.revision, {
        type: "start_encounter",
        revisionId: revId,
        seed: 888,
      });
      expect(startRes.status).toBe(200);
      gmSnap = await readGmSnap(sid);
      const runId = gmSnap.encounter!.runId!;

      // Resolver iniciativa
      if (gmSnap.encounter!.combat.interactiveRolls?.phase === "initiative") {
        for (const reqItem of gmSnap.encounter!.combat.interactiveRolls.pending) {
          const cookie =
            reqItem.authorizedOwnerUserId === p1UserId
              ? p1Cookie
              : reqItem.authorizedOwnerUserId === p2UserId
                ? p2Cookie
                : reqItem.authorizedOwnerUserId === p3UserId
                  ? p3Cookie
                  : gmCookie;
          const cur = await readGmSnap(sid);
          await sendCmd(cookie, sid, cur.revision, {
            type: "combat_action",
            action: { type: "resolve-roll", actorId: reqItem.actorId, rollRequestId: reqItem.id },
          });
        }
      }

      // GET /pc-control deve listar SOMENTE clientAbsentPc (NUNCA clientNpcOnly!)
      const listPcRes = await pcControlRoute.GET(
        req(`/api/mesa/${campaignId}/sessoes/${sid}/pc-control`, { cookie: gmCookie }),
        { params: Promise.resolve({ campaignId, sessionId: sid }) },
      );
      expect(listPcRes.status).toBe(200);
      const listPcBody = (await listPcRes.json()) as {
        absentPcCopilotEnabled: boolean;
        authorizedAbsentPcClients: Array<{ clientId: string }>;
      };
      expect(listPcBody.absentPcCopilotEnabled).toBe(true);
      expect(listPcBody.authorizedAbsentPcClients.map((c) => c.clientId)).toEqual([
        clientAbsentPc,
      ]);

      // Marca P1 como ausente confirmado (aba desconectada há 5 min)
      const oldTime = new Date(Date.now() - 5 * 60 * 1000);
      await db
        .update(schema.gmSession)
        .set({ openedAt: oldTime })
        .where(eq(schema.gmSession.id, sid));
      await db.insert(schema.gmSessionPresence).values({
        sessionId: sid,
        campaignId,
        userId: p1UserId,
        clientTabId: "tab-p1-gone-0001",
        authSessionId: "sess-p1-gone",
        visibilityState: "hidden",
        lastHeartbeatAt: oldTime,
        disconnectedAt: oldTime,
      });

      // Avança até o turno de Ramza (h1Id)
      for (let guard = 0; guard < 12; guard++) {
        gmSnap = await readGmSnap(sid);
        const act = currentActor(gmSnap.encounter!.combat);
        if (act.id === h1Id) break;
        const cookie =
          act.ownerId === p2UserId
            ? p2Cookie
            : act.ownerId === p3UserId
              ? p3Cookie
              : gmCookie;
        await sendCmd(cookie, sid, gmSnap.revision, {
          type: "combat_action",
          action: { type: "end-turn", actorId: act.id },
        });
      }
      gmSnap = await readGmSnap(sid);
      expect(currentActor(gmSnap.encounter!.combat).id).toBe(h1Id);

      // GM tenta conceder Copiloto para clientNpcOnly -> rejeitado 403!
      const badCopilotRes = await pcControlRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sid}/pc-control`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            combatantId: h1Id,
            controller: "copilot",
            authorizedClientId: clientNpcOnly,
            reason: "Teste cliente sem escopo absent-player",
            scopeKind: "single_turn",
            ttlMinutes: 15,
            allowedResources: {
              allowConsumables: false,
              allowSpellSlots: false,
              allowDailyAbilities: false,
              allowArtifactPowers: false,
            },
            expectedRevision: gmSnap.revision,
            idempotencyKey: "bad_cop_client",
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId: sid }) },
      );
      expect(badCopilotRes.status).toBe(403);

      // GM concede 1 turno ao clientAbsentPc via rota real POST /pc-control!
      const grantCopilotRes = await pcControlRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sid}/pc-control`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            combatantId: h1Id,
            controller: "copilot",
            authorizedClientId: clientAbsentPc,
            reason: "P1 caiu da chamada na rodada 1",
            scopeKind: "single_turn",
            ttlMinutes: 15,
            allowedResources: {
              allowConsumables: false,
              allowSpellSlots: false,
              allowDailyAbilities: false,
              allowArtifactPowers: false,
            },
            expectedRevision: gmSnap.revision,
            idempotencyKey: "grant_cop_ok",
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId: sid }) },
      );
      expect(grantCopilotRes.status).toBe(200);
      const { lease: copLease } = (await grantCopilotRes.json()) as {
        lease: { id: string; controller: string };
      };
      expect(copLease.controller).toBe("copilot");

      // Verifica grant_origin = 'absent_copilot' no banco!
      const [dbCopLease] = await db
        .select()
        .from(schema.gmPcControlLease)
        .where(eq(schema.gmPcControlLease.id, copLease.id));
      expect(dbCopLease?.grantOrigin).toBe("absent_copilot");

      // Cliente NPC-only tenta chamar tool de PC ausente -> negado!
      const npcPrincipal = {
        userId: gmUserId,
        clientId: clientNpcOnly,
        tokenScopes: new Set(["campaign:read", "session:read", "session:combat:delegate"]),
        resource,
        correlationId: "corr-npc",
        origin: null,
      };
      const npcTryAbsentPc = await absentPcTools.runGetAbsentPcTurnContext(npcPrincipal, {
        campaignId,
        sessionId: sid,
        encounterRunId: runId,
        combatantId: h1Id,
      });
      expect(npcTryAbsentPc.isError).toBe(true);

      // Regressão obrigatória: caminho de NPC continua bloqueando PC com ownerId!
      const npcOnPc = await npcTools.runGetDelegatedTurnContext(npcPrincipal, {
        campaignId,
        sessionId: sid,
        encounterRunId: runId,
      });
      expect(
        Boolean(npcOnPc.isError) ||
          !(
            (npcOnPc.structuredContent as { activeCombatant?: { id?: string } })?.activeCombatant
              ?.id === h1Id
          ),
      ).toBe(true);

      // Cliente autorizado consulta contexto e executa 1 turno (end-turn) -> lease auto-completa!
      const pcPrincipal = {
        userId: gmUserId,
        clientId: clientAbsentPc,
        tokenScopes: new Set([
          "campaign:read",
          "session:read",
          "session:combat:delegate:absent-player",
        ]),
        resource,
        correlationId: "corr-pc",
        origin: null,
      };
      const ctxRes = await absentPcTools.runGetAbsentPcTurnContext(pcPrincipal, {
        campaignId,
        sessionId: sid,
        encounterRunId: runId,
        combatantId: h1Id,
      });
      expect(ctxRes.isError).not.toBe(true);
      const ctxData = ctxRes.structuredContent as {
        revision: number;
        legalActions: Array<{ actionKey: string; action: { type: string } }>;
      };
      const endAction = ctxData.legalActions.find((a) => a.action.type === "end-turn");
      expect(endAction).toBeDefined();

      const execRes = await absentPcTools.runExecuteAbsentPcCombatAction(pcPrincipal, {
        campaignId,
        sessionId: sid,
        encounterRunId: runId,
        combatantId: h1Id,
        expectedRevision: ctxData.revision,
        idempotencyKey: "mcp_absent_end_1",
        actionKey: endAction!.actionKey,
      });
      expect(execRes.isError).not.toBe(true);
      expect((execRes.structuredContent as { leaseStatus: string }).leaseStatus).toBe("completed");

      // Agora testa exclusividade mútua B -> C/A e revogação de membro (revokeGmMember):
      // P1 oferece delegação a P2, P2 aceita -> GM tenta criar lease de ausência para P1 -> 409!
      gmSnap = await readGmSnap(sid);
      const off2 = await peerRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sid}/peer-delegation`, {
          method: "POST",
          cookie: p1Cookie,
          json: {
            gmHeroId: h1Id,
            recipientUserId: p2UserId,
            scopeKind: "until_reclaimed",
            ttlMinutes: 60,
            inviteTtlMinutes: 10,
            allowedResources: {
              allowConsumables: false,
              allowSpellSlots: false,
              allowDailyAbilities: false,
              allowArtifactPowers: false,
            },
            expectedRevision: gmSnap.revision,
            idempotencyKey: "off2_p1_p2",
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId: sid }) },
      );
      expect(off2.status).toBe(200);
      const { invite: inv2 } = (await off2.json()) as { invite: { id: string } };
      gmSnap = await readGmSnap(sid);
      const acc2 = await peerInviteRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sid}/peer-delegation/invites/${inv2.id}`, {
          method: "POST",
          cookie: p2Cookie,
          json: {
            action: "accept",
            expectedRevision: gmSnap.revision,
            idempotencyKey: "acc2_p2",
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId: sid, inviteId: inv2.id }) },
      );
      expect(acc2.status).toBe(200);
      const { lease: peerLease2 } = (await acc2.json()) as { lease: { id: string } };

      // Exclusividade mútua: GM tenta criar lease manual ou copilot enquanto P2 detém peer lease -> 409!
      gmSnap = await readGmSnap(sid);
      const conflictManual = await pcControlRoute.POST(
        req(`/api/mesa/${campaignId}/sessoes/${sid}/pc-control`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            combatantId: h1Id,
            controller: "gm_manual",
            reason: "Conflito esperado com delegação voluntária",
            scopeKind: "single_turn",
            ttlMinutes: 15,
            aiTactic: "balanced",
            allowedResources: {
              allowConsumables: false,
              allowSpellSlots: false,
              allowDailyAbilities: false,
              allowArtifactPowers: false,
            },
            expectedRevision: gmSnap.revision,
            idempotencyKey: "conflict_manual_peer",
          },
        }),
        { params: Promise.resolve({ campaignId, sessionId: sid }) },
      );
      expect(conflictManual.status).toBe(409);

      // Revogação de membro: GM revoga P2 da campanha -> peer lease ativa de P2 é encerrada imediatamente!
      await gmStore.revokeGmMember(gmUserId, campaignId, p2UserId);
      const [revokedPeerRow] = await db
        .select()
        .from(schema.gmPeerDelegationLease)
        .where(
          and(
            eq(schema.gmPeerDelegationLease.id, peerLease2.id),
            eq(schema.gmPeerDelegationLease.campaignId, campaignId),
          ),
        );
      expect(revokedPeerRow?.status).toBe("revoked");
      expect(revokedPeerRow?.terminationReason).toBe("member_revoked");

      // GM consegue revogar/fechar sessão limpamente
      gmSnap = await readGmSnap(sid);
      const close2 = await sendCmd(gmCookie, sid, gmSnap.revision, {
        type: "close_session",
      });
      expect(close2.status).toBe(200);
      expect(pcControlLeaseRoute.POST).toBeTypeOf("function");
    });
  },
);
