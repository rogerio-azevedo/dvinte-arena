import { createHash, randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SOUND_CATALOG } from "@/lib/audio/sound-catalog";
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
  "Copiloto MCP — Fatia 3B (Propostas Assistidas, Lotes, SSE GM-only, Staleness e Rascunho de Recap E2E)",
  () => {
    const ORIGIN = "http://localhost:3000";
    const RESOURCE = `${ORIGIN}/api/mcp`;
    const CLIENT_ID = `https://live-propose-pilot-${randomUUID().slice(0, 8)}.example/oauth/client.json`;
    const REDIRECT_URI = "http://127.0.0.1:6279/oauth/callback";
    const GM_EMAIL = `gm.live3b.${randomUUID().slice(0, 8)}@dvinte.local`;
    const GM_PASS = "LivePropose!2026";
    const PLAYER_EMAIL = `player.live3b.${randomUUID().slice(0, 8)}@dvinte.local`;
    const PLAYER_PASS = "Player3B!2026";

    const validLoopId =
      SOUND_CATALOG.find((s) => s.layer === "ambience")?.id ?? "loop-campfire";

    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let mcpRoutes: typeof import("@/app/api/mcp/route");
    let consentRoute: typeof import("@/app/api/mesa/conexoes-ia/consent/route");
    let sessionCopilotRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/copilot/route");
    let proposalsListRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/copilot-proposals/route");
    let proposalSingleRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/copilot-proposals/[proposalId]/route");
    let proposalBatchRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/copilot-proposals/batch/[batchId]/route");
    let recapDraftRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/recap-draft/route");
    let streamModule: typeof import("@/lib/server/gm-campaign/stream");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");
    let prepStore: typeof import("@/lib/server/gm-campaign/prep-store");
    let grantsModule: typeof import("@/lib/server/gm-copilot/grants");

    let gmUserId = "";
    let playerUserId = "";
    let gmCookie = "";
    let playerCookie = "";
    let pilotCampaignId = "";
    let pilotSessionId = "";
    let heroId = "";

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
      process.env.MCP_RATE_LIMIT_WRITE_PER_MIN = "200";

      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      authRoutes = await import("@/app/api/auth/[...all]/route");
      mcpRoutes = await import("@/app/api/mcp/route");
      consentRoute = await import("@/app/api/mesa/conexoes-ia/consent/route");
      sessionCopilotRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/copilot/route"
      );
      proposalsListRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/copilot-proposals/route"
      );
      proposalSingleRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/copilot-proposals/[proposalId]/route"
      );
      proposalBatchRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/copilot-proposals/batch/[batchId]/route"
      );
      recapDraftRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/recap-draft/route"
      );
      streamModule = await import("@/lib/server/gm-campaign/stream");
      gmStore = await import("@/lib/server/gm-campaign/store");
      prepStore = await import("@/lib/server/gm-campaign/prep-store");
      grantsModule = await import("@/lib/server/gm-copilot/grants");

      const signUpGm = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/sign-up/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({ name: "Mestre Live 3B", email: GM_EMAIL, password: GM_PASS }),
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
            name: "Jogador Live 3B",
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
        title: "Campanha Piloto Live 3B",
        description: "Testes da Fatia 3B.",
        alias: "Mestre 3B",
      });
      pilotCampaignId = pilot.id;

      const invite = await gmStore.createGmInvite(gmUserId, pilotCampaignId, {
        expiresInHours: 24,
        maxUses: 3,
      });
      await gmStore.acceptGmInvite(playerUserId, "Jogador Live 3B", invite.token, {
        alias: "Kael",
        quickClassId: "fighter",
        quickLevel: 5,
        quickName: "Kael",
      });

      const scene = await prepStore.createCampaignScene(gmUserId, pilotCampaignId, {
        title: "Santuário das Cinzas",
        kind: "exploration",
        sortOrder: 0,
        status: "ready",
        visibility: "gm-secret",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10, title: "Santuário" },
        npcIds: [],
        publicDescription: "Brasas frias cobrem o piso de basalto.",
        gmNotes: "SEGREDO_3B_SANTUARIO",
        clues: [
          {
            id: "clue-3b-1",
            title: "Inscrição antiga",
            text: "SEGREDO_INSCRICAO_3B",
            checkLabel: "Observar CD 14",
            revealed: false,
          },
        ],
        traps: [],
        cues: [],
      });

      const sPilot = await gmStore.openGmSession(gmUserId, pilotCampaignId, {
        title: "Sessão Piloto Live 3B",
      });
      pilotSessionId = sPilot.sessionId;
      await gmStore.executeGmSessionCommand(gmUserId, pilotCampaignId, pilotSessionId, {
        expectedRevision: 1,
        idempotencyKey: "live3b-load-scene",
        command: { type: "scene_load_planned", sceneId: scene.id },
      });

      const snap = await gmStore.readGmSessionSnapshot(
        gmUserId,
        pilotCampaignId,
        pilotSessionId,
      );
      heroId = snap.scene.party[0]!.id;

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
        name: "Live 3B Inspector",
        uri: "https://live-propose-pilot.example",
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
      delete process.env.MCP_RATE_LIMIT_WRITE_PER_MIN;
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

    function gmPostHeaders(cookie: string) {
      return {
        host: "localhost:3000",
        origin: ORIGIN,
        "sec-fetch-site": "same-origin",
        "content-type": "application/json",
        cookie,
      };
    }

    it("valida ciclo completo da Fatia 3B: step-up cumulativo, dry-run, fila privada, SSE GM-only, aprovação 1 clique, staleness, cancelamento, recap privado e encerramento", async () => {
      // 1) Jogador é bloqueado (403) em todas as rotas web de propostas e recap-draft
      const playerProposalsRes = await proposalsListRoute.GET(
        new Request(
          `${ORIGIN}/api/mesa/${pilotCampaignId}/sessoes/${pilotSessionId}/copilot-proposals`,
          { method: "GET", headers: { host: "localhost:3000", cookie: playerCookie } },
        ),
        { params: Promise.resolve({ campaignId: pilotCampaignId, sessionId: pilotSessionId }) },
      );
      expect(playerProposalsRes.status).toBe(403);

      const playerRecapDraftRes = await recapDraftRoute.GET(
        new Request(
          `${ORIGIN}/api/mesa/${pilotCampaignId}/sessoes/${pilotSessionId}/recap-draft`,
          { method: "GET", headers: { host: "localhost:3000", cookie: playerCookie } },
        ),
        { params: Promise.resolve({ campaignId: pilotCampaignId, sessionId: pilotSessionId }) },
      );
      expect(playerRecapDraftRes.status).toBe(403);

      // 2) Token apenas com campaign:read + session:read recebe 403 step-up cumulativo ao propor
      const { accessToken: readOnlyToken } = await runOAuthFlow(
        ["campaign:read", "session:read"],
        [pilotCampaignId],
      );
      const stepUpRes = await callTool(readOnlyToken, "propose_session_action", {
        campaignId: pilotCampaignId,
        sessionId: pilotSessionId,
        expectedRevision: 2,
        idempotencyKey: "stepup-check-1",
        items: [
          {
            command: {
              type: "gm_read_aloud_card",
              heading: "Abertura",
              text: "O vento sopra pelas colunas.",
            },
            safetySummary: "Cartão narrativo privado.",
          },
        ],
      });
      expect(stepUpRes.httpStatus).toBe(403);
      expect(stepUpRes.wwwAuth).toContain("session:propose");
      expect(stepUpRes.wwwAuth).toContain("session:read");
      expect(stepUpRes.wwwAuth).toContain("campaign:read");

      // 3) Token com campaign:read + session:read + session:propose
      const { accessToken: proposeToken } = await runOAuthFlow(
        ["campaign:read", "session:read", "session:propose"],
        [pilotCampaignId],
      );

      // Com apenas leitura ligada (proposeEnabled=false), propor é bloqueado
      await sessionCopilotRoute.POST(
        new Request(`${ORIGIN}/api/mesa/${pilotCampaignId}/sessoes/${pilotSessionId}/copilot`, {
          method: "POST",
          headers: gmPostHeaders(gmCookie),
          body: JSON.stringify({ readEnabled: true, proposeEnabled: false }),
        }),
        { params: Promise.resolve({ campaignId: pilotCampaignId, sessionId: pilotSessionId }) },
      );

      const snap0 = await gmStore.readGmSessionSnapshot(
        gmUserId,
        pilotCampaignId,
        pilotSessionId,
      );
      const propWhenDisabled = await callTool(proposeToken, "propose_session_action", {
        campaignId: pilotCampaignId,
        sessionId: pilotSessionId,
        expectedRevision: snap0.revision,
        idempotencyKey: "prop-disabled-1",
        items: [
          {
            command: {
              type: "gm_read_aloud_card",
              heading: "Teste",
              text: "Bloqueado sem toggle.",
            },
            safetySummary: "Cartão privado.",
          },
        ],
      });
      expect(propWhenDisabled.isError).toBe(true);
      expect(propWhenDisabled.data.errorCode).toBe("SESSION_COPILOT_DISABLED");

      // 4) Mestre liga proposeEnabled=true (garante readEnabled=true)
      const enableProposeRes = await sessionCopilotRoute.POST(
        new Request(`${ORIGIN}/api/mesa/${pilotCampaignId}/sessoes/${pilotSessionId}/copilot`, {
          method: "POST",
          headers: gmPostHeaders(gmCookie),
          body: JSON.stringify({ proposeEnabled: true, ttlHours: 4 }),
        }),
        { params: Promise.resolve({ campaignId: pilotCampaignId, sessionId: pilotSessionId }) },
      );
      expect(enableProposeRes.status).toBe(200);
      const enableBody = (await enableProposeRes.json()) as {
        readEnabled: boolean;
        proposeEnabled: boolean;
      };
      expect(enableBody.readEnabled).toBe(true);
      expect(enableBody.proposeEnabled).toBe(true);

      // get_session_state agora expõe copilotCapabilities.propose === true
      const stateCheck = await callTool(proposeToken, "get_session_state", {
        campaignId: pilotCampaignId,
        sessionId: pilotSessionId,
        view: "overview",
      });
      expect(stateCheck.isError).toBe(false);
      expect(
        (stateCheck.data.copilotCapabilities as { propose: boolean }).propose,
      ).toBe(true);

      // 5) Dry-run rejeita soundId / clueId inválidos e posição fora do mapa SEM gravar na fila
      const badDryRun = await callTool(proposeToken, "propose_session_action", {
        campaignId: pilotCampaignId,
        sessionId: pilotSessionId,
        expectedRevision: snap0.revision,
        idempotencyKey: "bad-dry-run-1",
        items: [
          {
            command: {
              type: "soundboard_set_loops",
              loops: ["som-inexistente-999"],
            },
            safetySummary: "Teste dry-run inválido.",
          },
        ],
      });
      expect(badDryRun.isError).toBe(true);
      expect(badDryRun.data.errorCode).toBe("PROPOSAL_DRY_RUN_FAILED");

      // 6) Enfileira 1 proposta simples (gm_read_aloud_card) + 1 pacote correlacionado (batchId, 3 itens)
      const cardRes = await callTool(proposeToken, "propose_session_action", {
        campaignId: pilotCampaignId,
        sessionId: pilotSessionId,
        expectedRevision: snap0.revision,
        idempotencyKey: "card-proposal-1",
        items: [
          {
            command: {
              type: "gm_read_aloud_card",
              heading: "A Entrada do Santuário",
              text: "O ar cheira a cinzas antigas e ferro aquecido.",
            },
            safetySummary: "Texto sugerido para o Mestre ler em voz alta (só GM).",
          },
        ],
      });
      expect(cardRes.isError).toBe(false);
      expect(cardRes.data.executed).toBe(false);
      expect(cardRes.data.visibleToPlayers).toBe(false);
      const cardProposalId = (cardRes.data.proposals as Array<{ proposalId: string }>)[0]!
        .proposalId;

      // Replay idempotente devolve mesmo proposalId
      const cardReplay = await callTool(proposeToken, "propose_session_action", {
        campaignId: pilotCampaignId,
        sessionId: pilotSessionId,
        expectedRevision: snap0.revision,
        idempotencyKey: "card-proposal-1",
        items: [
          {
            command: {
              type: "gm_read_aloud_card",
              heading: "A Entrada do Santuário",
              text: "O ar cheira a cinzas antigas e ferro aquecido.",
            },
            safetySummary: "Texto sugerido para o Mestre ler em voz alta (só GM).",
          },
        ],
      });
      expect(cardReplay.isError).toBe(false);
      expect(
        (cardReplay.data.proposals as Array<{ proposalId: string }>)[0]!.proposalId,
      ).toBe(cardProposalId);

      // Conflito de idempotência com payload diferente
      const cardConflict = await callTool(proposeToken, "propose_session_action", {
        campaignId: pilotCampaignId,
        sessionId: pilotSessionId,
        expectedRevision: snap0.revision,
        idempotencyKey: "card-proposal-1",
        items: [
          {
            command: {
              type: "gm_read_aloud_card",
              heading: "Payload alterado",
              text: "Texto diferente com mesma chave.",
            },
            safetySummary: "Conflito esperado.",
          },
        ],
      });
      expect(cardConflict.isError).toBe(true);
      expect(cardConflict.data.errorCode).toBe("IDEMPOTENCY_CONFLICT");

      // Pacote correlacionado de cena (3 itens: som + iluminação + teste real de perícia)
      const batchRes = await callTool(proposeToken, "propose_session_action", {
        campaignId: pilotCampaignId,
        sessionId: pilotSessionId,
        expectedRevision: snap0.revision,
        idempotencyKey: "batch-scene-1",
        batchTitle: "Clima do Santuário + Observar",
        items: [
          {
            command: {
              type: "soundboard_set_loops",
              loops: [validLoopId],
              volume: 0.55,
            },
            safetySummary: "Liga áudio ambiente do santuário.",
          },
          {
            command: {
              type: "vision_configure",
              ambientLight: "dim",
            },
            safetySummary: "Escurece iluminação para penumbra.",
          },
          {
            command: {
              type: "roll_check",
              check: {
                mode: "skill",
                targetId: heroId,
                skillId: "spot",
                dc: 14,
                sourceLabel: "Runas sob as cinzas",
                visibility: "gm-secret",
              },
            },
            safetySummary: "Pede teste real de Observar CD 14 pelo motor (oculto).",
          },
        ],
      });
      expect(batchRes.isError).toBe(false);
      const batchId = String(batchRes.data.batchId);
      const batchProposals = batchRes.data.proposals as Array<{ proposalId: string }>;
      expect(batchProposals).toHaveLength(3);

      // 7) SSE GM-only: Mestre recebe `event: proposals`; Jogador NÃO recebe `event: proposals`
      const gmStreamAbort = new AbortController();
      const gmStreamRes = await streamModule.gmSessionStream(
        new Request(`${ORIGIN}/api/mesa/${pilotCampaignId}/sessoes/${pilotSessionId}/stream`, {
          method: "GET",
          headers: { host: "localhost:3000", cookie: gmCookie },
          signal: gmStreamAbort.signal,
        }),
        pilotCampaignId,
        pilotSessionId,
      );
      expect(gmStreamRes.status).toBe(200);
      const gmChunk = await readInitialSseChunk(gmStreamRes, 250);
      gmStreamAbort.abort();
      expect(gmChunk).toContain(`data: ${snap0.revision}`);
      expect(gmChunk).toContain("event: proposals");
      expect(gmChunk).toContain("data: 4:");

      const playerStreamAbort = new AbortController();
      const playerStreamRes = await streamModule.gmSessionStream(
        new Request(`${ORIGIN}/api/mesa/${pilotCampaignId}/sessoes/${pilotSessionId}/stream`, {
          method: "GET",
          headers: { host: "localhost:3000", cookie: playerCookie },
          signal: playerStreamAbort.signal,
        }),
        pilotCampaignId,
        pilotSessionId,
      );
      expect(playerStreamRes.status).toBe(200);
      const playerChunk = await readInitialSseChunk(playerStreamRes, 250);
      playerStreamAbort.abort();
      expect(playerChunk).toContain(`data: ${snap0.revision}`);
      expect(playerChunk).not.toContain("event: proposals");

      // Jogador não vê nada das propostas no snapshot
      const playerSnapBefore = await gmStore.readGmSessionSnapshot(
        playerUserId,
        pilotCampaignId,
        pilotSessionId,
      );
      expect(playerSnapBefore.scene.activeAmbientLoops).not.toContain(validLoopId);

      // 8) Aprovação em 1 clique do cartão narrativo + replay idempotente
      const approveCardRes = await proposalSingleRoute.POST(
        new Request(
          `${ORIGIN}/api/mesa/${pilotCampaignId}/sessoes/${pilotSessionId}/copilot-proposals/${cardProposalId}`,
          {
            method: "POST",
            headers: gmPostHeaders(gmCookie),
            body: JSON.stringify({ action: "approve" }),
          },
        ),
        {
          params: Promise.resolve({
            campaignId: pilotCampaignId,
            sessionId: pilotSessionId,
            proposalId: cardProposalId,
          }),
        },
      );
      expect(approveCardRes.status).toBe(200);
      const approveCardBody = (await approveCardRes.json()) as {
        proposal: { status: string };
      };
      expect(approveCardBody.proposal.status).toBe("approved");

      const approveCardAgain = await proposalSingleRoute.POST(
        new Request(
          `${ORIGIN}/api/mesa/${pilotCampaignId}/sessoes/${pilotSessionId}/copilot-proposals/${cardProposalId}`,
          {
            method: "POST",
            headers: gmPostHeaders(gmCookie),
            body: JSON.stringify({ action: "approve" }),
          },
        ),
        {
          params: Promise.resolve({
            campaignId: pilotCampaignId,
            sessionId: pilotSessionId,
            proposalId: cardProposalId,
          }),
        },
      );
      expect(approveCardAgain.status).toBe(200);
      expect(((await approveCardAgain.json()) as { alreadyResolved?: boolean }).alreadyResolved).toBe(
        true,
      );

      // Aprova pacote excluindo o 3º item (executa 2 comandos no motor e descarta 1)
      const excludeId = batchProposals[2]!.proposalId;
      const approveBatchRes = await proposalBatchRoute.POST(
        new Request(
          `${ORIGIN}/api/mesa/${pilotCampaignId}/sessoes/${pilotSessionId}/copilot-proposals/batch/${batchId}`,
          {
            method: "POST",
            headers: gmPostHeaders(gmCookie),
            body: JSON.stringify({
              action: "approve",
              excludeProposalIds: [excludeId],
            }),
          },
        ),
        {
          params: Promise.resolve({
            campaignId: pilotCampaignId,
            sessionId: pilotSessionId,
            batchId,
          }),
        },
      );
      expect(approveBatchRes.status).toBe(200);
      const approveBatchBody = (await approveBatchRes.json()) as {
        approvedCount: number;
        rejectedCount: number;
      };
      expect(approveBatchBody.approvedCount).toBe(2);
      expect(approveBatchBody.rejectedCount).toBe(1);

      const snapAfterBatch = await gmStore.readGmSessionSnapshot(
        gmUserId,
        pilotCampaignId,
        pilotSessionId,
      );
      expect(snapAfterBatch.scene.activeAmbientLoops).toContain(validLoopId);
      expect(snapAfterBatch.scene.gmVisionState?.ambientLight).toBe("dim");
      expect(snapAfterBatch.revision).toBeGreaterThan(snap0.revision);

      // 9) Staleness: strict_revision bloqueia após avanço; soft_warn exige confirmStale=true
      const strictProp = await callTool(proposeToken, "propose_session_action", {
        campaignId: pilotCampaignId,
        sessionId: pilotSessionId,
        expectedRevision: snapAfterBatch.revision,
        idempotencyKey: "strict-clue-1",
        items: [
          {
            command: {
              type: "gm_scene_clue_reveal",
              clueId: "clue-3b-1",
              revealed: true,
            },
            safetySummary: "Revela inscrição antiga aos jogadores.",
          },
        ],
      });
      expect(strictProp.isError).toBe(false);
      const strictId = (strictProp.data.proposals as Array<{ proposalId: string }>)[0]!.proposalId;

      const softProp = await callTool(proposeToken, "propose_session_action", {
        campaignId: pilotCampaignId,
        sessionId: pilotSessionId,
        expectedRevision: snapAfterBatch.revision,
        idempotencyKey: "soft-note-1",
        items: [
          {
            command: {
              type: "gm_log_manual_effect",
              title: "Calor crescente",
              summary: "A sala começa a esquentar lentamente.",
              visibility: "gm-secret",
            },
            safetySummary: "Anotação privada do mestre.",
          },
        ],
      });
      expect(softProp.isError).toBe(false);
      const softId = (softProp.data.proposals as Array<{ proposalId: string }>)[0]!.proposalId;

      // Avança revisão da mesa manualmente
      await gmStore.executeGmSessionCommand(gmUserId, pilotCampaignId, pilotSessionId, {
        expectedRevision: snapAfterBatch.revision,
        idempotencyKey: "manual-advance-1",
        command: {
          type: "gm_log_manual_effect",
          title: "Turno avançou",
          summary: "Evento manual para avançar revisão.",
          visibility: "gm-secret",
        },
      });

      // strict_revision bloqueia com 409 STALE_PROPOSAL
      const strictFail = await proposalSingleRoute.POST(
        new Request(
          `${ORIGIN}/api/mesa/${pilotCampaignId}/sessoes/${pilotSessionId}/copilot-proposals/${strictId}`,
          {
            method: "POST",
            headers: gmPostHeaders(gmCookie),
            body: JSON.stringify({ action: "approve", confirmStale: true }),
          },
        ),
        {
          params: Promise.resolve({
            campaignId: pilotCampaignId,
            sessionId: pilotSessionId,
            proposalId: strictId,
          }),
        },
      );
      expect(strictFail.status).toBe(409);
      expect(((await strictFail.json()) as { error: string }).error).toContain("STALE_PROPOSAL");

      // soft_warn sem confirmStale retorna 409 SOFT_WARN_CONFIRM_REQUIRED; com confirmStale=true aplica
      const softNeedConfirm = await proposalSingleRoute.POST(
        new Request(
          `${ORIGIN}/api/mesa/${pilotCampaignId}/sessoes/${pilotSessionId}/copilot-proposals/${softId}`,
          {
            method: "POST",
            headers: gmPostHeaders(gmCookie),
            body: JSON.stringify({ action: "approve" }),
          },
        ),
        {
          params: Promise.resolve({
            campaignId: pilotCampaignId,
            sessionId: pilotSessionId,
            proposalId: softId,
          }),
        },
      );
      expect(softNeedConfirm.status).toBe(409);
      expect(((await softNeedConfirm.json()) as { error: string }).error).toContain(
        "SOFT_WARN_CONFIRM_REQUIRED",
      );

      const softConfirmed = await proposalSingleRoute.POST(
        new Request(
          `${ORIGIN}/api/mesa/${pilotCampaignId}/sessoes/${pilotSessionId}/copilot-proposals/${softId}`,
          {
            method: "POST",
            headers: gmPostHeaders(gmCookie),
            body: JSON.stringify({ action: "approve", confirmStale: true }),
          },
        ),
        {
          params: Promise.resolve({
            campaignId: pilotCampaignId,
            sessionId: pilotSessionId,
            proposalId: softId,
          }),
        },
      );
      expect(softConfirmed.status).toBe(200);

      // 10) cancel_session_proposal cancela proposta pendente e recusa cancelar já aprovada
      const cancelPending = await callTool(proposeToken, "cancel_session_proposal", {
        campaignId: pilotCampaignId,
        sessionId: pilotSessionId,
        proposalId: strictId,
        idempotencyKey: "cancel-strict-1",
      });
      expect(cancelPending.isError).toBe(false);
      expect(cancelPending.data.status).toBe("superseded");

      const cancelApproved = await callTool(proposeToken, "cancel_session_proposal", {
        campaignId: pilotCampaignId,
        sessionId: pilotSessionId,
        proposalId: cardProposalId,
        idempotencyKey: "cancel-approved-1",
      });
      expect(cancelApproved.isError).toBe(true);

      // 11) Rascunho privado de recap pós-sessão (100% invisível aos jogadores)
      const recapRes = await callTool(proposeToken, "create_session_recap_draft", {
        campaignId: pilotCampaignId,
        sessionId: pilotSessionId,
        idempotencyKey: "recap-draft-1",
        recap: {
          summaryPublic: "O grupo alcançou o Santuário das Cinzas e percebeu calor incomum.",
          gmNotes: "SEGREDO_RECAP_3B_THARION",
          decisions: ["Optaram por investigar em silêncio."],
          worldChanges: ["A chama do altar despertou."],
          nextSessionHook: "A criatura de fogo emerge na próxima sessão.",
          updateWhereWeAre: "Diante do altar no Santuário das Cinzas.",
        },
      });
      expect(recapRes.isError).toBe(false);
      expect(recapRes.data.published).toBe(false);
      expect(recapRes.data.visibleToPlayers).toBe(false);
      const draftId = String(recapRes.data.draftId);

      // Jogadores não veem nenhum recap publicado
      const playerRecaps = await prepStore.listSessionRecaps(
        playerUserId,
        pilotCampaignId,
        pilotSessionId,
      );
      expect(playerRecaps).toEqual([]);

      // Mestre lista e marca o rascunho como carregado no SessionWrapUpModal
      const gmDraftsRes = await recapDraftRoute.GET(
        new Request(
          `${ORIGIN}/api/mesa/${pilotCampaignId}/sessoes/${pilotSessionId}/recap-draft`,
          { method: "GET", headers: { host: "localhost:3000", cookie: gmCookie } },
        ),
        { params: Promise.resolve({ campaignId: pilotCampaignId, sessionId: pilotSessionId }) },
      );
      expect(gmDraftsRes.status).toBe(200);
      const gmDrafts = ((await gmDraftsRes.json()) as { drafts: Array<{ id: string }> }).drafts;
      expect(gmDrafts.some((d) => d.id === draftId)).toBe(true);

      const markLoadedRes = await recapDraftRoute.POST(
        new Request(
          `${ORIGIN}/api/mesa/${pilotCampaignId}/sessoes/${pilotSessionId}/recap-draft`,
          {
            method: "POST",
            headers: gmPostHeaders(gmCookie),
            body: JSON.stringify({ draftId, action: "mark_loaded" }),
          },
        ),
        { params: Promise.resolve({ campaignId: pilotCampaignId, sessionId: pilotSessionId }) },
      );
      expect(markLoadedRes.status).toBe(200);

      // 12) Encerrar sessão (close_session) desliga proposeEnabled/readEnabled e expira pendentes
      const snapBeforeClose = await gmStore.readGmSessionSnapshot(
        gmUserId,
        pilotCampaignId,
        pilotSessionId,
      );
      const pendingBeforeClose = await callTool(proposeToken, "propose_session_action", {
        campaignId: pilotCampaignId,
        sessionId: pilotSessionId,
        expectedRevision: snapBeforeClose.revision,
        idempotencyKey: "pending-before-close-1",
        items: [
          {
            command: {
              type: "gm_read_aloud_card",
              heading: "Final",
              text: "Vai expirar ao fechar sessão.",
            },
            safetySummary: "Teste de expiração no close_session.",
          },
        ],
      });
      expect(pendingBeforeClose.isError).toBe(false);
      const expiringProposalId = (
        pendingBeforeClose.data.proposals as Array<{ proposalId: string }>
      )[0]!.proposalId;

      await gmStore.executeGmSessionCommand(gmUserId, pilotCampaignId, pilotSessionId, {
        expectedRevision: snapBeforeClose.revision,
        idempotencyKey: "close-session-3b",
        command: { type: "close_session" },
      });

      const [expiredRow] = await db
        .select()
        .from(schema.gmCopilotProposal)
        .where(eq(schema.gmCopilotProposal.id, expiringProposalId));
      expect(expiredRow?.status).toBe("expired");

      const [cfgAfterClose] = await db
        .select()
        .from(schema.gmSessionCopilotConfig)
        .where(eq(schema.gmSessionCopilotConfig.sessionId, pilotSessionId));
      expect(cfgAfterClose?.readEnabled).toBe(false);
      expect(cfgAfterClose?.proposeEnabled).toBe(false);

      // Limpeza operacional executa sem falhas e retorna contadores das novas tabelas
      const cleanupSummary = await grantsModule.cleanupCopilotOperationalRows();
      expect(cleanupSummary).toEqual(
        expect.objectContaining({
          expiredProposalsMarked: expect.any(Number),
          oldProposalsDeleted: expect.any(Number),
          expiredDraftsDeleted: expect.any(Number),
        }),
      );
    });
  },
);
