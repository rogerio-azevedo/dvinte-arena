import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  startArenaCombat,
  startTacticalScenarioCombat,
} from "@/lib/game/arena-session";
import { generateCharacter } from "@/lib/game/generate-character";
import {
  applyAction,
  currentActor,
  getLegalActions,
  publicAc,
  publicTouchAc,
} from "@/lib/rules/combat/engine";
import {
  buildCompanionCombatantsForParty,
  chooseCompanionAction,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import type { CharacterBuild } from "@/lib/rules/types";
import {
  companionContainsSandboxArtifacts,
  isSandboxCompanionId,
} from "@/lib/server/arena-sandbox/snapshot";
import { arenaPayload } from "@/lib/server/arena-payload";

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

function makeSummitBuild(id: string, ownerId: string): CharacterBuild {
  return {
    id,
    name: "Summit Sintético Runtime",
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
    skillRanks: { handleAnimal: 8, concentration: 11 },
    feats: ["natural-spell"],
    weaponId: "quarterstaff",
    armorId: "leather",
    shieldId: null,
    spells: ["barkskin", "cure-light-wounds"],
    grimoire: {
      preparedSpells: {
        "2": ["barkskin", "barkskin"],
        "1": ["cure-light-wounds"],
      },
    },
    xp: 0,
  };
}

function makeOtherDruidBuild(id: string, ownerId: string): CharacterBuild {
  return {
    id,
    name: "Druida Fora Allowlist",
    ownerId,
    raceId: "human",
    classId: "druid",
    level: 8,
    classes: [{ classId: "druid", level: 8 }],
    alignment: "N",
    baseScores: { str: 12, dex: 14, con: 14, int: 10, wis: 16, cha: 10 },
    skillRanks: { handleAnimal: 5 },
    feats: ["natural-spell"],
    weaponId: "quarterstaff",
    armorId: "leather",
    shieldId: null,
    spells: ["barkskin"],
    xp: 0,
  };
}

describe.skipIf(!HAS_QA_DB)(
  "Runtime Ponta a Ponta (Fatia A + B + C) em Postgres descartável — Sandbox, Local/Tático, Lobby/PvP/Revanche e Mesa GM",
  () => {
    const ORIGIN = "http://localhost:3000";
    const PASS = "RuntimeQa!2026";
    const GM_EMAIL = `gm.rt.${randomUUID().slice(0, 8)}@dvinte.local`;
    const JARDEL_EMAIL = `jardel.rt.${randomUUID().slice(0, 8)}@dvinte.local`;
    const RIVAL_EMAIL = `rival.rt.${randomUUID().slice(0, 8)}@dvinte.local`;
    const CAMPB_PLAYER_EMAIL = `campb.rt.${randomUUID().slice(0, 8)}@dvinte.local`;

    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");
    let companionStore: typeof import("@/lib/server/companions/store");
    let sandboxSnapshotRoute: typeof import("@/app/api/arena/local/sandbox-snapshot/route");
    let playableHeroesRoute: typeof import("@/app/api/arena/playable-heroes/route");
    let localSettleRoute: typeof import("@/app/api/arena/local/settle/route");
    let arenaActionRoute: typeof import("@/app/api/arena/[id]/action/route");
    let arenaNextRoute: typeof import("@/app/api/arena/[id]/next/route");
    let lobbies: typeof import("@/lib/server/lobbies");
    let arenas: typeof import("@/lib/server/arenas");
    let rewards: typeof import("@/lib/server/rewards");

    let gmUserId = "";
    let jardelUserId = "";
    let jardelCookie = "";
    let rivalUserId = "";
    let rivalCookie = "";
    let campBPlayerId = "";

    let campaignAId = "";
    let campaignBId = "";
    let summitHeroId = "";
    let rivalDruidHeroId = "";
    let campBHeroId = "";
    let jardelAccountCharId = "";
    let rivalAccountCharId = "";
    let dinoCompanionId = "";
    let campBCompanionId = "";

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
        process.env.BETTER_AUTH_SECRET || "qa-runtime-secret-at-least-32-chars-2026";
      process.env.GM_CAMPAIGN_ENABLED = "true";
      process.env.ARENA_CAMPAIGN_SANDBOX_ENABLED = "true";
      delete process.env.ARENA_CAMPAIGN_SANDBOX_ALLOWLIST;
      delete process.env.ANIMAL_COMPANIONS_ENABLED;
      delete process.env.ANIMAL_COMPANIONS_ALLOWLIST;

      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      authRoutes = await import("@/app/api/auth/[...all]/route");
      gmStore = await import("@/lib/server/gm-campaign/store");
      companionStore = await import("@/lib/server/companions/store");
      sandboxSnapshotRoute = await import("@/app/api/arena/local/sandbox-snapshot/route");
      playableHeroesRoute = await import("@/app/api/arena/playable-heroes/route");
      localSettleRoute = await import("@/app/api/arena/local/settle/route");
      arenaActionRoute = await import("@/app/api/arena/[id]/action/route");
      arenaNextRoute = await import("@/app/api/arena/[id]/next/route");
      lobbies = await import("@/lib/server/lobbies");
      arenas = await import("@/lib/server/arenas");
      rewards = await import("@/lib/server/rewards");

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

      const gm = await createAccount("Mestre Runtime QA", GM_EMAIL);
      gmUserId = gm.userId;

      const jardel = await createAccount("Jardel Runtime QA", JARDEL_EMAIL);
      jardelUserId = jardel.userId;
      jardelCookie = jardel.cookie;

      const rival = await createAccount("Rival Runtime QA", RIVAL_EMAIL);
      rivalUserId = rival.userId;
      rivalCookie = rival.cookie;

      const campBPlayer = await createAccount("CampB Runtime QA", CAMPB_PLAYER_EMAIL);
      campBPlayerId = campBPlayer.userId;

      const campA = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha A (QA Runtime)",
        description: "Isolada",
        alias: "Mestre A",
        settings: {
          version: 1,
          showEnemyHpToPlayers: false,
          allowPlayerFreeRoll: true,
          defaultAiDifficulty: "adventurer",
        },
      });
      campaignAId = campA.id;

      const campB = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha B (QA Isolamento)",
        description: "Outra campanha",
        alias: "Mestre B",
        settings: {
          version: 1,
          showEnemyHpToPlayers: false,
          allowPlayerFreeRoll: true,
          defaultAiDifficulty: "adventurer",
        },
      });
      campaignBId = campB.id;

      await db.insert(schema.gmMember).values([
        { campaignId: campaignAId, userId: jardelUserId, role: "player", status: "active", alias: "Jardel QA" },
        { campaignId: campaignAId, userId: rivalUserId, role: "player", status: "active", alias: "Rival QA" },
        { campaignId: campaignBId, userId: campBPlayerId, role: "player", status: "active", alias: "Player B" },
      ]);

      summitHeroId = `hero_summit_rt_${randomUUID().slice(0, 8)}`;
      const summitBuild = makeSummitBuild(summitHeroId, jardelUserId);
      rivalDruidHeroId = `hero_rival_rt_${randomUUID().slice(0, 8)}`;
      const rivalDruidBuild = makeOtherDruidBuild(rivalDruidHeroId, rivalUserId);
      campBHeroId = `hero_campb_rt_${randomUUID().slice(0, 8)}`;
      const campBBuild = makeOtherDruidBuild(campBHeroId, campBPlayerId);

      const nowIso = new Date().toISOString();
      await db.insert(schema.gmHero).values([
        {
          id: summitHeroId,
          campaignId: campaignAId,
          ownerId: jardelUserId,
          name: summitBuild.name,
          classId: "druid",
          level: 13,
          build: summitBuild,
          vitals: { currentHp: 60, maxHpSnapshot: 94, nonlethalDamage: 0, conditions: [], updatedAt: nowIso },
        },
        {
          id: rivalDruidHeroId,
          campaignId: campaignAId,
          ownerId: rivalUserId,
          name: rivalDruidBuild.name,
          classId: "druid",
          level: 8,
          build: rivalDruidBuild,
          vitals: { currentHp: 60, maxHpSnapshot: 60, nonlethalDamage: 0, conditions: [], updatedAt: nowIso },
        },
        {
          id: campBHeroId,
          campaignId: campaignBId,
          ownerId: campBPlayerId,
          name: campBBuild.name,
          classId: "druid",
          level: 8,
          build: campBBuild,
          vitals: { currentHp: 60, maxHpSnapshot: 60, nonlethalDamage: 0, conditions: [], updatedAt: nowIso },
        },
      ]);

      jardelAccountCharId = `pc_jardel_${randomUUID().slice(0, 8)}`;
      const jardelFighter = {
        ...generateCharacter({ classId: "fighter", level: 6, seed: 301 }),
        id: jardelAccountCharId,
        name: "Guerreiro Avulso Jardel",
        ownerId: jardelUserId,
      };
      rivalAccountCharId = `pc_rival_${randomUUID().slice(0, 8)}`;
      const rivalFighter = {
        ...generateCharacter({ classId: "fighter", level: 13, seed: 302 }),
        id: rivalAccountCharId,
        name: "Guerreiro Rival",
        ownerId: rivalUserId,
      };
      await db.insert(schema.character).values([
        {
          id: jardelAccountCharId,
          ownerId: jardelUserId,
          name: jardelFighter.name,
          raceId: jardelFighter.raceId,
          classId: jardelFighter.classId,
          level: jardelFighter.level,
          xp: jardelFighter.xp,
          build: jardelFighter,
        },
        {
          id: rivalAccountCharId,
          ownerId: rivalUserId,
          name: rivalFighter.name,
          raceId: rivalFighter.raceId,
          classId: rivalFighter.classId,
          level: rivalFighter.level,
          xp: rivalFighter.xp,
          build: rivalFighter,
        },
      ]);

      // Cria Dino Sauro oficial persistido para Summit (com nota privada do Mestre + PV ferido 19/39 para provar reset em Sandbox!)
      process.env.ANIMAL_COMPANIONS_ENABLED = "true";
      delete process.env.ANIMAL_COMPANIONS_ALLOWLIST;
      const createdDino = await companionStore.createCompanionForOwner({
        actor: { userId: gmUserId, email: GM_EMAIL, role: "gm" },
        ownerContext: "gm_hero",
        ownerEntityId: summitHeroId,
        ownerUserId: jardelUserId,
        campaignId: campaignAId,
        ownerBuild: summitBuild,
        name: "Dino Sauro",
        speciesId: "fleshraker",
        knownTricks: ["attack", "defend", "heel"],
        bonusTricks: ["guard", "track"],
        notes: "SEGREDO DO MESTRE: vínculo ancestral confidencial",
        legacyAudit: {
          sourceRef: "ficha-legada-29",
          historicalMaxHp: 39,
          authorizedByUserId: gmUserId,
          authorizedAt: nowIso,
          pendingReviewNotesPt: [],
        },
      });
      dinoCompanionId = createdDino.record.id;
      // Simula que na campanha oficial Dino está ferido com 19/39 PV
      await db
        .update(schema.heroCompanion)
        .set({
          vitals: { ...createdDino.record.vitals, currentHp: 19, maxHp: 39 },
        })
        .where(eq(schema.heroCompanion.id, dinoCompanionId));

      // Cria companheiro para rival (fora da allowlist depois) e outro para Campanha B (isolamento!)
      await companionStore.createCompanionForOwner({
        actor: { userId: gmUserId, email: GM_EMAIL, role: "gm" },
        ownerContext: "gm_hero",
        ownerEntityId: rivalDruidHeroId,
        ownerUserId: rivalUserId,
        campaignId: campaignAId,
        ownerBuild: rivalDruidBuild,
        name: "Lobo Rival",
        speciesId: "wolf",
      });
      const createdCampBComp = await companionStore.createCompanionForOwner({
        actor: { userId: gmUserId, email: GM_EMAIL, role: "gm" },
        ownerContext: "gm_hero",
        ownerEntityId: campBHeroId,
        ownerUserId: campBPlayerId,
        campaignId: campaignBId,
        ownerBuild: campBBuild,
        name: "Lobo Campanha B",
        speciesId: "wolf",
      });
      campBCompanionId = createdCampBComp.record.id;
    });

    afterAll(() => {
      delete process.env.ANIMAL_COMPANIONS_ENABLED;
      delete process.env.ANIMAL_COMPANIONS_ALLOWLIST;
    });

    test("1. Rotas reais Arena Local Sandbox + Treino Tático: flag/allowlist, snapshot duplo isolado, Barkskin 20→23, dois Fleshrakers, bloqueio de posicionamento e ZERO write-back (SHA-256)", async () => {
      const [heroBefore] = await db.select().from(schema.gmHero).where(eq(schema.gmHero.id, summitHeroId));
      const [dinoBefore] = await db.select().from(schema.heroCompanion).where(eq(schema.heroCompanion.id, dinoCompanionId));
      const heroHashBefore = sha256Json(heroBefore);
      const dinoHashBefore = sha256Json(dinoBefore);

      // (a) Flag OFF -> fail-closed: Summit entra, mas companions === []
      process.env.ANIMAL_COMPANIONS_ENABLED = "false";
      delete process.env.ANIMAL_COMPANIONS_ALLOWLIST;
      const resFlagOff = await sandboxSnapshotRoute.POST(
        nextReq("/api/arena/local/sandbox-snapshot", {
          method: "POST",
          cookie: jardelCookie,
          json: { heroRefs: [{ kind: "campaign-hero", campaignId: campaignAId, heroId: summitHeroId }] },
        }),
      );
      expect(resFlagOff.status).toBe(200);
      const bodyFlagOff = (await resFlagOff.json()) as { builds: CharacterBuild[]; companions: AnimalCompanionRecord[] };
      expect(bodyFlagOff.builds).toHaveLength(1);
      expect(bodyFlagOff.companions).toEqual([]);

      // (b) Flag ON + allowlist restrita a Jardel
      process.env.ANIMAL_COMPANIONS_ENABLED = "true";
      process.env.ANIMAL_COMPANIONS_ALLOWLIST = `${jardelUserId},${gmUserId}`;

      // Payload adulterado tentando injetar companionIds arbitrários -> 400!
      const resTampered = await sandboxSnapshotRoute.POST(
        nextReq("/api/arena/local/sandbox-snapshot", {
          method: "POST",
          cookie: jardelCookie,
          json: {
            heroRefs: [{ kind: "campaign-hero", campaignId: campaignAId, heroId: summitHeroId }],
            companionIds: [campBCompanionId],
          },
        }),
      );
      expect(resTampered.status).toBe(400);

      // Rival tentando roubar Summit -> 404!
      const resSteal = await sandboxSnapshotRoute.POST(
        nextReq("/api/arena/local/sandbox-snapshot", {
          method: "POST",
          cookie: rivalCookie,
          json: { heroRefs: [{ kind: "campaign-hero", campaignId: campaignAId, heroId: summitHeroId }] },
        }),
      );
      expect(resSteal.status).toBe(404);

      // Rival com seu próprio druida FORA da allowlist -> companions === []!
      const resRivalOutsideAllowlist = await sandboxSnapshotRoute.POST(
        nextReq("/api/arena/local/sandbox-snapshot", {
          method: "POST",
          cookie: rivalCookie,
          json: { heroRefs: [{ kind: "campaign-hero", campaignId: campaignAId, heroId: rivalDruidHeroId }] },
        }),
      );
      expect(resRivalOutsideAllowlist.status).toBe(200);
      const rivalBody = (await resRivalOutsideAllowlist.json()) as { companions: AnimalCompanionRecord[] };
      expect(rivalBody.companions).toEqual([]);

      // (c) Rota real GET /api/arena/playable-heroes mostra Dino Sauro sem vazar segredo GM
      const resPlayable = await playableHeroesRoute.GET(
        nextReq("/api/arena/playable-heroes", { cookie: jardelCookie }),
      );
      expect(resPlayable.status).toBe(200);
      const playableText = await resPlayable.text();
      expect(playableText).not.toContain("SEGREDO DO MESTRE");
      const playableBody = JSON.parse(playableText) as {
        campaignHeroes: Array<{ activeCompanion?: { name: string; miniId: string } }>;
      };
      expect(playableBody.campaignHeroes[0]?.activeCompanion?.name).toBe("Dino Sauro");
      expect(playableBody.campaignHeroes[0]?.activeCompanion?.miniId).toBe("fleshraker-dino");

      // (d) Rota real POST /api/arena/local/sandbox-snapshot para Jardel (multi-char: Summit + Guerreiro Avulso)
      const resSnap = await sandboxSnapshotRoute.POST(
        nextReq("/api/arena/local/sandbox-snapshot", {
          method: "POST",
          cookie: jardelCookie,
          json: {
            heroRefs: [
              { kind: "campaign-hero", campaignId: campaignAId, heroId: summitHeroId },
              { kind: "account-character", characterId: jardelAccountCharId },
            ],
          },
        }),
      );
      expect(resSnap.status).toBe(200);
      const snapText = await resSnap.text();
      expect(snapText).not.toContain("SEGREDO DO MESTRE");
      expect(snapText).not.toContain(dinoCompanionId);
      const snap = JSON.parse(snapText) as {
        progressionPolicy: "sandbox";
        builds: CharacterBuild[];
        companions: AnimalCompanionRecord[];
      };
      expect(snap.progressionPolicy).toBe("sandbox");
      expect(snap.builds).toHaveLength(2);
      expect(snap.companions).toHaveLength(1);
      const sbxSummitBuild = snap.builds[0]!;
      const sbxDinoRec = snap.companions[0]!;
      expect(isSandboxCompanionId(sbxDinoRec.id)).toBe(true);
      expect(companionContainsSandboxArtifacts(sbxDinoRec)).toBe(true);
      expect(sbxDinoRec.ownerEntityId).toBe(sbxSummitBuild.id);
      expect(sbxDinoRec.campaignId).toBeUndefined();
      expect(sbxDinoRec.notes).toBeUndefined();
      // Vital resetado para PV cheio de treino (39/39), apesar de 19/39 na campanha oficial!
      expect(sbxDinoRec.vitals.currentHp).toBe(39);
      expect(sbxDinoRec.vitals.maxHp).toBe(39);

      // (e) Entra de verdade no combate da Arena Local + Treino Tático!
      const started = startArenaCombat({
        builds: snap.builds,
        companions: snap.companions,
        stage: 1,
        seed: 707,
        autoMonsters: false,
      });
      expect(started.warnings).toEqual([]);
      const party = started.combat.combatants.filter((c) => c.team === "party");
      expect(party).toHaveLength(3); // Summit + Guerreiro + Dino Sauro (zero duplicação!)
      const summitUnit = party.find((c) => c.id === sbxSummitBuild.id)!;
      const dinoUnit = party.find((c) => c.companionMeta?.companionId === sbxDinoRec.id)!;
      expect(dinoUnit.miniId).toBe("fleshraker-dino");
      expect(dinoUnit.hp).toBe(39);
      expect(dinoUnit.ownerId).toBe(jardelUserId);
      expect(
        Math.max(
          Math.abs(dinoUnit.position.x - summitUnit.position.x),
          Math.abs(dinoUnit.position.y - summitUnit.position.y),
        ),
      ).toBe(1);

      // Transforma Summit em Fleshraker (2 Fleshrakers simultâneos) e aplica Pele de Árvore NC 8 -> CA 20 -> 23!
      let st = started.combat;
      // Avança até o turno do Summit
      for (let guard = 0; guard < 12 && currentActor(st).id !== summitUnit.id; guard++) {
        st = applyAction(st, { type: "end-turn", actorId: currentActor(st).id });
      }
      st = applyAction(st, {
        type: "transform",
        actorId: summitUnit.id,
        formId: "fleshraker",
        transformationSource: "wild-shape",
      });
      const summitFlesh = st.combatants.find((c) => c.id === summitUnit.id)!;
      const dinoStillSeparate = st.combatants.find((c) => c.id === dinoUnit.id)!;
      expect(summitFlesh.miniId).toBe("fleshraker");
      expect(dinoStillSeparate.miniId).toBe("fleshraker-dino");
      expect(publicAc(summitFlesh, st)).toBe(20);
      expect(publicTouchAc(summitFlesh, st)).toBe(14);
      // Mesmo turno após transformar: cast bloqueado
      expect(getLegalActions(st).some((a) => a.type === "cast" && a.spellId === "barkskin")).toBe(false);

      // Comanda Dino via Elo (ação livre) no turno do Summit
      st = applyAction(st, {
        type: "command-companion",
        actorId: summitUnit.id,
        targetId: dinoUnit.id,
        trickId: "attack",
      });

      // Próxima rodada -> turno do Summit novamente -> conjura Pele de Árvore NC 8 (+3) -> CA 20 -> 23 imediato!
      st = applyAction(st, { type: "end-turn", actorId: summitUnit.id });
      for (let guard = 0; guard < 12 && currentActor(st).id !== summitUnit.id; guard++) {
        const cur = currentActor(st);
        if (cur.id === dinoUnit.id) {
          const aiAct = chooseCompanionAction(st, cur);
          st = applyAction(st, aiAct);
          if (currentActor(st).id === dinoUnit.id) {
            st = applyAction(st, { type: "end-turn", actorId: dinoUnit.id });
          }
        } else {
          st = applyAction(st, { type: "end-turn", actorId: cur.id });
        }
      }
      st = applyAction(st, {
        type: "cast",
        actorId: summitUnit.id,
        spellId: "barkskin",
        targetId: summitUnit.id,
      });
      const summitBuffed = st.combatants.find((c) => c.id === summitUnit.id)!;
      expect(publicAc(summitBuffed, st)).toBe(23);
      expect(publicTouchAc(summitBuffed, st)).toBe(14);

      // Treino Tático (Arena Vertical) também traz Dino Sauro adjacente!
      const tactical = startTacticalScenarioCombat({
        scenarioId: "vertical-arena",
        builds: [sbxSummitBuild],
        companions: [sbxDinoRec],
        seed: 4201,
        autoMonsters: false,
      });
      expect(tactical.combat.combatants.filter((c) => c.companionMeta)).toHaveLength(1);

      // Sem casa livre adjacente (raio 1 e 2 bloqueados por paredes): sinaliza motivo claro sem crash!
      const walledMap = {
        width: 5,
        height: 5,
        walls: Array.from({ length: 25 }, (_, i) => `${i % 5},${Math.floor(i / 5)}`).filter(
          (k) => k !== "2,2",
        ),
      };
      const walledSummit = { ...summitUnit, position: { x: 2, y: 2 } };
      const blocked = buildCompanionCombatantsForParty({
        partyCombatants: [walledSummit],
        ownerBuilds: [sbxSummitBuild],
        companions: [sbxDinoRec],
        map: walledMap,
      });
      expect(blocked.companions).toHaveLength(0);
      expect(blocked.warnings[0]).toMatch(/Não foi possível posicionar Dino Sauro/i);

      // Tentar gravar sandbox ou companion no endpoint permanente local/settle -> 403!
      const settleAttempt = await localSettleRoute.POST(
        nextReq("/api/arena/local/settle", {
          method: "POST",
          cookie: jardelCookie,
          json: { builds: snap.builds, combat: { ...st, status: "party_won" }, stage: 1 },
        }),
      );
      expect(settleAttempt.status).toBe(403);

      // PROVA SHA-256: ZERO WRITE-BACK no gm_hero e hero_companion oficiais!
      const [heroAfter] = await db.select().from(schema.gmHero).where(eq(schema.gmHero.id, summitHeroId));
      const [dinoAfter] = await db.select().from(schema.heroCompanion).where(eq(schema.heroCompanion.id, dinoCompanionId));
      expect(sha256Json(heroAfter)).toBe(heroHashBefore);
      expect(sha256Json(dinoAfter)).toBe(dinoHashBefore);
    });

    test("2. Online Lobby Coop (Stage 1 → Reward → Stage 2 Next) + PvP + Revanche: Dino sem slot extra, rival bloqueado (403), reconexão sem duplicar e ZERO write-back", async () => {
      process.env.ANIMAL_COMPANIONS_ENABLED = "true";
      process.env.ANIMAL_COMPANIONS_ALLOWLIST = `${jardelUserId},${gmUserId}`;

      const [heroBefore] = await db.select().from(schema.gmHero).where(eq(schema.gmHero.id, summitHeroId));
      const [dinoBefore] = await db.select().from(schema.heroCompanion).where(eq(schema.heroCompanion.id, dinoCompanionId));
      const heroHashBefore = sha256Json(heroBefore);
      const dinoHashBefore = sha256Json(dinoBefore);

      // (a) Lobby Coop Sandbox (Jardel Summit + Rival Fighter = 2 slots humanos, Dino não conta como slot!)
      const created = await lobbies.createLobby(jardelUserId, { name: "Sala Coop Dino QA" });
      await lobbies.enterRoom(rivalUserId, { code: created.code });
      await lobbies.changeRoom(jardelUserId, created.id, "character", {
        heroRef: { kind: "campaign-hero", campaignId: campaignAId, heroId: summitHeroId },
      });
      await lobbies.changeRoom(rivalUserId, created.id, "character", {
        heroRef: { kind: "account-character", characterId: rivalAccountCharId },
      });
      await lobbies.changeRoom(jardelUserId, created.id, "ready");
      await lobbies.changeRoom(rivalUserId, created.id, "ready");
      const startedRoom = await lobbies.changeRoom(jardelUserId, created.id, "start");
      expect("arenaId" in startedRoom && startedRoom.arenaId).toBeTruthy();
      const coopArenaId = (startedRoom as { arenaId: string }).arenaId;

      const loadedCoop = await arenas.loadArena(coopArenaId);
      expect(loadedCoop?.progressionPolicy).toBe("sandbox");
      expect(loadedCoop?.participants).toHaveLength(2); // Dino NÃO ocupa slot de participante!
      const coopDinos = loadedCoop!.combat.combatants.filter((c) => c.companionMeta);
      expect(coopDinos).toHaveLength(1);
      expect(isSandboxCompanionId(coopDinos[0]!.companionMeta!.companionId)).toBe(true);
      expect(coopDinos[0]!.ownerId).toBe(jardelUserId);

      // Recarrega arena (reconexão) -> zero duplicação!
      const reloadedCoop = await arenas.loadArena(coopArenaId);
      expect(reloadedCoop!.combat.combatants.filter((c) => c.companionMeta)).toHaveLength(1);

      // Simula término do countdown do lobby (`availableAtMs`) e resolve iniciativa interativa canônica dos 2 donos
      let initArena = await arenas.loadArena(coopArenaId);
      if (initArena?.combat.interactiveRolls?.pending) {
        const nowPastCountdown = Date.now() - 1000;
        for (const req of initArena.combat.interactiveRolls.pending) {
          req.availableAtMs = nowPastCountdown;
        }
        await arenas.saveArena(initArena);
        initArena = await arenas.loadArena(coopArenaId);
      }
      for (const req of initArena!.combat.interactiveRolls?.pending ?? []) {
        const cookie = req.authorizedOwnerUserId === jardelUserId ? jardelCookie : rivalCookie;
        const r = await arenaActionRoute.POST(
          nextReq(`/api/arena/${coopArenaId}/action`, {
            method: "POST",
            cookie,
            json: { type: "resolve-roll", actorId: req.actorId, rollRequestId: req.id },
          }),
          { params: Promise.resolve({ id: coopArenaId }) },
        );
        expect(r.status).toBe(200);
      }
      initArena = await arenas.loadArena(coopArenaId);

      // Força turno do Dino Sauro e testa autorização real via POST /api/arena/[id]/action:
      // Rival tenta controlar Dino -> 403! Jardel controla Dino -> 200!
      const dinoIdx = initArena!.combat.initiative.findIndex((i) => i.id === coopDinos[0]!.id);
      initArena!.combat.turnIndex = dinoIdx;
      const savedTurn = await arenas.saveArena(initArena!);
      expect(savedTurn.ok).toBe(true);

      const rivalControlAttempt = await arenaActionRoute.POST(
        nextReq(`/api/arena/${coopArenaId}/action`, {
          method: "POST",
          cookie: rivalCookie,
          json: { type: "end-turn", actorId: coopDinos[0]!.id },
        }),
        { params: Promise.resolve({ id: coopArenaId }) },
      );
      expect(rivalControlAttempt.status).toBe(403);

      const ownerControl = await arenaActionRoute.POST(
        nextReq(`/api/arena/${coopArenaId}/action`, {
          method: "POST",
          cookie: jardelCookie,
          json: { type: "end-turn", actorId: coopDinos[0]!.id },
        }),
        { params: Promise.resolve({ id: coopArenaId }) },
      );
      expect(ownerControl.status).toBe(200);

      // Vitória da Etapa 1 -> Recompensa (sem XP/loot separado para Dino) -> Etapa 2 via POST /api/arena/[id]/next!
      const preNext = await arenas.loadArena(coopArenaId);
      preNext!.combat.status = "party_won";
      await arenas.saveArena(preNext!);

      const rewardRes = await rewards.grantArenaReward(coopArenaId, jardelUserId);
      expect(rewardRes.ok).toBe(true);
      if (rewardRes.ok) {
        expect(Object.keys(rewardRes.reward.items)).toHaveLength(2); // Apenas os 2 heróis humanos!
      }

      const nextStageRes = await arenaNextRoute.POST(
        nextReq(`/api/arena/${coopArenaId}/next`, { method: "POST", cookie: jardelCookie }),
        { params: Promise.resolve({ id: coopArenaId }) },
      );
      expect(nextStageRes.status).toBe(200);
      const nextBody = (await nextStageRes.json()) as { stage: number; combat: { combatants: Array<{ companionMeta?: { companionId: string } }> } };
      expect(nextBody.stage).toBe(2);
      const stage2Dinos = nextBody.combat.combatants.filter((c) => c.companionMeta);
      expect(stage2Dinos).toHaveLength(1);
      expect(isSandboxCompanionId(stage2Dinos[0]!.companionMeta!.companionId)).toBe(true);

      // (b) PvP Sandbox + Balanceamento + Mascara HP para rival + Revanche sem duplicar Dino!
      const pvpLobby = await lobbies.createLobby(jardelUserId, { name: "Sala PvP Dino QA" });
      await lobbies.enterRoom(rivalUserId, { code: pvpLobby.code });
      await lobbies.changeRoom(jardelUserId, pvpLobby.id, "pvp", "on");
      await lobbies.changeRoom(jardelUserId, pvpLobby.id, "character", {
        heroRef: { kind: "campaign-hero", campaignId: campaignAId, heroId: summitHeroId },
      });
      await lobbies.changeRoom(rivalUserId, pvpLobby.id, "character", {
        heroRef: { kind: "account-character", characterId: rivalAccountCharId },
      });
      await lobbies.changeRoom(jardelUserId, pvpLobby.id, "pvp", "balanced");
      await lobbies.changeRoom(jardelUserId, pvpLobby.id, "ready");
      await lobbies.changeRoom(rivalUserId, pvpLobby.id, "ready");
      const pvpStarted = await lobbies.changeRoom(jardelUserId, pvpLobby.id, "start");
      const pvpArenaId = (pvpStarted as { arenaId: string }).arenaId;
      const pvpArena = await arenas.loadArena(pvpArenaId);
      expect(pvpArena?.mode).toBe("pvp");
      expect(pvpArena?.participants).toHaveLength(2);
      const pvpDino = pvpArena!.combat.combatants.find((c) => c.companionMeta)!;
      const pvpSummit = pvpArena!.combat.combatants.find((c) => c.ownerId === jardelUserId && !c.companionMeta)!;
      expect(pvpDino.team).toBe(pvpSummit.team);
      expect(pvpDino.ownerId).toBe(jardelUserId);

      // Projeção PvP para o rival mascara PV exato do Dino!
      const rivalView = arenaPayload(pvpArena!, rivalUserId);
      const dinoInRivalView = rivalView.combat.combatants.find((c) => c.id === pvpDino.id)!;
      expect(dinoInRivalView.maxHp).toBe(1);

      // Encerra PvP e abre Revanche -> nova partida com 1 Dino fresco, zero duplicação!
      pvpArena!.combat.status = "party_won";
      await arenas.saveArena(pvpArena!);
      await lobbies.changeRoom(jardelUserId, pvpLobby.id, "rematch");
      await lobbies.changeRoom(jardelUserId, pvpLobby.id, "ready");
      await lobbies.changeRoom(rivalUserId, pvpLobby.id, "ready");
      const rematchStarted = await lobbies.changeRoom(jardelUserId, pvpLobby.id, "start");
      const rematchArena = await arenas.loadArena((rematchStarted as { arenaId: string }).arenaId);
      expect(rematchArena!.combat.combatants.filter((c) => c.companionMeta)).toHaveLength(1);

      // ZERO WRITE-BACK comprovado por SHA-256!
      const [heroAfter] = await db.select().from(schema.gmHero).where(eq(schema.gmHero.id, summitHeroId));
      const [dinoAfter] = await db.select().from(schema.heroCompanion).where(eq(schema.heroCompanion.id, dinoCompanionId));
      expect(sha256Json(heroAfter)).toBe(heroHashBefore);
      expect(sha256Json(dinoAfter)).toBe(dinoHashBefore);
    });

    test("3. Mesa GM real: start_encounter, 2 Fleshrakers, Barkskin 20→23, segredo GM protegido, isolamento Campanha B, reload, dano/descanso e morte persistida sem ressuscitação grátis", async () => {
      process.env.ANIMAL_COMPANIONS_ENABLED = "true";
      process.env.ANIMAL_COMPANIONS_ALLOWLIST = `${jardelUserId},${gmUserId}`;

      const [campBCompBefore] = await db
        .select()
        .from(schema.heroCompanion)
        .where(eq(schema.heroCompanion.id, campBCompanionId));
      const campBHashBefore = sha256Json(campBCompBefore);

      // Garante Dino ativo com 39/39 PV antes do encontro na Mesa GM
      await db
        .update(schema.heroCompanion)
        .set({
          status: "active",
          vitals: { currentHp: 39, maxHp: 39, nonlethalDamage: 0, conditions: [], updatedAt: new Date().toISOString() },
        })
        .where(eq(schema.heroCompanion.id, dinoCompanionId));

      const draft = {
        schemaVersion: 1 as const,
        title: "Emboscada QA Companheiro",
        objective: "Validar runtime de companheiro na Mesa GM",
        publicDescription: "Clareira aberta",
        mapPresetId: "blank:grid",
        aiDifficulty: "adventurer" as const,
        units: [
          {
            unitId: "u-orc-mesa-1",
            label: "Orc da Clareira",
            source: { kind: "srd" as const, templateId: "orc" },
            team: "monsters" as const,
            position: { x: 8, y: 4 },
            control: "manual" as const,
          },
        ],
        partySpawns: [
          { x: 2, y: 4 },
          { x: 2, y: 6 },
        ],
      };
      const savedEnc = await gmStore.saveGmEncounterDraft(gmUserId, campaignAId, draft);
      const published = await gmStore.publishGmEncounter(gmUserId, campaignAId, savedEnc.id);
      const { sessionId } = await gmStore.openGmSession(gmUserId, campaignAId, {
        title: "Sessão QA Runtime",
      });

      const snap0 = await gmStore.readGmSessionSnapshot(gmUserId, campaignAId, sessionId);
      let rev = snap0.revision;

      // Inicia encontro real na Mesa GM -> Dino Sauro entra com vínculo, miniId `fleshraker-dino`, PV 39 e ownerId Jardel!
      const startRes = await gmStore.executeGmSessionCommand(gmUserId, campaignAId, sessionId, {
        expectedRevision: rev,
        idempotencyKey: `start-${randomUUID()}`,
        command: {
          type: "start_encounter",
          revisionId: published.revisionId,
          seed: 909,
        },
      });
      rev = Number(startRes.revision);

      // Reload do snapshot para o jogador Jardel e para o Rival -> zero duplicação e ZERO vazamento de segredo GM!
      const jardelSnap = await gmStore.readGmSessionSnapshot(jardelUserId, campaignAId, sessionId);
      expect(JSON.stringify(jardelSnap)).not.toContain("SEGREDO DO MESTRE");
      const encCombat = jardelSnap.encounter!.combat;
      const mesaDinos = encCombat.combatants.filter((c) => c.companionMeta);
      expect(mesaDinos).toHaveLength(1);
      const mesaDino = mesaDinos[0]!;
      expect(mesaDino.companionMeta?.companionId).toBe(dinoCompanionId);
      expect(mesaDino.miniId).toBe("fleshraker-dino");
      expect(mesaDino.hp).toBe(39);
      expect(mesaDino.ownerId).toBe(jardelUserId);

      // Resolve iniciativa interativa canônica na Mesa GM (donos + GM para NPCs)
      {
        let initSnap = await gmStore.readGmSessionSnapshot(gmUserId, campaignAId, sessionId);
        for (const req of initSnap.encounter!.combat.interactiveRolls?.pending ?? []) {
          const r = await gmStore.executeGmSessionCommand(
            req.authorizedOwnerUserId ?? gmUserId,
            campaignAId,
            sessionId,
            {
              expectedRevision: rev,
              idempotencyKey: `init-mesa-${req.id}-${randomUUID().slice(0, 6)}`,
              command: {
                type: "combat_action",
                action: { type: "resolve-roll", actorId: req.actorId, rollRequestId: req.id },
              },
            },
          );
          rev = Number(r.revision);
        }
        initSnap = await gmStore.readGmSessionSnapshot(gmUserId, campaignAId, sessionId);
        expect(initSnap.encounter!.combat.initiative.length).toBeGreaterThan(0);
      }

      // Rival NÃO tem permissão para agir no turno do Dino!
      const [runRow] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.sessionId, sessionId));
      const runClone = structuredClone(runRow!.data);
      const dinoInitIdx = runClone.combat.initiative.findIndex((i) => i.id === mesaDino.id);
      runClone.combat.turnIndex = dinoInitIdx;
      await db
        .update(schema.gmEncounterRun)
        .set({ data: runClone })
        .where(eq(schema.gmEncounterRun.id, runRow!.id));

      await expect(
        gmStore.executeGmSessionCommand(rivalUserId, campaignAId, sessionId, {
          expectedRevision: rev,
          idempotencyKey: `rival-dino-${randomUUID()}`,
          command: {
            type: "combat_action",
            action: { type: "end-turn", actorId: mesaDino.id },
          },
        }),
      ).rejects.toThrow();

      // Jardel age normalmente no turno do Dino (movimento / encerrar turno)
      const jardelMoveRes = await gmStore.executeGmSessionCommand(jardelUserId, campaignAId, sessionId, {
        expectedRevision: rev,
        idempotencyKey: `jardel-dino-${randomUUID()}`,
        command: {
          type: "combat_action",
          action: { type: "end-turn", actorId: mesaDino.id },
        },
      });
      rev = Number(jardelMoveRes.revision);

      // Turno do Summit: transforma em Fleshraker (não transforma o Dino!), turno seguinte conjura Pele de Árvore (CA 20->23)
      const [runRow2] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.sessionId, sessionId));
      const runSummit = structuredClone(runRow2!.data);
      const summitEntry = runSummit.combat.combatants.find((c) => c.id === summitHeroId)!;
      summitEntry.flatFooted = false;
      summitEntry.conditions = summitEntry.conditions.filter((cond) => cond !== "flat-footed");
      runSummit.combat.turnIndex = runSummit.combat.initiative.findIndex((i) => i.id === summitHeroId);
      await db
        .update(schema.gmEncounterRun)
        .set({ data: runSummit })
        .where(eq(schema.gmEncounterRun.id, runRow2!.id));

      const trRes = await gmStore.executeGmSessionCommand(jardelUserId, campaignAId, sessionId, {
        expectedRevision: rev,
        idempotencyKey: `summit-transform-${randomUUID()}`,
        command: {
          type: "combat_action",
          action: {
            type: "transform",
            actorId: summitHeroId,
            formId: "fleshraker",
            transformationSource: "wild-shape",
          },
        },
      });
      rev = Number(trRes.revision);

      const snapAfterTransform = await gmStore.readGmSessionSnapshot(jardelUserId, campaignAId, sessionId);
      const sAfterTr = snapAfterTransform.encounter!.combat.combatants.find((c) => c.id === summitHeroId)!;
      const dAfterTr = snapAfterTransform.encounter!.combat.combatants.find((c) => c.id === mesaDino.id)!;
      expect(sAfterTr.miniId).toBe("fleshraker");
      expect(dAfterTr.miniId).toBe("fleshraker-dino");
      expect(dAfterTr.activeTransformation).toBeUndefined();
      expect(publicAc(sAfterTr, snapAfterTransform.encounter!.combat)).toBe(20);
      expect(publicTouchAc(sAfterTr, snapAfterTransform.encounter!.combat)).toBe(14);

      // Próximo turno do Summit na Mesa GM: conjura Pele de Árvore NC 8 (+3) -> CA 20 -> 23 imediato e Toque 14!
      const [runRowBark] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.sessionId, sessionId));
      const runBark = structuredClone(runRowBark!.data);
      const sReset = runBark.combat.combatants.find((c) => c.id === summitHeroId)!;
      sReset.usedStandard = false;
      runBark.combat.turnIndex = runBark.combat.initiative.findIndex((i) => i.id === summitHeroId);
      await db
        .update(schema.gmEncounterRun)
        .set({ data: runBark })
        .where(eq(schema.gmEncounterRun.id, runRowBark!.id));

      const barkRes = await gmStore.executeGmSessionCommand(jardelUserId, campaignAId, sessionId, {
        expectedRevision: rev,
        idempotencyKey: `summit-barkskin-${randomUUID()}`,
        command: {
          type: "combat_action",
          action: {
            type: "cast",
            actorId: summitHeroId,
            spellId: "barkskin",
            targetId: summitHeroId,
          },
        },
      });
      rev = Number(barkRes.revision);
      const snapAfterBark = await gmStore.readGmSessionSnapshot(jardelUserId, campaignAId, sessionId);
      const sAfterBark = snapAfterBark.encounter!.combat.combatants.find((c) => c.id === summitHeroId)!;
      expect(publicAc(sAfterBark, snapAfterBark.encounter!.combat)).toBe(23);
      expect(publicTouchAc(sAfterBark, snapAfterBark.encounter!.combat)).toBe(14);

      // Aplica dano legítimo ao Dino (39 -> 24 PV) e persiste idempotentemente via syncCombatHeroVitalsTx!
      const [runRowDmg] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.sessionId, sessionId));
      const runDmg = structuredClone(runRowDmg!.data);
      const dinoInRun = runDmg.combat.combatants.find((c) => c.id === mesaDino.id)!;
      dinoInRun.hp = 24;
      await db.transaction(async (tx) => {
        await gmStore.syncCombatHeroVitalsTx(tx, campaignAId, runDmg, new Date().toISOString());
      });
      const [dinoWounded1] = await db
        .select()
        .from(schema.heroCompanion)
        .where(eq(schema.heroCompanion.id, dinoCompanionId));
      expect(dinoWounded1!.vitals.currentHp).toBe(24);
      const revAfterWound = dinoWounded1!.revision;

      // Segunda chamada idêntica NÃO incrementa revision novamente!
      await db.transaction(async (tx) => {
        await gmStore.syncCombatHeroVitalsTx(tx, campaignAId, runDmg, new Date().toISOString());
      });
      const [dinoWounded2] = await db
        .select()
        .from(schema.heroCompanion)
        .where(eq(schema.heroCompanion.id, dinoCompanionId));
      expect(dinoWounded2!.revision).toBe(revAfterWound);

      // Encerra encontro + descanso longo (`rest_party`) -> Dino vivo recupera para 39/39 PV!
      const finishRes = await gmStore.executeGmSessionCommand(gmUserId, campaignAId, sessionId, {
        expectedRevision: rev,
        idempotencyKey: `finish-1-${randomUUID()}`,
        command: { type: "finish_encounter", outcome: "party_won", returnToScene: true },
      });
      rev = Number(finishRes.revision);

      const restRes = await gmStore.executeGmSessionCommand(gmUserId, campaignAId, sessionId, {
        expectedRevision: rev,
        idempotencyKey: `rest-1-${randomUUID()}`,
        command: { type: "rest_party", fullHeal: true, clearConditions: true },
      });
      rev = Number(restRes.revision);

      const [dinoHealed] = await db
        .select()
        .from(schema.heroCompanion)
        .where(eq(schema.heroCompanion.id, dinoCompanionId));
      expect(dinoHealed!.status).toBe("active");
      expect(dinoHealed!.vitals.currentHp).toBe(39);

      // Segundo encontro: morte real do Dino (hp = -14) -> persiste `status = "dead"` + 24h ritual;
      // descanso longo NÃO ressuscita Dino; terceiro encontro NÃO faz Dino morto spawnar!
      const start2 = await gmStore.executeGmSessionCommand(gmUserId, campaignAId, sessionId, {
        expectedRevision: rev,
        idempotencyKey: `start-2-${randomUUID()}`,
        command: { type: "start_encounter", revisionId: published.revisionId, seed: 910 },
      });
      rev = Number(start2.revision);

      const [sessAfterStart2] = await db
        .select()
        .from(schema.gmSession)
        .where(eq(schema.gmSession.id, sessionId));
      const [run2Row] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.id, sessAfterStart2!.activeRunId!));
      const run2Dead = structuredClone(run2Row!.data);
      const dino2 = run2Dead.combat.combatants.find((c) => c.companionMeta?.companionId === dinoCompanionId)!;
      dino2.hp = -14;
      await db
        .update(schema.gmEncounterRun)
        .set({ data: run2Dead })
        .where(eq(schema.gmEncounterRun.id, run2Row!.id));

      const finish2 = await gmStore.executeGmSessionCommand(gmUserId, campaignAId, sessionId, {
        expectedRevision: rev,
        idempotencyKey: `finish-2-${randomUUID()}`,
        command: { type: "finish_encounter", outcome: "retreat", returnToScene: true },
      });
      rev = Number(finish2.revision);

      const [dinoDead] = await db
        .select()
        .from(schema.heroCompanion)
        .where(eq(schema.heroCompanion.id, dinoCompanionId));
      expect(dinoDead!.status).toBe("dead");
      expect(dinoDead!.vitals.bondingHoursRemaining).toBe(24);

      const restAfterDeath = await gmStore.executeGmSessionCommand(gmUserId, campaignAId, sessionId, {
        expectedRevision: rev,
        idempotencyKey: `rest-2-${randomUUID()}`,
        command: { type: "rest_party", fullHeal: true, clearConditions: true },
      });
      rev = Number(restAfterDeath.revision);

      const [dinoStillDead] = await db
        .select()
        .from(schema.heroCompanion)
        .where(eq(schema.heroCompanion.id, dinoCompanionId));
      expect(dinoStillDead!.status).toBe("dead");

      // Terceiro encontro + Arena Sandbox após morte: Dino morto NÃO entra em nenhum dos dois!
      const start3 = await gmStore.executeGmSessionCommand(gmUserId, campaignAId, sessionId, {
        expectedRevision: rev,
        idempotencyKey: `start-3-${randomUUID()}`,
        command: { type: "start_encounter", revisionId: published.revisionId, seed: 911 },
      });
      rev = Number(start3.revision);
      const snap3 = await gmStore.readGmSessionSnapshot(jardelUserId, campaignAId, sessionId);
      expect(snap3.encounter!.combat.combatants.filter((c) => c.companionMeta)).toHaveLength(0);

      const sandboxAfterDeath = await sandboxSnapshotRoute.POST(
        nextReq("/api/arena/local/sandbox-snapshot", {
          method: "POST",
          cookie: jardelCookie,
          json: { heroRefs: [{ kind: "campaign-hero", campaignId: campaignAId, heroId: summitHeroId }] },
        }),
      );
      const sbxDeadBody = (await sandboxAfterDeath.json()) as { companions: AnimalCompanionRecord[] };
      expect(sbxDeadBody.companions).toEqual([]);

      // Isolamento entre campanhas comprovado: Campanha B intocada (SHA-256 idêntico)!
      const [campBCompAfter] = await db
        .select()
        .from(schema.heroCompanion)
        .where(eq(schema.heroCompanion.id, campBCompanionId));
      expect(sha256Json(campBCompAfter)).toBe(campBHashBefore);
    });
  },
);
