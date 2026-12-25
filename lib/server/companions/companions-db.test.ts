import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { NextRequest } from "next/server";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { combatantFromBuild } from "@/lib/game/build-character";
import { applyAction, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import {
  chooseCompanionAction,
  combatantFromAnimalCompanion,
  computeAnimalCompanionSheet,
} from "@/lib/rules/companions";
import type { ArenaMap, CharacterBuild } from "@/lib/rules/types";
import {
  buildSandboxCompanionSnapshot,
  buildSandboxSnapshot,
  companionContainsSandboxArtifacts,
} from "@/lib/server/arena-sandbox/snapshot";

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

function makeSummitBuild(id: string, ownerId: string): CharacterBuild {
  return {
    id,
    name: "Summit Sintético QA",
    ownerId,
    raceId: "human",
    classId: "druid",
    level: 13,
    classes: [
      { classId: "druid", level: 8 },
      { classId: "warshaper", level: 5 },
    ],
    alignment: "NB",
    baseScores: { str: 16, dex: 16, con: 14, int: 12, wis: 17, cha: 8 },
    levelScores: { wis: 1 },
    skillRanks: {},
    feats: [],
    weaponId: "quarterstaff",
    armorId: "leather",
    shieldId: null,
    spells: [],
    xp: 0,
  };
}

function makeSecondHeroBuild(id: string, ownerId: string): CharacterBuild {
  return {
    id,
    name: "Druida Alternativo QA",
    ownerId,
    raceId: "human",
    classId: "druid",
    level: 5,
    classes: [{ classId: "druid", level: 5 }],
    alignment: "N",
    baseScores: { str: 12, dex: 14, con: 14, int: 10, wis: 16, cha: 10 },
    levelScores: { wis: 1 },
    skillRanks: {},
    feats: [],
    weaponId: "quarterstaff",
    armorId: "leather",
    shieldId: null,
    spells: [],
    xp: 0,
  };
}

describe.skipIf(!HAS_QA_DB)(
  "Companheiros Animais — Validação em Postgres descartável (upgrade/rollback, reload, troca de herói, morte, Arena Sandbox e fail-closed)",
  () => {
    const ORIGIN = "http://localhost:3000";
    const PASS = "CompanionsQa!2026";
    const GM_EMAIL = `gm.comp.${randomUUID().slice(0, 8)}@dvinte.local`;
    const PLAYER_EMAIL = `jardel.comp.${randomUUID().slice(0, 8)}@dvinte.local`;
    const OUTSIDER_EMAIL = `outsider.comp.${randomUUID().slice(0, 8)}@dvinte.local`;

    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");
    let companionStore: typeof import("@/lib/server/companions/store");
    let companionsRoute: typeof import("@/app/api/companions/route");

    let gmUserId = "";
    let gmCookie = "";
    let playerUserId = "";
    let playerCookie = "";
    let outsiderCookie = "";
    let campaignId = "";
    let summitHeroId = "";
    let altCharId = "";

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
        process.env.BETTER_AUTH_SECRET || "qa-companions-secret-at-least-32-chars-2026";
      process.env.GM_CAMPAIGN_ENABLED = "true";
      delete process.env.ANIMAL_COMPANIONS_ENABLED;
      delete process.env.ANIMAL_COMPANIONS_ALLOWLIST;

      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      authRoutes = await import("@/app/api/auth/[...all]/route");
      gmStore = await import("@/lib/server/gm-campaign/store");
      companionStore = await import("@/lib/server/companions/store");
      companionsRoute = await import("@/app/api/companions/route");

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

      const gm = await createAccount("Mestre Comp QA", GM_EMAIL);
      gmUserId = gm.userId;
      gmCookie = gm.cookie;

      const player = await createAccount("Jardel Comp QA", PLAYER_EMAIL);
      playerUserId = player.userId;
      playerCookie = player.cookie;

      const outsider = await createAccount("Intruso Comp QA", OUTSIDER_EMAIL);
      outsiderCookie = outsider.cookie;

      const camp = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha QA Companheiros",
        description: "Banco descartável isolado",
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
        alias: "Jardel QA",
      });

      summitHeroId = `hero_summit_${randomUUID().slice(0, 8)}`;
      const summitBuild = makeSummitBuild(summitHeroId, playerUserId);
      await db.insert(schema.gmHero).values({
        id: summitHeroId,
        campaignId,
        ownerId: playerUserId,
        name: summitBuild.name,
        classId: "druid",
        level: 13,
        build: summitBuild,
        vitals: {
          currentHp: 94,
          maxHpSnapshot: 94,
          nonlethalDamage: 0,
          conditions: [],
          updatedAt: new Date().toISOString(),
        },
      });

      altCharId = `char_alt_${randomUUID().slice(0, 8)}`;
      const altBuild = makeSecondHeroBuild(altCharId, playerUserId);
      await db.insert(schema.character).values({
        id: altCharId,
        ownerId: playerUserId,
        name: altBuild.name,
        raceId: "human",
        classId: "druid",
        level: 5,
        xp: 10000,
        build: altBuild,
      });
    });

    afterAll(() => {
      delete process.env.ANIMAL_COMPANIONS_ENABLED;
      delete process.env.ANIMAL_COMPANIONS_ALLOWLIST;
    });

    test("1. Fail-closed bloqueia GET/POST/DELETE quando ANIMAL_COMPANIONS_ENABLED está OFF", async () => {
      delete process.env.ANIMAL_COMPANIONS_ENABLED;
      const resGet = await companionsRoute.GET(
        nextReq(`/api/companions?ownerContext=gm_hero&ownerEntityId=${summitHeroId}`, {
          cookie: playerCookie,
        }),
      );
      expect(resGet.status).toBe(503);

      const resPost = await companionsRoute.POST(
        nextReq("/api/companions", {
          method: "POST",
          cookie: playerCookie,
          json: {
            ownerContext: "gm_hero",
            ownerEntityId: summitHeroId,
            name: "Dino Sauro",
            speciesId: "fleshraker",
          },
        }),
      );
      expect(resPost.status).toBe(503);
      expect(await companionStore.listCompanionsForOwner("gm_hero", summitHeroId)).toEqual([]);
    });

    test("2. Persistência real, reload sem duplicação, índice único parcial, troca de herói e privacidade Mestre/Jogador", async () => {
      process.env.ANIMAL_COMPANIONS_ENABLED = "true";

      // (a) Mestre cria Dino Sauro com nota privada no Summit (gm_hero)
      const createdRes = await companionsRoute.POST(
        nextReq("/api/companions", {
          method: "POST",
          cookie: gmCookie,
          json: {
            ownerContext: "gm_hero",
            ownerEntityId: summitHeroId,
            name: "Dino Sauro",
            speciesId: "fleshraker",
            knownTricks: ["attack", "defend", "heel", "stay", "down", "flank"],
            bonusTricks: ["guard", "track"],
            notes: "SEGREDO_DB_MESTRE: revisar barding na próxima sessão.",
          },
        }),
      );
      expect(createdRes.status).toBe(201);
      const createdBody = (await createdRes.json()) as {
        companion: {
          id: string;
          miniId: string;
          totalHd: number;
          abilities: { str: number; dex: number };
          naturalArmor: number;
          gmPrivateNotes?: string;
        };
      };
      expect(createdBody.companion.miniId).toBe("fleshraker-dino");
      expect(createdBody.companion.totalHd).toBe(6);
      expect(createdBody.companion.abilities.str).toBe(18);
      expect(createdBody.companion.abilities.dex).toBe(20);
      expect(createdBody.companion.naturalArmor).toBe(8);
      expect(createdBody.companion.gmPrivateNotes).toContain("SEGREDO_DB_MESTRE");

      const dinoId = createdBody.companion.id;

      // (b) Reload pelo jogador: 1 único registro, SEM nota privada do Mestre!
      const playerGetRes = await companionsRoute.GET(
        nextReq(`/api/companions?ownerContext=gm_hero&ownerEntityId=${summitHeroId}`, {
          cookie: playerCookie,
        }),
      );
      expect(playerGetRes.status).toBe(200);
      const playerBody = (await playerGetRes.json()) as {
        companions: Array<{ id: string; gmPrivateNotes?: string }>;
      };
      expect(playerBody.companions).toHaveLength(1);
      expect(playerBody.companions[0]!.id).toBe(dinoId);
      expect(playerBody.companions[0]!.gmPrivateNotes).toBeUndefined();
      expect(JSON.stringify(playerBody)).not.toContain("SEGREDO_DB_MESTRE");

      // (c) Intruso bloqueado
      const outsiderRes = await companionsRoute.GET(
        nextReq(`/api/companions?ownerContext=gm_hero&ownerEntityId=${summitHeroId}`, {
          cookie: outsiderCookie,
        }),
      );
      expect([403, 404]).toContain(outsiderRes.status);

      // (d) Retry/duplicação bloqueada tanto na lógica (409) quanto no índice único parcial do PostgreSQL!
      const dupApiRes = await companionsRoute.POST(
        nextReq("/api/companions", {
          method: "POST",
          cookie: playerCookie,
          json: {
            ownerContext: "gm_hero",
            ownerEntityId: summitHeroId,
            name: "Dino Duplicado",
            speciesId: "wolf",
          },
        }),
      );
      expect(dupApiRes.status).toBe(409);

      await expect(
        db.insert(schema.heroCompanion).values({
          id: `comp_race_${randomUUID().slice(0, 8)}`,
          ownerContext: "gm_hero",
          ownerEntityId: summitHeroId,
          ownerUserId: playerUserId,
          campaignId,
          kind: "animal-companion",
          name: "Race Insert",
          speciesId: "wolf",
          miniId: "wolf",
          status: "active",
          config: { knownTricks: ["attack"], bonusTricks: [], feats: [], skillRanks: {} },
          vitals: {
            currentHp: 13,
            maxHp: 13,
            nonlethalDamage: 0,
            conditions: [],
            updatedAt: new Date().toISOString(),
          },
          revision: 1,
        }),
      ).rejects.toThrow();

      // (e) Troca de herói / contexto (`character` separado): zero vazamento ou duplicação de Dino Sauro!
      const altGetBefore = await companionsRoute.GET(
        nextReq(`/api/companions?ownerContext=character&ownerEntityId=${altCharId}`, {
          cookie: playerCookie,
        }),
      );
      expect(altGetBefore.status).toBe(200);
      expect(((await altGetBefore.json()) as { companions: unknown[] }).companions).toEqual([]);

      // Vincula um Lobo ao herói alternativo (character) — não interfere no Dino Sauro (gm_hero)!
      const altCreate = await companionsRoute.POST(
        nextReq("/api/companions", {
          method: "POST",
          cookie: playerCookie,
          json: {
            ownerContext: "character",
            ownerEntityId: altCharId,
            name: "Lobo Alternativo",
            speciesId: "wolf",
          },
        }),
      );
      expect(altCreate.status).toBe(201);

      const summitReloaded = await companionStore.listCompanionsForOwner("gm_hero", summitHeroId);
      expect(summitReloaded).toHaveLength(1);
      expect(summitReloaded[0]!.id).toBe(dinoId);
      expect(summitReloaded[0]!.speciesId).toBe("fleshraker");
    });

    test("3. Combate independente (2 Fleshrakers), persistência de dano/morte, ritual 24h, Arena Sandbox zero write-back e rollback/upgrade da migration", async () => {
      process.env.ANIMAL_COMPANIONS_ENABLED = "true";

      const [heroRow] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, summitHeroId));
      const activeDino = await companionStore.getActiveCompanionForOwner("gm_hero", summitHeroId);
      expect(activeDino).not.toBeNull();

      // (a) Arena Sandbox: snapshot duplo isolado (Summit + Dino) com morte na Sandbox -> ZERO write-back no Postgres!
      const heroHashBefore = sha256Json(heroRow);
      const dinoHashBefore = sha256Json(activeDino);

      const sbxSummit = buildSandboxSnapshot({
        sourceBuild: heroRow!.build,
        ownerId: playerUserId,
      });
      const sbxDino = buildSandboxCompanionSnapshot({
        sourceCompanion: activeDino!,
        sandboxOwnerId: sbxSummit.id,
        ownerId: playerUserId,
      });
      expect(companionContainsSandboxArtifacts(sbxDino.companion)).toBe(true);
      sbxDino.companion.status = "dead";
      sbxDino.companion.vitals.currentHp = -15;

      const [heroRowAfterSbx] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, summitHeroId));
      const dinoAfterSbx = await companionStore.getActiveCompanionForOwner("gm_hero", summitHeroId);
      expect(sha256Json(heroRowAfterSbx)).toBe(heroHashBefore);
      expect(sha256Json(dinoAfterSbx)).toBe(dinoHashBefore);

      // (b) Combate real com 2 Fleshrakers simultâneos (Summit transformado + Dino Sauro independente)
      const dinoSheet = computeAnimalCompanionSheet(heroRow!.build, activeDino!);
      const summit = combatantFromBuild(heroRow!.build, { x: 3, y: 4 });
      summit.initiativeBonus = 60;
      summit.bab = 20;
      summit.handleAnimal = 8;

      const dino = combatantFromAnimalCompanion(dinoSheet, activeDino!, summit, { x: 4, y: 4 });
      dino.initiativeBonus = 20;
      dino.bab = 20;

      const enemy = makeCombatant({
        id: "enemy-db-1",
        name: "Orc DB",
        team: "monsters",
        kind: "monster",
        miniId: "orc",
        position: { x: 5, y: 4 },
        hp: 150,
        bab: 4,
        abilities: { str: 14, dex: 10, con: 12, int: 8, wis: 10, cha: 8 },
        attacks: [],
      });
      enemy.saves = { fort: -5, ref: 0, will: 0 };
      enemy.initiativeBonus = -20;

      let state = startCombat({
        seed: 919,
        party: [summit, dino],
        monsters: [enemy],
        map: openMap(),
      });
      state = applyAction(state, {
        type: "transform",
        actorId: summit.id,
        formId: "fleshraker",
        transformationSource: "wild-shape",
      });
      state = applyAction(state, {
        type: "command-companion",
        actorId: summit.id,
        targetId: dino.id,
        trickId: "attack",
      });
      state = applyAction(state, { type: "end-turn", actorId: summit.id });
      const dinoAction = chooseCompanionAction(
        state,
        state.combatants.find((c) => c.id === dino.id)!,
      );
      expect(dinoAction.type).toBe("attack");
      state = applyAction(state, dinoAction);

      // (c) Persistência de dano e reload
      const woundedDino = state.combatants.find((c) => c.id === dino.id)!;
      woundedDino.hp = 21;
      await companionStore.syncCompanionAfterCombat({
        companionId: activeDino!.id,
        combatant: woundedDino,
      });
      const reloadedWounded = await companionStore.getActiveCompanionForOwner("gm_hero", summitHeroId);
      expect(reloadedWounded?.vitals.currentHp).toBe(21);
      expect(reloadedWounded?.status).toBe("active");

      // (d) Persistência de morte + bloqueio de reposição grátis (< 24h) + novo vínculo após 24h!
      woundedDino.hp = -14;
      await companionStore.syncCompanionAfterCombat({
        companionId: activeDino!.id,
        combatant: woundedDino,
      });
      const deadList = await companionStore.listCompanionsForOwner("gm_hero", summitHeroId);
      expect(deadList[0]!.status).toBe("dead");
      expect(deadList[0]!.vitals.deathRecordedAt).toBeDefined();

      const tooEarly = await companionsRoute.POST(
        nextReq("/api/companions", {
          method: "POST",
          cookie: playerCookie,
          json: {
            ownerContext: "gm_hero",
            ownerEntityId: summitHeroId,
            name: "Reposição Grátis",
            speciesId: "fleshraker",
            elapsedGameHoursSinceLastLoss: 6,
          },
        }),
      );
      expect(tooEarly.status).toBe(409);

      const after24h = await companionsRoute.POST(
        nextReq("/api/companions", {
          method: "POST",
          cookie: playerCookie,
          json: {
            ownerContext: "gm_hero",
            ownerEntityId: summitHeroId,
            name: "Novo Fleshraker",
            speciesId: "fleshraker",
            elapsedGameHoursSinceLastLoss: 24,
          },
        }),
      );
      expect(after24h.status).toBe(201);
      const newCompId = ((await after24h.json()) as { companion: { id: string } }).companion.id;

      // Mestre pode dispensar companheiro via DELETE /api/companions
      const gmDismiss = await companionsRoute.DELETE(
        nextReq("/api/companions", {
          method: "DELETE",
          cookie: gmCookie,
          json: { companionId: newCompId },
        }),
      );
      expect(gmDismiss.status).toBe(200);

      // (e) Verifica integridade do journal (0028 vínculo + 0029 companheiros sem duplicidade) e rollback/reaplicação aditiva
      const journal = JSON.parse(
        readFileSync(resolve(process.cwd(), "drizzle/meta/_journal.json"), "utf8"),
      ) as { entries: Array<{ idx: number; tag: string; when: number }> };
      const idxs = journal.entries.map((e) => e.idx);
      const tags = journal.entries.map((e) => e.tag);
      expect(new Set(idxs).size).toBe(idxs.length);
      expect(new Set(tags).size).toBe(tags.length);
      expect(journal.entries.find((e) => e.idx === 28)?.tag).toBe("0028_gm_hero_binding_lifecycle");
      expect(journal.entries.find((e) => e.idx === 29)?.tag).toBe("0029_hero_companions");

      const migrationSqlPath =
        process.env.COMPANIONS_MIGRATION_SQL_PATH ||
        resolve(process.cwd(), "drizzle/0029_hero_companions.sql");
      const ddl = readFileSync(migrationSqlPath, "utf8");
      await db.execute(sql.raw(`DROP TABLE IF EXISTS "hero_companion" CASCADE;`));
      const [heroStillExists] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, summitHeroId));
      expect(heroStillExists?.id).toBe(summitHeroId);
      // Tabelas da migration 0028 (vínculo) permanecem 100% intactas no rollback de 0029
      const bindingCheck = await db.execute(
        sql.raw(`SELECT count(*)::int AS cnt FROM "gm_hero_binding_audit";`),
      );
      expect(bindingCheck.rows).toBeDefined();

      // Reaplica 0029_hero_companions.sql e confirma criação íntegra
      for (const stmt of ddl
        .split("--> statement-breakpoint")
        .map((s) => s.replace(/^\s*--.*$/gm, "").trim())
        .filter((s) => s.length > 0)) {
        await db.execute(sql.raw(stmt));
      }
      const afterReapply = await companionStore.listCompanionsForOwner("gm_hero", summitHeroId);
      expect(afterReapply).toEqual([]);
    });
  },
);
