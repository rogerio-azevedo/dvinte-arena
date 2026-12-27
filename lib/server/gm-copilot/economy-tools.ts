import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { hydrateLegacyInventory } from "@/lib/data/compendium/adapters";
import { foldSearchText } from "@/lib/data/compendium/glossary";
import { COMPENDIUM_RULES_VERSION } from "@/lib/data/compendium/legal";
import {
  BodySlotSchema,
  SupportLevelSchema,
  type InventoryItemInstance,
} from "@/lib/data/compendium/schema";
import { db } from "@/lib/db/client";
import { mcpShopCartQuote, oauthClient } from "@/lib/db/schema";
import { resolveBuildItem } from "@/lib/data/srd";
import { itemSlotLabel } from "@/lib/game/inventory";
import { effectiveCasterProgressions, formatClassSummaryPt } from "@/lib/game/multiclass";
import { formatCp } from "@/lib/game/shop";
import type { CharacterBuild, EquipSlot } from "@/lib/rules/types";
import {
  ComposePreviewInputSchema,
  DEFAULT_SHOP_POLICY,
  shopPolicyFromCampaignSettings,
  type ShopPolicy,
} from "@/lib/server/economy";
import { computeCharacterEconomicStateHash } from "@/lib/server/economy-locks";
import {
  checkActiveStateForShopTx,
  computeCartPreviewHash,
  EQUIP_SLOT_VALUES,
  executeMcpApprovedShopCart,
  hashShopPolicy,
  isItemCampaignArtifact,
  SHOP_CART_QUOTE_TTL_MS,
  shopCartApprovalUrls,
  ShopCartOperationsListSchema,
  simulateCharacterShopCart,
  summarizeCartStats,
} from "@/lib/server/shop-cart";
import {
  listAuthorizedCampaignHeroesForPrincipal,
  listAuthorizedGlobalCharactersForPrincipal,
  requireAuthorizedCampaignHeroGrantTx,
  requireAuthorizedGlobalCharacterGrantTx,
} from "./economy-grants";
import { listAuthorizedCampaignHeroGrimoiresForPrincipal } from "./grimoire-grants";
import {
  enforceServerlessRateLimit,
  McpAuthzError,
  requireAuthorizedCampaignGrant,
  verifyUserAndPilotAccess,
  verifyUserAndPilotAccessTx,
  writeCopilotAuditLog,
  type VerifiedMcpPrincipal,
} from "./grants";
import {
  getCanonicalEntryWildShapeNote,
  queryCanonicalShopCatalog,
} from "./shop-catalog";
import {
  handleToolException,
  idempotencyKeySchema,
  McpDomainValidationError,
  type ToolOutcome,
} from "./tools";

// =========================================================================
// Schemas Zod estritos — Tools de Economia, Inventário e Equipamento MCP
// =========================================================================

export const searchShopInputSchema = z
  .object({
    query: z.string().trim().max(120).optional(),
    tab: z
      .enum([
        "all",
        "weapons",
        "armors",
        "shields",
        "potions",
        "rings",
        "wands",
        "staves-rods",
        "wondrous",
        "goods",
        "artifacts",
        "forge-abilities",
        "forge-materials",
      ])
      .default("all"),
    slot: BodySlotSchema.optional(),
    support: z.array(SupportLevelSchema).max(4).optional(),
    onlyPurchasable: z.boolean().default(false),
    onlyAutomated: z.boolean().default(false),
    includeForgeCatalog: z.boolean().default(true),
    minPriceGp: z.number().min(0).max(10_000_000).optional(),
    maxPriceGp: z.number().min(0).max(10_000_000).optional(),
    classId: z.string().trim().max(40).optional(),
    level: z.number().int().min(1).max(20).optional(),
    respectClassProficiency: z.boolean().default(false),
    campaignId: z.uuid("campaignId deve ser um UUID válido.").optional(),
    composePreview: ComposePreviewInputSchema.optional(),
    sort: z.enum(["relevance", "price-asc", "price-desc", "name"]).default("relevance"),
    page: z.number().int().min(1).max(200).default(1),
    pageSize: z.number().int().min(1).max(40).default(20),
  })
  .strict();

export const listMyCharactersInputSchema = z
  .object({
    contextType: z.enum(["all", "global", "gm_hero"]).default("all"),
    campaignId: z.uuid("campaignId deve ser um UUID válido.").optional(),
    search: z.string().trim().max(80).optional(),
  })
  .strict();

export const getCharacterInventoryInputSchema = z
  .object({
    contextType: z.enum(["global", "gm_hero"]),
    characterId: z.string().trim().min(1).max(120),
    campaignId: z.uuid("campaignId deve ser um UUID válido.").optional(),
    includeLedger: z.boolean().default(true),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.contextType === "gm_hero" && !v.campaignId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["campaignId"],
        message: "campaignId é obrigatório quando contextType='gm_hero'.",
      });
    }
    if (v.contextType === "global" && v.campaignId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["campaignId"],
        message: "Não informe campaignId quando contextType='global'.",
      });
    }
  });

export const previewCharacterShopCartInputSchema = z
  .object({
    contextType: z.enum(["global", "gm_hero"]),
    characterId: z.string().trim().min(1).max(120),
    campaignId: z.uuid("campaignId deve ser um UUID válido.").optional(),
    expectedRevision: z.number().int().min(0),
    maxBudgetGp: z.number().min(0).max(100_000_000).optional(),
    onSlotConflict: z.enum(["displace_to_bag", "fail"]).default("displace_to_bag"),
    operations: ShopCartOperationsListSchema,
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.contextType === "gm_hero" && !v.campaignId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["campaignId"],
        message: "campaignId é obrigatório quando contextType='gm_hero'.",
      });
    }
    if (v.contextType === "global" && v.campaignId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["campaignId"],
        message: "Não informe campaignId quando contextType='global'.",
      });
    }
  });

/**
 * Schema estrito (.strict()): rejeita explicitamente qualquer campo arbitrário como `confirmed: true`
 * enviado pelo agente — aprovação só é válida quando gravada pelo usuário autenticado no DVinte.
 */
export const executeCharacterShopCartInputSchema = z
  .object({
    quoteId: z.uuid("quoteId deve ser um UUID válido."),
    previewHash: z
      .string()
      .regex(/^[a-f0-9]{64}$/, "previewHash deve ser o SHA-256 retornado pela prévia."),
    idempotencyKey: idempotencyKeySchema,
    contextType: z.enum(["global", "gm_hero"]),
    characterId: z.string().trim().min(1).max(120),
    campaignId: z.uuid("campaignId deve ser um UUID válido.").optional(),
    expectedRevision: z.number().int().min(0),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.contextType === "gm_hero" && !v.campaignId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["campaignId"],
        message: "campaignId é obrigatório quando contextType='gm_hero'.",
      });
    }
    if (v.contextType === "global" && v.campaignId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["campaignId"],
        message: "Não informe campaignId quando contextType='global'.",
      });
    }
  });

// =========================================================================
// Helpers de projeção segura de inventário
// =========================================================================

function ensureHydratedInstances(build: CharacterBuild): InventoryItemInstance[] {
  if (build.inventoryInstances) return build.inventoryInstances;
  return hydrateLegacyInventory(build, build.rulesVersion ?? COMPENDIUM_RULES_VERSION);
}

function buildEquippedSlotsProjection(build: CharacterBuild, instances: InventoryItemInstance[]) {
  const getSlotId = (slot: EquipSlot): string | null => {
    if (slot === "weapon") return build.weaponId || null;
    if (slot === "weapon2") return build.secondaryWeaponId || null;
    if (slot === "armor") return build.armorId ?? null;
    if (slot === "shield") return build.shieldId ?? null;
    return build.gear?.[slot] ?? null;
  };

  return EQUIP_SLOT_VALUES.map((slot) => {
    const itemId = getSlotId(slot);
    if (!itemId || itemId === "none") {
      return {
        slot,
        slotLabelPt: itemSlotLabel(slot),
        occupied: false,
        itemId: null,
        instanceId: null,
        namePt: null,
        support: null,
        isCampaignArtifact: false,
        wildShapeNotePt: null,
      };
    }
    const inst = instances.find((i) => i.boundSlot === slot);
    const catalog = resolveBuildItem(build, inst?.instanceId ?? itemId);
    const ws = getCanonicalEntryWildShapeNote(itemId);
    return {
      slot,
      slotLabelPt: itemSlotLabel(slot),
      occupied: true,
      itemId,
      instanceId: inst?.instanceId ?? null,
      namePt: inst?.resolved?.namePt ?? catalog?.name ?? itemId,
      support: inst?.resolved?.support ?? "automated",
      isCampaignArtifact: inst ? isItemCampaignArtifact(inst) : false,
      wildShapeNotePt: ws.notePt,
    };
  });
}

function buildBagInstancesProjection(
  build: CharacterBuild,
  instances: InventoryItemInstance[],
  policy: ShopPolicy,
) {
  return instances
    .filter((inst) => !inst.boundSlot)
    .map((inst) => {
      const catalog = resolveBuildItem(build, inst.instanceId);
      const marketCp =
        inst.resolved?.priceCp ??
        (catalog ? Math.round(catalog.price * 100) : null) ??
        inst.paidCp ??
        null;
      const isTradeGood = Boolean(inst.resolved?.tradeGood);
      const isArtifact = isItemCampaignArtifact(inst);
      const chargeFactor =
        inst.maxCharges && inst.maxCharges > 0 && inst.charges !== undefined
          ? Math.max(0, Math.min(1, inst.charges / inst.maxCharges))
          : 1;
      const canSell =
        policy.shopEnabled !== false &&
        !isArtifact &&
        inst.identified !== false &&
        marketCp !== null;
      const resalePriceCp =
        canSell && marketCp !== null
          ? Math.floor(marketCp * (isTradeGood ? 1 : policy.resaleRatio) * chargeFactor)
          : null;
      const slot = inst.resolved?.slot ?? catalog?.slot ?? "goods";
      return {
        instanceId: inst.instanceId,
        itemId: inst.itemId,
        namePt: inst.resolved?.namePt ?? catalog?.name ?? inst.itemId,
        slot,
        quantity: inst.quantity,
        ...(inst.charges !== undefined ? { charges: inst.charges } : {}),
        ...(inst.maxCharges !== undefined ? { maxCharges: inst.maxCharges } : {}),
        identified: inst.identified !== false,
        paidCp: inst.paidCp ?? null,
        resalePriceCp,
        resalePriceGp: resalePriceCp !== null ? resalePriceCp / 100 : null,
        canSell,
        canEquip: slot !== "goods" && slot !== "consumable",
        isCampaignArtifact: isArtifact,
        support: inst.resolved?.support ?? "automated",
      };
    });
}

function formatShopPolicySummary(policy: ShopPolicy, settlementLabel?: string) {
  return {
    shopEnabled: policy.shopEnabled !== false,
    settlementLabel: settlementLabel ?? "Livre",
    resaleRatio: policy.resaleRatio,
    allowMagicItems: policy.allowMagicItems !== false,
    allowScrolls: policy.allowScrolls !== false,
    allowCustomForge: policy.allowCustomForge !== false,
    maxItemPriceCp: policy.maxItemPriceCp ?? null,
    maxItemPriceGp: policy.maxItemPriceCp !== undefined ? policy.maxItemPriceCp / 100 : null,
    blockedItemIds: policy.blockedItemIds ? [...policy.blockedItemIds].sort() : [],
  };
}

// =========================================================================
// 1. search_shop — Catálogo canônico da Loja (escopo de leitura)
// =========================================================================

export async function runSearchShop(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof searchShopInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const { consentedScopes } = await verifyUserAndPilotAccess(principal);
    const hasReadScope =
      (principal.tokenScopes.has("character:read") && consentedScopes.has("character:read")) ||
      (principal.tokenScopes.has("campaign:shop:read") && consentedScopes.has("campaign:shop:read")) ||
      (principal.tokenScopes.has("campaign:read") && consentedScopes.has("campaign:read"));

    if (!hasReadScope) {
      throw new McpAuthzError(
        'Escopo insuficiente no token ou consentimento OAuth: requer "character:read", "campaign:shop:read" ou "campaign:read".',
        "INSUFFICIENT_SCOPE",
        403,
        ["character:read"],
      );
    }

    await enforceServerlessRateLimit(principal.userId, principal.clientId, "read");

    let campaignPolicy: ShopPolicy | null = null;
    let campaignPolicySummary: Record<string, unknown> | null = null;

    if (input.campaignId) {
      // Valida autorização estritamente ANTES de consultar `gm_campaign.settings`
      let campSettings: typeof import("@/lib/db/schema").gmCampaign.$inferSelect.settings | null =
        null;
      if (principal.tokenScopes.has("campaign:read") && consentedScopes.has("campaign:read")) {
        try {
          await requireAuthorizedCampaignGrant(
            principal,
            input.campaignId,
            "campaign:read",
            "read",
          );
          const { gmCampaign } = await import("@/lib/db/schema");
          const [camp] = await db
            .select({ settings: gmCampaign.settings })
            .from(gmCampaign)
            .where(eq(gmCampaign.id, input.campaignId))
            .limit(1);
          campSettings = camp?.settings ?? null;
        } catch {
          campSettings = null;
        }
      }
      if (
        !campSettings &&
        principal.tokenScopes.has("campaign:shop:read") &&
        consentedScopes.has("campaign:shop:read")
      ) {
        const heroes = await listAuthorizedCampaignHeroesForPrincipal(principal, {
          campaignId: input.campaignId,
          requiredScope: "campaign:shop:read",
        });
        if (heroes.length > 0) {
          campSettings = heroes[0]!.campaignRow.settings;
        }
      }
      if (!campSettings) {
        throw new McpAuthzError(
          "Campanha não autorizada para consultar política de loja.",
          "GRANT_NOT_FOUND",
          403,
        );
      }
      campaignPolicy = shopPolicyFromCampaignSettings(campSettings);
      campaignPolicySummary = formatShopPolicySummary(
        campaignPolicy,
        campSettings.shopPolicy?.settlementLabel,
      );
    }

    const catalogRes = queryCanonicalShopCatalog(input, { campaignPolicy });

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId ?? null,
      action: "mcp.read.search_shop",
      origin: principal.origin,
      outcome: "ok",
    });

    const sampleLines = catalogRes.items
      .slice(0, 8)
      .map(
        (i) =>
          `- ${i.namePt} (${i.id}) · ${i.priceGp !== null ? `${i.priceGp.toLocaleString("pt-BR")} PO` : "sem preço"} · slot: ${i.slotLabelPt} · suporte: ${i.support}${i.purchasable ? "" : " [não comprável direto]"}`,
      );

    return {
      text:
        `Loja Canônica DVinte (${catalogRes.rulesVersion}): ${catalogRes.items.length} item(ns) na página ${catalogRes.page} de ${catalogRes.total} resultado(s)` +
        `${input.query ? ` para "${input.query}"` : ""}.\n` +
        (sampleLines.length > 0 ? sampleLines.join("\n") : "Nenhum item encontrado."),
      structuredContent: {
        ok: true,
        catalogSource: "canonical-compendium-shop",
        ...(campaignPolicySummary ? { campaignPolicy: campaignPolicySummary } : {}),
        ...catalogRes,
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId ?? null,
      action: "mcp.read.search_shop",
      origin: principal.origin,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

// =========================================================================
// 2. list_my_characters — Lista separada (global próprio vs gm_hero autorizado)
// =========================================================================

export async function runListMyCharacters(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof listMyCharactersInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const { consentedScopes } = await verifyUserAndPilotAccess(principal);

    const wantsGlobal = input.contextType === "all" || input.contextType === "global";
    const wantsCampaign = input.contextType === "all" || input.contextType === "gm_hero";
    const hasGlobalEconomyScope =
      principal.tokenScopes.has("character:read") && consentedScopes.has("character:read");
    const hasGlobalGrimoireScope =
      principal.tokenScopes.has("character:grimoire:read") &&
      consentedScopes.has("character:grimoire:read");
    const hasGlobalScope = hasGlobalEconomyScope || hasGlobalGrimoireScope;

    const hasCampaignShopScope =
      principal.tokenScopes.has("campaign:shop:read") &&
      consentedScopes.has("campaign:shop:read");
    const hasCampaignGrimoireScope =
      principal.tokenScopes.has("campaign:grimoire:read") &&
      consentedScopes.has("campaign:grimoire:read");
    const hasCampaignScope = hasCampaignShopScope || hasCampaignGrimoireScope;

    if (input.contextType === "global" && !hasGlobalScope) {
      throw new McpAuthzError(
        'Escopo insuficiente no token ou consentimento OAuth: requer "character:read" ou "character:grimoire:read".',
        "INSUFFICIENT_SCOPE",
        403,
        ["character:read"],
      );
    }
    if (input.contextType === "gm_hero" && !hasCampaignScope) {
      throw new McpAuthzError(
        'Escopo insuficiente no token ou consentimento OAuth: requer "campaign:shop:read" ou "campaign:grimoire:read".',
        "INSUFFICIENT_SCOPE",
        403,
        ["campaign:shop:read"],
      );
    }
    if (input.contextType === "all" && !hasGlobalScope && !hasCampaignScope) {
      throw new McpAuthzError(
        'Escopo insuficiente no token ou consentimento OAuth: requer "character:read", "character:grimoire:read", "campaign:shop:read" e/ou "campaign:grimoire:read".',
        "INSUFFICIENT_SCOPE",
        403,
        ["character:read", "campaign:shop:read"],
      );
    }

    const searchFolded = input.search ? foldSearchText(input.search) : "";

    const globalEconomyGrants =
      wantsGlobal && hasGlobalEconomyScope
        ? await listAuthorizedGlobalCharactersForPrincipal(principal, "character:read")
        : [];
    const globalGrimoireGrants =
      wantsGlobal && hasGlobalGrimoireScope
        ? await listAuthorizedGlobalCharactersForPrincipal(principal, "character:grimoire:read")
        : [];

    const mergedGlobalMap = new Map<
      string,
      (typeof globalEconomyGrants)[number]
    >();
    for (const g of [...globalEconomyGrants, ...globalGrimoireGrants]) {
      const prev = mergedGlobalMap.get(g.characterRow.id);
      if (!prev) {
        mergedGlobalMap.set(g.characterRow.id, { ...g, scopes: [...g.scopes] });
      } else {
        const union = Array.from(new Set([...prev.scopes, ...g.scopes]));
        prev.scopes = union;
      }
    }
    const globalGrants = Array.from(mergedGlobalMap.values());

    const campaignShopHeroGrants =
      wantsCampaign && hasCampaignShopScope
        ? await listAuthorizedCampaignHeroesForPrincipal(principal, {
            campaignId: input.campaignId,
            requiredScope: "campaign:shop:read",
          })
        : [];
    const campaignGrimoireHeroGrants =
      wantsCampaign && hasCampaignGrimoireScope
        ? await listAuthorizedCampaignHeroGrimoiresForPrincipal(principal, {
            campaignId: input.campaignId,
            requiredScope: "campaign:grimoire:read",
          })
        : [];

    const mergedCampaignMap = new Map<
      string,
      {
        grantId: string;
        campaignRow: (typeof campaignShopHeroGrants)[number]["campaignRow"];
        heroRow: (typeof campaignShopHeroGrants)[number]["heroRow"];
        actorRole: "owner" | "gm";
        accessMode: "owner" | "gm_authorized";
        scopes: string[];
        ownerMaxCartCp: number | null;
        expiresAt: string;
        canWrite: boolean;
        canReadGrimoire: boolean;
        canWriteGrimoire: boolean;
        hasActiveSession: boolean;
        hasActiveCombat: boolean;
      }
    >();

    for (const g of campaignShopHeroGrants) {
      const key = `${g.campaignRow.id}:${g.heroRow.id}`;
      mergedCampaignMap.set(key, {
        grantId: g.grantId,
        campaignRow: g.campaignRow,
        heroRow: g.heroRow,
        actorRole: g.actorRole,
        accessMode: g.accessMode,
        scopes: [...g.scopes],
        ownerMaxCartCp: g.ownerMaxCartCp,
        expiresAt: g.expiresAt,
        canWrite: g.canWrite,
        canReadGrimoire: false,
        canWriteGrimoire: false,
        hasActiveSession: g.hasActiveSession,
        hasActiveCombat: g.hasActiveCombat,
      });
    }
    for (const g of campaignGrimoireHeroGrants) {
      const key = `${g.campaignRow.id}:${g.heroRow.id}`;
      const existing = mergedCampaignMap.get(key);
      if (existing) {
        existing.scopes = Array.from(new Set([...existing.scopes, ...g.scopes]));
        existing.canReadGrimoire = true;
        existing.canWriteGrimoire = g.canWriteGrimoire;
      } else {
        mergedCampaignMap.set(key, {
          grantId: g.grantId,
          campaignRow: g.campaignRow,
          heroRow: g.heroRow,
          actorRole: g.actorRole,
          accessMode: g.accessMode,
          scopes: [...g.scopes],
          ownerMaxCartCp: null,
          expiresAt: g.expiresAt,
          canWrite: false,
          canReadGrimoire: true,
          canWriteGrimoire: g.canWriteGrimoire,
          hasActiveSession: g.hasActiveSession,
          hasActiveCombat: g.hasActiveCombat,
        });
      }
    }
    const campaignHeroGrants = Array.from(mergedCampaignMap.values());

    const globalCharacters = globalGrants
      .filter((g) => {
        if (!searchFolded) return true;
        return foldSearchText(`${g.characterRow.name} ${g.characterRow.id}`).includes(
          searchFolded,
        );
      })
      .map((g) => {
        const b = g.characterRow.build;
        const hasEconomyRead = g.scopes.includes("character:read");
        const goldCp = b.goldCp ?? 0;
        const isCaster = effectiveCasterProgressions(b).length > 0;
        const grimoireRevision = b.grimoire?.revision ?? 0;
        const shopRevision = b.shopRevision ?? 0;
        return {
          contextType: "global" as const,
          characterId: g.characterRow.id,
          characterName: g.characterRow.name,
          ownerUserId: g.characterRow.ownerId,
          isOwner: true,
          actorRole: "owner" as const,
          campaignId: null,
          campaignTitle: null,
          raceId: g.characterRow.raceId,
          classId: g.characterRow.classId,
          classSummary: formatClassSummaryPt(b),
          level: g.characterRow.level,
          isCaster,
          ...(hasEconomyRead
            ? {
                goldCp,
                goldGp: goldCp / 100,
                goldFormatted: formatCp(goldCp),
                shopRevision,
              }
            : {}),
          expectedRevision: hasEconomyRead ? shopRevision : grimoireRevision,
          grimoireRevision,
          grantedScopes: g.scopes,
          canWrite: hasEconomyRead && g.scopes.includes("character:shop:write"),
          canReadGrimoire: g.scopes.includes("character:grimoire:read"),
          canWriteGrimoire: g.scopes.includes("character:grimoire:write"),
          grantExpiresAt: g.expiresAt,
          isolationNote:
            "Ficha global própria (Arena/História). Isolada de campanhas da Mesa e de outras contas.",
        };
      });

    const campaignHeroes = campaignHeroGrants
      .filter((g) => {
        if (!searchFolded) return true;
        return foldSearchText(
          `${g.heroRow.name} ${g.heroRow.id} ${g.campaignRow.title}`,
        ).includes(searchFolded);
      })
      .map((g) => {
        const b = g.heroRow.build;
        const hasShopRead = g.scopes.includes("campaign:shop:read");
        const goldCp = b.goldCp ?? 0;
        const isCaster = effectiveCasterProgressions(b).length > 0;
        return {
          contextType: "gm_hero" as const,
          characterId: g.heroRow.id,
          characterName: g.heroRow.name,
          ownerUserId: g.heroRow.ownerId,
          isOwner: g.heroRow.ownerId === principal.userId,
          actorRole: g.actorRole,
          accessMode: g.accessMode,
          campaignId: g.campaignRow.id,
          campaignTitle: g.campaignRow.title,
          campaignStatus: g.campaignRow.status,
          raceId: b.raceId,
          classId: g.heroRow.classId,
          classSummary: formatClassSummaryPt(b),
          level: g.heroRow.level,
          isCaster,
          ...(hasShopRead
            ? {
                goldCp,
                goldGp: goldCp / 100,
                goldFormatted: formatCp(goldCp),
                shopRevision: b.shopRevision ?? 0,
                ownerMaxCartGp:
                  g.ownerMaxCartCp !== null ? g.ownerMaxCartCp / 100 : null,
                shopPolicy: formatShopPolicySummary(
                  shopPolicyFromCampaignSettings(g.campaignRow.settings),
                  g.campaignRow.settings.shopPolicy?.settlementLabel,
                ),
              }
            : {}),
          expectedRevision: g.heroRow.revision,
          heroRevision: g.heroRow.revision,
          grimoireRevision: b.grimoire?.revision ?? 0,
          grantedScopes: g.scopes,
          canWrite: hasShopRead && g.canWrite,
          canReadGrimoire: g.canReadGrimoire,
          canWriteGrimoire: g.canWriteGrimoire,
          hasActiveSession: g.hasActiveSession,
          hasActiveCombat: g.hasActiveCombat,
          grantExpiresAt: g.expiresAt,
          isolationNote:
            "Herói isolado desta campanha (gm_hero). Não altera ficha global nem outras campanhas.",
        };
      });

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId ?? null,
      action: "mcp.read.list_my_characters",
      origin: principal.origin,
      outcome: "ok",
    });

    const lines: string[] = [];
    lines.push(
      `Personagens autorizados — Globais próprios: ${globalCharacters.length} | Heróis de campanha (gm_hero): ${campaignHeroes.length}.`,
    );
    for (const c of globalCharacters) {
      const goldPart = "goldFormatted" in c && c.goldFormatted ? ` · ${c.goldFormatted}` : "";
      lines.push(
        `[GLOBAL] ${c.characterName} (id: ${c.characterId}) · ${c.classSummary}${goldPart} · rev ${c.expectedRevision} · loja: ${c.canWrite ? "escrita" : c.grantedScopes.includes("character:read") ? "leitura" : "sem acesso"} · grimório: ${c.canWriteGrimoire ? "escrita" : c.canReadGrimoire ? "leitura" : "sem acesso"}`,
      );
    }
    for (const h of campaignHeroes) {
      const goldPart = "goldFormatted" in h && h.goldFormatted ? ` · ${h.goldFormatted}` : "";
      lines.push(
        `[GM_HERO · ${h.campaignTitle}] ${h.characterName} (id: ${h.characterId}, campaignId: ${h.campaignId}) · ${h.classSummary}${goldPart} · rev ${h.expectedRevision} · papel: ${h.actorRole} · loja: ${h.canWrite ? "escrita" : h.grantedScopes.includes("campaign:shop:read") ? "leitura" : "sem acesso"} · grimório: ${h.canWriteGrimoire ? "escrita" : h.canReadGrimoire ? "leitura" : "sem acesso"}`,
      );
    }

    return {
      text: lines.join("\n"),
      structuredContent: {
        ok: true,
        globalCharacters,
        campaignHeroes,
        counts: {
          global: globalCharacters.length,
          gmHero: campaignHeroes.length,
        },
        scopeAccess: {
          globalReadEnabled: hasGlobalEconomyScope,
          globalWriteEnabled:
            principal.tokenScopes.has("character:shop:write") &&
            consentedScopes.has("character:shop:write"),
          globalGrimoireReadEnabled: hasGlobalGrimoireScope,
          globalGrimoireWriteEnabled:
            principal.tokenScopes.has("character:grimoire:write") &&
            consentedScopes.has("character:grimoire:write"),
          campaignHeroReadEnabled: hasCampaignShopScope,
          campaignHeroWriteEnabled:
            principal.tokenScopes.has("campaign:shop:write") &&
            consentedScopes.has("campaign:shop:write"),
          campaignGrimoireReadEnabled: hasCampaignGrimoireScope,
          campaignGrimoireWriteEnabled:
            principal.tokenScopes.has("campaign:grimoire:write") &&
            consentedScopes.has("campaign:grimoire:write"),
        },
        notice:
          "Contextos global e gm_hero são sempre separados e nunca inferidos apenas pelo nome. Informe contextType + characterId (+ campaignId para gm_hero) nas próximas chamadas.",
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId ?? null,
      action: "mcp.read.list_my_characters",
      origin: principal.origin,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

// =========================================================================
// 3. get_character_inventory — Inventário, saldo, slots, revisão e efeito atual
// =========================================================================

export async function runGetCharacterInventory(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof getCharacterInventoryInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const payload = await db.transaction(async (tx) => {
      if (input.contextType === "global") {
        const grant = await requireAuthorizedGlobalCharacterGrantTx(
          tx,
          principal,
          input.characterId,
          "character:read",
          "read",
        );
        const charRow = grant.characterRow;
        const build: CharacterBuild = {
          ...charRow.build,
          id: charRow.id,
          ownerId: charRow.ownerId,
        };
        const instances = ensureHydratedInstances(build);
        const activeState = await checkActiveStateForShopTx(tx, {
          contextType: "global",
          characterId: charRow.id,
        });
        const goldCp = build.goldCp ?? 0;
        const stats = summarizeCartStats(build);

        return {
          ok: true,
          context: {
            contextType: "global" as const,
            characterId: charRow.id,
            characterName: charRow.name,
            ownerUserId: charRow.ownerId,
            isOwner: true,
            actorRole: "owner" as const,
            campaignId: null,
            campaignTitle: null,
            isolationNote: activeState.nextEntryNotice,
          },
          character: {
            name: charRow.name,
            raceId: charRow.raceId,
            classId: charRow.classId,
            classSummary: formatClassSummaryPt(build),
            level: charRow.level,
          },
          expectedRevision: build.shopRevision ?? 0,
          revisions: {
            shopRevision: build.shopRevision ?? 0,
          },
          balance: {
            goldCp,
            goldGp: goldCp / 100,
            formatted: formatCp(goldCp),
          },
          equippedSlots: buildEquippedSlotsProjection(build, instances),
          slotlessGear: build.slotlessGear ?? [],
          bagInstances: buildBagInstancesProjection(build, instances, DEFAULT_SHOP_POLICY),
          currentEffects: {
            ...stats,
            wildShapeEquipmentNote:
              "Na Forma Selvagem, todo equipamento equipado/carregado se funde e seus bônus ficam inativos enquanto transformado (errata Alternate Form 3.5).",
          },
          shopPolicy: formatShopPolicySummary(DEFAULT_SHOP_POLICY, "Loja Livre (Ficha Global)"),
          activeState,
          canWrite: grant.scopes.includes("character:shop:write") && activeState.canModifyNow,
          ...(input.includeLedger
            ? { recentLedger: (build.economyLog ?? []).slice(-20) }
            : {}),
        };
      }

      // contextType === "gm_hero"
      const grant = await requireAuthorizedCampaignHeroGrantTx(
        tx,
        principal,
        input.campaignId!,
        input.characterId,
        "campaign:shop:read",
        "read",
      );
      const { campaignRow, heroRow, actorRole, ownerMaxCartCp } = grant;
      const build: CharacterBuild = {
        ...heroRow.build,
        id: heroRow.id,
        ownerId: heroRow.ownerId,
      };
      const instances = ensureHydratedInstances(build);
      const policy = shopPolicyFromCampaignSettings(campaignRow.settings);
      const activeState = await checkActiveStateForShopTx(tx, {
        contextType: "gm_hero",
        campaignId: campaignRow.id,
        heroId: heroRow.id,
      });
      const goldCp = build.goldCp ?? 0;
      const stats = summarizeCartStats(build);

      return {
        ok: true,
        context: {
          contextType: "gm_hero" as const,
          characterId: heroRow.id,
          characterName: heroRow.name,
          ownerUserId: heroRow.ownerId,
          isOwner: heroRow.ownerId === principal.userId,
          actorRole,
          campaignId: campaignRow.id,
          campaignTitle: campaignRow.title,
          isolationNote: activeState.nextEntryNotice,
        },
        character: {
          name: heroRow.name,
          raceId: build.raceId,
          classId: heroRow.classId,
          classSummary: formatClassSummaryPt(build),
          level: heroRow.level,
        },
        expectedRevision: heroRow.revision,
        revisions: {
          heroRevision: heroRow.revision,
          shopRevision: build.shopRevision ?? 0,
        },
        balance: {
          goldCp,
          goldGp: goldCp / 100,
          formatted: formatCp(goldCp),
        },
        equippedSlots: buildEquippedSlotsProjection(build, instances),
        slotlessGear: build.slotlessGear ?? [],
        bagInstances: buildBagInstancesProjection(build, instances, policy),
        currentEffects: {
          ...stats,
          wildShapeEquipmentNote:
            "Na Forma Selvagem, todo equipamento equipado/carregado se funde e seus bônus ficam inativos enquanto transformado (errata Alternate Form 3.5).",
        },
        shopPolicy: formatShopPolicySummary(
          policy,
          campaignRow.settings.shopPolicy?.settlementLabel,
        ),
        ownerMaxCartGp: ownerMaxCartCp !== null ? ownerMaxCartCp / 100 : null,
        activeState,
        canWrite:
          campaignRow.status === "active" &&
          grant.scopes.includes("campaign:shop:write") &&
          activeState.canModifyNow,
        ...(input.includeLedger
          ? { recentLedger: (build.economyLog ?? []).slice(-20) }
          : {}),
      };
    });

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId ?? null,
      action: "mcp.read.get_character_inventory",
      origin: principal.origin,
      resourceId: input.characterId,
      outcome: "ok",
    });

    const ctx = payload.context;
    return {
      text:
        `[${ctx.contextType === "global" ? "GLOBAL" : `GM_HERO · ${ctx.campaignTitle}`}] ${ctx.characterName} (${payload.character.classSummary}) — ` +
        `Saldo: ${payload.balance.formatted} · Revisão esperada: ${payload.expectedRevision} · ` +
        `CA ${payload.currentEffects.ac} · PV ${payload.currentEffects.hp} · ` +
        `Mochila: ${payload.bagInstances.length} item(ns).`,
      structuredContent: payload as Record<string, unknown>,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId ?? null,
      action: "mcp.read.get_character_inventory",
      origin: principal.origin,
      resourceId: input.characterId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

// =========================================================================
// 4. preview_character_shop_cart — Prévia sem escrita + geração de cotação aprovável
// =========================================================================

export async function runPreviewCharacterShopCart(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof previewCharacterShopCartInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const maxBudgetCp =
      input.maxBudgetGp !== undefined ? Math.round(input.maxBudgetGp * 100) : null;

    const previewOutput = await db.transaction(async (tx) => {
      let contextObj: {
        contextType: "global" | "gm_hero";
        characterId: string;
        characterName: string;
        ownerUserId: string;
        isOwner: boolean;
        actorRole: "owner" | "gm";
        campaignId: string | null;
        campaignTitle: string | null;
        isolationNote: string;
      };
      let currentBuild: CharacterBuild;
      let currentRevision: number;
      let currentShopRevision: number;
      let policy: ShopPolicy;
      let settlementLabel: string;
      let hasWriteAccess = false;
      let requiredWriteScope: "character:shop:write" | "campaign:shop:write";
      let ownerMaxCartCp: number | null = null;
      let activeState: Awaited<ReturnType<typeof checkActiveStateForShopTx>>;

      const { consentedScopes } = await verifyUserAndPilotAccessTx(tx, principal);

      if (input.contextType === "global") {
        requiredWriteScope = "character:shop:write";
        const readScope =
          principal.tokenScopes.has("character:read") && consentedScopes.has("character:read")
            ? "character:read"
            : "character:shop:write";
        const grant = await requireAuthorizedGlobalCharacterGrantTx(
          tx,
          principal,
          input.characterId,
          readScope,
          "read",
        );
        const c = grant.characterRow;
        currentBuild = { ...c.build, id: c.id, ownerId: c.ownerId };
        currentShopRevision = currentBuild.shopRevision ?? 0;
        currentRevision = currentShopRevision;
        policy = DEFAULT_SHOP_POLICY;
        settlementLabel = "Loja Livre (Ficha Global)";
        hasWriteAccess = grant.scopes.includes("character:shop:write");
        activeState = await checkActiveStateForShopTx(tx, {
          contextType: "global",
          characterId: c.id,
        });
        contextObj = {
          contextType: "global",
          characterId: c.id,
          characterName: c.name,
          ownerUserId: c.ownerId,
          isOwner: true,
          actorRole: "owner",
          campaignId: null,
          campaignTitle: null,
          isolationNote: activeState.nextEntryNotice,
        };
      } else {
        requiredWriteScope = "campaign:shop:write";
        const readScope =
          principal.tokenScopes.has("campaign:shop:read") &&
          consentedScopes.has("campaign:shop:read")
            ? "campaign:shop:read"
            : "campaign:shop:write";
        const grant = await requireAuthorizedCampaignHeroGrantTx(
          tx,
          principal,
          input.campaignId!,
          input.characterId,
          readScope,
          "read",
        );
        const { campaignRow, heroRow, actorRole } = grant;
        currentBuild = { ...heroRow.build, id: heroRow.id, ownerId: heroRow.ownerId };
        currentRevision = heroRow.revision;
        currentShopRevision = currentBuild.shopRevision ?? 0;
        policy = shopPolicyFromCampaignSettings(campaignRow.settings);
        settlementLabel = campaignRow.settings.shopPolicy?.settlementLabel ?? "Livre";
        ownerMaxCartCp = grant.ownerMaxCartCp;
        hasWriteAccess =
          campaignRow.status === "active" &&
          grant.scopes.includes("campaign:shop:write");
        // Se GM agindo em herói de outro jogador, verifica também se permissão inclui escrita
        if (hasWriteAccess && heroRow.ownerId !== principal.userId) {
          try {
            await requireAuthorizedCampaignHeroGrantTx(
              tx,
              principal,
              input.campaignId!,
              input.characterId,
              "campaign:shop:write",
              "read",
            );
          } catch {
            hasWriteAccess = false;
          }
        }
        activeState = await checkActiveStateForShopTx(tx, {
          contextType: "gm_hero",
          campaignId: campaignRow.id,
          heroId: heroRow.id,
        });
        contextObj = {
          contextType: "gm_hero",
          characterId: heroRow.id,
          characterName: heroRow.name,
          ownerUserId: heroRow.ownerId,
          isOwner: heroRow.ownerId === principal.userId,
          actorRole,
          campaignId: campaignRow.id,
          campaignTitle: campaignRow.title,
          isolationNote: activeState.nextEntryNotice,
        };
      }

      if (input.expectedRevision !== currentRevision) {
        throw new McpDomainValidationError(
          "REVISION_CONFLICT",
          `Revisão desatualizada: ficha está na revisão ${currentRevision}, mas foi informado expectedRevision=${input.expectedRevision}. Consulte get_character_inventory novamente.`,
          { currentRevision, expectedRevision: input.expectedRevision, context: contextObj },
        );
      }

      const sim = simulateCharacterShopCart(currentBuild, input.operations, policy, {
        maxBudgetCp,
        ownerMaxCartCp,
        onSlotConflict: input.onSlotConflict,
      });

      const economicStateHash = computeCharacterEconomicStateHash(currentBuild, {
        heroRevision: contextObj.contextType === "gm_hero" ? currentRevision : null,
      });
      const policySnapshotHash = hashShopPolicy(policy);
      const previewHash = computeCartPreviewHash({
        userId: principal.userId,
        clientId: principal.clientId,
        contextType: contextObj.contextType,
        characterId: contextObj.characterId,
        campaignId: contextObj.campaignId,
        targetOwnerUserId: contextObj.ownerUserId,
        expectedRevision: currentRevision,
        expectedShopRevision: currentShopRevision,
        economicStateHash,
        maxBudgetCp,
        onSlotConflict: input.onSlotConflict,
        policySnapshotHash,
        pricingFingerprint: sim.pricingFingerprint,
        operations: input.operations,
      });

      const now = new Date();
      const expiresAt = new Date(now.getTime() + SHOP_CART_QUOTE_TTL_MS);

      const canIssueQuote = sim.valid && hasWriteAccess && activeState.canModifyNow;
      let quoteId: string | null = null;
      let approvalUrls: { approvalUrl: string; absoluteApprovalUrl: string } | null = null;

      if (canIssueQuote) {
        const [clientRow] = await tx
          .select({ name: oauthClient.name })
          .from(oauthClient)
          .where(eq(oauthClient.clientId, principal.clientId))
          .limit(1);
        const clientName = clientRow?.name?.trim() || principal.clientId;
        quoteId = randomUUID();
        approvalUrls = shopCartApprovalUrls(quoteId);

        const summarySnapshot: Record<string, unknown> = {
          balanceBeforeCp: sim.balanceBeforeCp,
          balanceAfterCp: sim.balanceAfterCp,
          grossSpendCp: sim.grossSpendCp,
          grossRefundCp: sim.grossRefundCp,
          netDeltaCp: sim.netDeltaCp,
          budgetCheck: sim.budgetCheck,
          operations: sim.operations,
          slotChanges: sim.slotChanges,
          slotConflicts: sim.slotConflicts,
          effectsAndLimitations: sim.effectsAndLimitations,
          statBefore: sim.statBefore,
          statAfter: sim.statAfter,
          statDelta: sim.statDelta,
          warnings: sim.warnings,
          economicStateHash,
          pricingFingerprint: sim.pricingFingerprint,
          shopPolicy: formatShopPolicySummary(policy, settlementLabel),
          isolationNote: contextObj.isolationNote,
        };

        await tx.insert(mcpShopCartQuote).values({
          id: quoteId,
          userId: principal.userId,
          clientId: principal.clientId,
          clientName,
          contextType: contextObj.contextType,
          characterId: contextObj.characterId,
          characterName: contextObj.characterName,
          campaignId: contextObj.campaignId,
          targetOwnerUserId: contextObj.ownerUserId,
          actorRole: contextObj.actorRole,
          expectedRevision: currentRevision,
          expectedShopRevision: currentShopRevision,
          previewHash,
          policySnapshotHash,
          maxBudgetCp,
          onSlotConflict: input.onSlotConflict,
          operationsJson: input.operations as unknown as Array<Record<string, unknown>>,
          summaryJson: summarySnapshot,
          status: "pending_approval",
          expiresAt,
          createdAt: now,
          updatedAt: now,
        });
      }

      return {
        ok: sim.valid,
        valid: sim.valid,
        context: contextObj,
        expectedRevision: currentRevision,
        previewHash,
        quoteId,
        expiresAt: canIssueQuote ? expiresAt.toISOString() : null,
        approvalStatus: canIssueQuote
          ? "pending_approval"
          : !sim.valid
            ? "invalid_cart"
            : !activeState.canModifyNow
              ? "blocked_active_state"
              : "read_only_preview",
        ...(approvalUrls ?? {}),
        canExecuteAfterApproval: canIssueQuote,
        ...(!hasWriteAccess ? { requiredWriteScope } : {}),
        activeState,
        shopPolicy: formatShopPolicySummary(policy, settlementLabel),
        balanceBeforeCp: sim.balanceBeforeCp,
        balanceBeforeGp: sim.balanceBeforeCp / 100,
        balanceBeforeFormatted: formatCp(sim.balanceBeforeCp),
        balanceAfterCp: sim.balanceAfterCp,
        balanceAfterGp: sim.balanceAfterCp / 100,
        balanceAfterFormatted: formatCp(sim.balanceAfterCp),
        grossSpendCp: sim.grossSpendCp,
        grossSpendGp: sim.grossSpendCp / 100,
        grossRefundCp: sim.grossRefundCp,
        grossRefundGp: sim.grossRefundCp / 100,
        netDeltaCp: sim.netDeltaCp,
        netDeltaGp: sim.netDeltaCp / 100,
        budgetCheck: {
          maxBudgetCp: sim.budgetCheck.maxBudgetCp,
          maxBudgetGp:
            sim.budgetCheck.maxBudgetCp !== null ? sim.budgetCheck.maxBudgetCp / 100 : null,
          ownerMaxCartCp: sim.budgetCheck.ownerMaxCartCp,
          ownerMaxCartGp:
            sim.budgetCheck.ownerMaxCartCp !== null
              ? sim.budgetCheck.ownerMaxCartCp / 100
              : null,
          withinBudget: sim.budgetCheck.withinBudget,
        },
        operations: sim.operations,
        slotChanges: sim.slotChanges,
        slotConflicts: sim.slotConflicts,
        effectsAndLimitations: sim.effectsAndLimitations,
        statBefore: sim.statBefore,
        statAfter: sim.statAfter,
        statDelta: sim.statDelta,
        warnings: sim.warnings,
        errors: sim.errors,
        nextStepInstruction: canIssueQuote
          ? `Apresente o resumo acima ao usuário e envie o link de aprovação (1 clique para a cesta inteira): ${approvalUrls!.absoluteApprovalUrl}. Após o usuário aprovar no DVinte, chame execute_character_shop_cart com quoteId, previewHash, expectedRevision e idempotencyKey (ou o usuário pode clicar em "Aprovar e executar agora" direto no DVinte).`
          : !sim.valid
            ? `Corrija os erros da cesta antes de pedir aprovação: ${sim.errors.map((e) => e.message).join(" | ")}`
            : !activeState.canModifyNow
              ? activeState.blockedReason ?? "Aguarde checkpoint seguro."
              : `Esta conexão possui apenas leitura. Para executar compras/equipamento, reautorize com o escopo "${requiredWriteScope}".`,
      };
    });

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId ?? null,
      action: "mcp.read.preview_character_shop_cart",
      origin: principal.origin,
      resourceId: input.characterId,
      outcome: previewOutput.valid ? "ok" : "error",
      errorCode: previewOutput.valid ? null : (previewOutput.errors[0]?.code ?? "INVALID_CART"),
    });

    const ctx = previewOutput.context;
    const summaryText = previewOutput.valid
      ? `Prévia válida para [${ctx.contextType === "global" ? "GLOBAL" : `GM_HERO · ${ctx.campaignTitle}`}] ${ctx.characterName} (rev ${previewOutput.expectedRevision}):\n` +
        `Saldo: ${previewOutput.balanceBeforeFormatted} → ${previewOutput.balanceAfterFormatted} ` +
        `(gasto ${formatCp(previewOutput.grossSpendCp)}, revenda ${formatCp(previewOutput.grossRefundCp)}).\n` +
        `CA: ${previewOutput.statBefore.ac} → ${previewOutput.statAfter.ac} | PV: ${previewOutput.statBefore.hp} → ${previewOutput.statAfter.hp}.\n` +
        (previewOutput.canExecuteAfterApproval
          ? `Aprovação em 1 clique no DVinte: ${previewOutput.absoluteApprovalUrl}\nquoteId: ${previewOutput.quoteId}\npreviewHash: ${previewOutput.previewHash}`
          : previewOutput.nextStepInstruction)
      : `Prévia rejeitada (${previewOutput.errors.length} erro(s)) para ${ctx.characterName}:\n` +
        previewOutput.errors.map((e) => `- [${e.code}] ${e.message}`).join("\n");

    return {
      isError: !previewOutput.valid,
      text: summaryText,
      structuredContent: previewOutput as Record<string, unknown>,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId ?? null,
      action: "mcp.read.preview_character_shop_cart",
      origin: principal.origin,
      resourceId: input.characterId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

// =========================================================================
// 5. execute_character_shop_cart — Execução atômica idempotente pós-aprovação
// =========================================================================

export async function runExecuteCharacterShopCart(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof executeCharacterShopCartInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const result = await executeMcpApprovedShopCart({
      principal,
      quoteId: input.quoteId,
      previewHash: input.previewHash,
      idempotencyKey: input.idempotencyKey,
      contextType: input.contextType,
      characterId: input.characterId,
      campaignId: input.campaignId,
      expectedRevision: input.expectedRevision,
    });

    const p = result.payload;
    const ctx = p.context as {
      contextType: string;
      characterName: string;
      campaignTitle: string | null;
    };
    const beforeCp = Number(p.balanceBeforeCp ?? 0);
    const afterCp = Number(p.balanceAfterCp ?? 0);
    const newRev = Number(p.newRevision ?? 0);

    return {
      text:
        `Cesta ${result.replay ? "(replay idempotente) " : ""}executada com sucesso para ` +
        `[${ctx.contextType === "global" ? "GLOBAL" : `GM_HERO · ${ctx.campaignTitle}`}] ${ctx.characterName}!\n` +
        `Saldo: ${formatCp(beforeCp)} → ${formatCp(afterCp)} · Nova revisão: ${newRev}.`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId ?? null,
      action: "mcp.write.execute_character_shop_cart",
      origin: principal.origin,
      resourceId: input.characterId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}
