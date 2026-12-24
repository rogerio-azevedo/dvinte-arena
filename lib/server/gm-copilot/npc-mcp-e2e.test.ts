import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { stepAiAction } from "@/lib/ai/tactics";
import { buildCombatantFromUnit } from "@/lib/game/gm-campaign/creatures";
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
      process.env.MCP_RATE_LIMIT_WRITE_PER_MIN = "80";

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
      delete process.env.MCP_RATE_LIMIT_WRITE_PER_MIN;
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

    it("Fatia B: Piloto 'Capitão Dário' (nv 8), rollback atômico sem órfão, attach em Brena, nível alto (Clérigo 12 / Feiticeiro 16), revisão sem corromper snapshot publicado e combate real", async () => {
      const { accessToken } = await issueToken(
        "openid offline_access campaign:read campaign:npc:read campaign:npc:draft",
        ["campaign:read", "campaign:npc:read", "campaign:npc:draft"],
      );

      // 1) Preview do Capitão Dário com seed reproduzível
      const darioBlueprint = {
        name: "Capitão Dário",
        mode: "auto" as const,
        raceId: "human",
        classId: "fighter",
        level: 8,
        alignment: "LM" as const,
        pointBuyBudget: 28 as const,
        role: "tank-leader" as const,
        preferences: {
          melee: true,
          shield: true,
          magicGear: true,
          requestedFeatIds: ["leadership", "weapon-focus", "power-attack", "cleave"],
        },
      };
      const prev = await callMcpRpc(accessToken, "tools/call", {
        name: "preview_character_build",
        arguments: { campaignId: pilotCampaignId, blueprint: darioBlueprint, seed: 20260808 },
      });
      const prevSc = (
        prev.body.result as {
          structuredContent: {
            valid: boolean;
            previewHash: string;
            seed: number;
            supportBreakdown: { unsupported: Array<{ id: string }> };
          };
        }
      ).structuredContent;
      expect(prevSc.valid).toBe(true);
      expect(prevSc.supportBreakdown.unsupported.some((u) => u.id === "leadership")).toBe(true);

      // 2) Rollback atômico: erro no insert do gmNpc (locationId de outra campanha) NÃO pode deixar gmCreature órfão!
      const creaturesBeforeRollback = await db
        .select()
        .from(schema.gmCreature)
        .where(eq(schema.gmCreature.campaignId, pilotCampaignId));
      const rollbackAttempt = await callMcpRpc(accessToken, "tools/call", {
        name: "create_combat_npc_draft",
        arguments: {
          campaignId: pilotCampaignId,
          idempotencyKey: "dario-rollback-orphan-check",
          npc: {
            name: "Capitão Órfão",
            locationId: otherLocationId, // força erro no 2º insert da transação!
          },
          blueprint: darioBlueprint,
          seed: prevSc.seed,
          expectedPreviewHash: prevSc.previewHash,
          teamDefault: "monsters",
        },
      });
      expect((rollbackAttempt.body.result as { isError?: boolean }).isError).toBe(true);
      const creaturesAfterRollback = await db
        .select()
        .from(schema.gmCreature)
        .where(eq(schema.gmCreature.campaignId, pilotCampaignId));
      expect(creaturesAfterRollback.length).toBe(creaturesBeforeRollback.length);

      // 3) previewHash incorreto falha sem gravar nada
      const badHash = await callMcpRpc(accessToken, "tools/call", {
        name: "create_combat_npc_draft",
        arguments: {
          campaignId: pilotCampaignId,
          idempotencyKey: "dario-bad-hash",
          npc: { name: "Capitão Dário" },
          blueprint: darioBlueprint,
          seed: prevSc.seed,
          expectedPreviewHash: "0".repeat(64),
        },
      });
      expect(
        (badHash.body.result as { structuredContent: { errorCode: string } }).structuredContent
          .errorCode,
      ).toBe("PREVIEW_HASH_MISMATCH");

      // 4) Criação concorrente do Capitão Dário -> 1 criatura + 1 NPC privado vinculados
      const createDarioArgs = {
        campaignId: pilotCampaignId,
        idempotencyKey: "capitao-dario-v1",
        npc: {
          name: "Capitão Dário",
          titleRole: "Capitão da Guarda de Ferro",
          faction: "Guarda de Ferro",
          attitude: "hostile",
          locationId: pilotLocationId,
          publicDescription: "Veterano implacável com armadura escura e escudo marcado.",
          secrets: "SEGREDO_DARIO_TRAICAO_CONSELHO",
          goals: "Esmagar qualquer rebelião no cais.",
          tags: ["chefe", "guarda"],
        },
        blueprint: darioBlueprint,
        seed: prevSc.seed,
        expectedPreviewHash: prevSc.previewHash,
        teamDefault: "monsters",
        creaturePrivateNotes: "Foca heróis de linha de frente e usa Ataque Poderoso.",
      };
      const [d1, d2] = await Promise.all([
        callMcpRpc(accessToken, "tools/call", {
          name: "create_combat_npc_draft",
          arguments: createDarioArgs,
        }),
        callMcpRpc(accessToken, "tools/call", {
          name: "create_combat_npc_draft",
          arguments: createDarioArgs,
        }),
      ]);
      const ds1 = (d1.body.result as { structuredContent: Record<string, unknown> }).structuredContent;
      const ds2 = (d2.body.result as { structuredContent: Record<string, unknown> }).structuredContent;
      expect(ds1.ok).toBe(true);
      expect(ds2.ok).toBe(true);
      expect(ds1.npcId).toBe(ds2.npcId);
      expect(ds1.creatureId).toBe(ds2.creatureId);
      expect(Boolean(ds1.idempotentReplay) !== Boolean(ds2.idempotentReplay)).toBe(true);
      expect(ds1.visibility).toBe("gm-secret");
      expect(ds1.npcEditUrl).toBe(`/mesa/${pilotCampaignId}?section=world&npcId=${String(ds1.npcId)}`);
      expect(ds1.creatureEditUrl).toBe(
        `/mesa/${pilotCampaignId}?section=creatures&creatureId=${String(ds1.creatureId)}`,
      );

      const darioNpcId = String(ds1.npcId);
      const darioCreatureId = String(ds1.creatureId);

      // Jogador NÃO enxerga Capitão Dário
      const playerNpcs = await organizerStore.listCampaignNpcs(playerUserId, pilotCampaignId);
      expect(playerNpcs.some((n) => n.id === darioNpcId)).toBe(false);

      // 5) get_combat_npc_build por npcId e por creatureId
      const gotByNpc = await callMcpRpc(accessToken, "tools/call", {
        name: "get_combat_npc_build",
        arguments: { campaignId: pilotCampaignId, npcId: darioNpcId },
      });
      const gotSc = (
        gotByNpc.body.result as {
          structuredContent: {
            creatureId: string;
            creatureRevision: number;
            build: { level: number; ownerId?: string; shieldId: string | null };
          };
        }
      ).structuredContent;
      expect(gotSc.creatureId).toBe(darioCreatureId);
      expect(gotSc.creatureRevision).toBe(1);
      expect(gotSc.build.level).toBe(8);
      expect(gotSc.build.ownerId).toBeUndefined();
      expect(gotSc.build.shieldId).toBeTruthy();

      // 6) Publica encontro usando Capitão Dário, roda ensaio real (dry-run + turno IA) e revisa Dário para nv 9:
      // snapshot publicado do encontro DEVE preservar Dário nv 8 intacto!
      const encDraft = {
        schemaVersion: 1 as const,
        title: "Emboscada no Cais",
        objective: "Derrotar o Capitão Dário",
        publicDescription: "A névoa se fecha ao redor da doca.",
        mapPresetId: "blank:grid",
        mapRef: { kind: "blank" as const, mode: "grid" as const, width: 12, height: 10 },
        aiDifficulty: "heroic" as const,
        units: [
          {
            unitId: "unit-dario",
            label: "Capitão Dário",
            source: { kind: "creature" as const, creatureId: darioCreatureId },
            team: "monsters" as const,
            position: { x: 8, y: 5 },
            control: "auto" as const,
          },
        ],
      };
      const savedEnc = await gmStore.saveGmEncounterDraft(gmUserId, pilotCampaignId, encDraft);
      const publishedEnc = await gmStore.publishGmEncounter(gmUserId, pilotCampaignId, savedEnc.id);
      expect(publishedEnc.data.creatureSnapshots[darioCreatureId]?.build?.level).toBe(8);

      // Ensaio descartável real + 1 passo de IA sem crash!
      const dryRun = await gmStore.buildGmEncounterDryRun(gmUserId, pilotCampaignId, savedEnc.id);
      const darioCombatant = dryRun.run.combat.combatants.find((c) => c.id === "unit-dario");
      expect(darioCombatant).toBeDefined();
      expect(darioCombatant?.ownerId).toBeUndefined();
      expect(darioCombatant?.maxHp).toBeGreaterThan(50);
      const stepped = stepAiAction(dryRun.run.combat, "heroic");
      expect(stepped.combatants.length).toBe(dryRun.run.combat.combatants.length);

      // Revisa Capitão Dário para nível 9 via MCP
      const revised = await callMcpRpc(accessToken, "tools/call", {
        name: "revise_combat_npc_draft",
        arguments: {
          campaignId: pilotCampaignId,
          npcId: darioNpcId,
          expectedCreatureRevision: 1,
          expectedNpcRevision: 1,
          idempotencyKey: "dario-lvl9-rev",
          blueprint: { ...darioBlueprint, level: 9 },
          seed: 20260909,
          npcPatch: { goals: "Retomar o forte após o revés no cais." },
        },
      });
      const revSc = (
        revised.body.result as {
          structuredContent: { ok: boolean; creatureRevision: number; npcRevision: number };
        }
      ).structuredContent;
      expect(revSc.ok).toBe(true);
      expect(revSc.creatureRevision).toBe(2);
      expect(revSc.npcRevision).toBe(2);

      // Stale revision em revise_combat_npc_draft -> REVISION_CONFLICT
      const staleDario = await callMcpRpc(accessToken, "tools/call", {
        name: "revise_combat_npc_draft",
        arguments: {
          campaignId: pilotCampaignId,
          creatureId: darioCreatureId,
          expectedCreatureRevision: 1,
          idempotencyKey: "dario-stale-rev",
          teamDefault: "party",
        },
      });
      expect(
        (staleDario.body.result as { structuredContent: { errorCode: string } }).structuredContent
          .errorCode,
      ).toBe("REVISION_CONFLICT");

      // Snapshot publicado continua exatamente com Dário nível 8!
      const [revRow] = await db
        .select()
        .from(schema.gmEncounterRevision)
        .where(eq(schema.gmEncounterRevision.id, publishedEnc.revisionId));
      expect(revRow?.data.creatureSnapshots[darioCreatureId]?.build?.level).toBe(8);

      // 7) attach_npc_build_draft na Brena (NPC narrativo existente -> vira aliada combatente SEM duplicar NPC!)
      const npcsBeforeAttach = await db
        .select()
        .from(schema.gmNpc)
        .where(and(eq(schema.gmNpc.campaignId, pilotCampaignId), eq(schema.gmNpc.name, "Brena")));
      expect(npcsBeforeAttach).toHaveLength(1);

      const attachRes = await callMcpRpc(accessToken, "tools/call", {
        name: "attach_npc_build_draft",
        arguments: {
          campaignId: pilotCampaignId,
          npcId: brenaNpcId,
          expectedNpcRevision: 2,
          idempotencyKey: "brena-attach-rogue-v1",
          teamDefault: "party",
          blueprint: {
            name: "Brena",
            mode: "auto",
            raceId: "human",
            classId: "rogue",
            level: 4,
            alignment: "N",
            pointBuyBudget: 25,
          },
          seed: 4444,
        },
      });
      const attachSc = (
        attachRes.body.result as {
          structuredContent: { ok: boolean; npcId: string; npcRevision: number; creatureId: string };
        }
      ).structuredContent;
      expect(attachSc.ok).toBe(true);
      expect(attachSc.npcId).toBe(brenaNpcId);
      expect(attachSc.npcRevision).toBe(3);

      const npcsAfterAttach = await db
        .select()
        .from(schema.gmNpc)
        .where(and(eq(schema.gmNpc.campaignId, pilotCampaignId), eq(schema.gmNpc.name, "Brena")));
      expect(npcsAfterAttach).toHaveLength(1);
      expect(npcsAfterAttach[0]?.creatureId).toBe(attachSc.creatureId);

      // Tentar anexar novamente sem confirmReplaceExisting -> NPC_ALREADY_HAS_BUILD
      const duplicateAttach = await callMcpRpc(accessToken, "tools/call", {
        name: "attach_npc_build_draft",
        arguments: {
          campaignId: pilotCampaignId,
          npcId: brenaNpcId,
          expectedNpcRevision: 3,
          idempotencyKey: "brena-attach-dup",
          blueprint: {
            name: "Brena",
            mode: "auto",
            raceId: "human",
            classId: "rogue",
            level: 5,
          },
        },
      });
      expect(
        (duplicateAttach.body.result as { structuredContent: { errorCode: string } })
          .structuredContent.errorCode,
      ).toBe("NPC_ALREADY_HAS_BUILD");

      // 8) Clérigo nível 12 (com domínios, grimório e gear mágico) + instanciação em combate
      const clericRes = await callMcpRpc(accessToken, "tools/call", {
        name: "create_combat_npc_draft",
        arguments: {
          campaignId: pilotCampaignId,
          idempotencyKey: "cleric-lvl12-v1",
          npc: {
            name: "Sumo Sacerdote Malakor",
            titleRole: "Inquisidor das Cinzas",
            attitude: "hostile",
          },
          blueprint: {
            name: "Sumo Sacerdote Malakor",
            mode: "auto",
            raceId: "dwarf",
            classId: "cleric",
            level: 12,
            alignment: "LM",
            pointBuyBudget: 28,
            domains: ["domain:war", "domain:destruction"],
            preferences: { shield: true, magicGear: true },
          },
          seed: 121212,
          teamDefault: "monsters",
        },
      });
      const clericSc = (
        clericRes.body.result as {
          structuredContent: {
            ok: boolean;
            creatureId: string;
            combatSummary: { casterLevel: number; executableSpellIds: string[] };
          };
        }
      ).structuredContent;
      expect(clericSc.ok).toBe(true);
      expect(clericSc.combatSummary.casterLevel).toBe(12);
      expect(clericSc.combatSummary.executableSpellIds.length).toBeGreaterThan(0);

      // Instanciação direta como unidade de combate sem ownerId
      const [clericRow] = await db
        .select()
        .from(schema.gmCreature)
        .where(eq(schema.gmCreature.id, clericSc.creatureId));
      const clericUnit = buildCombatantFromUnit(
        {
          unitId: "u-cleric",
          label: "Malakor",
          source: { kind: "creature", creatureId: clericSc.creatureId },
          team: "monsters",
          position: { x: 4, y: 4 },
          control: "auto",
        },
        { [clericSc.creatureId]: clericRow!.spec },
      );
      expect(clericUnit.casterLevel).toBe(12);
      expect(clericUnit.ownerId).toBeUndefined();
    });

    it("Fatia C: Heróis pré-cadastrados (nível 1 e nível 16), isolamento de escopo, claim manual protegido e zero vazamento de notas privadas", async () => {
      // 1) Token só com campaign:npc:draft NÃO pode criar herói no elenco (exige campaign:roster:draft)
      const npcOnly = await issueToken(
        "openid campaign:read campaign:npc:read campaign:npc:draft",
        ["campaign:read", "campaign:npc:read", "campaign:npc:draft"],
      );
      const rosterDenied = await callMcpRpc(npcOnly.accessToken, "tools/call", {
        name: "create_roster_hero_draft",
        arguments: {
          campaignId: pilotCampaignId,
          idempotencyKey: "roster-denied-scope",
          blueprint: {
            name: "Paladino Bloqueado",
            mode: "auto",
            raceId: "human",
            classId: "paladin",
            level: 1,
            alignment: "LB",
          },
        },
      });
      expect(rosterDenied.status).toBe(403);

      // 2) Emite token com campaign:roster:draft
      const { accessToken } = await issueToken(
        "openid offline_access campaign:read campaign:npc:read campaign:roster:draft",
        ["campaign:read", "campaign:npc:read", "campaign:roster:draft"],
      );

      // Cria herói pré-cadastrado nível 1 (Paladino LB)
      const lvl1Prev = await callMcpRpc(accessToken, "tools/call", {
        name: "preview_character_build",
        arguments: {
          campaignId: pilotCampaignId,
          seed: 10101,
          blueprint: {
            name: "Sir Cedric",
            mode: "auto",
            raceId: "human",
            classId: "paladin",
            level: 1,
            alignment: "LB",
            pointBuyBudget: 28,
          },
        },
      });
      const lvl1PrevSc = (
        lvl1Prev.body.result as { structuredContent: { previewHash: string; seed: number } }
      ).structuredContent;

      const hero1Res = await callMcpRpc(accessToken, "tools/call", {
        name: "create_roster_hero_draft",
        arguments: {
          campaignId: pilotCampaignId,
          idempotencyKey: "roster-hero-lvl1-v1",
          blueprint: {
            name: "Sir Cedric",
            mode: "auto",
            raceId: "human",
            classId: "paladin",
            level: 1,
            alignment: "LB",
            pointBuyBudget: 28,
          },
          seed: lvl1PrevSc.seed,
          expectedPreviewHash: lvl1PrevSc.previewHash,
          playerLabel: "Vaga Tanque",
          publicSummary: "Escudeiro recém-ordenado.",
          privateNotes: "SEGREDO_ROSTER_CEDRIC_LINHAGEM",
        },
      });
      const hero1Sc = (
        hero1Res.body.result as {
          structuredContent: {
            ok: boolean;
            rosterId: string;
            claimed: boolean;
            claimedByUserId: string | null;
            linkedHeroId: string | null;
            previewHash: string;
            revision: number;
            editUrl: string;
          };
        }
      ).structuredContent;
      expect(hero1Sc.ok).toBe(true);
      expect(hero1Sc.claimed).toBe(false);
      expect(hero1Sc.claimedByUserId).toBeNull();
      expect(hero1Sc.linkedHeroId).toBeNull();
      expect(hero1Sc.previewHash).toBe(lvl1PrevSc.previewHash);
      expect(hero1Sc.editUrl).toBe(
        `/mesa/${pilotCampaignId}?section=overview&rosterId=${hero1Sc.rosterId}`,
      );

      // Confere que a build salva é EXATAMENTE a build validada (sem regeneração pós-aprovação)
      const gotHero1 = await callMcpRpc(accessToken, "tools/call", {
        name: "get_roster_hero",
        arguments: { campaignId: pilotCampaignId, rosterId: hero1Sc.rosterId },
      });
      const gotHero1Sc = (
        gotHero1.body.result as {
          structuredContent: { buildHash: string; build: { ownerId?: string } };
        }
      ).structuredContent;
      expect(gotHero1Sc.buildHash).toBe(lvl1PrevSc.previewHash);
      expect(gotHero1Sc.build.ownerId).toBeUndefined();

      // Jogador NÃO enxerga privateNotes do roster
      const playerRoster = await organizerStore.listCampaignRoster(playerUserId, pilotCampaignId);
      const visibleCedric = playerRoster.find((h) => h.id === hero1Sc.rosterId);
      expect(visibleCedric).toBeDefined();
      expect(visibleCedric?.privateNotes).toBeUndefined();

      // 3) Cria herói pré-cadastrado nível 16 (Feiticeiro com grimório e gear mágico)
      const hero16Res = await callMcpRpc(accessToken, "tools/call", {
        name: "create_roster_hero_draft",
        arguments: {
          campaignId: pilotCampaignId,
          idempotencyKey: "roster-hero-lvl16-v1",
          blueprint: {
            name: "Lyra Estrela-Alta",
            mode: "auto",
            raceId: "elf",
            classId: "sorcerer",
            level: 16,
            alignment: "CB",
            pointBuyBudget: 32,
            preferences: { magicGear: true },
          },
          seed: 161616,
          playerLabel: "Conjuradora Veterana",
          publicSummary: "Arquimaga de linhagem estelar pronta para campanha épica.",
        },
      });
      const hero16Sc = (
        hero16Res.body.result as {
          structuredContent: {
            ok: boolean;
            rosterId: string;
            level: number;
            combatSummary: { casterLevel: number };
          };
        }
      ).structuredContent;
      expect(hero16Sc.ok).toBe(true);
      expect(hero16Sc.level).toBe(16);
      expect(hero16Sc.combatSummary.casterLevel).toBe(16);

      // 4) revise_roster_hero_draft com optimistic locking
      const revHero1 = await callMcpRpc(accessToken, "tools/call", {
        name: "revise_roster_hero_draft",
        arguments: {
          campaignId: pilotCampaignId,
          rosterId: hero1Sc.rosterId,
          expectedRevision: 1,
          idempotencyKey: "roster-cedric-rev2",
          publicSummary: "Cavaleiro recém-promovido com escudo brilhante.",
        },
      });
      expect(
        (revHero1.body.result as { structuredContent: { revision: number } }).structuredContent
          .revision,
      ).toBe(2);

      // 5) Simula jogador reivindicando manualmente o herói -> MCP NÃO pode mais alterar!
      await db
        .update(schema.gmCampaignRoster)
        .set({ claimedByUserId: playerUserId })
        .where(eq(schema.gmCampaignRoster.id, hero1Sc.rosterId));

      const editClaimedDenied = await callMcpRpc(accessToken, "tools/call", {
        name: "revise_roster_hero_draft",
        arguments: {
          campaignId: pilotCampaignId,
          rosterId: hero1Sc.rosterId,
          expectedRevision: 2,
          idempotencyKey: "roster-cedric-after-claim",
          publicSummary: "Não deve sobrescrever herói de jogador!",
        },
      });
      expect(
        (editClaimedDenied.body.result as { isError?: boolean; structuredContent: { errorCode: string } })
          .isError,
      ).toBe(true);
      expect(
        (editClaimedDenied.body.result as { structuredContent: { errorCode: string } })
          .structuredContent.errorCode,
      ).toBe("REVISION_CONFLICT");
    });

    it("Fatia D: create_encounter_draft, revise_encounter_draft, dry_run_encounter com ND/NE, isolamento de escopo e preservação de revisões publicadas", async () => {
      // 1) Token sem campaign:encounter:draft não cria encontro -> 403
      const noEncounterScope = await issueToken(
        "openid campaign:read campaign:npc:draft campaign:roster:draft",
        ["campaign:read", "campaign:npc:draft", "campaign:roster:draft"],
      );
      const encDenied = await callMcpRpc(noEncounterScope.accessToken, "tools/call", {
        name: "create_encounter_draft",
        arguments: {
          campaignId: pilotCampaignId,
          idempotencyKey: "enc-denied-scope",
          draft: {
            title: "Bloqueado",
            objective: "Teste",
            publicDescription: "Teste",
            mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
            units: [
              {
                unitId: "u1",
                label: "Hobgoblin",
                source: { kind: "srd", templateId: "hobgoblin-1st-level-warrior" },
                team: "monsters",
                position: { x: 8, y: 5 },
                control: "auto",
              },
            ],
          },
        },
      });
      expect(encDenied.status).toBe(403);

      // 2) Emite token com campaign:encounter:draft
      const { accessToken } = await issueToken(
        "openid offline_access campaign:read campaign:npc:read campaign:encounter:draft",
        ["campaign:read", "campaign:npc:read", "campaign:encounter:draft"],
      );

      // Localiza Capitão Dário na biblioteca da campanha
      const [darioCreature] = await db
        .select()
        .from(schema.gmCreature)
        .where(
          and(
            eq(schema.gmCreature.campaignId, pilotCampaignId),
            eq(schema.gmCreature.name, "Capitão Dário"),
          ),
        );
      expect(darioCreature).toBeDefined();

      // 3) dry_run_encounter inline (sem gravar nada) avalia ND/NE contra grupo simulado nv 8
      const inlineDraft = {
        title: "Cerco no Cais das Brumas",
        objective: "Conter o Capitão Dário e seus sentinelas",
        publicDescription: "Lanternas balançam na névoa enquanto lâminas surgem no cais.",
        privateNotes: "SEGREDO_ENCONTRO_REFORCO_ONDA2",
        mapRef: { kind: "blank" as const, mode: "grid" as const, width: 14, height: 12 },
        aiDifficulty: "heroic" as const,
        units: [
          {
            unitId: "boss-dario",
            label: "Capitão Dário",
            source: { kind: "creature" as const, creatureId: darioCreature!.id },
            team: "monsters" as const,
            position: { x: 10, y: 6 },
            control: "manual" as const,
          },
          {
            unitId: "guard-1",
            label: "Sentinela Hobgoblin",
            source: { kind: "srd" as const, templateId: "hobgoblin-1st-level-warrior" },
            team: "monsters" as const,
            position: { x: 9, y: 5 },
            control: "auto" as const,
          },
          {
            unitId: "guard-2",
            label: "Reforço Oculto",
            source: { kind: "srd" as const, templateId: "hobgoblin-1st-level-warrior" },
            team: "monsters" as const,
            position: { x: 11, y: 8 },
            control: "auto" as const,
            hidden: true,
            wave: 2,
          },
        ],
      };

      const dryInline = await callMcpRpc(accessToken, "tools/call", {
        name: "dry_run_encounter",
        arguments: {
          campaignId: pilotCampaignId,
          draft: inlineDraft,
          simulatedPartyLevel: 8,
          simulatedPartySize: 4,
        },
      });
      const drySc = (
        dryInline.body.result as {
          structuredContent: {
            ok: boolean;
            persisted: boolean;
            published: boolean;
            difficulty: { totalEl: number | null; rating: string };
            hiddenUnitsCount: number;
          };
        }
      ).structuredContent;
      expect(drySc.ok).toBe(true);
      expect(drySc.persisted).toBe(false);
      expect(drySc.published).toBe(false);
      expect(drySc.difficulty.totalEl).not.toBeNull();
      expect(drySc.hiddenUnitsCount).toBe(1);

      // 4) Posição inválida (colisão / fora do mapa) rejeitada sem salvar nada
      const badPlacement = await callMcpRpc(accessToken, "tools/call", {
        name: "create_encounter_draft",
        arguments: {
          campaignId: pilotCampaignId,
          idempotencyKey: "enc-bad-pos",
          draft: {
            ...inlineDraft,
            units: [
              { ...inlineDraft.units[0]!, position: { x: 99, y: 99 } }, // fora do schema/mapa
            ],
          },
        },
      });
      expect(badPlacement.body.error || (badPlacement.body.result as { isError?: boolean })?.isError).toBeTruthy();

      // 5) create_encounter_draft concorrente -> 1 rascunho não publicado (publishedVersion: 0)
      const createEncArgs = {
        campaignId: pilotCampaignId,
        idempotencyKey: "cerco-cais-v1",
        draft: inlineDraft,
        simulatedPartyLevel: 8,
        simulatedPartySize: 4,
      };
      const [e1, e2] = await Promise.all([
        callMcpRpc(accessToken, "tools/call", {
          name: "create_encounter_draft",
          arguments: createEncArgs,
        }),
        callMcpRpc(accessToken, "tools/call", {
          name: "create_encounter_draft",
          arguments: createEncArgs,
        }),
      ]);
      const es1 = (e1.body.result as { structuredContent: Record<string, unknown> }).structuredContent;
      const es2 = (e2.body.result as { structuredContent: Record<string, unknown> }).structuredContent;
      expect(es1.ok).toBe(true);
      expect(es2.ok).toBe(true);
      expect(es1.encounterId).toBe(es2.encounterId);
      expect(es1.published).toBe(false);
      expect(es1.publishedVersion).toBe(0);
      expect(es1.draftRevision).toBe(1);
      expect(Boolean(es1.idempotentReplay) !== Boolean(es2.idempotentReplay)).toBe(true);
      const encounterId = String(es1.encounterId);
      expect(es1.editUrl).toBe(`/mesa/${pilotCampaignId}?section=encounters&encounterId=${encounterId}`);

      // 6) revise_encounter_draft com optimistic locking + stale revision
      const revEnc = await callMcpRpc(accessToken, "tools/call", {
        name: "revise_encounter_draft",
        arguments: {
          campaignId: pilotCampaignId,
          encounterId,
          expectedDraftRevision: 1,
          idempotencyKey: "cerco-cais-rev2",
          draft: { ...inlineDraft, title: "Cerco no Cais das Brumas (Revisado)" },
          simulatedPartyLevel: 8,
        },
      });
      const revEncSc = (
        revEnc.body.result as { structuredContent: { ok: boolean; draftRevision: number } }
      ).structuredContent;
      expect(revEncSc.ok).toBe(true);
      expect(revEncSc.draftRevision).toBe(2);

      const staleEnc = await callMcpRpc(accessToken, "tools/call", {
        name: "revise_encounter_draft",
        arguments: {
          campaignId: pilotCampaignId,
          encounterId,
          expectedDraftRevision: 1,
          idempotencyKey: "cerco-cais-stale",
          draft: { ...inlineDraft, title: "Não Deve Sobrescrever" },
        },
      });
      expect(
        (staleEnc.body.result as { structuredContent: { errorCode: string } }).structuredContent
          .errorCode,
      ).toBe("REVISION_CONFLICT");

      // 7) GM publica manualmente v1 (bump draftRevision -> 3); MCP revisa para draftRevision 4
      // preservando a revisão publicada v1 intacta!
      const pubV1 = await gmStore.publishGmEncounter(gmUserId, pilotCampaignId, encounterId);
      expect(pubV1.revisionNumber).toBe(1);

      const listEncs = await callMcpRpc(accessToken, "tools/call", {
        name: "list_campaign_encounters",
        arguments: { campaignId: pilotCampaignId },
      });
      const listSc = (
        listEncs.body.result as {
          structuredContent: {
            encounters: Array<{ encounterId: string; draftRevision: number; publishedVersion: number }>;
          };
        }
      ).structuredContent;
      const listed = listSc.encounters.find((e) => e.encounterId === encounterId);
      expect(listed?.draftRevision).toBe(3);
      expect(listed?.publishedVersion).toBe(1);

      const revAfterPub = await callMcpRpc(accessToken, "tools/call", {
        name: "revise_encounter_draft",
        arguments: {
          campaignId: pilotCampaignId,
          encounterId,
          expectedDraftRevision: 3,
          idempotencyKey: "cerco-cais-after-pub",
          draft: { ...inlineDraft, title: "Cerco Pós-Publicação (Rascunho v4)" },
        },
      });
      expect(
        (revAfterPub.body.result as { structuredContent: { draftRevision: number; publishedVersion: number } })
          .structuredContent,
      ).toMatchObject({ draftRevision: 4, publishedVersion: 1 });

      // Snapshot publicado v1 permanece com o título original revisado antes da publicação!
      const [pubRow] = await db
        .select()
        .from(schema.gmEncounterRevision)
        .where(eq(schema.gmEncounterRevision.id, pubV1.revisionId));
      expect(pubRow?.data.draft.title).toBe("Cerco no Cais das Brumas (Revisado)");
    });
  },
);
