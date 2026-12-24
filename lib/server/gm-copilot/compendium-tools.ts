import { z } from "zod";
import {
  SOUND_CATALOG,
  SOUND_CATEGORIES,
  type SoundCategoryId,
  type SoundLayer,
} from "@/lib/audio/sound-catalog";
import { foldSearchText, normalizeSearchTokens } from "@/lib/data/compendium/glossary";
import {
  findCompendiumEntry,
  getCompendiumManifest,
  searchCompendium,
  type CompendiumSortOption,
} from "@/lib/data/compendium/query";
import {
  CompendiumKindSchema,
  EditionScopeSchema,
  SupportedModeSchema,
  SupportLevelSchema,
  type CompendiumEntry,
  type SupportLevel,
} from "@/lib/data/compendium/schema";
import {
  requireAuthorizedCampaignGrant,
  writeCopilotAuditLog,
  type VerifiedMcpPrincipal,
} from "./grants";
import {
  handleToolException,
  sanitizedErrorResult,
  truncateText,
  type ToolOutcome,
} from "./tools";

export const SUPPORT_LEVEL_DESCRIPTIONS: Record<SupportLevel, string> = {
  automated: "Automatizado no motor D&D 3.5 do DVinte.",
  partial: "Suporte parcial no motor; verificar limitações indicadas antes de presumir automação.",
  manual: "Disponível na ficha/compêndio, porém arbitrado manualmente pelo Mestre na mesa.",
  reference: "Somente referência SRD 3.5; não automatizado no motor de combate.",
};

const soundCategorySchema = z.enum([
  "forest",
  "creatures",
  "dungeon",
  "traps",
  "weather",
  "magic",
  "village",
]);

const soundLayerSchema = z.enum(["ambience", "perception", "impact"]);

const compendiumSortSchema = z.enum([
  "relevance",
  "name",
  "price-asc",
  "price-desc",
  "cr-asc",
  "cr-desc",
]);

// =========================================================================
// Schemas Zod estritos — Fatia 2B (Compêndio SRD 3.5 e Catálogo de Sons)
// =========================================================================

export const searchCompendiumInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    query: z.string().trim().max(120).optional(),
    kinds: z.array(CompendiumKindSchema).max(17).optional(),
    categories: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
    editionScopes: z.array(EditionScopeSchema).max(5).optional(),
    support: z.array(SupportLevelSchema).max(4).optional(),
    mode: SupportedModeSchema.optional(),
    spellList: z.string().trim().min(1).max(40).optional(),
    spellLevel: z.number().int().min(0).max(9).optional(),
    minCr: z.number().min(0).max(40).optional(),
    maxCr: z.number().min(0).max(40).optional(),
    pricedOnly: z.boolean().optional(),
    minPriceGp: z.number().min(0).max(10_000_000).optional(),
    maxPriceGp: z.number().min(0).max(10_000_000).optional(),
    sort: compendiumSortSchema.default("relevance"),
    page: z.number().int().min(1).max(200).default(1),
    pageSize: z.number().int().min(1).max(25).default(12),
  })
  .strict();

export const getCompendiumEntryInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    id: z.string().trim().min(1).max(120),
    kind: CompendiumKindSchema.optional(),
  })
  .strict();

export const getSoundCatalogInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    category: soundCategorySchema.optional(),
    layer: soundLayerSchema.optional(),
    query: z.string().trim().max(80).optional(),
    limit: z.number().int().min(1).max(60).default(30),
  })
  .strict();

function sanitizeCompendiumEntryForMcp(entry: CompendiumEntry): Record<string, unknown> {
  const {
    source,
    translation,
    descriptionPt,
    descriptionEn,
    ...rest
  } = entry;

  return {
    ...rest,
    supportDescription: SUPPORT_LEVEL_DESCRIPTIONS[entry.support],
    translationStatus: translation.status,
    sourceLicense: source.license,
    descriptionPt: truncateText(descriptionPt, 4000),
    ...(descriptionEn ? { descriptionEn: truncateText(descriptionEn, 1500) } : {}),
  };
}

// =========================================================================
// Implementações — Somente leitura (escopo campaign:read)
// =========================================================================

export async function runSearchCompendium(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof searchCompendiumInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:read",
      "read",
    );

    const result = searchCompendium({
      query: input.query,
      kinds: input.kinds,
      categories: input.categories,
      editionScopes: input.editionScopes,
      support: input.support,
      mode: input.mode,
      spellList: input.spellList,
      spellLevel: input.spellLevel,
      minCr: input.minCr,
      maxCr: input.maxCr,
      pricedOnly: input.pricedOnly,
      minPriceCp:
        input.minPriceGp !== undefined ? Math.round(input.minPriceGp * 100) : undefined,
      maxPriceCp:
        input.maxPriceGp !== undefined ? Math.round(input.maxPriceGp * 100) : undefined,
      sort: input.sort as CompendiumSortOption,
      page: input.page,
      pageSize: input.pageSize,
    });

    const items = result.items.map((item) => ({
      id: item.id,
      kind: item.kind,
      namePt: item.namePt,
      nameEn: item.nameEn,
      category: item.category ?? null,
      editionScope: item.editionScope,
      support: item.support,
      supportDescription: SUPPORT_LEVEL_DESCRIPTIONS[item.support],
      supportedModes: item.supportedModes,
      summaryPt: truncateText(item.summaryPt, 240),
      ...(item.cr !== undefined ? { cr: item.cr } : {}),
      ...(item.priceCp !== null ? { priceCp: item.priceCp, priceGp: item.priceCp / 100 } : {}),
      ...(item.spellLevels ? { spellLevels: item.spellLevels } : {}),
      tags: item.tags.slice(0, 12),
    }));

    const hasMore = result.page * result.pageSize < result.total;

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.search_compendium",
      origin: principal.origin,
      resourceId: null,
      outcome: "ok",
    });

    return {
      text:
        `Compêndio D&D 3.5 (${result.rulesVersion}): ${items.length} item(ns) nesta página ` +
        `de ${result.total} resultado(s)${input.query ? ` para "${input.query}"` : ""}.`,
      structuredContent: {
        ok: true,
        rulesVersion: result.rulesVersion,
        total: result.total,
        page: result.page,
        pageSize: result.pageSize,
        hasMore,
        supportLegend: SUPPORT_LEVEL_DESCRIPTIONS,
        items,
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.search_compendium",
      origin: principal.origin,
      resourceId: null,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runGetCompendiumEntry(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof getCompendiumEntryInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:read",
      "read",
    );

    const entry = findCompendiumEntry(input.id, input.kind);
    if (!entry) {
      await writeCopilotAuditLog({
        correlationId: principal.correlationId,
        userId: principal.userId,
        clientId: principal.clientId,
        campaignId: grant.campaignId,
        action: "mcp.read.get_compendium_entry",
        origin: principal.origin,
        resourceId: input.id,
        outcome: "error",
        errorCode: "NOT_FOUND",
      });
      return sanitizedErrorResult(
        "NOT_FOUND",
        `Entrada "${input.id}" não encontrada no Compêndio SRD 3.5 do DVinte. Use search_compendium para descobrir IDs canônicos.`,
      );
    }

    const manifest = getCompendiumManifest();
    const sanitized = sanitizeCompendiumEntryForMcp(entry);

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.get_compendium_entry",
      origin: principal.origin,
      resourceId: entry.id,
      outcome: "ok",
    });

    return {
      text:
        `${entry.namePt} (${entry.nameEn}) · ${entry.kind} · suporte DVinte: ${entry.support}. ` +
        `${truncateText(entry.summaryPt, 200)}`,
      structuredContent: {
        ok: true,
        rulesVersion: manifest.rulesVersion,
        entry: sanitized,
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.get_compendium_entry",
      origin: principal.origin,
      resourceId: input.id,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runGetSoundCatalog(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof getSoundCatalogInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:read",
      "read",
    );

    const queryTokens = input.query ? normalizeSearchTokens(input.query) : [];

    const filtered = SOUND_CATALOG.filter((item) => {
      if (input.category && item.category !== (input.category as SoundCategoryId)) {
        return false;
      }
      if (input.layer && item.layer !== (input.layer as SoundLayer)) {
        return false;
      }
      if (queryTokens.length > 0) {
        const hay = foldSearchText(
          [
            item.id,
            item.name,
            item.category,
            item.layer,
            item.gmHint,
            item.stimulusChoiceLabel,
            ...item.keywords,
          ].join(" "),
        );
        return queryTokens.every((tok) => hay.includes(tok));
      }
      return true;
    });

    const items = filtered.slice(0, input.limit).map((item) => ({
      soundId: item.id,
      name: item.name,
      category: item.category,
      layer: item.layer,
      gmHint: item.gmHint,
      stimulusChoiceLabel: item.stimulusChoiceLabel,
      defaultListenDc: item.defaultListenDc ?? null,
      keywords: item.keywords,
    }));

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.get_sound_catalog",
      origin: principal.origin,
      resourceId: null,
      outcome: "ok",
    });

    return {
      text: `Catálogo de sons do DVinte: ${items.length} de ${filtered.length} som(ns) disponível(is). Use apenas soundId desta lista em cenas e propostas.`,
      structuredContent: {
        ok: true,
        total: filtered.length,
        categories: SOUND_CATEGORIES,
        layers: [
          { id: "ambience", description: "Loop contínuo de ambiente para soundboard_set_loops." },
          { id: "perception", description: "Estímulo pontual com teste de Ouvir para soundboard_fire_cue." },
          { id: "impact", description: "Efeito sonoro dramático de impacto/clima." },
        ],
        items,
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.get_sound_catalog",
      origin: principal.origin,
      resourceId: null,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}
