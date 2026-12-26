import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  GM_COPILOT_OAUTH_SCOPES,
  GM_COPILOT_SCOPES,
} from "@/lib/game/gm-copilot/scopes";
import type { CharacterBuild } from "@/lib/rules/types";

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

function makeSyntheticSummit(id: string, ownerId: string, goldCp: number): CharacterBuild {
  return {
    id,
    ownerId,
    name: "Summit Porter (Cópia Teste)",
    raceId: "human",
    classId: "druid",
    level: 13,
    alignment: "NB",
    classes: [
      { classId: "druid", level: 8 },
      { classId: "warshaper", level: 5 },
    ],
    baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 18, cha: 10 },
    levelScores: { wis: 3 },
    skillRanks: { concentration: 16, listen: 10, spot: 10 },
    feats: ["natural-spell", "power-attack", "toughness", "improved-initiative"],
    weaponId: "quarterstaff",
    armorId: "leather",
    shieldId: null,
    gear: { neck: "amulet-natural-armor-1" },
    spells: ["cure-light-wounds", "barkskin"],
    xp: 78_000,
    bag: ["ring-protection-1"],
    goldCp,
    shopRevision: 0,
  };
}

function makeSyntheticRamza(id: string, ownerId: string, goldCp: number): CharacterBuild {
  return {
    id,
    ownerId,
    name: "Ramza (Cópia Teste)",
    raceId: "human",
    classId: "cleric",
    level: 13,
    alignment: "LB",
    baseScores: { str: 14, dex: 10, con: 14, int: 10, wis: 18, cha: 16 },
    levelScores: { wis: 3 },
    skillRanks: { concentration: 16, spellcraft: 12 },
    feats: ["extra-turning", "extend-spell", "persistent-spell", "divine-metamagic"],
    divineMetamagicFeatId: "persistent-spell",
    weaponId: "mace",
    armorId: "chain-shirt",
    shieldId: "heavy-steel",
    gear: {},
    spells: ["cure-light-wounds", "bless"],
    xp: 78_000,
    bag: ["cloak-resistance-1"],
    goldCp,
    shopRevision: 0,
  };
}

describe.skipIf(!HAS_QA_DB)(
  "P3 — MCP Economia, Inventário & Equipamento E2E (Postgres local descartável)",
  () => {
    const ORIGIN = "http://localhost:3000";
    const RESOURCE = `${ORIGIN}/api/mcp`;
    const CLIENT_A = `https://mcp-econ-a-${randomUUID().slice(0, 8)}.example/oauth/client.json`;
    const CLIENT_B = `https://mcp-econ-b-${randomUUID().slice(0, 8)}.example/oauth/client.json`;
    const REDIRECT_URI = "http://127.0.0.1:6274/oauth/callback";

    const USER_A_EMAIL = `econ.a.${randomUUID().slice(0, 8)}@dvinte.local`;
    const USER_B_EMAIL = `econ.b.${randomUUID().slice(0, 8)}@dvinte.local`;
    const PASS = "EconomiaMcp!2026";

    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let mcpRoutes: typeof import("@/app/api/mcp/route");
    let discovery: typeof import("@/lib/server/gm-copilot/discovery");
    let consentRoute: typeof import("@/app/api/mesa/conexoes-ia/consent/route");
    let grantsRoute: typeof import("@/app/api/mesa/conexoes-ia/grants/route");
    let revokeRoute: typeof import("@/app/api/mesa/conexoes-ia/revoke/route");
    let heroPermRoute: typeof import("@/app/api/mesa/conexoes-ia/hero-permissions/route");
    let cestaRoute: typeof import("@/app/api/mesa/conexoes-ia/cesta/[quoteId]/route");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");

    let userAId = "";
    let userBId = "";
    let cookieA = "";
    let cookieB = "";

    let campaignId = "";
    let summitGlobalId = "";
    let summitHeroId = "";
    let ramzaGlobalId = "";
    let ramzaHeroId = "";

    let legacyTokenA = "";
    let readOnlyTokenA = "";
    let fullTokenA = "";
    let fullTokenB = "";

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
      discovery = await import("@/lib/server/gm-copilot/discovery");
      consentRoute = await import("@/app/api/mesa/conexoes-ia/consent/route");
      grantsRoute = await import("@/app/api/mesa/conexoes-ia/grants/route");
      revokeRoute = await import("@/app/api/mesa/conexoes-ia/revoke/route");
      heroPermRoute = await import("@/app/api/mesa/conexoes-ia/hero-permissions/route");
      cestaRoute = await import("@/app/api/mesa/conexoes-ia/cesta/[quoteId]/route");
      gmStore = await import("@/lib/server/gm-campaign/store");

      // Cria duas contas sintéticas isoladas
      const signUpA = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/sign-up/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({ name: "Conta A (GM + Summit)", email: USER_A_EMAIL, password: PASS }),
        }),
      );
      expect(signUpA.status).toBe(200);
      cookieA = extractCookies(signUpA);
      userAId = ((await signUpA.json()) as { user: { id: string } }).user.id;
      const signInA = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/sign-in/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({ email: USER_A_EMAIL, password: PASS }),
        }),
      );
      cookieA = mergeCookies(cookieA, signInA);

      const signUpB = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/sign-up/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({ name: "Conta B (Ramza)", email: USER_B_EMAIL, password: PASS }),
        }),
      );
      expect(signUpB.status).toBe(200);
      cookieB = extractCookies(signUpB);
      userBId = ((await signUpB.json()) as { user: { id: string } }).user.id;
      const signInB = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/sign-in/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({ email: USER_B_EMAIL, password: PASS }),
        }),
      );
      cookieB = mergeCookies(cookieB, signInB);

      // Garante oauth_resource e registra 2 clientes CIMD sintéticos
      const [existingResource] = await db
        .select({ id: schema.oauthResource.id })
        .from(schema.oauthResource)
        .where(eq(schema.oauthResource.identifier, RESOURCE));
      if (existingResource) {
        await db
          .update(schema.oauthResource)
          .set({ allowedScopes: [...GM_COPILOT_SCOPES], updatedAt: new Date() })
          .where(eq(schema.oauthResource.id, existingResource.id));
      } else {
        await db.insert(schema.oauthResource).values({
          id: randomUUID(),
          identifier: RESOURCE,
          name: "DVinte MCP QA",
          allowedScopes: [...GM_COPILOT_SCOPES],
          disabled: false,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }

      for (const clientId of [CLIENT_A, CLIENT_B]) {
        await db.insert(schema.oauthClient).values({
          id: randomUUID(),
          clientId,
          name: clientId === CLIENT_A ? "Buddy QA A" : "Buddy QA B",
          redirectUris: [REDIRECT_URI],
          grantTypes: ["authorization_code", "refresh_token"],
          responseTypes: ["code"],
          tokenEndpointAuthMethod: "none",
          requirePKCE: true,
          scopes: [...GM_COPILOT_OAUTH_SCOPES],
          disabled: false,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        await db.insert(schema.oauthClientResource).values({
          id: randomUUID(),
          clientId,
          resourceId: RESOURCE,
          createdAt: new Date(),
        });
      }

      // Cria Campanha ativa com Conta A como GM e Conta B como jogadora
      campaignId = (
        await gmStore.createGmCampaign(userAId, {
          title: "Campanha Sintética Economia MCP",
          description: "Campanha descartável para QA de economia MCP.",
          alias: "Mestre A",
        })
      ).id;

      await db.insert(schema.gmMember).values({
        campaignId,
        userId: userBId,
        role: "player",
        status: "active",
        alias: "Jogadora B",
      });

      // Cria personagens sintéticos:
      // - Summit Global (Conta A) e Summit gm_hero (Conta A na Campanha) -> MESMO NOME, contextos distintos!
      // - Ramza Global (Conta B) e Ramza gm_hero (Conta B na Campanha)
      summitGlobalId = `char-summit-global-${randomUUID().slice(0, 8)}`;
      const summitGlobalBuild = makeSyntheticSummit(summitGlobalId, userAId, 9_570_000);
      await db.insert(schema.character).values({
        id: summitGlobalId,
        ownerId: userAId,
        name: summitGlobalBuild.name,
        raceId: summitGlobalBuild.raceId,
        classId: summitGlobalBuild.classId,
        level: summitGlobalBuild.level,
        xp: summitGlobalBuild.xp,
        build: summitGlobalBuild,
      });

      summitHeroId = randomUUID();
      const summitHeroBuild = makeSyntheticSummit(summitHeroId, userAId, 3_300_000);
      await db.insert(schema.gmHero).values({
        id: summitHeroId,
        campaignId,
        ownerId: userAId,
        status: "active",
        revision: 1,
        name: summitHeroBuild.name,
        classId: summitHeroBuild.classId,
        level: summitHeroBuild.level,
        build: summitHeroBuild,
        vitals: { currentHp: 111, maxHpSnapshot: 111, conditions: [], updatedAt: new Date().toISOString() },
      });

      ramzaGlobalId = `char-ramza-global-${randomUUID().slice(0, 8)}`;
      const ramzaGlobalBuild = makeSyntheticRamza(ramzaGlobalId, userBId, 9_570_000);
      await db.insert(schema.character).values({
        id: ramzaGlobalId,
        ownerId: userBId,
        name: ramzaGlobalBuild.name,
        raceId: ramzaGlobalBuild.raceId,
        classId: ramzaGlobalBuild.classId,
        level: ramzaGlobalBuild.level,
        xp: ramzaGlobalBuild.xp,
        build: ramzaGlobalBuild,
      });

      ramzaHeroId = randomUUID();
      const ramzaHeroBuild = makeSyntheticRamza(ramzaHeroId, userBId, 9_570_000);
      await db.insert(schema.gmHero).values({
        id: ramzaHeroId,
        campaignId,
        ownerId: userBId,
        status: "active",
        revision: 1,
        name: ramzaHeroBuild.name,
        classId: ramzaHeroBuild.classId,
        level: ramzaHeroBuild.level,
        build: ramzaHeroBuild,
        vitals: { currentHp: 98, maxHpSnapshot: 98, conditions: [], updatedAt: new Date().toISOString() },
      });
    });

    afterAll(() => {
      process.env.MCP_ENABLED = "false";
    });

    function webHeaders(cookie: string) {
      return {
        host: "localhost:3000",
        cookie,
        origin: ORIGIN,
        "sec-fetch-site": "same-origin",
        "content-type": "application/json",
      };
    }

    async function callMcp(
      token: string,
      method: string,
      params: Record<string, unknown> = {},
    ): Promise<{ status: number; headers: Headers; body: Record<string, unknown> }> {
      const req = new Request(RESOURCE, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: randomUUID(), method, params }),
      });
      const res = await mcpRoutes.POST(req);
      const rawText = await res.text();
      const ct = res.headers.get("content-type") ?? "";
      let body: Record<string, unknown> = {};
      if (ct.includes("text/event-stream")) {
        const last = rawText
          .split(/\r?\n/)
          .filter((l) => l.startsWith("data:"))
          .map((l) => l.slice(5).trim())
          .filter(Boolean)
          .pop();
        if (last) body = JSON.parse(last) as Record<string, unknown>;
      } else if (rawText.trim()) {
        body = JSON.parse(rawText) as Record<string, unknown>;
      }
      return { status: res.status, headers: res.headers, body };
    }

    async function mintOAuthToken(opts: {
      cookie: string;
      clientId: string;
      requestedScopes: string[];
      acceptedScopes: string[];
      campaignIds?: string[];
      globalCharacterIds?: string[];
      campaignHeroTargets?: Array<{ campaignId: string; heroId: string }>;
    }): Promise<string> {
      const verifier = randomBytes(32).toString("base64url");
      const state = randomBytes(12).toString("hex");
      const authzUrl = new URL(`${ORIGIN}/api/auth/oauth2/authorize`);
      authzUrl.searchParams.set("response_type", "code");
      authzUrl.searchParams.set("client_id", opts.clientId);
      authzUrl.searchParams.set("redirect_uri", REDIRECT_URI);
      authzUrl.searchParams.set("scope", `openid offline_access ${opts.requestedScopes.join(" ")}`);
      authzUrl.searchParams.set("state", state);
      authzUrl.searchParams.set("code_challenge", pkceChallenge(verifier));
      authzUrl.searchParams.set("code_challenge_method", "S256");
      authzUrl.searchParams.set("resource", RESOURCE);
      authzUrl.searchParams.set("prompt", "consent");

      const authzRes = await authRoutes.GET(
        new Request(authzUrl.toString(), { method: "GET", headers: { cookie: opts.cookie } }),
      );
      expect(authzRes.status).toBe(302);
      const signedQuery = extractSignedQueryFromUrl(authzRes.headers.get("location") ?? "");

      const grantRes = await consentRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/consent`, {
          method: "POST",
          headers: webHeaders(opts.cookie),
          body: JSON.stringify({
            oauthQuery: signedQuery,
            campaignIds: opts.campaignIds ?? [],
            globalCharacterIds: opts.globalCharacterIds ?? [],
            campaignHeroTargets: opts.campaignHeroTargets ?? [],
            scopes: opts.acceptedScopes,
            ttlDays: 30,
          }),
        }),
      );
      const grantBodyRaw = await grantRes.text();
      if (grantRes.status !== 200) {
        throw new Error(`consentRoute failed (${grantRes.status}): ${grantBodyRaw} | loc=${authzRes.headers.get("location")}`);
      }
      const grantBody = JSON.parse(grantBodyRaw) as { acceptedScopeString: string };

      const oauthRes = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/oauth2/consent`, {
          method: "POST",
          headers: { cookie: opts.cookie, origin: ORIGIN, "content-type": "application/json" },
          body: JSON.stringify({
            accept: true,
            scope: grantBody.acceptedScopeString,
            oauth_query: signedQuery,
          }),
        }),
      );
      expect(oauthRes.status).toBe(200);
      const { url } = (await oauthRes.json()) as { url: string };
      const code = new URL(url).searchParams.get("code")!;
      expect(code).toBeTruthy();

      const tokenRes = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/oauth2/token`, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            client_id: opts.clientId,
            redirect_uri: REDIRECT_URI,
            code,
            code_verifier: verifier,
            resource: RESOURCE,
          }).toString(),
        }),
      );
      expect(tokenRes.status).toBe(200);
      return ((await tokenRes.json()) as { access_token: string }).access_token;
    }

    it("1) OAuth discovery, tools/list e isolamento de token legado/read-only (sem ampliação retroativa)", async () => {
      const prRes = await discovery.handleProtectedResourceMetadata(
        new Request(`${ORIGIN}/.well-known/oauth-protected-resource/api/mcp`),
      );
      expect(prRes.status).toBe(200);
      const prMeta = (await prRes.json()) as { scopes_supported: string[] };
      expect(prMeta.scopes_supported).toEqual([...GM_COPILOT_SCOPES]);
      expect(prMeta.scopes_supported).toEqual(
        expect.arrayContaining([
          "character:read",
          "character:shop:write",
          "campaign:shop:read",
          "campaign:shop:write",
        ]),
      );

      // Token legado apenas com campaign:read (sem escopos de economia)
      legacyTokenA = await mintOAuthToken({
        cookie: cookieA,
        clientId: CLIENT_A,
        requestedScopes: ["campaign:read"],
        acceptedScopes: ["campaign:read"],
        campaignIds: [campaignId],
      });

      // tools/list anuncia as 5 novas ferramentas de economia
      const toolsRes = await callMcp(legacyTokenA, "tools/list");
      expect(toolsRes.status).toBe(200);
      const toolNames = (
        (toolsRes.body.result as { tools: Array<{ name: string }> }).tools ?? []
      ).map((t) => t.name);
      expect(toolNames).toEqual(
        expect.arrayContaining([
          "search_shop",
          "list_my_characters",
          "get_character_inventory",
          "preview_character_shop_cart",
          "execute_character_shop_cart",
          "get_character_catalog",
        ]),
      );

      // Token legado NÃO ganha leitura de personagens nem escrita de loja!
      const blockedList = await callMcp(legacyTokenA, "tools/call", {
        name: "list_my_characters",
        arguments: {},
      });
      expect(blockedList.status).toBe(403);
      expect(blockedList.headers.get("www-authenticate")).toContain("insufficient_scope");

      const blockedExec = await callMcp(legacyTokenA, "tools/call", {
        name: "execute_character_shop_cart",
        arguments: {
          quoteId: randomUUID(),
          previewHash: "a".repeat(64),
          idempotencyKey: "legacy-blocked-1",
          contextType: "global",
          characterId: summitGlobalId,
          expectedRevision: 0,
        },
      });
      expect(blockedExec.status).toBe(403);

      // Token read-only (character:read + campaign:shop:read): consulta funciona, escrita falha 403
      readOnlyTokenA = await mintOAuthToken({
        cookie: cookieA,
        clientId: CLIENT_A,
        requestedScopes: ["campaign:read", "character:read", "campaign:shop:read"],
        acceptedScopes: ["campaign:read", "character:read", "campaign:shop:read"],
        campaignIds: [campaignId],
        globalCharacterIds: [summitGlobalId],
        campaignHeroTargets: [{ campaignId, heroId: summitHeroId }],
      });

      const roPreview = await callMcp(readOnlyTokenA, "tools/call", {
        name: "preview_character_shop_cart",
        arguments: {
          contextType: "global",
          characterId: summitGlobalId,
          expectedRevision: 0,
          operations: [{ action: "buy", itemId: "periapt-wisdom-6", quantity: 1 }],
        },
      });
      expect(roPreview.status).toBe(200);
      const roData = (roPreview.body.result as { structuredContent: Record<string, unknown> })
        .structuredContent;
      expect(roData.valid).toBe(true);
      expect(roData.canExecuteAfterApproval).toBe(false);
      expect(roData.quoteId).toBeNull();
      expect(roData.requiredWriteScope).toBe("character:shop:write");

      const roExec = await callMcp(readOnlyTokenA, "tools/call", {
        name: "execute_character_shop_cart",
        arguments: {
          quoteId: randomUUID(),
          previewHash: "a".repeat(64),
          idempotencyKey: "ro-blocked-1",
          contextType: "global",
          characterId: summitGlobalId,
          expectedRevision: 0,
        },
      });
      expect(roExec.status).toBe(403);
    });

    it("2) Catálogo canônico, contextos separados com mesmo nome e proteção contra IDOR/BOLA", async () => {
      // Consentimento completo para Conta A (Summit global + Summit gm_hero) e Conta B (Ramza global + Ramza gm_hero)
      fullTokenA = await mintOAuthToken({
        cookie: cookieA,
        clientId: CLIENT_A,
        requestedScopes: [
          "campaign:read",
          "character:read",
          "character:shop:write",
          "campaign:shop:read",
          "campaign:shop:write",
        ],
        acceptedScopes: [
          "campaign:read",
          "character:read",
          "character:shop:write",
          "campaign:shop:read",
          "campaign:shop:write",
        ],
        campaignIds: [campaignId],
        globalCharacterIds: [summitGlobalId],
        campaignHeroTargets: [{ campaignId, heroId: summitHeroId }],
      });

      fullTokenB = await mintOAuthToken({
        cookie: cookieB,
        clientId: CLIENT_B,
        requestedScopes: [
          "character:read",
          "character:shop:write",
          "campaign:shop:read",
          "campaign:shop:write",
        ],
        acceptedScopes: [
          "character:read",
          "character:shop:write",
          "campaign:shop:read",
          "campaign:shop:write",
        ],
        globalCharacterIds: [ramzaGlobalId],
        campaignHeroTargets: [{ campaignId, heroId: ramzaHeroId }],
      });

      // Catálogo canônico via search_shop (Sabedoria +2/+4/+6, Nightstick, Wild, Tome)
      const shopSearch = await callMcp(fullTokenA, "tools/call", {
        name: "search_shop",
        arguments: { query: "sabedoria" },
      });
      expect(shopSearch.status).toBe(200);
      const shopItems = (
        shopSearch.body.result as {
          structuredContent: { items: Array<{ id: string; priceGp: number }> };
        }
      ).structuredContent.items;
      expect(shopItems.some((i) => i.id === "periapt-wisdom-6" && i.priceGp === 36_000)).toBe(true);

      // list_my_characters separa Summit global de Summit gm_hero (mesmo nome!) e NUNCA vaza Ramza da Conta B
      const listA = await callMcp(fullTokenA, "tools/call", {
        name: "list_my_characters",
        arguments: {},
      });
      expect(listA.status).toBe(200);
      const listDataA = (
        listA.body.result as {
          structuredContent: {
            globalCharacters: Array<{ characterId: string; characterName: string }>;
            campaignHeroes: Array<{ characterId: string; campaignId: string }>;
          };
        }
      ).structuredContent;
      expect(listDataA.globalCharacters.map((c) => c.characterId)).toEqual([summitGlobalId]);
      expect(listDataA.campaignHeroes.map((c) => c.characterId)).toEqual([summitHeroId]);
      expect(JSON.stringify(listDataA)).not.toContain(ramzaGlobalId);
      expect(JSON.stringify(listDataA)).not.toContain(ramzaHeroId);

      // IDOR/BOLA: Conta A (mesmo sendo GM!) não lê global Ramza da Conta B, nem cruza global <-> gm_hero
      const idorGlobal = await callMcp(fullTokenA, "tools/call", {
        name: "get_character_inventory",
        arguments: { contextType: "global", characterId: ramzaGlobalId },
      });
      expect(
        (idorGlobal.body.result as { isError?: boolean; structuredContent: { errorCode: string } })
          .isError,
      ).toBe(true);
      expect(
        (idorGlobal.body.result as { structuredContent: { errorCode: string } })
          .structuredContent.errorCode,
      ).toBe("GRANT_NOT_FOUND");

      // Cross-context: passar gm_hero ID com contextType='global' falha explicitamente
      const crossCtx1 = await callMcp(fullTokenA, "tools/call", {
        name: "get_character_inventory",
        arguments: { contextType: "global", characterId: summitHeroId },
      });
      expect((crossCtx1.body.result as { isError?: boolean }).isError).toBe(true);

      // Cross-context: passar global ID com contextType='gm_hero' falha explicitamente
      const crossCtx2 = await callMcp(fullTokenA, "tools/call", {
        name: "get_character_inventory",
        arguments: {
          contextType: "gm_hero",
          campaignId,
          characterId: summitGlobalId,
        },
      });
      expect((crossCtx2.body.result as { isError?: boolean }).isError).toBe(true);

      // Conta A (GM) tentando conceder a si mesma grant sobre global Ramza da Conta B via API web -> 403!
      const spoofGrant = await grantsRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/grants`, {
          method: "POST",
          headers: webHeaders(cookieA),
          body: JSON.stringify({
            mode: "global_character",
            clientId: CLIENT_A,
            characterIds: [ramzaGlobalId],
            scopes: ["character:read"],
          }),
        }),
      );
      expect(spoofGrant.status).toBe(403);
    });

    it("3) Prévia -> bloqueio sem aprovação -> aprovação verificável -> compra 2+ itens + equip + ledger + idempotência + isolamento + equip/unequip/sell", async () => {
      // Prévia: comprar Periapto +6 (36.000) + Manto Carisma +6 (36.000) + equipar ambos no Summit GLOBAL (saldo 95.700)
      const prevRes = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_shop_cart",
        arguments: {
          contextType: "global",
          characterId: summitGlobalId,
          expectedRevision: 0,
          maxBudgetGp: 95_700,
          onSlotConflict: "displace_to_bag",
          operations: [
            { action: "buy", itemId: "periapt-wisdom-6", quantity: 1, equipAfterBuy: true },
            { action: "buy", itemId: "cloak-charisma-6", quantity: 1, equipAfterBuy: true },
            { action: "equip", itemId: "ring-protection-1", slot: "ring1" },
          ],
        },
      });
      expect(prevRes.status).toBe(200);
      const prev = (
        prevRes.body.result as {
          isError?: boolean;
          structuredContent: {
            valid: boolean;
            quoteId: string;
            previewHash: string;
            approvalUrl: string;
            balanceBeforeCp: number;
            balanceAfterCp: number;
          };
        }
      ).structuredContent;
      expect(prev.valid).toBe(true);
      expect(prev.quoteId).toBeTruthy();
      expect(prev.balanceBeforeCp).toBe(9_570_000);
      expect(prev.balanceAfterCp).toBe(2_370_000); // 95.700 - 72.000 = 23.700 PO

      // Executar SEM aprovação do usuário falha fechado (APPROVAL_REQUIRED) e NÃO altera o banco!
      const unapprovedExec = await callMcp(fullTokenA, "tools/call", {
        name: "execute_character_shop_cart",
        arguments: {
          quoteId: prev.quoteId,
          previewHash: prev.previewHash,
          idempotencyKey: "summit-exec-001",
          contextType: "global",
          characterId: summitGlobalId,
          expectedRevision: 0,
        },
      });
      expect(
        (unapprovedExec.body.result as { structuredContent: { errorCode: string } })
          .structuredContent.errorCode,
      ).toBe("APPROVAL_REQUIRED");

      // Conta B não consegue aprovar cotação da Conta A (404)
      const bApproveA = await cestaRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/cesta/${prev.quoteId}`, {
          method: "POST",
          headers: webHeaders(cookieB),
          body: JSON.stringify({ action: "approve" }),
        }),
        { params: Promise.resolve({ quoteId: prev.quoteId }) },
      );
      expect(bApproveA.status).toBe(404);

      // Conta A aprova via sessão web autenticada (1 clique)
      const aApprove = await cestaRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/cesta/${prev.quoteId}`, {
          method: "POST",
          headers: webHeaders(cookieA),
          body: JSON.stringify({ action: "approve" }),
        }),
        { params: Promise.resolve({ quoteId: prev.quoteId }) },
      );
      expect(aApprove.status).toBe(200);

      // Execução atômica via MCP
      const exec1 = await callMcp(fullTokenA, "tools/call", {
        name: "execute_character_shop_cart",
        arguments: {
          quoteId: prev.quoteId,
          previewHash: prev.previewHash,
          idempotencyKey: "summit-exec-001",
          contextType: "global",
          characterId: summitGlobalId,
          expectedRevision: 0,
        },
      });
      expect(exec1.status).toBe(200);
      const exec1Data = (
        exec1.body.result as {
          isError?: boolean;
          structuredContent: {
            ok: boolean;
            newRevision: number;
            balanceAfterCp: number;
            idempotentReplay: boolean;
            ledgerEntries: Array<{ itemId: string; deltaCp: number }>;
          };
        }
      ).structuredContent;
      expect(exec1Data.ok).toBe(true);
      expect(exec1Data.newRevision).toBe(1);
      expect(exec1Data.balanceAfterCp).toBe(2_370_000);
      expect(exec1Data.idempotentReplay).toBe(false);
      expect(exec1Data.ledgerEntries).toHaveLength(2);

      // Confere banco: Summit GLOBAL atualizado, XP/atributos base intactos, Summit GM_HERO 100% intocado!
      const [dbGlobal] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, summitGlobalId));
      expect(dbGlobal?.build.goldCp).toBe(2_370_000);
      expect(dbGlobal?.build.gear?.neck).toBe("periapt-wisdom-6");
      expect(dbGlobal?.build.gear?.shoulders).toBe("cloak-charisma-6");
      expect(dbGlobal?.build.gear?.ring1).toBe("ring-protection-1");
      expect(dbGlobal?.build.bag).toContain("amulet-natural-armor-1"); // deslocado, não destruído
      expect(dbGlobal?.build.xp).toBe(78_000);
      expect(dbGlobal?.build.baseScores.wis).toBe(18);

      const [dbHero] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, summitHeroId));
      expect(dbHero?.build.goldCp).toBe(3_300_000); // 100% isolado!
      expect(dbHero?.build.gear?.neck).toBe("amulet-natural-armor-1");

      // Retry idempotente com a MESMA chave -> sem debitar novamente!
      const replay = await callMcp(fullTokenA, "tools/call", {
        name: "execute_character_shop_cart",
        arguments: {
          quoteId: prev.quoteId,
          previewHash: prev.previewHash,
          idempotencyKey: "summit-exec-001",
          contextType: "global",
          characterId: summitGlobalId,
          expectedRevision: 0,
        },
      });
      expect(
        (replay.body.result as { structuredContent: { idempotentReplay: boolean } })
          .structuredContent.idempotentReplay,
      ).toBe(true);
      const [dbGlobalAfterReplay] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, summitGlobalId));
      expect(dbGlobalAfterReplay?.build.goldCp).toBe(2_370_000);

      // Conflito de payload com mesma chave de idempotência -> IDEMPOTENCY_CONFLICT!
      const idempConflict = await callMcp(fullTokenA, "tools/call", {
        name: "execute_character_shop_cart",
        arguments: {
          quoteId: prev.quoteId,
          previewHash: "b".repeat(64),
          idempotencyKey: "summit-exec-001",
          contextType: "global",
          characterId: summitGlobalId,
          expectedRevision: 0,
        },
      });
      expect(
        (idempConflict.body.result as { structuredContent: { errorCode: string } })
          .structuredContent.errorCode,
      ).toBe("IDEMPOTENCY_CONFLICT");

      // Desequipar + vender via aprovação 1-clique "approve_and_execute" na UI web
      const sellPrevRes = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_shop_cart",
        arguments: {
          contextType: "global",
          characterId: summitGlobalId,
          expectedRevision: 1,
          operations: [
            { action: "unequip", slot: "ring1" },
            { action: "sell", itemId: "amulet-natural-armor-1" },
          ],
        },
      });
      const sellPrev = (
        sellPrevRes.body.result as {
          structuredContent: { quoteId: string; previewHash: string };
        }
      ).structuredContent;

      const webOneClick = await cestaRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/cesta/${sellPrev.quoteId}`, {
          method: "POST",
          headers: webHeaders(cookieA),
          body: JSON.stringify({ action: "approve_and_execute" }),
        }),
        { params: Promise.resolve({ quoteId: sellPrev.quoteId }) },
      );
      expect(webOneClick.status).toBe(200);
      const webExecBody = (await webOneClick.json()) as {
        status: string;
        receipt: { balanceAfterCp: number; newRevision: number };
      };
      expect(webExecBody.status).toBe("executed");
      expect(webExecBody.receipt.newRevision).toBe(2);
      expect(webExecBody.receipt.balanceAfterCp).toBe(2_470_000); // +1.000 PO de revenda!

      // Se o assistente chamar execute_character_shop_cart depois do 1-clique web, devolve recibo verificado sem debitar de novo
      const afterWebExec = await callMcp(fullTokenA, "tools/call", {
        name: "execute_character_shop_cart",
        arguments: {
          quoteId: sellPrev.quoteId,
          previewHash: sellPrev.previewHash,
          idempotencyKey: "summit-after-web-002",
          contextType: "global",
          characterId: summitGlobalId,
          expectedRevision: 1,
        },
      });
      expect(
        (afterWebExec.body.result as { structuredContent: { idempotentReplay: boolean } })
          .structuredContent.idempotentReplay,
      ).toBe(true);
    });

    it("4) Rollback integral, corrida concorrente (CAS/revision), política/preço stale, sessão ativa, permissão GM explícita (sem lease de combate) e revogação imediata", async () => {
      // 4A. Rollback integral: último item da cesta falha (saldo insuficiente no item #2) -> 0 writes!
      const [beforeRollback] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, summitGlobalId));
      const goldBeforeRollback = beforeRollback!.build.goldCp!;
      const revBeforeRollback = beforeRollback!.build.shopRevision ?? 0;

      const failPreview = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_shop_cart",
        arguments: {
          contextType: "global",
          characterId: summitGlobalId,
          expectedRevision: revBeforeRollback,
          operations: [
            { action: "buy", itemId: "potion-cure-light", quantity: 1 },
            { action: "buy", itemId: "periapt-wisdom-6", quantity: 1 }, // custa 36.000 PO > 24.700 PO -> falha!
          ],
        },
      });
      expect((failPreview.body.result as { isError?: boolean }).isError).toBe(true);

      // Também valida rollback REAL dentro do banco se o saldo reduzir entre aprovação e execução (2 itens onde o 2º falha)
      const twoSmallPrev = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_shop_cart",
        arguments: {
          contextType: "global",
          characterId: summitGlobalId,
          expectedRevision: revBeforeRollback,
          operations: [
            { action: "buy", itemId: "potion-cure-light", quantity: 1 }, // 50 PO
            { action: "buy", itemId: "periapt-wisdom-4", quantity: 1 }, // 16.000 PO
          ],
        },
      });
      const twoSmall = (
        twoSmallPrev.body.result as {
          structuredContent: { quoteId: string; previewHash: string };
        }
      ).structuredContent;
      await cestaRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/cesta/${twoSmall.quoteId}`, {
          method: "POST",
          headers: webHeaders(cookieA),
          body: JSON.stringify({ action: "approve" }),
        }),
        { params: Promise.resolve({ quoteId: twoSmall.quoteId }) },
      );

      // Concorrência: 2 cotações aprovadas na MESMA revisão disputam em paralelo -> exatamente 1 vence, 1 leva REVISION_CONFLICT!
      const racePrev2 = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_shop_cart",
        arguments: {
          contextType: "global",
          characterId: summitGlobalId,
          expectedRevision: revBeforeRollback,
          operations: [{ action: "buy", itemId: "potion-cure-light", quantity: 2 }],
        },
      });
      const race2 = (
        racePrev2.body.result as {
          structuredContent: { quoteId: string; previewHash: string };
        }
      ).structuredContent;
      await cestaRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/cesta/${race2.quoteId}`, {
          method: "POST",
          headers: webHeaders(cookieA),
          body: JSON.stringify({ action: "approve" }),
        }),
        { params: Promise.resolve({ quoteId: race2.quoteId }) },
      );

      const [r1, r2] = await Promise.all([
        callMcp(fullTokenA, "tools/call", {
          name: "execute_character_shop_cart",
          arguments: {
            quoteId: twoSmall.quoteId,
            previewHash: twoSmall.previewHash,
            idempotencyKey: "race-exec-A",
            contextType: "global",
            characterId: summitGlobalId,
            expectedRevision: revBeforeRollback,
          },
        }),
        callMcp(fullTokenA, "tools/call", {
          name: "execute_character_shop_cart",
          arguments: {
            quoteId: race2.quoteId,
            previewHash: race2.previewHash,
            idempotencyKey: "race-exec-B",
            contextType: "global",
            characterId: summitGlobalId,
            expectedRevision: revBeforeRollback,
          },
        }),
      ]);
      const outcomes = [r1, r2].map((r) => (r.body.result as { isError?: boolean }).isError === true);
      expect(outcomes.filter((e) => !e)).toHaveLength(1);
      expect(outcomes.filter((e) => e)).toHaveLength(1);
      const loser = outcomes[0] ? r1 : r2;
      expect(
        (loser.body.result as { structuredContent: { errorCode: string } }).structuredContent
          .errorCode,
      ).toBe("REVISION_CONFLICT");

      // Confere que o saldo nunca ficou negativo nem corrompido
      const [afterRace] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, summitGlobalId));
      expect(afterRace!.build.goldCp!).toBeLessThan(goldBeforeRollback);
      expect(afterRace!.build.goldCp!).toBeGreaterThanOrEqual(0);
      expect(afterRace!.build.shopRevision).toBe(revBeforeRollback + 1);

      // 4B. Política/preço stale em gm_hero + sessão ativa bloqueada
      const heroPrevRes = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_shop_cart",
        arguments: {
          contextType: "gm_hero",
          campaignId,
          characterId: summitHeroId,
          expectedRevision: 1,
          operations: [{ action: "buy", itemId: "periapt-wisdom-4", quantity: 1 }],
        },
      });
      const heroPrev = (
        heroPrevRes.body.result as {
          structuredContent: { quoteId: string; previewHash: string };
        }
      ).structuredContent;
      await cestaRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/cesta/${heroPrev.quoteId}`, {
          method: "POST",
          headers: webHeaders(cookieA),
          body: JSON.stringify({ action: "approve" }),
        }),
        { params: Promise.resolve({ quoteId: heroPrev.quoteId }) },
      );

      // Muda shopPolicy da campanha entre aprovação e execução -> cotação obsoleta!
      const [campBefore] = await db
        .select()
        .from(schema.gmCampaign)
        .where(eq(schema.gmCampaign.id, campaignId));
      await db
        .update(schema.gmCampaign)
        .set({
          settings: {
            ...campBefore!.settings,
            shopPolicy: {
              shopEnabled: true,
              settlementLabel: "Vila Restrita",
              maxItemPriceGp: 5_000,
              allowMagicItems: true,
              allowScrolls: true,
              allowCustomForge: true,
              resaleRatio: 0.5,
              blockedItemIds: [],
            },
          },
        })
        .where(eq(schema.gmCampaign.id, campaignId));

      const stalePolicyExec = await callMcp(fullTokenA, "tools/call", {
        name: "execute_character_shop_cart",
        arguments: {
          quoteId: heroPrev.quoteId,
          previewHash: heroPrev.previewHash,
          idempotencyKey: "hero-stale-policy-1",
          contextType: "gm_hero",
          campaignId,
          characterId: summitHeroId,
          expectedRevision: 1,
        },
      });
      expect((stalePolicyExec.body.result as { isError?: boolean }).isError).toBe(true);
      expect(
        (stalePolicyExec.body.result as { structuredContent: { errorCode: string } })
          .structuredContent.errorCode,
      ).toBe("REVISION_CONFLICT");

      // Restaura política livre e testa bloqueio por sessão ativa
      await db
        .update(schema.gmCampaign)
        .set({ settings: campBefore!.settings })
        .where(eq(schema.gmCampaign.id, campaignId));

      const openSessionId = randomUUID();
      await db.insert(schema.gmSession).values({
        id: openSessionId,
        campaignId,
        openedBy: userAId,
        title: "Sessão Ativa QA",
        phase: "scene",
        revision: 1,
        scene: {
          title: "Taverna",
          sceneState: { party: [] },
        } as unknown as typeof schema.gmSession.$inferInsert.scene,
      });

      const activeSessPreview = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_shop_cart",
        arguments: {
          contextType: "gm_hero",
          campaignId,
          characterId: summitHeroId,
          expectedRevision: 1,
          operations: [{ action: "buy", itemId: "potion-cure-light", quantity: 1 }],
        },
      });
      expect(
        (activeSessPreview.body.result as { structuredContent: { approvalStatus: string } })
          .structuredContent.approvalStatus,
      ).toBe("blocked_active_state");

      // Fecha a sessão (checkpoint seguro)
      await db
        .update(schema.gmSession)
        .set({ phase: "closed", closedAt: new Date() })
        .where(eq(schema.gmSession.id, openSessionId));

      // 4C. GM operando gm_hero de outro jogador (Ramza da Conta B):
      // Mesmo com permissão temporária de combate (gm_pc_control_lease ativa), NÃO libera gasto/loja!
      const combatSessionId = randomUUID();
      await db.insert(schema.gmSession).values({
        id: combatSessionId,
        campaignId,
        openedBy: userAId,
        title: "Sessão Encerrada Combate Lease QA",
        phase: "closed",
        closedAt: new Date(),
        revision: 1,
        scene: {
          title: "Arena",
          sceneState: { party: [] },
        } as unknown as typeof schema.gmSession.$inferInsert.scene,
      });
      const encId = randomUUID();
      const encRevId = randomUUID();
      const encRunId = randomUUID();
      await db.insert(schema.gmEncounter).values({
        id: encId,
        campaignId,
        title: "Encontro QA Lease",
        draft: {} as unknown as typeof schema.gmEncounter.$inferInsert.draft,
      });
      await db.insert(schema.gmEncounterRevision).values({
        id: encRevId,
        campaignId,
        encounterId: encId,
        revisionNumber: 1,
        data: {} as unknown as typeof schema.gmEncounterRevision.$inferInsert.data,
      });
      await db.insert(schema.gmEncounterRun).values({
        id: encRunId,
        campaignId,
        sessionId: combatSessionId,
        encounterId: encId,
        revisionId: encRevId,
        status: "finished",
        data: {} as unknown as typeof schema.gmEncounterRun.$inferInsert.data,
      });
      await db.insert(schema.gmPcControlLease).values({
        id: randomUUID(),
        campaignId,
        sessionId: combatSessionId,
        encounterRunId: encRunId,
        gmHeroId: ramzaHeroId,
        combatantId: ramzaHeroId,
        ownerUserId: userBId,
        grantedByGmUserId: userAId,
        controller: "gm_manual",
        reason: "Teste de isolamento combate != economia",
        policyVersion: 1,
        scopeKind: "until_return",
        allowedActionKinds: ["movement", "basic_attack"],
        allowedResourceKinds: ["none"],
        startRound: 1,
        startTurnIndex: 0,
        status: "active",
        expiresAt: new Date(Date.now() + 3_600_000),
      });

      // Sem gm_hero_shop_permission (mesmo com gm_pc_control_lease ativa): BLOQUEADO!
      const gmNoPermGrant = await grantsRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/grants`, {
          method: "POST",
          headers: webHeaders(cookieA),
          body: JSON.stringify({
            mode: "campaign_hero",
            clientId: CLIENT_A,
            targets: [{ campaignId, heroId: ramzaHeroId }],
            scopes: ["campaign:shop:read", "campaign:shop:write"],
          }),
        }),
      );
      expect(gmNoPermGrant.status).toBe(403);

      // 4D. Rollback integral no DB quando 2º item falha durante execução + detecção de drift de preço!
      const [heroBeforeDrift] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, summitHeroId));
      const heroGoldBeforeDrift = heroBeforeDrift!.build.goldCp!;
      const heroBagBeforeDrift = heroBeforeDrift!.build.bag?.length ?? 0;

      const driftPrevRes = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_shop_cart",
        arguments: {
          contextType: "gm_hero",
          campaignId,
          characterId: summitHeroId,
          expectedRevision: heroBeforeDrift!.revision,
          operations: [
            { action: "buy", itemId: "potion-cure-light", quantity: 1 },
            { action: "buy", itemId: "ring-protection-1", quantity: 1 },
          ],
        },
      });
      const driftPrev = (
        driftPrevRes.body.result as {
          structuredContent: { quoteId: string; previewHash: string };
        }
      ).structuredContent;
      await cestaRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/cesta/${driftPrev.quoteId}`, {
          method: "POST",
          headers: webHeaders(cookieA),
          body: JSON.stringify({ action: "approve" }),
        }),
        { params: Promise.resolve({ quoteId: driftPrev.quoteId }) },
      );

      // Simula preço canônico alterado desde a cotação (pricingFingerprint diferente) -> bloqueia e faz rollback integral!
      const [quoteForDrift] = await db
        .select()
        .from(schema.mcpShopCartQuote)
        .where(eq(schema.mcpShopCartQuote.id, driftPrev.quoteId));
      await db
        .update(schema.mcpShopCartQuote)
        .set({
          summaryJson: {
            ...quoteForDrift!.summaryJson,
            pricingFingerprint: "f".repeat(64),
          },
        })
        .where(eq(schema.mcpShopCartQuote.id, driftPrev.quoteId));

      const stalePriceExec = await callMcp(fullTokenA, "tools/call", {
        name: "execute_character_shop_cart",
        arguments: {
          quoteId: driftPrev.quoteId,
          previewHash: driftPrev.previewHash,
          idempotencyKey: "hero-price-drift-1",
          contextType: "gm_hero",
          campaignId,
          characterId: summitHeroId,
          expectedRevision: heroBeforeDrift!.revision,
        },
      });
      expect((stalePriceExec.body.result as { isError?: boolean }).isError).toBe(true);
      const [heroAfterDrift] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, summitHeroId));
      expect(heroAfterDrift!.build.goldCp).toBe(heroGoldBeforeDrift);
      expect(heroAfterDrift!.build.bag?.length ?? 0).toBe(heroBagBeforeDrift);

      // Rollback integral real quando o 2º item falha na execução (item #1 seria válido, item #2 estoura saldo via SQL simulação)
      const rollbackPrevRes = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_shop_cart",
        arguments: {
          contextType: "gm_hero",
          campaignId,
          characterId: summitHeroId,
          expectedRevision: heroBeforeDrift!.revision,
          operations: [
            { action: "buy", itemId: "potion-cure-light", quantity: 1 }, // 50 PO (passaria)
            { action: "buy", itemId: "periapt-wisdom-4", quantity: 1 }, // 16.000 PO (vai estourar se saldo < 16.050)
          ],
        },
      });
      const rollbackPrev = (
        rollbackPrevRes.body.result as {
          structuredContent: { quoteId: string; previewHash: string };
        }
      ).structuredContent;
      await cestaRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/cesta/${rollbackPrev.quoteId}`, {
          method: "POST",
          headers: webHeaders(cookieA),
          body: JSON.stringify({ action: "approve" }),
        }),
        { params: Promise.resolve({ quoteId: rollbackPrev.quoteId }) },
      );
      // Reduz saldo mantendo mesma revisão para forçar falha EXATAMENTE no item #2 durante execução!
      await db
        .update(schema.gmHero)
        .set({ build: { ...heroBeforeDrift!.build, goldCp: 10_000 } }) // 100 PO: paga item #1 (50 PO), falha no item #2 (16.000 PO)!
        .where(eq(schema.gmHero.id, summitHeroId));

      const rollbackExec = await callMcp(fullTokenA, "tools/call", {
        name: "execute_character_shop_cart",
        arguments: {
          quoteId: rollbackPrev.quoteId,
          previewHash: rollbackPrev.previewHash,
          idempotencyKey: "hero-rollback-last-item-1",
          contextType: "gm_hero",
          campaignId,
          characterId: summitHeroId,
          expectedRevision: heroBeforeDrift!.revision,
        },
      });
      expect((rollbackExec.body.result as { isError?: boolean }).isError).toBe(true);
      const [heroAfterRollback] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, summitHeroId));
      // Item #1 (potion-cure-light) NÃO foi debitado nem adicionado -> rollback integral tudo-ou-nada!
      expect(heroAfterRollback!.build.goldCp).toBe(10_000);
      expect(heroAfterRollback!.build.bag).not.toContain("potion-cure-light");
      // Restaura saldo original do Summit hero
      await db
        .update(schema.gmHero)
        .set({ build: heroBeforeDrift!.build })
        .where(eq(schema.gmHero.id, summitHeroId));

      // Conta B concede permissão explícita ao Mestre (teto 10.000 PO por cesta)
      const permGrantRes = await heroPermRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/hero-permissions`, {
          method: "POST",
          headers: webHeaders(cookieB),
          body: JSON.stringify({
            action: "grant",
            campaignId,
            heroId: ramzaHeroId,
            allowRead: true,
            allowWrite: true,
            maxCartGp: 10_000,
            ttlDays: 7,
          }),
        }),
      );
      expect(permGrantRes.status).toBe(200);
      const { id: permId } = (await permGrantRes.json()) as { id: string };

      // Agora Conta A (GM) pode autorizar seu cliente MCP para Ramza gm_hero
      const gmWithPermGrant = await grantsRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/grants`, {
          method: "POST",
          headers: webHeaders(cookieA),
          body: JSON.stringify({
            mode: "campaign_hero",
            clientId: CLIENT_A,
            targets: [{ campaignId, heroId: ramzaHeroId }],
            scopes: ["campaign:shop:read", "campaign:shop:write"],
          }),
        }),
      );
      expect(gmWithPermGrant.status).toBe(200);

      // Teto da dona (10.000 PO) bloqueia Periapto +4 (16.000 PO), mas permite Nightstick (7.500 PO)!
      const overOwnerCap = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_shop_cart",
        arguments: {
          contextType: "gm_hero",
          campaignId,
          characterId: ramzaHeroId,
          expectedRevision: 1,
          operations: [{ action: "buy", itemId: "periapt-wisdom-4", quantity: 1 }],
        },
      });
      expect(
        (overOwnerCap.body.result as {
          structuredContent: { errors: Array<{ code: string }> };
        }).structuredContent.errors.some((e) => e.code === "OWNER_BUDGET_LIMIT_EXCEEDED"),
      ).toBe(true);

      const gmNightPrevRes = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_shop_cart",
        arguments: {
          contextType: "gm_hero",
          campaignId,
          characterId: ramzaHeroId,
          expectedRevision: 1,
          operations: [{ action: "buy", itemId: "nightstick", quantity: 1 }],
        },
      });
      const gmNightPrev = (
        gmNightPrevRes.body.result as {
          structuredContent: { valid: boolean; quoteId: string; previewHash: string };
        }
      ).structuredContent;
      expect(gmNightPrev.valid).toBe(true);

      await cestaRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/cesta/${gmNightPrev.quoteId}`, {
          method: "POST",
          headers: webHeaders(cookieA),
          body: JSON.stringify({ action: "approve" }),
        }),
        { params: Promise.resolve({ quoteId: gmNightPrev.quoteId }) },
      );

      const gmNightExec = await callMcp(fullTokenA, "tools/call", {
        name: "execute_character_shop_cart",
        arguments: {
          quoteId: gmNightPrev.quoteId,
          previewHash: gmNightPrev.previewHash,
          idempotencyKey: "gm-ramza-nightstick-1",
          contextType: "gm_hero",
          campaignId,
          characterId: ramzaHeroId,
          expectedRevision: 1,
        },
      });
      expect((gmNightExec.body.result as { isError?: boolean }).isError).toBeFalsy();

      // Ramza GLOBAL da Conta B continua 100% intocado!
      const [dbRamzaGlobal] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, ramzaGlobalId));
      expect(dbRamzaGlobal?.build.goldCp).toBe(9_570_000);
      expect(dbRamzaGlobal?.build.bag).not.toContain("nightstick");

      // Conta B revoga permissão de loja ao Mestre -> acesso do GM bloqueado IMEDIATAMENTE (mesmo com JWT válido!)
      const revPerm = await heroPermRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/hero-permissions`, {
          method: "POST",
          headers: webHeaders(cookieB),
          body: JSON.stringify({ action: "revoke", permissionId: permId }),
        }),
      );
      expect(revPerm.status).toBe(200);

      const gmAfterRevoke = await callMcp(fullTokenA, "tools/call", {
        name: "get_character_inventory",
        arguments: {
          contextType: "gm_hero",
          campaignId,
          characterId: ramzaHeroId,
        },
      });
      expect((gmAfterRevoke.body.result as { isError?: boolean }).isError).toBe(true);

      // Rebaixamento de papel do GM (role trocado de gm -> player) bloqueia acesso a herói de jogador imediatamente
      await db
        .update(schema.gmMember)
        .set({ role: "player" })
        .where(
          and(
            eq(schema.gmMember.campaignId, campaignId),
            eq(schema.gmMember.userId, userAId),
          ),
        );
      const gmDowngradedRes = await callMcp(fullTokenA, "tools/call", {
        name: "get_character_inventory",
        arguments: {
          contextType: "gm_hero",
          campaignId,
          characterId: ramzaHeroId,
        },
      });
      expect((gmDowngradedRes.body.result as { isError?: boolean }).isError).toBe(true);

      // Grant expirado bloqueia imediatamente
      await db
        .update(schema.mcpCharacterGrant)
        .set({ expiresAt: new Date(Date.now() - 60_000) })
        .where(
          and(
            eq(schema.mcpCharacterGrant.userId, userAId),
            eq(schema.mcpCharacterGrant.characterId, summitGlobalId),
          ),
        );
      const expiredGrantRes = await callMcp(fullTokenA, "tools/call", {
        name: "get_character_inventory",
        arguments: {
          contextType: "global",
          characterId: summitGlobalId,
        },
      });
      expect(
        (expiredGrantRes.body.result as { structuredContent: { errorCode: string } })
          .structuredContent.errorCode,
      ).toBe("GRANT_NOT_FOUND");

      // Revogação de membro da campanha bloqueia imediatamente
      await db
        .update(schema.gmMember)
        .set({ status: "revoked" })
        .where(
          and(
            eq(schema.gmMember.campaignId, campaignId),
            eq(schema.gmMember.userId, userBId),
          ),
        );
      const bAfterMemberRevoked = await callMcp(fullTokenB, "tools/call", {
        name: "get_character_inventory",
        arguments: {
          contextType: "gm_hero",
          campaignId,
          characterId: ramzaHeroId,
        },
      });
      expect((bAfterMemberRevoked.body.result as { isError?: boolean }).isError).toBe(true);

      // Revogação de grant global de Ramza bloqueia Conta B imediatamente
      const [ramzaCharGrant] = await db
        .select({ id: schema.mcpCharacterGrant.id })
        .from(schema.mcpCharacterGrant)
        .where(
          and(
            eq(schema.mcpCharacterGrant.userId, userBId),
            eq(schema.mcpCharacterGrant.characterId, ramzaGlobalId),
          ),
        );
      const revCharGrant = await revokeRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/revoke`, {
          method: "POST",
          headers: webHeaders(cookieB),
          body: JSON.stringify({ mode: "character_grant", grantId: ramzaCharGrant!.id }),
        }),
      );
      expect(revCharGrant.status).toBe(200);

      const bGlobalAfterRevoke = await callMcp(fullTokenB, "tools/call", {
        name: "get_character_inventory",
        arguments: {
          contextType: "global",
          characterId: ramzaGlobalId,
        },
      });
      expect((bGlobalAfterRevoke.body.result as { isError?: boolean }).isError).toBe(true);
    });
  },
);
