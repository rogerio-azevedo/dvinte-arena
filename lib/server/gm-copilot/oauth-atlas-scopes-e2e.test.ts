import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  GM_CAMPAIGN_TABLE_SCOPES,
  GM_COPILOT_OAUTH_SCOPES,
  GM_COPILOT_SCOPES,
} from "@/lib/game/gm-copilot/scopes";

const TEST_DB_URL =
  process.env.MCP_QA_DATABASE_URL?.trim() || process.env.WORLD_MAP_QA_DATABASE_URL?.trim();
const HAS_QA_DB = Boolean(TEST_DB_URL);

const LEGACY_SIX_SCOPES = [
  "campaign:read",
  "campaign:draft",
  "campaign:npc:read",
  "campaign:npc:draft",
  "campaign:roster:draft",
  "campaign:encounter:draft",
] as const;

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
  "Copiloto MCP — OAuth 2.1 Atlas (conexão nova, CIMD stale, reautorização incremental, recusa, revogação e isolamento por campanha)",
  () => {
    const ORIGIN = "http://localhost:3000";
    const RESOURCE = `${ORIGIN}/api/mcp`;
    const CIMD_CLIENT_ID = `https://chatgpt-sim-${randomUUID().slice(0, 8)}.example/oauth/client.json`;
    const STALE_CIMD_CLIENT_ID = `https://cimd-stale-${randomUUID().slice(0, 8)}.example/oauth/client.json`;
    const REDIRECT_URI = "https://chatgpt.com/connector_platform_oauth_redirect";
    const GM_EMAIL = `gm.oauth.atlas.${randomUUID().slice(0, 8)}@dvinte.local`;
    const GM_PASS = "OAuthAtlas!2026";

    let tempAssetDir = "";
    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let mcpRoutes: typeof import("@/app/api/mcp/route");
    let discovery: typeof import("@/lib/server/gm-copilot/discovery");
    let consentContextRoute: typeof import("@/app/api/mesa/conexoes-ia/consent-context/route");
    let consentRoute: typeof import("@/app/api/mesa/conexoes-ia/consent/route");
    let grantsRoute: typeof import("@/app/api/mesa/conexoes-ia/grants/route");
    let revokeRoute: typeof import("@/app/api/mesa/conexoes-ia/revoke/route");
    let assetsRoute: typeof import("@/app/api/mesa/[campaignId]/assets/route");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");
    let worldMapStore: typeof import("@/lib/server/gm-campaign/world-map-store");
    let oauthAuthorize: typeof import("@/lib/server/gm-copilot/oauth-authorize");

    let gmUserId = "";
    let gmCookie = "";
    let campaignAId = "";
    let campaignBId = "";
    let campaignCId = "";
    let worldMapAId = "";

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("URL do banco de QA precisa apontar para Postgres loopback local.");
      }
      tempAssetDir = mkdtempSync(path.join(os.tmpdir(), "dvinte-oauth-atlas-"));
      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.BETTER_AUTH_URL = ORIGIN;
      process.env.BETTER_AUTH_SECRET =
        process.env.BETTER_AUTH_SECRET || "qa-secret-disposable-at-least-32-chars-long-2026";
      process.env.MCP_RESOURCE_URL = RESOURCE;
      process.env.GM_CAMPAIGN_ENABLED = "true";
      process.env.MCP_ENABLED = "true";
      process.env.GM_LOCAL_ASSET_STORAGE_DIR = tempAssetDir;
      delete process.env.R2_ACCOUNT_ID;

      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      authRoutes = await import("@/app/api/auth/[...all]/route");
      mcpRoutes = await import("@/app/api/mcp/route");
      discovery = await import("@/lib/server/gm-copilot/discovery");
      consentContextRoute = await import(
        "@/app/api/mesa/conexoes-ia/consent-context/route"
      );
      consentRoute = await import("@/app/api/mesa/conexoes-ia/consent/route");
      grantsRoute = await import("@/app/api/mesa/conexoes-ia/grants/route");
      revokeRoute = await import("@/app/api/mesa/conexoes-ia/revoke/route");
      assetsRoute = await import("@/app/api/mesa/[campaignId]/assets/route");
      gmStore = await import("@/lib/server/gm-campaign/store");
      worldMapStore = await import("@/lib/server/gm-campaign/world-map-store");
      oauthAuthorize = await import("@/lib/server/gm-copilot/oauth-authorize");

      const signUpGm = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/sign-up/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({ name: "Mestre OAuth Atlas", email: GM_EMAIL, password: GM_PASS }),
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

      // 3 campanhas: A (principal com Atlas), B (escopos reduzidos), C (nunca autorizada)
      campaignAId = (
        await gmStore.createGmCampaign(gmUserId, {
          title: "Campanha A — Atlas Completo",
          description: "Campanha com Atlas para teste OAuth.",
          alias: "Mestre",
        })
      ).id;
      campaignBId = (
        await gmStore.createGmCampaign(gmUserId, {
          title: "Campanha B — Apenas Mapas Legados",
          description: "Mantém escopos reduzidos mesmo quando A recebe Atlas.",
          alias: "Mestre",
        })
      ).id;
      campaignCId = (
        await gmStore.createGmCampaign(gmUserId, {
          title: "Campanha C — Nunca Autorizada",
          description: "Isolada.",
          alias: "Mestre",
        })
      ).id;

      // Cria Atlas real na Campanha A e na Campanha B
      for (const cid of [campaignAId, campaignBId]) {
        const uploadForm = new FormData();
        uploadForm.append(
          "file",
          new File([Buffer.from(makeSyntheticPng(1600, 900))], "atlas.png", {
            type: "image/png",
          }),
        );
        uploadForm.append("kind", "world-map");
        uploadForm.append("visibility", "gm-secret");
        const assetRes = await assetsRoute.POST(
          new Request(`${ORIGIN}/api/mesa/${cid}/assets`, {
            method: "POST",
            headers: {
              host: "localhost:3000",
              origin: ORIGIN,
              "sec-fetch-site": "same-origin",
              cookie: gmCookie,
            },
            body: uploadForm,
          }),
          { params: Promise.resolve({ campaignId: cid }) },
        );
        expect(assetRes.status).toBe(200);
        const asset = (await assetRes.json()) as { id: string };
        const wm = await worldMapStore.createCampaignWorldMap(gmUserId, cid, {
          mode: "asset",
          name: cid === campaignAId ? "Atlas de Elathar A" : "Atlas de Elathar B",
          description: "Atlas para teste OAuth.",
          assetId: asset.id,
          imageWidth: 1600,
          imageHeight: 900,
          mapScale: "world",
        });
        if (cid === campaignAId) worldMapAId = wm.id;
      }

      // Garante oauth_resource configurado
      const existingResource = await db
        .select()
        .from(schema.oauthResource)
        .where(eq(schema.oauthResource.identifier, RESOURCE));
      if (existingResource.length > 0) {
        await db
          .update(schema.oauthResource)
          .set({ allowedScopes: null, updatedAt: new Date() })
          .where(eq(schema.oauthResource.identifier, RESOURCE));
      } else {
        await db.insert(schema.oauthResource).values({
          id: randomUUID(),
          identifier: RESOURCE,
          name: "DVinte MCP",
          allowedScopes: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }

      // Registra cliente E2E local (sem fetch externo de rede) + cliente CIMD legado (6 escopos)
      await db.insert(schema.oauthClient).values([
        {
          id: randomUUID(),
          clientId: CIMD_CLIENT_ID,
          name: "ChatGPT (Piloto E2E)",
          uri: "https://chatgpt.com",
          redirectUris: [REDIRECT_URI],
          grantTypes: ["authorization_code", "refresh_token"],
          responseTypes: ["code"],
          tokenEndpointAuthMethod: "none",
          requirePKCE: true,
          scopes: [...GM_COPILOT_OAUTH_SCOPES],
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: randomUUID(),
          clientId: STALE_CIMD_CLIENT_ID,
          clientDiscoveryId: "cimd",
          name: "ChatGPT (CIMD legado 6 escopos)",
          uri: "https://chatgpt.com",
          redirectUris: [REDIRECT_URI],
          grantTypes: ["authorization_code", "refresh_token"],
          responseTypes: ["code"],
          tokenEndpointAuthMethod: "none",
          requirePKCE: true,
          scopes: ["openid", "offline_access", ...LEGACY_SIX_SCOPES],
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]);

      await db.insert(schema.oauthClientResource).values([
        {
          id: randomUUID(),
          clientId: CIMD_CLIENT_ID,
          resourceId: RESOURCE,
          createdAt: new Date(),
        },
        {
          id: randomUUID(),
          clientId: STALE_CIMD_CLIENT_ID,
          resourceId: RESOURCE,
          createdAt: new Date(),
        },
      ]);
    });

    afterAll(() => {
      process.env.MCP_ENABLED = "false";
      delete process.env.GM_LOCAL_ASSET_STORAGE_DIR;
      if (tempAssetDir) {
        rmSync(tempAssetDir, { recursive: true, force: true });
      }
    });

    async function callMcpRpc(
      token: string | null,
      method: string,
      params: Record<string, unknown> = {},
      options?: { contentType?: string | null },
    ): Promise<{ status: number; headers: Headers; body: Record<string, unknown> }> {
      const headers: Record<string, string> = {
        accept: "application/json, text/event-stream",
      };
      if (options?.contentType !== null) {
        headers["content-type"] = options?.contentType ?? "application/json";
      }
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
        try {
          body = JSON.parse(rawText) as Record<string, unknown>;
        } catch {
          body = { rawText };
        }
      }
      return { status: res.status, headers: res.headers, body };
    }

    async function startAuthorize(
      scopeString: string,
      options?: { prompt?: string | null; includeResource?: boolean },
    ) {
      const verifier = randomBytes(32).toString("base64url");
      const challenge = pkceChallenge(verifier);
      const state = randomBytes(12).toString("hex");

      const authzUrl = new URL(`${ORIGIN}/api/auth/oauth2/authorize`);
      authzUrl.searchParams.set("response_type", "code");
      authzUrl.searchParams.set("client_id", CIMD_CLIENT_ID);
      authzUrl.searchParams.set("redirect_uri", REDIRECT_URI);
      authzUrl.searchParams.set("scope", scopeString);
      authzUrl.searchParams.set("state", state);
      authzUrl.searchParams.set("code_challenge", challenge);
      authzUrl.searchParams.set("code_challenge_method", "S256");
      if (options?.includeResource !== false) {
        authzUrl.searchParams.set("resource", RESOURCE);
      }
      if (options?.prompt) {
        authzUrl.searchParams.set("prompt", options.prompt);
      }

      const authzRes = await authRoutes.GET(
        new Request(authzUrl.toString(), { headers: { cookie: gmCookie } }),
      );
      const location = authzRes.headers.get("location") ?? "";
      return { authzRes, location, verifier, state };
    }

    async function fetchConsentContext(signedQuery: string) {
      const res = await consentContextRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/consent-context`, {
          method: "POST",
          headers: {
            host: "localhost:3000",
            cookie: gmCookie,
            origin: ORIGIN,
            "sec-fetch-site": "same-origin",
            "content-type": "application/json",
          },
          body: JSON.stringify({ oauthQuery: signedQuery }),
        }),
      );
      expect(res.status).toBe(200);
      return (await res.json()) as {
        requestedCopilotScopes: string[];
        previouslyConsentedScopes: string[];
        optionalAdditionalScopes: string[];
        existingOAuthConsentScopes: string[];
        hasExistingOAuthConsent: boolean;
        gmCampaigns: Array<{
          id: string;
          alreadyAuthorized: boolean;
          existingScopes: string[];
        }>;
      };
    }

    async function approveConsentAndExchangeTokens(input: {
      signedQuery: string;
      verifier: string;
      state: string;
      campaignIds: string[];
      scopes: string[];
    }) {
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
            oauthQuery: input.signedQuery,
            campaignIds: input.campaignIds,
            scopes: input.scopes,
            ttlDays: 30,
          }),
        }),
      );
      expect(grantRes.status).toBe(200);
      const grantBody = (await grantRes.json()) as {
        acceptedScopeString: string;
        grants: Array<{ id: string; campaignId: string; scopes: string[] }>;
      };

      const oauthConsentRes = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/oauth2/consent`, {
          method: "POST",
          headers: { cookie: gmCookie, origin: ORIGIN, "content-type": "application/json" },
          body: JSON.stringify({
            accept: true,
            scope: grantBody.acceptedScopeString,
            oauth_query: input.signedQuery,
          }),
        }),
      );
      expect(oauthConsentRes.status).toBe(200);
      const cbUrl = new URL(((await oauthConsentRes.json()) as { url: string }).url);
      expect(cbUrl.searchParams.get("state")).toBe(input.state);
      const code = cbUrl.searchParams.get("code");
      expect(code).toBeTruthy();

      const tokenRes = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/oauth2/token`, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            client_id: CIMD_CLIENT_ID,
            code: code!,
            redirect_uri: REDIRECT_URI,
            code_verifier: input.verifier,
            resource: RESOURCE,
          }).toString(),
        }),
      );
      expect(tokenRes.status).toBe(200);
      const tokens = (await tokenRes.json()) as {
        access_token: string;
        refresh_token?: string;
        scope: string;
      };
      return {
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        tokenScope: tokens.scope,
        grants: grantBody.grants,
      };
    }

    it("1) Discovery anuncia os 8 escopos e POST /api/mcp anônimo (mesmo sem JSON Content-Type) retorna 401 RFC 9728 sem estreitar escopo para campaign:read", async () => {
      const prRes = await discovery.handleProtectedResourceMetadata(
        new Request(`${ORIGIN}/.well-known/oauth-protected-resource/api/mcp`),
      );
      expect(prRes.status).toBe(200);
      const prMeta = (await prRes.json()) as { scopes_supported: string[] };
      expect(prMeta.scopes_supported).toEqual([...GM_COPILOT_SCOPES]);

      const asRes = await discovery.handleAuthServerMetadata(
        new Request(`${ORIGIN}/.well-known/oauth-authorization-server`),
      );
      expect(asRes.status).toBe(200);
      const asMeta = (await asRes.json()) as { scopes_supported: string[] };
      expect(asMeta.scopes_supported).toEqual(expect.arrayContaining([...GM_COPILOT_OAUTH_SCOPES]));

      // Sonda anônima SEM Content-Type: application/json (como o cliente Python do ChatGPT)
      const probeNoCt = await callMcpRpc(null, "initialize", {}, { contentType: null });
      expect(probeNoCt.status).toBe(401);
      const wwwNoCt = probeNoCt.headers.get("www-authenticate") ?? "";
      expect(wwwNoCt).toContain(`resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/api/mcp"`);
      expect(wwwNoCt).not.toContain('scope="campaign:read"');
      expect(probeNoCt.headers.get("access-control-expose-headers")).toContain("WWW-Authenticate");

      // Sonda anônima COM Content-Type: application/json
      const probeJson = await callMcpRpc(null, "tools/list");
      expect(probeJson.status).toBe(401);
      const wwwJson = probeJson.headers.get("www-authenticate") ?? "";
      expect(wwwJson).toContain("resource_metadata=");
      expect(wwwJson).not.toContain('scope="campaign:read"');
    });

    it("2) Cliente CIMD stale no banco (6 escopos) sincroniza automaticamente no /authorize e permite reautorização incremental preservando escopos antigos + isolamento por campanha", async () => {
      // Passo 0: Verifica sincronização automática de cliente CIMD legado (6 -> 10 escopos)
      const synced = await oauthAuthorize.syncCimdClientScopesIfNeeded(STALE_CIMD_CLIENT_ID);
      expect(synced?.scopes).toEqual(expect.arrayContaining([...GM_COPILOT_OAUTH_SCOPES]));
      const [syncedClient] = await db
        .select({ scopes: schema.oauthClient.scopes })
        .from(schema.oauthClient)
        .where(eq(schema.oauthClient.clientId, STALE_CIMD_CLIENT_ID));
      expect(syncedClient?.scopes).toEqual(expect.arrayContaining([...GM_COPILOT_OAUTH_SCOPES]));

      // Passo A: Conexão inicial onde o cliente envia apenas os 6 escopos antigos em cache,
      // e o Mestre aprova SEM marcar os 2 escopos opcionais do Atlas (zero concessão implícita!).
      const step1 = await startAuthorize(
        `openid offline_access ${LEGACY_SIX_SCOPES.join(" ")}`,
      );
      expect(step1.authzRes.status).toBe(302);
      expect(step1.location).toContain("/mesa/conexoes-ia/consentir");

      const signed1 = extractSignedQueryFromUrl(step1.location);
      const ctx1 = await fetchConsentContext(signed1);
      expect(ctx1.requestedCopilotScopes).toEqual([...LEGACY_SIX_SCOPES]);
      expect(ctx1.previouslyConsentedScopes).toEqual([]);
      expect(ctx1.optionalAdditionalScopes).toEqual(
        GM_COPILOT_SCOPES.filter(
          (s) => !(LEGACY_SIX_SCOPES as readonly string[]).includes(s),
        ),
      );
      expect(ctx1.optionalAdditionalScopes).toEqual(
        expect.arrayContaining(["campaign:world:read", "campaign:world:draft"]),
      );

      // Mestre aprova Campanha A com os 6 escopos (deixa os 2 opcionais do Atlas DESMARCADOS)
      const legacyAuth = await approveConsentAndExchangeTokens({
        signedQuery: signed1,
        verifier: step1.verifier,
        state: step1.state,
        campaignIds: [campaignAId],
        scopes: [...LEGACY_SIX_SCOPES],
      });
      expect(legacyAuth.refreshToken).toBeTruthy();

      // Mestre também concede Campanha B somente com campaign:read e campaign:draft via /grants
      const grantBRes = await grantsRoute.POST(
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
            clientId: CIMD_CLIENT_ID,
            campaignIds: [campaignBId],
            scopes: ["campaign:read", "campaign:draft"],
            ttlDays: 30,
          }),
        }),
      );
      expect(grantBRes.status).toBe(200);

      // list_authorized_campaigns mostra exatamente 6 escopos em A, 2 em B, e nada de C
      const listBefore = await callMcpRpc(legacyAuth.accessToken, "tools/call", {
        name: "list_authorized_campaigns",
        arguments: {},
      });
      expect(listBefore.status).toBe(200);
      const campaignsBefore = (
        listBefore.body.result as {
          structuredContent: { campaigns: Array<{ campaignId: string; grantedScopes: string[] }> };
        }
      ).structuredContent.campaigns;
      expect(campaignsBefore.find((c) => c.campaignId === campaignAId)?.grantedScopes).toEqual([
        ...LEGACY_SIX_SCOPES,
      ]);
      expect(campaignsBefore.find((c) => c.campaignId === campaignBId)?.grantedScopes).toEqual([
        "campaign:read",
        "campaign:draft",
      ]);
      expect(campaignsBefore.find((c) => c.campaignId === campaignCId)).toBeUndefined();

      // Passo B: Chamada a list_world_maps falha com 403 insufficient_scope CUMULATIVO
      // (preservando os 6 escopos já detidos + campaign:world:read!)
      const deniedWorld = await callMcpRpc(legacyAuth.accessToken, "tools/call", {
        name: "list_world_maps",
        arguments: { campaignId: campaignAId },
      });
      expect(deniedWorld.status).toBe(403);
      const www403 = deniedWorld.headers.get("www-authenticate") ?? "";
      expect(www403).toContain('error="insufficient_scope"');
      expect(www403).toContain("campaign:read");
      expect(www403).toContain("campaign:encounter:draft");
      expect(www403).toContain("campaign:world:read");
      expect(deniedWorld.headers.get("access-control-expose-headers")).toContain("WWW-Authenticate");

      // Passo C: RECUSA na reautorização incremental NÃO amplia nada!
      const refusedStep = await startAuthorize("campaign:world:read");
      expect(refusedStep.authzRes.status).toBe(302);
      expect(refusedStep.location).toContain("/mesa/conexoes-ia/consentir");
      const refusedSigned = extractSignedQueryFromUrl(refusedStep.location);
      const denyRes = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/oauth2/consent`, {
          method: "POST",
          headers: { cookie: gmCookie, origin: ORIGIN, "content-type": "application/json" },
          body: JSON.stringify({
            accept: false,
            oauth_query: refusedSigned,
          }),
        }),
      );
      expect(denyRes.status).toBe(200);
      const denyPayload = (await denyRes.json()) as { url: string };
      expect(denyPayload.url).toContain("error=access_denied");

      // Confirma que oauth_consent continuou com os 6 escopos e list_world_maps segue bloqueado
      const [consentAfterDeny] = await db
        .select({ scopes: schema.oauthConsent.scopes })
        .from(schema.oauthConsent)
        .where(
          and(
            eq(schema.oauthConsent.userId, gmUserId),
            eq(schema.oauthConsent.clientId, CIMD_CLIENT_ID),
          ),
        );
      expect(consentAfterDeny?.scopes).not.toContain("campaign:world:read");
      expect(
        (
          await callMcpRpc(legacyAuth.accessToken, "tools/call", {
            name: "list_world_maps",
            arguments: { campaignId: campaignAId },
          })
        ).status,
      ).toBe(403);

      // Passo D: Reautorização incremental DELTA-ONLY (cliente envia APENAS `scope="campaign:world:read"`,
      // SEM openid, SEM offline_access e SEM os 6 escopos antigos — exatamente como clientes incrementais!)
      const incStep = await startAuthorize("campaign:world:read");
      expect(incStep.authzRes.status).toBe(302);
      expect(incStep.location).toContain("/mesa/conexoes-ia/consentir");
      const incSigned = extractSignedQueryFromUrl(incStep.location);
      const incCtx = await fetchConsentContext(incSigned);
      expect(incCtx.hasExistingOAuthConsent).toBe(true);
      expect(incCtx.requestedCopilotScopes).toEqual(["campaign:world:read"]);
      expect(incCtx.previouslyConsentedScopes).toEqual([...LEGACY_SIX_SCOPES]);
      expect(incCtx.optionalAdditionalScopes).toEqual(
        GM_COPILOT_SCOPES.filter(
          (s) =>
            !(LEGACY_SIX_SCOPES as readonly string[]).includes(s) &&
            s !== "campaign:world:read",
        ),
      );
      expect(incCtx.optionalAdditionalScopes).toContain("campaign:world:draft");

      // Mestre preserva os 6 antigos + aprova campaign:world:read + marca explicitamente os demais escopos de campanha
      // SOMENTE na Campanha A (deixa Campanha B e C desmarcadas e deixa escopos de economia/personagem desmarcados!)
      const upgraded = await approveConsentAndExchangeTokens({
        signedQuery: incSigned,
        verifier: incStep.verifier,
        state: incStep.state,
        campaignIds: [campaignAId],
        scopes: [...GM_CAMPAIGN_TABLE_SCOPES],
      });
      // Preserva refresh_token (offline_access mantido) e emite todos os escopos de campanha no token!
      expect(upgraded.refreshToken).toBeTruthy();
      for (const scope of GM_CAMPAIGN_TABLE_SCOPES) {
        expect(upgraded.tokenScope.split(" ")).toContain(scope);
      }

      // Refresh token rotation também preserva todos os escopos de campanha!
      const refreshRes = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/oauth2/token`, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "refresh_token",
            client_id: CIMD_CLIENT_ID,
            refresh_token: upgraded.refreshToken!,
            resource: RESOURCE,
          }).toString(),
        }),
      );
      expect(refreshRes.status).toBe(200);
      const refreshed = (await refreshRes.json()) as {
        access_token: string;
        refresh_token?: string;
        scope: string;
      };
      for (const scope of GM_CAMPAIGN_TABLE_SCOPES) {
        expect(refreshed.scope.split(" ")).toContain(scope);
      }

      // list_authorized_campaigns: Campanha A agora tem os escopos de campanha; Campanha B manteve APENAS 2; C segue fora!
      const listAfter = await callMcpRpc(refreshed.access_token, "tools/call", {
        name: "list_authorized_campaigns",
        arguments: {},
      });
      expect(listAfter.status).toBe(200);
      const campaignsAfter = (
        listAfter.body.result as {
          structuredContent: { campaigns: Array<{ campaignId: string; grantedScopes: string[] }> };
        }
      ).structuredContent.campaigns;
      expect(campaignsAfter.find((c) => c.campaignId === campaignAId)?.grantedScopes).toEqual([
        ...GM_CAMPAIGN_TABLE_SCOPES,
      ]);
      expect(campaignsAfter.find((c) => c.campaignId === campaignBId)?.grantedScopes).toEqual([
        "campaign:read",
        "campaign:draft",
      ]);
      expect(campaignsAfter.find((c) => c.campaignId === campaignCId)).toBeUndefined();

      // list_world_maps FUNCIONA na Campanha A!
      const worldA = await callMcpRpc(refreshed.access_token, "tools/call", {
        name: "list_world_maps",
        arguments: { campaignId: campaignAId },
      });
      expect(worldA.status).toBe(200);
      const worldARes = worldA.body.result as {
        isError?: boolean;
        structuredContent: { ok: boolean; activeWorldMapId: string; total: number };
      };
      expect(worldARes.isError).toBeFalsy();
      expect(worldARes.structuredContent.ok).toBe(true);
      expect(worldARes.structuredContent.activeWorldMapId).toBe(worldMapAId);

      // Limite por campanha: Campanha B (só 2 escopos) continua BLOQUEADA para Atlas mesmo com JWT de 8 escopos!
      const worldB = await callMcpRpc(refreshed.access_token, "tools/call", {
        name: "list_world_maps",
        arguments: { campaignId: campaignBId },
      });
      expect(worldB.status).toBe(200);
      const worldBRes = worldB.body.result as {
        isError?: boolean;
        structuredContent: { errorCode: string };
      };
      expect(worldBRes.isError).toBe(true);
      expect(worldBRes.structuredContent.errorCode).toBe("INSUFFICIENT_SCOPE");

      // Campanha C (nunca autorizada) continua BLOQUEADA com GRANT_NOT_FOUND
      const worldC = await callMcpRpc(refreshed.access_token, "tools/call", {
        name: "list_world_maps",
        arguments: { campaignId: campaignCId },
      });
      expect(worldC.status).toBe(200);
      const worldCRes = worldC.body.result as {
        isError?: boolean;
        structuredContent: { errorCode: string };
      };
      expect(worldCRes.isError).toBe(true);
      expect(worldCRes.structuredContent.errorCode).toBe("GRANT_NOT_FOUND");

      // Passo E: Revogação da conexão inteira bloqueia token ativo + refresh_token imediatamente
      const revClientRes = await revokeRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/revoke`, {
          method: "POST",
          headers: {
            host: "localhost:3000",
            cookie: gmCookie,
            origin: ORIGIN,
            "sec-fetch-site": "same-origin",
            "content-type": "application/json",
          },
          body: JSON.stringify({ mode: "client", clientId: CIMD_CLIENT_ID }),
        }),
      );
      expect(revClientRes.status).toBe(200);

      const afterRevokeWorldA = await callMcpRpc(refreshed.access_token, "tools/call", {
        name: "list_world_maps",
        arguments: { campaignId: campaignAId },
      });
      expect(
        (afterRevokeWorldA.body.result as { isError?: boolean; structuredContent: { errorCode: string } })
          .structuredContent.errorCode,
      ).toBe("GRANT_NOT_FOUND");

      if (refreshed.refresh_token) {
        const refreshAfterRevoke = await authRoutes.POST(
          new Request(`${ORIGIN}/api/auth/oauth2/token`, {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              grant_type: "refresh_token",
              client_id: CIMD_CLIENT_ID,
              refresh_token: refreshed.refresh_token,
              resource: RESOURCE,
            }).toString(),
          }),
        );
        expect(refreshAfterRevoke.status).toBeGreaterThanOrEqual(400);
      }
    });

    it("3) Conexão nova após revogação: tanto com 8 escopos quanto com cliente em cache de 6 escopos (opt-in explícito no consentir) entrega 8 escopos e libera list_world_maps", async () => {
      // Simula ChatGPT reconectando do zero ainda com os 6 escopos antigos em cache:
      const freshCached = await startAuthorize(
        `openid offline_access ${LEGACY_SIX_SCOPES.join(" ")}`,
      );
      expect(freshCached.authzRes.status).toBe(302);
      expect(freshCached.location).toContain("/mesa/conexoes-ia/consentir");

      const signed = extractSignedQueryFromUrl(freshCached.location);
      const ctx = await fetchConsentContext(signed);
      expect(ctx.hasExistingOAuthConsent).toBe(false);
      expect(ctx.requestedCopilotScopes).toEqual([...LEGACY_SIX_SCOPES]);
      expect(ctx.optionalAdditionalScopes).toEqual(
        GM_COPILOT_SCOPES.filter(
          (s) => !(LEGACY_SIX_SCOPES as readonly string[]).includes(s),
        ),
      );
      expect(ctx.optionalAdditionalScopes).toEqual(
        expect.arrayContaining(["campaign:world:read", "campaign:world:draft"]),
      );

      // Mestre marca explicitamente os escopos de campanha (incluindo Atlas) + seleciona apenas Campanha A
      const freshTokens = await approveConsentAndExchangeTokens({
        signedQuery: signed,
        verifier: freshCached.verifier,
        state: freshCached.state,
        campaignIds: [campaignAId],
        scopes: [...GM_CAMPAIGN_TABLE_SCOPES],
      });
      expect(freshTokens.refreshToken).toBeTruthy();

      const listRes = await callMcpRpc(freshTokens.accessToken, "tools/call", {
        name: "list_authorized_campaigns",
        arguments: {},
      });
      const campaigns = (
        listRes.body.result as {
          structuredContent: { campaigns: Array<{ campaignId: string; grantedScopes: string[] }> };
        }
      ).structuredContent.campaigns;
      expect(campaigns).toHaveLength(1);
      expect(campaigns[0]?.campaignId).toBe(campaignAId);
      expect(campaigns[0]?.grantedScopes).toEqual([...GM_CAMPAIGN_TABLE_SCOPES]);

      const worldRes = await callMcpRpc(freshTokens.accessToken, "tools/call", {
        name: "list_world_maps",
        arguments: { campaignId: campaignAId },
      });
      expect(worldRes.status).toBe(200);
      expect(
        (worldRes.body.result as { isError?: boolean; structuredContent: { activeWorldMapId: string } })
          .structuredContent.activeWorldMapId,
      ).toBe(worldMapAId);

      // Revoga grant individual da Campanha A e confirma bloqueio imediato
      const grantAId = freshTokens.grants[0]!.id;
      const revGrant = await revokeRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/revoke`, {
          method: "POST",
          headers: {
            host: "localhost:3000",
            cookie: gmCookie,
            origin: ORIGIN,
            "sec-fetch-site": "same-origin",
            "content-type": "application/json",
          },
          body: JSON.stringify({ mode: "grant", grantId: grantAId }),
        }),
      );
      expect(revGrant.status).toBe(200);

      const blockedAfterGrantRevoke = await callMcpRpc(freshTokens.accessToken, "tools/call", {
        name: "list_world_maps",
        arguments: { campaignId: campaignAId },
      });
      expect(
        (blockedAfterGrantRevoke.body.result as { structuredContent: { errorCode: string } })
          .structuredContent.errorCode,
      ).toBe("GRANT_NOT_FOUND");
    });

    it("3b) Conexão nova direta solicitando todos os 8 escopos (inclusive iniciando deslogado via /entrar -> /oauth2/continue -> /consentir)", async () => {
      // Limpa consentimento anterior para simular conexão limpa
      await revokeRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/revoke`, {
          method: "POST",
          headers: {
            host: "localhost:3000",
            cookie: gmCookie,
            origin: ORIGIN,
            "sec-fetch-site": "same-origin",
            "content-type": "application/json",
          },
          body: JSON.stringify({ mode: "client", clientId: CIMD_CLIENT_ID }),
        }),
      );

      const verifier = randomBytes(32).toString("base64url");
      const state = randomBytes(12).toString("hex");
      const authzUrl = new URL(`${ORIGIN}/api/auth/oauth2/authorize`);
      authzUrl.searchParams.set("response_type", "code");
      authzUrl.searchParams.set("client_id", CIMD_CLIENT_ID);
      authzUrl.searchParams.set("redirect_uri", REDIRECT_URI);
      authzUrl.searchParams.set("scope", GM_COPILOT_OAUTH_SCOPES.join(" "));
      authzUrl.searchParams.set("state", state);
      authzUrl.searchParams.set("code_challenge", pkceChallenge(verifier));
      authzUrl.searchParams.set("code_challenge_method", "S256");
      authzUrl.searchParams.set("resource", RESOURCE);

      // Chega DESLOGADO (sem cookie) -> redireciona para /entrar com query assinada
      const unauthzRes = await authRoutes.GET(new Request(authzUrl.toString()));
      expect(unauthzRes.status).toBe(302);
      const loginLocation = unauthzRes.headers.get("location") ?? "";
      expect(loginLocation).toContain("/entrar?");
      const loginSignedQuery = extractSignedQueryFromUrl(loginLocation);

      // Após login, LoginForm chama /api/auth/oauth2/continue({ postLogin: true, oauth_query })
      const continueRes = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/oauth2/continue`, {
          method: "POST",
          headers: { cookie: gmCookie, origin: ORIGIN, "content-type": "application/json" },
          body: JSON.stringify({
            postLogin: true,
            oauth_query: loginSignedQuery,
          }),
        }),
      );
      expect(continueRes.status).toBe(200);
      const continuePayload = (await continueRes.json()) as { redirect: boolean; url: string };
      expect(continuePayload.redirect).toBe(true);
      expect(continuePayload.url).toContain("/mesa/conexoes-ia/consentir");

      const consentSigned = extractSignedQueryFromUrl(continuePayload.url);
      const ctx = await fetchConsentContext(consentSigned);
      expect(ctx.requestedCopilotScopes).toEqual([...GM_COPILOT_SCOPES]);
      expect(ctx.optionalAdditionalScopes).toEqual([]);

      const tokens = await approveConsentAndExchangeTokens({
        signedQuery: consentSigned,
        verifier,
        state,
        campaignIds: [campaignAId],
        scopes: [...GM_CAMPAIGN_TABLE_SCOPES],
      });

      const listRes = await callMcpRpc(tokens.accessToken, "tools/call", {
        name: "list_authorized_campaigns",
        arguments: {},
      });
      const campaigns = (
        listRes.body.result as {
          structuredContent: { campaigns: Array<{ campaignId: string; grantedScopes: string[] }> };
        }
      ).structuredContent.campaigns;
      expect(campaigns).toHaveLength(1);
      expect(campaigns[0]?.grantedScopes).toEqual([...GM_CAMPAIGN_TABLE_SCOPES]);

      const worldRes = await callMcpRpc(tokens.accessToken, "tools/call", {
        name: "list_world_maps",
        arguments: { campaignId: campaignAId },
      });
      expect(worldRes.status).toBe(200);
      expect(
        (worldRes.body.result as { isError?: boolean; structuredContent: { ok: boolean } })
          .structuredContent.ok,
      ).toBe(true);
    });

    it("4) Hardening: pedido OAuth sem escopos do Copiloto (apenas openid, sem resource) e tentativa de forjar dvinte_client_scope continuam bloqueados", async () => {
      // Forjar dvinte_client_scope com scope=openid não pode abrir escopos de escrita
      const verifier = randomBytes(32).toString("base64url");
      const authzUrl = new URL(`${ORIGIN}/api/auth/oauth2/authorize`);
      authzUrl.searchParams.set("response_type", "code");
      authzUrl.searchParams.set("client_id", CIMD_CLIENT_ID);
      authzUrl.searchParams.set("redirect_uri", REDIRECT_URI);
      authzUrl.searchParams.set("scope", "openid");
      authzUrl.searchParams.set("dvinte_client_scope", "campaign:world:draft");
      authzUrl.searchParams.set("state", "spoof-check");
      authzUrl.searchParams.set("code_challenge", pkceChallenge(verifier));
      authzUrl.searchParams.set("code_challenge_method", "S256");
      authzUrl.searchParams.set("prompt", "consent");

      const authzRes = await authRoutes.GET(
        new Request(authzUrl.toString(), { headers: { cookie: gmCookie } }),
      );
      const location = authzRes.headers.get("location") ?? "";
      expect(location).toContain("/mesa/conexoes-ia/consentir");
      const signed = extractSignedQueryFromUrl(location);
      expect(signed).not.toContain("dvinte_client_scope");

      const escalateRes = await consentRoute.POST(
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
            oauthQuery: signed,
            campaignIds: [campaignAId],
            scopes: ["campaign:read", "campaign:world:draft"],
            ttlDays: 30,
          }),
        }),
      );
      expect(escalateRes.status).toBe(403);
    });
  },
);
