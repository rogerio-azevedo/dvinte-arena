import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { replaceFeats } from "@/lib/game/feats";
import { combatantFromBuild } from "@/lib/game/build-character";
import {
  buildCompanionCombatantsForParty,
  computeAnimalCompanionSheet,
  recordAnimalCompanionDeath,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import type { ArenaMap, CharacterBuild } from "@/lib/rules/types";
import {
  companionContainsSandboxArtifacts,
  isSandboxCompanionId,
} from "@/lib/server/arena-sandbox/snapshot";
import type { CompanionEquipmentBundleView } from "@/lib/server/companions/equipment";

const TEST_DB_URL = process.env.COMPANIONS_QA_DATABASE_URL?.trim();
const HAS_QA_DB = Boolean(TEST_DB_URL);

function isLoopbackUrl(raw: string): boolean {
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

function extractCookies(response: Response): string {
  const setCookies = response.headers.getSetCookie?.() ?? [];
  return setCookies.map((c) => c.split(";")[0]!).join("; ");
}

function sha256Json(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function openMap(): ArenaMap {
  return { width: 12, height: 10, walls: [] };
}

function makeSummitBuild(id: string, ownerId: string, goldCp: number): CharacterBuild {
  return {
    id,
    name: "Summit Sintético E0+Barda",
    ownerId,
    raceId: "human",
    classId: "druid",
    level: 13,
    classes: [
      { classId: "druid", level: 8 },
      { classId: "warshaper", level: 5 },
    ],
    alignment: "NB",
    baseScores: { str: 16, dex: 16, con: 14, int: 12, wis: 14, cha: 8 },
    levelScores: { wis: 3 },
    skillRanks: {},
    feats: [
      "natural-spell",
      "toughness",
      "improved-initiative",
      "dodge",
      "combat-casting",
      "iron-will",
    ],
    weaponId: "quarterstaff",
    armorId: "leather",
    shieldId: null,
    spells: [],
    xp: 78000,
    goldCp,
    shopRevision: 1,
  };
}

describe.skipIf(!HAS_QA_DB)(
  "Fatia E0 + Barda — Validação em Postgres descartável loopback (Vínculo Natural 52 PV/8 DV, ferimentos/morto, economia/ACL/CAS/idempotência/concorrência e snapshots isolados)",
  () => {
    const ORIGIN = "http://localhost:3000";
    const PASS = "CompanionE0Barding!2026";
    const GM_EMAIL = `gm.e0.${randomUUID().slice(0, 8)}@dvinte.local`;
    const PLAYER_EMAIL = `jardel.e0.${randomUUID().slice(0, 8)}@dvinte.local`;
    const OUTSIDER_EMAIL = `outsider.e0.${randomUUID().slice(0, 8)}@dvinte.local`;

    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");
    let gmHeroSheetStore: typeof import("@/lib/server/gm-campaign/hero-sheet-store");
    let ownedBuildStore: typeof import("@/lib/server/owned-build");
    let companionsRoute: typeof import("@/app/api/companions/route");
    let companionEquipmentRoute: typeof import("@/app/api/companions/[id]/equipment/route");
    let sandboxSnapshotRoute: typeof import("@/app/api/arena/local/sandbox-snapshot/route");
    let storyCompanionsRoute: typeof import("@/app/api/campaign/companions/route");

    let gmUserId = "";
    let gmCookie = "";
    let playerUserId = "";
    let playerCookie = "";
    let outsiderCookie = "";
    let campaignId = "";
    let gmSummitHeroId = "";
    let globalSummitCharId = "";
    let deadOwnerCharId = "";
    let gmDinoId = "";
    let globalDinoId = "";
    let deadDinoId = "";

    function nextReq(
      urlPath: string,
      opts: { method?: string; cookie?: string; json?: unknown } = {},
    ): NextRequest {
      const headers = new Headers({ host: "localhost:3000", origin: ORIGIN });
      if (opts.cookie) headers.set("cookie", opts.cookie);
      let body: string | undefined;
      if (opts.json !== undefined) {
        headers.set("content-type", "application/json");
        body = JSON.stringify(opts.json);
      }
      return new NextRequest(`${ORIGIN}${urlPath}`, {
        method: opts.method ?? "GET",
        headers,
        ...(body !== undefined ? { body } : {}),
      });
    }

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("COMPANIONS_QA_DATABASE_URL precisa apontar para Postgres loopback.");
      }
      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.BETTER_AUTH_URL = ORIGIN;
      process.env.BETTER_AUTH_SECRET =
        process.env.BETTER_AUTH_SECRET || "qa-companion-e0-secret-at-least-32-chars-2026";
      process.env.GM_CAMPAIGN_ENABLED = "true";
      process.env.ANIMAL_COMPANIONS_ENABLED = "true";
      process.env.ARENA_CAMPAIGN_SANDBOX_ENABLED = "true";
      delete process.env.ANIMAL_COMPANIONS_ALLOWLIST;
      delete process.env.ARENA_CAMPAIGN_SANDBOX_ALLOWLIST;

      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      authRoutes = await import("@/app/api/auth/[...all]/route");
      gmStore = await import("@/lib/server/gm-campaign/store");
      gmHeroSheetStore = await import("@/lib/server/gm-campaign/hero-sheet-store");
      ownedBuildStore = await import("@/lib/server/owned-build");
      companionsRoute = await import("@/app/api/companions/route");
      companionEquipmentRoute = await import("@/app/api/companions/[id]/equipment/route");
      sandboxSnapshotRoute = await import("@/app/api/arena/local/sandbox-snapshot/route");
      storyCompanionsRoute = await import("@/app/api/campaign/companions/route");

      const createAccount = async (name: string, email: string) => {
        const res = await authRoutes.POST(
          new Request(`${ORIGIN}/api/auth/sign-up/email`, {
            method: "POST",
            headers: { "content-type": "application/json", origin: ORIGIN },
            body: JSON.stringify({ name, email, password: PASS }),
          }),
        );
        expect(res.status).toBe(200);
        const body = (await res.json()) as { user: { id: string } };
        return { userId: body.user.id, cookie: extractCookies(res) };
      };

      const gm = await createAccount("Mestre E0 QA", GM_EMAIL);
      gmUserId = gm.userId;
      gmCookie = gm.cookie;

      const player = await createAccount("Jogador E0 QA", PLAYER_EMAIL);
      playerUserId = player.userId;
      playerCookie = player.cookie;

      const outsider = await createAccount("Intruso E0 QA", OUTSIDER_EMAIL);
      outsiderCookie = outsider.cookie;

      const camp = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha QA E0 + Barda",
        description: "Postgres descartável loopback",
        alias: "Mestre",
        settings: {
          version: 1,
          showEnemyHpToPlayers: false,
          allowPlayerFreeRoll: true,
          defaultAiDifficulty: "adventurer",
        },
      });
      campaignId = camp.id;

      await db.insert(schema.gmMember).values({
        campaignId,
        userId: playerUserId,
        role: "player",
        status: "active",
        alias: "Jogador E0",
      });

      gmSummitHeroId = `hero_e0_${randomUUID().slice(0, 8)}`;
      const gmSummitBuild = makeSummitBuild(gmSummitHeroId, playerUserId, 200_000); // 2.000 PO
      await db.insert(schema.gmHero).values({
        id: gmSummitHeroId,
        campaignId,
        ownerId: playerUserId,
        name: gmSummitBuild.name,
        classId: "druid",
        level: 13,
        build: gmSummitBuild,
        vitals: {
          currentHp: 94,
          maxHpSnapshot: 94,
          nonlethalDamage: 0,
          conditions: [],
          updatedAt: new Date().toISOString(),
        },
      });

      globalSummitCharId = `char_e0_${randomUUID().slice(0, 8)}`;
      const globalSummitBuild = makeSummitBuild(globalSummitCharId, playerUserId, 25_000); // 250 PO (para teste de concorrência)
      await db.insert(schema.character).values({
        id: globalSummitCharId,
        ownerId: playerUserId,
        name: globalSummitBuild.name,
        raceId: "human",
        classId: "druid",
        level: 13,
        xp: 78000,
        build: globalSummitBuild,
      });

      deadOwnerCharId = `char_dead_e0_${randomUUID().slice(0, 8)}`;
      const deadOwnerBuild = makeSummitBuild(deadOwnerCharId, playerUserId, 50_000);
      await db.insert(schema.character).values({
        id: deadOwnerCharId,
        ownerId: playerUserId,
        name: "Druida Companheiro Morto QA",
        raceId: "human",
        classId: "druid",
        level: 13,
        xp: 78000,
        build: deadOwnerBuild,
      });
    });

    afterAll(() => {
      delete process.env.ANIMAL_COMPANIONS_ENABLED;
      delete process.env.ANIMAL_COMPANIONS_ALLOWLIST;
      delete process.env.ARENA_CAMPAIGN_SANDBOX_ENABLED;
      delete process.env.ARENA_CAMPAIGN_SANDBOX_ALLOWLIST;
    });

    test("1. Bloqueio de barda grátis na criação + P0 Vínculo Natural (52 PV/8 DV, FOR 19/DES 21/AN +10, Devoção) preservando ferimentos e morto em PG", async () => {
      // Bloqueia criação com barda grátis pelo jogador
      const freeBardingRes = await companionsRoute.POST(
        nextReq("/api/companions", {
          method: "POST",
          cookie: playerCookie,
          json: {
            ownerContext: "gm_hero",
            ownerEntityId: gmSummitHeroId,
            name: "Dino Grátis",
            speciesId: "fleshraker",
            bardingArmorId: "studded-leather",
          },
        }),
      );
      expect(freeBardingRes.status).toBe(400);

      // Cria Dino Sauro em gm_hero (sem Vínculo Natural -> 6 DV / 39 PV)
      const createGmDino = await companionsRoute.POST(
        nextReq("/api/companions", {
          method: "POST",
          cookie: playerCookie,
          json: {
            ownerContext: "gm_hero",
            ownerEntityId: gmSummitHeroId,
            name: "Dino Sauro",
            speciesId: "fleshraker",
            knownTricks: ["attack", "defend", "heel", "stay", "down", "flank"],
            bonusTricks: ["guard", "track"],
            feats: ["improved-initiative"],
          },
        }),
      );
      expect(createGmDino.status).toBe(201);
      const gmDinoBody = (await createGmDino.json()) as {
        companion: {
          id: string;
          totalHd: number;
          maxHp: number;
          currentHp: number;
          abilities: { str: number; dex: number };
          naturalArmor: number;
          specialAbilities: string[];
        };
      };
      gmDinoId = gmDinoBody.companion.id;
      expect(gmDinoBody.companion.totalHd).toBe(6);
      expect(gmDinoBody.companion.maxHp).toBe(39);
      expect(gmDinoBody.companion.currentHp).toBe(39);
      expect(gmDinoBody.companion.specialAbilities).not.toContain("devotion");

      // Troca explícita de talento em gm_hero (iron-will -> natural-bond): reconcilia hero_companion na mesma transação (39/39 -> 52/52)!
      await gmHeroSheetStore.runCampaignHeroFeats(
        playerUserId,
        campaignId,
        {
          feats: [
            "natural-bond",
            "natural-spell",
            "toughness",
            "improved-initiative",
            "dodge",
            "combat-casting",
          ],
        },
        gmSummitHeroId,
      );

      const [gmCompRow] = await db
        .select()
        .from(schema.heroCompanion)
        .where(eq(schema.heroCompanion.id, gmDinoId));
      expect(gmCompRow?.vitals.maxHp).toBe(52);
      expect(gmCompRow?.vitals.currentHp).toBe(52);

      const getAfterBond = await companionsRoute.GET(
        nextReq(`/api/companions?ownerContext=gm_hero&ownerEntityId=${gmSummitHeroId}`, {
          cookie: playerCookie,
        }),
      );
      expect(getAfterBond.status).toBe(200);
      const listed = (await getAfterBond.json()) as {
        companions: Array<{
          totalHd: number;
          maxHp: number;
          currentHp: number;
          abilities: { str: number; dex: number };
          naturalArmor: number;
          specialAbilities: string[];
        }>;
      };
      expect(listed.companions[0]).toMatchObject({
        totalHd: 8,
        maxHp: 52,
        currentHp: 52,
        abilities: { str: 19, dex: 21 },
        naturalArmor: 10,
      });
      expect(listed.companions[0]?.specialAbilities).toContain("devotion");

      // Caso ferido (30/39 -> 43/52) na ficha global `character`: preserva EXATAMENTE 9 de dano real
      const createGlobalDino = await companionsRoute.POST(
        nextReq("/api/companions", {
          method: "POST",
          cookie: playerCookie,
          json: {
            ownerContext: "character",
            ownerEntityId: globalSummitCharId,
            name: "Dino Global",
            speciesId: "fleshraker",
          },
        }),
      );
      expect(createGlobalDino.status).toBe(201);
      globalDinoId = ((await createGlobalDino.json()) as { companion: { id: string } }).companion.id;

      await db
        .update(schema.heroCompanion)
        .set({
          vitals: {
            currentHp: 30,
            maxHp: 39,
            nonlethalDamage: 0,
            conditions: [],
            updatedAt: new Date().toISOString(),
          },
        })
        .where(eq(schema.heroCompanion.id, globalDinoId));

      const updGlobal = await ownedBuildStore.updateOwnedBuild(
        playerUserId,
        globalSummitCharId,
        (current) =>
          replaceFeats(current, {
            feats: [
              "natural-bond",
              "natural-spell",
              "toughness",
              "improved-initiative",
              "dodge",
              "combat-casting",
            ],
          }),
      );
      expect(updGlobal.ok).toBe(true);

      const [globalCompRow] = await db
        .select()
        .from(schema.heroCompanion)
        .where(eq(schema.heroCompanion.id, globalDinoId));
      expect(globalCompRow?.vitals.maxHp).toBe(52);
      expect(globalCompRow?.vitals.currentHp).toBe(43); // 9 de dano real preservados!

      // Caso 39/52 (13 de dano real já gravado em maxHp 52): permanece 39/52 (ZERO cura grátis!)
      await db
        .update(schema.heroCompanion)
        .set({
          vitals: {
            currentHp: 39,
            maxHp: 52,
            nonlethalDamage: 0,
            conditions: [],
            updatedAt: new Date().toISOString(),
          },
        })
        .where(eq(schema.heroCompanion.id, gmDinoId));
      const check39of52 = await companionsRoute.GET(
        nextReq(`/api/companions?ownerContext=gm_hero&ownerEntityId=${gmSummitHeroId}`, {
          cookie: playerCookie,
        }),
      );
      const listed39of52 = (await check39of52.json()) as {
        companions: Array<{ currentHp: number; maxHp: number }>;
      };
      expect(listed39of52.companions[0]).toMatchObject({ currentHp: 39, maxHp: 52 });

      // Restaura gmDino para 52/52 após o teste de preservação de 39/52
      await db
        .update(schema.heroCompanion)
        .set({
          vitals: {
            currentHp: 52,
            maxHp: 52,
            nonlethalDamage: 0,
            conditions: [],
            updatedAt: new Date().toISOString(),
          },
        })
        .where(eq(schema.heroCompanion.id, gmDinoId));

      // Caso morto (-12/39, status dead): adicionar Vínculo Natural JAMAIS ressuscita ou cura
      const createDeadDino = await companionsRoute.POST(
        nextReq("/api/companions", {
          method: "POST",
          cookie: playerCookie,
          json: {
            ownerContext: "character",
            ownerEntityId: deadOwnerCharId,
            name: "Dino Caído",
            speciesId: "fleshraker",
          },
        }),
      );
      expect(createDeadDino.status).toBe(201);
      deadDinoId = ((await createDeadDino.json()) as { companion: { id: string } }).companion.id;
      const [deadRowBefore] = await db
        .select()
        .from(schema.heroCompanion)
        .where(eq(schema.heroCompanion.id, deadDinoId));
      const deadRec = recordAnimalCompanionDeath(
        {
          id: deadRowBefore!.id,
          ownerContext: deadRowBefore!.ownerContext,
          ownerEntityId: deadRowBefore!.ownerEntityId,
          ownerUserId: deadRowBefore!.ownerUserId,
          kind: deadRowBefore!.kind,
          name: deadRowBefore!.name,
          speciesId: deadRowBefore!.speciesId,
          miniId: deadRowBefore!.miniId,
          status: deadRowBefore!.status,
          knownTricks: deadRowBefore!.config.knownTricks ?? [],
          bonusTricks: deadRowBefore!.config.bonusTricks ?? [],
          feats: deadRowBefore!.config.feats ?? [],
          skillRanks: deadRowBefore!.config.skillRanks ?? {},
          vitals: { ...deadRowBefore!.vitals, currentHp: -12 },
          revision: deadRowBefore!.revision,
          createdAt: deadRowBefore!.createdAt.toISOString(),
          updatedAt: deadRowBefore!.updatedAt.toISOString(),
        },
        new Date().toISOString(),
      );
      await db
        .update(schema.heroCompanion)
        .set({ status: deadRec.status, vitals: deadRec.vitals })
        .where(eq(schema.heroCompanion.id, deadDinoId));

      const updDeadOwner = await ownedBuildStore.updateOwnedBuild(
        playerUserId,
        deadOwnerCharId,
        (current) =>
          replaceFeats(current, {
            feats: [
              "natural-bond",
              "natural-spell",
              "toughness",
              "improved-initiative",
              "dodge",
              "combat-casting",
            ],
          }),
      );
      expect(updDeadOwner.ok).toBe(true);
      const [deadRowAfter] = await db
        .select()
        .from(schema.heroCompanion)
        .where(eq(schema.heroCompanion.id, deadDinoId));
      expect(deadRowAfter?.status).toBe("dead");
      expect(deadRowAfter?.vitals.currentHp).toBe(-12);
      expect(deadRowAfter?.vitals.deathRecordedAt).toBeTruthy();
    });

    test("2. Barda em PG real: ACL dois usuários/GM, quote canônico, débito exato, CAS, retry idempotente, concorrência/lock, equip/unequip/venda e bloqueio mágico/neck", async () => {
      // ACL: intruso fora da campanha recebe 404 anti-enumeração em gm_hero e 403 em character global
      const outsiderGet = await companionEquipmentRoute.GET(
        nextReq(`/api/companions/${gmDinoId}/equipment`, { cookie: outsiderCookie }),
        { params: Promise.resolve({ id: gmDinoId }) },
      );
      expect([403, 404]).toContain(outsiderGet.status);

      const outsiderGlobalGet = await companionEquipmentRoute.GET(
        nextReq(`/api/companions/${globalDinoId}/equipment`, { cookie: outsiderCookie }),
        { params: Promise.resolve({ id: globalDinoId }) },
      );
      expect(outsiderGlobalGet.status).toBe(403);

      const outsiderPost = await companionEquipmentRoute.POST(
        nextReq(`/api/companions/${gmDinoId}/equipment`, {
          method: "POST",
          cookie: outsiderCookie,
          json: { action: "buy", baseArmorId: "studded-leather", masterwork: true },
        }),
        { params: Promise.resolve({ id: gmDinoId }) },
      );
      expect([403, 404]).toContain(outsiderPost.status);

      // ACL: GM da campanha e jogador dono conseguem ler o bundle
      const gmGet = await companionEquipmentRoute.GET(
        nextReq(`/api/companions/${gmDinoId}/equipment`, { cookie: gmCookie }),
        { params: Promise.resolve({ id: gmDinoId }) },
      );
      expect(gmGet.status).toBe(200);

      const ownerGet = await companionEquipmentRoute.GET(
        nextReq(`/api/companions/${gmDinoId}/equipment`, { cookie: playerCookie }),
        { params: Promise.resolve({ id: gmDinoId }) },
      );
      expect(ownerGet.status).toBe(200);
      const initialBundle = (await ownerGet.json()) as CompanionEquipmentBundleView;
      expect(initialBundle.ownerCopper).toBe(200_000);
      expect(initialBundle.companion.ac).toBe(25); // 10 + 5 DES (DES 21) + 10 AN (Vínculo Natural!)

      // Bloqueio fail-closed de barda mágica (+1), adamantina e slot neck
      const magicBlocked = await companionEquipmentRoute.POST(
        nextReq(`/api/companions/${gmDinoId}/equipment`, {
          method: "POST",
          cookie: playerCookie,
          json: { action: "buy", baseArmorId: "studded-leather", enhancement: 1 },
        }),
        { params: Promise.resolve({ id: gmDinoId }) },
      );
      expect(magicBlocked.status).toBe(400);

      const neckBlocked = await companionEquipmentRoute.POST(
        nextReq(`/api/companions/${gmDinoId}/equipment`, {
          method: "POST",
          cookie: playerCookie,
          json: { action: "buy", baseArmorId: "studded-leather", slot: "neck" },
        }),
        { params: Promise.resolve({ id: gmDinoId }) },
      );
      expect(neckBlocked.status).toBe(400);

      // Quote canônico: Camisão de Malha de Mithral Médio não-humanoide = (100 PO × 2) + 1000 PO = 1200 PO = 120.000 PC
      const quoteRes = await companionEquipmentRoute.POST(
        nextReq(`/api/companions/${gmDinoId}/equipment`, {
          method: "POST",
          cookie: playerCookie,
          json: { action: "quote-buy", baseArmorId: "chain-shirt", materialId: "mithral" },
        }),
        { params: Promise.resolve({ id: gmDinoId }) },
      );
      expect(quoteRes.status).toBe(200);
      const quoteJson = (await quoteRes.json()) as { quote: { priceCp: number } };
      expect(quoteJson.quote.priceCp).toBe(120_000);

      // CAS duplo rejeita revisão obsoleta (409) sem mexer no saldo
      const staleCasRes = await companionEquipmentRoute.POST(
        nextReq(`/api/companions/${gmDinoId}/equipment`, {
          method: "POST",
          cookie: playerCookie,
          json: {
            action: "buy",
            baseArmorId: "chain-shirt",
            materialId: "mithral",
            expectedOwnerRevision: initialBundle.ownerRevision + 99,
            expectedCompanionRevision: initialBundle.companionRevision,
            idempotencyKey: "stale-cas-1",
          },
        }),
        { params: Promise.resolve({ id: gmDinoId }) },
      );
      expect(staleCasRes.status).toBe(409);

      // Compra real com débito exato (200.000 -> 80.000 PC): entra na mochila sem auto-equipar nem duplicar
      const buyPayload = {
        action: "buy",
        baseArmorId: "chain-shirt",
        materialId: "mithral",
        expectedOwnerRevision: initialBundle.ownerRevision,
        expectedCompanionRevision: initialBundle.companionRevision,
        idempotencyKey: "buy-mithral-e0-1",
      };
      const buyRes = await companionEquipmentRoute.POST(
        nextReq(`/api/companions/${gmDinoId}/equipment`, {
          method: "POST",
          cookie: playerCookie,
          json: buyPayload,
        }),
        { params: Promise.resolve({ id: gmDinoId }) },
      );
      expect(buyRes.status).toBe(200);
      const bought = (await buyRes.json()) as CompanionEquipmentBundleView & { replayed: boolean };
      expect(bought.replayed).toBe(false);
      expect(bought.ownerCopper).toBe(80_000);
      expect(bought.companion.ac).toBe(25); // na mochila ainda não equipada
      expect(bought.companion.equipment?.instances).toHaveLength(1);
      expect(bought.companion.equipment?.equippedSlots.armor ?? null).toBeNull();
      const mithralInstId = bought.companion.equipment!.instances[0]!.instanceId;
      expect(mithralInstId).toBeTruthy();

      // Retry idempotente com a mesma chave -> replayed: true, saldo permanece 80.000 PC, zero duplicação!
      const replayRes = await companionEquipmentRoute.POST(
        nextReq(`/api/companions/${gmDinoId}/equipment`, {
          method: "POST",
          cookie: playerCookie,
          json: buyPayload,
        }),
        { params: Promise.resolve({ id: gmDinoId }) },
      );
      expect(replayRes.status).toBe(200);
      const replayed = (await replayRes.json()) as CompanionEquipmentBundleView & { replayed: boolean };
      expect(replayed.replayed).toBe(true);
      expect(replayed.ownerCopper).toBe(80_000);
      expect(replayed.companion.equipment?.instances).toHaveLength(1);

      // Equipar Camisão de Malha de Mithral -> CA sobe 25 -> 29 (toque 15, surpresa 24, Evasão ativa, 0 penalidade ataque)
      const equipRes = await companionEquipmentRoute.POST(
        nextReq(`/api/companions/${gmDinoId}/equipment`, {
          method: "POST",
          cookie: playerCookie,
          json: {
            action: "equip",
            instanceId: mithralInstId,
            expectedOwnerRevision: bought.ownerRevision,
            expectedCompanionRevision: bought.companionRevision,
          },
        }),
        { params: Promise.resolve({ id: gmDinoId }) },
      );
      expect(equipRes.status).toBe(200);
      const equipped = (await equipRes.json()) as CompanionEquipmentBundleView;
      expect(equipped.companion.ac).toBe(29);
      expect(equipped.companion.touchAc).toBe(15);
      expect(equipped.companion.flatFootedAc).toBe(24);
      expect(equipped.effects.evasionActive).toBe(true);
      expect(equipped.effects.attackRollPenalty).toBe(0);
      expect(equipped.companion.equipment?.instances).toHaveLength(1);
      expect(equipped.companion.equipment?.equippedSlots.armor).toBe(mithralInstId);

      // Desequipar -> CA volta a 25, 1 instância permanece na mochila
      const unequipRes = await companionEquipmentRoute.POST(
        nextReq(`/api/companions/${gmDinoId}/equipment`, {
          method: "POST",
          cookie: playerCookie,
          json: {
            action: "unequip",
            expectedOwnerRevision: equipped.ownerRevision,
            expectedCompanionRevision: equipped.companionRevision,
          },
        }),
        { params: Promise.resolve({ id: gmDinoId }) },
      );
      expect(unequipRes.status).toBe(200);
      const unequipped = (await unequipRes.json()) as CompanionEquipmentBundleView;
      expect(unequipped.companion.ac).toBe(25);
      expect(unequipped.companion.equipment?.instances).toHaveLength(1);
      expect(unequipped.companion.equipment?.equippedSlots.armor ?? null).toBeNull();

      // Re-equipar -> CA volta a 29 sem duplicação
      const reequipRes = await companionEquipmentRoute.POST(
        nextReq(`/api/companions/${gmDinoId}/equipment`, {
          method: "POST",
          cookie: playerCookie,
          json: {
            action: "equip",
            instanceId: mithralInstId,
            expectedOwnerRevision: unequipped.ownerRevision,
            expectedCompanionRevision: unequipped.companionRevision,
          },
        }),
        { params: Promise.resolve({ id: gmDinoId }) },
      );
      expect(reequipRes.status).toBe(200);
      const reequipped = (await reequipRes.json()) as CompanionEquipmentBundleView;
      expect(reequipped.companion.ac).toBe(29);
      expect(reequipped.companion.equipment?.instances).toHaveLength(1);

      // Concorrência real em PG no herói global (saldo 25.000 PC, Couro Batido OP = 20.000 PC):
      // duas compras paralelas disputam saldo suficiente apenas para 1 -> exatamente 1 vence e saldo final = 5.000 PC!
      const globalGetBefore = await companionEquipmentRoute.GET(
        nextReq(`/api/companions/${globalDinoId}/equipment`, { cookie: playerCookie }),
        { params: Promise.resolve({ id: globalDinoId }) },
      );
      expect(globalGetBefore.status).toBe(200);
      const globalBundleBefore = (await globalGetBefore.json()) as CompanionEquipmentBundleView;
      expect(globalBundleBefore.ownerCopper).toBe(25_000);

      const [raceA, raceB] = await Promise.all([
        companionEquipmentRoute.POST(
          nextReq(`/api/companions/${globalDinoId}/equipment`, {
            method: "POST",
            cookie: playerCookie,
            json: {
              action: "buy",
              baseArmorId: "studded-leather",
              masterwork: true,
              idempotencyKey: "race-buy-a",
            },
          }),
          { params: Promise.resolve({ id: globalDinoId }) },
        ),
        companionEquipmentRoute.POST(
          nextReq(`/api/companions/${globalDinoId}/equipment`, {
            method: "POST",
            cookie: playerCookie,
            json: {
              action: "buy",
              baseArmorId: "studded-leather",
              masterwork: true,
              idempotencyKey: "race-buy-b",
            },
          }),
          { params: Promise.resolve({ id: globalDinoId }) },
        ),
      ]);
      const statuses = [raceA.status, raceB.status].sort((a, b) => a - b);
      expect(statuses[0]).toBe(200);
      expect([400, 409]).toContain(statuses[1]);

      const globalGetAfter = await companionEquipmentRoute.GET(
        nextReq(`/api/companions/${globalDinoId}/equipment`, { cookie: playerCookie }),
        { params: Promise.resolve({ id: globalDinoId }) },
      );
      const globalBundleAfter = (await globalGetAfter.json()) as CompanionEquipmentBundleView;
      expect(globalBundleAfter.ownerCopper).toBe(5_000); // 25.000 - 20.000 exato!
      expect(globalBundleAfter.companion.equipment?.instances).toHaveLength(1);
      const globalStuddedId = globalBundleAfter.companion.equipment!.instances[0]!.instanceId;
      const equipGlobalRes = await companionEquipmentRoute.POST(
        nextReq(`/api/companions/${globalDinoId}/equipment`, {
          method: "POST",
          cookie: playerCookie,
          json: {
            action: "equip",
            instanceId: globalStuddedId,
            expectedOwnerRevision: globalBundleAfter.ownerRevision,
            expectedCompanionRevision: globalBundleAfter.companionRevision,
          },
        }),
        { params: Promise.resolve({ id: globalDinoId }) },
      );
      expect(equipGlobalRes.status).toBe(200);
      const globalEquipped = (await equipGlobalRes.json()) as CompanionEquipmentBundleView;
      expect(globalEquipped.companion.ac).toBe(28); // 10 + 5 DES + 10 AN + 3 Couro Batido OP

      // Venda da barda de Mithral no gmDino -> credita exatamente 50% (60.000 PC: 80.000 -> 140.000 PC)
      const sellRes = await companionEquipmentRoute.POST(
        nextReq(`/api/companions/${gmDinoId}/equipment`, {
          method: "POST",
          cookie: playerCookie,
          json: {
            action: "sell",
            instanceId: mithralInstId,
            expectedOwnerRevision: reequipped.ownerRevision,
            expectedCompanionRevision: reequipped.companionRevision,
            idempotencyKey: "sell-mithral-e0-1",
          },
        }),
        { params: Promise.resolve({ id: gmDinoId }) },
      );
      expect(sellRes.status).toBe(200);
      const sold = (await sellRes.json()) as CompanionEquipmentBundleView;
      expect(sold.ownerCopper).toBe(140_000);
      expect(sold.companion.ac).toBe(25);
      expect(sold.companion.equipment?.instances).toHaveLength(0);

      // Recompra e equipa Couro Batido OP no gmDino (20.000 PC: 140.000 -> 120.000 PC) para testar combate novo!
      const buyForCombat = await companionEquipmentRoute.POST(
        nextReq(`/api/companions/${gmDinoId}/equipment`, {
          method: "POST",
          cookie: playerCookie,
          json: {
            action: "buy",
            baseArmorId: "studded-leather",
            masterwork: true,
            expectedOwnerRevision: sold.ownerRevision,
            expectedCompanionRevision: sold.companionRevision,
            idempotencyKey: "buy-studded-combat-1",
          },
        }),
        { params: Promise.resolve({ id: gmDinoId }) },
      );
      expect(buyForCombat.status).toBe(200);
      const boughtCombat = (await buyForCombat.json()) as CompanionEquipmentBundleView;
      const combatStuddedId = boughtCombat.companion.equipment!.instances[0]!.instanceId;
      const equipForCombat = await companionEquipmentRoute.POST(
        nextReq(`/api/companions/${gmDinoId}/equipment`, {
          method: "POST",
          cookie: playerCookie,
          json: {
            action: "equip",
            instanceId: combatStuddedId,
            expectedOwnerRevision: boughtCombat.ownerRevision,
            expectedCompanionRevision: boughtCombat.companionRevision,
          },
        }),
        { params: Promise.resolve({ id: gmDinoId }) },
      );
      expect(equipForCombat.status).toBe(200);
      const equippedCombat = (await equipForCombat.json()) as CompanionEquipmentBundleView;
      expect(equippedCombat.companion.ac).toBe(28);
    });

    test("3. Combate novo + Snapshots isolados Arena Sandbox, Story e Mesa GM em PG real (zero write-back oficial)", async () => {
      // Hash oficial antes dos snapshots
      const snapshotOfficialState = async () => {
        const [charRow] = await db
          .select()
          .from(schema.character)
          .where(eq(schema.character.id, globalSummitCharId));
        const [globalComp] = await db
          .select()
          .from(schema.heroCompanion)
          .where(eq(schema.heroCompanion.id, globalDinoId));
        const [gmHeroRow] = await db
          .select()
          .from(schema.gmHero)
          .where(eq(schema.gmHero.id, gmSummitHeroId));
        const [gmComp] = await db
          .select()
          .from(schema.heroCompanion)
          .where(eq(schema.heroCompanion.id, gmDinoId));
        return {
          charRow,
          globalComp,
          gmHeroRow,
          gmComp,
          hash: sha256Json({ charRow, globalComp, gmHeroRow, gmComp }),
        };
      };

      const before = await snapshotOfficialState();

      // (a) Arena Local Sandbox snapshot: remapeia instanceId para sbx_comp_item_*, entra em 52/52 PV e preserva CA 28 (Couro Batido OP)!
      const sandboxRes = await sandboxSnapshotRoute.POST(
        nextReq("/api/arena/local/sandbox-snapshot", {
          method: "POST",
          cookie: playerCookie,
          json: {
            heroRefs: [
              {
                kind: "campaign-hero",
                campaignId,
                heroId: gmSummitHeroId,
              },
            ],
          },
        }),
      );
      expect(sandboxRes.status).toBe(200);
      const sandboxJson = (await sandboxRes.json()) as {
        builds: CharacterBuild[];
        companions: AnimalCompanionRecord[];
      };
      expect(sandboxJson.builds).toHaveLength(1);
      expect(sandboxJson.companions).toHaveLength(1);
      const sandboxBuild = sandboxJson.builds[0]!;
      const sandboxComp = sandboxJson.companions[0]!;
      expect(isSandboxCompanionId(sandboxComp.id)).toBe(true);
      expect(companionContainsSandboxArtifacts(sandboxComp)).toBe(true);
      expect(sandboxComp.vitals.maxHp).toBe(52);
      expect(sandboxComp.vitals.currentHp).toBe(52);
      expect(
        sandboxComp.equipment?.instances.every((i) =>
          i.instanceId.startsWith("sbx_comp_item_"),
        ),
      ).toBe(true);
      const sandboxSheet = computeAnimalCompanionSheet(sandboxBuild, sandboxComp);
      expect(sandboxSheet.totalHd).toBe(8);
      expect(sandboxSheet.maxHp).toBe(52);
      expect(sandboxSheet.ac).toBe(28);
      expect(sandboxSheet.abilities.str).toBe(19);
      expect(sandboxSheet.abilities.dex).toBe(21);
      expect(sandboxSheet.naturalArmor).toBe(10);
      expect(sandboxSheet.specialAbilities).toContain("devotion");

      // (b) Story companion snapshot API: projeta APENAS companion global `character` (nunca `gm_hero`), preservando 43/52 e barda equipada!
      const storyRes = await storyCompanionsRoute.GET(
        nextReq(`/api/campaign/companions?characterIds=${globalSummitCharId}`, {
          cookie: playerCookie,
        }),
      );
      expect(storyRes.status).toBe(200);
      const storyJson = (await storyRes.json()) as {
        companions: Array<{
          sourceCharacterId: string;
          companion: AnimalCompanionRecord;
        }>;
      };
      expect(storyJson.companions).toHaveLength(1);
      const storyEntry = storyJson.companions[0]!;
      expect(storyEntry.sourceCharacterId).toBe(globalSummitCharId);
      expect(storyEntry.companion.ownerContext).toBe("character");
      expect(storyEntry.companion.vitals.maxHp).toBe(52);
      expect(storyEntry.companion.vitals.currentHp).toBe(43); // 9 de dano real preservados!
      expect(storyEntry.companion.equipment?.instances).toHaveLength(1);
      expect(companionContainsSandboxArtifacts(storyEntry.companion)).toBe(false);

      // (c) Combate novo com o registro oficial de Mesa GM: entra com 8 DV, 52/52 PV, FOR 19/DES 21/AN +10 e CA 28 da barda!
      const gmOwnerCombatant = combatantFromBuild(before.gmHeroRow!.build, { x: 2, y: 4 });
      const gmCompRecord: AnimalCompanionRecord = {
        id: before.gmComp!.id,
        ownerContext: before.gmComp!.ownerContext,
        ownerEntityId: before.gmComp!.ownerEntityId,
        ownerUserId: before.gmComp!.ownerUserId,
        campaignId: before.gmComp!.campaignId ?? undefined,
        kind: before.gmComp!.kind,
        name: before.gmComp!.name,
        speciesId: before.gmComp!.speciesId,
        miniId: before.gmComp!.miniId,
        status: before.gmComp!.status,
        knownTricks: before.gmComp!.config.knownTricks ?? [],
        bonusTricks: before.gmComp!.config.bonusTricks ?? [],
        feats: before.gmComp!.config.feats ?? [],
        skillRanks: before.gmComp!.config.skillRanks ?? {},
        equipment: before.gmComp!.config.equipment,
        vitals: before.gmComp!.vitals,
        revision: before.gmComp!.revision,
        createdAt: before.gmComp!.createdAt.toISOString(),
        updatedAt: before.gmComp!.updatedAt.toISOString(),
      };
      const builtForCombat = buildCompanionCombatantsForParty({
        partyCombatants: [gmOwnerCombatant],
        ownerBuilds: [before.gmHeroRow!.build],
        companions: [gmCompRecord],
        map: openMap(),
      });
      expect(builtForCombat.companions).toHaveLength(1);
      const dinoUnit = builtForCombat.companions[0]!;
      expect(dinoUnit.maxHp).toBe(52);
      expect(dinoUnit.hp).toBe(52);
      expect(dinoUnit.abilities.str).toBe(19);
      expect(dinoUnit.abilities.dex).toBe(21);
      expect(dinoUnit.naturalArmor).toBe(10);
      expect(dinoUnit.armorBonus).toBe(3);

      // Zero write-back ou artefato sandbox nos registros oficiais em PG!
      const after = await snapshotOfficialState();
      expect(after.hash).toBe(before.hash);
      expect(companionContainsSandboxArtifacts(gmCompRecord)).toBe(false);
    });
  },
);
