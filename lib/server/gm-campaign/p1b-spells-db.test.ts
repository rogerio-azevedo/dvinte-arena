import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { combatantFromBuild } from "@/lib/game/build-character";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { applyAction, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { effectiveSpellResistance } from "@/lib/rules/spells/p1b-rules";
import type { CharacterBuild } from "@/lib/rules/types";

const QA_DB_URL =
  process.env.GM_HERO_BINDING_QA_DATABASE_URL?.trim() ||
  process.env.SANDBOX_QA_DATABASE_URL?.trim();

const BASE_SCORES = { str: 16, dex: 14, con: 14, int: 14, wis: 22, cha: 18 };

function makeSyntheticP1bCleric(id: string, ownerId: string): CharacterBuild {
  return {
    id,
    name: "Clérigo P1B Sintético",
    raceId: "human",
    classId: "cleric",
    level: 16,
    alignment: "LB",
    deityId: "pelor",
    domains: ["domain:healing", "domain:protection"],
    baseScores: BASE_SCORES,
    levelScores: { wis: 0 },
    skillRanks: { concentration: 19 },
    feats: ["toughness", "extend-spell", "persistent-spell", "divine-metamagic"],
    divineMetamagicFeatId: "extend-spell",
    weaponId: "mace",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 120000,
    goldCp: 0,
    ownerId,
    grimoire: {
      preparedSpells: {
        "cleric:2": ["restoration-lesser", "remove-paralysis"],
        "cleric:3": ["remove-blindness-deafness", "remove-disease"],
        "cleric:4": ["restoration"],
        "cleric:5": ["cure-light-wounds-mass", "spell-resistance"],
        "cleric:6": ["dispel-magic-greater"],
        "cleric:7": ["restoration-greater"],
      },
      domainPreparedSpells: {},
      revision: 1,
    },
  };
}

function makeSyntheticP1bFighter(id: string, ownerId: string): CharacterBuild {
  return {
    id,
    name: "Guerreiro P1B Sintético",
    raceId: "human",
    classId: "fighter",
    level: 14,
    alignment: "LB",
    baseScores: BASE_SCORES,
    levelScores: { str: 0 },
    skillRanks: {},
    feats: ["toughness"],
    weaponId: "longsword",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 91000,
    goldCp: 0,
    ownerId,
  };
}

describe.skipIf(!QA_DB_URL)(
  "P1B — Persistência multi-superfície em PostgreSQL descartável (Mesa GM Exploração/Combate, Descanso Longo, ACL e Arena Online isolada)",
  () => {
    test(
      "persiste Resistência à Magia em exploração, bloqueia Restauração/Maior sem gasto, executa Curar em Massa + Restauração Menor 3 rodadas + Dissipar Maior, valida descanso longo e isola Arena Online",
      async () => {
        const parsedUrl = new URL(QA_DB_URL!);
        if (!["127.0.0.1", "localhost", "::1"].includes(parsedUrl.hostname)) {
          throw new Error("Use banco PostgreSQL local descartável para testes QA P1B.");
        }
        process.env.DATABASE_URL = QA_DB_URL!;
        process.env.BETTER_AUTH_SECRET = "qa-p1b-spells-secret-32-chars-local-2026";
        process.env.GM_CAMPAIGN_ENABLED = "true";

        const { db } = await import("@/lib/db/client");
        const schema = await import("@/lib/db/schema");
        const { auth } = await import("@/lib/auth");
        const { createArena, loadArena, saveArena } = await import("@/lib/server/arenas");
        const store = await import("./store");

        const createUser = async (name: string) =>
          (
            await auth.api.signUpEmail({
              body: { email: `${randomUUID()}@dvinte.local`, password: "TesteP1BSpells2026!", name },
            })
          ).user;

        const gm = await createUser("GM QA P1B");
        const p1 = await createUser("Clérigo QA P1B");
        const p2 = await createUser("Guerreiro QA P1B");
        const clericCharId = randomUUID();
        const fighterCharId = randomUUID();
        const lobbyId = `qa-p1b-lobby-${randomUUID()}`;
        const arenaId = `qa-p1b-arena-${randomUUID()}`;
        let campaignId: string | null = null;

        const clericBuild = makeSyntheticP1bCleric(clericCharId, p1.id);
        const fighterBuild = makeSyntheticP1bFighter(fighterCharId, p2.id);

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
              id: fighterCharId,
              ownerId: p2.id,
              name: fighterBuild.name,
              raceId: fighterBuild.raceId,
              classId: fighterBuild.classId,
              level: fighterBuild.level,
              xp: fighterBuild.xp,
              build: fighterBuild,
            },
          ]);
          const globalClericBefore = JSON.stringify(
            await db.select().from(schema.character).where(eq(schema.character.id, clericCharId)),
          );

          // 1) Mesa GM: cria campanha + 2 jogadores + sessão tática
          const camp = await store.createGmCampaign(gm.id, {
            title: "QA P1B Cura e Dissipação",
            description: "Teste descartável P1B",
            alias: "Mestre P1B",
            settings: { ...DEFAULT_GM_CAMPAIGN_SETTINGS, showEnemyHpToPlayers: true },
          });
          campaignId = camp.id;
          await store.updateGmCampaign(gm.id, camp.id, { status: "active" });
          const inv = await store.createGmInvite(gm.id, camp.id, { expiresInHours: 24, maxUses: 4 });
          const clericBind = await store.acceptGmInvite(p1.id, "Clérigo", inv.token, {
            alias: "Clérigo",
            characterId: clericCharId,
          });
          const fighterBind = await store.acceptGmInvite(p2.id, "Guerreiro", inv.token, {
            alias: "Guerreiro",
            characterId: fighterCharId,
          });
          const clericHeroId = clericBind.heroId!;
          const fighterHeroId = fighterBind.heroId!;

          const encounter = await store.saveGmEncounterDraft(gm.id, camp.id, {
            schemaVersion: 1,
            title: "Combate P1B",
            objective: "Validar cura em massa, restauração 3 rodadas e dissipação",
            publicDescription: "Cripta sintética",
            mapPresetId: "blank:grid",
            mapRef: { kind: "blank", mode: "grid", width: 16, height: 14 },
            aiDifficulty: "adventurer",
            partySpawns: [
              { x: 4, y: 4 },
              { x: 5, y: 4 },
            ],
            units: [
              {
                unitId: "u-orc-p1b",
                label: "Sentinela P1B",
                source: { kind: "srd", templateId: "orc" },
                team: "monsters",
                position: { x: 11, y: 4 },
                control: "manual",
              },
            ],
          });
          const published = await store.publishGmEncounter(gm.id, camp.id, encounter.id);
          const session = await store.openGmSession(gm.id, camp.id, { mapPresetId: "camp-night" });

          const snapFor = (uid: string) => store.readGmSessionSnapshot(uid, camp.id, session.sessionId);
          const snap = () => snapFor(gm.id);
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
            mapRef: { kind: "blank", mode: "grid", width: 16, height: 14 },
          });
          await command(gm.id, { type: "scene_move_hero", heroId: clericHeroId, position: { x: 4, y: 4 } });
          await command(gm.id, { type: "scene_move_hero", heroId: fighterHeroId, position: { x: 5, y: 4 } });

          const clericActor = combatantFromBuild(clericBuild, { x: 4, y: 4 });
          const srEntry = clericActor.preparedEntries!.find((e) => e.spellId === "spell-resistance")!;
          const restEntry = clericActor.preparedEntries!.find((e) => e.spellId === "restoration")!;
          const greaterRestEntry = clericActor.preparedEntries!.find((e) => e.spellId === "restoration-greater")!;

          // 2) Fail-closed em exploração: Restauração (100 PO) e Restauração Maior (500 XP) bloqueadas com razão visível e sem gastar slot
          await expect(
            command(p1.id, {
              type: "scene_cast_buff",
              heroId: clericHeroId,
              targetHeroId: fighterHeroId,
              preparedEntryId: restEntry.entryId,
            }),
          ).rejects.toThrow(/100 PO/);
          await expect(
            command(p1.id, {
              type: "scene_cast_buff",
              heroId: clericHeroId,
              targetHeroId: fighterHeroId,
              preparedEntryId: greaterRestEntry.entryId,
            }),
          ).rejects.toThrow(/500 XP/);

          // 3) Pré-buff em exploração: Resistência à Magia com DMM Estender (RM = 12 + 16 = 28; 2 × 16 min = 32 min)
          await command(p1.id, {
            type: "scene_cast_buff",
            heroId: clericHeroId,
            targetHeroId: clericHeroId, // SR on caster: its own cure bypasses its own SR; fighter remains eligible.
            preparedEntryId: srEntry.entryId,
            metamagic: { featId: "extend-spell", paidWithDmm: true },
          });

          const afterSceneBuff = await snap();
          const fighterVitalsAfterBuff = afterSceneBuff.members.find((m) => m.heroId === fighterHeroId)?.vitals;
          const clericVitalsAfterBuff = afterSceneBuff.members.find((m) => m.heroId === clericHeroId)?.vitals;
          expect(clericVitalsAfterBuff?.spentPreparedEntryIds).toContain(srEntry.entryId);
          expect(clericVitalsAfterBuff?.spentPreparedEntryIds ?? []).not.toContain(restEntry.entryId);
          expect(clericVitalsAfterBuff?.spentPreparedEntryIds ?? []).not.toContain(greaterRestEntry.entryId);
          expect(
            clericVitalsAfterBuff?.activeEffects?.find((e) => e.effectSpecId === "spell:spell-resistance"),
          ).toMatchObject({
            spellResistanceValue: 28,
            remainingRounds: 320,
          });

          // 4) Seed vitais persistidos (ferido, exausto, cego, surdo, doente, dano de FOR/DES, dreno de SAB, 1 nível negativo) e inicia combate
          await db
            .update(schema.gmHero)
            .set({
              vitals: {
                ...fighterVitalsAfterBuff!,
                currentHp: 35,
                conditions: ["exhausted", "blinded", "deafened", "diseased"],
                abilityDamage: { str: 6, dex: 4 },
                abilityDrain: { wis: 2 },
                negativeLevels: 1,
                updatedAt: new Date().toISOString(),
              },
            })
            .where(eq(schema.gmHero.id, fighterHeroId));

          await command(gm.id, { type: "start_encounter", revisionId: published.revisionId, seed: 404 });
          for (const req of (await snap()).encounter!.combat.interactiveRolls?.pending ?? []) {
            await command(req.authorizedOwnerUserId ?? gm.id, {
              type: "combat_action",
              action: { type: "resolve-roll", actorId: req.actorId, rollRequestId: req.id },
            });
          }

          const snapCombat = await snap();
          const combat0 = snapCombat.encounter!.combat;
          const combatFighter = combat0.combatants.find((c) => c.id === fighterHeroId)!;
          // RM 28 sobreviveu exploração -> combate!
          expect(effectiveSpellResistance(combat0.combatants.find(c=>c.id===clericHeroId)!)).toBe(28);
          expect(effectiveSpellResistance(combatFighter)).toBe(0);
          expect(combatFighter.conditions).toEqual(
            expect.arrayContaining(["exhausted", "blinded", "deafened", "diseased"]),
          );
          expect(combatFighter.negativeLevels).toBe(1);

          const advanceToClericTurn = async () => {
            let curCombat = (await snap()).encounter!.combat;
            for (let i = 0; i < 10 && curCombat.initiative[curCombat.turnIndex]!.id !== clericHeroId; i += 1) {
              await command(gm.id, {
                type: "gm_intervene",
                intervention: { kind: "skip_turn", reason: "QA P1B" },
              });
              curCombat = (await snap()).encounter!.combat;
            }
            expect(curCombat.initiative[curCombat.turnIndex]!.id).toBe(clericHeroId);
          };

          await advanceToClericTurn();

          const liveClericInCombat = (await snap()).encounter!.combat.combatants.find(
            (c) => c.id === clericHeroId,
          )!;
          const massCureEntry = liveClericInCombat.preparedEntries!.find(
            (e) => e.spellId === "cure-light-wounds-mass",
          )!;

          // Conjura Curar Ferimentos Leves em Massa com targetIds explícito e idempotência no PG!
          const mcEnvelope = {
            expectedRevision: (await snap()).revision,
            idempotencyKey: "qa-p1b-mass-cure-cast",
            command: {
              type: "combat_action" as const,
              action: {
                type: "cast" as const,
                actorId: clericHeroId,
                spellId: "cure-light-wounds-mass",
                preparedEntryId: massCureEntry.entryId,
                targetId: fighterHeroId,
                targetIds: [clericHeroId, fighterHeroId],
              },
            },
          };
          const mcFirst = await store.executeGmSessionCommand(p1.id, camp.id, session.sessionId, mcEnvelope);
          const mcReplay = await store.executeGmSessionCommand(p1.id, camp.id, session.sessionId, mcEnvelope);
          expect(mcReplay).toEqual(mcFirst);

          const afterMassCure = await snap();
          expect(afterMassCure.encounter!.combat.combatants.find((c) => c.id === fighterHeroId)!.hp).toBeGreaterThan(35);
          expect(
            afterMassCure.encounter!.combat.combatants
              .find((c) => c.id === clericHeroId)!
              .preparedEntries!.find((e) => e.entryId === massCureEntry.entryId)!.spent,
          ).toBe(true);

          // Fail-closed em combate: Restauração (100 PO) rejeitada sem gastar slot!
          const liveClericForFail = afterMassCure.encounter!.combat.combatants.find((c) => c.id === clericHeroId)!;
          const combatRestEntry = liveClericForFail.preparedEntries!.find((e) => e.spellId === "restoration")!;
          await expect(
            command(p1.id, {
              type: "combat_action",
              action: {
                type: "cast",
                actorId: clericHeroId,
                targetId: fighterHeroId,
                spellId: "restoration",
                preparedEntryId: combatRestEntry.entryId,
              },
            }),
          ).rejects.toThrow();
          expect(
            (await snap()).encounter!.combat.combatants
              .find((c) => c.id === clericHeroId)!
              .preparedEntries!.find((e) => e.entryId === combatRestEntry.entryId)!.spent,
          ).toBe(false);

          // Persistência de canalização multi-rodada (restoration-lesser, 3 rodadas) no PG + ACL de projeção!
          await command(p1.id, { type: "combat_action", action: { type: "end-turn", actorId: clericHeroId } });
          await advanceToClericTurn();
          const liveClericR2 = (await snap()).encounter!.combat.combatants.find((c) => c.id === clericHeroId)!;
          const lesserRestEntry = liveClericR2.preparedEntries!.find((e) => e.spellId === "restoration-lesser")!;
          await command(p1.id, {
            type: "combat_action",
            action: {
              type: "cast",
              actorId: clericHeroId,
              targetId: fighterHeroId,
              spellId: "restoration-lesser",
              preparedEntryId: lesserRestEntry.entryId,
              restorationAbility: "str",
            },
          });

          const gmPendingSnap = await snapFor(gm.id);
          const p2PendingSnap = await snapFor(p2.id);
          expect(
            gmPendingSnap.encounter!.combat.combatants.find((c) => c.id === clericHeroId)!.pendingSpellCast?.roundsTotal,
          ).toBe(3);
          expect(
            p2PendingSnap.encounter!.combat.combatants.find((c) => c.id === clericHeroId)!.pendingSpellCast,
          ).toBeUndefined();

          await command(p1.id, { type: "combat_action", action: { type: "end-turn", actorId: clericHeroId } });
          for (const expectedDone of [2, 3]) {
            await advanceToClericTurn();
            await command(p1.id, {
              type: "combat_action",
              action: {
                type: "cast",
                actorId: clericHeroId,
                targetId: fighterHeroId,
                spellId: "restoration-lesser",
                continueCast: true,
              },
            });
            expect(
              (await snap()).encounter!.combat.combatants.find((c) => c.id === clericHeroId)!.pendingSpellCast
                ?.roundsCompleted,
            ).toBe(expectedDone);
            await command(p1.id, { type: "combat_action", action: { type: "end-turn", actorId: clericHeroId } });
          }
          await advanceToClericTurn();
          const afterLesserComplete = await snap();
          const fighterAfterLesser = afterLesserComplete.encounter!.combat.combatants.find(
            (c) => c.id === fighterHeroId,
          )!;
          expect(
            afterLesserComplete.encounter!.combat.combatants.find((c) => c.id === clericHeroId)!.pendingSpellCast,
          ).toBeUndefined();
          const strAfterLesser = fighterAfterLesser.abilityDamage?.str ?? 0;
          expect(strAfterLesser).toBeLessThan(6);
          expect(strAfterLesser).toBeGreaterThanOrEqual(2);
          expect(fighterAfterLesser.abilityDamage?.dex).toBe(4);
          expect(fighterAfterLesser.conditions).not.toContain("exhausted");
          expect(fighterAfterLesser.conditions).toContain("fatigued");

          // Encerra combate e volta à cena -> verifica persistência pós-combate
          await command(gm.id, {
            type: "finish_encounter",
            outcome: "party_won",
            returnToScene: true,
          });
          const afterFinish = await snap();
          const fighterPostCombat = afterFinish.members.find((m) => m.heroId === fighterHeroId)!.vitals!;
          expect(fighterPostCombat.currentHp).toBeGreaterThan(35);
          expect(fighterPostCombat.conditions).toEqual(
            expect.arrayContaining(["fatigued", "blinded", "deafened", "diseased"]),
          );
          expect(fighterPostCombat.conditions).not.toContain("exhausted");
          expect(fighterPostCombat.abilityDamage?.str).toBe(strAfterLesser);
          expect(fighterPostCombat.abilityDamage?.dex).toBe(4);
          expect(fighterPostCombat.negativeLevels).toBe(1);
          expect(fighterPostCombat.abilityDrain?.wis).toBe(2);

          // Seta exaustão no clérigo para validar transição exausto -> fatigado no descanso longo
          const clericPostCombat = afterFinish.members.find((m) => m.heroId === clericHeroId)!.vitals!;
          await db
            .update(schema.gmHero)
            .set({
              vitals: {
                ...clericPostCombat,
                conditions: ["exhausted"],
                updatedAt: new Date().toISOString(),
              },
            })
            .where(eq(schema.gmHero.id, clericHeroId));

          // 5) Descanso longo (rest_party):
          // - spell-resistance (32 min < 8h) EXPIRA!
          // - fatigued no guerreiro limpa; exhausted no clérigo melhora para fatigued!
          // - abilityDamage diminui 1 ponto por atributo!
          // - blinded, deafened, diseased, abilityDrain e negativeLevels SOBREVIVEM!
          // - espaços preparados restauram!
          await command(gm.id, { type: "rest_party", fullHeal: true, clearConditions: false });
          const afterRest = await snap();
          const fighterPostRest = afterRest.members.find((m) => m.heroId === fighterHeroId)!.vitals!;
          const clericPostRest = afterRest.members.find((m) => m.heroId === clericHeroId)!.vitals!;
          expect(
            clericPostRest.activeEffects?.some((e) => e.effectSpecId === "spell:spell-resistance"),
          ).toBe(false);
          expect(fighterPostRest.conditions).not.toContain("exhausted");
          expect(fighterPostRest.conditions).not.toContain("fatigued");
          expect(fighterPostRest.conditions).toEqual(expect.arrayContaining(["blinded", "deafened", "diseased"]));
          expect(fighterPostRest.abilityDamage?.dex).toBe(3);
          expect(fighterPostRest.abilityDamage?.str).toBe(strAfterLesser - 1);
          expect(fighterPostRest.abilityDrain?.wis).toBe(2);
          expect(fighterPostRest.negativeLevels).toBe(1);
          expect(clericPostRest.conditions).not.toContain("exhausted");
          expect(clericPostRest.conditions).toContain("fatigued");
          expect(clericPostRest.spentPreparedEntryIds).toEqual([]);

          // 6) Arena Online / Sandbox isolada: Dissipar Magia Maior + concorrência otimista sem tocar `character` nem `gm_hero`
          await db.insert(schema.lobby).values({
            id: lobbyId,
            code: `PB${randomUUID().slice(0, 6).toUpperCase()}`,
            hostId: p1.id,
            status: "running",
          });
          const sbxClericId = `sbx_p1b_c_${randomUUID()}`;
          const sbxFighterId = `sbx_p1b_f_${randomUUID()}`;
          const sbxClericBuild: CharacterBuild = { ...clericBuild, id: sbxClericId };
          const sbxFighterBuild: CharacterBuild = { ...fighterBuild, id: sbxFighterId };
          const arenaCleric = combatantFromBuild(sbxClericBuild, { x: 2, y: 2 });
          const arenaAlly = combatantFromBuild(sbxFighterBuild, { x: 3, y: 2 });
          arenaAlly.hp = 30;
          const arenaEnemy = makeCombatant({
            id: "arena-lich",
            name: "Lich Sintético",
            team: "monsters",
            kind: "monster",
            position: { x: 6, y: 2 },
            abilities: BASE_SCORES,
            hp: 100,
            bab: 8,
            undead: true,
            creatureType: "Undead",
            attacks: [],
          });
          arenaEnemy.activeEffects = [
            {
              id: "arena-curse",
              effectSpecId: "spell:bestow-curse",
              appliedRound: 1,
              conditions: [],
              casterLevel: 8,
              dispellable: false,
              isCurse: true,
              label: "Maldição",
            },
          ];
          const arenaCombat0 = startCombat({
            seed: 909,
            party: [arenaCleric, arenaAlly],
            monsters: [arenaEnemy],
            map: { width: 14, height: 12, walls: [] },
          });
          arenaCombat0.turnIndex = arenaCombat0.initiative.findIndex((i) => i.id === arenaCleric.id);

          const createdArena = await createArena(
            {
              id: arenaId,
              mode: "multiplayer",
              progressionPolicy: "sandbox",
              lobbyId,
              stage: 1,
              seed: 909,
              title: "QA P1B Sandbox",
              builds: [sbxClericBuild, sbxFighterBuild],
              participants: [
                {
                  userId: p1.id,
                  characterId: null,
                  instanceId: sbxClericId,
                  sourceKind: "account-character",
                  sourceCharacterId: clericCharId,
                  sourceCampaignId: null,
                  sourceGmHeroId: null,
                  sourceRevision: null,
                  buildSnapshot: sbxClericBuild,
                },
                {
                  userId: p2.id,
                  characterId: null,
                  instanceId: sbxFighterId,
                  sourceKind: "account-character",
                  sourceCharacterId: fighterCharId,
                  sourceCampaignId: null,
                  sourceGmHeroId: null,
                  sourceRevision: null,
                  buildSnapshot: sbxFighterBuild,
                },
              ],
              combat: arenaCombat0,
            },
            db,
          );

          const arenaGdm = createdArena.combat.combatants
            .find((c) => c.id === arenaCleric.id)!
            .preparedEntries!.find((e) => e.spellId === "dispel-magic-greater")!;
          expect(
            getLegalActions(createdArena.combat, arenaCleric.id).some(
              (a) => a.type === "cast" && a.spellId === "dispel-magic-greater" && a.targetId === arenaEnemy.id,
            ),
          ).toBe(true);
          const afterGdm = applyAction(createdArena.combat, {
            type: "cast",
            actorId: arenaCleric.id,
            targetId: arenaEnemy.id,
            spellId: "dispel-magic-greater",
            preparedEntryId: arenaGdm.entryId,
            dispelMode: "targeted",
          });

          const savedRes = await saveArena({ ...createdArena, combat: afterGdm });
          expect(savedRes.ok).toBe(true);
          const staleRes = await saveArena({ ...createdArena, combat: afterGdm });
          expect(staleRes.ok).toBe(false);

          const loaded = await loadArena(arenaId);
          expect(
            loaded?.combat.combatants.find((c) => c.id === arenaEnemy.id)?.activeEffects?.some((e) => e.id === "arena-curse"),
          ).toBe(false);

          // Isolamento garantido: ficha global na tabela `character` permanece 100% intacta!
          const globalClericAfter = JSON.stringify(
            await db.select().from(schema.character).where(eq(schema.character.id, clericCharId)),
          );
          expect(globalClericAfter).toBe(globalClericBefore);
        } finally {
          if (campaignId) {
            await db.delete(schema.gmCampaign).where(eq(schema.gmCampaign.id, campaignId)).catch(() => {});
          }
          await db.delete(schema.arena).where(eq(schema.arena.id, arenaId)).catch(() => {});
          await db.delete(schema.lobby).where(eq(schema.lobby.id, lobbyId)).catch(() => {});
          await db.delete(schema.character).where(eq(schema.character.id, clericCharId)).catch(() => {});
          await db.delete(schema.character).where(eq(schema.character.id, fighterCharId)).catch(() => {});
          await db.delete(schema.user).where(eq(schema.user.id, gm.id)).catch(() => {});
          await db.delete(schema.user).where(eq(schema.user.id, p1.id)).catch(() => {});
          await db.delete(schema.user).where(eq(schema.user.id, p2.id)).catch(() => {});
        }
      },
      60000,
    );
  },
);
