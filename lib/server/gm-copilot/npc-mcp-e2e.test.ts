import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GM_COPILOT_OAUTH_SCOPES, GM_COPILOT_SCOPES } from "@/lib/game/gm-copilot/scopes";

const TEST_DB_URL = process.env.MCP_QA_DATABASE_URL?.trim();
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
  "Copiloto MCP — NPCs, Fichas Completas e Hardening de Autorização (E2E Postgres)",
  () => {
    const ORIGIN = "http://localhost:3000";
    const RESOURCE = `${ORIGIN}/api/mcp`;
    const CLIENT_ID = `https://npc-pilot-${randomUUID().slice(0, 8)}.example/oauth/client.json`;
    const REDIRECT_URI = "http://127.0.0.1:6275/oauth/callback";
    const GM_EMAIL = `gm.npc.${randomUUID().slice(0, 8)}@dvinte.local`;
    const GM_PASS = "PilotoNpc!2026";
    const PLAYER_EMAIL = `player.npc.${randomUUID().slice(0, 8)}@dvinte.local`;
    const PLAYER_PASS = "JogadorNpc!2026";

    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let mcpRoutes: typeof import("@/app/api/mcp/route");
    let consentRoute: typeof import("@/app/api/mesa/conexoes-ia/consent/route");
    let revokeRoute: typeof import("@/app/api/mesa/conexoes-ia/revoke/route");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");
    let organizerStore: typeof import("@/lib/server/gm-campaign/organizer-store");

    let gmUserId = "";
    let playerUserId = "";
    let gmCookie = "";
    let pilotCampaignId = "";
    let otherCampaignId = "";
    let otherLocationId = "";
    let pilotLocationId = "";
    let brenaNpcId = "";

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

      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      authRoutes = await import("@/app/api/auth/[...all]/route");
      mcpRoutes = await import("@/app/api/mcp/route");
      consentRoute = await import("@/app/api/mesa/conexoes-ia/consent/route");
      revokeRoute = await import("@/app/api/mesa/conexoes-ia/revoke/route");
      gmStore = await import("@/lib/server/gm-campaign/store");
      organizerStore = await import("@/lib/server/gm-campaign/organizer-store");

      // Cria GM e Player sintéticos
      const signUpGm = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/sign-up/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({ name: "Mestre NPC QA", email: GM_EMAIL, password: GM_PASS }),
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
            name: "Jogador NPC QA",
            email: PLAYER_EMAIL,
            password: PLAYER_PASS,
          }),
        }),
      );
      playerUserId = ((await signUpPlayer.json()) as { user: { id: string } }).user.id;

      const pilot = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha Piloto Personagens",
        description: "Campanha fictícia para QA de NPCs, fichas e encontros.",
        alias: "Mestre",
      });
      pilotCampaignId = pilot.id;

      const other = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha Externa Isolada",
        description: "Nunca autorizada.",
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

      const locPilot = await organizerStore.createCampaignLocation(gmUserId, pilotCampaignId, {
        name: "Cais das Brumas",
        kind: "landmark",
        visibility: "public",
        publicDescription: "Ancoradouro fluvial.",
        tags: [],
      });
      pilotLocationId = locPilot.id;

      const locOther = await organizerStore.createCampaignLocation(gmUserId, otherCampaignId, {
        name: "Fortaleza Proibida",
        kind: "dungeon",
        visibility: "gm-secret",
        publicDescription: "Local de outra campanha.",
        tags: [],
      });
      otherLocationId = locOther.id;

      // Atualiza recurso e cliente CIMD com todos os escopos atuais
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
        name: "NPC Pilot Inspector",
        uri: "https://npc-pilot.example",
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

    it("Hardening: consent/route não amplia escopos quando OAuth omite escopos do Copiloto e grants de mapa não autorizam NPCs", async () => {
      // 1) Solicitação OAuth assinada SEM escopos do Copiloto (apenas openid, sem resource):
      // tentar escalar para escrita em consent/route.ts DEVE retornar 403!
      const verifier = randomBytes(32).toString("base64url");
      const authzUrl = new URL(`${ORIGIN}/api/auth/oauth2/authorize`);
      authzUrl.searchParams.set("response_type", "code");
      authzUrl.searchParams.set("client_id", CLIENT_ID);
      authzUrl.searchParams.set("redirect_uri", REDIRECT_URI);
      authzUrl.searchParams.set("scope", "openid");
      authzUrl.searchParams.set("state", "empty-copilot-scope");
      authzUrl.searchParams.set("code_challenge", pkceChallenge(verifier));
      authzUrl.searchParams.set("code_challenge_method", "S256");
      authzUrl.searchParams.set("prompt", "consent");

      const authzRes = await authRoutes.GET(
        new Request(authzUrl.toString(), { headers: { cookie: gmCookie } }),
      );
      const location = authzRes.headers.get("location") ?? "";
      expect(location).toContain("/mesa/conexoes-ia/consentir");
      const signedQuery = extractSignedQueryFromUrl(location);
      expect(signedQuery).toContain("sig=");

      const escalatedRes = await consentRoute.POST(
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
            scopes: ["campaign:read", "campaign:npc:draft"],
            ttlDays: 30,
          }),
        }),
      );
      expect(escalatedRes.status).toBe(403);

      // 2) Grant antigo somente de mapas (campaign:read + campaign:draft) NÃO libera get_campaign_npc nem create_npc_draft
      const mapsOnly = await issueToken("openid campaign:read campaign:draft", [
        "campaign:read",
        "campaign:draft",
      ]);

      const npcCreateBlocked = await callMcpRpc(mapsOnly.accessToken, "tools/call", {
        name: "create_npc_draft",
        arguments: {
          campaignId: pilotCampaignId,
          idempotencyKey: "maps-only-cannot-create-npc",
          npc: { name: "Invasor" },
        },
      });
      expect(npcCreateBlocked.status).toBe(403);

      const npcDetailBlocked = await callMcpRpc(mapsOnly.accessToken, "tools/call", {
        name: "get_campaign_npc",
        arguments: {
          campaignId: pilotCampaignId,
          npcId: randomUUID(),
        },
      });
      expect(npcDetailBlocked.status).toBe(403);
    });

    it("Fatia A: catálogo, preview sem persistência, criação/idempotência/revisão de 'Brena, barqueira neutra' e revogação concorrente", async () => {
      const { accessToken, grantId } = await issueToken(
        "openid offline_access campaign:read campaign:npc:read campaign:npc:draft",
        ["campaign:read", "campaign:npc:read", "campaign:npc:draft"],
      );

      // 1) get_character_catalog
      const cat = await callMcpRpc(accessToken, "tools/call", {
        name: "get_character_catalog",
        arguments: { campaignId: pilotCampaignId, category: "feats", search: "lideran" },
      });
      expect(cat.status).toBe(200);
      const catSc = (cat.body.result as { structuredContent: { items: Array<{ id: string; supportStatus: string }> } }).structuredContent;
      expect(catSc.items.find((f) => f.id === "leadership")?.supportStatus).toBe("unsupported");

      // 2) preview_character_build não grava nada no banco
      const prev = await callMcpRpc(accessToken, "tools/call", {
        name: "preview_character_build",
        arguments: {
          campaignId: pilotCampaignId,
          seed: 888,
          blueprint: {
            name: "Capitão Dário",
            mode: "auto",
            raceId: "human",
            classId: "fighter",
            level: 8,
            alignment: "LM",
            pointBuyBudget: 28,
            role: "tank-leader",
            preferences: { melee: true, shield: true, requestedFeatIds: ["leadership"] },
          },
        },
      });
      expect(prev.status).toBe(200);
      const prevSc = (prev.body.result as { structuredContent: Record<string, unknown> }).structuredContent;
      expect(prevSc.valid).toBe(true);
      expect(prevSc.persisted).toBe(false);
      expect(prevSc.previewHash).toBeTruthy();

      const creaturesAfterPreview = await db
        .select()
        .from(schema.gmCreature)
        .where(eq(schema.gmCreature.campaignId, pilotCampaignId));
      expect(creaturesAfterPreview).toHaveLength(0);

      // 3) locationId de outra campanha deve falhar sem gravar nada
      const crossLoc = await callMcpRpc(accessToken, "tools/call", {
        name: "create_npc_draft",
        arguments: {
          campaignId: pilotCampaignId,
          idempotencyKey: "brena-cross-loc",
          npc: { name: "Brena", locationId: otherLocationId },
        },
      });
      expect(
        (crossLoc.body.result as { isError?: boolean; structuredContent: { errorCode: string } })
          .isError,
      ).toBe(true);

      // 4) create_npc_draft concorrente: 'Brena, barqueira neutra' (privada gm-secret)
      const createBrenaArgs = {
        campaignId: pilotCampaignId,
        idempotencyKey: "brena-barqueira-v1",
        npc: {
          name: "Brena",
          titleRole: "Barqueira do Cais",
          faction: "Guilda Fluvial",
          attitude: "neutral",
          locationId: pilotLocationId,
          publicDescription: "Conduz balsas sob neblina espessa.",
          secrets: "SEGREDO_BRENA_CONTRABANDO",
          goals: "Pagar a dívida com o capitão do porto.",
          tags: ["rio", "transporte"],
        },
      };
      const [c1, c2] = await Promise.all([
        callMcpRpc(accessToken, "tools/call", { name: "create_npc_draft", arguments: createBrenaArgs }),
        callMcpRpc(accessToken, "tools/call", { name: "create_npc_draft", arguments: createBrenaArgs }),
      ]);
      const sc1 = (c1.body.result as { structuredContent: Record<string, unknown> }).structuredContent;
      const sc2 = (c2.body.result as { structuredContent: Record<string, unknown> }).structuredContent;
      expect(sc1.ok).toBe(true);
      expect(sc2.ok).toBe(true);
      expect(sc1.npcId).toBe(sc2.npcId);
      expect(sc1.visibility).toBe("gm-secret");
      expect(Boolean(sc1.idempotentReplay) !== Boolean(sc2.idempotentReplay)).toBe(true);
      brenaNpcId = String(sc1.npcId);

      // Jogador NÃO enxerga NPC privado nem seus segredos
      const playerNpcs = await organizerStore.listCampaignNpcs(playerUserId, pilotCampaignId);
      expect(playerNpcs).toEqual([]);

      // Mesma idempotencyKey com payload diferente -> IDEMPOTENCY_CONFLICT
      const conflict = await callMcpRpc(accessToken, "tools/call", {
        name: "create_npc_draft",
        arguments: {
          ...createBrenaArgs,
          npc: { ...createBrenaArgs.npc, name: "Brena Alterada" },
        },
      });
      expect(
        (conflict.body.result as { structuredContent: { errorCode: string } }).structuredContent
          .errorCode,
      ).toBe("IDEMPOTENCY_CONFLICT");

      // 5) list_campaign_npcs não expõe segredo; get_campaign_npc retorna segredo
      const listRes = await callMcpRpc(accessToken, "tools/call", {
        name: "list_campaign_npcs",
        arguments: { campaignId: pilotCampaignId, hasCombatBuild: false },
      });
      expect(JSON.stringify(listRes.body)).not.toContain("SEGREDO_BRENA_CONTRABANDO");

      const detailRes = await callMcpRpc(accessToken, "tools/call", {
        name: "get_campaign_npc",
        arguments: { campaignId: pilotCampaignId, npcId: brenaNpcId },
      });
      const detailSc = (detailRes.body.result as { structuredContent: { npc: { secrets: string; revision: number } } }).structuredContent;
      expect(detailSc.npc.secrets).toBe("SEGREDO_BRENA_CONTRABANDO");
      expect(detailSc.npc.revision).toBe(1);

      // 6) revise_npc_draft + stale revision
      const revOk = await callMcpRpc(accessToken, "tools/call", {
        name: "revise_npc_draft",
        arguments: {
          campaignId: pilotCampaignId,
          npcId: brenaNpcId,
          expectedRevision: 1,
          idempotencyKey: "brena-rev-1",
          patch: { attitude: "friendly", goals: "Ajudar aventureiros discretos." },
        },
      });
      expect((revOk.body.result as { structuredContent: { revision: number } }).structuredContent.revision).toBe(2);

      const staleRev = await callMcpRpc(accessToken, "tools/call", {
        name: "revise_npc_draft",
        arguments: {
          campaignId: pilotCampaignId,
          npcId: brenaNpcId,
          expectedRevision: 1,
          idempotencyKey: "brena-rev-stale",
          patch: { attitude: "hostile" },
        },
      });
      expect(
        (staleRev.body.result as { structuredContent: { errorCode: string } }).structuredContent
          .errorCode,
      ).toBe("REVISION_CONFLICT");

      // 7) Revogação concorrente vs escrita transacional: após revogação confirmada, nenhuma nova escrita passa
      const [revRes, raceWrite] = await Promise.all([
        revokeRoute.POST(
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
        ),
        callMcpRpc(accessToken, "tools/call", {
          name: "create_npc_draft",
          arguments: {
            campaignId: pilotCampaignId,
            idempotencyKey: "race-during-revoke",
            npc: { name: "NPC Corrida" },
          },
        }),
      ]);
      expect(revRes.status).toBe(200);
      // Após a revogação concluída, qualquer chamada seguinte (inclusive replay!) MUST fail
      const afterRevoke = await callMcpRpc(accessToken, "tools/call", {
        name: "create_npc_draft",
        arguments: createBrenaArgs,
      });
      expect(
        (afterRevoke.body.result as { isError?: boolean; structuredContent: { errorCode: string } })
          .structuredContent.errorCode,
      ).toBe("GRANT_NOT_FOUND");
      // Verifica que se a corrida ocorreu antes do lock da revogação ou depois, o estado no banco é consistente
      const raceOk = Boolean(
        (raceWrite.body.result as { structuredContent?: { ok?: boolean } })?.structuredContent?.ok,
      );
      const raceRows = await db
        .select()
        .from(schema.gmNpc)
        .where(and(eq(schema.gmNpc.campaignId, pilotCampaignId), eq(schema.gmNpc.name, "NPC Corrida")));
      expect(raceRows.length).toBe(raceOk ? 1 : 0);

      // Auditoria nunca vaza segredos do NPC
      const audits = await db
        .select()
        .from(schema.gmCopilotAuditLog)
        .where(eq(schema.gmCopilotAuditLog.userId, gmUserId));
      expect(JSON.stringify(audits)).not.toContain("SEGREDO_BRENA_CONTRABANDO");
      expect(JSON.stringify(audits)).not.toContain(GM_EMAIL);
    });
  },
);
