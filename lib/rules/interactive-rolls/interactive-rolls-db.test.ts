import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { beforeAll, describe, expect, it } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { startPvpCombatWithCompanions } from "@/lib/game/pvp";
import { combatantFromBuild } from "@/lib/game/build-character";
import { startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { getSpell } from "@/lib/rules/spells/catalog";
import { FIRST_CHAPTER_ID } from "@/lib/campaign/valdoria";
import { enqueuePendingRoll } from "@/lib/rules/interactive-rolls";
import {
  createPcControlLeaseAsGm,
  revokeOrReclaimPcControlLease,
} from "@/lib/server/gm-campaign/pc-control-store";
import type {
  GmEncounterDraft,
  GmSessionSnapshot,
  PlayerSessionSnapshot,
} from "@/lib/game/gm-campaign/types";
import type { CombatState } from "@/lib/rules/types";

const TEST_DB_URL = process.env.INTERACTIVE_ROLLS_QA_DATABASE_URL?.trim();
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
  "Rolagens Interativas — Integração em PostgreSQL descartável (Arena PvP, Coop + Dino, Mesa GM, Armadilhas & MCP)",
  () => {
    const ORIGIN = "http://localhost:3000";
    const PASS = "IntRollsQa!2026";
    const suffix = randomUUID().slice(0, 8);
    const GM_EMAIL = `gm.ir.${suffix}@dvinte.local`;
    const P1_EMAIL = `p1.ir.${suffix}@dvinte.local`;
    const P2_EMAIL = `p2.ir.${suffix}@dvinte.local`;

    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let arenaGetRoute: typeof import("@/app/api/arena/[id]/route");
    let arenaActionRoute: typeof import("@/app/api/arena/[id]/action/route");
    let arenaStore: typeof import("@/lib/server/arenas");
    let coopRootRoute: typeof import("@/app/api/coop/route");
    let coopIdRoute: typeof import("@/app/api/coop/[id]/route");
    let companionStore: typeof import("@/lib/server/companions/store");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");
    let snapshotRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/snapshot/route");
    let commandsRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/commands/route");
    let presenceRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/presence/route");
    let delegationMod: typeof import("@/lib/server/gm-copilot/session-delegation");
    let upsertCharacter: typeof import("@/lib/server/characters").upsertCharacter;

    let gmUserId = "";
    let gmCookie = "";
    let p1UserId = "";
    let p1Cookie = "";
    let p2UserId = "";
    let p2Cookie = "";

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

    function nextReq(
      urlPath: string,
      opts: { method?: string; cookie?: string; json?: unknown } = {},
    ): NextRequest {
      return new NextRequest(req(urlPath, opts));
    }

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("INTERACTIVE_ROLLS_QA_DATABASE_URL precisa ser loopback.");
      }
      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.BETTER_AUTH_URL = ORIGIN;
      process.env.BETTER_AUTH_SECRET =
        process.env.BETTER_AUTH_SECRET || "qa-interactive-rolls-secret-at-least-32-chars";
      process.env.GM_CAMPAIGN_ENABLED = "true";
      process.env.ANIMAL_COMPANIONS_ENABLED = "true";
      process.env.MCP_ENABLED = "true";
      process.env.MCP_LIVE_SESSION_ENABLED = "true";
      process.env.MCP_DELEGATED_COMBAT_ENABLED = "true";

      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      authRoutes = await import("@/app/api/auth/[...all]/route");
      arenaGetRoute = await import("@/app/api/arena/[id]/route");
      arenaActionRoute = await import("@/app/api/arena/[id]/action/route");
      arenaStore = await import("@/lib/server/arenas");
      coopRootRoute = await import("@/app/api/coop/route");
      coopIdRoute = await import("@/app/api/coop/[id]/route");
      companionStore = await import("@/lib/server/companions/store");
      gmStore = await import("@/lib/server/gm-campaign/store");
      snapshotRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/snapshot/route"
      );
      commandsRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/commands/route"
      );
      presenceRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/presence/route"
      );
      delegationMod = await import("@/lib/server/gm-copilot/session-delegation");
      upsertCharacter = (await import("@/lib/server/characters")).upsertCharacter;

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

      const gm = await createAccount("Mestre IR", GM_EMAIL);
      gmUserId = gm.userId;
      gmCookie = gm.cookie;

      const p1 = await createAccount("Jogador Um", P1_EMAIL);
      p1UserId = p1.userId;
      p1Cookie = p1.cookie;

      const p2 = await createAccount("Jogador Dois", P2_EMAIL);
      p2UserId = p2.userId;
      p2Cookie = p2.cookie;
    });

    it("Arena Online PvP: cliques simultâneos (CAS), rejeição de payload adulterado, ACL cruzada, privacidade PvP e timeout 10s idempotente", async () => {
      const hero1 = {
        ...generateCharacter({ classId: "fighter", level: 5, seed: 501, name: "Alden Azul" }),
        id: randomUUID(),
        ownerId: p1UserId,
      };
      const hero2 = {
        ...generateCharacter({ classId: "rogue", level: 5, seed: 502, name: "Vex Vermelho" }),
        id: randomUUID(),
        ownerId: p2UserId,
      };
      await upsertCharacter(p1UserId, hero1);
      await upsertCharacter(p2UserId, hero2);

      const lobbyId = randomUUID();
      await db.insert(schema.lobby).values({
        id: lobbyId,
        code: `IR${suffix.slice(0, 4).toUpperCase()}`,
        hostId: p1UserId,
        status: "running",
      });

      const nowMs = Date.now();
      const arenaId = randomUUID();
      const teams = { [p1UserId]: "azul" as const, [p2UserId]: "vermelho" as const };
      const started = startPvpCombatWithCompanions(
        [hero1, hero2],
        teams,
        7771,
        [],
        {
          enabled: true,
          defaultTimeoutMs: 10_000,
          nowMs,
        },
      );
      await arenaStore.createArena(
        {
          id: arenaId,
          lobbyId,
          mode: "pvp",
          stage: 1,
          seed: 7771,
          title: "Duelo PvP IR",
          builds: [hero1, hero2],
          combat: started.combat,
        },
        db,
      );

      // 1. GET inicial de P1: iniciativa pendente, bônus do oponente PvP mascarado enquanto pendente
      const get1 = await arenaGetRoute.GET(
        nextReq(`/api/arena/${arenaId}`, { cookie: p1Cookie }),
        { params: Promise.resolve({ id: arenaId }) },
      );
      expect(get1.status).toBe(200);
      const p1View = (await get1.json()) as { combat: CombatState; serverNowMs: number };
      expect(typeof p1View.serverNowMs).toBe("number");
      expect(p1View.combat.interactiveRolls?.phase).toBe("initiative");
      const p1InitReq = p1View.combat.interactiveRolls!.pending.find((r) => r.actorId === hero1.id)!;
      const p2InitReq = p1View.combat.interactiveRolls!.pending.find((r) => r.actorId === hero2.id)!;
      expect(p1InitReq).toBeDefined();
      expect(p2InitReq).toBeDefined();
      // Em PvP, bônus do oponente ainda pendente é mascarado
      expect(p1View.combat.interactiveRolls!.initiativeRolls?.[hero2.id]?.bonus).toBe(0);

      // 2. Payload adulterado tentando injetar valor de dado é rejeitado com 400
      const tamperedRes = await arenaActionRoute.POST(
        nextReq(`/api/arena/${arenaId}/action`, {
          method: "POST",
          cookie: p1Cookie,
          json: {
            type: "resolve-roll",
            actorId: hero1.id,
            rollRequestId: p1InitReq.id,
            natural: 20,
            dieValue: 20,
          },
        }),
        { params: Promise.resolve({ id: arenaId }) },
      );
      expect(tamperedRes.status).toBe(400);

      // 3. ACL cruzada: P2 não pode rolar a iniciativa de P1 (403)
      const crossRes = await arenaActionRoute.POST(
        nextReq(`/api/arena/${arenaId}/action`, {
          method: "POST",
          cookie: p2Cookie,
          json: {
            type: "resolve-roll",
            actorId: hero1.id,
            rollRequestId: p1InitReq.id,
          },
        }),
        { params: Promise.resolve({ id: arenaId }) },
      );
      expect(crossRes.status).toBe(403);

      // 4. Cliques simultâneos de P1 e P2 (CAS com retry) ambos retornam 200 e concluem a iniciativa
      const [r1, r2] = await Promise.all([
        arenaActionRoute.POST(
          nextReq(`/api/arena/${arenaId}/action`, {
            method: "POST",
            cookie: p1Cookie,
            json: {
              type: "resolve-roll",
              actorId: hero1.id,
              rollRequestId: p1InitReq.id,
            },
          }),
          { params: Promise.resolve({ id: arenaId }) },
        ),
        arenaActionRoute.POST(
          nextReq(`/api/arena/${arenaId}/action`, {
            method: "POST",
            cookie: p2Cookie,
            json: {
              type: "resolve-roll",
              actorId: hero2.id,
              rollRequestId: p2InitReq.id,
            },
          }),
          { params: Promise.resolve({ id: arenaId }) },
        ),
      ]);
      expect(r1.status).toBe(200);
      expect(r2.status).toBe(200);

      const loaded = await arenaStore.loadArena(arenaId);
      expect(loaded!.combat.interactiveRolls?.phase).toBe("combat");
      expect(loaded!.combat.interactiveRolls?.pending.length).toBe(0);
      expect(loaded!.combat.initiative.length).toBe(2);

      // 5. Timeout de 10s autoritativo no servidor em segunda arena PvP + idempotência pós-timeout
      const arena2Id = randomUUID();
      const started2 = startPvpCombatWithCompanions(
        [hero1, hero2],
        teams,
        7772,
        [],
        {
          enabled: true,
          defaultTimeoutMs: 10_000,
          nowMs: Date.now() - 12_000, // já expirado > 10s
        },
      );
      await arenaStore.createArena(
        {
          id: arena2Id,
          lobbyId,
          mode: "pvp",
          stage: 1,
          seed: 7772,
          title: "Duelo PvP Timeout",
          builds: [hero1, hero2],
          combat: started2.combat,
        },
        db,
      );
      const expiredInitId = started2.combat.interactiveRolls!.pending[0]!.id;
      const getExpired = await arenaGetRoute.GET(
        nextReq(`/api/arena/${arena2Id}`, { cookie: p1Cookie }),
        { params: Promise.resolve({ id: arena2Id }) },
      );
      expect(getExpired.status).toBe(200);
      const expiredBody = (await getExpired.json()) as { combat: CombatState };
      expect(expiredBody.combat.interactiveRolls?.phase).toBe("combat");
      const timedOutEntry = expiredBody.combat.interactiveRolls?.recentResolved.find(
        (r) => r.id === expiredInitId,
      );
      expect(timedOutEntry?.resolutionSource).toBe("timeout");
      expect(timedOutEntry?.result?.fallbackLabelPt).toBe("Rolado automaticamente após 10s");
      // Blocker (1): resposta HTTP sanitiza seed/rngState; RNG real vive apenas no servidor/DB
      expect(expiredBody.combat.seed).toBe(0);
      expect(expiredBody.combat.rngState).toBe(0);
      const beforeLate = await arenaStore.loadArena(arena2Id);
      const rngAfterTimeout = beforeLate!.combat.rngState;
      expect(rngAfterTimeout).not.toBe(0);

      // Clique tardio após timeout é idempotente e não consome RNG nem duplica efeito
      const lateClick = await arenaActionRoute.POST(
        nextReq(`/api/arena/${arena2Id}/action`, {
          method: "POST",
          cookie: p1Cookie,
          json: {
            type: "resolve-roll",
            actorId: hero1.id,
            rollRequestId: expiredInitId,
          },
        }),
        { params: Promise.resolve({ id: arena2Id }) },
      );
      expect(lateClick.status).toBe(200);
      const afterLate = await arenaStore.loadArena(arena2Id);
      expect(afterLate!.combat.rngState).toBe(rngAfterTimeout);
    });

    it("História Coop com 2 jogadores + Dino: cada dono rola seus personagens, ACL bloqueia Dino alheio e lote resolve sem conflito", async () => {
      const druid = {
        ...generateCharacter({ classId: "druid", level: 6, seed: 601, name: "Summit Coop" }),
        id: randomUUID(),
        ownerId: p1UserId,
      };
      await upsertCharacter(p1UserId, druid);
      await companionStore.createCompanionForOwner({
        actor: { userId: p1UserId, role: "player" },
        ownerContext: "character",
        ownerEntityId: druid.id,
        ownerUserId: p1UserId,
        ownerBuild: druid,
        name: "Dino Coop",
        speciesId: "fleshraker",
      });

      // P1 cria campanha coop
      const createRes = await coopRootRoute.POST(
        nextReq("/api/coop", {
          method: "POST",
          cookie: p1Cookie,
          json: {
            key: randomUUID(),
            title: "Coop IR Dino",
            alias: "SummitPlayer",
            characterId: druid.id,
            settings: {
              version: 1,
              difficulty: "adventurer",
              startingLevel: 6,
            },
          },
        }),
      );
      expect(createRes.status).toBe(200);
      const created = (await createRes.json()) as { id: string };
      const coopId = created.id;

      // P2 pede entrada, P1 aprova e P2 aceita
      const joinReq = await coopIdRoute.POST(
        nextReq(`/api/coop/${coopId}`, {
          method: "POST",
          cookie: p2Cookie,
          json: { type: "request", alias: "AliadoDois" },
        }),
        { params: Promise.resolve({ id: coopId }) },
      );
      expect(joinReq.status).toBe(200);
      const { requestId } = (await joinReq.json()) as { requestId: string };

      const readState = async (cookie: string) => {
        const res = await coopIdRoute.GET(
          nextReq(`/api/coop/${coopId}`, { cookie }),
          { params: Promise.resolve({ id: coopId }) },
        );
        expect(res.status).toBe(200);
        return (await res.json()) as {
          revision: number;
          session: { id: string } | null;
          progress: { activeCombat: CombatState | null; phase: string };
          serverNowMs: number;
        };
      };

      const postCoop = async (cookie: string, command: Record<string, unknown>) => {
        const st = await readState(cookie);
        return coopIdRoute.POST(
          nextReq(`/api/coop/${coopId}`, {
            method: "POST",
            cookie,
            json: {
              command,
              key: randomUUID(),
              sessionId: st.session?.id ?? null,
              expectedRevision: st.revision,
            },
          }),
          { params: Promise.resolve({ id: coopId }) },
        );
      };

      // Aprovar convite e aceitar
      expect((await postCoop(p1Cookie, { type: "invite", userId: p2UserId, requestId })).status).toBe(200);
      const listP2 = await coopRootRoute.GET(nextReq("/api/coop", { cookie: p2Cookie }));
      const entriesP2 = (await listP2.json()) as Array<{ id: string; inviteId?: string; revision: number }>;
      const inviteEntry = entriesP2.find((e) => e.id === coopId)!;
      expect(inviteEntry.inviteId).toBeTruthy();

      const acceptRes = await coopIdRoute.POST(
        nextReq(`/api/coop/${coopId}`, {
          method: "POST",
          cookie: p2Cookie,
          json: {
            command: { type: "accept", inviteId: inviteEntry.inviteId, classId: "fighter" },
            key: randomUUID(),
            sessionId: null,
            expectedRevision: inviteEntry.revision,
          },
        }),
        { params: Promise.resolve({ id: coopId }) },
      );
      expect(acceptRes.status).toBe(200);

      // Abrir sessão, entrar com P2, confirmar formação e avançar até iniciar combate
      expect((await postCoop(p1Cookie, { type: "open" })).status).toBe(200);
      const stAfterOpen = await readState(p1Cookie);
      const joinP2 = await coopIdRoute.POST(
        nextReq(`/api/coop/${coopId}`, {
          method: "POST",
          cookie: p2Cookie,
          json: {
            command: { type: "join" },
            key: randomUUID(),
            sessionId: stAfterOpen.session!.id,
            expectedRevision: stAfterOpen.revision,
          },
        }),
        { params: Promise.resolve({ id: coopId }) },
      );
      expect(joinP2.status).toBe(200);
      expect((await postCoop(p1Cookie, { type: "roster", userIds: [p1UserId, p2UserId] })).status).toBe(200);

      // Avança prólogo -> introdução -> inicia combate
      for (let i = 0; i < 4; i += 1) {
        const st = await readState(p1Cookie);
        if (st.progress.phase === "chapter_intro") break;
        await postCoop(p1Cookie, { type: "advance" });
      }
      expect((await postCoop(p1Cookie, { type: "start" })).status).toBe(200);

      const combatSt = await readState(p1Cookie);
      const combat = combatSt.progress.activeCombat!;
      expect(combat.interactiveRolls?.phase).toBe("initiative");
      const pending = combat.interactiveRolls!.pending;
      const p1Rolls = pending.filter((r) => r.authorizedOwnerUserId === p1UserId);
      const p2Rolls = pending.filter((r) => r.authorizedOwnerUserId === p2UserId);
      const dinoRoll = p1Rolls.find((r) => r.isCompanion);
      expect(p1Rolls.length).toBe(2); // Summit + Dino!
      expect(dinoRoll).toBeDefined();
      expect(p2Rolls.length).toBe(1);

      // P2 tenta rolar iniciativa do Dino de P1 -> bloqueado fail-closed (404 em coopApi)!
      const hijackDino = await postCoop(p2Cookie, {
        type: "act",
        action: {
          type: "resolve-roll",
          actorId: dinoRoll!.actorId,
          rollRequestId: dinoRoll!.id,
        },
      });
      expect(hijackDino.status).toBe(404);
      // Garante que Dino continua pendente após tentativa ilegal
      const afterHijack = await readState(p1Cookie);
      expect(
        afterHijack.progress.activeCombat!.interactiveRolls!.pending.some(
          (r) => r.id === dinoRoll!.id,
        ),
      ).toBe(true);

      // P1 rola Summit + Dino em lote ("Rolar todos os meus")
      const batchP1 = await postCoop(p1Cookie, {
        type: "act",
        action: {
          type: "resolve-rolls-batch",
          actorId: p1Rolls[0]!.actorId,
          rollRequestIds: p1Rolls.map((r) => r.id),
        },
      });
      expect(batchP1.status).toBe(200);

      // P2 rola seu herói -> combate inicia
      const rollP2 = await postCoop(p2Cookie, {
        type: "act",
        action: {
          type: "resolve-roll",
          actorId: p2Rolls[0]!.actorId,
          rollRequestId: p2Rolls[0]!.id,
        },
      });
      expect(rollP2.status).toBe(200);

      const afterInit = await readState(p1Cookie);
      expect(afterInit.progress.activeCombat?.interactiveRolls?.phase).toBe("combat");
      expect(afterInit.progress.activeCombat?.initiative.length).toBeGreaterThanOrEqual(3);
    });

    it("Mesa GM: ACL impede Mestre de forçar jogador presente, controles de timer, CD secreta/Fog, armadilha interativa de cena e MCP resolve_pending_roll", async () => {
      const camp = await gmStore.createGmCampaign(gmUserId, {
        title: "Mesa GM Rolagens Interativas QA",
        description: "Fixture sintética",
        alias: "Mestre",
        settings: {
          version: 1,
          showEnemyHpToPlayers: false,
          allowPlayerFreeRoll: true,
          defaultAiDifficulty: "adventurer",
          hideSaveDcFromPlayers: true,
        },
      });
      const inv = await gmStore.createGmInvite(gmUserId, camp.id, {
        expiresInHours: 24,
        maxUses: 5,
      });
      const acc1 = await gmStore.acceptGmInvite(p1UserId, "P1", inv.token, {
        alias: "P1",
        quickClassId: "fighter",
        quickLevel: 5,
        quickName: "Aldric Mesa",
      });
      const hero1Id = acc1.heroId!;

      // Cria encontro com 1 NPC manual do Mestre e 1 monstro automático
      const draft: GmEncounterDraft = {
        schemaVersion: 1,
        title: "Embosca na Cripta",
        objective: "Testar iniciativa, controles do GM, segredos e MCP",
        publicDescription: "Câmara de pedra",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
        mapPresetId: "blank:grid:12x10",
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "npc-manual-1",
            label: "Capitão Esqueleto",
            source: { kind: "srd", templateId: "orc" },
            team: "monsters",
            position: { x: 6, y: 4 },
            control: "manual",
          },
          {
            unitId: "npc-auto-2",
            label: "Batedor Oculto",
            source: { kind: "srd", templateId: "goblin" },
            team: "monsters",
            position: { x: 8, y: 4 },
            control: "auto",
            hidden: true,
          },
        ],
      };
      const enc = await gmStore.saveGmEncounterDraft(gmUserId, camp.id, draft);
      const pub = await gmStore.publishGmEncounter(gmUserId, camp.id, enc.id);
      const sessSnap = await gmStore.openGmSession(gmUserId, camp.id, { title: "Sessão IR" });
      const sess = { id: sessSnap.sessionId };

      // Marca P1 como online via presença
      await presenceRoute.POST(
        req(`/api/mesa/${camp.id}/sessoes/${sess.id}/presence`, {
          method: "POST",
          cookie: p1Cookie,
          json: { state: "online", tabId: "tab-p1-online-1234" },
        }),
        { params: Promise.resolve({ campaignId: camp.id, sessionId: sess.id }) },
      );

      const getGm = async (): Promise<GmSessionSnapshot> => {
        const res = await snapshotRoute.GET(
          req(`/api/mesa/${camp.id}/sessoes/${sess.id}/snapshot`, { cookie: gmCookie }),
          { params: Promise.resolve({ campaignId: camp.id, sessionId: sess.id }) },
        );
        expect(res.status).toBe(200);
        return (await res.json()) as GmSessionSnapshot;
      };
      const getP1 = async (): Promise<PlayerSessionSnapshot> => {
        const res = await snapshotRoute.GET(
          req(`/api/mesa/${camp.id}/sessoes/${sess.id}/snapshot`, { cookie: p1Cookie }),
          { params: Promise.resolve({ campaignId: camp.id, sessionId: sess.id }) },
        );
        expect(res.status).toBe(200);
        return (await res.json()) as PlayerSessionSnapshot;
      };
      const sendCmd = async (cookie: string, rev: number, command: Record<string, unknown>) =>
        commandsRoute.POST(
          req(`/api/mesa/${camp.id}/sessoes/${sess.id}/commands`, {
            method: "POST",
            cookie,
            json: { expectedRevision: rev, idempotencyKey: `ir_${randomUUID().slice(0, 12)}`, command },
          }),
          { params: Promise.resolve({ campaignId: camp.id, sessionId: sess.id }) },
        );

      // 1. Armadilha de cena interativa antes do combate
      const [rawSessRow] = await db
        .select({ scene: schema.gmSession.scene })
        .from(schema.gmSession)
        .where(eq(schema.gmSession.id, sess.id));
      await db
        .update(schema.gmSession)
        .set({
          scene: {
            ...rawSessRow!.scene,
            sceneTraps: [
              {
                id: "trap-needle-1",
                name: "Agulha Envenenada",
                trigger: "Placa de pressão",
                hidden: false,
                triggered: false,
                detectionDc: 18,
                saveOrSkill: "Reflexos CD 16",
                damageOrEffect: "1d6 perfurante",
              },
            ],
          },
        })
        .where(eq(schema.gmSession.id, sess.id));

      let gmSnap = await getGm();
      const trigRes = await sendCmd(gmCookie, gmSnap.revision, {
        type: "gm_scene_trap_action",
        trapId: "trap-needle-1",
        action: "trigger",
        targetHeroId: hero1Id,
      });
      expect(trigRes.status).toBe(200);

      // P1 recebe pedido temporizado de armadilha; Mestre NÃO pode forçar jogador online (403)
      const p1Scene = await getP1();
      const trapReq = p1Scene.scene.pendingCheckRequests?.find((r) => r.sourceKind === "trap");
      expect(trapReq).toBeDefined();
      expect(typeof trapReq!.deadlineAtMs).toBe("number");

      gmSnap = await getGm();
      const gmForceTrap = await sendCmd(gmCookie, gmSnap.revision, {
        type: "player_fulfill_check",
        requestId: trapReq!.id,
        heroId: hero1Id,
      });
      expect(gmForceTrap.status).toBe(403);

      // P1 clica e resolve sua própria armadilha
      const p1Fulfill = await sendCmd(p1Cookie, p1Scene.revision, {
        type: "player_fulfill_check",
        requestId: trapReq!.id,
      });
      expect(p1Fulfill.status).toBe(200);

      // 2. Inicia combate na Mesa GM -> entra em fase de iniciativa
      gmSnap = await getGm();
      const startRes = await sendCmd(gmCookie, gmSnap.revision, {
        type: "start_encounter",
        revisionId: pub.revisionId,
      });
      expect(startRes.status).toBe(200);

      gmSnap = await getGm();
      const ir = gmSnap.encounter!.combat.interactiveRolls!;
      expect(ir.phase).toBe("initiative");
      const heroInitReq = ir.pending.find((r) => r.actorId === hero1Id)!;
      const npcInitReq = ir.pending.find((r) => r.actorId === "npc-manual-1")!;
      expect(heroInitReq).toBeDefined();
      expect(npcInitReq).toBeDefined();
      expect(npcInitReq.authorizedController).toBe("gm");

      // Mestre NÃO pode forçar rolagem de iniciativa do jogador presente sem lease (403)
      const gmForceInit = await sendCmd(gmCookie, gmSnap.revision, {
        type: "combat_action",
        action: {
          type: "resolve-roll",
          actorId: hero1Id,
          rollRequestId: heroInitReq.id,
        },
      });
      expect(gmForceInit.status).toBe(403);

      // Controles do Mestre: pausar, +10s, modo narrativo e voltar a 10s
      gmSnap = await getGm();
      expect(
        (await sendCmd(gmCookie, gmSnap.revision, { type: "gm_roll_control", action: "pause" })).status,
      ).toBe(200);
      gmSnap = await getGm();
      expect(gmSnap.encounter!.combat.interactiveRolls!.timerPaused).toBe(true);

      expect(
        (
          await sendCmd(gmCookie, gmSnap.revision, {
            type: "gm_roll_control",
            action: "set-mode",
            mode: "narrative-no-deadline",
          })
        ).status,
      ).toBe(200);
      gmSnap = await getGm();
      expect(gmSnap.encounter!.combat.interactiveRolls!.timerMode).toBe("narrative-no-deadline");

      expect(
        (
          await sendCmd(gmCookie, gmSnap.revision, {
            type: "gm_roll_control",
            action: "set-mode",
            mode: "timed-10s",
          })
        ).status,
      ).toBe(200);

      // 3. MCP resolve_pending_roll: delegação para npc-manual-1 autoriza rolar NPC, mas BLOQUEIA herói de jogador!
      const [sessRow] = await db
        .select({ activeRunId: schema.gmSession.activeRunId })
        .from(schema.gmSession)
        .where(eq(schema.gmSession.id, sess.id));
      const runId = sessRow!.activeRunId!;

      const oauthClientId = `mcp-client-${suffix}`;
      await db.insert(schema.oauthClient).values({
        id: randomUUID(),
        clientId: oauthClientId,
        name: "Copilot QA",
        redirectUris: ["http://localhost:3000/oauth/callback"],
      });
      await db.insert(schema.oauthConsent).values({
        id: randomUUID(),
        clientId: oauthClientId,
        userId: gmUserId,
        resources: [`${ORIGIN}/api/mcp`],
        scopes: ["campaign:read", "session:read", "session:combat:delegate"],
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await db.insert(schema.gmCopilotGrant).values({
        id: randomUUID(),
        userId: gmUserId,
        campaignId: camp.id,
        clientId: oauthClientId,
        clientName: "Copilot QA",
        resource: `${ORIGIN}/api/mcp`,
        scopes: ["campaign:read", "session:read", "session:combat:delegate"],
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      });

      await delegationMod.createOrUpdateDelegationAsGm({
        userId: gmUserId,
        email: GM_EMAIL,
        campaignId: camp.id,
        sessionId: sess.id,
        allowedClientId: oauthClientId,
        delegatedCombatantIds: ["npc-manual-1"],
        directive: {
          globalGoal: "Testar rolagem delegada via MCP",
          aooPolicy: "auto_engine",
          visibilityPolicy: "combatant_perception",
          maxActionsPerTurn: 6,
          combatantDirectives: {},
          stopConditions: {
            pauseIfAnyHeroDown: { enabled: false, pauseSessionOnTrigger: false },
            pauseOnLastEnemy: { enabled: false, pauseSessionOnTrigger: false },
            pauseIfCombatantHpPercentBelow: [],
            pauseAtRound: null,
          },
        },
      });

      const principal = {
        userId: gmUserId,
        clientId: oauthClientId,
        tokenScopes: new Set(["campaign:read", "session:read", "session:combat:delegate"]),
        resource: `${ORIGIN}/api/mcp`,
        correlationId: randomUUID(),
        origin: ORIGIN,
      };

      gmSnap = await getGm();
      // MCP tenta rolar o herói do jogador -> REJEITADO!
      await expect(
        delegationMod.resolvePendingRollForMcp(principal, {
          campaignId: camp.id,
          sessionId: sess.id,
          encounterRunId: runId,
          rollRequestId: heroInitReq.id,
          expectedRevision: gmSnap.revision,
          idempotencyKey: `mcp-hijack-${suffix}`,
        }),
      ).rejects.toMatchObject({ code: "PLAYER_HERO_DELEGATION_FORBIDDEN" });

      // MCP rola iniciativa do NPC delegado -> SUCESSO + replay idempotente
      const mcpKey = `mcp-npc-init-${suffix}`;
      const mcpRes1 = await delegationMod.resolvePendingRollForMcp(principal, {
        campaignId: camp.id,
        sessionId: sess.id,
        encounterRunId: runId,
        rollRequestId: npcInitReq.id,
        expectedRevision: gmSnap.revision,
        idempotencyKey: mcpKey,
      });
      expect(mcpRes1.replay).toBe(false);
      expect(mcpRes1.payload.ok).toBe(true);
      expect(mcpRes1.payload.executedByEngine).toBe(true);

      const mcpRes2 = await delegationMod.resolvePendingRollForMcp(principal, {
        campaignId: camp.id,
        sessionId: sess.id,
        encounterRunId: runId,
        rollRequestId: npcInitReq.id,
        expectedRevision: gmSnap.revision,
        idempotencyKey: mcpKey,
      });
      expect(mcpRes2.replay).toBe(true);

      // Jogador P1 rola sua iniciativa -> combate inicia
      const p1Snap = await getP1();
      expect(
        (
          await sendCmd(p1Cookie, p1Snap.revision, {
            type: "combat_action",
            action: {
              type: "resolve-roll",
              actorId: hero1Id,
              rollRequestId: heroInitReq.id,
            },
          })
        ).status,
      ).toBe(200);

      // 4. Privacidade de CD secreta e origem oculta (Fog) na projeção do jogador
      const [runRow] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.id, runId));
      const runData = structuredClone(runRow!.data);
      const heroUnit = runData.combat.combatants.find((c) => c.id === hero1Id)!;
      enqueuePendingRoll(runData.combat.interactiveRolls!, {
        kind: "save",
        actor: heroUnit,
        dieSides: 20,
        bonus: heroUnit.saves.will,
        modifiers: [{ label: "Vontade", value: heroUnit.saves.will }],
        dc: 19,
        dcVisibility: "gm-only",
        saveType: "will",
        sourceActorId: "npc-auto-2",
        sourceActorName: "Batedor Oculto",
        sourceHiddenFromPlayers: true,
        title: "Vontade — Presença de Batedor Oculto",
        narrative: "Batedor Oculto lança sussurro arcano nas sombras.",
        continuation: {
          kind: "slippery-mind-save",
          actorId: hero1Id,
          sourceActorId: "npc-auto-2",
          effectId: "eff-1",
          effectLabel: "Sussurro",
          dc: 19,
          rulesVersion: "checks-v3",
        },
      });
      await db
        .update(schema.gmEncounterRun)
        .set({ data: runData, updatedAt: new Date() })
        .where(eq(schema.gmEncounterRun.id, runId));

      const p1SecretView = await getP1();
      const gmSecretView = await getGm();
      const p1Save = p1SecretView.encounter!.combat.interactiveRolls!.pending[0]!;
      const gmSave = gmSecretView.encounter!.combat.interactiveRolls!.pending[0]!;

      // GM vê CD real e nome real; Jogador NÃO vê CD secreta nem identidade da origem oculta
      expect(gmSave.dc).toBe(19);
      expect(p1Save.dc).toBeUndefined();
      expect(p1Save.sourceActorName).toBe("Origem oculta");
      expect(p1Save.narrative).not.toContain("Batedor Oculto");
    });

    it("Blockers (1) & (4): Arena Online PvE/PvP sanitiza seed/rngState/continuation/result e impõe availableAtMs, expectedRollVersion e clique pós-deadline antes de GET", async () => {
      const hero1 = {
        ...generateCharacter({ classId: "fighter", level: 5, seed: 811, name: "Kael PvE" }),
        id: randomUUID(),
        ownerId: p1UserId,
      };
      await upsertCharacter(p1UserId, hero1);

      const lobbyId = randomUUID();
      await db.insert(schema.lobby).values({
        id: lobbyId,
        code: `B1${suffix.slice(0, 4).toUpperCase()}`,
        hostId: p1UserId,
        status: "running",
      });

      const heroUnit = combatantFromBuild(hero1, { x: 2, y: 2 });
      const goblin = makeCombatant({
        id: "gob-b1",
        name: "Goblin B1",
        team: "monsters",
        kind: "monster",
        position: { x: 6, y: 2 },
        abilities: { str: 11, dex: 13, con: 12, int: 10, wis: 9, cha: 6 },
        hp: 10,
        bab: 1,
        speed: 30,
        attacks: [],
      });

      const nowMs = Date.now();
      const combat = startCombat({
        seed: 8881,
        party: [heroUnit],
        monsters: [goblin],
        map: { width: 10, height: 10, walls: [] },
        interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs },
      });
      // Força janela futura em availableAtMs + enfileira save com primaryDamage secreto na continuation
      const initReq = combat.interactiveRolls!.pending.find((r) => r.actorId === heroUnit.id)!;
      initReq.availableAtMs = nowMs + 30_000;
      initReq.deadlineAtMs = nowMs + 40_000;
      enqueuePendingRoll(combat.interactiveRolls!, {
        kind: "save",
        actor: heroUnit,
        dieSides: 20,
        bonus: heroUnit.saves.ref,
        modifiers: [{ label: "Reflexos", value: heroUnit.saves.ref }],
        dc: 15,
        saveType: "ref",
        sourceActorId: goblin.id,
        sourceActorName: goblin.name,
        title: "Reflexos — Bomba",
        narrative: "Role Reflexos!",
        nowMs,
        continuation: {
          kind: "spell-area-save",
          casterId: goblin.id,
          targetId: heroUnit.id,
          spellId: "fireball",
          spellName: "Bola de Fogo",
          spellLevel: 3,
          school: "evocation",
          saveType: "ref",
          dc: 15,
          onSave: "half",
          evasionEligible: true,
          primaryDamage: 31,
          secondaryDamage: 0,
          damageType: "fire",
          rolledDice: [{ sides: 6, value: 5 }],
          sourceLabelPt: "Bola de Fogo",
          cl: 5,
          rulesVersion: "checks-v3",
        },
      });

      const arenaId = randomUUID();
      await arenaStore.createArena(
        {
          id: arenaId,
          lobbyId,
          mode: "multiplayer",
          stage: 1,
          seed: 8881,
          title: "Arena PvE Blocker 1/4",
          builds: [hero1],
          combat,
        },
        db,
      );

      // Blocker (1): GET PvE sanitiza seed/rngState/actionLog e strip da continuation
      const getRes = await arenaGetRoute.GET(
        nextReq(`/api/arena/${arenaId}`, { cookie: p1Cookie }),
        { params: Promise.resolve({ id: arenaId }) },
      );
      expect(getRes.status).toBe(200);
      const pveView = (await getRes.json()) as { combat: CombatState };
      expect(pveView.combat.seed).toBe(0);
      expect(pveView.combat.rngState).toBe(0);
      expect(pveView.combat.actionLog).toEqual([]);
      const projectedSave = pveView.combat.interactiveRolls!.pending.find((r) => r.kind === "save")!;
      expect(projectedSave.continuation).toEqual({ kind: "spell-area-save" });
      expect((projectedSave.continuation as Record<string, unknown>).primaryDamage).toBeUndefined();

      const beforeDb = (await arenaStore.loadArena(arenaId))!;
      const rngInitial = beforeDb.combat.rngState;
      expect(rngInitial).not.toBe(0);

      // Blocker (4): clique ANTES de availableAtMs falha com 409 sem consumir RNG
      const earlyClick = await arenaActionRoute.POST(
        nextReq(`/api/arena/${arenaId}/action`, {
          method: "POST",
          cookie: p1Cookie,
          json: {
            type: "resolve-roll",
            actorId: heroUnit.id,
            rollRequestId: initReq.id,
          },
        }),
        { params: Promise.resolve({ id: arenaId }) },
      );
      expect(earlyClick.status).toBe(409);
      expect((await arenaStore.loadArena(arenaId))!.combat.rngState).toBe(rngInitial);

      // Blocker (2): expectedRollVersion desatualizada falha com 409
      const staleVerClick = await arenaActionRoute.POST(
        nextReq(`/api/arena/${arenaId}/action`, {
          method: "POST",
          cookie: p1Cookie,
          json: {
            type: "resolve-roll",
            actorId: heroUnit.id,
            rollRequestId: initReq.id,
            expectedRollVersion: 99,
          },
        }),
        { params: Promise.resolve({ id: arenaId }) },
      );
      expect(staleVerClick.status).toBe(409);
      expect((await arenaStore.loadArena(arenaId))!.combat.rngState).toBe(rngInitial);

      // Blocker (4): move prazo para o passado no DB e envia POST ANTES de qualquer GET -> resolve explicitamente como timeout
      const expiredArena = (await arenaStore.loadArena(arenaId))!;
      const reqInDb = expiredArena.combat.interactiveRolls!.pending.find((r) => r.id === initReq.id)!;
      reqInDb.availableAtMs = Date.now() - 20_000;
      reqInDb.deadlineAtMs = Date.now() - 5_000;
      await arenaStore.saveArena(expiredArena);

      const postAfterDeadline = await arenaActionRoute.POST(
        nextReq(`/api/arena/${arenaId}/action`, {
          method: "POST",
          cookie: p1Cookie,
          json: {
            type: "resolve-roll",
            actorId: heroUnit.id,
            rollRequestId: initReq.id,
          },
        }),
        { params: Promise.resolve({ id: arenaId }) },
      );
      expect(postAfterDeadline.status).toBe(200);
      const afterDeadlineView = (await postAfterDeadline.json()) as { combat: CombatState };
      const resolvedInit = afterDeadlineView.combat.interactiveRolls!.recentResolved.find(
        (r) => r.id === initReq.id,
      )!;
      expect(resolvedInit.status).toBe("expired");
      expect(resolvedInit.resolutionSource).toBe("timeout");
      expect(resolvedInit.result?.fallbackLabelPt).toBe("Rolado automaticamente após 10s");

      const rngAfterPost = (await arenaStore.loadArena(arenaId))!.combat.rngState;
      expect(rngAfterPost).not.toBe(rngInitial);

      // GET subsequente e clique duplicado são 100% idempotentes (zero RNG adicional)
      const getAfter = await arenaGetRoute.GET(
        nextReq(`/api/arena/${arenaId}`, { cookie: p1Cookie }),
        { params: Promise.resolve({ id: arenaId }) },
      );
      expect(getAfter.status).toBe(200);
      expect((await arenaStore.loadArena(arenaId))!.combat.rngState).toBe(rngAfterPost);
    });

    it("Blocker (2): Mesa GM autorização dinâmica — lease gm_manual bloqueia dono (409), controller congelado sem lease bloqueia GM (403), lease expirada bloqueia GM e expectedRollVersion retorna 409", async () => {
      const camp = await gmStore.createGmCampaign(gmUserId, {
        title: "Mesa GM Blocker 2 Auth",
        description: "Auth dinâmico de rolagens",
        alias: "Mestre",
        settings: {
          version: 1,
          showEnemyHpToPlayers: false,
          allowPlayerFreeRoll: true,
          defaultAiDifficulty: "adventurer",
        },
      });
      const inv = await gmStore.createGmInvite(gmUserId, camp.id, {
        expiresInHours: 24,
        maxUses: 5,
      });
      const acc1 = await gmStore.acceptGmInvite(p1UserId, "P1", inv.token, {
        alias: "P1",
        quickClassId: "fighter",
        quickLevel: 5,
        quickName: "Torin Dinâmico",
      });
      const hero1Id = acc1.heroId!;

      const draft: GmEncounterDraft = {
        schemaVersion: 1,
        title: "Teste Lease & Controller",
        objective: "Validar Blocker 2",
        publicDescription: "Arena de treino",
        mapRef: { kind: "blank", mode: "grid", width: 10, height: 10 },
        mapPresetId: "blank:grid:10x10",
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "npc-b2-1",
            label: "Guarda Manual",
            source: { kind: "srd", templateId: "orc" },
            team: "monsters",
            position: { x: 6, y: 4 },
            control: "manual",
          },
        ],
      };
      const enc = await gmStore.saveGmEncounterDraft(gmUserId, camp.id, draft);
      const pub = await gmStore.publishGmEncounter(gmUserId, camp.id, enc.id);
      const sessSnap = await gmStore.openGmSession(gmUserId, camp.id, { title: "Sessão B2" });
      const sessId = sessSnap.sessionId;

      const getGm = async (): Promise<GmSessionSnapshot> => {
        const res = await snapshotRoute.GET(
          req(`/api/mesa/${camp.id}/sessoes/${sessId}/snapshot`, { cookie: gmCookie }),
          { params: Promise.resolve({ campaignId: camp.id, sessionId: sessId }) },
        );
        expect(res.status).toBe(200);
        return (await res.json()) as GmSessionSnapshot;
      };
      const sendCmd = async (cookie: string, rev: number, command: Record<string, unknown>) =>
        commandsRoute.POST(
          req(`/api/mesa/${camp.id}/sessoes/${sessId}/commands`, {
            method: "POST",
            cookie,
            json: { expectedRevision: rev, idempotencyKey: `b2_${randomUUID().slice(0, 12)}`, command },
          }),
          { params: Promise.resolve({ campaignId: camp.id, sessionId: sessId }) },
        );

      let gmSnap = await getGm();
      expect(
        (await sendCmd(gmCookie, gmSnap.revision, { type: "start_encounter", revisionId: pub.revisionId })).status,
      ).toBe(200);

      const [sessRow] = await db
        .select({ activeRunId: schema.gmSession.activeRunId })
        .from(schema.gmSession)
        .where(eq(schema.gmSession.id, sessId));
      const runId = sessRow!.activeRunId!;

      gmSnap = await getGm();
      const heroInitReq = gmSnap.encounter!.combat.interactiveRolls!.pending.find(
        (r) => r.actorId === hero1Id,
      )!;
      const npcInitReq = gmSnap.encounter!.combat.interactiveRolls!.pending.find(
        (r) => r.actorId === "npc-b2-1",
      )!;

      // Insere lease ativa gm_manual para o herói de P1
      const leaseId = randomUUID();
      await db.insert(schema.gmPcControlLease).values({
        id: leaseId,
        campaignId: camp.id,
        sessionId: sessId,
        encounterRunId: runId,
        gmHeroId: hero1Id,
        combatantId: hero1Id,
        ownerUserId: p1UserId,
        grantedByGmUserId: gmUserId,
        controller: "gm_manual",
        reason: "Jogador ausente temporariamente",
        policyVersion: 1,
        scopeKind: "until_return",
        allowedActionKinds: ["movement", "basic_attack", "defense"],
        allowedResourceKinds: [],
        startRound: 1,
        startTurnIndex: 0,
        status: "active",
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });

      // 1. Dono (P1) tenta rolar enquanto lease gm_manual está ativa -> 409!
      gmSnap = await getGm();
      const ownerWhileLeased = await sendCmd(p1Cookie, gmSnap.revision, {
        type: "combat_action",
        action: { type: "resolve-roll", actorId: hero1Id, rollRequestId: heroInitReq.id },
      });
      expect(ownerWhileLeased.status).toBe(409);

      // 2. GM envia expectedRollVersion desatualizada -> 409!
      const gmStaleVer = await sendCmd(gmCookie, gmSnap.revision, {
        type: "combat_action",
        action: {
          type: "resolve-roll",
          actorId: hero1Id,
          rollRequestId: heroInitReq.id,
          expectedRollVersion: 99,
        },
      });
      expect(gmStaleVer.status).toBe(409);

      // 3. GM resolve com lease gm_manual ativa -> 200!
      const gmWithLease = await sendCmd(gmCookie, gmSnap.revision, {
        type: "combat_action",
        action: {
          type: "resolve-roll",
          actorId: hero1Id,
          rollRequestId: heroInitReq.id,
          expectedRollVersion: heroInitReq.version,
        },
      });
      expect(gmWithLease.status).toBe(200);

      // 4. Troca NPC para "auto" -> GM NÃO pode mais resolver pedido congelado do NPC (403)
      gmSnap = await getGm();
      expect(
        (
          await sendCmd(gmCookie, gmSnap.revision, {
            type: "set_unit_control",
            combatantId: "npc-b2-1",
            control: "auto",
          })
        ).status,
      ).toBe(200);
      gmSnap = await getGm();
      const gmNpcAuto = await sendCmd(gmCookie, gmSnap.revision, {
        type: "combat_action",
        action: { type: "resolve-roll", actorId: "npc-b2-1", rollRequestId: npcInitReq.id },
      });
      expect(gmNpcAuto.status).toBe(403);

      // Volta NPC para manual e resolve para entrar em combate
      expect(
        (
          await sendCmd(gmCookie, gmSnap.revision, {
            type: "set_unit_control",
            combatantId: "npc-b2-1",
            control: "manual",
          })
        ).status,
      ).toBe(200);
      gmSnap = await getGm();
      expect(
        (
          await sendCmd(gmCookie, gmSnap.revision, {
            type: "combat_action",
            action: { type: "resolve-roll", actorId: "npc-b2-1", rollRequestId: npcInitReq.id },
          })
        ).status,
      ).toBe(200);

      // 5. Enfileira save no PC com controller CONGELADO "gm" e expira TTL da lease -> GM rejeitado (403) e P1 liberado (200)
      await db
        .update(schema.gmPcControlLease)
        .set({ expiresAt: new Date(Date.now() - 5_000), updatedAt: new Date() })
        .where(eq(schema.gmPcControlLease.id, leaseId));

      const [runRow] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.id, runId));
      const runData = structuredClone(runRow!.data);
      const heroUnit = runData.combat.combatants.find((c) => c.id === hero1Id)!;
      const frozenReq = enqueuePendingRoll(runData.combat.interactiveRolls!, {
        kind: "save",
        actor: heroUnit,
        authorizedController: "gm", // congelado como "gm" propositalmente!
        dieSides: 20,
        bonus: heroUnit.saves.will,
        modifiers: [{ label: "Vontade", value: heroUnit.saves.will }],
        dc: 14,
        saveType: "will",
        title: "Vontade — Teste Congelado",
        narrative: "Resista!",
        continuation: {
          kind: "slippery-mind-save",
          actorId: hero1Id,
          sourceActorId: "npc-b2-1",
          effectId: "eff-frozen-b2",
          effectLabel: "Encanto",
          dc: 14,
          rulesVersion: "checks-v3",
        },
      });
      await db
        .update(schema.gmEncounterRun)
        .set({ data: runData, updatedAt: new Date() })
        .where(eq(schema.gmEncounterRun.id, runId));

      gmSnap = await getGm();
      const gmFrozenAttempt = await sendCmd(gmCookie, gmSnap.revision, {
        type: "combat_action",
        action: { type: "resolve-roll", actorId: hero1Id, rollRequestId: frozenReq.id },
      });
      expect(gmFrozenAttempt.status).toBe(403);

      // Dono (P1) consegue resolver agora que a lease expirou
      const ownerAfterExpiry = await sendCmd(p1Cookie, gmSnap.revision, {
        type: "combat_action",
        action: { type: "resolve-roll", actorId: hero1Id, rollRequestId: frozenReq.id },
      });
      expect(ownerAfterExpiry.status).toBe(200);
    });

    it("Blocker (3): Mesa GM Fog of War com 2 jogadores — projectEventsForViewer redige eventos, IDs e nomes ocultos por viewer sem vazar rollRequestIds/resolvedRollIds", async () => {
      const camp = await gmStore.createGmCampaign(gmUserId, {
        title: "Mesa GM Blocker 3 Fog 2 Jogadores",
        description: "Visão individual em escuridão",
        alias: "Mestre",
        settings: {
          version: 1,
          showEnemyHpToPlayers: false,
          allowPlayerFreeRoll: true,
          defaultAiDifficulty: "adventurer",
        },
      });
      const inv = await gmStore.createGmInvite(gmUserId, camp.id, {
        expiresInHours: 24,
        maxUses: 5,
      });

      // P1: Anão (visão no escuro 60 pés) vs P2: Humano (sem visão no escuro)
      const dwarfBuild = {
        ...generateCharacter({ classId: "fighter", raceId: "dwarf", level: 4, seed: 911, name: "Durin Anao" }),
        id: randomUUID(),
        ownerId: p1UserId,
      };
      const humanBuild = {
        ...generateCharacter({ classId: "wizard", raceId: "human", level: 4, seed: 912, name: "Elara Humana" }),
        id: randomUUID(),
        ownerId: p2UserId,
      };
      await upsertCharacter(p1UserId, dwarfBuild);
      await upsertCharacter(p2UserId, humanBuild);

      const acc1 = await gmStore.acceptGmInvite(p1UserId, "P1", inv.token, {
        alias: "Anão",
        characterId: dwarfBuild.id,
      });
      const acc2 = await gmStore.acceptGmInvite(p2UserId, "P2", inv.token, {
        alias: "Humana",
        characterId: humanBuild.id,
      });
      const dwarfHeroId = acc1.heroId!;
      const humanHeroId = acc2.heroId!;

      const draft: GmEncounterDraft = {
        schemaVersion: 1,
        title: "Cripta Escura Individual",
        objective: "Testar Fog em events por viewer",
        publicDescription: "Escuridão total",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
        mapPresetId: "blank:grid:12x10",
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "shadow-assassin-fog-1",
            label: "Assassino Sombrio",
            source: { kind: "srd", templateId: "orc" },
            team: "monsters",
            position: { x: 4, y: 2 },
            control: "manual",
          },
          {
            unitId: "secret-stalker-fog-2",
            label: "Espreitador Secreto",
            source: { kind: "srd", templateId: "goblin" },
            team: "monsters",
            position: { x: 5, y: 2 },
            control: "manual",
            hidden: true,
          },
        ],
      };
      const enc = await gmStore.saveGmEncounterDraft(gmUserId, camp.id, draft);
      const pub = await gmStore.publishGmEncounter(gmUserId, camp.id, enc.id);
      const sessSnap = await gmStore.openGmSession(gmUserId, camp.id, { title: "Sessão Fog B3" });
      const sessId = sessSnap.sessionId;

      const getSnap = async (cookie: string) => {
        const res = await snapshotRoute.GET(
          req(`/api/mesa/${camp.id}/sessoes/${sessId}/snapshot`, { cookie }),
          { params: Promise.resolve({ campaignId: camp.id, sessionId: sessId }) },
        );
        expect(res.status).toBe(200);
        return (await res.json()) as GmSessionSnapshot | PlayerSessionSnapshot;
      };
      const sendCmd = async (cookie: string, rev: number, command: Record<string, unknown>) =>
        commandsRoute.POST(
          req(`/api/mesa/${camp.id}/sessoes/${sessId}/commands`, {
            method: "POST",
            cookie,
            json: { expectedRevision: rev, idempotencyKey: `b3_${randomUUID().slice(0, 12)}`, command },
          }),
          { params: Promise.resolve({ campaignId: camp.id, sessionId: sessId }) },
        );

      const gmInitial = (await getSnap(gmCookie)) as GmSessionSnapshot;
      expect(
        (await sendCmd(gmCookie, gmInitial.revision, { type: "start_encounter", revisionId: pub.revisionId })).status,
      ).toBe(200);

      // Configura visão INDIVIDUAL em ESCURIDÃO TOTAL, posicionando Anão perto do Assassino e Humana longe na escuridão
      const [sessRow] = await db
        .select({ activeRunId: schema.gmSession.activeRunId })
        .from(schema.gmSession)
        .where(eq(schema.gmSession.id, sessId));
      const runId = sessRow!.activeRunId!;
      const [runRow] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.id, runId));
      const runData = structuredClone(runRow!.data);
      const dwarfUnit = runData.combat.combatants.find((c) => c.id === dwarfHeroId)!;
      const humanUnit = runData.combat.combatants.find((c) => c.id === humanHeroId)!;
      dwarfUnit.position = { x: 2, y: 2 };
      humanUnit.position = { x: 10, y: 8 };
      runData.vision = {
        schemaVersion: 1,
        enabled: true,
        mode: "individual",
        ambientLight: "darkness",
        lightSources: [],
        exploredByKey: {},
        gmOverride: { forcedVisible: [], forcedHidden: [] },
        enforceConcealment: true,
      };
      await db
        .update(schema.gmEncounterRun)
        .set({ data: runData, updatedAt: new Date() })
        .where(eq(schema.gmEncounterRun.id, runId));

      // GM rola iniciativa do "Assassino Sombrio" (gera evento público de combate)
      const gmBefore = (await getSnap(gmCookie)) as GmSessionSnapshot;
      const assassinInit = gmBefore.encounter!.combat.interactiveRolls!.pending.find(
        (r) => r.actorId === "shadow-assassin-fog-1",
      )!;
      expect(assassinInit).toBeDefined();
      expect(
        (
          await sendCmd(gmCookie, gmBefore.revision, {
            type: "combat_action",
            action: {
              type: "resolve-roll",
              actorId: "shadow-assassin-fog-1",
              rollRequestId: assassinInit.id,
            },
          })
        ).status,
      ).toBe(200);

      // Inspeciona snapshots de GM, P1 (Anão com visão no escuro) e P2 (Humana na escuridão)
      const gmView = (await getSnap(gmCookie)) as GmSessionSnapshot;
      const p1View = (await getSnap(p1Cookie)) as PlayerSessionSnapshot;
      const p2View = (await getSnap(p2Cookie)) as PlayerSessionSnapshot;

      // GM vê Assassino Sombrio no combate e nos eventos
      expect(gmView.encounter!.combat.combatants.some((c) => c.id === "shadow-assassin-fog-1")).toBe(true);
      expect(gmView.events.some((e) => e.summary.includes("Assassino Sombrio"))).toBe(true);

      // P1 (Anão) enxerga Assassino Sombrio, mas NÃO vê Espreitador Secreto nem rollRequestIds/resolvedRollIds
      expect(p1View.encounter!.combat.combatants.some((c) => c.id === "shadow-assassin-fog-1")).toBe(true);
      expect(p1View.events.some((e) => e.summary.includes("Assassino Sombrio"))).toBe(true);
      const p1EventsJson = JSON.stringify(p1View.events);
      expect(p1EventsJson).not.toContain("rollRequestIds");
      expect(p1EventsJson).not.toContain("resolvedRollIds");
      expect(p1EventsJson).not.toContain("Espreitador Secreto");
      expect(p1EventsJson).not.toContain("secret-stalker-fog-2");

      // P2 (Humana no escuro) NÃO enxerga Assassino Sombrio em encounter NEM em events (zero vazamento!)
      expect(p2View.encounter!.combat.combatants.some((c) => c.id === "shadow-assassin-fog-1")).toBe(false);
      const p2EncounterJson = JSON.stringify(p2View.encounter);
      const p2EventsJson = JSON.stringify(p2View.events);
      expect(p2EncounterJson).not.toContain("Assassino Sombrio");
      expect(p2EncounterJson).not.toContain("shadow-assassin-fog-1");
      expect(p2EventsJson).not.toContain("Assassino Sombrio");
      expect(p2EventsJson).not.toContain("shadow-assassin-fog-1");
      expect(p2EventsJson).not.toContain("rollRequestIds");
      expect(p2EventsJson).not.toContain("resolvedRollIds");
      expect(p2EventsJson).not.toContain("Espreitador Secreto");
    });

    it("Blocker (5) & (1): Coop sanitiza sem visão (enabled=false) e expireCoopCampaignRollsIfDue liquida vitória/recompensa/ledger exatamente uma vez quando último monstro morre por timeout", async () => {
      const createRes = await coopRootRoute.POST(
        nextReq("/api/coop", {
          method: "POST",
          cookie: p1Cookie,
          json: {
            key: randomUUID(),
            title: "Coop Blocker 5 Settlement",
            alias: "LiderB5",
            classId: "fighter",
            settings: { version: 1, difficulty: "adventurer", startingLevel: 3 },
          },
        }),
      );
      expect(createRes.status).toBe(200);
      const { id: coopId } = (await createRes.json()) as { id: string };

      const readState = async (cookie: string) => {
        const res = await coopIdRoute.GET(
          nextReq(`/api/coop/${coopId}`, { cookie }),
          { params: Promise.resolve({ id: coopId }) },
        );
        expect(res.status).toBe(200);
        return (await res.json()) as {
          revision: number;
          session: { id: string } | null;
          reward: { xp: number; loot: string[] } | null;
          hero: { id: string; xp: number };
          progress: { activeCombat: CombatState | null; phase: string };
        };
      };
      const postCoop = async (cookie: string, command: Record<string, unknown>) => {
        const st = await readState(cookie);
        return coopIdRoute.POST(
          nextReq(`/api/coop/${coopId}`, {
            method: "POST",
            cookie,
            json: {
              command,
              key: randomUUID(),
              sessionId: st.session?.id ?? null,
              expectedRevision: st.revision,
            },
          }),
          { params: Promise.resolve({ id: coopId }) },
        );
      };

      expect((await postCoop(p1Cookie, { type: "open" })).status).toBe(200);
      for (let i = 0; i < 4; i += 1) {
        const st = await readState(p1Cookie);
        if (st.progress.phase === "chapter_intro") break;
        await postCoop(p1Cookie, { type: "advance" });
      }
      expect((await postCoop(p1Cookie, { type: "start" })).status).toBe(200);

      // Blocker (1): desliga visão no snapshot da campanha e garante que GET AINDA sanitiza seed/rngState/continuation
      const [rawRow1] = await db
        .select()
        .from(schema.campaign)
        .where(eq(schema.campaign.id, coopId));
      const snapNoVision = structuredClone(rawRow1!.snapshot) as {
        progress: { activeCombat: CombatState; activeCombatVision: unknown };
      };
      snapNoVision.progress.activeCombatVision = {
        schemaVersion: 1,
        enabled: false,
        mode: "off",
        ambientLight: "bright",
        lightSources: [],
        exploredByKey: {},
        gmOverride: { forcedVisible: [], forcedHidden: [] },
      };
      await db
        .update(schema.campaign)
        .set({ snapshot: snapNoVision as typeof rawRow1.snapshot })
        .where(eq(schema.campaign.id, coopId));

      const viewNoVision = await readState(p1Cookie);
      expect(viewNoVision.progress.activeCombat!.seed).toBe(0);
      expect(viewNoVision.progress.activeCombat!.rngState).toBe(0);
      expect(viewNoVision.progress.activeCombat!.actionLog).toEqual([]);
      const initReq = viewNoVision.progress.activeCombat!.interactiveRolls!.pending[0]!;
      expect(initReq.continuation).toEqual({ kind: "initiative-entry" });

      // Resolve iniciativa para entrar em combate ativo
      expect(
        (
          await postCoop(p1Cookie, {
            type: "act",
            action: { type: "resolve-roll", actorId: initReq.actorId, rollRequestId: initReq.id },
          })
        ).status,
      ).toBe(200);

      // A iniciativa pode colocar o lobo primeiro. Seu ataque pode abrir uma
      // defesa de Derrubar legitima que deve ser resolvida antes de criar a
      // fixture de um unico save expirado. Nao apagar a continuacao pendente:
      // o settlement canonico deve aguardar todas as rolagens obrigatorias.
      const afterInitiative = await readState(p1Cookie);
      const tripDefense = afterInitiative.progress.activeCombat!.interactiveRolls!.pending.find(
        (r) => r.subkind === "trip" && r.actorId === initReq.actorId,
      );
      if (tripDefense) {
        expect((await postCoop(p1Cookie, {
          type: "act",
          action: { type: "resolve-roll", actorId: tripDefense.actorId, rollRequestId: tripDefense.id },
        })).status).toBe(200);
      }
      const readyForExpiredSave = await readState(p1Cookie);
      expect(readyForExpiredSave.progress.activeCombat!.interactiveRolls!.pending).toEqual([]);

      // Deixa 1 único monstro vivo com 1 PV e enfileira save de área já expirado que garante morte (>= 10 dano mesmo se passar)
      const [rawRow2] = await db
        .select()
        .from(schema.campaign)
        .where(eq(schema.campaign.id, coopId));
      const snapKillingTimeout = structuredClone(rawRow2!.snapshot) as {
        progress: { activeCombat: CombatState };
      };
      const combat = snapKillingTimeout.progress.activeCombat;
      const heroUnit = combat.combatants.find((c) => c.team === "party")!;
      const monsters = combat.combatants.filter((c) => c.team === "monsters");
      expect(monsters.length).toBeGreaterThanOrEqual(1);
      const lastMonster = monsters[0]!;
      for (let i = 1; i < monsters.length; i += 1) {
        monsters[i]!.hp = -10;
        monsters[i]!.conditions = ["dead"];
      }
      lastMonster.hp = 1;
      lastMonster.evasion = false;
      lastMonster.improvedEvasion = false;
      const expiredKillReq = enqueuePendingRoll(combat.interactiveRolls!, {
        kind: "save",
        actor: lastMonster,
        authorizedController: "gm",
        dieSides: 20,
        bonus: lastMonster.saves.ref,
        modifiers: [{ label: "Reflexos", value: lastMonster.saves.ref }],
        dc: 18,
        saveType: "ref",
        sourceActorId: heroUnit.id,
        sourceActorName: heroUnit.name,
        title: "Reflexos — Bola de Fogo",
        narrative: "Último golpe por expiração!",
        nowMs: Date.now() - 20_000,
        timeoutMs: 10_000,
        continuation: {
          kind: "spell-area-save",
          casterId: heroUnit.id,
          targetId: lastMonster.id,
          spellId: "fireball",
          spellName: "Bola de Fogo",
          spellLevel: 3,
          school: "evocation",
          saveType: "ref",
          dc: 18,
          onSave: "half",
          evasionEligible: false,
          primaryDamage: 24,
          secondaryDamage: 0,
          damageType: "fire",
          rolledDice: [{ sides: 6, value: 6 }],
          sourceLabelPt: "Bola de Fogo",
          cl: 5,
          rulesVersion: "checks-v3",
        },
      });
      await db
        .update(schema.campaign)
        .set({ snapshot: snapKillingTimeout as typeof rawRow2.snapshot })
        .where(eq(schema.campaign.id, coopId));

      const xpBefore = (await db.select().from(schema.campaignMember).where(eq(schema.campaignMember.campaignId, coopId)))[0]!.hero!.xp;

      // GET dispara expireCoopCampaignRollsIfDue -> último monstro morre -> settlement canônico grava reward + hero + event!
      const [afterTimeout1, afterTimeout2] = await Promise.all([
        readState(p1Cookie),
        readState(p1Cookie),
      ]);
      expect(afterTimeout1.progress.activeCombat!.status).toBe("party_won");
      expect(afterTimeout2.progress.activeCombat!.status).toBe("party_won");
      expect(afterTimeout1.reward).not.toBeNull();
      expect(afterTimeout1.reward!.xp).toBeGreaterThan(0);

      // Verifica ledger `campaign_reward` gravado EXATAMENTE UMA VEZ e herói sincronizado
      const rewardRows = await db
        .select()
        .from(schema.campaignReward)
        .where(eq(schema.campaignReward.campaignId, coopId));
      expect(rewardRows).toHaveLength(1);
      expect(rewardRows[0]!.xp).toBe(afterTimeout1.reward!.xp);

      const memberAfter = (
        await db
          .select()
          .from(schema.campaignMember)
          .where(eq(schema.campaignMember.campaignId, coopId))
      )[0]!;
      expect(memberAfter.hero!.xp).toBe(xpBefore + rewardRows[0]!.xp);

      // GET adicional + POST tardio de resolve-roll NÃO duplicam ledger nem XP
      await readState(p1Cookie);
      const latePost = await postCoop(p1Cookie, {
        type: "act",
        action: {
          type: "resolve-roll",
          actorId: lastMonster.id,
          rollRequestId: expiredKillReq.id,
        },
      });
      expect(latePost.status).not.toBe(200);

      const rewardRowsAfter = await db
        .select()
        .from(schema.campaignReward)
        .where(eq(schema.campaignReward.campaignId, coopId));
      expect(rewardRowsAfter).toHaveLength(1);
    });

    it("P3-1 & P3-2A (2 contas PvP em PG): RM interativa encadeada em Reflexos do defensor + oposto Agarrar dois humanos sem pre-roll e sem vazar bônus", async () => {
      const p1Wiz = {
        ...generateCharacter({ classId: "wizard", level: 7, seed: 951, name: "Elara PvP" }),
        id: randomUUID(),
        ownerId: p1UserId,
      };
      const p2Ftr = {
        ...generateCharacter({ classId: "fighter", level: 7, seed: 952, name: "Bram PvP" }),
        id: randomUUID(),
        ownerId: p2UserId,
      };
      await upsertCharacter(p1UserId, p1Wiz);
      await upsertCharacter(p2UserId, p2Ftr);

      const lobbyId = randomUUID();
      await db.insert(schema.lobby).values({
        id: lobbyId,
        code: `P3${suffix.slice(0, 4).toUpperCase()}`,
        hostId: p1UserId,
        status: "running",
      });

      const u1 = combatantFromBuild(p1Wiz, { x: 2, y: 4 });
      u1.casterLevel = 15;
      u1.spells = [{ ...getSpell("fireball"), remaining: 2 }];
      u1.preparedEntries = undefined;
      u1.spellSlots = [{ level: 3, max: 2, remaining: 2 }];
      u1.abilities.str = 20;
      u1.bab = 10;

      const u2 = combatantFromBuild(p2Ftr, { x: 7, y: 4 });
      u2.team = "monsters";
      u2.spellResistance = 12;
      u2.hp = 90;
      u2.maxHp = 90;

      const nowMs = Date.now();
      const combat = startCombat({
        seed: 9501,
        party: [u1],
        monsters: [u2],
        map: { width: 10, height: 10, walls: [] },
        interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs },
      });
      // Garante vez de P1 após iniciativa
      const arenaId = randomUUID();
      await arenaStore.createArena(
        {
          id: arenaId,
          lobbyId,
          mode: "pvp",
          stage: 1,
          seed: 9501,
          title: "PvP P3 RM + Oposto",
          builds: [p1Wiz, p2Ftr],
          combat,
        },
        db,
      );

      // Resolve iniciativa de P1 e P2
      const initReqs = combat.interactiveRolls!.pending;
      for (const reqInit of initReqs) {
        const cookie = reqInit.authorizedOwnerUserId === p1UserId ? p1Cookie : p2Cookie;
        const r = await arenaActionRoute.POST(
          nextReq(`/api/arena/${arenaId}/action`, {
            method: "POST",
            cookie,
            json: { type: "resolve-roll", actorId: reqInit.actorId, rollRequestId: reqInit.id },
          }),
          { params: Promise.resolve({ id: arenaId }) },
        );
        expect(r.status).toBe(200);
      }

      // Coloca P1 no turno ativo
      const loaded0 = (await arenaStore.loadArena(arenaId))!;
      loaded0.combat.turnIndex = loaded0.combat.initiative.findIndex((i) => i.id === u1.id);
      await arenaStore.saveArena(loaded0);

      // 1. P1 conjura Fireball em P2 (que tem RM 12) -> enfileira RM para P1 sem pré-rolar e gasta slot 1x!
      const castRes = await arenaActionRoute.POST(
        nextReq(`/api/arena/${arenaId}/action`, {
          method: "POST",
          cookie: p1Cookie,
          json: { type: "cast", actorId: u1.id, spellId: "fireball", targetId: u2.id },
        }),
        { params: Promise.resolve({ id: arenaId }) },
      );
      expect(castRes.status).toBe(200);
      const p1AfterCast = (await castRes.json()) as { combat: CombatState };
      expect(p1AfterCast.combat.seed).toBe(0);
      expect(p1AfterCast.combat.rngState).toBe(0);
      const srReq = p1AfterCast.combat.interactiveRolls!.pending.find((r) => r.kind === "spell-resistance")!;
      expect(srReq).toBeDefined();
      expect(srReq.actorId).toBe(u1.id);
      // Privacidade PvP: P1 não vê a RM exata (dc) do inimigo PvP!
      expect(srReq.dc).toBeUndefined();

      // P2 não pode rolar a RM de P1 (403)
      const p2HijackSr = await arenaActionRoute.POST(
        nextReq(`/api/arena/${arenaId}/action`, {
          method: "POST",
          cookie: p2Cookie,
          json: { type: "resolve-roll", actorId: u1.id, rollRequestId: srReq.id },
        }),
        { params: Promise.resolve({ id: arenaId }) },
      );
      expect(p2HijackSr.status).toBe(403);

      // P1 rola RM (CL 15 + d20 >= 16 > RM 12) -> encadeia para Reflexos interativo de P2!
      const p1SrRes = await arenaActionRoute.POST(
        nextReq(`/api/arena/${arenaId}/action`, {
          method: "POST",
          cookie: p1Cookie,
          json: { type: "resolve-roll", actorId: u1.id, rollRequestId: srReq.id },
        }),
        { params: Promise.resolve({ id: arenaId }) },
      );
      expect(p1SrRes.status).toBe(200);

      const getP2Save = await arenaGetRoute.GET(
        nextReq(`/api/arena/${arenaId}`, { cookie: p2Cookie }),
        { params: Promise.resolve({ id: arenaId }) },
      );
      const p2SaveView = (await getP2Save.json()) as { combat: CombatState };
      const refReq = p2SaveView.combat.interactiveRolls!.pending.find(
        (r) => r.kind === "save" && r.actorId === u2.id,
      )!;
      expect(refReq).toBeDefined();
      const loadedMid = (await arenaStore.loadArena(arenaId))!;
      expect(
        loadedMid.combat.combatants.find((c) => c.id === u1.id)!.spells.find((s) => s.id === "fireball")!.remaining,
      ).toBe(1);
      expect(loadedMid.combat.combatants.find((c) => c.id === u2.id)!.hp).toBe(90);

      // P2 rola Reflexos -> sofre dano da Bola de Fogo 1x e uso continua em 1
      const p2RefRes = await arenaActionRoute.POST(
        nextReq(`/api/arena/${arenaId}/action`, {
          method: "POST",
          cookie: p2Cookie,
          json: { type: "resolve-roll", actorId: u2.id, rollRequestId: refReq.id },
        }),
        { params: Promise.resolve({ id: arenaId }) },
      );
      expect(p2RefRes.status).toBe(200);
      const loadedAfterFireball = (await arenaStore.loadArena(arenaId))!;
      expect(loadedAfterFireball.combat.combatants.find((c) => c.id === u2.id)!.hp).toBeLessThan(90);
      expect(
        loadedAfterFireball.combat.combatants.find((c) => c.id === u1.id)!.spells.find((s) => s.id === "fireball")!
          .remaining,
      ).toBe(1);

      // 2. Oposto PvP 2 humanos (Agarrar): posiciona adjacente, garante turno de P1 com ação padrão livre e CA toque fácil
      const loadedPreGrapple = (await arenaStore.loadArena(arenaId))!;
      const p1Unit = loadedPreGrapple.combat.combatants.find((c) => c.id === u1.id)!;
      const p2Unit = loadedPreGrapple.combat.combatants.find((c) => c.id === u2.id)!;
      p1Unit.position = { x: 4, y: 4 };
      p2Unit.position = { x: 5, y: 4 };
      p1Unit.usedStandard = false;
      p1Unit.usedFullRound = false;
      p1Unit.bab = 20;
      p1Unit.feats = Array.from(new Set([...(p1Unit.feats ?? []), "improved-grapple"]));
      p2Unit.abilities.dex = 6;
      loadedPreGrapple.combat.turnIndex = loadedPreGrapple.combat.initiative.findIndex((i) => i.id === u1.id);
      await arenaStore.saveArena(loadedPreGrapple);

      const grabStart = await arenaActionRoute.POST(
        nextReq(`/api/arena/${arenaId}/action`, {
          method: "POST",
          cookie: p1Cookie,
          json: { type: "grapple-start", actorId: u1.id, targetId: u2.id },
        }),
        { params: Promise.resolve({ id: arenaId }) },
      );
      expect(grabStart.status).toBe(200);
      const grabView = (await grabStart.json()) as { combat: CombatState };
      const step1Grab = grabView.combat.interactiveRolls!.pending.find(
        (r) => r.kind === "opposed" && r.actorId === u1.id,
      )!;
      expect(step1Grab).toBeDefined();

      // P1 rola lado iniciador -> gera pedido para P2 sem pré-rolar P2 e sem vazar total/bônus de P1
      const p1GrabRes = await arenaActionRoute.POST(
        nextReq(`/api/arena/${arenaId}/action`, {
          method: "POST",
          cookie: p1Cookie,
          json: { type: "resolve-roll", actorId: u1.id, rollRequestId: step1Grab.id },
        }),
        { params: Promise.resolve({ id: arenaId }) },
      );
      expect(p1GrabRes.status).toBe(200);

      const getP2Grab = await arenaGetRoute.GET(
        nextReq(`/api/arena/${arenaId}`, { cookie: p2Cookie }),
        { params: Promise.resolve({ id: arenaId }) },
      );
      const p2GrabView = (await getP2Grab.json()) as { combat: CombatState };
      const step2Grab = p2GrabView.combat.interactiveRolls!.pending.find(
        (r) => r.kind === "opposed" && r.actorId === u2.id,
      )!;
      expect(step2Grab).toBeDefined();
      expect(step2Grab.continuation).toEqual({ kind: "opposed-dual-human-responder" });

      // P1 não pode rolar o lado de P2 (403)
      const p1HijackStep2 = await arenaActionRoute.POST(
        nextReq(`/api/arena/${arenaId}/action`, {
          method: "POST",
          cookie: p1Cookie,
          json: { type: "resolve-roll", actorId: u2.id, rollRequestId: step2Grab.id },
        }),
        { params: Promise.resolve({ id: arenaId }) },
      );
      expect(p1HijackStep2.status).toBe(403);

      // P2 rola seu próprio lado -> conclui teste oposto 1x
      const p2GrabRes = await arenaActionRoute.POST(
        nextReq(`/api/arena/${arenaId}/action`, {
          method: "POST",
          cookie: p2Cookie,
          json: { type: "resolve-roll", actorId: u2.id, rollRequestId: step2Grab.id },
        }),
        { params: Promise.resolve({ id: arenaId }) },
      );
      expect(p2GrabRes.status).toBe(200);
      const finalArena = (await arenaStore.loadArena(arenaId))!;
      expect(finalArena.combat.interactiveRolls!.pending).toHaveLength(0);
    });

    it("P3-2B (2 contas Coop em PG): exploração ativa/oposto + armadilha interativa com ACL por dono, sanitização de seed e expiração 10s no GET", async () => {
      const createRes = await coopRootRoute.POST(
        nextReq("/api/coop", {
          method: "POST",
          cookie: p1Cookie,
          json: {
            key: randomUUID(),
            title: "Coop P3 Exploração",
            alias: "LiderP3",
            classId: "rogue",
            settings: { version: 1, difficulty: "adventurer", startingLevel: 3 },
          },
        }),
      );
      expect(createRes.status).toBe(200);
      const { id: coopId } = (await createRes.json()) as { id: string };

      const joinReq = await coopIdRoute.POST(
        nextReq(`/api/coop/${coopId}`, {
          method: "POST",
          cookie: p2Cookie,
          json: { type: "request", alias: "AliadoP3" },
        }),
        { params: Promise.resolve({ id: coopId }) },
      );
      const { requestId } = (await joinReq.json()) as { requestId: string };

      const readState = async (cookie: string) => {
        const res = await coopIdRoute.GET(
          nextReq(`/api/coop/${coopId}`, { cookie }),
          { params: Promise.resolve({ id: coopId }) },
        );
        expect(res.status).toBe(200);
        return (await res.json()) as {
          revision: number;
          session: { id: string } | null;
          party: Array<{ id: string; ownerId?: string }>;
          progress: {
            phase: string;
            exploration?: {
              campaignSeed: number;
              targets: Record<string, { rolls: Record<string, unknown> }>;
              pendingRolls?: Array<{ id: string; actorId: string; version: number; continuation: Record<string, unknown> }>;
              resolvedRolls?: Array<{ id: string; status: string; resolutionSource?: string; result?: { fallbackLabelPt?: string } }>;
              pendingTrapRolls?: Array<{ id: string; actorId: string; version: number }>;
              resolvedTrapRolls?: Array<{ id: string; status: string; resolutionSource?: string; result?: { fallbackLabelPt?: string } }>;
            };
          };
        };
      };
      const postCoop = async (cookie: string, command: Record<string, unknown>) => {
        const st = await readState(cookie);
        return coopIdRoute.POST(
          nextReq(`/api/coop/${coopId}`, {
            method: "POST",
            cookie,
            json: {
              command,
              key: randomUUID(),
              sessionId: st.session?.id ?? null,
              expectedRevision: st.revision,
            },
          }),
          { params: Promise.resolve({ id: coopId }) },
        );
      };

      expect((await postCoop(p1Cookie, { type: "invite", userId: p2UserId, requestId })).status).toBe(200);
      const listP2 = await coopRootRoute.GET(nextReq("/api/coop", { cookie: p2Cookie }));
      const inviteEntry = ((await listP2.json()) as Array<{ id: string; inviteId?: string; revision: number }>).find(
        (e) => e.id === coopId,
      )!;
      expect(
        (
          await coopIdRoute.POST(
            nextReq(`/api/coop/${coopId}`, {
              method: "POST",
              cookie: p2Cookie,
              json: {
                command: { type: "accept", inviteId: inviteEntry.inviteId, classId: "fighter" },
                key: randomUUID(),
                sessionId: null,
                expectedRevision: inviteEntry.revision,
              },
            }),
            { params: Promise.resolve({ id: coopId }) },
          )
        ).status,
      ).toBe(200);

      expect((await postCoop(p1Cookie, { type: "open" })).status).toBe(200);
      const stOpen = await readState(p1Cookie);
      expect(
        (
          await coopIdRoute.POST(
            nextReq(`/api/coop/${coopId}`, {
              method: "POST",
              cookie: p2Cookie,
              json: {
                command: { type: "join" },
                key: randomUUID(),
                sessionId: stOpen.session!.id,
                expectedRevision: stOpen.revision,
              },
            }),
            { params: Promise.resolve({ id: coopId }) },
          )
        ).status,
      ).toBe(200);
      expect((await postCoop(p1Cookie, { type: "roster", userIds: [p1UserId, p2UserId] })).status).toBe(200);

      // Posiciona campanha em chapter_complete do Cap. 1 (alvo explorável `ch01-wagon-marks` disponível!)
      const [rawRow] = await db
        .select()
        .from(schema.campaign)
        .where(eq(schema.campaign.id, coopId));
      const snap = structuredClone(rawRow!.snapshot) as {
        progress: Record<string, unknown>;
      };
      snap.progress.phase = "chapter_complete";
      snap.progress.activeChapterId = FIRST_CHAPTER_ID;
      snap.progress.completedChapterIds = [FIRST_CHAPTER_ID];
      snap.progress.claimedRewards = {
        [FIRST_CHAPTER_ID]: {
          chapterId: FIRST_CHAPTER_ID,
          storyXpEach: 300,
          goldEach: 50,
          items: [],
          grantedAt: new Date().toISOString(),
        },
      };
      snap.progress.activeCombat = null;
      snap.progress.checkpoint = null;
      snap.progress.activeCombatVision = null;
      await db
        .update(schema.campaign)
        .set({ snapshot: snap as typeof rawRow.snapshot })
        .where(eq(schema.campaign.id, coopId));

      // 1. P1 solicita perícia ativa de exploração (`explore-check`) -> ZERO pre-roll e seed sanitizado no GET!
      const reqCheck = await postCoop(p1Cookie, {
        type: "explore-check",
        targetId: "caravan-wagon-marks",
        actionId: "inspect-caravan-seal",
      });
      expect(reqCheck.status).toBe(200);

      const afterReq = await readState(p1Cookie);
      expect(afterReq.progress.exploration?.campaignSeed).toBe(0);
      expect(afterReq.progress.exploration?.targets["caravan-wagon-marks"]?.rolls).toBeUndefined();
      const pendingSkill = afterReq.progress.exploration?.pendingRolls?.[0];
      expect(pendingSkill).toBeDefined();
      if (!pendingSkill) throw new Error("pendingSkill ausente");
      expect(pendingSkill.continuation).toEqual({ kind: "exploration-skill-check" });

      // 2. P2 tenta rolar o teste de exploração de P1 -> bloqueado fail-closed (404)!
      const p2Hijack = await postCoop(p2Cookie, {
        type: "explore-resolve-roll",
        rollRequestId: pendingSkill.id,
      });
      expect(p2Hijack.status).toBe(404);

      // 3. P1 rola seu próprio teste -> resolve 1x!
      const p1Resolve = await postCoop(p1Cookie, {
        type: "explore-resolve-roll",
        rollRequestId: pendingSkill.id,
        expectedRollVersion: pendingSkill.version,
      });
      expect(p1Resolve.status).toBe(200);
      const afterResolve = await readState(p1Cookie);
      expect(afterResolve.progress.exploration?.pendingRolls ?? []).toHaveLength(0);
      expect(afterResolve.progress.exploration?.targets["caravan-wagon-marks"]?.rolls).toBeDefined();

      // 4. Armadilha interativa pendente no Coop: expira automaticamente no GET após 10s!
      const [rawRow2] = await db
        .select()
        .from(schema.campaign)
        .where(eq(schema.campaign.id, coopId));
      const snapTrap = structuredClone(rawRow2!.snapshot) as unknown as {
        format: 1;
        roster: string[];
        progress: { exploration: Record<string, unknown> };
      };
      const p2HeroId = afterResolve.party.find((h) => h.ownerId === p2UserId)!.id;
      const trapId = `roll:trap:caravan-wagon-marks:${p2HeroId}:needle:${p2HeroId}`;
      snapTrap.progress.exploration.pendingTrapRolls = [
        {
          id: trapId,
          groupId: "trap:caravan-wagon-marks:needle",
          version: 1,
          schemaVersion: 1,
          kind: "save",
          subkind: "trap-save",
          actorId: p2HeroId,
          actorName: "AliadoP3",
          authorizedOwnerUserId: p2UserId,
          authorizedController: "player",
          dieSides: 20,
          dieCount: 1,
          bonus: 2,
          modifiers: [{ label: "Reflexos", value: 2 }],
          dc: 15,
          dcVisibility: "public",
          saveType: "ref",
          title: "Reflexos — Armadilha!",
          narrative: "Role Reflexos!",
          createdAtMs: Date.now() - 20_000,
          availableAtMs: Date.now() - 20_000,
          deadlineAtMs: Date.now() - 5_000,
          timeoutMs: 10_000,
          visibility: "public",
          blocksTurnProgression: true,
          status: "pending",
          continuation: {
            kind: "exploration-trap-save",
            targetId: "caravan-wagon-marks",
            actorKey: p2HeroId,
            trapId: "needle",
            trapName: "Agulha",
            characterId: p2HeroId,
            saveType: "ref",
            dc: 15,
            halfOnSave: true,
            evasionEligible: true,
            damageDice: "1d6",
            groupKey: "trap:caravan-wagon-marks:needle",
            seed: 4242,
          },
        },
      ];
      await db
        .update(schema.campaign)
        .set({ snapshot: snapTrap as unknown as typeof rawRow2.snapshot })
        .where(eq(schema.campaign.id, coopId));

      // GET dispara expiração automática de armadilha Coop no servidor com fallback explícito!
      const afterTrapExp = await readState(p1Cookie);
      expect(afterTrapExp.progress.exploration?.pendingTrapRolls ?? []).toHaveLength(0);
      const resolvedTrap = afterTrapExp.progress.exploration?.resolvedTrapRolls?.find((r) => r.id === trapId);
      expect(resolvedTrap?.status).toBe("expired");
      expect(resolvedTrap?.resolutionSource).toBe("timeout");
      expect(resolvedTrap?.result?.fallbackLabelPt).toBe("Rolado automaticamente após 10s");
    });

    it("P3-3 (Mesa GM em PG): liveness da pendência sob lease game_ai no modo narrativo sem prazo, retomada explícita e bloqueio contra forçar jogador presente", async () => {
      process.env.GM_PC_TEMPORARY_CONTROL_ENABLED = "true";
      const camp = await gmStore.createGmCampaign(gmUserId, {
        title: "Mesa P3 Liveness game_ai Narrativo",
        description: "Testa game_ai em narrative-no-deadline",
        alias: "Mestre",
        settings: {
          version: 1,
          showEnemyHpToPlayers: false,
          allowPlayerFreeRoll: true,
          defaultAiDifficulty: "adventurer",
          rollTimerMode: "narrative-no-deadline",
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
      const inv = await gmStore.createGmInvite(gmUserId, camp.id, {
        expiresInHours: 24,
        maxUses: 5,
      });
      const acc1 = await gmStore.acceptGmInvite(p1UserId, "P1", inv.token, {
        alias: "P1",
        quickClassId: "fighter",
        quickLevel: 5,
        quickName: "Garrick Narrativo",
      });
      const hero1Id = acc1.heroId!;

      // Jogador configura preferência explícita permitindo IA local em ausência
      await db
        .update(schema.gmMember)
        .set({
          absencePreference: {
            policyVersion: 2,
            allowGmManual: true,
            allowLocalAi: true,
            allowExternalCopilot: false,
            preferredAiTactic: "balanced",
            resources: {
              allowConsumables: false,
              allowSpellSlots: false,
              allowDailyAbilities: false,
              allowArtifactPowers: false,
            },
          },
        })
        .where(eq(schema.gmMember.userId, p1UserId));

      const draft: GmEncounterDraft = {
        schemaVersion: 1,
        title: "Sala Narrativa Sem Prazo",
        objective: "Validar liveness game_ai",
        publicDescription: "Câmara de pedra",
        mapRef: { kind: "blank", mode: "grid", width: 10, height: 10 },
        mapPresetId: "blank:grid:10x10",
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "npc-p3-1",
            label: "Orc Narrativo",
            source: { kind: "srd", templateId: "orc" },
            team: "monsters",
            position: { x: 6, y: 4 },
            control: "auto",
          },
        ],
      };
      const enc = await gmStore.saveGmEncounterDraft(gmUserId, camp.id, draft);
      const pub = await gmStore.publishGmEncounter(gmUserId, camp.id, enc.id);
      const sessSnap = await gmStore.openGmSession(gmUserId, camp.id, { title: "Sessão P3 Narrativa" });
      const sessId = sessSnap.sessionId;

      const getGm = async (): Promise<GmSessionSnapshot> => {
        const res = await snapshotRoute.GET(
          req(`/api/mesa/${camp.id}/sessoes/${sessId}/snapshot`, { cookie: gmCookie }),
          { params: Promise.resolve({ campaignId: camp.id, sessionId: sessId }) },
        );
        expect(res.status).toBe(200);
        return (await res.json()) as GmSessionSnapshot;
      };
      const sendCmd = async (cookie: string, rev: number, command: Record<string, unknown>) =>
        commandsRoute.POST(
          req(`/api/mesa/${camp.id}/sessoes/${sessId}/commands`, {
            method: "POST",
            cookie,
            json: { expectedRevision: rev, idempotencyKey: `p3_${randomUUID().slice(0, 12)}`, command },
          }),
          { params: Promise.resolve({ campaignId: camp.id, sessionId: sessId }) },
        );

      // Marca P1 ONLINE
      const p1PresOnline = await presenceRoute.POST(
        req(`/api/mesa/${camp.id}/sessoes/${sessId}/presence`, {
          method: "POST",
          cookie: p1Cookie,
          json: { clientTabId: "tab-p1-present-p3", status: "active", visibilityState: "visible" },
        }),
        { params: Promise.resolve({ campaignId: camp.id, sessionId: sessId }) },
      );
      expect(p1PresOnline.status).toBe(200);

      let gmSnap = await getGm();
      expect(
        (await sendCmd(gmCookie, gmSnap.revision, { type: "start_encounter", revisionId: pub.revisionId })).status,
      ).toBe(200);

      gmSnap = await getGm();
      const ir0 = gmSnap.encounter!.combat.interactiveRolls!;
      expect(ir0.timerMode).toBe("narrative-no-deadline");
      const heroInitReq = ir0.pending.find((r) => r.actorId === hero1Id)!;
      expect(heroInitReq.deadlineAtMs).toBeNull(); // sem prazo!

      // 1. Jogador PRESENTE -> GM NÃO pode forçar manualmente (403) NEM via ai_step_action (403/409)!
      expect(
        (
          await sendCmd(gmCookie, gmSnap.revision, {
            type: "combat_action",
            action: { type: "resolve-roll", actorId: hero1Id, rollRequestId: heroInitReq.id },
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await sendCmd(gmCookie, gmSnap.revision, {
            type: "ai_step_action",
            actorId: hero1Id,
          })
        ).status,
      ).toBeGreaterThanOrEqual(400);

      // 2. Simula ausência real de P1 (heartbeat > 120s atrás + sessão aberta há > 120s) e GM concede lease `game_ai`!
      const oldDate = new Date(Date.now() - 180_000);
      await db
        .update(schema.gmSession)
        .set({ openedAt: oldDate })
        .where(eq(schema.gmSession.id, sessId));
      await db
        .update(schema.gmSessionPresence)
        .set({ visibilityState: "hidden", lastHeartbeatAt: oldDate })
        .where(eq(schema.gmSessionPresence.sessionId, sessId));

      gmSnap = await getGm();
      const granted = await createPcControlLeaseAsGm({
        gmUserId,
        campaignId: camp.id,
        sessionId: sessId,
        rawInput: {
          combatantId: hero1Id,
          controller: "game_ai",
          reason: "Jogador ausente na abertura narrativa",
          scopeKind: "until_return",
          ttlMinutes: 15,
          aiTactic: "balanced",
          allowedResources: {
            allowConsumables: false,
            allowSpellSlots: false,
            allowDailyAbilities: false,
            allowArtifactPowers: false,
          },
          expectedRevision: gmSnap.revision,
          idempotencyKey: `grant-ai-${randomUUID().slice(0, 10)}`,
        },
      });
      expect(granted.ok).toBe(true);
      const leaseId = granted.lease.id;

      // Com lease `game_ai` ativa: dono bloqueado (409), GM manual bloqueado (403), MAS ai_step_action RESOLVE sem deadlock!
      gmSnap = await getGm();
      expect(
        (
          await sendCmd(p1Cookie, gmSnap.revision, {
            type: "combat_action",
            action: { type: "resolve-roll", actorId: hero1Id, rollRequestId: heroInitReq.id },
          })
        ).status,
      ).toBe(409);
      expect(
        (
          await sendCmd(gmCookie, gmSnap.revision, {
            type: "combat_action",
            action: { type: "resolve-roll", actorId: hero1Id, rollRequestId: heroInitReq.id },
          })
        ).status,
      ).toBe(403);

      const aiResolveInit = await sendCmd(gmCookie, gmSnap.revision, {
        type: "ai_step_action",
        actorId: hero1Id,
      });
      expect(aiResolveInit.status).toBe(200);
      gmSnap = await getGm();
      expect(gmSnap.encounter!.combat.interactiveRolls!.phase).toBe("combat");
      expect(gmSnap.events.some((e) => e.summary.includes("[IA local · Garrick Narrativo]"))).toBe(true);

      // 3. Enfileira novo save pendente (sem prazo) enquanto lease `game_ai` existe; jogador RETORNA ONLINE e retoma controle!
      const [sessRow] = await db
        .select({ activeRunId: schema.gmSession.activeRunId })
        .from(schema.gmSession)
        .where(eq(schema.gmSession.id, sessId));
      const [runRow] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.id, sessRow!.activeRunId!));
      const runData = structuredClone(runRow!.data);
      const heroUnit = runData.combat.combatants.find((c) => c.id === hero1Id)!;
      const saveReq = enqueuePendingRoll(runData.combat.interactiveRolls!, {
        kind: "save",
        actor: heroUnit,
        dieSides: 20,
        bonus: heroUnit.saves.will,
        modifiers: [{ label: "Vontade", value: heroUnit.saves.will }],
        dc: 15,
        saveType: "will",
        title: "Vontade — Encanto Narrativo",
        narrative: "Resista ao encanto!",
        continuation: {
          kind: "slippery-mind-save",
          actorId: hero1Id,
          sourceActorId: "npc-p3-1",
          effectId: "eff-p3-narr",
          effectLabel: "Encanto",
          dc: 15,
          rulesVersion: "checks-v3",
        },
      });
      expect(saveReq.deadlineAtMs).toBeNull();
      await db
        .update(schema.gmEncounterRun)
        .set({ data: runData, updatedAt: new Date() })
        .where(eq(schema.gmEncounterRun.id, runRow!.id));

      // 3a. Retomada explícita (`reclaim`) com pendência aberta -> pendência permanece viva e P1 rola com 200!
      const reclaimed = await revokeOrReclaimPcControlLease({
        userId: p1UserId,
        campaignId: camp.id,
        sessionId: sessId,
        leaseId,
        action: "reclaim",
      });
      expect(reclaimed.ok).toBe(true);

      gmSnap = await getGm();
      expect(gmSnap.encounter!.combat.interactiveRolls!.pending.some((r) => r.id === saveReq.id)).toBe(true);
      const ownerResolve = await sendCmd(p1Cookie, gmSnap.revision, {
        type: "combat_action",
        action: { type: "resolve-roll", actorId: hero1Id, rollRequestId: saveReq.id },
      });
      expect(ownerResolve.status).toBe(200);

      // 3b. Nova lease `game_ai` + novo save sem prazo -> P1 volta ONLINE -> auto-reclaim preserva pendência e bloqueia GM/IA!
      gmSnap = await getGm();
      const granted2 = await createPcControlLeaseAsGm({
        gmUserId,
        campaignId: camp.id,
        sessionId: sessId,
        rawInput: {
          combatantId: hero1Id,
          controller: "game_ai",
          reason: "Segunda ausência narrativa",
          scopeKind: "until_return",
          ttlMinutes: 15,
          aiTactic: "balanced",
          allowedResources: {
            allowConsumables: false,
            allowSpellSlots: false,
            allowDailyAbilities: false,
            allowArtifactPowers: false,
          },
          expectedRevision: gmSnap.revision,
          idempotencyKey: `grant-ai2-${randomUUID().slice(0, 10)}`,
        },
      });
      expect(granted2.ok).toBe(true);

      const [runRow2] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.id, sessRow!.activeRunId!));
      const runData2 = structuredClone(runRow2!.data);
      const heroUnit2 = runData2.combat.combatants.find((c) => c.id === hero1Id)!;
      const saveReq2 = enqueuePendingRoll(runData2.combat.interactiveRolls!, {
        kind: "save",
        actor: heroUnit2,
        dieSides: 20,
        bonus: heroUnit2.saves.will,
        modifiers: [{ label: "Vontade", value: heroUnit2.saves.will }],
        dc: 15,
        saveType: "will",
        title: "Vontade — Retorno do Jogador",
        narrative: "Resista ao retorno!",
        continuation: {
          kind: "slippery-mind-save",
          actorId: hero1Id,
          sourceActorId: "npc-p3-1",
          effectId: "eff-p3-narr-2",
          effectLabel: "Encanto 2",
          dc: 15,
          rulesVersion: "checks-v3",
        },
      });
      await db
        .update(schema.gmEncounterRun)
        .set({ data: runData2, updatedAt: new Date() })
        .where(eq(schema.gmEncounterRun.id, runRow2!.id));

      const p1PresReturn = await presenceRoute.POST(
        req(`/api/mesa/${camp.id}/sessoes/${sessId}/presence`, {
          method: "POST",
          cookie: p1Cookie,
          json: { clientTabId: "tab-p1-returned-p3", status: "active", visibilityState: "visible" },
        }),
        { params: Promise.resolve({ campaignId: camp.id, sessionId: sessId }) },
      );
      expect(p1PresReturn.status).toBe(200);

      // GM NÃO pode forçar jogador presente (nem via ai_step_action nem via combat_action)!
      gmSnap = await getGm();
      expect(gmSnap.encounter!.combat.interactiveRolls!.pending.some((r) => r.id === saveReq2.id)).toBe(true);
      const aiAfterReturn = await sendCmd(gmCookie, gmSnap.revision, {
        type: "ai_step_action",
        actorId: hero1Id,
      });
      expect(aiAfterReturn.status).toBeGreaterThanOrEqual(400);
      expect(aiAfterReturn.status).toBeLessThan(500);

      const ownerResolve2 = await sendCmd(p1Cookie, gmSnap.revision, {
        type: "combat_action",
        action: { type: "resolve-roll", actorId: hero1Id, rollRequestId: saveReq2.id },
      });
      expect(ownerResolve2.status).toBe(200);
    });

    it("Regressões 1, 2 & 5 em PG (2 contas + Mestre): PvP RM37 JSON limpo, Mesa GM hideSaveDc + Fog 2 viewers + game_ai redaction, e gm_intervene matando foco de Fireball conclui dano no alvo sem RM", async () => {
      process.env.GM_PC_TEMPORARY_CONTROL_ENABLED = "true";

      // --- Parte A: Regressão 1 em PvP real (/api/arena/[id]) ---
      const p1Wiz = {
        ...generateCharacter({ classId: "wizard", raceId: "dwarf", level: 10, seed: 971, name: "QaCaster" }),
        id: randomUUID(),
        ownerId: p1UserId,
      };
      const p2Foe = {
        ...generateCharacter({ classId: "fighter", raceId: "human", level: 10, seed: 972, name: "QaEnemy" }),
        id: randomUUID(),
        ownerId: p2UserId,
      };
      await upsertCharacter(p1UserId, p1Wiz);
      await upsertCharacter(p2UserId, p2Foe);

      const lobbyId = randomUUID();
      await db.insert(schema.lobby).values({
        id: lobbyId,
        code: `R1${suffix.slice(0, 4).toUpperCase()}`,
        hostId: p1UserId,
        status: "running",
      });
      const u1 = combatantFromBuild(p1Wiz, { x: 2, y: 2 });
      u1.casterLevel = 10;
      u1.spells = [{ ...getSpell("magic-missile"), remaining: 3 }];
      u1.preparedEntries = undefined;
      u1.spellSlots = [{ level: 1, max: 3, remaining: 3 }];
      const u2 = combatantFromBuild(p2Foe, { x: 6, y: 2 });
      u2.team = "monsters";
      u2.spellResistance = 37;
      u2.hp = 90;
      u2.maxHp = 90;

      const combatPvp = startCombat({
        seed: 9701,
        party: [u1],
        monsters: [u2],
        map: { width: 10, height: 10, walls: [] },
        interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: Date.now() },
      });
      const arenaId = randomUUID();
      await arenaStore.createArena(
        {
          id: arenaId,
          lobbyId,
          mode: "pvp",
          stage: 1,
          seed: 9701,
          title: "PvP Regressao 1",
          builds: [p1Wiz, p2Foe],
          combat: combatPvp,
        },
        db,
      );

      for (const reqInit of combatPvp.interactiveRolls!.pending) {
        const cookie = reqInit.authorizedOwnerUserId === p1UserId ? p1Cookie : p2Cookie;
        expect(
          (
            await arenaActionRoute.POST(
              nextReq(`/api/arena/${arenaId}/action`, {
                method: "POST",
                cookie,
                json: { type: "resolve-roll", actorId: reqInit.actorId, rollRequestId: reqInit.id },
              }),
              { params: Promise.resolve({ id: arenaId }) },
            )
          ).status,
        ).toBe(200);
      }
      const loadedPvp = (await arenaStore.loadArena(arenaId))!;
      loadedPvp.combat.turnIndex = loadedPvp.combat.initiative.findIndex((i) => i.id === u1.id);
      await arenaStore.saveArena(loadedPvp);

      const castPvp = await arenaActionRoute.POST(
        nextReq(`/api/arena/${arenaId}/action`, {
          method: "POST",
          cookie: p1Cookie,
          json: { type: "cast", actorId: u1.id, spellId: "magic-missile", targetId: u2.id },
        }),
        { params: Promise.resolve({ id: arenaId }) },
      );
      expect(castPvp.status).toBe(200);
      const castView = (await castPvp.json()) as { combat: CombatState };
      const srPvp = castView.combat.interactiveRolls!.pending.find((r) => r.kind === "spell-resistance")!;
      expect(srPvp).toBeDefined();

      const resolvePvpSr = await arenaActionRoute.POST(
        nextReq(`/api/arena/${arenaId}/action`, {
          method: "POST",
          cookie: p1Cookie,
          json: { type: "resolve-roll", actorId: u1.id, rollRequestId: srPvp.id },
        }),
        { params: Promise.resolve({ id: arenaId }) },
      );
      expect(resolvePvpSr.status).toBe(200);

      const getP1 = await arenaGetRoute.GET(
        nextReq(`/api/arena/${arenaId}`, { cookie: p1Cookie }),
        { params: Promise.resolve({ id: arenaId }) },
      );
      expect(getP1.status).toBe(200);
      const p1Payload = (await getP1.json()) as {
        serverNowMs?: number;
        combat: CombatState;
      };
      expect(p1Payload.combat.combatants.find((c) => c.id === u2.id)!.spellResistance).toBe(0);
      const srLog = p1Payload.combat.log.find((l) => l.type === "spell-resistance")!;
      expect(srLog.dc).toBeUndefined();
      expect(srLog.check).toBeUndefined();
      expect(srLog.bonus).toBe(srPvp.bonus);
      const { serverNowMs: _ts, ...p1PayloadNoTs } = p1Payload;
      void _ts;
      const pvpJson = JSON.stringify(p1PayloadNoTs);
      expect(pvpJson).not.toContain("Resistência 37");
      expect(pvpJson).not.toContain('"dc":37');
      expect(pvpJson).not.toContain('"spellResistance":37');

      // --- Parte B: Regressões 2 & 5 na Mesa GM real (2 jogadores + Mestre) ---
      const camp = await gmStore.createGmCampaign(gmUserId, {
        title: "Mesa Regressoes 2 e 5",
        description: "Testa hideSaveDc, Fog 2 viewers, game_ai redaction e gm_intervene foco morto",
        alias: "Mestre",
        settings: {
          version: 1,
          showEnemyHpToPlayers: true,
          hideSaveDcFromPlayers: true,
          allowPlayerFreeRoll: true,
          defaultAiDifficulty: "adventurer",
          rollTimerMode: "narrative-no-deadline",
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
      const inv = await gmStore.createGmInvite(gmUserId, camp.id, { expiresInHours: 24, maxUses: 5 });
      const acc1 = await gmStore.acceptGmInvite(p1UserId, "P1", inv.token, {
        alias: "P1",
        characterId: p1Wiz.id,
      });
      const acc2 = await gmStore.acceptGmInvite(p2UserId, "P2", inv.token, {
        alias: "P2",
        characterId: p2Foe.id,
      });
      const hero1Id = acc1.heroId!;
      const hero2Id = acc2.heroId!;

      await db
        .update(schema.gmMember)
        .set({
          absencePreference: {
            policyVersion: 2,
            allowGmManual: true,
            allowLocalAi: true,
            allowExternalCopilot: false,
            preferredAiTactic: "balanced",
            resources: {
              allowConsumables: false,
              allowSpellSlots: false,
              allowDailyAbilities: false,
              allowArtifactPowers: false,
            },
          },
        })
        .where(eq(schema.gmMember.userId, p1UserId));

      const draft: GmEncounterDraft = {
        schemaVersion: 1,
        title: "Câmara de RM e Fogo",
        objective: "Validar Regressões 2 e 5",
        publicDescription: "Arena sintética",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 12 },
        mapPresetId: "blank:grid:12x12",
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "npc-focus-sr",
            label: "QaEnemy",
            source: { kind: "srd", templateId: "orc" },
            team: "monsters",
            position: { x: 6, y: 2 },
            control: "manual",
          },
          {
            unitId: "npc-other-nosr",
            label: "Ogro Sem RM",
            source: { kind: "srd", templateId: "orc" },
            team: "monsters",
            position: { x: 7, y: 2 },
            control: "manual",
          },
        ],
      };
      const enc = await gmStore.saveGmEncounterDraft(gmUserId, camp.id, draft);
      const pub = await gmStore.publishGmEncounter(gmUserId, camp.id, enc.id);
      const sessSnap = await gmStore.openGmSession(gmUserId, camp.id, { title: "Sessão Regressões 2 e 5" });
      const sessId = sessSnap.sessionId;

      const getSnap = async <T,>(cookie: string): Promise<T> => {
        const res = await snapshotRoute.GET(
          req(`/api/mesa/${camp.id}/sessoes/${sessId}/snapshot`, { cookie }),
          { params: Promise.resolve({ campaignId: camp.id, sessionId: sessId }) },
        );
        expect(res.status).toBe(200);
        return (await res.json()) as T;
      };
      const sendCmd = async (cookie: string, rev: number, command: Record<string, unknown>) =>
        commandsRoute.POST(
          req(`/api/mesa/${camp.id}/sessoes/${sessId}/commands`, {
            method: "POST",
            cookie,
            json: {
              expectedRevision: rev,
              idempotencyKey: `r25-${randomUUID().slice(0, 12)}`,
              command,
            },
          }),
          { params: Promise.resolve({ campaignId: camp.id, sessionId: sessId }) },
        );

      let gmSnap = await getSnap<GmSessionSnapshot>(gmCookie);
      expect(
        (await sendCmd(gmCookie, gmSnap.revision, { type: "start_encounter", revisionId: pub.revisionId })).status,
      ).toBe(200);

      // Configura run: resolve iniciativa manualmente, posiciona P1 com luz vendo os inimigos e P2 no escuro (Fog individual!)
      const [sessRow] = await db
        .select({ activeRunId: schema.gmSession.activeRunId })
        .from(schema.gmSession)
        .where(eq(schema.gmSession.id, sessId));
      const [runRow] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.id, sessRow!.activeRunId!));
      const runData = structuredClone(runRow!.data);
      const h1 = runData.combat.combatants.find((c) => c.id === hero1Id)!;
      const h2 = runData.combat.combatants.find((c) => c.id === hero2Id)!;
      const fSr = runData.combat.combatants.find((c) => c.id === "npc-focus-sr")!;
      const fNoSr = runData.combat.combatants.find((c) => c.id === "npc-other-nosr")!;
      h1.position = { x: 2, y: 2 };
      h1.casterLevel = 10;
      h1.spells = [
        { ...getSpell("magic-missile"), remaining: 2 },
        { ...getSpell("fireball"), remaining: 2 },
      ];
      h1.preparedEntries = undefined;
      h1.spellSlots = [
        { level: 1, max: 2, remaining: 2 },
        { level: 3, max: 2, remaining: 2 },
      ];
      h2.position = { x: 11, y: 11 };
      fSr.spellResistance = 37;
      fSr.hp = 90;
      fSr.maxHp = 90;
      fNoSr.spellResistance = 0;
      fNoSr.hp = 120;
      fNoSr.maxHp = 120;
      runData.combat.interactiveRolls!.phase = "combat";
      runData.combat.interactiveRolls!.pending = [];
      runData.combat.initiative = [
        { id: h1.id, total: 20, dex: 14 },
        { id: h2.id, total: 15, dex: 12 },
        { id: fSr.id, total: 10, dex: 10 },
        { id: fNoSr.id, total: 8, dex: 10 },
      ];
      runData.combat.turnIndex = 0;
      runData.vision = {
        schemaVersion: 1,
        enabled: true,
        mode: "individual",
        ambientLight: "darkness",
        lightSources: [],
        exploredByKey: {},
        gmOverride: { forcedVisible: [], forcedHidden: [] },
        enforceConcealment: false,
      };
      await db
        .update(schema.gmEncounterRun)
        .set({ data: runData, updatedAt: new Date() })
        .where(eq(schema.gmEncounterRun.id, runRow!.id));

      // 1) P1 conjura Mísseis Mágicos no QaEnemy (RM 37) -> simula ausência + lease game_ai para resolver via ai_step_action!
      gmSnap = await getSnap<GmSessionSnapshot>(gmCookie);
      expect(
        (
          await sendCmd(p1Cookie, gmSnap.revision, {
            type: "combat_action",
            action: { type: "cast", actorId: hero1Id, spellId: "magic-missile", targetId: "npc-focus-sr" },
          })
        ).status,
      ).toBe(200);

      const oldDate = new Date(Date.now() - 180_000);
      await db.update(schema.gmSession).set({ openedAt: oldDate }).where(eq(schema.gmSession.id, sessId));
      gmSnap = await getSnap<GmSessionSnapshot>(gmCookie);
      const leaseRes = await createPcControlLeaseAsGm({
        gmUserId,
        campaignId: camp.id,
        sessionId: sessId,
        rawInput: {
          combatantId: hero1Id,
          controller: "game_ai",
          reason: "Teste redaction game_ai",
          scopeKind: "until_return",
          ttlMinutes: 15,
          aiTactic: "balanced",
          allowedResources: {
            allowConsumables: false,
            allowSpellSlots: false,
            allowDailyAbilities: false,
            allowArtifactPowers: false,
          },
          expectedRevision: gmSnap.revision,
          idempotencyKey: `lease-r2-${randomUUID().slice(0, 10)}`,
        },
      });
      expect(leaseRes.ok).toBe(true);

      gmSnap = await getSnap<GmSessionSnapshot>(gmCookie);
      expect(
        (await sendCmd(gmCookie, gmSnap.revision, { type: "ai_step_action", actorId: hero1Id })).status,
      ).toBe(200);

      // Mestre vê dc=37 e "Resistência 37"; P1 (vê inimigo) NÃO vê 37; P2 (Fog) NÃO vê QaEnemy nem o evento delegado!
      gmSnap = await getSnap<GmSessionSnapshot>(gmCookie);
      const p1Snap = await getSnap<PlayerSessionSnapshot>(p1Cookie);
      const p2Snap = await getSnap<PlayerSessionSnapshot>(p2Cookie);

      expect(p1Snap.encounter!.combat.combatants.some((c) => c.id === "npc-focus-sr")).toBe(true);
      expect(p2Snap.encounter!.combat.combatants.some((c) => c.id === "npc-focus-sr")).toBe(false);
      expect(JSON.stringify(gmSnap.encounter!.combat.log)).toContain("Resistência 37");
      expect(JSON.stringify(p1Snap.encounter!.combat)).not.toContain("Resistência 37");
      expect(JSON.stringify(p1Snap.encounter!.combat)).not.toContain('"dc":37');
      expect(JSON.stringify(p1Snap.encounter!.combat)).not.toContain('"spellResistance":37');
      expect(JSON.stringify(p1Snap.events)).not.toContain("Resistência 37");
      expect(JSON.stringify(p1Snap.events)).not.toContain('"dc":37');
      expect(p1Snap.events.map((e) => e.summary).join(" | ")).not.toMatch(/\b37\b/);
      expect(JSON.stringify(p2Snap.events)).not.toContain("QaEnemy");
      expect(JSON.stringify(p2Snap.events)).not.toContain("npc-focus-sr");

      // 2) Regressão 5 em PG: P1 retoma controle, conjura Bola de Fogo em QaEnemy (RM37) + Ogro Sem RM (HP120),
      //    e GM mata QaEnemy via `gm_intervene` (`adjust_hp`, setHp: -10) durante a espera -> Ogro Sem RM sofre dano 1x!
      await revokeOrReclaimPcControlLease({
        userId: p1UserId,
        campaignId: camp.id,
        sessionId: sessId,
        leaseId: leaseRes.lease.id,
        action: "reclaim",
      });
      const [runRowPreFb] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.id, sessRow!.activeRunId!));
      const runPreFb = structuredClone(runRowPreFb!.data);
      runPreFb.combat.combatants.find((c) => c.id === hero1Id)!.usedStandard = false;
      await db
        .update(schema.gmEncounterRun)
        .set({ data: runPreFb, updatedAt: new Date() })
        .where(eq(schema.gmEncounterRun.id, runRowPreFb!.id));

      gmSnap = await getSnap<GmSessionSnapshot>(gmCookie);
      expect(
        (
          await sendCmd(p1Cookie, gmSnap.revision, {
            type: "combat_action",
            action: { type: "cast", actorId: hero1Id, spellId: "fireball", targetId: "npc-focus-sr" },
          })
        ).status,
      ).toBe(200);

      gmSnap = await getSnap<GmSessionSnapshot>(gmCookie);
      expect(gmSnap.encounter!.combat.interactiveRolls!.pending).toHaveLength(1);
      expect(gmSnap.encounter!.combat.combatants.find((c) => c.id === "npc-other-nosr")!.hp).toBe(120);

      // GM abate foco durante espera de RM -> reconciliação canônica liquida Bola de Fogo 1x no Ogro Sem RM!
      const interveneRes = await sendCmd(gmCookie, gmSnap.revision, {
        type: "gm_intervene",
        intervention: {
          kind: "adjust_hp",
          combatantId: "npc-focus-sr",
          setHp: -10,
          reason: "Foco abatido durante espera de RM",
        },
      });
      expect(interveneRes.status).toBe(200);

      gmSnap = await getSnap<GmSessionSnapshot>(gmCookie);
      expect(gmSnap.encounter!.combat.interactiveRolls!.pending).toHaveLength(0);
      expect(gmSnap.encounter!.combat.combatants.find((c) => c.id === "npc-other-nosr")!.hp).toBeLessThan(120);
      expect(
        gmSnap.encounter!.combat.combatants
          .find((c) => c.id === hero1Id)!
          .spells.find((s) => s.id === "fireball")!.remaining,
      ).toBe(1);
    });

    it("Regressão 4 em PG (2 contas Coop): exclusividade por target+actorKey (409 em opção concorrente sem renovar prazo), 2 jogadores simultâneos preservam filas e armadilha bloqueia avanço (409)", async () => {
      const createRes = await coopRootRoute.POST(
        nextReq("/api/coop", {
          method: "POST",
          cookie: p1Cookie,
          json: {
            key: randomUUID(),
            title: "Coop Regressao 4",
            alias: "LiderR4",
            classId: "rogue",
            settings: { version: 1, difficulty: "adventurer", startingLevel: 3 },
          },
        }),
      );
      expect(createRes.status).toBe(200);
      const { id: coopId } = (await createRes.json()) as { id: string };

      const joinReq = await coopIdRoute.POST(
        nextReq(`/api/coop/${coopId}`, {
          method: "POST",
          cookie: p2Cookie,
          json: { type: "request", alias: "AliadoR4" },
        }),
        { params: Promise.resolve({ id: coopId }) },
      );
      const { requestId } = (await joinReq.json()) as { requestId: string };

      const readState = async (cookie: string) => {
        const r = await coopIdRoute.GET(
          nextReq(`/api/coop/${coopId}`, { cookie }),
          { params: Promise.resolve({ id: coopId }) },
        );
        expect(r.status).toBe(200);
        return (await r.json()) as {
          revision: number;
          session: { id: string } | null;
          party: Array<{ id: string; ownerId?: string }>;
          progress: {
            exploration?: {
              pendingRolls?: Array<{ id: string; actorId: string; deadlineAtMs: number | null; version: number }>;
              resolvedRolls?: Array<{ id: string; actorId: string; status: string }>;
              pendingTrapRolls?: Array<{ id: string }>;
            };
          };
        };
      };
      const postCoop = async (cookie: string, command: Record<string, unknown>) => {
        const st = await readState(cookie);
        return coopIdRoute.POST(
          nextReq(`/api/coop/${coopId}`, {
            method: "POST",
            cookie,
            json: {
              command,
              key: randomUUID(),
              sessionId: st.session?.id ?? null,
              expectedRevision: st.revision,
            },
          }),
          { params: Promise.resolve({ id: coopId }) },
        );
      };

      expect((await postCoop(p1Cookie, { type: "invite", userId: p2UserId, requestId })).status).toBe(200);
      const listP2 = (await (await coopRootRoute.GET(nextReq("/api/coop", { cookie: p2Cookie }))).json()) as Array<{
        id: string;
        inviteId?: string;
        revision: number;
      }>;
      const invRow = listP2.find((x) => x.id === coopId)!;
      expect(
        (
          await coopIdRoute.POST(
            nextReq(`/api/coop/${coopId}`, {
              method: "POST",
              cookie: p2Cookie,
              json: {
                command: { type: "accept", inviteId: invRow.inviteId, classId: "fighter" },
                key: randomUUID(),
                sessionId: null,
                expectedRevision: invRow.revision,
              },
            }),
            { params: Promise.resolve({ id: coopId }) },
          )
        ).status,
      ).toBe(200);
      expect((await postCoop(p1Cookie, { type: "open" })).status).toBe(200);
      const stOpen = await readState(p1Cookie);
      expect(
        (
          await coopIdRoute.POST(
            nextReq(`/api/coop/${coopId}`, {
              method: "POST",
              cookie: p2Cookie,
              json: {
                command: { type: "join" },
                key: randomUUID(),
                sessionId: stOpen.session!.id,
                expectedRevision: stOpen.revision,
              },
            }),
            { params: Promise.resolve({ id: coopId }) },
          )
        ).status,
      ).toBe(200);
      expect((await postCoop(p1Cookie, { type: "roster", userIds: [p1UserId, p2UserId] })).status).toBe(200);

      const [rawRow] = await db.select().from(schema.campaign).where(eq(schema.campaign.id, coopId));
      const snap = structuredClone(rawRow!.snapshot) as { progress: Record<string, unknown> };
      snap.progress.phase = "chapter_complete";
      snap.progress.activeChapterId = FIRST_CHAPTER_ID;
      snap.progress.completedChapterIds = [FIRST_CHAPTER_ID];
      snap.progress.claimedRewards = {
        [FIRST_CHAPTER_ID]: {
          chapterId: FIRST_CHAPTER_ID,
          storyXpEach: 300,
          goldEach: 50,
          items: [],
          grantedAt: new Date().toISOString(),
        },
      };
      snap.progress.activeCombat = null;
      snap.progress.checkpoint = null;
      snap.progress.activeCombatVision = null;
      await db
        .update(schema.campaign)
        .set({ snapshot: snap as typeof rawRow.snapshot })
        .where(eq(schema.campaign.id, coopId));

      // 1) P1 solicita `inspect-caravan-seal`
      expect(
        (await postCoop(p1Cookie, { type: "explore-check", targetId: "caravan-wagon-marks", actionId: "inspect-caravan-seal" }))
          .status,
      ).toBe(200);
      const afterP1Req = await readState(p1Cookie);
      const p1Pending = afterP1Req.progress.exploration?.pendingRolls?.[0];
      expect(p1Pending).toBeDefined();
      const origDeadline = p1Pending!.deadlineAtMs;

      // 2) P1 tenta segunda opção concorrente `spot-wagon-tracks` no mesmo alvo -> rejeitado (409), 1º pedido e prazo intactos!
      const competing = await postCoop(p1Cookie, {
        type: "explore-check",
        targetId: "caravan-wagon-marks",
        actionId: "spot-wagon-tracks",
      });
      expect(competing.status).toBe(409);
      const afterCompeting = await readState(p1Cookie);
      expect(afterCompeting.progress.exploration?.pendingRolls).toHaveLength(1);
      expect(afterCompeting.progress.exploration!.pendingRolls![0]!.id).toBe(p1Pending!.id);
      expect(afterCompeting.progress.exploration!.pendingRolls![0]!.deadlineAtMs).toBe(origDeadline);

      // 3) P2 solicita sua própria perícia no mesmo alvo `once-per-hero` -> ambos coexistem (`pendingRolls.length === 2`)!
      expect(
        (await postCoop(p2Cookie, { type: "explore-check", targetId: "caravan-wagon-marks", actionId: "spot-wagon-tracks" }))
          .status,
      ).toBe(200);
      const withTwo = await readState(p1Cookie);
      expect(withTwo.progress.exploration?.pendingRolls).toHaveLength(2);

      // 4) Injeta armadilha pendente -> tentar avançar capítulo é bloqueado (409) e resolver P1 preserva armadilha + contabiliza P2!
      const [rawRow2] = await db.select().from(schema.campaign).where(eq(schema.campaign.id, coopId));
      const snapTrap = structuredClone(rawRow2!.snapshot) as unknown as {
        format: 1;
        roster: string[];
        progress: { exploration: Record<string, unknown> };
      };
      const p2HeroId = withTwo.party.find((h) => h.ownerId === p2UserId)!.id;
      snapTrap.progress.exploration.pendingTrapRolls = [
        {
          id: `roll:trap:caravan-wagon-marks:${p2HeroId}:needle:${p2HeroId}`,
          groupId: "trap:caravan-wagon-marks:needle",
          version: 1,
          schemaVersion: 1,
          kind: "save",
          subkind: "trap-save",
          actorId: p2HeroId,
          actorName: "AliadoR4",
          authorizedOwnerUserId: p2UserId,
          authorizedController: "player",
          dieSides: 20,
          dieCount: 1,
          bonus: 2,
          modifiers: [{ label: "Reflexos", value: 2 }],
          dc: 15,
          dcVisibility: "public",
          saveType: "ref",
          title: "Reflexos — Armadilha!",
          narrative: "Role Reflexos!",
          createdAtMs: Date.now(),
          availableAtMs: Date.now(),
          deadlineAtMs: Date.now() + 60_000,
          timeoutMs: 60_000,
          visibility: "public",
          blocksTurnProgression: true,
          status: "pending",
          continuation: {
            kind: "exploration-trap-save",
            targetId: "caravan-wagon-marks",
            actorKey: p2HeroId,
            trapId: "needle",
            trapName: "Agulha",
            characterId: p2HeroId,
            saveType: "ref",
            dc: 15,
            halfOnSave: true,
            evasionEligible: true,
            damageDice: "1d6",
            groupKey: "trap:caravan-wagon-marks:needle",
            seed: 8888,
          },
        },
      ];
      await db
        .update(schema.campaign)
        .set({ snapshot: snapTrap as unknown as typeof rawRow2.snapshot })
        .where(eq(schema.campaign.id, coopId));

      // Avançar capítulo com armadilha pendente -> 409!
      const bypassTry = await postCoop(p1Cookie, { type: "chapter", chapterId: "ch02-moinho-abandonado" });
      expect(bypassTry.status).toBe(409);

      // Resolver pedido de P1 preserva armadilha pendente e contabiliza P2 (pendente ou cancelado explicitamente, nunca sumido!)
      expect(
        (
          await postCoop(p1Cookie, {
            type: "explore-resolve-roll",
            rollRequestId: p1Pending!.id,
            expectedRollVersion: p1Pending!.version,
          })
        ).status,
      ).toBe(200);
      const afterP1Resolve = await readState(p1Cookie);
      expect(afterP1Resolve.progress.exploration?.pendingTrapRolls).toHaveLength(1);
      const p2Accounted =
        (afterP1Resolve.progress.exploration?.pendingRolls ?? []).filter((r) => r.actorId === p2HeroId).length +
        (afterP1Resolve.progress.exploration?.resolvedRolls ?? []).filter(
          (r) => r.actorId === p2HeroId && r.status === "cancelled",
        ).length;
      expect(p2Accounted).toBe(1);
    });
  },
);
