import { createHash, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { gmCampaign, gmImportBatch, gmMember } from "@/lib/db/schema";
import type {
  RosterBlueprintCommitResponse,
  RosterBlueprintPreviewResponse,
} from "@/lib/game/gm-campaign/roster-blueprint-import";
import {
  characterBlueprintSchema,
  compileAndValidateCharacterBlueprint,
  formatCharacterPreviewText,
  safeOptionalTextSchema,
} from "@/lib/server/gm-copilot/character-build";
import { GmCampaignError } from "./errors";
import { createRosterHeroTx } from "./organizer-store";

const rosterBlueprintIdempotencyKeySchema = z
  .string()
  .trim()
  .regex(
    /^[a-zA-Z0-9._:-]{6,100}$/,
    "idempotencyKey deve ter 6–100 caracteres (letras, números, ponto, hífen, underscore ou ':').",
  );

const sharedFields = {
  blueprint: characterBlueprintSchema,
  seed: z.number().int().min(1).max(2_147_483_647).optional(),
  playerLabel: safeOptionalTextSchema(40, "playerLabel").default(""),
  publicSummary: safeOptionalTextSchema(500, "publicSummary").default(""),
  privateNotes: safeOptionalTextSchema(4000, "privateNotes"),
};

export const rosterBlueprintImportPreviewSchema = z
  .object({
    mode: z.literal("preview"),
    ...sharedFields,
  })
  .strict();

export const rosterBlueprintImportCommitSchema = z
  .object({
    mode: z.literal("commit"),
    ...sharedFields,
    idempotencyKey: rosterBlueprintIdempotencyKeySchema,
    expectedPreviewHash: z
      .string()
      .trim()
      .regex(/^[a-f0-9]{64}$/, "expectedPreviewHash deve ser o hash SHA-256 retornado pela prévia do servidor."),
  })
  .strict();

export const rosterBlueprintImportRequestSchema = z.discriminatedUnion("mode", [
  rosterBlueprintImportPreviewSchema,
  rosterBlueprintImportCommitSchema,
]);

export type RosterBlueprintImportPreviewInput = z.infer<typeof rosterBlueprintImportPreviewSchema>;
export type RosterBlueprintImportCommitInput = z.infer<typeof rosterBlueprintImportCommitSchema>;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => stableJson(v)).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(",")}}`;
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function pgErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== "object") return undefined;
  const code =
    (err as { code?: unknown; cause?: { code?: unknown } }).code ??
    (err as { cause?: { code?: unknown } }).cause?.code;
  return typeof code === "string" ? code : undefined;
}

async function requireActiveCampaignGm(tx: Tx, campaignId: string, userId: string): Promise<void> {
  const [member] = await tx
    .select({ role: gmMember.role })
    .from(gmMember)
    .where(
      and(
        eq(gmMember.campaignId, campaignId),
        eq(gmMember.userId, userId),
        eq(gmMember.status, "active"),
      ),
    );
  if (!member) throw new GmCampaignError("Acesso indisponível.", 404);
  if (member.role !== "gm") {
    throw new GmCampaignError("Apenas o mestre pode importar fichas no elenco.", 403);
  }
  const [camp] = await tx
    .select({ id: gmCampaign.id, status: gmCampaign.status })
    .from(gmCampaign)
    .where(eq(gmCampaign.id, campaignId));
  if (!camp) throw new GmCampaignError("Campanha não encontrada.", 404);
  if (camp.status === "archived") {
    throw new GmCampaignError("Campanha arquivada não aceita novas fichas no elenco.", 409);
  }
}

/**
 * Pré-visualiza e valida uma ficha blueprint no compilador oficial do servidor (sem persistir).
 * Exclusivo para GM ativo da campanha; habilita `allowLegacyImport` com identidade auditada.
 */
export async function previewGmRosterBlueprint(
  userId: string,
  campaignId: string,
  input: RosterBlueprintImportPreviewInput,
): Promise<RosterBlueprintPreviewResponse> {
  await db.transaction(
    async (tx) => {
      await requireActiveCampaignGm(tx, campaignId, userId);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );

  const compiled = compileAndValidateCharacterBlueprint(input.blueprint, {
    seed: input.seed,
    allowLegacyImport: true,
    legacyImportActor: { userId, campaignId },
  });
  const incompleteDraft = Boolean(compiled.build?.legacyImport?.allowIncompleteChoices);

  return {
    ok: compiled.valid && Boolean(compiled.combatantSmoke) && !incompleteDraft,
    valid: compiled.valid,
    incompleteDraft,
    status: compiled.status,
    seed: compiled.seed,
    previewHash: compiled.previewHash,
    rulesVersion: compiled.rulesVersion,
    combatSummary: compiled.combatantSmoke
      ? {
          hp: compiled.combatantSmoke.hp,
          ...(compiled.combatantSmoke.canonicalHp !== undefined
            ? { canonicalHp: compiled.combatantSmoke.canonicalHp }
            : {}),
          ...(compiled.combatantSmoke.hpDivergence !== undefined
            ? { hpDivergence: compiled.combatantSmoke.hpDivergence }
            : {}),
          ac: compiled.combatantSmoke.ac,
          touchAc: compiled.combatantSmoke.touchAc,
          flatFootedAc: compiled.combatantSmoke.flatFootedAc,
          bab: compiled.combatantSmoke.bab,
          initiative: compiled.combatantSmoke.initiative,
          speed: compiled.combatantSmoke.speed,
          saves: compiled.combatantSmoke.saves,
          casterLevel: compiled.combatantSmoke.casterLevel,
          ...(compiled.combatantSmoke.druidWildShapePerDay !== undefined
            ? { druidWildShapePerDay: compiled.combatantSmoke.druidWildShapePerDay }
            : {}),
          classSummary: compiled.combatantSmoke.classSummary,
          tacticalRole: compiled.combatantSmoke.tacticalRole,
          tokenId: compiled.combatantSmoke.tokenId,
        }
      : null,
    budget: compiled.budget
      ? {
          budgetGp: compiled.budget.budgetGp,
          spentGp: compiled.budget.spentGp,
          remainingGp: compiled.budget.remainingGp,
        }
      : null,
    errors: compiled.errors,
    warnings: compiled.warnings,
    supportBreakdown: compiled.supportBreakdown,
    legacyReconciliation: compiled.legacyReconciliation ?? null,
    previewText: formatCharacterPreviewText(compiled, "Prévia para elenco"),
  };
}

/**
 * Grava um herói pré-cadastrado no elenco (sem dono / sem claim) após:
 * 1) autorização de GM ativo em campanha ativa,
 * 2) verificação idempotente em `gm_import_batch` (sem duplicar),
 * 3) compilação + validação integral pelo motor oficial D&D 3.5,
 * 4) conferência estrita de `expectedPreviewHash` e bloqueio de rascunho incompleto.
 */
export async function commitGmRosterBlueprint(
  userId: string,
  campaignId: string,
  input: RosterBlueprintImportCommitInput,
): Promise<RosterBlueprintCommitResponse> {
  const scopedKey = `roster-blueprint:${input.idempotencyKey}`;
  const payloadHash = sha256(
    stableJson({
      blueprint: input.blueprint,
      seed: input.seed,
      expectedPreviewHash: input.expectedPreviewHash,
      playerLabel: input.playerLabel,
      publicSummary: input.publicSummary,
      privateNotes: input.privateNotes,
    }),
  );

  try {
    return await db.transaction(async (tx) => {
      await requireActiveCampaignGm(tx, campaignId, userId);

      const [prior] = await tx
        .select()
        .from(gmImportBatch)
        .where(
          and(
            eq(gmImportBatch.campaignId, campaignId),
            eq(gmImportBatch.actorId, userId),
            eq(gmImportBatch.idempotencyKey, scopedKey),
          ),
        );
      if (prior) {
        if (prior.payloadHash !== payloadHash) {
          throw new GmCampaignError(
            "Chave de idempotência já utilizada para outra ficha ou conteúdo diferente.",
            409,
            undefined,
            "IDEMPOTENCY_CONFLICT",
          );
        }
        return {
          ...(prior.receipt as unknown as RosterBlueprintCommitResponse),
          idempotentReplay: true,
        };
      }

      const compiled = compileAndValidateCharacterBlueprint(input.blueprint, {
        seed: input.seed,
        allowLegacyImport: true,
        legacyImportActor: { userId, campaignId },
      });

      if (compiled.valid && compiled.build?.legacyImport?.allowIncompleteChoices) {
        throw new GmCampaignError(
          "Rascunho legado incompleto (allowIncompleteChoices=true) não pode ser gravado como ficha executável no elenco.",
          400,
          undefined,
          "LEGACY_DRAFT_INCOMPLETE",
          {
            warnings: compiled.warnings,
            legacyReconciliation: compiled.legacyReconciliation,
          },
        );
      }

      if (!compiled.valid || !compiled.build || !compiled.combatantSmoke || !compiled.previewHash) {
        throw new GmCampaignError(
          compiled.errors[0]?.message ?? "Ficha inválida segundo as regras D&D 3.5.",
          400,
          undefined,
          "BUILD_VALIDATION_FAILED",
          {
            errors: compiled.errors,
            warnings: compiled.warnings,
          },
        );
      }

      if (compiled.previewHash !== input.expectedPreviewHash) {
        throw new GmCampaignError(
          "A ficha recalculada no servidor difere do previewHash confirmado. Execute nova prévia antes de gravar.",
          409,
          undefined,
          "PREVIEW_HASH_MISMATCH",
          {
            expectedPreviewHash: input.expectedPreviewHash,
            actualPreviewHash: compiled.previewHash,
            seed: compiled.seed,
          },
        );
      }

      const rosterHero = await createRosterHeroTx(tx, userId, campaignId, {
        name: compiled.build.name,
        playerLabel: input.playerLabel,
        raceId: compiled.build.raceId,
        classId: compiled.build.classId,
        level: compiled.build.level,
        publicSummary: input.publicSummary,
        privateNotes: input.privateNotes,
        validatedBuild: { ...compiled.build, ownerId: undefined },
      });

      const receipt: RosterBlueprintCommitResponse = {
        ok: true,
        idempotentReplay: false,
        rosterHero,
        seed: compiled.seed,
        previewHash: compiled.previewHash,
        rulesVersion: compiled.rulesVersion,
        status: compiled.status === "valid" ? "valid" : "valid_with_warnings",
        combatSummary: {
          hp: compiled.combatantSmoke.hp,
          ...(compiled.combatantSmoke.canonicalHp !== undefined
            ? { canonicalHp: compiled.combatantSmoke.canonicalHp }
            : {}),
          ...(compiled.combatantSmoke.hpDivergence !== undefined
            ? { hpDivergence: compiled.combatantSmoke.hpDivergence }
            : {}),
          ac: compiled.combatantSmoke.ac,
          touchAc: compiled.combatantSmoke.touchAc,
          flatFootedAc: compiled.combatantSmoke.flatFootedAc,
          bab: compiled.combatantSmoke.bab,
          initiative: compiled.combatantSmoke.initiative,
          speed: compiled.combatantSmoke.speed,
          saves: compiled.combatantSmoke.saves,
          casterLevel: compiled.combatantSmoke.casterLevel,
          ...(compiled.combatantSmoke.druidWildShapePerDay !== undefined
            ? { druidWildShapePerDay: compiled.combatantSmoke.druidWildShapePerDay }
            : {}),
          classSummary: compiled.combatantSmoke.classSummary,
          tacticalRole: compiled.combatantSmoke.tacticalRole,
          tokenId: compiled.combatantSmoke.tokenId,
        },
        budget: compiled.budget
          ? {
              budgetGp: compiled.budget.budgetGp,
              spentGp: compiled.budget.spentGp,
              remainingGp: compiled.budget.remainingGp,
            }
          : null,
        warnings: compiled.warnings,
      };

      await tx.insert(gmImportBatch).values({
        id: randomUUID(),
        campaignId,
        actorId: userId,
        idempotencyKey: scopedKey,
        payloadHash,
        receipt: receipt as unknown as Record<string, unknown>,
      });

      return receipt;
    });
  } catch (err) {
    if (pgErrorCode(err) === "23505") {
      // Corrida concorrente na mesma idempotencyKey: lê recibo salvo
      const [existing] = await db
        .select()
        .from(gmImportBatch)
        .where(
          and(
            eq(gmImportBatch.campaignId, campaignId),
            eq(gmImportBatch.actorId, userId),
            eq(gmImportBatch.idempotencyKey, scopedKey),
          ),
        );
      if (existing) {
        if (existing.payloadHash !== payloadHash) {
          throw new GmCampaignError(
            "Chave de idempotência já utilizada para outra ficha ou conteúdo diferente.",
            409,
            undefined,
            "IDEMPOTENCY_CONFLICT",
          );
        }
        return {
          ...(existing.receipt as unknown as RosterBlueprintCommitResponse),
          idempotentReplay: true,
        };
      }
    }
    throw err;
  }
}
