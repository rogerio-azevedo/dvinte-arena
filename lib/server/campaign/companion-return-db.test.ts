import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { recordAnimalCompanionDeath, type AnimalCompanionRecord } from "@/lib/rules/companions";
import { generateCharacter } from "@/lib/game/generate-character";
import { buildClockFromElapsed } from "@/lib/campaign/journey-resources";
import type { readCampaign } from "@/lib/server/campaign/store";
import type { CharacterBuild } from "@/lib/rules/types";

const TEST_DB_URL = process.env.COMPANION_RETURN_QA_DATABASE_URL?.trim();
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

function makeSyntheticHero(
  kind: "summit" | "ramza" | "gunther",
  id: string,
  ownerId: string,
): CharacterBuild {
  if (kind === "summit") {
    const base = generateCharacter({ level: 13, classId: "druid", seed: 1301 });
    return {
      ...base,
      id,
      ownerId,
      name: "Summit Porter (QA PG)",
      alignment: "N",
      level: 13,
      classes: [
        { classId: "druid", level: 8 },
        { classId: "warshaper", level: 5 },
      ],
      goldCp: 100_000, // 1.000 PO
      inventoryInstances: [],
      bag: [],
    };
  }
  if (kind === "ramza") {
    const base = generateCharacter({ level: 13, classId: "cleric", seed: 1302 });
    return {
      ...base,
      id,
      ownerId,
      name: "Ramza (QA PG)",
      alignment: "NB",
      level: 13,
      classes: [{ classId: "cleric", level: 13 }],
      grimoire: {
        preparedSpells: {
          "1": ["cure-light-wounds", "bless"],
          "5": ["raise-dead"],
          "7": ["resurrection"],
        },
        revision: 1,
      },
      goldCp: 600_000, // 6.000 PO
      inventoryInstances: [],
      bag: [],
    };
  }
  const base = generateCharacter({ level: 13, classId: "fighter", seed: 1303 });
  return {
    ...base,
    id,
    ownerId,
    name: "Gunther (QA PG)",
    alignment: "LB",
    level: 13,
    classes: [{ classId: "fighter", level: 13 }],
    goldCp: 1_000_000, // 10.000 PO
    inventoryInstances: [],
    bag: [],
  };
}

describe.skipIf(!HAS_QA_DB)(
  "P5-A1 QA Serial · Postgres descartável (Co-op 3 contas sintéticas, D4, diamantes, ACL 403, CAS 409, idempotência, reload e próxima luta)",
  () => {
    const ORIGIN = "http://localhost:3000";
    const PASS = "CompanionReturnQa!2026";
    const P1_EMAIL = `summit.ret.${randomUUID().slice(0, 8)}@dvinte.local`;
    const P2_EMAIL = `ramza.ret.${randomUUID().slice(0, 8)}@dvinte.local`;
    const P3_EMAIL = `gunther.ret.${randomUUID().slice(0, 8)}@dvinte.local`;

    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let coopRootRoute: typeof import("@/app/api/coop/route");
    let coopIdRoute: typeof import("@/app/api/coop/[id]/route");

    let p1Id = "";
    let p1Cookie = "";
    let p2Id = "";
    let p2Cookie = "";
    let p3Id = "";
    let p3Cookie = "";

    let summitCharId = "";
    let ramzaCharId = "";
    let guntherCharId = "";
    let initialGlobalHashes = new Map<string, string>();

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

    async function signUp(email: string, name: string) {
      const res = await authRoutes.POST(
        nextReq("/api/auth/sign-up/email", {
          method: "POST",
          json: { email, password: PASS, name },
        }),
      );
      expect(res.status).toBe(200);
      const data = (await res.json()) as { user: { id: string } };
      return { userId: data.user.id, cookie: extractCookies(res) };
    }

    async function readGlobalHashes() {
      const rows = await db.select().from(schema.character);
      const map = new Map<string, string>();
      for (const r of rows) {
        map.set(r.id, sha256Json({ name: r.name, level: r.level, xp: r.xp, build: r.build }));
      }
      return map;
    }

    async function createThreePlayerCampaignWithDeadLegacyDino(title: string) {
      const createRes = await coopRootRoute.POST(
        nextReq("/api/coop", {
          method: "POST",
          cookie: p1Cookie,
          json: {
            key: randomUUID(),
            title,
            alias: "Summit",
            characterId: summitCharId,
            settings: { version: 1, difficulty: "adventurer", startingLevel: 13 },
          },
        }),
      );
      expect(createRes.status).toBe(200);
      const { id: campaignId } = (await createRes.json()) as { id: string };

      const postCmd = async (
        cookie: string,
        expectedRevision: number,
        sessionId: string | null,
        command: Record<string, unknown>,
        key = randomUUID(),
      ) =>
        coopIdRoute.POST(
          nextReq(`/api/coop/${campaignId}`, {
            method: "POST",
            cookie,
            json: { key, expectedRevision, sessionId, command },
          }),
          { params: Promise.resolve({ id: campaignId }) },
        );

      const readState = async (cookie: string) => {
        const res = await coopIdRoute.GET(nextReq(`/api/coop/${campaignId}`, { cookie }), {
          params: Promise.resolve({ id: campaignId }),
        });
        expect(res.status).toBe(200);
        return (await res.json()) as Awaited<ReturnType<typeof readCampaign>>;
      };

      // P2 e P3 solicitam entrada, P1 aprova e eles aceitam com Ramza e Gunther
      for (const [alias, cookie, userId, charId] of [
        ["Ramza", p2Cookie, p2Id, ramzaCharId],
        ["Gunther", p3Cookie, p3Id, guntherCharId],
      ] as const) {
        const reqRes = await coopIdRoute.POST(
          nextReq(`/api/coop/${campaignId}`, {
            method: "POST",
            cookie,
            json: { type: "request", alias },
          }),
          { params: Promise.resolve({ id: campaignId }) },
        );
        expect(reqRes.status).toBe(200);
        const { requestId } = (await reqRes.json()) as { requestId: string };
        const st1 = await readState(p1Cookie);
        const invRes = await postCmd(p1Cookie, st1.revision, null, {
          type: "invite",
          userId,
          requestId,
        });
        expect(invRes.status).toBe(200);

        const listRes = await coopRootRoute.GET(nextReq("/api/coop", { cookie }));
        const entries = (await listRes.json()) as Array<{
          id: string;
          inviteId?: string;
          revision: number;
        }>;
        const entry = entries.find((e) => e.id === campaignId)!;
        const accRes = await postCmd(cookie, entry.revision, null, {
          type: "accept",
          inviteId: entry.inviteId!,
          characterId: charId,
        });
        expect(accRes.status).toBe(200);
      }

      // Abre sessão, entra com os 3, confirma roster e avança para chapter_intro do Cap. 1
      let st = await readState(p1Cookie);
      expect((await postCmd(p1Cookie, st.revision, null, { type: "open" })).status).toBe(200);
      st = await readState(p1Cookie);
      const sessionId = st.session!.id;
      expect((await postCmd(p2Cookie, st.revision, sessionId, { type: "join" })).status).toBe(200);
      st = await readState(p1Cookie);
      expect((await postCmd(p3Cookie, st.revision, sessionId, { type: "join" })).status).toBe(200);
      st = await readState(p1Cookie);
      expect(
        (
          await postCmd(p1Cookie, st.revision, sessionId, {
            type: "roster",
            userIds: [p1Id, p2Id, p3Id],
          })
        ).status,
      ).toBe(200);
      st = await readState(p1Cookie);
      // overview -> prologue -> chapter_intro
      expect((await postCmd(p1Cookie, st.revision, sessionId, { type: "advance" })).status).toBe(
        200,
      );
      st = await readState(p1Cookie);
      expect((await postCmd(p1Cookie, st.revision, sessionId, { type: "advance" })).status).toBe(
        200,
      );
      st = await readState(p1Cookie);
      expect(st.progress.phase).toBe("chapter_intro");

      // Injeta Dino morto legado sintético na campanha descartável (sem tocar saves reais)
      const summitHero = st.party.find((h) => h.ownerId === p1Id)!;
      const ramzaHero = st.party.find((h) => h.ownerId === p2Id)!;
      const guntherHero = st.party.find((h) => h.ownerId === p3Id)!;
      const dinoId = `story_comp_pg_dino_${randomUUID().slice(0, 8)}`;
      const aliveDino: AnimalCompanionRecord = {
        id: dinoId,
        ownerContext: "character",
        ownerEntityId: summitHero.id,
        ownerUserId: p1Id,
        kind: "animal-companion",
        name: "Dino Sauro (QA PG)",
        speciesId: "fleshraker",
        miniId: "fleshraker-dino",
        status: "active",
        knownTricks: ["attack", "defend", "heel"],
        bonusTricks: ["flank", "guard"],
        feats: ["improved-initiative"],
        skillRanks: { spot: 4, listen: 4 },
        vitals: {
          currentHp: 39,
          maxHp: 39,
          nonlethalDamage: 0,
          conditions: [],
          updatedAt: new Date().toISOString(),
        },
        revision: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const deadDino = recordAnimalCompanionDeath(aliveDino, new Date().toISOString());

      const [campRow] = await db
        .select()
        .from(schema.campaign)
        .where(eq(schema.campaign.id, campaignId));
      const snap = structuredClone(campRow!.snapshot);
      snap.progress.journeyClock = buildClockFromElapsed(7_200, 480, 1);
      snap.progress.companions = [deadDino];
      snap.progress.partyVitals = {
        [guntherHero.id]: {
          currentHp: 62,
          maxHpSnapshot: 121,
          conditions: [],
          updatedAt: new Date().toISOString(),
        },
      };
      // Sem companionReturnState -> morte legada D4 não verificada!
      delete snap.progress.companionReturnState;
      await db
        .update(schema.campaign)
        .set({ snapshot: snap })
        .where(eq(schema.campaign.id, campaignId));

      return {
        campaignId,
        sessionId,
        dinoId,
        summitHeroId: summitHero.id,
        ramzaHeroId: ramzaHero.id,
        guntherHeroId: guntherHero.id,
        postCmd,
        readState,
      };
    }

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("COMPANION_RETURN_QA_DATABASE_URL deve apontar para Postgres local descartável.");
      }
      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.BETTER_AUTH_SECRET =
        process.env.BETTER_AUTH_SECRET || "qa-companion-return-secret-32-chars-2026";
      process.env.BETTER_AUTH_URL = ORIGIN;
      process.env.ANIMAL_COMPANIONS_ENABLED = "true";
      delete process.env.ANIMAL_COMPANIONS_ALLOWLIST;

      ({ db } = await import("@/lib/db/client"));
      schema = await import("@/lib/db/schema");
      authRoutes = await import("@/app/api/auth/[...all]/route");
      coopRootRoute = await import("@/app/api/coop/route");
      coopIdRoute = await import("@/app/api/coop/[id]/route");

      const a = await signUp(P1_EMAIL, "Summit QA");
      p1Id = a.userId;
      p1Cookie = a.cookie;

      const b = await signUp(P2_EMAIL, "Ramza QA");
      p2Id = b.userId;
      p2Cookie = b.cookie;

      const c = await signUp(P3_EMAIL, "Gunther QA");
      p3Id = c.userId;
      p3Cookie = c.cookie;

      summitCharId = `char_summit_${randomUUID().slice(0, 8)}`;
      ramzaCharId = `char_ramza_${randomUUID().slice(0, 8)}`;
      guntherCharId = `char_gunther_${randomUUID().slice(0, 8)}`;

      const summitBuild = makeSyntheticHero("summit", summitCharId, p1Id);
      const ramzaBuild = makeSyntheticHero("ramza", ramzaCharId, p2Id);
      const guntherBuild = makeSyntheticHero("gunther", guntherCharId, p3Id);

      await db.insert(schema.character).values([
        {
          id: summitCharId,
          ownerId: p1Id,
          name: summitBuild.name,
          raceId: summitBuild.raceId,
          classId: summitBuild.classId,
          level: summitBuild.level,
          xp: summitBuild.xp,
          build: summitBuild,
        },
        {
          id: ramzaCharId,
          ownerId: p2Id,
          name: ramzaBuild.name,
          raceId: ramzaBuild.raceId,
          classId: ramzaBuild.classId,
          level: ramzaBuild.level,
          xp: ramzaBuild.xp,
          build: ramzaBuild,
        },
        {
          id: guntherCharId,
          ownerId: p3Id,
          name: guntherBuild.name,
          raceId: guntherBuild.raceId,
          classId: guntherBuild.classId,
          level: guntherBuild.level,
          xp: guntherBuild.xp,
          build: guntherBuild,
        },
      ]);

      initialGlobalHashes = await readGlobalHashes();
    });

    afterAll(() => {
      delete process.env.ANIMAL_COMPANIONS_ALLOWLIST;
    });

    test("1. Fluxo Clérigo 3 contas: ACL 403, CAS 409, idempotência por key, D4, compra diamante, consentimento, ressurreição, reload e próxima luta", async () => {
      const ctx = await createThreePlayerCampaignWithDeadLegacyDino("QA PG Clérigo 3 Contas");
      let st = await ctx.readState(p1Cookie);

      // ACL denied (`coopApi` mapeia `CampaignError("denied")` para HTTP 404 anti-enumeração)
      const p3D4 = await ctx.postCmd(p3Cookie, st.revision, ctx.sessionId, {
        type: "companion-return-validate-legacy",
        companionId: ctx.dinoId,
        deathAtElapsedSeconds: 6_000,
        deathCause: "hp-damage",
        bodyState: "whole",
        explicitUserConfirmed: true,
      });
      expect(p3D4.status).toBe(404);
      const p2D4 = await ctx.postCmd(p2Cookie, st.revision, ctx.sessionId, {
        type: "companion-return-validate-legacy",
        companionId: ctx.dinoId,
        deathAtElapsedSeconds: 6_000,
        deathCause: "hp-damage",
        bodyState: "whole",
        explicitUserConfirmed: true,
      });
      expect(p2D4.status).toBe(404);
      const p3Cast = await ctx.postCmd(p3Cookie, st.revision, ctx.sessionId, {
        type: "companion-return-cleric-resurrect",
        companionId: ctx.dinoId,
        casterHeroId: ctx.ramzaHeroId,
        spellId: "raise-dead",
      });
      expect(p3Cast.status).toBe(404);

      // CAS 409: expectedRevision defasada rejeitada sem efeito
      const staleRes = await ctx.postCmd(p1Cookie, 1, ctx.sessionId, {
        type: "companion-return-validate-legacy",
        companionId: ctx.dinoId,
        deathAtElapsedSeconds: 6_000,
        deathCause: "hp-damage",
        bodyState: "whole",
        explicitUserConfirmed: true,
      });
      expect(staleRes.status).toBe(409);

      // P1 valida morte legada (D4)
      const okD4 = await ctx.postCmd(p1Cookie, st.revision, ctx.sessionId, {
        type: "companion-return-validate-legacy",
        companionId: ctx.dinoId,
        deathAtElapsedSeconds: 6_000,
        deathCause: "hp-damage",
        bodyState: "whole",
        explicitUserConfirmed: true,
      });
      expect(okD4.status).toBe(200);
      st = await ctx.readState(p2Cookie);

      // P2 compra diamante físico (5.000 PO) com idempotência por key
      const buyKey = randomUUID();
      const buyRev = st.revision;
      const buy1 = await ctx.postCmd(
        p2Cookie,
        buyRev,
        ctx.sessionId,
        {
          type: "companion-return-buy-diamond",
          buyerHeroId: ctx.ramzaHeroId,
          diamondItemId: "diamond-5000gp",
          quantity: 1,
        },
        buyKey,
      );
      expect(buy1.status).toBe(200);
      const buy2 = await ctx.postCmd(
        p2Cookie,
        buyRev,
        ctx.sessionId,
        {
          type: "companion-return-buy-diamond",
          buyerHeroId: ctx.ramzaHeroId,
          diamondItemId: "diamond-5000gp",
          quantity: 1,
        },
        buyKey,
      );
      expect(buy2.status).toBe(200);

      st = await ctx.readState(p2Cookie);
      // Exatamente 1 cobrança de 5.000 PO (600.000 -> 100.000 cp)
      expect(st.party.find((h) => h.id === ctx.ramzaHeroId)?.goldCp).toBe(100_000);

      // P1 concede consentimento explícito; P2 conjura Reviver os Mortos (idempotente)
      const consentRes = await ctx.postCmd(p1Cookie, st.revision, ctx.sessionId, {
        type: "companion-return-coop-consent",
        companionId: ctx.dinoId,
        spellId: "raise-dead",
      });
      expect(consentRes.status).toBe(200);
      st = await ctx.readState(p2Cookie);

      const castKey = randomUUID();
      const castRev = st.revision;
      const cast1 = await ctx.postCmd(
        p2Cookie,
        castRev,
        ctx.sessionId,
        {
          type: "companion-return-cleric-resurrect",
          companionId: ctx.dinoId,
          casterHeroId: ctx.ramzaHeroId,
          spellId: "raise-dead",
        },
        castKey,
      );
      expect(cast1.status).toBe(200);
      const castReplay = await ctx.postCmd(
        p2Cookie,
        castRev,
        ctx.sessionId,
        {
          type: "companion-return-cleric-resurrect",
          companionId: ctx.dinoId,
          casterHeroId: ctx.ramzaHeroId,
          spellId: "raise-dead",
        },
        castKey,
      );
      expect(castReplay.status).toBe(200);

      // Reload do Postgres + início da próxima luta (start)
      st = await ctx.readState(p1Cookie);
      expect(st.progress.companions?.find((c) => c.id === ctx.dinoId)?.status).toBe("active");
      expect(st.progress.companions?.find((c) => c.id === ctx.dinoId)?.vitals.currentHp).toBe(5);
      expect(
        st.progress.companionReturnState?.deathMetadataByCompanionId[ctx.dinoId]?.deathLostHd,
      ).toBe(1);

      const startRes = await ctx.postCmd(p1Cookie, st.revision, ctx.sessionId, { type: "start" });
      expect(startRes.status).toBe(200);
      const inFight = await ctx.readState(p1Cookie);
      const dinoUnit = inFight.progress.activeCombat!.combatants.find(
        (c) => c.companionMeta?.companionId === ctx.dinoId,
      );
      expect(dinoUnit).toBeDefined();
      expect(dinoUnit!.hp).toBe(5);
      expect(dinoUnit!.hitDiceCount).toBe(5);
      expect(dinoUnit!.bab).toBe(3);
      const poison = dinoUnit!.abilitiesSpec?.find((a) => a.effect.kind === "poison");
      expect(poison?.effect.kind === "poison" ? poison.effect.saveDc : null).toBe(14);
      expect(
        inFight.progress.activeCombat!.combatants.find((c) => c.id === ctx.guntherHeroId)?.hp,
      ).toBe(62);

      // Fichas globais `character` 100% intactas (hash idêntico)
      expect(await readGlobalHashes()).toEqual(initialGlobalHashes);
    });

    test("2. Ritual de 24h com 3 contas online (presença 45s): bloqueia até P2 e P3 confirmarem prontidão, arquiva Dino e spawna só novo animal", async () => {
      const ctx = await createThreePlayerCampaignWithDeadLegacyDino("QA PG Ritual 24h 3 Contas");

      // P2 e P3 enviam ping de presença (ficam online na janela de 45s)
      for (const cookie of [p2Cookie, p3Cookie]) {
        const ping = await coopIdRoute.POST(
          nextReq(`/api/coop/${ctx.campaignId}`, {
            method: "POST",
            cookie,
            json: { type: "presence", sessionId: ctx.sessionId },
          }),
          { params: Promise.resolve({ id: ctx.campaignId }) },
        );
        expect(ping.status).toBe(200);
      }

      let st = await ctx.readState(p1Cookie);
      const ritualCmd = {
        type: "companion-return-druid-ritual",
        companionId: ctx.dinoId,
        ownerHeroId: ctx.summitHeroId,
        newSpeciesId: "wolf",
        newName: "Fenrir PG 3 Contas",
        knownTricks: ["attack", "defend", "heel"],
        bonusTricks: [],
        confirmedSeparateNewAnimal: true,
      };

      // Sem prontidão de P2/P3 -> bloqueado
      const blocked1 = await ctx.postCmd(p1Cookie, st.revision, ctx.sessionId, ritualCmd);
      expect(blocked1.status).toBeGreaterThanOrEqual(400);

      // P2 confirma prontidão -> ainda falta P3
      const readyP2 = await ctx.postCmd(p2Cookie, st.revision, ctx.sessionId, {
        type: "companion-return-coop-ready",
        companionId: ctx.dinoId,
        actionKind: "druid-ritual-24h",
      });
      expect(readyP2.status).toBe(200);
      st = await ctx.readState(p1Cookie);
      const blocked2 = await ctx.postCmd(p1Cookie, st.revision, ctx.sessionId, ritualCmd);
      expect(blocked2.status).toBeGreaterThanOrEqual(400);

      // P3 confirma prontidão -> P1 executa Ritual 24h com sucesso
      const readyP3 = await ctx.postCmd(p3Cookie, st.revision, ctx.sessionId, {
        type: "companion-return-coop-ready",
        companionId: ctx.dinoId,
        actionKind: "druid-ritual-24h",
      });
      expect(readyP3.status).toBe(200);
      st = await ctx.readState(p1Cookie);
      const clockBefore = st.progress.journeyClock!.elapsedSeconds;

      const ritualOk = await ctx.postCmd(p1Cookie, st.revision, ctx.sessionId, ritualCmd);
      expect(ritualOk.status).toBe(200);

      // Reload do Postgres: +24h, Dino arquivado morto, Fenrir ativo, Gunther ainda com 62 PV
      st = await ctx.readState(p1Cookie);
      expect(st.progress.journeyClock!.elapsedSeconds).toBe(clockBefore + 86_400);
      expect(st.progress.partyVitals?.[ctx.guntherHeroId]?.currentHp).toBe(62);
      expect(st.progress.companions?.find((c) => c.id === ctx.dinoId)?.status).toBe("dead");
      const newWolf = st.progress.companions?.find((c) => c.name === "Fenrir PG 3 Contas");
      expect(newWolf?.status).toBe("active");

      // Próxima luta spawna SOMENTE Fenrir
      const startRes = await ctx.postCmd(p1Cookie, st.revision, ctx.sessionId, { type: "start" });
      expect(startRes.status).toBe(200);
      const inFight = await ctx.readState(p1Cookie);
      const compUnits = inFight.progress.activeCombat!.combatants.filter((c) =>
        Boolean(c.companionMeta),
      );
      expect(compUnits).toHaveLength(1);
      expect(compUnits[0]!.name).toBe("Fenrir PG 3 Contas");

      // Fichas globais `character` 100% intactas
      expect(await readGlobalHashes()).toEqual(initialGlobalHashes);
    });
  },
);
