import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import type { CharacterBlueprint } from "@/lib/server/gm-copilot/character-build";

const TEST_DB_URL =
  process.env.GM_ROSTER_IMPORT_QA_DATABASE_URL?.trim() ||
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

const SYNTHETIC_LEGACY_WARLOCK_BLUEPRINT: CharacterBlueprint = {
  name: "Vesper Teste Legado",
  mode: "custom",
  raceId: "human",
  classId: "warlock",
  level: 6,
  classes: [
    { classId: "warlock", level: 5 },
    { classId: "binder", level: 1 },
  ],
  alignment: "CB",
  abilityMethod: "gm-legacy-import",
  pointBuyBudget: 32,
  baseScores: { str: 12, dex: 16, con: 14, int: 10, wis: 10, cha: 16 },
  levelScores: { cha: 1 },
  feats: ["point-blank-shot", "precise-shot", "combat-casting", "improved-initiative"],
  languages: ["Comum", "Infernal"],
  skillRanks: {
    "knowledge-arcana": 6,
    concentration: 6,
    intimidate: 6,
  },
  warlockInvocations: ["eldritch-glaive", "see-the-unseen", "eldritch-spear"],
  binderState: {
    activePacts: [],
    candidateVestigeId: "naberius",
  },
  weaponId: "dagger",
  armorId: "leather",
  shieldId: null,
  bag: [],
  legacyImport: {
    sourceSystem: "synthetic-test-suite",
    sourceRef: "fixture/999",
    abilityPolicy: "legacy-declared",
    abilityAuditNote: "Fixture sintética para teste automatizado de importação JSON do Mestre.",
    historicalMaxHp: 44,
    hpDivergenceReason: "PV histórico sintético dentro da faixa de dados de vida rolados.",
    allowIncompleteChoices: false,
    pendingReviewItems: [
      { area: "invocations", summary: "Revisar invocações sintéticas no teste.", blockingPublish: false },
    ],
  },
};

describe.skipIf(!HAS_QA_DB)(
  "GM Roster Blueprint JSON Import & Hero Binding Campaign Allowlist (Postgres descartável)",
  () => {
    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let importMod: typeof import("./roster-blueprint-import");
    let bindingMod: typeof import("./hero-binding-store");

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("Use apenas um Postgres loopback descartável para testes QA.");
      }
      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.GM_CAMPAIGN_ENABLED = "true";
      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      importMod = await import("./roster-blueprint-import");
      bindingMod = await import("./hero-binding-store");
    });

    it("valida prévia, exige GM, bloqueia hash divergente e rascunho incompleto, grava com idempotência e respeita allowlist de campanha no Hero Binding", async () => {
      const gmId = `gm-roster-${randomUUID().slice(0, 8)}`;
      const playerId = `pl-roster-${randomUUID().slice(0, 8)}`;
      const campAllowedId = randomUUID();
      const campBlockedId = randomUUID();
      const now = new Date();

      await db.insert(schema.user).values([
        {
          id: gmId,
          name: "GM Teste",
          email: `${gmId}@example.test`,
          emailVerified: true,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: playerId,
          name: "Jogador Teste",
          email: `${playerId}@example.test`,
          emailVerified: true,
          createdAt: now,
          updatedAt: now,
        },
      ]);

      for (const cid of [campAllowedId, campBlockedId]) {
        await db.insert(schema.gmCampaign).values({
          id: cid,
          ownerId: gmId,
          title: `Campanha ${cid.slice(0, 6)}`,
          description: "Teste",
          status: "active",
          settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
          revision: 1,
          createdAt: now,
          updatedAt: now,
        });
        await db.insert(schema.gmMember).values([
          {
            campaignId: cid,
            userId: gmId,
            role: "gm",
            alias: "Mestre",
            status: "active",
            joinedAt: now,
          },
          {
            campaignId: cid,
            userId: playerId,
            role: "player",
            alias: "Jogador",
            status: "active",
            joinedAt: now,
          },
        ]);
      }

      // 1. Jogador comum não pode pré-visualizar nem importar no elenco
      await expect(
        importMod.previewGmRosterBlueprint(playerId, campAllowedId, {
          mode: "preview",
          blueprint: SYNTHETIC_LEGACY_WARLOCK_BLUEPRINT,
          seed: 12345,
          playerLabel: "Jogador",
          publicSummary: "Teste",
        }),
      ).rejects.toMatchObject({ status: 403 });

      // 2. GM pré-visualiza sem persistir nada
      const preview = await importMod.previewGmRosterBlueprint(gmId, campAllowedId, {
        mode: "preview",
        blueprint: SYNTHETIC_LEGACY_WARLOCK_BLUEPRINT,
        seed: 12345,
        playerLabel: "Jogador",
        publicSummary: "Resumo sintético",
        privateNotes: "Notas privadas",
      });
      expect(preview.ok).toBe(true);
      expect(preview.valid).toBe(true);
      expect(preview.previewHash).toMatch(/^[a-f0-9]{64}$/);
      expect(preview.combatSummary?.hp).toBe(44);
      const rosterBefore = await db
        .select()
        .from(schema.gmCampaignRoster)
        .where(eq(schema.gmCampaignRoster.campaignId, campAllowedId));
      expect(rosterBefore).toHaveLength(0);

      // 3. Commit com hash divergente é rejeitado com 409 PREVIEW_HASH_MISMATCH
      await expect(
        importMod.commitGmRosterBlueprint(gmId, campAllowedId, {
          mode: "commit",
          blueprint: SYNTHETIC_LEGACY_WARLOCK_BLUEPRINT,
          seed: 12345,
          expectedPreviewHash: "0".repeat(64),
          idempotencyKey: "vesper-bad-hash-1",
          playerLabel: "Jogador",
          publicSummary: "Resumo sintético",
        }),
      ).rejects.toMatchObject({ status: 409, code: "PREVIEW_HASH_MISMATCH" });

      // 4. Commit com rascunho incompleto é bloqueado fail-closed
      const incompleteBlueprint: CharacterBlueprint = {
        ...SYNTHETIC_LEGACY_WARLOCK_BLUEPRINT,
        legacyImport: {
          ...SYNTHETIC_LEGACY_WARLOCK_BLUEPRINT.legacyImport!,
          allowIncompleteChoices: true,
        },
      };
      const incompletePreview = await importMod.previewGmRosterBlueprint(gmId, campAllowedId, {
        mode: "preview",
        blueprint: incompleteBlueprint,
        seed: 12345,
        playerLabel: "Jogador",
        publicSummary: "",
      });
      expect(incompletePreview.incompleteDraft).toBe(true);
      expect(incompletePreview.ok).toBe(false);
      await expect(
        importMod.commitGmRosterBlueprint(gmId, campAllowedId, {
          mode: "commit",
          blueprint: incompleteBlueprint,
          seed: 12345,
          expectedPreviewHash: incompletePreview.previewHash!,
          idempotencyKey: "vesper-incomplete-1",
          playerLabel: "Jogador",
          publicSummary: "",
        }),
      ).rejects.toMatchObject({ status: 400, code: "LEGACY_DRAFT_INCOMPLETE" });

      // 5. Commit válido com previewHash oficial do servidor grava no elenco sem dono
      const committed = await importMod.commitGmRosterBlueprint(gmId, campAllowedId, {
        mode: "commit",
        blueprint: SYNTHETIC_LEGACY_WARLOCK_BLUEPRINT,
        seed: 12345,
        expectedPreviewHash: preview.previewHash!,
        idempotencyKey: "vesper-commit-1",
        playerLabel: "Jogador",
        publicSummary: "Resumo sintético",
        privateNotes: "Notas privadas",
      });
      expect(committed.ok).toBe(true);
      expect(committed.idempotentReplay).toBe(false);
      expect(committed.rosterHero.name).toBe("Vesper Teste Legado");
      expect(committed.rosterHero.claimedByUserId).toBeNull();
      expect(committed.rosterHero.linkedHeroId).toBeNull();
      expect(committed.rosterHero.build.ownerId).toBeUndefined();
      expect(committed.rosterHero.build.legacyImport?.authorizedByUserId).toBe(gmId);
      expect(committed.rosterHero.build.legacyImport?.authorizedCampaignId).toBe(campAllowedId);

      // 6. Replay idempotente retorna o mesmo registro sem duplicar
      const replay = await importMod.commitGmRosterBlueprint(gmId, campAllowedId, {
        mode: "commit",
        blueprint: SYNTHETIC_LEGACY_WARLOCK_BLUEPRINT,
        seed: 12345,
        expectedPreviewHash: preview.previewHash!,
        idempotencyKey: "vesper-commit-1",
        playerLabel: "Jogador",
        publicSummary: "Resumo sintético",
        privateNotes: "Notas privadas",
      });
      expect(replay.idempotentReplay).toBe(true);
      expect(replay.rosterHero.id).toBe(committed.rosterHero.id);
      const rosterAfter = await db
        .select()
        .from(schema.gmCampaignRoster)
        .where(eq(schema.gmCampaignRoster.campaignId, campAllowedId));
      expect(rosterAfter).toHaveLength(1);

      // 7. Reutilizar mesma idempotencyKey com payload diferente retorna 409 IDEMPOTENCY_CONFLICT
      await expect(
        importMod.commitGmRosterBlueprint(gmId, campAllowedId, {
          mode: "commit",
          blueprint: SYNTHETIC_LEGACY_WARLOCK_BLUEPRINT,
          seed: 12345,
          expectedPreviewHash: preview.previewHash!,
          idempotencyKey: "vesper-commit-1",
          playerLabel: "Outro Jogador",
          publicSummary: "Mudou",
        }),
      ).rejects.toMatchObject({ status: 409, code: "IDEMPOTENCY_CONFLICT" });

      // 8. GM_HERO_BINDING_CAMPAIGN_ALLOWLIST libera apenas campAllowedId e bloqueia campBlockedId
      const prevBindingFlag = process.env.GM_HERO_BINDING_ENABLED;
      const prevBindingAllowlist = process.env.GM_HERO_BINDING_CAMPAIGN_ALLOWLIST;
      try {
        process.env.GM_HERO_BINDING_ENABLED = "true";
        process.env.GM_HERO_BINDING_CAMPAIGN_ALLOWLIST = campAllowedId;

        const allowedState = await bindingMod.listHeroBindingState(gmId, campAllowedId);
        expect(allowedState.enabled).toBe(true);

        await expect(bindingMod.listHeroBindingState(gmId, campBlockedId)).rejects.toMatchObject({
          status: 404,
          code: "HERO_BINDING_DISABLED",
        });
      } finally {
        if (prevBindingFlag === undefined) delete process.env.GM_HERO_BINDING_ENABLED;
        else process.env.GM_HERO_BINDING_ENABLED = prevBindingFlag;
        if (prevBindingAllowlist === undefined) delete process.env.GM_HERO_BINDING_CAMPAIGN_ALLOWLIST;
        else process.env.GM_HERO_BINDING_CAMPAIGN_ALLOWLIST = prevBindingAllowlist;
      }
    });
  },
);
