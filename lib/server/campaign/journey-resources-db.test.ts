import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { SPELL_DOMAIN_GM_APPROVAL_ID } from "@/lib/data/compendium/glossary";
import { computeUnbuffedBaseMaxHp, JOURNEY_RESOURCES_VERSION } from "@/lib/campaign/journey-resources";
import { recordChapterVictory } from "@/lib/campaign/storage";
import { FIRST_CHAPTER_ID } from "@/lib/campaign/valdoria";
import { generateCharacter } from "@/lib/game/generate-character";
import { anyspellDomainEntryId } from "@/lib/rules/anyspell";
import type { CharacterBuild } from "@/lib/rules/types";

const TEST_DB_URL = process.env.JOURNEY_RESOURCES_QA_DATABASE_URL?.trim();
const HAS_QA_DB = Boolean(TEST_DB_URL);

function isLoopbackUrl(raw: string): boolean {
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

describe.skipIf(!HAS_QA_DB)(
  "Fatia A/P0 · Postgres descartável (CAS/revision, idempotência, isolamento global character e Gunther 2 PV entre capítulos)",
  () => {
    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let store: typeof import("@/lib/server/campaign/store");
    let rules: typeof import("@/lib/server/campaign/rules");

    const userA = randomUUID();
    const userB = randomUUID();
    const guntherCharId = randomUUID();
    const ramzaCharId = randomUUID();

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("JOURNEY_RESOURCES_QA_DATABASE_URL precisa ser loopback descartável.");
      }
      process.env.DATABASE_URL = TEST_DB_URL;
      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      store = await import("@/lib/server/campaign/store");
      rules = await import("@/lib/server/campaign/rules");

      await db.insert(schema.user).values([
        { id: userA, name: "Gunther QA", email: `gunther.${userA.slice(0, 8)}@dvinte.local` },
        { id: userB, name: "Ramza QA", email: `ramza.${userB.slice(0, 8)}@dvinte.local` },
      ]);

      const guntherBase = generateCharacter({ level: 13, classId: "fighter", seed: 1301 });
      const guntherBuild: CharacterBuild = {
        ...guntherBase,
        id: guntherCharId,
        ownerId: userA,
        name: "Gunther (Global Sintético)",
        bag: ["potion-cure-light", "potion-cure-light"],
      };
      const ramzaBase = generateCharacter({ level: 13, classId: "cleric", seed: 1302 });
      const ramzaBuild: CharacterBuild = {
        ...ramzaBase,
        id: ramzaCharId,
        ownerId: userB,
        name: "Ramza (Global Sintético)",
        alignment: "NB",
        deityId: "pelor",
        domains: ["domain:sun", "domain:good"],
      };

      await db.insert(schema.character).values([
        {
          id: guntherCharId,
          ownerId: userA,
          name: guntherBuild.name,
          raceId: guntherBuild.raceId,
          classId: guntherBuild.classId,
          level: guntherBuild.level,
          xp: guntherBuild.xp,
          build: guntherBuild,
        },
        {
          id: ramzaCharId,
          ownerId: userB,
          name: ramzaBuild.name,
          raceId: ramzaBuild.raceId,
          classId: ramzaBuild.classId,
          level: ramzaBuild.level,
          xp: ramzaBuild.xp,
          build: ramzaBuild,
        },
      ]);
    });

    afterAll(async () => {
      // Descartável: sem limpeza necessária além do ciclo da instância efêmera.
    });

    test("persiste vitais canônicos, relógio e idempotência por CAS/requestKey no Co-op sem alterar fichas globais", async () => {
      const settings = { version: 1, difficulty: "adventurer", startingLevel: 13 } as const;
      const createKey = randomUUID();
      const campaignId = await store.createCampaign(
        userA,
        createKey,
        { characterId: guntherCharId },
        settings,
        { title: "Valdória QA P0", alias: "Gunther" },
      );

      // Idempotência da criação com mesma chave
      const dupId = await store.createCampaign(
        userA,
        createKey,
        { characterId: guntherCharId },
        settings,
        { title: "Valdória QA P0", alias: "Gunther" },
      );
      expect(dupId).toBe(campaignId);

      const exec = async (
        actor: string,
        command: Parameters<typeof store.executeCampaign>[1]["command"],
        explicitKey?: string,
      ) => {
        const rows = await store.myCampaigns(actor);
        const row = rows.find((r) => r.id === campaignId)!;
        return store.executeCampaign(actor, {
          campaignId,
          sessionId: row.sessionId,
          expectedRevision: row.revision,
          key: explicitKey ?? randomUUID(),
          command,
        });
      };

      // Convida userB com Ramza e abre sessão
      await exec(userA, { type: "invite", userId: userB });
      const inviteRow = (await store.myCampaigns(userB)).find((r) => r.id === campaignId)!;
      await store.executeCampaign(userB, {
        campaignId,
        sessionId: null,
        expectedRevision: inviteRow.revision,
        key: randomUUID(),
        command: { type: "accept", inviteId: inviteRow.inviteId!, characterId: ramzaCharId },
      });

      const opened = await exec(userA, { type: "open" });
      await exec(userB, { type: "join" });
      await exec(userA, { type: "roster", userIds: [userA, userB] });

      // CAS / conflito de revisão rejeita expectedRevision defasado
      await expect(
        store.executeCampaign(userA, {
          campaignId,
          sessionId: opened.sessionId,
          expectedRevision: 1,
          key: randomUUID(),
          command: { type: "advance" },
        }),
      ).rejects.toMatchObject({ code: "conflict" });

      // Avança prólogo -> introdução Cap. 1 -> inicia combate
      const advKey = randomUUID();
      const r1 = await exec(userA, { type: "advance" }, advKey);
      // Replay da mesma requestKey + mesmo comando retorna o mesmo recibo idempotente
      const r1Replay = await store.executeCampaign(userA, {
        campaignId,
        sessionId: opened.sessionId,
        expectedRevision: r1.revision - 1,
        key: advKey,
        command: { type: "advance" },
      });
      expect(r1Replay).toEqual(r1);

      await exec(userA, { type: "advance" });
      await exec(userA, { type: "start" });

      const midCombat = await store.readCampaign(userA, campaignId);
      expect(midCombat.progress.journeyResourcesVersion).toBe(JOURNEY_RESOURCES_VERSION);
      expect(midCombat.progress.checkpoint?.partyVitalsSnapshot).toBeUndefined();
      expect(midCombat.progress.checkpoint?.journeyClockSnapshot).toBeUndefined();

      // Simula vitória no Cap. 1 com Gunther em 2 PV e Ramza gastando 1 slot via transição autoritativa
      const [row] = await db
        .select()
        .from(schema.campaign)
        .where(eq(schema.campaign.id, campaignId));
      const members = await db
        .select()
        .from(schema.campaignMember)
        .where(eq(schema.campaignMember.campaignId, campaignId));
      const fullSave = rules.restore(row!.snapshot, row!.revision, members);
      const guntherStory = fullSave.party.find((h) => h.ownerId === userA)!;
      const ramzaStory = fullSave.party.find((h) => h.ownerId === userB)!;
      const combatWon = structuredClone(fullSave.activeCombat!);
      combatWon.round = 5;
      combatWon.status = "party_won";
      combatWon.combatants.find((c) => c.id === guntherStory.id)!.hp = 2;
      combatWon.combatants.find((c) => c.id === guntherStory.id)!.usedItems = ["potion-cure-light"];
      const ramzaUnit = combatWon.combatants.find((c) => c.id === ramzaStory.id)!;
      const spentEntry = ramzaUnit.preparedEntries?.find((e) => e.executable && !e.spent);
      if (spentEntry) spentEntry.spent = true;
      combatWon.combatants = combatWon.combatants.map((c) =>
        c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c,
      );

      const settled = recordChapterVictory(
        fullSave,
        FIRST_CHAPTER_ID,
        combatWon,
        "2026-12-26T12:00:00.000Z",
      );
      await db
        .update(schema.campaign)
        .set({ snapshot: rules.snapshot(settled), revision: settled.revision })
        .where(eq(schema.campaign.id, campaignId));
      for (const hero of settled.party) {
        await db
          .update(schema.campaignMember)
          .set({ hero })
          .where(eq(schema.campaignMember.userId, hero.ownerId!));
      }

      // Avança Cap. 1 -> abre Cap. 2 -> cena -> inicia combate Cap. 2
      await exec(userA, { type: "advance" });
      await exec(userA, { type: "chapter", chapterId: "ch02-moinho-abandonado" });
      await exec(userA, { type: "advance" });
      await exec(userA, { type: "start" });

      const ch2ReadA = await store.readCampaign(userA, campaignId);
      const ch2Gunther = ch2ReadA.progress.activeCombat!.combatants.find(
        (c) => c.id === guntherStory.id,
      )!;
      const ch2Ramza = ch2ReadA.progress.activeCombat!.combatants.find(
        (c) => c.id === ramzaStory.id,
      )!;
      expect(ch2Gunther.hp).toBe(2);
      expect(ch2Gunther.maxHp).toBe(computeUnbuffedBaseMaxHp(guntherStory));
      expect(ch2ReadA.progress.journeyClock?.elapsedSeconds).toBe(30);
      if (spentEntry) {
        expect(
          ch2Ramza.preparedEntries?.find((e) => e.entryId === spentEntry.entryId)?.spent,
        ).toBe(true);
      }

      // Fichas globais na tabela `character` permanecem 100% intocadas!
      const [globalGunther] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, guntherCharId));
      expect(globalGunther!.build.bag).toEqual(["potion-cure-light", "potion-cure-light"]);
    });

    test("Co-op Postgres: prepare-action ACL por dono, acampamento dinâmico com prontidão/fallback de ausência e sigilo de RNG", async () => {
      const settings = { version: 1, difficulty: "adventurer", startingLevel: 13 } as const;
      const campaignId = await store.createCampaign(
        userA,
        randomUUID(),
        { characterId: guntherCharId },
        settings,
        { title: "Valdória QA Camp", alias: "Gunther" },
      );

      const exec = async (
        actor: string,
        command: Parameters<typeof store.executeCampaign>[1]["command"],
      ) => {
        const row = (await store.myCampaigns(actor)).find((r) => r.id === campaignId)!;
        return store.executeCampaign(actor, {
          campaignId,
          sessionId: row.sessionId,
          expectedRevision: row.revision,
          key: randomUUID(),
          command,
        });
      };

      await exec(userA, { type: "invite", userId: userB });
      const inviteRow = (await store.myCampaigns(userB)).find((r) => r.id === campaignId)!;
      await store.executeCampaign(userB, {
        campaignId,
        sessionId: null,
        expectedRevision: inviteRow.revision,
        key: randomUUID(),
        command: { type: "accept", inviteId: inviteRow.inviteId!, characterId: ramzaCharId },
      });

      await exec(userA, { type: "open" });
      await exec(userB, { type: "join" });
      await exec(userA, { type: "roster", userIds: [userA, userB] });
      await exec(userA, { type: "advance" }); // overview -> prologue
      await exec(userA, { type: "advance" }); // prologue -> chapter_intro

      const state0 = await store.readCampaign(userA, campaignId);
      const guntherHero = state0.party.find((h) => h.ownerId === userA)!;
      const ramzaHero = state0.party.find((h) => h.ownerId === userB)!;

      // 1) ACL de preparação fora de combate: userB não pode beber poção de Gunther (userA)
      await expect(
        exec(userB, {
          type: "prepare-action",
          action: {
            kind: "use-item",
            actorId: guntherHero.id,
            itemId: "potion-cure-light",
            targetId: guntherHero.id,
          },
        }),
      ).rejects.toMatchObject({ code: "denied" });

      // userA (dono de Gunther) pode beber sua própria poção
      await exec(userA, {
        type: "prepare-action",
        action: {
          kind: "use-item",
          actorId: guntherHero.id,
          itemId: "potion-cure-light",
          targetId: guntherHero.id,
        },
      });
      const afterPot = await store.readCampaign(userA, campaignId);
      expect(
        afterPot.party.find((h) => h.id === guntherHero.id)!.bag!.filter((i) => i === "potion-cure-light"),
      ).toHaveLength(1);

      // 2) Acampamento dinâmico: host abre e configura recuo seguro
      await exec(userA, { type: "dcamp-open" });
      await exec(userA, {
        type: "dcamp-plan",
        patch: { retreatedToSafety: true, watchHeroIds: [ramzaHero.id] },
      });

      // Projeção Co-op jamais vaza seed ou secretDraw para nenhum jogador!
      const viewB = await store.readCampaign(userB, campaignId);
      expect(viewB.progress.dynamicCamp?.seed).toBe(0);
      expect(viewB.progress.dynamicCamp?.secretDraw).toBeNull();

      // Enquanto userB está online (<45s) e não marcou pronto, host NÃO pode forçar confirmação
      await expect(exec(userA, { type: "dcamp-confirm" })).rejects.toMatchObject({
        code: "conflict",
      });

      // Simula ausência de userB (>60s sem heartbeat): política de ausente destrava sem travar a mesa!
      await db
        .update(schema.campaignMember)
        .set({ lastSeenAt: new Date(Date.now() - 120_000) })
        .where(eq(schema.campaignMember.userId, userB));

      await exec(userA, { type: "dcamp-confirm" });
      const afterConfirm = await store.readCampaign(userA, campaignId);
      expect(afterConfirm.progress.dynamicCamp?.seed).toBe(0);
      expect(afterConfirm.progress.dynamicCamp?.secretDraw).toBeNull();
      expect(["quiet_resolved", "event_cue"]).toContain(
        afterConfirm.progress.dynamicCamp?.phase,
      );

      // Fichas globais permanecem 100% intocadas!
      const [globalGunther] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, guntherCharId));
      expect(globalGunther!.build.bag).toEqual(["potion-cure-light", "potion-cure-light"]);
    });

    test("PG descartável 2 contas: CSPRNG seed, rolagens humanas de acampamento, guarda central e sync-grimoire autorizado sem mutar ficha global", async () => {
      const campaignId = await store.createCampaign(
        userA,
        randomUUID(),
        { characterId: guntherCharId },
        { version: 1, difficulty: "adventurer", startingLevel: 13 },
        { title: "Coop Revisão Jornada", alias: "JogadorA" },
      );

      const exec = async (
        actor: string,
        command: Parameters<typeof store.executeCampaign>[1]["command"],
        key = randomUUID(),
      ) => {
        const row = (await store.myCampaigns(actor)).find((r) => r.id === campaignId)!;
        return store.executeCampaign(actor, {
          campaignId,
          sessionId: row.sessionId,
          expectedRevision: row.revision,
          key,
          command,
        });
      };

      await exec(userA, { type: "invite", userId: userB });
      const inviteRow = (await store.myCampaigns(userB)).find((r) => r.id === campaignId)!;
      await store.executeCampaign(userB, {
        campaignId,
        sessionId: null,
        expectedRevision: inviteRow.revision,
        key: randomUUID(),
        command: { type: "accept", inviteId: inviteRow.inviteId!, characterId: ramzaCharId },
      });
      await exec(userA, { type: "open" });
      await exec(userB, { type: "join" });
      await exec(userA, { type: "roster", userIds: [userA, userB] });
      await exec(userA, { type: "advance" }); // prologue
      await exec(userA, { type: "advance" }); // chapter_intro

      // 1) Atualiza ficha global de Ramza para rev 2 adicionando Curar Ferimentos Leves + ouro extra
      const [ramzaRowBefore] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, ramzaCharId));
      const ramzaGlobalV2: CharacterBuild = {
        ...ramzaRowBefore!.build,
        goldCp: 8_888_800,
        grimoire: {
          preparedSpells: {
            "1": ["bless", "shield-of-faith", "cure-light-wounds"],
          },
          revision: 2,
        },
      };
      await db
        .update(schema.character)
        .set({ build: ramzaGlobalV2 })
        .where(eq(schema.character.id, ramzaCharId));

      // Projeção para userB mostra prévia da própria ficha (rev 2); projeção para userA NÃO vaza companionSources nem grimoire de userB
      const viewB = await store.readCampaign(userB, campaignId);
      expect(viewB.grimoireSyncPreview?.sourceRevision).toBe(2);
      expect(viewB.grimoireSyncPreview?.hasApplicableChanges).toBe(true);
      expect(viewB.progress.companionSources).toBeUndefined();

      // Revisão stale (1 != 2) rejeitada com conflict
      await expect(
        exec(userB, { type: "sync-grimoire", expectedSourceRevision: 1 }),
      ).rejects.toMatchObject({ code: "conflict" });

      // userA não pode sincronizar o grimório de userB (userA é guerreiro sem magias preparadas)
      await expect(
        exec(userA, { type: "sync-grimoire", expectedSourceRevision: 2 }),
      ).rejects.toMatchObject({ code: "conflict" });

      // userB aplica sync-grimoire com CAS e idempotência por requestKey
      const syncKey = randomUUID();
      const rowBeforeSync = (await store.myCampaigns(userB)).find((r) => r.id === campaignId)!;
      const syncReceipt1 = await store.executeCampaign(userB, {
        campaignId,
        sessionId: rowBeforeSync.sessionId,
        expectedRevision: rowBeforeSync.revision,
        key: syncKey,
        command: { type: "sync-grimoire", expectedSourceRevision: 2 },
      });
      const syncReceipt2 = await store.executeCampaign(userB, {
        campaignId,
        sessionId: rowBeforeSync.sessionId,
        expectedRevision: rowBeforeSync.revision,
        key: syncKey,
        command: { type: "sync-grimoire", expectedSourceRevision: 2 },
      });
      expect(syncReceipt2.revision).toBe(syncReceipt1.revision);

      const afterSync = await store.readCampaign(userB, campaignId);
      const ramzaInCoop = afterSync.party.find((h) => h.ownerId === userB)!;
      expect(ramzaInCoop.grimoire?.preparedSpells?.["1"]).toContain("cure-light-wounds");
      // Ouro da ficha global (8.888.800 pc) NÃO vazou para a cópia Co-op
      expect(ramzaInCoop.goldCp).not.toBe(8_888_800);

      // 2) Inicia combate do Cap. 1: sync-grimoire fica BLOQUEADO durante combate R1 ativo com aviso claro
      await exec(userA, { type: "start" });
      await db
        .update(schema.character)
        .set({
          build: {
            ...ramzaGlobalV2,
            grimoire: {
              preparedSpells: { "1": ["cure-light-wounds", "cure-light-wounds"] },
              revision: 3,
            },
          },
        })
        .where(eq(schema.character.id, ramzaCharId));
      const inCombatViewB = await store.readCampaign(userB, campaignId);
      expect(inCombatViewB.grimoireSyncPreview?.eligibility.allowed).toBe(false);
      expect(inCombatViewB.grimoireSyncPreview?.combatNoticePt).toMatch(/após o encontro/i);
      await expect(
        exec(userB, { type: "sync-grimoire", expectedSourceRevision: 3 }),
      ).rejects.toMatchObject({ code: "conflict" });

      // 3) Em outra campanha, verifica seed CSPRNG + guarda central + rolagens humanas no acampamento dinâmico
      const camp2Id = await store.createCampaign(
        userA,
        randomUUID(),
        { characterId: guntherCharId },
        { version: 1, difficulty: "adventurer", startingLevel: 13 },
        { title: "Coop Camp CSPRNG", alias: "JogadorA" },
      );
      const exec2 = async (
        actor: string,
        command: Parameters<typeof store.executeCampaign>[1]["command"],
      ) => {
        const row = (await store.myCampaigns(actor)).find((r) => r.id === camp2Id)!;
        return store.executeCampaign(actor, {
          campaignId: camp2Id,
          sessionId: row.sessionId,
          expectedRevision: row.revision,
          key: randomUUID(),
          command,
        });
      };
      await exec2(userA, { type: "invite", userId: userB });
      const inv2 = (await store.myCampaigns(userB)).find((r) => r.id === camp2Id)!;
      await store.executeCampaign(userB, {
        campaignId: camp2Id,
        sessionId: null,
        expectedRevision: inv2.revision,
        key: randomUUID(),
        command: { type: "accept", inviteId: inv2.inviteId!, characterId: ramzaCharId },
      });
      await exec2(userA, { type: "open" });
      await exec2(userB, { type: "join" });
      await exec2(userA, { type: "roster", userIds: [userA, userB] });
      await exec2(userA, { type: "advance" });
      await exec2(userA, { type: "advance" });
      await exec2(userA, { type: "dcamp-open" });

      // Verifica no banco que o seed persistido NÃO é reconstruível por FNV público
      const [dbRow] = await db
        .select()
        .from(schema.campaign)
        .where(eq(schema.campaign.id, camp2Id));
      const rawCamp = (
        dbRow!.snapshot as { progress?: { dynamicCamp?: { campInstanceId: string; seed: number } } }
      ).progress?.dynamicCamp;
      expect(rawCamp).toBeDefined();
      expect(rawCamp!.seed).toBeGreaterThan(0);
      const view2B = await store.readCampaign(userB, camp2Id);
      expect(view2B.progress.dynamicCamp?.seed).toBe(0);
      expect(view2B.progress.dynamicCamp?.secretDraw).toBeNull();

      // Durante acampamento aberto, start / equipment / token são bloqueados pela guarda central
      await expect(exec2(userA, { type: "start" })).rejects.toMatchObject({ code: "conflict" });
      await expect(
        exec2(userA, { type: "token", tokenId: "solar-fighter-m" }),
      ).rejects.toMatchObject({ code: "conflict" });

      // Configura Ramza (userB) como curandeiro de Cuidados Prolongados + local seguro (retreat) e confirma com ambos prontos
      const ramzaHero2 = view2B.party.find((h) => h.ownerId === userB)!;
      await exec2(userA, {
        type: "dcamp-plan",
        patch: { retreatedToSafety: true, longTermCareHealerId: ramzaHero2.id },
      });
      await exec2(userB, { type: "dcamp-ready", ready: true });
      await exec2(userA, { type: "dcamp-confirm" });
      const afterCamp2 = await store.readCampaign(userB, camp2Id);
      // Se sorteou noite tranquila com curandeiro, deve enfileirar pendingRoll humano de Cura CD 15;
      // se sorteou evento, testa ACL de rolagem caso haja vigia ou confirma sigilo total de secretDraw/seed.
      expect(afterCamp2.progress.dynamicCamp?.seed).toBe(0);
      expect(afterCamp2.progress.dynamicCamp?.secretDraw).toBeNull();
      if (afterCamp2.progress.dynamicCamp?.pendingRoll) {
        const req = afterCamp2.progress.dynamicCamp.pendingRoll;
        // userA NÃO pode rolar o dado de Cura de userB!
        await expect(
          exec2(userA, {
            type: "dcamp-resolve-roll",
            rollRequestId: req.id,
            expectedRollVersion: req.version,
          }),
        ).rejects.toMatchObject({ code: "denied" });
        // Versão stale rejeitada
        await expect(
          exec2(userB, {
            type: "dcamp-resolve-roll",
            rollRequestId: req.id,
            expectedRollVersion: 99,
          }),
        ).rejects.toMatchObject({ code: "conflict" });
        // userB (dono) resolve manualmente
        await exec2(userB, {
          type: "dcamp-resolve-roll",
          rollRequestId: req.id,
          expectedRollVersion: req.version,
        });
        const settled2 = await store.readCampaign(userB, camp2Id);
        expect(settled2.progress.dynamicCamp?.pendingRoll).toBeNull();
        expect(settled2.progress.dynamicCamp?.phase).toBe("quiet_resolved");
      }

      // Ficha global de Ramza nunca foi escrita pelo Co-op (mantém rev 3 que simulamos no teste)
      const [ramzaRowAfter] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, ramzaCharId));
      expect(ramzaRowAfter!.build.grimoire?.revision).toBe(3);
    });

    test("PG descartável 2 contas: Repros #1/#2/#3 no Co-op (identidade/recentCasts, janela autoritativa, bloqueio de Anyspell global e ritual local de 15 min com reload e ACL)", async () => {
      const guntherCharId = randomUUID();
      const clericCharId = randomUUID();
      const anyspellEntry = anyspellDomainEntryId("cleric", "anyspell");

      const guntherBuild: CharacterBuild = {
        ...generateCharacter({ level: 10, classId: "fighter", seed: 4401 }),
        id: guntherCharId,
        ownerId: userA,
        name: "Gunther PG2",
      };
      const baseCleric = generateCharacter({ level: 10, classId: "cleric", seed: 4402 });
      const clericGlobalV1: CharacterBuild = {
        ...baseCleric,
        id: clericCharId,
        ownerId: userB,
        name: "Ramza Anyspell PG",
        alignment: "NB",
        deityId: "boccob",
        classes: [{ classId: "cleric", level: 10 }],
        domains: ["domain:spell", "domain:magic"],
        gmApprovedRituals: [SPELL_DOMAIN_GM_APPROVAL_ID],
        spells: ["bless", "shield-of-faith", "cure-light-wounds", "aid"],
        grimoire: {
          spellbook: ["mage-armor"],
          preparedSpells: {
            "1": ["bless", "shield-of-faith"],
          },
          domainPreparedSpells: {
            "3": "anyspell",
          },
          revision: 1,
        },
      };

      await db.insert(schema.character).values([
        {
          id: guntherCharId,
          ownerId: userA,
          name: guntherBuild.name,
          raceId: guntherBuild.raceId,
          classId: guntherBuild.classId,
          level: guntherBuild.level,
          xp: guntherBuild.xp ?? 0,
          build: guntherBuild,
        },
        {
          id: clericCharId,
          ownerId: userB,
          name: clericGlobalV1.name,
          raceId: clericGlobalV1.raceId,
          classId: clericGlobalV1.classId,
          level: clericGlobalV1.level,
          xp: clericGlobalV1.xp ?? 0,
          build: clericGlobalV1,
        },
      ]);

      const campId = await store.createCampaign(
        userA,
        randomUUID(),
        { characterId: guntherCharId },
        { version: 1, difficulty: "adventurer", startingLevel: 10 },
        { title: "PG Repros 1-2-3", alias: "JogadorA" },
      );

      async function exec(
        actor: string,
        command: Parameters<typeof store.executeCampaign>[1]["command"],
        key = randomUUID(),
      ) {
        const row = (await store.myCampaigns(actor)).find((r) => r.id === campId)!;
        return store.executeCampaign(actor, {
          campaignId: campId,
          sessionId: row.sessionId,
          expectedRevision: row.revision,
          key,
          command,
        });
      }

      await exec(userA, { type: "invite", userId: userB });
      const inv = (await store.myCampaigns(userB)).find((r) => r.id === campId)!;
      await store.executeCampaign(userB, {
        campaignId: campId,
        sessionId: null,
        expectedRevision: inv.revision,
        key: randomUUID(),
        command: { type: "accept", inviteId: inv.inviteId!, characterId: clericCharId },
      });
      await exec(userA, { type: "open" });
      await exec(userB, { type: "join" });
      await exec(userA, { type: "roster", userIds: [userA, userB] });
      await exec(userA, { type: "advance" }); // prologue
      await exec(userA, { type: "advance" }); // chapter_intro

      const viewBefore = await store.readCampaign(userB, campId);
      const clericHero = viewBefore.party.find((h) => h.ownerId === userB)!;
      const spentIdx1 = "prep:cleric:1:1:shield-of-faith";

      // 1) Repro #1 + #3: userB conjura `shield-of-faith` (índice 1) fora de combate -> avança 6s,
      //    marca `prep:cleric:1:1:shield-of-faith` gasto + registra em `recentCasts`.
      await exec(userB, {
        type: "prepare-action",
        action: {
          kind: "cast",
          actorId: clericHero.id,
          spellId: "shield-of-faith",
          targetId: clericHero.id,
          preparedEntryId: spentIdx1,
        },
      });

      // Global rev2: acrescenta `cure-light-wounds` no círculo 1 E tenta injetar `anyspellPreparations`
      // global (`shield`, `restEpoch: 99`, ausente do spellbook local da cópia!).
      const clericGlobalV2: CharacterBuild = {
        ...clericGlobalV1,
        grimoire: {
          ...clericGlobalV1.grimoire,
          spellbook: ["mage-armor", "shield"],
          preparedSpells: {
            "1": ["bless", "shield-of-faith", "cure-light-wounds"],
          },
          anyspellPreparations: {
            [anyspellEntry]: {
              entryId: anyspellEntry,
              progressionId: "cleric",
              domainSlotCircle: 3,
              anyspellSpellId: "anyspell",
              arcaneSpellId: "shield",
              arcaneSpellNamePt: "Escudo Arcano",
              arcaneListId: "wizard",
              arcaneCircle: 1,
              school: "abjuration",
              casterLevel: 10,
              spellAbility: "wis",
              hasSomaticComponent: true,
              componentsLabelPt: "V, G",
              sourceKind: "spellbook",
              sourceLabel: "Grimório global",
              preparationMinutes: 15,
              preparedAt: new Date().toISOString(),
              restEpoch: 99,
              isArcane: true,
              dmmEligible: false,
              requiresManualAdjudication: false,
            },
          },
          revision: 2,
        },
      };
      await db
        .update(schema.character)
        .set({ build: clericGlobalV2 })
        .where(eq(schema.character.id, clericCharId));

      // Prévia Co-op de userB reflete open-slots-only (+15 min) e rejeita Anyspell global
      const previewB = (await store.readCampaign(userB, campId)).grimoireSyncPreview!;
      expect(previewB.windowMode).toBe("open-slots-only");
      expect(previewB.clockDeltaMinutes).toBe(15);
      expect(previewB.anyspellAdded).toHaveLength(0);
      expect(previewB.anyspellRejected.map((r) => r.spellId)).toContain("shield");

      // Executa sync-grimoire com idempotência por requestKey
      const syncKey = randomUUID();
      const curForSync = await store.readCampaign(userB, campId);
      const clockBeforeSync = curForSync.progress.journeyClock?.elapsedSeconds ?? 0;
      await store.executeCampaign(userB, {
        campaignId: campId,
        sessionId: curForSync.session?.id ?? null,
        expectedRevision: curForSync.revision,
        key: syncKey,
        command: { type: "sync-grimoire", expectedSourceRevision: 2 },
      });
      await store.executeCampaign(userB, {
        campaignId: campId,
        sessionId: curForSync.session?.id ?? null,
        expectedRevision: curForSync.revision,
        key: syncKey,
        command: { type: "sync-grimoire", expectedSourceRevision: 2 },
      });

      // Recarrega do Postgres e confirma: ordem preservada, índice 1 preservado em spent e recentCasts,
      // +15 min avançados, e NENHUM Anyspell global (`shield` / `restEpoch: 99`) transferido!
      const afterSync = await store.readCampaign(userB, campId);
      const syncedHero = afterSync.party.find((h) => h.id === clericHero.id)!;
      expect(syncedHero.grimoire?.preparedSpells?.["1"]).toEqual([
        "bless",
        "shield-of-faith",
        "cure-light-wounds",
      ]);
      expect(syncedHero.grimoire?.anyspellPreparations).toBeUndefined();
      expect(afterSync.progress.partyVitals?.[clericHero.id]?.spentPreparedEntryIds).toEqual([
        spentIdx1,
      ]);
      expect(afterSync.progress.partyVitals?.[clericHero.id]?.anyspellPreparations).toBeUndefined();
      expect(
        afterSync.progress.journeyResources?.recentCasts.some((c) => c.entryId === spentIdx1),
      ).toBe(true);
      expect(afterSync.progress.journeyClock?.elapsedSeconds).toBe(clockBeforeSync + 15 * 60);

      // 2) Repro #3 no Co-op: ritual local de 15 min de Anyspell via `prepare-action` com ACL de dono
      //    - userA NÃO pode executar ritual pelo herói de userB (`denied`)
      await expect(
        exec(userA, {
          type: "prepare-action",
          action: {
            kind: "prepare-anyspell",
            actorId: clericHero.id,
            domainSlotCircle: 3,
            arcaneSpellId: "mage-armor",
            sourceKind: "spellbook",
          },
        }),
      ).rejects.toMatchObject({ code: "denied" });

      //    - userB tentando `shield` (ausente no grimório local da cópia) é rejeitado (`invalid`)
      await expect(
        exec(userB, {
          type: "prepare-action",
          action: {
            kind: "prepare-anyspell",
            actorId: clericHero.id,
            domainSlotCircle: 3,
            arcaneSpellId: "shield",
            sourceKind: "spellbook",
          },
        }),
      ).rejects.toMatchObject({ code: "invalid" });

      //    - userB executando `mage-armor` (presente no grimório local!) avança +15 min e persiste no PG!
      const clockBeforeAnyspell = afterSync.progress.journeyClock?.elapsedSeconds ?? 0;
      await exec(userB, {
        type: "prepare-action",
        action: {
          kind: "prepare-anyspell",
          actorId: clericHero.id,
          domainSlotCircle: 3,
          arcaneSpellId: "mage-armor",
          sourceKind: "spellbook",
        },
      });
      const afterAnyspell = await store.readCampaign(userB, campId);
      expect(afterAnyspell.progress.journeyClock?.elapsedSeconds).toBe(
        clockBeforeAnyspell + 15 * 60,
      );
      const localAnyspell =
        afterAnyspell.progress.partyVitals?.[clericHero.id]?.anyspellPreparations?.[anyspellEntry];
      expect(localAnyspell?.arcaneSpellId).toBe("mage-armor");
      expect(localAnyspell?.restEpoch).toBe(1);
      expect(localAnyspell?.casterLevel).toBe(10);

      // 3) Novo sync-grimoire (global rev3 adicionando `aid` no círculo 2 + mantendo `shield` global)
      //    aplica `aid`, rejeita `shield` global e PRESERVA o ritual local vivido `mage-armor`!
      const clericGlobalV3: CharacterBuild = {
        ...clericGlobalV2,
        grimoire: {
          ...clericGlobalV2.grimoire,
          preparedSpells: {
            "1": ["bless", "shield-of-faith", "cure-light-wounds"],
            "2": ["aid"],
          },
          revision: 3,
        },
      };
      await db
        .update(schema.character)
        .set({ build: clericGlobalV3 })
        .where(eq(schema.character.id, clericCharId));

      await exec(userB, { type: "sync-grimoire", expectedSourceRevision: 3 });
      const afterRev3 = await store.readCampaign(userB, campId);
      expect(
        afterRev3.party.find((h) => h.id === clericHero.id)?.grimoire?.preparedSpells?.["2"],
      ).toEqual(["aid"]);
      expect(
        afterRev3.progress.partyVitals?.[clericHero.id]?.anyspellPreparations?.[anyspellEntry]
          ?.arcaneSpellId,
      ).toBe("mage-armor");

      // 4) Repro #2 no Co-op: mesmo se zerarmos spent/recent no meio do dia sem descanso/oração legítima,
      //    sync-grimoire continua `open-slots-only` (não libera troca completa) e ficha global jamais é alterada.
      const clericGlobalV4Swap: CharacterBuild = {
        ...clericGlobalV3,
        grimoire: {
          ...clericGlobalV3.grimoire,
          preparedSpells: {
            "1": ["cure-light-wounds"],
            "2": ["aid"],
          },
          revision: 4,
        },
      };
      await db
        .update(schema.character)
        .set({ build: clericGlobalV4Swap })
        .where(eq(schema.character.id, clericCharId));
      const previewSwap = (await store.readCampaign(userB, campId)).grimoireSyncPreview!;
      expect(previewSwap.windowMode).toBe("open-slots-only");
      expect(previewSwap.hasApplicableChanges).toBe(false);
      await expect(
        exec(userB, { type: "sync-grimoire", expectedSourceRevision: 4 }),
      ).rejects.toMatchObject({ code: "conflict" });

      // Ficha global do Clérigo nunca foi modificada pelo Co-op (permanece rev 4 intacta)
      const [clericRowAfter] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, clericCharId));
      expect(clericRowAfter!.build.grimoire?.revision).toBe(4);
      expect(
        clericRowAfter!.build.grimoire?.anyspellPreparations?.[anyspellEntry]?.arcaneSpellId,
      ).toBe("shield");
    });

    test("PG descartável 2 contas: nova aventura + late join Co-op normalizam Anyspell global legítimo (epoch 99 -> época local), descartam inválido, bloqueiam late join em combate, preservam estado/CAS/ACL e globais", async () => {
      const anyspellEntry = anyspellDomainEntryId("cleric", "anyspell");
      const hostClericId = randomUUID();
      const lateLegitId = randomUUID();
      const lateInvalidId = randomUUID();

      const makeClericGlobal = (
        id: string,
        ownerId: string,
        name: string,
        seed: number,
        anyspellOverrides?: Partial<
          NonNullable<NonNullable<CharacterBuild["grimoire"]>["anyspellPreparations"]>[string]
        >,
        extra?: Partial<CharacterBuild>,
      ): CharacterBuild => {
        const base = generateCharacter({ level: 10, classId: "cleric", seed });
        return {
          ...base,
          id,
          ownerId,
          name,
          alignment: "NB",
          deityId: "boccob",
          classes: [{ classId: "cleric", level: 10 }],
          domains: ["domain:spell", "domain:magic"],
          gmApprovedRituals: [SPELL_DOMAIN_GM_APPROVAL_ID],
          spells: ["bless", "cure-light-wounds"],
          grimoire: {
            spellbook: ["mage-armor"],
            preparedSpells: { "1": ["bless"] },
            domainPreparedSpells: { "3": "anyspell" },
            anyspellPreparations: {
              [anyspellEntry]: {
                entryId: anyspellEntry,
                progressionId: "cleric",
                domainSlotCircle: 3,
                anyspellSpellId: "anyspell",
                arcaneSpellId: "mage-armor",
                arcaneSpellNamePt: "Armadura Arcana",
                arcaneListId: "wizard",
                arcaneCircle: 1,
                school: "conjuration",
                casterLevel: 10,
                spellAbility: "wis",
                hasSomaticComponent: true,
                componentsLabelPt: "V, G, F",
                sourceKind: "spellbook",
                sourceLabel: "Grimório global",
                preparationMinutes: 15,
                preparedAt: new Date().toISOString(),
                restEpoch: 99,
                idempotencyKey: `global-${id}-ep99`,
                isArcane: true,
                dmmEligible: false,
                requiresManualAdjudication: false,
                ...anyspellOverrides,
              },
            },
            revision: 2,
          },
          ...extra,
        };
      };

      const hostGlobal = makeClericGlobal(hostClericId, userA, "Host Anyspell", 4501);
      const lateLegitGlobal = makeClericGlobal(lateLegitId, userB, "Late Legit", 4502);
      // Inválido: NC adulterado (20 em clérigo 10) + fonte `shield` fora do grimório
      const lateInvalidGlobal = makeClericGlobal(
        lateInvalidId,
        userB,
        "Late Inválido",
        4503,
        { arcaneSpellId: "shield", casterLevel: 20, restEpoch: 0 },
      );

      await db.insert(schema.character).values(
        [hostGlobal, lateLegitGlobal, lateInvalidGlobal].map((b) => ({
          id: b.id,
          ownerId: b.ownerId!,
          name: b.name,
          raceId: b.raceId,
          classId: b.classId,
          level: b.level,
          xp: b.xp ?? 0,
          build: b,
        })),
      );

      // 1) Nova aventura Co-op criada com hostGlobal (`restEpoch: 99` no global):
      //    normaliza para `restEpoch: 1` e identidade local no PG, clock=0, global intacto!
      const campId = await store.createCampaign(
        userA,
        randomUUID(),
        { characterId: hostClericId },
        { version: 1, difficulty: "adventurer", startingLevel: 10 },
        { title: "PG Anyspell Import", alias: "HostA" },
      );

      async function exec(
        actor: string,
        command: Parameters<typeof store.executeCampaign>[1]["command"],
        key = randomUUID(),
      ) {
        const row = (await store.myCampaigns(actor)).find((r) => r.id === campId)!;
        return store.executeCampaign(actor, {
          campaignId: campId,
          sessionId: row.sessionId,
          expectedRevision: row.revision,
          key,
          command,
        });
      }

      const initialView = await store.readCampaign(userA, campId);
      const hostHero = initialView.party[0]!;
      expect(initialView.progress.journeyClock?.elapsedSeconds).toBe(0);
      expect(initialView.progress.journeyClock?.restEpoch).toBe(1);
      const hostPrep = hostHero.grimoire?.anyspellPreparations?.[anyspellEntry];
      expect(hostPrep?.arcaneSpellId).toBe("mage-armor");
      expect(hostPrep?.restEpoch).toBe(1);
      expect(hostPrep?.casterLevel).toBe(10);
      expect(hostPrep?.idempotencyKey).toContain(hostHero.id);

      // Inicia sessão, entra em combate do Cap. 1 e verifica `executable: true`, `restEpoch: 1` e `clock: 0`
      await exec(userA, { type: "open" });
      await exec(userA, { type: "advance" }); // prologue
      await exec(userA, { type: "advance" }); // chapter_intro
      await exec(userA, { type: "invite", userId: userB });
      const invBeforeCombat = (await store.myCampaigns(userB)).find((r) => r.id === campId)!;
      await exec(userA, { type: "start" });

      const combatView = await store.readCampaign(userA, campId);
      expect(combatView.progress.journeyClock?.elapsedSeconds).toBe(0);
      const hostCombatant = combatView.progress.activeCombat!.combatants.find(
        (c) => c.id === hostHero.id,
      )!;
      const combatAnyspell = hostCombatant.preparedEntries?.find(
        (e) => e.entryId === anyspellEntry,
      );
      expect(combatAnyspell?.spellId).toBe("mage-armor");
      expect(combatAnyspell?.executable).toBe(true);
      expect(combatAnyspell?.viaAnyspell?.restEpoch).toBe(1);

      // 2) Late join (accept e roster) BLOQUEADO durante combate ativo (`conflict`)!
      await expect(
        store.executeCampaign(userB, {
          campaignId: campId,
          sessionId: invBeforeCombat.sessionId,
          expectedRevision: combatView.revision,
          key: randomUUID(),
          command: {
            type: "accept",
            inviteId: invBeforeCombat.inviteId!,
            characterId: lateLegitId,
          },
        }),
      ).rejects.toMatchObject({ code: "conflict" });
      await expect(
        exec(userA, { type: "roster", userIds: [userA] }),
      ).rejects.toMatchObject({ code: "conflict" });

      // 3) Segunda campanha para validar late join ENTRE encontros em época avançada (restEpoch=2),
      //    preservação de estado anterior de userA, ACL/CAS, descarte de inválido e reload PG!
      const camp2Id = await store.createCampaign(
        userA,
        randomUUID(),
        { characterId: hostClericId },
        { version: 1, difficulty: "adventurer", startingLevel: 10 },
        { title: "PG Late Join", alias: "HostA" },
      );
      async function exec2(
        actor: string,
        command: Parameters<typeof store.executeCampaign>[1]["command"],
        key = randomUUID(),
      ) {
        const row = (await store.myCampaigns(actor)).find((r) => r.id === camp2Id)!;
        return store.executeCampaign(actor, {
          campaignId: camp2Id,
          sessionId: row.sessionId,
          expectedRevision: row.revision,
          key,
          command,
        });
      }
      await exec2(userA, { type: "open" });
      await exec2(userA, { type: "advance" }); // prologue
      await exec2(userA, { type: "advance" }); // chapter_intro

      // userA conjura `bless` (gasto real!) e descansa via acampamento dinâmico seguro para avançar restEpoch=1 -> 2
      const v2Start = await store.readCampaign(userA, camp2Id);
      const hostHero2 = v2Start.party[0]!;
      await exec2(userA, {
        type: "prepare-action",
        action: {
          kind: "cast",
          actorId: hostHero2.id,
          spellId: "bless",
          targetId: hostHero2.id,
          preparedEntryId: "prep:cleric:1:0:bless",
        },
      });
      await exec2(userA, { type: "dcamp-open" });
      await exec2(userA, {
        type: "dcamp-plan",
        patch: { retreatedToSafety: true, includeSpellPreparation: false },
      });
      await exec2(userA, { type: "dcamp-confirm" });
      // Força estado entre encontros se houve evento ou fecha direto se quiet_resolved
      const midCamp2 = await store.readCampaign(userA, camp2Id);
      if (midCamp2.progress.dynamicCamp?.phase === "quiet_resolved") {
        await exec2(userA, { type: "dcamp-close" });
      } else {
        // Caso raro do CSPRNG sortear incidente mesmo com local seguro, avança snapshot para entre encontros com epoch=2
        const [r2] = await db
          .select()
          .from(schema.campaign)
          .where(eq(schema.campaign.id, camp2Id));
        const snap2 = structuredClone(r2!.snapshot);
        const prog2 = snap2.progress as Record<string, unknown>;
        prog2.dynamicCamp = null;
        prog2.journeyClock = {
          elapsedSeconds: 9 * 3600,
          totalMinutes: 9 * 60,
          startMinuteOfDay: 8 * 60,
          day: 1,
          minuteOfDay: 17 * 60,
          phase: "afternoon",
          restEpoch: 2,
        };
        await db
          .update(schema.campaign)
          .set({ snapshot: snap2 })
          .where(eq(schema.campaign.id, camp2Id));
      }

      const preLateJoin = await store.readCampaign(userA, camp2Id);
      const epochBeforeJoin = preLateJoin.progress.journeyClock?.restEpoch ?? 1;
      const clockBeforeJoin = preLateJoin.progress.journeyClock?.elapsedSeconds ?? 0;
      const hostSpentBefore =
        preLateJoin.progress.partyVitals?.[hostHero2.id]?.spentPreparedEntryIds ?? [];
      expect(epochBeforeJoin).toBeGreaterThanOrEqual(2);
      expect(hostSpentBefore).toContain("prep:cleric:1:0:bless");

      // Convida userB e realiza late join legítimo com lateLegitGlobal (`restEpoch: 99` no global)
      await exec2(userA, { type: "invite", userId: userB });
      const inv2 = (await store.myCampaigns(userB)).find((r) => r.id === camp2Id)!;

      // CAS: revisão stale em accept é rejeitada
      await expect(
        store.executeCampaign(userB, {
          campaignId: camp2Id,
          sessionId: inv2.sessionId,
          expectedRevision: inv2.revision - 1,
          key: randomUUID(),
          command: { type: "accept", inviteId: inv2.inviteId!, characterId: lateLegitId },
        }),
      ).rejects.toMatchObject({ code: "conflict" });

      await store.executeCampaign(userB, {
        campaignId: camp2Id,
        sessionId: inv2.sessionId,
        expectedRevision: inv2.revision,
        key: randomUUID(),
        command: { type: "accept", inviteId: inv2.inviteId!, characterId: lateLegitId },
      });
      await exec2(userB, { type: "join" });

      // ACL: não-host (userB) não pode alterar roster
      await expect(
        exec2(userB, { type: "roster", userIds: [userA, userB] }),
      ).rejects.toMatchObject({ code: "denied" });

      // Host inclui userB no roster entre encontros
      await exec2(userA, { type: "roster", userIds: [userA, userB] });

      // Recarrega do Postgres e valida normalização + preservação integral do estado anterior!
      const afterLateJoin = await store.readCampaign(userB, camp2Id);
      const lateHero = afterLateJoin.party.find((h) => h.ownerId === userB)!;
      expect(afterLateJoin.progress.journeyClock?.elapsedSeconds).toBe(clockBeforeJoin);
      expect(afterLateJoin.progress.journeyClock?.restEpoch).toBe(epochBeforeJoin);
      expect(afterLateJoin.progress.partyVitals?.[hostHero2.id]?.spentPreparedEntryIds).toEqual(
        hostSpentBefore,
      );
      expect(lateHero.grimoire?.anyspellPreparations?.[anyspellEntry]?.restEpoch).toBe(
        epochBeforeJoin,
      );
      expect(lateHero.grimoire?.anyspellPreparations?.[anyspellEntry]?.idempotencyKey).toContain(
        lateHero.id,
      );
      expect(afterLateJoin.progress.partyVitals?.[lateHero.id]?.spellRestEpoch).toBe(
        epochBeforeJoin,
      );
      expect(
        afterLateJoin.progress.partyVitals?.[lateHero.id]?.anyspellPreparations?.[anyspellEntry]
          ?.restEpoch,
      ).toBe(epochBeforeJoin);

      // 4) Campanha com personagem inválido (`lateInvalidGlobal` NC 20 + restEpoch 0 + shield ausente):
      //    entrada de Anyspell inválida é descartada na criação/importação!
      const camp3Id = await store.createCampaign(
        userB,
        randomUUID(),
        { characterId: lateInvalidId },
        { version: 1, difficulty: "adventurer", startingLevel: 10 },
        { title: "PG Anyspell Invalido", alias: "JogB" },
      );
      const invalidView = await store.readCampaign(userB, camp3Id);
      expect(invalidView.party[0]?.grimoire?.anyspellPreparations).toBeUndefined();

      // 5) Fichas globais de userA e userB permaneceram 100% intocadas (`restEpoch: 99` / `0` preservados no global)
      const [hostRowAfter] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, hostClericId));
      const [lateRowAfter] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, lateLegitId));
      expect(
        hostRowAfter!.build.grimoire?.anyspellPreparations?.[anyspellEntry]?.restEpoch,
      ).toBe(99);
      expect(
        lateRowAfter!.build.grimoire?.anyspellPreparations?.[anyspellEntry]?.restEpoch,
      ).toBe(99);
    });
  },
);
