import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { combatantFromBuild } from "@/lib/game/build-character";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { applyAction, startCombat } from "@/lib/rules/combat/engine";
import { createInteractiveRollsState, listExpiredRollActions } from "@/lib/rules/interactive-rolls";
import { describeVisionBadges, resolveVisionProfile } from "@/lib/rules/vision";
import { arenaPayload } from "@/lib/server/arena-payload";
import type { CharacterBuild } from "@/lib/rules/types";

const QA_DB_URL =
  process.env.GM_HERO_BINDING_QA_DATABASE_URL?.trim() ||
  process.env.SANDBOX_QA_DATABASE_URL?.trim();

const WIZ_SCORES = { str: 10, dex: 16, con: 14, int: 22, wis: 14, cha: 14 };
const CLERIC_SCORES = { str: 14, dex: 14, con: 14, int: 14, wis: 22, cha: 16 };

function makeSyntheticP2Wizard(id: string, ownerId: string): CharacterBuild {
  return {
    id,
    name: "Mago P2 Sintético",
    raceId: "human",
    classId: "wizard",
    level: 12,
    alignment: "NB",
    baseScores: WIZ_SCORES,
    levelScores: { int: 0 },
    skillRanks: { concentration: 15, spot: 8 },
    feats: ["toughness", "extend-spell"],
    weaponId: "quarterstaff",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 66000,
    goldCp: 0,
    ownerId,
    grimoire: {
      preparedSpells: {
        "wizard:2": ["invisibility", "glitterdust", "fog-cloud", "blindness-deafness", "blur"],
        "wizard:4": ["solid-fog"],
        "wizard:5": ["hold-monster", "dominate-person"],
        "wizard:6": ["true-seeing"],
      },
      domainPreparedSpells: {},
      revision: 1,
    },
  };
}

function makeSyntheticP2Cleric(id: string, ownerId: string): CharacterBuild {
  return {
    id,
    name: "Clérigo Visão Verdadeira P2",
    raceId: "human",
    classId: "cleric",
    level: 12,
    alignment: "LB",
    deityId: "pelor",
    domains: ["domain:trickery", "domain:protection"],
    baseScores: CLERIC_SCORES,
    levelScores: { wis: 0 },
    skillRanks: { concentration: 15, spot: 10 },
    feats: ["toughness", "extend-spell"],
    weaponId: "mace",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 66000,
    goldCp: 0,
    ownerId,
    grimoire: {
      preparedSpells: {
        "cleric:2": ["silence"],
        "cleric:5": ["true-seeing"],
        "cleric:6": ["dispel-magic-greater"],
      },
      domainPreparedSpells: {},
      revision: 1,
    },
  };
}

describe.skipIf(!QA_DB_URL)(
  "P2 — Persistência multi-superfície em PostgreSQL descartável (Cloud of War 2 usuários, Invisibilidade vs Visão da Verdade, Zonas, Dominar Pessoa, Descanso Longo e Arena PvP isolada)",
  () => {
    test(
      "contrasta Jogador A (sem Visão da Verdade) vs Jogador B (com Visão da Verdade), bloqueia Visão da Verdade 250 PO, persiste zonas/Poeira Ofuscante/Dominar 1 rodada/descanso longo e isola Arena PvP",
      async () => {
        const parsedUrl = new URL(QA_DB_URL!);
        if (!["127.0.0.1", "localhost", "::1"].includes(parsedUrl.hostname)) {
          throw new Error("Use banco PostgreSQL local descartável para testes QA P2.");
        }
        process.env.DATABASE_URL = QA_DB_URL!;
        process.env.BETTER_AUTH_SECRET = "qa-p2-spells-secret-32-chars-local-2026";
        process.env.GM_CAMPAIGN_ENABLED = "true";

        const { db } = await import("@/lib/db/client");
        const schema = await import("@/lib/db/schema");
        const { auth } = await import("@/lib/auth");
        const { createArena, loadArena, saveArena } = await import("@/lib/server/arenas");
        const store = await import("./store");

        const createUser = async (name: string) =>
          (
            await auth.api.signUpEmail({
              body: { email: `${randomUUID()}@dvinte.local`, password: "TesteP2Spells2026!", name },
            })
          ).user;

        const gm = await createUser("GM QA P2");
        const userA = await createUser("Jogador A P2");
        const userB = await createUser("Jogador B P2");
        const wizCharId = randomUUID();
        const clericCharId = randomUUID();
        const lobbyId = `qa-p2-lobby-${randomUUID()}`;
        const arenaId = `qa-p2-arena-${randomUUID()}`;
        let campaignId: string | null = null;

        const wizBuild = makeSyntheticP2Wizard(wizCharId, userA.id);
        const clericBuild = makeSyntheticP2Cleric(clericCharId, userB.id);

        try {
          await db.insert(schema.character).values([
            {
              id: wizCharId,
              ownerId: userA.id,
              name: wizBuild.name,
              raceId: wizBuild.raceId,
              classId: wizBuild.classId,
              level: wizBuild.level,
              xp: wizBuild.xp,
              build: wizBuild,
            },
            {
              id: clericCharId,
              ownerId: userB.id,
              name: clericBuild.name,
              raceId: clericBuild.raceId,
              classId: clericBuild.classId,
              level: clericBuild.level,
              xp: clericBuild.xp,
              build: clericBuild,
            },
          ]);
          const globalWizBefore = JSON.stringify(
            await db.select().from(schema.character).where(eq(schema.character.id, wizCharId)),
          );

          // 1) Mesa GM com Cloud of War individual + camuflagem ativa
          const camp = await store.createGmCampaign(gm.id, {
            title: "QA P2 Cloud of War e IA",
            description: "Teste descartável P2",
            alias: "Mestre P2",
            settings: {
              ...DEFAULT_GM_CAMPAIGN_SETTINGS,
              fogOfWarDefaultMode: "individual",
              enforceIlluminationConcealment: true,
              showEnemyHpToPlayers: true,
            },
          });
          campaignId = camp.id;
          await store.updateGmCampaign(gm.id, camp.id, { status: "active" });
          const inv = await store.createGmInvite(gm.id, camp.id, { expiresInHours: 24, maxUses: 4 });
          const wizBind = await store.acceptGmInvite(userA.id, "Jogador A", inv.token, {
            alias: "Jogador A",
            characterId: wizCharId,
          });
          const clericBind = await store.acceptGmInvite(userB.id, "Jogador B", inv.token, {
            alias: "Jogador B",
            characterId: clericCharId,
          });
          const wizHeroId = wizBind.heroId!;
          const clericHeroId = clericBind.heroId!;

          const encounter = await store.saveGmEncounterDraft(gm.id, camp.id, {
            schemaVersion: 1,
            title: "Emboscada P2",
            objective: "Contrastar Invisibilidade vs Visão da Verdade e persistir zonas/encantamentos",
            publicDescription: "Galeria sintética P2",
            mapPresetId: "blank:grid",
            mapRef: { kind: "blank", mode: "grid", width: 16, height: 14 },
            aiDifficulty: "adventurer",
            partySpawns: [
              { x: 3, y: 5 },
              { x: 3, y: 7 },
            ],
            units: [
              {
                unitId: "u-assassin-p2",
                label: "Assassino Sombrio P2",
                source: { kind: "srd", templateId: "orc" },
                team: "monsters",
                position: { x: 6, y: 6 },
                control: "manual",
              },
              {
                unitId: "u-bandit-p2",
                label: "Bandido Humanoide P2",
                source: { kind: "srd", templateId: "orc" },
                team: "monsters",
                position: { x: 8, y: 5 },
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
          await command(gm.id, { type: "scene_move_hero", heroId: wizHeroId, position: { x: 3, y: 5 } });
          await command(gm.id, { type: "scene_move_hero", heroId: clericHeroId, position: { x: 3, y: 7 } });

          const wizActor = combatantFromBuild(wizBuild, { x: 3, y: 5 });
          const clericActor = combatantFromBuild(clericBuild, { x: 3, y: 7 });
          const wizTrueSeeingEntry = wizActor.preparedEntries!.find((e) => e.spellId === "true-seeing")!;
          const clericTrueSeeingEntry = clericActor.preparedEntries!.find((e) => e.spellId === "true-seeing")!;
          const blurEntry = wizActor.preparedEntries!.find((e) => e.spellId === "blur")!;

          // 2) Fail-closed em exploração: Visão da Verdade (250 PO unguento ocular) bloqueada sem gasto de slot
          await expect(
            command(userA.id, {
              type: "scene_cast_buff",
              heroId: wizHeroId,
              targetHeroId: wizHeroId,
              preparedEntryId: wizTrueSeeingEntry.entryId,
            }),
          ).rejects.toThrow(/250 PO/);
          await expect(
            command(userB.id, {
              type: "scene_cast_buff",
              heroId: clericHeroId,
              targetHeroId: clericHeroId,
              preparedEntryId: clericTrueSeeingEntry.entryId,
            }),
          ).rejects.toThrow(/250 PO/);

          // 3) Contrato estrito de pré-buff em exploração: magia arcana (Nublar) rejeitada sem gastar slot
          await expect(
            command(userA.id, {
              type: "scene_cast_buff",
              heroId: wizHeroId,
              targetHeroId: wizHeroId,
              preparedEntryId: blurEntry.entryId,
            }),
          ).rejects.toThrow(/preparo divino/i);
          const afterBuff = await snap();
          const wizVitalsAfterBuff = afterBuff.members.find((m) => m.heroId === wizHeroId)!.vitals!;
          const clericVitalsAfterBuff = afterBuff.members.find((m) => m.heroId === clericHeroId)!.vitals!;
          expect(wizVitalsAfterBuff.spentPreparedEntryIds ?? []).not.toContain(blurEntry.entryId);
          expect(wizVitalsAfterBuff.spentPreparedEntryIds ?? []).not.toContain(wizTrueSeeingEntry.entryId);

          // Arbitragem GM: aplica Visão da Verdade ao Clérigo (Usuário B) nos vitais persistidos antes do encontro
          await db
            .update(schema.gmHero)
            .set({
              vitals: {
                ...clericVitalsAfterBuff,
                activeEffects: [
                  ...(clericVitalsAfterBuff.activeEffects ?? []),
                  {
                    id: "gm-ts-cleric",
                    effectSpecId: "spell:true-seeing",
                    appliedRound: 1,
                    durationKind: "minutes",
                    durationRounds: 120,
                    remainingRounds: 120,
                    conditions: [],
                    label: "Visão da Verdade (arbitragem GM)",
                    casterLevel: 12,
                    dispellable: true,
                    school: "Adivinhação",
                  },
                ],
                updatedAt: new Date().toISOString(),
              },
            })
            .where(eq(schema.gmHero.id, clericHeroId));

          // 4) Inicia combate e coloca Assassino Sombrio P2 sob Invisibilidade persistida no run
          await command(gm.id, { type: "start_encounter", revisionId: published.revisionId, seed: 808 });

          const runRows = await db
            .select()
            .from(schema.gmEncounterRun)
            .where(eq(schema.gmEncounterRun.sessionId, session.sessionId));
          const activeRun = runRows[0]!;
          const runData = structuredClone(activeRun.data);
          const assassinUnit = runData.combat.combatants.find((c) => c.id === "u-assassin-p2")!;
          const banditUnit = runData.combat.combatants.find((c) => c.id === "u-bandit-p2")!;
          // Reduz Vontade do bandido para teste determinístico de Dominar Pessoa
          banditUnit.saves.will = -8;
          assassinUnit.activeEffects = [
            ...(assassinUnit.activeEffects ?? []),
            {
              id: "eff-invis-assassin",
              effectSpecId: "spell:invisibility",
              appliedRound: runData.combat.round,
              durationKind: "minutes",
              durationRounds: 120,
              remainingRounds: 120,
              conditions: [],
              label: "Invisibilidade",
              casterLevel: 12,
              dispellable: true,
              school: "Ilusão",
            },
          ];
          if (runData.vision) {
            runData.vision.enabled = true;
            runData.vision.mode = "individual";
            runData.vision.enforceConcealment = true;
          }
          await db
            .update(schema.gmEncounterRun)
            .set({ data: runData })
            .where(eq(schema.gmEncounterRun.id, activeRun.id));

          // Resolve fase de iniciativa interativa (cada jogador rola sua própria iniciativa!)
          for (const req of (await snap()).encounter!.combat.interactiveRolls?.pending ?? []) {
            await command(req.authorizedOwnerUserId ?? gm.id, {
              type: "combat_action",
              action: { type: "resolve-roll", actorId: req.actorId, rollRequestId: req.id },
            });
          }

          // 5) Contraste ACL/Fog entre Usuário A (sem Visão da Verdade) e Usuário B (com Visão da Verdade)
          const snapUserA = await snapFor(userA.id);
          const snapUserB = await snapFor(userB.id);
          const combatA = snapUserA.encounter!.combat;
          const combatB = snapUserB.encounter!.combat;

          // Usuário A: ZERO vazamento do Assassino Sombrio P2 em combatentes, iniciativa ou payload serializado!
          expect(combatA.combatants.some((c) => c.id === "u-assassin-p2")).toBe(false);
          expect(combatA.initiative.some((i) => i.id === "u-assassin-p2")).toBe(false);
          expect(JSON.stringify(snapUserA.encounter)).not.toContain("u-assassin-p2");
          expect(JSON.stringify(snapUserA.encounter)).not.toContain("Assassino Sombrio P2");
          const wizInA = combatA.combatants.find((c) => c.id === wizHeroId)!;
          expect(describeVisionBadges(resolveVisionProfile(wizInA))).not.toContain("Visão da Verdade 36 m");

          // Usuário B: Visão da Verdade 36 m ativa e detecta claramente o Assassino Sombrio P2!
          const clericInB = combatB.combatants.find((c) => c.id === clericHeroId)!;
          expect(describeVisionBadges(resolveVisionProfile(clericInB))).toContain("Visão da Verdade 36 m");
          expect(combatB.combatants.some((c) => c.id === "u-assassin-p2")).toBe(true);
          expect(combatB.combatants.some((c) => c.id === "u-bandit-p2")).toBe(true);

          const advanceToTurn = async (targetActorId: string) => {
            let cur = (await snap()).encounter!.combat;
            for (let i = 0; i < 12 && cur.initiative[cur.turnIndex]!.id !== targetActorId; i += 1) {
              await command(gm.id, {
                type: "gm_intervene",
                intervention: { kind: "skip_turn", reason: "QA P2" },
              });
              cur = (await snap()).encounter!.combat;
            }
            expect(cur.initiative[cur.turnIndex]!.id).toBe(targetActorId);
          };

          // 6) Validação de percepção pré-gasto (B): atacar/conjurar sobre assassino invisível falha SEM gastar slot!
          await advanceToTurn(wizHeroId);
          const liveWizPre = (await snap()).encounter!.combat.combatants.find((c) => c.id === wizHeroId)!;
          const bdEntryPre = liveWizPre.preparedEntries!.find((e) => e.spellId === "blindness-deafness")!;
          await expect(
            command(userA.id, {
              type: "combat_action",
              action: {
                type: "cast",
                actorId: wizHeroId,
                targetId: "u-assassin-p2",
                spellId: "blindness-deafness",
                preparedEntryId: bdEntryPre.entryId,
              },
            }),
          ).rejects.toThrow();
          expect(
            (await snap()).encounter!.combat.combatants
              .find((c) => c.id === wizHeroId)!
              .preparedEntries!.find((e) => e.entryId === bdEntryPre.entryId)!.spent,
          ).toBe(false);

          // Controle mental sobre PC real (A): jogador tentando gmAuthorizePcMentalControl é bloqueado 403!
          const domEntryPre = liveWizPre.preparedEntries!.find((e) => e.spellId === "dominate-person")!;
          await expect(
            command(userA.id, {
              type: "combat_action",
              action: {
                type: "cast",
                actorId: wizHeroId,
                targetId: clericHeroId,
                spellId: "dominate-person",
                preparedEntryId: domEntryPre.entryId,
                gmAuthorizePcMentalControl: true,
              },
            }),
          ).rejects.toThrow(/Mestre/i);
          expect(
            (await snap()).encounter!.combat.combatants
              .find((c) => c.id === wizHeroId)!
              .preparedEntries!.find((e) => e.entryId === domEntryPre.entryId)!.spent,
          ).toBe(false);

          // Mesmo com Fog de mapa DESLIGADO (C): invisibilidade mágica SRD continua ocultando u-assassin-p2 do Usuário A!
          await command(gm.id, { type: "vision_configure", enabled: false, mode: "off" });
          const snapAFogOff = await snapFor(userA.id);
          expect(JSON.stringify(snapAFogOff.encounter!.combat)).not.toContain("u-assassin-p2");
          await command(gm.id, { type: "vision_configure", enabled: true, mode: "individual", enforceConcealment: true });

          // Usuário A conjura Poeira Ofuscante em ponto (6,6) -> delineia o assassino invisível sem conhecer seu ID!
          const liveWiz = (await snap()).encounter!.combat.combatants.find((c) => c.id === wizHeroId)!;
          const glitterEntry = liveWiz.preparedEntries!.find((e) => e.spellId === "glitterdust")!;
          await command(userA.id, {
            type: "combat_action",
            action: {
              type: "cast",
              actorId: wizHeroId,
              spellId: "glitterdust",
              destination: { x: 6, y: 6 },
              preparedEntryId: glitterEntry.entryId,
            },
          });

          const snapUserAAfterGlitter = await snapFor(userA.id);
          const revealedAssassin = snapUserAAfterGlitter.encounter!.combat.combatants.find(
            (c) => c.id === "u-assassin-p2",
          );
          expect(revealedAssassin).toBeDefined();
          // Anti-metajogo preservado na projeção de inimigos (activeEffects internos ficam redigidos), mas GM persiste glitterdustOutlined!
          expect(revealedAssassin!.activeEffects).toEqual([]);
          const gmAssassinAfterGlitter = (await snap()).encounter!.combat.combatants.find(
            (c) => c.id === "u-assassin-p2",
          );
          expect(gmAssassinAfterGlitter!.activeEffects?.some((e) => e.glitterdustOutlined)).toBe(true);

          // Fail-closed em combate: Visão da Verdade rejeitada sem gastar slot
          const liveWizCombatTs = (await snap()).encounter!.combat.combatants
            .find((c) => c.id === wizHeroId)!
            .preparedEntries!.find((e) => e.spellId === "true-seeing")!;
          await expect(
            command(userA.id, {
              type: "combat_action",
              action: {
                type: "cast",
                actorId: wizHeroId,
                targetId: wizHeroId,
                spellId: "true-seeing",
                preparedEntryId: liveWizCombatTs.entryId,
              },
            }),
          ).rejects.toThrow();
          expect(
            (await snap()).encounter!.combat.combatants
              .find((c) => c.id === wizHeroId)!
              .preparedEntries!.find((e) => e.entryId === liveWizCombatTs.entryId)!.spent,
          ).toBe(false);

          // 7) Zonas persistidas (Fog Cloud + Silêncio) e Dominar Pessoa (1 rodada -> privacidade pendingSpellCast + anti-sequestro)
          await command(userA.id, { type: "combat_action", action: { type: "end-turn", actorId: wizHeroId } });
          await advanceToTurn(clericHeroId);
          const liveCleric = (await snap()).encounter!.combat.combatants.find((c) => c.id === clericHeroId)!;
          const silenceEntry = liveCleric.preparedEntries!.find((e) => e.spellId === "silence")!;
          await command(userB.id, {
            type: "combat_action",
            action: {
              type: "cast",
              actorId: clericHeroId,
              spellId: "silence",
              destination: { x: 11, y: 11 },
              preparedEntryId: silenceEntry.entryId,
            },
          });
          await command(userB.id, { type: "combat_action", action: { type: "end-turn", actorId: clericHeroId } });

          // Turno do Mago: conjura Fog Cloud em (13,1) (fora do raio do bandido em (8,5), preservando linha de visão para Dominar Pessoa)
          await advanceToTurn(wizHeroId);
          const fogEntry = (await snap()).encounter!.combat.combatants
            .find((c) => c.id === wizHeroId)!
            .preparedEntries!.find((e) => e.spellId === "fog-cloud")!;
          await command(userA.id, {
            type: "combat_action",
            action: {
              type: "cast",
              actorId: wizHeroId,
              spellId: "fog-cloud",
              destination: { x: 13, y: 1 },
              preparedEntryId: fogEntry.entryId,
            },
          });
          const afterZones = await snapFor(userA.id);
          expect(afterZones.encounter!.combat.zones?.some((z) => z.kind === "fog-cloud")).toBe(true);
          expect(afterZones.encounter!.combat.zones?.some((z) => z.kind === "silence")).toBe(true);

          // Próximo turno do Mago: inicia Dominar Pessoa (1 rodada) no Bandido NPC
          await command(userA.id, { type: "combat_action", action: { type: "end-turn", actorId: wizHeroId } });
          await advanceToTurn(wizHeroId);
          const domEntry = (await snap()).encounter!.combat.combatants
            .find((c) => c.id === wizHeroId)!
            .preparedEntries!.find((e) => e.spellId === "dominate-person")!;
          await command(userA.id, {
            type: "combat_action",
            action: {
              type: "cast",
              actorId: wizHeroId,
              targetId: "u-bandit-p2",
              spellId: "dominate-person",
              preparedEntryId: domEntry.entryId,
            },
          });

          // Privacidade de pendingSpellCast: GM vê, Usuário B NÃO vê a conjuração pendente do Usuário A!
          expect(
            (await snapFor(gm.id)).encounter!.combat.combatants.find((c) => c.id === wizHeroId)!.pendingSpellCast
              ?.spellId,
          ).toBe("dominate-person");
          expect(
            (await snapFor(userB.id)).encounter!.combat.combatants.find((c) => c.id === wizHeroId)!.pendingSpellCast,
          ).toBeUndefined();

          // Anti-permissão cruzada: Usuário A NÃO pode comandar o PC real do Usuário B
          await expect(
            command(userA.id, {
              type: "combat_action",
              action: { type: "end-turn", actorId: clericHeroId },
            }),
          ).rejects.toThrow();

          // Avança até o próximo turno do Mago -> Dominar Pessoa completa (duração em dias!)
          await command(userA.id, { type: "combat_action", action: { type: "end-turn", actorId: wizHeroId } });
          await advanceToTurn(wizHeroId);
          const afterDomComplete = await snap();
          const dominatedBandit = afterDomComplete.encounter!.combat.combatants.find((c) => c.id === "u-bandit-p2")!;
          const domEff = dominatedBandit.activeEffects?.find((e) => e.effectSpecId === "spell:dominate-person");
          expect(domEff).toBeDefined();
          expect(domEff?.durationKind).toBe("days");
          expect(dominatedBandit.ownerId).toBeUndefined();

          // 8) Encerra combate, semeia efeitos P2 de durações distintas nos vitais do Mago e valida Descanso Longo!
          await command(gm.id, {
            type: "finish_encounter",
            outcome: "party_won",
            returnToScene: true,
          });
          const postCombatSnap = await snap();
          const wizPostVitals = postCombatSnap.members.find((m) => m.heroId === wizHeroId)!.vitals!;
          await db
            .update(schema.gmHero)
            .set({
              vitals: {
                ...wizPostVitals,
                conditions: ["blinded"],
                activeEffects: [
                  {
                    id: "perm-blind",
                    effectSpecId: "spell:blindness-deafness",
                    appliedRound: 1,
                    durationKind: "permanent",
                    conditions: ["blinded"],
                    label: "Cegueira/Surdez (Cego)",
                    dispellable: true,
                  },
                  {
                    id: "days-dom",
                    effectSpecId: "spell:dominate-person",
                    appliedRound: 1,
                    durationKind: "days",
                    durationRounds: 144000,
                    remainingRounds: 144000,
                    conditions: [],
                    label: "Dominar Pessoa",
                    dispellable: true,
                  },
                  {
                    id: "min-invis",
                    effectSpecId: "spell:invisibility",
                    appliedRound: 1,
                    durationKind: "minutes",
                    durationRounds: 120,
                    remainingRounds: 120,
                    conditions: [],
                    label: "Invisibilidade",
                    dispellable: true,
                  },
                ],
                updatedAt: new Date().toISOString(),
              },
            })
            .where(eq(schema.gmHero.id, wizHeroId));

          await command(gm.id, { type: "rest_party", fullHeal: true, clearConditions: false });
          const afterRest = await snap();
          const wizPostRest = afterRest.members.find((m) => m.heroId === wizHeroId)!.vitals!;
          // Cegueira permanente SOBREVIVE ao descanso longo!
          expect(wizPostRest.activeEffects?.some((e) => e.id === "perm-blind")).toBe(true);
          expect(wizPostRest.conditions).toContain("blinded");
          // Dominar Pessoa (10 dias) SOBREVIVE com 8h (4800 rodadas) descontadas!
          const domAfterRest = wizPostRest.activeEffects?.find((e) => e.id === "days-dom");
          expect(domAfterRest).toBeDefined();
          expect(domAfterRest!.remainingRounds).toBe(144000 - 4800);
          // Invisibilidade (12 min < 8h) EXPIRA!
          expect(wizPostRest.activeEffects?.some((e) => e.id === "min-invis")).toBe(false);

          // 9) Arena Online PvP isolada: Invisibilidade sem vazamento no payload PvP + isolamento da tabela `character`
          await db.insert(schema.lobby).values({
            id: lobbyId,
            code: `P2${randomUUID().slice(0, 6).toUpperCase()}`,
            hostId: userA.id,
            status: "running",
          });
          const sbxWizId = `sbx_p2_a_${randomUUID()}`;
          const sbxClericId = `sbx_p2_b_${randomUUID()}`;
          const sbxWizBuild: CharacterBuild = { ...wizBuild, id: sbxWizId };
          const sbxClericBuild: CharacterBuild = { ...clericBuild, id: sbxClericId };
          const pvpA = combatantFromBuild(sbxWizBuild, { x: 2, y: 2 });
          pvpA.ownerId = userA.id;
          const pvpB = combatantFromBuild(sbxClericBuild, { x: 6, y: 2 });
          pvpB.team = "monsters";
          pvpB.ownerId = userB.id;
          pvpB.activeEffects = [
            {
              id: "pvp-invis",
              effectSpecId: "spell:invisibility",
              appliedRound: 1,
              durationKind: "minutes",
              durationRounds: 120,
              remainingRounds: 120,
              conditions: [],
              label: "Invisibilidade",
              dispellable: true,
            },
          ];

          const pvpCombat = startCombat({
            seed: 912,
            party: [pvpA],
            monsters: [pvpB],
            map: { width: 12, height: 10, walls: [] },
          });
          pvpCombat.turnIndex = pvpCombat.initiative.findIndex((i) => i.id === pvpA.id);

          await createArena(
            {
              id: arenaId,
              mode: "pvp",
              progressionPolicy: "sandbox",
              lobbyId,
              stage: 1,
              seed: 912,
              title: "QA P2 PvP Invisibilidade",
              builds: [sbxWizBuild, sbxClericBuild],
              participants: [
                {
                  userId: userA.id,
                  characterId: null,
                  instanceId: sbxWizId,
                  sourceKind: "account-character",
                  sourceCharacterId: wizCharId,
                  sourceCampaignId: null,
                  sourceGmHeroId: null,
                  sourceRevision: null,
                  buildSnapshot: sbxWizBuild,
                },
                {
                  userId: userB.id,
                  characterId: null,
                  instanceId: sbxClericId,
                  sourceKind: "account-character",
                  sourceCharacterId: clericCharId,
                  sourceCampaignId: null,
                  sourceGmHeroId: null,
                  sourceRevision: null,
                  buildSnapshot: sbxClericBuild,
                },
              ],
              combat: pvpCombat,
            },
            db,
          );

          const loadedPvp = (await loadArena(arenaId))!;
          const payloadForA = arenaPayload(loadedPvp, userA.id);
          // Zero vazamento do oponente invisível no payload PvP INTEIRO do Usuário A (combat + builds + damageHistory) + actionLog vazio!
          expect(payloadForA.combat.actionLog).toEqual([]);
          expect(payloadForA.builds.some((b) => b.id === pvpB.id)).toBe(false);
          expect(JSON.stringify(payloadForA)).not.toContain(pvpB.id);
          expect(JSON.stringify(payloadForA)).not.toContain(pvpB.name);

          // Turno de ator oculto em PvP (B): deve sinalizar espera (`currentActorHidden: true`, `turnIndex: -1`) sem atribuir a pvpA e sem vazar builds!
          const hiddenTurnPvp = structuredClone(loadedPvp);
          hiddenTurnPvp.combat.turnIndex = hiddenTurnPvp.combat.initiative.findIndex((i) => i.id === pvpB.id);
          const hiddenTurnPayload = arenaPayload(hiddenTurnPvp, userA.id);
          expect(hiddenTurnPayload.currentActorHidden).toBe(true);
          expect(hiddenTurnPayload.combat.turnIndex).toBe(-1);
          expect(JSON.stringify(hiddenTurnPayload)).not.toContain(pvpB.id);
          expect(JSON.stringify(hiddenTurnPayload)).not.toContain(pvpB.name);

          // Conjurar Fog Cloud na Arena PvP salva com concorrência otimista sem tocar `character`
          const pvpFog = loadedPvp.combat.combatants
            .find((c) => c.id === pvpA.id)!
            .preparedEntries!.find((e) => e.spellId === "fog-cloud")!;
          const afterPvpFog = applyAction(loadedPvp.combat, {
            type: "cast",
            actorId: pvpA.id,
            spellId: "fog-cloud",
            destination: { x: 5, y: 2 },
            preparedEntryId: pvpFog.entryId,
          });
          expect((await saveArena({ ...loadedPvp, combat: afterPvpFog })).ok).toBe(true);
          expect((await saveArena({ ...loadedPvp, combat: afterPvpFog })).ok).toBe(false);

          // 10) Persistência PG de TRs interativos P2: Hold Monster em PvP -> zero RNG antes do clique -> reload DB -> clique idempotente + timeout repetido!
          const pvpIrBase = (await loadArena(arenaId))!;
          pvpIrBase.combat.combatants.find((c) => c.id === pvpB.id)!.activeEffects = [];
          pvpIrBase.combat.zones = [];
          pvpIrBase.combat.turnIndex = pvpIrBase.combat.initiative.findIndex((i) => i.id === pvpA.id);
          const pvpAActor = pvpIrBase.combat.combatants.find((c) => c.id === pvpA.id)!;
          pvpAActor.usedStandard = false;
          pvpAActor.usedMove = false;
          pvpAActor.usedFullRound = false;
          pvpIrBase.combat.interactiveRolls = createInteractiveRollsState(
            { enabled: true, defaultTimeoutMs: 10_000, nowMs: 100_000 },
            "combat",
          );
          const holdPrepPvp = pvpAActor.preparedEntries!.find((e) => e.spellId === "hold-monster")!;
          const rngBeforeHoldIr = pvpIrBase.combat.rngState;
          const afterHoldQueue = applyAction(
            pvpIrBase.combat,
            {
              type: "cast",
              actorId: pvpA.id,
              targetId: pvpB.id,
              spellId: "hold-monster",
              preparedEntryId: holdPrepPvp.entryId,
            },
            { nowMs: 100_000 },
          );
          expect(afterHoldQueue.rngState).toBe(rngBeforeHoldIr);
          expect(afterHoldQueue.interactiveRolls!.pending).toHaveLength(1);
          expect(afterHoldQueue.interactiveRolls!.pending[0]!.continuation.kind).toBe("p2-hold-monster-save");
          expect(afterHoldQueue.interactiveRolls!.pending[0]!.result).toBeUndefined();
          expect((await saveArena({ ...pvpIrBase, combat: afterHoldQueue })).ok).toBe(true);

          // Recarrega do Postgres (simula reload completo de aba) e valida continuação serializada + projeção
          const reloadedIr = (await loadArena(arenaId))!;
          const persistedReq = reloadedIr.combat.interactiveRolls!.pending[0]!;
          expect(persistedReq.continuation.kind).toBe("p2-hold-monster-save");
          expect(persistedReq.result).toBeUndefined();
          const viewB = arenaPayload(reloadedIr, userB.id);
          expect(viewB.combat.interactiveRolls!.pending).toHaveLength(1);
          expect(viewB.combat.interactiveRolls!.pending[0]!.continuation).toEqual({
            kind: "p2-hold-monster-save",
          });

          // Força CD alta para testar paralisia -> TR repetido por timeout 10s com 1 tick único
          if (persistedReq.continuation.kind === "p2-hold-monster-save") {
            persistedReq.continuation.dc = 45;
            persistedReq.dc = 45;
          }
          const afterBClick = applyAction(
            reloadedIr.combat,
            { type: "resolve-roll", actorId: pvpB.id, rollRequestId: persistedReq.id },
            { nowMs: 101_000, rollResolutionSource: "manual", rollResolvedByUserId: userB.id },
          );
          expect(afterBClick.interactiveRolls!.pending).toHaveLength(0);
          expect(afterBClick.combatants.find((c) => c.id === pvpB.id)!.conditions).toContain("paralyzed");
          // Clique duplicado idempotente
          const rngAfterBClick = afterBClick.rngState;
          const afterDupB = applyAction(
            afterBClick,
            { type: "resolve-roll", actorId: pvpB.id, rollRequestId: persistedReq.id },
            { nowMs: 101_500, rollResolutionSource: "manual", rollResolvedByUserId: userB.id },
          );
          expect(afterDupB.rngState).toBe(rngAfterBClick);
          // Encerra turno de A -> turno de B pausa no TR repetido; salva, recarrega do PG e resolve por timeout 10s
          const onBParalyzed = applyAction(
            afterDupB,
            { type: "end-turn", actorId: pvpA.id },
            { nowMs: 102_000 },
          );
          expect(onBParalyzed.interactiveRolls!.pending).toHaveLength(1);
          expect(onBParalyzed.interactiveRolls!.pending[0]!.continuation.kind).toBe("p2-hold-repeated-save");
          expect((await saveArena({ ...reloadedIr, combat: onBParalyzed })).ok).toBe(true);
          const reloadedRepeatDb = (await loadArena(arenaId))!;
          const expiredRepeat = listExpiredRollActions(reloadedRepeatDb.combat, 113_000);
          expect(expiredRepeat).toHaveLength(1);
          const afterTimeoutDb = applyAction(reloadedRepeatDb.combat, expiredRepeat[0]!, {
            nowMs: 113_000,
            rollResolutionSource: "timeout",
          });
          expect(afterTimeoutDb.interactiveRolls!.pending).toHaveLength(0);
          expect((await saveArena({ ...reloadedRepeatDb, combat: afterTimeoutDb })).ok).toBe(true);

          // Isolamento garantido: ficha global na tabela `character` permanece 100% intacta!
          const globalWizAfter = JSON.stringify(
            await db.select().from(schema.character).where(eq(schema.character.id, wizCharId)),
          );
          expect(globalWizAfter).toBe(globalWizBefore);
        } finally {
          if (campaignId) {
            await db.delete(schema.gmCampaign).where(eq(schema.gmCampaign.id, campaignId)).catch(() => {});
          }
          await db.delete(schema.arena).where(eq(schema.arena.id, arenaId)).catch(() => {});
          await db.delete(schema.lobby).where(eq(schema.lobby.id, lobbyId)).catch(() => {});
          await db.delete(schema.character).where(eq(schema.character.id, wizCharId)).catch(() => {});
          await db.delete(schema.character).where(eq(schema.character.id, clericCharId)).catch(() => {});
          await db.delete(schema.user).where(eq(schema.user.id, gm.id)).catch(() => {});
          await db.delete(schema.user).where(eq(schema.user.id, userA.id)).catch(() => {});
          await db.delete(schema.user).where(eq(schema.user.id, userB.id)).catch(() => {});
        }
      },
      60000,
    );
  },
);
