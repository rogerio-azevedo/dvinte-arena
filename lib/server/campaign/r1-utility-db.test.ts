import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, test, beforeAll } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { VALDORIA_CHAPTERS } from "@/lib/campaign/valdoria";
import { listExplorationUtilitySpellOptions, recordAuthoritativeOwnSupplyContamination } from "@/lib/campaign/exploration";
import { R1_INTEGRATION_STATUS } from "@/lib/rules/spells/r1-utility";
import type { CharacterBuild } from "@/lib/rules/types";
import { onlineInput } from "./input";

const TEST_DB_URL = process.env.R1_UTILITY_QA_DATABASE_URL?.trim();
const HAS_QA_DB = Boolean(TEST_DB_URL);

function isLoopbackUrl(raw: string): boolean {
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

describe("R1 Utilitárias · validação estrita de payload online (anti-adulteração)", () => {
  test("onlineInput rejeita campos forjados de resultado/CD/slot em comandos R1", () => {
    const base = {
      sessionId: randomUUID(),
      expectedRevision: 5,
      key: randomUUID(),
    };

    // Payload limpo aceito
    expect(
      onlineInput.safeParse({
        ...base,
        command: {
          type: "utility-resolve-roll",
          rollRequestId: "roll:r1:detect-magic:cast-1:1",
          expectedRollVersion: 1,
        },
      }).success,
    ).toBe(true);

    const poisonCommand={type:"utility-detect-poison",preparedEntryId:"prep:cleric:0:detect-poison:1",targetId:"own-supply:qa:water"};
    expect(onlineInput.safeParse({...base,command:poisonCommand}).success).toBe(true);
    for(const forged of [{poisonDetected:true},{isPoisonedOrPoisonous:true},{slotCostDelta:0},{heroId:"other"},{position:{x:2,y:2}},{distanceFeet:0},{identifyPreference:"wisdom-first"}])
      expect(onlineInput.safeParse({...base,command:{...poisonCommand,...forged}}).success).toBe(false);
    expect(onlineInput.safeParse({...base,command:{type:poisonCommand.type,targetId:poisonCommand.targetId}}).success).toBe(false);

    // Payload adulterado com naturalD20 / total / dc rejeitado pelo z.strictObject
    expect(
      onlineInput.safeParse({
        ...base,
        command: {
          type: "utility-resolve-roll",
          rollRequestId: "roll:r1:detect-magic:cast-1:1",
          naturalD20: 20,
          total: 35,
          dc: 10,
        },
      }).success,
    ).toBe(false);

    // Payload adulterado com slotCostDelta ou projectionOrigin rejeitado
    expect(
      onlineInput.safeParse({
        ...base,
        command: {
          type: "utility-detect-magic-start",
          coneFacingDeg: 0,
          projectionOrigin: "server-authorized-slice",
          slotCostDelta: 0,
        },
      }).success,
    ).toBe(false);

    // Regressão 1: coordenadas client-side rejeitadas tanto em start quanto em advance
    expect(
      onlineInput.safeParse({
        ...base,
        command: {
          type: "utility-detect-magic-start",
          coneFacingDeg: 0,
          position: { x: 10, y: 2, elevationFeet: 0 },
        },
      }).success,
    ).toBe(false);
    expect(
      onlineInput.safeParse({
        ...base,
        command: {
          type: "utility-detect-magic-advance",
          expectedStateVersion: 1,
          coneFacingDeg: 0,
          position: { x: 10, y: 2, elevationFeet: 0 },
        },
      }).success,
    ).toBe(false);
  });
});

describe.skipIf(!HAS_QA_DB)(
  "R1 Utilitárias · Postgres descartável Co-op (2 contas, ACL, CAS, idempotência, relógio/slots, privacidade DTO e isolamento global)",
  () => {
    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let store: typeof import("./store");
    let rules: typeof import("./rules");

    const userA = randomUUID();
    const userB = randomUUID();
    const clericCharId = randomUUID();
    const druidCharId = randomUUID();

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("R1_UTILITY_QA_DATABASE_URL precisa ser loopback descartável.");
      }
      process.env.DATABASE_URL = TEST_DB_URL;
      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      store = await import("./store");
      rules = await import("./rules");

      await db.insert(schema.user).values([
        { id: userA, name: "Clérigo Sintético QA", email: `cleric.${userA.slice(0, 8)}@dvinte.local` },
        { id: userB, name: "Druida Sintética QA", email: `druid.${userB.slice(0, 8)}@dvinte.local` },
      ]);

      const clericBase = generateCharacter({ level: 13, classId: "cleric", seed: 5201 });
      const clericBuild: CharacterBuild = {
        ...clericBase,
        id: clericCharId,
        ownerId: userA,
        name: "Clérigo Sintético NC13",
        alignment: "NB",
        deityId: "pelor",
        domains: ["domain:sun", "domain:good"],
        skillRanks: { ...(clericBase.skillRanks ?? {}), spellcraft: 12 },
        bag: ["spell-component-pouch", "waterskin", "scroll-arcane-fireball-cl5"],
        grimoire: {
          ...(clericBase.grimoire ?? {}),
          preparedSpells: {
            "0": ["detect-magic", "read-magic", "purify-food-and-drink", "purify-food-and-drink"],
            "1": ["bless"],
          },
        },
      };

      const druidBase = generateCharacter({ level: 8, classId: "druid", seed: 5202 });
      const druidBuild: CharacterBuild = {
        ...druidBase,
        id: druidCharId,
        ownerId: userB,
        name: "Druida Sintética NC8",
        alignment: "N",
        skillRanks: { ...(druidBase.skillRanks ?? {}), spellcraft: 8 },
        bag: ["crystal-prism", "rations", "scroll-divine-cure-light-wounds-cl1"],
        grimoire: {
          ...(druidBase.grimoire ?? {}),
          preparedSpells: {
            "0": ["detect-magic", "read-magic", "purify-food-and-drink", "purify-food-and-drink"],
            "1": ["entangle"],
          },
        },
      };

      await db.insert(schema.character).values([
        {
          id: clericCharId,
          ownerId: userA,
          name: clericBuild.name,
          raceId: clericBuild.raceId,
          classId: clericBuild.classId,
          level: clericBuild.level,
          xp: clericBuild.xp,
          build: clericBuild,
        },
        {
          id: druidCharId,
          ownerId: userB,
          name: druidBuild.name,
          raceId: druidBuild.raceId,
          classId: druidBuild.classId,
          level: druidBuild.level,
          xp: druidBuild.xp,
          build: druidBuild,
        },
      ]);
    });

    test("fluxo completo Co-op em Postgres: Detect Magic, Read Magic, Purify, ACL entre contas, CAS, replay idempotente, DTO privado e reload", async () => {
      expect(R1_INTEGRATION_STATUS.catalogPromoted).toBe(false);

      const settings = { version: 1, difficulty: "adventurer", startingLevel: 13 } as const;
      const campaignId = await store.createCampaign(
        userA,
        randomUUID(),
        { characterId: clericCharId },
        settings,
        { title: "Valdória QA R1 Utilitárias", alias: "ClerigoQA" },
      );

      const exec = async (
        actor: string,
        command: Parameters<typeof store.executeCampaign>[1]["command"],
        explicitKey?: string,
      ) => {
        const row = (await store.myCampaigns(actor)).find((r) => r.id === campaignId)!;
        return store.executeCampaign(actor, {
          campaignId,
          sessionId: row.sessionId,
          expectedRevision: row.revision,
          key: explicitKey ?? randomUUID(),
          command,
        });
      };

      await exec(userA, { type: "invite", userId: userB });
      const invB = (await store.myCampaigns(userB)).find((r) => r.id === campaignId)!;
      await store.executeCampaign(userB, {
        campaignId,
        sessionId: null,
        expectedRevision: invB.revision,
        key: randomUUID(),
        command: { type: "accept", inviteId: invB.inviteId!, characterId: druidCharId },
      });

      await exec(userA, { type: "open" });
      await exec(userB, { type: "join" });
      await exec(userA, { type: "roster", userIds: [userA, userB] });
      await exec(userA, { type: "advance" }); // overview -> prologue
      await exec(userA, { type: "advance" }); // prologue -> chapter_intro

      // 0) Gate de fase real: inicia combate real do Cap. 1 e confirma recusa com conflict genérico
      await exec(userA, { type: "start" });
      await expect(
        exec(userA, { type: "utility-detect-magic-start", coneFacingDeg: 0 }),
      ).rejects.toMatchObject({ code: "conflict" });

      // Posiciona campanha na cena de exploração da cripta (ch04-cripta-sem-descanso:crypt-riddle)
      const moveToScene = async (chapterId: string, stageId: string) => {
        const [row] = await db
          .select()
          .from(schema.campaign)
          .where(eq(schema.campaign.id, campaignId));
        const members = await db
          .select()
          .from(schema.campaignMember)
          .where(eq(schema.campaignMember.campaignId, campaignId));
        const full = rules.restore(row!.snapshot, row!.revision, members);
        const chapterIdx = VALDORIA_CHAPTERS.findIndex((c) => c.id === chapterId);
        const priorIds =
          chapterIdx > 0 ? VALDORIA_CHAPTERS.slice(0, chapterIdx).map((c) => c.id) : [];
        const claimedRewards = { ...full.claimedRewards };
        for (const priorId of priorIds) {
          if (!claimedRewards[priorId]) {
            claimedRewards[priorId] = {
              chapterId: priorId,
              grantedAt: "2026-12-26T12:00:00.000Z",
              storyXpEach: 0,
              milestoneTitle: "QA Sintético",
              clueItems: [],
            };
          }
        }
        const updated = {
          ...full,
          phase: "chapter_scene" as const,
          checkpoint: null,
          activeCombat: null,
          activeCombatVision: null,
          activeChapterId: chapterId,
          completedChapterIds: [...new Set([...full.completedChapterIds, ...priorIds])],
          claimedRewards,
          journeys: {
            ...(full.journeys ?? {}),
            [chapterId]: {
              chapterId,
              stageId,
              completed: false,
              completedStageIds: [],
              choices: {},
              events: [],
              encounterAttempts: {},
              rewards: {},
            },
          },
          revision: full.revision + 1,
        };
        await db
          .update(schema.campaign)
          .set({ snapshot: rules.snapshot(updated), revision: updated.revision })
          .where(eq(schema.campaign.id, campaignId));
      };

      await moveToScene("ch04-cripta-sem-descanso", "crypt-riddle");

      const initA = await store.readCampaign(userA, campaignId);
      const heroA = initA.party.find((h) => h.ownerId === userA)!;
      const heroB = initA.party.find((h) => h.ownerId === userB)!;

      // 1) CAS: expectedRevision defasado -> conflict genérico
      const rowBeforeDm = (await store.myCampaigns(userA)).find((r) => r.id === campaignId)!;
      await expect(
        store.executeCampaign(userA, {
          campaignId,
          sessionId: rowBeforeDm.sessionId,
          expectedRevision: 1,
          key: randomUUID(),
          command: { type: "utility-detect-magic-start", coneFacingDeg: 0 },
        }),
      ).rejects.toMatchObject({ code: "conflict" });

      // 1b) Regressão 1 (defesa em profundidade no servidor): posição forjada em executeCampaign rejeita genericamente
      //     antes de debitar slot ou alterar relógio oficial
      await expect(
        exec(userA, {
          type: "utility-detect-magic-start",
          coneFacingDeg: 0,
          position: { x: 10, y: 2, elevationFeet: 0 },
        } as unknown as Parameters<typeof store.executeCampaign>[1]["command"]),
      ).rejects.toMatchObject({ code: "invalid" });
      const afterForgedPosA = await store.readCampaign(userA, campaignId);
      expect(afterForgedPosA.progress.journeyClock?.elapsedSeconds).toBe(0);
      expect(afterForgedPosA.progress.partyVitals?.[heroA.id]?.spentPreparedEntryIds ?? []).toHaveLength(0);

      // 2) Detect Magic 1ª rodada + replay idempotente com mesma requestKey (sem gastar 2º slot!)
      const dmStartKey = randomUUID();
      const dmR1Receipt = await exec(
        userA,
        { type: "utility-detect-magic-start", coneFacingDeg: 0 },
        dmStartKey,
      );
      const dmR1Replay = await store.executeCampaign(userA, {
        campaignId,
        sessionId: rowBeforeDm.sessionId,
        expectedRevision: dmR1Receipt.revision - 1,
        key: dmStartKey,
        command: { type: "utility-detect-magic-start", coneFacingDeg: 0 },
      });
      expect(dmR1Replay).toEqual(dmR1Receipt);

      const afterR1A = await store.readCampaign(userA, campaignId);
      expect(afterR1A.progress.journeyClock?.elapsedSeconds).toBe(6);
      expect(afterR1A.progress.partyVitals?.[heroA.id]?.spentPreparedEntryIds).toHaveLength(1);

      // 3) Avança Rodada 2 e Rodada 3 (sem gastar slot extra)
      await exec(userA, {
        type: "utility-detect-magic-advance",
        expectedStateVersion: 1,
        coneFacingDeg: 0,
      });
      await exec(userA, {
        type: "utility-detect-magic-advance",
        expectedStateVersion: 2,
        coneFacingDeg: 0,
      });

      const viewR3A = await store.readCampaign(userA, campaignId);
      const viewR3B = await store.readCampaign(userB, campaignId);

      expect(viewR3A.progress.journeyClock?.elapsedSeconds).toBe(18);
      expect(viewR3A.progress.partyVitals?.[heroA.id]?.spentPreparedEntryIds).toHaveLength(1);
      expect(viewR3A.progress.exploration?.utilitySpells?.pendingRolls).toHaveLength(1);

      // Auditoria de privacidade DTO: userA nunca recebe segredos GM, chumbo, fog, seed ou DC
      const jsonR3A = JSON.stringify(viewR3A);
      expect(jsonR3A).not.toContain("crypt-lead-vault-secret");
      expect(jsonR3A).not.toContain("crypt-fog-hidden-stalker");
      expect(jsonR3A).not.toContain("Ossuário oculto");
      expect(jsonR3A).not.toContain("lastGmAudit");
      expect(jsonR3A).not.toContain("purifyLedgersByCastId");
      expect(viewR3A.progress.exploration?.utilitySpells?.pendingRolls[0]?.dc).toBeUndefined();
      expect(viewR3A.progress.exploration?.utilitySpells?.pendingRolls[0]?.binding).toBeUndefined();

      // Auditoria de privacidade DTO entre contas: userB NÃO vê Detect Magic nem roll privado de userA!
      expect(
        Object.keys(viewR3B.progress.exploration?.utilitySpells?.activeDetectMagicByHero ?? {}),
      ).toHaveLength(0);
      expect(viewR3B.progress.exploration?.utilitySpells?.pendingRolls ?? []).toHaveLength(0);
      expect(
        (viewR3B.progress.exploration?.utilitySpells?.journal ?? []).some(
          (j) => j.actorHeroId === heroA.id && j.spellId === "detect-magic",
        ),
      ).toBe(false);

      // 4) ACL entre contas: userB tenta resolver roll de userA -> denied genérico
      const dmRollId = viewR3A.progress.exploration!.utilitySpells!.pendingRolls[0]!.id;
      await expect(
        exec(userB, {
          type: "utility-resolve-roll",
          rollRequestId: dmRollId,
          expectedRollVersion: 1,
        }),
      ).rejects.toMatchObject({ code: "denied" });

      // userA resolve sua própria rolagem de Identificar Magia + replay idempotente sem re-rolar
      const rollKey = randomUUID();
      const rollReceipt = await exec(
        userA,
        { type: "utility-resolve-roll", rollRequestId: dmRollId, expectedRollVersion: 1 },
        rollKey,
      );
      const afterDmRollA = await store.readCampaign(userA, campaignId);
      const resolvedRoll = afterDmRollA.progress.exploration!.utilitySpells!.resolvedRolls.find(
        (r) => r.id === dmRollId,
      )!;
      expect(resolvedRoll.status).toBe("resolved");
      const firstTotal = resolvedRoll.result!.total;

      // Replay com a MESMA requestKey devolve o mesmo recibo sem alterar revisão nem re-rolar
      const rollReplay = await store.executeCampaign(userA, {
        campaignId,
        sessionId: rollReceipt.sessionId,
        expectedRevision: rollReceipt.revision - 1,
        key: rollKey,
        command: {
          type: "utility-resolve-roll",
          rollRequestId: dmRollId,
          expectedRollVersion: 1,
        },
      });
      expect(rollReplay).toEqual(rollReceipt);

      // Segunda chamada com NOVA requestKey para o mesmo roll já resolvido -> no-op sem re-rolar!
      await exec(userA, {
        type: "utility-resolve-roll",
        rollRequestId: dmRollId,
      });
      const afterSecondTryA = await store.readCampaign(userA, campaignId);
      expect(
        afterSecondTryA.progress.exploration!.utilitySpells!.resolvedRolls.find(
          (r) => r.id === dmRollId,
        )?.result?.total,
      ).toBe(firstTotal);

      // 5) Ler Magias: userA inicia, decifra laje (+60s) e seu próprio pergaminho, mas NÃO o de userB
      await exec(userA, { type: "utility-read-magic-start" });
      await exec(userA, {
        type: "utility-read-magic-evaluate",
        inscriptionId: "crypt-rite-slab-inscription",
      });
      await exec(userA, {
        type: "utility-read-magic-evaluate",
        inscriptionId: `own-bag-scroll:${heroA.id}:scroll-arcane-fireball-cl5`,
      });
      await expect(
        exec(userA, {
          type: "utility-read-magic-evaluate",
          inscriptionId: `own-bag-scroll:${heroB.id}:scroll-divine-cure-light-wounds-cl1`,
        }),
      ).rejects.toMatchObject({ code: "invalid" });

      const afterRmA = await store.readCampaign(userA, campaignId);
      const afterRmB = await store.readCampaign(userB, campaignId);
      expect(afterRmA.progress.exploration?.utilitySpells?.knownInscriptionsByHero[heroA.id]).toContain(
        "crypt-rite-slab-inscription",
      );
      // userB não recebe inscrições/estado de Ler Magias de userA
      expect(
        Object.keys(afterRmB.progress.exploration?.utilitySpells?.activeReadMagicByHero ?? {}),
      ).toHaveLength(0);
      expect(
        afterRmB.progress.exploration?.utilitySpells?.knownInscriptionsByHero[heroA.id],
      ).toBeUndefined();

      // 6) Purificar Alimentos no Aqueduto (ch09-passagem-inundada:aqueduct-arrival)
      await moveToScene("ch09-passagem-inundada", "aqueduct-arrival");
      const clockBeforePurify = (await store.readCampaign(userB, campaignId)).progress.journeyClock!
        .elapsedSeconds;

      // 6a) Tonel sem volume -> fluxo manual honesto, ZERO slot gasto para userB, ZERO avanço no relógio
      await exec(userB, {
        type: "utility-purify-food",
        targetId: "aqueduct-unmodeled-barrel",
      });
      const afterManualB = await store.readCampaign(userB, campaignId);
      expect(afterManualB.progress.journeyClock?.elapsedSeconds).toBe(clockBeforePurify);
      expect(afterManualB.progress.partyVitals?.[heroB.id]?.spentPreparedEntryIds ?? []).toHaveLength(0);

      // 6b) Água limpa/desconhecida na mochila própria -> fluxo manual honesto sem gastar slot nem avançar relógio!
      await exec(userB, {
        type: "utility-purify-food",
        targetId: `own-bag-supply:${heroB.id}:rations`,
      });
      const afterCleanOwnB = await store.readCampaign(userB, campaignId);
      expect(afterCleanOwnB.progress.journeyClock?.elapsedSeconds).toBe(clockBeforePurify);
      expect(afterCleanOwnB.progress.partyVitals?.[heroB.id]?.spentPreparedEntryIds ?? []).toHaveLength(0);

      // 6c) Reservatório 10 cu. ft. com allowPartialVolume -> Druida NC 8 purifica 8 cu. ft., gasta 1 slot, +6s,
      //     e em seguida trata legalmente os 2 cu. ft. restantes sem bloqueio indevido!
      await exec(userB, {
        type: "utility-purify-food",
        targetId: "aqueduct-contaminated-basin",
        allowPartialVolume: true,
      });
      const afterPartialB = await store.readCampaign(userB, campaignId);
      expect(afterPartialB.progress.journeyClock?.elapsedSeconds).toBe(clockBeforePurify + 6);
      expect(afterPartialB.progress.partyVitals?.[heroB.id]?.spentPreparedEntryIds).toHaveLength(1);
      expect(
        afterPartialB.progress.exploration?.utilitySpells?.purifiedTargetsByKey[
          "ch09-passagem-inundada:aqueduct-arrival::aqueduct-contaminated-basin"
        ]?.purifiedVolumeCubicFeet,
      ).toBe(8);
      expect(
        afterPartialB.progress.exploration?.utilitySpells?.purifiedTargetsByKey[
          "ch09-passagem-inundada:aqueduct-arrival::aqueduct-contaminated-basin"
        ]?.remainingUntreatedCubicFeet,
      ).toBe(2);

      // Segunda conjuração legal trata os 2 cu. ft. restantes -> total 10, restante 0
      await exec(userB, {
        type: "utility-purify-food",
        targetId: "aqueduct-contaminated-basin",
      });
      const afterRemainingB = await store.readCampaign(userB, campaignId);
      expect(afterRemainingB.progress.journeyClock?.elapsedSeconds).toBe(clockBeforePurify + 12);
      expect(afterRemainingB.progress.partyVitals?.[heroB.id]?.spentPreparedEntryIds).toHaveLength(2);
      expect(
        afterRemainingB.progress.exploration?.utilitySpells?.purifiedTargetsByKey[
          "ch09-passagem-inundada:aqueduct-arrival::aqueduct-contaminated-basin"
        ]?.purifiedVolumeCubicFeet,
      ).toBe(10);
      expect(
        afterRemainingB.progress.exploration?.utilitySpells?.purifiedTargetsByKey[
          "ch09-passagem-inundada:aqueduct-arrival::aqueduct-contaminated-basin"
        ]?.remainingUntreatedCubicFeet,
      ).toBe(0);

      // 6d) Regressão 3 em Postgres: purificação de suprimento privado de userA mantém DTO utilitySpells de userB IDÊNTICO!
      const viewBBeforePrivate = await store.readCampaign(userB, campaignId);
      const [rowPrePriv] = await db
        .select()
        .from(schema.campaign)
        .where(eq(schema.campaign.id, campaignId));
      const membersPrePriv = await db
        .select()
        .from(schema.campaignMember)
        .where(eq(schema.campaignMember.campaignId, campaignId));
      const fullPrePriv = rules.restore(rowPrePriv!.snapshot, rowPrePriv!.revision, membersPrePriv);
      const ownWaterskinId = `own-bag-supply:${heroA.id}:waterskin`;
      const withContamA = recordAuthoritativeOwnSupplyContamination(
        fullPrePriv,
        {
          heroId: heroA.id,
          targetId: ownWaterskinId,
          contaminations: ["contaminated"],
          sourceReasonPt: "Contaminação de teste sintético",
        },
        "2026-12-26T20:10:00.000Z",
      );
      await db
        .update(schema.campaign)
        .set({ snapshot: rules.snapshot(withContamA), revision: withContamA.revision })
        .where(eq(schema.campaign.id, campaignId));

      await exec(userA, {
        type: "utility-purify-food",
        targetId: ownWaterskinId,
      });

      const viewBAfterPrivate = await store.readCampaign(userB, campaignId);
      expect(viewBAfterPrivate.progress.exploration?.utilitySpells).toEqual(
        viewBBeforePrivate.progress.exploration?.utilitySpells,
      );
      expect(JSON.stringify(viewBAfterPrivate.progress.exploration?.utilitySpells)).not.toContain(
        ownWaterskinId,
      );

      // userA enxerga seu próprio odre purificado
      const viewAAfterPrivate = await store.readCampaign(userA, campaignId);
      expect(
        Object.values(
          viewAAfterPrivate.progress.exploration?.utilitySpells?.purifiedTargetsByKey ?? {},
        ).some((r) => r.targetId === ownWaterskinId),
      ).toBe(true);

      // 6e) Água profana retida (RM + Vontade): userA gasta exatamente 1 slot; ledger privado jamais vaza
      const spentBeforeUnholy =
        (await store.readCampaign(userA, campaignId)).progress.partyVitals?.[heroA.id]
          ?.spentPreparedEntryIds?.length ?? 0;
      await exec(userA, {
        type: "utility-purify-food",
        targetId: "aqueduct-unholy-vial-cultist",
      });
      const afterUnholyCastA = await store.readCampaign(userA, campaignId);
      expect(
        afterUnholyCastA.progress.partyVitals?.[heroA.id]?.spentPreparedEntryIds?.length,
      ).toBe(spentBeforeUnholy + 1);
      expect(JSON.stringify(afterUnholyCastA)).not.toContain("purifyLedgersByCastId");

      // userB não pode resolver a rolagem de RM de userA
      const srRoll = afterUnholyCastA.progress.exploration!.utilitySpells!.pendingRolls[0]!;
      await expect(
        exec(userB, { type: "utility-resolve-roll", rollRequestId: srRoll.id }),
      ).rejects.toMatchObject({ code: "denied" });

      // userA resolve RM (e Vontade, se RM passar) sem gastar nenhum slot adicional!
      await exec(userA, { type: "utility-resolve-roll", rollRequestId: srRoll.id });
      const midUnholyA = await store.readCampaign(userA, campaignId);
      if ((midUnholyA.progress.exploration?.utilitySpells?.pendingRolls?.length ?? 0) > 0) {
        const willRoll = midUnholyA.progress.exploration!.utilitySpells!.pendingRolls[0]!;
        await exec(userA, { type: "utility-resolve-roll", rollRequestId: willRoll.id });
      }
      const finalUnholyA = await store.readCampaign(userA, campaignId);
      expect(
        finalUnholyA.progress.partyVitals?.[heroA.id]?.spentPreparedEntryIds?.length,
      ).toBe(spentBeforeUnholy + 1);
      expect(finalUnholyA.progress.exploration?.utilitySpells?.pendingRolls ?? []).toHaveLength(0);

      // 7) Reload direto do Postgres confirma que slots gastos jamais são recompostos e fichas globais estão intocadas
      const [dbRow] = await db
        .select()
        .from(schema.campaign)
        .where(eq(schema.campaign.id, campaignId));
      const dbMembers = await db
        .select()
        .from(schema.campaignMember)
        .where(eq(schema.campaignMember.campaignId, campaignId));
      const restored = rules.restore(dbRow!.snapshot, dbRow!.revision, dbMembers);
      expect(restored.partyVitals?.[heroA.id]?.spentPreparedEntryIds?.length).toBe(
        spentBeforeUnholy + 1,
      );
      expect(restored.partyVitals?.[heroB.id]?.spentPreparedEntryIds).toHaveLength(2);
      expect(restored.exploration?.utilitySpells?.knownInscriptionsByHero[heroA.id]).toContain(
        "crypt-rite-slab-inscription",
      );

      // Fichas globais em `character` 100% intocadas!
      const [globalA] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, clericCharId));
      const [globalB] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, druidCharId));
      expect(globalA!.build.bag).toEqual([
        "spell-component-pouch",
        "waterskin",
        "scroll-arcane-fireball-cl5",
      ]);
      expect(globalB!.build.bag).toEqual([
        "crystal-prism",
        "rations",
        "scroll-divine-cure-light-wounds-cl1",
      ]);
    });

    test("Detectar Veneno Story Co-op PG: fato privado autoritativo, positivo/negativo, ACL, CAS, recibo e reload", async()=>{
      // Distinct synthetic global builds: this test does not depend on the preceding campaign.
      const poisonInstance="qa-poison-private-water",cleanInstance="qa-clean-private-water";
      const buildA:CharacterBuild={...generateCharacter({level:13,classId:"cleric",seed:5281}),id:randomUUID(),ownerId:userA,name:"Clérigo QA veneno",
        alignment:"NB",deityId:"pelor",domains:["domain:sun","domain:good"],bag:["waterskin","waterskin"],
        inventoryInstances:[poisonInstance,cleanInstance].map(instanceId=>({instanceId,itemId:"waterskin",quantity:1,identified:true,origin:"starting" as const,rulesVersion:"srd-3.5-v1" as const})),
        grimoire:{preparedSpells:{"0":["detect-poison","detect-poison"]}}};
      const buildB:CharacterBuild={...generateCharacter({level:8,classId:"druid",seed:5282}),id:randomUUID(),ownerId:userB,name:"Druida QA veneno",
        grimoire:{preparedSpells:{"0":["detect-poison"]}}};
      await db.insert(schema.character).values([buildA,buildB].map(build=>({id:build.id,ownerId:build.ownerId!,name:build.name,raceId:build.raceId,classId:build.classId,level:build.level,xp:build.xp,build})));
      const campaignId=await store.createCampaign(userA,randomUUID(),{characterId:buildA.id},{version:1,difficulty:"adventurer",startingLevel:13},{title:"Valdória QA Detectar Veneno",alias:"ClerigoVenenoQA"});
      const exec=async(actor:string,command:Parameters<typeof store.executeCampaign>[1]["command"],key=randomUUID())=>{
        const row=(await store.myCampaigns(actor)).find(r=>r.id===campaignId)!;
        return store.executeCampaign(actor,{campaignId,sessionId:row.sessionId,expectedRevision:row.revision,key,command});
      };
      await exec(userA,{type:"invite",userId:userB});
      const inv=(await store.myCampaigns(userB)).find(r=>r.id===campaignId)!;
      await store.executeCampaign(userB,{campaignId,sessionId:null,expectedRevision:inv.revision,key:randomUUID(),command:{type:"accept",inviteId:inv.inviteId!,characterId:buildB.id}});
      await exec(userA,{type:"open"});await exec(userB,{type:"join"});await exec(userA,{type:"roster",userIds:[userA,userB]});
      await exec(userA,{type:"advance"});await exec(userA,{type:"advance"});
      const restore=async()=>{
        const [row]=await db.select().from(schema.campaign).where(eq(schema.campaign.id,campaignId));
        const members=await db.select().from(schema.campaignMember).where(eq(schema.campaignMember.campaignId,campaignId));
        return rules.restore(row!.snapshot,row!.revision,members);
      };
      const initial=await restore(),heroA=initial.party.find(h=>h.ownerId===userA)!,heroB=initial.party.find(h=>h.ownerId===userB)!;
      const positive=`own-supply:${heroA.id}:${poisonInstance}`,negative=`own-supply:${heroA.id}:${cleanInstance}`;
      const chapterId="ch09-passagem-inundada",stageId="aqueduct-arrival";
      const priorIds=VALDORIA_CHAPTERS.slice(0,VALDORIA_CHAPTERS.findIndex(c=>c.id===chapterId)).map(c=>c.id);
      const claimAt="2026-12-28T01:00:00.000Z";
      const scene={...initial,phase:"chapter_scene" as const,activeChapterId:chapterId,activeCombat:null,activeCombatVision:null,checkpoint:null,
        completedChapterIds:priorIds,claimedRewards:Object.fromEntries(priorIds.map(id=>[id,{chapterId:id,grantedAt:claimAt,storyXpEach:0,milestoneTitle:"QA sintético",clueItems:[]}])),
        journeys:{...(initial.journeys??{}),[chapterId]:{chapterId,stageId,completed:false,completedStageIds:[],choices:{},events:[],encounterAttempts:{},rewards:{}}},revision:initial.revision+1};
      // GM-authorized fixture facts only; all actual casts and receipts use executeCampaign.
      const marked=recordAuthoritativeOwnSupplyContamination(recordAuthoritativeOwnSupplyContamination(scene,{heroId:heroA.id,targetId:positive,contaminations:["poisoned"]},claimAt),{heroId:heroA.id,targetId:negative,contaminations:[]},claimAt);
      await db.update(schema.campaign).set({snapshot:rules.snapshot(marked),revision:marked.revision}).where(eq(schema.campaign.id,campaignId));
      const option=(current:Awaited<ReturnType<typeof restore>>,heroId:string)=>listExplorationUtilitySpellOptions(current,heroId).find(o=>o.spellId==="detect-poison")!.preparedEntryId;
      const before=await restore(),firstId=option(before,heroA.id),peerId=option(before,heroB.id),clock=before.journeyClock!.elapsedSeconds;
      expect(firstId).not.toBe(peerId);
      const cast=(preparedEntryId:string,targetId:string)=>({type:"utility-detect-poison" as const,preparedEntryId,targetId});
      await expect(exec(userB,cast(firstId,positive))).rejects.toMatchObject({code:"invalid"});
      await expect(exec(userB,cast(peerId,positive))).rejects.toMatchObject({code:"invalid"});
      const denied=await restore();expect(denied.revision).toBe(before.revision);expect(denied.journeyClock?.elapsedSeconds).toBe(clock);
      expect(denied.partyVitals?.[heroB.id]?.spentPreparedEntryIds??[]).toHaveLength(0);
      const row=(await store.myCampaigns(userA)).find(r=>r.id===campaignId)!;
      const key=randomUUID(),command=cast(firstId,positive);
      const request={campaignId,sessionId:row.sessionId,expectedRevision:row.revision,key,command};
      const receipt=await store.executeCampaign(userA,request);
      expect(await store.executeCampaign(userA,request)).toEqual(receipt);
      const first=await restore();expect(first.partyVitals?.[heroA.id]?.spentPreparedEntryIds).toEqual([firstId]);
      expect(first.journeyClock?.elapsedSeconds).toBe(clock+6);
      const ownerPositive=await store.readCampaign(userA,campaignId),peerPositive=await store.readCampaign(userB,campaignId);
      expect(ownerPositive.progress.exploration?.utilitySpells?.journal.filter(j=>j.spellId==="detect-poison")).toHaveLength(1);
      expect(JSON.stringify(ownerPositive.progress.exploration?.utilitySpells?.journal)).toContain("Presença de veneno");
      expect(JSON.stringify(peerPositive)).not.toContain(positive);expect(JSON.stringify(peerPositive)).not.toContain(negative);
      expect(JSON.stringify(peerPositive)).not.toContain("Presença de veneno");
      expect(JSON.stringify(peerPositive.progress.journeyResources)).not.toContain("r1v2[");
      await expect(exec(userA,command)).rejects.toMatchObject({code:"invalid"});
      const secondId=option(first,heroA.id);expect(secondId).not.toBe(firstId);
      await expect(store.executeCampaign(userA,{...request,key:randomUUID(),command:cast(secondId,negative)})).rejects.toMatchObject({code:"conflict"});
      await exec(userA,cast(secondId,negative));
      const reloaded=await restore();expect(reloaded.partyVitals?.[heroA.id]?.spentPreparedEntryIds).toEqual([firstId,secondId]);
      expect(reloaded.partyVitals?.[heroB.id]?.spentPreparedEntryIds??[]).toHaveLength(0);
      expect(reloaded.journeyClock?.elapsedSeconds).toBe(clock+12);
      expect(reloaded.exploration?.utilitySpells?.journal.filter(j=>j.spellId==="detect-poison")).toHaveLength(2);
      expect(reloaded.journeyResources?.ledger.filter(e=>e.key.startsWith("r1-util:dp-cast:"))).toHaveLength(2);
      const ownerNegative=await store.readCampaign(userA,campaignId),peerNegative=await store.readCampaign(userB,campaignId);
      expect(JSON.stringify(ownerNegative.progress.exploration?.utilitySpells?.journal)).toContain("Nenhum veneno detectado");
      expect(JSON.stringify(peerNegative)).not.toContain(positive);expect(JSON.stringify(peerNegative)).not.toContain(negative);
      expect(JSON.stringify(peerNegative)).not.toContain("Nenhum veneno detectado");
      expect(JSON.stringify(peerNegative)).not.toContain("Presença de veneno");
      const [globalA]=await db.select().from(schema.character).where(eq(schema.character.id,buildA.id));
      expect(globalA!.build.inventoryInstances).toEqual(buildA.inventoryInstances);
      expect(globalA!.build.grimoire).toEqual(buildA.grimoire);
    });
  },
);
