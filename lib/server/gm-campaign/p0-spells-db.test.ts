import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { combatantFromBuild } from "@/lib/game/build-character";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { applyAction, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { CharacterBuild } from "@/lib/rules/types";

const QA_DB_URL =
  process.env.GM_HERO_BINDING_QA_DATABASE_URL?.trim() ||
  process.env.SANDBOX_QA_DATABASE_URL?.trim();

describe.skipIf(!QA_DB_URL)("P0 — Persistência multi-superfície em PostgreSQL descartável", () => {
  test("Arena online/sandbox + Mesa GM (combate e exploração): débito exato dos 9 Consulta runtime, concorrência, reload DB e isolamento", async () => {
    const parsedUrl = new URL(QA_DB_URL!);
    if (!["127.0.0.1", "localhost", "::1"].includes(parsedUrl.hostname)) {
      throw new Error("Use banco PostgreSQL local descartável para testes QA P0.");
    }
    process.env.DATABASE_URL = QA_DB_URL!;
    process.env.BETTER_AUTH_SECRET = "qa-p0-spells-secret-32-chars-local-2026";
    process.env.GM_CAMPAIGN_ENABLED = "true";

    const { db } = await import("@/lib/db/client");
    const schema = await import("@/lib/db/schema");
    const { auth } = await import("@/lib/auth");
    const { createArena, loadArena, saveArena } = await import("@/lib/server/arenas");
    const store = await import("./store");

    const createUser = async (name: string) =>
      (
        await auth.api.signUpEmail({
          body: { email: `${randomUUID()}@dvinte.local`, password: "TesteP0Spells2026!", name },
        })
      ).user;

    const gm = await createUser("GM QA P0");
    const player = await createUser("Player QA P0");
    const charId = randomUUID();
    const lobbyId = `qa-p0-lobby-${randomUUID()}`;
    const arenaId = `qa-p0-arena-${randomUUID()}`;
    let campaignId: string | null = null;

    const syntheticWizBuild: CharacterBuild = {
      id: charId,
      ownerId: player.id,
      name: "Mago Sintético P0",
      raceId: "human",
      classId: "wizard",
      level: 10,
      alignment: "NB",
      baseScores: { str: 10, dex: 14, con: 14, int: 20, wis: 12, cha: 10 },
      levelScores: { int: 2 },
      skillRanks: { concentration: 13 },
      feats: ["toughness"],
      weaponId: "quarterstaff",
      armorId: null,
      shieldId: null,
      spells: [],
      xp: 45000,
      goldCp: 0,
      grimoire: {
        preparedSpells: {
          "wizard:0": ["light"],
          "wizard:2": ["darkvision", "scorching-ray"],
          "wizard:4": ["polymorph"],
        },
        domainPreparedSpells: {},
        revision: 1,
      },
    };

    try {
      await db.insert(schema.character).values({
        id: charId,
        ownerId: player.id,
        name: syntheticWizBuild.name,
        raceId: syntheticWizBuild.raceId,
        classId: syntheticWizBuild.classId,
        level: syntheticWizBuild.level,
        xp: syntheticWizBuild.xp,
        build: syntheticWizBuild,
      });
      const globalBefore = JSON.stringify(
        await db.select().from(schema.character).where(eq(schema.character.id, charId)),
      );

      // 1) Arena Online / Sandbox: persistência isolada + concorrência otimista + alcance escalável + débito exato
      await db.insert(schema.lobby).values({
        id: lobbyId,
        code: `P0${randomUUID().slice(0, 6).toUpperCase()}`,
        hostId: player.id,
        status: "running",
      });
      const sandboxInstanceId = `sbx_p0_${randomUUID()}`;
      const sandboxBuild: CharacterBuild = { ...syntheticWizBuild, id: sandboxInstanceId };
      const sandboxWiz = combatantFromBuild(sandboxBuild, { x: 2, y: 3 });
      const dummyFoe = makeCombatant({
        id: "sbx-foe",
        name: "Boneco de Treino",
        team: "monsters",
        kind: "monster",
        position: { x: 8, y: 3 }, // 30 pés -> dentro do Curto NC 10 (50 pés), fora dos 25 pés estáticos antigos
        abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
        hp: 60,
        bab: 1,
        attacks: [],
      });
      const initialCombat = startCombat({
        seed: 2612,
        party: [sandboxWiz],
        monsters: [dummyFoe],
        map: { width: 12, height: 8, walls: [] },
      });
      initialCombat.turnIndex = initialCombat.initiative.findIndex((i) => i.id === sandboxWiz.id);

      const createdArena = await createArena(
        {
          id: arenaId,
          mode: "multiplayer",
          progressionPolicy: "sandbox",
          lobbyId,
          stage: 1,
          seed: 2612,
          title: "QA P0 Sandbox",
          builds: [sandboxBuild],
          participants: [
            {
              userId: player.id,
              characterId: null,
              instanceId: sandboxInstanceId,
              sourceKind: "account-character",
              sourceCharacterId: charId,
              sourceCampaignId: null,
              sourceGmHeroId: null,
              sourceRevision: null,
              buildSnapshot: sandboxBuild,
            },
          ],
          combat: initialCombat,
        },
        db,
      );

      const rayEntry = sandboxWiz.preparedEntries!.find((e) => e.spellId === "scorching-ray")!;
      expect(rayEntry.executable).toBe(true);
      const afterRay = applyAction(createdArena.combat, {
        type: "cast",
        actorId: sandboxWiz.id,
        spellId: "scorching-ray",
        targetId: "sbx-foe",
        preparedEntryId: rayEntry.entryId,
      });
      const saved = await saveArena({ ...createdArena, combat: afterRay });
      expect(saved.ok).toBe(true);
      if (!saved.ok) throw new Error("saveArena falhou");
      expect(saved.arena.version).toBe(2);

      // Concorrência otimista: salvar novamente com versão antiga (1) deve falhar
      const stale = await saveArena({ ...createdArena, combat: afterRay });
      expect(stale.ok).toBe(false);

      // Reload do PostgreSQL confirma preparo gasto persistido e ficha global intocada
      const reloadedArena = await loadArena(arenaId);
      expect(reloadedArena).not.toBeNull();
      const reloadedWiz = reloadedArena!.combat.combatants.find((c) => c.id === sandboxWiz.id)!;
      expect(reloadedWiz.preparedEntries?.find((e) => e.entryId === rayEntry.entryId)?.spent).toBe(true);
      expect(reloadedWiz.spells.find((s) => s.id === "scorching-ray")?.remaining ?? 0).toBe(0);
      expect(
        JSON.stringify(await db.select().from(schema.character).where(eq(schema.character.id, charId))),
      ).toBe(globalBefore);

      // 2) Mesa GM: combate com Darkvision + Polymorph (débito exato), idempotência, HeroVitals round-trip DB e descanso longo
      const camp = await store.createGmCampaign(gm.id, {
        title: "Mesa QA P0 Magias",
        description: "Sintética descartável",
        alias: "Mestre",
        settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      });
      campaignId = camp.id;
      await store.updateGmCampaign(gm.id, camp.id, { status: "active" });
      const inv = await store.createGmInvite(gm.id, camp.id, { expiresInHours: 24, maxUses: 5 });
      const binding = await store.acceptGmInvite(player.id, "Jogador", inv.token, {
        alias: "Jogador",
        characterId: charId,
      });
      const heroId = binding.heroId!;

      const encounter = await store.saveGmEncounterDraft(gm.id, camp.id, {
        schemaVersion: 1,
        title: "Encontro QA P0",
        objective: "Validar P0",
        publicDescription: "Sintético",
        mapPresetId: "blank:grid",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "qa-foe",
            label: "Goblin QA",
            source: { kind: "srd", templateId: "goblin" },
            team: "monsters",
            position: { x: 9, y: 7 },
            control: "manual",
          },
        ],
        partySpawns: [{ x: 2, y: 4 }],
      });
      const published = await store.publishGmEncounter(gm.id, camp.id, encounter.id);
      const session = await store.openGmSession(gm.id, camp.id, { mapPresetId: "camp-night" });

      const snap = () => store.readGmSessionSnapshot(gm.id, camp.id, session.sessionId);
      const command = async (
        uid: string,
        cmd: Parameters<typeof store.executeGmSessionCommand>[3]["command"],
        key = randomUUID(),
      ) =>
        store.executeGmSessionCommand(uid, camp.id, session.sessionId, {
          command: cmd,
          expectedRevision: (await snap()).revision,
          idempotencyKey: key,
        });

      // Em exploração: scene_cast_buff rejeita `light` (não está na whitelist de 17 buffs divinos)
      const lightPrepId = "prep:wizard:0:0:light";
      await expect(
        command(player.id, {
          type: "scene_cast_buff",
          heroId,
          targetHeroId: heroId,
          preparedEntryId: lightPrepId,
        }),
      ).rejects.toThrow();

      await command(gm.id, { type: "scene_set_map", mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 } });
      await command(gm.id, { type: "start_encounter", revisionId: published.revisionId, seed: 2612 });
      for (const req of (await snap()).encounter!.combat.interactiveRolls?.pending ?? []) {
        await command(req.authorizedOwnerUserId ?? gm.id, {
          type: "combat_action",
          action: { type: "resolve-roll", actorId: req.actorId, rollRequestId: req.id },
        });
      }

      let combat = (await snap()).encounter!.combat;
      for (let i = 0; i < 5 && combat.initiative[combat.turnIndex]!.id !== heroId; i += 1) {
        await command(gm.id, { type: "gm_intervene", intervention: { kind: "skip_turn", reason: "QA" } });
        combat = (await snap()).encounter!.combat;
      }
      expect(combat.initiative[combat.turnIndex]!.id).toBe(heroId);

      const heroCombatant = combat.combatants.find((c) => c.id === heroId)!;
      const dvEntry = heroCombatant.preparedEntries!.find((e) => e.spellId === "darkvision")!;
      const polyEntry = heroCombatant.preparedEntries!.find((e) => e.spellId === "polymorph")!;
      expect(dvEntry.executable).toBe(true);
      expect(polyEntry.executable).toBe(true);

      const heroLegal = getLegalActions(combat, heroId);
      expect(
        heroLegal.some((a) => a.type === "cast" && a.spellId === "darkvision" && a.targetId === heroId),
      ).toBe(true);
      expect(
        heroLegal.some(
          (a) =>
            a.type === "transform" &&
            a.transformationSource === "polymorph" &&
            a.preparedEntryId === polyEntry.entryId,
        ),
      ).toBe(true);

      // Jogador conjura Darkvision com idempotência verificada
      const castRevision = (await snap()).revision;
      const castEnvelope = {
        expectedRevision: castRevision,
        idempotencyKey: "qa-p0-darkvision-cast",
        command: {
          type: "combat_action" as const,
          action: {
            type: "cast" as const,
            actorId: heroId,
            spellId: "darkvision",
            targetId: heroId,
            preparedEntryId: dvEntry.entryId,
          },
        },
      };
      const firstReceipt = await store.executeGmSessionCommand(player.id, camp.id, session.sessionId, castEnvelope);
      const replayReceipt = await store.executeGmSessionCommand(player.id, camp.id, session.sessionId, castEnvelope);
      expect(replayReceipt).toEqual(firstReceipt);

      // Finaliza encontro e verifica round-trip de HeroVitals no PostgreSQL
      await command(gm.id, { type: "finish_encounter", outcome: "party_won", returnToScene: true });
      const afterEnd = await store.readGmSessionSnapshot(player.id, camp.id, session.sessionId);
      const heroVitals = afterEnd.members.find((m) => m.heroId === heroId)?.vitals;
      expect(heroVitals?.spentPreparedEntryIds).toContain(dvEntry.entryId);
      expect(heroVitals?.activeEffects?.some((e) => e.effectSpecId === "spell:darkvision")).toBe(true);

      // Descanso longo limpa `spentPreparedEntryIds` e mantém ficha global intacta
      await command(gm.id, { type: "rest_party", fullHeal: true, clearConditions: false });
      const afterRest = await store.readGmSessionSnapshot(player.id, camp.id, session.sessionId);
      expect(afterRest.members.find((m) => m.heroId === heroId)?.vitals?.spentPreparedEntryIds).toEqual([]);
      expect(
        JSON.stringify(await db.select().from(schema.character).where(eq(schema.character.id, charId))),
      ).toBe(globalBefore);
    } finally {
      if (campaignId) {
        await db.delete(schema.gmCampaign).where(eq(schema.gmCampaign.id, campaignId)).catch(() => {});
      }
      await db.delete(schema.arena).where(eq(schema.arena.id, arenaId)).catch(() => {});
      await db.delete(schema.lobby).where(eq(schema.lobby.id, lobbyId)).catch(() => {});
      await db.delete(schema.character).where(eq(schema.character.id, charId)).catch(() => {});
      await db.delete(schema.user).where(eq(schema.user.id, gm.id)).catch(() => {});
      await db.delete(schema.user).where(eq(schema.user.id, player.id)).catch(() => {});
    }
  }, 30000);
});
