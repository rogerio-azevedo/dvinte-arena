import { createHash, randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GM_COPILOT_OAUTH_SCOPES, GM_COPILOT_SCOPES } from "@/lib/game/gm-copilot/scopes";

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

describe.skipIf(!HAS_QA_DB)(
  "Copiloto MCP — Fatia 3A (Condução Consultiva ao Vivo, Toggle por Sessão, 4 Views e ACL E2E)",
  () => {
    const ORIGIN = "http://localhost:3000";
    const RESOURCE = `${ORIGIN}/api/mcp`;
    const CLIENT_ID = `https://live-read-pilot-${randomUUID().slice(0, 8)}.example/oauth/client.json`;
    const REDIRECT_URI = "http://127.0.0.1:6278/oauth/callback";
    const GM_EMAIL = `gm.live3a.${randomUUID().slice(0, 8)}@dvinte.local`;
    const GM_PASS = "LiveRead!2026";
    const PLAYER_EMAIL = `player.live3a.${randomUUID().slice(0, 8)}@dvinte.local`;
    const PLAYER_PASS = "PlayerLive!2026";

    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let mcpRoutes: typeof import("@/app/api/mcp/route");
    let consentRoute: typeof import("@/app/api/mesa/conexoes-ia/consent/route");
    let revokeRoute: typeof import("@/app/api/mesa/conexoes-ia/revoke/route");
    let sessionCopilotRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/copilot/route");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");
    let prepStore: typeof import("@/lib/server/gm-campaign/prep-store");

    let gmUserId = "";
    let playerUserId = "";
    let gmCookie = "";
    let playerCookie = "";
    let pilotCampaignId = "";
    let otherCampaignId = "";
    let pilotSessionId = "";
    let otherSessionId = "";
    let publishedEncounterRevId = "";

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
      process.env.MCP_RATE_LIMIT_READ_PER_MIN = "200";

      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      authRoutes = await import("@/app/api/auth/[...all]/route");
      mcpRoutes = await import("@/app/api/mcp/route");
      consentRoute = await import("@/app/api/mesa/conexoes-ia/consent/route");
      revokeRoute = await import("@/app/api/mesa/conexoes-ia/revoke/route");
      sessionCopilotRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/copilot/route"
      );
      gmStore = await import("@/lib/server/gm-campaign/store");
      prepStore = await import("@/lib/server/gm-campaign/prep-store");

      const signUpGm = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/sign-up/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({ name: "Mestre Live 3A", email: GM_EMAIL, password: GM_PASS }),
        }),
      );
      expect(signUpGm.status).toBe(200);
      gmCookie = extractCookies(signUpGm);
      gmUserId = ((await signUpGm.json()) as { user: { id: string } }).user.id;

      const signUpPlayer = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/sign-up/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({
            name: "Jogador Live 3A",
            email: PLAYER_EMAIL,
            password: PLAYER_PASS,
          }),
        }),
      );
      expect(signUpPlayer.status).toBe(200);
      playerCookie = extractCookies(signUpPlayer);
      playerUserId = ((await signUpPlayer.json()) as { user: { id: string } }).user.id;

      process.env.MCP_PILOT_ALLOWLIST = gmUserId;
      process.env.GM_CAMPAIGN_ALLOWLIST = `${gmUserId},${playerUserId}`;

      const pilot = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha Piloto Live 3A",
        description: "Testes da Fatia 3A.",
        alias: "Mestre 3A",
      });
      pilotCampaignId = pilot.id;

      const other = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha Isolada Live 3A",
        description: "Não autorizada.",
        alias: "Mestre Isolado",
      });
      otherCampaignId = other.id;

      const invite = await gmStore.createGmInvite(gmUserId, pilotCampaignId, {
        expiresInHours: 24,
        maxUses: 3,
      });
      await gmStore.acceptGmInvite(playerUserId, "Jogador Live 3A", invite.token, {
        alias: "Lira",
        quickClassId: "ranger",
        quickLevel: 5,
        quickName: "Lira",
      });

      // Cria cena com pista oculta, armadilha oculta e notas privadas, e encontro publicado
      const scene = await prepStore.createCampaignScene(gmUserId, pilotCampaignId, {
        title: "Ponte das Brasas",
        kind: "exploration",
        sortOrder: 0,
        status: "ready",
        visibility: "gm-secret",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10, title: "Ponte" },
        npcIds: [],
        publicDescription: "A ponte de pedra se estende sobre a névoa quente.",
        gmNotes: "SEGREDO_LIVE_3A_PONTE",
        clues: [
          {
            id: "cl-1",
            title: "Runas de fogo",
            text: "SEGREDO_PISTA_RUNA",
            checkLabel: "Observar CD 15",
            revealed: false,
          },
        ],
        traps: [
          {
            id: "tr-1",
            name: "Fenda ígnea",
            cell: "6,4",
            trigger: "Peso no arco central",
            detectionDc: 16,
            saveOrSkill: "Reflexos CD 15",
            damageOrEffect: "2d6 fogo",
            hidden: true,
            triggered: false,
          },
        ],
        cues: [
          {
            id: "cu-1",
            label: "Fala",
            kind: "read-aloud",
            text: "Brasas flutuam sob os arcos rachados.",
          },
        ],
      });

      const encDraft = await gmStore.saveGmEncounterDraft(gmUserId, pilotCampaignId, {
        schemaVersion: 1,
        title: "Guardião das Brasas",
        objective: "Atravessar a ponte.",
        publicDescription: "",
        privateNotes: "SEGREDO_ENCONTRO_3A",
        mapPresetId: "blank:grid",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "u-fire",
            source: { kind: "srd", templateId: "hobgoblin-1st-level-warrior" },
            label: "Sentinela das Brasas",
            team: "monsters",
            control: "auto",
            position: { x: 8, y: 5 },
            hidden: false,
            wave: 1,
          },
          {
            unitId: "u-hidden",
            source: { kind: "srd", templateId: "wolf" },
            label: "Cão de Cinza Oculto",
            team: "monsters",
            control: "auto",
            position: { x: 9, y: 7 },
            hidden: true,
            wave: 2,
          },
        ],
      });
      const published = await gmStore.publishGmEncounter(gmUserId, pilotCampaignId, encDraft.id);
      publishedEncounterRevId = published.revisionId;

      const sPilot = await gmStore.openGmSession(gmUserId, pilotCampaignId, {
        title: "Sessão Piloto Live 3A",
      });
      pilotSessionId = sPilot.sessionId;
      await gmStore.executeGmSessionCommand(gmUserId, pilotCampaignId, pilotSessionId, {
        expectedRevision: 1,
        idempotencyKey: "live3a-load-scene",
        command: { type: "scene_load_planned", sceneId: scene.id },
      });

      const sOther = await gmStore.openGmSession(gmUserId, otherCampaignId, {
        title: "Sessão Outra Campanha",
      });
      otherSessionId = sOther.sessionId;

      // Recurso + Cliente OAuth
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

      await db.insert(schema.oauthClient).values({
        id: randomUUID(),
        clientId: CLIENT_ID,
        name: "Live 3A Inspector",
        uri: "https://live-read-pilot.example",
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
        clientId: CLIENT_ID,
        resourceId: RESOURCE,
        createdAt: new Date(),
      });
    });

    afterAll(() => {
      process.env.MCP_ENABLED = "false";
      process.env.MCP_LIVE_SESSION_ENABLED = "false";
      delete process.env.MCP_RATE_LIMIT_READ_PER_MIN;
    });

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
      scopes: string[],
      campaignIds: string[],
    ): Promise<{ accessToken: string }> {
      const verifier = randomBytes(32).toString("base64url");
      const challenge = pkceChallenge(verifier);
      const state = randomBytes(16).toString("hex");
      const scopeParam = ["openid", "offline_access", ...scopes].join(" ");

      const authzUrl = new URL(`${ORIGIN}/api/auth/oauth2/authorize`);
      authzUrl.searchParams.set("response_type", "code");
      authzUrl.searchParams.set("client_id", CLIENT_ID);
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
          headers: {
            host: "localhost:3000",
            "content-type": "application/json",
            origin: ORIGIN,
            "sec-fetch-site": "same-origin",
            cookie: gmCookie,
          },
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
            client_id: CLIENT_ID,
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

    it("garante fail-closed da flag, ACL GM-only no toggle, step-up cumulativo de session:read, 4 views ao vivo, desligamento automático no close_session e revogação instantânea", async () => {
      // 1) Jogador não pode consultar nem alterar o toggle de Copiloto da sessão
      const playerGetRes = await sessionCopilotRoute.GET(
        new Request(`${ORIGIN}/api/mesa/${pilotCampaignId}/sessoes/${pilotSessionId}/copilot`, {
          method: "GET",
          headers: { host: "localhost:3000", cookie: playerCookie },
        }),
        { params: Promise.resolve({ campaignId: pilotCampaignId, sessionId: pilotSessionId }) },
      );
      expect(playerGetRes.status).toBe(403);

      const playerPostRes = await sessionCopilotRoute.POST(
        new Request(`${ORIGIN}/api/mesa/${pilotCampaignId}/sessoes/${pilotSessionId}/copilot`, {
          method: "POST",
          headers: {
            host: "localhost:3000",
            origin: ORIGIN,
            "sec-fetch-site": "same-origin",
            "content-type": "application/json",
            cookie: playerCookie,
          },
          body: JSON.stringify({ readEnabled: true }),
        }),
        { params: Promise.resolve({ campaignId: pilotCampaignId, sessionId: pilotSessionId }) },
      );
      expect(playerPostRes.status).toBe(403);

      // 2) Token somente com campaign:read recebe 403 step-up cumulativo ao chamar list_active_sessions
      const { accessToken: readOnlyCampaignToken } = await runOAuthFlow(
        ["campaign:read"],
        [pilotCampaignId],
      );
      const stepUp = await callTool(readOnlyCampaignToken, "list_active_sessions", {
        campaignId: pilotCampaignId,
      });
      expect(stepUp.httpStatus).toBe(403);
      expect(stepUp.wwwAuth).toContain("session:read");
      expect(stepUp.wwwAuth).toContain("campaign:read");

      // 3) Token com campaign:read + session:read
      const { accessToken: liveToken } = await runOAuthFlow(
        ["campaign:read", "session:read"],
        [pilotCampaignId],
      );

      // 4) Flag MCP_LIVE_SESSION_ENABLED=false bloqueia fail-closed (503 / LIVE_SESSION_DISABLED)
      process.env.MCP_LIVE_SESSION_ENABLED = "false";
      const flagOffList = await callTool(liveToken, "list_active_sessions", {
        campaignId: pilotCampaignId,
      });
      expect(flagOffList.isError).toBe(true);
      expect(flagOffList.data.errorCode).toBe("LIVE_SESSION_DISABLED");

      const flagOffToggle = await sessionCopilotRoute.POST(
        new Request(`${ORIGIN}/api/mesa/${pilotCampaignId}/sessoes/${pilotSessionId}/copilot`, {
          method: "POST",
          headers: {
            host: "localhost:3000",
            origin: ORIGIN,
            "sec-fetch-site": "same-origin",
            "content-type": "application/json",
            cookie: gmCookie,
          },
          body: JSON.stringify({ readEnabled: true }),
        }),
        { params: Promise.resolve({ campaignId: pilotCampaignId, sessionId: pilotSessionId }) },
      );
      expect(flagOffToggle.status).toBe(503);
      process.env.MCP_LIVE_SESSION_ENABLED = "true";

      // 5) Com toggle desligado (default), list_active_sessions retorna [] e get_session_state recusa
      const listWhenOff = await callTool(liveToken, "list_active_sessions", {
        campaignId: pilotCampaignId,
      });
      expect(listWhenOff.isError).toBe(false);
      expect(listWhenOff.data.sessions).toEqual([]);

      const stateWhenOff = await callTool(liveToken, "get_session_state", {
        campaignId: pilotCampaignId,
        sessionId: pilotSessionId,
        view: "overview",
      });
      expect(stateWhenOff.isError).toBe(true);
      expect(stateWhenOff.data.errorCode).toBe("SESSION_COPILOT_DISABLED");

      // 6) Mestre liga o toggle na UI web
      const enableRes = await sessionCopilotRoute.POST(
        new Request(`${ORIGIN}/api/mesa/${pilotCampaignId}/sessoes/${pilotSessionId}/copilot`, {
          method: "POST",
          headers: {
            host: "localhost:3000",
            origin: ORIGIN,
            "sec-fetch-site": "same-origin",
            "content-type": "application/json",
            cookie: gmCookie,
          },
          body: JSON.stringify({ readEnabled: true, ttlHours: 4 }),
        }),
        { params: Promise.resolve({ campaignId: pilotCampaignId, sessionId: pilotSessionId }) },
      );
      expect(enableRes.status).toBe(200);
      const enableBody = (await enableRes.json()) as { readEnabled: boolean; expiresAt: string };
      expect(enableBody.readEnabled).toBe(true);
      expect(enableBody.expiresAt).toBeTruthy();

      // list_active_sessions agora retorna apenas a sessão habilitada
      const listWhenOn = await callTool(liveToken, "list_active_sessions", {
        campaignId: pilotCampaignId,
      });
      expect(listWhenOn.isError).toBe(false);
      const activeSessions = listWhenOn.data.sessions as Array<{ sessionId: string }>;
      expect(activeSessions).toHaveLength(1);
      expect(activeSessions[0]?.sessionId).toBe(pilotSessionId);

      // 7) View overview: cena, pistas, armadilhas, heróis com percepção/saves e aviso de dados não confiáveis
      const overviewRes = await callTool(liveToken, "get_session_state", {
        campaignId: pilotCampaignId,
        sessionId: pilotSessionId,
        view: "overview",
      });
      expect(overviewRes.isError).toBe(false);
      expect(overviewRes.data.untrustedDataNotice).toBeTruthy();
      expect(JSON.stringify(overviewRes.data)).toContain("SEGREDO_LIVE_3A_PONTE");
      expect(JSON.stringify(overviewRes.data)).toContain("SEGREDO_PISTA_RUNA");
      const overviewHeroes = overviewRes.data.heroes as Array<{
        name: string;
        perception: { spot: number | null; listen: number | null };
      }>;
      expect(overviewHeroes).toHaveLength(1);
      expect(overviewHeroes[0]?.name).toBe("Lira");
      expect(typeof overviewHeroes[0]?.perception.spot).toBe("number");

      // 8) View party_sheets: resumo completo compacto das fichas do grupo
      const sheetsRes = await callTool(liveToken, "get_session_state", {
        campaignId: pilotCampaignId,
        sessionId: pilotSessionId,
        view: "party_sheets",
      });
      expect(sheetsRes.isError).toBe(false);
      const sheets = sheetsRes.data.sheets as Array<{ name: string; ac: number; bab: number }>;
      expect(sheets).toHaveLength(1);
      expect(sheets[0]?.name).toBe("Lira");
      expect(sheets[0]?.ac).toBeGreaterThan(0);

      // 9) Inicia combate e testa view combat (com miniatura ASCII, hiddenUnits, sem dump de legalActions)
      const snapBeforeCombat = await gmStore.readGmSessionSnapshot(
        gmUserId,
        pilotCampaignId,
        pilotSessionId,
      );
      await gmStore.executeGmSessionCommand(gmUserId, pilotCampaignId, pilotSessionId, {
        expectedRevision: snapBeforeCombat.revision,
        idempotencyKey: "live3a-start-combat",
        command: { type: "start_encounter", revisionId: publishedEncounterRevId },
      });

      const combatRes = await callTool(liveToken, "get_session_state", {
        campaignId: pilotCampaignId,
        sessionId: pilotSessionId,
        view: "combat",
      });
      expect(combatRes.isError).toBe(false);
      expect(combatRes.data.inCombat).toBe(true);
      expect(combatRes.data.round).toBe(1);
      expect(typeof combatRes.data.asciiBoard).toBe("string");
      expect(Array.isArray(combatRes.data.hiddenUnits)).toBe(true);
      expect((combatRes.data.hiddenUnits as unknown[]).length).toBe(1);
      expect(combatRes.data.legalActions).toBeUndefined();

      // 10) View events incremental com cursor afterSeq
      const eventsPage1 = await callTool(liveToken, "get_session_state", {
        campaignId: pilotCampaignId,
        sessionId: pilotSessionId,
        view: "events",
        afterSeq: 0,
        limit: 20,
      });
      expect(eventsPage1.isError).toBe(false);
      const latestSeq = Number(eventsPage1.data.latestSeq);
      expect(latestSeq).toBeGreaterThan(0);

      const eventsDelta = await callTool(liveToken, "get_session_state", {
        campaignId: pilotCampaignId,
        sessionId: pilotSessionId,
        view: "events",
        afterSeq: latestSeq,
      });
      expect(eventsDelta.isError).toBe(false);
      expect(eventsDelta.data.events).toEqual([]);

      // 11) Snapshot de jogador NUNCA vaza eventos gm-secret nem menção ao Copiloto
      const playerSnap = await gmStore.readGmSessionSnapshot(
        playerUserId,
        pilotCampaignId,
        pilotSessionId,
      );
      expect(playerSnap.viewerRole).toBe("player");
      expect(JSON.stringify(playerSnap)).not.toContain("Copiloto ao vivo");
      expect(JSON.stringify(playerSnap)).not.toContain("SEGREDO_LIVE_3A_PONTE");
      expect(JSON.stringify(playerSnap)).not.toContain("Cão de Cinza Oculto");

      // 12) Isolamento cross-campaign: sessão de outra campanha é recusada
      const crossRes = await callTool(liveToken, "get_session_state", {
        campaignId: pilotCampaignId,
        sessionId: otherSessionId,
        view: "overview",
      });
      expect(crossRes.isError).toBe(true);
      expect(crossRes.data.errorCode).toBe("NOT_FOUND");

      // 13) Encerrar sessão (close_session) desliga automaticamente o acesso ao vivo
      const snapBeforeClose = await gmStore.readGmSessionSnapshot(
        gmUserId,
        pilotCampaignId,
        pilotSessionId,
      );
      await gmStore.executeGmSessionCommand(gmUserId, pilotCampaignId, pilotSessionId, {
        expectedRevision: snapBeforeClose.revision,
        idempotencyKey: "live3a-close-session",
        command: { type: "close_session" },
      });

      const listAfterClose = await callTool(liveToken, "list_active_sessions", {
        campaignId: pilotCampaignId,
      });
      expect(listAfterClose.isError).toBe(false);
      expect(listAfterClose.data.sessions).toEqual([]);

      const stateAfterClose = await callTool(liveToken, "get_session_state", {
        campaignId: pilotCampaignId,
        sessionId: pilotSessionId,
        view: "overview",
      });
      expect(stateAfterClose.isError).toBe(true);
      expect(stateAfterClose.data.errorCode).toBe("SESSION_COPILOT_DISABLED");

      // Reativar em sessão já encerrada retorna 409
      const enableClosedRes = await sessionCopilotRoute.POST(
        new Request(`${ORIGIN}/api/mesa/${pilotCampaignId}/sessoes/${pilotSessionId}/copilot`, {
          method: "POST",
          headers: {
            host: "localhost:3000",
            origin: ORIGIN,
            "sec-fetch-site": "same-origin",
            "content-type": "application/json",
            cookie: gmCookie,
          },
          body: JSON.stringify({ readEnabled: true }),
        }),
        { params: Promise.resolve({ campaignId: pilotCampaignId, sessionId: pilotSessionId }) },
      );
      expect(enableClosedRes.status).toBe(409);

      // 14) Revogação instantânea bloqueia o token imediatamente
      const revokeRes = await revokeRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/revoke`, {
          method: "POST",
          headers: {
            host: "localhost:3000",
            origin: ORIGIN,
            "sec-fetch-site": "same-origin",
            "content-type": "application/json",
            cookie: gmCookie,
          },
          body: JSON.stringify({ mode: "client", clientId: CLIENT_ID }),
        }),
      );
      expect(revokeRes.status).toBe(200);

      const afterRevoke = await callTool(liveToken, "list_active_sessions", {
        campaignId: pilotCampaignId,
      });
      expect(afterRevoke.isError).toBe(true);
      expect(afterRevoke.data.errorCode).toBe("GRANT_NOT_FOUND");
    });
  },
);
