import { z } from "zod";
import { BODY_SLOT_PT, foldSearchText, normalizeSearchTokens } from "@/lib/data/compendium/glossary";
import {
  findCompendiumEntry,
  getCompendiumManifest,
  resolveComposedProtectionById,
  resolveComposedWeaponById,
} from "@/lib/data/compendium/query";
import {
  BodySlotSchema,
  SpecialMaterialIdSchema,
  SupportLevelSchema,
  type ArmorEntry,
  type BodySlot,
  type CompendiumEntry,
  type EquipmentAbilityEntry,
  type GoodsEntry,
  type MagicItemEntry,
  type PotionEntry,
  type ShieldEntry,
  type SpecialMaterialEntry,
  type SupportLevel,
  type TypedBonus,
  type WeaponEntry,
} from "@/lib/data/compendium/schema";
import {
  getArmorShard,
  getEquipmentAbilityShard,
  getGoodsShard,
  getMagicItemShard,
  getPotionShard,
  getShieldShard,
  getSpecialMaterialShard,
  getWeaponShard,
} from "@/lib/data/compendium/shards";
import { CLASSES, getClass, wealthForLevel } from "@/lib/data/srd";
import {
  ARMOR_DRAGONSHAPE_INTEGRATED_LIMITATIONS_PT,
  ARMOR_DRAGONSHAPE_INTEGRATED_SUPPORT,
  DRAGONSHAPE_COLORS,
  buildArmorOfDragonshapeCompendiumEntry,
  getArmorOfDragonshapeVariant,
  isArmorOfDragonshapeItemId,
} from "@/lib/rules/armor-dragonshape";
import {
  getWildShapeCatalogSupportOverride,
  isAmuletOfMightyFistsId,
  WILD_PROPERTY_ID,
  WILDING_CLASP_COMPENDIUM_ENTRY,
  WILDING_CLASP_ITEM_ID,
} from "@/lib/rules/wild-shape-equipment";
import {
  ComposePreviewInputSchema,
  previewComposedPurchase,
  type ShopPolicy,
} from "@/lib/server/economy";

export type ShopCatalogTab =
  | "all"
  | "weapons"
  | "armors"
  | "shields"
  | "potions"
  | "rings"
  | "wands"
  | "staves-rods"
  | "wondrous"
  | "goods"
  | "artifacts"
  | "forge-abilities"
  | "forge-materials";

export type ShopEngineSupportTier =
  | "executable"
  | "sheet-only"
  | "catalog-only"
  | "unsupported";

export interface WildShapeGearBehavior {
  meldsInWildShape: boolean;
  worksWhileMeldedInEngine: boolean;
  notePt: string;
}

export interface CanonicalShopItem {
  id: string;
  kind:
    | "weapon"
    | "armor"
    | "shield"
    | "goods"
    | "potion"
    | "magic-item"
    | "equipment-ability"
    | "special-material";
  category: string;
  tab: Exclude<ShopCatalogTab, "all">;
  namePt: string;
  nameEn: string;
  aliases: string[];
  tags: string[];
  slot: BodySlot | "forge-ability" | "forge-material";
  slotLabelPt: string;
  priced: boolean;
  priceCp: number | null;
  priceGp: number | null;
  unpricedReasonPt: string | null;
  purchasable: boolean;
  composableViaForge: boolean;
  magical: boolean;
  editionScope: string;
  support: SupportLevel;
  supportStatus: ShopEngineSupportTier;
  supportDescription: string;
  proficiency: "simple" | "martial" | "exotic" | null;
  twoHanded: boolean;
  armorKind: "light" | "medium" | "heavy" | "shield" | "buckler" | "tower" | "extra" | null;
  materialBase: string | null;
  nonMetallic: boolean;
  baseId: string | null;
  maxCharges: number | null;
  bonuses: TypedBonus[];
  summaryPt: string;
  limitationsPt: string | null;
  wildShapeBehavior: WildShapeGearBehavior;
  /** Campo pré-computado para busca rápida sem acentos. */
  searchHaystack: string;
  /** Ordem de destaque na relevância (0 = entrada canônica direta, 1 = variante composta pré-gerada). */
  variantRank: 0 | 1;
}

export const SHOP_SUPPORT_DESCRIPTIONS: Record<SupportLevel, string> = {
  automated: "Automatizado na ficha e no motor de combate D&D 3.5 do DVinte.",
  partial:
    "Suporte parcial no DVinte; parte dos efeitos aplica na ficha, mas há limitações ou adjudicação manual.",
  manual: "Disponível para compra/inventário na ficha, porém efeitos exigem arbitragem manual do Mestre.",
  reference:
    "Somente referência SRD 3.5; NÃO é automatizado no motor nem altera atributos base automaticamente.",
};

export function mapCompendiumSupportToEngineTier(
  support: SupportLevel,
): ShopEngineSupportTier {
  switch (support) {
    case "automated":
      return "executable";
    case "partial":
      return "sheet-only";
    case "manual":
      return "catalog-only";
    case "reference":
      return "catalog-only";
  }
}

const INHERENT_TOME_PREFIXES = [
  "tome-of-understanding",
  "tome-of-clear-thought",
  "tome-of-leadership-and-influence",
  "manual-of-bodily-health",
  "manual-of-gainful-exercise",
  "manual-of-quickness-in-action",
];

function isInherentAbilityBook(id: string): boolean {
  return INHERENT_TOME_PREFIXES.some((prefix) => id === prefix || id.startsWith(`${prefix}-`));
}

function buildLimitationsForEntry(
  entry:
    | WeaponEntry
    | ArmorEntry
    | ShieldEntry
    | GoodsEntry
    | PotionEntry
    | MagicItemEntry
    | EquipmentAbilityEntry
    | SpecialMaterialEntry,
): string | null {
  const notes: string[] = [];
  if (entry.limitationsPt) {
    notes.push(entry.limitationsPt);
  }
  const override = getWildShapeCatalogSupportOverride(entry.id);
  const effectiveSupport: SupportLevel = override?.support ?? entry.support;
  if (entry.id === "nightstick") {
    notes.push(
      "Concede +4 tentativas diárias de expulsar/fascinar mortos-vivos enquanto em posse (mochila ou slotless) apenas para personagens que já possuem a habilidade; múltiplas cópias NÃO acumulam automaticamente no motor (exige arbitragem do Mestre).",
    );
  } else if (entry.id === WILD_PROPERTY_ID) {
    notes.push(
      "Propriedade de forja (+3 equiv., requer +1 mínimo): automatizada no motor na Forma Selvagem para preservar apenas o bônus de armadura/escudo e aprimoramento (sem penalidade de armadura nem limite de DES). Não preserva outros efeitos do item nem ativa em Metamorfose genérica; Druidas precisam de armadura/escudo não metálico.",
    );
  } else if (isArmorOfDragonshapeItemId(entry.id)) {
    notes.push(ARMOR_DRAGONSHAPE_INTEGRATED_LIMITATIONS_PT);
  } else if (entry.id === WILDING_CLASP_ITEM_ID) {
    notes.push(
      "Fecho individual (4.000 PO, MIC p. 190): vincula-se 1:1 a um item vestido equipado na forma normal (não se aplica a armas, bens, slotless nem armaduras/escudos) e preserva somente efeitos compatíveis com a anatomia da forma animal na Forma Selvagem (sem conceder fala ou mãos).",
    );
  } else if (isAmuletOfMightyFistsId(entry.id)) {
    notes.push(
      "Automatizado no motor para armas naturais e golpes desarmados (não acumula com Presa Mágica Maior). Ocupa o espaço Pescoço (conflita com Periapto de Sabedoria) e funde na Forma Selvagem salvo se preso com Fecho Selvagem.",
    );
  } else if (isInherentAbilityBook(entry.id)) {
    notes.push(
      "Item de referência: a loja pode registrar a posse se precificado, mas o motor NÃO aplica automaticamente bônus inerente permanente em atributos base (leitura e alteração de atributo base exigem fluxo próprio/Mestre).",
    );
  } else if (effectiveSupport === "reference") {
    notes.push(
      "Entrada de referência SRD 3.5: o efeito especial não é automatizado no motor tático.",
    );
  } else if (effectiveSupport === "manual") {
    notes.push("Efeito requer ativação/arbitragem manual do Mestre na mesa.");
  }
  return notes.length > 0 ? notes.join(" ") : null;
}

function buildWildShapeBehavior(
  kind: CanonicalShopItem["kind"],
  id: string,
  slot: CanonicalShopItem["slot"],
): WildShapeGearBehavior {
  if (id === WILD_PROPERTY_ID) {
    return {
      meldsInWildShape: true,
      worksWhileMeldedInEngine: true,
      notePt:
        "SRD 3.5 (Wild, +3 equiv.): automatizado no motor do DVinte durante Forma Selvagem para preservar apenas o bônus de armadura/escudo e aprimoramento (sem penalidade de armadura nem limite de DES; exige base não metálica para Druida).",
    };
  }
  if (isArmorOfDragonshapeItemId(id)) {
    const variant = getArmorOfDragonshapeVariant(id);
    return {
      meldsInWildShape: true,
      worksWhileMeldedInEngine: false,
      notePt: variant
        ? `Draconomicon p. 118 (23.165 PO · ${variant.colorLabelPt}): gibão dragoncraft +3 não metálico (+6 CA, categoria leve, ACP −1) com resistência 5 (Ext) a ${variant.energyLabelPt.toLowerCase()} vestida e transformação 1/dia (7h, dragão Pequeno/Médio da mesma cor, sem gastar FS normal) para quem já possui Forma Selvagem. Não herda Wild automaticamente e funde na forma transformada.`
        : ARMOR_DRAGONSHAPE_INTEGRATED_LIMITATIONS_PT,
    };
  }
  if (id === WILDING_CLASP_ITEM_ID) {
    return {
      meldsInWildShape: false,
      worksWhileMeldedInEngine: true,
      notePt:
        "MIC p. 190 (4.000 PO): automatizado no DVinte. Prende-se 1:1 a um item vestido equipado na forma normal para preservá-lo ativo durante Forma Selvagem (quando compatível com a anatomia da forma).",
    };
  }
  if (kind === "special-material" || kind === "equipment-ability") {
    return {
      meldsInWildShape: true,
      worksWhileMeldedInEngine: false,
      notePt:
        "Propriedade/material aplicado na Forja; itens vestidos/portados mesclam ao entrar em Forma Selvagem (errata Alternate Form 3.5), exceto armadura/escudo com Wild ou item vestido com Fecho Selvagem.",
    };
  }
  if (slot === "goods" || slot === "consumable") {
    return {
      meldsInWildShape: true,
      worksWhileMeldedInEngine: false,
      notePt:
        "Mescla ao corpo durante Forma Selvagem e fica inacessível até retornar à forma natural (em Metamorfose para humanoide/gigante pode permanecer acessível).",
    };
  }
  return {
    meldsInWildShape: true,
    worksWhileMeldedInEngine: false,
    notePt:
      "Na Forma Selvagem (Alternate Form 3.5), este equipamento se funde e fica inativo, salvo se for armadura/escudo com propriedade Wild (+3) ou item vestido preso com Fecho Selvagem (Wilding Clasp, 4.000 PO, MIC p. 190). Em Metamorfose para formas humanoides/gigantes, equipamentos compatíveis são preservados.",
  };
}

function tabForMagicCategory(category: MagicItemEntry["category"]): Exclude<ShopCatalogTab, "all"> {
  if (category === "ring") return "rings";
  if (category === "wand") return "wands";
  if (category === "staff" || category === "rod") return "staves-rods";
  if (category === "minor-artifact" || category === "major-artifact" || category === "cursed") {
    return "artifacts";
  }
  return "wondrous";
}

function slotLabel(slot: CanonicalShopItem["slot"]): string {
  if (slot === "forge-ability") return "Propriedade de Forja";
  if (slot === "forge-material") return "Material Especial (Forja)";
  return BODY_SLOT_PT[slot] ?? slot;
}

function buildSearchHaystack(parts: Array<string | null | undefined>): string {
  return foldSearchText(parts.filter(Boolean).join(" "));
}

function itemFromCompendiumEntry(
  entry:
    | WeaponEntry
    | ArmorEntry
    | ShieldEntry
    | GoodsEntry
    | PotionEntry
    | MagicItemEntry,
): CanonicalShopItem {
  const priced = entry.price.kind === "priced";
  const priceCp = entry.price.kind === "priced" ? entry.price.amountCp : null;
  const unpricedReasonPt = entry.price.kind === "unpriced" ? entry.price.reasonPt : null;

  let tab: Exclude<ShopCatalogTab, "all"> = "goods";
  let category = entry.kind as string;
  let magical = false;
  let proficiency: CanonicalShopItem["proficiency"] = null;
  let twoHanded = false;
  let armorKind: CanonicalShopItem["armorKind"] = null;
  let materialBase: string | null = null;
  let nonMetallic = true;
  let baseId: string | null = null;
  let maxCharges: number | null = null;

  if (entry.kind === "weapon") {
    tab = "weapons";
    category = entry.proficiency;
    proficiency = entry.proficiency;
    twoHanded = entry.properties.twoHanded;
    materialBase = entry.properties.materialBase;
    nonMetallic = entry.properties.materialBase !== "metal";
    baseId = entry.id;
  } else if (entry.kind === "armor") {
    tab = "armors";
    category = entry.armorCategory;
    armorKind = entry.armorCategory;
    materialBase = entry.materialBase;
    nonMetallic = entry.materialBase !== "metal";
    baseId = entry.id;
  } else if (entry.kind === "shield") {
    tab = "shields";
    category = entry.shieldCategory;
    armorKind = entry.shieldCategory === "extra" ? "extra" : "shield";
    materialBase = entry.materialBase;
    nonMetallic = entry.materialBase !== "metal";
    baseId = entry.id;
  } else if (entry.kind === "goods") {
    tab = "goods";
    category = entry.category;
    maxCharges = entry.uses ?? null;
  } else if (entry.kind === "potion") {
    tab = "potions";
    category = "potion";
    magical = true;
    maxCharges = 1;
  } else if (entry.kind === "magic-item") {
    tab = tabForMagicCategory(entry.category);
    category = entry.category;
    magical = true;
    baseId = entry.baseId ?? null;
    maxCharges = entry.maxCharges ?? null;
    if (entry.slot === "armor" && entry.baseId) {
      if (isArmorOfDragonshapeItemId(entry.id)) {
        armorKind = "light";
        materialBase = "dragonhide";
        nonMetallic = true;
      } else {
        const baseArmor = findCompendiumEntry(entry.baseId, "armor") as ArmorEntry | null;
        if (baseArmor) {
          armorKind = baseArmor.armorCategory;
          materialBase = baseArmor.materialBase;
          nonMetallic = baseArmor.materialBase !== "metal";
        }
      }
    } else if (entry.slot === "shield") {
      armorKind = "shield";
    }
  }

  const limitationsPt = buildLimitationsForEntry(entry);
  const wildShapeBehavior = buildWildShapeBehavior(entry.kind, entry.id, entry.slot);
  const supportOverride = getWildShapeCatalogSupportOverride(entry.id);
  const effectiveSupport: SupportLevel = supportOverride?.support ?? entry.support;

  return {
    id: entry.id,
    kind: entry.kind,
    category,
    tab,
    namePt: entry.namePt,
    nameEn: entry.nameEn,
    aliases: entry.aliases,
    tags: entry.tags,
    slot: entry.slot,
    slotLabelPt: slotLabel(entry.slot),
    priced,
    priceCp,
    priceGp: priceCp !== null ? priceCp / 100 : null,
    unpricedReasonPt,
    purchasable: priced,
    composableViaForge:
      entry.kind === "weapon" || entry.kind === "armor" || entry.kind === "shield",
    magical,
    editionScope: entry.editionScope,
    support: effectiveSupport,
    supportStatus: mapCompendiumSupportToEngineTier(effectiveSupport),
    supportDescription: SHOP_SUPPORT_DESCRIPTIONS[effectiveSupport],
    proficiency,
    twoHanded,
    armorKind,
    materialBase,
    nonMetallic,
    baseId,
    maxCharges,
    bonuses: entry.bonuses,
    summaryPt: entry.summaryPt,
    limitationsPt,
    wildShapeBehavior,
    searchHaystack: buildSearchHaystack([
      entry.id,
      entry.namePt,
      entry.nameEn,
      ...entry.aliases,
      ...entry.tags,
      entry.summaryPt,
      limitationsPt,
      entry.slot,
      slotLabel(entry.slot),
      category,
    ]),
    variantRank: 0,
  };
}

function itemFromAbilityEntry(entry: EquipmentAbilityEntry): CanonicalShopItem {
  const pricingSummary =
    entry.pricing.kind === "bonus-equivalent"
      ? `equivalente a +${entry.pricing.bonusEquivalent}`
      : `+${(entry.pricing.amountCp / 100).toLocaleString("pt-BR")} PO fixos`;
  const limitationsPt = buildLimitationsForEntry(entry);
  const supportOverride = getWildShapeCatalogSupportOverride(entry.id);
  const effectiveSupport: SupportLevel = supportOverride?.support ?? entry.support;
  return {
    id: entry.id,
    kind: "equipment-ability",
    category: entry.appliesTo.join(","),
    tab: "forge-abilities",
    namePt: entry.namePt,
    nameEn: entry.nameEn,
    aliases: entry.aliases,
    tags: entry.tags,
    slot: "forge-ability",
    slotLabelPt: slotLabel("forge-ability"),
    priced: false,
    priceCp: null,
    priceGp: null,
    unpricedReasonPt: `Propriedade aplicada na Forja (${pricingSummary}) sobre item +1 ou superior via ação compose-buy.`,
    purchasable: false,
    composableViaForge: true,
    magical: true,
    editionScope: entry.editionScope,
    support: effectiveSupport,
    supportStatus: mapCompendiumSupportToEngineTier(effectiveSupport),
    supportDescription: SHOP_SUPPORT_DESCRIPTIONS[effectiveSupport],
    proficiency: null,
    twoHanded: false,
    armorKind: null,
    materialBase: null,
    nonMetallic: true,
    baseId: null,
    maxCharges: null,
    bonuses: entry.bonuses,
    summaryPt: `${entry.summaryPt} Aplica-se a: ${entry.appliesTo.join(", ")} (${pricingSummary}).`,
    limitationsPt,
    wildShapeBehavior: buildWildShapeBehavior("equipment-ability", entry.id, "forge-ability"),
    searchHaystack: buildSearchHaystack([
      entry.id,
      entry.namePt,
      entry.nameEn,
      ...entry.aliases,
      ...entry.tags,
      entry.summaryPt,
      entry.descriptionPt,
      limitationsPt,
      ...entry.appliesTo,
    ]),
    variantRank: 0,
  };
}

function itemFromMaterialEntry(entry: SpecialMaterialEntry): CanonicalShopItem {
  const limitationsPt = buildLimitationsForEntry(entry);
  return {
    id: entry.id,
    kind: "special-material",
    category: entry.materialId,
    tab: "forge-materials",
    namePt: entry.namePt,
    nameEn: entry.nameEn,
    aliases: entry.aliases,
    tags: entry.tags,
    slot: "forge-material",
    slotLabelPt: slotLabel("forge-material"),
    priced: false,
    priceCp: null,
    priceGp: null,
    unpricedReasonPt:
      "Material especial aplicado na Forja (compose-buy) sobre arma, armadura ou escudo compatível.",
    purchasable: false,
    composableViaForge: true,
    magical: false,
    editionScope: entry.editionScope,
    support: entry.support,
    supportStatus: mapCompendiumSupportToEngineTier(entry.support),
    supportDescription: SHOP_SUPPORT_DESCRIPTIONS[entry.support],
    proficiency: null,
    twoHanded: false,
    armorKind: null,
    materialBase: entry.materialId,
    nonMetallic: entry.materialId === "dragonhide" || entry.materialId === "darkwood",
    baseId: null,
    maxCharges: null,
    bonuses: [],
    summaryPt: entry.summaryPt,
    limitationsPt,
    wildShapeBehavior: buildWildShapeBehavior("special-material", entry.id, "forge-material"),
    searchHaystack: buildSearchHaystack([
      entry.id,
      entry.materialId,
      entry.namePt,
      entry.nameEn,
      ...entry.aliases,
      ...entry.tags,
      entry.summaryPt,
      ...entry.appliesTo,
    ]),
    variantRank: 0,
  };
}

const DRAGONHIDE_PRESET_IDS = [
  "hide--mat-dragonhide",
  "breastplate--mat-dragonhide",
  "banded-mail--mat-dragonhide",
  "half-plate--mat-dragonhide",
  "full-plate--mat-dragonhide",
] as const;

let cachedShopCatalog: readonly CanonicalShopItem[] | null = null;

function buildComposedDragonhideItems(): CanonicalShopItem[] {
  const out: CanonicalShopItem[] = [];
  for (const composedId of DRAGONHIDE_PRESET_IDS) {
    const composed = resolveComposedProtectionById(composedId);
    if (!composed) continue;
    const armorKind =
      composed.effectiveCategory === "light" ||
      composed.effectiveCategory === "medium" ||
      composed.effectiveCategory === "heavy"
        ? composed.effectiveCategory
        : null;
    const summaryPt = `+${composed.armorOrShieldBonus} de armadura na CA (DES máx ${composed.maxDex ?? "—"}, pen. ${composed.checkPenalty}). Não metálica (compatível com Druida).`;
    out.push({
      id: composedId,
      kind: "armor",
      category: armorKind ?? "medium",
      tab: "armors",
      namePt: composed.namePt,
      nameEn: composed.nameEn,
      aliases: [composedId, composed.namePt.toLowerCase(), composed.nameEn.toLowerCase()],
      tags: ["armadura", "dragonhide", "couro-de-dragao", "druida", "nao-metalica"],
      slot: "armor",
      slotLabelPt: slotLabel("armor"),
      priced: true,
      priceCp: composed.totalPriceCp,
      priceGp: composed.totalPriceCp / 100,
      unpricedReasonPt: null,
      purchasable: true,
      composableViaForge: true,
      magical: composed.magical,
      editionScope: "core",
      support: "automated",
      supportStatus: "executable",
      supportDescription: SHOP_SUPPORT_DESCRIPTIONS.automated,
      proficiency: null,
      twoHanded: false,
      armorKind,
      materialBase: "dragonhide",
      nonMetallic: true,
      baseId: composed.baseId,
      maxCharges: null,
      bonuses: composed.bonuses,
      summaryPt,
      limitationsPt: null,
      wildShapeBehavior: buildWildShapeBehavior("armor", composedId, "armor"),
      searchHaystack: buildSearchHaystack([
        composedId,
        composed.namePt,
        composed.nameEn,
        summaryPt,
        "dragonhide couro de dragao druida armadura",
      ]),
      variantRank: 1,
    });
  }
  return out;
}

export function getCanonicalShopCatalog(): readonly CanonicalShopItem[] {
  if (cachedShopCatalog) return cachedShopCatalog;

  const items: CanonicalShopItem[] = [];
  const seen = new Set<string>();

  const pushUnique = (item: CanonicalShopItem) => {
    if (seen.has(item.id)) return;
    seen.add(item.id);
    items.push(item);
  };

  for (const w of getWeaponShard()) pushUnique(itemFromCompendiumEntry(w));
  for (const a of getArmorShard()) pushUnique(itemFromCompendiumEntry(a));
  for (const s of getShieldShard()) pushUnique(itemFromCompendiumEntry(s));
  for (const m of getMagicItemShard()) pushUnique(itemFromCompendiumEntry(m));
  pushUnique(itemFromCompendiumEntry(WILDING_CLASP_COMPENDIUM_ENTRY));
  for (const color of DRAGONSHAPE_COLORS) {
    pushUnique(
      itemFromCompendiumEntry(
        buildArmorOfDragonshapeCompendiumEntry(color, {
          support: ARMOR_DRAGONSHAPE_INTEGRATED_SUPPORT,
        }),
      ),
    );
  }
  for (const p of getPotionShard()) pushUnique(itemFromCompendiumEntry(p));
  for (const g of getGoodsShard()) pushUnique(itemFromCompendiumEntry(g));
  for (const dh of buildComposedDragonhideItems()) pushUnique(dh);
  for (const ab of getEquipmentAbilityShard()) pushUnique(itemFromAbilityEntry(ab));
  for (const mat of getSpecialMaterialShard()) pushUnique(itemFromMaterialEntry(mat));

  cachedShopCatalog = items;
  return items;
}

/**
 * Permite encontrar também IDs compostos sob demanda (ex.: `plus2-longsword`, `mw-longbow`,
 * `breastplate--mat-dragonhide--plus1`) quando buscados diretamente por ID na Loja.
 */
function resolveDynamicComposedMatch(rawQuery: string): CanonicalShopItem | null {
  const trimmed = rawQuery.trim().toLowerCase();
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (getCanonicalShopCatalog().some((item) => item.id === trimmed)) return null;

  const composedWeapon = resolveComposedWeaponById(trimmed);
  if (composedWeapon && composedWeapon.composedId === trimmed) {
    const base = findCompendiumEntry(composedWeapon.baseId, "weapon") as WeaponEntry | null;
    if (base) {
      return {
        id: composedWeapon.composedId,
        kind: "weapon",
        category: base.proficiency,
        tab: "weapons",
        namePt: composedWeapon.namePt,
        nameEn: composedWeapon.nameEn,
        aliases: [composedWeapon.composedId],
        tags: ["composto", "forja", base.proficiency],
        slot: "weapon",
        slotLabelPt: slotLabel("weapon"),
        priced: true,
        priceCp: composedWeapon.totalPriceCp,
        priceGp: composedWeapon.totalPriceCp / 100,
        unpricedReasonPt: null,
        purchasable: true,
        composableViaForge: true,
        magical: composedWeapon.magical,
        editionScope: "core",
        support: base.support,
        supportStatus: mapCompendiumSupportToEngineTier(base.support),
        supportDescription: SHOP_SUPPORT_DESCRIPTIONS[base.support],
        proficiency: base.proficiency,
        twoHanded: base.properties.twoHanded,
        armorKind: null,
        materialBase: composedWeapon.materialId ?? base.properties.materialBase,
        nonMetallic:
          composedWeapon.materialId === "darkwood" || base.properties.materialBase !== "metal",
        baseId: base.id,
        maxCharges: null,
        bonuses: composedWeapon.bonuses,
        summaryPt: `${base.damageBySize.medium ?? "1d4"} · ${composedWeapon.notesPt.join("; ") || base.summaryPt}`,
        limitationsPt: null,
        wildShapeBehavior: buildWildShapeBehavior("weapon", composedWeapon.composedId, "weapon"),
        searchHaystack: buildSearchHaystack([
          composedWeapon.composedId,
          composedWeapon.namePt,
          composedWeapon.nameEn,
        ]),
        variantRank: 1,
      };
    }
  }

  const composedProt = resolveComposedProtectionById(trimmed);
  if (composedProt && composedProt.composedId === trimmed) {
    const base =
      (findCompendiumEntry(composedProt.baseId, "armor") as ArmorEntry | null) ??
      (findCompendiumEntry(composedProt.baseId, "shield") as ShieldEntry | null);
    if (base) {
      const isShield = base.kind === "shield";
      return {
        id: composedProt.composedId,
        kind: base.kind,
        category: composedProt.effectiveCategory,
        tab: isShield ? "shields" : "armors",
        namePt: composedProt.namePt,
        nameEn: composedProt.nameEn,
        aliases: [composedProt.composedId],
        tags: ["composto", "forja", composedProt.effectiveCategory],
        slot: isShield ? "shield" : "armor",
        slotLabelPt: slotLabel(isShield ? "shield" : "armor"),
        priced: true,
        priceCp: composedProt.totalPriceCp,
        priceGp: composedProt.totalPriceCp / 100,
        unpricedReasonPt: null,
        purchasable: true,
        composableViaForge: true,
        magical: composedProt.magical,
        editionScope: "core",
        support: base.support,
        supportStatus: mapCompendiumSupportToEngineTier(base.support),
        supportDescription: SHOP_SUPPORT_DESCRIPTIONS[base.support],
        proficiency: null,
        twoHanded: false,
        armorKind: isShield ? "shield" : composedProt.effectiveCategory,
        materialBase: composedProt.materialId ?? base.materialBase,
        nonMetallic:
          composedProt.materialId === "dragonhide" ||
          composedProt.materialId === "darkwood" ||
          base.materialBase !== "metal",
        baseId: base.id,
        maxCharges: null,
        bonuses: composedProt.bonuses,
        summaryPt: `+${composedProt.armorOrShieldBonus} CA · ${composedProt.notesPt.join("; ") || base.summaryPt}`,
        limitationsPt: null,
        wildShapeBehavior: buildWildShapeBehavior(
          base.kind,
          composedProt.composedId,
          isShield ? "shield" : "armor",
        ),
        searchHaystack: buildSearchHaystack([
          composedProt.composedId,
          composedProt.namePt,
          composedProt.nameEn,
        ]),
        variantRank: 1,
      };
    }
  }

  return null;
}

export const shopCatalogQuerySchema = z.object({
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
  sort: z.enum(["relevance", "price-asc", "price-desc", "name"]).default("relevance"),
  page: z.number().int().min(1).max(200).default(1),
  pageSize: z.number().int().min(1).max(40).default(20),
  composePreview: ComposePreviewInputSchema.optional(),
});

export type ShopCatalogQuery = z.infer<typeof shopCatalogQuerySchema>;

function scoreItemForQuery(item: CanonicalShopItem, rawQuery: string): number {
  const foldedQuery = foldSearchText(rawQuery);
  if (!foldedQuery) return 1;
  const idFolded = foldSearchText(item.id);
  const ptFolded = foldSearchText(item.namePt);
  const enFolded = foldSearchText(item.nameEn);
  const aliasFolded = item.aliases.map(foldSearchText);

  if (idFolded === foldedQuery || ptFolded === foldedQuery || enFolded === foldedQuery) {
    return 100 - item.variantRank * 2;
  }
  if (aliasFolded.includes(foldedQuery)) return 90 - item.variantRank * 2;
  if (ptFolded.startsWith(foldedQuery) || enFolded.startsWith(foldedQuery)) {
    return 80 - item.variantRank * 2;
  }
  if (item.searchHaystack.includes(foldedQuery)) return 60 - item.variantRank * 2;

  const queryTokens = normalizeSearchTokens(rawQuery);
  if (queryTokens.length === 0) return 1;
  const hayTokens = new Set(normalizeSearchTokens(item.searchHaystack));
  const allMatch = queryTokens.every(
    (qt) => hayTokens.has(qt) || [...hayTokens].some((ht) => ht.includes(qt)),
  );
  return allMatch ? 40 - item.variantRank * 2 : 0;
}

export function evaluateItemAgainstShopPolicy(
  item: Pick<CanonicalShopItem, "id" | "purchasable" | "magical" | "priceCp" | "kind" | "unpricedReasonPt">,
  policy: ShopPolicy,
): { allowed: boolean; reasonPt?: string } {
  if (!item.purchasable || item.priceCp === null) {
    return {
      allowed: false,
      reasonPt: item.unpricedReasonPt ?? "Item não comercializável diretamente na loja.",
    };
  }
  if (policy.shopEnabled === false) {
    return { allowed: false, reasonPt: "A loja está fechada pela política atual desta campanha." };
  }
  if (policy.allowMagicItems === false && item.magical) {
    return {
      allowed: false,
      reasonPt: "Itens mágicos não estão disponíveis na loja desta campanha.",
    };
  }
  if (policy.blockedItemIds?.has(item.id)) {
    return {
      allowed: false,
      reasonPt: "Item restrito pela política de loja desta campanha.",
    };
  }
  if (policy.maxItemPriceCp !== undefined && item.priceCp > policy.maxItemPriceCp) {
    return {
      allowed: false,
      reasonPt: `Excede o teto de preço da localidade (${(policy.maxItemPriceCp / 100).toLocaleString("pt-BR")} PO).`,
    };
  }
  return { allowed: true };
}

export interface ShopCatalogSearchOutputItem {
  id: string;
  kind: CanonicalShopItem["kind"];
  category: string;
  tab: CanonicalShopItem["tab"];
  namePt: string;
  nameEn: string;
  slot: CanonicalShopItem["slot"];
  slotLabelPt: string;
  priced: boolean;
  priceCp: number | null;
  priceGp: number | null;
  unpricedReasonPt: string | null;
  purchasable: boolean;
  composableViaForge: boolean;
  magical: boolean;
  editionScope: string;
  support: SupportLevel;
  supportStatus: ShopEngineSupportTier;
  supportDescription: string;
  proficiency: CanonicalShopItem["proficiency"];
  twoHanded: boolean;
  armorKind: CanonicalShopItem["armorKind"];
  nonMetallic: boolean;
  maxCharges: number | null;
  bonuses: TypedBonus[];
  summaryPt: string;
  limitationsPt: string | null;
  wildShapeBehavior: WildShapeGearBehavior;
  campaignPolicy?: {
    allowed: boolean;
    reasonPt?: string;
  };
}

export function queryCanonicalShopCatalog(
  rawQuery: Partial<ShopCatalogQuery>,
  options?: { campaignPolicy?: ShopPolicy | null },
): {
  rulesVersion: string;
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  nextCursor: string | null;
  items: ShopCatalogSearchOutputItem[];
  composePreview?: Record<string, unknown>;
  wildShapeRuleSummaryPt: string;
  supportLegend: Record<SupportLevel, string>;
} {
  const filter = shopCatalogQuerySchema.parse(rawQuery);
  const manifest = getCompendiumManifest();
  const catalog = getCanonicalShopCatalog();

  const cls =
    filter.classId && CLASSES.some((c) => c.id === filter.classId)
      ? getClass(filter.classId)
      : null;
  const wealthCapCp =
    filter.respectClassProficiency && cls && filter.level
      ? wealthForLevel(cls.id, filter.level) * 100
      : null;
  const minPriceCp =
    filter.minPriceGp !== undefined ? Math.round(filter.minPriceGp * 100) : undefined;
  const maxPriceCp =
    filter.maxPriceGp !== undefined ? Math.round(filter.maxPriceGp * 100) : undefined;
  const supportSet = filter.support?.length ? new Set(filter.support) : null;

  const candidates: CanonicalShopItem[] = [...catalog];
  if (filter.query) {
    const dyn = resolveDynamicComposedMatch(filter.query);
    if (dyn) candidates.unshift(dyn);
  }

  const scored: Array<{ item: CanonicalShopItem; score: number }> = [];
  for (const item of candidates) {
    if (
      !filter.includeForgeCatalog &&
      (item.kind === "equipment-ability" || item.kind === "special-material")
    ) {
      continue;
    }
    if (filter.tab !== "all" && item.tab !== filter.tab) continue;
    if (filter.slot && item.slot !== filter.slot) continue;
    if (filter.onlyPurchasable && !item.purchasable) continue;
    if (filter.onlyAutomated && item.support !== "automated") continue;
    if (supportSet && !supportSet.has(item.support)) continue;

    if (minPriceCp !== undefined && (item.priceCp === null || item.priceCp < minPriceCp)) {
      continue;
    }
    if (maxPriceCp !== undefined && (item.priceCp === null || item.priceCp > maxPriceCp)) {
      continue;
    }
    if (wealthCapCp !== null && item.priceCp !== null && item.priceCp > wealthCapCp) {
      continue;
    }

    if (filter.respectClassProficiency && cls) {
      const baseId = item.baseId ?? item.id;
      if (item.slot === "weapon") {
        if (item.proficiency === "exotic") continue;
        if (
          item.proficiency === "martial" &&
          cls.weaponProficiency !== "martial" &&
          !cls.extraWeaponProficiencies?.includes(baseId)
        ) {
          continue;
        }
      }
      if (item.slot === "armor") {
        if (cls.armorProficiency === "none") continue;
        if (cls.armorProficiency === "light" && item.armorKind !== "light") continue;
        if (cls.armorProficiency === "medium" && item.armorKind === "heavy") continue;
        if (cls.id === "druid" && !item.nonMetallic) continue;
      }
      if (item.slot === "shield" && !cls.shield) continue;
    }

    const score = filter.query ? scoreItemForQuery(item, filter.query) : 1;
    if (score <= 0) continue;
    scored.push({ item, score });
  }

  scored.sort((a, b) => {
    if (filter.sort === "name") {
      return a.item.namePt.localeCompare(b.item.namePt, "pt-BR");
    }
    if (filter.sort === "price-asc") {
      const pa = a.item.priceCp ?? Number.MAX_SAFE_INTEGER;
      const pb = b.item.priceCp ?? Number.MAX_SAFE_INTEGER;
      return pa - pb || a.item.namePt.localeCompare(b.item.namePt, "pt-BR");
    }
    if (filter.sort === "price-desc") {
      const pa = a.item.priceCp ?? -1;
      const pb = b.item.priceCp ?? -1;
      return pb - pa || a.item.namePt.localeCompare(b.item.namePt, "pt-BR");
    }
    // relevance: higher score first, then direct purchasable items before forge-only/unpriced, then price asc
    return (
      b.score - a.score ||
      a.item.variantRank - b.item.variantRank ||
      (a.item.priceCp ?? Number.MAX_SAFE_INTEGER) - (b.item.priceCp ?? Number.MAX_SAFE_INTEGER) ||
      a.item.namePt.localeCompare(b.item.namePt, "pt-BR")
    );
  });

  const start = (filter.page - 1) * filter.pageSize;
  const pageSlice = scored.slice(start, start + filter.pageSize);
  const hasMore = start + pageSlice.length < scored.length;

  let composePreviewOut: Record<string, unknown> | undefined;
  if (filter.composePreview) {
    const preview = previewComposedPurchase(filter.composePreview);
    if (preview.ok) {
      const r = preview.result;
      const abilityIds =
        filter.composePreview.mode === "equipment"
          ? filter.composePreview.specialAbilityIds
          : [];
      const hasWildAbility = abilityIds.includes(WILD_PROPERTY_ID);
      composePreviewOut = {
        ok: true,
        ...r,
        totalPriceGp: r.totalPriceCp / 100,
        ...(hasWildAbility
          ? {
              support: "partial" as SupportLevel,
              warningPt:
                "Propriedade Wild (+3 equiv., SRD 3.5), integração parcial na Forma Selvagem: preserva apenas o bônus de armadura/escudo e aprimoramento (sem penalidade de armadura nem limite de DES); demais propriedades e itens continuam fundidos.",
            }
          : {}),
      };
    } else {
      composePreviewOut = { ok: false, error: preview.error };
    }
  }

  return {
    rulesVersion: manifest.rulesVersion,
    total: scored.length,
    page: filter.page,
    pageSize: filter.pageSize,
    hasMore,
    nextCursor: hasMore ? String(start + pageSlice.length) : null,
    items: pageSlice.map(({ item }) => ({
      id: item.id,
      kind: item.kind,
      category: item.category,
      tab: item.tab,
      namePt: item.namePt,
      nameEn: item.nameEn,
      slot: item.slot,
      slotLabelPt: item.slotLabelPt,
      priced: item.priced,
      priceCp: item.priceCp,
      priceGp: item.priceGp,
      unpricedReasonPt: item.unpricedReasonPt,
      purchasable: item.purchasable,
      composableViaForge: item.composableViaForge,
      magical: item.magical,
      editionScope: item.editionScope,
      support: item.support,
      supportStatus: item.supportStatus,
      supportDescription: item.supportDescription,
      proficiency: item.proficiency,
      twoHanded: item.twoHanded,
      armorKind: item.armorKind,
      nonMetallic: item.nonMetallic,
      maxCharges: item.maxCharges,
      bonuses: item.bonuses,
      summaryPt: item.summaryPt,
      limitationsPt: item.limitationsPt,
      wildShapeBehavior: item.wildShapeBehavior,
      ...(options?.campaignPolicy
        ? { campaignPolicy: evaluateItemAgainstShopPolicy(item, options.campaignPolicy) }
        : {}),
    })),
    ...(composePreviewOut ? { composePreview: composePreviewOut } : {}),
    wildShapeRuleSummaryPt:
      "Forma Selvagem (SRD 3.5 / Alternate Form): equipamento vestido/carregado se funde por padrão, com exceções automatizadas por instância para armadura/escudo com propriedade Wild (+3 equiv., preserva apenas CA + aprimoramento sem ACP/DES máx.) e itens vestidos presos com Fecho Selvagem (Wilding Clasp, 4.000 PO, MIC p. 190, quando compatíveis com a anatomia da forma). Em Metamorfose para formas humanoides/gigantes, equipamentos compatíveis são mantidos.",
    supportLegend: SHOP_SUPPORT_DESCRIPTIONS,
  };
}

export function getCanonicalEntryWildShapeNote(itemId: string): WildShapeGearBehavior {
  const found = getCanonicalShopCatalog().find((item) => item.id === itemId);
  if (found) return found.wildShapeBehavior;
  const entry: CompendiumEntry | null = findCompendiumEntry(itemId);
  if (entry && (entry.kind === "goods" || entry.kind === "potion")) {
    return buildWildShapeBehavior(entry.kind, entry.id, entry.kind === "potion" ? "consumable" : "goods");
  }
  return buildWildShapeBehavior("magic-item", itemId, "slotless");
}

export const specialMaterialListSchema = SpecialMaterialIdSchema;
