import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  arena,
  character,
  characterProgress,
  gmCampaign,
  gmHero,
  gmMember,
} from "@/lib/db/schema";
import { generateCharacter } from "@/lib/game/generate-character";
import type { CharacterBuild } from "@/lib/rules/types";

const ORIGIN = process.env.BETTER_AUTH_URL ?? "http://127.0.0.1:3491";

async function api(
  path: string,
  cookie?: string,
  data?: object,
  expectedStatus = 200,
) {
  const res = await fetch(ORIGIN + path, {
    method: data ? "POST" : "GET",
    headers: {
      origin: ORIGIN,
      ...(cookie ? { cookie } : {}),
      ...(data ? { "content-type": "application/json" } : {}),
    },
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
  const body = await res.json().catch(() => ({}));
  assert.equal(
    res.status,
    expectedStatus,
    `${path} expected ${expectedStatus}, got ${res.status}: ${JSON.stringify(body).slice(0, 300)}`,
  );
  const setCookie = res.headers.getSetCookie?.() ?? [];
  const sessionCookie = setCookie.map((c) => c.split(";")[0]).join("; ");
  return { body, cookie: sessionCookie || cookie };
}

async function hashOfficialTables(ids: {
  gmHeroIds: string[];
  characterIds: string[];
  campaignIds: string[];
}): Promise<string> {
  const [heroes, chars, prog, camps] = await Promise.all([
    db.select().from(gmHero).where(inArray(gmHero.id, ids.gmHeroIds)),
    db.select().from(character).where(inArray(character.id, ids.characterIds)),
    db
      .select()
      .from(characterProgress)
      .where(inArray(characterProgress.characterId, ids.characterIds)),
    db.select().from(gmCampaign).where(inArray(gmCampaign.id, ids.campaignIds)),
  ]);
  return createHash("sha256")
    .update(
      JSON.stringify({
        heroes: heroes.sort((a, b) => a.id.localeCompare(b.id)),
        chars: chars.sort((a, b) => a.id.localeCompare(b.id)),
        prog: prog.sort((a, b) => a.id.localeCompare(b.id)),
        camps: camps.sort((a, b) => a.id.localeCompare(b.id)),
      }),
    )
    .digest("hex");
}

async function run() {
  const dbUrl = new URL(process.env.DATABASE_URL!);
  assert.equal(dbUrl.hostname, "127.0.0.1");

  const suffix = randomUUID().slice(0, 8);
  const pw = `SbxPass!${suffix}`;
  const emailA = `sbx_player_a_${suffix}@example.invalid`;
  const emailB = `sbx_player_b_${suffix}@example.invalid`;
  const emailGm = `sbx_gm_${suffix}@example.invalid`;

  const [loginA, loginB, loginGm] = await Promise.all([
    api("/api/auth/sign-up/email", undefined, {
      name: "André Sintético",
      email: emailA,
      password: pw,
    }),
    api("/api/auth/sign-up/email", undefined, {
      name: "Breno Sintético",
      email: emailB,
      password: pw,
    }),
    api("/api/auth/sign-up/email", undefined, {
      name: "Mestre Sintético",
      email: emailGm,
      password: pw,
    }),
  ]);

  const userAId = loginA.body.user.id as string;
  const userBId = loginB.body.user.id as string;
  const gmUserId = loginGm.body.user.id as string;

  // Cria personagem avulso para Breno e para André
  const pcA: CharacterBuild = {
    ...generateCharacter({ classId: "ranger", level: 3, seed: 31 }),
    id: `pc_e2e_a_${suffix}`,
    name: "Arqueiro Avulso",
  };
  const pcB: CharacterBuild = {
    ...generateCharacter({ classId: "cleric", level: 3, seed: 32 }),
    id: `pc_e2e_b_${suffix}`,
    name: "Clérigo Avulso",
  };
  await api("/api/characters", loginA.cookie, pcA);
  await api("/api/characters", loginB.cookie, pcB);

  // Semeia campanha sintética ativa + herói reivindicado Fighter 7 / Justiciar 6 (nível 13, ferido)
  const campaignId = randomUUID();
  const heroId = randomUUID();
  const artifactWeaponId = `artifact:${randomUUID()}`;
  const kaelBuild: CharacterBuild = {
    ...generateCharacter({ classId: "fighter", level: 7, seed: 13 }),
    id: heroId,
    name: "Kael Sintético",
    ownerId: userAId,
    level: 13,
    xp: 90500,
    classes: [
      { classId: "fighter", level: 7 },
      { classId: "justiciar", level: 6 },
    ],
    weaponId: artifactWeaponId,
    bag: ["potion-cure-moderate", "manacles-masterwork", "longsword"],
    gear: { shoulders: "cloak-resistance-1" },
    goldCp: 25000,
    inventoryInstances: [
      {
        instanceId: artifactWeaponId,
        itemId: artifactWeaponId,
        quantity: 1,
        boundSlot: "weapon",
        identified: true,
        origin: "gm",
        campaignId,
        rulesVersion: "srd-3.5-v1",
        resolved: {
          namePt: "Espada da Vigília +2",
          slot: "weapon",
          summaryPt: "Espada longa mágica +2.",
          magical: true,
          priceCp: null,
          weightLb: 4,
          support: "automated",
          bonuses: [{ target: "attack", bonusType: "enhancement", amount: 2 }],
          baseId: "longsword",
          twoHanded: false,
          proficiency: "martial",
          weaponStats: {
            kind: "melee",
            damageMedium: "1d8",
            damageSmall: "1d6",
            damageType: "slashing",
            critRange: 19,
            critMultiplier: 2,
            rangeIncrement: 0,
          },
        },
        campaignArtifact: {
          artifactInstanceId: artifactWeaponId.replace("artifact:", ""),
          definitionId: `def_${suffix}`,
          definitionRevision: 1,
          campaignId,
          category: "weapon",
          homebrew: true,
        },
      },
    ],
  };

  await db.insert(gmCampaign).values({
    id: campaignId,
    ownerId: gmUserId,
    title: "As Cinzas Sintéticas",
    description: "Campanha descartável de homologação",
    privateNotes: "NOTA SECRETA DO MESTRE E2E",
    status: "active",
    settings: {
      version: 1,
      showEnemyHpToPlayers: false,
      allowPlayerFreeRoll: true,
      defaultAiDifficulty: "adventurer",
    },
  });
  await db.insert(gmMember).values([
    { campaignId, userId: gmUserId, role: "gm", status: "active", alias: "Mestre" },
    { campaignId, userId: userAId, role: "player", status: "active", alias: "André" },
  ]);
  await db.insert(gmHero).values({
    id: heroId,
    campaignId,
    ownerId: userAId,
    name: kaelBuild.name,
    classId: kaelBuild.classId,
    level: kaelBuild.level,
    build: kaelBuild,
    vitals: {
      currentHp: 12,
      maxHpSnapshot: 110,
      conditions: ["shaken"],
      updatedAt: new Date().toISOString(),
    },
  });

  const beforeHash = await hashOfficialTables({
    gmHeroIds: [heroId],
    characterIds: [pcA.id, pcB.id],
    campaignIds: [campaignId],
  });

  // 1. Playable heroes ACL via HTTP
  const playableA = await api("/api/arena/playable-heroes", loginA.cookie);
  assert.equal(playableA.body.sandboxEnabled, true);
  assert.equal(playableA.body.campaignHeroes.length, 1);
  assert.equal(playableA.body.campaignHeroes[0].ref.heroId, heroId);
  assert(!JSON.stringify(playableA.body).includes("NOTA SECRETA"));

  const playableB = await api("/api/arena/playable-heroes", loginB.cookie);
  assert.equal(playableB.body.campaignHeroes.length, 0);
  const playableGm = await api("/api/arena/playable-heroes", loginGm.cookie);
  assert.equal(playableGm.body.campaignHeroes.length, 0);

  // 2. Mixed PvE Lobby -> Ready Reset -> Start -> Reward -> Sandbox Equipment -> Next Stage
  const { body: pveRoom } = await api("/api/lobby", loginA.cookie, {
    name: "E2E PvE Sandbox",
  });
  await api("/api/lobby/join", loginB.cookie, { code: pveRoom.code });
  await api(`/api/lobby/${pveRoom.id}/character`, loginA.cookie, {
    heroRef: { kind: "account-character", characterId: pcA.id },
  });
  await api(`/api/lobby/${pveRoom.id}/character`, loginB.cookie, {
    heroRef: { kind: "account-character", characterId: pcB.id },
  });
  await api(`/api/lobby/${pveRoom.id}/ready`, loginB.cookie, {});

  // B tenta selecionar herói de campanha de A -> 404
  await api(
    `/api/lobby/${pveRoom.id}/character`,
    loginB.cookie,
    { heroRef: { kind: "campaign-hero", campaignId, heroId } },
    404,
  );

  // A seleciona Kael -> política vira sandbox e reseta pronto de B!
  const { body: flipped } = await api(
    `/api/lobby/${pveRoom.id}/character`,
    loginA.cookie,
    { heroRef: { kind: "campaign-hero", campaignId, heroId } },
  );
  assert.equal(flipped.progressionPolicy, "sandbox");
  assert.equal(flipped.mixedSandbox, true);
  assert.deepEqual(flipped.readyIds, []);

  // Tentativa de forjar policy no start -> 400
  await api(`/api/lobby/${pveRoom.id}/ready`, loginA.cookie, {});
  await api(`/api/lobby/${pveRoom.id}/ready`, loginB.cookie, {});
  await api(
    `/api/lobby/${pveRoom.id}/start`,
    loginA.cookie,
    { progressionPolicy: "legacy-persistent" },
    400,
  );

  const { body: startedPve } = await api(
    `/api/lobby/${pveRoom.id}/start`,
    loginA.cookie,
    {},
  );
  const pveArenaId = startedPve.arenaId as string;
  const { body: arenaState } = await api(
    `/api/arena/${pveArenaId}`,
    loginA.cookie,
  );
  assert.equal(arenaState.progressionPolicy, "sandbox");
  assert.equal(arenaState.sandbox, true);
  const kaelInstance = arenaState.builds.find(
    (b: CharacterBuild) => b.ownerId === userAId,
  ) as CharacterBuild;
  assert(kaelInstance.id.startsWith("sbx_"));
  assert.notEqual(kaelInstance.id, heroId);

  // Marca vitória da etapa 1 no DB descartável para exercitar /reward, /equipment, /trade e /next via HTTP
  const [arRow] = await db.select().from(arena).where(eq(arena.id, pveArenaId));
  await db
    .update(arena)
    .set({
      status: "party_won",
      combat: { ...arRow!.combat, status: "party_won" },
    })
    .where(eq(arena.id, pveArenaId));

  // Concorrência /reward via HTTP
  const [rw1, rw2] = await Promise.all([
    api(`/api/arena/${pveArenaId}/reward`, loginA.cookie, {}),
    api(`/api/arena/${pveArenaId}/reward`, loginB.cookie, {}),
  ]);
  assert.equal(rw1.body.reward.stage, 1);
  assert.deepEqual(rw1.body.reward, rw2.body.reward);
  const kaelAfterReward = rw1.body.builds.find(
    (b: CharacterBuild) => b.ownerId === userAId,
  ) as CharacterBuild;
  assert.equal(kaelAfterReward.level, 14);

  // Equipamento temporário via rota isolada /api/arena/[id]/equipment funciona na snapshot
  const eqRes = await api(`/api/arena/${pveArenaId}/equipment`, loginA.cookie, {
    action: "equip",
    itemId: "longsword",
  });
  assert.equal(eqRes.body.character.weaponId, "longsword");

  // Trade bloqueado via HTTP (409)
  await api(
    `/api/arena/${pveArenaId}/trade`,
    loginA.cookie,
    { action: "open", partnerUserId: userBId },
    409,
  );

  // Avança para etapa 2 mantendo nível 14 temporário e espada equipada na snapshot
  const { body: stage2 } = await api(
    `/api/arena/${pveArenaId}/next`,
    loginA.cookie,
    {},
  );
  assert.equal(stage2.stage, 2);
  assert.equal(
    stage2.builds.find((b: CharacterBuild) => b.ownerId === userAId).level,
    14,
  );

  // 3. Ataques diretos negativos via HTTP (A09)
  await api(
    `/api/characters/${kaelInstance.id}/shop`,
    loginA.cookie,
    { action: "buy", itemId: "dagger", quantity: 1 },
    403,
  );
  await api(
    `/api/characters/${heroId}/shop`,
    loginA.cookie,
    { action: "buy", itemId: "dagger", quantity: 1 },
    403,
  );
  await api(
    `/api/characters/${kaelInstance.id}/equipment`,
    loginA.cookie,
    { action: "equip", itemId: "dagger" },
    403,
  );
  await api(
    `/api/characters/${heroId}/equipment`,
    loginA.cookie,
    { action: "equip", itemId: "dagger" },
    403,
  );
  await api("/api/characters", loginA.cookie, kaelInstance, 403);
  await api(
    "/api/arena/local/settle",
    loginA.cookie,
    { builds: [kaelInstance], combat: { ...arRow!.combat, status: "party_won" }, stage: 1 },
    403,
  );
  await api(
    "/api/arena/local/settle",
    loginA.cookie,
    { builds: [kaelBuild, pcA], combat: { ...arRow!.combat, status: "party_won" }, stage: 1 },
    403,
  );

  // 4. Local sandbox snapshot HTTP (A14)
  const { body: localSnap } = await api(
    "/api/arena/local/sandbox-snapshot",
    loginA.cookie,
    {
      heroRefs: [
        { kind: "campaign-hero", campaignId, heroId },
        { kind: "account-character", characterId: pcA.id },
      ],
    },
  );
  assert.equal(localSnap.progressionPolicy, "sandbox");
  assert.equal(localSnap.builds.length, 2);
  assert(localSnap.builds.every((b: CharacterBuild) => b.id.startsWith("sbx_")));

  // 5. PvP Misto + Revanche HTTP (A06, A13)
  const { body: pvpRoom } = await api("/api/lobby", loginA.cookie, {
    name: "E2E PvP Sandbox",
  });
  await api("/api/lobby/join", loginB.cookie, { code: pvpRoom.code });
  await api(`/api/lobby/${pvpRoom.id}/pvp`, loginA.cookie, { characterId: "on" });
  await api(`/api/lobby/${pvpRoom.id}/character`, loginA.cookie, {
    heroRef: { kind: "campaign-hero", campaignId, heroId },
  });
  await api(`/api/lobby/${pvpRoom.id}/character`, loginB.cookie, {
    heroRef: { kind: "account-character", characterId: pcB.id },
  });
  await api(`/api/lobby/${pvpRoom.id}/pvp`, loginA.cookie, {
    characterId: "balanced",
  });
  await api(`/api/lobby/${pvpRoom.id}/ready`, loginA.cookie, {});
  await api(`/api/lobby/${pvpRoom.id}/ready`, loginB.cookie, {});
  const { body: startedPvp } = await api(
    `/api/lobby/${pvpRoom.id}/start`,
    loginA.cookie,
    {},
  );
  const pvpArenaId = startedPvp.arenaId as string;
  await api(`/api/arena/${pvpArenaId}/reward`, loginA.cookie, {}, 409);

  // Deixa uma sala mista aberta para inspeção visual no navegador
  const { body: browserRoom } = await api("/api/lobby", loginA.cookie, {
    name: "Homologação Sandbox UI",
  });
  await api("/api/lobby/join", loginB.cookie, { code: browserRoom.code });
  await api(`/api/lobby/${browserRoom.id}/character`, loginB.cookie, {
    heroRef: { kind: "account-character", characterId: pcB.id },
  });

  // Prova final de integridade SHA-256 no DB
  const afterHash = await hashOfficialTables({
    gmHeroIds: [heroId],
    characterIds: [pcA.id, pcB.id],
    campaignIds: [campaignId],
  });
  assert.equal(
    afterHash,
    beforeHash,
    "INTEGRITY VIOLATION: official DB tables changed during sandbox E2E!",
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        beforeHash,
        afterHash,
        pveArenaId,
        pvpArenaId,
        browserLobbyCode: browserRoom.code,
        browserUserA: { email: emailA, password: pw },
        browserUserB: { email: emailB, password: pw },
      },
      null,
      2,
    ),
  );
}

void run()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$client.end());
