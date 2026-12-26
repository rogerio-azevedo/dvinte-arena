import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { hydrateLegacyInventory } from "@/lib/data/compendium/adapters";
import { COMPENDIUM_RULES_VERSION } from "@/lib/data/compendium/legal";
import { findCompendiumEntry } from "@/lib/data/compendium/query";
import {
  SpecialMaterialIdSchema,
  type ArmorEntry,
  type EconomyLedgerEntry,
  type InventoryItemInstance,
  type SupportLevel,
} from "@/lib/data/compendium/schema";
import { db } from "@/lib/db/client";
import {
  arena,
  arenaParticipant,
  campaign,
  campaignEvent,
  campaignMember,
  campaignSession,
  character,
  gmArtifactInstance,
  gmCampaign,
  gmEncounterRun,
  gmHero,
  gmHeroShopPermission,
  gmMember,
  gmSession,
  mcpCampaignHeroGrant,
  mcpCharacterGrant,
  mcpShopCartQuote,
  mcpShopIdempotency,
  oauthClient,
  oauthConsent,
  type McpCharacterContextType,
} from "@/lib/db/schema";
import { alignmentRestrictionForBuild } from "@/lib/game/alignment";
import { summarizeBuild } from "@/lib/game/build-character";
import { resolveLoadout } from "@/lib/data/srd";
import {
  isCampaignArtifactInstance,
  resolveArtifactEquipStateFromBuild,
} from "@/lib/game/gm-campaign/artifacts";
import {
  equipItemByInstance,
  itemSlotLabel,
  unequipItemByInstance,
} from "@/lib/game/inventory";
import { totalCharacterLevel } from "@/lib/game/multiclass";
import { formatCp } from "@/lib/game/shop";
import type { CharacterBuild, EquipSlot, GearKey } from "@/lib/rules/types";
import {
  applyEconomyCommand,
  DEFAULT_SHOP_POLICY,
  shopPolicyFromCampaignSettings,
  type EconomyCommand,
  type ShopPolicy,
} from "@/lib/server/economy";
import {
  computeCharacterEconomicStateHash,
  lockGlobalCharacterTx,
  lockGmCampaignEconomyTx,
  lockMcpPrincipalClientTx,
} from "@/lib/server/economy-locks";
import { GmCampaignError } from "@/lib/server/gm-campaign/errors";
import { isGmArtifactsEnabled } from "@/lib/server/gm-campaign/flag";
import { resolveVerifiedExceptionsForCampaignHero } from "@/lib/server/gm-campaign/prestige-alignment-exception";
import {
  getCanonicalAppOrigin,
  getMcpResourceUrl,
  isMcpAllowedForUser,
  isMcpEnabled,
  MCP_IDEMPOTENCY_TTL_MS,
} from "./gm-copilot/config";
import {
  requireAuthorizedCampaignHeroGrantTx,
  requireAuthorizedGlobalCharacterGrantTx,
} from "./gm-copilot/economy-grants";
import {
  McpAuthzError,
  writeCopilotAuditLogTx,
  type CopilotDbTx,
  type VerifiedMcpPrincipal,
} from "./gm-copilot/grants";
import {
  getCanonicalEntryWildShapeNote,
  getCanonicalShopCatalog,
  SHOP_SUPPORT_DESCRIPTIONS,
} from "./gm-copilot/shop-catalog";
import {
  canonicalStringify,
  hashPayload,
  idempotencyKeySchema,
  McpDomainValidationError,
} from "./gm-copilot/tools";

export const SHOP_CART_QUOTE_TTL_MS = 15 * 60 * 1000; // 15 minutos

export const EQUIP_SLOT_VALUES = [
  "weapon",
  "weapon2",
  "armor",
  "shield",
  "head",
  "eyes",
  "neck",
  "shoulders",
  "body",
  "torso",
  "arms",
  "hands",
  "ring1",
  "ring2",
  "waist",
  "feet",
] as const;

export const EquipSlotSchema = z.enum(EQUIP_SLOT_VALUES);

const buyCartOpSchema = z
  .object({
    action: z.literal("buy"),
    itemId: z.string().trim().min(1).max(160),
    quantity: z.number().int().min(1).max(50).default(1),
    equipAfterBuy: z.boolean().default(false),
    equipSlot: EquipSlotSchema.optional(),
  })
  .strict();

const composeBuyCartOpSchema = z
  .object({
    action: z.literal("compose-buy"),
    baseId: z.string().trim().min(1).max(120),
    masterwork: z.boolean().default(false),
    materialId: SpecialMaterialIdSchema.optional(),
    enhancement: z.number().int().min(0).max(5).default(0),
    specialAbilityIds: z.array(z.string().trim().min(1).max(120)).max(8).default([]),
    equipAfterBuy: z.boolean().default(false),
    equipSlot: EquipSlotSchema.optional(),
  })
  .strict();

const scrollBuyCartOpSchema = z
  .object({
    action: z.literal("scroll-buy"),
    spellId: z.string().trim().min(1).max(120),
    tradition: z.enum(["arcane", "divine"]),
    spellLevel: z.number().int().min(0).max(9).optional(),
    casterLevel: z.number().int().min(1).max(20).optional(),
  })
  .strict();

const sellCartOpSchema = z
  .object({
    action: z.literal("sell"),
    instanceId: z.string().trim().min(1).max(160).optional(),
    itemId: z.string().trim().min(1).max(160).optional(),
  })
  .strict()
  .refine((v) => Boolean(v.instanceId || v.itemId), {
    message: "Informe instanceId ou itemId para vender.",
  });

const equipCartOpSchema = z
  .object({
    action: z.literal("equip"),
    instanceId: z.string().trim().min(1).max(160).optional(),
    itemId: z.string().trim().min(1).max(160).optional(),
    fromOperationIndex: z.number().int().min(0).max(24).optional(),
    slot: EquipSlotSchema.optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.instanceId !== undefined ||
      v.itemId !== undefined ||
      v.fromOperationIndex !== undefined,
    {
      message: "Informe instanceId, itemId ou fromOperationIndex para equipar.",
    },
  );

const unequipCartOpSchema = z
  .object({
    action: z.literal("unequip"),
    slot: EquipSlotSchema.optional(),
    instanceId: z.string().trim().min(1).max(160).optional(),
    itemId: z.string().trim().min(1).max(160).optional(),
  })
  .strict()
  .refine(
    (v) => v.slot !== undefined || v.instanceId !== undefined || v.itemId !== undefined,
    {
      message: "Informe slot, instanceId ou itemId para desequipar.",
    },
  );

export const ShopCartOperationSchema = z.discriminatedUnion("action", [
  buyCartOpSchema,
  composeBuyCartOpSchema,
  scrollBuyCartOpSchema,
  sellCartOpSchema,
  equipCartOpSchema,
  unequipCartOpSchema,
]);

export type ShopCartOperation = z.infer<typeof ShopCartOperationSchema>;

export const ShopCartOperationsListSchema = z
  .array(ShopCartOperationSchema)
  .min(1, "Informe ao menos 1 operação na cesta.")
  .max(25, "Limite máximo de 25 operações por cesta.");

export interface CartOperationOutcome {
  index: number;
  action: ShopCartOperation["action"];
  ok: boolean;
  labelPt: string;
  itemId?: string;
  instanceIds?: string[];
  quantity?: number;
  deltaCp: number;
  slot?: string | null;
  support?: SupportLevel;
  limitationsPt?: string | null;
  displacedItem?: {
    itemId: string;
    instanceId: string | null;
    slot: string;
    movedToBag: true;
  } | null;
  error?: string;
  errorCode?: string;
}

export interface CartSlotConflict {
  operationIndex: number;
  slot: string;
  slotLabelPt: string;
  previousItemId: string;
  previousInstanceId: string | null;
  nextItemId: string;
  resolution: "moved_to_bag" | "blocked";
}

export interface CartStatSnapshot {
  hp: number;
  ac: number;
  touchAc: number;
  flatFootedAc: number;
  bab: number;
  attack: number;
  saves: { fort: number; ref: number; will: number };
  scores: { str: number; dex: number; con: number; int: number; wis: number; cha: number };
  turnUndeadPerDay: number | null;
  arcaneSpellFailure: number;
  effectiveMaxDex: number | null;
  speed: number;
}

export interface CartSimulationResult {
  valid: boolean;
  errors: Array<{ operationIndex: number | null; code: string; message: string }>;
  warnings: string[];
  balanceBeforeCp: number;
  balanceAfterCp: number;
  grossSpendCp: number;
  grossRefundCp: number;
  netDeltaCp: number;
  budgetCheck: {
    maxBudgetCp: number | null;
    ownerMaxCartCp: number | null;
    withinBudget: boolean;
  };
  operations: CartOperationOutcome[];
  slotChanges: Array<{
    slot: string;
    slotLabelPt: string;
    beforeItemId: string | null;
    afterItemId: string | null;
  }>;
  slotConflicts: CartSlotConflict[];
  effectsAndLimitations: Array<{
    itemId: string;
    namePt: string;
    support: SupportLevel;
    supportDescription: string;
    limitationsPt: string | null;
    wildShapeNotePt: string;
  }>;
  statBefore: CartStatSnapshot;
  statAfter: CartStatSnapshot;
  statDelta: {
    hp: number;
    ac: number;
    touchAc: number;
    flatFootedAc: number;
    attack: number;
    fort: number;
    ref: number;
    will: number;
    scores: { str: number; dex: number; con: number; int: number; wis: number; cha: number };
    turnUndeadPerDay: number;
  };
  ledgerEntries: EconomyLedgerEntry[];
  finalBuild: CharacterBuild;
  /** Assinatura determinística de preços canônicos efetivos por operação para detecção de drift. */
  pricingFingerprint: string;
}

export function hashShopPolicy(policy: ShopPolicy): string {
  return hashPayload({
    shopEnabled: policy.shopEnabled !== false,
    resaleRatio: policy.resaleRatio,
    allowMagicItems: policy.allowMagicItems !== false,
    allowScrolls: policy.allowScrolls !== false,
    allowCustomForge: policy.allowCustomForge !== false,
    maxItemPriceCp: policy.maxItemPriceCp ?? null,
    blockedItemIds: policy.blockedItemIds ? [...policy.blockedItemIds].sort() : [],
  });
}

export function summarizeCartStats(build: CharacterBuild): CartStatSnapshot {
  const s = summarizeBuild(build);
  const loadout = resolveLoadout(build);
  return {
    hp: s.hp,
    ac: s.ac,
    touchAc: s.touchAc,
    flatFootedAc: s.flatFootedAc,
    bab: s.bab,
    attack: s.attack,
    saves: { fort: s.saves.fort, ref: s.saves.ref, will: s.saves.will },
    scores: { ...s.scores },
    turnUndeadPerDay: s.turnUndeadPerDay ?? null,
    arcaneSpellFailure: loadout.arcaneSpellFailure,
    effectiveMaxDex: loadout.effectiveMaxDex,
    speed: s.speed,
  };
}

function slotValue(build: CharacterBuild, slot: EquipSlot): string | null {
  if (slot === "weapon") return build.weaponId || null;
  if (slot === "weapon2") return build.secondaryWeaponId || null;
  if (slot === "armor") return build.armorId ?? null;
  if (slot === "shield") return build.shieldId ?? null;
  return build.gear?.[slot as GearKey] ?? null;
}

function isDruidBuild(build: CharacterBuild): boolean {
  if (build.classId === "druid") return true;
  return Boolean(build.classes?.some((c) => c.classId === "druid" && c.level > 0));
}

function checkDruidMetalArmorRestriction(
  build: CharacterBuild,
  itemId: string,
  instance?: InventoryItemInstance,
): string | null {
  if (!isDruidBuild(build)) return null;
  const materialId = instance?.composition?.materialId;
  if (materialId === "dragonhide" || materialId === "darkwood") return null;
  const baseId = instance?.composition?.baseId ?? instance?.resolved?.baseId ?? itemId;
  const armorEntry = findCompendiumEntry(baseId, "armor") as ArmorEntry | null;
  if (armorEntry && armorEntry.materialBase === "metal") {
    return `Druidas não podem vestir armadura metálica (${armorEntry.namePt}). Use armadura não metálica ou forjada em couro de dragão (dragonhide).`;
  }
  return null;
}

function lookupCatalogMeta(itemId: string): {
  namePt: string;
  support: SupportLevel;
  limitationsPt: string | null;
} {
  const canonical = getCanonicalShopCatalog().find((c) => c.id === itemId);
  if (canonical) {
    return {
      namePt: canonical.namePt,
      support: canonical.support,
      limitationsPt: canonical.limitationsPt,
    };
  }
  const comp = findCompendiumEntry(itemId);
  if (comp) {
    return {
      namePt: comp.namePt,
      support: comp.support,
      limitationsPt: comp.limitationsPt ?? null,
    };
  }
  return {
    namePt: itemId,
    support: "automated",
    limitationsPt: null,
  };
}

/**
 * Simula deterministicamente uma cesta completa de operações (buy, compose-buy, scroll-buy,
 * sell, equip, unequip) reutilizando integralmente `applyEconomyCommand` e `equipItemByInstance` /
 * `unequipItemByInstance`. Nunca altera o objeto `initialBuild` nem persiste no banco.
 */
export function simulateCharacterShopCart(
  initialBuild: CharacterBuild,
  operations: readonly ShopCartOperation[],
  policy: ShopPolicy = DEFAULT_SHOP_POLICY,
  options?: {
    maxBudgetCp?: number | null;
    ownerMaxCartCp?: number | null;
    onSlotConflict?: "displace_to_bag" | "fail";
    cartIdempotencyKey?: string;
    /** Hook opcional apenas para testes unitários de simulação de mudança de preço. */
    unitPriceOverrideCp?: (itemId: string, canonicalCp: number) => number;
  },
): CartSimulationResult {
  const onSlotConflict = options?.onSlotConflict ?? "displace_to_bag";
  const balanceBeforeCp = initialBuild.goldCp ?? 0;
  const statBefore = summarizeCartStats(initialBuild);

  // Clona ficha e garante instâncias hidratadas antes da simulação (sem mutar entrada)
  let working: CharacterBuild = structuredClone(initialBuild);
  if (!working.inventoryInstances) {
    working = {
      ...working,
      inventoryInstances: hydrateLegacyInventory(
        working,
        working.rulesVersion ?? COMPENDIUM_RULES_VERSION,
      ),
    };
  }

  const errors: Array<{ operationIndex: number | null; code: string; message: string }> = [];
  const warnings: string[] = [];
  const outcomes: CartOperationOutcome[] = [];
  const slotConflicts: CartSlotConflict[] = [];
  const ledgerEntries: EconomyLedgerEntry[] = [];
  const createdInstancesByOp = new Map<number, string[]>();
  const touchedItems = new Map<
    string,
    { itemId: string; namePt: string; support: SupportLevel; limitationsPt: string | null }
  >();
  const pricingLines: Array<{ idx: number; action: string; itemId?: string; deltaCp: number }> =
    [];

  let grossSpendCp = 0;
  let grossRefundCp = 0;

  const recordTouched = (itemId: string, resolvedNamePt?: string, resolvedSupport?: SupportLevel) => {
    const meta = lookupCatalogMeta(itemId);
    touchedItems.set(itemId, {
      itemId,
      namePt: resolvedNamePt ?? meta.namePt,
      support: resolvedSupport ?? meta.support,
      limitationsPt: meta.limitationsPt,
    });
  };

  for (let i = 0; i < operations.length; i += 1) {
    const op = operations[i]!;
    const subKey = options?.cartIdempotencyKey
      ? `${options.cartIdempotencyKey}:op${i}`
      : undefined;

    if (op.action === "buy" || op.action === "compose-buy" || op.action === "scroll-buy") {
      if (op.action === "buy" && op.equipAfterBuy && op.quantity > 1) {
        errors.push({
          operationIndex: i,
          code: "INVALID_EQUIP_AFTER_BUY",
          message:
            "equipAfterBuy=true em compra exige quantity=1; para comprar várias unidades e equipar uma, use uma operação 'equip' separada.",
        });
        outcomes.push({
          index: i,
          action: op.action,
          ok: false,
          labelPt: op.itemId,
          deltaCp: 0,
          errorCode: "INVALID_EQUIP_AFTER_BUY",
          error: "equipAfterBuy exige quantity=1.",
        });
        continue;
      }

      const prevCount = working.inventoryInstances?.length ?? 0;
      const econCmd: EconomyCommand =
        op.action === "buy"
          ? {
              action: "buy",
              itemId: op.itemId,
              quantity: op.quantity,
              ...(subKey ? { idempotencyKey: subKey } : {}),
            }
          : op.action === "compose-buy"
            ? {
                action: "compose-buy",
                baseId: op.baseId,
                masterwork: op.masterwork,
                materialId: op.materialId,
                enhancement: op.enhancement,
                specialAbilityIds: op.specialAbilityIds,
                ...(subKey ? { idempotencyKey: subKey } : {}),
              }
            : {
                action: "scroll-buy",
                spellId: op.spellId,
                tradition: op.tradition,
                spellLevel: op.spellLevel,
                casterLevel: op.casterLevel,
                ...(subKey ? { idempotencyKey: subKey } : {}),
              };

      const res = applyEconomyCommand(working, econCmd, policy);
      if (!res.ok) {
        const errCode =
          res.status === 403
            ? "SHOP_POLICY_BLOCKED"
            : /Ouro insuficiente/i.test(res.error)
              ? "INSUFFICIENT_GOLD"
              : "ECONOMY_VALIDATION_FAILED";
        errors.push({ operationIndex: i, code: errCode, message: res.error });
        outcomes.push({
          index: i,
          action: op.action,
          ok: false,
          labelPt:
            op.action === "buy"
              ? op.itemId
              : op.action === "compose-buy"
                ? op.baseId
                : op.spellId,
          deltaCp: 0,
          errorCode: errCode,
          error: res.error,
        });
        continue;
      }

      let nextWorking = res.build;
      const entry = res.ledgerEntry!;
      let deltaCp = entry.deltaCp;

      if (options?.unitPriceOverrideCp && op.action === "buy") {
        const canonicalUnit = Math.round(Math.abs(deltaCp) / op.quantity);
        const overriddenUnit = options.unitPriceOverrideCp(entry.itemId, canonicalUnit);
        if (overriddenUnit !== canonicalUnit) {
          const overriddenTotal = overriddenUnit * op.quantity;
          const goldBeforeOp = working.goldCp ?? 0;
          if (overriddenTotal > goldBeforeOp) {
            errors.push({
              operationIndex: i,
              code: "INSUFFICIENT_GOLD",
              message: "Ouro insuficiente após atualização de preço.",
            });
            continue;
          }
          deltaCp = -overriddenTotal;
          nextWorking = { ...nextWorking, goldCp: goldBeforeOp - overriddenTotal };
        }
      }

      const newInstances = (nextWorking.inventoryInstances ?? []).slice(prevCount);
      const newInstanceIds = newInstances.map((inst) => inst.instanceId);
      createdInstancesByOp.set(i, newInstanceIds);

      const firstInst = newInstances[0];
      const meta = lookupCatalogMeta(entry.itemId);
      const effectiveSupport: SupportLevel =
        op.action === "compose-buy" && op.specialAbilityIds.includes("ability-prot-wild")
          ? "reference"
          : (firstInst?.resolved?.support ?? meta.support);

      if (effectiveSupport === "reference" || effectiveSupport === "manual") {
        warnings.push(
          `${entry.labelPt} possui suporte "${effectiveSupport}" no DVinte: pode ser comprado/registrado na ficha, mas seu efeito especial não é automatizado no motor.`,
        );
      } else if (effectiveSupport === "partial") {
        warnings.push(
          `${entry.labelPt} possui suporte parcial ("partial"): ${meta.limitationsPt ?? SHOP_SUPPORT_DESCRIPTIONS.partial}`,
        );
      }
      if (op.action === "compose-buy" && op.specialAbilityIds.includes("ability-prot-wild")) {
        warnings.push(
          "A propriedade Wild (+3) é 'reference' no motor atual: durante Forma Selvagem, a preservação de CA da armadura/escudo exige arbitragem do Mestre.",
        );
      }

      working = nextWorking;
      grossSpendCp += Math.abs(deltaCp);
      ledgerEntries.push(entry);
      recordTouched(entry.itemId, firstInst?.resolved?.namePt ?? entry.labelPt, effectiveSupport);
      pricingLines.push({ idx: i, action: op.action, itemId: entry.itemId, deltaCp });

      let equippedSlot: string | null = null;
      let displacedOut: CartOperationOutcome["displacedItem"] = null;

      if ((op.action === "buy" || op.action === "compose-buy") && op.equipAfterBuy) {
        const instToEquip = firstInst;
        if (!instToEquip) {
          errors.push({
            operationIndex: i,
            code: "EQUIP_INSTANCE_MISSING",
            message: "Não foi possível localizar a instância recém-comprada para equipar.",
          });
        } else {
          const druidErr = checkDruidMetalArmorRestriction(
            working,
            instToEquip.itemId,
            instToEquip,
          );
          if (druidErr) {
            errors.push({
              operationIndex: i,
              code: "DRUID_METAL_ARMOR_FORBIDDEN",
              message: druidErr,
            });
          } else {
            const eqRes = equipItemByInstance(working, {
              instanceId: instToEquip.instanceId,
              slot: op.equipSlot,
            });
            if (!eqRes.ok) {
              errors.push({
                operationIndex: i,
                code: "EQUIP_FAILED",
                message: `Compra de "${entry.labelPt}" válida, mas equipar falhou: ${eqRes.error}`,
              });
            } else if (eqRes.displacedItemId && onSlotConflict === "fail") {
              slotConflicts.push({
                operationIndex: i,
                slot: eqRes.slot,
                slotLabelPt: itemSlotLabel(eqRes.slot as EquipSlot),
                previousItemId: eqRes.displacedItemId,
                previousInstanceId: eqRes.displacedInstanceId ?? null,
                nextItemId: eqRes.equippedItemId,
                resolution: "blocked",
              });
              errors.push({
                operationIndex: i,
                code: "SLOT_CONFLICT",
                message: `Conflito de espaço (${itemSlotLabel(eqRes.slot as EquipSlot)}): já ocupado por "${eqRes.displacedItemId}". Desequipe antes ou use onSlotConflict='displace_to_bag'.`,
              });
            } else {
              working = eqRes.build;
              equippedSlot = eqRes.slot;
              if (eqRes.displacedItemId) {
                displacedOut = {
                  itemId: eqRes.displacedItemId,
                  instanceId: eqRes.displacedInstanceId ?? null,
                  slot: eqRes.slot,
                  movedToBag: true,
                };
                slotConflicts.push({
                  operationIndex: i,
                  slot: eqRes.slot,
                  slotLabelPt: itemSlotLabel(eqRes.slot as EquipSlot),
                  previousItemId: eqRes.displacedItemId,
                  previousInstanceId: eqRes.displacedInstanceId ?? null,
                  nextItemId: eqRes.equippedItemId,
                  resolution: "moved_to_bag",
                });
                warnings.push(
                  `Espaço ${itemSlotLabel(eqRes.slot as EquipSlot)} já estava ocupado por "${eqRes.displacedItemId}", que foi devolvido à mochila (não destruído).`,
                );
              }
              if (eqRes.displacedShieldItemId) {
                warnings.push(
                  `Escudo "${eqRes.displacedShieldItemId}" foi devolvido à mochila ao equipar arma de duas mãos.`,
                );
              }
            }
          }
        }
      }

      outcomes.push({
        index: i,
        action: op.action,
        ok: !errors.some((e) => e.operationIndex === i),
        labelPt: entry.labelPt,
        itemId: entry.itemId,
        instanceIds: newInstanceIds,
        quantity: entry.quantity,
        deltaCp,
        slot: equippedSlot,
        support: effectiveSupport,
        limitationsPt: meta.limitationsPt,
        displacedItem: displacedOut,
      });
      continue;
    }

    if (op.action === "sell") {
      const res = applyEconomyCommand(
        working,
        {
          action: "sell",
          instanceId: op.instanceId,
          itemId: op.itemId,
          ...(subKey ? { idempotencyKey: subKey } : {}),
        },
        policy,
      );
      if (!res.ok) {
        const errCode = /Desequipe/i.test(res.error)
          ? "ITEM_EQUIPPED_MUST_UNEQUIP"
          : res.status === 403
            ? "SHOP_POLICY_BLOCKED"
            : "SELL_FAILED";
        errors.push({ operationIndex: i, code: errCode, message: res.error });
        outcomes.push({
          index: i,
          action: "sell",
          ok: false,
          labelPt: op.instanceId ?? op.itemId ?? "venda",
          deltaCp: 0,
          errorCode: errCode,
          error: res.error,
        });
        continue;
      }

      const entry = res.ledgerEntry!;
      working = res.build;
      grossRefundCp += entry.deltaCp;
      ledgerEntries.push(entry);
      recordTouched(entry.itemId, entry.labelPt);
      pricingLines.push({ idx: i, action: "sell", itemId: entry.itemId, deltaCp: entry.deltaCp });

      outcomes.push({
        index: i,
        action: "sell",
        ok: true,
        labelPt: `Venda: ${entry.labelPt}`,
        itemId: entry.itemId,
        ...(entry.instanceId ? { instanceIds: [entry.instanceId] } : {}),
        quantity: 1,
        deltaCp: entry.deltaCp,
      });
      continue;
    }

    if (op.action === "equip") {
      let resolvedInstanceId = op.instanceId;
      if (op.fromOperationIndex !== undefined) {
        const created = createdInstancesByOp.get(op.fromOperationIndex);
        if (!created || created.length === 0) {
          const msg = `Operação #${op.fromOperationIndex} não produziu uma instância equipável.`;
          errors.push({ operationIndex: i, code: "EQUIP_REF_INVALID", message: msg });
          outcomes.push({
            index: i,
            action: "equip",
            ok: false,
            labelPt: op.itemId ?? `op#${op.fromOperationIndex}`,
            deltaCp: 0,
            errorCode: "EQUIP_REF_INVALID",
            error: msg,
          });
          continue;
        }
        resolvedInstanceId = created[0]!;
      }

      const targetInst = resolvedInstanceId
        ? working.inventoryInstances?.find((inst) => inst.instanceId === resolvedInstanceId)
        : op.itemId
          ? working.inventoryInstances?.find(
              (inst) => !inst.boundSlot && inst.itemId === op.itemId,
            )
          : undefined;

      const druidErr = checkDruidMetalArmorRestriction(
        working,
        targetInst?.itemId ?? op.itemId ?? "",
        targetInst,
      );
      if (druidErr) {
        errors.push({
          operationIndex: i,
          code: "DRUID_METAL_ARMOR_FORBIDDEN",
          message: druidErr,
        });
        outcomes.push({
          index: i,
          action: "equip",
          ok: false,
          labelPt: targetInst?.resolved?.namePt ?? op.itemId ?? resolvedInstanceId ?? "equipar",
          deltaCp: 0,
          errorCode: "DRUID_METAL_ARMOR_FORBIDDEN",
          error: druidErr,
        });
        continue;
      }

      const eqRes = equipItemByInstance(working, {
        instanceId: resolvedInstanceId,
        itemId: resolvedInstanceId ? undefined : op.itemId,
        slot: op.slot,
      });

      if (!eqRes.ok) {
        errors.push({ operationIndex: i, code: "EQUIP_FAILED", message: eqRes.error });
        outcomes.push({
          index: i,
          action: "equip",
          ok: false,
          labelPt: targetInst?.resolved?.namePt ?? op.itemId ?? resolvedInstanceId ?? "equipar",
          deltaCp: 0,
          errorCode: "EQUIP_FAILED",
          error: eqRes.error,
        });
        continue;
      }

      if (eqRes.displacedItemId && onSlotConflict === "fail") {
        slotConflicts.push({
          operationIndex: i,
          slot: eqRes.slot,
          slotLabelPt: itemSlotLabel(eqRes.slot as EquipSlot),
          previousItemId: eqRes.displacedItemId,
          previousInstanceId: eqRes.displacedInstanceId ?? null,
          nextItemId: eqRes.equippedItemId,
          resolution: "blocked",
        });
        const msg = `Conflito no espaço ${itemSlotLabel(eqRes.slot as EquipSlot)}: já ocupado por "${eqRes.displacedItemId}". Desequipe primeiro ou permita substituição para a mochila.`;
        errors.push({ operationIndex: i, code: "SLOT_CONFLICT", message: msg });
        outcomes.push({
          index: i,
          action: "equip",
          ok: false,
          labelPt: targetInst?.resolved?.namePt ?? eqRes.equippedItemId,
          itemId: eqRes.equippedItemId,
          deltaCp: 0,
          slot: eqRes.slot,
          errorCode: "SLOT_CONFLICT",
          error: msg,
        });
        continue;
      }

      working = eqRes.build;
      const meta = lookupCatalogMeta(eqRes.equippedItemId);
      const label = targetInst?.resolved?.namePt ?? meta.namePt;
      recordTouched(eqRes.equippedItemId, label, targetInst?.resolved?.support ?? meta.support);
      pricingLines.push({ idx: i, action: "equip", itemId: eqRes.equippedItemId, deltaCp: 0 });

      let displacedOut: CartOperationOutcome["displacedItem"] = null;
      if (eqRes.displacedItemId) {
        displacedOut = {
          itemId: eqRes.displacedItemId,
          instanceId: eqRes.displacedInstanceId ?? null,
          slot: eqRes.slot,
          movedToBag: true,
        };
        slotConflicts.push({
          operationIndex: i,
          slot: eqRes.slot,
          slotLabelPt: itemSlotLabel(eqRes.slot as EquipSlot),
          previousItemId: eqRes.displacedItemId,
          previousInstanceId: eqRes.displacedInstanceId ?? null,
          nextItemId: eqRes.equippedItemId,
          resolution: "moved_to_bag",
        });
        warnings.push(
          `Espaço ${itemSlotLabel(eqRes.slot as EquipSlot)} já estava ocupado por "${eqRes.displacedItemId}", devolvido à mochila (não destruído).`,
        );
      }
      if (eqRes.displacedShieldItemId) {
        warnings.push(
          `Escudo "${eqRes.displacedShieldItemId}" foi devolvido à mochila ao equipar arma de duas mãos.`,
        );
      }

      outcomes.push({
        index: i,
        action: "equip",
        ok: true,
        labelPt: `Equipar: ${label}`,
        itemId: eqRes.equippedItemId,
        ...(eqRes.equippedInstanceId ? { instanceIds: [eqRes.equippedInstanceId] } : {}),
        deltaCp: 0,
        slot: eqRes.slot,
        support: targetInst?.resolved?.support ?? meta.support,
        limitationsPt: meta.limitationsPt,
        displacedItem: displacedOut,
      });
      continue;
    }

    if (op.action === "unequip") {
      const uneqRes = unequipItemByInstance(working, {
        slot: op.slot,
        instanceId: op.instanceId,
        itemId: op.itemId,
      });
      if (!uneqRes.ok) {
        errors.push({ operationIndex: i, code: "UNEQUIP_FAILED", message: uneqRes.error });
        outcomes.push({
          index: i,
          action: "unequip",
          ok: false,
          labelPt: op.slot ?? op.instanceId ?? op.itemId ?? "desequipar",
          deltaCp: 0,
          errorCode: "UNEQUIP_FAILED",
          error: uneqRes.error,
        });
        continue;
      }
      working = uneqRes.build;
      const meta = lookupCatalogMeta(uneqRes.unequippedItemId);
      recordTouched(uneqRes.unequippedItemId, meta.namePt, meta.support);
      pricingLines.push({
        idx: i,
        action: "unequip",
        itemId: uneqRes.unequippedItemId,
        deltaCp: 0,
      });

      outcomes.push({
        index: i,
        action: "unequip",
        ok: true,
        labelPt: `Desequipar: ${meta.namePt} (${itemSlotLabel(uneqRes.slot as EquipSlot)})`,
        itemId: uneqRes.unequippedItemId,
        ...(uneqRes.unequippedInstanceId
          ? { instanceIds: [uneqRes.unequippedInstanceId] }
          : {}),
        deltaCp: 0,
        slot: uneqRes.slot,
      });
    }
  }

  // Normaliza revisão atômica única para a cesta inteira (+1 sobre shopRevision inicial)
  working = {
    ...working,
    shopRevision: (initialBuild.shopRevision ?? 0) + 1,
    rulesVersion: initialBuild.rulesVersion ?? COMPENDIUM_RULES_VERSION,
  };

  const balanceAfterCp = working.goldCp ?? 0;
  const netDeltaCp = balanceAfterCp - balanceBeforeCp;

  if (balanceAfterCp < 0) {
    errors.push({
      operationIndex: null,
      code: "NEGATIVE_BALANCE",
      message: "O saldo resultante não pode ficar negativo.",
    });
  }

  const maxBudgetCp = options?.maxBudgetCp ?? null;
  const ownerMaxCartCp = options?.ownerMaxCartCp ?? null;
  let withinBudget = true;

  if (maxBudgetCp !== null && grossSpendCp > maxBudgetCp) {
    withinBudget = false;
    errors.push({
      operationIndex: null,
      code: "BUDGET_EXCEEDED",
      message: `O gasto bruto da cesta (${formatCp(grossSpendCp)}) excede o orçamento máximo informado (${formatCp(maxBudgetCp)}).`,
    });
  }

  if (ownerMaxCartCp !== null && grossSpendCp > ownerMaxCartCp) {
    withinBudget = false;
    errors.push({
      operationIndex: null,
      code: "OWNER_BUDGET_LIMIT_EXCEEDED",
      message: `O gasto bruto da cesta (${formatCp(grossSpendCp)}) excede o teto por cesta autorizado pelo dono do herói (${formatCp(ownerMaxCartCp)}).`,
    });
  }

  // Calcula diff de slots equipados
  const slotChanges: CartSimulationResult["slotChanges"] = [];
  for (const s of EQUIP_SLOT_VALUES) {
    const beforeId = slotValue(initialBuild, s);
    const afterId = slotValue(working, s);
    if (beforeId !== afterId) {
      slotChanges.push({
        slot: s,
        slotLabelPt: itemSlotLabel(s),
        beforeItemId: beforeId,
        afterItemId: afterId,
      });
    }
  }
  const beforeSlotless = [...(initialBuild.slotlessGear ?? [])].sort().join(",");
  const afterSlotless = [...(working.slotlessGear ?? [])].sort().join(",");
  if (beforeSlotless !== afterSlotless) {
    slotChanges.push({
      slot: "slotless",
      slotLabelPt: "Sem espaço corporal",
      beforeItemId: beforeSlotless || null,
      afterItemId: afterSlotless || null,
    });
  }

  const statAfter = summarizeCartStats(working);
  const statDelta = {
    hp: statAfter.hp - statBefore.hp,
    ac: statAfter.ac - statBefore.ac,
    touchAc: statAfter.touchAc - statBefore.touchAc,
    flatFootedAc: statAfter.flatFootedAc - statBefore.flatFootedAc,
    attack: statAfter.attack - statBefore.attack,
    fort: statAfter.saves.fort - statBefore.saves.fort,
    ref: statAfter.saves.ref - statBefore.saves.ref,
    will: statAfter.saves.will - statBefore.saves.will,
    scores: {
      str: statAfter.scores.str - statBefore.scores.str,
      dex: statAfter.scores.dex - statBefore.scores.dex,
      con: statAfter.scores.con - statBefore.scores.con,
      int: statAfter.scores.int - statBefore.scores.int,
      wis: statAfter.scores.wis - statBefore.scores.wis,
      cha: statAfter.scores.cha - statBefore.scores.cha,
    },
    turnUndeadPerDay: (statAfter.turnUndeadPerDay ?? 0) - (statBefore.turnUndeadPerDay ?? 0),
  };

  const effectsAndLimitations = Array.from(touchedItems.values()).map((t) => ({
    itemId: t.itemId,
    namePt: t.namePt,
    support: t.support,
    supportDescription: SHOP_SUPPORT_DESCRIPTIONS[t.support],
    limitationsPt: t.limitationsPt,
    wildShapeNotePt: getCanonicalEntryWildShapeNote(t.itemId).notePt,
  }));

  const pricingFingerprint = hashPayload({
    grossSpendCp,
    grossRefundCp,
    netDeltaCp,
    pricingLines,
  });

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    balanceBeforeCp,
    balanceAfterCp,
    grossSpendCp,
    grossRefundCp,
    netDeltaCp,
    budgetCheck: {
      maxBudgetCp,
      ownerMaxCartCp,
      withinBudget,
    },
    operations: outcomes,
    slotChanges,
    slotConflicts,
    effectsAndLimitations,
    statBefore,
    statAfter,
    statDelta,
    ledgerEntries,
    finalBuild: working,
    pricingFingerprint,
  };
}

/**
 * Invariante rígida pré-commit: nenhuma operação de loja/equipamento pode alterar
 * identidade, dono, XP, nível, classe, raça, tendência, atributos base, grimório,
 * domínios, talentos, perícias ou companheiro animal.
 */
export function assertCharacterNonEconomyInvariants(
  before: CharacterBuild,
  after: CharacterBuild,
): void {
  const checks: Array<[string, unknown, unknown]> = [
    ["id", before.id, after.id],
    ["ownerId", before.ownerId ?? null, after.ownerId ?? null],
    ["name", before.name, after.name],
    ["raceId", before.raceId, after.raceId],
    ["classId", before.classId, after.classId],
    ["level", before.level, after.level],
    ["xp", before.xp ?? 0, after.xp ?? 0],
    ["alignment", before.alignment ?? null, after.alignment ?? null],
    ["baseScores", before.baseScores, after.baseScores],
    ["levelScores", before.levelScores ?? null, after.levelScores ?? null],
    ["classes", before.classes ?? null, after.classes ?? null],
    ["feats", before.feats, after.feats],
    ["skillRanks", before.skillRanks, after.skillRanks],
    ["spells", before.spells, after.spells],
    ["grimoire", before.grimoire ?? null, after.grimoire ?? null],
    ["domains", before.domains ?? null, after.domains ?? null],
  ];

  for (const [field, a, b] of checks) {
    if (canonicalStringify(a) !== canonicalStringify(b)) {
      throw new GmCampaignError(
        `Invariante de integridade violada no campo "${field}" durante transação econômica.`,
        500,
      );
    }
  }
  if ((after.goldCp ?? 0) < 0 || !Number.isInteger(after.goldCp ?? 0)) {
    throw new GmCampaignError("Saldo em PC inválido ou negativo bloqueado pré-commit.", 400);
  }
}

export interface ActiveStateCheckResult {
  canModifyNow: boolean;
  hasActiveCombat: boolean;
  hasActiveSession: boolean;
  blockedCode?: "ACTIVE_COMBAT_BLOCKED" | "ACTIVE_SESSION_BLOCKED";
  blockedReason?: string;
  nextEntryNotice: string;
}

/**
 * Verifica se a ficha alvo possui combate ou sessão ativa em andamento.
 * - NUNCA aplica `.limit()` antes de filtrar pelo personagem/contexto no SQL.
 * - Verifica TODAS as arenas persistentes ativas, TODAS as campanhas/sessões de
 *   História Coop (incluindo heróis clonados via `companionSources` / `campaign_event`)
 *   e TODAS as sessões/encontros ativos da Mesa (`gm_session` / `gm_encounter_run`).
 * - Exige checkpoint seguro antes de aplicar compras/equipamento via MCP e nunca altera
 *   snapshots de saves/sandbox/combate retroativamente.
 */
export async function checkActiveStateForShopTx(
  tx: CopilotDbTx,
  params:
    | { contextType: "global"; characterId: string }
    | { contextType: "gm_hero"; campaignId: string; heroId: string },
): Promise<ActiveStateCheckResult> {
  if (params.contextType === "global") {
    // 1. Arenas persistentes ativas (filtro completo no SQL antes do limit(1))
    const [blockingArena] = await tx
      .select({
        arenaId: arena.id,
        mode: arena.mode,
      })
      .from(arenaParticipant)
      .innerJoin(arena, eq(arena.id, arenaParticipant.arenaId))
      .where(
        and(
          eq(arena.status, "active"),
          ne(arena.progressionPolicy, "sandbox"),
          or(
            eq(arenaParticipant.characterId, params.characterId),
            eq(arenaParticipant.sourceCharacterId, params.characterId),
          ),
        ),
      )
      .limit(1);

    if (blockingArena) {
      return {
        canModifyNow: false,
        hasActiveCombat: true,
        hasActiveSession: false,
        blockedCode: "ACTIVE_COMBAT_BLOCKED",
        blockedReason:
          "Este personagem global possui um combate ativo na Arena. Conclua o combate ou atinja um checkpoint seguro antes de comprar/equipar via MCP; snapshots ativos não são alterados retroativamente.",
        nextEntryNotice:
          "Após concluir o combate atual, compras/equipamento na ficha global entram em vigor na próxima entrada.",
      };
    }

    // Predicado SQL que vincula o personagem global a uma campanha de História Coop:
    // - diretamente em `campaign_member.hero->>'id'`
    // - via mapa de origem clonada `campaign.snapshot->'companionSources'`
    // - via histórico de entrada/aceite em `campaign_event`
    const coopCharacterMatchSql = sql`(
      (${campaignMember.hero}->>'id' = ${params.characterId})
      OR EXISTS (
        SELECT 1
        FROM jsonb_each_text(COALESCE(${campaign.snapshot}->'companionSources', '{}'::jsonb)) AS kv(hero_id, source_char_id)
        WHERE kv.source_char_id = ${params.characterId}
      )
      OR EXISTS (
        SELECT 1
        FROM ${campaignEvent} ce
        WHERE ce.campaign_id = ${campaign.id}
          AND (
            ce.command->>'characterId' = ${params.characterId}
            OR ce.command->'action'->>'characterId' = ${params.characterId}
          )
      )
    )`;

    // 2. Combate ativo em qualquer campanha de História Coop vinculada a este personagem
    const [activeCoopCombat] = await tx
      .select({ campaignId: campaign.id })
      .from(campaign)
      .leftJoin(campaignMember, eq(campaignMember.campaignId, campaign.id))
      .where(
        and(
          sql`${campaign.snapshot}->>'phase' = 'combat'`,
          sql`${campaign.snapshot}->'activeCombat'->>'status' = 'active'`,
          coopCharacterMatchSql,
        ),
      )
      .limit(1);

    if (activeCoopCombat) {
      return {
        canModifyNow: false,
        hasActiveCombat: true,
        hasActiveSession: true,
        blockedCode: "ACTIVE_COMBAT_BLOCKED",
        blockedReason:
          "Este personagem global está em combate ativo no Modo História Coop. Conclua o combate e feche a sessão (checkpoint seguro) antes de comprar/equipar via MCP.",
        nextEntryNotice:
          "Alterações na ficha global valem apenas para a próxima entrada; saves/combates em andamento permanecem intactos.",
      };
    }

    // 3. Sessão aberta em qualquer campanha de História Coop vinculada a este personagem (sem limit prematuro)
    const [openCoopSession] = await tx
      .select({ sessionId: campaignSession.id })
      .from(campaignSession)
      .innerJoin(campaign, eq(campaign.id, campaignSession.campaignId))
      .leftJoin(campaignMember, eq(campaignMember.campaignId, campaign.id))
      .where(and(isNull(campaignSession.closedAt), coopCharacterMatchSql))
      .limit(1);

    if (openCoopSession) {
      return {
        canModifyNow: false,
        hasActiveCombat: false,
        hasActiveSession: true,
        blockedCode: "ACTIVE_SESSION_BLOCKED",
        blockedReason:
          "Este personagem global está em uma sessão aberta do Modo História Coop. Feche a sessão (checkpoint seguro) antes de comprar/equipar via MCP; saves em andamento não recebem escrita retroativa.",
        nextEntryNotice:
          "Alterações na ficha global valem apenas para a próxima entrada; saves/sandbox já criados permanecem intactos.",
      };
    }

    return {
      canModifyNow: true,
      hasActiveCombat: false,
      hasActiveSession: false,
      nextEntryNotice:
        "Alterações atualizam exclusivamente a ficha global e valem para a próxima entrada em Arena/História; saves existentes, Arena Sandbox e campanhas da Mesa permanecem 100% isolados.",
    };
  }

  // gm_hero: verifica TODAS as sessões abertas, encontros ativos e arenas persistentes vinculadas
  const openSessions = await tx
    .select({
      id: gmSession.id,
      phase: gmSession.phase,
    })
    .from(gmSession)
    .where(
      and(
        eq(gmSession.campaignId, params.campaignId),
        or(
          isNull(gmSession.closedAt),
          inArray(gmSession.phase, ["scene", "combat", "paused"]),
        ),
      ),
    );

  const [activeRun] = await tx
    .select({ id: gmEncounterRun.id })
    .from(gmEncounterRun)
    .where(
      and(
        eq(gmEncounterRun.campaignId, params.campaignId),
        eq(gmEncounterRun.status, "active"),
      ),
    )
    .limit(1);

  const [blockingHeroArena] = await tx
    .select({ arenaId: arena.id })
    .from(arenaParticipant)
    .innerJoin(arena, eq(arena.id, arenaParticipant.arenaId))
    .where(
      and(
        eq(arena.status, "active"),
        ne(arena.progressionPolicy, "sandbox"),
        eq(arenaParticipant.sourceCampaignId, params.campaignId),
        eq(arenaParticipant.sourceGmHeroId, params.heroId),
      ),
    )
    .limit(1);

  const hasCombat =
    Boolean(activeRun) ||
    Boolean(blockingHeroArena) ||
    openSessions.some((s) => s.phase === "combat");
  if (hasCombat) {
    return {
      canModifyNow: false,
      hasActiveCombat: true,
      hasActiveSession: true,
      blockedCode: "ACTIVE_COMBAT_BLOCKED",
      blockedReason:
        "A campanha possui combate ativo em andamento. Encerre o combate e feche a sessão (checkpoint seguro) antes de executar loja/equipamento via MCP.",
      nextEntryNotice:
        "Alterações em gm_hero exigem checkpoint seguro fora de combate/sessão e valem para a próxima sessão.",
    };
  }

  if (openSessions.length > 0) {
    return {
      canModifyNow: false,
      hasActiveCombat: false,
      hasActiveSession: true,
      blockedCode: "ACTIVE_SESSION_BLOCKED",
      blockedReason:
        "A campanha possui uma sessão ativa em andamento. Feche a sessão (checkpoint seguro) antes de executar compras/equipamento via MCP — as alterações entram na próxima entrada.",
      nextEntryNotice:
        "Alterações em gm_hero ficam isoladas desta campanha e entram em vigor na próxima sessão após o checkpoint seguro.",
    };
  }

  return {
    canModifyNow: true,
    hasActiveCombat: false,
    hasActiveSession: false,
    nextEntryNotice:
      "Alterações atualizam exclusivamente este gm_hero nesta campanha e valem para a próxima sessão; a ficha global e outras campanhas permanecem 100% isoladas.",
  };
}

export function computeCartPreviewHash(params: {
  userId: string;
  clientId: string;
  contextType: McpCharacterContextType;
  characterId: string;
  campaignId: string | null;
  targetOwnerUserId: string;
  expectedRevision: number;
  expectedShopRevision: number;
  economicStateHash: string;
  maxBudgetCp: number | null;
  onSlotConflict: "displace_to_bag" | "fail";
  policySnapshotHash: string;
  pricingFingerprint: string;
  operations: readonly ShopCartOperation[];
}): string {
  return hashPayload(params);
}

interface QuoteStateDriftCheck {
  ok: true;
  sim: CartSimulationResult;
  currentBuild: CharacterBuild;
  policy: ShopPolicy;
}

interface QuoteStateDriftFailure {
  ok: false;
  stale: boolean;
  reason: string;
  currentRevision?: number;
  domainError?: McpDomainValidationError;
}

/**
 * Revalida integralmente o estado econômico da ficha (saldo, instâncias, slots, equipamento,
 * revisões, política e preços canônicos) em relação à cotação original.
 * Qualquer divergência exige nova prévia e nova aprovação — mesmo que os preços não tenham mudado.
 */
function validateQuoteAgainstCurrentBuild(params: {
  quoteRow: typeof mcpShopCartQuote.$inferSelect;
  currentBuild: CharacterBuild;
  currentRevision: number;
  currentShopRevision: number;
  heroRevision: number | null;
  policy: ShopPolicy;
  ownerMaxCartCp: number | null;
  idempotencyKey?: string;
}): QuoteStateDriftCheck | QuoteStateDriftFailure {
  const {
    quoteRow,
    currentBuild,
    currentRevision,
    currentShopRevision,
    heroRevision,
    policy,
    ownerMaxCartCp,
    idempotencyKey,
  } = params;

  if (
    currentRevision !== quoteRow.expectedRevision ||
    currentShopRevision !== quoteRow.expectedShopRevision
  ) {
    return {
      ok: false,
      stale: true,
      currentRevision,
      reason: `Revisão desatualizada: a ficha está na revisão ${currentRevision} (loja ${currentShopRevision}), mas a cotação era para revisão ${quoteRow.expectedRevision} (loja ${quoteRow.expectedShopRevision}). Gere uma nova prévia e aprove novamente.`,
    };
  }

  const summaryObj = quoteRow.summaryJson as {
    economicStateHash?: string;
    pricingFingerprint?: string;
  };
  const liveEconomicStateHash = computeCharacterEconomicStateHash(currentBuild, {
    heroRevision,
  });
  if (
    summaryObj.economicStateHash &&
    summaryObj.economicStateHash !== liveEconomicStateHash
  ) {
    return {
      ok: false,
      stale: true,
      currentRevision,
      reason:
        "O estado econômico ou de equipamento da ficha (saldo, instâncias, slots ou mochila) mudou desde a prévia. Gere uma nova prévia e aprove novamente.",
    };
  }

  const currentPolicyHash = hashShopPolicy(policy);
  if (currentPolicyHash !== quoteRow.policySnapshotHash) {
    return {
      ok: false,
      stale: true,
      currentRevision,
      reason:
        "A política de loja mudou desde a prévia aprovada. Gere uma nova prévia e aprove novamente.",
    };
  }

  const operations = ShopCartOperationsListSchema.parse(quoteRow.operationsJson);
  const sim = simulateCharacterShopCart(currentBuild, operations, policy, {
    maxBudgetCp: quoteRow.maxBudgetCp,
    ownerMaxCartCp,
    onSlotConflict: quoteRow.onSlotConflict,
    cartIdempotencyKey: idempotencyKey,
  });

  if (!sim.valid) {
    // Se falhou por teto reduzido pelo dono ou saldo/estado alterado, marca como stale quando aplicável
    const firstErr = sim.errors[0];
    if (firstErr?.code === "OWNER_BUDGET_LIMIT_EXCEEDED") {
      return {
        ok: false,
        stale: true,
        currentRevision,
        reason: `${firstErr.message} Gere uma nova prévia dentro do novo teto.`,
      };
    }
    return {
      ok: false,
      stale: false,
      reason: firstErr?.message ?? "Falha ao revalidar cesta no servidor.",
      domainError: new McpDomainValidationError(
        firstErr?.code ?? "CART_EXECUTION_FAILED",
        firstErr?.message ?? "Falha ao revalidar cesta no servidor.",
        { errors: sim.errors, warnings: sim.warnings },
      ),
    };
  }

  const quotedPricingFp = String(summaryObj.pricingFingerprint ?? "");
  if (quotedPricingFp && quotedPricingFp !== sim.pricingFingerprint) {
    return {
      ok: false,
      stale: true,
      currentRevision,
      reason:
        "Os preços ou valores de revenda mudaram desde a prévia aprovada. Gere uma nova prévia e aprove novamente.",
    };
  }

  return { ok: true, sim, currentBuild, policy };
}

export function shopCartApprovalUrls(quoteId: string): {
  approvalUrl: string;
  absoluteApprovalUrl: string;
} {
  const approvalUrl = `/mesa/conexoes-ia/cesta/${quoteId}`;
  return {
    approvalUrl,
    absoluteApprovalUrl: `${getCanonicalAppOrigin()}${approvalUrl}`,
  };
}

type CoreExecuteOutcome =
  | { kind: "executed"; receipt: Record<string, unknown> }
  | { kind: "stale"; message: string; currentRevision?: number };

/**
 * Executa a persistência atômica da cesta (compartilhada entre MCP `execute_character_shop_cart`
 * e o clique "Aprovar e executar agora" na UI web DVinte).
 * - Se detectar drift de estado econômico (saldo, instâncias, slots, equipamento, revisões,
 *   política ou preços), marca a cotação como `stale` sem alterar a ficha e retorna `{ kind: "stale" }`
 *   para que a transação persista `status='stale'` antes de lançar 409.
 * - Qualquer erro de domínio ou invariante lança exceção e faz rollback integral no Postgres.
 */
async function executeApprovedQuoteCoreTx(
  tx: CopilotDbTx,
  params: {
    quoteRow: typeof mcpShopCartQuote.$inferSelect;
    actingUserId: string;
    idempotencyKey: string;
    auditAction: string;
    correlationId: string;
    origin: string | null;
    ownerMaxCartCp: number | null;
    target:
      | {
          contextType: "global";
          charRow: typeof character.$inferSelect;
        }
      | {
          contextType: "gm_hero";
          campRow: typeof gmCampaign.$inferSelect;
          heroRow: typeof gmHero.$inferSelect;
        };
  },
): Promise<CoreExecuteOutcome> {
  const { quoteRow, actingUserId, idempotencyKey, auditAction, correlationId, origin, target } =
    params;
  const now = new Date();

  // 1. Contexto GLOBAL
  if (target.contextType === "global") {
    const { charRow } = target;
    if (charRow.ownerId !== quoteRow.targetOwnerUserId || charRow.ownerId !== actingUserId) {
      throw new McpAuthzError(
        "A propriedade deste personagem global mudou desde a prévia.",
        "ROLE_REVOKED",
        403,
      );
    }

    const activeState = await checkActiveStateForShopTx(tx, {
      contextType: "global",
      characterId: charRow.id,
    });
    if (!activeState.canModifyNow) {
      throw new GmCampaignError(
        activeState.blockedReason ?? "Personagem em estado ativo; aguarde checkpoint seguro.",
        409,
      );
    }

    const currentBuild: CharacterBuild = {
      ...charRow.build,
      id: charRow.id,
      ownerId: charRow.ownerId,
    };
    const currentShopRev = currentBuild.shopRevision ?? 0;

    const check = validateQuoteAgainstCurrentBuild({
      quoteRow,
      currentBuild,
      currentRevision: currentShopRev,
      currentShopRevision: currentShopRev,
      heroRevision: null,
      policy: DEFAULT_SHOP_POLICY,
      ownerMaxCartCp: null,
      idempotencyKey,
    });

    if (!check.ok) {
      if (check.stale) {
        await tx
          .update(mcpShopCartQuote)
          .set({ status: "stale", updatedAt: now })
          .where(eq(mcpShopCartQuote.id, quoteRow.id));
        return {
          kind: "stale",
          message: check.reason,
          currentRevision: check.currentRevision,
        };
      }
      throw check.domainError ?? new GmCampaignError(check.reason, 400);
    }

    const { sim } = check;
    const nextBuild: CharacterBuild = {
      ...sim.finalBuild,
      id: charRow.id,
      ownerId: charRow.ownerId,
    };
    assertCharacterNonEconomyInvariants(currentBuild, nextBuild);

    // Persiste SOMENTE na tabela `character` (nunca escreve retroativamente em arenas/saves/sandbox)
    await tx
      .update(character)
      .set({ build: nextBuild, updatedAt: now })
      .where(eq(character.id, charRow.id));

    const receipt: Record<string, unknown> = {
      ok: true,
      executed: true,
      idempotentReplay: false,
      quoteId: quoteRow.id,
      previewHash: quoteRow.previewHash,
      context: {
        contextType: "global",
        characterId: charRow.id,
        characterName: charRow.name,
        ownerUserId: charRow.ownerId,
        isOwner: true,
        actorRole: "owner",
        campaignId: null,
        campaignTitle: null,
        isolationNote: activeState.nextEntryNotice,
      },
      previousRevision: quoteRow.expectedRevision,
      newRevision: nextBuild.shopRevision ?? quoteRow.expectedRevision + 1,
      balanceBeforeCp: sim.balanceBeforeCp,
      balanceBeforeGp: sim.balanceBeforeCp / 100,
      balanceAfterCp: sim.balanceAfterCp,
      balanceAfterGp: sim.balanceAfterCp / 100,
      grossSpendCp: sim.grossSpendCp,
      grossSpendGp: sim.grossSpendCp / 100,
      grossRefundCp: sim.grossRefundCp,
      grossRefundGp: sim.grossRefundCp / 100,
      netDeltaCp: sim.netDeltaCp,
      netDeltaGp: sim.netDeltaCp / 100,
      operations: sim.operations,
      slotChanges: sim.slotChanges,
      slotConflicts: sim.slotConflicts,
      ledgerEntries: sim.ledgerEntries,
      statBefore: sim.statBefore,
      statAfter: sim.statAfter,
      statDelta: sim.statDelta,
      warnings: sim.warnings,
      executedAt: now.toISOString(),
    };

    await tx
      .update(mcpShopCartQuote)
      .set({
        status: "executed",
        executedAt: now,
        executedByIdempotencyKey: idempotencyKey,
        executionReceiptJson: receipt,
        updatedAt: now,
      })
      .where(eq(mcpShopCartQuote.id, quoteRow.id));

    await writeCopilotAuditLogTx(tx, {
      correlationId,
      userId: actingUserId,
      clientId: quoteRow.clientId,
      campaignId: null,
      action: auditAction,
      origin,
      resourceId: charRow.id,
      outcome: "ok",
    });

    return { kind: "executed", receipt };
  }

  // 2. Contexto GM_HERO
  const { campRow, heroRow } = target;
  if (heroRow.ownerId !== quoteRow.targetOwnerUserId) {
    await tx
      .update(mcpShopCartQuote)
      .set({ status: "stale", updatedAt: now })
      .where(eq(mcpShopCartQuote.id, quoteRow.id));
    return {
      kind: "stale",
      message: "O dono deste herói de campanha mudou desde a prévia. Gere uma nova prévia.",
      currentRevision: heroRow.revision,
    };
  }

  const activeState = await checkActiveStateForShopTx(tx, {
    contextType: "gm_hero",
    campaignId: campRow.id,
    heroId: heroRow.id,
  });
  if (!activeState.canModifyNow) {
    throw new GmCampaignError(
      activeState.blockedReason ?? "Campanha com sessão/combate ativo; aguarde checkpoint seguro.",
      409,
    );
  }

  const policy = shopPolicyFromCampaignSettings(campRow.settings);
  const currentBuild: CharacterBuild = {
    ...heroRow.build,
    id: heroRow.id,
    ownerId: heroRow.ownerId,
  };
  const currentHeroRev = heroRow.revision;
  const currentShopRev = currentBuild.shopRevision ?? 0;

  const check = validateQuoteAgainstCurrentBuild({
    quoteRow,
    currentBuild,
    currentRevision: currentHeroRev,
    currentShopRevision: currentShopRev,
    heroRevision: currentHeroRev,
    policy,
    ownerMaxCartCp: params.ownerMaxCartCp,
    idempotencyKey,
  });

  if (!check.ok) {
    if (check.stale) {
      await tx
        .update(mcpShopCartQuote)
        .set({ status: "stale", updatedAt: now })
        .where(eq(mcpShopCartQuote.id, quoteRow.id));
      return {
        kind: "stale",
        message: check.reason,
        currentRevision: check.currentRevision,
      };
    }
    throw check.domainError ?? new GmCampaignError(check.reason, 400);
  }

  const { sim } = check;
  const nextBuild: CharacterBuild = {
    ...sim.finalBuild,
    id: heroRow.id,
    ownerId: heroRow.ownerId,
  };
  assertCharacterNonEconomyInvariants(currentBuild, nextBuild);

  // Revalida requisito de tendência (mesma regra de hero-sheet-store.ts)
  const postExceptions = resolveVerifiedExceptionsForCampaignHero({
    settings: campRow.settings,
    campaignId: campRow.id,
    ownerUserId: heroRow.ownerId,
    heroId: heroRow.id,
    build: nextBuild,
  });
  const alignErr = alignmentRestrictionForBuild(nextBuild, nextBuild.alignment, {
    approvedPrestigeAlignmentExceptions: postExceptions.verified,
  });
  if (alignErr) {
    throw new GmCampaignError(
      `${alignErr} (exige exceção individual ativa do Mestre para esta ficha).`,
      422,
      heroRow.revision,
      "PRESTIGE_ALIGNMENT_EXCEPTION_REQUIRED",
    );
  }

  // Sincroniza vitais se maxHP mudou (ex.: Amuleto de Saúde alterou CON)
  const oldMaxHp = summarizeBuild(currentBuild).hp;
  const nextSummary = summarizeBuild(nextBuild);
  let nextVitals = heroRow.vitals;
  if (nextSummary.hp !== oldMaxHp) {
    const hpDelta = nextSummary.hp - oldMaxHp;
    const nextCurrentHp = Math.min(
      nextSummary.hp,
      Math.max(1, heroRow.vitals.currentHp + Math.max(0, hpDelta)),
    );
    nextVitals = {
      ...heroRow.vitals,
      currentHp: nextCurrentHp,
      maxHpSnapshot: nextSummary.hp,
      updatedAt: now.toISOString(),
    };
  }

  const nextHeroRev = heroRow.revision + 1;
  await tx
    .update(gmHero)
    .set({
      level: totalCharacterLevel(nextBuild),
      build: nextBuild,
      vitals: nextVitals,
      revision: nextHeroRev,
      updatedAt: now,
    })
    .where(eq(gmHero.id, heroRow.id));

  // Tier 8: sincroniza `equipState` de artefatos de campanha portados por este herói (se houver)
  if (isGmArtifactsEnabled()) {
    const heldArtifacts = await tx
      .select()
      .from(gmArtifactInstance)
      .where(
        and(
          eq(gmArtifactInstance.campaignId, campRow.id),
          eq(gmArtifactInstance.holderKind, "hero"),
          eq(gmArtifactInstance.holderId, heroRow.id),
        ),
      )
      .for("update")
      .catch(() => []);

    for (const inst of heldArtifacts) {
      const nextEquipState = resolveArtifactEquipStateFromBuild(
        nextBuild,
        inst.id,
        inst.equipState,
      );
      if (nextEquipState !== inst.equipState) {
        await tx
          .update(gmArtifactInstance)
          .set({
            equipState: nextEquipState,
            revision: inst.revision + 1,
            updatedAt: now,
          })
          .where(eq(gmArtifactInstance.id, inst.id));
      }
    }
  }

  const receipt: Record<string, unknown> = {
    ok: true,
    executed: true,
    idempotentReplay: false,
    quoteId: quoteRow.id,
    previewHash: quoteRow.previewHash,
    context: {
      contextType: "gm_hero",
      characterId: heroRow.id,
      characterName: heroRow.name,
      ownerUserId: heroRow.ownerId,
      isOwner: heroRow.ownerId === actingUserId,
      actorRole: heroRow.ownerId === actingUserId ? "owner" : "gm",
      campaignId: campRow.id,
      campaignTitle: campRow.title,
      isolationNote: activeState.nextEntryNotice,
    },
    previousRevision: quoteRow.expectedRevision,
    newRevision: nextHeroRev,
    newShopRevision: nextBuild.shopRevision ?? quoteRow.expectedShopRevision + 1,
    balanceBeforeCp: sim.balanceBeforeCp,
    balanceBeforeGp: sim.balanceBeforeCp / 100,
    balanceAfterCp: sim.balanceAfterCp,
    balanceAfterGp: sim.balanceAfterCp / 100,
    grossSpendCp: sim.grossSpendCp,
    grossSpendGp: sim.grossSpendCp / 100,
    grossRefundCp: sim.grossRefundCp,
    grossRefundGp: sim.grossRefundCp / 100,
    netDeltaCp: sim.netDeltaCp,
    netDeltaGp: sim.netDeltaCp / 100,
    operations: sim.operations,
    slotChanges: sim.slotChanges,
    slotConflicts: sim.slotConflicts,
    ledgerEntries: sim.ledgerEntries,
    statBefore: sim.statBefore,
    statAfter: sim.statAfter,
    statDelta: sim.statDelta,
    warnings: sim.warnings,
    executedAt: now.toISOString(),
  };

  await tx
    .update(mcpShopCartQuote)
    .set({
      status: "executed",
      executedAt: now,
      executedByIdempotencyKey: idempotencyKey,
      executionReceiptJson: receipt,
      updatedAt: now,
    })
    .where(eq(mcpShopCartQuote.id, quoteRow.id));

  await writeCopilotAuditLogTx(tx, {
    correlationId,
    userId: actingUserId,
    clientId: quoteRow.clientId,
    campaignId: campRow.id,
    action: auditAction,
    origin,
    resourceId: heroRow.id,
    outcome: "ok",
  });

  return { kind: "executed", receipt };
}

/**
 * Executa uma cesta previamente cotada e APROVADA pelo usuário, chamada via MCP
 * (`execute_character_shop_cart`).
 * Segue estritamente a hierarquia global de locks:
 *   Tier 1 (Auth) -> Tier 2 (Target) -> Tier 3 (oauth_consent) -> Tier 4 (grant) ->
 *   Tier 5 (gm_hero_shop_permission) -> Tier 6 (mcp_shop_cart_quote) ->
 *   Tier 7 (character / gm_hero) -> Tier 8 (idempotency / artifacts / audit).
 */
export async function executeMcpApprovedShopCart(input: {
  principal: VerifiedMcpPrincipal;
  quoteId: string;
  previewHash: string;
  idempotencyKey: string;
  contextType: McpCharacterContextType;
  characterId: string;
  campaignId?: string;
  expectedRevision: number;
}): Promise<{ replay: boolean; payload: Record<string, unknown> }> {
  idempotencyKeySchema.parse(input.idempotencyKey);
  if (input.contextType === "gm_hero" && !input.campaignId) {
    throw new McpDomainValidationError(
      "CAMPAIGN_ID_REQUIRED",
      "campaignId é obrigatório quando contextType='gm_hero'.",
    );
  }
  if (input.contextType === "global" && input.campaignId) {
    throw new McpDomainValidationError(
      "CAMPAIGN_ID_FORBIDDEN",
      "Não informe campaignId para personagem global (contextType='global').",
    );
  }

  const campaignKey = input.contextType === "gm_hero" ? input.campaignId! : "";
  const payloadHash = hashPayload({
    quoteId: input.quoteId,
    previewHash: input.previewHash,
    contextType: input.contextType,
    characterId: input.characterId,
    campaignId: input.campaignId ?? null,
    expectedRevision: input.expectedRevision,
  });

  const txOutcome = await db.transaction(async (tx) => {
    // Tier 1 -> Tier 2: locks determinísticos ANTES de qualquer row lock
    await lockMcpPrincipalClientTx(tx, input.principal.userId, input.principal.clientId);
    if (input.contextType === "global") {
      await lockGlobalCharacterTx(tx, input.characterId);
    } else {
      await lockGmCampaignEconomyTx(tx, input.campaignId!);
    }

    const now = new Date();
    let lockedQuoteRow: typeof mcpShopCartQuote.$inferSelect | null = null;
    let earlyReplay: { replay: true; payload: Record<string, unknown> } | null = null;

    // Callback executado em Tier 6 (após validação de consent/grant/perm e ANTES de carregar/travar Tier 7 character/gm_hero)
    const lockQuoteAndCheckIdempotencyTier6 = async () => {
      const [prior] = await tx
        .select()
        .from(mcpShopIdempotency)
        .where(
          and(
            eq(mcpShopIdempotency.userId, input.principal.userId),
            eq(mcpShopIdempotency.clientId, input.principal.clientId),
            eq(mcpShopIdempotency.contextType, input.contextType),
            eq(mcpShopIdempotency.characterId, input.characterId),
            eq(mcpShopIdempotency.campaignKey, campaignKey),
            eq(mcpShopIdempotency.operation, "execute_character_shop_cart"),
            eq(mcpShopIdempotency.idempotencyKey, input.idempotencyKey),
          ),
        );

      if (prior) {
        if (prior.expiresAt.getTime() > now.getTime()) {
          if (prior.payloadHash !== payloadHash) {
            throw new GmCampaignError(
              "IDEMPOTENCY_CONFLICT: Chave de idempotência já utilizada com payload diferente.",
              409,
            );
          }
          await writeCopilotAuditLogTx(tx, {
            correlationId: input.principal.correlationId,
            userId: input.principal.userId,
            clientId: input.principal.clientId,
            campaignId: input.campaignId ?? null,
            action: "mcp.write.execute_character_shop_cart",
            origin: input.principal.origin,
            resourceId: input.characterId,
            outcome: "ok",
          });
          earlyReplay = {
            replay: true,
            payload: { ...prior.responseJson, idempotentReplay: true },
          };
          return;
        }
        await tx.delete(mcpShopIdempotency).where(eq(mcpShopIdempotency.id, prior.id));
      }

      // Tier 6: trava a cotação somente filtrada pelo principal/cliente/contexto/alvo (resposta uniforme)
      const [quoteRow] = await tx
        .select()
        .from(mcpShopCartQuote)
        .where(
          and(
            eq(mcpShopCartQuote.id, input.quoteId),
            eq(mcpShopCartQuote.userId, input.principal.userId),
            eq(mcpShopCartQuote.clientId, input.principal.clientId),
            eq(mcpShopCartQuote.contextType, input.contextType),
            eq(mcpShopCartQuote.characterId, input.characterId),
            input.contextType === "gm_hero"
              ? eq(mcpShopCartQuote.campaignId, input.campaignId!)
              : isNull(mcpShopCartQuote.campaignId),
          ),
        )
        .for("update");

      if (!quoteRow) {
        throw new McpAuthzError(
          "Cotação indisponível para esta conexão e contexto.",
          "GRANT_NOT_FOUND",
          403,
        );
      }

      if (quoteRow.previewHash !== input.previewHash) {
        throw new McpDomainValidationError(
          "PREVIEW_HASH_MISMATCH",
          "previewHash não confere com a cotação armazenada no servidor.",
        );
      }

      if (quoteRow.expectedRevision !== input.expectedRevision) {
        throw new GmCampaignError(
          `expectedRevision (${input.expectedRevision}) difere da revisão vinculada à cotação (${quoteRow.expectedRevision}).`,
          409,
        );
      }

      if (quoteRow.status === "executed" && quoteRow.executionReceiptJson) {
        const verifiedReceipt: Record<string, unknown> = {
          ...quoteRow.executionReceiptJson,
          idempotentReplay: true,
          alreadyExecutedInWebUi:
            quoteRow.executedByIdempotencyKey !== input.idempotencyKey,
        };
        await tx.insert(mcpShopIdempotency).values({
          id: randomUUID(),
          userId: input.principal.userId,
          clientId: input.principal.clientId,
          contextType: input.contextType,
          characterId: input.characterId,
          campaignKey,
          operation: "execute_character_shop_cart",
          idempotencyKey: input.idempotencyKey,
          payloadHash,
          quoteId: quoteRow.id,
          responseJson: verifiedReceipt,
          createdAt: now,
          expiresAt: new Date(now.getTime() + MCP_IDEMPOTENCY_TTL_MS),
        });
        earlyReplay = { replay: true, payload: verifiedReceipt };
        return;
      }

      if (quoteRow.status === "rejected") {
        throw new McpDomainValidationError(
          "QUOTE_REJECTED",
          "Esta cesta foi recusada ou cancelada pelo usuário e não pode ser executada.",
        );
      }

      if (quoteRow.status === "stale") {
        throw new GmCampaignError(
          "Esta cotação tornou-se obsoleta (estado econômico, preço ou política alterados). Gere uma nova prévia e aprove novamente.",
          409,
        );
      }

      if (quoteRow.expiresAt.getTime() <= now.getTime() || quoteRow.status === "expired") {
        lockedQuoteRow = quoteRow;
        return;
      }

      if (
        quoteRow.status !== "approved" ||
        quoteRow.approvedByUserId !== input.principal.userId ||
        !quoteRow.approvedAt
      ) {
        const urls = shopCartApprovalUrls(quoteRow.id);
        throw new McpDomainValidationError(
          "APPROVAL_REQUIRED",
          `Aprovação verificável obrigatória: o usuário ainda não confirmou esta cesta no DVinte. Envie o link de aprovação ao usuário (1 clique para toda a cesta): ${urls.absoluteApprovalUrl}`,
          {
            quoteId: quoteRow.id,
            previewHash: quoteRow.previewHash,
            approvalStatus: quoteRow.status,
            ...urls,
            expiresAt: quoteRow.expiresAt.toISOString(),
          },
        );
      }

      lockedQuoteRow = quoteRow;
    };

    // Tiers 3 -> 4 -> 5 -> (Tier 6 via callback) -> Tier 7 (character / gm_hero)
    const globalGrant =
      input.contextType === "global"
        ? await requireAuthorizedGlobalCharacterGrantTx(
            tx,
            input.principal,
            input.characterId,
            "character:shop:write",
            "write",
            { beforeLoadTarget: lockQuoteAndCheckIdempotencyTier6 },
          )
        : null;

    const heroGrant =
      input.contextType === "gm_hero"
        ? await requireAuthorizedCampaignHeroGrantTx(
            tx,
            input.principal,
            input.campaignId!,
            input.characterId,
            "campaign:shop:write",
            "write",
            { beforeLoadTarget: lockQuoteAndCheckIdempotencyTier6 },
          )
        : null;

    if (earlyReplay) {
      return { kind: "done" as const, result: earlyReplay };
    }

    const quoteRow = lockedQuoteRow!;
    if (quoteRow.expiresAt.getTime() <= now.getTime() || quoteRow.status === "expired") {
      if (quoteRow.status !== "expired") {
        await tx
          .update(mcpShopCartQuote)
          .set({ status: "expired", updatedAt: now })
          .where(eq(mcpShopCartQuote.id, quoteRow.id));
      }
      return {
        kind: "expired" as const,
        message: "A cotação expirou. Gere uma nova prévia com preview_character_shop_cart.",
      };
    }

    const coreRes = await executeApprovedQuoteCoreTx(tx, {
      quoteRow,
      actingUserId: input.principal.userId,
      idempotencyKey: input.idempotencyKey,
      auditAction: "mcp.write.execute_character_shop_cart",
      correlationId: input.principal.correlationId,
      origin: input.principal.origin,
      ownerMaxCartCp: heroGrant?.ownerMaxCartCp ?? null,
      target:
        input.contextType === "global"
          ? { contextType: "global", charRow: globalGrant!.characterRow }
          : {
              contextType: "gm_hero",
              campRow: heroGrant!.campaignRow,
              heroRow: heroGrant!.heroRow,
            },
    });

    if (coreRes.kind === "stale") {
      // Transação faz commit APENAS da transição status='stale' (zero alteração na ficha)
      return {
        kind: "stale" as const,
        message: coreRes.message,
        currentRevision: coreRes.currentRevision,
      };
    }

    // Tier 8: persiste recibo de idempotência atomicamente com a execução
    await tx.insert(mcpShopIdempotency).values({
      id: randomUUID(),
      userId: input.principal.userId,
      clientId: input.principal.clientId,
      contextType: input.contextType,
      characterId: input.characterId,
      campaignKey,
      operation: "execute_character_shop_cart",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      quoteId: quoteRow.id,
      responseJson: coreRes.receipt,
      createdAt: now,
      expiresAt: new Date(now.getTime() + MCP_IDEMPOTENCY_TTL_MS),
    });

    return {
      kind: "done" as const,
      result: { replay: false, payload: coreRes.receipt },
    };
  });

  if (txOutcome.kind === "expired") {
    throw new McpDomainValidationError("QUOTE_EXPIRED", txOutcome.message);
  }
  if (txOutcome.kind === "stale") {
    throw new GmCampaignError(txOutcome.message, 409, txOutcome.currentRevision);
  }
  return txOutcome.result;
}

// =========================================================================
// Fluxo Web Autenticado de Inspeção e Aprovação da Cesta (/mesa/conexoes-ia/cesta/[quoteId])
// =========================================================================

/**
 * Uma cotação histórica não é um grant perpétuo de leitura da ficha/campanha.
 * Recibos próprios continuam disponíveis se a conta ainda é dona; dados de
 * gm_hero exigem vínculo ativo e, para GM, permissão atual do dono.
 * O título atual só sai da mesma consulta que valida esses vínculos.
 */
async function assertWebQuoteVisibility(
  tx: Pick<CopilotDbTx, "select">,
  userId: string,
  quote: typeof mcpShopCartQuote.$inferSelect,
): Promise<string | null> {
  const unavailable = () => new GmCampaignError("Proposta de cesta não encontrada.", 404);
  if (quote.contextType === "global") {
    const [owned] = await tx.select({ id: character.id }).from(character)
      .where(and(eq(character.id, quote.characterId), eq(character.ownerId, userId),
        eq(character.ownerId, quote.targetOwnerUserId))).limit(1);
    if (!owned) throw unavailable();
    return null;
  }
  if (!quote.campaignId) throw unavailable();
  const [authorized] = await tx
    .select({ title: gmCampaign.title })
    .from(gmCampaign)
    .innerJoin(gmMember, and(eq(gmMember.campaignId, gmCampaign.id),
      eq(gmMember.userId, userId), eq(gmMember.status, "active")))
    .innerJoin(gmHero, and(eq(gmHero.campaignId, gmCampaign.id),
      eq(gmHero.id, quote.characterId), eq(gmHero.ownerId, quote.targetOwnerUserId)))
    .where(and(
      eq(gmCampaign.id, quote.campaignId),
      sql`EXISTS (SELECT 1 FROM ${gmMember} AS target_member
        WHERE target_member.campaign_id = ${gmCampaign.id}
          AND target_member.user_id = ${gmHero.ownerId}
          AND target_member.status = 'active')`,
      quote.targetOwnerUserId === userId ? undefined : and(
        eq(gmMember.role, "gm"),
        sql`EXISTS (SELECT 1 FROM ${gmHeroShopPermission}
          WHERE ${gmHeroShopPermission.campaignId} = ${gmCampaign.id}
            AND ${gmHeroShopPermission.heroId} = ${gmHero.id}
            AND ${gmHeroShopPermission.ownerUserId} = ${gmHero.ownerId}
            AND ${gmHeroShopPermission.revokedAt} IS NULL
            AND ${gmHeroShopPermission.expiresAt} > clock_timestamp()
            AND ${gmHeroShopPermission.allowRead} = true)`,
      ),
    )).limit(1);
  if (!authorized) throw unavailable();
  return authorized.title;
}

export async function getShopCartQuoteForWebUser(userId: string, quoteId: string) {
  const [quoteRow] = await db
    .select()
    .from(mcpShopCartQuote)
    .where(and(eq(mcpShopCartQuote.id, quoteId), eq(mcpShopCartQuote.userId, userId)))
    .limit(1);

  if (!quoteRow) {
    throw new GmCampaignError("Proposta de cesta não encontrada.", 404);
  }

  const now = new Date();
  const resource = getMcpResourceUrl();
  let effectiveStatus = quoteRow.status;
  if (
    (effectiveStatus === "pending_approval" || effectiveStatus === "approved") &&
    quoteRow.expiresAt.getTime() <= now.getTime()
  ) {
    effectiveStatus = "expired";
  }

  let liveStaleReason: string | null = null;
  let shouldMarkStaleInDb = false;
  const campaignTitle = await assertWebQuoteVisibility(db, userId, quoteRow);
  let activeState: ActiveStateCheckResult | null = null;

  if (effectiveStatus === "pending_approval" || effectiveStatus === "approved") {
    await db.transaction(async (tx) => {
      // 1. Verifica se cliente, consentimento OAuth (com escopo vigente!) e grant continuam ativos
      const requiredScope =
        quoteRow.contextType === "global" ? "character:shop:write" : "campaign:shop:write";
      const [clientRow] = await tx
        .select({ disabled: oauthClient.disabled })
        .from(oauthClient)
        .where(eq(oauthClient.clientId, quoteRow.clientId));
      const [consentRow] = await tx
        .select({ scopes: oauthConsent.scopes })
        .from(oauthConsent)
        .where(
          and(
            eq(oauthConsent.userId, userId),
            eq(oauthConsent.clientId, quoteRow.clientId),
          ),
        );

      if (
        !clientRow ||
        clientRow.disabled ||
        !consentRow ||
        !(consentRow.scopes ?? []).includes(requiredScope)
      ) {
        liveStaleReason = `A conexão ou o consentimento OAuth para "${requiredScope}" foi revogado ou estreitado.`;
        return;
      }

      if (quoteRow.contextType === "global") {
        const [grantRow] = await tx
          .select({ scopes: mcpCharacterGrant.scopes, expiresAt: mcpCharacterGrant.expiresAt })
          .from(mcpCharacterGrant)
          .where(
            and(
              eq(mcpCharacterGrant.userId, userId),
              eq(mcpCharacterGrant.clientId, quoteRow.clientId),
              eq(mcpCharacterGrant.characterId, quoteRow.characterId),
              eq(mcpCharacterGrant.resource, resource),
              isNull(mcpCharacterGrant.revokedAt),
            ),
          )
          .limit(1);
        if (
          !grantRow ||
          grantRow.expiresAt.getTime() <= now.getTime() ||
          !grantRow.scopes.includes("character:shop:write")
        ) {
          liveStaleReason =
            "A autorização de escrita neste personagem global foi revogada ou expirou.";
          return;
        }

        const [c] = await tx
          .select()
          .from(character)
          .where(
            and(
              eq(character.id, quoteRow.characterId),
              eq(character.ownerId, userId),
              isNull(character.deletedAt),
            ),
          )
          .limit(1);
        if (!c || c.ownerId !== quoteRow.targetOwnerUserId) {
          liveStaleReason = "Personagem global não pertence mais à sua conta ou foi excluído.";
          shouldMarkStaleInDb = true;
          return;
        }

        const currentBuild: CharacterBuild = { ...c.build, id: c.id, ownerId: c.ownerId };
        const currentShopRev = currentBuild.shopRevision ?? 0;
        const drift = validateQuoteAgainstCurrentBuild({
          quoteRow,
          currentBuild,
          currentRevision: currentShopRev,
          currentShopRevision: currentShopRev,
          heroRevision: null,
          policy: DEFAULT_SHOP_POLICY,
          ownerMaxCartCp: null,
        });
        if (!drift.ok) {
          liveStaleReason = drift.reason;
          shouldMarkStaleInDb = drift.stale;
          return;
        }

        activeState = await checkActiveStateForShopTx(tx, {
          contextType: "global",
          characterId: c.id,
        });
      } else if (quoteRow.campaignId) {
        const [grantRow] = await tx
          .select({
            scopes: mcpCampaignHeroGrant.scopes,
            expiresAt: mcpCampaignHeroGrant.expiresAt,
            accessMode: mcpCampaignHeroGrant.accessMode,
          })
          .from(mcpCampaignHeroGrant)
          .where(
            and(
              eq(mcpCampaignHeroGrant.userId, userId),
              eq(mcpCampaignHeroGrant.clientId, quoteRow.clientId),
              eq(mcpCampaignHeroGrant.campaignId, quoteRow.campaignId),
              eq(mcpCampaignHeroGrant.heroId, quoteRow.characterId),
              eq(mcpCampaignHeroGrant.resource, resource),
              isNull(mcpCampaignHeroGrant.revokedAt),
            ),
          )
          .limit(1);

        const [camp] = await tx
          .select()
          .from(gmCampaign)
          .where(eq(gmCampaign.id, quoteRow.campaignId))
          .limit(1);

        if (
          !grantRow ||
          grantRow.expiresAt.getTime() <= now.getTime() ||
          !grantRow.scopes.includes("campaign:shop:write")
        ) {
          liveStaleReason =
            "A autorização de escrita neste herói de campanha foi revogada ou expirou.";
          return;
        }
        if (!camp || camp.status !== "active") {
          liveStaleReason = "Campanha arquivada ou não ativa.";
          return;
        }

        const [member] = await tx
          .select({ role: gmMember.role, status: gmMember.status })
          .from(gmMember)
          .where(
            and(eq(gmMember.campaignId, camp.id), eq(gmMember.userId, userId)),
          )
          .limit(1);
        if (!member || member.status !== "active") {
          liveStaleReason = "Você não é membro ativo desta campanha.";
          return;
        }

        let ownerMaxCartCp: number | null = null;
        if (quoteRow.targetOwnerUserId !== userId) {
          if (member.role !== "gm") {
            liveStaleReason = "Papel de Mestre revogado nesta campanha.";
            return;
          }
          const [perm] = await tx
            .select()
            .from(gmHeroShopPermission)
            .where(
              and(
                eq(gmHeroShopPermission.campaignId, camp.id),
                eq(gmHeroShopPermission.heroId, quoteRow.characterId),
                eq(gmHeroShopPermission.ownerUserId, quoteRow.targetOwnerUserId),
                isNull(gmHeroShopPermission.revokedAt),
              ),
            )
            .limit(1);
          if (!perm || perm.expiresAt.getTime() <= now.getTime() || !perm.allowWrite) {
            liveStaleReason =
              "Permissão explícita do jogador dono do herói foi revogada ou expirou.";
            return;
          }
          ownerMaxCartCp = perm.maxCartGp != null ? perm.maxCartGp * 100 : null;
        }

        const [hero] = await tx
          .select()
          .from(gmHero)
          .where(
            and(
              eq(gmHero.id, quoteRow.characterId),
              eq(gmHero.campaignId, quoteRow.campaignId),
              eq(gmHero.ownerId, quoteRow.targetOwnerUserId),
              eq(gmHero.status, "active"),
              isNull(gmHero.archivedAt),
            ),
          )
          .limit(1);
        if (!hero) {
          liveStaleReason = "Herói não encontrado, arquivado ou com dono alterado nesta campanha.";
          shouldMarkStaleInDb = true;
          return;
        }

        const currentBuild: CharacterBuild = {
          ...hero.build,
          id: hero.id,
          ownerId: hero.ownerId,
        };
        const policy = shopPolicyFromCampaignSettings(camp.settings);
        const drift = validateQuoteAgainstCurrentBuild({
          quoteRow,
          currentBuild,
          currentRevision: hero.revision,
          currentShopRevision: currentBuild.shopRevision ?? 0,
          heroRevision: hero.revision,
          policy,
          ownerMaxCartCp,
        });
        if (!drift.ok) {
          liveStaleReason = drift.reason;
          shouldMarkStaleInDb = drift.stale;
          return;
        }

        activeState = await checkActiveStateForShopTx(tx, {
          contextType: "gm_hero",
          campaignId: camp.id,
          heroId: hero.id,
        });
      }
    });

    // Se houve drift de estado econômico, marca a cotação como stale no banco seguindo Tier 1 -> Tier 2 -> Tier 6
    if (shouldMarkStaleInDb) {
      effectiveStatus = "stale";
      await db.transaction(async (tx) => {
        await lockMcpPrincipalClientTx(tx, userId, quoteRow.clientId);
        if (quoteRow.contextType === "global") {
          await lockGlobalCharacterTx(tx, quoteRow.characterId);
        } else if (quoteRow.campaignId) {
          await lockGmCampaignEconomyTx(tx, quoteRow.campaignId);
        }
        await tx
          .update(mcpShopCartQuote)
          .set({ status: "stale", updatedAt: now })
          .where(
            and(
              eq(mcpShopCartQuote.id, quoteRow.id),
              inArray(mcpShopCartQuote.status, ["pending_approval", "approved"]),
            ),
          );
      });
    }
  }

  return {
    quoteId: quoteRow.id,
    clientId: quoteRow.clientId,
    clientName: quoteRow.clientName,
    contextType: quoteRow.contextType,
    characterId: quoteRow.characterId,
    characterName: quoteRow.characterName,
    campaignId: quoteRow.campaignId,
    campaignTitle,
    actorRole: quoteRow.actorRole,
    expectedRevision: quoteRow.expectedRevision,
    previewHash: quoteRow.previewHash,
    status: effectiveStatus,
    liveStaleReason,
    activeState,
    operations: quoteRow.operationsJson,
    summary: quoteRow.summaryJson,
    approvedAt: quoteRow.approvedAt ? quoteRow.approvedAt.toISOString() : null,
    rejectedAt: quoteRow.rejectedAt ? quoteRow.rejectedAt.toISOString() : null,
    executedAt: quoteRow.executedAt ? quoteRow.executedAt.toISOString() : null,
    executionReceipt: quoteRow.executionReceiptJson,
    expiresAt: quoteRow.expiresAt.toISOString(),
    createdAt: quoteRow.createdAt.toISOString(),
  };
}

export async function resolveShopCartQuoteAsWebUser(input: {
  userId: string;
  email?: string | null;
  quoteId: string;
  action: "approve" | "approve_and_execute" | "reject";
  origin?: string | null;
}): Promise<{
  ok: true;
  quoteId: string;
  status: string;
  approvedAt?: string;
  rejectedAt?: string;
  receipt?: Record<string, unknown>;
}> {
  if (!isMcpEnabled()) {
    throw new GmCampaignError("Copiloto MCP está desligado neste ambiente.", 503);
  }
  if (!isMcpAllowedForUser(input.userId, input.email)) {
    throw new GmCampaignError("Copiloto MCP indisponível para esta conta.", 403);
  }

  const now = new Date();
  const correlationId = randomUUID();
  const resource = getMcpResourceUrl();

  const txOutcome = await db.transaction(async (tx) => {
    // Leitura sem lock apenas para obter chaves imutáveis de roteamento (Tier 1 -> Tier 2)
    const [peek] = await tx
      .select({
        id: mcpShopCartQuote.id,
        clientId: mcpShopCartQuote.clientId,
        contextType: mcpShopCartQuote.contextType,
        characterId: mcpShopCartQuote.characterId,
        campaignId: mcpShopCartQuote.campaignId,
        targetOwnerUserId: mcpShopCartQuote.targetOwnerUserId,
      })
      .from(mcpShopCartQuote)
      .where(
        and(eq(mcpShopCartQuote.id, input.quoteId), eq(mcpShopCartQuote.userId, input.userId)),
      );

    if (!peek) {
      throw new GmCampaignError("Proposta de cesta não encontrada.", 404);
    }

    // Ordem global unificada: Tier 1 (Auth) -> Tier 2 (Target)
    await lockMcpPrincipalClientTx(tx, input.userId, peek.clientId);
    if (peek.contextType === "global") {
      await lockGlobalCharacterTx(tx, peek.characterId);
    } else if (peek.campaignId) {
      await lockGmCampaignEconomyTx(tx, peek.campaignId);
    }

    if (input.action === "reject") {
      // Tier 6: trava e recusa a cotação
      const [quoteRow] = await tx
        .select()
        .from(mcpShopCartQuote)
        .where(
          and(eq(mcpShopCartQuote.id, input.quoteId), eq(mcpShopCartQuote.userId, input.userId)),
        )
        .for("update");
      if (!quoteRow) {
        throw new GmCampaignError("Proposta de cesta não encontrada.", 404);
      }
      if (quoteRow.status === "executed") {
        throw new GmCampaignError("Esta cesta já foi executada e não pode ser recusada.", 409);
      }
      await tx
        .update(mcpShopCartQuote)
        .set({ status: "rejected", rejectedAt: now, updatedAt: now })
        .where(eq(mcpShopCartQuote.id, quoteRow.id));
      await writeCopilotAuditLogTx(tx, {
        correlationId,
        userId: input.userId,
        clientId: quoteRow.clientId,
        campaignId: quoteRow.campaignId,
        action: "shop_cart_quote.rejected",
        origin: input.origin,
        resourceId: quoteRow.characterId,
        outcome: "ok",
      });
      return {
        kind: "done" as const,
        response: {
          ok: true as const,
          quoteId: quoteRow.id,
          status: "rejected",
          rejectedAt: now.toISOString(),
        },
      };
    }

    // Tier 3: valida cliente + consentimento OAuth (FOR SHARE) com escopo vigente
    const [clientRow] = await tx
      .select({ disabled: oauthClient.disabled })
      .from(oauthClient)
      .where(eq(oauthClient.clientId, peek.clientId));
    if (!clientRow || clientRow.disabled) {
      throw new GmCampaignError("Conexão do cliente MCP revogada ou desabilitada.", 403);
    }
    const [consentRow] = await tx
      .select({ scopes: oauthConsent.scopes })
      .from(oauthConsent)
      .where(
        and(
          eq(oauthConsent.userId, input.userId),
          eq(oauthConsent.clientId, peek.clientId),
        ),
      )
      .for("share");
    if (!consentRow) {
      throw new GmCampaignError("Consentimento OAuth revogado.", 403);
    }
    const requiredScope =
      peek.contextType === "global" ? "character:shop:write" : "campaign:shop:write";
    if (!(consentRow.scopes ?? []).includes(requiredScope)) {
      throw new GmCampaignError(
        `O consentimento OAuth atual não inclui "${requiredScope}".`,
        403,
      );
    }

    // Tier 4 (+ Tier 5 para gm_hero de jogador): valida grant e permissão ANTES de Tier 6/7
    let targetCamp: typeof gmCampaign.$inferSelect | null = null;
    let ownerMaxCartCp: number | null = null;

    if (peek.contextType === "global") {
      const [g] = await tx
        .select()
        .from(mcpCharacterGrant)
        .where(
          and(
            eq(mcpCharacterGrant.userId, input.userId),
            eq(mcpCharacterGrant.clientId, peek.clientId),
            eq(mcpCharacterGrant.characterId, peek.characterId),
            eq(mcpCharacterGrant.resource, resource),
            isNull(mcpCharacterGrant.revokedAt),
          ),
        )
        .for("update");
      if (
        !g ||
        g.expiresAt.getTime() <= now.getTime() ||
        !g.scopes.includes("character:shop:write")
      ) {
        throw new GmCampaignError(
          "A autorização de escrita neste personagem global foi revogada ou expirou.",
          403,
        );
      }
    } else {
      if (!peek.campaignId) {
        throw new GmCampaignError("campaignId ausente na cotação de herói.", 400);
      }
      const [g] = await tx
        .select()
        .from(mcpCampaignHeroGrant)
        .where(
          and(
            eq(mcpCampaignHeroGrant.userId, input.userId),
            eq(mcpCampaignHeroGrant.clientId, peek.clientId),
            eq(mcpCampaignHeroGrant.campaignId, peek.campaignId),
            eq(mcpCampaignHeroGrant.heroId, peek.characterId),
            eq(mcpCampaignHeroGrant.resource, resource),
            isNull(mcpCampaignHeroGrant.revokedAt),
          ),
        )
        .for("update");
      if (
        !g ||
        g.expiresAt.getTime() <= now.getTime() ||
        !g.scopes.includes("campaign:shop:write")
      ) {
        throw new GmCampaignError(
          "A autorização de escrita neste herói de campanha foi revogada ou expirou.",
          403,
        );
      }
      const [camp] = await tx
        .select()
        .from(gmCampaign)
        .where(eq(gmCampaign.id, peek.campaignId));
      if (!camp || camp.status !== "active") {
        throw new GmCampaignError("Campanha não ativa ou arquivada.", 403);
      }
      const [member] = await tx
        .select({ role: gmMember.role, status: gmMember.status })
        .from(gmMember)
        .where(
          and(eq(gmMember.campaignId, camp.id), eq(gmMember.userId, input.userId)),
        )
        .for("share");
      if (!member || member.status !== "active") {
        throw new GmCampaignError("Você não é membro ativo desta campanha.", 403);
      }
      if (peek.targetOwnerUserId !== input.userId) {
        if (member.role !== "gm") {
          throw new GmCampaignError("Papel de Mestre revogado nesta campanha.", 403);
        }
        // Tier 5: gm_hero_shop_permission
        const [perm] = await tx
          .select()
          .from(gmHeroShopPermission)
          .where(
            and(
              eq(gmHeroShopPermission.campaignId, camp.id),
              eq(gmHeroShopPermission.heroId, peek.characterId),
              eq(gmHeroShopPermission.ownerUserId, peek.targetOwnerUserId),
              isNull(gmHeroShopPermission.revokedAt),
            ),
          )
          .orderBy(gmHeroShopPermission.id)
          .for("share");
        if (!perm || perm.expiresAt.getTime() <= now.getTime() || !perm.allowWrite) {
          throw new GmCampaignError(
            "Permissão explícita do jogador dono do herói foi revogada ou expirou.",
            403,
          );
        }
        ownerMaxCartCp = perm.maxCartGp != null ? perm.maxCartGp * 100 : null;
      }
      targetCamp = camp;
    }

    // Tier 6: trava a cotação em ordem unificada
    const [quoteRow] = await tx
      .select()
      .from(mcpShopCartQuote)
      .where(
        and(eq(mcpShopCartQuote.id, input.quoteId), eq(mcpShopCartQuote.userId, input.userId)),
      )
      .for("update");
    if (!quoteRow) {
      throw new GmCampaignError("Proposta de cesta não encontrada.", 404);
    }

    await assertWebQuoteVisibility(tx, input.userId, quoteRow);

    if (quoteRow.status === "executed" && quoteRow.executionReceiptJson) {
      return {
        kind: "done" as const,
        response: {
          ok: true as const,
          quoteId: quoteRow.id,
          status: "executed",
          receipt: quoteRow.executionReceiptJson,
        },
      };
    }
    if (quoteRow.status === "rejected" || quoteRow.status === "stale") {
      throw new GmCampaignError(
        "Esta proposta de cesta já foi encerrada ou ficou obsoleta. Peça uma nova prévia.",
        409,
      );
    }
    if (quoteRow.expiresAt.getTime() <= now.getTime() || quoteRow.status === "expired") {
      await tx
        .update(mcpShopCartQuote)
        .set({ status: "expired", updatedAt: now })
        .where(eq(mcpShopCartQuote.id, quoteRow.id));
      return {
        kind: "stale" as const,
        message: "Esta proposta de cesta expirou. Peça uma nova prévia.",
      };
    }

    // Tier 7: trava personagem global ou gm_hero e revalida estado econômico INTEGRAL antes de aprovar OU executar
    let targetGlobal: typeof character.$inferSelect | null = null;
    let targetHero: typeof gmHero.$inferSelect | null = null;

    if (quoteRow.contextType === "global") {
      const [c] = await tx
        .select()
        .from(character)
        .where(
          and(
            eq(character.id, quoteRow.characterId),
            eq(character.ownerId, input.userId),
            isNull(character.deletedAt),
          ),
        )
        .for("update");
      if (!c || c.ownerId !== quoteRow.targetOwnerUserId) {
        throw new GmCampaignError("Personagem global indisponível ou pertence a outra conta.", 403);
      }
      targetGlobal = c;

      const activeState = await checkActiveStateForShopTx(tx, {
        contextType: "global",
        characterId: c.id,
      });
      if (!activeState.canModifyNow) {
        throw new GmCampaignError(
          activeState.blockedReason ?? "Personagem em estado ativo; aguarde checkpoint seguro.",
          409,
        );
      }

      const currentBuild: CharacterBuild = { ...c.build, id: c.id, ownerId: c.ownerId };
      const currentShopRev = currentBuild.shopRevision ?? 0;
      const drift = validateQuoteAgainstCurrentBuild({
        quoteRow,
        currentBuild,
        currentRevision: currentShopRev,
        currentShopRevision: currentShopRev,
        heroRevision: null,
        policy: DEFAULT_SHOP_POLICY,
        ownerMaxCartCp: null,
      });
      if (!drift.ok) {
        if (drift.stale) {
          await tx
            .update(mcpShopCartQuote)
            .set({ status: "stale", updatedAt: now })
            .where(eq(mcpShopCartQuote.id, quoteRow.id));
          return {
            kind: "stale" as const,
            message: drift.reason,
            currentRevision: drift.currentRevision,
          };
        }
        throw drift.domainError ?? new GmCampaignError(drift.reason, 400);
      }
    } else {
      const [hero] = await tx
        .select()
        .from(gmHero)
        .where(
          and(
            eq(gmHero.id, quoteRow.characterId),
            eq(gmHero.campaignId, targetCamp!.id),
            eq(gmHero.ownerId, quoteRow.targetOwnerUserId),
            eq(gmHero.status, "active"),
            isNull(gmHero.archivedAt),
          ),
        )
        .for("update");
      if (!hero) {
        await tx
          .update(mcpShopCartQuote)
          .set({ status: "stale", updatedAt: now })
          .where(eq(mcpShopCartQuote.id, quoteRow.id));
        return {
          kind: "stale" as const,
          message: "Herói indisponível, arquivado ou com dono alterado. Gere uma nova prévia.",
        };
      }
      targetHero = hero;

      const activeState = await checkActiveStateForShopTx(tx, {
        contextType: "gm_hero",
        campaignId: targetCamp!.id,
        heroId: hero.id,
      });
      if (!activeState.canModifyNow) {
        throw new GmCampaignError(
          activeState.blockedReason ?? "Campanha com sessão/combate ativo; aguarde checkpoint seguro.",
          409,
        );
      }

      const currentBuild: CharacterBuild = {
        ...hero.build,
        id: hero.id,
        ownerId: hero.ownerId,
      };
      const policy = shopPolicyFromCampaignSettings(targetCamp!.settings);
      const drift = validateQuoteAgainstCurrentBuild({
        quoteRow,
        currentBuild,
        currentRevision: hero.revision,
        currentShopRevision: currentBuild.shopRevision ?? 0,
        heroRevision: hero.revision,
        policy,
        ownerMaxCartCp,
      });
      if (!drift.ok) {
        if (drift.stale) {
          await tx
            .update(mcpShopCartQuote)
            .set({ status: "stale", updatedAt: now })
            .where(eq(mcpShopCartQuote.id, quoteRow.id));
          return {
            kind: "stale" as const,
            message: drift.reason,
            currentRevision: drift.currentRevision,
          };
        }
        throw drift.domainError ?? new GmCampaignError(drift.reason, 400);
      }
    }

    // Marca aprovação verificável pelo usuário autenticado na sessão web!
    await tx
      .update(mcpShopCartQuote)
      .set({
        status: "approved",
        approvedByUserId: input.userId,
        approvedAt: now,
        updatedAt: now,
      })
      .where(eq(mcpShopCartQuote.id, quoteRow.id));

    await writeCopilotAuditLogTx(tx, {
      correlationId,
      userId: input.userId,
      clientId: quoteRow.clientId,
      campaignId: quoteRow.campaignId,
      action: "shop_cart_quote.approved",
      origin: input.origin,
      resourceId: quoteRow.characterId,
      outcome: "ok",
    });

    if (input.action === "approve") {
      return {
        kind: "done" as const,
        response: {
          ok: true as const,
          quoteId: quoteRow.id,
          status: "approved",
          approvedAt: now.toISOString(),
        },
      };
    }

    // approve_and_execute: executa atomicamente na mesma transação sob os mesmos locks!
    const refreshedQuote: typeof mcpShopCartQuote.$inferSelect = {
      ...quoteRow,
      status: "approved",
      approvedByUserId: input.userId,
      approvedAt: now,
    };

    const coreRes = await executeApprovedQuoteCoreTx(tx, {
      quoteRow: refreshedQuote,
      actingUserId: input.userId,
      idempotencyKey: `web-approve:${quoteRow.id}`,
      auditAction: "shop_cart_quote.approved_and_executed",
      correlationId,
      origin: input.origin ?? null,
      ownerMaxCartCp,
      target:
        quoteRow.contextType === "global"
          ? { contextType: "global", charRow: targetGlobal! }
          : { contextType: "gm_hero", campRow: targetCamp!, heroRow: targetHero! },
    });

    if (coreRes.kind === "stale") {
      return {
        kind: "stale" as const,
        message: coreRes.message,
        currentRevision: coreRes.currentRevision,
      };
    }

    return {
      kind: "done" as const,
      response: {
        ok: true as const,
        quoteId: quoteRow.id,
        status: "executed",
        approvedAt: now.toISOString(),
        receipt: coreRes.receipt,
      },
    };
  });

  if (txOutcome.kind === "stale") {
    throw new GmCampaignError(txOutcome.message, 409, txOutcome.currentRevision);
  }
  return txOutcome.response;
}

export function isItemCampaignArtifact(inst: InventoryItemInstance): boolean {
  return isCampaignArtifactInstance(inst);
}
