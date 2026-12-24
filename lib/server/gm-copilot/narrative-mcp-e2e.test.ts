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
  "Copiloto MCP — Fatia 2B (Compêndio SRD, Sons, Roteiro Narrativo, Prompts e ACL E2E)",
  () => {
    const ORIGIN = "http://localhost:3000";
    const RESOURCE = `${ORIGIN}/api/mcp`;
    const CLIENT_ID = `https://narrative-pilot-${randomUUID().slice(0, 8)}.example/oauth/client.json`;
    const REDIRECT_URI = "http://127.0.0.1:6277/oauth/callback";
    const GM_EMAIL = `gm.narr.mcp.${randomUUID().slice(0, 8)}@dvinte.local`;
    const GM_PASS = "NarrativeMcp!2026";
    const PLAYER_EMAIL = `player.narr.mcp.${randomUUID().slice(0, 8)}@dvinte.local`;
    const PLAYER_PASS = "JogadorNarr!2026";

    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let mcpRoutes: typeof import("@/app/api/mcp/route");
    let consentRoute: typeof import("@/app/api/mesa/conexoes-ia/consent/route");
    let revokeRoute: typeof import("@/app/api/mesa/conexoes-ia/revoke/route");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");
    let organizerStore: typeof import("@/lib/server/gm-campaign/organizer-store");
    let prepStore: typeof import("@/lib/server/gm-campaign/prep-store");

    let gmUserId = "";
    let playerUserId = "";
    let gmCookie = "";
    let pilotCampaignId = "";
    let otherCampaignId = "";
    let pilotEncounterId = "";
    let otherEncounterId = "";
    let pilotNpcId = "";
    let otherNpcId = "";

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
      process.env.MCP_RATE_LIMIT_WRITE_PER_MIN = "120";
      process.env.MCP_RATE_LIMIT_READ_PER_MIN = "200";

      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      authRoutes = await import("@/app/api/auth/[...all]/route");
      mcpRoutes = await import("@/app/api/mcp/route");
      consentRoute = await import("@/app/api/mesa/conexoes-ia/consent/route");
      revokeRoute = await import("@/app/api/mesa/conexoes-ia/revoke/route");
      gmStore = await import("@/lib/server/gm-campaign/store");
      organizerStore = await import("@/lib/server/gm-campaign/organizer-store");
      prepStore = await import("@/lib/server/gm-campaign/prep-store");

      // 1) GM e Jogador sintéticos
      const signUpGm = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/sign-up/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({ name: "Mestre Narrativa QA", email: GM_EMAIL, password: GM_PASS }),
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
            name: "Jogador Narrativa QA",
            email: PLAYER_EMAIL,
            password: PLAYER_PASS,
          }),
        }),
      );
      expect(signUpPlayer.status).toBe(200);
      playerUserId = ((await signUpPlayer.json()) as { user: { id: string } }).user.id;

      process.env.MCP_PILOT_ALLOWLIST = gmUserId;
      process.env.GM_CAMPAIGN_ALLOWLIST = `${gmUserId},${playerUserId}`;

      // 2) Duas campanhas isoladas + jogador na campanha piloto
      const pilotCamp = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha Piloto Narrativa MCP",
        description: "Campanha sintética para testes da Fatia 2B.",
        alias: "Mestre Piloto",
      });
      pilotCampaignId = pilotCamp.id;

      const otherCamp = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha Isolada Narrativa",
        description: "Não autorizada para o Copiloto.",
        alias: "Mestre Isolado",
      });
      otherCampaignId = otherCamp.id;

      const invite = await gmStore.createGmInvite(gmUserId, pilotCampaignId, {
        expiresInHours: 24,
        maxUses: 3,
      });
      await gmStore.acceptGmInvite(playerUserId, "Jogador Narrativa QA", invite.token, {
        alias: "Aldric",
        quickClassId: "fighter",
        quickLevel: 5,
        quickName: "Aldric",
      });

      // 3) Encontros e NPCs nas duas campanhas (para testar vinculação válida e cross-tenant)
      const encPilot = await gmStore.saveGmEncounterDraft(gmUserId, pilotCampaignId, {
        schemaVersion: 1,
        title: "Guardiões do Campanário",
        objective: "Defender a entrada do santuário.",
        publicDescription: "",
        privateNotes: "SEGREDO_ENCONTRO_PILOTO",
        mapPresetId: "blank:grid",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "m1",
            source: { kind: "srd", templateId: "hobgoblin-1st-level-warrior" },
            label: "Sentinela",
            team: "monsters",
            control: "auto",
            position: { x: 8, y: 5 },
            hidden: false,
            wave: 1,
          },
        ],
      });
      pilotEncounterId = encPilot.id;

      const encOther = await gmStore.saveGmEncounterDraft(gmUserId, otherCampaignId, {
        schemaVersion: 1,
        title: "Encontro de Outra Campanha",
        objective: "Isolado.",
        publicDescription: "",
        privateNotes: "SEGREDO_OUTRA",
        mapPresetId: "blank:grid",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "m1",
            source: { kind: "srd", templateId: "hobgoblin-1st-level-warrior" },
            label: "Sentinela Externa",
            team: "monsters",
            control: "auto",
            position: { x: 8, y: 5 },
            hidden: false,
            wave: 1,
          },
        ],
      });
      otherEncounterId = encOther.id;

      const npcPilot = await organizerStore.createCampaignNpc(gmUserId, pilotCampaignId, {
        name: "Irmã Clarice",
        titleRole: "Arquivista",
        faction: "Ordem do Sino",
        attitude: "friendly",
        status: "alive",
        visibility: "gm-secret",
        publicDescription: "Guardiã dos tomos antigos.",
        secrets: "SEGREDO_CLARICE",
        tags: [],
      });
      pilotNpcId = npcPilot.id;

      const npcOther = await organizerStore.createCampaignNpc(gmUserId, otherCampaignId, {
        name: "NPC Externo",
        titleRole: "Espião",
        faction: "Outra",
        attitude: "neutral",
        status: "alive",
        visibility: "gm-secret",
        publicDescription: "De outra campanha.",
        tags: [],
      });
      otherNpcId = npcOther.id;

      // 4) Recurso e cliente OAuth 2.1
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
        name: "Narrative Pilot Inspector",
        uri: "https://narrative-pilot.example",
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
      delete process.env.MCP_RATE_LIMIT_WRITE_PER_MIN;
      delete process.env.MCP_RATE_LIMIT_READ_PER_MIN;
    });

    async function callMcpRpc(
      token: string | null,
      method: string,
      params: Record<string, unknown> = {},
    ): Promise<{ status: number; body: Record<string, unknown> }> {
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
      if (res.headers.get("content-type")?.includes("text/event-stream")) {
        const dataLine = text
          .split(/\r?\n/)
          .filter((l) => l.startsWith("data:"))
          .pop();
        return {
          status: res.status,
          body: dataLine ? (JSON.parse(dataLine.slice(5).trim()) as Record<string, unknown>) : {},
        };
      }
      return {
        status: res.status,
        body: text ? (JSON.parse(text) as Record<string, unknown>) : {},
      };
    }

    async function callTool(
      token: string,
      name: string,
      args: Record<string, unknown>,
    ): Promise<{
      httpStatus: number;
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
        new Request(authzUrl.toString(), {
          method: "GET",
          headers: { cookie: gmCookie },
        }),
      );
      expect(authzRes.status).toBe(302);
      gmCookie = mergeCookies(gmCookie, authzRes);
      const consentLoc = authzRes.headers.get("location")!;
      expect(consentLoc).toContain("/mesa/conexoes-ia/consentir");
      const oauthQuery = extractSignedQueryFromUrl(consentLoc);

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
          body: JSON.stringify({
            oauthQuery,
            campaignIds,
            scopes,
            ttlDays: 7,
          }),
        }),
      );
      expect(consentRes.status).toBe(200);
      const consentBody = (await consentRes.json()) as {
        acceptedScopeString: string;
        grants: Array<{ id: string }>;
      };

      const oauthConsentRes = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/oauth2/consent`, {
          method: "POST",
          headers: {
            cookie: gmCookie,
            origin: ORIGIN,
            "content-type": "application/json",
          },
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
      expect(code).toBeTruthy();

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
      expect(tokens.access_token).toBeTruthy();
      return { accessToken: tokens.access_token };
    }

    it("executa ciclo completo da Fatia 2B: compêndio, sons, prompts, roteiro privado, invisibilidade ao jogador, scene_load_planned, ALREADY_VISIBLE_TO_PLAYERS e revogação", async () => {
      // 1) Token somente com campaign:read: consulta compêndio, sons e prompts, mas bloqueia detalhes secretos e escrita
      const { accessToken: readOnlyToken } = await runOAuthFlow(
        ["campaign:read"],
        [pilotCampaignId],
      );

      const toolsRes = await callMcpRpc(readOnlyToken, "tools/list");
      expect(toolsRes.status).toBe(200);
      const toolNames = (
        (toolsRes.body.result as { tools: Array<{ name: string }> }).tools ?? []
      ).map((t) => t.name);
      for (const expected of [
        "search_compendium",
        "get_compendium_entry",
        "get_sound_catalog",
        "list_campaign_chapters",
        "get_campaign_chapter",
        "create_chapter_draft",
        "revise_chapter_draft",
        "list_campaign_locations",
        "get_campaign_location",
        "create_location_draft",
        "revise_location_draft",
        "list_campaign_scenes",
        "get_campaign_scene",
        "create_scene_draft",
        "revise_scene_draft",
        "list_session_plans",
        "get_session_plan",
        "create_session_plan_draft",
        "revise_session_plan_draft",
        "list_campaign_entries",
        "get_campaign_entry",
        "create_note_private",
        "revise_note_private",
      ]) {
        expect(toolNames).toContain(expected);
      }

      // Prompts nativos MCP
      const promptsListRes = await callMcpRpc(readOnlyToken, "prompts/list");
      expect(promptsListRes.status).toBe(200);
      const promptNames = (
        (promptsListRes.body.result as { prompts: Array<{ name: string }> }).prompts ?? []
      ).map((p) => p.name);
      expect(promptNames).toEqual(
        expect.arrayContaining([
          "preparar_cena_aventura",
          "checar_regra_dnd35",
          "improvisar_na_mesa",
          "preparar_recap_pos_sessao",
        ]),
      );

      const promptGetRes = await callMcpRpc(readOnlyToken, "prompts/get", {
        name: "checar_regra_dnd35",
        arguments: { duvida: "Como funciona Bola de Fogo?", campaignId: pilotCampaignId },
      });
      expect(promptGetRes.status).toBe(200);
      const promptMessages = (
        promptGetRes.body.result as {
          messages: Array<{ role: string; content: { text: string } }>;
        }
      ).messages;
      expect(promptMessages[0]?.content.text).toContain("search_compendium");

      // Busca no compêndio SRD 3.5 + entrada completa + catálogo de sons
      const compSearch = await callTool(readOnlyToken, "search_compendium", {
        campaignId: pilotCampaignId,
        query: "fireball",
        kinds: ["spell"],
      });
      expect(compSearch.isError).toBe(false);
      const compItems = compSearch.data.items as Array<{
        id: string;
        kind: string;
        support: string;
      }>;
      expect(compItems.length).toBeGreaterThan(0);
      const firstSpell = compItems[0]!;
      expect(["automated", "partial", "manual", "reference"]).toContain(firstSpell.support);

      const compEntry = await callTool(readOnlyToken, "get_compendium_entry", {
        campaignId: pilotCampaignId,
        id: firstSpell.id,
        kind: "spell",
      });
      expect(compEntry.isError).toBe(false);
      const entryObj = compEntry.data.entry as Record<string, unknown>;
      expect(entryObj.id).toBe(firstSpell.id);
      expect(entryObj.supportDescription).toBeTruthy();
      expect(entryObj.source).toBeUndefined();

      const soundCat = await callTool(readOnlyToken, "get_sound_catalog", {
        campaignId: pilotCampaignId,
        category: "dungeon",
      });
      expect(soundCat.isError).toBe(false);
      const sounds = soundCat.data.items as Array<{ soundId: string; layer: string }>;
      expect(sounds.length).toBeGreaterThan(0);
      expect(sounds[0]?.soundId).toBeTruthy();

      // Token sem campaign:narrative:draft não consegue criar capítulo
      const deniedWrite = await callTool(readOnlyToken, "create_chapter_draft", {
        campaignId: pilotCampaignId,
        idempotencyKey: "chap-denied-001",
        title: "Capítulo Bloqueado",
      });
      expect(deniedWrite.httpStatus === 403 || deniedWrite.isError).toBe(true);

      // 2) Reconsentir com campaign:read + campaign:narrative:read + campaign:narrative:draft
      const { accessToken: fullToken } = await runOAuthFlow(
        ["campaign:read", "campaign:narrative:read", "campaign:narrative:draft"],
        [pilotCampaignId],
      );

      // Criar capítulo privado
      const chCreate = await callTool(fullToken, "create_chapter_draft", {
        campaignId: pilotCampaignId,
        idempotencyKey: "chap-create-001",
        chapterNumber: 1,
        title: "Cap. 1 — O Sino Sob as Cinzas",
        objective: "Investigar o campanário submerso",
        privateNotes: "SEGREDO_CAPITULO_NAO_VAZAR",
        branches: [
          { id: "b1", label: "Entrar pela cripta", condition: "Se acharem a chave" },
        ],
        hooks: [{ id: "h1", text: "SEGREDO_GANCHO_OCULTO", resolved: false }],
        linkedEncounterIds: [pilotEncounterId],
      });
      expect(chCreate.isError).toBe(false);
      expect(chCreate.data.visibleToPlayers).toBe(false);
      expect(chCreate.data.visibility).toBe("gm-secret");
      const chapterId = String(chCreate.data.chapterId);

      // Replay idempotente retorna o mesmo chapterId; payload diferente retorna 409 IDEMPOTENCY_CONFLICT
      const chReplay = await callTool(fullToken, "create_chapter_draft", {
        campaignId: pilotCampaignId,
        idempotencyKey: "chap-create-001",
        chapterNumber: 1,
        title: "Cap. 1 — O Sino Sob as Cinzas",
        objective: "Investigar o campanário submerso",
        privateNotes: "SEGREDO_CAPITULO_NAO_VAZAR",
        branches: [
          { id: "b1", label: "Entrar pela cripta", condition: "Se acharem a chave" },
        ],
        hooks: [{ id: "h1", text: "SEGREDO_GANCHO_OCULTO", resolved: false }],
        linkedEncounterIds: [pilotEncounterId],
      });
      expect(chReplay.isError).toBe(false);
      expect(chReplay.data.chapterId).toBe(chapterId);

      const chIdempConflict = await callTool(fullToken, "create_chapter_draft", {
        campaignId: pilotCampaignId,
        idempotencyKey: "chap-create-001",
        chapterNumber: 2,
        title: "Outro título diferente",
      });
      expect(chIdempConflict.isError).toBe(true);
      expect(chIdempConflict.data.errorCode).toBe("IDEMPOTENCY_CONFLICT");

      // Cross-tenant: encontro de outra campanha é rejeitado
      const chCrossTenant = await callTool(fullToken, "create_chapter_draft", {
        campaignId: pilotCampaignId,
        idempotencyKey: "chap-cross-001",
        title: "Capítulo Cross Tenant",
        linkedEncounterIds: [otherEncounterId],
      });
      expect(chCrossTenant.isError).toBe(true);
      expect(chCrossTenant.data.errorCode).toBe("NOT_FOUND");

      // Criar local privado (forçando gm-secret mesmo com default UI public)
      const locCreate = await callTool(fullToken, "create_location_draft", {
        campaignId: pilotCampaignId,
        idempotencyKey: "loc-create-001",
        name: "Campanário Submerso",
        kind: "dungeon",
        publicDescription: "Torre inclinada no fundo do vale.",
        privateNotes: "SEGREDO_LOCAL_NAO_VAZAR",
        tags: ["ruina", "sino"],
      });
      expect(locCreate.isError).toBe(false);
      expect(locCreate.data.visibility).toBe("gm-secret");
      const locationId = String(locCreate.data.locationId);

      // Criar cena privada completa vinculada ao capítulo, local, NPC e encontro
      const sceneCreate = await callTool(fullToken, "create_scene_draft", {
        campaignId: pilotCampaignId,
        idempotencyKey: "scene-create-001",
        title: "Nave do Sino Rachado",
        kind: "exploration",
        chapterId,
        locationId,
        linkedEncounterId: pilotEncounterId,
        npcIds: [pilotNpcId],
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10, title: "Nave" },
        publicDescription: "Um salão abobadado tomado por cinza úmida.",
        gmNotes: "SEGREDO_CENA_NAO_VAZAR",
        clues: [
          {
            id: "clue-1",
            title: "Inscrição no badalo",
            text: "SEGREDO_PISTA_OCULTA",
            checkLabel: "Procurar CD 15",
          },
        ],
        traps: [
          {
            id: "trap-1",
            name: "Laje oca",
            cell: "5,5",
            trigger: "Passo na laje central",
            detectionDc: 16,
            saveOrSkill: "Reflexos CD 15",
            damageOrEffect: "2d6 de queda",
            notes: "SEGREDO_ARMADILHA",
          },
        ],
        cues: [
          {
            id: "cue-1",
            label: "Entrada",
            kind: "read-aloud",
            text: "O ar cheira a enxofre antigo enquanto o sino range acima.",
          },
        ],
      });
      expect(sceneCreate.isError).toBe(false);
      expect(sceneCreate.data.status).toBe("draft");
      expect(sceneCreate.data.visibility).toBe("gm-secret");
      const sceneId = String(sceneCreate.data.sceneId);

      // Cross-tenant NPC e preset inexistente na cena são rejeitados
      const badSceneNpc = await callTool(fullToken, "create_scene_draft", {
        campaignId: pilotCampaignId,
        idempotencyKey: "scene-bad-npc-001",
        title: "Cena NPC Externo",
        npcIds: [otherNpcId],
      });
      expect(badSceneNpc.isError).toBe(true);

      const badScenePreset = await callTool(fullToken, "create_scene_draft", {
        campaignId: pilotCampaignId,
        idempotencyKey: "scene-bad-preset-001",
        title: "Cena Preset Inexistente",
        mapRef: { kind: "preset", presetId: "preset-que-nao-existe-999" },
      });
      expect(badScenePreset.isError).toBe(true);
      expect(badScenePreset.data.errorCode).toBe("INVALID_MAP_PRESET");

      // Criar plano de sessão em rascunho encadeando cena, NPC e encontro
      const planCreate = await callTool(fullToken, "create_session_plan_draft", {
        campaignId: pilotCampaignId,
        idempotencyKey: "plan-create-001",
        title: "Sessão 01 — Descida ao Campanário",
        chapterId,
        sceneIds: [sceneId],
        npcIds: [pilotNpcId],
        encounterIds: [pilotEncounterId],
        objectives: ["Investigar o sino", "Resgatar a arquivista"],
        checklist: [{ id: "chk-1", text: "Preparar trilha de masmorra", done: false }],
        proposedRewards: { xpEach: 450, goldGpEach: 80, items: ["Chave de bronze"] },
        gmNotes: "SEGREDO_PLANO_NAO_VAZAR",
      });
      expect(planCreate.isError).toBe(false);
      expect(planCreate.data.status).toBe("draft");
      const planId = String(planCreate.data.planId);

      // Criar nota privada
      const noteCreate = await callTool(fullToken, "create_note_private", {
        campaignId: pilotCampaignId,
        idempotencyKey: "note-create-001",
        chapterId,
        kind: "lore",
        title: "Crônica do Primeiro Badalo",
        body: "SEGREDO_CORPO_NOTA_PRIVADA",
        privateNotes: "SEGREDO_NOTA_INTERNA",
        tags: ["lore"],
      });
      expect(noteCreate.isError).toBe(false);
      expect(noteCreate.data.visibility).toBe("gm-secret");
      const entryId = String(noteCreate.data.entryId);

      // 3) Verificar que list_* (campaign:read) não vaza segredos, enquanto get_* (campaign:narrative:read) retorna completo
      const listScenesRes = await callTool(readOnlyToken, "list_campaign_scenes", {
        campaignId: pilotCampaignId,
      });
      expect(listScenesRes.isError).toBe(false);
      expect(JSON.stringify(listScenesRes.data)).not.toContain("SEGREDO_CENA_NAO_VAZAR");
      expect(JSON.stringify(listScenesRes.data)).not.toContain("SEGREDO_PISTA_OCULTA");

      const deniedGetScene = await callTool(readOnlyToken, "get_campaign_scene", {
        campaignId: pilotCampaignId,
        sceneId,
      });
      expect(deniedGetScene.httpStatus === 403 || deniedGetScene.isError).toBe(true);

      const getSceneRes = await callTool(fullToken, "get_campaign_scene", {
        campaignId: pilotCampaignId,
        sceneId,
      });
      expect(getSceneRes.isError).toBe(false);
      expect(JSON.stringify(getSceneRes.data)).toContain("SEGREDO_CENA_NAO_VAZAR");
      expect(getSceneRes.data.untrustedDataNotice).toBeTruthy();

      // 4) Verificar INVISIBILIDADE TOTAL para o jogador em todos os stores de leitura
      const [playerChapters, playerLocations, playerScenes, playerEntries] = await Promise.all([
        organizerStore.listCampaignChapters(playerUserId, pilotCampaignId),
        organizerStore.listCampaignLocations(playerUserId, pilotCampaignId),
        prepStore.listCampaignScenes(playerUserId, pilotCampaignId),
        organizerStore.listCampaignEntries(playerUserId, pilotCampaignId),
      ]);
      expect(playerChapters).toHaveLength(0);
      expect(playerLocations).toHaveLength(0);
      expect(playerScenes).toHaveLength(0);
      expect(playerEntries).toHaveLength(0);

      // 5) Verificar que a cena criada via MCP carrega perfeitamente na sessão ao vivo via scene_load_planned
      const liveSession = await gmStore.openGmSession(gmUserId, pilotCampaignId, {
        title: "Sessão Teste Cena MCP",
      });
      const initialSnap = await gmStore.readGmSessionSnapshot(
        gmUserId,
        pilotCampaignId,
        liveSession.sessionId,
      );
      await gmStore.executeGmSessionCommand(gmUserId, pilotCampaignId, liveSession.sessionId, {
        expectedRevision: initialSnap.revision,
        idempotencyKey: "load-mcp-scene-001",
        command: { type: "scene_load_planned", sceneId },
      });

      const gmSnap = await gmStore.readGmSessionSnapshot(
        gmUserId,
        pilotCampaignId,
        liveSession.sessionId,
      );
      expect(gmSnap.viewerRole).toBe("gm");
      expect(gmSnap.scene.activeSceneId).toBe(sceneId);
      expect(gmSnap.scene.sceneClues).toHaveLength(1);
      expect(gmSnap.scene.sceneTraps).toHaveLength(1);
      expect(gmSnap.scene.gmSceneNotes).toContain("SEGREDO_CENA_NAO_VAZAR");

      const playerSnap = await gmStore.readGmSessionSnapshot(
        playerUserId,
        pilotCampaignId,
        liveSession.sessionId,
      );
      expect(playerSnap.viewerRole).toBe("player");
      expect(JSON.stringify(playerSnap)).not.toContain("SEGREDO_CENA_NAO_VAZAR");
      expect(JSON.stringify(playerSnap)).not.toContain("SEGREDO_PISTA_OCULTA");
      expect(JSON.stringify(playerSnap)).not.toContain("SEGREDO_ARMADILHA");

      // 6) Revisão válida com optimistic locking e rejeição em revisão desatualizada
      const revLocOk = await callTool(fullToken, "revise_location_draft", {
        campaignId: pilotCampaignId,
        locationId,
        expectedRevision: 1,
        idempotencyKey: "loc-rev-ok-001",
        privateNotes: "SEGREDO_LOCAL_ATUALIZADO",
      });
      expect(revLocOk.isError).toBe(false);
      expect(revLocOk.data.revision).toBe(2);

      const revLocStale = await callTool(fullToken, "revise_location_draft", {
        campaignId: pilotCampaignId,
        locationId,
        expectedRevision: 1,
        idempotencyKey: "loc-rev-stale-001",
        name: "Sobrescrita Indevida",
      });
      expect(revLocStale.isError).toBe(true);
      expect(revLocStale.data.errorCode).toBe("REVISION_CONFLICT");

      // 7) Blindagem ALREADY_VISIBLE_TO_PLAYERS: após o Mestre publicar/marcar pronto manualmente, MCP recusa editar
      const pubChapter = await organizerStore.updateCampaignChapter(
        gmUserId,
        pilotCampaignId,
        chapterId,
        { visibility: "public", expectedRevision: 1 },
      );
      const blockedChapterRev = await callTool(fullToken, "revise_chapter_draft", {
        campaignId: pilotCampaignId,
        chapterId,
        expectedRevision: pubChapter.revision,
        idempotencyKey: "chap-blocked-pub-001",
        title: "Tentativa Pós-Publicação",
      });
      expect(blockedChapterRev.isError).toBe(true);
      expect(blockedChapterRev.data.errorCode).toBe("ALREADY_VISIBLE_TO_PLAYERS");

      const pubLoc = await organizerStore.updateCampaignLocation(
        gmUserId,
        pilotCampaignId,
        locationId,
        { visibility: "public", expectedRevision: 2 },
      );
      const blockedLocRev = await callTool(fullToken, "revise_location_draft", {
        campaignId: pilotCampaignId,
        locationId,
        expectedRevision: pubLoc.revision,
        idempotencyKey: "loc-blocked-pub-001",
        name: "Tentativa Pós-Publicação",
      });
      expect(blockedLocRev.isError).toBe(true);
      expect(blockedLocRev.data.errorCode).toBe("ALREADY_VISIBLE_TO_PLAYERS");

      const readyScene = await prepStore.updateCampaignScene(gmUserId, pilotCampaignId, sceneId, {
        status: "ready",
        expectedRevision: 1,
      });
      const blockedSceneRev = await callTool(fullToken, "revise_scene_draft", {
        campaignId: pilotCampaignId,
        sceneId,
        expectedRevision: readyScene.revision,
        idempotencyKey: "scene-blocked-ready-001",
        title: "Tentativa Pós-Pronta",
      });
      expect(blockedSceneRev.isError).toBe(true);
      expect(blockedSceneRev.data.errorCode).toBe("ALREADY_VISIBLE_TO_PLAYERS");

      const readyPlan = await prepStore.updateSessionPlan(gmUserId, pilotCampaignId, planId, {
        status: "ready",
        expectedRevision: 1,
      });
      const blockedPlanRev = await callTool(fullToken, "revise_session_plan_draft", {
        campaignId: pilotCampaignId,
        planId,
        expectedRevision: readyPlan.revision,
        idempotencyKey: "plan-blocked-ready-001",
        title: "Tentativa Pós-Pronto",
      });
      expect(blockedPlanRev.isError).toBe(true);
      expect(blockedPlanRev.data.errorCode).toBe("ALREADY_VISIBLE_TO_PLAYERS");

      const pubNote = await organizerStore.updateCampaignEntry(
        gmUserId,
        pilotCampaignId,
        entryId,
        { visibility: "public", expectedRevision: 1 },
      );
      const blockedNoteRev = await callTool(fullToken, "revise_note_private", {
        campaignId: pilotCampaignId,
        entryId,
        expectedRevision: pubNote.revision,
        idempotencyKey: "note-blocked-pub-001",
        title: "Tentativa Pós-Publicação",
      });
      expect(blockedNoteRev.isError).toBe(true);
      expect(blockedNoteRev.data.errorCode).toBe("ALREADY_VISIBLE_TO_PLAYERS");

      // 8) Revogação instantânea bloqueia imediatamente o token ainda não vencido
      const revokeRes = await revokeRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/revoke`, {
          method: "POST",
          headers: {
            host: "localhost:3000",
            "content-type": "application/json",
            origin: ORIGIN,
            "sec-fetch-site": "same-origin",
            cookie: gmCookie,
          },
          body: JSON.stringify({ mode: "client", clientId: CLIENT_ID }),
        }),
      );
      expect(revokeRes.status).toBe(200);

      const afterRevoke = await callTool(fullToken, "search_compendium", {
        campaignId: pilotCampaignId,
        query: "wolf",
      });
      expect(afterRevoke.isError).toBe(true);
      expect(afterRevoke.data.errorCode).toBe("GRANT_NOT_FOUND");
    });
  },
);
