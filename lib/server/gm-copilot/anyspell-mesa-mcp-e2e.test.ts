import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  GM_COPILOT_OAUTH_SCOPES,
  GM_COPILOT_SCOPES,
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

function makeRamzaLikeClericWithScrolls(id: string, ownerId: string, name: string): {
  build: CharacterBuild;
  shieldScrollId: string;
  arcaneEyeScrollId: string;
  hasteScrollId: string;
  chainLightningScrollId: string;
  unidentifiedScrollId: string;
} {
  let cur: CharacterBuild = {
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
    baseScores: { str: 14, dex: 10, con: 14, int: 12, wis: 22, cha: 16 },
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

  const buyAndEquipPeriapt = applyEconomyCommand(cur, {
    action: "buy",
    itemId: "periapt-wisdom-6",
    quantity: 1,
  });
  if (!buyAndEquipPeriapt.ok) throw new Error(buyAndEquipPeriapt.error);
  const periapt = buyAndEquipPeriapt.build.inventoryInstances!.at(-1)!;
  const eq = equipItemByInstance(buyAndEquipPeriapt.build, {
    instanceId: periapt.instanceId,
    slot: "neck",
  });
  if (!eq.ok) throw new Error(eq.error);
  cur = eq.build;

  const buyScroll = (spellId: string) => {
    const res = applyEconomyCommand(cur, {
      action: "scroll-buy",
      spellId,
      tradition: "arcane",
    });
    if (!res.ok) throw new Error(res.error);
    cur = res.build;
    return cur.inventoryInstances!.at(-1)!.instanceId;
  };

  const shieldScrollId = buyScroll("shield"); // 1º arcano (automated) -> válido em Anyspell 3º
  const arcaneEyeScrollId = buyScroll("arcane-eye"); // 4º arcano (reference/manual) -> válido em Anyspell Maior 6º
  const hasteScrollId = buyScroll("haste"); // 3º arcano -> proibido em Anyspell 3º (máx 2º)
  const chainLightningScrollId = buyScroll("chain-lightning"); // 6º arcano -> proibido em Anyspell Maior 6º (máx 5º)
  const unidentifiedScrollId = buyScroll("mage-armor"); // marcado identified=false para teste anti-oráculo

  cur = {
    ...cur,
    shopRevision: 0,
    inventoryInstances: cur.inventoryInstances!.map((inst) =>
      inst.instanceId === unidentifiedScrollId ? { ...inst, identified: false } : inst,
    ),
  };

  return {
    build: cur,
    shieldScrollId,
    arcaneEyeScrollId,
    hasteScrollId,
    chainLightningScrollId,
    unidentifiedScrollId,
  };
}

function makeAllyFighter(id: string, ownerId: string, name: string): CharacterBuild {
  return {
    id,
    ownerId,
    name,
    raceId: "human",
    classId: "fighter",
    level: 10,
    alignment: "NB",
    baseScores: { str: 18, dex: 14, con: 16, int: 10, wis: 12, cha: 10 },
    skillRanks: { climb: 5 },
    feats: ["power-attack", "cleave", "toughness"],
    weaponId: "longsword",
    armorId: "chain-shirt",
    shieldId: "heavy-steel",
    gear: {},
    spells: [],
    xp: 45_000,
    goldCp: 100_000,
    shopRevision: 0,
    grimoire: { preparedSpells: {}, revision: 0 },
  };
}

describe.skipIf(!HAS_QA_DB)(
  "A2 — MCP Grimório: Anyspell na Mesa GM (+900s, Dupla Aprovação, Privacidade, Revogação e Corridas)",
  () => {
    const ORIGIN = "http://localhost:3000";
    const RESOURCE = `${ORIGIN}/api/mcp`;
    const CLIENT_PLAYER = `https://mcp-a2-player-${randomUUID().slice(0, 8)}.example/oauth/client.json`;
    const CLIENT_GM = `https://mcp-a2-gm-${randomUUID().slice(0, 8)}.example/oauth/client.json`;
    const REDIRECT_URI = "http://127.0.0.1:6274/oauth/callback";

    const GM_EMAIL = `a2.gm.${randomUUID().slice(0, 8)}@dvinte.local`;
    const PLAYER_EMAIL = `a2.player.${randomUUID().slice(0, 8)}@dvinte.local`;
    const ALLY_EMAIL = `a2.ally.${randomUUID().slice(0, 8)}@dvinte.local`;
    const PASS = "AnyspellMesa!2026";

    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let mcpRoutes: typeof import("@/app/api/mcp/route");
    let consentRoute: typeof import("@/app/api/mesa/conexoes-ia/consent/route");
    let conexoesRoute: typeof import("@/app/api/mesa/conexoes-ia/route");
    let heroPermRoute: typeof import("@/app/api/mesa/conexoes-ia/hero-permissions/route");
    let grimoireQuoteRoute: typeof import("@/app/api/mesa/conexoes-ia/grimorio/[quoteId]/route");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");

    let gmUserId = "";
    let playerUserId = "";
    let allyUserId = "";
    let gmCookie = "";
    let playerCookie = "";
    let allyCookie = "";

    let campaignId = "";
    let sessionId = "";
    let ramzaGlobalId = "";
    let ramzaHeroId = "";
    let allyHeroId = "";

    let shieldScrollId = "";
    let arcaneEyeScrollId = "";
    let hasteScrollId = "";
    let chainLightningScrollId = "";
    let unidentifiedScrollId = "";

    let playerGrimoireToken = "";
    let playerEconomyOnlyToken = "";
    let gmGrimoireToken = "";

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
      process.env.MCP_ANYSPELL_MESA_ENABLED = "true";

      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      authRoutes = await import("@/app/api/auth/[...all]/route");
      mcpRoutes = await import("@/app/api/mcp/route");
      consentRoute = await import("@/app/api/mesa/conexoes-ia/consent/route");
      conexoesRoute = await import("@/app/api/mesa/conexoes-ia/route");
      heroPermRoute = await import("@/app/api/mesa/conexoes-ia/hero-permissions/route");
      grimoireQuoteRoute = await import("@/app/api/mesa/conexoes-ia/grimorio/[quoteId]/route");
      gmStore = await import("@/lib/server/gm-campaign/store");

      const registerAndSignIn = async (name: string, email: string) => {
        const su = await authRoutes.POST(
          new Request(`${ORIGIN}/api/auth/sign-up/email`, {
            method: "POST",
            headers: { "content-type": "application/json", origin: ORIGIN },
            body: JSON.stringify({ name, email, password: PASS }),
          }),
        );
        expect(su.status).toBe(200);
        let cookie = extractCookies(su);
        const userId = ((await su.json()) as { user: { id: string } }).user.id;
        const si = await authRoutes.POST(
          new Request(`${ORIGIN}/api/auth/sign-in/email`, {
            method: "POST",
            headers: { "content-type": "application/json", origin: ORIGIN },
            body: JSON.stringify({ email, password: PASS }),
          }),
        );
        cookie = mergeCookies(cookie, si);
        return { userId, cookie };
      };

      const gm = await registerAndSignIn("Mestre Sintético A2", GM_EMAIL);
      const pl = await registerAndSignIn("Jogador Ramza Sintético A2", PLAYER_EMAIL);
      const al = await registerAndSignIn("Aliada Terceira Sintética A2", ALLY_EMAIL);
      gmUserId = gm.userId;
      gmCookie = gm.cookie;
      playerUserId = pl.userId;
      playerCookie = pl.cookie;
      allyUserId = al.userId;
      allyCookie = al.cookie;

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
          name: "DVinte MCP QA A2",
          allowedScopes: [...GM_COPILOT_SCOPES],
          disabled: false,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }

      for (const clientId of [CLIENT_PLAYER, CLIENT_GM]) {
        await db.insert(schema.oauthClient).values({
          id: randomUUID(),
          clientId,
          name: clientId === CLIENT_PLAYER ? "Assistente do Jogador A2" : "Assistente do Mestre A2",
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

      campaignId = (
        await gmStore.createGmCampaign(gmUserId, {
          title: "Campanha Sintética Anyspell Mesa A2",
          description: "Campanha descartável para validação A2.",
          alias: "Mestre A2",
        })
      ).id;
      await gmStore.updateGmCampaign(gmUserId, campaignId, { status: "active" });

      await db.insert(schema.gmMember).values([
        { campaignId, userId: playerUserId, role: "player", status: "active", alias: "Ramza Player" },
        { campaignId, userId: allyUserId, role: "player", status: "active", alias: "Aliada Terceira" },
      ]);

      // Ficha GLOBAL homônima do jogador (para validar isolamento 100%)
      ramzaGlobalId = `char-ramza-global-${randomUUID().slice(0, 8)}`;
      const globalPack = makeRamzaLikeClericWithScrolls(
        ramzaGlobalId,
        playerUserId,
        "Ramza Sintético",
      );
      await db.insert(schema.character).values({
        id: ramzaGlobalId,
        ownerId: playerUserId,
        name: globalPack.build.name,
        raceId: globalPack.build.raceId,
        classId: globalPack.build.classId,
        level: globalPack.build.level,
        xp: globalPack.build.xp,
        build: globalPack.build,
      });

      // Herói de campanha `gm_hero` do jogador (com 1 buff curto de 10 min e 1 longo de 2h)
      ramzaHeroId = randomUUID();
      const heroPack = makeRamzaLikeClericWithScrolls(
        ramzaHeroId,
        playerUserId,
        "Ramza Sintético",
      );
      shieldScrollId = heroPack.shieldScrollId;
      arcaneEyeScrollId = heroPack.arcaneEyeScrollId;
      hasteScrollId = heroPack.hasteScrollId;
      chainLightningScrollId = heroPack.chainLightningScrollId;
      unidentifiedScrollId = heroPack.unidentifiedScrollId;

      await db.insert(schema.gmHero).values({
        id: ramzaHeroId,
        campaignId,
        ownerId: playerUserId,
        name: heroPack.build.name,
        classId: heroPack.build.classId,
        level: heroPack.build.level,
        build: heroPack.build,
        vitals: {
          currentHp: 120,
          maxHpSnapshot: 120,
          conditions: [],
          spentPreparedEntryIds: ["prep:cleric:1:1:bless"],
          spellRestEpoch: 1,
          activeEffects: [
            {
              id: "eff-ramza-short",
              effectSpecId: "spell:shield-of-faith",
              label: "Escudo da Fé",
              appliedRound: 1,
              conditions: [],
              durationKind: "minutes",
              durationRounds: 100, // 10 min (600s) -> EXPIRA nos +900s (150 rodadas)!
              remainingRounds: 100,
            },
            {
              id: "eff-ramza-long",
              effectSpecId: "spell:aid",
              label: "Bênção Longa",
              appliedRound: 1,
              conditions: [],
              durationKind: "hours",
              durationRounds: 1200, // 2h -> reduz para 1050 rodadas!
              remainingRounds: 1200,
            },
          ],
          updatedAt: new Date().toISOString(),
        },
        status: "active",
        revision: 0,
      });

      // Herói da Aliada (terceira conta) com buff SECRETO que expira nos +900s!
      allyHeroId = randomUUID();
      const allyBuild = makeAllyFighter(allyHeroId, allyUserId, "Lyra Aliada Sintética");
      await db.insert(schema.gmHero).values({
        id: allyHeroId,
        campaignId,
        ownerId: allyUserId,
        name: allyBuild.name,
        classId: allyBuild.classId,
        level: allyBuild.level,
        build: allyBuild,
        vitals: {
          currentHp: 85,
          maxHpSnapshot: 85,
          conditions: [],
          spentPreparedEntryIds: [],
          spellRestEpoch: 1,
          activeEffects: [
            {
              id: "eff-ally-secret-short",
              effectSpecId: "gm-secret-aura",
              label: "SegredoArcanoDaAliada",
              appliedRound: 1,
              conditions: [],
              durationKind: "minutes",
              durationRounds: 100, // expira nos +900s, mas nome NUNCA pode vazar!
              remainingRounds: 100,
            },
            {
              id: "eff-ally-long",
              effectSpecId: "spell:mage-armor",
              label: "Armadura Arcana Longa",
              appliedRound: 1,
              conditions: [],
              durationKind: "hours",
              durationRounds: 1200,
              remainingRounds: 1200,
            },
          ],
          updatedAt: new Date().toISOString(),
        },
        status: "active",
        revision: 0,
      });

      // Abre 1 sessão inequívoca em exploração (`phase = 'scene'`, relógio inicial = 300s / 5 min)
      const opened = await gmStore.openGmSession(gmUserId, campaignId, {
        title: "Sessão A2 Exploração na Tumba",
      });
      sessionId = opened.sessionId;
      const [sessRow] = await db
        .select()
        .from(schema.gmSession)
        .where(eq(schema.gmSession.id, sessionId));
      await db
        .update(schema.gmSession)
        .set({
          scene: {
            ...sessRow!.scene,
            explorationClock: {
              elapsedMinutes: 5,
              elapsedSeconds: 300,
              lastAdvanceLabel: "Início da exploração",
              updatedAt: new Date().toISOString(),
            },
          },
        })
        .where(eq(schema.gmSession.id, sessionId));

      // Emite tokens OAuth 2.1 reais para o Jogador (grimório + global) e token legado só de economia
      const playerFull = await completeOAuthFlow({
        cookie: playerCookie,
        clientId: CLIENT_PLAYER,
        requestedScopes: [
          "openid",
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
        globalCharacterIds: [ramzaGlobalId],
        campaignHeroTargets: [{ campaignId, heroId: ramzaHeroId }],
      });
      playerGrimoireToken = playerFull.accessToken;

      // Token legado só de economia (via segundo client dedicado ou consent separado): usaremos client extra
      const legacyClientId = `https://mcp-a2-legacy-${randomUUID().slice(0, 8)}.example/oauth/client.json`;
      await db.insert(schema.oauthClient).values({
        id: randomUUID(),
        clientId: legacyClientId,
        name: "Legacy Economy Client A2",
        redirectUris: [REDIRECT_URI],
        grantTypes: ["authorization_code"],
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
        clientId: legacyClientId,
        resourceId: RESOURCE,
        createdAt: new Date(),
      });
      const legacyFlow = await completeOAuthFlow({
        cookie: playerCookie,
        clientId: legacyClientId,
        requestedScopes: ["openid", "campaign:shop:read", "campaign:shop:write"],
        acceptedScopes: ["campaign:shop:read", "campaign:shop:write"],
        campaignHeroTargets: [{ campaignId, heroId: ramzaHeroId }],
      });
      playerEconomyOnlyToken = legacyFlow.accessToken;
    }, 60_000);

    afterAll(async () => {
      if (!db || !schema) return;
      await db.delete(schema.gmCampaign).where(eq(schema.gmCampaign.id, campaignId)).catch(() => {});
      if (ramzaGlobalId) {
        await db.delete(schema.character).where(eq(schema.character.id, ramzaGlobalId)).catch(() => {});
      }
      for (const cid of [CLIENT_PLAYER, CLIENT_GM]) {
        await db.delete(schema.oauthClient).where(eq(schema.oauthClient.clientId, cid)).catch(() => {});
      }
      for (const uid of [gmUserId, playerUserId, allyUserId]) {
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
    }): Promise<{ accessToken: string }> {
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
      const grantBody = (await grantRes.json()) as { acceptedScopeString?: string };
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
      const tokenBody = (await tokenRes.json()) as { access_token?: string };
      expect(tokenRes.status, JSON.stringify(tokenBody)).toBe(200);
      return { accessToken: tokenBody.access_token! };
    }

    async function callMcpTool(
      token: string,
      name: string,
      args: Record<string, unknown>,
    ): Promise<{
      httpStatus: number;
      isError: boolean;
      data: Record<string, unknown>;
      text: string;
      rawBody: Record<string, unknown>;
    }> {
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
            method: "tools/call",
            params: { name, arguments: args },
          }),
        }),
      );
      const textBody = await res.text();
      let parsed: Record<string, unknown> = {};
      if (textBody.trim().startsWith("{")) {
        parsed = JSON.parse(textBody) as Record<string, unknown>;
      } else {
        const dataLine = textBody
          .split("\n")
          .find((l) => l.startsWith("data:"))
          ?.slice(5)
          .trim();
        if (dataLine) parsed = JSON.parse(dataLine) as Record<string, unknown>;
      }
      const result = parsed.result as
        | {
            isError?: boolean;
            structuredContent?: Record<string, unknown>;
            content?: Array<{ text?: string }>;
          }
        | undefined;
      return {
        httpStatus: res.status,
        isError: Boolean(result?.isError),
        data: result?.structuredContent ?? {},
        text: result?.content?.[0]?.text ?? "",
        rawBody: parsed,
      };
    }

    async function webGetQuote(cookie: string, quoteId: string) {
      const res = await grimoireQuoteRoute.GET(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/grimorio/${quoteId}`, {
          method: "GET",
          headers: { host: "localhost:3000", cookie },
        }),
        { params: Promise.resolve({ quoteId }) },
      );
      return { status: res.status, body: (await res.json()) as Record<string, unknown> };
    }

    async function webPostQuote(
      cookie: string,
      quoteId: string,
      payload: Record<string, unknown>,
    ) {
      const res = await grimoireQuoteRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/grimorio/${quoteId}`, {
          method: "POST",
          headers: {
            host: "localhost:3000",
            "content-type": "application/json",
            cookie,
            origin: ORIGIN,
            "sec-fetch-site": "same-origin",
          },
          body: JSON.stringify(payload),
        }),
        { params: Promise.resolve({ quoteId }) },
      );
      return { status: res.status, body: (await res.json()) as Record<string, unknown> };
    }

    it("1. Feature flag desligada (fail-closed) e fronteiras preservadas (global, inscribe, mixed, edição comum em sessão, legacy token, anti-oráculo)", async () => {
      // 1a. Flag MCP_ANYSPELL_MESA_ENABLED=false -> preview-only, zero cotação executável
      process.env.MCP_ANYSPELL_MESA_ENABLED = "false";
      const flagOff = await callMcpTool(playerGrimoireToken, "preview_character_grimoire_changes", {
        contextType: "gm_hero",
        campaignId,
        heroId: ramzaHeroId,
        expectedRevision: 0,
        operations: [
          {
            action: "prepare-anyspell",
            domainSlotCircle: 3,
            spellId: "shield",
            sourceKind: "scroll",
            sourceInstanceId: shieldScrollId,
          },
        ],
      });
      expect(flagOff.httpStatus).toBe(200);
      expect(flagOff.data.valid).toBe(true);
      expect(flagOff.data.executableViaMcp).toBe(false);
      expect(flagOff.data.quoteId).toBeNull();
      process.env.MCP_ANYSPELL_MESA_ENABLED = "true";

      // 1b. Token legado só de economia falha fechado com 403 insufficient_scope
      const legacyTry = await callMcpTool(
        playerEconomyOnlyToken,
        "preview_character_grimoire_changes",
        {
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
          operations: [
            {
              action: "prepare-anyspell",
              domainSlotCircle: 3,
              spellId: "shield",
              sourceKind: "scroll",
              sourceInstanceId: shieldScrollId,
            },
          ],
        },
      );
      expect(legacyTry.httpStatus).toBe(403);

      // 1c. Edição comum (prepare) durante sessão aberta CONTINUA bloqueada (`blocked_active_state`)!
      const normalEditDuringSession = await callMcpTool(
        playerGrimoireToken,
        "preview_character_grimoire_changes",
        {
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
          operations: [
            {
              action: "prepare",
              spellId: "shield-of-faith",
              slotCircle: 1,
              slotKind: "normal",
              quantity: 1,
            },
          ],
        },
      );
      expect(normalEditDuringSession.data.approvalStatus).toBe("blocked_active_state");
      expect(normalEditDuringSession.data.quoteId).toBeNull();

      // 1d. Global prepare-anyspell CONTINUA preview-only (`quoteId: null`)!
      const [globalRow] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, ramzaGlobalId));
      const globalScroll = globalRow!.build.inventoryInstances!.find((i) =>
        i.itemId.includes("shield"),
      )!;
      const globalAny = await callMcpTool(
        playerGrimoireToken,
        "preview_character_grimoire_changes",
        {
          contextType: "global",
          characterId: ramzaGlobalId,
          expectedRevision: 0,
          operations: [
            {
              action: "prepare-anyspell",
              domainSlotCircle: 3,
              spellId: "shield",
              sourceKind: "scroll",
              sourceInstanceId: globalScroll.instanceId,
            },
          ],
        },
      );
      expect(globalAny.data.executableViaMcp).toBe(false);
      expect(globalAny.data.quoteId).toBeNull();

      // 1e. Lote misto (prepare-anyspell + prepare) rejeitado (`ANYSPELL_MUST_BE_EXCLUSIVE`)
      const mixed = await callMcpTool(playerGrimoireToken, "preview_character_grimoire_changes", {
        contextType: "gm_hero",
        campaignId,
        heroId: ramzaHeroId,
        expectedRevision: 0,
        operations: [
          {
            action: "prepare-anyspell",
            domainSlotCircle: 3,
            spellId: "shield",
            sourceKind: "scroll",
            sourceInstanceId: shieldScrollId,
          },
          {
            action: "prepare",
            spellId: "shield-of-faith",
            slotCircle: 1,
            slotKind: "normal",
            quantity: 1,
          },
        ],
      });
      expect(mixed.isError).toBe(true);
      expect((mixed.data.errors as Array<{ code: string }>)[0]?.code).toBe(
        "ANYSPELL_MUST_BE_EXCLUSIVE",
      );

      // 1f. Círculo errado (3º arcano em Anyspell 3º; 6º arcano em Anyspell Maior 6º) bloqueado
      const wrongCircle3 = await callMcpTool(
        playerGrimoireToken,
        "preview_character_grimoire_changes",
        {
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
          operations: [
            {
              action: "prepare-anyspell",
              domainSlotCircle: 3,
              spellId: "haste",
              sourceKind: "scroll",
              sourceInstanceId: hasteScrollId,
            },
          ],
        },
      );
      expect(wrongCircle3.isError).toBe(true);
      expect(wrongCircle3.data.quoteId).toBeNull();

      const wrongCircle6 = await callMcpTool(
        playerGrimoireToken,
        "preview_character_grimoire_changes",
        {
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
          operations: [
            {
              action: "prepare-anyspell",
              domainSlotCircle: 6,
              spellId: "chain-lightning",
              sourceKind: "scroll",
              sourceInstanceId: chainLightningScrollId,
            },
          ],
        },
      );
      expect(wrongCircle6.isError).toBe(true);
      expect(wrongCircle6.data.quoteId).toBeNull();

      // 1g. Anti-oráculo para pergaminho não identificado (match vs miss retornam erro idêntico)
      const unidMatch = await callMcpTool(
        playerGrimoireToken,
        "preview_character_grimoire_changes",
        {
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
          operations: [
            {
              action: "prepare-anyspell",
              domainSlotCircle: 3,
              spellId: "mage-armor",
              sourceKind: "scroll",
              sourceInstanceId: unidentifiedScrollId,
            },
          ],
        },
      );
      const unidMiss = await callMcpTool(
        playerGrimoireToken,
        "preview_character_grimoire_changes",
        {
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
          operations: [
            {
              action: "prepare-anyspell",
              domainSlotCircle: 3,
              spellId: "shield",
              sourceKind: "scroll",
              sourceInstanceId: unidentifiedScrollId,
            },
          ],
        },
      );
      expect(unidMatch.isError).toBe(true);
      expect(unidMiss.isError).toBe(true);
      expect((unidMatch.data.errors as Array<{ message: string }>)[0]?.message).toBe(
        (unidMiss.data.errors as Array<{ message: string }>)[0]?.message,
      );
      expect(JSON.stringify(unidMatch.data)).not.toContain("Armadura Arcana");
    });

    it("2. Fluxo completo Jogador + Mestre (dupla aprovação, privacidade anti-vazamento, +900s atômico, idempotência e isolamento total)", async () => {
      const [sessBefore] = await db
        .select()
        .from(schema.gmSession)
        .where(eq(schema.gmSession.id, sessionId));
      const [globalBefore] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, ramzaGlobalId));
      const [heroBefore] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, ramzaHeroId));

      // 2a. Jogador gera prévia de Anyspell 3º -> shield (automatizada)
      const prev = await callMcpTool(playerGrimoireToken, "preview_character_grimoire_changes", {
        contextType: "gm_hero",
        campaignId,
        heroId: ramzaHeroId,
        expectedRevision: 0,
        sessionId,
        expectedSessionRevision: sessBefore!.revision,
        operations: [
          {
            action: "prepare-anyspell",
            domainSlotCircle: 3,
            spellId: "shield",
            sourceKind: "scroll",
            sourceInstanceId: shieldScrollId,
          },
        ],
      });
      expect(prev.httpStatus).toBe(200);
      expect(prev.isError).toBe(false);
      expect(prev.data.executableViaMcp).toBe(true);
      const quoteId = String(prev.data.quoteId);
      const previewHash = String(prev.data.previewHash);
      expect(quoteId).toMatch(/^[0-9a-f-]{36}$/);
      expect(previewHash).toMatch(/^[0-9a-f]{64}$/);

      // Privacidade: preview mostra efeito do próprio Ramza, e SÓ contagem agregada da Aliada (ZERO vazamento do segredo!)
      const serializedPrev = JSON.stringify(prev.data);
      expect(serializedPrev).toContain("Escudo da Fé");
      expect(serializedPrev).not.toContain("SegredoArcanoDaAliada");
      expect(serializedPrev).not.toContain("Armadura Arcana Longa");
      const sessCtx = prev.data.sessionContext as {
        clockBeforeSeconds: number;
        clockAfterSeconds: number;
        partyImpact: {
          casterExpiringEffectLabels: string[];
          otherHeroesCount: number;
          otherHeroesExpiringEffectsTotal: number;
        };
      };
      expect(sessCtx.clockBeforeSeconds).toBe(300);
      expect(sessCtx.clockAfterSeconds).toBe(1200);
      expect(sessCtx.partyImpact.casterExpiringEffectLabels).toContain("Escudo da Fé");
      expect(sessCtx.partyImpact.otherHeroesCount).toBe(1);
      expect(sessCtx.partyImpact.otherHeroesExpiringEffectsTotal).toBe(1);

      // 2b. Tentativa de execução sem aprovação falha fechado (APPROVAL_REQUIRED)
      const execBeforeApproval = await callMcpTool(
        playerGrimoireToken,
        "execute_character_grimoire_changes",
        {
          quoteId,
          previewHash,
          idempotencyKey: "a2-exec-001",
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
          sessionId,
          expectedSessionRevision: sessBefore!.revision,
        },
      );
      expect(execBeforeApproval.isError).toBe(true);
      expect(execBeforeApproval.data.errorCode).toBe("APPROVAL_REQUIRED");
      expect(execBeforeApproval.data.sheetApproved).toBe(false);
      expect(execBeforeApproval.data.gmTimeApproved).toBe(false);

      // 2c. IDOR: terceira conta (Aliada) recebe 404 em GET e POST!
      const allyGet = await webGetQuote(allyCookie, quoteId);
      expect(allyGet.status).toBe(404);
      const allyPost = await webPostQuote(allyCookie, quoteId, { action: "approve_gm_time" });
      expect(allyPost.status).toBe(404);

      // 2d. Separação de papéis:
      // Jogador não-GM tentando aprovar tempo GM -> 403!
      const playerSpoofGm = await webPostQuote(playerCookie, quoteId, { action: "approve_gm_time" });
      expect(playerSpoofGm.status).toBe(403);
      // Mestre tentando aprovar ficha do jogador (`action: "approve"`) -> 403!
      const gmSpoofPlayer = await webPostQuote(gmCookie, quoteId, { action: "approve" });
      expect(gmSpoofPlayer.status).toBe(403);

      // 2e. Jogador aprova a própria ficha (`approve`) -> status continua `pending_approval`!
      const playerApprove = await webPostQuote(playerCookie, quoteId, { action: "approve" });
      expect(playerApprove.status).toBe(200);
      expect(playerApprove.body.status).toBe("pending_approval");
      expect(playerApprove.body.sheetApproved).toBe(true);
      expect(playerApprove.body.gmTimeApproved).toBe(false);

      // Jogador tentando `approve_and_execute` antes do Mestre -> 409!
      const playerPrematureExec = await webPostQuote(playerCookie, quoteId, {
        action: "approve_and_execute",
      });
      expect(playerPrematureExec.status).toBe(409);

      // MCP execute com só 1 de 2 aprovações continua bloqueado (`APPROVAL_REQUIRED`)!
      const execHalfApproved = await callMcpTool(
        playerGrimoireToken,
        "execute_character_grimoire_changes",
        {
          quoteId,
          previewHash,
          idempotencyKey: "a2-exec-001",
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
          sessionId,
          expectedSessionRevision: sessBefore!.revision,
        },
      );
      expect(execHalfApproved.isError).toBe(true);
      expect(execHalfApproved.data.errorCode).toBe("APPROVAL_REQUIRED");
      expect(execHalfApproved.data.sheetApproved).toBe(true);
      expect(execHalfApproved.data.gmTimeApproved).toBe(false);

      // 2f. Mestre vê a pendência em GET /api/mesa/conexoes-ia (`pendingGmTimeGrimoireQuotes`)
      const gmOverviewRes = await conexoesRoute.GET(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia`, {
          method: "GET",
          headers: { host: "localhost:3000", cookie: gmCookie },
        }),
      );
      expect(gmOverviewRes.status).toBe(200);
      const gmOverview = (await gmOverviewRes.json()) as {
        pendingGmTimeGrimoireQuotes: Array<{ quoteId: string; sheetApproved: boolean; gmTimeApproved: boolean }>;
      };
      const pendingItem = gmOverview.pendingGmTimeGrimoireQuotes.find((q) => q.quoteId === quoteId);
      expect(pendingItem).toBeDefined();
      expect(pendingItem?.sheetApproved).toBe(true);
      expect(pendingItem?.gmTimeApproved).toBe(false);

      // Mestre lê a cotação (GET) e aprova +15 min (`approve_gm_time`) -> status vira `approved`!
      const gmGet = await webGetQuote(gmCookie, quoteId);
      expect(gmGet.status).toBe(200);
      expect(gmGet.body.viewerRole).toBe("campaign_gm_time_approver");
      expect(gmGet.body.canApproveGmTime).toBe(true);
      expect(gmGet.body.canExecuteOnThisApproval).toBe(true);
      expect(JSON.stringify(gmGet.body)).not.toContain("SegredoArcanoDaAliada");

      const gmApprove = await webPostQuote(gmCookie, quoteId, { action: "approve_gm_time" });
      expect(gmApprove.status).toBe(200);
      expect(gmApprove.body.status).toBe("approved");
      expect(gmApprove.body.sheetApproved).toBe(true);
      expect(gmApprove.body.gmTimeApproved).toBe(true);

      // 2g. MCP executa atomicamente!
      const execOk = await callMcpTool(
        playerGrimoireToken,
        "execute_character_grimoire_changes",
        {
          quoteId,
          previewHash,
          idempotencyKey: "a2-exec-001",
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
          sessionId,
          expectedSessionRevision: sessBefore!.revision,
        },
      );
      expect(execOk.httpStatus).toBe(200);
      expect(execOk.isError).toBe(false);
      expect(execOk.data.executed).toBe(true);
      expect(execOk.data.executionMode).toBe("mesa_anyspell");
      expect(execOk.data.previousClockSeconds).toBe(300);
      expect(execOk.data.nextClockSeconds).toBe(1200);
      expect(execOk.data.newSessionRevision).toBe(sessBefore!.revision + 1);
      expect(execOk.data.affectedHeroCount).toBe(2);

      // Confirma estado real no PostgreSQL!
      const [sessAfter] = await db
        .select()
        .from(schema.gmSession)
        .where(eq(schema.gmSession.id, sessionId));
      expect(sessAfter!.revision).toBe(sessBefore!.revision + 1);
      expect(sessAfter!.scene.explorationClock?.elapsedSeconds).toBe(1200);

      const [heroAfter] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, ramzaHeroId));
      // Build permanente e revisão do herói 100% intocados (sem consumo de scroll, ouro, XP ou descanso!)
      expect(heroAfter!.revision).toBe(heroBefore!.revision);
      expect(JSON.stringify(heroAfter!.build)).toBe(JSON.stringify(heroBefore!.build));
      expect(heroAfter!.vitals.spentPreparedEntryIds).toEqual(["prep:cleric:1:1:bless"]);
      expect(heroAfter!.vitals.anyspellPreparations?.["prep:cleric:3:dom:anyspell"]?.arcaneSpellId).toBe(
        "shield",
      );
      expect(
        heroAfter!.vitals.anyspellPreparations?.["prep:cleric:3:dom:anyspell"]?.requiresManualAdjudication,
      ).toBe(false);
      // Efeito curto do Ramza expirou; efeito longo ficou em 1200 - 150 = 1050 rodadas!
      expect(heroAfter!.vitals.activeEffects?.map((e) => e.id)).toEqual(["eff-ramza-long"]);
      expect(heroAfter!.vitals.activeEffects?.[0]?.remainingRounds).toBe(1050);

      // Aliada teve tick 1× de +900s (efeito curto expirou; longo 1050 rodadas)!
      const [allyAfter] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, allyHeroId));
      expect(allyAfter!.vitals.activeEffects?.map((e) => e.id)).toEqual(["eff-ally-long"]);
      expect(allyAfter!.vitals.activeEffects?.[0]?.remainingRounds).toBe(1050);

      // Ficha global homônima 100% isolada e intocada!
      const [globalAfter] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, ramzaGlobalId));
      expect(JSON.stringify(globalAfter!.build)).toBe(JSON.stringify(globalBefore!.build));

      // Evento público + gm_command gravados 1× com auditoria MCP + gmTimeApprovedByUserId!
      const events = await db
        .select()
        .from(schema.gmEvent)
        .where(eq(schema.gmEvent.sessionId, sessionId));
      const anyspellEvents = events.filter((e) => e.summary.includes("[Anyspell · 15 min]"));
      expect(anyspellEvents).toHaveLength(1);
      expect(anyspellEvents[0]?.payload?.auditOrigin).toBe("mcp");
      expect(anyspellEvents[0]?.payload?.gmTimeApprovedByUserId).toBe(gmUserId);

      // 2h. Replay idempotente (mesma chave e chave nova na mesma cotação) -> ZERO segundo +900s!
      const replaySameKey = await callMcpTool(
        playerGrimoireToken,
        "execute_character_grimoire_changes",
        {
          quoteId,
          previewHash,
          idempotencyKey: "a2-exec-001",
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
          sessionId,
          expectedSessionRevision: sessBefore!.revision,
        },
      );
      expect(replaySameKey.isError).toBe(false);
      expect(replaySameKey.data.idempotentReplay).toBe(true);

      const conflictSameKey = await callMcpTool(
        playerGrimoireToken,
        "execute_character_grimoire_changes",
        {
          quoteId,
          previewHash,
          idempotencyKey: "a2-exec-001",
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
          sessionId,
          expectedSessionRevision: sessBefore!.revision + 99,
        },
      );
      expect(conflictSameKey.isError).toBe(true);

      const replayNewKey = await callMcpTool(
        playerGrimoireToken,
        "execute_character_grimoire_changes",
        {
          quoteId,
          previewHash,
          idempotencyKey: "a2-exec-001-retry",
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
          sessionId,
          expectedSessionRevision: sessBefore!.revision,
        },
      );
      expect(replayNewKey.isError).toBe(false);
      expect(replayNewKey.data.idempotentReplay).toBe(true);

      // Confirma que o relógio NÃO avançou novamente!
      const [sessAfterReplay] = await db
        .select()
        .from(schema.gmSession)
        .where(eq(schema.gmSession.id, sessionId));
      expect(sessAfterReplay!.scene.explorationClock?.elapsedSeconds).toBe(1200);

      // Tentar preparar novamente no mesmo slot 3º na mesma época -> bloqueado!
      const duplicateSameEpoch = await callMcpTool(
        playerGrimoireToken,
        "preview_character_grimoire_changes",
        {
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
          operations: [
            {
              action: "prepare-anyspell",
              domainSlotCircle: 3,
              spellId: "shield",
              sourceKind: "scroll",
              sourceInstanceId: shieldScrollId,
            },
          ],
        },
      );
      expect(duplicateSameEpoch.isError).toBe(true);
    });

    it("3. Anyspell Maior (6º -> magia manual arcane-eye) com Mestre autorizado + 2 checkboxes obrigatórios + revogação imediata", async () => {
      // 3a. Sem gm_hero_grimoire_permission, o Mestre NÃO pode obter grant nem acessar herói de terceiro!
      const verifierNoPerm = randomBytes(32).toString("base64url");
      const authNoPermUrl = new URL(`${ORIGIN}/api/auth/oauth2/authorize`);
      authNoPermUrl.searchParams.set("response_type", "code");
      authNoPermUrl.searchParams.set("client_id", CLIENT_GM);
      authNoPermUrl.searchParams.set("redirect_uri", REDIRECT_URI);
      authNoPermUrl.searchParams.set("scope", "openid campaign:grimoire:read campaign:grimoire:write");
      authNoPermUrl.searchParams.set("resource", RESOURCE);
      authNoPermUrl.searchParams.set("code_challenge", pkceChallenge(verifierNoPerm));
      authNoPermUrl.searchParams.set("code_challenge_method", "S256");
      authNoPermUrl.searchParams.set("state", randomBytes(12).toString("base64url"));
      authNoPermUrl.searchParams.set("prompt", "consent");
      const authNoPermRes = await authRoutes.GET(
        new Request(authNoPermUrl.toString(), { method: "GET", headers: { cookie: gmCookie } }),
      );
      expect(authNoPermRes.status).toBe(302);
      const signedNoPerm = extractSignedQueryFromUrl(authNoPermRes.headers.get("location") ?? "");
      const gmConsentDenied = await consentRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/consent`, {
          method: "POST",
          headers: {
            host: "localhost:3000",
            "content-type": "application/json",
            cookie: gmCookie,
            origin: ORIGIN,
            "sec-fetch-site": "same-origin",
          },
          body: JSON.stringify({
            oauthQuery: signedNoPerm,
            campaignIds: [],
            globalCharacterIds: [],
            campaignHeroTargets: [{ campaignId, heroId: ramzaHeroId }],
            scopes: ["campaign:grimoire:read", "campaign:grimoire:write"],
            ttlDays: 30,
          }),
        }),
      );
      expect(gmConsentDenied.status).toBe(403);

      // 3b. Dono concede gm_hero_grimoire_permission (read + write) ao Mestre
      const grantPermRes = await heroPermRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/hero-permissions`, {
          method: "POST",
          headers: {
            host: "localhost:3000",
            "content-type": "application/json",
            cookie: playerCookie,
            origin: ORIGIN,
            "sec-fetch-site": "same-origin",
          },
          body: JSON.stringify({
            action: "grant",
            domain: "grimoire",
            campaignId,
            heroId: ramzaHeroId,
            allowRead: true,
            allowWrite: true,
            ttlDays: 30,
          }),
        }),
      );
      expect(grantPermRes.status).toBe(200);
      const permId = ((await grantPermRes.json()) as { id: string }).id;

      const gmAuthFlow = await completeOAuthFlow({
        cookie: gmCookie,
        clientId: CLIENT_GM,
        requestedScopes: ["openid", "campaign:grimoire:read", "campaign:grimoire:write"],
        acceptedScopes: ["campaign:grimoire:read", "campaign:grimoire:write"],
        campaignHeroTargets: [{ campaignId, heroId: ramzaHeroId }],
      });
      gmGrimoireToken = gmAuthFlow.accessToken;

      // 3c. Mestre gera prévia de Anyspell Maior (6º -> arcane-eye 4º arcano manual/reference!)
      const prev6 = await callMcpTool(gmGrimoireToken, "preview_character_grimoire_changes", {
        contextType: "gm_hero",
        campaignId,
        heroId: ramzaHeroId,
        expectedRevision: 0,
        operations: [
          {
            action: "prepare-anyspell",
            domainSlotCircle: 6,
            spellId: "arcane-eye",
            sourceKind: "scroll",
            sourceInstanceId: arcaneEyeScrollId,
          },
        ],
      });
      expect(prev6.isError).toBe(false);
      expect(prev6.data.executableViaMcp).toBe(true);
      const quoteId = String(prev6.data.quoteId);
      const anyspellDiff = (prev6.data.anyspellDiffs as Array<Record<string, unknown>>)[0]!;
      expect(anyspellDiff.runtimeExecutable).toBe(false);
      expect(Number(anyspellDiff.arcaneSpellFailurePercent)).toBeGreaterThan(0);

      // GET como Mestre iniciador mostra viewerRole="principal_gm_dual" e canDualApprove=true
      const gmGet = await webGetQuote(gmCookie, quoteId);
      expect(gmGet.status).toBe(200);
      expect(gmGet.body.viewerRole).toBe("principal_gm_dual");
      expect(gmGet.body.canDualApprove).toBe(true);

      // Tentar approve_dual_and_execute SEM marcar ambos checkboxes -> 400!
      const missingCheckbox = await webPostQuote(gmCookie, quoteId, {
        action: "approve_dual_and_execute",
        confirmSheetApproval: true,
        confirmGmTimeApproval: false,
      });
      expect(missingCheckbox.status).toBe(400);

      // Permission expires after the exact owner grant has been locked, while the
      // session remains locked. The dual approval AND command must roll back together.
      const [permission] = await db.select().from(schema.gmHeroGrimoirePermission).where(eq(schema.gmHeroGrimoirePermission.id, permId));
      expect(permission).toBeDefined();
      const [beforePermissionRace] = await db.select().from(schema.gmSession).where(eq(schema.gmSession.id, sessionId));
      await db.update(schema.gmHeroGrimoirePermission).set({ expiresAt: new Date(Date.now() + 1200) }).where(eq(schema.gmHeroGrimoirePermission.id, permId));
      try {
        let release!: () => void;
        let locked!: () => void;
        const held = new Promise<void>((resolve) => { locked = resolve; });
        const releaseGate = new Promise<void>((resolve) => { release = resolve; });
        const holder = db.transaction(async (tx) => {
          await tx.select().from(schema.gmSession).where(eq(schema.gmSession.id, sessionId)).for("update");
          locked();
          await releaseGate;
        });
        await held;
        const pending = webPostQuote(gmCookie, quoteId, { action: "approve_dual_and_execute", confirmSheetApproval: true, confirmGmTimeApproval: true });
        try { await new Promise((resolve) => setTimeout(resolve, 1500)); } finally { release(); }
        await holder;
        expect((await pending).status).toBe(403);
        const [afterPermissionRace] = await db.select().from(schema.gmSession).where(eq(schema.gmSession.id, sessionId));
        const [afterQuote] = await db.select().from(schema.mcpGrimoireQuote).where(eq(schema.mcpGrimoireQuote.id, quoteId));
        expect(afterPermissionRace!.revision).toBe(beforePermissionRace!.revision);
        expect(afterPermissionRace!.scene.explorationClock).toEqual(beforePermissionRace!.scene.explorationClock);
        expect(afterQuote!.status).toBe("pending_approval");
        expect(afterQuote!.approvedAt).toBeNull();
        expect(afterQuote!.gmTimeApprovedAt).toBeNull();
      } finally {
        await db.update(schema.gmHeroGrimoirePermission).set({ expiresAt: permission!.expiresAt }).where(eq(schema.gmHeroGrimoirePermission.id, permId));
      }

      // Com AMBOS checkboxes marcados -> executa atomicamente (+900s: 1200s -> 2100s)!
      const dualExec = await webPostQuote(gmCookie, quoteId, {
        action: "approve_dual_and_execute",
        confirmSheetApproval: true,
        confirmGmTimeApproval: true,
      });
      expect(dualExec.status).toBe(200);
      expect(dualExec.body.status).toBe("executed");

      const [sessAfter6] = await db
        .select()
        .from(schema.gmSession)
        .where(eq(schema.gmSession.id, sessionId));
      expect(sessAfter6!.scene.explorationClock?.elapsedSeconds).toBe(2100);

      const [heroAfter6] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, ramzaHeroId));
      const prep6 = heroAfter6!.vitals.anyspellPreparations?.["prep:cleric:6:dom:anyspell-greater"];
      expect(prep6?.arcaneSpellId).toBe("arcane-eye");
      expect(prep6?.requiresManualAdjudication).toBe(true);

      // 3d. Nova época (simulando descanso longo da mesa) + cotação aberta do GM -> revogação imediata pelo dono rejeita a cotação!
      await db
        .update(schema.gmHero)
        .set({
          vitals: {
            ...heroAfter6!.vitals,
            anyspellPreparations: {},
            spellRestEpoch: 2,
          },
        })
        .where(eq(schema.gmHero.id, ramzaHeroId));

      const prevForRevoke = await callMcpTool(
        gmGrimoireToken,
        "preview_character_grimoire_changes",
        {
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
          operations: [
            {
              action: "prepare-anyspell",
              domainSlotCircle: 3,
              spellId: "shield",
              sourceKind: "scroll",
              sourceInstanceId: shieldScrollId,
            },
          ],
        },
      );
      expect(prevForRevoke.isError).toBe(false);
      const revokedQuoteId = String(prevForRevoke.data.quoteId);
      const revokedPreviewHash = String(prevForRevoke.data.previewHash);

      const revokePermRes = await heroPermRoute.POST(
        new Request(`${ORIGIN}/api/mesa/conexoes-ia/hero-permissions`, {
          method: "POST",
          headers: {
            host: "localhost:3000",
            "content-type": "application/json",
            cookie: playerCookie,
            origin: ORIGIN,
            "sec-fetch-site": "same-origin",
          },
          body: JSON.stringify({
            action: "revoke",
            domain: "grimoire",
            permissionId: permId,
          }),
        }),
      );
      expect(revokePermRes.status).toBe(200);

      // Cotação aberta do GM foi rejeitada automaticamente e execução MCP falha fechado!
      const [revokedQuoteRow] = await db
        .select()
        .from(schema.mcpGrimoireQuote)
        .where(eq(schema.mcpGrimoireQuote.id, revokedQuoteId));
      expect(revokedQuoteRow?.status).toBe("rejected");

      const execAfterRevoke = await callMcpTool(
        gmGrimoireToken,
        "execute_character_grimoire_changes",
        {
          quoteId: revokedQuoteId,
          previewHash: revokedPreviewHash,
          idempotencyKey: "a2-revoked-001",
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
        },
      );
      expect(execAfterRevoke.isError).toBe(true);
    });

    it("4. Rejeição, Drift (buff de aliado / relógio / GM rebaixado) e Gates de estado (pausa, 2 sessões, lobby, lease)", async () => {
      // 4a. Rejeição pelo Mestre deixa relógio intocado
      const [sessStart] = await db
        .select()
        .from(schema.gmSession)
        .where(eq(schema.gmSession.id, sessionId));
      const clockStart = sessStart!.scene.explorationClock?.elapsedSeconds ?? 0;

      const prevReject = await callMcpTool(
        playerGrimoireToken,
        "preview_character_grimoire_changes",
        {
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
          operations: [
            {
              action: "prepare-anyspell",
              domainSlotCircle: 3,
              spellId: "shield",
              sourceKind: "scroll",
              sourceInstanceId: shieldScrollId,
            },
          ],
        },
      );
      const rejectQuoteId = String(prevReject.data.quoteId);
      const rejectPreviewHash = String(prevReject.data.previewHash);

      const gmReject = await webPostQuote(gmCookie, rejectQuoteId, { action: "reject" });
      expect(gmReject.status).toBe(200);
      expect(gmReject.body.status).toBe("rejected");

      const execRejected = await callMcpTool(
        playerGrimoireToken,
        "execute_character_grimoire_changes",
        {
          quoteId: rejectQuoteId,
          previewHash: rejectPreviewHash,
          idempotencyKey: "a2-rejected-001",
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
        },
      );
      expect(execRejected.isError).toBe(true);
      expect(execRejected.data.errorCode).toBe("QUOTE_REJECTED");

      // 4b. Drift de buff no aliado invalida cotação como stale (409)!
      const prevDrift = await callMcpTool(
        playerGrimoireToken,
        "preview_character_grimoire_changes",
        {
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
          operations: [
            {
              action: "prepare-anyspell",
              domainSlotCircle: 3,
              spellId: "shield",
              sourceKind: "scroll",
              sourceInstanceId: shieldScrollId,
            },
          ],
        },
      );
      const driftQuoteId = String(prevDrift.data.quoteId);
      const driftPreviewHash = String(prevDrift.data.previewHash);
      expect((await webPostQuote(playerCookie, driftQuoteId, { action: "approve" })).status).toBe(200);
      expect((await webPostQuote(gmCookie, driftQuoteId, { action: "approve_gm_time" })).status).toBe(200);

      // Aliada recebe novo efeito nos vitals depois da aprovação!
      const [allyNow] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, allyHeroId));
      await db
        .update(schema.gmHero)
        .set({
          vitals: {
            ...allyNow!.vitals,
            activeEffects: [
              ...(allyNow!.vitals.activeEffects ?? []),
              {
                id: "eff-ally-new-drift",
                effectSpecId: "spell:haste",
                label: "Buff Novo Pós-Cotação",
                appliedRound: 1,
                conditions: [],
                durationKind: "rounds",
                durationRounds: 10,
                remainingRounds: 10,
              },
            ],
          },
        })
        .where(eq(schema.gmHero.id, allyHeroId));

      const execAfterAllyDrift = await callMcpTool(
        playerGrimoireToken,
        "execute_character_grimoire_changes",
        {
          quoteId: driftQuoteId,
          previewHash: driftPreviewHash,
          idempotencyKey: "a2-drift-001",
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
        },
      );
      expect(execAfterAllyDrift.isError).toBe(true);
      const [driftQuoteRow] = await db
        .select()
        .from(schema.mcpGrimoireQuote)
        .where(eq(schema.mcpGrimoireQuote.id, driftQuoteId));
      expect(driftQuoteRow?.status).toBe("stale");

      // 4c. GM aprovador rebaixado para `player` antes da execução -> bloqueado (`ROLE_REVOKED`)!
      const prevDemote = await callMcpTool(
        playerGrimoireToken,
        "preview_character_grimoire_changes",
        {
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
          operations: [
            {
              action: "prepare-anyspell",
              domainSlotCircle: 3,
              spellId: "shield",
              sourceKind: "scroll",
              sourceInstanceId: shieldScrollId,
            },
          ],
        },
      );
      const demoteQuoteId = String(prevDemote.data.quoteId);
      const demotePreviewHash = String(prevDemote.data.previewHash);
      expect((await webPostQuote(playerCookie, demoteQuoteId, { action: "approve" })).status).toBe(200);
      expect((await webPostQuote(gmCookie, demoteQuoteId, { action: "approve_gm_time" })).status).toBe(200);

      await db
        .update(schema.gmMember)
        .set({ role: "player" })
        .where(and(eq(schema.gmMember.campaignId, campaignId), eq(schema.gmMember.userId, gmUserId)));
      try {
        const execAfterDemote = await callMcpTool(
          playerGrimoireToken,
          "execute_character_grimoire_changes",
          {
            quoteId: demoteQuoteId,
            previewHash: demotePreviewHash,
            idempotencyKey: "a2-demote-001",
            contextType: "gm_hero",
            campaignId,
            heroId: ramzaHeroId,
            expectedRevision: 0,
          },
        );
        expect(execAfterDemote.isError).toBe(true);
      } finally {
        await db
          .update(schema.gmMember)
          .set({ role: "gm" })
          .where(and(eq(schema.gmMember.campaignId, campaignId), eq(schema.gmMember.userId, gmUserId)));
      }

      // 4d. Sessão pausada -> bloqueado!
      await db
        .update(schema.gmSession)
        .set({ phase: "paused", pausedReason: "Intervalo" })
        .where(eq(schema.gmSession.id, sessionId));
      try {
        const prevPaused = await callMcpTool(
          playerGrimoireToken,
          "preview_character_grimoire_changes",
          {
            contextType: "gm_hero",
            campaignId,
            heroId: ramzaHeroId,
            expectedRevision: 0,
            operations: [
              {
                action: "prepare-anyspell",
                domainSlotCircle: 3,
                spellId: "shield",
                sourceKind: "scroll",
                sourceInstanceId: shieldScrollId,
              },
            ],
          },
        );
        expect(prevPaused.data.executableViaMcp).toBe(false);
        expect(prevPaused.data.quoteId).toBeNull();
      } finally {
        await db
          .update(schema.gmSession)
          .set({ phase: "scene", pausedReason: null })
          .where(eq(schema.gmSession.id, sessionId));
      }

      // 4e. 2 sessões abertas simultaneamente -> AMBIGUOUS_OPEN_SESSIONS (fail-closed)!
      const secondSessId = randomUUID();
      await db.insert(schema.gmSession).values({
        id: secondSessId,
        campaignId,
        openedBy: gmUserId,
        title: "Sessão Duplicada Ambígua",
        phase: "scene",
        revision: 0,
        scene: sessStart!.scene,
        updatedAt: new Date(),
      });
      try {
        const prevAmbig = await callMcpTool(
          playerGrimoireToken,
          "preview_character_grimoire_changes",
          {
            contextType: "gm_hero",
            campaignId,
            heroId: ramzaHeroId,
            expectedRevision: 0,
            operations: [
              {
                action: "prepare-anyspell",
                domainSlotCircle: 3,
                spellId: "shield",
                sourceKind: "scroll",
                sourceInstanceId: shieldScrollId,
              },
            ],
          },
        );
        expect(prevAmbig.data.executableViaMcp).toBe(false);
        expect(prevAmbig.data.quoteId).toBeNull();
      } finally {
        await db.delete(schema.gmSession).where(eq(schema.gmSession.id, secondSessId));
      }

      // 4f. Lobby aberto vinculado ao herói -> bloqueado!
      const lobbyId = randomUUID();
      await db.insert(schema.lobby).values({
        id: lobbyId,
        code: `A2${randomUUID().slice(0, 6).toUpperCase()}`,
        hostId: playerUserId,
        status: "open",
        difficulty: "adventurer",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await db.insert(schema.lobbyPlayer).values({
        lobbyId,
        userId: playerUserId,
        characterId: null,
        heroSourceKind: "campaign-hero",
        gmCampaignId: campaignId,
        gmHeroId: ramzaHeroId,
        ready: true,
        joinedAt: new Date(),
      });
      try {
        const prevLobby = await callMcpTool(
          playerGrimoireToken,
          "preview_character_grimoire_changes",
          {
            contextType: "gm_hero",
            campaignId,
            heroId: ramzaHeroId,
            expectedRevision: 0,
            operations: [
              {
                action: "prepare-anyspell",
                domainSlotCircle: 3,
                spellId: "shield",
                sourceKind: "scroll",
                sourceInstanceId: shieldScrollId,
              },
            ],
          },
        );
        expect(prevLobby.data.executableViaMcp).toBe(false);
        expect(prevLobby.data.quoteId).toBeNull();
      } finally {
        await db.delete(schema.lobby).where(eq(schema.lobby.id, lobbyId));
      }

      // 4g. Arena persistente ativa vinculada ao herói -> bloqueado!
      const arenaId = randomUUID();
      const [ramzaHeroRow] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, ramzaHeroId));
      await db.insert(schema.arena).values({
        id: arenaId,
        mode: "multiplayer",
        status: "active",
        progressionPolicy: "legacy-persistent",
        stage: 1,
        seed: 42,
        title: "Arena Ativa Bloqueadora A2",
        combat: {} as unknown as import("@/lib/rules/types").CombatState,
        actionLog: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await db.insert(schema.arenaParticipant).values({
        arenaId,
        userId: playerUserId,
        characterId: null,
        instanceId: ramzaHeroId,
        sourceKind: "campaign-hero",
        sourceCampaignId: campaignId,
        sourceGmHeroId: ramzaHeroId,
        buildSnapshot: ramzaHeroRow!.build,
      });
      try {
        const prevArena = await callMcpTool(
          playerGrimoireToken,
          "preview_character_grimoire_changes",
          {
            contextType: "gm_hero",
            campaignId,
            heroId: ramzaHeroId,
            expectedRevision: 0,
            operations: [
              {
                action: "prepare-anyspell",
                domainSlotCircle: 3,
                spellId: "shield",
                sourceKind: "scroll",
                sourceInstanceId: shieldScrollId,
              },
            ],
          },
        );
        expect(prevArena.data.executableViaMcp).toBe(false);
        expect(prevArena.data.quoteId).toBeNull();
      } finally {
        await db.delete(schema.arena).where(eq(schema.arena.id, arenaId));
      }

      // Relógio permaneceu rigorosamente inalterado durante todos os cenários bloqueados!
      const [sessEnd] = await db
        .select()
        .from(schema.gmSession)
        .where(eq(schema.gmSession.id, sessionId));
      expect(sessEnd!.scene.explorationClock?.elapsedSeconds).toBe(clockStart);
    });

    it("TTL A2: autorização de tempo expirada enquanto aguarda locks não altera a Mesa", async () => {
      const { lockGmCampaignEconomyTx } = await import("@/lib/server/economy-locks");
      const [before] = await db.select().from(schema.gmSession).where(eq(schema.gmSession.id, sessionId));
      const [heroBefore] = await db.select().from(schema.gmHero).where(eq(schema.gmHero.id, ramzaHeroId));
      const eventsBefore = await db.select().from(schema.gmEvent).where(eq(schema.gmEvent.sessionId, sessionId));
      const preview = await callMcpTool(playerGrimoireToken, "preview_character_grimoire_changes", {
        contextType: "gm_hero", campaignId, heroId: ramzaHeroId, expectedRevision: 0,
        operations: [{ action: "prepare-anyspell", domainSlotCircle: 3, spellId: "shield", sourceKind: "scroll", sourceInstanceId: shieldScrollId }],
      });
      expect(preview.isError).toBe(false);
      const quoteId = String(preview.data.quoteId);
      expect((await webPostQuote(playerCookie, quoteId, { action: "approve" })).status).toBe(200);
      await db.update(schema.mcpGrimoireQuote).set({ expiresAt: new Date(Date.now() + 800) }).where(eq(schema.mcpGrimoireQuote.id, quoteId));
      let release!: () => void;
      let locked!: () => void;
      const held = new Promise<void>((resolve) => { locked = resolve; });
      const releaseGate = new Promise<void>((resolve) => { release = resolve; });
      const holder = db.transaction(async (tx) => {
        await lockGmCampaignEconomyTx(tx, campaignId);
        locked();
        await releaseGate;
      });
      await held;
      const pending = webPostQuote(gmCookie, quoteId, { action: "approve_gm_time_and_execute" });
      try { await new Promise((resolve) => setTimeout(resolve, 1100)); } finally { release(); }
      await holder;
      expect((await pending).status).toBe(409);
      const [after] = await db.select().from(schema.gmSession).where(eq(schema.gmSession.id, sessionId));
      const [heroAfter] = await db.select().from(schema.gmHero).where(eq(schema.gmHero.id, ramzaHeroId));
      const [quoteAfter] = await db.select().from(schema.mcpGrimoireQuote).where(eq(schema.mcpGrimoireQuote.id, quoteId));
      expect(after!.revision).toBe(before!.revision);
      expect(after!.scene.explorationClock).toEqual(before!.scene.explorationClock);
      expect(heroAfter!.vitals).toEqual(heroBefore!.vitals);
      expect(quoteAfter!.status).not.toBe("executed");
      expect(await db.select().from(schema.gmEvent).where(eq(schema.gmEvent.sessionId, sessionId))).toEqual(eventsBefore);
    });

    it("TTL A2: grant expira aguardando sessão e ritual inteiro sofre rollback", async () => {
      const [before] = await db.select().from(schema.gmSession).where(eq(schema.gmSession.id, sessionId));
      const [heroBefore] = await db.select().from(schema.gmHero).where(eq(schema.gmHero.id, ramzaHeroId));
      const eventsBefore = await db.select().from(schema.gmEvent).where(eq(schema.gmEvent.sessionId, sessionId));
      const cmdBefore = await db.select().from(schema.gmCommand).where(eq(schema.gmCommand.sessionId, sessionId));
      const preview = await callMcpTool(playerGrimoireToken, "preview_character_grimoire_changes", {
        contextType: "gm_hero", campaignId, heroId: ramzaHeroId, expectedRevision: 0,
        operations: [{ action: "prepare-anyspell", domainSlotCircle: 3, spellId: "shield", sourceKind: "scroll", sourceInstanceId: shieldScrollId }],
      });
      expect(preview.isError).toBe(false);
      const quoteId = String(preview.data.quoteId);
      expect((await webPostQuote(playerCookie, quoteId, { action: "approve" })).status).toBe(200);
      expect((await webPostQuote(gmCookie, quoteId, { action: "approve_gm_time" })).status).toBe(200);
      const [grantRow] = await db.select().from(schema.mcpCampaignHeroGrant).where(and(eq(schema.mcpCampaignHeroGrant.userId, playerUserId), eq(schema.mcpCampaignHeroGrant.clientId, CLIENT_PLAYER), eq(schema.mcpCampaignHeroGrant.heroId, ramzaHeroId), isNull(schema.mcpCampaignHeroGrant.revokedAt)));
      expect(grantRow).toBeDefined();
      await db.update(schema.mcpCampaignHeroGrant).set({ expiresAt: new Date(Date.now() + 1200) }).where(eq(schema.mcpCampaignHeroGrant.id, grantRow!.id));
      try {
        let release!: () => void;
        let locked!: () => void;
        const held = new Promise<void>((resolve) => { locked = resolve; });
        const releaseGate = new Promise<void>((resolve) => { release = resolve; });
        const holder = db.transaction(async (tx) => {
          await tx.select().from(schema.gmSession).where(eq(schema.gmSession.id, sessionId)).for("update");
          locked();
          await releaseGate;
        });
        await held;
        const pending = callMcpTool(playerGrimoireToken, "execute_character_grimoire_changes", {
          quoteId, previewHash: String(preview.data.previewHash), idempotencyKey: "a2-ttl-grant", contextType: "gm_hero", campaignId, heroId: ramzaHeroId, expectedRevision: 0,
        });
        try { await new Promise((resolve) => setTimeout(resolve, 1500)); } finally { release(); }
        await holder;
        expect((await pending).isError).toBe(true);
        const [after] = await db.select().from(schema.gmSession).where(eq(schema.gmSession.id, sessionId));
        const [heroAfter] = await db.select().from(schema.gmHero).where(eq(schema.gmHero.id, ramzaHeroId));
        expect(after!.revision).toBe(before!.revision);
        expect(after!.scene.explorationClock).toEqual(before!.scene.explorationClock);
        expect(heroAfter!.vitals).toEqual(heroBefore!.vitals);
        expect(await db.select().from(schema.gmEvent).where(eq(schema.gmEvent.sessionId, sessionId))).toEqual(eventsBefore);
        expect(await db.select().from(schema.gmCommand).where(eq(schema.gmCommand.sessionId, sessionId))).toEqual(cmdBefore);
      } finally {
        await db.update(schema.mcpCampaignHeroGrant).set({ expiresAt: grantRow!.expiresAt }).where(eq(schema.mcpCampaignHeroGrant.id, grantRow!.id));
      }
    });

    it("5. Concorrência real em PG: 2× execute simultâneos (aplica +900s 1×) e race execute vs start_encounter (zero deadlock)", async () => {
      // 5a. Race 1: 2× execute_character_grimoire_changes simultâneos na mesma cotação aprovada
      const [sessPre] = await db
        .select()
        .from(schema.gmSession)
        .where(eq(schema.gmSession.id, sessionId));
      const clockPre = sessPre!.scene.explorationClock?.elapsedSeconds ?? 0;

      const prevRace = await callMcpTool(
        playerGrimoireToken,
        "preview_character_grimoire_changes",
        {
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
          operations: [
            {
              action: "prepare-anyspell",
              domainSlotCircle: 3,
              spellId: "shield",
              sourceKind: "scroll",
              sourceInstanceId: shieldScrollId,
            },
          ],
        },
      );
      const raceQuoteId = String(prevRace.data.quoteId);
      const racePreviewHash = String(prevRace.data.previewHash);
      expect((await webPostQuote(playerCookie, raceQuoteId, { action: "approve" })).status).toBe(200);
      expect((await webPostQuote(gmCookie, raceQuoteId, { action: "approve_gm_time" })).status).toBe(200);

      const [r1, r2] = await Promise.all([
        callMcpTool(playerGrimoireToken, "execute_character_grimoire_changes", {
          quoteId: raceQuoteId,
          previewHash: racePreviewHash,
          idempotencyKey: "a2-race-key-1",
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
        }),
        callMcpTool(playerGrimoireToken, "execute_character_grimoire_changes", {
          quoteId: raceQuoteId,
          previewHash: racePreviewHash,
          idempotencyKey: "a2-race-key-2",
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
        }),
      ]);
      expect(r1.isError).toBe(false);
      expect(r2.isError).toBe(false);
      // Exatamente 1 executou e o outro fez replay idempotente — relógio avançou EXATAMENTE +900s!
      const replays = [r1.data.idempotentReplay, r2.data.idempotentReplay].filter(Boolean);
      expect(replays).toHaveLength(1);

      const [sessAfterDouble] = await db
        .select()
        .from(schema.gmSession)
        .where(eq(schema.gmSession.id, sessionId));
      expect(sessAfterDouble!.scene.explorationClock?.elapsedSeconds).toBe(clockPre + 900);

      // 5b. Race 2: execute_character_grimoire_changes (Anyspell Maior 6º) VS start_encounter em paralelo!
      const encDraft = await gmStore.saveGmEncounterDraft(gmUserId, campaignId, {
        schemaVersion: 1,
        title: "Emboscada Concorrente A2",
        objective: "Testar corrida A2",
        publicDescription: "QA A2",
        mapPresetId: "blank:grid",
        mapRef: { kind: "blank", mode: "grid", width: 10, height: 10 },
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "foe-a2-1",
            label: "Esqueleto A2",
            source: { kind: "srd", templateId: "skeleton" },
            team: "monsters",
            position: { x: 8, y: 5 },
            control: "manual",
          },
        ],
        partySpawns: [
          { x: 2, y: 4 },
          { x: 2, y: 5 },
        ],
      });
      const publishedEnc = await gmStore.publishGmEncounter(gmUserId, campaignId, encDraft.id);

      const prevEncRace = await callMcpTool(
        playerGrimoireToken,
        "preview_character_grimoire_changes",
        {
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
          operations: [
            {
              action: "prepare-anyspell",
              domainSlotCircle: 6,
              spellId: "arcane-eye",
              sourceKind: "scroll",
              sourceInstanceId: arcaneEyeScrollId,
            },
          ],
        },
      );
      const encQuoteId = String(prevEncRace.data.quoteId);
      const encPreviewHash = String(prevEncRace.data.previewHash);
      expect((await webPostQuote(playerCookie, encQuoteId, { action: "approve" })).status).toBe(200);
      expect((await webPostQuote(gmCookie, encQuoteId, { action: "approve_gm_time" })).status).toBe(200);

      const revBeforeEncRace = sessAfterDouble!.revision;
      const clockBeforeEncRace = sessAfterDouble!.scene.explorationClock?.elapsedSeconds ?? 0;

      const [mcpRes, startEncOutcome] = await Promise.all([
        callMcpTool(playerGrimoireToken, "execute_character_grimoire_changes", {
          quoteId: encQuoteId,
          previewHash: encPreviewHash,
          idempotencyKey: "a2-enc-race-mcp",
          contextType: "gm_hero",
          campaignId,
          heroId: ramzaHeroId,
          expectedRevision: 0,
        }),
        gmStore
          .executeGmSessionCommand(gmUserId, campaignId, sessionId, {
            idempotencyKey: "a2-enc-race-start",
            expectedRevision: revBeforeEncRace,
            command: {
              type: "start_encounter",
              revisionId: publishedEnc.revisionId,
            },
          })
          .then(
            (res) => ({ ok: true as const, res }),
            (err) => ({ ok: false as const, err: err instanceof Error ? err.message : String(err) }),
          ),
      ]);

      // Zero deadlock e estritamente serializados: EXATAMENTE UM vence e o outro recebe conflito!
      const mcpWon = !mcpRes.isError;
      const encWon = startEncOutcome.ok;
      expect(mcpWon !== encWon).toBe(true);

      const [sessFinal] = await db
        .select()
        .from(schema.gmSession)
        .where(eq(schema.gmSession.id, sessionId));
      if (mcpWon) {
        expect(sessFinal!.phase).toBe("scene");
        expect(sessFinal!.scene.explorationClock?.elapsedSeconds).toBe(clockBeforeEncRace + 900);
      } else {
        expect(sessFinal!.phase).toBe("combat");
        expect(sessFinal!.scene.explorationClock?.elapsedSeconds).toBe(clockBeforeEncRace);
      }
    });
  },
);
