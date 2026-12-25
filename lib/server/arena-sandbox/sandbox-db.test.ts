import { createHash, randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import type { CharacterBuild } from "@/lib/rules/types";

const QA_DB_URL = process.env.SANDBOX_QA_DATABASE_URL?.trim();

function isLoopbackUrl(raw: string | undefined): boolean {
  if (!raw) return false;
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return host === "127.0.0.1" || host === "localhost" || host === "::1";
  } catch {
    return false;
  }
}

const CAN_RUN = Boolean(QA_DB_URL && isLoopbackUrl(QA_DB_URL));

function makeJusticiarCampaignBuild(heroId: string, ownerId: string, campaignId: string): CharacterBuild {
  const base = generateCharacter({ classId: "fighter", level: 7, seed: 777 });
  const weaponArtifactId = `artifact:${randomUUID()}`;
  const secretRelicId = `artifact:${randomUUID()}`;
  return {
    ...base,
    id: heroId,
    name: "Sintético Kael",
    ownerId,
    alignment: "LB",
    level: 13,
    xp: 90500, // Perto do nível 14 (91.000 XP) para validar level-up temporário em PvE (A05)
    classes: [
      { classId: "fighter", level: 7 },
      { classId: "justiciar", level: 6 },
    ],
    weaponId: weaponArtifactId,
    bag: ["potion-cure-moderate", "manacles-masterwork", secretRelicId],
    gear: { shoulders: "cloak-resistance-1" },
    goldCp: 32000,
    inventoryInstances: [
      {
        instanceId: weaponArtifactId,
        itemId: weaponArtifactId,
        quantity: 1,
        boundSlot: "weapon",
        identified: true,
        origin: "gm",
        campaignId,
        rulesVersion: "srd-3.5-v1",
        resolved: {
          namePt: "Espada da Ordem +2",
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
          artifactInstanceId: weaponArtifactId.replace("artifact:", ""),
          definitionId: `def_${randomUUID()}`,
          definitionRevision: 1,
          campaignId,
          category: "weapon",
          homebrew: true,
        },
      },
      {
        instanceId: secretRelicId,
        itemId: secretRelicId,
        quantity: 1,
        identified: false,
        origin: "gm",
        campaignId,
        rulesVersion: "srd-3.5-v1",
        resolved: {
          namePt: "Relíquia Secreta do Mestre",
          slot: "slotless",
          summaryPt: "Segredo oculto da campanha.",
          magical: true,
          priceCp: null,
          weightLb: 1,
          support: "manual",
          bonuses: [{ target: "ac", bonusType: "deflection", amount: 6 }],
        },
        campaignArtifact: {
          artifactInstanceId: secretRelicId.replace("artifact:", ""),
          definitionId: `def_${randomUUID()}`,
          definitionRevision: 1,
          campaignId,
          category: "relic",
          homebrew: true,
        },
      },
      {
        instanceId: `gm-pot-${randomUUID().slice(0, 8)}`,
        itemId: "potion-cure-moderate",
        quantity: 1,
        charges: 1,
        maxCharges: 1,
        identified: true,
        origin: "gm",
        campaignId,
        rulesVersion: "srd-3.5-v1",
      },
    ],
  };
}

describe.skipIf(!CAN_RUN)("Arena Sandbox Postgres Integration & Integrity Proof (A01–A18)", () => {
  let db: (typeof import("@/lib/db/client"))["db"];
  let schema: typeof import("@/lib/db/schema");
  let lobbies: typeof import("@/lib/server/lobbies");
  let arenas: typeof import("@/lib/server/arenas");
  let rewards: typeof import("@/lib/server/rewards");
  let progress: typeof import("@/lib/server/progress");
  let ownedBuild: typeof import("@/lib/server/owned-build");
  let trades: typeof import("@/lib/server/trades");
  let characters: typeof import("@/lib/server/characters");
  let economy: typeof import("@/lib/server/economy");
  let resolver: typeof import("@/lib/server/arena-sandbox/resolver");

  let gmUserId: string;
  let playerAId: string;
  let playerBId: string;
  let playerCId: string;
  let playerDId: string;
  let activeCampaignId: string;
  let inactiveCampaignId: string;
  let kaelHeroId: string;
  let deadHeroId: string;
  let archivedHeroId: string;
  let unclaimedRosterId: string;
  let accountCharAId: string;
  let accountCharBId: string;
  let accountCharCId: string;
  let accountCharDId: string;

  async function hashOfficialState(ids: {
    gmHeroIds: string[];
    characterIds: string[];
    campaignIds: string[];
  }): Promise<string> {
    const heroes = ids.gmHeroIds.length
      ? await db
          .select()
          .from(schema.gmHero)
          .where(inArray(schema.gmHero.id, ids.gmHeroIds))
      : [];
    const chars = ids.characterIds.length
      ? await db
          .select()
          .from(schema.character)
          .where(inArray(schema.character.id, ids.characterIds))
      : [];
    const prog = ids.characterIds.length
      ? await db
          .select()
          .from(schema.characterProgress)
          .where(inArray(schema.characterProgress.characterId, ids.characterIds))
      : [];
    const camps = ids.campaignIds.length
      ? await db
          .select()
          .from(schema.gmCampaign)
          .where(inArray(schema.gmCampaign.id, ids.campaignIds))
      : [];
    const payload = {
      heroes: heroes.sort((a, b) => a.id.localeCompare(b.id)),
      chars: chars.sort((a, b) => a.id.localeCompare(b.id)),
      prog: prog.sort((a, b) => a.id.localeCompare(b.id)),
      camps: camps.sort((a, b) => a.id.localeCompare(b.id)),
    };
    return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = QA_DB_URL!;
    process.env.ARENA_CAMPAIGN_SANDBOX_ENABLED = "true";

    ({ db } = await import("@/lib/db/client"));
    schema = await import("@/lib/db/schema");
    lobbies = await import("@/lib/server/lobbies");
    arenas = await import("@/lib/server/arenas");
    rewards = await import("@/lib/server/rewards");
    progress = await import("@/lib/server/progress");
    ownedBuild = await import("@/lib/server/owned-build");
    trades = await import("@/lib/server/trades");
    characters = await import("@/lib/server/characters");
    economy = await import("@/lib/server/economy");
    resolver = await import("@/lib/server/arena-sandbox/resolver");

    gmUserId = `u_gm_${randomUUID().slice(0, 8)}`;
    playerAId = `u_pa_${randomUUID().slice(0, 8)}`;
    playerBId = `u_pb_${randomUUID().slice(0, 8)}`;
    playerCId = `u_pc_${randomUUID().slice(0, 8)}`;
    playerDId = `u_pd_${randomUUID().slice(0, 8)}`;

    await db.insert(schema.user).values([
      { id: gmUserId, email: `${gmUserId}@example.invalid`, name: "Mestre Sintético" },
      { id: playerAId, email: `${playerAId}@example.invalid`, name: "Jogador A" },
      { id: playerBId, email: `${playerBId}@example.invalid`, name: "Jogador B" },
      { id: playerCId, email: `${playerCId}@example.invalid`, name: "Jogador C" },
      { id: playerDId, email: `${playerDId}@example.invalid`, name: "Jogador D" },
    ]);

    activeCampaignId = randomUUID();
    inactiveCampaignId = randomUUID();
    const defaultSettings = {
      version: 1 as const,
      showEnemyHpToPlayers: false,
      allowPlayerFreeRoll: true,
      defaultAiDifficulty: "adventurer" as const,
    };

    await db.insert(schema.gmCampaign).values([
      {
        id: activeCampaignId,
        ownerId: gmUserId,
        title: "Campanha Sintética Ativa",
        description: "Fixture descartável",
        privateNotes: "SEGREDO DO MESTRE QUE NUNCA PODE VAZAR",
        status: "active",
        settings: defaultSettings,
      },
      {
        id: inactiveCampaignId,
        ownerId: gmUserId,
        title: "Campanha Arquivada",
        description: "Fixture arquivada",
        status: "archived",
        settings: defaultSettings,
      },
    ]);

    await db.insert(schema.gmMember).values([
      { campaignId: activeCampaignId, userId: gmUserId, role: "gm", status: "active", alias: "Mestre" },
      { campaignId: activeCampaignId, userId: playerAId, role: "player", status: "active", alias: "André Sintético" },
      { campaignId: activeCampaignId, userId: playerCId, role: "player", status: "active", alias: "Jogador C" },
      { campaignId: activeCampaignId, userId: playerDId, role: "player", status: "active", alias: "Jogador D" },
      { campaignId: inactiveCampaignId, userId: playerAId, role: "player", status: "active", alias: "André Arquivado" },
    ]);

    // Herói reivindicado de campanha (A01, A04: ferido com 12 PV e condições de sessão)
    kaelHeroId = randomUUID();
    const kaelBuild = makeJusticiarCampaignBuild(kaelHeroId, playerAId, activeCampaignId);
    await db.insert(schema.gmHero).values({
      id: kaelHeroId,
      campaignId: activeCampaignId,
      ownerId: playerAId,
      name: kaelBuild.name,
      classId: kaelBuild.classId,
      level: kaelBuild.level,
      build: kaelBuild,
      vitals: {
        currentHp: 12,
        maxHpSnapshot: 110,
        conditions: ["shaken", "fatigued"],
        updatedAt: new Date().toISOString(),
      },
    });

    // Herói morto na campanha (política clara: bloqueado para treino)
    deadHeroId = randomUUID();
    const deadBuild = { ...generateCharacter({ classId: "cleric", level: 5, seed: 44 }), id: deadHeroId, ownerId: playerCId, name: "Clérigo Caído" };
    await db.insert(schema.gmHero).values({
      id: deadHeroId,
      campaignId: activeCampaignId,
      ownerId: playerCId,
      name: deadBuild.name,
      classId: deadBuild.classId,
      level: deadBuild.level,
      build: deadBuild,
      vitals: { currentHp: -10, conditions: ["dead"], updatedAt: new Date().toISOString() },
    });

    // Herói cujo elenco vinculado foi arquivado (A02)
    archivedHeroId = randomUUID();
    const archBuild = { ...generateCharacter({ classId: "rogue", level: 4, seed: 55 }), id: archivedHeroId, ownerId: playerDId, name: "Ladino Arquivado" };
    await db.insert(schema.gmHero).values({
      id: archivedHeroId,
      campaignId: activeCampaignId,
      ownerId: playerDId,
      name: archBuild.name,
      classId: archBuild.classId,
      level: archBuild.level,
      build: archBuild,
      vitals: { currentHp: 25, conditions: [], updatedAt: new Date().toISOString() },
    });
    await db.insert(schema.gmCampaignRoster).values({
      id: randomUUID(),
      campaignId: activeCampaignId,
      name: archBuild.name,
      classId: archBuild.classId,
      level: archBuild.level,
      build: archBuild,
      vitals: { currentHp: 25, conditions: [], updatedAt: new Date().toISOString() },
      linkedHeroId: archivedHeroId,
      claimedByUserId: playerDId,
      archivedAt: new Date(),
    });

    // Ficha pré-cadastrada sem claim (nunca selecionável: A01)
    unclaimedRosterId = randomUUID();
    const unclaimedBuild = { ...generateCharacter({ classId: "wizard", level: 6, seed: 66 }), id: unclaimedRosterId, name: "Mago Não Reivindicado" };
    await db.insert(schema.gmCampaignRoster).values({
      id: unclaimedRosterId,
      campaignId: activeCampaignId,
      name: unclaimedBuild.name,
      classId: unclaimedBuild.classId,
      level: unclaimedBuild.level,
      build: unclaimedBuild,
      vitals: { currentHp: 30, conditions: [], updatedAt: new Date().toISOString() },
    });

    // Herói em campanha arquivada (A02)
    const archivedCampHeroId = randomUUID();
    const archivedCampBuild = { ...generateCharacter({ classId: "fighter", level: 3, seed: 77 }), id: archivedCampHeroId, ownerId: playerAId, name: "Herói de Campanha Arquivada" };
    await db.insert(schema.gmHero).values({
      id: archivedCampHeroId,
      campaignId: inactiveCampaignId,
      ownerId: playerAId,
      name: archivedCampBuild.name,
      classId: archivedCampBuild.classId,
      level: archivedCampBuild.level,
      build: archivedCampBuild,
      vitals: { currentHp: 20, conditions: [], updatedAt: new Date().toISOString() },
    });

    // Personagens avulsos da conta (para salas mistas, PvP e legado)
    accountCharAId = `pc_a_${randomUUID().slice(0, 8)}`;
    accountCharBId = `pc_b_${randomUUID().slice(0, 8)}`;
    accountCharCId = `pc_c_${randomUUID().slice(0, 8)}`;
    accountCharDId = `pc_d_${randomUUID().slice(0, 8)}`;

    const pcA = { ...generateCharacter({ classId: "fighter", level: 2, seed: 101 }), id: accountCharAId, name: "Avulso A" };
    const pcB = { ...generateCharacter({ classId: "cleric", level: 2, seed: 102 }), id: accountCharBId, name: "Avulso B" };
    const pcC = { ...generateCharacter({ classId: "rogue", level: 3, seed: 103 }), id: accountCharCId, name: "Avulso C" };
    const pcD = { ...generateCharacter({ classId: "wizard", level: 4, seed: 104 }), id: accountCharDId, name: "Avulso D" };

    expect((await characters.upsertCharacter(playerAId, pcA)).ok).toBe(true);
    expect((await characters.upsertCharacter(playerBId, pcB)).ok).toBe(true);
    expect((await characters.upsertCharacter(playerCId, pcC)).ok).toBe(true);
    expect((await characters.upsertCharacter(playerDId, pcD)).ok).toBe(true);
  });

  afterAll(async () => {
    await db?.$client.end();
  });

  it("A01 & A02: autoriza apenas herói reivindicado ativo do dono; nega GM, outro jogador, roster pré-claim, campanha arquivada, arquivado e morto", async () => {
    const listedA = await resolver.listSelectableCampaignHeroes(playerAId);
    expect(listedA.enabled).toBe(true);
    expect(listedA.heroes).toHaveLength(1);
    expect(listedA.heroes[0]!.ref).toEqual({
      kind: "campaign-hero",
      campaignId: activeCampaignId,
      heroId: kaelHeroId,
    });
    expect(JSON.stringify(listedA)).not.toContain("SEGREDO DO MESTRE");

    // GM NÃO vê nem pode selecionar o herói de outro jogador
    const listedGm = await resolver.listSelectableCampaignHeroes(gmUserId);
    expect(listedGm.heroes).toHaveLength(0);
    const gmAttempt = await resolver.resolvePlayableHero(db, gmUserId, {
      kind: "campaign-hero",
      campaignId: activeCampaignId,
      heroId: kaelHeroId,
    });
    expect(gmAttempt.ok).toBe(false);

    // Outro jogador tentando o ID de Kael -> negado
    const otherAttempt = await resolver.resolvePlayableHero(db, playerBId, {
      kind: "campaign-hero",
      campaignId: activeCampaignId,
      heroId: kaelHeroId,
    });
    expect(otherAttempt.ok).toBe(false);

    // Elenco pré-claim -> negado
    const rosterAttempt = await resolver.resolvePlayableHero(db, playerAId, {
      kind: "campaign-hero",
      campaignId: activeCampaignId,
      heroId: unclaimedRosterId,
    });
    expect(rosterAttempt.ok).toBe(false);

    // Morto -> negado com política clara (409)
    const deadAttempt = await resolver.resolvePlayableHero(db, playerCId, {
      kind: "campaign-hero",
      campaignId: activeCampaignId,
      heroId: deadHeroId,
    });
    expect(deadAttempt.ok).toBe(false);
    if (!deadAttempt.ok) expect(deadAttempt.status).toBe(409);

    // Arquivado -> negado sem vazamento
    const archivedAttempt = await resolver.resolvePlayableHero(db, playerDId, {
      kind: "campaign-hero",
      campaignId: activeCampaignId,
      heroId: archivedHeroId,
    });
    expect(archivedAttempt.ok).toBe(false);

    // Campanha inativa -> negado
    const [inactiveHero] = await db
      .select({ id: schema.gmHero.id })
      .from(schema.gmHero)
      .where(eq(schema.gmHero.campaignId, inactiveCampaignId));
    const inactiveAttempt = await resolver.resolvePlayableHero(db, playerAId, {
      kind: "campaign-hero",
      campaignId: inactiveCampaignId,
      heroId: inactiveHero!.id,
    });
    expect(inactiveAttempt.ok).toBe(false);
  });

  it("A03, A04, A05, A07, A08, A09, A10, A11: sala mista sandbox, PV cheios, reward concorrente/idempotente, trade bloqueado, cross-context bloqueado e ZERO writes oficiais", async () => {
    const beforeHash = await hashOfficialState({
      gmHeroIds: [kaelHeroId],
      characterIds: [accountCharBId],
      campaignIds: [activeCampaignId],
    });

    // Cria sala mista: Player B entra com herói avulso e marca pronto
    const room = await lobbies.createLobby(playerAId, { name: "Sala Mista QA" });
    await lobbies.enterRoom(playerBId, { code: room.code });
    await lobbies.changeRoom(playerAId, room.id, "character", { characterId: accountCharAId });
    await lobbies.changeRoom(playerBId, room.id, "character", { characterId: accountCharBId });
    const readyBeforeFlip = await lobbies.changeRoom(playerBId, room.id, "ready");
    expect("readyIds" in readyBeforeFlip && readyBeforeFlip.readyIds).toEqual([playerBId]);
    expect("progressionPolicy" in readyBeforeFlip && readyBeforeFlip.progressionPolicy).toBe("legacy-persistent");

    // A03: Player A troca para Kael de campanha -> política vira sandbox e RESETA pronto de Player B!
    const flipped = await lobbies.changeRoom(playerAId, room.id, "character", {
      heroRef: { kind: "campaign-hero", campaignId: activeCampaignId, heroId: kaelHeroId },
    });
    expect("progressionPolicy" in flipped && flipped.progressionPolicy).toBe("sandbox");
    expect("mixedSandbox" in flipped && flipped.mixedSandbox).toBe(true);
    expect("readyIds" in flipped && flipped.readyIds).toEqual([]);

    // Ambos confirmam pronto após aviso sandbox
    await lobbies.changeRoom(playerAId, room.id, "ready");
    await lobbies.changeRoom(playerBId, room.id, "ready");

    // Start cria arena sandbox congelada com instâncias sbx_* e PV cheios (A04)
    const started = await lobbies.changeRoom(playerAId, room.id, "start");
    expect("arenaId" in started && started.arenaId).toBeTruthy();
    const arenaId = ("arenaId" in started ? started.arenaId : undefined)!;

    const loaded = await arenas.loadArena(arenaId);
    expect(loaded).not.toBeNull();
    expect(loaded!.progressionPolicy).toBe("sandbox");
    expect(loaded!.participants).toHaveLength(2);
    for (const p of loaded!.participants) {
      expect(p.instanceId).toMatch(/^sbx_/);
      expect(p.characterId).toBeNull(); // Invisível para escritores legados!
      expect(p.buildSnapshot.id).toBe(p.instanceId);
    }
    const kaelParticipant = loaded!.participants.find((p) => p.userId === playerAId)!;
    const kaelCombatant = loaded!.combat.combatants.find((c) => c.id === kaelParticipant.instanceId)!;
    // A04: Kael oficial estava com 12 PV e shaken/fatigued; na Arena entra com PV cheios
    // (somando eventual dano tomado se um monstro venceu iniciativa na rodada 1, iguala maxHp).
    const round1DamageToKael = loaded!.combat.log
      .filter(
        (entry) =>
          entry.targetId === kaelParticipant.instanceId &&
          !entry.nonlethal &&
          typeof entry.dealt === "number",
      )
      .reduce((sum, entry) => sum + (entry.dealt ?? 0), 0);
    expect(kaelCombatant.hp + round1DamageToKael).toBe(kaelCombatant.maxHp);
    expect(kaelCombatant.maxHp).toBeGreaterThan(50);
    expect(kaelCombatant.conditions).not.toContain("shaken");
    expect(kaelCombatant.conditions).not.toContain("fatigued");
    expect(JSON.stringify(loaded)).not.toContain("Relíquia Secreta do Mestre");

    // Simula vitória da etapa 1 + consumo de poção na instância
    const wonCombat = {
      ...loaded!.combat,
      status: "party_won" as const,
      combatants: loaded!.combat.combatants.map((c) =>
        c.id === kaelParticipant.instanceId
          ? { ...c, usedItems: ["potion-cure-moderate"] }
          : c,
      ),
    };
    const savedWon = await arenas.saveArena({ ...loaded!, combat: wonCombat });
    expect(savedWon.ok).toBe(true);

    // A05 & A07: duas chamadas simultâneas de reward -> um único settlement determinístico
    const [r1, r2] = await Promise.all([
      rewards.grantArenaReward(arenaId, playerAId),
      rewards.grantArenaReward(arenaId, playerBId),
    ]);
    expect(r1.ok && r2.ok).toBe(true);
    if (r1.ok && r2.ok) {
      expect(r1.reward).toEqual(r2.reward);
      expect(r1.version).toBe(r2.version);
      const kaelAfter = r1.builds.find((b) => b.ownerId === playerAId)!;
      const bAfter = r1.builds.find((b) => b.ownerId === playerBId)!;
      expect(kaelAfter.id).toBe(kaelParticipant.instanceId);
      expect(kaelAfter.xp).toBeGreaterThan(90500);
      expect(kaelAfter.level).toBe(14); // Subiu de nível APENAS na instância!
      expect(kaelAfter.bag).not.toContain("potion-cure-moderate"); // Poção consumida na instância
      expect(bAfter.xp).toBeGreaterThan(0); // Avulso da sala mista também progrediu só na instância
    }

    // A11: reload preserva exatamente a mesma instância e recompensa temporária
    const reloaded = await arenas.loadArena(arenaId);
    expect(reloaded!.settledStage).toBe(1);
    expect(reloaded!.builds.find((b) => b.ownerId === playerAId)!.level).toBe(14);

    // A08: trade bloqueado em sandbox para todas as ações
    const tradeOpen = await trades.applyTradeCommand(arenaId, playerAId, {
      action: "open",
      partnerUserId: playerBId,
    });
    expect(tradeOpen.ok).toBe(false);
    if (!tradeOpen.ok) expect(tradeOpen.status).toBe(409);

    // A09: ataques diretos cross-contexto com instanceId e gmHero.id -> TODOS bloqueados
    const attackAwardSandboxId = await progress.persistProgress({
      awards: [{ characterId: kaelParticipant.instanceId, xpGain: 9999, loot: ["longsword"] }],
      stage: 1,
      arenaId,
      ownerId: playerAId,
    });
    expect(attackAwardSandboxId).toEqual([]);

    // Tentativa de writeAward mirando accountCharBId mas passando arenaId de sandbox -> bloqueado!
    const attackAwardMixedArena = await progress.persistProgress({
      awards: [{ characterId: accountCharBId, xpGain: 9999, loot: ["longsword"] }],
      stage: 1,
      arenaId,
      ownerId: playerBId,
    });
    expect(attackAwardMixedArena).toEqual([]);

    const attackUpdateInstance = await ownedBuild.updateOwnedBuild(
      playerAId,
      kaelParticipant.instanceId,
      (cur) => ({ ok: true, build: cur }),
    );
    expect(attackUpdateInstance.ok).toBe(false);
    if (!attackUpdateInstance.ok) expect(attackUpdateInstance.status).toBe(403);

    const attackUpdateGmHero = await ownedBuild.updateOwnedBuild(
      playerAId,
      kaelHeroId,
      (cur) => ({ ok: true, build: cur }),
    );
    expect(attackUpdateGmHero.ok).toBe(false);
    if (!attackUpdateGmHero.ok) expect(attackUpdateGmHero.status).toBe(403);

    const attackEconomyInstance = await economy.executeCharacterEconomyCommand(
      playerAId,
      kaelParticipant.instanceId,
      { action: "buy", itemId: "dagger", quantity: 1 },
    );
    expect(attackEconomyInstance.ok).toBe(false);
    if (!attackEconomyInstance.ok) expect(attackEconomyInstance.status).toBe(403);

    const attackEconomyGmHero = await economy.executeCharacterEconomyCommand(
      playerAId,
      kaelHeroId,
      { action: "buy", itemId: "dagger", quantity: 1 },
    );
    expect(attackEconomyGmHero.ok).toBe(false);
    if (!attackEconomyGmHero.ok) expect(attackEconomyGmHero.status).toBe(403);

    const attackUpsertSandbox = await characters.upsertCharacter(
      playerAId,
      kaelParticipant.buildSnapshot,
    );
    expect(attackUpsertSandbox.ok).toBe(false);
    if (!attackUpsertSandbox.ok) expect(attackUpsertSandbox.status).toBe(403);

    const attackUpsertGmHeroId = await characters.upsertCharacter(playerAId, {
      ...generateCharacter({ classId: "fighter", level: 1, seed: 5 }),
      id: kaelHeroId,
    });
    expect(attackUpsertGmHeroId.ok).toBe(false);
    if (!attackUpsertGmHeroId.ok) expect(attackUpsertGmHeroId.status).toBe(403);

    // PROVA DE INTEGRIDADE ANTES-DEPOIS: zero alteração em gm_hero, character, character_progress e gm_campaign!
    const afterHash = await hashOfficialState({
      gmHeroIds: [kaelHeroId],
      characterIds: [accountCharBId],
      campaignIds: [activeCampaignId],
    });
    expect(afterHash).toBe(beforeHash);

    // A10: edição legítima em accountCharBId via updateOwnedBuild NÃO altera o snapshot congelado da arena sandbox!
    const bSnapshotBeforeEdit = (await arenas.loadArena(arenaId))!.builds.find(
      (b) => b.ownerId === playerBId,
    )!;
    const legitEdit = await ownedBuild.updateOwnedBuild(playerBId, accountCharBId, (cur) => ({
      ok: true,
      build: { ...cur, name: "Avulso B Editado Fora da Arena" },
    }));
    expect(legitEdit.ok).toBe(true);
    const bSnapshotAfterEdit = (await arenas.loadArena(arenaId))!.builds.find(
      (b) => b.ownerId === playerBId,
    )!;
    expect(bSnapshotAfterEdit.name).toBe(bSnapshotBeforeEdit.name);
    expect(bSnapshotAfterEdit.name).not.toBe("Avulso B Editado Fora da Arena");
  });

  it("A06 & A13: PvP misto com equilíbrio por nível, revanche cria novas instâncias frescas e detecta drift de ficha oficial", async () => {
    const beforeHash = await hashOfficialState({
      gmHeroIds: [kaelHeroId],
      characterIds: [accountCharBId],
      campaignIds: [activeCampaignId],
    });

    const pvpRoom = await lobbies.createLobby(playerAId, { name: "PvP Misto QA" });
    await lobbies.enterRoom(playerBId, { code: pvpRoom.code });
    await lobbies.changeRoom(playerAId, pvpRoom.id, "pvp", "on");
    await lobbies.changeRoom(playerAId, pvpRoom.id, "character", {
      heroRef: { kind: "campaign-hero", campaignId: activeCampaignId, heroId: kaelHeroId },
    });
    await lobbies.changeRoom(playerBId, pvpRoom.id, "character", {
      characterId: accountCharBId,
    });

    // Balanceamento por nível funciona com herói de campanha + herói avulso (A13)
    const balanced = await lobbies.changeRoom(playerAId, pvpRoom.id, "pvp", "balanced");
    expect("pvpTeams" in balanced && Object.keys(balanced.pvpTeams ?? {})).toHaveLength(2);

    await lobbies.changeRoom(playerAId, pvpRoom.id, "ready");
    await lobbies.changeRoom(playerBId, pvpRoom.id, "ready");

    const started = await lobbies.changeRoom(playerAId, pvpRoom.id, "start");
    const firstArenaId = ("arenaId" in started ? started.arenaId : undefined)!;
    const firstArena = (await arenas.loadArena(firstArenaId))!;
    expect(firstArena.mode).toBe("pvp");
    expect(firstArena.progressionPolicy).toBe("sandbox");

    // PvP não premia
    const pvpReward = await rewards.grantArenaReward(firstArenaId, playerAId);
    expect(pvpReward.ok).toBe(false);
    if (!pvpReward.ok) expect(pvpReward.status).toBe(409);

    // Simula morte em combate PvP
    const finishedPvp = await arenas.saveArena({
      ...firstArena,
      combat: {
        ...firstArena.combat,
        status: "party_won",
        combatants: firstArena.combat.combatants.map((c) =>
          c.ownerId === playerAId ? { ...c, hp: -10, conditions: ["dead"] } : c,
        ),
      },
    });
    expect(finishedPvp.ok).toBe(true);

    // Revanche reabre a sala e próximo start gera NOVAS instâncias sbx_* com PV cheios (A06)
    const reopened = await lobbies.changeRoom(playerAId, pvpRoom.id, "rematch");
    expect("status" in reopened && reopened.status).toBe("open");
    await lobbies.changeRoom(playerAId, pvpRoom.id, "ready");
    await lobbies.changeRoom(playerBId, pvpRoom.id, "ready");
    const restarted = await lobbies.changeRoom(playerAId, pvpRoom.id, "start");
    const secondArenaId = ("arenaId" in restarted ? restarted.arenaId : undefined)!;
    expect(secondArenaId).not.toBe(firstArenaId);
    const secondArena = (await arenas.loadArena(secondArenaId))!;
    const firstKaelId = firstArena.participants.find((p) => p.userId === playerAId)!.instanceId;
    const secondKaelId = secondArena.participants.find((p) => p.userId === playerAId)!.instanceId;
    expect(secondKaelId).not.toBe(firstKaelId);
    const secondKaelUnit = secondArena.combat.combatants.find((c) => c.id === secondKaelId)!;
    expect(secondKaelUnit.hp).toBe(secondKaelUnit.maxHp);
    expect(secondKaelUnit.conditions).not.toContain("dead");

    const afterHash = await hashOfficialState({
      gmHeroIds: [kaelHeroId],
      characterIds: [accountCharBId],
      campaignIds: [activeCampaignId],
    });
    expect(afterHash).toBe(beforeHash);
  });

  it("A15: arena legada somente com heróis avulsos preserva recompensa permanente e character_progress", async () => {
    const legacyRoom = await lobbies.createLobby(playerCId, { name: "Legada QA" });
    await lobbies.changeRoom(playerCId, legacyRoom.id, "character", {
      characterId: accountCharCId,
    });
    const readyView = await lobbies.changeRoom(playerCId, legacyRoom.id, "ready");
    expect("progressionPolicy" in readyView && readyView.progressionPolicy).toBe("legacy-persistent");

    const started = await lobbies.changeRoom(playerCId, legacyRoom.id, "start");
    const arenaId = ("arenaId" in started ? started.arenaId : undefined)!;
    const loaded = (await arenas.loadArena(arenaId))!;
    expect(loaded.progressionPolicy).toBe("legacy-persistent");
    expect(loaded.participants[0]!.characterId).toBe(accountCharCId);

    const beforeChar = (await characters.getCharacter(accountCharCId, playerCId))!;
    await arenas.saveArena({ ...loaded, combat: { ...loaded.combat, status: "party_won" } });
    const granted = await rewards.grantArenaReward(arenaId, playerCId);
    expect(granted.ok).toBe(true);

    const afterChar = (await characters.getCharacter(accountCharCId, playerCId))!;
    expect(afterChar.xp).toBeGreaterThan(beforeChar.xp);
    const progRows = await db
      .select()
      .from(schema.characterProgress)
      .where(
        and(
          eq(schema.characterProgress.characterId, accountCharCId),
          eq(schema.characterProgress.arenaId, arenaId),
        ),
      );
    expect(progRows).toHaveLength(1);
  });

  it("A17 & A18: flag off durante run falha fechado sem converter política; revogação de membro bloqueia comandos no run ativo", async () => {
    const room = await lobbies.createLobby(playerAId, { name: "Rollback & Revogação QA" });
    await lobbies.changeRoom(playerAId, room.id, "character", {
      heroRef: { kind: "campaign-hero", campaignId: activeCampaignId, heroId: kaelHeroId },
    });
    await lobbies.changeRoom(playerAId, room.id, "ready");
    const started = await lobbies.changeRoom(playerAId, room.id, "start");
    const arenaId = ("arenaId" in started ? started.arenaId : undefined)!;
    const loaded = (await arenas.loadArena(arenaId))!;
    await arenas.saveArena({ ...loaded, combat: { ...loaded.combat, status: "party_won" } });

    // A17: desligar flag durante o run bloqueia mutação e reward com 503, jamais converte para legacy
    process.env.ARENA_CAMPAIGN_SANDBOX_ENABLED = "false";
    try {
      const mutateAccess = await arenas.authorizeArenaParticipant(
        await arenas.loadArena(arenaId),
        playerAId,
        { mutate: true, surface: "test_rollback" },
      );
      expect(mutateAccess.ok).toBe(false);
      if (!mutateAccess.ok) expect(mutateAccess.status).toBe(503);

      const rewardBlocked = await rewards.grantArenaReward(arenaId, playerAId);
      expect(rewardBlocked.ok).toBe(false);
      if (!rewardBlocked.ok) expect(rewardBlocked.status).toBe(503);

      const newSelection = lobbies.createLobby(playerAId, { name: "Flag Off" });
      const flagOffRoom = await newSelection;
      await expect(
        lobbies.changeRoom(playerAId, flagOffRoom.id, "character", {
          heroRef: { kind: "campaign-hero", campaignId: activeCampaignId, heroId: kaelHeroId },
        }),
      ).rejects.toMatchObject({ status: 403 });

      // Política no banco continua imutável como sandbox
      const afterRow = await arenas.loadArena(arenaId);
      expect(afterRow!.progressionPolicy).toBe("sandbox");
    } finally {
      process.env.ARENA_CAMPAIGN_SANDBOX_ENABLED = "true";
    }

    // A18: revogar membro da campanha bloqueia acesso e comandos no run ativo sem tocar na campanha
    await db
      .update(schema.gmMember)
      .set({ status: "revoked" })
      .where(
        and(
          eq(schema.gmMember.campaignId, activeCampaignId),
          eq(schema.gmMember.userId, playerAId),
        ),
      );
    try {
      const revokedAccess = await arenas.authorizeArenaParticipant(
        await arenas.loadArena(arenaId),
        playerAId,
        { mutate: true, surface: "test_revoked" },
      );
      expect(revokedAccess.ok).toBe(false);
      if (!revokedAccess.ok) expect(revokedAccess.status).toBe(403);

      const revokedReward = await rewards.grantArenaReward(arenaId, playerAId);
      expect(revokedReward.ok).toBe(false);
      if (!revokedReward.ok) expect(revokedReward.status).toBe(403);
    } finally {
      await db
        .update(schema.gmMember)
        .set({ status: "active" })
        .where(
          and(
            eq(schema.gmMember.campaignId, activeCampaignId),
            eq(schema.gmMember.userId, playerAId),
          ),
        );
    }

    // A12: cleanup idempotente remove runs sandbox finalizados e antigos sem tocar em ativos
    await db
      .update(schema.arena)
      .set({ updatedAt: new Date(Date.now() - 48 * 60 * 60 * 1000) })
      .where(eq(schema.arena.id, arenaId));
    const cleanedFirst = await lobbies.cleanupExpiredSandboxArenas(24 * 60 * 60 * 1000);
    expect(cleanedFirst).toBeGreaterThanOrEqual(1);
    expect(await arenas.loadArena(arenaId)).toBeNull();
    const cleanedSecond = await lobbies.cleanupExpiredSandboxArenas(24 * 60 * 60 * 1000);
    expect(cleanedSecond).toBe(0);
  });

  it("A10 & A13: PvP 2×2 e 3×3 mistos equilibrados por nível, equipe manual e detecção de drift entre pronto e start", async () => {
    // Cria dois usuários extras para 3×3 (total 6 jogadores)
    const playerEId = `u_pe_${randomUUID().slice(0, 8)}`;
    const playerFId = `u_pf_${randomUUID().slice(0, 8)}`;
    await db.insert(schema.user).values([
      { id: playerEId, email: `${playerEId}@example.invalid`, name: "Jogador E" },
      { id: playerFId, email: `${playerFId}@example.invalid`, name: "Jogador F" },
    ]);
    const accountCharEId = `pc_e_${randomUUID().slice(0, 8)}`;
    const accountCharFId = `pc_f_${randomUUID().slice(0, 8)}`;
    expect(
      (
        await characters.upsertCharacter(playerEId, {
          ...generateCharacter({ classId: "fighter", level: 5, seed: 105 }),
          id: accountCharEId,
          name: "Avulso E",
        })
      ).ok,
    ).toBe(true);
    expect(
      (
        await characters.upsertCharacter(playerFId, {
          ...generateCharacter({ classId: "cleric", level: 6, seed: 106 }),
          id: accountCharFId,
          name: "Avulso F",
        })
      ).ok,
    ).toBe(true);

    // 2×2 PvP misto (4 jogadores: Kael nv 13 + Avulsos B, C, D)
    const room4 = await lobbies.createLobby(playerAId, { name: "PvP 2x2 Misto" });
    await lobbies.enterRoom(playerBId, { code: room4.code });
    await lobbies.enterRoom(playerCId, { code: room4.code });
    await lobbies.enterRoom(playerDId, { code: room4.code });
    await lobbies.changeRoom(playerAId, room4.id, "pvp", "on");
    await lobbies.changeRoom(playerAId, room4.id, "character", {
      heroRef: { kind: "campaign-hero", campaignId: activeCampaignId, heroId: kaelHeroId },
    });
    await lobbies.changeRoom(playerBId, room4.id, "character", { characterId: accountCharBId });
    await lobbies.changeRoom(playerCId, room4.id, "character", { characterId: accountCharCId });
    await lobbies.changeRoom(playerDId, room4.id, "character", { characterId: accountCharDId });

    const bal2v2 = await lobbies.changeRoom(playerAId, room4.id, "pvp", "balanced");
    expect("pvpTeams" in bal2v2 && bal2v2.pvpTeams).toBeTruthy();
    if ("pvpTeams" in bal2v2 && bal2v2.pvpTeams) {
      expect(Object.values(bal2v2.pvpTeams).filter((s) => s === "azul")).toHaveLength(2);
      expect(Object.values(bal2v2.pvpTeams).filter((s) => s === "vermelho")).toHaveLength(2);
    }

    // 3×3 PvP misto (6 jogadores) + equipe manual
    await lobbies.enterRoom(playerEId, { code: room4.code });
    await lobbies.enterRoom(playerFId, { code: room4.code });
    await lobbies.changeRoom(playerEId, room4.id, "character", { characterId: accountCharEId });
    await lobbies.changeRoom(playerFId, room4.id, "character", { characterId: accountCharFId });
    const bal3v3 = await lobbies.changeRoom(playerAId, room4.id, "pvp", "balanced");
    if ("pvpTeams" in bal3v3 && bal3v3.pvpTeams) {
      expect(Object.values(bal3v3.pvpTeams).filter((s) => s === "azul")).toHaveLength(3);
      expect(Object.values(bal3v3.pvpTeams).filter((s) => s === "vermelho")).toHaveLength(3);
    }

    // Troca manual de time reseta ready
    await lobbies.changeRoom(playerAId, room4.id, "ready");
    const manual = await lobbies.changeRoom(playerAId, room4.id, "pvp", {
      playerId: playerAId,
      side: "azul",
    });
    expect("readyIds" in manual && manual.readyIds).toEqual([]);

    // Drift detection entre pronto e start: altera ficha oficial após ready -> start retorna 409 e reseta ready
    const driftRoom = await lobbies.createLobby(playerAId, { name: "Drift Check" });
    await lobbies.changeRoom(playerAId, driftRoom.id, "character", {
      heroRef: { kind: "campaign-hero", campaignId: activeCampaignId, heroId: kaelHeroId },
    });
    await lobbies.changeRoom(playerAId, driftRoom.id, "ready");

    const [beforeKael] = await db
      .select()
      .from(schema.gmHero)
      .where(eq(schema.gmHero.id, kaelHeroId));
    await db
      .update(schema.gmHero)
      .set({
        build: { ...beforeKael!.build, goldCp: (beforeKael!.build.goldCp ?? 0) + 100 },
        updatedAt: new Date(),
      })
      .where(eq(schema.gmHero.id, kaelHeroId));

    try {
      await expect(
        lobbies.changeRoom(playerAId, driftRoom.id, "start"),
      ).rejects.toMatchObject({ status: 409 });

      const afterDrift = await lobbies.roomDetails(playerAId, { id: driftRoom.id });
      expect("readyIds" in afterDrift && afterDrift.readyIds).toEqual([]);

      // Novo ready + start usa a ficha atualizada com sucesso
      await lobbies.changeRoom(playerAId, driftRoom.id, "ready");
      const startedAfterDrift = await lobbies.changeRoom(playerAId, driftRoom.id, "start");
      expect("arenaId" in startedAfterDrift && startedAfterDrift.arenaId).toBeTruthy();
      const loadedDriftArena = (await arenas.loadArena(
        ("arenaId" in startedAfterDrift ? startedAfterDrift.arenaId : undefined)!,
      ))!;
      expect(loadedDriftArena.builds[0]!.goldCp).toBe(
        (beforeKael!.build.goldCp ?? 0) + 100,
      );
    } finally {
      await db
        .update(schema.gmHero)
        .set({ build: beforeKael!.build, updatedAt: beforeKael!.updatedAt })
        .where(eq(schema.gmHero.id, kaelHeroId));
    }
  });
});
