import { createHash, randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GM_COPILOT_OAUTH_SCOPES, GM_COPILOT_SCOPES } from "@/lib/game/gm-copilot/scopes";
import { currentActor, getLegalActions } from "@/lib/rules/combat/engine";

const TEST_DB_URL =
  process.env.MCP_QA_DATABASE_URL?.trim() || process.env.WORLD_MAP_QA_DATABASE_URL?.trim();
const HAS_QA_DB = Boolean(TEST_DB_URL);

function isLoopbackUrl(raw: string): boolean {
  try {
    const h = new URL(raw).hostname.toLowerCase();
    return h === "localhost" || h === "127.0.0.1" || h === "::1";
  } catch {
    return false;
  }
}

function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

function extractCookies(response: Response): string {
  const setCookies = response.headers.getSetCookie?.() ?? [];
  return setCookies.map((c) => c.split(";")[0]!).join("; ");
}

function mergeCookies(base: string, response: Response): string {
  const map = new Map<string, string>();
  for (const part of base.split("; ")) {
    const idx = part.indexOf("=");
    if (idx > 0) map.set(part.slice(0, idx), part.slice(idx + 1));
  }
  const setCookies = response.headers.getSetCookie?.() ?? [];
  for (const raw of setCookies) {
    const kv = raw.split(";")[0]!;
    const idx = kv.indexOf("=");
    if (idx > 0) map.set(kv.slice(0, idx), kv.slice(idx + 1));
  }
  return Array.from(map.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

function extractSignedQueryFromUrl(location: string): string {
  const u = new URL(location, "http://localhost:3000");
  const params = u.searchParams;
  const names = new Set(params.getAll("ba_param"));
  const out = new URLSearchParams();
  for (const [k, v] of params.entries()) {
    if (k === "sig" || k === "ba_param" || names.has(k)) {
      out.append(k, v);
    }
  }
  return out.toString();
}

async function readInitialSseChunk(response: Response, waitMs = 250): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let collected = "";
  const deadline = Date.now() + waitMs;

  while (Date.now() < deadline) {
    const remaining = Math.max(10, deadline - Date.now());
    const result = await Promise.race([
      reader.read(),
      new Promise<{ done: true; value: undefined }>((resolve) =>
        setTimeout(() => resolve({ done: true, value: undefined }), remaining),
      ),
    ]);
    if (result.value) {
      collected += decoder.decode(result.value, { stream: true });
    }
    if (result.done) break;
  }

  await reader.cancel().catch(() => {});
  return collected;
}

describe.skipIf(!HAS_QA_DB)(
  "Copiloto MCP — Fatia 3C (Condução Delegada Multiplayer: Tharion + Criatura de Fogo + 2 Jogadores E2E)",
  () => {
    const ORIGIN = "http://localhost:3000";
    const RESOURCE = `${ORIGIN}/api/mcp`;
    const CLIENT_ID = `https://delegate-pilot-${randomUUID().slice(0, 8)}.example/oauth/client.json`;
    const OTHER_CLIENT_ID = `https://other-client-${randomUUID().slice(0, 8)}.example/oauth/client.json`;
    const REDIRECT_URI = "http://127.0.0.1:6280/oauth/callback";
    const GM_EMAIL = `gm.del3c.${randomUUID().slice(0, 8)}@dvinte.local`;
    const PLAYER1_EMAIL = `p1.del3c.${randomUUID().slice(0, 8)}@dvinte.local`;
    const PLAYER2_EMAIL = `p2.del3c.${randomUUID().slice(0, 8)}@dvinte.local`;
    const PASS = "Delegate3C!2026";

    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let mcpRoutes: typeof import("@/app/api/mcp/route");
    let consentRoute: typeof import("@/app/api/mesa/conexoes-ia/consent/route");
    let delegationRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/copilot-delegation/route");
    let delegationControlRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/copilot-delegation/[delegationId]/route");
    let streamModule: typeof import("@/lib/server/gm-campaign/stream");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");
    let grantsModule: typeof import("@/lib/server/gm-copilot/grants");

    let gmUserId = "";
    let p1UserId = "";
    let p2UserId = "";
    let gmCookie = "";
    let p1Cookie = "";
    let p2Cookie = "";
    let campaignId = "";
    let sessionId = "";
    let encounterRunId = "";
    let tharionId = "";
    let fireCreatureId = "";
    let p1HeroId = "";
    let p2HeroId = "";

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("MCP_QA_DATABASE_URL precisa apontar para Postgres loopback local.");
      }
      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.BETTER_AUTH_URL = ORIGIN;
      process.env.BETTER_AUTH_SECRET =
        process.env.BETTER_AUTH_SECRET || "qa-secret-disposable-at-least-32-chars-long-2026";
      process.env.MCP_RESOURCE_URL = RESOURCE;
      process.env.GM_CAMPAIGN_ENABLED = "true";
      process.env.MCP_ENABLED = "true";
      process.env.MCP_LIVE_SESSION_ENABLED = "true";
      process.env.MCP_DELEGATED_COMBAT_ENABLED = "true";
      process.env.MCP_RATE_LIMIT_READ_PER_MIN = "200";
      process.env.MCP_RATE_LIMIT_WRITE_PER_MIN = "200";

      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      authRoutes = await import("@/app/api/auth/[...all]/route");
      mcpRoutes = await import("@/app/api/mcp/route");
      consentRoute = await import("@/app/api/mesa/conexoes-ia/consent/route");
      delegationRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/copilot-delegation/route"
      );
      delegationControlRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/copilot-delegation/[delegationId]/route"
      );
      streamModule = await import("@/lib/server/gm-campaign/stream");
      gmStore = await import("@/lib/server/gm-campaign/store");
      grantsModule = await import("@/lib/server/gm-copilot/grants");

      // 1 Mestre + 2 Jogadores sintéticos
      for (const [email, name, assign] of [
        [GM_EMAIL, "Mestre 3C", (id: string, ck: string) => { gmUserId = id; gmCookie = ck; }],
        [PLAYER1_EMAIL, "Jogador Kael", (id: string, ck: string) => { p1UserId = id; p1Cookie = ck; }],
        [PLAYER2_EMAIL, "Jogadora Lira", (id: string, ck: string) => { p2UserId = id; p2Cookie = ck; }],
      ] as const) {
        const res = await authRoutes.POST(
          new Request(`${ORIGIN}/api/auth/sign-up/email`, {
            method: "POST",
            headers: { "content-type": "application/json", origin: ORIGIN },
            body: JSON.stringify({ name, email, password: PASS }),
          }),
        );
        expect(res.status).toBe(200);
        const ck = extractCookies(res);
        const id = ((await res.json()) as { user: { id: string } }).user.id;
        assign(id, ck);
      }

      process.env.MCP_PILOT_ALLOWLIST = gmUserId;
      process.env.GM_CAMPAIGN_ALLOWLIST = `${gmUserId},${p1UserId},${p2UserId}`;

      const camp = await gmStore.createGmCampaign(gmUserId, {
        title: "Piloto Sintético 3C — Altar das Cinzas",
        description: "Batalha sintética análoga a Tharion vs. Criatura de Fogo.",
        alias: "Mestre 3C",
      });
      campaignId = camp.id;

      const invite = await gmStore.createGmInvite(gmUserId, campaignId, {
        expiresInHours: 24,
        maxUses: 5,
      });
      await gmStore.acceptGmInvite(p1UserId, "Jogador Kael", invite.token, {
        alias: "Kael",
        quickClassId: "fighter",
        quickLevel: 5,
        quickName: "Kael",
      });
      await gmStore.acceptGmInvite(p2UserId, "Jogadora Lira", invite.token, {
        alias: "Lira",
        quickClassId: "ranger",
        quickLevel: 5,
        quickName: "Lira",
      });

      // Encontro com Tharion (NPC aliado sem ownerId) + Criatura de Fogo (inimigo)
      const encDraft = await gmStore.saveGmEncounterDraft(gmUserId, campaignId, {
        schemaVersion: 1,
        title: "Duelo no Altar das Cinzas",
        objective: "Conter a criatura de fogo sem perder aliados.",
        publicDescription: "As chamas cercam o altar.",
        privateNotes: "SEGREDO_3C_ALTAR",
        mapPresetId: "blank:grid",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "u-tharion",
            source: { kind: "srd", templateId: "hobgoblin-1st-level-warrior" },
            label: "Tharion (Aliado)",
            team: "party",
            control: "manual",
            position: { x: 5, y: 4 },
            hidden: false,
            wave: 1,
          },
          {
            unitId: "u-fire-creature",
            source: { kind: "srd", templateId: "ogre" },
            label: "Criatura de Fogo",
            team: "monsters",
            control: "auto",
            position: { x: 6, y: 4 },
            hidden: false,
            wave: 1,
          },
        ],
      });
      const published = await gmStore.publishGmEncounter(gmUserId, campaignId, encDraft.id);

      const sess = await gmStore.openGmSession(gmUserId, campaignId, {
        title: "Sessão Piloto 3C",
      });
      sessionId = sess.sessionId;

      await gmStore.executeGmSessionCommand(gmUserId, campaignId, sessionId, {
        expectedRevision: 1,
        idempotencyKey: "del3c-start-encounter",
        command: { type: "start_encounter", revisionId: published.revisionId },
      });

      // Resolve iniciativa interativa canônica antes da delegação de turno
      {
        let initSnap = await gmStore.readGmSessionSnapshot(gmUserId, campaignId, sessionId);
        for (const req of initSnap.encounter?.combat.interactiveRolls?.pending ?? []) {
          await gmStore.executeGmSessionCommand(
            req.authorizedOwnerUserId ?? gmUserId,
            campaignId,
            sessionId,
            {
              expectedRevision: initSnap.revision,
              idempotencyKey: `del3c-init-${req.id}`,
              command: {
                type: "combat_action",
                action: { type: "resolve-roll", actorId: req.actorId, rollRequestId: req.id },
              },
            },
          );
          initSnap = await gmStore.readGmSessionSnapshot(gmUserId, campaignId, sessionId);
        }
      }

      const [sessRow] = await db
        .select()
        .from(schema.gmSession)
        .where(eq(schema.gmSession.id, sessionId));
      encounterRunId = sessRow!.activeRunId!;

      const snap = await gmStore.readGmSessionSnapshot(gmUserId, campaignId, sessionId);
      const combatants = snap.encounter!.combat.combatants;
      tharionId = combatants.find((c) => c.name.includes("Tharion"))!.id;
      fireCreatureId = combatants.find((c) => c.name.includes("Criatura de Fogo"))!.id;
      p1HeroId = combatants.find((c) => c.ownerId === p1UserId)!.id;
      p2HeroId = combatants.find((c) => c.ownerId === p2UserId)!.id;

      // Configura recurso + 2 clientes OAuth
      const existingResource = await db
        .select()
        .from(schema.oauthResource)
        .where(eq(schema.oauthResource.identifier, RESOURCE));
      if (existingResource.length > 0) {
        await db
          .update(schema.oauthResource)
          .set({ allowedScopes: [...GM_COPILOT_SCOPES], updatedAt: new Date() })
          .where(eq(schema.oauthResource.identifier, RESOURCE));
      } else {
        await db.insert(schema.oauthResource).values({
          id: randomUUID(),
          identifier: RESOURCE,
          name: "DVinte MCP",
          allowedScopes: [...GM_COPILOT_SCOPES],
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }

      for (const [cid, name] of [
        [CLIENT_ID, "Piloto 3C Principal"],
        [OTHER_CLIENT_ID, "Outro Cliente Isolado"],
      ] as const) {
        await db.insert(schema.oauthClient).values({
          id: randomUUID(),
          clientId: cid,
          name,
          uri: "https://delegate-pilot.example",
          redirectUris: [REDIRECT_URI],
          grantTypes: ["authorization_code", "refresh_token"],
          responseTypes: ["code"],
          tokenEndpointAuthMethod: "none",
          requirePKCE: true,
          scopes: [...GM_COPILOT_OAUTH_SCOPES],
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        await db.insert(schema.oauthClientResource).values({
          id: randomUUID(),
          clientId: cid,
          resourceId: RESOURCE,
          createdAt: new Date(),
        });
      }
    });

    afterAll(() => {
      process.env.MCP_ENABLED = "false";
      process.env.MCP_LIVE_SESSION_ENABLED = "false";
      process.env.MCP_DELEGATED_COMBAT_ENABLED = "false";
      delete process.env.MCP_RATE_LIMIT_READ_PER_MIN;
      delete process.env.MCP_RATE_LIMIT_WRITE_PER_MIN;
    });

    function gmPostHeaders(cookie: string) {
      return {
        host: "localhost:3000",
        origin: ORIGIN,
        "sec-fetch-site": "same-origin",
        "content-type": "application/json",
        cookie,
      };
    }

    async function callMcpRpc(
      token: string | null,
      method: string,
      params: Record<string, unknown> = {},
    ): Promise<{ status: number; body: Record<string, unknown>; wwwAuth: string | null }> {
      const headers: Record<string, string> = {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      };
      if (token) headers.authorization = `Bearer ${token}`;
      const res = await mcpRoutes.POST(
        new Request(RESOURCE, {
          method: "POST",
          headers,
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: randomUUID(),
            method,
            params,
          }),
        }),
      );
      const text = await res.text();
      let body: Record<string, unknown> = {};
      if (res.headers.get("content-type")?.includes("text/event-stream")) {
        const dataLine = text
          .split(/\r?\n/)
          .filter((l) => l.startsWith("data:"))
          .pop();
        body = dataLine ? (JSON.parse(dataLine.slice(5).trim()) as Record<string, unknown>) : {};
      } else if (text) {
        body = JSON.parse(text) as Record<string, unknown>;
      }
      return { status: res.status, body, wwwAuth: res.headers.get("www-authenticate") };
    }

    async function callTool(
      token: string,
      name: string,
      args: Record<string, unknown>,
    ): Promise<{
      httpStatus: number;
      wwwAuth: string | null;
      isError: boolean;
      text: string;
      data: Record<string, unknown>;
    }> {
      const rpc = await callMcpRpc(token, "tools/call", { name, arguments: args });
      const result = rpc.body.result as
        | {
            isError?: boolean;
            content?: Array<{ type: string; text?: string }>;
            structuredContent?: Record<string, unknown>;
          }
        | undefined;
      return {
        httpStatus: rpc.status,
        wwwAuth: rpc.wwwAuth,
        isError: Boolean(result?.isError),
        text: result?.content?.[0]?.text ?? JSON.stringify(rpc.body),
        data: result?.structuredContent ?? {},
      };
    }

    async function runOAuthFlow(
      clientId: string,
      scopes: string[],
      campaignIds: string[],
    ): Promise<{ accessToken: string }> {
      const verifier = randomBytes(32).toString("base64url");
      const challenge = pkceChallenge(verifier);
      const state = randomBytes(16).toString("hex");
      const scopeParam = ["openid", "offline_access", ...scopes].join(" ");

      const authzUrl = new URL(`${ORIGIN}/api/auth/oauth2/authorize`);
      authzUrl.searchParams.set("response_type", "code");
      authzUrl.searchParams.set("client_id", clientId);
      authzUrl.searchParams.set("redirect_uri", REDIRECT_URI);
      authzUrl.searchParams.set("scope", scopeParam);
      authzUrl.searchParams.set("state", state);
      authzUrl.searchParams.set("code_challenge", challenge);
      authzUrl.searchParams.set("code_challenge_method", "S256");
      authzUrl.searchParams.set("resource", RESOURCE);
      authzUrl.searchParams.set("prompt", "consent");

      const authzRes = await authRoutes.GET(
        new Request(authzUrl.toString(), { method: "GET", headers: { cookie: gmCookie } }),
      );
      expect(authzRes.status).toBe(302);
      gmCookie = mergeCookies(gmCookie, authzRes);
      const oauthQuery = extractSignedQueryFromUrl(authzRes.headers.get("location")!);

      const consentRes = await consentRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/consent`, {
          method: "POST",
          headers: gmPostHeaders(gmCookie),
          body: JSON.stringify({ oauthQuery, campaignIds, scopes, ttlDays: 7 }),
        }),
      );
      expect(consentRes.status).toBe(200);
      const consentBody = (await consentRes.json()) as { acceptedScopeString: string };

      const oauthConsentRes = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/oauth2/consent`, {
          method: "POST",
          headers: { cookie: gmCookie, origin: ORIGIN, "content-type": "application/json" },
          body: JSON.stringify({
            accept: true,
            scope: consentBody.acceptedScopeString,
            oauth_query: oauthQuery,
          }),
        }),
      );
      expect(oauthConsentRes.status).toBe(200);
      const cbUrl = new URL(((await oauthConsentRes.json()) as { url: string }).url);
      const code = cbUrl.searchParams.get("code")!;

      const tokenRes = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/oauth2/token`, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            client_id: clientId,
            code,
            redirect_uri: REDIRECT_URI,
            code_verifier: verifier,
            resource: RESOURCE,
          }).toString(),
        }),
      );
      expect(tokenRes.status).toBe(200);
      const tokens = (await tokenRes.json()) as { access_token: string };
      return { accessToken: tokens.access_token };
    }

    /** Avança turnos de jogadores humanos até cair em um dos combatentes alvo. */
    async function advanceHumanTurnsUntil(targetIds: ReadonlySet<string>): Promise<{
      actorId: string;
      revision: number;
    }> {
      for (let guard = 0; guard < 12; guard += 1) {
        const snap = await gmStore.readGmSessionSnapshot(gmUserId, campaignId, sessionId);
        const actor = currentActor(snap.encounter!.combat);
        if (targetIds.has(actor.id)) {
          return { actorId: actor.id, revision: snap.revision };
        }
        const actingUserId = actor.ownerId ?? gmUserId;
        const legal = getLegalActions(snap.encounter!.combat, actor.id);
        const endTurn = legal.find((a) => a.type === "end-turn") ?? legal[0]!;
        await gmStore.executeGmSessionCommand(actingUserId, campaignId, sessionId, {
          expectedRevision: snap.revision,
          idempotencyKey: `human-turn-${snap.revision}-${guard}`,
          command: { type: "combat_action", action: endTurn },
        });
      }
      throw new Error("Não atingiu turno de combatente delegado dentro do limite.");
    }

    it("valida ciclo completo multiplayer da Fatia 3C: invariantes, step-up, legalidade estrita, percepção, idempotência, stopConditions sem rollback, fallback local, SSE GM-only, revogação e encerramento", async () => {
      // 1) Ambos os jogadores não podem ler nem ativar delegação (403)
      for (const playerCookie of [p1Cookie, p2Cookie]) {
        const pGet = await delegationRoute.GET(
          new Request(
            `${ORIGIN}/api/mesa/${campaignId}/sessoes/${sessionId}/copilot-delegation`,
            { method: "GET", headers: { host: "localhost:3000", cookie: playerCookie } },
          ),
          { params: Promise.resolve({ campaignId, sessionId }) },
        );
        expect(pGet.status).toBe(403);
      }

      // 2) Step-up cumulativo: token sem session:combat:delegate recebe 403 preservando escopos anteriores
      const { accessToken: noDelegateToken } = await runOAuthFlow(
        CLIENT_ID,
        ["campaign:read", "session:read", "session:propose"],
        [campaignId],
      );
      const stepUp = await callTool(noDelegateToken, "get_delegated_turn_context", {
        campaignId,
        sessionId,
        encounterRunId,
      });
      expect(stepUp.httpStatus).toBe(403);
      expect(stepUp.wwwAuth).toContain("session:combat:delegate");
      expect(stepUp.wwwAuth).toContain("session:read");
      expect(stepUp.wwwAuth).toContain("session:propose");

      // 3) Emite tokens para CLIENT_ID principal e OTHER_CLIENT_ID
      const { accessToken: delegateToken } = await runOAuthFlow(
        CLIENT_ID,
        ["campaign:read", "session:read", "session:combat:delegate"],
        [campaignId],
      );
      const { accessToken: otherClientToken } = await runOAuthFlow(
        OTHER_CLIENT_ID,
        ["campaign:read", "session:read", "session:combat:delegate"],
        [campaignId],
      );

      // 4) Flag fail-closed bloqueia criação e chamada MCP
      process.env.MCP_DELEGATED_COMBAT_ENABLED = "false";
      const flagOffWeb = await delegationRoute.POST(
        new Request(
          `${ORIGIN}/api/mesa/${campaignId}/sessoes/${sessionId}/copilot-delegation`,
          {
            method: "POST",
            headers: gmPostHeaders(gmCookie),
            body: JSON.stringify({
              allowedClientId: CLIENT_ID,
              delegatedCombatantIds: [tharionId],
              directive: { globalGoal: "Teste desligado." },
            }),
          },
        ),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(flagOffWeb.status).toBe(503);

      const flagOffMcp = await callTool(delegateToken, "get_delegated_turn_context", {
        campaignId,
        sessionId,
        encounterRunId,
      });
      expect(flagOffMcp.isError).toBe(true);
      expect(flagOffMcp.data.errorCode).toBe("DELEGATED_COMBAT_DISABLED");
      process.env.MCP_DELEGATED_COMBAT_ENABLED = "true";

      // 5) Tentativa de delegar qualquer herói de jogador (ownerId presente) é rejeitada no servidor (400)
      for (const heroId of [p1HeroId, p2HeroId]) {
        const badHeroDel = await delegationRoute.POST(
          new Request(
            `${ORIGIN}/api/mesa/${campaignId}/sessoes/${sessionId}/copilot-delegation`,
            {
              method: "POST",
              headers: gmPostHeaders(gmCookie),
              body: JSON.stringify({
                allowedClientId: CLIENT_ID,
                delegatedCombatantIds: [tharionId, heroId],
                directive: { globalGoal: "Tentativa inválida com herói de jogador." },
              }),
            },
          ),
          { params: Promise.resolve({ campaignId, sessionId }) },
        );
        expect(badHeroDel.status).toBe(400);
        expect(((await badHeroDel.json()) as { error: string }).error).toContain(
          "PLAYER_HERO_DELEGATION_FORBIDDEN",
        );
      }

      // 6) Mestre ativa delegação para Tharion (NPC aliado !ownerId) + Criatura de Fogo (inimigo)
      // com defaults travados: aooPolicy="auto_engine", visibilityPolicy="combatant_perception"
      const activateRes = await delegationRoute.POST(
        new Request(
          `${ORIGIN}/api/mesa/${campaignId}/sessoes/${sessionId}/copilot-delegation`,
          {
            method: "POST",
            headers: gmPostHeaders(gmCookie),
            body: JSON.stringify({
              allowedClientId: CLIENT_ID,
              delegatedCombatantIds: [tharionId, fireCreatureId],
              directive: {
                globalGoal:
                  "Combate genuíno no Altar das Cinzas. A Criatura de Fogo guarda o altar; Tharion segura a linha — risco real de queda para todos.",
                combatantDirectives: {
                  [tharionId]: {
                    roleIntent: "Proteger os heróis mantendo a linha de frente.",
                    tacticalGoals: ["Engajar a criatura de fogo"],
                    restrictions: ["Não abandonar os heróis"],
                    victoryConditions: ["Criatura de fogo derrotada"],
                    defeatOrRetreatConditions: ["Cair em combate"],
                    narrativeLimits: "Possibilidade real de derrota ou morte de Tharion.",
                  },
                },
                stopConditions: {
                  pauseIfCombatantHpPercentBelow: [],
                  pauseIfAnyHeroDown: { enabled: true, pauseSessionOnTrigger: false },
                  pauseAtRound: null,
                  pauseOnLastEnemy: { enabled: false, pauseSessionOnTrigger: false },
                },
                aooPolicy: "auto_engine",
                visibilityPolicy: "combatant_perception",
                maxActionsPerTurn: 6,
              },
              ttlMinutes: 60,
            }),
          },
        ),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(activateRes.status).toBe(200);
      const delegation = (await activateRes.json()) as { id: string; status: string };
      expect(delegation.status).toBe("active");

      // Outro cliente OAuth NÃO pode acessar delegação vinculada ao CLIENT_ID
      const otherClientCtx = await callTool(otherClientToken, "get_delegated_turn_context", {
        campaignId,
        sessionId,
        encounterRunId,
      });
      expect(otherClientCtx.isError).toBe(true);
      expect(otherClientCtx.data.errorCode).toBe("GRANT_NOT_FOUND");

      // get_session_state(view: "combat") expõe encounterRunId e copilotCapabilities.delegate === true
      const stateCombat = await callTool(delegateToken, "get_session_state", {
        campaignId,
        sessionId,
        view: "combat",
      });
      expect(stateCombat.isError).toBe(false);
      expect(stateCombat.data.encounterRunId).toBe(encounterRunId);
      expect((stateCombat.data.copilotCapabilities as { delegate: boolean }).delegate).toBe(true);

      // 7) SSE GM-only: Mestre recebe `event: delegation`; Jogadores recebem ZERO `event: delegation`
      const gmAbort = new AbortController();
      const gmStream = await streamModule.gmSessionStream(
        new Request(`${ORIGIN}/api/mesa/${campaignId}/sessoes/${sessionId}/stream`, {
          method: "GET",
          headers: { host: "localhost:3000", cookie: gmCookie },
          signal: gmAbort.signal,
        }),
        campaignId,
        sessionId,
      );
      const gmChunk = await readInitialSseChunk(gmStream, 250);
      gmAbort.abort();
      expect(gmChunk).toContain("event: delegation");
      expect(gmChunk).toContain(`active:${delegation.id}`);

      const p1Abort = new AbortController();
      const p1Stream = await streamModule.gmSessionStream(
        new Request(`${ORIGIN}/api/mesa/${campaignId}/sessoes/${sessionId}/stream`, {
          method: "GET",
          headers: { host: "localhost:3000", cookie: p1Cookie },
          signal: p1Abort.signal,
        }),
        campaignId,
        sessionId,
      );
      const p1Chunk = await readInitialSseChunk(p1Stream, 250);
      p1Abort.abort();
      expect(p1Chunk).not.toContain("event: delegation");
      expect(p1Chunk).not.toContain("event: proposals");

      // 8) Avança até o turno de Tharion ou Criatura de Fogo (jogadores agem em seus turnos)
      const delegatedSet = new Set([tharionId, fireCreatureId]);
      const turn1 = await advanceHumanTurnsUntil(delegatedSet);
      const actorId1 = turn1.actorId;
      const otherDelegatedId = actorId1 === tharionId ? fireCreatureId : tharionId;

      // Consulta turno delegado
      const ctx1 = await callTool(delegateToken, "get_delegated_turn_context", {
        campaignId,
        sessionId,
        encounterRunId,
      });
      expect(ctx1.isError).toBe(false);
      expect(ctx1.data.waitingForDelegatedActor).toBe(true);
      expect(ctx1.data.activeActorId).toBe(actorId1);
      expect(ctx1.data.aooPolicy).toBe("auto_engine");
      expect(ctx1.data.visibilityPolicy).toBe("combatant_perception");
      const legal1 = ctx1.data.legalActions as Array<{
        actionKey: string;
        type: string;
        description: string;
      }>;
      expect(legal1.length).toBeGreaterThan(0);

      // Ação fora do turno do outro combatente delegado -> NOT_COMBATANT_TURN
      const wrongTurnRes = await callTool(delegateToken, "execute_delegated_combat_action", {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: otherDelegatedId,
        expectedRevision: turn1.revision,
        idempotencyKey: "wrong-turn-1",
        actionKey: legal1[0]!.actionKey,
      });
      expect(wrongTurnRes.isError).toBe(true);
      expect(wrongTurnRes.data.errorCode).toBe("NOT_COMBATANT_TURN");

      // Ação ilegal (actionKey inexistente) -> ILLEGAL_ACTION sem alterar revisão
      const illegalRes = await callTool(delegateToken, "execute_delegated_combat_action", {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: actorId1,
        expectedRevision: turn1.revision,
        idempotencyKey: "illegal-action-1",
        actionKey: "attack:00000000000000",
      });
      expect(illegalRes.isError).toBe(true);
      expect(illegalRes.data.errorCode).toBe("ILLEGAL_ACTION");

      // Revisão obsoleta -> REVISION_CONFLICT
      const staleRevRes = await callTool(delegateToken, "execute_delegated_combat_action", {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: actorId1,
        expectedRevision: Math.max(1, turn1.revision - 1),
        idempotencyKey: "stale-rev-1",
        actionKey: legal1[0]!.actionKey,
      });
      expect(staleRevRes.isError).toBe(true);
      expect(staleRevRes.data.errorCode).toBe("REVISION_CONFLICT");

      // Executa ação legal real (ataque ou defesa/end-turn) pelo motor DVinte com nota privada
      const chosenAction =
        legal1.find((a) => a.type === "attack" || a.type === "full-attack") ??
        legal1.find((a) => a.type === "total-defense") ??
        legal1[0]!;
      const exec1 = await callTool(delegateToken, "execute_delegated_combat_action", {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: actorId1,
        expectedRevision: turn1.revision,
        idempotencyKey: "valid-del-action-1",
        actionKey: chosenAction.actionKey,
        tacticalNotePrivate: "NOTA_PRIVADA_3C_MANTER_POSICAO",
      });
      expect(exec1.isError).toBe(false);
      expect(exec1.data.executedByEngine).toBe(true);
      const revAfterExec1 = Number(exec1.data.newRevision);
      expect(revAfterExec1).toBe(turn1.revision + 1);

      // Replay idempotente devolve mesmo resultado sem reexecutar
      const exec1Replay = await callTool(delegateToken, "execute_delegated_combat_action", {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: actorId1,
        expectedRevision: turn1.revision,
        idempotencyKey: "valid-del-action-1",
        actionKey: chosenAction.actionKey,
        tacticalNotePrivate: "NOTA_PRIVADA_3C_MANTER_POSICAO",
      });
      expect(exec1Replay.isError).toBe(false);
      expect(exec1Replay.data.newRevision).toBe(revAfterExec1);

      // Payload divergente na mesma idempotencyKey -> IDEMPOTENCY_CONFLICT
      const exec1Conflict = await callTool(delegateToken, "execute_delegated_combat_action", {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: actorId1,
        expectedRevision: turn1.revision,
        idempotencyKey: "valid-del-action-1",
        actionKey: chosenAction.actionKey,
        tacticalNotePrivate: "OUTRA_NOTA_DIVERGENTE",
      });
      expect(exec1Conflict.isError).toBe(true);
      expect(exec1Conflict.data.errorCode).toBe("IDEMPOTENCY_CONFLICT");

      // Zero vazamento nos snapshots dos 2 jogadores (nem diretiva nem nota privada nem log de delegação)
      for (const uid of [p1UserId, p2UserId]) {
        const pSnap = await gmStore.readGmSessionSnapshot(uid, campaignId, sessionId);
        const serialized = JSON.stringify(pSnap);
        expect(serialized).not.toContain("NOTA_PRIVADA_3C_MANTER_POSICAO");
        expect(serialized).not.toContain("Delegado ·");
        expect(serialized).not.toContain("Possibilidade real de derrota");
        expect(serialized).not.toContain("SEGREDO_3C_ALTAR");
      }

      // 9) Fallback Motor Local (1 turno) quando IA fica indisponível — não revoga a delegação!
      const turnForFallback = await advanceHumanTurnsUntil(delegatedSet);
      const fallbackRes = await delegationControlRoute.POST(
        new Request(
          `${ORIGIN}/api/mesa/${campaignId}/sessoes/${sessionId}/copilot-delegation/${delegation.id}`,
          {
            method: "POST",
            headers: gmPostHeaders(gmCookie),
            body: JSON.stringify({ action: "fallback_local_turn" }),
          },
        ),
        {
          params: Promise.resolve({
            campaignId,
            sessionId,
            delegationId: delegation.id,
          }),
        },
      );
      expect(fallbackRes.status).toBe(200);
      const fallbackBody = (await fallbackRes.json()) as {
        fallbackExecuted: boolean;
        delegation: { status: string };
        newRevision: number;
      };
      expect(fallbackBody.fallbackExecuted).toBe(true);
      expect(fallbackBody.delegation.status).toBe("active");
      expect(fallbackBody.newRevision).toBeGreaterThan(turnForFallback.revision);

      // Chamada atrasada da IA usando revisão pré-fallback é rejeitada com segurança (REVISION_CONFLICT)
      const delayedCall = await callTool(delegateToken, "execute_delegated_combat_action", {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: turnForFallback.actorId,
        expectedRevision: turnForFallback.revision,
        idempotencyKey: "delayed-after-fallback-1",
        actionKey: legal1[0]!.actionKey,
      });
      expect(delayedCall.isError).toBe(true);
      expect(delayedCall.data.errorCode).toBe("REVISION_CONFLICT");

      // 10) stopConditions pós-ação (SEM ROLLBACK!) + pauseSessionOnTrigger: false vs true
      // Atualiza diretiva com gatilho pauseAtRound = 1 (pauseSessionOnTrigger: false)
      const updateStopRes = await delegationControlRoute.POST(
        new Request(
          `${ORIGIN}/api/mesa/${campaignId}/sessoes/${sessionId}/copilot-delegation/${delegation.id}`,
          {
            method: "POST",
            headers: gmPostHeaders(gmCookie),
            body: JSON.stringify({
              action: "update_directive",
              directive: {
                globalGoal: "Testar stopCondition pós-ação sem rollback.",
                stopConditions: {
                  pauseIfCombatantHpPercentBelow: [],
                  pauseIfAnyHeroDown: { enabled: false, pauseSessionOnTrigger: false },
                  pauseAtRound: { round: 1, pauseSessionOnTrigger: false },
                  pauseOnLastEnemy: { enabled: false, pauseSessionOnTrigger: false },
                },
                aooPolicy: "auto_engine",
                visibilityPolicy: "combatant_perception",
                maxActionsPerTurn: 6,
              },
            }),
          },
        ),
        {
          params: Promise.resolve({
            campaignId,
            sessionId,
            delegationId: delegation.id,
          }),
        },
      );
      expect(updateStopRes.status).toBe(200);

      const turnStop = await advanceHumanTurnsUntil(delegatedSet);
      const ctxStop = await callTool(delegateToken, "get_delegated_turn_context", {
        campaignId,
        sessionId,
        encounterRunId,
      });
      const endTurnAction = (
        ctxStop.data.legalActions as Array<{ actionKey: string; type: string }>
      ).find((a) => a.type === "end-turn")!;

      const execTriggersStop = await callTool(delegateToken, "execute_delegated_combat_action", {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: turnStop.actorId,
        expectedRevision: turnStop.revision,
        idempotencyKey: "trigger-stop-no-rollback-1",
        actionKey: endTurnAction.actionKey,
      });
      expect(execTriggersStop.isError).toBe(false);
      // Ação foi executada e persistida (sem rollback!), delegação pausou e sessão continuou aberta!
      expect(execTriggersStop.data.newRevision).toBe(turnStop.revision + 1);
      expect(execTriggersStop.data.delegationStatus).toBe("paused_for_gm");
      expect(execTriggersStop.data.sessionPaused).toBe(false);

      // Próxima tentativa enquanto pausada é bloqueada com DELEGATION_PAUSED
      const snapWhilePaused = await gmStore.readGmSessionSnapshot(
        gmUserId,
        campaignId,
        sessionId,
      );
      expect(snapWhilePaused.revision).toBe(turnStop.revision + 1);
      expect(snapWhilePaused.phase).toBe("combat");

      const blockedWhilePaused = await callTool(delegateToken, "execute_delegated_combat_action", {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: turnStop.actorId,
        expectedRevision: snapWhilePaused.revision,
        idempotencyKey: "blocked-while-paused-1",
        actionKey: endTurnAction.actionKey,
      });
      expect(blockedWhilePaused.isError).toBe(true);
      expect(blockedWhilePaused.data.errorCode).toBe("DELEGATION_PAUSED");

      // 11) Mestre revoga instantaneamente -> DELEGATION_INACTIVE
      const revokeRes = await delegationControlRoute.POST(
        new Request(
          `${ORIGIN}/api/mesa/${campaignId}/sessoes/${sessionId}/copilot-delegation/${delegation.id}`,
          {
            method: "POST",
            headers: gmPostHeaders(gmCookie),
            body: JSON.stringify({ action: "revoke" }),
          },
        ),
        {
          params: Promise.resolve({
            campaignId,
            sessionId,
            delegationId: delegation.id,
          }),
        },
      );
      expect(revokeRes.status).toBe(200);
      expect(((await revokeRes.json()) as { delegation: { status: string } }).delegation.status).toBe(
        "revoked",
      );

      // 12) Reativa delegação e encerra o encontro (finish_encounter) -> auto-completa delegação!
      const reactivateRes = await delegationRoute.POST(
        new Request(
          `${ORIGIN}/api/mesa/${campaignId}/sessoes/${sessionId}/copilot-delegation`,
          {
            method: "POST",
            headers: gmPostHeaders(gmCookie),
            body: JSON.stringify({
              allowedClientId: CLIENT_ID,
              delegatedCombatantIds: [fireCreatureId],
              directive: { globalGoal: "Reativada para validar auto-encerramento." },
            }),
          },
        ),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(reactivateRes.status).toBe(200);
      const del2 = (await reactivateRes.json()) as { id: string };

      const snapBeforeFinish = await gmStore.readGmSessionSnapshot(
        gmUserId,
        campaignId,
        sessionId,
      );
      await gmStore.executeGmSessionCommand(gmUserId, campaignId, sessionId, {
        expectedRevision: snapBeforeFinish.revision,
        idempotencyKey: "finish-encounter-3c",
        command: {
          type: "finish_encounter",
          outcome: "party_won",
          returnToScene: true,
        },
      });

      const [del2Row] = await db
        .select()
        .from(schema.gmCopilotCombatDelegation)
        .where(eq(schema.gmCopilotCombatDelegation.id, del2.id));
      expect(del2Row?.status).toBe("completed");
      expect(del2Row?.completedAt).not.toBeNull();

      // Limpeza operacional executa sem erros e reporta expiredDelegationsMarked
      const cleanup = await grantsModule.cleanupCopilotOperationalRows();
      expect(cleanup).toEqual(
        expect.objectContaining({
          expiredDelegationsMarked: expect.any(Number),
        }),
      );
    });
  },
);
