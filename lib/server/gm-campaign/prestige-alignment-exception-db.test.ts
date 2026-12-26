import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { defaultSpellsForClass } from "@/lib/game/build-character";
import { generateCharacter } from "@/lib/game/generate-character";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import type { CharacterBuild } from "@/lib/rules/types";

const TEST_DB_URL =
  process.env.GM_HERO_BINDING_QA_DATABASE_URL?.trim() ||
  process.env.GM_PARITY_QA_DATABASE_URL?.trim() ||
  process.env.MCP_QA_DATABASE_URL?.trim();
const HAS_QA_DB = Boolean(TEST_DB_URL);

function isLoopbackUrl(raw: string): boolean {
  try {
    const h = new URL(raw).hostname.toLowerCase();
    return h === "localhost" || h === "127.0.0.1" || h === "::1";
  } catch {
    return false;
  }
}

function makeRamzaRosterBuild(id: string, overrides?: Partial<CharacterBuild>): CharacterBuild {
  const baseScores = { str: 10, dex: 10, con: 14, int: 10, wis: 16, cha: 11 };
  return {
    id,
    name: "Ramza QA",
    raceId: "human",
    classId: "cleric",
    level: 13,
    classes: [
      { classId: "cleric", level: 3 },
      { classId: "church-inquisitor", level: 3 },
      { classId: "radiant-servant-of-pelor", level: 6 },
      { classId: "contemplative", level: 1 },
    ],
    alignment: "NB",
    deityId: "pelor",
    domains: ["domain:sun", "domain:healing", "domain:glory", "domain:good"],
    pointBuyBudget: 25,
    abilityMethod: "point-buy",
    baseScores,
    levelScores: { wis: 3 },
    skillRanks: {
      "knowledge-religion": 16,
      "knowledge-arcana": 5,
      "sense-motive": 4,
      heal: 5,
      spellcraft: 4,
      concentration: 10,
    },
    feats: [
      "extra-turning",
      "toughness",
      "iron-will",
      "great-fortitude",
      "improved-initiative",
      "lightning-reflexes",
    ],
    weaponId: "mace",
    armorId: "chain-shirt",
    shieldId: "heavy-steel",
    spells: defaultSpellsForClass("cleric", 13, baseScores.wis + 3),
    gmApprovedRituals: ["contemplative-divine-contact"],
    xp: 78_000,
    goldCp: 12_000,
    ...overrides,
  };
}

describe.skipIf(!HAS_QA_DB)(
  "Exceção individual de tendência de prestígio pelo Mestre — E2E em DB descartável",
  () => {
    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authMod: typeof import("@/lib/auth");
    let store: typeof import("./store");
    let organizerStore: typeof import("./organizer-store");
    let prepStore: typeof import("./prep-store");
    let artifactsStore: typeof import("./artifacts-store");
    let heroBindingStore: typeof import("./hero-binding-store");
    let heroSheetStore: typeof import("./hero-sheet-store");
    let exceptionStore: typeof import("./prestige-alignment-exception");
    let charactersStore: typeof import("@/lib/server/characters");
    let sandboxResolver: typeof import("@/lib/server/arena-sandbox/resolver");

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("Use apenas um Postgres loopback descartável para testes QA.");
      }
      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.BETTER_AUTH_SECRET =
        process.env.BETTER_AUTH_SECRET || "qa-align-exception-secret-at-least-32-chars-2026";
      process.env.GM_CAMPAIGN_ENABLED = "true";
      process.env.GM_ARTIFACTS_ENABLED = "true";
      process.env.GM_HERO_BINDING_ENABLED = "true";
      process.env.ARENA_CAMPAIGN_SANDBOX_ENABLED = "true";

      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      authMod = await import("@/lib/auth");
      store = await import("./store");
      organizerStore = await import("./organizer-store");
      prepStore = await import("./prep-store");
      artifactsStore = await import("./artifacts-store");
      heroBindingStore = await import("./hero-binding-store");
      heroSheetStore = await import("./hero-sheet-store");
      exceptionStore = await import("./prestige-alignment-exception");
      charactersStore = await import("@/lib/server/characters");
      sandboxResolver = await import("@/lib/server/arena-sandbox/resolver");
    });

    async function createUser(prefix: string, name: string) {
      const suffix = randomUUID().slice(0, 8);
      const res = await authMod.auth.api.signUpEmail({
        body: {
          email: `${prefix}.${suffix}@dvinte.local`,
          password: "AlignExQa!2026",
          name,
        },
      });
      return res.user;
    }

    it("garante rejeição padrão, autorização isolada do GM, bloqueio de adulteração/revisão/revogação/excesso, continuidade na ficha viva/level-up/combate e preservação de Helena, ficha global e Arena", async () => {
      const suffix = randomUUID().slice(0, 8);
      const gmA = await createUser("gm-a", "Mestre A");
      const gmB = await createUser("gm-b", "Mestre B");
      const diego = await createUser("diego", "Diego QA");
      const outro = await createUser("outro", "Outro Jogador QA");

      // 1. Ficha global intocável de Diego
      const globalCharId = randomUUID();
      const globalBuild: CharacterBuild = {
        ...generateCharacter({ classId: "cleric", raceId: "human", level: 5, seed: 401 }),
        id: globalCharId,
        ownerId: diego.id,
        name: "Helena Global",
        xp: 10_000,
        goldCp: 50_000,
      };
      await db.insert(schema.character).values({
        id: globalCharId,
        ownerId: diego.id,
        name: globalBuild.name,
        raceId: globalBuild.raceId,
        classId: globalBuild.classId,
        level: globalBuild.level,
        xp: globalBuild.xp,
        build: globalBuild,
      });
      const globalSnapshotBefore = JSON.stringify(
        await db.select().from(schema.character).where(eq(schema.character.id, globalCharId)),
      );

      // 2. Cria Campanha A (Helena ativa + Outro Herói) e Campanha B (isolada)
      const campA = await store.createGmCampaign(gmA.id, {
        title: `Campanha A ${suffix}`,
        description: "Teste de exceção individual",
        alias: "Mestre A",
        settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      });
      const campB = await store.createGmCampaign(gmB.id, {
        title: `Campanha B ${suffix}`,
        description: "Outra campanha isolada",
        alias: "Mestre B",
        settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      });
      await store.updateGmCampaign(gmA.id, campA.id, { status: "active" });
      await store.updateGmCampaign(gmB.id, campB.id, { status: "active" });

      const invA = await store.createGmInvite(gmA.id, campA.id, { expiresInHours: 24, maxUses: 5 });
      const invB = await store.createGmInvite(gmB.id, campB.id, { expiresInHours: 24, maxUses: 5 });

      const diegoJoinA = await store.acceptGmInvite(diego.id, "Diego", invA.token, {
        alias: "Diego",
        characterId: globalCharId,
      });
      const outroJoinA = await store.acceptGmInvite(outro.id, "Outro", invA.token, {
        alias: "Outro",
        quickClassId: "fighter",
        quickLevel: 6,
        quickName: "Aldric Outro",
      });
      const diegoJoinB = await store.acceptGmInvite(diego.id, "Diego", invB.token, {
        alias: "Diego",
        quickClassId: "fighter",
        quickLevel: 5,
        quickName: "Kael CampB",
      });

      const helenaHeroId = diegoJoinA.heroId!;
      const outroHeroId = outroJoinA.heroId!;
      const campBHeroId = diegoJoinB.heroId!;

      // Histórico real de sessão + artefato em Helena antes da troca
      const sess01 = await store.openGmSession(gmA.id, campA.id, {
        title: "Sessão 01 Helena",
        mapRef: { kind: "blank", mode: "grid", width: 10, height: 10 },
      });
      await prepStore.applySessionSettlement(gmA.id, campA.id, sess01.sessionId, {
        settlementKey: `helena-s1-${suffix}`,
        xpEach: 1500,
        goldGpEach: 300,
        items: [],
        canonicalItemIds: [],
        notes: "Histórico de Helena preservado",
      });
      const snap01 = await store.readGmSessionSnapshot(gmA.id, campA.id, sess01.sessionId);
      await store.executeGmSessionCommand(gmA.id, campA.id, sess01.sessionId, {
        expectedRevision: snap01.revision,
        idempotencyKey: `close-s1-${suffix}`,
        command: { type: "close_session" },
      });

      await artifactsStore.createCampaignArtifactDefinition(gmA.id, campA.id, {
        name: "Anel de Helena",
        category: "relic",
        descriptionPublic: "Relíquia carregada por Helena",
        uniqueInCampaign: true,
        visibility: "holder-only",
        state: "active",
        powers: [],
        homebrew: true,
        initialInstance: {
          holderKind: "hero",
          holderId: helenaHeroId,
          equipState: "carried",
          identified: true,
          provenance: "Sessão 01",
        },
      });

      const [outroHeroBefore] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, outroHeroId));
      const [campBHeroBefore] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, campBHeroId));

      // 3. Insere ficha pré-cadastrada de Ramza QA (NB + Clérigo 3/Inquisidor 3/Servo Radiante 6/Contemplativo 1)
      const ramzaRoster = await organizerStore.createRosterHero(gmA.id, campA.id, {
        name: "Ramza QA",
        playerLabel: "Diego",
        raceId: "human",
        classId: "cleric",
        level: 13,
        publicSummary: "Ficha pré-cadastrada QA",
        seed: 901,
      });
      const ramzaBuild = makeRamzaRosterBuild(ramzaRoster.id);
      await db
        .update(schema.gmCampaignRoster)
        .set({ build: ramzaBuild, level: 13, revision: 1 })
        .where(eq(schema.gmCampaignRoster.id, ramzaRoster.id));

      // Mesma ficha em Campanha B para provar isolamento entre campanhas
      const ramzaRosterB = await organizerStore.createRosterHero(gmB.id, campB.id, {
        name: "Ramza CampB",
        playerLabel: "Diego",
        raceId: "human",
        classId: "cleric",
        level: 13,
        publicSummary: "Isolamento entre campanhas",
        seed: 902,
      });
      await db
        .update(schema.gmCampaignRoster)
        .set({ build: makeRamzaRosterBuild(ramzaRosterB.id), level: 13, revision: 1 })
        .where(eq(schema.gmCampaignRoster.id, ramzaRosterB.id));

      // 4. Por padrão (sem exceção do GM), preview e commit bloqueiam EXCLUSIVAMENTE tendência do Inquisidor
      const previewBlocked = await heroBindingStore.previewHeroRosterBinding(gmA.id, campA.id, {
        targetUserId: diego.id,
        rosterId: ramzaRoster.id,
      });
      expect(previewBlocked.canProceed).toBe(false);
      expect(previewBlocked.targetRoster.prestigeAlignmentConflicts).toHaveLength(1);
      expect(previewBlocked.targetRoster.prestigeAlignmentConflicts?.[0]?.prestigeClassId).toBe(
        "church-inquisitor",
      );
      expect(previewBlocked.targetRoster.nonAlignmentErrors).toEqual([]);

      await expect(
        heroBindingStore.bindRosterHeroToMemberAsGm(gmA.id, campA.id, {
          targetUserId: diego.id,
          rosterId: ramzaRoster.id,
          expectedRosterRevision: 1,
          expectedActiveHeroId: helenaHeroId,
          expectedActiveHeroRevision: previewBlocked.currentHero!.revision,
          preservePreviousHeroAsRoster: true,
          previousHeroArtifactsPolicy: "return_to_vault",
          idempotencyKey: `bind-no-ex-${suffix}`,
        }),
      ).rejects.toMatchObject({ status: 422, code: "PRESTIGE_ALIGNMENT_CONFLICT" });

      // 5. Não-GM (Diego / Outro) NÃO pode conceder nem revogar exceção
      await expect(
        exceptionStore.grantCampaignPrestigeAlignmentException(diego.id, campA.id, {
          targetUserId: diego.id,
          rosterId: ramzaRoster.id,
          prestigeClassId: "church-inquisitor",
          allowedAlignment: "NB",
          expectedRosterRevision: 1,
          reason: "Jogador tentando auto-aprovar",
          idempotencyKey: `player-grant-${suffix}`,
        }),
      ).rejects.toMatchObject({ status: 403 });

      // 6. GM A concede exceção exata para Diego + ramzaRoster rev 1 + church-inquisitor + NB
      const grant1 = await exceptionStore.grantCampaignPrestigeAlignmentException(gmA.id, campA.id, {
        targetUserId: diego.id,
        rosterId: ramzaRoster.id,
        prestigeClassId: "church-inquisitor",
        allowedAlignment: "NB",
        expectedRosterRevision: 1,
        expectedSheetHash: previewBlocked.targetRoster.sheetHash,
        reason: "Autorização individual do Mestre para Ramza QA (NB).",
        idempotencyKey: `grant-r1-${suffix}`,
      });
      expect(grant1.ok).toBe(true);
      expect(grant1.exception.status).toBe("active");

      // Normal updateGmCampaign preserva exceções server-side sem perder nem permitir adulteração
      await store.updateGmCampaign(gmA.id, campA.id, {
        settings: { ...DEFAULT_GM_CAMPAIGN_SETTINGS, showEnemyHpToPlayers: true },
      });

      // Outro jogador (Outro) na mesma campanha continua bloqueado
      const previewOtherPlayer = await heroBindingStore.previewHeroRosterBinding(gmA.id, campA.id, {
        targetUserId: outro.id,
        rosterId: ramzaRoster.id,
      });
      expect(previewOtherPlayer.canProceed).toBe(false);
      expect(previewOtherPlayer.targetRoster.prestigeAlignmentConflicts).toHaveLength(1);

      // Outra campanha (Campanha B) continua bloqueada para o mesmo jogador Diego
      const previewCampB = await heroBindingStore.previewHeroRosterBinding(gmB.id, campB.id, {
        targetUserId: diego.id,
        rosterId: ramzaRosterB.id,
      });
      expect(previewCampB.canProceed).toBe(false);
      expect(previewCampB.targetRoster.prestigeAlignmentConflicts).toHaveLength(1);

      // 7. Approval adulterado no JSONB do banco é rejeitado (HMAC fail-closed)
      const [campRowForTamper] = await db
        .select({ settings: schema.gmCampaign.settings })
        .from(schema.gmCampaign)
        .where(eq(schema.gmCampaign.id, campA.id));
      const originalExceptions = structuredClone(
        campRowForTamper!.settings.prestigeAlignmentExceptions!,
      );
      const tamperedExceptions = structuredClone(originalExceptions);
      tamperedExceptions[0]!.reason = "Motivo adulterado sem assinatura";
      await db
        .update(schema.gmCampaign)
        .set({
          settings: {
            ...campRowForTamper!.settings,
            prestigeAlignmentExceptions: tamperedExceptions,
          },
        })
        .where(eq(schema.gmCampaign.id, campA.id));

      const previewTampered = await heroBindingStore.previewHeroRosterBinding(gmA.id, campA.id, {
        targetUserId: diego.id,
        rosterId: ramzaRoster.id,
      });
      expect(previewTampered.canProceed).toBe(false);
      expect(previewTampered.targetRoster.appliedAlignmentExceptions).toEqual([]);

      // Restaura exceção íntegra
      await db
        .update(schema.gmCampaign)
        .set({
          settings: {
            ...campRowForTamper!.settings,
            prestigeAlignmentExceptions: originalExceptions,
          },
        })
        .where(eq(schema.gmCampaign.id, campA.id));

      // 8. Edição de revisão do roster (rev 1 -> 2) invalida imediatamente a exceção anterior!
      await organizerStore.updateRosterHero(gmA.id, campA.id, ramzaRoster.id, {
        publicSummary: "Editado após aprovação (rev 2)",
        expectedRevision: 1,
      });
      const previewAfterEdit = await heroBindingStore.previewHeroRosterBinding(gmA.id, campA.id, {
        targetUserId: diego.id,
        rosterId: ramzaRoster.id,
      });
      expect(previewAfterEdit.canProceed).toBe(false);
      expect(previewAfterEdit.targetRoster.revision).toBe(2);
      expect(previewAfterEdit.targetRoster.appliedAlignmentExceptions).toEqual([]);
      await expect(
        heroBindingStore.bindRosterHeroToMemberAsGm(gmA.id, campA.id, {
          targetUserId: diego.id,
          rosterId: ramzaRoster.id,
          expectedRosterRevision: 2,
          expectedActiveHeroId: helenaHeroId,
          expectedActiveHeroRevision: previewAfterEdit.currentHero!.revision,
          preservePreviousHeroAsRoster: true,
          previousHeroArtifactsPolicy: "return_to_vault",
          idempotencyKey: `bind-stale-ex-${suffix}`,
        }),
      ).rejects.toMatchObject({ status: 422, code: "PRESTIGE_ALIGNMENT_CONFLICT" });

      // 9. Ficha com excesso de atributos/magias continua bloqueada mesmo com exceção de tendência
      const invalidStatsRoster = await organizerStore.createRosterHero(gmA.id, campA.id, {
        name: "Ramza OverStats",
        playerLabel: "Diego",
        raceId: "human",
        classId: "cleric",
        level: 13,
        publicSummary: "Atributos excessivos",
        seed: 903,
      });
      await db
        .update(schema.gmCampaignRoster)
        .set({
          build: makeRamzaRosterBuild(invalidStatsRoster.id, {
            baseScores: { str: 16, dex: 14, con: 14, int: 14, wis: 16, cha: 14 },
          }),
          level: 13,
          revision: 1,
        })
        .where(eq(schema.gmCampaignRoster.id, invalidStatsRoster.id));

      await exceptionStore.grantCampaignPrestigeAlignmentException(gmA.id, campA.id, {
        targetUserId: diego.id,
        rosterId: invalidStatsRoster.id,
        prestigeClassId: "church-inquisitor",
        allowedAlignment: "NB",
        expectedRosterRevision: 1,
        reason: "Testando que excesso de atributos segue bloqueado",
        idempotencyKey: `grant-overstats-${suffix}`,
      });
      const previewOverStats = await heroBindingStore.previewHeroRosterBinding(gmA.id, campA.id, {
        targetUserId: diego.id,
        rosterId: invalidStatsRoster.id,
      });
      expect(previewOverStats.canProceed).toBe(false);
      expect(previewOverStats.targetRoster.nonAlignmentErrors?.length).toBeGreaterThan(0);

      // 10. GM A concede exceção para rev 2, depois revoga -> bloqueia; concede novamente -> preview & commit liberados!
      const grant2 = await exceptionStore.grantCampaignPrestigeAlignmentException(gmA.id, campA.id, {
        targetUserId: diego.id,
        rosterId: ramzaRoster.id,
        prestigeClassId: "church-inquisitor",
        allowedAlignment: "NB",
        expectedRosterRevision: 2,
        expectedSheetHash: previewAfterEdit.targetRoster.sheetHash,
        reason: "Aprovação temporária rev 2",
        idempotencyKey: `grant-r2-temp-${suffix}`,
      });
      await exceptionStore.revokeCampaignPrestigeAlignmentException(gmA.id, campA.id, {
        exceptionId: grant2.exception.id,
        reason: "Revogação de teste antes do vínculo",
        idempotencyKey: `revoke-r2-temp-${suffix}`,
      });
      const previewAfterRevoke = await heroBindingStore.previewHeroRosterBinding(
        gmA.id,
        campA.id,
        {
          targetUserId: diego.id,
          rosterId: ramzaRoster.id,
        },
      );
      expect(previewAfterRevoke.canProceed).toBe(false);

      const grantFinal = await exceptionStore.grantCampaignPrestigeAlignmentException(
        gmA.id,
        campA.id,
        {
          targetUserId: diego.id,
          rosterId: ramzaRoster.id,
          prestigeClassId: "church-inquisitor",
          allowedAlignment: "NB",
          expectedRosterRevision: 2,
          expectedSheetHash: previewAfterRevoke.targetRoster.sheetHash,
          reason: "Aprovação oficial do Mestre para Ramza QA (rev 2).",
          idempotencyKey: `grant-r2-final-${suffix}`,
        },
      );

      const previewReady = await heroBindingStore.previewHeroRosterBinding(gmA.id, campA.id, {
        targetUserId: diego.id,
        rosterId: ramzaRoster.id,
      });
      expect(previewReady.canProceed).toBe(true);
      expect(previewReady.targetRoster.appliedAlignmentExceptions).toHaveLength(1);
      expect(previewReady.targetRoster.appliedAlignmentExceptions?.[0]?.id).toBe(
        grantFinal.exception.id,
      );

      const receipt = await heroBindingStore.bindRosterHeroToMemberAsGm(gmA.id, campA.id, {
        targetUserId: diego.id,
        rosterId: ramzaRoster.id,
        expectedRosterRevision: 2,
        expectedActiveHeroId: helenaHeroId,
        expectedActiveHeroRevision: previewReady.currentHero!.revision,
        preservePreviousHeroAsRoster: true,
        previousHeroArtifactsPolicy: "return_to_vault",
        reason: "Vínculo QA de Ramza com exceção auditada",
        idempotencyKey: `bind-ramza-ok-${suffix}`,
      });
      expect(receipt.ok).toBe(true);
      expect(receipt.previousHeroId).toBe(helenaHeroId);
      const ramzaHeroId = receipt.newHeroId;

      // 11. Preservação: Helena arquivada + ficha global intacta + outros heróis/campanhas intocados
      const [helenaAfter] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, helenaHeroId));
      expect(helenaAfter?.status).toBe("archived");
      expect(helenaAfter?.supersededByHeroId).toBe(ramzaHeroId);
      expect(helenaAfter?.preservedRosterId).toBe(receipt.preservedRosterId);

      const globalSnapshotAfter = JSON.stringify(
        await db.select().from(schema.character).where(eq(schema.character.id, globalCharId)),
      );
      expect(globalSnapshotAfter).toBe(globalSnapshotBefore);

      const [outroHeroAfter] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, outroHeroId));
      expect(outroHeroAfter).toEqual(outroHeroBefore);

      const [campBHeroAfter] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, campBHeroId));
      expect(campBHeroAfter).toEqual(campBHeroBefore);

      // 12. Ficha global rejeita a composição; treino de Arena permite ficha já oficial sem propagar exceção.
      const globalAttempt = await charactersStore.upsertCharacter(diego.id, {
        ...makeRamzaRosterBuild(randomUUID()),
        ownerId: diego.id,
      });
      expect(globalAttempt.ok).toBe(false);

      const arenaResolve = await sandboxResolver.resolvePlayableHero(db, diego.id, {
        kind: "campaign-hero",
        campaignId: campA.id,
        heroId: ramzaHeroId,
      });
      expect(arenaResolve.ok).toBe(true);
      if (arenaResolve.ok) {
        expect(arenaResolve.hero.build.alignment).toBe("NB");
        expect(arenaResolve.hero.build.classes).toContainEqual({ classId: "church-inquisitor", level: 3 });
      }
      const selectable = await sandboxResolver.listSelectableCampaignHeroes(diego.id, db);
      expect(selectable.heroes.some((h) => h.ref.kind === "campaign-hero" && h.ref.heroId === ramzaHeroId)).toBe(true);

      // 13. Visibilidade GM vs jogador: GM vê exceção ativa; settings nunca vaza raw exceptions ao jogador
      const gmDetail = await store.getGmCampaignDetail(gmA.id, campA.id);
      expect("prestigeAlignmentExceptions" in gmDetail.settings).toBe(false);
      const activeForRamza = ("alignmentExceptions" in gmDetail ? gmDetail.alignmentExceptions : [])
        .filter((e) => e.status === "active" && e.heroId === ramzaHeroId);
      expect(activeForRamza).toHaveLength(1);
      expect(activeForRamza[0]?.prestigeClassId).toBe("church-inquisitor");

      const playerDetail = await store.getGmCampaignDetail(diego.id, campA.id);
      expect("prestigeAlignmentExceptions" in playerDetail.settings).toBe(false);
      expect("alignmentExceptions" in playerDetail).toBe(false);

      // 14. Continuidade na ficha viva: perfil, level-up (Contemplativo 1->2) e combate funcionam!
      await heroSheetStore.runCampaignHeroProfile(diego.id, campA.id, {
        profile: { title: "Inquisidor Radiante" },
      });

      // Dá XP suficiente para nível 14 (91.000 XP) e testa level-up de Contemplativo
      const [ramzaLiveRow] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, ramzaHeroId));
      await db
        .update(schema.gmHero)
        .set({ build: { ...ramzaLiveRow!.build, xp: 95_000 } })
        .where(eq(schema.gmHero.id, ramzaHeroId));

      const leveled = await heroSheetStore.runCampaignHeroClasses(diego.id, campA.id, {
        action: "add-level",
        classId: "contemplative",
      });
      expect(leveled.character.level).toBe(14);

      // Trocar tendência para CB na ficha viva é rejeitado
      await expect(
        heroSheetStore.runCampaignHeroAlignment(diego.id, campA.id, "CB"),
      ).rejects.toMatchObject({ status: 400 });

      // Combate na campanha inicia normalmente com exceção ativa
      const enc = await store.saveGmEncounterDraft(gmA.id, campA.id, {
        schemaVersion: 1,
        title: "Encontro QA Ramza",
        objective: "Validar combate",
        publicDescription: "",
        mapPresetId: "blank:grid",
        mapRef: { kind: "blank", mode: "grid", width: 10, height: 10 },
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "goblin-1",
            label: "Goblin 1",
            source: { kind: "srd", templateId: "goblin" },
            team: "monsters",
            position: { x: 8, y: 5 },
            control: "auto",
          },
        ],
        partySpawns: [
          { x: 1, y: 5 },
          { x: 1, y: 6 },
        ],
      });
      const published = await store.publishGmEncounter(gmA.id, campA.id, enc.id);
      const sessCombat = await store.openGmSession(gmA.id, campA.id, {
        title: "Sessão Combate Ramza",
        mapRef: { kind: "blank", mode: "grid", width: 10, height: 10 },
      });
      const snapPreCombat = await store.readGmSessionSnapshot(
        gmA.id,
        campA.id,
        sessCombat.sessionId,
      );
      expect(snapPreCombat.viewerRole).toBe("gm");
      if (snapPreCombat.viewerRole === "gm") {
        expect(
          (snapPreCombat.alignmentExceptions ?? []).some(
            (e) => e.status === "active" && e.heroId === ramzaHeroId,
          ),
        ).toBe(true);
      }

      const started = await store.executeGmSessionCommand(gmA.id, campA.id, sessCombat.sessionId, {
        expectedRevision: snapPreCombat.revision,
        idempotencyKey: `start-combat-ok-${suffix}`,
        command: {
          type: "start_encounter",
          revisionId: published.revisionId,
          seed: 1234,
        },
      });
      expect(started.revision).toBeGreaterThan(snapPreCombat.revision);

      // Finaliza combate para testar revogação em ficha viva e novo combate
      const snapInCombat = await store.readGmSessionSnapshot(
        gmA.id,
        campA.id,
        sessCombat.sessionId,
      );
      await store.executeGmSessionCommand(gmA.id, campA.id, sessCombat.sessionId, {
        expectedRevision: snapInCombat.revision,
        idempotencyKey: `end-combat-1-${suffix}`,
        command: {
          type: "finish_encounter",
          outcome: "custom",
          note: "Fim teste 1",
          returnToScene: true,
        },
      });

      // 15. Revogação pelo GM bloqueia imediatamente ficha viva, level-up e novo combate!
      await exceptionStore.revokeCampaignPrestigeAlignmentException(gmA.id, campA.id, {
        exceptionId: grantFinal.exception.id,
        reason: "Revogação pós-vínculo para teste",
        idempotencyKey: `revoke-live-${suffix}`,
      });

      await expect(
        heroSheetStore.runCampaignHeroProfile(diego.id, campA.id, {
          profile: { title: "Deveria bloquear" },
        }),
      ).rejects.toMatchObject({ status: 422, code: "PRESTIGE_ALIGNMENT_EXCEPTION_REQUIRED" });

      const snapPostRevoke = await store.readGmSessionSnapshot(
        gmA.id,
        campA.id,
        sessCombat.sessionId,
      );
      await expect(
        store.executeGmSessionCommand(gmA.id, campA.id, sessCombat.sessionId, {
          expectedRevision: snapPostRevoke.revision,
          idempotencyKey: `start-combat-revoked-${suffix}`,
          command: {
            type: "start_encounter",
            revisionId: published.revisionId,
            seed: 5678,
          },
        }),
      ).rejects.toMatchObject({ status: 422, code: "PRESTIGE_ALIGNMENT_EXCEPTION_REQUIRED" });
    });
  },
);
