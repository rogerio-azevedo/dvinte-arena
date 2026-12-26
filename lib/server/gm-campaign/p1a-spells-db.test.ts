import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { combatantFromBuild } from "@/lib/game/build-character";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { applyAction, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { CharacterBuild } from "@/lib/rules/types";

const QA_DB_URL =
  process.env.GM_HERO_BINDING_QA_DATABASE_URL?.trim() ||
  process.env.SANDBOX_QA_DATABASE_URL?.trim();

const BASE_SCORES = { str: 16, dex: 14, con: 14, int: 14, wis: 20, cha: 16 };

function makeSyntheticRamzaCleric(id: string, ownerId: string): CharacterBuild {
  return {
    id,
    name: "Clérigo P1A Sintético",
    raceId: "human",
    classId: "cleric",
    level: 12,
    alignment: "LB",
    deityId: "pelor",
    domains: ["domain:strength", "domain:protection"],
    baseScores: BASE_SCORES,
    levelScores: { wis: 0 },
    skillRanks: { concentration: 15 },
    feats: ["toughness", "extend-spell", "persistent-spell", "divine-metamagic"],
    divineMetamagicFeatId: "extend-spell",
    weaponId: "longsword",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 66000,
    goldCp: 0,
    ownerId,
    grimoire: {
      preparedSpells: {
        "cleric:1": ["magic-weapon", "protection-from-evil"],
        "cleric:2": ["resist-energy", "shield-other"],
        "cleric:3": ["protection-from-energy"],
        "cleric:4": ["death-ward", "freedom-of-movement", "spell-immunity"],
        "cleric:5": ["righteous-might"],
      },
      domainPreparedSpells: {},
      revision: 1,
    },
  };
}

function makeSyntheticSummitDruid(id: string, ownerId: string): CharacterBuild {
  return {
    id,
    name: "Druida P1A Sintético",
    raceId: "human",
    classId: "druid",
    level: 10,
    alignment: "NB",
    baseScores: BASE_SCORES,
    levelScores: { wis: 0 },
    skillRanks: { concentration: 13 },
    feats: ["toughness"],
    weaponId: "quarterstaff",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 45000,
    goldCp: 0,
    ownerId,
    grimoire: {
      preparedSpells: {
        "druid:1": ["longstrider", "magic-fang"],
        "druid:3": ["magic-fang-greater"],
        "druid:5": ["stoneskin"],
      },
      domainPreparedSpells: {},
      revision: 1,
    },
  };
}

describe.skipIf(!QA_DB_URL)(
  "P1A — Persistência multi-superfície em PostgreSQL descartável (Mesa GM Exploração/Combate + Arena Online isolada)",
  () => {
    test(
      "persiste pré-buffs P1A parametrizados, reservas de absorção, combate com Força dos Justos, descanso longo e isolamento da Arena",
      async () => {
        const parsedUrl = new URL(QA_DB_URL!);
        if (!["127.0.0.1", "localhost", "::1"].includes(parsedUrl.hostname)) {
          throw new Error("Use banco PostgreSQL local descartável para testes QA P1A.");
        }
        process.env.DATABASE_URL = QA_DB_URL!;
        process.env.BETTER_AUTH_SECRET = "qa-p1a-spells-secret-32-chars-local-2026";
        process.env.GM_CAMPAIGN_ENABLED = "true";

        const { db } = await import("@/lib/db/client");
        const schema = await import("@/lib/db/schema");
        const { auth } = await import("@/lib/auth");
        const { createArena, loadArena, saveArena } = await import("@/lib/server/arenas");
        const store = await import("./store");

        const createUser = async (name: string) =>
          (
            await auth.api.signUpEmail({
              body: { email: `${randomUUID()}@dvinte.local`, password: "TesteP1ASpells2026!", name },
            })
          ).user;

        const gm = await createUser("GM QA P1A");
        const p1 = await createUser("Clérigo QA P1A");
        const p2 = await createUser("Druida QA P1A");
        const clericCharId = randomUUID();
        const druidCharId = randomUUID();
        const lobbyId = `qa-p1a-lobby-${randomUUID()}`;
        const arenaId = `qa-p1a-arena-${randomUUID()}`;
        let campaignId: string | null = null;

        const clericBuild = makeSyntheticRamzaCleric(clericCharId, p1.id);
        const druidBuild = makeSyntheticSummitDruid(druidCharId, p2.id);

        try {
          await db.insert(schema.character).values([
            {
              id: clericCharId,
              ownerId: p1.id,
              name: clericBuild.name,
              raceId: clericBuild.raceId,
              classId: clericBuild.classId,
              level: clericBuild.level,
              xp: clericBuild.xp,
              build: clericBuild,
            },
            {
              id: druidCharId,
              ownerId: p2.id,
              name: druidBuild.name,
              raceId: druidBuild.raceId,
              classId: druidBuild.classId,
              level: druidBuild.level,
              xp: druidBuild.xp,
              build: druidBuild,
            },
          ]);
          const globalClericBefore = JSON.stringify(
            await db.select().from(schema.character).where(eq(schema.character.id, clericCharId)),
          );

          // 1) Mesa GM: campanha + dois jogadores + cena tática + pré-buffs P1A parametrizados
          const camp = await store.createGmCampaign(gm.id, {
            title: "Mesa QA P1A Ramza/Summit",
            description: "Sintética descartável",
            alias: "Mestre",
            settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
          });
          campaignId = camp.id;
          await store.updateGmCampaign(gm.id, camp.id, { status: "active" });
          const inv = await store.createGmInvite(gm.id, camp.id, { expiresInHours: 24, maxUses: 5 });
          const clericBind = await store.acceptGmInvite(p1.id, "Clérigo", inv.token, {
            alias: "Clérigo",
            characterId: clericCharId,
          });
          const druidBind = await store.acceptGmInvite(p2.id, "Druida", inv.token, {
            alias: "Druida",
            characterId: druidCharId,
          });
          const clericHeroId = clericBind.heroId!;
          const druidHeroId = druidBind.heroId!;

          const encounter = await store.saveGmEncounterDraft(gm.id, camp.id, {
            schemaVersion: 1,
            title: "Encontro QA P1A",
            objective: "Validar P1A",
            publicDescription: "Sintético",
            mapPresetId: "blank:grid",
            mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
            aiDifficulty: "adventurer",
            units: [
              {
                unitId: "qa-p1a-foe",
                label: "Orc QA P1A",
                source: { kind: "srd", templateId: "orc" },
                team: "monsters",
                position: { x: 9, y: 7 },
                control: "manual",
              },
            ],
            partySpawns: [
              { x: 2, y: 4 },
              { x: 3, y: 4 },
            ],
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

          await command(gm.id, {
            type: "scene_set_map",
            mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
          });
          await command(gm.id, {
            type: "scene_move_hero",
            heroId: clericHeroId,
            position: { x: 2, y: 4 },
          });
          await command(gm.id, {
            type: "scene_move_hero",
            heroId: druidHeroId,
            position: { x: 3, y: 4 },
          });

          const clericActor = combatantFromBuild(clericBuild, { x: 2, y: 4 });
          const druidActor = combatantFromBuild(druidBuild, { x: 3, y: 4 });

          const peEntry = clericActor.preparedEntries!.find((e) => e.spellId === "protection-from-energy")!;
          const soEntry = clericActor.preparedEntries!.find((e) => e.spellId === "shield-other")!;
          const siEntry = clericActor.preparedEntries!.find((e) => e.spellId === "spell-immunity")!;
          const rmEntry = clericActor.preparedEntries!.find((e) => e.spellId === "righteous-might")!;
          const stoneskinEntry = druidActor.preparedEntries!.find((e) => e.spellId === "stoneskin")!;
          const longstriderEntry = druidActor.preparedEntries!.find((e) => e.spellId === "longstrider")!;

          // Força dos Justos rejeitada em exploração (crescimento de ocupação fica restrito a combate)
          await expect(
            command(p1.id, {
              type: "scene_cast_buff",
              heroId: clericHeroId,
              targetHeroId: clericHeroId,
              preparedEntryId: rmEntry.entryId,
            }),
          ).rejects.toThrow();

          // Escudo no Outro rejeitado sobre o próprio conjurador em exploração
          await expect(
            command(p1.id, {
              type: "scene_cast_buff",
              heroId: clericHeroId,
              targetHeroId: clericHeroId,
              preparedEntryId: soEntry.entryId,
            }),
          ).rejects.toThrow();

          // Pré-buffs P1A válidos em exploração
          await command(p1.id, {
            type: "scene_cast_buff",
            heroId: clericHeroId,
            targetHeroId: clericHeroId,
            preparedEntryId: peEntry.entryId,
            energyType: "fire",
          });
          await expect(command(p1.id, {
            type: "scene_cast_buff", heroId: clericHeroId, targetHeroId: druidHeroId, preparedEntryId: soEntry.entryId,
          })).rejects.toThrow(/anéis de platina/);
          await command(p1.id, {
            type: "scene_cast_buff",
            heroId: clericHeroId,
            targetHeroId: clericHeroId,
            preparedEntryId: siEntry.entryId,
            spellImmunityIds: ["magic-missile", "fireball"],
          });
          await expect(command(p2.id, {
            type: "scene_cast_buff", heroId: druidHeroId, targetHeroId: druidHeroId, preparedEntryId: stoneskinEntry.entryId,
          })).rejects.toThrow(/250 PO/);
          await command(p2.id, {
            type: "scene_cast_buff",
            heroId: druidHeroId,
            targetHeroId: druidHeroId,
            preparedEntryId: longstriderEntry.entryId,
          });

          const afterBuffs = await snap();
          const clericVitals = afterBuffs.members.find((m) => m.heroId === clericHeroId)?.vitals;
          const druidVitals = afterBuffs.members.find((m) => m.heroId === druidHeroId)?.vitals;

          expect(clericVitals?.spentPreparedEntryIds).toEqual(
            expect.arrayContaining([peEntry.entryId, siEntry.entryId]),
          );
          expect(
            clericVitals?.activeEffects?.find(
              (e) => e.effectSpecId === "spell:protection-from-energy:fire",
            )?.energyAbsorption,
          ).toEqual({ type: "fire", remaining: 120, max: 120 });
          expect(
            clericVitals?.activeEffects?.find((e) => e.effectSpecId === "spell:spell-immunity")
              ?.spellImmunitySpellIds,
          ).toEqual(["magic-missile", "fireball"]);
          expect(clericVitals?.spentPreparedEntryIds ?? []).not.toContain(soEntry.entryId);
          expect(druidVitals?.spentPreparedEntryIds ?? []).not.toContain(stoneskinEntry.entryId);
          expect(druidVitals?.activeEffects?.some(e=>e.effectSpecId==="spell:stoneskin" || e.effectSpecId==="spell:shield-other")).toBe(false);
          expect(
            druidVitals?.activeEffects?.some(
              (e) => e.effectSpecId === "spell:longstrider" && e.speedBonusLandOnly === true,
            ),
          ).toBe(true);

          // 2) Combate na Mesa GM: buffs sobrevivem, Clérigo conjura Força dos Justos com idempotência
          await command(gm.id, {
            type: "start_encounter",
            revisionId: published.revisionId,
            seed: 2614,
          });
          for (const req of (await snap()).encounter!.combat.interactiveRolls?.pending ?? []) {
            await command(req.authorizedOwnerUserId ?? gm.id, {
              type: "combat_action",
              action: { type: "resolve-roll", actorId: req.actorId, rollRequestId: req.id },
            });
          }
          let combat = (await snap()).encounter!.combat;
          for (let i = 0; i < 8 && combat.initiative[combat.turnIndex]!.id !== clericHeroId; i += 1) {
            await command(gm.id, {
              type: "gm_intervene",
              intervention: { kind: "skip_turn", reason: "QA P1A" },
            });
            combat = (await snap()).encounter!.combat;
          }
          expect(combat.initiative[combat.turnIndex]!.id).toBe(clericHeroId);

          const castRev = (await snap()).revision;
          const rmEnvelope = {
            expectedRevision: castRev,
            idempotencyKey: "qa-p1a-righteous-might-cast",
            command: {
              type: "combat_action" as const,
              action: {
                type: "cast" as const,
                actorId: clericHeroId,
                targetId: clericHeroId,
                spellId: "righteous-might",
                preparedEntryId: rmEntry.entryId,
              },
            },
          };
          const firstReceipt = await store.executeGmSessionCommand(p1.id, camp.id, session.sessionId, rmEnvelope);
          const replayReceipt = await store.executeGmSessionCommand(p1.id, camp.id, session.sessionId, rmEnvelope);
          expect(replayReceipt).toEqual(firstReceipt);

          const combatAfterRm = (await snap()).encounter!.combat;
          const grownCleric = combatAfterRm.combatants.find((c) => c.id === clericHeroId)!;
          expect(grownCleric.size).toBe("large");
          expect(grownCleric.reachFeet).toBe(10);

          // Finaliza encontro + descanso longo limpa preparos gastos e preserva ficha global
          await command(gm.id, { type: "finish_encounter", outcome: "party_won", returnToScene: true });
          await command(gm.id, { type: "rest_party", fullHeal: true, clearConditions: false });
          const afterRest = await snap();
          expect(
            afterRest.members.find((m) => m.heroId === clericHeroId)?.vitals?.spentPreparedEntryIds,
          ).toEqual([]);

          // 3) Arena Online / Sandbox isolada: conjura Movimentação Livre com concorrência otimista
          await db.insert(schema.lobby).values({
            id: lobbyId,
            code: `P1${randomUUID().slice(0, 6).toUpperCase()}`,
            hostId: p1.id,
            status: "running",
          });
          const sbxId = `sbx_p1a_${randomUUID()}`;
          const sbxBuild: CharacterBuild = { ...clericBuild, id: sbxId };
          const sbxCleric = combatantFromBuild(sbxBuild, { x: 2, y: 2 });
          const sbxFoe = makeCombatant({
            id: "sbx-p1a-foe",
            name: "Alvo Sandbox P1A",
            team: "monsters",
            kind: "monster",
            position: { x: 8, y: 2 },
            abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
            hp: 50,
            bab: 1,
            attacks: [],
          });
          const sbxCombat = startCombat({
            seed: 2615,
            party: [sbxCleric],
            monsters: [sbxFoe],
            map: { width: 10, height: 8, walls: [] },
          });
          sbxCombat.turnIndex = sbxCombat.initiative.findIndex((i) => i.id === sbxCleric.id);

          const createdArena = await createArena(
            {
              id: arenaId,
              mode: "multiplayer",
              progressionPolicy: "sandbox",
              lobbyId,
              stage: 1,
              seed: 2615,
              title: "QA P1A Sandbox",
              builds: [sbxBuild],
              participants: [
                {
                  userId: p1.id,
                  characterId: null,
                  instanceId: sbxId,
                  sourceKind: "account-character",
                  sourceCharacterId: clericCharId,
                  sourceCampaignId: null,
                  sourceGmHeroId: null,
                  sourceRevision: null,
                  buildSnapshot: sbxBuild,
                },
              ],
              combat: sbxCombat,
            },
            db,
          );

          const fomEntry = sbxCleric.preparedEntries!.find((e) => e.spellId === "freedom-of-movement")!;
          const afterFom = applyAction(createdArena.combat, {
            type: "cast",
            actorId: sbxCleric.id,
            targetId: sbxCleric.id,
            spellId: "freedom-of-movement",
            preparedEntryId: fomEntry.entryId,
          });
          const saved = await saveArena({ ...createdArena, combat: afterFom });
          expect(saved.ok).toBe(true);
          const stale = await saveArena({ ...createdArena, combat: afterFom });
          expect(stale.ok).toBe(false);

          const reloadedArena = await loadArena(arenaId);
          const reloadedSbxCleric = reloadedArena!.combat.combatants.find((c) => c.id === sbxCleric.id)!;
          expect(
            reloadedSbxCleric.activeEffects?.some(
              (e) => e.effectSpecId === "spell:freedom-of-movement" && e.grantsFreedomOfMovement,
            ),
          ).toBe(true);
          expect(
            reloadedSbxCleric.preparedEntries?.find((e) => e.entryId === fomEntry.entryId)?.spent,
          ).toBe(true);

          // Isolamento: ficha global da conta e campanha GM intocadas pela Arena
          expect(
            JSON.stringify(
              await db.select().from(schema.character).where(eq(schema.character.id, clericCharId)),
            ),
          ).toBe(globalClericBefore);
        } finally {
          if (campaignId) {
            await db.delete(schema.gmCampaign).where(eq(schema.gmCampaign.id, campaignId)).catch(() => {});
          }
          await db.delete(schema.arena).where(eq(schema.arena.id, arenaId)).catch(() => {});
          await db.delete(schema.lobby).where(eq(schema.lobby.id, lobbyId)).catch(() => {});
          await db.delete(schema.character).where(eq(schema.character.id, clericCharId)).catch(() => {});
          await db.delete(schema.character).where(eq(schema.character.id, druidCharId)).catch(() => {});
          await db.delete(schema.user).where(eq(schema.user.id, gm.id)).catch(() => {});
          await db.delete(schema.user).where(eq(schema.user.id, p1.id)).catch(() => {});
          await db.delete(schema.user).where(eq(schema.user.id, p2.id)).catch(() => {});
        }
      },
      30000,
    );
  },
);
