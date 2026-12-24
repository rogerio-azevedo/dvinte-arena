import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { gmCreature, gmLocation, gmNpc } from "@/lib/db/schema";
import { foldSearchText } from "@/lib/data/compendium/glossary";
import { summarizeBuild } from "@/lib/game/build-character";
import { formatClassSummaryPt } from "@/lib/game/multiclass";
import { isHeroTokenId } from "@/lib/minis/kaykit";
import { GmCampaignError } from "@/lib/server/gm-campaign/errors";
import {
  createCampaignNpcTx,
  updateCampaignNpcTx,
} from "@/lib/server/gm-campaign/organizer-store";
import {
  characterBlueprintSchema,
  compileAndValidateCharacterBlueprint,
  computeBuildPreviewHash,
  formatCharacterPreviewText,
  safeOptionalTextSchema,
  safeShortTextSchema,
} from "./character-build";
import {
  characterCatalogFilterSchema,
  queryCharacterCatalog,
} from "./character-catalog";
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

export function npcEditUrl(campaignId: string, npcId: string): {
  editUrl: string;
  absoluteEditUrl: string;
} {
  const editUrl = `/mesa/${campaignId}?section=world&npcId=${npcId}`;
  return {
    editUrl,
    absoluteEditUrl: `${getCanonicalAppOrigin()}${editUrl}`,
  };
}

export function creatureEditUrl(campaignId: string, creatureId: string): {
  editUrl: string;
  absoluteEditUrl: string;
} {
  const editUrl = `/mesa/${campaignId}?section=creatures&creatureId=${creatureId}`;
  return {
    editUrl,
    absoluteEditUrl: `${getCanonicalAppOrigin()}${editUrl}`,
  };
}

// =========================================================================
// Schemas Zod — Fatia A (catálogo, prévia, leitura e NPC narrativo)
// =========================================================================

export const getCharacterCatalogInputSchema = characterCatalogFilterSchema.extend({
  campaignId: z.uuid("campaignId deve ser um UUID válido."),
});

export const previewCharacterBuildInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    blueprint: characterBlueprintSchema,
    seed: z.number().int().min(1).max(2_147_483_647).optional(),
  })
  .strict();

export const listCampaignNpcsInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    faction: z.string().trim().max(80).optional(),
    attitude: z
      .enum(["ally", "friendly", "neutral", "suspicious", "hostile", "unknown"])
      .optional(),
    hasCombatBuild: z.boolean().optional(),
    search: z.string().trim().max(80).optional(),
    cursor: z.string().regex(/^\d+$/).optional(),
    limit: z.number().int().min(1).max(30).default(15),
  })
  .strict();

export const getCampaignNpcInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    npcId: z.uuid("npcId deve ser um UUID válido."),
    includeCombatBuild: z.boolean().default(false),
  })
  .strict();

export const npcDraftInputSchema = z
  .object({
    name: safeShortTextSchema(2, 80, "name"),
    titleRole: safeOptionalTextSchema(100, "titleRole").default(""),
    faction: safeOptionalTextSchema(80, "faction").default(""),
    attitude: z
      .enum(["ally", "friendly", "neutral", "suspicious", "hostile", "unknown"])
      .default("neutral"),
    status: z.enum(["alive", "missing", "dead", "unknown"]).default("alive"),
    publicDescription: safeOptionalTextSchema(4000, "publicDescription").default(""),
    secrets: safeOptionalTextSchema(8000, "secrets"),
    goals: safeOptionalTextSchema(4000, "goals"),
    inventoryNotes: safeOptionalTextSchema(4000, "inventoryNotes"),
    locationId: z.uuid().nullable().optional(),
    portraitTokenId: z.string().trim().min(1).max(100).optional(),
    tags: z.array(safeShortTextSchema(1, 32, "tag")).max(12).default([]),
  })
  .strict();

export const createNpcDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    idempotencyKey: idempotencyKeySchema,
    npc: npcDraftInputSchema,
  })
  .strict();

export const npcDraftPatchSchema = z
  .object({
    name: safeShortTextSchema(2, 80, "name").optional(),
    titleRole: safeOptionalTextSchema(100, "titleRole"),
    faction: safeOptionalTextSchema(80, "faction"),
    attitude: z
      .enum(["ally", "friendly", "neutral", "suspicious", "hostile", "unknown"])
      .optional(),
    status: z.enum(["alive", "missing", "dead", "unknown"]).optional(),
    publicDescription: safeOptionalTextSchema(4000, "publicDescription"),
    secrets: safeOptionalTextSchema(8000, "secrets"),
    goals: safeOptionalTextSchema(4000, "goals"),
    inventoryNotes: safeOptionalTextSchema(4000, "inventoryNotes"),
    locationId: z.uuid().nullable().optional(),
    portraitTokenId: z.string().trim().min(1).max(100).nullable().optional(),
    tags: z.array(safeShortTextSchema(1, 32, "tag")).max(12).optional(),
  })
  .strict();

export const reviseNpcDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    npcId: z.uuid("npcId deve ser um UUID válido."),
    expectedRevision: z
      .number()
      .int()
      .min(1, "expectedRevision é obrigatório para evitar sobrescrever edições do Mestre."),
    idempotencyKey: idempotencyKeySchema,
    patch: npcDraftPatchSchema,
  })
  .strict();

// =========================================================================
// Implementações — Fatia A
// =========================================================================

export async function runGetCharacterCatalog(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof getCharacterCatalogInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:read",
      "read",
    );

    const { campaignId: _ignored, ...filter } = input;
    void _ignored;
    const catalog = queryCharacterCatalog(filter);

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.get_character_catalog",
      origin: principal.origin,
      resourceId: input.category,
      outcome: "ok",
    });

    const structuredContent: Record<string, unknown> = {
      ok: true,
      campaignId: grant.campaignId,
      ...catalog,
    };

    const countSummary =
      "total" in catalog
        ? `${String((catalog.items as unknown[]).length)} de ${String(catalog.total)} itens`
        : "visão geral";

    return {
      text: `Catálogo de personagens DVinte (${String(catalog.rulesVersion)}) — categoria "${input.category}" (${countSummary}).`,
      structuredContent,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.get_character_catalog",
      origin: principal.origin,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runPreviewCharacterBuild(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof previewCharacterBuildInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:read",
      "read",
    );

    const result = compileAndValidateCharacterBlueprint(input.blueprint, {
      seed: input.seed,
    });

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.preview_character_build",
      origin: principal.origin,
      resourceId: result.previewHash?.slice(0, 16) ?? null,
      outcome: "ok",
    });

    const structuredContent: Record<string, unknown> = {
      ok: result.valid,
      persisted: false,
      campaignId: grant.campaignId,
      status: result.status,
      valid: result.valid,
      seed: result.seed,
      previewHash: result.previewHash,
      rulesVersion: result.rulesVersion,
      combatSummary: result.combatantSmoke,
      budget: result.budget,
      normalizedBuild: result.build,
      errors: result.errors,
      warnings: result.warnings,
      supportBreakdown: result.supportBreakdown,
    };

    return {
      text: formatCharacterPreviewText(result, "Prévia da ficha (não persistida)"),
      structuredContent,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.preview_character_build",
      origin: principal.origin,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runListCampaignNpcs(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof listCampaignNpcsInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:read",
      "read",
    );

    const rows = await db
      .select({
        id: gmNpc.id,
        name: gmNpc.name,
        titleRole: gmNpc.titleRole,
        faction: gmNpc.faction,
        attitude: gmNpc.attitude,
        status: gmNpc.status,
        visibility: gmNpc.visibility,
        locationId: gmNpc.locationId,
        creatureId: gmNpc.creatureId,
        portraitTokenId: gmNpc.portraitTokenId,
        publicDescription: gmNpc.publicDescription,
        tags: gmNpc.tags,
        revision: gmNpc.revision,
        updatedAt: gmNpc.updatedAt,
      })
      .from(gmNpc)
      .where(and(eq(gmNpc.campaignId, grant.campaignId), isNull(gmNpc.archivedAt)))
      .orderBy(asc(gmNpc.name));

    const factionFolded = input.faction ? foldSearchText(input.faction) : "";
    const searchFolded = input.search ? foldSearchText(input.search) : "";

    const filtered = rows.filter((row) => {
      if (input.attitude && row.attitude !== input.attitude) return false;
      if (input.hasCombatBuild !== undefined) {
        const hasBuild = Boolean(row.creatureId);
        if (hasBuild !== input.hasCombatBuild) return false;
      }
      if (factionFolded && !foldSearchText(row.faction).includes(factionFolded)) {
        return false;
      }
      if (searchFolded) {
        const hay = [
          row.name,
          row.titleRole,
          row.faction,
          row.publicDescription,
          ...row.tags,
        ];
        if (!hay.some((v) => foldSearchText(v).includes(searchFolded))) return false;
      }
      return true;
    });

    const offset = input.cursor ? Math.max(0, Number.parseInt(input.cursor, 10)) : 0;
    const page = filtered.slice(offset, offset + input.limit);
    const nextOffset = offset + page.length;
    const nextCursor = nextOffset < filtered.length ? String(nextOffset) : null;

    const items = page.map((row) => ({
      npcId: row.id,
      name: row.name,
      titleRole: row.titleRole,
      faction: row.faction,
      attitude: row.attitude,
      status: row.status,
      visibility: row.visibility,
      locationId: row.locationId,
      kind: row.creatureId ? "combat_npc" : "narrative_only",
      hasCombatBuild: Boolean(row.creatureId),
      creatureId: row.creatureId,
      portraitTokenId: row.portraitTokenId,
      publicDescription: truncateText(row.publicDescription, 240),
      tags: row.tags,
      revision: row.revision,
      updatedAt: row.updatedAt.toISOString(),
      ...npcEditUrl(grant.campaignId, row.id),
      ...(row.creatureId
        ? { creatureEditUrl: creatureEditUrl(grant.campaignId, row.creatureId).editUrl }
        : {}),
    }));

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.list_campaign_npcs",
      origin: principal.origin,
      outcome: "ok",
    });

    return {
      text:
        `NPCs da campanha "${grant.campaignTitle}" (${items.length} de ${filtered.length}):\n` +
        (items.length === 0
          ? "Nenhum NPC encontrado com os filtros informados."
          : items
              .map(
                (n) =>
                  `- ${n.name}${n.titleRole ? ` (${n.titleRole})` : ""} · ${n.attitude} · ${n.hasCombatBuild ? "combatente" : "narrativo"} · rev ${n.revision}`,
              )
              .join("\n")),
      structuredContent: {
        ok: true,
        untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
        campaignId: grant.campaignId,
        total: filtered.length,
        nextCursor,
        npcs: items,
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.list_campaign_npcs",
      origin: principal.origin,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runGetCampaignNpc(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof getCampaignNpcInputSchema>,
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
      .from(gmNpc)
      .where(and(eq(gmNpc.id, input.npcId), eq(gmNpc.campaignId, grant.campaignId)));

    if (!row) {
      throw new GmCampaignError("NPC não encontrado nesta campanha.", 404);
    }

    let locationName: string | null = null;
    if (row.locationId) {
      const [loc] = await db
        .select({ name: gmLocation.name })
        .from(gmLocation)
        .where(
          and(eq(gmLocation.id, row.locationId), eq(gmLocation.campaignId, grant.campaignId)),
        );
      locationName = loc?.name ?? null;
    }

    let combatLink: Record<string, unknown> | null = null;
    if (row.creatureId) {
      const [creature] = await db
        .select()
        .from(gmCreature)
        .where(
          and(eq(gmCreature.id, row.creatureId), eq(gmCreature.campaignId, grant.campaignId)),
        );
      if (creature) {
        const build = creature.spec.build;
        const summary = build ? summarizeBuild(build) : null;
        combatLink = {
          creatureId: creature.id,
          creatureRevision: creature.revision,
          kind: creature.kind,
          teamDefault: creature.teamDefault,
          ...creatureEditUrl(grant.campaignId, creature.id),
          ...(build && summary
            ? {
                classSummary: formatClassSummaryPt(build),
                level: build.level,
                hp: summary.hp,
                ac: summary.ac,
                bab: summary.bab,
                tokenId: build.tokenId ?? null,
                buildHash: computeBuildPreviewHash(build),
                ...(input.includeCombatBuild ? { build } : {}),
              }
            : {}),
        };
      }
    }

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.get_campaign_npc",
      origin: principal.origin,
      resourceId: row.id,
      outcome: "ok",
    });

    const links = npcEditUrl(grant.campaignId, row.id);
    const structuredContent: Record<string, unknown> = {
      ok: true,
      untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
      campaignId: grant.campaignId,
      npc: {
        npcId: row.id,
        name: row.name,
        titleRole: row.titleRole,
        faction: row.faction,
        attitude: row.attitude,
        status: row.status,
        visibility: row.visibility,
        archived: row.archivedAt !== null,
        locationId: row.locationId,
        locationName,
        portraitTokenId: row.portraitTokenId,
        publicDescription: row.publicDescription,
        secrets: row.secrets ?? "",
        goals: row.goals ?? "",
        inventoryNotes: row.inventoryNotes ?? "",
        tags: row.tags,
        revision: row.revision,
        hasCombatBuild: Boolean(row.creatureId),
        creatureId: row.creatureId,
        updatedAt: row.updatedAt.toISOString(),
        ...links,
      },
      combat: combatLink,
    };

    return {
      text:
        `NPC "${row.name}"${row.titleRole ? ` (${row.titleRole})` : ""} — rev ${row.revision}, ` +
        `visibilidade: ${row.visibility}, ${combatLink ? "com ficha combatente vinculada" : "somente narrativo"}.\n` +
        `Editar NPC: ${links.absoluteEditUrl}`,
      structuredContent,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.get_campaign_npc",
      origin: principal.origin,
      resourceId: input.npcId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runCreateNpcDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof createNpcDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const payloadHash = hashPayload({
      campaignId: input.campaignId,
      npc: input.npc,
    });

    const txResult = await runAuthorizedIdempotentWriteTx<Record<string, unknown>>({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:npc:draft",
      operation: "create_npc_draft",
      auditAction: "mcp.write.create_npc_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        if (input.npc.portraitTokenId && !isHeroTokenId(input.npc.portraitTokenId)) {
          throw new McpDomainValidationError(
            "INVALID_TOKEN",
            `portraitTokenId desconhecido: "${input.npc.portraitTokenId}". Consulte get_character_catalog(category='tokens').`,
          );
        }

        // Sempre privado do mestre (gm-secret); nunca entra em sessão automaticamente
        const created = await createCampaignNpcTx(tx, principal.userId, grant.campaignId, {
          name: input.npc.name,
          titleRole: input.npc.titleRole ?? "",
          faction: input.npc.faction ?? "",
          attitude: input.npc.attitude,
          status: input.npc.status,
          visibility: "gm-secret",
          publicDescription: input.npc.publicDescription ?? "",
          secrets: input.npc.secrets,
          goals: input.npc.goals,
          inventoryNotes: input.npc.inventoryNotes,
          locationId: input.npc.locationId ?? null,
          creatureId: null,
          portraitTokenId: input.npc.portraitTokenId,
          tags: input.npc.tags,
        });

        const links = npcEditUrl(grant.campaignId, created.id);
        return {
          resourceId: created.id,
          payload: {
            ok: true,
            npcId: created.id,
            campaignId: created.campaignId,
            name: created.name,
            titleRole: created.titleRole,
            faction: created.faction,
            attitude: created.attitude,
            status: created.status,
            visibility: created.visibility,
            hasCombatBuild: false,
            creatureId: null,
            revision: created.revision,
            ...links,
            idempotentReplay: false,
          },
        };
      },
    });

    return {
      text:
        `NPC narrativo "${String(txResult.payload.name)}" ${txResult.replay ? "(replay idempotente)" : "criado"} ` +
        `(id: ${String(txResult.payload.npcId)}, rev: ${String(txResult.payload.revision)}, privado: gm-secret).\n` +
        `Editar em História & Mundo: ${String(txResult.payload.absoluteEditUrl)}`,
      structuredContent: txResult.payload,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.create_npc_draft",
      origin: principal.origin,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runReviseNpcDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof reviseNpcDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const payloadHash = hashPayload({
      campaignId: input.campaignId,
      npcId: input.npcId,
      expectedRevision: input.expectedRevision,
      patch: input.patch,
    });

    const txResult = await runAuthorizedIdempotentWriteTx<Record<string, unknown>>({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:npc:draft",
      operation: "revise_npc_draft",
      auditAction: "mcp.write.revise_npc_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        if (
          input.patch.portraitTokenId &&
          !isHeroTokenId(input.patch.portraitTokenId)
        ) {
          throw new McpDomainValidationError(
            "INVALID_TOKEN",
            `portraitTokenId desconhecido: "${input.patch.portraitTokenId}".`,
          );
        }

        // Nunca promove visibilidade para pública nem altera creatureId via revise_npc_draft
        const updated = await updateCampaignNpcTx(
          tx,
          principal.userId,
          grant.campaignId,
          input.npcId,
          {
            ...(input.patch.name !== undefined ? { name: input.patch.name } : {}),
            ...(input.patch.titleRole !== undefined ? { titleRole: input.patch.titleRole } : {}),
            ...(input.patch.faction !== undefined ? { faction: input.patch.faction } : {}),
            ...(input.patch.attitude !== undefined ? { attitude: input.patch.attitude } : {}),
            ...(input.patch.status !== undefined ? { status: input.patch.status } : {}),
            ...(input.patch.publicDescription !== undefined
              ? { publicDescription: input.patch.publicDescription }
              : {}),
            ...(input.patch.secrets !== undefined ? { secrets: input.patch.secrets } : {}),
            ...(input.patch.goals !== undefined ? { goals: input.patch.goals } : {}),
            ...(input.patch.inventoryNotes !== undefined
              ? { inventoryNotes: input.patch.inventoryNotes }
              : {}),
            ...(input.patch.locationId !== undefined ? { locationId: input.patch.locationId } : {}),
            ...(input.patch.portraitTokenId !== undefined
              ? { portraitTokenId: input.patch.portraitTokenId ?? "" }
              : {}),
            ...(input.patch.tags !== undefined ? { tags: input.patch.tags } : {}),
            expectedRevision: input.expectedRevision,
          },
          { requireExpectedRevision: true, rejectArchived: true },
        );

        const links = npcEditUrl(grant.campaignId, updated.id);
        return {
          resourceId: updated.id,
          payload: {
            ok: true,
            npcId: updated.id,
            campaignId: updated.campaignId,
            name: updated.name,
            titleRole: updated.titleRole,
            faction: updated.faction,
            attitude: updated.attitude,
            status: updated.status,
            visibility: updated.visibility,
            hasCombatBuild: Boolean(updated.creatureId),
            creatureId: updated.creatureId,
            previousRevision: input.expectedRevision,
            revision: updated.revision,
            ...links,
            idempotentReplay: false,
          },
        };
      },
    });

    return {
      text:
        `NPC "${String(txResult.payload.name)}" ${txResult.replay ? "(replay idempotente)" : "atualizado"} ` +
        `para revisão ${String(txResult.payload.revision)}.\n` +
        `Editar em História & Mundo: ${String(txResult.payload.absoluteEditUrl)}`,
      structuredContent: txResult.payload,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.revise_npc_draft",
      origin: principal.origin,
      resourceId: input.npcId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}
