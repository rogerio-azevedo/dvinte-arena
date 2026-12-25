import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { gmCampaignRoster } from "@/lib/db/schema";
import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import { formatClassSummaryPt } from "@/lib/game/multiclass";
import { GmCampaignError } from "@/lib/server/gm-campaign/errors";
import {
  createRosterHeroTx,
  updateRosterHeroTx,
} from "@/lib/server/gm-campaign/organizer-store";
import {
  characterBlueprintSchema,
  compileAndValidateCharacterBlueprint,
  computeBuildPreviewHash,
  safeOptionalTextSchema,
} from "./character-build";
import { getCanonicalAppOrigin } from "./config";
import {
  requireAuthorizedCampaignGrant,
  runAuthorizedIdempotentWriteTx,
  writeCopilotAuditLog,
  type VerifiedMcpPrincipal,
} from "./grants";
import {
  McpDomainValidationError,
  UNTRUSTED_DATA_NOTICE,
  handleToolException,
  hashPayload,
  idempotencyKeySchema,
  truncateText,
  type ToolOutcome,
} from "./tools";

export function rosterEditUrl(campaignId: string, rosterId: string): {
  editUrl: string;
  absoluteEditUrl: string;
} {
  const editUrl = `/mesa/${campaignId}?section=overview&rosterId=${rosterId}`;
  return {
    editUrl,
    absoluteEditUrl: `${getCanonicalAppOrigin()}${editUrl}`,
  };
}

// =========================================================================
// Schemas Zod — Fatia C (heróis pré-cadastrados para reivindicação manual)
// =========================================================================

export const listRosterHeroesInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    includeClaimed: z.boolean().default(true),
  })
  .strict();

export const getRosterHeroInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    rosterId: z.uuid("rosterId deve ser um UUID válido."),
  })
  .strict();

export const createRosterHeroDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    idempotencyKey: idempotencyKeySchema,
    blueprint: characterBlueprintSchema,
    seed: z.number().int().min(1).max(2_147_483_647).optional(),
    expectedPreviewHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    playerLabel: safeOptionalTextSchema(40, "playerLabel").default(""),
    publicSummary: safeOptionalTextSchema(500, "publicSummary").default(""),
    privateNotes: safeOptionalTextSchema(4000, "privateNotes"),
  })
  .strict();

export const reviseRosterHeroDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    rosterId: z.uuid("rosterId deve ser um UUID válido."),
    expectedRevision: z
      .number()
      .int()
      .min(1, "expectedRevision é obrigatório para atualizar herói pré-cadastrado."),
    idempotencyKey: idempotencyKeySchema,
    blueprint: characterBlueprintSchema.optional(),
    seed: z.number().int().min(1).max(2_147_483_647).optional(),
    expectedPreviewHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    playerLabel: safeOptionalTextSchema(40, "playerLabel"),
    publicSummary: safeOptionalTextSchema(500, "publicSummary"),
    privateNotes: safeOptionalTextSchema(4000, "privateNotes"),
  })
  .strict()
  .refine(
    (v) =>
      Boolean(
        v.blueprint ||
          v.playerLabel !== undefined ||
          v.publicSummary !== undefined ||
          v.privateNotes !== undefined,
      ),
    {
      message: "Informe ao menos uma alteração em blueprint, playerLabel, publicSummary ou privateNotes.",
    },
  );

// =========================================================================
// Implementações — Fatia C
// =========================================================================

export async function runListRosterHeroes(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof listRosterHeroesInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:read",
      "read",
    );

    const rows = await db
      .select()
      .from(gmCampaignRoster)
      .where(
        and(
          eq(gmCampaignRoster.campaignId, grant.campaignId),
          isNull(gmCampaignRoster.archivedAt),
        ),
      )
      .orderBy(asc(gmCampaignRoster.createdAt));

    const filtered = rows.filter(
      (r) => input.includeClaimed || (r.claimedByUserId === null && r.linkedHeroId === null),
    );

    const items = filtered.map((r) => ({
      rosterId: r.id,
      name: r.name,
      playerLabel: r.playerLabel,
      raceId: r.raceId,
      classId: r.classId,
      classSummary: formatClassSummaryPt(r.build),
      level: r.level,
      claimed: r.claimedByUserId !== null || r.linkedHeroId !== null,
      publicSummary: truncateText(r.publicSummary, 200),
      revision: r.revision,
      ...rosterEditUrl(grant.campaignId, r.id),
    }));

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.list_roster_heroes",
      origin: principal.origin,
      outcome: "ok",
    });

    return {
      text:
        `Elenco pré-cadastrado de "${grant.campaignTitle}" (${items.length}):\n` +
        (items.length === 0
          ? "Nenhum herói pré-cadastrado ainda."
          : items
              .map(
                (h) =>
                  `- ${h.name} (${h.classSummary}) · ${h.claimed ? "assumido por jogador" : "disponível para claim manual"} · rev ${h.revision}`,
              )
              .join("\n")),
      structuredContent: {
        ok: true,
        untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
        campaignId: grant.campaignId,
        total: items.length,
        roster: items,
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.list_roster_heroes",
      origin: principal.origin,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runGetRosterHero(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof getRosterHeroInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:npc:read",
      "read",
    );

    const [row] = await db
      .select()
      .from(gmCampaignRoster)
      .where(
        and(
          eq(gmCampaignRoster.id, input.rosterId),
          eq(gmCampaignRoster.campaignId, grant.campaignId),
        ),
      );
    if (!row) {
      throw new GmCampaignError("Herói pré-cadastrado não encontrado nesta campanha.", 404);
    }

    const build = { ...structuredClone(row.build), ownerId: undefined };
    const summary = summarizeBuild(build);
    const combatant = combatantFromBuild(build, { x: 0, y: 0 });
    const links = rosterEditUrl(grant.campaignId, row.id);
    const claimed = row.claimedByUserId !== null || row.linkedHeroId !== null;

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.get_roster_hero",
      origin: principal.origin,
      resourceId: row.id,
      outcome: "ok",
    });

    return {
      text:
        `Herói pré-cadastrado "${row.name}" (${formatClassSummaryPt(build)}) — rev ${row.revision}, ` +
        `PV ${combatant.maxHp}, CA ${summary.ac}, ${claimed ? "já assumido por jogador" : "aguardando revisão/claim manual"}.\n` +
        `Ver no Elenco: ${links.absoluteEditUrl}`,
      structuredContent: {
        ok: true,
        untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
        campaignId: grant.campaignId,
        rosterId: row.id,
        name: row.name,
        playerLabel: row.playerLabel,
        claimed,
        archived: row.archivedAt !== null,
        publicSummary: row.publicSummary,
        privateNotes: row.privateNotes ?? "",
        revision: row.revision,
        buildHash: computeBuildPreviewHash(build),
        vitals: row.vitals,
        combatSummary: {
          classSummary: formatClassSummaryPt(build),
          level: build.level,
          hp: combatant.maxHp,
          ac: summary.ac,
          bab: summary.bab,
          saves: summary.saves,
          tokenId: build.tokenId ?? null,
        },
        build,
        ...links,
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.get_roster_hero",
      origin: principal.origin,
      resourceId: input.rosterId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runCreateRosterHeroDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof createRosterHeroDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const payloadHash = hashPayload({
      campaignId: input.campaignId,
      blueprint: input.blueprint,
      seed: input.seed,
      expectedPreviewHash: input.expectedPreviewHash,
      playerLabel: input.playerLabel,
      publicSummary: input.publicSummary,
      privateNotes: input.privateNotes,
    });

    const txResult = await runAuthorizedIdempotentWriteTx<Record<string, unknown>>({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:roster:draft",
      operation: "create_roster_hero_draft",
      auditAction: "mcp.write.create_roster_hero_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        const compiled = compileAndValidateCharacterBlueprint(input.blueprint, {
          seed: input.seed,
          allowLegacyImport: true,
          legacyImportActor: {
            userId: principal.userId,
            campaignId: grant.campaignId,
          },
        });
        if (compiled.valid && compiled.build?.legacyImport?.allowIncompleteChoices) {
          throw new McpDomainValidationError(
            "LEGACY_DRAFT_INCOMPLETE",
            "Este rascunho de importação legada está marcado como incompleto (allowIncompleteChoices=true) e não pode ser gravado como ficha executável no elenco até o Mestre confirmar as pendências.",
            {
              legacyReconciliation: compiled.legacyReconciliation,
              warnings: compiled.warnings,
            },
          );
        }
        if (!compiled.valid || !compiled.build || !compiled.combatantSmoke) {
          throw new McpDomainValidationError(
            "BUILD_VALIDATION_FAILED",
            compiled.errors[0]?.message ?? "Ficha de herói inválida segundo as regras D&D 3.5.",
            {
              errors: compiled.errors,
              warnings: compiled.warnings,
              supportBreakdown: compiled.supportBreakdown,
            },
          );
        }
        if (
          input.expectedPreviewHash &&
          input.expectedPreviewHash !== compiled.previewHash
        ) {
          throw new McpDomainValidationError(
            "PREVIEW_HASH_MISMATCH",
            "A ficha recalculada difere de expectedPreviewHash.",
            {
              expectedPreviewHash: input.expectedPreviewHash,
              actualPreviewHash: compiled.previewHash,
              seed: compiled.seed,
            },
          );
        }

        // Guarda exatamente a build validada, sem ownerId, sem claimedByUserId e sem linkedHeroId
        const created = await createRosterHeroTx(tx, principal.userId, grant.campaignId, {
          name: compiled.build.name,
          playerLabel: input.playerLabel ?? "",
          raceId: compiled.build.raceId,
          classId: compiled.build.classId,
          level: compiled.build.level,
          publicSummary: input.publicSummary ?? "",
          privateNotes: input.privateNotes,
          validatedBuild: { ...compiled.build, ownerId: undefined },
        });

        const links = rosterEditUrl(grant.campaignId, created.id);
        return {
          resourceId: created.id,
          payload: {
            ok: true,
            campaignId: grant.campaignId,
            rosterId: created.id,
            name: created.name,
            playerLabel: created.playerLabel,
            raceId: created.raceId,
            classId: created.classId,
            level: created.level,
            claimed: false,
            claimedByUserId: null,
            linkedHeroId: null,
            revision: created.revision,
            seed: compiled.seed,
            previewHash: compiled.previewHash,
            rulesVersion: compiled.rulesVersion,
            status: compiled.status,
            vitals: created.vitals,
            combatSummary: compiled.combatantSmoke,
            budget: compiled.budget,
            warnings: compiled.warnings,
            supportBreakdown: compiled.supportBreakdown,
            ...links,
            idempotentReplay: false,
          },
        };
      },
    });

    const p = txResult.payload;
    const cs = p.combatSummary as { classSummary: string; hp: number; ac: number };
    return {
      text:
        `Herói pré-cadastrado "${String(p.name)}" (${cs.classSummary}) ${txResult.replay ? "(replay idempotente)" : "criado"} ` +
        `[PV ${cs.hp} · CA ${cs.ac} · rev ${String(p.revision)} · sem dono — claim manual pelo jogador após revisão].\n` +
        `Ver no Elenco: ${String(p.absoluteEditUrl)}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.create_roster_hero_draft",
      origin: principal.origin,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runReviseRosterHeroDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof reviseRosterHeroDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const payloadHash = hashPayload({
      campaignId: input.campaignId,
      rosterId: input.rosterId,
      expectedRevision: input.expectedRevision,
      blueprint: input.blueprint,
      seed: input.seed,
      expectedPreviewHash: input.expectedPreviewHash,
      playerLabel: input.playerLabel,
      publicSummary: input.publicSummary,
      privateNotes: input.privateNotes,
    });

    const txResult = await runAuthorizedIdempotentWriteTx<Record<string, unknown>>({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:roster:draft",
      operation: "revise_roster_hero_draft",
      auditAction: "mcp.write.revise_roster_hero_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        let compiled: ReturnType<typeof compileAndValidateCharacterBlueprint> | null = null;
        if (input.blueprint) {
          compiled = compileAndValidateCharacterBlueprint(input.blueprint, {
            seed: input.seed,
            allowLegacyImport: true,
            legacyImportActor: {
              userId: principal.userId,
              campaignId: grant.campaignId,
            },
          });
          if (compiled.valid && compiled.build?.legacyImport?.allowIncompleteChoices) {
            throw new McpDomainValidationError(
              "LEGACY_DRAFT_INCOMPLETE",
              "Este rascunho de importação legada está marcado como incompleto (allowIncompleteChoices=true) e não pode ser gravado como ficha executável no elenco até o Mestre confirmar as pendências.",
              {
                legacyReconciliation: compiled.legacyReconciliation,
                warnings: compiled.warnings,
              },
            );
          }
          if (!compiled.valid || !compiled.build || !compiled.combatantSmoke) {
            throw new McpDomainValidationError(
              "BUILD_VALIDATION_FAILED",
              compiled.errors[0]?.message ?? "Ficha de herói inválida segundo as regras D&D 3.5.",
              {
                errors: compiled.errors,
                warnings: compiled.warnings,
                supportBreakdown: compiled.supportBreakdown,
              },
            );
          }
          if (
            input.expectedPreviewHash &&
            input.expectedPreviewHash !== compiled.previewHash
          ) {
            throw new McpDomainValidationError(
              "PREVIEW_HASH_MISMATCH",
              "A ficha recalculada difere de expectedPreviewHash.",
              {
                expectedPreviewHash: input.expectedPreviewHash,
                actualPreviewHash: compiled.previewHash,
                seed: compiled.seed,
              },
            );
          }
        }

        const updated = await updateRosterHeroTx(
          tx,
          principal.userId,
          grant.campaignId,
          input.rosterId,
          {
            ...(compiled?.build
              ? {
                  name: compiled.build.name,
                  raceId: compiled.build.raceId,
                  classId: compiled.build.classId,
                  level: compiled.build.level,
                  validatedBuild: { ...compiled.build, ownerId: undefined },
                }
              : {}),
            ...(input.playerLabel !== undefined ? { playerLabel: input.playerLabel } : {}),
            ...(input.publicSummary !== undefined ? { publicSummary: input.publicSummary } : {}),
            ...(input.privateNotes !== undefined ? { privateNotes: input.privateNotes } : {}),
            expectedRevision: input.expectedRevision,
          },
          { requireExpectedRevision: true, rejectArchived: true, rejectClaimed: true },
        );

        const links = rosterEditUrl(grant.campaignId, updated.id);
        const finalSummary = summarizeBuild(updated.build);
        return {
          resourceId: updated.id,
          payload: {
            ok: true,
            campaignId: grant.campaignId,
            rosterId: updated.id,
            name: updated.name,
            playerLabel: updated.playerLabel,
            level: updated.level,
            claimed: false,
            previousRevision: input.expectedRevision,
            revision: updated.revision,
            buildHash: computeBuildPreviewHash(updated.build),
            vitals: updated.vitals,
            combatSummary: compiled?.combatantSmoke ?? {
              classSummary: formatClassSummaryPt(updated.build),
              hp: finalSummary.hp,
              ac: finalSummary.ac,
              bab: finalSummary.bab,
              tokenId: updated.build.tokenId ?? null,
            },
            warnings: compiled?.warnings ?? [],
            supportBreakdown: compiled?.supportBreakdown ?? null,
            ...links,
            idempotentReplay: false,
          },
        };
      },
    });

    return {
      text:
        `Herói pré-cadastrado "${String(txResult.payload.name)}" ${txResult.replay ? "(replay idempotente)" : "atualizado"} ` +
        `para revisão ${String(txResult.payload.revision)}.\n` +
        `Ver no Elenco: ${String(txResult.payload.absoluteEditUrl)}`,
      structuredContent: txResult.payload,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.revise_roster_hero_draft",
      origin: principal.origin,
      resourceId: input.rosterId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}
