import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { gmCreature, gmLocation, gmNpc } from "@/lib/db/schema";
import { foldSearchText } from "@/lib/data/compendium/glossary";
import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import { buildCombatantFromUnit } from "@/lib/game/gm-campaign/creatures";
import { formatClassSummaryPt } from "@/lib/game/multiclass";
import { isHeroTokenId } from "@/lib/minis/kaykit";
import { GmCampaignError } from "@/lib/server/gm-campaign/errors";
import {
  createCampaignNpcTx,
  updateCampaignNpcTx,
} from "@/lib/server/gm-campaign/organizer-store";
import {
  createGmCreatureTx,
  updateGmCreatureTx,
} from "@/lib/server/gm-campaign/store";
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
      allowLegacyImport: true,
      legacyImportActor: {
        userId: principal.userId,
        campaignId: grant.campaignId,
      },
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

// =========================================================================
// Schemas Zod — Fatia B (NPC combatente + ficha completa atômica)
// =========================================================================

export const createCombatNpcDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    idempotencyKey: idempotencyKeySchema,
    npc: npcDraftInputSchema,
    blueprint: characterBlueprintSchema,
    seed: z.number().int().min(1).max(2_147_483_647).optional(),
    expectedPreviewHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    teamDefault: z.enum(["monsters", "party"]).default("monsters"),
    creaturePrivateNotes: safeOptionalTextSchema(4000, "creaturePrivateNotes"),
  })
  .strict();

export const attachNpcBuildDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    npcId: z.uuid("npcId deve ser um UUID válido."),
    expectedNpcRevision: z
      .number()
      .int()
      .min(1, "expectedNpcRevision é obrigatório ao anexar ficha a um NPC existente."),
    confirmReplaceExisting: z.boolean().default(false),
    idempotencyKey: idempotencyKeySchema,
    blueprint: characterBlueprintSchema,
    seed: z.number().int().min(1).max(2_147_483_647).optional(),
    expectedPreviewHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    teamDefault: z.enum(["monsters", "party"]).default("monsters"),
    creaturePrivateNotes: safeOptionalTextSchema(4000, "creaturePrivateNotes"),
  })
  .strict();

export const getCombatNpcBuildInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    npcId: z.uuid("npcId deve ser um UUID válido.").optional(),
    creatureId: z.uuid("creatureId deve ser um UUID válido.").optional(),
  })
  .strict()
  .refine((v) => Boolean(v.npcId || v.creatureId), {
    message: 'Informe "npcId" ou "creatureId".',
  });

export const reviseCombatNpcDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    npcId: z.uuid("npcId deve ser um UUID válido.").optional(),
    creatureId: z.uuid("creatureId deve ser um UUID válido.").optional(),
    expectedCreatureRevision: z
      .number()
      .int()
      .min(1, "expectedCreatureRevision é obrigatório para atualizar a ficha combatente."),
    expectedNpcRevision: z.number().int().min(1).optional(),
    idempotencyKey: idempotencyKeySchema,
    blueprint: characterBlueprintSchema.optional(),
    seed: z.number().int().min(1).max(2_147_483_647).optional(),
    expectedPreviewHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    teamDefault: z.enum(["monsters", "party"]).optional(),
    creaturePrivateNotes: safeOptionalTextSchema(4000, "creaturePrivateNotes"),
    npcPatch: npcDraftPatchSchema.optional(),
  })
  .strict()
  .refine((v) => Boolean(v.npcId || v.creatureId), {
    message: 'Informe "npcId" ou "creatureId".',
  })
  .refine(
    (v) =>
      Boolean(
        v.blueprint ||
          v.teamDefault !== undefined ||
          v.creaturePrivateNotes !== undefined ||
          v.npcPatch,
      ),
    {
      message: "Informe ao menos uma alteração em blueprint, teamDefault, creaturePrivateNotes ou npcPatch.",
    },
  );

// =========================================================================
// Implementações — Fatia B
// =========================================================================

export async function runCreateCombatNpcDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof createCombatNpcDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const payloadHash = hashPayload({
      campaignId: input.campaignId,
      npc: input.npc,
      blueprint: input.blueprint,
      seed: input.seed,
      expectedPreviewHash: input.expectedPreviewHash,
      teamDefault: input.teamDefault,
      creaturePrivateNotes: input.creaturePrivateNotes,
    });

    const txResult = await runAuthorizedIdempotentWriteTx<Record<string, unknown>>({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:npc:draft",
      operation: "create_combat_npc_draft",
      auditAction: "mcp.write.create_combat_npc_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        if (input.npc.portraitTokenId && !isHeroTokenId(input.npc.portraitTokenId)) {
          throw new McpDomainValidationError(
            "INVALID_TOKEN",
            `portraitTokenId desconhecido: "${input.npc.portraitTokenId}".`,
          );
        }

        const compiled = compileAndValidateCharacterBlueprint(input.blueprint, {
          seed: input.seed,
          allowGmRitualApproval: true,
        });
        if (!compiled.valid || !compiled.build || !compiled.combatantSmoke) {
          throw new McpDomainValidationError(
            "BUILD_VALIDATION_FAILED",
            compiled.errors[0]?.message ?? "Ficha inválida segundo as regras D&D 3.5.",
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
            "A ficha recalculada no servidor difere de expectedPreviewHash. Reexecute preview_character_build com o mesmo blueprint e seed.",
            {
              expectedPreviewHash: input.expectedPreviewHash,
              actualPreviewHash: compiled.previewHash,
              seed: compiled.seed,
            },
          );
        }

        // 1) Cria gmCreature (npc-class, sem ownerId) dentro da transação única
        const creature = await createGmCreatureTx(tx, principal.userId, grant.campaignId, {
          name: compiled.build.name,
          kind: "npc-class",
          teamDefault: input.teamDefault,
          build: { ...compiled.build, ownerId: undefined },
          privateNotes: input.creaturePrivateNotes,
        });

        // Smoke test de instanciação real como unidade de encontro (team/ownerId=undefined)
        const smokeUnit = buildCombatantFromUnit(
          {
            unitId: "smoke-unit",
            label: creature.name,
            source: { kind: "creature", creatureId: creature.id },
            team: input.teamDefault,
            position: { x: 0, y: 0 },
            control: "auto",
          },
          { [creature.id]: creature },
        );
        if (smokeUnit.ownerId !== undefined) {
          throw new GmCampaignError("Falha de invariante: NPC combatente não pode ter ownerId.", 500);
        }

        // 2) Cria gmNpc privado (visibility: gm-secret) vinculado por creatureId na MESMA transação
        const createdNpc = await createCampaignNpcTx(tx, principal.userId, grant.campaignId, {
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
          creatureId: creature.id,
          portraitTokenId: input.npc.portraitTokenId ?? compiled.build.tokenId,
          tags: input.npc.tags,
        });

        const npcLinks = npcEditUrl(grant.campaignId, createdNpc.id);
        const creatureLinks = creatureEditUrl(grant.campaignId, creature.id);

        return {
          resourceId: createdNpc.id,
          payload: {
            ok: true,
            campaignId: grant.campaignId,
            npcId: createdNpc.id,
            npcRevision: createdNpc.revision,
            creatureId: creature.id,
            creatureRevision: creature.revision ?? 1,
            name: createdNpc.name,
            visibility: createdNpc.visibility,
            teamDefault: creature.teamDefault,
            tokenId: creature.build?.tokenId ?? null,
            seed: compiled.seed,
            previewHash: compiled.previewHash,
            rulesVersion: compiled.rulesVersion,
            status: compiled.status,
            combatSummary: compiled.combatantSmoke,
            budget: compiled.budget,
            warnings: compiled.warnings,
            supportBreakdown: compiled.supportBreakdown,
            npcEditUrl: npcLinks.editUrl,
            absoluteNpcEditUrl: npcLinks.absoluteEditUrl,
            creatureEditUrl: creatureLinks.editUrl,
            absoluteCreatureEditUrl: creatureLinks.absoluteEditUrl,
            idempotentReplay: false,
          },
        };
      },
    });

    const p = txResult.payload;
    const cs = p.combatSummary as {
      classSummary: string;
      hp: number;
      ac: number;
      bab: number;
    };
    return {
      text:
        `NPC combatente "${String(p.name)}" (${cs.classSummary}) ${txResult.replay ? "(replay idempotente)" : "criado"} ` +
        `[PV ${cs.hp} · CA ${cs.ac} · BBA +${cs.bab} · equipe padrão: ${String(p.teamDefault)} · privado: gm-secret].\n` +
        `NPC (História & Mundo): ${String(p.absoluteNpcEditUrl)}\n` +
        `Ficha combatente (Vilões & Monstros): ${String(p.absoluteCreatureEditUrl)}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.create_combat_npc_draft",
      origin: principal.origin,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runAttachNpcBuildDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof attachNpcBuildDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const payloadHash = hashPayload({
      campaignId: input.campaignId,
      npcId: input.npcId,
      expectedNpcRevision: input.expectedNpcRevision,
      confirmReplaceExisting: input.confirmReplaceExisting,
      blueprint: input.blueprint,
      seed: input.seed,
      expectedPreviewHash: input.expectedPreviewHash,
      teamDefault: input.teamDefault,
      creaturePrivateNotes: input.creaturePrivateNotes,
    });

    const txResult = await runAuthorizedIdempotentWriteTx<Record<string, unknown>>({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:npc:draft",
      operation: "attach_npc_build_draft",
      auditAction: "mcp.write.attach_npc_build_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        const [existingNpc] = await tx
          .select()
          .from(gmNpc)
          .where(and(eq(gmNpc.id, input.npcId), eq(gmNpc.campaignId, grant.campaignId)))
          .for("update");
        if (!existingNpc) {
          throw new GmCampaignError("NPC não encontrado nesta campanha.", 404);
        }
        if (existingNpc.archivedAt !== null) {
          throw new GmCampaignError(
            "NPC arquivado não pode receber ficha combatente.",
            409,
            existingNpc.revision,
          );
        }
        if (existingNpc.revision !== input.expectedNpcRevision) {
          throw new GmCampaignError(
            "Revisão desatualizada do NPC. Recarregue com get_campaign_npc antes de anexar a ficha.",
            409,
            existingNpc.revision,
          );
        }
        if (existingNpc.creatureId && !input.confirmReplaceExisting) {
          throw new McpDomainValidationError(
            "NPC_ALREADY_HAS_BUILD",
            "Este NPC já possui uma ficha combatente vinculada. Use revise_combat_npc_draft para atualizá-la ou defina confirmReplaceExisting=true para substituir o vínculo.",
            {
              existingCreatureId: existingNpc.creatureId,
              npcRevision: existingNpc.revision,
            },
          );
        }

        const compiled = compileAndValidateCharacterBlueprint(input.blueprint, {
          seed: input.seed,
          allowGmRitualApproval: true,
        });
        if (!compiled.valid || !compiled.build || !compiled.combatantSmoke) {
          throw new McpDomainValidationError(
            "BUILD_VALIDATION_FAILED",
            compiled.errors[0]?.message ?? "Ficha inválida segundo as regras D&D 3.5.",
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

        const creature = await createGmCreatureTx(tx, principal.userId, grant.campaignId, {
          name: compiled.build.name,
          kind: "npc-class",
          teamDefault: input.teamDefault,
          build: { ...compiled.build, ownerId: undefined },
          privateNotes: input.creaturePrivateNotes,
        });

        buildCombatantFromUnit(
          {
            unitId: "smoke-attach",
            label: creature.name,
            source: { kind: "creature", creatureId: creature.id },
            team: input.teamDefault,
            position: { x: 0, y: 0 },
            control: "auto",
          },
          { [creature.id]: creature },
        );

        const updatedNpc = await updateCampaignNpcTx(
          tx,
          principal.userId,
          grant.campaignId,
          existingNpc.id,
          {
            creatureId: creature.id,
            ...(!existingNpc.portraitTokenId && compiled.build.tokenId
              ? { portraitTokenId: compiled.build.tokenId }
              : {}),
            expectedRevision: input.expectedNpcRevision,
          },
          { requireExpectedRevision: true, rejectArchived: true },
        );

        const npcLinks = npcEditUrl(grant.campaignId, updatedNpc.id);
        const creatureLinks = creatureEditUrl(grant.campaignId, creature.id);

        return {
          resourceId: updatedNpc.id,
          payload: {
            ok: true,
            campaignId: grant.campaignId,
            npcId: updatedNpc.id,
            previousNpcRevision: input.expectedNpcRevision,
            npcRevision: updatedNpc.revision,
            creatureId: creature.id,
            creatureRevision: creature.revision ?? 1,
            name: updatedNpc.name,
            teamDefault: creature.teamDefault,
            tokenId: creature.build?.tokenId ?? null,
            seed: compiled.seed,
            previewHash: compiled.previewHash,
            combatSummary: compiled.combatantSmoke,
            budget: compiled.budget,
            warnings: compiled.warnings,
            supportBreakdown: compiled.supportBreakdown,
            npcEditUrl: npcLinks.editUrl,
            absoluteNpcEditUrl: npcLinks.absoluteEditUrl,
            creatureEditUrl: creatureLinks.editUrl,
            absoluteCreatureEditUrl: creatureLinks.absoluteEditUrl,
            idempotentReplay: false,
          },
        };
      },
    });

    return {
      text:
        `Ficha combatente vinculada ao NPC "${String(txResult.payload.name)}" ` +
        `(npcRev: ${String(txResult.payload.npcRevision)}, creatureId: ${String(txResult.payload.creatureId)}).\n` +
        `Ficha: ${String(txResult.payload.absoluteCreatureEditUrl)}`,
      structuredContent: txResult.payload,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.attach_npc_build_draft",
      origin: principal.origin,
      resourceId: input.npcId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runGetCombatNpcBuild(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof getCombatNpcBuildInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:npc:read",
      "read",
    );

    let npcRow: typeof gmNpc.$inferSelect | undefined;
    let targetCreatureId = input.creatureId;

    if (input.npcId) {
      const [foundNpc] = await db
        .select()
        .from(gmNpc)
        .where(and(eq(gmNpc.id, input.npcId), eq(gmNpc.campaignId, grant.campaignId)));
      if (!foundNpc) {
        throw new GmCampaignError("NPC não encontrado nesta campanha.", 404);
      }
      npcRow = foundNpc;
      if (!foundNpc.creatureId) {
        throw new GmCampaignError("Este NPC é puramente narrativo e não possui ficha combatente.", 404);
      }
      if (targetCreatureId && targetCreatureId !== foundNpc.creatureId) {
        throw new GmCampaignError("npcId e creatureId informados não correspondem ao mesmo vínculo.", 400);
      }
      targetCreatureId = foundNpc.creatureId;
    }

    const [creatureRow] = await db
      .select()
      .from(gmCreature)
      .where(
        and(eq(gmCreature.id, targetCreatureId!), eq(gmCreature.campaignId, grant.campaignId)),
      );
    if (!creatureRow) {
      throw new GmCampaignError("Criatura combatente não encontrada nesta campanha.", 404);
    }
    if (creatureRow.kind !== "npc-class" || !creatureRow.spec.build) {
      throw new GmCampaignError(
        "Esta criatura é um monstro SRD customizado (monster-override), não uma ficha de personagem com classe.",
        400,
      );
    }

    if (!npcRow) {
      const [linkedNpc] = await db
        .select()
        .from(gmNpc)
        .where(
          and(
            eq(gmNpc.campaignId, grant.campaignId),
            eq(gmNpc.creatureId, creatureRow.id),
            isNull(gmNpc.archivedAt),
          ),
        );
      npcRow = linkedNpc;
    }

    const build = { ...structuredClone(creatureRow.spec.build), ownerId: undefined };
    const summary = summarizeBuild(build);
    const combatant = combatantFromBuild(build, { x: 0, y: 0 });
    const buildHash = computeBuildPreviewHash(build);
    const creatureLinks = creatureEditUrl(grant.campaignId, creatureRow.id);
    const npcLinks = npcRow ? npcEditUrl(grant.campaignId, npcRow.id) : null;

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.get_combat_npc_build",
      origin: principal.origin,
      resourceId: creatureRow.id,
      outcome: "ok",
    });

    const structuredContent: Record<string, unknown> = {
      ok: true,
      untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
      campaignId: grant.campaignId,
      creatureId: creatureRow.id,
      creatureRevision: creatureRow.revision,
      teamDefault: creatureRow.teamDefault,
      privateNotes: creatureRow.spec.privateNotes ?? "",
      npcId: npcRow?.id ?? null,
      npcRevision: npcRow?.revision ?? null,
      npcName: npcRow?.name ?? null,
      buildHash,
      combatSummary: {
        classSummary: formatClassSummaryPt(build),
        level: build.level,
        hp: combatant.maxHp,
        ac: summary.ac,
        touchAc: summary.touchAc,
        flatFootedAc: summary.flatFootedAc,
        bab: summary.bab,
        initiative: summary.initiative,
        speed: summary.speed,
        saves: summary.saves,
        attack: summary.attack,
        damage: summary.damage,
        weaponLabel: summary.weaponLabel,
        armorLabel: summary.armorLabel,
        shieldLabel: summary.shieldLabel,
        casterLevel: combatant.casterLevel,
        executableSpellIds: combatant.spells.map((s) => s.id),
        tokenId: build.tokenId ?? null,
      },
      build,
      creatureEditUrl: creatureLinks.editUrl,
      absoluteCreatureEditUrl: creatureLinks.absoluteEditUrl,
      ...(npcLinks
        ? { npcEditUrl: npcLinks.editUrl, absoluteNpcEditUrl: npcLinks.absoluteEditUrl }
        : {}),
    };

    return {
      text:
        `Ficha combatente "${creatureRow.name}" (${formatClassSummaryPt(build)}) — rev ${creatureRow.revision}, ` +
        `PV ${combatant.maxHp}, CA ${summary.ac}, BBA +${summary.bab}, equipe: ${creatureRow.teamDefault}.\n` +
        `Editar ficha: ${creatureLinks.absoluteEditUrl}`,
      structuredContent,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.get_combat_npc_build",
      origin: principal.origin,
      resourceId: input.creatureId ?? input.npcId ?? null,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runReviseCombatNpcDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof reviseCombatNpcDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const payloadHash = hashPayload({
      campaignId: input.campaignId,
      npcId: input.npcId,
      creatureId: input.creatureId,
      expectedCreatureRevision: input.expectedCreatureRevision,
      expectedNpcRevision: input.expectedNpcRevision,
      blueprint: input.blueprint,
      seed: input.seed,
      expectedPreviewHash: input.expectedPreviewHash,
      teamDefault: input.teamDefault,
      creaturePrivateNotes: input.creaturePrivateNotes,
      npcPatch: input.npcPatch,
    });

    const txResult = await runAuthorizedIdempotentWriteTx<Record<string, unknown>>({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:npc:draft",
      operation: "revise_combat_npc_draft",
      auditAction: "mcp.write.revise_combat_npc_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        const targetNpcId = input.npcId;
        let targetCreatureId = input.creatureId;

        if (targetNpcId) {
          const [npcRow] = await tx
            .select()
            .from(gmNpc)
            .where(and(eq(gmNpc.id, targetNpcId), eq(gmNpc.campaignId, grant.campaignId)))
            .for("update");
          if (!npcRow) {
            throw new GmCampaignError("NPC não encontrado nesta campanha.", 404);
          }
          if (npcRow.archivedAt !== null) {
            throw new GmCampaignError(
              "NPC arquivado não pode ser revisado pelo Copiloto MCP.",
              409,
              npcRow.revision,
            );
          }
          if (!npcRow.creatureId) {
            throw new GmCampaignError(
              "Este NPC não possui ficha combatente vinculada. Use attach_npc_build_draft.",
              400,
            );
          }
          if (targetCreatureId && targetCreatureId !== npcRow.creatureId) {
            throw new GmCampaignError("npcId e creatureId não pertencem ao mesmo vínculo.", 400);
          }
          targetCreatureId = npcRow.creatureId;
        }

        if (input.npcPatch) {
          if (!targetNpcId) {
            throw new GmCampaignError("Informe npcId quando enviar npcPatch.", 400);
          }
          if (input.expectedNpcRevision === undefined) {
            throw new GmCampaignError(
              "expectedNpcRevision é obrigatório quando npcPatch é informado.",
              400,
            );
          }
          if (
            input.npcPatch.portraitTokenId &&
            !isHeroTokenId(input.npcPatch.portraitTokenId)
          ) {
            throw new McpDomainValidationError(
              "INVALID_TOKEN",
              `portraitTokenId desconhecido: "${input.npcPatch.portraitTokenId}".`,
            );
          }
        }

        let compiledResult: ReturnType<typeof compileAndValidateCharacterBlueprint> | null = null;
        if (input.blueprint) {
          compiledResult = compileAndValidateCharacterBlueprint(input.blueprint, {
            seed: input.seed,
            allowGmRitualApproval: true,
          });
          if (!compiledResult.valid || !compiledResult.build) {
            throw new McpDomainValidationError(
              "BUILD_VALIDATION_FAILED",
              compiledResult.errors[0]?.message ?? "Ficha inválida segundo as regras D&D 3.5.",
              {
                errors: compiledResult.errors,
                warnings: compiledResult.warnings,
                supportBreakdown: compiledResult.supportBreakdown,
              },
            );
          }
          if (
            input.expectedPreviewHash &&
            input.expectedPreviewHash !== compiledResult.previewHash
          ) {
            throw new McpDomainValidationError(
              "PREVIEW_HASH_MISMATCH",
              "A ficha recalculada difere de expectedPreviewHash.",
              {
                expectedPreviewHash: input.expectedPreviewHash,
                actualPreviewHash: compiledResult.previewHash,
                seed: compiledResult.seed,
              },
            );
          }
        }

        const updatedCreature = await updateGmCreatureTx(
          tx,
          principal.userId,
          grant.campaignId,
          targetCreatureId!,
          {
            ...(compiledResult?.build
              ? {
                  name: compiledResult.build.name,
                  build: { ...compiledResult.build, ownerId: undefined },
                }
              : {}),
            ...(input.teamDefault !== undefined ? { teamDefault: input.teamDefault } : {}),
            ...(input.creaturePrivateNotes !== undefined
              ? { privateNotes: input.creaturePrivateNotes }
              : {}),
            expectedRevision: input.expectedCreatureRevision,
          },
          { requireExpectedRevision: true },
        );

        if (updatedCreature.kind === "npc-class" && updatedCreature.build) {
          buildCombatantFromUnit(
            {
              unitId: "smoke-revise",
              label: updatedCreature.name,
              source: { kind: "creature", creatureId: updatedCreature.id },
              team: updatedCreature.teamDefault,
              position: { x: 0, y: 0 },
              control: "auto",
            },
            { [updatedCreature.id]: updatedCreature },
          );
        }

        let updatedNpc: { id: string; revision: number; name: string } | null = null;
        if (input.npcPatch && targetNpcId && input.expectedNpcRevision !== undefined) {
          const savedNpc = await updateCampaignNpcTx(
            tx,
            principal.userId,
            grant.campaignId,
            targetNpcId,
            {
              ...(input.npcPatch.name !== undefined ? { name: input.npcPatch.name } : {}),
              ...(input.npcPatch.titleRole !== undefined
                ? { titleRole: input.npcPatch.titleRole }
                : {}),
              ...(input.npcPatch.faction !== undefined ? { faction: input.npcPatch.faction } : {}),
              ...(input.npcPatch.attitude !== undefined
                ? { attitude: input.npcPatch.attitude }
                : {}),
              ...(input.npcPatch.status !== undefined ? { status: input.npcPatch.status } : {}),
              ...(input.npcPatch.publicDescription !== undefined
                ? { publicDescription: input.npcPatch.publicDescription }
                : {}),
              ...(input.npcPatch.secrets !== undefined ? { secrets: input.npcPatch.secrets } : {}),
              ...(input.npcPatch.goals !== undefined ? { goals: input.npcPatch.goals } : {}),
              ...(input.npcPatch.inventoryNotes !== undefined
                ? { inventoryNotes: input.npcPatch.inventoryNotes }
                : {}),
              ...(input.npcPatch.locationId !== undefined
                ? { locationId: input.npcPatch.locationId }
                : {}),
              ...(input.npcPatch.portraitTokenId !== undefined
                ? { portraitTokenId: input.npcPatch.portraitTokenId ?? "" }
                : {}),
              ...(input.npcPatch.tags !== undefined ? { tags: input.npcPatch.tags } : {}),
              expectedRevision: input.expectedNpcRevision,
            },
            { requireExpectedRevision: true, rejectArchived: true },
          );
          updatedNpc = { id: savedNpc.id, revision: savedNpc.revision, name: savedNpc.name };
        }

        const creatureLinks = creatureEditUrl(grant.campaignId, updatedCreature.id);
        const npcLinks = targetNpcId ? npcEditUrl(grant.campaignId, targetNpcId) : null;
        const finalBuild = updatedCreature.build!;
        const finalSummary = summarizeBuild(finalBuild);

        return {
          resourceId: updatedCreature.id,
          payload: {
            ok: true,
            campaignId: grant.campaignId,
            creatureId: updatedCreature.id,
            previousCreatureRevision: input.expectedCreatureRevision,
            creatureRevision: updatedCreature.revision ?? input.expectedCreatureRevision + 1,
            teamDefault: updatedCreature.teamDefault,
            name: updatedCreature.name,
            npcId: updatedNpc?.id ?? targetNpcId ?? null,
            npcRevision: updatedNpc?.revision ?? null,
            buildHash: computeBuildPreviewHash(finalBuild),
            combatSummary: compiledResult?.combatantSmoke ?? {
              classSummary: formatClassSummaryPt(finalBuild),
              hp: finalSummary.hp,
              ac: finalSummary.ac,
              bab: finalSummary.bab,
              tokenId: finalBuild.tokenId ?? null,
            },
            warnings: compiledResult?.warnings ?? [],
            supportBreakdown: compiledResult?.supportBreakdown ?? null,
            creatureEditUrl: creatureLinks.editUrl,
            absoluteCreatureEditUrl: creatureLinks.absoluteEditUrl,
            ...(npcLinks
              ? { npcEditUrl: npcLinks.editUrl, absoluteNpcEditUrl: npcLinks.absoluteEditUrl }
              : {}),
            idempotentReplay: false,
          },
        };
      },
    });

    return {
      text:
        `Ficha combatente "${String(txResult.payload.name)}" ${txResult.replay ? "(replay idempotente)" : "atualizada"} ` +
        `para revisão ${String(txResult.payload.creatureRevision)} (snapshots de encontros publicados permanecem intactos).\n` +
        `Editar ficha: ${String(txResult.payload.absoluteCreatureEditUrl)}`,
      structuredContent: txResult.payload,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.revise_combat_npc_draft",
      origin: principal.origin,
      resourceId: input.creatureId ?? input.npcId ?? null,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}
