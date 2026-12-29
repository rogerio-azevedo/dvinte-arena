import {BRILLIANT_ENERGY_PROPERTY_ID} from "@/lib/data/compendium/weapon-v10-eligibility";
import { BANE_PROPERTY_ID, BaneDesignationSchema, validateBaneConfiguration } from "@/lib/data/compendium/bane-designation";
import { parseLegacyComposedId } from "@/lib/data/compendium/aliases";
import crypto from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { hydrateLegacyInventory } from "@/lib/data/compendium/adapters";
import {
  composeProtection,
  composeScroll,
  composeWeapon,
  type ComposedProtectionResult,
  type ComposedScrollResult,
  type ComposedWeaponResult,
} from "@/lib/data/compendium/compose";
import { COMPENDIUM_RULES_VERSION } from "@/lib/data/compendium/legal";
import {
  findCompendiumEntry,
  resolveComposedProtectionById,
  resolveComposedWeaponById,
} from "@/lib/data/compendium/query";
import {
  SpecialMaterialIdSchema,
  type ArmorEntry,
  type CompendiumEntry,
  type EconomyLedgerEntry,
  type EquipmentAbilityEntry,
  type InventoryItemInstance,
  type ResolvedInstanceSnapshot,
  type ShieldEntry,
  type SpellEntry,
  type WeaponEntry,
} from "@/lib/data/compendium/schema";
import { getEquipmentAbilityShard } from "@/lib/data/compendium/shards";
import { db } from "@/lib/db/client";
import { character, gmCampaign, gmHero, gmMember } from "@/lib/db/schema";
import { isSandboxInstanceId } from "@/lib/game/arena-sandbox";
import type { GmCampaignSettings } from "@/lib/game/gm-campaign/types";
import { isCampaignArtifactInstance } from "@/lib/game/gm-campaign/artifacts";
import { withoutOne } from "@/lib/game/inventory";
import {
  ARMOR_DRAGONSHAPE_INTEGRATED_SUPPORT,
  buildArmorOfDragonshapeResolvedSnapshot,
  parseArmorOfDragonshapeItemId,
} from "@/lib/rules/armor-dragonshape";
import { getCanonicalDiamondCatalogItem } from "@/lib/rules/spells/p5-resurrection";
import type { CharacterBuild } from "@/lib/rules/types";
import {
  findWildingClaspBindingByClasp,
  findWildShapeSupplementCompendiumEntry,
  isAmuletOfMightyFistsId,
  reconcileWildingClaspBindings,
  WILD_PROPERTY_ID,
} from "@/lib/rules/wild-shape-equipment";
import { logArenaSandboxEvent } from "./arena-sandbox/telemetry";
import { ownsCharacter } from "./character-owner";
import { lockGlobalCharacterTx } from "./economy-locks";
import { writeBuildAndSnapshot } from "./owned-build";

const MAX_PROCESSED_KEYS = 50;
const MAX_LEDGER_ENTRIES = 80;

export const EconomyCommandSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("buy"),
    itemId: z.string().min(1),
    quantity: z.number().int().min(1).max(50).default(1),
    campaignId: z.string().min(1).max(100).optional(),
    idempotencyKey: z.string().min(1).max(120).optional(),
    expectedRevision: z.number().int().min(0).optional(),
  }),
  z.object({
    action: z.literal("compose-buy"),
    baseId: z.string().min(1),
    masterwork: z.boolean().default(false),
    materialId: SpecialMaterialIdSchema.optional(),
    enhancement: z.number().int().min(0).max(5).default(0),
    specialAbilityIds: z.array(z.string().min(1)).max(8).default([]),
    baneDesignation: BaneDesignationSchema.optional(),
    campaignId: z.string().min(1).max(100).optional(),
    idempotencyKey: z.string().min(1).max(120).optional(),
    expectedRevision: z.number().int().min(0).optional(),
  }),
  z.object({
    action: z.literal("scroll-buy"),
    spellId: z.string().min(1),
    tradition: z.enum(["arcane", "divine"]),
    spellLevel: z.number().int().min(0).max(9).optional(),
    casterLevel: z.number().int().min(1).max(20).optional(),
    campaignId: z.string().min(1).max(100).optional(),
    idempotencyKey: z.string().min(1).max(120).optional(),
    expectedRevision: z.number().int().min(0).optional(),
  }),
  z.object({
    action: z.literal("sell"),
    instanceId: z.string().min(1).optional(),
    itemId: z.string().min(1).optional(),
    campaignId: z.string().min(1).max(100).optional(),
    idempotencyKey: z.string().min(1).max(120).optional(),
    expectedRevision: z.number().int().min(0).optional(),
  }),
  z.object({
    action: z.literal("consume"),
    instanceId: z.string().min(1).optional(),
    itemId: z.string().min(1).optional(),
    campaignId: z.string().min(1).max(100).optional(),
    idempotencyKey: z.string().min(1).max(120).optional(),
    expectedRevision: z.number().int().min(0).optional(),
  }),
]);
export type EconomyCommand = z.infer<typeof EconomyCommandSchema>;

export interface ShopPolicy {
  /** Se false, bloqueia compras e vendas de loja (consumo segue liberado). */
  shopEnabled?: boolean;
  /** Fração de revenda para itens comuns/mágicos (padrão SRD 3.5: 0.5). Mercadorias de troca sempre 1.0. */
  resaleRatio: number;
  /** Permite compra em modo livre/arena; campanhas com mestre podem restringir itens específicos. */
  blockedItemIds?: ReadonlySet<string>;
  /** Limite opcional de preço por item em PC (ex.: limite de cidade em campanha). */
  maxItemPriceCp?: number;
  /** Permite comprar itens mágicos na loja. */
  allowMagicItems?: boolean;
  /** Permite comprar pergaminhos na loja. */
  allowScrolls?: boolean;
  /** Permite encomendar equipamentos compostos (forja mágica/obra-prima). */
  allowCustomForge?: boolean;
}

export const DEFAULT_SHOP_POLICY: ShopPolicy = {
  shopEnabled: true,
  resaleRatio: 0.5,
  allowMagicItems: true,
  allowScrolls: true,
  allowCustomForge: true,
};

/** Converte as configurações de loja de uma campanha da Mesa para `ShopPolicy` server-side. */
export function shopPolicyFromCampaignSettings(
  settings?: GmCampaignSettings | null,
): ShopPolicy {
  const sp = settings?.shopPolicy;
  if (!sp) return DEFAULT_SHOP_POLICY;
  return {
    shopEnabled: sp.shopEnabled,
    resaleRatio: Math.max(0, Math.min(1, sp.resaleRatio)),
    allowMagicItems: sp.allowMagicItems,
    allowScrolls: sp.allowScrolls,
    allowCustomForge: sp.allowCustomForge,
    ...(sp.maxItemPriceGp != null && sp.maxItemPriceGp > 0
      ? { maxItemPriceCp: sp.maxItemPriceGp * 100 }
      : {}),
    ...(sp.blockedItemIds.length > 0
      ? { blockedItemIds: new Set(sp.blockedItemIds) }
      : {}),
  };
}

export type EconomyResult =
  | {
      ok: true;
      build: CharacterBuild;
      replayed: boolean;
      ledgerEntry?: EconomyLedgerEntry;
    }
  | {
      ok: false;
      error: string;
      status: number;
    };

let abilityMapCache: ReadonlyMap<string, EquipmentAbilityEntry> | null = null;
function getAbilityMap(): ReadonlyMap<string, EquipmentAbilityEntry> {
  abilityMapCache ??= new Map(getEquipmentAbilityShard().map((a) => [a.id, a]));
  return abilityMapCache;
}

function makeInstanceId(prefix: string): string {
  return `${prefix}:${crypto.randomUUID().slice(0, 12)}`;
}

function snapshotFromWeapon(entry: WeaponEntry, composed?: ComposedWeaponResult): ResolvedInstanceSnapshot {
  const damageMedium = entry.damageBySize.medium?.split("/")[0] ?? "1d4";
  const damageSmall = entry.damageBySize.small?.split("/")[0] ?? damageMedium;
  const priceCp = composed
    ? composed.totalPriceCp
    : entry.price.kind === "priced"
      ? entry.price.amountCp
      : null;
  return {
    namePt: composed ? composed.namePt : entry.namePt,
    slot: "weapon",
    summaryPt: composed
      ? `${damageMedium}, ${entry.attackKind === "ranged" ? "distância" : "corpo a corpo"}${composed.notesPt.length ? ` · ${composed.notesPt.join("; ")}` : ""}.`
      : entry.summaryPt,
    magical: composed ? composed.magical : false,
    priceCp,
    weightLb: composed ? composed.weightLb : entry.weightLb,
    // A weapon can be usable with its basic enhancement while special properties remain partial.
    support: composed&&parseLegacyComposedId(composed.composedId)?.specialAbilityIds.length ? "partial" : entry.support,
    bonuses: composed ? composed.bonuses : entry.bonuses,
    baseId: entry.id,
    twoHanded: entry.properties.twoHanded,
    proficiency: entry.proficiency,
    weaponStats: {
      kind: entry.attackKind,
      damageMedium,
      damageSmall,
      damageType: entry.damageTypes[0] ?? "bludgeoning",
      critRange: entry.critRange,
      critMultiplier: entry.critMultiplier,
      rangeIncrement: entry.rangeIncrementFeet,
      ...(entry.properties.light ? { light: true } : {}),
      ...(entry.properties.finesse ? { finesse: true } : {}),
      ...(entry.properties.crossbow ? { crossbow: true } : {}),
    },
  };
}

function snapshotFromArmorOrShield(
  entry: ArmorEntry | ShieldEntry,
  composed?: ComposedProtectionResult,
): ResolvedInstanceSnapshot {
  const isShield = entry.kind === "shield";
  const priceCp = composed
    ? composed.totalPriceCp
    : entry.price.kind === "priced"
      ? entry.price.amountCp
      : null;
  const armorKind: ResolvedInstanceSnapshot["armorKind"] = isShield
    ? "shield"
    : composed && composed.effectiveCategory !== "buckler" && composed.effectiveCategory !== "tower"
      ? composed.effectiveCategory
      : entry.armorCategory;
  const hasWild = Boolean(composed?.composedId.includes(`ab-${WILD_PROPERTY_ID}`));
  return {
    namePt: composed ? composed.namePt : entry.namePt,
    slot: isShield ? "shield" : "armor",
    summaryPt: composed
      ? `+${composed.armorOrShieldBonus} de ${isShield ? "escudo" : "armadura"} na CA${composed.notesPt.length ? ` · ${composed.notesPt.join("; ")}` : ""}.`
      : entry.summaryPt,
    magical: composed ? composed.magical : false,
    priceCp,
    weightLb: composed ? composed.weightLb : entry.weightLb,
    support: hasWild ? "automated" : entry.support,
    bonuses: composed ? composed.bonuses : entry.bonuses,
    baseId: entry.id,
    armorKind,
    armorStats: {
      // Guarda apenas o bônus base da peça; o aprimoramento mágico vai em `bonuses` sem duplicar na CA.
      armorBonus: isShield ? entry.shieldBonus : entry.armorBonus,
      maxDex: composed ? composed.maxDex : entry.maxDex,
      checkPenalty: composed ? composed.checkPenalty : entry.checkPenalty,
      spellFailure: composed ? composed.spellFailure : entry.spellFailure,
    },
  };
}

function snapshotFromCompendiumEntry(entry: CompendiumEntry): ResolvedInstanceSnapshot | null {
  if (entry.kind === "weapon") return snapshotFromWeapon(entry);
  if (entry.kind === "armor" || entry.kind === "shield") return snapshotFromArmorOrShield(entry);
  if (entry.kind === "goods") {
    return {
      namePt: entry.namePt,
      slot: "goods",
      summaryPt: entry.summaryPt,
      magical: false,
      priceCp: entry.price.kind === "priced" ? entry.price.amountCp : null,
      weightLb: entry.weightLb,
      support: entry.support,
      bonuses: entry.bonuses,
      tradeGood: entry.category === "trade-good",
      consumable:
        entry.category === "special-substance" ||
        entry.category === "food-lodging" ||
        entry.uses !== undefined,
    };
  }
  if (entry.kind === "potion") {
    return {
      namePt: entry.namePt,
      slot: "consumable",
      summaryPt: entry.summaryPt,
      magical: true,
      priceCp: entry.price.kind === "priced" ? entry.price.amountCp : null,
      weightLb: entry.weightLb,
      support: entry.support,
      bonuses: entry.bonuses,
      consumable: true,
    };
  }
  if (entry.kind === "magic-item") {
    const dragonshapeColor = parseArmorOfDragonshapeItemId(entry.id);
    if (dragonshapeColor) {
      return buildArmorOfDragonshapeResolvedSnapshot(dragonshapeColor, {
        support: ARMOR_DRAGONSHAPE_INTEGRATED_SUPPORT,
      });
    }
    return {
      namePt: entry.namePt,
      slot: entry.slot,
      summaryPt: entry.summaryPt,
      magical: true,
      priceCp: entry.price.kind === "priced" ? entry.price.amountCp : null,
      weightLb: entry.weightLb,
      support: isAmuletOfMightyFistsId(entry.id) ? "automated" : entry.support,
      bonuses: entry.bonuses,
      ...(entry.baseId ? { baseId: entry.baseId } : {}),
      consumable:
        entry.category === "wand" ||
        entry.category === "staff" ||
        entry.category === "scroll" ||
        entry.maxCharges !== undefined,
    };
  }
  return null;
}

function resolveCommercialItem(itemId: string):
  | {
      ok: true;
      canonicalId: string;
      namePt: string;
      unitPriceCp: number;
      maxCharges?: number;
      composition?: InventoryItemInstance["composition"];
      resolved: ResolvedInstanceSnapshot;
    }
  | { ok: false; error: string } {
  const direct = findCompendiumEntry(itemId) ?? findWildShapeSupplementCompendiumEntry(itemId);
  if (direct) {
    if (
      direct.kind !== "weapon" &&
      direct.kind !== "armor" &&
      direct.kind !== "shield" &&
      direct.kind !== "goods" &&
      direct.kind !== "potion" &&
      direct.kind !== "magic-item"
    ) {
      return {
        ok: false,
        error:
          direct.kind === "spell"
            ? "Magias não são compradas como mercadoria. Compre um pergaminho ou aprenda no grimório."
            : `${direct.namePt} é uma entrada de referência (${direct.kind}) e não pode ser comprada na loja.`,
      };
    }
    if (direct.price.kind !== "priced") {
      return {
        ok: false,
        error: `${direct.namePt} não está à venda: ${direct.price.reasonPt}`,
      };
    }
    const resolved = snapshotFromCompendiumEntry(direct);
    if (!resolved) return { ok: false, error: `Item não comercializável: ${itemId}` };
    const maxCharges =
      direct.kind === "magic-item"
        ? direct.maxCharges
        : direct.kind === "potion"
          ? 1
          : direct.kind === "goods"
            ? direct.uses
            : undefined;
    return {
      ok: true,
      canonicalId: direct.id,
      namePt: direct.namePt,
      unitPriceCp: direct.price.amountCp,
      ...(maxCharges !== undefined ? { maxCharges } : {}),
      resolved,
    };
  }

  // Componentes materiais físicos canônicos (diamantes e pó de diamante — Decisão D1, mercadorias de troca 100%)
  const canonicalDiamond = getCanonicalDiamondCatalogItem(itemId);
  if (canonicalDiamond) {
    return {
      ok: true,
      canonicalId: canonicalDiamond.itemId,
      namePt: canonicalDiamond.namePt,
      unitPriceCp: canonicalDiamond.priceCp,
      resolved: {
        namePt: canonicalDiamond.namePt,
        slot: "goods",
        summaryPt: canonicalDiamond.summaryPt,
        magical: false,
        priceCp: canonicalDiamond.priceCp,
        weightLb: 0,
        support: "automated",
        bonuses: [],
        baseId: canonicalDiamond.itemId,
        tradeGood: true,
        consumable: true,
      },
    };
  }

  // Aceita também IDs legados compostos (mw-*, plus1-*..plus5-*)
  const composedWeapon = resolveComposedWeaponById(itemId);
  if (composedWeapon) {
    const base = findCompendiumEntry(composedWeapon.baseId, "weapon") as WeaponEntry | null;
    if (!base) return { ok: false, error: `Arma base desconhecida: ${composedWeapon.baseId}` };
    return {
      ok: true,
      canonicalId: composedWeapon.composedId,
      namePt: composedWeapon.namePt,
      unitPriceCp: composedWeapon.totalPriceCp,
      composition: {
        baseId: composedWeapon.baseId,
        masterwork: composedWeapon.masterwork,
        ...(composedWeapon.materialId ? { materialId: composedWeapon.materialId } : {}),
        enhancement: composedWeapon.enhancement,
        specialAbilityIds: [],
      },
      resolved: snapshotFromWeapon(base, composedWeapon),
    };
  }

  const composedProtection = resolveComposedProtectionById(itemId);
  if (composedProtection) {
    const base =
      (findCompendiumEntry(composedProtection.baseId, "armor") as ArmorEntry | null) ??
      (findCompendiumEntry(composedProtection.baseId, "shield") as ShieldEntry | null);
    if (!base) return { ok: false, error: `Proteção base desconhecida: ${composedProtection.baseId}` };
    return {
      ok: true,
      canonicalId: composedProtection.composedId,
      namePt: composedProtection.namePt,
      unitPriceCp: composedProtection.totalPriceCp,
      composition: {
        baseId: composedProtection.baseId,
        masterwork: composedProtection.masterwork,
        ...(composedProtection.materialId ? { materialId: composedProtection.materialId } : {}),
        enhancement: composedProtection.enhancement,
        specialAbilityIds: [],
      },
      resolved: snapshotFromArmorOrShield(base, composedProtection),
    };
  }

  return { ok: false, error: `Item desconhecido no compêndio: ${itemId}` };
}

const ARCANE_LISTS = ["wizard", "sorcerer", "bard", "assassin"];
const DIVINE_LISTS = ["cleric", "druid", "paladin", "ranger", "blackguard"];

function resolveScrollSpellLevel(
  spell: SpellEntry,
  tradition: "arcane" | "divine",
  requestedLevel?: number,
): number {
  if (requestedLevel !== undefined) return requestedLevel;
  const preferred = tradition === "arcane" ? ARCANE_LISTS : DIVINE_LISTS;
  for (const list of preferred) {
    if (spell.levelsByList[list] !== undefined) return spell.levelsByList[list]!;
  }
  if (tradition === "divine") {
    for (const [key, lvl] of Object.entries(spell.levelsByList)) {
      if (key.startsWith("domain:")) return lvl;
    }
  }
  throw new Error(
    `${spell.namePt} não pertence à tradição ${tradition === "arcane" ? "arcana" : "divina"}.`,
  );
}

function ensureInstances(build: CharacterBuild): InventoryItemInstance[] {
  if (build.inventoryInstances) return [...build.inventoryInstances];
  return hydrateLegacyInventory(build, build.rulesVersion ?? COMPENDIUM_RULES_VERSION);
}

function appendLedger(
  build: CharacterBuild,
  entry: EconomyLedgerEntry,
  idempotencyKey?: string,
): Pick<CharacterBuild, "shopRevision" | "processedEconomyKeys" | "economyLog" | "rulesVersion"> {
  const nextKeys = idempotencyKey
    ? [...(build.processedEconomyKeys ?? []), idempotencyKey].slice(-MAX_PROCESSED_KEYS)
    : build.processedEconomyKeys;
  const nextLog = [...(build.economyLog ?? []), entry].slice(-MAX_LEDGER_ENTRIES);
  return {
    shopRevision: (build.shopRevision ?? 0) + 1,
    ...(nextKeys ? { processedEconomyKeys: nextKeys } : {}),
    economyLog: nextLog,
    rulesVersion: build.rulesVersion ?? COMPENDIUM_RULES_VERSION,
  };
}

/**
 * Executa uma transação econômica de forma pura e 100% determinística (fonte de autoridade do servidor).
 * Recalcula todos os preços no servidor a partir do compêndio canônico SRD 3.5.
 */
export function applyEconomyCommand(
  current: CharacterBuild,
  command: EconomyCommand,
  policy: ShopPolicy = DEFAULT_SHOP_POLICY,
): EconomyResult {
  // 1. Idempotência: replay da mesma chave nunca debita nem duplica duas vezes.
  if (
    command.idempotencyKey &&
    current.processedEconomyKeys?.includes(command.idempotencyKey)
  ) {
    const priorEntry = [...(current.economyLog ?? [])]
      .reverse()
      .find((entry) => entry.idempotencyKey === command.idempotencyKey);
    return {
      ok: true,
      build: current,
      replayed: true,
      ...(priorEntry ? { ledgerEntry: priorEntry } : {}),
    };
  }

  // 2. Controle otimista de concorrência (evita corrida entre abas/requisições).
  const currentRevision = current.shopRevision ?? 0;
  if (command.expectedRevision !== undefined && command.expectedRevision !== currentRevision) {
    return {
      ok: false,
      error: "A ficha foi alterada em outra operação. Atualize e tente novamente.",
      status: 409,
    };
  }

  const currentGoldCp = current.goldCp ?? 0;
  const nowIso = new Date().toISOString();
  const rulesVersion = current.rulesVersion ?? COMPENDIUM_RULES_VERSION;

  if (policy.shopEnabled === false && command.action !== "consume") {
    return {
      ok: false,
      error: "A loja está fechada pela política atual desta campanha.",
      status: 403,
    };
  }

  // --- COMPRA PADRÃO ---
  if (command.action === "buy") {
    if(parseLegacyComposedId(command.itemId)?.specialAbilityIds.some(id=>id==="ability-weap-vicious"||id==="ability-weap-disruption"))
      return {ok:false,error:"Encomende armas Vicious/Disruption pela forja.",status:400};
    if(parseLegacyComposedId(command.itemId)?.specialAbilityIds.includes(BRILLIANT_ENERGY_PROPERTY_ID))
      return {ok:false,error:"Encomende armas de Energia Brilhante pela forja.",status:400};
    const resolved = resolveCommercialItem(command.itemId);
    if (!resolved.ok) return { ok: false, error: resolved.error, status: 400 };
    if(parseLegacyComposedId(command.itemId)?.specialAbilityIds.includes(BANE_PROPERTY_ID))
      return {ok:false,error:"Encomende armas Bane pela forja com designação explícita.",status:400};

    if (policy.allowMagicItems === false && resolved.resolved.magical) {
      return {
        ok: false,
        error: "Itens mágicos não estão disponíveis na loja desta campanha.",
        status: 403,
      };
    }
    if (policy.blockedItemIds?.has(resolved.canonicalId)) {
      return {
        ok: false,
        error: `${resolved.namePt} está restrito pela política de loja desta campanha.`,
        status: 403,
      };
    }
    if (policy.maxItemPriceCp !== undefined && resolved.unitPriceCp > policy.maxItemPriceCp) {
      return {
        ok: false,
        error: `${resolved.namePt} excede o limite de preço disponível nesta localidade.`,
        status: 400,
      };
    }

    const totalCostCp = resolved.unitPriceCp * command.quantity;
    if (totalCostCp > currentGoldCp) {
      return { ok: false, error: "Ouro insuficiente para concluir esta compra.", status: 400 };
    }

    const nextGoldCp = currentGoldCp - totalCostCp;
    const instances = ensureInstances(current);
    const nextBag = [...(current.bag ?? [])];
    let firstInstanceId: string | undefined;

    for (let i = 0; i < command.quantity; i += 1) {
      const instanceId = makeInstanceId("shop");
      if (!firstInstanceId) firstInstanceId = instanceId;
      instances.push({
        instanceId,
        itemId: resolved.canonicalId,
        quantity: 1,
        ...(resolved.maxCharges !== undefined
          ? { charges: resolved.maxCharges, maxCharges: resolved.maxCharges }
          : {}),
        ...(resolved.composition ? { composition: resolved.composition } : {}),
        identified: true,
        paidCp: resolved.unitPriceCp,
        origin: "shop",
        rulesVersion,
        resolved: resolved.resolved,
      });
      nextBag.push(resolved.canonicalId);
    }

    const ledgerEntry: EconomyLedgerEntry = {
      txId: makeInstanceId("tx"),
      at: nowIso,
      kind: "buy",
      itemId: resolved.canonicalId,
      ...(firstInstanceId ? { instanceId: firstInstanceId } : {}),
      labelPt:
        command.quantity > 1 ? `${resolved.namePt} ×${command.quantity}` : resolved.namePt,
      quantity: command.quantity,
      deltaCp: -totalCostCp,
      balanceAfterCp: nextGoldCp,
      ...(command.idempotencyKey ? { idempotencyKey: command.idempotencyKey } : {}),
    };

    return {
      ok: true,
      replayed: false,
      ledgerEntry,
      build: {
        ...current,
        goldCp: nextGoldCp,
        bag: nextBag,
        inventoryInstances: instances,
        ...appendLedger(current, ledgerEntry, command.idempotencyKey),
      },
    };
  }

  // --- COMPRA DE EQUIPAMENTO COMPOSTO (FORJA DETERMINÍSTICA SRD 3.5) ---
  if (command.action === "compose-buy") {
    if (policy.allowCustomForge === false) {
      return {
        ok: false,
        error: "A forja sob medida está indisponível nesta campanha.",
        status: 403,
      };
    }
    if (
      policy.allowMagicItems === false &&
      (command.enhancement > 0 || command.specialAbilityIds.length > 0)
    ) {
      return {
        ok: false,
        error: "Encantamentos mágicos não estão disponíveis nesta localidade.",
        status: 403,
      };
    }
    const base = findCompendiumEntry(command.baseId);
    if (!base || (base.kind !== "weapon" && base.kind !== "armor" && base.kind !== "shield")) {
      return {
        ok: false,
        error: `Equipamento base inválido para composição: ${command.baseId}`,
        status: 400,
      };
    }
    if (policy.blockedItemIds?.has(base.id)) {
      return {
        ok: false,
        error: `${base.namePt} está restrito pela política de loja desta campanha.`,
        status: 403,
      };
    }

    let composedWeapon: ComposedWeaponResult | undefined;
    let composedProtection: ComposedProtectionResult | undefined;
    try {
      validateBaneConfiguration(command.specialAbilityIds,command.baneDesignation,true);
      const abilities = getAbilityMap();
      if (base.kind === "weapon") {
        composedWeapon = composeWeapon(
          base,
          {
            masterwork: command.masterwork,
            materialId: command.materialId,
            enhancement: command.enhancement,
            specialAbilityIds: command.specialAbilityIds,
            ...(command.baneDesignation?{baneDesignation:command.baneDesignation}:{}),
          },
          abilities,
        );
      } else {
        composedProtection = composeProtection(
          base,
          {
            masterwork: command.masterwork,
            materialId: command.materialId,
            enhancement: command.enhancement,
            specialAbilityIds: command.specialAbilityIds,
            ...(command.baneDesignation?{baneDesignation:command.baneDesignation}:{}),
          },
          abilities,
        );
      }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : "Composição inválida.",
        status: 400,
      };
    }

    const totalCostCp = composedWeapon?.totalPriceCp ?? composedProtection!.totalPriceCp;
    const itemId = composedWeapon?.composedId ?? composedProtection!.composedId;
    const namePt = composedWeapon?.namePt ?? composedProtection!.namePt;
    if (policy.maxItemPriceCp !== undefined && totalCostCp > policy.maxItemPriceCp) {
      return {
        ok: false,
        error: `${namePt} excede o limite de preço disponível nesta localidade.`,
        status: 400,
      };
    }
    if (totalCostCp > currentGoldCp) {
      return { ok: false, error: "Ouro insuficiente para encomendar este item.", status: 400 };
    }

    const nextGoldCp = currentGoldCp - totalCostCp;
    const instanceId = makeInstanceId("forge");
    const resolved = composedWeapon
      ? snapshotFromWeapon(base as WeaponEntry, composedWeapon)
      : snapshotFromArmorOrShield(base as ArmorEntry | ShieldEntry, composedProtection);

    const instances = ensureInstances(current);
    instances.push({
      instanceId,
      itemId,
      quantity: 1,
      composition: {
        baseId: base.id,
        masterwork: composedWeapon?.masterwork ?? composedProtection!.masterwork,
        ...(command.materialId ? { materialId: command.materialId } : {}),
        enhancement: command.enhancement,
        specialAbilityIds: command.specialAbilityIds,
        ...(command.baneDesignation?{baneDesignation:command.baneDesignation}:{}),
      },
      identified: true,
      paidCp: totalCostCp,
      origin: "shop",
      rulesVersion,
      resolved,
    });

    const ledgerEntry: EconomyLedgerEntry = {
      txId: makeInstanceId("tx"),
      at: nowIso,
      kind: "compose-buy",
      itemId,
      instanceId,
      labelPt: namePt,
      quantity: 1,
      deltaCp: -totalCostCp,
      balanceAfterCp: nextGoldCp,
      ...(command.idempotencyKey ? { idempotencyKey: command.idempotencyKey } : {}),
    };

    return {
      ok: true,
      replayed: false,
      ledgerEntry,
      build: {
        ...current,
        goldCp: nextGoldCp,
        bag: [...(current.bag ?? []), itemId],
        inventoryInstances: instances,
        ...appendLedger(current, ledgerEntry, command.idempotencyKey),
      },
    };
  }

  // --- COMPRA DE PERGAMINHO (FÓRMULA OFICIAL SRD 3.5) ---
  if (command.action === "scroll-buy") {
    if (policy.allowScrolls === false || policy.allowMagicItems === false) {
      return {
        ok: false,
        error: "Pergaminhos mágicos não estão disponíveis nesta localidade.",
        status: 403,
      };
    }
    const spell = findCompendiumEntry(command.spellId, "spell") as SpellEntry | null;
    if (!spell) {
      return { ok: false, error: `Magia desconhecida para pergaminho: ${command.spellId}`, status: 400 };
    }
    if (policy.blockedItemIds?.has(spell.id)) {
      return {
        ok: false,
        error: `Pergaminho de ${spell.namePt} está restrito pela política de loja desta campanha.`,
        status: 403,
      };
    }

    let scroll: ComposedScrollResult;
    try {
      const spellLevel = resolveScrollSpellLevel(spell, command.tradition, command.spellLevel);
      scroll = composeScroll(spell, {
        tradition: command.tradition,
        spellLevel,
        casterLevel: command.casterLevel,
      });
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : "Pergaminho inválido.",
        status: 400,
      };
    }

    if (policy.maxItemPriceCp !== undefined && scroll.totalPriceCp > policy.maxItemPriceCp) {
      return {
        ok: false,
        error: `${scroll.namePt} excede o limite de preço disponível nesta localidade.`,
        status: 400,
      };
    }
    if (scroll.totalPriceCp > currentGoldCp) {
      return { ok: false, error: "Ouro insuficiente para comprar este pergaminho.", status: 400 };
    }

    const nextGoldCp = currentGoldCp - scroll.totalPriceCp;
    const instanceId = makeInstanceId("scroll");
    const instances = ensureInstances(current);
    instances.push({
      instanceId,
      itemId: scroll.composedId,
      quantity: 1,
      charges: 1,
      maxCharges: 1,
      identified: true,
      paidCp: scroll.totalPriceCp,
      origin: "shop",
      rulesVersion,
      resolved: {
        namePt: scroll.namePt,
        slot: "consumable",
        summaryPt: `Pergaminho ${command.tradition === "arcane" ? "arcano" : "divino"} de ${spell.namePt} (${scroll.spellLevel}º círculo, NC ${scroll.casterLevel}º).`,
        magical: true,
        priceCp: scroll.totalPriceCp,
        weightLb: 0,
        support: spell.support,
        bonuses: [],
        baseId: spell.id,
        consumable: true,
      },
    });

    const ledgerEntry: EconomyLedgerEntry = {
      txId: makeInstanceId("tx"),
      at: nowIso,
      kind: "scroll-buy",
      itemId: scroll.composedId,
      instanceId,
      labelPt: scroll.namePt,
      quantity: 1,
      deltaCp: -scroll.totalPriceCp,
      balanceAfterCp: nextGoldCp,
      ...(command.idempotencyKey ? { idempotencyKey: command.idempotencyKey } : {}),
    };

    return {
      ok: true,
      replayed: false,
      ledgerEntry,
      build: {
        ...current,
        goldCp: nextGoldCp,
        bag: [...(current.bag ?? []), scroll.composedId],
        inventoryInstances: instances,
        ...appendLedger(current, ledgerEntry, command.idempotencyKey),
      },
    };
  }

  // --- VENDA DE ITEM NA MOCHILA (NUNCA EQUIPADO, PREÇO DE REVENDA SERVER-SIDE) ---
  if (command.action === "sell") {
    const instances = ensureInstances(current);
    let targetIndex = -1;

    if (command.instanceId) {
      targetIndex = instances.findIndex((inst) => inst.instanceId === command.instanceId);
      if (targetIndex < 0) {
        return { ok: false, error: "Instância do item não encontrada no inventário.", status: 400 };
      }
      if (instances[targetIndex]!.boundSlot) {
        return {
          ok: false,
          error: "Desequipe o item antes de vendê-lo.",
          status: 400,
        };
      }
    } else if (command.itemId) {
      targetIndex = instances.findIndex(
        (inst) => !inst.boundSlot && inst.itemId === command.itemId,
      );
      if (targetIndex < 0) {
        const isEquipped = instances.some(
          (inst) => Boolean(inst.boundSlot) && inst.itemId === command.itemId,
        );
        return {
          ok: false,
          error: isEquipped
            ? "Desequipe o item antes de vendê-lo."
            : "Este item não está disponível na mochila para venda.",
          status: 400,
        };
      }
    } else {
      return { ok: false, error: "Informe o item ou instância para vender.", status: 400 };
    }

    const target = instances[targetIndex]!;
    if (findWildingClaspBindingByClasp(current, target.instanceId)) {
      return {
        ok: false,
        error: "Solte o Fecho Selvagem do item equipado antes de vendê-lo.",
        status: 400,
      };
    }
    if (isCampaignArtifactInstance(target)) {
      return {
        ok: false,
        error: "Artefatos únicos de campanha não podem ser vendidos na loja.",
        status: 400,
      };
    }
    if (target.identified === false) {
      return {
        ok: false,
        error: "Identifique este item com o mestre antes de vendê-lo pelo valor mágico.",
        status: 400,
      };
    }
    let marketPriceCp: number | null = target.resolved?.priceCp ?? null;
    let isTradeGood = Boolean(target.resolved?.tradeGood);
    let labelPt = target.resolved?.namePt ?? target.itemId;

    if (marketPriceCp === null) {
      const lookup = resolveCommercialItem(target.itemId);
      if (lookup.ok) {
        marketPriceCp = lookup.unitPriceCp;
        isTradeGood = Boolean(lookup.resolved.tradeGood);
        labelPt = lookup.namePt;
      } else if (target.paidCp !== undefined) {
        marketPriceCp = target.paidCp;
      }
    }

    if (marketPriceCp === null) {
      return {
        ok: false,
        error: `${labelPt} não possui preço de mercado padrão e precisa ser negociado com o mestre.`,
        status: 400,
      };
    }

    // Regra SRD 3.5: mercadorias de troca = 100%, itens comuns/mágicos = 50% (proporcional às cargas restantes)
    const chargeFactor =
      target.maxCharges && target.maxCharges > 0 && target.charges !== undefined
        ? Math.max(0, Math.min(1, target.charges / target.maxCharges))
        : 1;
    const ratio = isTradeGood ? 1 : policy.resaleRatio;
    const refundCp = Math.floor(marketPriceCp * ratio * chargeFactor);
    const nextGoldCp = currentGoldCp + refundCp;

    const nextInstances = [
      ...instances.slice(0, targetIndex),
      ...instances.slice(targetIndex + 1),
    ];
    const nextBag = withoutOne(current.bag ?? [], target.itemId);

    const ledgerEntry: EconomyLedgerEntry = {
      txId: makeInstanceId("tx"),
      at: nowIso,
      kind: "sell",
      itemId: target.itemId,
      instanceId: target.instanceId,
      labelPt,
      quantity: 1,
      deltaCp: refundCp,
      balanceAfterCp: nextGoldCp,
      ...(command.idempotencyKey ? { idempotencyKey: command.idempotencyKey } : {}),
    };

    const nextDragonshapeCharges =
      current.armorDragonshapeCharges && target.instanceId in current.armorDragonshapeCharges
        ? (() => {
            const copy = { ...current.armorDragonshapeCharges };
            delete copy[target.instanceId];
            return Object.keys(copy).length > 0 ? copy : undefined;
          })()
        : current.armorDragonshapeCharges;

    return {
      ok: true,
      replayed: false,
      ledgerEntry,
      build: reconcileWildingClaspBindings({
        ...current,
        goldCp: nextGoldCp,
        bag: nextBag,
        inventoryInstances: nextInstances,
        ...(nextDragonshapeCharges !== undefined
          ? { armorDragonshapeCharges: nextDragonshapeCharges }
          : { armorDragonshapeCharges: undefined }),
        ...appendLedger(current, ledgerEntry, command.idempotencyKey),
      }),
    };
  }

  // --- CONSUMO / USO DE CARGA (1 UNIDADE OU 1 CARGA EXATAMENTE) ---
  if (command.action === "consume") {
    const instances = ensureInstances(current);
    const targetIndex = command.instanceId
      ? instances.findIndex((inst) => inst.instanceId === command.instanceId)
      : command.itemId
        ? instances.findIndex((inst) => !inst.boundSlot && inst.itemId === command.itemId)
        : -1;

    if (targetIndex < 0) {
      return { ok: false, error: "Item consumível não encontrado na mochila.", status: 400 };
    }

    const target = instances[targetIndex]!;
    if (findWildingClaspBindingByClasp(current, target.instanceId)) {
      return {
        ok: false,
        error: "Solte o Fecho Selvagem do item equipado antes de consumi-lo.",
        status: 400,
      };
    }
    if (isCampaignArtifactInstance(target)) {
      return {
        ok: false,
        error: "Use os poderes de artefatos de campanha pelo painel de artefatos/combate, não como consumível comum.",
        status: 400,
      };
    }
    const compEntry = findCompendiumEntry(target.itemId);
    const isConsumable =
      Boolean(target.resolved?.consumable) ||
      target.maxCharges !== undefined ||
      target.charges !== undefined ||
      compEntry?.kind === "potion" ||
      (compEntry?.kind === "magic-item" &&
        (compEntry.category === "wand" ||
          compEntry.category === "staff" ||
          compEntry.category === "scroll"));

    if (!isConsumable) {
      return {
        ok: false,
        error: `${target.resolved?.namePt ?? target.itemId} não é um item consumível nem possui cargas ativáveis.`,
        status: 400,
      };
    }

    const labelPt = target.resolved?.namePt ?? compEntry?.namePt ?? target.itemId;
    const isMultiCharge = target.maxCharges !== undefined && target.maxCharges > 1;
    const currentCharges = target.charges ?? target.maxCharges ?? 1;

    if (currentCharges <= 0) {
      return {
        ok: false,
        error: `${labelPt} está sem cargas restantes.`,
        status: 400,
      };
    }

    let nextInstances: InventoryItemInstance[];
    let nextBag = [...(current.bag ?? [])];

    if (isMultiCharge) {
      const remaining = currentCharges - 1;
      nextInstances = instances.map((inst, idx) =>
        idx === targetIndex ? { ...inst, charges: remaining } : inst,
      );
    } else {
      nextInstances = [...instances.slice(0, targetIndex), ...instances.slice(targetIndex + 1)];
      nextBag = withoutOne(nextBag, target.itemId);
    }

    const ledgerEntry: EconomyLedgerEntry = {
      txId: makeInstanceId("tx"),
      at: nowIso,
      kind: "consume",
      itemId: target.itemId,
      instanceId: target.instanceId,
      labelPt,
      quantity: 1,
      deltaCp: 0,
      balanceAfterCp: currentGoldCp,
      ...(command.idempotencyKey ? { idempotencyKey: command.idempotencyKey } : {}),
      notePt: isMultiCharge ? `Restam ${currentCharges - 1}/${target.maxCharges} cargas` : "Consumido (uso único)",
    };

    return {
      ok: true,
      replayed: false,
      ledgerEntry,
      build: {
        ...current,
        bag: nextBag,
        inventoryInstances: nextInstances,
        ...appendLedger(current, ledgerEntry, command.idempotencyKey),
      },
    };
  }

  return { ok: false, error: "Ação econômica não suportada.", status: 400 };
}

/**
 * Prévia determinística server-side (read-only) de composição de arma/armadura/escudo ou pergaminho.
 */
export const ComposePreviewInputSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("equipment"),
    baseId: z.string().min(1),
    masterwork: z.boolean().default(false),
    materialId: SpecialMaterialIdSchema.optional(),
    enhancement: z.number().int().min(0).max(5).default(0),
    specialAbilityIds: z.array(z.string().min(1)).max(8).default([]),
    baneDesignation: BaneDesignationSchema.optional(),
  }),
  z.object({
    mode: z.literal("scroll"),
    spellId: z.string().min(1),
    tradition: z.enum(["arcane", "divine"]),
    spellLevel: z.number().int().min(0).max(9).optional(),
    casterLevel: z.number().int().min(1).max(20).optional(),
  }),
]);
export type ComposePreviewInput = z.infer<typeof ComposePreviewInputSchema>;

export function previewComposedPurchase(
  input: ComposePreviewInput,
):
  | { ok: true; result: ComposedWeaponResult | ComposedProtectionResult | ComposedScrollResult }
  | { ok: false; error: string } {
  try {
    if (input.mode === "scroll") {
      const spell = findCompendiumEntry(input.spellId, "spell") as SpellEntry | null;
      if (!spell) return { ok: false, error: `Magia desconhecida: ${input.spellId}` };
      const spellLevel = resolveScrollSpellLevel(spell, input.tradition, input.spellLevel);
      return {
        ok: true,
        result: composeScroll(spell, {
          tradition: input.tradition,
          spellLevel,
          casterLevel: input.casterLevel,
        }),
      };
    }
    const base = findCompendiumEntry(input.baseId);
    if (!base || (base.kind !== "weapon" && base.kind !== "armor" && base.kind !== "shield")) {
      return { ok: false, error: `Equipamento base inválido: ${input.baseId}` };
    }
    validateBaneConfiguration(input.specialAbilityIds,input.baneDesignation,true);
    const abilities = getAbilityMap();
    if (base.kind === "weapon") {
      return {
        ok: true,
        result: composeWeapon(
          base,
          {
            masterwork: input.masterwork,
            materialId: input.materialId,
            enhancement: input.enhancement,
            specialAbilityIds: input.specialAbilityIds,
          ...(input.baneDesignation?{baneDesignation:input.baneDesignation}:{}),
          },
          abilities,
        ),
      };
    }
    return {
      ok: true,
      result: composeProtection(
        base,
        {
          masterwork: input.masterwork,
          materialId: input.materialId,
          enhancement: input.enhancement,
          specialAbilityIds: input.specialAbilityIds,
          ...(input.baneDesignation?{baneDesignation:input.baneDesignation}:{}),
        },
        abilities,
      ),
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Não foi possível compor o item.",
    };
  }
}

/**
 * Executa uma transação econômica no Postgres com trava `FOR UPDATE` por personagem,
 * checagem de dono, idempotência, revisão e atualização segura de snapshots não-PvP.
 */
export async function executeCharacterEconomyCommand(
  userId: string,
  characterId: string,
  command: EconomyCommand,
  policy: ShopPolicy = DEFAULT_SHOP_POLICY,
): Promise<
  | { ok: true; character: CharacterBuild; replayed: boolean; ledgerEntry?: EconomyLedgerEntry }
  | { ok: false; error: string; status: number }
> {
  if (isSandboxInstanceId(characterId)) {
    logArenaSandboxEvent({
      event: "cross_context_write_blocked",
      surface: "character_economy",
      reason: "sandbox_instance_id_rejected",
    });
    return {
      ok: false,
      error: "A loja permanente está bloqueada para instâncias da Arena Sandbox.",
      status: 403,
    };
  }
  return db.transaction(async (tx) => {
    await lockGlobalCharacterTx(tx, characterId);
    const [row] = await tx
      .select()
      .from(character)
      .where(and(eq(character.id, characterId), isNull(character.deletedAt)))
      .for("update");
    if (!row) {
      const [campaignHeroRow] = await tx
        .select({ id: gmHero.id })
        .from(gmHero)
        .where(eq(gmHero.id, characterId));
      if (campaignHeroRow) {
        logArenaSandboxEvent({
          event: "cross_context_write_blocked",
          surface: "character_economy",
          reason: "gm_hero_id_rejected",
        });
        return {
          ok: false,
          error: "Personagens oficiais de campanha não podem usar a loja avulsa.",
          status: 403,
        };
      }
      return { ok: false, error: "Personagem não encontrado", status: 404 };
    }
    if (!ownsCharacter(row.ownerId, userId)) {
      return { ok: false, error: "Este personagem pertence a outra conta", status: 403 };
    }
    const current: CharacterBuild = { ...row.build, id: row.id, ownerId: row.ownerId };
    let effectivePolicy = policy;
    if (command.campaignId) {
      const [member] = await tx
        .select({ role: gmMember.role })
        .from(gmMember)
        .where(
          and(
            eq(gmMember.campaignId, command.campaignId),
            eq(gmMember.userId, userId),
            eq(gmMember.status, "active"),
          ),
        );
      if (!member) {
        return { ok: false, error: "Você não pertence a esta campanha.", status: 403 };
      }
      const [camp] = await tx
        .select({ settings: gmCampaign.settings })
        .from(gmCampaign)
        .where(eq(gmCampaign.id, command.campaignId));
      if (camp) {
        effectivePolicy = shopPolicyFromCampaignSettings(camp.settings);
      }
    }
    const result = applyEconomyCommand(current, command, effectivePolicy);
    if (!result.ok) return result;
    if (result.replayed) {
      return {
        ok: true,
        character: result.build,
        replayed: true,
        ...(result.ledgerEntry ? { ledgerEntry: result.ledgerEntry } : {}),
      };
    }
    const next: CharacterBuild = { ...result.build, ownerId: userId };
    await writeBuildAndSnapshot(tx, next);
    return {
      ok: true,
      character: next,
      replayed: false,
      ...(result.ledgerEntry ? { ledgerEntry: result.ledgerEntry } : {}),
    };
  });
}
