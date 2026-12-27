import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  GM_COPILOT_OAUTH_SCOPES,
  GM_COPILOT_SCOPES,
  MCP_GRIMOIRE_SCOPES,
} from "@/lib/game/gm-copilot/scopes";
import { equipItemByInstance } from "@/lib/game/inventory";
import type { CharacterBuild } from "@/lib/rules/types";
import { applyEconomyCommand } from "@/lib/server/economy";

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

function makeHighCleric(id: string, ownerId: string, name: string): CharacterBuild {
  const base: CharacterBuild = {
    id,
    ownerId,
    name,
    raceId: "human",
    classId: "cleric",
    level: 17,
    alignment: "LB",
    deityId: "pelor",
    classes: [
      { classId: "cleric", level: 11 },
      { classId: "church-inquisitor", level: 1, advancesClassId: "cleric" },
      { classId: "radiant-servant-of-pelor", level: 5, advancesClassId: "cleric" },
    ],
    domains: ["domain:healing", "domain:strength", "domain:sun", "domain:spell"],
    gmApprovedRituals: ["spell-domain-gm-approval"],
    baseScores: { str: 14, dex: 10, con: 14, int: 10, wis: 22, cha: 16 },
    levelScores: { wis: 4 },
    skillRanks: { concentration: 20, spellcraft: 16 },
    feats: ["extra-turning", "extend-spell", "persistent-spell", "divine-metamagic"],
    divineMetamagicFeatId: "persistent-spell",
    weaponId: "mace",
    armorId: "chain-shirt",
    shieldId: "heavy-steel",
    gear: {},
    spells: [],
    xp: 136_000,
    goldCp: 10_000_000,
    shopRevision: 0,
    grimoire: {
      preparedSpells: {
        "1": ["divine-favor", "bless"],
      },
      domainPreparedSpells: {
        "3": "anyspell",
        "6": "anyspell-greater",
      },
      revision: 0,
    },
  };
  const bought = applyEconomyCommand(base, {
    action: "buy",
    itemId: "periapt-wisdom-6",
    quantity: 1,
  });
  if (!bought.ok) throw new Error(bought.error);
  const periapt = bought.build.inventoryInstances!.at(-1)!;
  const eq = equipItemByInstance(bought.build, { instanceId: periapt.instanceId, slot: "neck" });
  if (!eq.ok) throw new Error(eq.error);
  return { ...eq.build, shopRevision: 0 };
}

function makeSpecialistWizard(id: string, ownerId: string): CharacterBuild {
  return {
    id,
    ownerId,
    name: "Lyra Evocadora (Sintético)",
    raceId: "elf",
    classId: "wizard",
    level: 7,
    alignment: "NB",
    baseScores: { str: 8, dex: 14, con: 12, int: 18, wis: 10, cha: 10 },
    skillRanks: { concentration: 10, spellcraft: 10, "knowledge-arcana": 10 },
    feats: ["scribe-scroll", "extend-spell", "spell-focus"],
    spellFocusSchool: "evocation",
    wizardSpecialtySchool: "evocation",
    wizardProhibitedSchools: ["necromancy", "enchantment"],
    weaponId: "quarterstaff",
    armorId: null,
    shieldId: null,
    gear: {},
    spells: [],
    xp: 21_000,
    goldCp: 500_000, // 5.000 PO
    shopRevision: 0,
    grimoire: {
      spellbook: ["magic-missile", "fireball", "shield"],
      preparedSpells: { "1": ["magic-missile"] },
      revision: 0,
    },
  };
}

function makeSorcerer(id: string, ownerId: string): CharacterBuild {
  return {
    id,
    ownerId,
    name: "Vaelen Feiticeiro (Sintético)",
    raceId: "human",
    classId: "sorcerer",
    level: 4,
    alignment: "CB",
    baseScores: { str: 8, dex: 14, con: 12, int: 10, wis: 10, cha: 18 },
    skillRanks: { concentration: 7, spellcraft: 7 },
    feats: ["improved-initiative", "toughness"],
    weaponId: "quarterstaff",
    armorId: null,
    shieldId: null,
    gear: {},
    spells: [],
    xp: 6_000,
    goldCp: 50_000,
    shopRevision: 0,
    grimoire: {
      knownSpells: ["magic-missile", "shield", "mage-armor"],
      revision: 0,
    },
  };
}

function makeMulticlassSpontaneous(id: string, ownerId: string): CharacterBuild {
  return {
    id,
    ownerId,
    name: "Kael Multiclasse (Sintético)",
    raceId: "human",
    classId: "sorcerer",
    level: 6,
    alignment: "CN",
    classes: [
      { classId: "sorcerer", level: 3 },
      { classId: "bard", level: 3 },
    ],
    baseScores: { str: 10, dex: 14, con: 12, int: 12, wis: 10, cha: 18 },
    skillRanks: { concentration: 9, spellcraft: 9 },
    feats: ["improved-initiative", "toughness"],
    weaponId: "quarterstaff",
    armorId: null,
    shieldId: null,
    gear: {},
    spells: [],
    xp: 15_000,
    goldCp: 50_000,
    shopRevision: 0,
    grimoire: {
      knownSpells: ["magic-missile", "grease"],
      revision: 0,
    },
  };
}

function makeDruid(id: string, ownerId: string): CharacterBuild {
  return {
    id,
    ownerId,
    name: "Sylva Druida (Sintético)",
    raceId: "human",
    classId: "druid",
    level: 7,
    alignment: "NB",
    baseScores: { str: 12, dex: 12, con: 14, int: 10, wis: 18, cha: 10 },
    skillRanks: { concentration: 10 },
    feats: ["natural-spell", "toughness"],
    weaponId: "quarterstaff",
    armorId: "leather",
    shieldId: null,
    gear: {},
    spells: [],
    xp: 21_000,
    goldCp: 50_000,
    shopRevision: 0,
    grimoire: { preparedSpells: {}, revision: 0 },
  };
}

describe.skipIf(!HAS_QA_DB)(
  "P3 — MCP Grimório & Preparação de Magias E2E (Postgres descartável)",
  () => {
    const ORIGIN = "http://localhost:3000";
    const RESOURCE = `${ORIGIN}/api/mcp`;
    const CLIENT_A = `https://mcp-grim-a-${randomUUID().slice(0, 8)}.example/oauth/client.json`;
    const CLIENT_B = `https://mcp-grim-b-${randomUUID().slice(0, 8)}.example/oauth/client.json`;
    const REDIRECT_URI = "http://127.0.0.1:6274/oauth/callback";

    const USER_A_EMAIL = `grim.a.${randomUUID().slice(0, 8)}@dvinte.local`;
    const USER_B_EMAIL = `grim.b.${randomUUID().slice(0, 8)}@dvinte.local`;
    const PASS = "GrimorioMcp!2026";

    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let mcpRoutes: typeof import("@/app/api/mcp/route");
    let discovery: typeof import("@/lib/server/gm-copilot/discovery");
    let consentContextRoute: typeof import("@/app/api/mesa/conexoes-ia/consent-context/route");
    let consentRoute: typeof import("@/app/api/mesa/conexoes-ia/consent/route");
    let grantsRoute: typeof import("@/app/api/mesa/conexoes-ia/grants/route");
    let revokeRoute: typeof import("@/app/api/mesa/conexoes-ia/revoke/route");
    let heroPermRoute: typeof import("@/app/api/mesa/conexoes-ia/hero-permissions/route");
    let cestaRoute: typeof import("@/app/api/mesa/conexoes-ia/cesta/[quoteId]/route");
    let grimoireQuoteRoute: typeof import("@/app/api/mesa/conexoes-ia/grimorio/[quoteId]/route");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");

    let userAId = "";
    let userBId = "";
    let cookieA = "";
    let cookieB = "";

    let campaignId = "";
    let alaricGlobalId = "";
    let alaricHeroId = "";
    let lyraWizGlobalId = "";
    let vaelenSorcGlobalId = "";
    let kaelMultiGlobalId = "";
    let sylvaDruidGlobalId = "";
    let bramGlobalId = "";
    let bramHeroId = "";

    let economyOnlyTokenA = "";
    let grimoireReadOnlyTokenA = "";
    let fullTokenA = "";
    let refreshTokenA = "";
    let fullTokenB = "";
    const originalReadRateLimit = process.env.MCP_RATE_LIMIT_READ_PER_MIN;

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("MCP_QA_DATABASE_URL precisa apontar para Postgres loopback local.");
      }
      process.env.DATABASE_URL = TEST_DB_URL;
      // This loopback-only test suite makes dozens of rapid read calls.
      process.env.MCP_RATE_LIMIT_READ_PER_MIN = "240";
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
      consentContextRoute = await import("@/app/api/mesa/conexoes-ia/consent-context/route");
      consentRoute = await import("@/app/api/mesa/conexoes-ia/consent/route");
      grantsRoute = await import("@/app/api/mesa/conexoes-ia/grants/route");
      revokeRoute = await import("@/app/api/mesa/conexoes-ia/revoke/route");
      heroPermRoute = await import("@/app/api/mesa/conexoes-ia/hero-permissions/route");
      cestaRoute = await import("@/app/api/mesa/conexoes-ia/cesta/[quoteId]/route");
      grimoireQuoteRoute = await import("@/app/api/mesa/conexoes-ia/grimorio/[quoteId]/route");
      gmStore = await import("@/lib/server/gm-campaign/store");

      // Cria duas contas sintéticas
      const signUpA = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/sign-up/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({ name: "Conta A (GM + Alaric)", email: USER_A_EMAIL, password: PASS }),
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
          body: JSON.stringify({ name: "Conta B (Bram)", email: USER_B_EMAIL, password: PASS }),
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
          name: "DVinte MCP QA Grimório",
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
          name: clientId === CLIENT_A ? "Buddy Grimório A" : "Buddy Grimório B",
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

      // Cria campanha ativa com Conta A como GM e Conta B como jogadora
      campaignId = (
        await gmStore.createGmCampaign(userAId, {
          title: "Campanha Sintética Grimório MCP",
          description: "Campanha descartável para QA de grimório MCP.",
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

      // Personagens sintéticos (mesmo nome em global e gm_hero para Alaric!)
      alaricGlobalId = `char-alaric-global-${randomUUID().slice(0, 8)}`;
      const alaricGlobalBuild = makeHighCleric(
        alaricGlobalId,
        userAId,
        "Alaric Solis (Sintético)",
      );
      await db.insert(schema.character).values({
        id: alaricGlobalId,
        ownerId: userAId,
        name: alaricGlobalBuild.name,
        raceId: alaricGlobalBuild.raceId,
        classId: alaricGlobalBuild.classId,
        level: alaricGlobalBuild.level,
        xp: alaricGlobalBuild.xp,
        build: alaricGlobalBuild,
      });

      alaricHeroId = randomUUID();
      const alaricHeroBuild = makeHighCleric(
        alaricHeroId,
        userAId,
        "Alaric Solis (Sintético)",
      );
      await db.insert(schema.gmHero).values({
        id: alaricHeroId,
        campaignId,
        ownerId: userAId,
        name: alaricHeroBuild.name,
        classId: alaricHeroBuild.classId,
        level: alaricHeroBuild.level,
        build: alaricHeroBuild,
        vitals: {
          currentHp: 120,
          maxHpSnapshot: 120,
          conditions: [],
          spentPreparedEntryIds: ["prep:cleric:1:1:bless"],
          spellRestEpoch: 1,
          updatedAt: new Date().toISOString(),
        },
        status: "active",
        revision: 0,
      });

      lyraWizGlobalId = `char-lyra-wiz-${randomUUID().slice(0, 8)}`;
      const lyraBuild = makeSpecialistWizard(lyraWizGlobalId, userAId);
      await db.insert(schema.character).values({
        id: lyraWizGlobalId,
        ownerId: userAId,
        name: lyraBuild.name,
        raceId: lyraBuild.raceId,
        classId: lyraBuild.classId,
        level: lyraBuild.level,
        xp: lyraBuild.xp,
        build: lyraBuild,
      });

      vaelenSorcGlobalId = `char-vaelen-sorc-${randomUUID().slice(0, 8)}`;
      const vaelenBuild = makeSorcerer(vaelenSorcGlobalId, userAId);
      await db.insert(schema.character).values({
        id: vaelenSorcGlobalId,
        ownerId: userAId,
        name: vaelenBuild.name,
        raceId: vaelenBuild.raceId,
        classId: vaelenBuild.classId,
        level: vaelenBuild.level,
        xp: vaelenBuild.xp,
        build: vaelenBuild,
      });

      kaelMultiGlobalId = `char-kael-multi-${randomUUID().slice(0, 8)}`;
      const kaelBuild = makeMulticlassSpontaneous(kaelMultiGlobalId, userAId);
      await db.insert(schema.character).values({
        id: kaelMultiGlobalId,
        ownerId: userAId,
        name: kaelBuild.name,
        raceId: kaelBuild.raceId,
        classId: kaelBuild.classId,
        level: kaelBuild.level,
        xp: kaelBuild.xp,
        build: kaelBuild,
      });

      sylvaDruidGlobalId = `char-sylva-druid-${randomUUID().slice(0, 8)}`;
      const sylvaBuild = makeDruid(sylvaDruidGlobalId, userAId);
      await db.insert(schema.character).values({
        id: sylvaDruidGlobalId,
        ownerId: userAId,
        name: sylvaBuild.name,
        raceId: sylvaBuild.raceId,
        classId: sylvaBuild.classId,
        level: sylvaBuild.level,
        xp: sylvaBuild.xp,
        build: sylvaBuild,
      });

      bramGlobalId = `char-bram-global-${randomUUID().slice(0, 8)}`;
      const bramGlobalBuild = makeHighCleric(bramGlobalId, userBId, "Bram Terceiro (Sintético)");
      await db.insert(schema.character).values({
        id: bramGlobalId,
        ownerId: userBId,
        name: bramGlobalBuild.name,
        raceId: bramGlobalBuild.raceId,
        classId: bramGlobalBuild.classId,
        level: bramGlobalBuild.level,
        xp: bramGlobalBuild.xp,
        build: bramGlobalBuild,
      });

      bramHeroId = randomUUID();
      const bramHeroBuild = makeHighCleric(bramHeroId, userBId, "Bram Terceiro (Sintético)");
      await db.insert(schema.gmHero).values({
        id: bramHeroId,
        campaignId,
        ownerId: userBId,
        name: bramHeroBuild.name,
        classId: bramHeroBuild.classId,
        level: bramHeroBuild.level,
        build: bramHeroBuild,
        vitals: {
          currentHp: 110,
          maxHpSnapshot: 110,
          conditions: [],
          spentPreparedEntryIds: [],
          spellRestEpoch: 1,
          updatedAt: new Date().toISOString(),
        },
        status: "active",
        revision: 0,
      });
    }, 60_000);

    afterAll(async () => {
      if (originalReadRateLimit === undefined) delete process.env.MCP_RATE_LIMIT_READ_PER_MIN;
      else process.env.MCP_RATE_LIMIT_READ_PER_MIN = originalReadRateLimit;
      if (!db || !schema) return;
      await db.delete(schema.gmCampaign).where(eq(schema.gmCampaign.id, campaignId)).catch(() => {});
      for (const id of [
        alaricGlobalId,
        lyraWizGlobalId,
        vaelenSorcGlobalId,
        kaelMultiGlobalId,
        sylvaDruidGlobalId,
        bramGlobalId,
      ]) {
        if (id) await db.delete(schema.character).where(eq(schema.character.id, id)).catch(() => {});
      }
      for (const cid of [CLIENT_A, CLIENT_B]) {
        await db.delete(schema.oauthClient).where(eq(schema.oauthClient.clientId, cid)).catch(() => {});
      }
      for (const uid of [userAId, userBId]) {
        if (uid) await db.delete(schema.user).where(eq(schema.user.id, uid)).catch(() => {});
      }
    });

    async function completeOAuthFlow(params: {
      cookie: string;
      clientId: string;
      requestedScopes: string[];
      acceptedScopes: string[];
      campaignIds?: string[];
      globalCharacterIds?: string[];
      campaignHeroTargets?: Array<{ campaignId: string; heroId: string }>;
    }): Promise<{ accessToken: string; refreshToken?: string }> {
      const verifier = randomBytes(32).toString("base64url");
      const challenge = pkceChallenge(verifier);
      const state = randomBytes(16).toString("base64url");

      const authUrl = new URL(`${ORIGIN}/api/auth/oauth2/authorize`);
      authUrl.searchParams.set("response_type", "code");
      authUrl.searchParams.set("client_id", params.clientId);
      authUrl.searchParams.set("redirect_uri", REDIRECT_URI);
      authUrl.searchParams.set("scope", params.requestedScopes.join(" "));
      authUrl.searchParams.set("resource", RESOURCE);
      authUrl.searchParams.set("code_challenge", challenge);
      authUrl.searchParams.set("code_challenge_method", "S256");
      authUrl.searchParams.set("state", state);
      authUrl.searchParams.set("prompt", "consent");

      const authRes = await authRoutes.GET(
        new Request(authUrl.toString(), {
          method: "GET",
          headers: { cookie: params.cookie },
        }),
      );
      expect(authRes.status).toBe(302);
      const consentLoc = authRes.headers.get("location") ?? "";
      expect(consentLoc).toContain("/mesa/conexoes-ia/consentir");
      const signedQuery = extractSignedQueryFromUrl(consentLoc);

      const grantRes = await consentRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/consent`, {
          method: "POST",
          headers: {
            host: "localhost:3000",
            "content-type": "application/json",
            cookie: params.cookie,
            origin: ORIGIN,
            "sec-fetch-site": "same-origin",
          },
          body: JSON.stringify({
            oauthQuery: signedQuery,
            campaignIds: params.campaignIds ?? [],
            globalCharacterIds: params.globalCharacterIds ?? [],
            campaignHeroTargets: params.campaignHeroTargets ?? [],
            scopes: params.acceptedScopes,
            ttlDays: 30,
          }),
        }),
      );
      const grantBody = (await grantRes.json()) as {
        ok?: boolean;
        acceptedScopeString?: string;
        error?: string;
      };
      expect(grantRes.status, JSON.stringify(grantBody)).toBe(200);

      const oauthConsentRes = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/oauth2/consent`, {
          method: "POST",
          headers: {
            host: "localhost:3000",
            "content-type": "application/json",
            cookie: params.cookie,
            origin: ORIGIN,
            "sec-fetch-site": "same-origin",
          },
          body: JSON.stringify({
            accept: true,
            scope: grantBody.acceptedScopeString,
            oauth_query: signedQuery,
          }),
        }),
      );
      const oauthConsentBody = (await oauthConsentRes.json()) as { url?: string };
      expect(oauthConsentRes.status, JSON.stringify(oauthConsentBody)).toBe(200);
      const code = new URL(oauthConsentBody.url!).searchParams.get("code")!;
      expect(code).toBeTruthy();

      const tokenRes = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/oauth2/token`, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            client_id: params.clientId,
            code,
            redirect_uri: REDIRECT_URI,
            code_verifier: verifier,
            resource: RESOURCE,
          }).toString(),
        }),
      );
      const tokenBody = (await tokenRes.json()) as {
        access_token?: string;
        refresh_token?: string;
      };
      expect(tokenRes.status, JSON.stringify(tokenBody)).toBe(200);
      return {
        accessToken: tokenBody.access_token!,
        refreshToken: tokenBody.refresh_token,
      };
    }

    async function callMcp(
      token: string,
      method: string,
      params?: Record<string, unknown>,
    ): Promise<{ status: number; body: Record<string, unknown>; headers: Headers }> {
      const res = await mcpRoutes.POST(
        new Request(RESOURCE, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: randomUUID(),
            method,
            ...(params ? { params } : {}),
          }),
        }),
      );
      const text = await res.text();
      let parsed: Record<string, unknown> = {};
      if (text.trim().startsWith("{")) {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } else {
        const dataLine = text
          .split("\n")
          .find((l) => l.startsWith("data:"))
          ?.slice(5)
          .trim();
        if (dataLine) parsed = JSON.parse(dataLine) as Record<string, unknown>;
      }
      return { status: res.status, body: parsed, headers: res.headers };
    }

    function extractToolResult(rpcBody: Record<string, unknown>): {
      isError: boolean;
      data: Record<string, unknown>;
      text: string;
    } {
      const result = rpcBody.result as {
        isError?: boolean;
        structuredContent?: Record<string, unknown>;
        content?: Array<{ text?: string }>;
      };
      return {
        isError: Boolean(result?.isError),
        data: result?.structuredContent ?? {},
        text: result?.content?.[0]?.text ?? "",
      };
    }

    it("AUDIT 1 — comando web legado rejeita inscribe e não muta ficha global nem snapshot de Arena legacy ativa", async () => {
      const { executeCharacterGrimoireCommand, GrimoireCommandSchema } = await import(
        "@/lib/server/grimoire"
      );
      expect(
        GrimoireCommandSchema.safeParse({
          action: "inscribe",
          spellId: "haste",
          sourceInstanceId: "inst-any",
        }).success,
      ).toBe(false);

      const [row] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, lyraWizGlobalId));
      const originalBuild = structuredClone(row!.build);
      const bought = applyEconomyCommand(row!.build, {
        action: "scroll-buy",
        spellId: "haste",
        tradition: "arcane",
      });
      expect(bought.ok).toBe(true);
      if (!bought.ok) return;
      const source = bought.build.inventoryInstances!.at(-1)!;
      await db
        .update(schema.character)
        .set({ build: bought.build })
        .where(eq(schema.character.id, lyraWizGlobalId));

      const id = `audit-live-${randomUUID()}`;
      await db.insert(schema.arena).values({
        id,
        mode: "hotseat",
        progressionPolicy: "legacy-persistent",
        stage: 1,
        seed: 42,
        title: "Audit synthetic active legacy arena",
        combat: { status: "active" } as unknown as typeof schema.arena.$inferInsert.combat,
        actionLog: [],
        status: "active",
      });
      await db.insert(schema.arenaParticipant).values({
        arenaId: id,
        userId: userAId,
        characterId: lyraWizGlobalId,
        instanceId: `audit-${randomUUID()}`,
        sourceKind: "account-character",
        sourceCharacterId: lyraWizGlobalId,
        buildSnapshot: bought.build,
      });

      try {
        const res = await executeCharacterGrimoireCommand(
          userAId,
          lyraWizGlobalId,
          {
            action: "inscribe",
            spellId: "haste",
            sourceInstanceId: source.instanceId,
          } as unknown as Parameters<typeof executeCharacterGrimoireCommand>[2],
        );
        const [after] = await db
          .select()
          .from(schema.character)
          .where(eq(schema.character.id, lyraWizGlobalId));
        const [active] = await db
          .select()
          .from(schema.arenaParticipant)
          .where(eq(schema.arenaParticipant.arenaId, id));
        expect(res.ok).toBe(false);
        expect(after!.build).toEqual(bought.build);
        expect(active!.buildSnapshot).toEqual(bought.build);
      } finally {
        await db.delete(schema.arena).where(eq(schema.arena.id, id));
        await db
          .update(schema.character)
          .set({ build: originalBuild })
          .where(eq(schema.character.id, lyraWizGlobalId));
      }
    });

    it("1. Discovery, tools/list, isolamento estrito de tokens antigos de economia e refresh token", async () => {
      const prRes = await discovery.handleProtectedResourceMetadata(
        new Request(`${ORIGIN}/.well-known/oauth-protected-resource/api/mcp`),
      );
      expect(prRes.status).toBe(200);
      const prMeta = (await prRes.json()) as { scopes_supported: string[] };
      for (const s of MCP_GRIMOIRE_SCOPES) {
        expect(prMeta.scopes_supported).toContain(s);
      }

      // 1A. Token legado de ECONOMIA (sem nenhum escopo de grimório!)
      const econFlow = await completeOAuthFlow({
        cookie: cookieA,
        clientId: CLIENT_A,
        requestedScopes: [
          "openid",
          "offline_access",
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
        globalCharacterIds: [alaricGlobalId, lyraWizGlobalId],
        campaignHeroTargets: [{ campaignId, heroId: alaricHeroId }],
      });
      economyOnlyTokenA = econFlow.accessToken;

      const listRes = await callMcp(economyOnlyTokenA, "tools/list");
      expect(listRes.status).toBe(200);
      const toolNames = (
        (listRes.body.result as { tools: Array<{ name: string }> }).tools ?? []
      ).map((t) => t.name);
      expect(toolNames).toContain("get_character_grimoire");
      expect(toolNames).toContain("list_character_spell_options");
      expect(toolNames).toContain("preview_character_grimoire_changes");
      expect(toolNames).toContain("execute_character_grimoire_changes");

      // Token de economia NÃO acessa grimório (403 insufficient_scope!)
      const deniedRead = await callMcp(economyOnlyTokenA, "tools/call", {
        name: "get_character_grimoire",
        arguments: { contextType: "global", characterId: alaricGlobalId },
      });
      expect(deniedRead.status).toBe(403);
      expect(deniedRead.headers.get("www-authenticate")).toContain("insufficient_scope");

      // 1B. Token read-only de grimório: lê e gera prévia informativa, NÃO gera cotação nem executa!
      const roFlow = await completeOAuthFlow({
        cookie: cookieA,
        clientId: CLIENT_A,
        requestedScopes: [
          "openid",
          "offline_access",
          "character:read",
          "character:grimoire:read",
          "campaign:grimoire:read",
        ],
        acceptedScopes: [
          "character:read",
          "character:grimoire:read",
          "campaign:grimoire:read",
        ],
        globalCharacterIds: [alaricGlobalId],
        campaignHeroTargets: [{ campaignId, heroId: alaricHeroId }],
      });
      grimoireReadOnlyTokenA = roFlow.accessToken;

      const roGet = await callMcp(grimoireReadOnlyTokenA, "tools/call", {
        name: "get_character_grimoire",
        arguments: { contextType: "global", characterId: alaricGlobalId },
      });
      expect(roGet.status).toBe(200);
      const roGetRes = extractToolResult(roGet.body);
      expect(roGetRes.isError).toBe(false);
      expect(roGetRes.data.canWriteGrimoire).toBe(false);

      const roPrev = await callMcp(grimoireReadOnlyTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "global",
          characterId: alaricGlobalId,
          expectedRevision: 0,
          operations: [
            { action: "prepare", spellId: "shield-of-faith", slotCircle: 1, slotKind: "normal", quantity: 1 },
          ],
        },
      });
      expect(roPrev.status).toBe(200);
      const roPrevRes = extractToolResult(roPrev.body);
      expect(roPrevRes.data.valid).toBe(true);
      expect(roPrevRes.data.quoteId).toBeNull();
      expect(roPrevRes.data.canExecuteAfterApproval).toBe(false);
      expect(roPrevRes.data.requiredWriteScope).toBe("character:grimoire:write");

      // Tentar executar com token read-only falha 403 insufficient_scope
      const roExec = await callMcp(grimoireReadOnlyTokenA, "tools/call", {
        name: "execute_character_grimoire_changes",
        arguments: {
          quoteId: randomUUID(),
          previewHash: "a".repeat(64),
          idempotencyKey: "ro-attempt-001",
          contextType: "global",
          characterId: alaricGlobalId,
          expectedRevision: 0,
        },
      });
      expect(roExec.status).toBe(403);

      // 1C. Consentimento completo (economia + grimório) para Conta A e Conta B
      const fullA = await completeOAuthFlow({
        cookie: cookieA,
        clientId: CLIENT_A,
        requestedScopes: [
          "openid",
          "offline_access",
          "character:read",
          "character:shop:write",
          "character:grimoire:read",
          "character:grimoire:write",
          "campaign:shop:read",
          "campaign:shop:write",
          "campaign:grimoire:read",
          "campaign:grimoire:write",
        ],
        acceptedScopes: [
          "character:read",
          "character:shop:write",
          "character:grimoire:read",
          "character:grimoire:write",
          "campaign:shop:read",
          "campaign:shop:write",
          "campaign:grimoire:read",
          "campaign:grimoire:write",
        ],
        globalCharacterIds: [
          alaricGlobalId,
          lyraWizGlobalId,
          vaelenSorcGlobalId,
          kaelMultiGlobalId,
          sylvaDruidGlobalId,
        ],
        campaignHeroTargets: [{ campaignId, heroId: alaricHeroId }],
      });
      fullTokenA = fullA.accessToken;
      refreshTokenA = fullA.refreshToken!;
      expect(refreshTokenA).toBeTruthy();

      // Renovação de token preserva escopos de grimório
      const refreshedRes = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/oauth2/token`, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "refresh_token",
            client_id: CLIENT_A,
            refresh_token: refreshTokenA,
            resource: RESOURCE,
          }).toString(),
        }),
      );
      const refreshedBody = (await refreshedRes.json()) as { access_token?: string };
      expect(refreshedRes.status, JSON.stringify(refreshedBody)).toBe(200);
      fullTokenA = refreshedBody.access_token!;

      const fullB = await completeOAuthFlow({
        cookie: cookieB,
        clientId: CLIENT_B,
        requestedScopes: [
          "openid",
          "offline_access",
          "character:grimoire:read",
          "character:grimoire:write",
          "campaign:grimoire:read",
          "campaign:grimoire:write",
        ],
        acceptedScopes: [
          "character:grimoire:read",
          "character:grimoire:write",
          "campaign:grimoire:read",
          "campaign:grimoire:write",
        ],
        globalCharacterIds: [bramGlobalId],
        campaignHeroTargets: [{ campaignId, heroId: bramHeroId }],
      });
      fullTokenB = fullB.accessToken;
    }, 30_000);

    it("2. Isolamento entre contas, IDOR/BOLA, separação permissão loja vs grimório ao GM e revogação", async () => {
      // Conta A (GM) NÃO pode ler global de Conta B (nem vaza existência)
      const idorGlobal = await callMcp(fullTokenA, "tools/call", {
        name: "get_character_grimoire",
        arguments: { contextType: "global", characterId: bramGlobalId },
      });
      const idorGlobalRes = extractToolResult(idorGlobal.body);
      expect(idorGlobalRes.isError).toBe(true);
      expect(idorGlobalRes.data.errorCode).toBe("GRANT_NOT_FOUND");

      // Conta B dá apenas permissão de LOJA ao GM — NÃO libera grimório!
      const shopPermRes = await heroPermRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/hero-permissions`, {
          method: "POST",
          headers: { host: "localhost:3000", "content-type": "application/json", cookie: cookieB, origin: ORIGIN, "sec-fetch-site": "same-origin" },
          body: JSON.stringify({
            action: "grant",
            domain: "shop",
            campaignId,
            heroId: bramHeroId,
            allowRead: true,
            allowWrite: true,
          }),
        }),
      );
      expect(shopPermRes.status).toBe(200);
      const shopPermBody = (await shopPermRes.json()) as { id: string };

      // Conta A tenta criar grant de grimório no herói de Conta B usando só permissão de loja -> 403!
      const badGrant = await grantsRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/grants`, {
          method: "POST",
          headers: { host: "localhost:3000", "content-type": "application/json", cookie: cookieA, origin: ORIGIN, "sec-fetch-site": "same-origin" },
          body: JSON.stringify({
            mode: "campaign_hero",
            clientId: CLIENT_A,
            targets: [{ campaignId, heroId: bramHeroId }],
            scopes: ["campaign:grimoire:read", "campaign:grimoire:write"],
          }),
        }),
      );
      expect(badGrant.status).toBe(403);

      // Agora Conta B concede explicitamente permissão de GRIMÓRIO ao Mestre
      const grimPermRes = await heroPermRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/hero-permissions`, {
          method: "POST",
          headers: { host: "localhost:3000", "content-type": "application/json", cookie: cookieB, origin: ORIGIN, "sec-fetch-site": "same-origin" },
          body: JSON.stringify({
            action: "grant",
            domain: "grimoire",
            campaignId,
            heroId: bramHeroId,
            allowRead: true,
            allowWrite: true,
          }),
        }),
      );
      const grimPermBody = (await grimPermRes.json()) as { id: string };
      expect(grimPermRes.status).toBe(200);

      // Conta A autoriza grant de grimório para o herói de Conta B e gera uma proposta
      const okGrant = await grantsRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/grants`, {
          method: "POST",
          headers: { host: "localhost:3000", "content-type": "application/json", cookie: cookieA, origin: ORIGIN, "sec-fetch-site": "same-origin" },
          body: JSON.stringify({
            mode: "campaign_hero",
            clientId: CLIENT_A,
            targets: [{ campaignId, heroId: bramHeroId }],
            scopes: ["campaign:grimoire:read", "campaign:grimoire:write"],
          }),
        }),
      );
      expect(okGrant.status).toBe(200);

      // AUDIT 2: list_my_characters com grant SOMENTE de grimório para herói de terceiro OMITE dados econômicos
      // (goldCp/goldGp/goldFormatted/shopRevision/shopPolicy/ownerMaxCartGp) e get_character_inventory continua bloqueado!
      const listOnlyGrimoire = await callMcp(fullTokenA, "tools/call", {
        name: "list_my_characters",
        arguments: { contextType: "gm_hero" },
      });
      const listGrimRes = extractToolResult(listOnlyGrimoire.body);
      expect(listGrimRes.isError, listGrimRes.text).toBe(false);
      const heroList = listGrimRes.data.campaignHeroes as Array<Record<string, unknown>>;
      const bramListed = heroList.find((h) => h.characterId === bramHeroId)!;
      expect(bramListed).toBeTruthy();
      expect(bramListed.grantedScopes).toEqual(expect.arrayContaining(["campaign:grimoire:read"]));
      expect(bramListed.grantedScopes).not.toContain("campaign:shop:read");
      expect(bramListed.goldCp).toBeUndefined();
      expect(bramListed.goldGp).toBeUndefined();
      expect(bramListed.goldFormatted).toBeUndefined();
      expect(bramListed.shopRevision).toBeUndefined();
      expect(bramListed.shopPolicy).toBeUndefined();
      expect(bramListed.ownerMaxCartGp).toBeUndefined();
      expect(bramListed.canWrite).toBe(false);
      expect(bramListed.canReadGrimoire).toBe(true);

      // get_character_inventory continua estritamente negado sem campaign:shop:read/permissão de loja!
      const invBlockedOnBram = await callMcp(fullTokenA, "tools/call", {
        name: "get_character_inventory",
        arguments: { contextType: "gm_hero", campaignId, characterId: bramHeroId },
      });
      expect(extractToolResult(invBlockedOnBram.body).isError).toBe(true);

      // Conta B revoga permissão de LOJA (mantendo SOMENTE permissão de grimório ao GM) e verificamos consent-context:
      // GM com permissão APENAS de grimório em Bram NÃO recebe goldCp nem canGrantShopRead!
      const revokeShopPerm = await heroPermRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/hero-permissions`, {
          method: "POST",
          headers: { host: "localhost:3000", "content-type": "application/json", cookie: cookieB, origin: ORIGIN, "sec-fetch-site": "same-origin" },
          body: JSON.stringify({
            action: "revoke",
            domain: "shop",
            permissionId: shopPermBody.id,
          }),
        }),
      );
      expect(revokeShopPerm.status).toBe(200);

      // consent-context para GM com permissão APENAS de grimório em Bram NÃO expõe goldCp de terceiro!
      const authzCtxUrl = new URL(`${ORIGIN}/api/auth/oauth2/authorize`);
      authzCtxUrl.searchParams.set("response_type", "code");
      authzCtxUrl.searchParams.set("client_id", CLIENT_A);
      authzCtxUrl.searchParams.set("redirect_uri", REDIRECT_URI);
      authzCtxUrl.searchParams.set("scope", "openid campaign:grimoire:read");
      authzCtxUrl.searchParams.set("state", "audit-ctx-state");
      authzCtxUrl.searchParams.set("code_challenge", pkceChallenge(randomBytes(32).toString("base64url")));
      authzCtxUrl.searchParams.set("code_challenge_method", "S256");
      authzCtxUrl.searchParams.set("resource", RESOURCE);
      authzCtxUrl.searchParams.set("prompt", "consent");
      const authzCtxRes = await authRoutes.GET(
        new Request(authzCtxUrl.toString(), { method: "GET", headers: { cookie: cookieA } }),
      );
      const ctxSignedQuery = extractSignedQueryFromUrl(authzCtxRes.headers.get("location") ?? "");
      const ctxRes = await consentContextRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/consent-context`, {
          method: "POST",
          headers: {
            host: "localhost:3000",
            "content-type": "application/json",
            cookie: cookieA,
            origin: ORIGIN,
            "sec-fetch-site": "same-origin",
          },
          body: JSON.stringify({ oauthQuery: ctxSignedQuery }),
        }),
      );
      expect(ctxRes.status).toBe(200);
      const ctxJson = (await ctxRes.json()) as {
        campaignHeroes?: Array<{ heroId: string; goldCp: number | null; canGrantShopRead?: boolean }>;
      };
      const bramInCtx = ctxJson.campaignHeroes?.find((h) => h.heroId === bramHeroId);
      expect(bramInCtx).toBeTruthy();
      expect(bramInCtx?.goldCp).toBeNull();
      expect(bramInCtx?.canGrantShopRead).toBe(false);

      // AUDIT 2B: token global SOMENTE com character:grimoire:read (sem character:read) também omite dados econômicos
      // em list_my_characters e tem get_character_inventory negado!
      const globalGrimOnlyTok = (
        await completeOAuthFlow({
          cookie: cookieB,
          clientId: CLIENT_B,
          requestedScopes: ["character:grimoire:read"],
          acceptedScopes: ["character:grimoire:read"],
          globalCharacterIds: [bramGlobalId],
        })
      ).accessToken;
      const listGlobalGrimOnly = await callMcp(globalGrimOnlyTok, "tools/call", {
        name: "list_my_characters",
        arguments: { contextType: "global" },
      });
      const listGlobalGrimRes = extractToolResult(listGlobalGrimOnly.body);
      expect(listGlobalGrimRes.isError, listGlobalGrimRes.text).toBe(false);
      const bramGlobalListed = (
        listGlobalGrimRes.data.globalCharacters as Array<Record<string, unknown>>
      ).find((c) => c.characterId === bramGlobalId)!;
      expect(bramGlobalListed).toBeTruthy();
      expect(bramGlobalListed.goldCp).toBeUndefined();
      expect(bramGlobalListed.goldGp).toBeUndefined();
      expect(bramGlobalListed.goldFormatted).toBeUndefined();
      expect(bramGlobalListed.shopRevision).toBeUndefined();
      expect(bramGlobalListed.canWrite).toBe(false);
      expect(bramGlobalListed.canReadGrimoire).toBe(true);

      const invBlockedGlobalGrim = await callMcp(globalGrimOnlyTok, "tools/call", {
        name: "get_character_inventory",
        arguments: { contextType: "global", characterId: bramGlobalId },
      });
      expect(extractToolResult(invBlockedGlobalGrim.body).isError).toBe(true);

      // Restaura token completo B no CLIENT_B após teste de narrowing global grimoire-only
      fullTokenB = (
        await completeOAuthFlow({
          cookie: cookieB,
          clientId: CLIENT_B,
          requestedScopes: [
            "character:read",
            "character:shop:write",
            "character:grimoire:read",
            "character:grimoire:write",
            "campaign:shop:read",
            "campaign:grimoire:read",
            "campaign:grimoire:write",
          ],
          acceptedScopes: [
            "character:read",
            "character:shop:write",
            "character:grimoire:read",
            "character:grimoire:write",
            "campaign:shop:read",
            "campaign:grimoire:read",
            "campaign:grimoire:write",
          ],
          globalCharacterIds: [bramGlobalId],
          campaignHeroTargets: [{ campaignId, heroId: bramHeroId }],
        })
      ).accessToken;

      const gmPrev = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "gm_hero",
          campaignId,
          heroId: bramHeroId,
          expectedRevision: 0,
          operations: [
            { action: "prepare", spellId: "shield-of-faith", slotCircle: 1, slotKind: "normal", quantity: 1 },
          ],
        },
      });
      const gmPrevRes = extractToolResult(gmPrev.body);
      expect(gmPrevRes.isError).toBe(false);
      const gmQuoteId = String(gmPrevRes.data.quoteId);
      expect(gmQuoteId).toBeTruthy();

      // Conta B tenta acessar a cotação criada por Conta A -> 404 (isolada por principal)
      const crossQuoteGet = await grimoireQuoteRoute.GET(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/grimorio/${gmQuoteId}`, {
          headers: { cookie: cookieB },
        }),
        { params: Promise.resolve({ quoteId: gmQuoteId }) },
      );
      expect(crossQuoteGet.status).toBe(404);

      // Conta B revoga a permissão de grimório -> bloqueia imediatamente Conta A e rejeita cotação aberta!
      const revokePerm = await heroPermRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/hero-permissions`, {
          method: "POST",
          headers: { host: "localhost:3000", "content-type": "application/json", cookie: cookieB, origin: ORIGIN, "sec-fetch-site": "same-origin" },
          body: JSON.stringify({
            action: "revoke",
            domain: "grimoire",
            permissionId: grimPermBody.id,
          }),
        }),
      );
      expect(revokePerm.status).toBe(200);

      const afterRevokeRead = await callMcp(fullTokenA, "tools/call", {
        name: "get_character_grimoire",
        arguments: { contextType: "gm_hero", campaignId, heroId: bramHeroId },
      });
      expect(extractToolResult(afterRevokeRead.body).data.errorCode).toBe("GRANT_NOT_FOUND");

      // E a cotação aberta do GM foi rejeitada automaticamente
      const [qRow] = await db
        .select({ status: schema.mcpGrimoireQuote.status })
        .from(schema.mcpGrimoireQuote)
        .where(eq(schema.mcpGrimoireQuote.id, gmQuoteId));
      expect(qRow?.status).toBe("rejected");
    }, 30_000);

    it("3. Fixtures Clérigo 5 domínios (8 slots 3º + metamagia + Anyspell 3/6 global vs gm_hero), Druida, Feiticeiro, Multiclasse ambígua e slots gastos", async () => {
      // 3A. Clérigo global Alaric: prepara 8 slots normais de 3º + Persistente (+6 -> 7º) + Estendida domínio (+1 -> 4º domínio)
      const prevCleric = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "global",
          characterId: alaricGlobalId,
          expectedRevision: 0,
          operations: [
            { action: "prepare", spellId: "dispel-magic", slotCircle: 3, slotKind: "normal", quantity: 8 },
            {
              action: "prepare",
              spellId: "divine-favor",
              slotCircle: 7,
              slotKind: "normal",
              quantity: 1,
              metamagicFeatId: "persistent-spell",
            },
            {
              action: "prepare",
              spellId: "magic-vestment",
              slotCircle: 4,
              slotKind: "domain",
              quantity: 1,
              metamagicFeatId: "extend-spell",
            },
          ],
        },
      });
      const prevClericRes = extractToolResult(prevCleric.body);
      expect(prevClericRes.isError, prevClericRes.text).toBe(false);
      const quoteId = String(prevClericRes.data.quoteId);
      const previewHash = String(prevClericRes.data.previewHash);

      // Executar ANTES da aprovação humana falha fechado (APPROVAL_REQUIRED)
      const unapprovedExec = await callMcp(fullTokenA, "tools/call", {
        name: "execute_character_grimoire_changes",
        arguments: {
          quoteId,
          previewHash,
          idempotencyKey: "cleric-unapproved-1",
          contextType: "global",
          characterId: alaricGlobalId,
          expectedRevision: 0,
        },
      });
      expect(extractToolResult(unapprovedExec.body).data.errorCode).toBe("APPROVAL_REQUIRED");

      // Aprovação humana via rota web autenticada
      const approveRes = await grimoireQuoteRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/grimorio/${quoteId}`, {
          method: "POST",
          headers: { host: "localhost:3000", "content-type": "application/json", cookie: cookieA, origin: ORIGIN, "sec-fetch-site": "same-origin" },
          body: JSON.stringify({ action: "approve" }),
        }),
        { params: Promise.resolve({ quoteId }) },
      );
      expect(approveRes.status).toBe(200);

      // Adulterar previewHash, contextType, expectedRevision ou enviar confirmed: true arbitrário falha fechado
      const badHashExec = await callMcp(fullTokenA, "tools/call", {
        name: "execute_character_grimoire_changes",
        arguments: {
          quoteId,
          previewHash: "f".repeat(64),
          idempotencyKey: "cleric-bad-hash-1",
          contextType: "global",
          characterId: alaricGlobalId,
          expectedRevision: 0,
        },
      });
      expect(extractToolResult(badHashExec.body).data.errorCode).toBe("PREVIEW_HASH_MISMATCH");

      const badContextExec = await callMcp(fullTokenA, "tools/call", {
        name: "execute_character_grimoire_changes",
        arguments: {
          quoteId,
          previewHash,
          idempotencyKey: "cleric-bad-ctx-1",
          contextType: "gm_hero",
          campaignId,
          heroId: alaricHeroId,
          expectedRevision: 0,
        },
      });
      expect(extractToolResult(badContextExec.body).isError).toBe(true);
      expect(extractToolResult(badContextExec.body).data.errorCode).toBe("GRANT_NOT_FOUND");

      const badRevExec = await callMcp(fullTokenA, "tools/call", {
        name: "execute_character_grimoire_changes",
        arguments: {
          quoteId,
          previewHash,
          idempotencyKey: "cleric-bad-rev-1",
          contextType: "global",
          characterId: alaricGlobalId,
          expectedRevision: 99,
        },
      });
      expect(extractToolResult(badRevExec.body).isError).toBe(true);
      expect(extractToolResult(badRevExec.body).data.errorCode).toBe("REVISION_CONFLICT");

      const fakeConfirmExec = await callMcp(fullTokenA, "tools/call", {
        name: "execute_character_grimoire_changes",
        arguments: {
          quoteId,
          previewHash,
          idempotencyKey: "cleric-fake-confirm-1",
          contextType: "global",
          characterId: alaricGlobalId,
          expectedRevision: 0,
          confirmed: true,
        },
      });
      expect(extractToolResult(fakeConfirmExec.body).isError).toBe(true);

      // Concorrência real: duas chamadas paralelas com a mesma idempotencyKey -> 1 execução + 1 replay, rev sobe apenas 1×
      const [exec1, exec2] = await Promise.all([
        callMcp(fullTokenA, "tools/call", {
          name: "execute_character_grimoire_changes",
          arguments: {
            quoteId,
            previewHash,
            idempotencyKey: "cleric-concurrent-key-1",
            contextType: "global",
            characterId: alaricGlobalId,
            expectedRevision: 0,
          },
        }),
        callMcp(fullTokenA, "tools/call", {
          name: "execute_character_grimoire_changes",
          arguments: {
            quoteId,
            previewHash,
            idempotencyKey: "cleric-concurrent-key-1",
            contextType: "global",
            characterId: alaricGlobalId,
            expectedRevision: 0,
          },
        }),
      ]);
      const r1 = extractToolResult(exec1.body);
      const r2 = extractToolResult(exec2.body);
      expect(r1.isError, r1.text).toBe(false);
      expect(r2.isError, r2.text).toBe(false);
      expect(r1.data.newRevision).toBe(1);
      expect(r2.data.newRevision).toBe(1);
      expect([r1.data.idempotentReplay, r2.data.idempotentReplay].sort()).toEqual([false, true]);

      // Mesma idempotencyKey com payload diferente -> 409 IDEMPOTENCY_CONFLICT
      const idempConflict = await callMcp(fullTokenA, "tools/call", {
        name: "execute_character_grimoire_changes",
        arguments: {
          quoteId: randomUUID(),
          previewHash,
          idempotencyKey: "cleric-concurrent-key-1",
          contextType: "global",
          characterId: alaricGlobalId,
          expectedRevision: 0,
        },
      });
      expect(extractToolResult(idempConflict.body).data.errorCode).toBe("IDEMPOTENCY_CONFLICT");

      // Verifica isolamento: gm_hero Alaric (MESMO NOME!) permanece intocado na revisão 0!
      const [heroRowAfterGlobal] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, alaricHeroId));
      expect(heroRowAfterGlobal?.revision).toBe(0);
      expect(heroRowAfterGlobal?.build.grimoire?.preparedSpells?.["3"]).toBeUndefined();

      // 3B. gm_hero Alaric com slot gasto ("prep:cleric:1:1:bless"):
      // Tentar remover slot 0 (deslocaria o gasto!), remover slot 1 (gasto!) ou substituir slot 1 (gasto!) falha;
      // adicionar no final do 1º círculo funciona e mantém vitals gastos intactos!
      const spentReorderBlock = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "gm_hero",
          campaignId,
          heroId: alaricHeroId,
          expectedRevision: 0,
          operations: [
            {
              action: "unprepare",
              spellId: "divine-favor",
              slotCircle: 1,
              slotKind: "normal",
              storageKey: "1",
              occurrenceIndex: 0,
            },
          ],
        },
      });
      expect(extractToolResult(spentReorderBlock.body).isError).toBe(true);
      expect(
        (extractToolResult(spentReorderBlock.body).data.errors as Array<{ code: string }>)[0]?.code,
      ).toBe("SPENT_SLOT_MUTATION_BLOCKED");

      const spentBlock = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "gm_hero",
          campaignId,
          heroId: alaricHeroId,
          expectedRevision: 0,
          operations: [
            {
              action: "unprepare",
              spellId: "bless",
              slotCircle: 1,
              slotKind: "normal",
              storageKey: "1",
              occurrenceIndex: 1,
            },
          ],
        },
      });
      expect(extractToolResult(spentBlock.body).isError).toBe(true);
      expect(
        (extractToolResult(spentBlock.body).data.errors as Array<{ code: string }>)[0]?.code,
      ).toBe("SPENT_SLOT_MUTATION_BLOCKED");

      const spentReplaceBlock = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "gm_hero",
          campaignId,
          heroId: alaricHeroId,
          expectedRevision: 0,
          operations: [
            {
              action: "replace",
              removeSpellId: "bless",
              addSpellId: "shield-of-faith",
              slotCircle: 1,
              slotKind: "normal",
              storageKey: "1",
              occurrenceIndex: 1,
            },
          ],
        },
      });
      expect(extractToolResult(spentReplaceBlock.body).isError).toBe(true);
      expect(
        (extractToolResult(spentReplaceBlock.body).data.errors as Array<{ code: string }>)[0]?.code,
      ).toBe("SPENT_SLOT_MUTATION_BLOCKED");

      // AUDIT 5: domínio em círculo não correspondente sem metamagia (searing-light 3º no 4º domínio) é rejeitado via MCP
      const badDomCircleCall = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "global",
          characterId: alaricGlobalId,
          expectedRevision: 1,
          operations: [
            {
              action: "prepare",
              spellId: "searing-light",
              slotCircle: 4,
              listId: "cleric",
              slotKind: "domain",
              quantity: 1,
            },
          ],
        },
      });
      const badDomCircleRes = extractToolResult(badDomCircleCall.body);
      expect(badDomCircleRes.data.valid).toBe(false);
      expect(badDomCircleRes.data.quoteId).toBeNull();

      // Verificar catálogo: magia reference/manual NUNCA é promovida a automated
      const refOptCall = await callMcp(fullTokenA, "tools/call", {
        name: "list_character_spell_options",
        arguments: {
          contextType: "global",
          characterId: alaricGlobalId,
          circle: 3,
          support: ["reference"],
          pageSize: 5,
        },
      });
      const refOptRes = extractToolResult(refOptCall.body);
      expect(refOptRes.isError, refOptRes.text).toBe(false);
      const refItems = (refOptRes.data.items as Array<{ spellId: string; support: string }>) ?? [];
      expect(refItems.length).toBeGreaterThan(0);
      expect(refItems.every((i) => i.support === "reference")).toBe(true);

      // Anyspell em gm_hero (com pergaminho no inventário) retorna orientação para fluxo dedicado de 15 min (quoteId = null!)
      const [heroNow] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, alaricHeroId));
      const heroWithScroll = applyEconomyCommand(heroNow!.build, {
        action: "scroll-buy",
        spellId: "shield",
        tradition: "arcane",
      });
      if (!heroWithScroll.ok) throw new Error(heroWithScroll.error);
      const heroScrollId = heroWithScroll.build.inventoryInstances!.at(-1)!.instanceId;
      await db
        .update(schema.gmHero)
        .set({ build: heroWithScroll.build })
        .where(eq(schema.gmHero.id, alaricHeroId));

      const heroAnyspellPrev = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "gm_hero",
          campaignId,
          heroId: alaricHeroId,
          expectedRevision: 0,
          operations: [
            {
              action: "prepare-anyspell",
              domainSlotCircle: 3,
              spellId: "shield",
              sourceKind: "scroll",
              sourceInstanceId: heroScrollId,
            },
          ],
        },
      });
      const heroAnyspellRes = extractToolResult(heroAnyspellPrev.body);
      expect(heroAnyspellRes.data.valid).toBe(true);
      expect(heroAnyspellRes.data.executableViaMcp).toBe(false);
      expect(heroAnyspellRes.data.quoteId).toBeNull();
      expect(heroAnyspellRes.data.approvalStatus).toBe("manual_or_dedicated_flow_required");

      // 3C. Druida, Feiticeiro e Multiclasse Espontânea ambígua
      const druidPrev = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "global",
          characterId: sylvaDruidGlobalId,
          expectedRevision: 0,
          operations: [
            { action: "prepare", spellId: "barkskin", slotCircle: 2, slotKind: "normal", quantity: 1 },
          ],
        },
      });
      const druidRes = extractToolResult(druidPrev.body);
      expect(druidRes.data.valid).toBe(true);
      const druidApprove = await grimoireQuoteRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/grimorio/${druidRes.data.quoteId}`, {
          method: "POST",
          headers: { host: "localhost:3000", "content-type": "application/json", cookie: cookieA, origin: ORIGIN, "sec-fetch-site": "same-origin" },
          body: JSON.stringify({ action: "approve_and_execute" }),
        }),
        { params: Promise.resolve({ quoteId: String(druidRes.data.quoteId) }) },
      );
      expect(druidApprove.status).toBe(200);

      // Feiticeiro aprende 1 magia de 2º círculo via aprovação
      const sorcPrev = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "global",
          characterId: vaelenSorcGlobalId,
          expectedRevision: 0,
          operations: [{ action: "learn", spellId: "mirror-image" }],
        },
      });
      const sorcRes = extractToolResult(sorcPrev.body);
      expect(sorcRes.data.valid).toBe(true);
      const sorcApprove = await grimoireQuoteRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/grimorio/${sorcRes.data.quoteId}`, {
          method: "POST",
          headers: { host: "localhost:3000", "content-type": "application/json", cookie: cookieA, origin: ORIGIN, "sec-fetch-site": "same-origin" },
          body: JSON.stringify({ action: "approve_and_execute" }),
        }),
        { params: Promise.resolve({ quoteId: String(sorcRes.data.quoteId) }) },
      );
      expect(sorcApprove.status).toBe(200);

      // Multiclasse espontânea ambígua (Kael Sorcerer+Bard): leitura marca ambiguidade e escrita bloqueia!
      const multiRead = await callMcp(fullTokenA, "tools/call", {
        name: "get_character_grimoire",
        arguments: { contextType: "global", characterId: kaelMultiGlobalId },
      });
      const multiReadRes = extractToolResult(multiRead.body);
      expect(
        (
          (multiReadRes.data.grimoire as { ambiguities: Array<{ code: string }> }).ambiguities
        ).some((a) => a.code === "AMBIGUOUS_MULTI_SPONTANEOUS_KNOWN"),
      ).toBe(true);

      const multiLearn = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "global",
          characterId: kaelMultiGlobalId,
          expectedRevision: 0,
          operations: [{ action: "learn", spellId: "charm-person", listId: "sorcerer" }],
        },
      });
      expect(extractToolResult(multiLearn.body).isError).toBe(true);
    }, 30_000);

    it("4. Compra separada de pergaminho via MCP Loja + inscrição legítima de Mago + Anyspell global + rollback atômico", async () => {
      // 4A. Compra separada do pergaminho arcano de Velocidade (haste) na Loja MCP para Lyra (Mago)
      const shopPrev = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_shop_cart",
        arguments: {
          contextType: "global",
          characterId: lyraWizGlobalId,
          expectedRevision: 0,
          operations: [{ action: "scroll-buy", spellId: "haste", tradition: "arcane" }],
        },
      });
      const shopPrevRes = extractToolResult(shopPrev.body);
      expect(shopPrevRes.isError, shopPrevRes.text).toBe(false);
      const shopQuoteId = String(shopPrevRes.data.quoteId);

      const shopExec = await cestaRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/cesta/${shopQuoteId}`, {
          method: "POST",
          headers: { host: "localhost:3000", "content-type": "application/json", cookie: cookieA, origin: ORIGIN, "sec-fetch-site": "same-origin" },
          body: JSON.stringify({ action: "approve_and_execute" }),
        }),
        { params: Promise.resolve({ quoteId: shopQuoteId }) },
      );
      expect(shopExec.status).toBe(200);

      // Comprar o pergaminho NÃO inscreveu haste no grimório!
      const [lyraAfterBuy] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, lyraWizGlobalId));
      expect(lyraAfterBuy!.build.grimoire?.spellbook).not.toContain("haste");
      const hasteScrollInst = lyraAfterBuy!.build.inventoryInstances!.find((i) =>
        i.itemId.includes("scroll-arcane-haste-"),
      )!;
      expect(hasteScrollInst).toBeTruthy();
      const goldAfterScrollBuy = lyraAfterBuy!.build.goldCp!;

      // 4B. Lote atômico com falha no último comando (inscribe válido + prepare inválido de escola proibida) -> zero débito / zero consumo!
      const badBatch = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "global",
          characterId: lyraWizGlobalId,
          expectedRevision: 0,
          operations: [
            { action: "inscribe", spellId: "haste", sourceInstanceId: hasteScrollInst.instanceId },
            { action: "prepare", spellId: "charm-person", slotCircle: 1, slotKind: "normal", quantity: 1 },
          ],
        },
      });
      expect(extractToolResult(badBatch.body).isError).toBe(true);
      expect(extractToolResult(badBatch.body).data.quoteId).toBeNull();

      // 4B2. Rejeição humana de proposta executável (prepare fireball) não muda ouro, pergaminho nem grimório, e bloqueia execute
      const wizRejectPrev = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "global",
          characterId: lyraWizGlobalId,
          expectedRevision: 0,
          operations: [
            { action: "prepare", spellId: "fireball", slotCircle: 3, slotKind: "normal", quantity: 1 },
          ],
        },
      });
      const wizRejectRes = extractToolResult(wizRejectPrev.body);
      expect(wizRejectRes.isError, wizRejectRes.text).toBe(false);
      const rejectedQuoteId = String(wizRejectRes.data.quoteId);
      const rejectedHash = String(wizRejectRes.data.previewHash);

      const rejectPost = await grimoireQuoteRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/grimorio/${rejectedQuoteId}`, {
          method: "POST",
          headers: { host: "localhost:3000", "content-type": "application/json", cookie: cookieA, origin: ORIGIN, "sec-fetch-site": "same-origin" },
          body: JSON.stringify({ action: "reject" }),
        }),
        { params: Promise.resolve({ quoteId: rejectedQuoteId }) },
      );
      expect(rejectPost.status).toBe(200);

      const execRejected = await callMcp(fullTokenA, "tools/call", {
        name: "execute_character_grimoire_changes",
        arguments: {
          quoteId: rejectedQuoteId,
          previewHash: rejectedHash,
          idempotencyKey: "lyra-exec-rejected-1",
          contextType: "global",
          characterId: lyraWizGlobalId,
          expectedRevision: 0,
        },
      });
      expect(extractToolResult(execRejected.body).isError).toBe(true);

      const [lyraAfterReject] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, lyraWizGlobalId));
      expect(lyraAfterReject!.build.goldCp).toBe(goldAfterScrollBuy);
      expect(lyraAfterReject!.build.grimoire?.spellbook).not.toContain("haste");
      expect(lyraAfterReject!.build.grimoire?.preparedSpells?.["3"] ?? []).not.toContain("fireball");
      expect(
        lyraAfterReject!.build.inventoryInstances?.some(
          (i) => i.instanceId === hasteScrollInst.instanceId,
        ),
      ).toBe(true);

      // 4C. AUDIT 4 — Inscrição via MCP (sem relógio confiável de 24h / capacidade real de páginas)
      // fica estritamente preview/manual-only: quoteId = null, ZERO débito de PO, ZERO consumo de pergaminho, ZERO escrita no spellbook!
      const wizInscribePrev = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "global",
          characterId: lyraWizGlobalId,
          expectedRevision: 0,
          operations: [
            { action: "inscribe", spellId: "haste", sourceInstanceId: hasteScrollInst.instanceId },
          ],
        },
      });
      const wizInscribeRes = extractToolResult(wizInscribePrev.body);
      expect(wizInscribeRes.isError, wizInscribeRes.text).toBe(false);
      expect(wizInscribeRes.data.valid).toBe(true);
      expect(wizInscribeRes.data.executableViaMcp).toBe(false);
      expect(wizInscribeRes.data.quoteId).toBeNull();
      expect(wizInscribeRes.data.approvalStatus).toBe("manual_or_dedicated_flow_required");
      expect(wizInscribeRes.data.totalCostCp).toBe(0);

      const [lyraAfterInscribePrev] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, lyraWizGlobalId));
      expect(lyraAfterInscribePrev!.build.goldCp).toBe(goldAfterScrollBuy);
      expect(lyraAfterInscribePrev!.build.grimoire?.revision ?? 0).toBe(0);
      expect(lyraAfterInscribePrev!.build.grimoire?.spellbook).not.toContain("haste");
      expect(
        lyraAfterInscribePrev!.build.inventoryInstances?.some(
          (i) => i.instanceId === hasteScrollInst.instanceId,
        ),
      ).toBe(true);

      // 4C2. AUDIT 3 (E2E) — Pergaminho não identificado em Lyra não vaza "haste" em get_character_grimoire
      // nem por tentativa em preview_character_grimoire_changes!
      const lyraWithUnidBuild = {
        ...lyraAfterInscribePrev!.build,
        inventoryInstances: lyraAfterInscribePrev!.build.inventoryInstances!.map((inst) =>
          inst.instanceId === hasteScrollInst.instanceId ? { ...inst, identified: false } : inst,
        ),
      };
      await db
        .update(schema.character)
        .set({ build: lyraWithUnidBuild })
        .where(eq(schema.character.id, lyraWizGlobalId));

      const unidRead = await callMcp(fullTokenA, "tools/call", {
        name: "get_character_grimoire",
        arguments: { contextType: "global", characterId: lyraWizGlobalId },
      });
      const unidReadRes = extractToolResult(unidRead.body);
      expect(unidReadRes.isError).toBe(false);
      expect(JSON.stringify(unidReadRes.data)).not.toContain("haste");
      expect(
        (
          (unidReadRes.data.grimoire as { writtenSources: { unidentifiedWrittenSourcesCount: number } })
            .writtenSources
        ).unidentifiedWrittenSourcesCount,
      ).toBe(1);

      const [unidProbe1, unidProbe2] = await Promise.all([
        callMcp(fullTokenA, "tools/call", {
          name: "preview_character_grimoire_changes",
          arguments: {
            contextType: "global",
            characterId: lyraWizGlobalId,
            expectedRevision: 0,
            operations: [
              { action: "inscribe", spellId: "haste", sourceInstanceId: hasteScrollInst.instanceId },
            ],
          },
        }),
        callMcp(fullTokenA, "tools/call", {
          name: "preview_character_grimoire_changes",
          arguments: {
            contextType: "global",
            characterId: lyraWizGlobalId,
            expectedRevision: 0,
            operations: [
              { action: "inscribe", spellId: "fireball", sourceInstanceId: hasteScrollInst.instanceId },
            ],
          },
        }),
      ]);
      const p1 = extractToolResult(unidProbe1.body);
      const p2 = extractToolResult(unidProbe2.body);
      expect(p1.isError).toBe(true);
      expect(p2.isError).toBe(true);
      expect((p1.data.errors as Array<{ message: string }>)[0]?.message).toBe(
        (p2.data.errors as Array<{ message: string }>)[0]?.message,
      );

      // Restaura pergaminho identificado
      await db
        .update(schema.character)
        .set({ build: lyraAfterInscribePrev!.build })
        .where(eq(schema.character.id, lyraWizGlobalId));

      // 4C3. Lote executável válido de Mago (prepare fireball já inscrita) + corrida paralela com DUAS idempotencyKeys DIFERENTES -> apenas 1 executa!
      const wizPrev = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "global",
          characterId: lyraWizGlobalId,
          expectedRevision: 0,
          operations: [
            { action: "prepare", spellId: "fireball", slotCircle: 3, slotKind: "normal", quantity: 1 },
          ],
        },
      });
      const wizPrevRes = extractToolResult(wizPrev.body);
      expect(wizPrevRes.isError, wizPrevRes.text).toBe(false);
      expect(wizPrevRes.data.totalCostCp).toBe(0);
      const wizQuoteId = String(wizPrevRes.data.quoteId);
      const wizPreviewHash = String(wizPrevRes.data.previewHash);

      const wizApprove = await grimoireQuoteRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/grimorio/${wizQuoteId}`, {
          method: "POST",
          headers: { host: "localhost:3000", "content-type": "application/json", cookie: cookieA, origin: ORIGIN, "sec-fetch-site": "same-origin" },
          body: JSON.stringify({ action: "approve" }),
        }),
        { params: Promise.resolve({ quoteId: wizQuoteId }) },
      );
      expect(wizApprove.status).toBe(200);

      const [wizExecA, wizExecB] = await Promise.all([
        callMcp(fullTokenA, "tools/call", {
          name: "execute_character_grimoire_changes",
          arguments: {
            quoteId: wizQuoteId,
            previewHash: wizPreviewHash,
            idempotencyKey: "lyra-prepare-fireball-key-A",
            contextType: "global",
            characterId: lyraWizGlobalId,
            expectedRevision: 0,
          },
        }),
        callMcp(fullTokenA, "tools/call", {
          name: "execute_character_grimoire_changes",
          arguments: {
            quoteId: wizQuoteId,
            previewHash: wizPreviewHash,
            idempotencyKey: "lyra-prepare-fireball-key-B",
            contextType: "global",
            characterId: lyraWizGlobalId,
            expectedRevision: 0,
          },
        }),
      ]);
      const wizResA = extractToolResult(wizExecA.body);
      const wizResB = extractToolResult(wizExecB.body);
      expect([wizResA.isError, wizResB.isError].filter((e) => !e).length).toBeGreaterThanOrEqual(1);
      if (!wizResA.isError && !wizResB.isError) {
        expect([wizResA.data.idempotentReplay, wizResB.data.idempotentReplay].sort()).toEqual([
          false,
          true,
        ]);
      }

      const [lyraAfterPrep] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, lyraWizGlobalId));
      expect(lyraAfterPrep!.build.goldCp).toBe(goldAfterScrollBuy);
      expect(lyraAfterPrep!.build.grimoire?.revision).toBe(1);
      expect(lyraAfterPrep!.build.grimoire?.preparedSpells?.["3"]).toEqual(["fireball"]);

      // 4D. AUDIT 4 — Anyspell com sourceInstanceId errado ou gm-granted é rejeitado;
      // Anyspell 3º + 6º válido em global TAMBÉM fica preview/fluxo dedicado (sem relógio de 15 min -> quoteId = null, zero gravação/consumo)!
      const badScrollAnyspell = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "global",
          characterId: alaricGlobalId,
          expectedRevision: 1,
          operations: [
            {
              action: "prepare-anyspell",
              domainSlotCircle: 3,
              spellId: "shield",
              sourceKind: "scroll",
              sourceInstanceId: "inst-nao-existe",
            },
          ],
        },
      });
      expect(extractToolResult(badScrollAnyspell.body).isError).toBe(true);

      const gmGrantedAnyspell = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "global",
          characterId: alaricGlobalId,
          expectedRevision: 1,
          operations: [
            {
              action: "prepare-anyspell",
              domainSlotCircle: 3,
              spellId: "shield",
              sourceKind: "gm-granted",
            },
          ],
        },
      });
      expect(extractToolResult(gmGrantedAnyspell.body).isError).toBe(true);
      const [alaricNow] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, alaricGlobalId));
      const b1 = applyEconomyCommand(alaricNow!.build, {
        action: "scroll-buy",
        spellId: "shield",
        tradition: "arcane",
      });
      if (!b1.ok) throw new Error(b1.error);
      const b2 = applyEconomyCommand(b1.build, {
        action: "scroll-buy",
        spellId: "polymorph",
        tradition: "arcane",
      });
      if (!b2.ok) throw new Error(b2.error);
      await db
        .update(schema.character)
        .set({ build: b2.build })
        .where(eq(schema.character.id, alaricGlobalId));

      const shieldScroll = b2.build.inventoryInstances!.find((i) =>
        i.itemId.includes("scroll-arcane-shield-"),
      )!;
      const polyScroll = b2.build.inventoryInstances!.find((i) =>
        i.itemId.includes("scroll-arcane-polymorph-"),
      )!;

      const anyPrev = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "global",
          characterId: alaricGlobalId,
          expectedRevision: 1,
          operations: [
            {
              action: "prepare-anyspell",
              domainSlotCircle: 3,
              spellId: "shield",
              sourceKind: "scroll",
              sourceInstanceId: shieldScroll.instanceId,
            },
            {
              action: "prepare-anyspell",
              domainSlotCircle: 6,
              spellId: "polymorph",
              sourceKind: "scroll",
              sourceInstanceId: polyScroll.instanceId,
            },
          ],
        },
      });
      const anyPrevRes = extractToolResult(anyPrev.body);
      expect(anyPrevRes.isError, anyPrevRes.text).toBe(false);
      expect(anyPrevRes.data.valid).toBe(true);
      expect(anyPrevRes.data.executableViaMcp).toBe(false);
      expect(anyPrevRes.data.quoteId).toBeNull();
      expect(anyPrevRes.data.approvalStatus).toBe("manual_or_dedicated_flow_required");

      // Nenhuma gravação em anyspellPreparations nem consumo de pergaminhos!
      const [alaricAfterAny] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, alaricGlobalId));
      expect(alaricAfterAny!.build.grimoire?.anyspellPreparations).toBeUndefined();
      expect(
        alaricAfterAny!.build.inventoryInstances?.some((i) => i.instanceId === shieldScroll.instanceId),
      ).toBe(true);
      expect(
        alaricAfterAny!.build.inventoryInstances?.some((i) => i.instanceId === polyScroll.instanceId),
      ).toBe(true);
    }, 30_000);

    it("4B. MCP Loja e Grimório compartilham checkpoint: História Solo, Arena antiga, lobby e ACL", async () => {
      const { createInitialCampaignSave } = await import("@/lib/campaign/storage");
      const { cloneCharacterForCampaign } = await import("@/lib/campaign/party");
      const [summit] = await db.select().from(schema.character).where(eq(schema.character.id, sylvaDruidGlobalId));
      const [ramza] = await db.select().from(schema.character).where(eq(schema.character.id, alaricGlobalId));
      const [foreign] = await db.select().from(schema.character).where(eq(schema.character.id, bramGlobalId));
      const localStory = {
        ...createInitialCampaignSave([cloneCharacterForCampaign(summit!.build), cloneCharacterForCampaign(ramza!.build)]),
        phase: "chapter_scene" as const,
      };
      const localStoryBefore = structuredClone(localStory);
      const summitBefore = structuredClone(summit!.build);
      const ramzaBefore = structuredClone(ramza!.build);
      const arenaId = `old-arena-${randomUUID()}`;
      const lobbyId = `old-lobby-${randomUUID()}`;
      const foreignArenaId = `private-arena-${randomUUID()}`;
      const lobbyCode = `QA${randomUUID().slice(0, 6)}`;

      async function getPair(characterId: string, token = fullTokenA) {
        const input = { contextType: "global", characterId };
        const [shop, grim] = await Promise.all([
          callMcp(token, "tools/call", { name: "get_character_inventory", arguments: input }),
          callMcp(token, "tools/call", { name: "get_character_grimoire", arguments: input }),
        ]);
        return [extractToolResult(shop.body), extractToolResult(grim.body)] as const;
      }

      type State = { canModifyNow: boolean; blockedCode?: string; blockingArena?: { id: string; path: string; state: string } };
      async function assertPair(characterId: string, canModifyNow: boolean, code?: string, arenaState?: string) {
        const result = await getPair(characterId);
        for (const res of result) {
          expect(res.isError, res.text).toBe(false);
          const state = res.data.activeState as State;
          expect(state.canModifyNow).toBe(canModifyNow);
          expect(state.blockedCode).toBe(code);
          if (arenaState) {
            expect(state.blockingArena).toEqual({ id: arenaId, path: `/arena/${arenaId}`, state: arenaState });
          } else {
            expect(state.blockingArena).toBeUndefined();
          }
          expect(JSON.stringify(res.data)).not.toContain(foreignArenaId);
        }
        return result;
      }

      // Two authorized characters in the very same local save: they remain
      // independent of server-side arena/lobby records.
      const [shopBefore, grimoireBefore] = await assertPair(sylvaDruidGlobalId, true);
      await assertPair(alaricGlobalId, true);
      const shopInput = { contextType: "global", characterId: sylvaDruidGlobalId, expectedRevision: shopBefore.data.expectedRevision, operations: [{ action: "buy", itemId: "potion-cure-light", quantity: 1 }] };
      const grimInput = { contextType: "global", characterId: sylvaDruidGlobalId, expectedRevision: grimoireBefore.data.expectedRevision, operations: [{ action: "prepare", spellId: "entangle", slotCircle: 1, slotKind: "normal", quantity: 1 }] };
      const preShop = extractToolResult((await callMcp(fullTokenA, "tools/call", { name: "preview_character_shop_cart", arguments: shopInput })).body);
      const preGrim = extractToolResult((await callMcp(fullTokenA, "tools/call", { name: "preview_character_grimoire_changes", arguments: grimInput })).body);
      expect(preShop.data.quoteId, preShop.text).toBeTruthy();
      expect(preGrim.data.quoteId, preGrim.text).toBeTruthy();

      try {
        await db.insert(schema.lobby).values({ id: lobbyId, code: lobbyCode, name: "Synthetic old arena lobby", hostId: userAId, status: "open" });
        await db.insert(schema.lobbyPlayer).values({ lobbyId, userId: userAId, characterId: sylvaDruidGlobalId, heroSourceKind: "account-character", ready: true, lastSeenAt: new Date(0) });
        await assertPair(sylvaDruidGlobalId, false, "ACTIVE_LOBBY_BLOCKED");
        await assertPair(alaricGlobalId, true);

        const arenaSeed = { mode: "multiplayer" as const, progressionPolicy: "legacy-persistent" as const, stage: 1, seed: 42, title: "Synthetic active arena", combat: { status: "active" } as unknown as typeof schema.arena.$inferInsert.combat, actionLog: [], status: "active" as const };
        await db.insert(schema.arena).values([{ ...arenaSeed, id: arenaId, lobbyId }, { ...arenaSeed, id: foreignArenaId }]);
        await db.insert(schema.arenaParticipant).values([
          { arenaId, userId: userAId, characterId: sylvaDruidGlobalId, sourceCharacterId: sylvaDruidGlobalId, sourceKind: "account-character", instanceId: sylvaDruidGlobalId, buildSnapshot: summitBefore },
          { arenaId: foreignArenaId, userId: userBId, characterId: bramGlobalId, sourceCharacterId: bramGlobalId, sourceKind: "account-character", instanceId: bramGlobalId, buildSnapshot: foreign!.build },
        ]);
        await db.update(schema.lobby).set({ status: "running", arenaId }).where(eq(schema.lobby.id, lobbyId));
        await db.update(schema.lobbyPlayer).set({ lastSeenAt: new Date() }).where(eq(schema.lobbyPlayer.lobbyId, lobbyId));
        await assertPair(sylvaDruidGlobalId, false, "ACTIVE_COMBAT_BLOCKED", "active");
        await db.update(schema.lobbyPlayer).set({ lastSeenAt: new Date(0) }).where(eq(schema.lobbyPlayer.lobbyId, lobbyId));
        await assertPair(sylvaDruidGlobalId, false, "ACTIVE_COMBAT_BLOCKED", "paused");
        await assertPair(alaricGlobalId, true);
        const unauthorized = await getPair(bramGlobalId);
        for (const res of unauthorized) {
          expect(res.isError).toBe(true);
          expect(JSON.stringify(res.data)).not.toContain(foreignArenaId);
        }

        const blockedShop = extractToolResult((await callMcp(fullTokenA, "tools/call", { name: "preview_character_shop_cart", arguments: shopInput })).body);
        const blockedGrim = extractToolResult((await callMcp(fullTokenA, "tools/call", { name: "preview_character_grimoire_changes", arguments: grimInput })).body);
        for (const res of [blockedShop, blockedGrim]) {
          expect(res.data.quoteId).toBeNull();
          expect(res.data.approvalStatus).toBe("blocked_active_state");
        }
        // Quotes issued before the fight must be revalidated during commit.
        const quoteRequest = (route: string, id: string) => new Request(`${ORIGIN}/api/mesa/conexoes-ia/${route}/${id}`, {
          method: "POST", headers: { host: "localhost:3000", "content-type": "application/json", cookie: cookieA, origin: ORIGIN, "sec-fetch-site": "same-origin" },
          body: JSON.stringify({ action: "approve_and_execute" }),
        });
        const shopId = String(preShop.data.quoteId);
        const grimId = String(preGrim.data.quoteId);
        const shopCommit = await cestaRoute.POST(quoteRequest("cesta", shopId), { params: Promise.resolve({ quoteId: shopId }) });
        const grimCommit = await grimoireQuoteRoute.POST(quoteRequest("grimorio", grimId), { params: Promise.resolve({ quoteId: grimId }) });
        expect(shopCommit.status).not.toBe(200);
        expect(grimCommit.status).not.toBe(200);
        const [after] = await db.select().from(schema.character).where(eq(schema.character.id, sylvaDruidGlobalId));
        const [snapshot] = await db.select().from(schema.arenaParticipant).where(and(eq(schema.arenaParticipant.arenaId, arenaId), eq(schema.arenaParticipant.userId, userAId)));
        expect(after!.build).toEqual(summitBefore);
        expect(snapshot!.buildSnapshot).toEqual(summitBefore);

        await db.update(schema.lobby).set({ status: "closed" }).where(eq(schema.lobby.id, lobbyId));
        await assertPair(sylvaDruidGlobalId, false, "ACTIVE_COMBAT_BLOCKED", "closed-lobby");
        await db.update(schema.arena).set({ lobbyId: null }).where(eq(schema.arena.id, arenaId));
        await assertPair(sylvaDruidGlobalId, false, "ACTIVE_COMBAT_BLOCKED", "without-lobby");
        await db.update(schema.arena).set({ lobbyId }).where(eq(schema.arena.id, arenaId));
        await db.update(schema.lobby).set({ status: "running" }).where(eq(schema.lobby.id, lobbyId));

        await db.update(schema.arena).set({ status: "party_won", stage: 8, settledStage: null }).where(eq(schema.arena.id, arenaId));
        await assertPair(sylvaDruidGlobalId, false, "ACTIVE_LOBBY_BLOCKED");
        await db.update(schema.arena).set({ settledStage: 8 }).where(eq(schema.arena.id, arenaId));
        await assertPair(sylvaDruidGlobalId, true);
        await db.update(schema.arena).set({ status: "party_lost", stage: 1, settledStage: null }).where(eq(schema.arena.id, arenaId));
        await assertPair(sylvaDruidGlobalId, true);

        await db.update(schema.arenaParticipant).set({ characterId: null, instanceId: `sandbox_${arenaId}` }).where(eq(schema.arenaParticipant.arenaId, arenaId));
        await db.update(schema.arena).set({ status: "active", progressionPolicy: "sandbox" }).where(eq(schema.arena.id, arenaId));
        await assertPair(sylvaDruidGlobalId, true);

        await db.delete(schema.arena).where(eq(schema.arena.id, arenaId));
        await assertPair(sylvaDruidGlobalId, false, "ACTIVE_LOBBY_BLOCKED");
        await db.update(schema.lobby).set({ status: "closed" }).where(eq(schema.lobby.id, lobbyId));
        await assertPair(sylvaDruidGlobalId, true);

        expect(localStory).toEqual(localStoryBefore);
        const [summitFinal] = await db.select().from(schema.character).where(eq(schema.character.id, sylvaDruidGlobalId));
        const [ramzaFinal] = await db.select().from(schema.character).where(eq(schema.character.id, alaricGlobalId));
        expect(summitFinal!.build).toEqual(summitBefore);
        expect(ramzaFinal!.build).toEqual(ramzaBefore);
      } finally {
        await db.delete(schema.arena).where(eq(schema.arena.id, arenaId));
        await db.delete(schema.arena).where(eq(schema.arena.id, foreignArenaId));
        await db.delete(schema.lobby).where(eq(schema.lobby.id, lobbyId));
      }
    }, 60_000);

    it("5. Staleness por alteração de equipamento/vitals, bloqueio em sessão/lobby/arena ativa e corrida sob lock compartilhado", async () => {
      // 5A. Gera e aprova proposta em gm_hero Alaric, depois altera vitals.spentPreparedEntryIds -> 409 stale!
      const prevStale = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "gm_hero",
          campaignId,
          heroId: alaricHeroId,
          expectedRevision: 0,
          operations: [
            { action: "prepare", spellId: "shield-of-faith", slotCircle: 1, slotKind: "normal", quantity: 1 },
          ],
        },
      });
      const prevStaleRes = extractToolResult(prevStale.body);
      expect(prevStaleRes.isError, prevStaleRes.text).toBe(false);
      const staleQuoteId = String(prevStaleRes.data.quoteId);
      const staleHash = String(prevStaleRes.data.previewHash);

      const approveStale = await grimoireQuoteRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/grimorio/${staleQuoteId}`, {
          method: "POST",
          headers: { host: "localhost:3000", "content-type": "application/json", cookie: cookieA, origin: ORIGIN, "sec-fetch-site": "same-origin" },
          body: JSON.stringify({ action: "approve" }),
        }),
        { params: Promise.resolve({ quoteId: staleQuoteId }) },
      );
      expect(approveStale.status).toBe(200);

      // Muta vitals.spentPreparedEntryIds sem mudar hero.revision -> fingerprint detecta drift e invalida!
      const [hBefore] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, alaricHeroId));
      await db
        .update(schema.gmHero)
        .set({
          vitals: {
            ...hBefore!.vitals,
            spentPreparedEntryIds: [
              ...(hBefore!.vitals.spentPreparedEntryIds ?? []),
              "prep:cleric:1:0:divine-favor",
            ],
          },
        })
        .where(eq(schema.gmHero.id, alaricHeroId));

      const execStale = await callMcp(fullTokenA, "tools/call", {
        name: "execute_character_grimoire_changes",
        arguments: {
          quoteId: staleQuoteId,
          previewHash: staleHash,
          idempotencyKey: "alaric-stale-vitals-1",
          contextType: "gm_hero",
          campaignId,
          heroId: alaricHeroId,
          expectedRevision: 0,
        },
      });
      expect(extractToolResult(execStale.body).isError).toBe(true);
      expect(extractToolResult(execStale.body).data.errorCode).toBe("REVISION_CONFLICT");

      const [qStale] = await db
        .select({ status: schema.mcpGrimoireQuote.status })
        .from(schema.mcpGrimoireQuote)
        .where(eq(schema.mcpGrimoireQuote.id, staleQuoteId));
      expect(qStale?.status).toBe("stale");

      // 5A2. Alteração de EQUIPAMENTO (desequipar Periapt of Wisdom +6 em Alaric global) invalida cotação já aprovada!
      const [alaricBeforeEquip] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, alaricGlobalId));
      const alaricRev = alaricBeforeEquip!.build.grimoire?.revision ?? 0;

      const prevEquipStale = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "global",
          characterId: alaricGlobalId,
          expectedRevision: alaricRev,
          operations: [
            { action: "prepare", spellId: "shield-of-faith", slotCircle: 1, slotKind: "normal", quantity: 1 },
          ],
        },
      });
      const prevEquipRes = extractToolResult(prevEquipStale.body);
      expect(prevEquipRes.isError, prevEquipRes.text).toBe(false);
      const equipQuoteId = String(prevEquipRes.data.quoteId);
      const equipHash = String(prevEquipRes.data.previewHash);

      await grimoireQuoteRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/grimorio/${equipQuoteId}`, {
          method: "POST",
          headers: { host: "localhost:3000", "content-type": "application/json", cookie: cookieA, origin: ORIGIN, "sec-fetch-site": "same-origin" },
          body: JSON.stringify({ action: "approve" }),
        }),
        { params: Promise.resolve({ quoteId: equipQuoteId }) },
      );

      // Desequipa periapt-wisdom-6 direto no personagem sem mudar grimoire.revision -> fingerprint detecta drift!
      const unequippedInstances = (alaricBeforeEquip!.build.inventoryInstances ?? []).map((inst) =>
        inst.boundSlot === "neck" ? { ...inst, boundSlot: undefined } : inst,
      );
      await db
        .update(schema.character)
        .set({
          build: {
            ...alaricBeforeEquip!.build,
            gear: { ...alaricBeforeEquip!.build.gear, neck: undefined },
            inventoryInstances: unequippedInstances,
          },
        })
        .where(eq(schema.character.id, alaricGlobalId));

      const execEquipStale = await callMcp(fullTokenA, "tools/call", {
        name: "execute_character_grimoire_changes",
        arguments: {
          quoteId: equipQuoteId,
          previewHash: equipHash,
          idempotencyKey: "alaric-stale-equip-1",
          contextType: "global",
          characterId: alaricGlobalId,
          expectedRevision: alaricRev,
        },
      });
      expect(extractToolResult(execEquipStale.body).isError).toBe(true);
      expect(extractToolResult(execEquipStale.body).data.errorCode).toBe("REVISION_CONFLICT");

      // Restaura equipamento de Alaric global
      await db
        .update(schema.character)
        .set({ build: alaricBeforeEquip!.build })
        .where(eq(schema.character.id, alaricGlobalId));

      // 5B. Corrida sessão ao vivo x commit MCP sob lock compartilhado `lockGmCampaignEconomyTx`
      const prevRace = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "gm_hero",
          campaignId,
          heroId: alaricHeroId,
          expectedRevision: 0,
          operations: [
            { action: "prepare", spellId: "shield-of-faith", slotCircle: 1, slotKind: "normal", quantity: 1 },
          ],
        },
      });
      const prevRaceRes = extractToolResult(prevRace.body);
      expect(prevRaceRes.isError, prevRaceRes.text).toBe(false);
      const raceQuoteId = String(prevRaceRes.data.quoteId);
      const raceHash = String(prevRaceRes.data.previewHash);

      await grimoireQuoteRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/grimorio/${raceQuoteId}`, {
          method: "POST",
          headers: { host: "localhost:3000", "content-type": "application/json", cookie: cookieA, origin: ORIGIN, "sec-fetch-site": "same-origin" },
          body: JSON.stringify({ action: "approve" }),
        }),
        { params: Promise.resolve({ quoteId: raceQuoteId }) },
      );

      // Abre sessão ao vivo na campanha segurando Tier 2 lock antes do commit MCP
      const { lockGmCampaignEconomyTx } = await import("@/lib/server/economy-locks");
      const liveSessionId = randomUUID();
      let releaseLock!: () => void;
      const lockHeld = new Promise<void>((res) => {
        releaseLock = res;
      });
      let lockAcquired!: () => void;
      const acquiredPromise = new Promise<void>((res) => {
        lockAcquired = res;
      });

      const sessionOpenerTx = db.transaction(async (tx) => {
        await lockGmCampaignEconomyTx(tx, campaignId);
        lockAcquired();
        await lockHeld;
        await tx.insert(schema.gmSession).values({
          id: liveSessionId,
          campaignId,
          openedBy: userAId,
          title: "Sessão Live Corrida",
          phase: "scene",
          scene: {
            title: "Sala Teste",
            sceneState: { party: [] },
          } as unknown as typeof schema.gmSession.$inferInsert.scene,
          revision: 1,
        });
      });

      await acquiredPromise;
      const racingCommitPromise = callMcp(fullTokenA, "tools/call", {
        name: "execute_character_grimoire_changes",
        arguments: {
          quoteId: raceQuoteId,
          previewHash: raceHash,
          idempotencyKey: "alaric-race-live-session-1",
          contextType: "gm_hero",
          campaignId,
          heroId: alaricHeroId,
          expectedRevision: 0,
        },
      });
      await new Promise((r) => setTimeout(r, 80));
      releaseLock();
      await sessionOpenerTx;

      const racingRes = extractToolResult((await racingCommitPromise).body);
      expect(racingRes.isError).toBe(true);
      expect(racingRes.data.errorCode).toBe("REVISION_CONFLICT");

      // Fecha a sessão live
      await db
        .update(schema.gmSession)
        .set({ phase: "closed", closedAt: new Date() })
        .where(eq(schema.gmSession.id, liveSessionId));

      // 5C. Personagem global em Lobby aberto fica bloqueado para escrita MCP
      const lobbyId = `lobby-grim-${randomUUID().slice(0, 8)}`;
      await db.insert(schema.lobby).values({
        id: lobbyId,
        name: "Lobby Teste Grimório",
        code: `GR${randomUUID().slice(0, 4).toUpperCase()}`,
        hostId: userAId,
        status: "open",
        difficulty: "adventurer",
      });
      await db.insert(schema.lobbyPlayer).values({
        lobbyId,
        userId: userAId,
        characterId: sylvaDruidGlobalId,
        heroSourceKind: "account-character",
        ready: true,
      });

      const lobbyBlocked = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "global",
          characterId: sylvaDruidGlobalId,
          expectedRevision: 1,
          operations: [
            { action: "prepare", spellId: "entangle", slotCircle: 1, slotKind: "normal", quantity: 1 },
          ],
        },
      });
      const lobbyRes = extractToolResult(lobbyBlocked.body);
      expect(lobbyRes.data.quoteId).toBeNull();
      expect(lobbyRes.data.approvalStatus).toBe("blocked_active_state");
      expect((lobbyRes.data.activeState as { blockedCode?: string }).blockedCode).toBe(
        "ACTIVE_LOBBY_BLOCKED",
      );

      await db.delete(schema.lobby).where(eq(schema.lobby.id, lobbyId));

      // 5C2. Personagem global em Arena legada ativa fica bloqueado; após encerrar, edição NÃO muta snapshot anterior
      // e novo combatantFromBuild reflete o grimório atualizado!
      const [sylvaRow] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, sylvaDruidGlobalId));
      const arenaId = `arena-grim-${randomUUID().slice(0, 8)}`;
      const frozenArenaSnapshot = structuredClone(sylvaRow!.build);
      await db.insert(schema.arena).values({
        id: arenaId,
        mode: "hotseat",
        progressionPolicy: "legacy-persistent",
        stage: 1,
        seed: 42,
        title: "Arena Ativa Grimório",
        combat: { status: "active" } as unknown as typeof schema.arena.$inferInsert.combat,
        actionLog: [],
        status: "active",
      });
      await db.insert(schema.arenaParticipant).values({
        arenaId,
        userId: userAId,
        characterId: sylvaDruidGlobalId,
        instanceId: `inst-arena-${randomUUID().slice(0, 8)}`,
        sourceKind: "account-character",
        sourceCharacterId: sylvaDruidGlobalId,
        buildSnapshot: frozenArenaSnapshot,
      });

      const arenaBlocked = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "global",
          characterId: sylvaDruidGlobalId,
          expectedRevision: 1,
          operations: [
            { action: "prepare", spellId: "entangle", slotCircle: 1, slotKind: "normal", quantity: 1 },
          ],
        },
      });
      const arenaBlockedRes = extractToolResult(arenaBlocked.body);
      expect(arenaBlockedRes.data.quoteId).toBeNull();
      expect(arenaBlockedRes.data.approvalStatus).toBe("blocked_active_state");
      expect((arenaBlockedRes.data.activeState as { blockedCode?: string }).blockedCode).toBe(
        "ACTIVE_COMBAT_BLOCKED",
      );

      // Marca arena como encerrada (party_won), edita grimório global e confirma que snapshot antigo NÃO mudou
      await db
        .update(schema.arena)
        .set({ status: "party_won" })
        .where(eq(schema.arena.id, arenaId));

      const postArenaPrev = await callMcp(fullTokenA, "tools/call", {
        name: "preview_character_grimoire_changes",
        arguments: {
          contextType: "global",
          characterId: sylvaDruidGlobalId,
          expectedRevision: 1,
          operations: [
            { action: "prepare", spellId: "entangle", slotCircle: 1, slotKind: "normal", quantity: 1 },
          ],
        },
      });
      const postArenaRes = extractToolResult(postArenaPrev.body);
      expect(postArenaRes.isError, postArenaRes.text).toBe(false);
      const postArenaApprove = await grimoireQuoteRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/grimorio/${postArenaRes.data.quoteId}`, {
          method: "POST",
          headers: { host: "localhost:3000", "content-type": "application/json", cookie: cookieA, origin: ORIGIN, "sec-fetch-site": "same-origin" },
          body: JSON.stringify({ action: "approve_and_execute" }),
        }),
        { params: Promise.resolve({ quoteId: String(postArenaRes.data.quoteId) }) },
      );
      expect(postArenaApprove.status).toBe(200);

      // Snapshot antigo na arena encerrada permanece intocado (sem entangle)
      const [participantAfter] = await db
        .select()
        .from(schema.arenaParticipant)
        .where(
          and(
            eq(schema.arenaParticipant.arenaId, arenaId),
            eq(schema.arenaParticipant.userId, userAId),
          ),
        );
      expect(participantAfter!.buildSnapshot.grimoire?.preparedSpells?.["1"] ?? []).not.toContain(
        "entangle",
      );

      // Novo snapshot construído a partir do personagem global atualizado inclui entangle
      const [sylvaUpdated] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, sylvaDruidGlobalId));
      const { combatantFromBuild } = await import("@/lib/game/build-character");
      const freshArenaCombatant = combatantFromBuild(sylvaUpdated!.build, { x: 1, y: 1 });
      expect(
        freshArenaCombatant.preparedEntries?.some((e) => e.spellId === "entangle"),
      ).toBe(true);

      await db.delete(schema.arena).where(eq(schema.arena.id, arenaId));

      // 5D. Troca de papel GM -> player bloqueia imediatamente acesso GM ao gm_hero de terceiro!
      await db
        .update(schema.gmHeroGrimoirePermission)
        .set({ allowRead: true, allowWrite: true, revokedAt: null })
        .where(
          and(
            eq(schema.gmHeroGrimoirePermission.campaignId, campaignId),
            eq(schema.gmHeroGrimoirePermission.heroId, bramHeroId),
            eq(schema.gmHeroGrimoirePermission.ownerUserId, userBId),
          ),
        );

      // Rebaixa userA de GM para player na campanha
      await db
        .update(schema.gmMember)
        .set({ role: "player" })
        .where(
          and(eq(schema.gmMember.campaignId, campaignId), eq(schema.gmMember.userId, userAId)),
        );

      const demotedRead = await callMcp(fullTokenA, "tools/call", {
        name: "get_character_grimoire",
        arguments: { contextType: "gm_hero", campaignId, heroId: bramHeroId },
      });
      expect(extractToolResult(demotedRead.body).isError).toBe(true);

      // Restaura role GM
      await db
        .update(schema.gmMember)
        .set({ role: "gm" })
        .where(
          and(eq(schema.gmMember.campaignId, campaignId), eq(schema.gmMember.userId, userAId)),
        );

      // Troca de dono em personagem global (Bram -> userA) bloqueia imediatamente o dono anterior (userB)
      await db
        .update(schema.character)
        .set({ ownerId: userAId })
        .where(eq(schema.character.id, bramGlobalId));

      const afterOwnerTransfer = await callMcp(fullTokenB, "tools/call", {
        name: "get_character_grimoire",
        arguments: { contextType: "global", characterId: bramGlobalId },
      });
      expect(extractToolResult(afterOwnerTransfer.body).isError).toBe(true);

      // Restaura dono original (userB) antes do teste de revogação de grant
      await db
        .update(schema.character)
        .set({ ownerId: userBId })
        .where(eq(schema.character.id, bramGlobalId));

      // 5E. Revogação do grant individual da Conta B bloqueia imediatamente o token ainda ativo
      const activeGrants = await db
        .select({ id: schema.mcpCharacterGrant.id })
        .from(schema.mcpCharacterGrant)
        .where(
          and(
            eq(schema.mcpCharacterGrant.userId, userBId),
            eq(schema.mcpCharacterGrant.clientId, CLIENT_B),
            eq(schema.mcpCharacterGrant.characterId, bramGlobalId),
            isNull(schema.mcpCharacterGrant.revokedAt),
          ),
        );
      expect(activeGrants).toHaveLength(1);
      const [charBGrant] = activeGrants;
      expect(charBGrant).toBeTruthy();

      const revRes = await revokeRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/revoke`, {
          method: "POST",
          headers: { host: "localhost:3000", "content-type": "application/json", cookie: cookieB, origin: ORIGIN, "sec-fetch-site": "same-origin" },
          body: JSON.stringify({ mode: "character_grant", grantId: charBGrant!.id }),
        }),
      );
      expect(revRes.status).toBe(200);

      const postRevokeB = await callMcp(fullTokenB, "tools/call", {
        name: "get_character_grimoire",
        arguments: { contextType: "global", characterId: bramGlobalId },
      });
      expect(extractToolResult(postRevokeB.body).data.errorCode).toBe("GRANT_NOT_FOUND");
    }, 30_000);
  },
);
