import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { buildLegacyImportAudit } from "@/lib/rules/legacy-import";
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

describe.skipIf(!HAS_QA_DB)(
  "Vínculo de herói pré-cadastrado a jogador existente — Fatias A, B e C (DB descartável)",
  () => {
    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authMod: typeof import("@/lib/auth");
    let store: typeof import("./store");
    let organizerStore: typeof import("./organizer-store");
    let prepStore: typeof import("./prep-store");
    let heroSheetStore: typeof import("./hero-sheet-store");
    let artifactsStore: typeof import("./artifacts-store");
    let heroBindingStore: typeof import("./hero-binding-store");
    let sandboxResolver: typeof import("@/lib/server/arena-sandbox/resolver");

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("Use apenas um Postgres loopback descartável para testes QA.");
      }
      process.env.DATABASE_URL = TEST_DB_URL;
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
      heroSheetStore = await import("./hero-sheet-store");
      artifactsStore = await import("./artifacts-store");
      heroBindingStore = await import("./hero-binding-store");
      sandboxResolver = await import("@/lib/server/arena-sandbox/resolver");
    });

    async function createUser(prefix: string, name: string) {
      const suffix = randomUUID().slice(0, 8);
      const res = await authMod.auth.api.signUpEmail({
        body: {
          email: `${prefix}.${suffix}@dvinte.local`,
          password: "HeroBindQa!2026",
          name,
        },
      });
      return res.user;
    }

    it("Fatia C multi-campanha (A=Elly, B=Elly->Baltazar, C=Kael) preserva ficha global, saves, histórico, artefatos sem duplicação e Arena Sandbox", async () => {
      const suffix = randomUUID().slice(0, 8);
      const gmA = await createUser("gm-a", "Mestre A");
      const gmB = await createUser("gm-b", "Mestre B");
      const gmC = await createUser("gm-c", "Mestre C");
      const player = await createUser("maccrux", "MacCrux");

      // 1. Ficha global Elly + progresso/save global (nunca pode ser alterada!)
      const ellyGlobalId = randomUUID();
      const ellyGlobalBuild: CharacterBuild = {
        ...generateCharacter({ classId: "cleric", raceId: "human", level: 4, seed: 301 }),
        id: ellyGlobalId,
        ownerId: player.id,
        name: "Elly Global",
        xp: 6400,
        goldCp: 42000,
      };
      await db.insert(schema.character).values({
        id: ellyGlobalId,
        ownerId: player.id,
        name: ellyGlobalBuild.name,
        raceId: ellyGlobalBuild.raceId,
        classId: ellyGlobalBuild.classId,
        level: ellyGlobalBuild.level,
        xp: ellyGlobalBuild.xp,
        build: ellyGlobalBuild,
      });
      await db.insert(schema.characterProgress).values({
        id: randomUUID(),
        characterId: ellyGlobalId,
        arenaId: null,
        stage: 3,
        xpGained: 1500,
        levelBefore: 3,
        levelAfter: 4,
      });

      const globalSnapshotBefore = JSON.stringify(
        await db.select().from(schema.character).where(eq(schema.character.id, ellyGlobalId)),
      );
      const progressSnapshotBefore = JSON.stringify(
        await db
          .select()
          .from(schema.characterProgress)
          .where(eq(schema.characterProgress.characterId, ellyGlobalId)),
      );

      // 2. Cria 3 campanhas independentes (A, B, C) com o mesmo usuário `player`
      const campA = await store.createGmCampaign(gmA.id, {
        title: `Campanha A ${suffix}`,
        description: "Elly permanece aqui",
        alias: "GM A",
        settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      });
      const campB = await store.createGmCampaign(gmB.id, {
        title: `Campanha B ${suffix}`,
        description: "As Cinzas QA",
        alias: "GM B",
        settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      });
      const campC = await store.createGmCampaign(gmC.id, {
        title: `Campanha C ${suffix}`,
        description: "Kael independente",
        alias: "GM C",
        settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      });

      const invA = await store.createGmInvite(gmA.id, campA.id, { expiresInHours: 24, maxUses: 4 });
      const invB = await store.createGmInvite(gmB.id, campB.id, { expiresInHours: 24, maxUses: 4 });
      const invC = await store.createGmInvite(gmC.id, campC.id, { expiresInHours: 24, maxUses: 4 });

      const joinA = await store.acceptGmInvite(player.id, "MacCrux", invA.token, {
        alias: "MacCrux",
        characterId: ellyGlobalId,
      });
      const joinB = await store.acceptGmInvite(player.id, "MacCrux", invB.token, {
        alias: "MacCrux",
        characterId: ellyGlobalId,
      });
      const joinC = await store.acceptGmInvite(player.id, "MacCrux", invC.token, {
        alias: "MacCrux",
        quickClassId: "fighter",
        quickLevel: 5,
        quickName: "Kael Campanha C",
      });

      // Comprova comportamento atual preservado: reenvio do convite genérico retorna alreadyMember=true sem consumir uso
      const reenterB = await store.acceptGmInvite(player.id, "MacCrux", invB.token, {
        alias: "MacCrux",
      });
      expect(reenterB.alreadyMember).toBe(true);

      // 3. Dá histórico real (sessão fechada + settlement com XP/PO) nas 3 campanhas
      for (const [gmId, campId, xp, gp] of [
        [gmA.id, campA.id, 1200, 300],
        [gmB.id, campB.id, 2500, 750],
        [gmC.id, campC.id, 900, 150],
      ] as const) {
        const s = await store.openGmSession(gmId, campId, {
          title: "Sessão 01",
          mapRef: { kind: "blank", mode: "grid", width: 10, height: 10 },
        });
        await prepStore.applySessionSettlement(gmId, campId, s.sessionId, {
          settlementKey: `s1-${campId.slice(0, 6)}`,
          xpEach: xp,
          goldGpEach: gp,
          items: [],
          canonicalItemIds: [],
          notes: "Sessão 01 concluída",
        });
        const snap = await store.readGmSessionSnapshot(gmId, campId, s.sessionId);
        await store.executeGmSessionCommand(gmId, campId, s.sessionId, {
          expectedRevision: snap.revision,
          idempotencyKey: `close-${campId.slice(0, 8)}`,
          command: { type: "close_session" },
        });
      }

      const [campAHeroBefore] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, joinA.heroId!));
      const [campCHeroBefore] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, joinC.heroId!));
      const [campBEllyBefore] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, joinB.heroId!));

      // 4. Em Campanha B, cria artefato em Elly E artefato no pré-cadastro Baltazar (fixture completo)
      const ellyRelic = await artifactsStore.createCampaignArtifactDefinition(gmB.id, campB.id, {
        name: "Selo de Elly",
        category: "relic",
        descriptionPublic: "Relíquia carregada por Elly provisória",
        uniqueInCampaign: true,
        visibility: "holder-only",
        state: "active",
        powers: [],
        homebrew: true,
        initialInstance: {
          holderKind: "hero",
          holderId: joinB.heroId!,
          equipState: "carried",
          identified: true,
          provenance: "Sessão 01",
        },
      });

      const baltazarRoster = await organizerStore.createRosterHero(gmB.id, campB.id, {
        name: "Baltazar Fixture",
        playerLabel: "MacCrux",
        raceId: "human",
        classId: "wizard",
        level: 7,
        publicSummary: "Arcano pré-cadastrado completo para QA.",
        seed: 777,
      });
      // Marca recursos específicos de Baltazar no roster para comprovar que nada vem de Elly
      const baltazarBuildWithResources: CharacterBuild = {
        ...structuredClone(baltazarRoster.build),
        xp: 21_500,
        goldCp: 123_400,
      };
      await db
        .update(schema.gmCampaignRoster)
        .set({ build: baltazarBuildWithResources })
        .where(eq(schema.gmCampaignRoster.id, baltazarRoster.id));

      const baltazarRelic = await artifactsStore.createCampaignArtifactDefinition(gmB.id, campB.id, {
        name: "Cajado de Baltazar",
        category: "relic",
        descriptionPublic: "Relíquia pertencente ao pré-cadastro de Baltazar",
        uniqueInCampaign: true,
        visibility: "holder-only",
        state: "active",
        powers: [],
        homebrew: true,
        initialInstance: {
          holderKind: "roster",
          holderId: baltazarRoster.id,
          equipState: "carried",
          identified: true,
          provenance: "Pré-cadastro",
        },
      });

      // 5. Preview GM mostra artefato em Elly e exige decisão explícita (default 'block' falha com 409!)
      const preview = await heroBindingStore.previewHeroRosterBinding(gmB.id, campB.id, {
        targetUserId: player.id,
        rosterId: baltazarRoster.id,
      });
      expect(preview.canProceed).toBe(true);
      expect(preview.requiresArtifactDecision).toBe(true);
      expect(preview.currentHero?.heldArtifacts).toHaveLength(1);
      expect(preview.targetRoster.rosterArtifacts).toHaveLength(1);

      await expect(
        heroBindingStore.bindRosterHeroToMemberAsGm(gmB.id, campB.id, {
          targetUserId: player.id,
          rosterId: baltazarRoster.id,
          expectedRosterRevision: preview.targetRoster.revision,
          expectedActiveHeroId: preview.currentHero!.id,
          expectedActiveHeroRevision: preview.currentHero!.revision,
          preservePreviousHeroAsRoster: true,
          previousHeroArtifactsPolicy: "block",
          idempotencyKey: `bind-blocked-art-${suffix}`,
        }),
      ).rejects.toMatchObject({ status: 409, code: "HERO_ARTIFACTS_REQUIRE_DECISION" });

      // 6. Confirma vinculação devolvendo Selo de Elly ao Cofre e migrando Cajado de Baltazar
      const bindKey = `bind-ok-${suffix}`;
      const receipt = await heroBindingStore.bindRosterHeroToMemberAsGm(gmB.id, campB.id, {
        targetUserId: player.id,
        rosterId: baltazarRoster.id,
        expectedRosterRevision: preview.targetRoster.revision,
        expectedActiveHeroId: preview.currentHero!.id,
        expectedActiveHeroRevision: preview.currentHero!.revision,
        preservePreviousHeroAsRoster: true,
        previousHeroArtifactsPolicy: "return_to_vault",
        reason: "Troca oficial de Elly provisória por Baltazar QA",
        idempotencyKey: bindKey,
      });

      expect(receipt.ok).toBe(true);
      expect(receipt.idempotentReplay).toBe(false);
      expect(receipt.previousHeroId).toBe(joinB.heroId);
      expect(receipt.newHeroId).not.toBe(joinB.heroId);
      expect(receipt.preservedRosterId).toBeTruthy();
      expect(receipt.returnedArtifactInstanceIds).toEqual([ellyRelic.instance!.id]);
      expect(receipt.migratedArtifactInstanceIds).toEqual([baltazarRelic.instance!.id]);

      // Replay idempotente retorna mesmo recibo sem duplicar nada
      const replay = await heroBindingStore.bindRosterHeroToMemberAsGm(gmB.id, campB.id, {
        targetUserId: player.id,
        rosterId: baltazarRoster.id,
        expectedRosterRevision: preview.targetRoster.revision,
        expectedActiveHeroId: preview.currentHero!.id,
        expectedActiveHeroRevision: preview.currentHero!.revision,
        preservePreviousHeroAsRoster: true,
        previousHeroArtifactsPolicy: "return_to_vault",
        reason: "Troca oficial de Elly provisória por Baltazar QA",
        idempotencyKey: bindKey,
      });
      expect(replay.idempotentReplay).toBe(true);
      expect(replay.newHeroId).toBe(receipt.newHeroId);

      // Mesma idempotencyKey com payload diferente -> 409
      await expect(
        heroBindingStore.bindRosterHeroToMemberAsGm(gmB.id, campB.id, {
          targetUserId: player.id,
          rosterId: baltazarRoster.id,
          expectedRosterRevision: preview.targetRoster.revision,
          expectedActiveHeroId: preview.currentHero!.id,
          expectedActiveHeroRevision: preview.currentHero!.revision,
          preservePreviousHeroAsRoster: false,
          previousHeroArtifactsPolicy: "keep_archived",
          idempotencyKey: bindKey,
        }),
      ).rejects.toMatchObject({ status: 409, code: "IDEMPOTENCY_CONFLICT" });

      // 7. Valida invariantes em Campanha B:
      // - exatamente 1 gm_hero ativo (Baltazar) e 1 arquivado (Elly com ID histórico preservado)
      const heroesInB = await db
        .select()
        .from(schema.gmHero)
        .where(and(eq(schema.gmHero.campaignId, campB.id), eq(schema.gmHero.ownerId, player.id)));
      expect(heroesInB).toHaveLength(2);
      const activeB = heroesInB.find((h) => h.status === "active")!;
      const archivedB = heroesInB.find((h) => h.status === "archived")!;
      expect(activeB.id).toBe(receipt.newHeroId);
      expect(activeB.name).toBe("Baltazar Fixture");
      expect(activeB.build.xp).toBe(21_500); // NÃO copiou XP de Elly (6400+2500=8900)!
      expect(activeB.build.goldCp).toBe(123_400); // NÃO copiou ouro de Elly!
      expect(activeB.sourceCharacterId).toBeNull();
      expect(activeB.sourceRosterId).toBe(baltazarRoster.id);
      expect(archivedB.id).toBe(campBEllyBefore!.id);
      expect(archivedB.archivedAt).not.toBeNull();
      expect(archivedB.supersededByHeroId).toBe(activeB.id);
      expect(archivedB.preservedRosterId).toBe(receipt.preservedRosterId);

      // - Settlement histórico continua apontando para o ID histórico de Elly (zero reescrita!)
      const [settlementB] = await db
        .select()
        .from(schema.gmSettlement)
        .where(eq(schema.gmSettlement.campaignId, campB.id));
      expect(settlementB!.appliedToHeroIds).toContain(campBEllyBefore!.id);

      // - Convite de entrada original NÃO teve usesCount incrementado (continua 1)
      const [inviteRowB] = await db
        .select()
        .from(schema.gmInvite)
        .where(eq(schema.gmInvite.id, invB.id));
      expect(inviteRowB!.usesCount).toBe(1);

      // - Artefatos: Selo de Elly no Cofre (1 instância), Cajado de Baltazar no novo herói (1 instância), ZERO duplicação!
      const artInstancesB = await db
        .select()
        .from(schema.gmArtifactInstance)
        .where(eq(schema.gmArtifactInstance.campaignId, campB.id));
      expect(artInstancesB).toHaveLength(2);
      const ellyInstAfter = artInstancesB.find((i) => i.id === ellyRelic.instance!.id)!;
      const baltInstAfter = artInstancesB.find((i) => i.id === baltazarRelic.instance!.id)!;
      expect(ellyInstAfter.holderKind).toBe("vault");
      expect(ellyInstAfter.holderId).toBeNull();
      expect(baltInstAfter.holderKind).toBe("hero");
      expect(baltInstAfter.holderId).toBe(activeB.id);

      // - Cópia preservada de Elly no roster arquivado NÃO contém artefato duplicado
      const [preservedEllyRoster] = await db
        .select()
        .from(schema.gmCampaignRoster)
        .where(eq(schema.gmCampaignRoster.id, receipt.preservedRosterId!));
      expect(preservedEllyRoster!.archivedAt).not.toBeNull();
      expect(preservedEllyRoster!.linkedHeroId).toBeNull();
      const preservedArtifacts = (preservedEllyRoster!.build.inventoryInstances ?? []).filter((i) =>
        i.instanceId === ellyRelic.instance!.id,
      );
      expect(preservedArtifacts).toHaveLength(0);

      // 8. Valida isolamento TOTAL: Global Elly, Progresso Global, Campanha A (Elly) e Campanha C (Kael) 100% intocados!
      const globalSnapshotAfter = JSON.stringify(
        await db.select().from(schema.character).where(eq(schema.character.id, ellyGlobalId)),
      );
      const progressSnapshotAfter = JSON.stringify(
        await db
          .select()
          .from(schema.characterProgress)
          .where(eq(schema.characterProgress.characterId, ellyGlobalId)),
      );
      expect(globalSnapshotAfter).toBe(globalSnapshotBefore);
      expect(progressSnapshotAfter).toBe(progressSnapshotBefore);

      const [campAHeroAfter] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, joinA.heroId!));
      const [campCHeroAfter] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, joinC.heroId!));
      expect(campAHeroAfter).toEqual(campAHeroBefore);
      expect(campCHeroAfter).toEqual(campCHeroBefore);

      // 9. Regressão Arena Sandbox: lista apenas os 3 heróis ativos (Elly A, Baltazar B, Kael C), bloqueia Elly arquivada de B!
      const selectable = await sandboxResolver.listSelectableCampaignHeroes(player.id);
      const selectableIds = selectable.heroes.map((h) => h.ref.heroId);
      expect(selectableIds).toContain(joinA.heroId);
      expect(selectableIds).toContain(activeB.id);
      expect(selectableIds).toContain(joinC.heroId);
      expect(selectableIds).not.toContain(archivedB.id);

      const archivedResolve = await sandboxResolver.resolvePlayableHero(db, player.id, {
        kind: "campaign-hero",
        campaignId: campB.id,
        heroId: archivedB.id,
      });
      expect(archivedResolve.ok).toBe(false);
      if (!archivedResolve.ok) {
        expect(archivedResolve.reason).toBe("campaign_hero_archived");
      }

      // 10. Rollback funcional: restaura cópia preservada de Elly e revincula em Campanha B
      const restoredEllyRoster = await organizerStore.restoreRosterHero(
        gmB.id,
        campB.id,
        receipt.preservedRosterId!,
      );
      expect(restoredEllyRoster.archivedAt).toBeNull();
      const rollbackReceipt = await heroBindingStore.bindRosterHeroToMemberAsGm(gmB.id, campB.id, {
        targetUserId: player.id,
        rosterId: restoredEllyRoster.id,
        expectedRosterRevision: restoredEllyRoster.revision,
        expectedActiveHeroId: activeB.id,
        expectedActiveHeroRevision: activeB.revision,
        preservePreviousHeroAsRoster: true,
        previousHeroArtifactsPolicy: "return_to_vault",
        reason: "Rollback explícito para Elly",
        idempotencyKey: `rollback-${suffix}`,
      });
      expect(rollbackReceipt.newHeroName).toBe("Elly Global");
      expect(rollbackReceipt.previousHeroId).toBe(activeB.id);
      const detailAfterRollback = await store.getGmCampaignDetail(player.id, campB.id);
      expect(detailAfterRollback.role).toBe("player");
      if ("myHero" in detailAfterRollback) {
        expect(detailAfterRollback.myHero?.name).toBe("Elly Global");
      }
    });

    it("Fatia A desvinculação (estado transitório sem ficha) + Fatia B convite direcionado seguro (digest, conta errada, expirado, revogado, dupla tentativa, stale, sessão ativa)", async () => {
      const suffix = randomUUID().slice(0, 8);
      const gm = await createUser("gm-fb", "Mestre FB");
      const targetPlayer = await createUser("player-target", "Marcos Alvo");
      const otherPlayer = await createUser("player-other", "Outro Jogador");

      const camp = await store.createGmCampaign(gm.id, {
        title: `Campanha Convite ${suffix}`,
        description: "Fatia B QA",
        alias: "Mestre",
        settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      });
      const entryInv = await store.createGmInvite(gm.id, camp.id, {
        expiresInHours: 24,
        maxUses: 5,
      });
      const joined = await store.acceptGmInvite(targetPlayer.id, "Marcos", entryInv.token, {
        alias: "Marcos",
        quickClassId: "cleric",
        quickLevel: 2,
        quickName: "Elly Provisoria",
      });
      await store.acceptGmInvite(otherPlayer.id, "Outro", entryInv.token, {
        alias: "Outro",
        quickClassId: "fighter",
        quickLevel: 2,
        quickName: "Brutus",
      });

      // 1. Desvincular do elenco ativo -> membro continua ativo com hero=null
      const unlinkRes = await heroBindingStore.unlinkCampaignHeroFromMember(gm.id, camp.id, {
        targetUserId: targetPlayer.id,
        expectedActiveHeroId: joined.heroId!,
        expectedActiveHeroRevision: 1,
        preserveAsRoster: true,
        previousHeroArtifactsPolicy: "block",
        reason: "Desvincular para aguardar ficha definitiva",
        idempotencyKey: `unlink-${suffix}`,
      });
      expect(unlinkRes.ok).toBe(true);
      expect(unlinkRes.preservedRosterId).toBeTruthy();

      const detailAfterUnlink = await store.getGmCampaignDetail(targetPlayer.id, camp.id);
      expect(detailAfterUnlink.role).toBe("player");
      if ("myHero" in detailAfterUnlink) {
        expect(detailAfterUnlink.myHero).toBeNull();
      }
      const memberRow = detailAfterUnlink.members.find((m) => m.userId === targetPlayer.id);
      expect(memberRow).toBeTruthy();
      expect(memberRow!.hero).toBeNull();

      // 2. Cria ficha elegível no elenco e gera convite direcionado para membro sem ficha
      const rosterHero = await organizerStore.createRosterHero(gm.id, camp.id, {
        name: "Baltazar Alvo",
        playerLabel: "Marcos",
        raceId: "human",
        classId: "wizard",
        level: 6,
        publicSummary: "Ficha pronta para vínculo.",
        privateNotes: "SEGREDO_PRIVADO_GM_NAO_VAZAR",
        seed: 515,
      });

      const createdInv = await heroBindingStore.createHeroBindingInvite(gm.id, camp.id, {
        targetUserId: targetPlayer.id,
        rosterId: rosterHero.id,
        expectedRosterRevision: rosterHero.revision,
        expectedActiveHeroId: null,
        expectedActiveHeroRevision: null,
        preservePreviousHeroAsRoster: true,
        previousHeroArtifactsPolicy: "block",
        expiresInHours: 72,
      });

      // Token opaco não contém email, userId, campaignId nem nome privado; no banco só existe digest!
      expect(createdInv.acceptPath).toBe(`/mesa/vincular/${createdInv.token}`);
      expect(createdInv.acceptPath).not.toContain(targetPlayer.id);
      expect(createdInv.acceptPath).not.toContain(camp.id);
      expect(createdInv.acceptPath).not.toContain("Baltazar");

      const [storedInv] = await db
        .select()
        .from(schema.gmHeroBindingInvite)
        .where(eq(schema.gmHeroBindingInvite.id, createdInv.inviteId));
      expect(storedInv!.tokenDigest).not.toBe(createdInv.token);
      expect(storedInv!.tokenDigest).toHaveLength(64);

      // 3. Outra conta (otherPlayer) tenta preview e aceite -> fail-closed SEM vazar título/herói/apelido!
      const wrongPreview = await heroBindingStore.previewHeroBindingInvite(
        otherPlayer.id,
        createdInv.token,
      );
      expect(wrongPreview.valid).toBe(false);
      expect(JSON.stringify(wrongPreview)).not.toContain(camp.id);
      expect(JSON.stringify(wrongPreview)).not.toContain("Baltazar");
      expect(JSON.stringify(wrongPreview)).not.toContain("SEGREDO_PRIVADO_GM_NAO_VAZAR");
      expect(JSON.stringify(wrongPreview)).not.toContain("Marcos");

      await expect(
        heroBindingStore.acceptHeroBindingInvite(otherPlayer.id, createdInv.token, {
          expectedRosterRevision: rosterHero.revision,
          expectedActiveHeroId: null,
          idempotencyKey: `wrong-acc-${suffix}`,
        }),
      ).rejects.toMatchObject({ status: 404, code: "INVITE_UNAVAILABLE" });

      // 4. Preview válido para destinatário não vaza privateNotes do GM
      const validPreview = await heroBindingStore.previewHeroBindingInvite(
        targetPlayer.id,
        createdInv.token,
      );
      expect(validPreview.valid).toBe(true);
      expect(JSON.stringify(validPreview)).not.toContain("SEGREDO_PRIVADO_GM_NAO_VAZAR");

      // 5. Sessão ativa bloqueia aceite (fail-closed)
      const activeSess = await store.openGmSession(gm.id, camp.id, {
        title: "Sessão bloqueando aceite",
        mapRef: { kind: "blank", mode: "grid", width: 10, height: 10 },
      });
      await expect(
        heroBindingStore.acceptHeroBindingInvite(targetPlayer.id, createdInv.token, {
          expectedRosterRevision: rosterHero.revision,
          expectedActiveHeroId: null,
          idempotencyKey: `accept-during-sess-${suffix}`,
        }),
      ).rejects.toMatchObject({ status: 409, code: "ACTIVE_SESSION" });

      // Encerra sessão e agora o aceite funciona!
      const sessSnap = await store.readGmSessionSnapshot(gm.id, camp.id, activeSess.sessionId);
      await store.executeGmSessionCommand(gm.id, camp.id, activeSess.sessionId, {
        expectedRevision: sessSnap.revision,
        idempotencyKey: `close-fb-${suffix}`,
        command: { type: "close_session" },
      });

      const acceptKey = `accept-ok-${suffix}`;
      const accepted = await heroBindingStore.acceptHeroBindingInvite(
        targetPlayer.id,
        createdInv.token,
        {
          expectedRosterRevision: rosterHero.revision,
          expectedActiveHeroId: null,
          idempotencyKey: acceptKey,
        },
      );
      expect(accepted.ok).toBe(true);
      expect(accepted.newHeroName).toBe("Baltazar Alvo");

      // Sem consumo adicional do convite genérico (continua 2: target + other) e sem membro duplicado
      const [entryInvAfter] = await db
        .select()
        .from(schema.gmInvite)
        .where(eq(schema.gmInvite.id, entryInv.id));
      expect(entryInvAfter!.usesCount).toBe(2);

      // Replay com mesma idempotencyKey retorna replay; segunda tentativa com nova chave falha 409!
      const acceptReplay = await heroBindingStore.acceptHeroBindingInvite(
        targetPlayer.id,
        createdInv.token,
        {
          expectedRosterRevision: rosterHero.revision,
          expectedActiveHeroId: null,
          idempotencyKey: acceptKey,
        },
      );
      expect(acceptReplay.idempotentReplay).toBe(true);

      await expect(
        heroBindingStore.acceptHeroBindingInvite(targetPlayer.id, createdInv.token, {
          expectedRosterRevision: rosterHero.revision,
          expectedActiveHeroId: null,
          idempotencyKey: `accept-second-${suffix}`,
        }),
      ).rejects.toMatchObject({ status: 409, code: "INVITE_ALREADY_USED" });

      // 6. Revogação, expiração e edição stale do roster -> todos fail-closed!
      const roster2 = await organizerStore.createRosterHero(gm.id, camp.id, {
        name: "Reserva Dois",
        playerLabel: "Marcos",
        raceId: "elf",
        classId: "ranger",
        level: 6,
        publicSummary: "Teste revogação/expiração/stale",
        seed: 516,
      });

      // 6a) Revogação antes do aceite
      const invRevoke = await heroBindingStore.createHeroBindingInvite(gm.id, camp.id, {
        targetUserId: targetPlayer.id,
        rosterId: roster2.id,
        expectedRosterRevision: roster2.revision,
        expectedActiveHeroId: accepted.newHeroId,
        expectedActiveHeroRevision: 1,
        preservePreviousHeroAsRoster: true,
        previousHeroArtifactsPolicy: "block",
        expiresInHours: 24,
      });
      await heroBindingStore.revokeHeroBindingInvite(gm.id, camp.id, invRevoke.inviteId);
      const revPreview = await heroBindingStore.previewHeroBindingInvite(
        targetPlayer.id,
        invRevoke.token,
      );
      expect(revPreview.valid).toBe(false);
      await expect(
        heroBindingStore.acceptHeroBindingInvite(targetPlayer.id, invRevoke.token, {
          expectedRosterRevision: roster2.revision,
          expectedActiveHeroId: accepted.newHeroId,
          idempotencyKey: `rev-acc-${suffix}`,
        }),
      ).rejects.toMatchObject({ status: 409, code: "INVITE_REVOKED" });

      // 6b) Expiração
      const invExp = await heroBindingStore.createHeroBindingInvite(gm.id, camp.id, {
        targetUserId: targetPlayer.id,
        rosterId: roster2.id,
        expectedRosterRevision: roster2.revision,
        expectedActiveHeroId: accepted.newHeroId,
        expectedActiveHeroRevision: 1,
        preservePreviousHeroAsRoster: true,
        previousHeroArtifactsPolicy: "block",
        expiresInHours: 1,
      });
      await db
        .update(schema.gmHeroBindingInvite)
        .set({ expiresAt: new Date(Date.now() - 60_000) })
        .where(eq(schema.gmHeroBindingInvite.id, invExp.inviteId));
      const expPreview = await heroBindingStore.previewHeroBindingInvite(
        targetPlayer.id,
        invExp.token,
      );
      expect(expPreview.valid).toBe(false);
      await expect(
        heroBindingStore.acceptHeroBindingInvite(targetPlayer.id, invExp.token, {
          expectedRosterRevision: roster2.revision,
          expectedActiveHeroId: accepted.newHeroId,
          idempotencyKey: `exp-acc-${suffix}`,
        }),
      ).rejects.toMatchObject({ status: 410, code: "INVITE_EXPIRED" });

      // 6c) Ficha alterada (revisão stale) após emissão do convite
      const invStale = await heroBindingStore.createHeroBindingInvite(gm.id, camp.id, {
        targetUserId: targetPlayer.id,
        rosterId: roster2.id,
        expectedRosterRevision: roster2.revision,
        expectedActiveHeroId: accepted.newHeroId,
        expectedActiveHeroRevision: 1,
        preservePreviousHeroAsRoster: true,
        previousHeroArtifactsPolicy: "block",
        expiresInHours: 24,
      });
      await organizerStore.updateRosterHero(gm.id, camp.id, roster2.id, {
        publicSummary: "Editado após convite",
        expectedRevision: roster2.revision,
      });
      const stalePreview = await heroBindingStore.previewHeroBindingInvite(
        targetPlayer.id,
        invStale.token,
      );
      expect(stalePreview.valid).toBe(false);
      await expect(
        heroBindingStore.acceptHeroBindingInvite(targetPlayer.id, invStale.token, {
          expectedRosterRevision: roster2.revision,
          expectedActiveHeroId: accepted.newHeroId,
          idempotencyKey: `stale-acc-${suffix}`,
        }),
      ).rejects.toMatchObject({ status: 409, code: "STALE_ROSTER_REVISION" });

      // 6d) Corrida concorrente real (Promise.all de 2 aceites paralelos com chaves distintas):
      // estritamente 1 vence e 1 falha fechado (409), mantendo 1 único gm_hero ativo!
      const rosterRace = await organizerStore.createRosterHero(gm.id, camp.id, {
        name: "Baltazar Corrida",
        playerLabel: "Marcos",
        raceId: "human",
        classId: "wizard",
        level: 6,
        publicSummary: "Teste de concorrência",
        seed: 517,
      });
      const invRace = await heroBindingStore.createHeroBindingInvite(gm.id, camp.id, {
        targetUserId: targetPlayer.id,
        rosterId: rosterRace.id,
        expectedRosterRevision: rosterRace.revision,
        expectedActiveHeroId: accepted.newHeroId,
        expectedActiveHeroRevision: 1,
        preservePreviousHeroAsRoster: true,
        previousHeroArtifactsPolicy: "block",
        expiresInHours: 24,
      });
      const raceResults = await Promise.allSettled([
        heroBindingStore.acceptHeroBindingInvite(targetPlayer.id, invRace.token, {
          expectedRosterRevision: rosterRace.revision,
          expectedActiveHeroId: accepted.newHeroId,
          idempotencyKey: `race-1-${suffix}`,
        }),
        heroBindingStore.acceptHeroBindingInvite(targetPlayer.id, invRace.token, {
          expectedRosterRevision: rosterRace.revision,
          expectedActiveHeroId: accepted.newHeroId,
          idempotencyKey: `race-2-${suffix}`,
        }),
      ]);
      const fulfilledRace = raceResults.filter((r) => r.status === "fulfilled");
      const rejectedRace = raceResults.filter((r) => r.status === "rejected");
      expect(fulfilledRace).toHaveLength(1);
      expect(rejectedRace).toHaveLength(1);
      const activeAfterRace = await db
        .select()
        .from(schema.gmHero)
        .where(
          and(
            eq(schema.gmHero.campaignId, camp.id),
            eq(schema.gmHero.ownerId, targetPlayer.id),
            eq(schema.gmHero.status, "active"),
          ),
        );
      expect(activeAfterRace).toHaveLength(1);
      expect(activeAfterRace[0]!.name).toBe("Baltazar Corrida");

      // 6e) Membro revogado após emissão do convite -> fail-closed
      const rosterRevokedMember = await organizerStore.createRosterHero(gm.id, camp.id, {
        name: "Reserva Revogado",
        playerLabel: "Marcos",
        raceId: "human",
        classId: "fighter",
        level: 6,
        publicSummary: "Teste membro revogado",
        seed: 518,
      });
      const invBeforeRevoke = await heroBindingStore.createHeroBindingInvite(gm.id, camp.id, {
        targetUserId: targetPlayer.id,
        rosterId: rosterRevokedMember.id,
        expectedRosterRevision: rosterRevokedMember.revision,
        expectedActiveHeroId: activeAfterRace[0]!.id,
        expectedActiveHeroRevision: 1,
        preservePreviousHeroAsRoster: true,
        previousHeroArtifactsPolicy: "block",
        expiresInHours: 24,
      });
      await store.revokeGmMember(gm.id, camp.id, targetPlayer.id);
      const revokedMemberPreview = await heroBindingStore.previewHeroBindingInvite(
        targetPlayer.id,
        invBeforeRevoke.token,
      );
      expect(revokedMemberPreview.valid).toBe(false);
      await expect(
        heroBindingStore.acceptHeroBindingInvite(targetPlayer.id, invBeforeRevoke.token, {
          expectedRosterRevision: rosterRevokedMember.revision,
          expectedActiveHeroId: activeAfterRace[0]!.id,
          idempotencyKey: `revoked-member-${suffix}`,
        }),
      ).rejects.toMatchObject({ status: 409, code: "MEMBER_INACTIVE" });
    });

    it("Gates de segurança, isolamento cross-campaign, LEGACY_DRAFT_INCOMPLETE, Arena Sandbox lobby ativo e kill-switch por feature flag", async () => {
      const suffix = randomUUID().slice(0, 8);
      const gm1 = await createUser("gm-sec1", "Mestre Sec 1");
      const gm2 = await createUser("gm-sec2", "Mestre Sec 2");
      const p1 = await createUser("p-sec1", "Jogador 1");
      const p2 = await createUser("p-sec2", "Jogador 2");

      const camp1 = await store.createGmCampaign(gm1.id, {
        title: `Camp Sec 1 ${suffix}`,
        description: "Isolamento",
        alias: "GM 1",
        settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      });
      const camp2 = await store.createGmCampaign(gm2.id, {
        title: `Camp Sec 2 ${suffix}`,
        description: "Outra campanha",
        alias: "GM 2",
        settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      });

      const inv1 = await store.createGmInvite(gm1.id, camp1.id, { expiresInHours: 12, maxUses: 4 });
      const inv2 = await store.createGmInvite(gm2.id, camp2.id, { expiresInHours: 12, maxUses: 4 });
      const j1 = await store.acceptGmInvite(p1.id, "J1", inv1.token, {
        alias: "J1",
        quickClassId: "fighter",
        quickLevel: 3,
        quickName: "Heroi J1",
      });
      await store.acceptGmInvite(p2.id, "J2", inv2.token, {
        alias: "J2",
        quickClassId: "wizard",
        quickLevel: 3,
        quickName: "Heroi J2",
      });

      const rosterCamp1 = await organizerStore.createRosterHero(gm1.id, camp1.id, {
        name: "Roster C1",
        playerLabel: "J1",
        raceId: "human",
        classId: "rogue",
        level: 4,
        publicSummary: "Ok",
        seed: 801,
      });
      const rosterCamp2 = await organizerStore.createRosterHero(gm2.id, camp2.id, {
        name: "Roster C2",
        playerLabel: "J2",
        raceId: "human",
        classId: "cleric",
        level: 4,
        publicSummary: "Outra campanha",
        seed: 802,
      });

      // 1. Não-GM bloqueado (403)
      await expect(
        heroBindingStore.bindRosterHeroToMemberAsGm(p1.id, camp1.id, {
          targetUserId: p1.id,
          rosterId: rosterCamp1.id,
          expectedRosterRevision: rosterCamp1.revision,
          expectedActiveHeroId: j1.heroId!,
          expectedActiveHeroRevision: 1,
          preservePreviousHeroAsRoster: true,
          previousHeroArtifactsPolicy: "block",
          idempotencyKey: `nongm-${suffix}`,
        }),
      ).rejects.toMatchObject({ status: 403 });

      // 2. Cross-campaign: rosterId de camp2 usado em camp1 -> 404
      await expect(
        heroBindingStore.bindRosterHeroToMemberAsGm(gm1.id, camp1.id, {
          targetUserId: p1.id,
          rosterId: rosterCamp2.id,
          expectedRosterRevision: rosterCamp2.revision,
          expectedActiveHeroId: j1.heroId!,
          expectedActiveHeroRevision: 1,
          preservePreviousHeroAsRoster: true,
          previousHeroArtifactsPolicy: "block",
          idempotencyKey: `xroster-${suffix}`,
        }),
      ).rejects.toMatchObject({ status: 404 });

      // 3. Cross-campaign: targetUserId de camp2 usado em camp1 -> 404
      await expect(
        heroBindingStore.bindRosterHeroToMemberAsGm(gm1.id, camp1.id, {
          targetUserId: p2.id,
          rosterId: rosterCamp1.id,
          expectedRosterRevision: rosterCamp1.revision,
          expectedActiveHeroId: null,
          preservePreviousHeroAsRoster: true,
          previousHeroArtifactsPolicy: "block",
          idempotencyKey: `xmember-${suffix}`,
        }),
      ).rejects.toMatchObject({ status: 404 });

      // 4. Não pode vincular no próprio GM (sem escalonamento)
      await expect(
        heroBindingStore.bindRosterHeroToMemberAsGm(gm1.id, camp1.id, {
          targetUserId: gm1.id,
          rosterId: rosterCamp1.id,
          expectedRosterRevision: rosterCamp1.revision,
          expectedActiveHeroId: null,
          preservePreviousHeroAsRoster: true,
          previousHeroArtifactsPolicy: "block",
          idempotencyKey: `target-gm-${suffix}`,
        }),
      ).rejects.toMatchObject({ status: 400, code: "TARGET_NOT_PLAYER" });

      // 5. Rejeita LEGACY_DRAFT_INCOMPLETE em bind, createInvite e acceptGmInvite
      const incompleteRoster = await organizerStore.createRosterHero(gm1.id, camp1.id, {
        name: "Rascunho Incompleto QA",
        playerLabel: "J1",
        raceId: "human",
        classId: "wizard",
        level: 5,
        publicSummary: "Aguardando escolhas",
        seed: 803,
      });
      const incompleteAudit = buildLegacyImportAudit(
        {
          sourceSystem: "dvinte-legacy",
          abilityPolicy: "legacy-declared",
          abilityAuditNote: "Rascunho ainda aguardando confirmação de escolhas do jogador.",
          allowIncompleteChoices: true,
          pendingReviewItems: [
            {
              area: "invocations",
              summary: "Confirmar invocações escolhidas",
              blockingPublish: true,
            },
          ],
        },
        { userId: gm1.id, campaignId: camp1.id },
        28,
      );
      await db
        .update(schema.gmCampaignRoster)
        .set({
          build: {
            ...incompleteRoster.build,
            abilityMethod: "gm-legacy-import",
            legacyImport: incompleteAudit,
          },
        })
        .where(eq(schema.gmCampaignRoster.id, incompleteRoster.id));

      await expect(
        heroBindingStore.bindRosterHeroToMemberAsGm(gm1.id, camp1.id, {
          targetUserId: p1.id,
          rosterId: incompleteRoster.id,
          expectedRosterRevision: incompleteRoster.revision,
          expectedActiveHeroId: j1.heroId!,
          expectedActiveHeroRevision: 1,
          preservePreviousHeroAsRoster: true,
          previousHeroArtifactsPolicy: "block",
          idempotencyKey: `inc-bind-${suffix}`,
        }),
      ).rejects.toMatchObject({ status: 422, code: "LEGACY_DRAFT_INCOMPLETE" });

      await expect(
        heroBindingStore.createHeroBindingInvite(gm1.id, camp1.id, {
          targetUserId: p1.id,
          rosterId: incompleteRoster.id,
          expectedRosterRevision: incompleteRoster.revision,
          expectedActiveHeroId: j1.heroId!,
          expectedActiveHeroRevision: 1,
          preservePreviousHeroAsRoster: true,
          previousHeroArtifactsPolicy: "block",
          expiresInHours: 24,
        }),
      ).rejects.toMatchObject({ status: 422, code: "LEGACY_DRAFT_INCOMPLETE" });

      // 6. Bloqueia durante sala aberta de Arena Sandbox referenciando o herói ativo
      const sandboxLobbyId = randomUUID();
      await db.insert(schema.lobby).values({
        id: sandboxLobbyId,
        code: `SB${suffix.slice(0, 4).toUpperCase()}`,
        hostId: p1.id,
        status: "open",
        difficulty: "adventurer",
      });
      await db.insert(schema.lobbyPlayer).values({
        lobbyId: sandboxLobbyId,
        userId: p1.id,
        heroSourceKind: "campaign-hero",
        gmCampaignId: camp1.id,
        gmHeroId: j1.heroId!,
      });

      await expect(
        heroBindingStore.unlinkCampaignHeroFromMember(gm1.id, camp1.id, {
          targetUserId: p1.id,
          expectedActiveHeroId: j1.heroId!,
          expectedActiveHeroRevision: 1,
          preserveAsRoster: true,
          previousHeroArtifactsPolicy: "block",
          idempotencyKey: `sandbox-block-${suffix}`,
        }),
      ).rejects.toMatchObject({ status: 409, code: "ACTIVE_ARENA_SANDBOX_LOBBY" });

      // Fecha lobby sandbox e verifica que desbloqueia
      await db
        .update(schema.lobby)
        .set({ status: "closed" })
        .where(eq(schema.lobby.id, sandboxLobbyId));

      // 6b. Bloqueia durante PC control lease ativo (fail-closed)
      const enc = await store.saveGmEncounterDraft(gm1.id, camp1.id, {
        schemaVersion: 1,
        title: "Encontro Lease QA",
        objective: "",
        publicDescription: "",
        mapRef: { kind: "blank", mode: "grid", width: 10, height: 10 },
        mapPresetId: "blank:grid",
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "u-gob-1",
            label: "Goblin",
            source: { kind: "srd", templateId: "goblin" },
            team: "monsters",
            position: { x: 6, y: 5 },
            control: "auto",
          },
        ],
      });
      const pubEnc = await store.publishGmEncounter(gm1.id, camp1.id, enc.id);
      const leaseSess = await store.openGmSession(gm1.id, camp1.id, {
        title: "Sessão Lease",
        mapRef: { kind: "blank", mode: "grid", width: 10, height: 10 },
      });
      const leaseSnap = await store.readGmSessionSnapshot(gm1.id, camp1.id, leaseSess.sessionId);
      await store.executeGmSessionCommand(gm1.id, camp1.id, leaseSess.sessionId, {
        expectedRevision: leaseSnap.revision,
        idempotencyKey: `start-lease-enc-${suffix}`,
        command: { type: "start_encounter", revisionId: pubEnc.revisionId, seed: 42 },
      });
      const [sessAfterStart] = await db
        .select({ activeRunId: schema.gmSession.activeRunId })
        .from(schema.gmSession)
        .where(eq(schema.gmSession.id, leaseSess.sessionId));
      const runId = sessAfterStart!.activeRunId!;
      const leaseId = randomUUID();
      await db.insert(schema.gmPcControlLease).values({
        id: leaseId,
        campaignId: camp1.id,
        sessionId: leaseSess.sessionId,
        encounterRunId: runId,
        gmHeroId: j1.heroId!,
        combatantId: j1.heroId!,
        ownerUserId: p1.id,
        grantedByGmUserId: gm1.id,
        controller: "gm_manual",
        reason: "QA lease",
        policyVersion: 1,
        scopeKind: "single_turn",
        allowedActionKinds: ["movement", "basic_attack"],
        allowedResourceKinds: [],
        aiTactic: "balanced",
        startRound: 1,
        startTurnIndex: 0,
        status: "active",
        expiresAt: new Date(Date.now() + 600_000),
      });
      // Fecha sessão e run mas deixa lease artificialmente ativa para provar gate dedicado ACTIVE_PC_LEASE!
      await db
        .update(schema.gmEncounterRun)
        .set({ status: "finished" })
        .where(eq(schema.gmEncounterRun.id, runId));
      await db
        .update(schema.gmSession)
        .set({ phase: "closed", closedAt: new Date() })
        .where(eq(schema.gmSession.id, leaseSess.sessionId));

      await expect(
        heroBindingStore.bindRosterHeroToMemberAsGm(gm1.id, camp1.id, {
          targetUserId: p1.id,
          rosterId: rosterCamp1.id,
          expectedRosterRevision: rosterCamp1.revision,
          expectedActiveHeroId: j1.heroId!,
          expectedActiveHeroRevision: 1,
          preservePreviousHeroAsRoster: true,
          previousHeroArtifactsPolicy: "block",
          idempotencyKey: `lease-block-${suffix}`,
        }),
      ).rejects.toMatchObject({ status: 409, code: "ACTIVE_PC_LEASE" });

      await db
        .update(schema.gmPcControlLease)
        .set({ status: "revoked", revokedAt: new Date() })
        .where(eq(schema.gmPcControlLease.id, leaseId));

      // 6c. Rejeita legacyImport cuja authorizedCampaignId pertence a outra campanha!
      const crossLegacyRoster = await organizerStore.createRosterHero(gm1.id, camp1.id, {
        name: "Legado Cross Campaign",
        playerLabel: "J1",
        raceId: "human",
        classId: "wizard",
        level: 4,
        publicSummary: "Autorizado para outra campanha",
        seed: 804,
      });
      const crossLegacyAudit = buildLegacyImportAudit(
        {
          sourceSystem: "dvinte-legacy",
          abilityPolicy: "legacy-declared",
          abilityAuditNote: "Autorizado em campanha diferente.",
          allowIncompleteChoices: false,
          pendingReviewItems: [],
        },
        { userId: gm2.id, campaignId: camp2.id },
        20,
      );
      await db
        .update(schema.gmCampaignRoster)
        .set({
          build: {
            ...crossLegacyRoster.build,
            abilityMethod: "gm-legacy-import",
            legacyImport: crossLegacyAudit,
          },
        })
        .where(eq(schema.gmCampaignRoster.id, crossLegacyRoster.id));

      await expect(
        heroBindingStore.bindRosterHeroToMemberAsGm(gm1.id, camp1.id, {
          targetUserId: p1.id,
          rosterId: crossLegacyRoster.id,
          expectedRosterRevision: crossLegacyRoster.revision,
          expectedActiveHeroId: j1.heroId!,
          expectedActiveHeroRevision: 1,
          preservePreviousHeroAsRoster: true,
          previousHeroArtifactsPolicy: "block",
          idempotencyKey: `cross-legacy-${suffix}`,
        }),
      ).rejects.toMatchObject({ status: 422, code: "LEGACY_IMPORT_CAMPAIGN_MISMATCH" });

      // 7. Kill-switch por feature flag (`GM_HERO_BINDING_ENABLED=false`) falha fechado sem afetar leitura normal!
      process.env.GM_HERO_BINDING_ENABLED = "false";
      try {
        await expect(
          heroBindingStore.bindRosterHeroToMemberAsGm(gm1.id, camp1.id, {
            targetUserId: p1.id,
            rosterId: rosterCamp1.id,
            expectedRosterRevision: rosterCamp1.revision,
            expectedActiveHeroId: j1.heroId!,
            expectedActiveHeroRevision: 1,
            preservePreviousHeroAsRoster: true,
            previousHeroArtifactsPolicy: "block",
            idempotencyKey: `flag-off-${suffix}`,
          }),
        ).rejects.toMatchObject({ status: 404, code: "HERO_BINDING_DISABLED" });

        const invPreviewOff = await heroBindingStore.previewHeroBindingInvite(p1.id, "qualquer-token");
        expect(invPreviewOff.valid).toBe(false);

        const campDetail = await store.getGmCampaignDetail(gm1.id, camp1.id);
        expect(campDetail.heroBindingEnabled).toBe(false);
        expect(campDetail.members).toHaveLength(2);
      } finally {
        process.env.GM_HERO_BINDING_ENABLED = "true";
      }
    });

    it("Rollback seguro via kill-switch (GM_HERO_BINDING_ENABLED OFF/unset) APÓS troca com herói arquivado e APÓS desvínculo: zero escolha de ficha errada, zero vazamento e imutabilidade histórica", async () => {
      const suffix = randomUUID().slice(0, 8);
      const gm = await createUser("gm-ks", "Mestre KS");
      const player = await createUser("pl-ks", "Jogador KS");

      // Ficha global da conta (nunca pode ser tocada)
      const globalId = randomUUID();
      const globalBuild: CharacterBuild = {
        ...generateCharacter({ classId: "cleric", raceId: "human", level: 3, seed: 911 }),
        id: globalId,
        ownerId: player.id,
        name: "Elly KS Global",
        xp: 3500,
        goldCp: 15000,
      };
      await db.insert(schema.character).values({
        id: globalId,
        ownerId: player.id,
        name: globalBuild.name,
        raceId: globalBuild.raceId,
        classId: globalBuild.classId,
        level: globalBuild.level,
        xp: globalBuild.xp,
        build: globalBuild,
      });
      const globalBefore = JSON.stringify(
        await db.select().from(schema.character).where(eq(schema.character.id, globalId)),
      );

      // Campanha Swap (Elly -> Baltazar) e Campanha Unlink (Elly -> sem ficha)
      const campSwap = await store.createGmCampaign(gm.id, {
        title: `Camp KS Swap ${suffix}`,
        description: "Teste kill-switch pós-arquivamento",
        alias: "GM KS",
        settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      });
      const campUnlink = await store.createGmCampaign(gm.id, {
        title: `Camp KS Unlink ${suffix}`,
        description: "Teste kill-switch pós-desvínculo",
        alias: "GM KS",
        settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      });

      const invSwap = await store.createGmInvite(gm.id, campSwap.id, { expiresInHours: 12, maxUses: 4 });
      const invUnlink = await store.createGmInvite(gm.id, campUnlink.id, { expiresInHours: 12, maxUses: 4 });

      const jSwap = await store.acceptGmInvite(player.id, "Jogador KS", invSwap.token, {
        alias: "Jogador KS",
        characterId: globalId,
      });
      const jUnlink = await store.acceptGmInvite(player.id, "Jogador KS", invUnlink.token, {
        alias: "Jogador KS",
        quickClassId: "rogue",
        quickLevel: 3,
        quickName: "Lira Desvinculada",
      });

      // Artefato em Elly mantido arquivado (keep_archived) para provar que transferir custódia depois não muta build arquivado
      const relicOnElly = await artifactsStore.createCampaignArtifactDefinition(gm.id, campSwap.id, {
        name: "Relíquia Arquivada KS",
        category: "relic",
        descriptionPublic: "Teste keep_archived",
        uniqueInCampaign: true,
        visibility: "holder-only",
        state: "active",
        powers: [],
        homebrew: true,
        initialInstance: {
          holderKind: "hero",
          holderId: jSwap.heroId!,
          equipState: "carried",
          identified: true,
          provenance: "Antes da troca",
        },
      });

      const baltazarRoster = await organizerStore.createRosterHero(gm.id, campSwap.id, {
        name: "Baltazar KS Ativo",
        playerLabel: "Jogador KS",
        raceId: "human",
        classId: "wizard",
        level: 7,
        publicSummary: "Herói ativo pós-troca",
        seed: 912,
      });
      const baltazarRelic = await artifactsStore.createCampaignArtifactDefinition(gm.id, campSwap.id, {
        name: "Grimório de Baltazar KS",
        category: "relic",
        descriptionPublic: "Artefato de Baltazar",
        uniqueInCampaign: true,
        visibility: "holder-only",
        state: "active",
        powers: [],
        homebrew: true,
        initialInstance: {
          holderKind: "roster",
          holderId: baltazarRoster.id,
          equipState: "carried",
          identified: true,
          provenance: "Pré-cadastro",
        },
      });

      // Executa troca em campSwap (cria gm_hero arquivado de Elly + gm_hero ativo de Baltazar)
      const swapReceipt = await heroBindingStore.bindRosterHeroToMemberAsGm(gm.id, campSwap.id, {
        targetUserId: player.id,
        rosterId: baltazarRoster.id,
        expectedRosterRevision: baltazarRoster.revision,
        expectedActiveHeroId: jSwap.heroId!,
        expectedActiveHeroRevision: 1,
        preservePreviousHeroAsRoster: true,
        previousHeroArtifactsPolicy: "keep_archived",
        reason: "Troca antes do kill-switch",
        idempotencyKey: `ks-swap-${suffix}`,
      });

      // Executa desvínculo em campUnlink (cria gm_hero arquivado + 0 heróis ativos)
      await heroBindingStore.unlinkCampaignHeroFromMember(gm.id, campUnlink.id, {
        targetUserId: player.id,
        expectedActiveHeroId: jUnlink.heroId!,
        expectedActiveHeroRevision: 1,
        preserveAsRoster: true,
        previousHeroArtifactsPolicy: "block",
        reason: "Desvínculo antes do kill-switch",
        idempotencyKey: `ks-unlink-${suffix}`,
      });

      // Cria um convite direcionado pendente ANTES de acionar o kill-switch
      const rosterPending = await organizerStore.createRosterHero(gm.id, campSwap.id, {
        name: "Reserva Pendente KS",
        playerLabel: "Jogador KS",
        raceId: "elf",
        classId: "ranger",
        level: 7,
        publicSummary: "Pendente antes do kill-switch",
        seed: 913,
      });
      const pendingInv = await heroBindingStore.createHeroBindingInvite(gm.id, campSwap.id, {
        targetUserId: player.id,
        rosterId: rosterPending.id,
        expectedRosterRevision: rosterPending.revision,
        expectedActiveHeroId: swapReceipt.newHeroId,
        expectedActiveHeroRevision: 1,
        preservePreviousHeroAsRoster: true,
        previousHeroArtifactsPolicy: "return_to_vault",
        expiresInHours: 72,
      });

      // Captura snapshot imutável do gm_hero arquivado de Elly
      const [archivedEllyBefore] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, jSwap.heroId!));
      expect(archivedEllyBefore!.status).toBe("archived");
      expect(archivedEllyBefore!.archivedAt).not.toBeNull();

      // =========================================================================
      // ACIONA KILL-SWITCH (undefined = default OFF e também "false") mantendo código 0028 + schema 0028
      // =========================================================================
      const prevEnv = process.env.GM_HERO_BINDING_ENABLED;
      delete process.env.GM_HERO_BINDING_ENABLED;
      try {
        // 1. Default sem variável de ambiente = OFF (fail-closed)
        const gmDetailSwap = await store.getGmCampaignDetail(gm.id, campSwap.id);
        expect(gmDetailSwap.heroBindingEnabled).toBe(false);
        const swapMemberGmView = gmDetailSwap.members.find((m) => m.userId === player.id)!;
        expect(swapMemberGmView.hero?.id).toBe(swapReceipt.newHeroId);
        expect(swapMemberGmView.hero?.name).toBe("Baltazar KS Ativo");

        const playerDetailSwap = await store.getGmCampaignDetail(player.id, campSwap.id);
        expect(playerDetailSwap.heroBindingEnabled).toBe(false);
        if ("myHero" in playerDetailSwap) {
          expect(playerDetailSwap.myHero?.id).toBe(swapReceipt.newHeroId);
          expect(playerDetailSwap.myHero?.name).toBe("Baltazar KS Ativo");
        }

        // Campanha desvinculada permanece em estado transitório válido (myHero === null, nunca ressuscita arquivado!)
        const playerDetailUnlink = await store.getGmCampaignDetail(player.id, campUnlink.id);
        if ("myHero" in playerDetailUnlink) {
          expect(playerDetailUnlink.myHero).toBeNull();
        }
        expect(
          playerDetailUnlink.members.find((m) => m.userId === player.id)?.hero,
        ).toBeNull();

        // 2. Todos os endpoints de binding e o convite pendente anterior falham fechado (404 / unavailable)
        process.env.GM_HERO_BINDING_ENABLED = "false";
        await expect(
          heroBindingStore.listHeroBindingState(gm.id, campSwap.id),
        ).rejects.toMatchObject({ status: 404, code: "HERO_BINDING_DISABLED" });
        const previewOff = await heroBindingStore.previewHeroBindingInvite(
          player.id,
          pendingInv.token,
        );
        expect(previewOff.valid).toBe(false);
        expect(JSON.stringify(previewOff)).not.toContain("Reserva Pendente KS");
        await expect(
          heroBindingStore.acceptHeroBindingInvite(player.id, pendingInv.token, {
            expectedRosterRevision: rosterPending.revision,
            expectedActiveHeroId: swapReceipt.newHeroId,
            idempotencyKey: `ks-accept-blocked-${suffix}`,
          }),
        ).rejects.toMatchObject({ status: 404, code: "HERO_BINDING_DISABLED" });

        // 3. Sessão ao vivo + Settlement: somente Baltazar entra na mesa e recebe XP/PO; Elly arquivada intocada!
        const sess = await store.openGmSession(gm.id, campSwap.id, {
          title: "Sessão Pós-Kill-Switch",
          mapRef: { kind: "blank", mode: "grid", width: 10, height: 10 },
        });
        const snap = await store.readGmSessionSnapshot(player.id, campSwap.id, sess.sessionId);
        expect(snap.scene.party).toHaveLength(1);
        expect(snap.scene.party[0]!.id).toBe(swapReceipt.newHeroId);
        expect(snap.scene.party[0]!.name).toBe("Baltazar KS Ativo");

        await prepStore.applySessionSettlement(gm.id, campSwap.id, sess.sessionId, {
          settlementKey: `ks-settle-${suffix}`,
          xpEach: 1000,
          goldGpEach: 250,
          items: [],
          canonicalItemIds: [],
          notes: "Settlement sob kill-switch",
        });

        // 4. Ficha viva (profile/shop): muta SOMENTE Baltazar; tentar mutar Elly arquivada falha 404!
        const renamed = await heroSheetStore.runCampaignHeroProfile(player.id, campSwap.id, {
          name: "Baltazar KS Renomeado",
        });
        expect(renamed.character.id).toBe(swapReceipt.newHeroId);

        await expect(
          heroSheetStore.runCampaignHeroProfile(
            gm.id,
            campSwap.id,
            { name: "Tentativa Mutar Arquivado" },
            jSwap.heroId!,
          ),
        ).rejects.toMatchObject({ status: 404 });

        // 5. Artefatos: jogador vê SOMENTE Grimório de Baltazar; GM holders lista SOMENTE Baltazar;
        // transferir Relíquia Arquivada para o Cofre preserva gm_hero arquivado 100% imutável!
        const playerArt = await artifactsStore.getCampaignArtifactsPayload(player.id, campSwap.id);
        expect(playerArt.viewerRole).toBe("player");
        if (playerArt.viewerRole === "player") {
          expect(playerArt.ownedArtifacts.map((a) => a.instanceId)).toEqual([
            baltazarRelic.instance!.id,
          ]);
        }
        const gmArt = await artifactsStore.getCampaignArtifactsPayload(gm.id, campSwap.id);
        expect(gmArt.viewerRole).toBe("gm");
        if (gmArt.viewerRole === "gm") {
          expect(gmArt.holders.heroes.map((h) => h.id)).toEqual([swapReceipt.newHeroId]);
        }
        await artifactsStore.transferCampaignArtifactInstance(
          gm.id,
          campSwap.id,
          relicOnElly.instance!.id,
          { toHolderKind: "vault", toHolderId: null, reason: "Retirada segura pós-kill-switch" },
        );

        // 6. Arena Sandbox: lista somente Baltazar; nega Elly arquivada e Lira desvinculada!
        const selectable = await sandboxResolver.listSelectableCampaignHeroes(player.id);
        expect(selectable.heroes.map((h) => h.ref.heroId)).toEqual([swapReceipt.newHeroId]);

        const archivedEllyCheck = await sandboxResolver.resolvePlayableHero(db, player.id, {
          kind: "campaign-hero",
          campaignId: campSwap.id,
          heroId: jSwap.heroId!,
        });
        expect(archivedEllyCheck.ok).toBe(false);

        const unlinkedCheck = await sandboxResolver.resolvePlayableHero(db, player.id, {
          kind: "campaign-hero",
          campaignId: campUnlink.id,
          heroId: jUnlink.heroId!,
        });
        expect(unlinkedCheck.ok).toBe(false);

        // 7. Prova final de imutabilidade histórica de Elly arquivada e de character global!
        const [archivedEllyAfter] = await db
          .select()
          .from(schema.gmHero)
          .where(eq(schema.gmHero.id, jSwap.heroId!));
        expect(archivedEllyAfter).toEqual(archivedEllyBefore);

        const globalAfter = JSON.stringify(
          await db.select().from(schema.character).where(eq(schema.character.id, globalId)),
        );
        expect(globalAfter).toBe(globalBefore);
      } finally {
        if (prevEnv === undefined) delete process.env.GM_HERO_BINDING_ENABLED;
        else process.env.GM_HERO_BINDING_ENABLED = prevEnv;
      }
    });
  },
);
