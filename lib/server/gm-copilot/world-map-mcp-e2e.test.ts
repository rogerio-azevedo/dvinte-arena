import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { GmWorldMapPayload } from "@/lib/game/gm-campaign/world-map";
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

function makeSyntheticPng(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(32);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  buf.set([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52], 8);
  const dv = new DataView(buf.buffer);
  dv.setUint32(16, width, false);
  dv.setUint32(20, height, false);
  return buf;
}

describe.skipIf(!HAS_QA_DB)(
  "Copiloto MCP — Atlas Fatia 3 (pontos, rotas, acampamentos, encontros, invisibilidade e ACL E2E)",
  () => {
    const ORIGIN = "http://localhost:3000";
    const RESOURCE = `${ORIGIN}/api/mcp`;
    const CLIENT_ID = `https://atlas-pilot-${randomUUID().slice(0, 8)}.example/oauth/client.json`;
    const REDIRECT_URI = "http://127.0.0.1:6276/oauth/callback";
    const GM_EMAIL = `gm.atlas.mcp.${randomUUID().slice(0, 8)}@dvinte.local`;
    const GM_PASS = "AtlasMcp!2026";
    const PLAYER_EMAIL = `player.atlas.mcp.${randomUUID().slice(0, 8)}@dvinte.local`;
    const PLAYER_PASS = "JogadorAtlas!2026";

    let tempAssetDir = "";
    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let mcpRoutes: typeof import("@/app/api/mcp/route");
    let consentRoute: typeof import("@/app/api/mesa/conexoes-ia/consent/route");
    let grantsRoute: typeof import("@/app/api/mesa/conexoes-ia/grants/route");
    let revokeRoute: typeof import("@/app/api/mesa/conexoes-ia/revoke/route");
    let assetsRoute: typeof import("@/app/api/mesa/[campaignId]/assets/route");
    let worldMapRoute: typeof import("@/app/api/mesa/[campaignId]/world-map/route");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");
    let worldMapStore: typeof import("@/lib/server/gm-campaign/world-map-store");
    let journeyStore: typeof import("@/lib/server/gm-campaign/world-map-journey-store");

    let gmUserId = "";
    let playerUserId = "";
    let gmCookie = "";
    let playerCookie = "";
    let pilotCampaignId = "";
    let otherCampaignId = "";
    let publishedWorldMapId = "";
    let pilotEncounterId = "";
    let otherEncounterId = "";

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("URL do banco de QA precisa apontar para Postgres loopback local.");
      }
      tempAssetDir = mkdtempSync(path.join(os.tmpdir(), "dvinte-atlas-mcp-assets-"));
      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.BETTER_AUTH_URL = ORIGIN;
      process.env.BETTER_AUTH_SECRET =
        process.env.BETTER_AUTH_SECRET || "qa-secret-disposable-at-least-32-chars-long-2026";
      process.env.MCP_RESOURCE_URL = RESOURCE;
      process.env.GM_CAMPAIGN_ENABLED = "true";
      process.env.MCP_ENABLED = "true";
      process.env.MCP_RATE_LIMIT_WRITE_PER_MIN = "80";
      process.env.GM_LOCAL_ASSET_STORAGE_DIR = tempAssetDir;
      delete process.env.R2_ACCOUNT_ID;

      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      authRoutes = await import("@/app/api/auth/[...all]/route");
      mcpRoutes = await import("@/app/api/mcp/route");
      consentRoute = await import("@/app/api/mesa/conexoes-ia/consent/route");
      grantsRoute = await import("@/app/api/mesa/conexoes-ia/grants/route");
      revokeRoute = await import("@/app/api/mesa/conexoes-ia/revoke/route");
      assetsRoute = await import("@/app/api/mesa/[campaignId]/assets/route");
      worldMapRoute = await import("@/app/api/mesa/[campaignId]/world-map/route");
      gmStore = await import("@/lib/server/gm-campaign/store");
      worldMapStore = await import("@/lib/server/gm-campaign/world-map-store");
      journeyStore = await import("@/lib/server/gm-campaign/world-map-journey-store");

      const signUpGm = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/sign-up/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({ name: "Mestre Atlas MCP", email: GM_EMAIL, password: GM_PASS }),
        }),
      );
      expect(signUpGm.status).toBe(200);
      gmCookie = extractCookies(signUpGm);
      gmUserId = ((await signUpGm.json()) as { user: { id: string } }).user.id;

      const signInGm = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/sign-in/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({ email: GM_EMAIL, password: GM_PASS }),
        }),
      );
      gmCookie = mergeCookies(gmCookie, signInGm);

      const signUpPlayer = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/sign-up/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({
            name: "Jogador Atlas MCP",
            email: PLAYER_EMAIL,
            password: PLAYER_PASS,
          }),
        }),
      );
      expect(signUpPlayer.status).toBe(200);
      playerCookie = extractCookies(signUpPlayer);
      playerUserId = ((await signUpPlayer.json()) as { user: { id: string } }).user.id;

      const signInPlayer = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/sign-in/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({ email: PLAYER_EMAIL, password: PLAYER_PASS }),
        }),
      );
      playerCookie = mergeCookies(playerCookie, signInPlayer);

      const pilot = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha Piloto Atlas MCP",
        description: "Campanha sintética para testes E2E da Fatia 3.",
        alias: "Mestre",
      });
      pilotCampaignId = pilot.id;

      const other = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha Isolada",
        description: "Não autorizada no MCP.",
        alias: "Mestre",
      });
      otherCampaignId = other.id;

      await db.insert(schema.gmMember).values({
        campaignId: pilotCampaignId,
        userId: playerUserId,
        role: "player",
        status: "active",
        alias: "Jogador",
      });

      // Sobe arte sintética e publica o Atlas v1 para provar invisibilidade mesmo com mapa publicado!
      const uploadForm = new FormData();
      uploadForm.append(
        "file",
        new File([Buffer.from(makeSyntheticPng(1920, 1080))], "atlas-mcp.png", {
          type: "image/png",
        }),
      );
      uploadForm.append("kind", "world-map");
      uploadForm.append("visibility", "gm-secret");
      const assetRes = await assetsRoute.POST(
        new Request(`${ORIGIN}/api/mesa/${pilotCampaignId}/assets`, {
          method: "POST",
          headers: {
            host: "localhost:3000",
            origin: ORIGIN,
            "sec-fetch-site": "same-origin",
            cookie: gmCookie,
          },
          body: uploadForm,
        }),
        { params: Promise.resolve({ campaignId: pilotCampaignId }) },
      );
      expect(assetRes.status).toBe(200);
      const asset = (await assetRes.json()) as { id: string };

      const wm = await worldMapStore.createCampaignWorldMap(gmUserId, pilotCampaignId, {
        mode: "asset",
        name: "Atlas de Elathar (Piloto)",
        description: "Versão publicada para testes de ACL.",
        assetId: asset.id,
        imageWidth: 1920,
        imageHeight: 1080,
        mapScale: "world",
      });
      await worldMapStore.updateCampaignWorldMap(gmUserId, pilotCampaignId, {
        worldMapId: wm.id,
        expectedRevision: wm.revision,
        action: "publish",
      });
      publishedWorldMapId = wm.id;

      // Cria 1 encontro na campanha piloto e 1 na campanha isolada
      const encPilot = await gmStore.saveGmEncounterDraft(gmUserId, pilotCampaignId, {
        schemaVersion: 1,
        title: "Emboscada na Ponte de Neruun",
        objective: "Sobreviver ao ataque noturno.",
        publicDescription: "",
        privateNotes: "SEGREDO_ENCONTRO_PILOTO",
        mapPresetId: "blank:grid",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "m1",
            source: { kind: "srd", templateId: "hobgoblin-1st-level-warrior" },
            label: "Batedor da Ponte",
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
            label: "Batedor Externo",
            team: "monsters",
            control: "auto",
            position: { x: 8, y: 5 },
            hidden: false,
            wave: 1,
          },
        ],
      });
      otherEncounterId = encOther.id;

      // Registra recurso e cliente OAuth com todos os escopos atuais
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
        name: "Atlas Pilot Inspector",
        uri: "https://atlas-pilot.example",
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
      delete process.env.GM_LOCAL_ASSET_STORAGE_DIR;
      if (tempAssetDir) {
        rmSync(tempAssetDir, { recursive: true, force: true });
      }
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
          body: JSON.stringify({ jsonrpc: "2.0", id: randomUUID(), method, params }),
        }),
      );
      const rawText = await res.text();
      const ct = res.headers.get("content-type") ?? "";
      let body: Record<string, unknown> = {};
      if (ct.includes("text/event-stream")) {
        const lines = rawText
          .split(/\r?\n/)
          .filter((l) => l.startsWith("data:"))
          .map((l) => l.slice(5).trim())
          .filter(Boolean);
        if (lines.length > 0) body = JSON.parse(lines[lines.length - 1]!) as Record<string, unknown>;
      } else if (rawText.trim()) {
        body = JSON.parse(rawText) as Record<string, unknown>;
      }
      return { status: res.status, body };
    }

    async function callTool(
      token: string,
      name: string,
      args: Record<string, unknown>,
    ): Promise<{
      status: number;
      isError: boolean;
      structured: Record<string, unknown>;
      text: string;
    }> {
      const rpc = await callMcpRpc(token, "tools/call", { name, arguments: args });
      const result = (rpc.body.result ?? {}) as {
        isError?: boolean;
        structuredContent?: Record<string, unknown>;
        content?: Array<{ text?: string }>;
      };
      return {
        status: rpc.status,
        isError: Boolean(result.isError),
        structured: result.structuredContent ?? {},
        text: result.content?.[0]?.text ?? "",
      };
    }

    async function issueToken(
      scopeString: string,
      grantScopes: string[],
    ): Promise<{ accessToken: string; grantId: string }> {
      const verifier = randomBytes(32).toString("base64url");
      const challenge = pkceChallenge(verifier);
      const state = randomBytes(12).toString("hex");

      const authzUrl = new URL(`${ORIGIN}/api/auth/oauth2/authorize`);
      authzUrl.searchParams.set("response_type", "code");
      authzUrl.searchParams.set("client_id", CLIENT_ID);
      authzUrl.searchParams.set("redirect_uri", REDIRECT_URI);
      authzUrl.searchParams.set("scope", scopeString);
      authzUrl.searchParams.set("state", state);
      authzUrl.searchParams.set("code_challenge", challenge);
      authzUrl.searchParams.set("code_challenge_method", "S256");
      authzUrl.searchParams.set("resource", RESOURCE);
      authzUrl.searchParams.set("prompt", "consent");

      const authzRes = await authRoutes.GET(
        new Request(authzUrl.toString(), { headers: { cookie: gmCookie } }),
      );
      expect(authzRes.status).toBe(302);
      const signedQuery = extractSignedQueryFromUrl(authzRes.headers.get("location") ?? "");

      const grantRes = await consentRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/consent`, {
          method: "POST",
          headers: {
            host: "localhost:3000",
            cookie: gmCookie,
            origin: ORIGIN,
            "sec-fetch-site": "same-origin",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            oauthQuery: signedQuery,
            campaignIds: [pilotCampaignId],
            scopes: grantScopes,
            ttlDays: 30,
          }),
        }),
      );
      expect(grantRes.status).toBe(200);
      const grantBody = (await grantRes.json()) as {
        acceptedScopeString: string;
        grants: Array<{ id: string }>;
      };

      const oauthConsentRes = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/oauth2/consent`, {
          method: "POST",
          headers: { cookie: gmCookie, origin: ORIGIN, "content-type": "application/json" },
          body: JSON.stringify({
            accept: true,
            scope: grantBody.acceptedScopeString,
            oauth_query: signedQuery,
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
      return { accessToken: tokens.access_token, grantId: grantBody.grants[0]!.id };
    }

    async function fetchWorldMapAsPlayer(): Promise<GmWorldMapPayload> {
      const res = await worldMapRoute.GET(
        new Request(`${ORIGIN}/api/mesa/${pilotCampaignId}/world-map`, {
          method: "GET",
          headers: {
            host: "localhost:3000",
            cookie: playerCookie,
          },
        }),
        { params: Promise.resolve({ campaignId: pilotCampaignId }) },
      );
      expect(res.status).toBe(200);
      return (await res.json()) as GmWorldMapPayload;
    }

    it("exige novos escopos explícitos (campaign:world:read/draft) e não amplia grants antigos sem novo consentimento", async () => {
      const legacy = await issueToken("openid campaign:read campaign:draft", [
        "campaign:read",
        "campaign:draft",
      ]);

      // Token legado sem campaign:world:read recebe 403 insufficient_scope no MCP
      const deniedList = await callMcpRpc(legacy.accessToken, "tools/call", {
        name: "list_world_maps",
        arguments: { campaignId: pilotCampaignId },
      });
      expect(deniedList.status).toBe(403);

      // Rota web /grants recusa conceder escopo não consentido no OAuth
      const widenRes = await grantsRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/grants`, {
          method: "POST",
          headers: {
            host: "localhost:3000",
            cookie: gmCookie,
            origin: ORIGIN,
            "sec-fetch-site": "same-origin",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            clientId: CLIENT_ID,
            campaignIds: [pilotCampaignId],
            scopes: ["campaign:read", "campaign:world:read", "campaign:world:draft"],
          }),
        }),
      );
      expect(widenRes.status).toBe(403);
    });

    it("cria ponto, rota, acampamento e encontro invisíveis no Atlas publicado, protege itens revelados e respeita idempotência/ACL", async () => {
      const { accessToken, grantId } = await issueToken(
        "openid campaign:read campaign:world:read campaign:world:draft",
        ["campaign:read", "campaign:world:read", "campaign:world:draft"],
      );

      // 1) Leitura inicial
      const listRes = await callTool(accessToken, "list_world_maps", {
        campaignId: pilotCampaignId,
      });
      expect(listRes.isError).toBe(false);
      expect(listRes.structured.total).toBe(1);
      expect(listRes.structured.activeWorldMapId).toBe(publishedWorldMapId);

      const ctxRes = await callTool(accessToken, "get_world_map_context", {
        campaignId: pilotCampaignId,
        worldMapId: publishedWorldMapId,
      });
      expect(ctxRes.isError).toBe(false);
      const refs = ctxRes.structured.references as {
        encounters: Array<{ encounterId: string }>;
      };
      expect(refs.encounters.some((e) => e.encounterId === pilotEncounterId)).toBe(true);
      expect(refs.encounters.some((e) => e.encounterId === otherEncounterId)).toBe(false);

      // 2) Cria ponto privado com local inline + vínculo ao encontro
      const createPinRes = await callTool(accessToken, "create_world_map_pin_draft", {
        campaignId: pilotCampaignId,
        worldMapId: publishedWorldMapId,
        idempotencyKey: "atlas-pin-001",
        x: 0.46,
        y: 0.5,
        pinStyle: "swamp",
        labelOverride: "Torre Submersa de Neruun",
        createLocation: {
          name: "Torre Submersa de Neruun",
          kind: "dungeon",
          publicDescription: "Ruína parcialmente engolida pelo brejo.",
          privateNotes: "SEGREDO_LOCAL_MCP",
        },
        linkedEncounterIds: [pilotEncounterId],
        notes: "SEGREDO_PIN_MCP",
      });
      expect(createPinRes.isError).toBe(false);
      expect(createPinRes.structured.visibleToPlayers).toBe(false);
      const pinId = String(createPinRes.structured.pinId);
      expect(String(createPinRes.structured.editUrl)).toContain(`pin=${pinId}`);

      // Replay idempotente retorna mesmo pinId sem duplicar
      const replayPinRes = await callTool(accessToken, "create_world_map_pin_draft", {
        campaignId: pilotCampaignId,
        worldMapId: publishedWorldMapId,
        idempotencyKey: "atlas-pin-001",
        x: 0.46,
        y: 0.5,
        pinStyle: "swamp",
        labelOverride: "Torre Submersa de Neruun",
        createLocation: {
          name: "Torre Submersa de Neruun",
          kind: "dungeon",
          publicDescription: "Ruína parcialmente engolida pelo brejo.",
          privateNotes: "SEGREDO_LOCAL_MCP",
        },
        linkedEncounterIds: [pilotEncounterId],
        notes: "SEGREDO_PIN_MCP",
      });
      expect(replayPinRes.isError).toBe(false);
      expect(replayPinRes.structured.pinId).toBe(pinId);
      expect(replayPinRes.structured.idempotentReplay).toBe(true);

      // Conflito de idempotência com payload diferente
      const conflictIdemp = await callTool(accessToken, "create_world_map_pin_draft", {
        campaignId: pilotCampaignId,
        worldMapId: publishedWorldMapId,
        idempotencyKey: "atlas-pin-001",
        x: 0.11,
        y: 0.22,
        labelOverride: "Outro Ponto",
      });
      expect(conflictIdemp.isError).toBe(true);
      expect(conflictIdemp.structured.errorCode).toBe("IDEMPOTENCY_CONFLICT");

      // Bloqueia encounterId de outra campanha
      const crossCampEnc = await callTool(accessToken, "create_world_map_pin_draft", {
        campaignId: pilotCampaignId,
        worldMapId: publishedWorldMapId,
        idempotencyKey: "atlas-pin-cross-enc",
        x: 0.3,
        y: 0.3,
        labelOverride: "Pin Inválido",
        linkedEncounterIds: [otherEncounterId],
      });
      expect(crossCampEnc.isError).toBe(true);
      expect(crossCampEnc.structured.errorCode).toBe("NOT_FOUND");

      // 3) Cria rota em rascunho privado
      const createRouteRes = await callTool(accessToken, "create_world_map_route_draft", {
        campaignId: pilotCampaignId,
        worldMapId: publishedWorldMapId,
        idempotencyKey: "atlas-route-001",
        name: "Estrada de Lotharan a Neruun",
        toPinId: pinId,
        waypoints: [
          { x: 0.63, y: 0.36 },
          { x: 0.55, y: 0.43 },
          { x: 0.46, y: 0.5 },
        ],
        distanceValue: 45,
        distanceUnit: "léguas",
        durationDays: 3,
        travelType: "trail",
        publicNotes: "Caminho antigo de pedras cobertas de musgo.",
        privateHazards: "SEGREDO_PERIGO_ROTA",
        privateNotes: "SEGREDO_NOTA_ROTA",
      });
      expect(createRouteRes.isError).toBe(false);
      expect(createRouteRes.structured.visibleToPlayers).toBe(false);
      expect(createRouteRes.structured.status).toBe("draft");
      const routeId = String(createRouteRes.structured.routeId);

      // 4) Cria acampamento privado (kind="camp")
      const createCampRes = await callTool(accessToken, "create_world_map_journey_draft", {
        campaignId: pilotCampaignId,
        worldMapId: publishedWorldMapId,
        idempotencyKey: "atlas-camp-001",
        kind: "camp",
        title: "Acampamento da Árvore Rachada",
        dayLabel: "Noite 1",
        publicSummary: "Clareira seca próxima a um riacho.",
        privateNotes: "SEGREDO_ACAMPAMENTO_MCP",
        x: 0.55,
        y: 0.43,
        routeId,
      });
      expect(createCampRes.isError).toBe(false);
      expect(createCampRes.structured.visibleToPlayers).toBe(false);
      expect(createCampRes.structured.kind).toBe("camp");
      const campEventId = String(createCampRes.structured.eventId);

      // 5) Cria encontro posicionado no Atlas (kind="encounter" + encounterId)
      const createEncEvRes = await callTool(accessToken, "create_world_map_journey_draft", {
        campaignId: pilotCampaignId,
        worldMapId: publishedWorldMapId,
        idempotencyKey: "atlas-enc-ev-001",
        kind: "encounter",
        title: "Emboscada na Ponte de Neruun",
        dayLabel: "Dia 2",
        publicSummary: "Sinais de luta recente junto à ponte.",
        privateNotes: "SEGREDO_ENCONTRO_NO_MAPA",
        x: 0.5,
        y: 0.47,
        routeId,
        pinId,
        encounterId: pilotEncounterId,
      });
      expect(createEncEvRes.isError).toBe(false);
      expect(createEncEvRes.structured.visibleToPlayers).toBe(false);
      expect(createEncEvRes.structured.kind).toBe("encounter");
      expect(createEncEvRes.structured.encounterId).toBe(pilotEncounterId);
      const encEventId = String(createEncEvRes.structured.eventId);

      // 6) PROVA DE INVISIBILIDADE TOTAL: jogador lê o Atlas PUBLICADO e não vê NADA do MCP
      const playerBeforeReveal = await fetchWorldMapAsPlayer();
      expect(playerBeforeReveal.activeMap?.id).toBe(publishedWorldMapId);
      expect(playerBeforeReveal.activeMap?.pins).toHaveLength(0);
      expect(playerBeforeReveal.activeMap?.routes ?? []).toHaveLength(0);
      expect(playerBeforeReveal.activeMap?.journeyEvents ?? []).toHaveLength(0);
      expect(playerBeforeReveal.locations).toHaveLength(0);
      expect(playerBeforeReveal.encounters).toBeUndefined();
      const rawBefore = JSON.stringify(playerBeforeReveal);
      expect(rawBefore).not.toContain("Torre Submersa");
      expect(rawBefore).not.toContain("Estrada de Lotharan");
      expect(rawBefore).not.toContain("Acampamento da Árvore Rachada");
      expect(rawBefore).not.toContain("Emboscada na Ponte");
      expect(rawBefore).not.toContain("SEGREDO_");
      expect(rawBefore).not.toContain(pilotEncounterId);

      // 7) Revisão via MCP funciona enquanto ainda gm-secret (e falha com stale expectedRevision)
      const staleRev = await callTool(accessToken, "revise_world_map_pin_draft", {
        campaignId: pilotCampaignId,
        pinId,
        expectedRevision: 99,
        idempotencyKey: "atlas-pin-rev-stale",
        notes: "Não deveria salvar",
      });
      expect(staleRev.isError).toBe(true);
      expect(staleRev.structured.errorCode).toBe("REVISION_CONFLICT");

      const okRevPin = await callTool(accessToken, "revise_world_map_pin_draft", {
        campaignId: pilotCampaignId,
        pinId,
        expectedRevision: 1,
        idempotencyKey: "atlas-pin-rev-1",
        notes: "Nota revisada ainda secreta",
      });
      expect(okRevPin.isError).toBe(false);
      expect(okRevPin.structured.revision).toBe(2);

      // 8) Mestre revela manualmente pin, rota e acampamento na UI/API do Mestre
      await journeyStore.revealWorldMapPin(gmUserId, pilotCampaignId, pinId, {
        expectedRevision: 2,
        revealScope: "party",
        revealedToUserIds: [],
        explorationStatus: "discovered",
        alsoPublishLocation: false,
        recordDiscoveryEvent: false,
        dayLabel: "",
      });
      await journeyStore.updateWorldMapRoute(gmUserId, pilotCampaignId, routeId, {
        expectedRevision: 1,
        status: "planned",
        revealScope: "party",
      });
      await journeyStore.updateWorldMapJourneyEvent(gmUserId, pilotCampaignId, campEventId, {
        expectedRevision: 1,
        revealScope: "party",
      });

      // Jogador agora vê pin, rota e acampamento revelados, mas ZERO segredos e ZERO encontro oculto!
      const playerAfterReveal = await fetchWorldMapAsPlayer();
      expect(playerAfterReveal.activeMap?.pins.map((p) => p.id)).toEqual([pinId]);
      expect(playerAfterReveal.activeMap?.pins[0]?.linkedEncounterIds).toBeUndefined();
      expect(playerAfterReveal.activeMap?.routes?.map((r) => r.id)).toEqual([routeId]);
      expect(playerAfterReveal.activeMap?.routes?.[0]?.privateHazards).toBeUndefined();
      expect(playerAfterReveal.activeMap?.journeyEvents?.map((e) => e.id)).toEqual([campEventId]);
      const rawAfter = JSON.stringify(playerAfterReveal);
      expect(rawAfter).not.toContain("SEGREDO_");
      expect(rawAfter).not.toContain(pilotEncounterId);
      expect(rawAfter).not.toContain(encEventId);

      // 9) PROTEÇÃO PÓS-REVELAÇÃO: MCP é bloqueado (ALREADY_VISIBLE_TO_PLAYERS) ao tentar editar itens já visíveis!
      const blockedPinRev = await callTool(accessToken, "revise_world_map_pin_draft", {
        campaignId: pilotCampaignId,
        pinId,
        expectedRevision: 3,
        idempotencyKey: "atlas-pin-rev-after-reveal",
        labelOverride: "Tentativa de alterar pin já visível",
      });
      expect(blockedPinRev.isError).toBe(true);
      expect(blockedPinRev.structured.errorCode).toBe("ALREADY_VISIBLE_TO_PLAYERS");

      const blockedRouteRev = await callTool(accessToken, "revise_world_map_route_draft", {
        campaignId: pilotCampaignId,
        routeId,
        expectedRevision: 2,
        idempotencyKey: "atlas-route-rev-after-reveal",
        name: "Tentativa de alterar rota já revelada",
      });
      expect(blockedRouteRev.isError).toBe(true);
      expect(blockedRouteRev.structured.errorCode).toBe("ALREADY_VISIBLE_TO_PLAYERS");

      const blockedCampRev = await callTool(accessToken, "revise_world_map_journey_draft", {
        campaignId: pilotCampaignId,
        eventId: campEventId,
        expectedRevision: 2,
        idempotencyKey: "atlas-camp-rev-after-reveal",
        title: "Tentativa de alterar acampamento já revelado",
      });
      expect(blockedCampRev.isError).toBe(true);
      expect(blockedCampRev.structured.errorCode).toBe("ALREADY_VISIBLE_TO_PLAYERS");

      // Mas o encontro ainda oculto (encEventId) continua editável pelo MCP
      const okEncRev = await callTool(accessToken, "revise_world_map_journey_draft", {
        campaignId: pilotCampaignId,
        eventId: encEventId,
        expectedRevision: 1,
        idempotencyKey: "atlas-enc-ev-rev-1",
        dayLabel: "Noite 2",
      });
      expect(okEncRev.isError).toBe(false);
      expect(okEncRev.structured.revision).toBe(2);

      // 10) Revogação instantânea bloqueia imediatamente mesmo com JWT não expirado
      const revokeRes = await revokeRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/revoke`, {
          method: "POST",
          headers: {
            host: "localhost:3000",
            cookie: gmCookie,
            origin: ORIGIN,
            "sec-fetch-site": "same-origin",
            "content-type": "application/json",
          },
          body: JSON.stringify({ mode: "grant", grantId }),
        }),
      );
      expect(revokeRes.status).toBe(200);

      const afterRevoke = await callTool(accessToken, "list_world_maps", {
        campaignId: pilotCampaignId,
      });
      expect(afterRevoke.isError).toBe(true);
      expect(afterRevoke.structured.errorCode).toBe("GRANT_NOT_FOUND");
    });
  },
);
