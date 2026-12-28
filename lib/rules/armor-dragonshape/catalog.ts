import {
  COMPENDIUM_RULESET,
  COMPENDIUM_RULES_VERSION,
  SRD_UPSTREAM_SOURCE,
} from "@/lib/data/compendium/legal";
import type {
  CompendiumIndexEntry,
  InventoryItemInstance,
  MagicItemEntry,
  ResolvedInstanceSnapshot,
  SupportedMode,
  SupportLevel,
} from "@/lib/data/compendium/schema";
import type { CatalogItem } from "@/lib/data/srd/items";
import type {
  ArmorDragonshapeInstanceValidation,
  ArmorDragonshapeInventoryBuildInput,
  ArmorDragonshapeItemId,
  ArmorOfDragonshapeVariant,
  DragonshapeArmorMechanics,
  DragonshapeColor,
  DragonshapeDragonFamily,
  DragonshapeEnergyType,
} from "./types";

/** Referência primária de suplemento (texto mecânico próprio, sem cópia editorial e sem atribuição OGL). */
export const ARMOR_DRAGONSHAPE_SOURCE_COLLECTION_PT =
  "Suplemento D&D 3.5 — Draconomicon, pp. 117–118 (regras mecânicas em texto próprio)" as const;

export const ARMOR_DRAGONSHAPE_SOURCE_REF_PT =
  "Draconomicon (D&D 3.5), p. 118 — Armor of Dragonshape (dragoncraft hide armor +3, p. 117)" as const;

export const ARMOR_DRAGONSHAPE_PRICE_GP = 23_165 as const;
export const ARMOR_DRAGONSHAPE_PRICE_CP = 2_316_500 as const;
export const ARMOR_DRAGONSHAPE_WEIGHT_LB = 25 as const;
export const ARMOR_DRAGONSHAPE_BASE_ARMOR_ID = "armor-hide" as const;
export const ARMOR_DRAGONSHAPE_BASE_ARMOR_BONUS = 3 as const;
export const ARMOR_DRAGONSHAPE_ENHANCEMENT_BONUS = 3 as const;
export const ARMOR_DRAGONSHAPE_TOTAL_ARMOR_BONUS = 6 as const;
export const ARMOR_DRAGONSHAPE_MAX_DEX = 4 as const;
export const ARMOR_DRAGONSHAPE_BASE_CHECK_PENALTY = -3 as const;
export const ARMOR_DRAGONSHAPE_DRAGONCRAFT_ACP_REDUCTION = 2 as const;
export const ARMOR_DRAGONSHAPE_CHECK_PENALTY = -1 as const;
export const ARMOR_DRAGONSHAPE_SPELL_FAILURE = 20 as const;
export const ARMOR_DRAGONSHAPE_SPEED_30_FEET = 30 as const;
export const ARMOR_DRAGONSHAPE_SPEED_20_FEET = 20 as const;
export const ARMOR_DRAGONSHAPE_ENERGY_RESISTANCE = 5 as const;
export const ARMOR_DRAGONSHAPE_USES_PER_DAY = 1 as const;
export const ARMOR_DRAGONSHAPE_MAX_DURATION_HOURS = 7 as const;
export const ARMOR_DRAGONSHAPE_MAX_DURATION_SECONDS = 25_200 as const;
export const ARMOR_DRAGONSHAPE_MAX_DURATION_ROUNDS = 4_200 as const;
export const ARMOR_DRAGONSHAPE_CASTER_LEVEL = 7 as const;

/** Suporte honesto no módulo puro isolado (base conservadora). */
export const ARMOR_DRAGONSHAPE_DEFAULT_SUPPORT: SupportLevel = "reference";

/** Suporte honesto após integração em loja/ficha/motor/hosts com persistência (nunca `automated` antes do QA final). */
export const ARMOR_DRAGONSHAPE_INTEGRATED_SUPPORT: SupportLevel = "partial";

export const ARMOR_DRAGONSHAPE_INTEGRATED_MODES: readonly SupportedMode[] = Object.freeze([
  "compendium",
  "shop",
  "sheet",
  "arena",
  "story",
  "mesa",
]);

export const ARMOR_DRAGONSHAPE_INTEGRATED_LIMITATIONS_PT =
  "Suporte parcial verificado: +6 CA (3 base + 3 aprimoramento, categoria leve, ACP -1), resistência 5 (Ext) quando vestida e transformação real 1/dia (7h, sem gastar FS) em Arena Local, Mesa GM, História e Arena Persistente. Regras conservadoras padrão: DV <= nível de Druida, familiaridade dracônica exigida, cura inicial 0, resistência suprimida se fundida, Multiforme bloqueado nesta fonte e zero sopro/Su/Sp/Ex-SQ; hosts sem persistência segura ficam bloqueados. Promoção para automated aguarda QA final de navegador/PG." as const;

/** ID da propriedade SRD Wild (+3) — referenciado apenas para garantir que NÃO seja herdado automaticamente. */
const WILD_PROPERTY_ID_GUARD = "ability-prot-wild";

export const ARMOR_DRAGONSHAPE_MECHANICS: DragonshapeArmorMechanics = Object.freeze({
  baseArmorId: ARMOR_DRAGONSHAPE_BASE_ARMOR_ID,
  baseArmorCategory: "medium",
  effectiveArmorCategory: "light",
  proficiencyCategory: "medium",
  baseArmorBonus: ARMOR_DRAGONSHAPE_BASE_ARMOR_BONUS,
  enhancementBonus: ARMOR_DRAGONSHAPE_ENHANCEMENT_BONUS,
  totalArmorBonus: ARMOR_DRAGONSHAPE_TOTAL_ARMOR_BONUS,
  maxDex: ARMOR_DRAGONSHAPE_MAX_DEX,
  baseCheckPenalty: ARMOR_DRAGONSHAPE_BASE_CHECK_PENALTY,
  dragoncraftCheckPenaltyReduction: ARMOR_DRAGONSHAPE_DRAGONCRAFT_ACP_REDUCTION,
  effectiveCheckPenalty: ARMOR_DRAGONSHAPE_CHECK_PENALTY,
  spellFailure: ARMOR_DRAGONSHAPE_SPELL_FAILURE,
  speed30Feet: ARMOR_DRAGONSHAPE_SPEED_30_FEET,
  speed20Feet: ARMOR_DRAGONSHAPE_SPEED_20_FEET,
  weightLb: ARMOR_DRAGONSHAPE_WEIGHT_LB,
  materialId: "dragonhide",
  isMetal: false,
  includesMasterwork: true,
  inheritsWildProperty: false,
  casterLevel: ARMOR_DRAGONSHAPE_CASTER_LEVEL,
  auraStrength: "moderate",
  auraSchool: "transmutation",
  priceGp: ARMOR_DRAGONSHAPE_PRICE_GP,
  priceCp: ARMOR_DRAGONSHAPE_PRICE_CP,
  energyResistanceAmount: ARMOR_DRAGONSHAPE_ENERGY_RESISTANCE,
  energyResistanceOrigin: "extraordinary",
  usesPerDay: ARMOR_DRAGONSHAPE_USES_PER_DAY,
  maxDurationHours: ARMOR_DRAGONSHAPE_MAX_DURATION_HOURS,
  maxDurationSeconds: 25_200,
  maxDurationRounds: ARMOR_DRAGONSHAPE_MAX_DURATION_ROUNDS,
});

export const DRAGONSHAPE_COLORS: readonly DragonshapeColor[] = Object.freeze([
  "black",
  "blue",
  "brass",
  "bronze",
  "copper",
  "gold",
  "green",
  "red",
  "silver",
  "white",
]);

export const DRAGONSHAPE_ENERGY_LABEL_PT: Readonly<Record<DragonshapeEnergyType, string>> =
  Object.freeze({
    acid: "Ácido",
    cold: "Frio",
    electricity: "Eletricidade",
    fire: "Fogo",
  });

interface VariantSeed {
  readonly color: DragonshapeColor;
  readonly family: DragonshapeDragonFamily;
  readonly colorLabelPt: string;
  readonly colorLabelEn: string;
  readonly energyType: DragonshapeEnergyType;
  readonly tokenId: string;
  readonly tokenUrl: string;
  readonly extraAliases: readonly string[];
}

const VARIANT_SEEDS: readonly VariantSeed[] = [
  {
    color: "black",
    family: "chromatic",
    colorLabelPt: "Preto",
    colorLabelEn: "Black",
    energyType: "acid",
    tokenId: "dragao-codex-black",
    tokenUrl: "/minis/tokens/monsters/dragao-codex-black.glb",
    extraAliases: ["dragao preto", "dragão preto", "dragao negro", "dragão negro"],
  },
  {
    color: "blue",
    family: "chromatic",
    colorLabelPt: "Azul",
    colorLabelEn: "Blue",
    energyType: "electricity",
    tokenId: "dragao-codex-blue",
    tokenUrl: "/minis/tokens/monsters/dragao-codex-blue.glb",
    extraAliases: ["dragao azul", "dragão azul"],
  },
  {
    color: "brass",
    family: "metallic",
    colorLabelPt: "Latão",
    colorLabelEn: "Brass",
    energyType: "fire",
    tokenId: "dragao-codex-brass",
    tokenUrl: "/minis/tokens/monsters/dragao-codex-brass.glb",
    extraAliases: ["dragao de latao", "dragão de latão", "latao"],
  },
  {
    color: "bronze",
    family: "metallic",
    colorLabelPt: "Bronze",
    colorLabelEn: "Bronze",
    energyType: "electricity",
    tokenId: "dragao-codex-bronze",
    tokenUrl: "/minis/tokens/monsters/dragao-codex-bronze.glb",
    extraAliases: ["dragao de bronze", "dragão de bronze"],
  },
  {
    color: "copper",
    family: "metallic",
    colorLabelPt: "Cobre",
    colorLabelEn: "Copper",
    energyType: "acid",
    tokenId: "dragao-codex-copper",
    tokenUrl: "/minis/tokens/monsters/dragao-codex-copper.glb",
    extraAliases: ["dragao de cobre", "dragão de cobre"],
  },
  {
    color: "gold",
    family: "metallic",
    colorLabelPt: "Ouro",
    colorLabelEn: "Gold",
    energyType: "fire",
    tokenId: "dragao-codex-gold",
    tokenUrl: "/minis/tokens/monsters/dragao-codex-gold.glb",
    extraAliases: ["dragao dourado", "dragão dourado", "dragao de ouro", "dragão de ouro"],
  },
  {
    color: "green",
    family: "chromatic",
    colorLabelPt: "Verde",
    colorLabelEn: "Green",
    energyType: "acid",
    tokenId: "dragao-codex-green",
    tokenUrl: "/minis/tokens/monsters/dragao-codex-green.glb",
    extraAliases: ["dragao verde", "dragão verde"],
  },
  {
    color: "red",
    family: "chromatic",
    colorLabelPt: "Vermelho",
    colorLabelEn: "Red",
    energyType: "fire",
    tokenId: "dragao-vermelho",
    tokenUrl: "/minis/tokens/monsters/dragao-codex.glb",
    extraAliases: ["dragao vermelho", "dragão vermelho"],
  },
  {
    color: "silver",
    family: "metallic",
    colorLabelPt: "Prata",
    colorLabelEn: "Silver",
    energyType: "cold",
    tokenId: "dragao-codex-silver",
    tokenUrl: "/minis/tokens/monsters/dragao-codex-silver.glb",
    extraAliases: ["dragao de prata", "dragão de prata", "dragao prateado", "dragão prateado"],
  },
  {
    color: "white",
    family: "chromatic",
    colorLabelPt: "Branco",
    colorLabelEn: "White",
    energyType: "cold",
    tokenId: "dragao-codex-white",
    tokenUrl: "/minis/tokens/monsters/dragao-codex-white.glb",
    extraAliases: ["dragao branco", "dragão branco"],
  },
];

function buildVariant(seed: VariantSeed): ArmorOfDragonshapeVariant {
  const itemId: ArmorDragonshapeItemId = `armor-dragonshape-${seed.color}`;
  const energyLabelPt = DRAGONSHAPE_ENERGY_LABEL_PT[seed.energyType];
  const namePt = `Armadura da Forma Dracônica (${seed.colorLabelPt})`;
  const nameEn = `Armor of Dragonshape (${seed.colorLabelEn})`;
  const aliases = Object.freeze(
    Array.from(
      new Set([
        itemId,
        "armor of dragonshape",
        "armadura da forma draconica",
        "armadura da forma dracônica",
        `armor of dragonshape ${seed.color}`,
        `armor of dragonshape (${seed.color})`,
        `armadura da forma draconica ${seed.colorLabelPt.toLowerCase()}`,
        `armadura da forma dracônica (${seed.colorLabelPt.toLowerCase()})`,
        "dragoncraft hide armor",
        ...seed.extraAliases,
      ]),
    ),
  );
  return Object.freeze({
    itemId,
    color: seed.color,
    family: seed.family,
    colorLabelPt: seed.colorLabelPt,
    colorLabelEn: seed.colorLabelEn,
    namePt,
    nameEn,
    aliases,
    energyType: seed.energyType,
    energyLabelPt,
    tokenId: seed.tokenId,
    tokenUrl: seed.tokenUrl,
    mechanics: ARMOR_DRAGONSHAPE_MECHANICS,
  });
}

/** As 10 variantes reais por cor da Armadura da Forma Dracônica. */
export const ARMOR_DRAGONSHAPE_VARIANTS: readonly ArmorOfDragonshapeVariant[] = Object.freeze(
  VARIANT_SEEDS.map(buildVariant),
);

export const ARMOR_DRAGONSHAPE_VARIANT_BY_COLOR: Readonly<
  Record<DragonshapeColor, ArmorOfDragonshapeVariant>
> = Object.freeze(
  Object.fromEntries(ARMOR_DRAGONSHAPE_VARIANTS.map((v) => [v.color, v])) as Record<
    DragonshapeColor,
    ArmorOfDragonshapeVariant
  >,
);

export const ARMOR_DRAGONSHAPE_VARIANT_BY_ITEM_ID: Readonly<
  Record<ArmorDragonshapeItemId, ArmorOfDragonshapeVariant>
> = Object.freeze(
  Object.fromEntries(ARMOR_DRAGONSHAPE_VARIANTS.map((v) => [v.itemId, v])) as Record<
    ArmorDragonshapeItemId,
    ArmorOfDragonshapeVariant
  >,
);

const COLOR_SET = new Set<string>(DRAGONSHAPE_COLORS);
const ITEM_ID_SET = new Set<string>(ARMOR_DRAGONSHAPE_VARIANTS.map((v) => v.itemId));

/** Verifica estritamente se um valor é uma das 10 cores canônicas (sem matching livre/substring). */
export function isDragonshapeColor(value: unknown): value is DragonshapeColor {
  return typeof value === "string" && COLOR_SET.has(value);
}

/** Verifica estritamente se um ID é uma das 10 variantes canônicas `armor-dragonshape-<cor>`. */
export function isArmorOfDragonshapeItemId(itemId: unknown): itemId is ArmorDragonshapeItemId {
  return typeof itemId === "string" && ITEM_ID_SET.has(itemId);
}

/** Extrai a cor canônica de um `itemId` exato (retorna `null` para qualquer ID fora da tabela fechada). */
export function parseArmorOfDragonshapeItemId(itemId: unknown): DragonshapeColor | null {
  if (!isArmorOfDragonshapeItemId(itemId)) return null;
  return ARMOR_DRAGONSHAPE_VARIANT_BY_ITEM_ID[itemId].color;
}

/** Retorna a variante canônica por cor ou `itemId` exato (nunca por nome livre). */
export function getArmorOfDragonshapeVariant(
  colorOrItemId: string | null | undefined,
): ArmorOfDragonshapeVariant | null {
  if (!colorOrItemId) return null;
  if (isDragonshapeColor(colorOrItemId)) {
    return ARMOR_DRAGONSHAPE_VARIANT_BY_COLOR[colorOrItemId];
  }
  if (isArmorOfDragonshapeItemId(colorOrItemId)) {
    return ARMOR_DRAGONSHAPE_VARIANT_BY_ITEM_ID[colorOrItemId];
  }
  return null;
}

export function listArmorOfDragonshapeVariants(): readonly ArmorOfDragonshapeVariant[] {
  return ARMOR_DRAGONSHAPE_VARIANTS;
}

/** Dragoncraft Hide é fabricada em couro de dragão (sem metal) e sempre respeita o juramento de Druida. */
export function isDruidLegalDragoncraftArmor(): true {
  return true;
}

function variantSummaryPt(v: ArmorOfDragonshapeVariant): string {
  return (
    `Gibão de peles dragoncraft +3 (${v.colorLabelPt}, 23.165 PO, 25 lb, conta como leve, +6 CA total, DES máx. +4, ACP −1, falha arcana 20%): ` +
    `resistência extraordinária 5 a ${v.energyLabelPt.toLowerCase()} e, para portador com Forma Selvagem, 1/dia assumir dragão Pequeno/Médio da mesma cor por até 7h sem gastar usos normais de Forma Selvagem.`
  );
}

function variantDescriptionPt(v: ArmorOfDragonshapeVariant): string {
  return (
    `Armadura específica de couro de dragão ${v.colorLabelPt.toLowerCase()} (Draconomicon 3.5, pp. 117–118; NC 7º; Transmutação moderada; 23.165 PO; 25 lb). ` +
    `Trata-se de um gibão de peles dragoncraft +3 sem metal (+3 base +3 aprimoramento = +6 CA; conta como armadura leve para deslocamento, DES máx. +4, penalidade de armadura −1 já incluindo obra-prima/dragoncraft, falha arcana 20%). ` +
    `Enquanto vestida e ativa, concede resistência extraordinária (Ext) 5 a ${v.energyLabelPt.toLowerCase()} (não empilha com resistência maior nem funciona como bônus em TR). ` +
    `Uma vez por dia por instância, um portador que já possua a habilidade de classe Forma Selvagem pode assumir a forma de um dragão verdadeiro Pequeno ou Médio da cor ${v.colorLabelPt.toLowerCase()} por até 7 horas (25.200 s / 4.200 rodadas), sem consumir usos normais de Forma Selvagem. ` +
    `Não concede Forma Selvagem a quem não a possui, não concede o talento Dragon Wild Shape, não concede sopro (Sob), magias ou qualidades especiais raciais da forma e não herda automaticamente a propriedade Selvagem (Wild +3).`
  );
}

/**
 * Snapshot resolvido compatível com `ResolvedInstanceSnapshot` e `resolveLoadout`:
 * - `armorStats.armorBonus = 3` (base do Gibão de Peles)
 * - `bonuses = [{ target: "ac", bonusType: "enhancement", amount: 3 }]` (aprimoramento +3 único -> 3 + 3 = +6 CA)
 * - `armorStats.checkPenalty = -1` (sem bônus extra `masterwork` em `bonuses`, evitando reduzir para 0)
 * - `armorKind = "light"` (Dragoncraft conta 1 categoria mais leve: Média -> Leve, mantendo 30/20 pés)
 */
export function buildArmorOfDragonshapeResolvedSnapshot(
  color: DragonshapeColor,
  options?: { support?: SupportLevel },
): ResolvedInstanceSnapshot {
  const v = ARMOR_DRAGONSHAPE_VARIANT_BY_COLOR[color];
  const m = v.mechanics;
  return {
    namePt: v.namePt,
    slot: "armor",
    summaryPt: variantSummaryPt(v),
    magical: true,
    priceCp: m.priceCp,
    weightLb: m.weightLb,
    support: options?.support ?? ARMOR_DRAGONSHAPE_DEFAULT_SUPPORT,
    bonuses: [
      {
        target: "ac",
        bonusType: "enhancement",
        amount: m.enhancementBonus,
      },
    ],
    baseId: m.baseArmorId,
    armorKind: m.effectiveArmorCategory,
    armorStats: {
      armorBonus: m.baseArmorBonus,
      maxDex: m.maxDex,
      checkPenalty: m.effectiveCheckPenalty,
      spellFailure: m.spellFailure,
    },
    consumable: false,
  };
}

/** Entrada de catálogo legado compatível com `CatalogItem` (sem duplicar +3 nem alterar arquivos compartilhados). */
export function buildArmorOfDragonshapeCatalogItem(color: DragonshapeColor): CatalogItem {
  const v = ARMOR_DRAGONSHAPE_VARIANT_BY_COLOR[color];
  const m = v.mechanics;
  return {
    id: v.itemId,
    name: v.namePt,
    slot: "armor",
    summary: variantSummaryPt(v),
    price: m.priceGp,
    magical: true,
    armorKind: m.effectiveArmorCategory,
    baseId: m.baseArmorId,
    editionScope: "dvinte-variant",
    bonuses: [{ kind: "enhancement", amount: m.enhancementBonus }],
    special: {
      maxDex: m.maxDex,
      checkPenalty: m.effectiveCheckPenalty,
      spellFailure: m.spellFailure,
      countsAsLightArmor: true,
      dailyEffect: {
        id: "armor-dragonshape-transform",
        labelPt: `Forma Dracônica (${v.colorLabelPt}, Pequeno/Médio, até 7h)`,
        usesPerDay: m.usesPerDay,
        support: "manual",
      },
      sourceRefPt: `${ARMOR_DRAGONSHAPE_SOURCE_REF_PT} · ${v.colorLabelPt} (${v.energyLabelPt} 5 Ext)`,
    },
  };
}

/** Entrada de compêndio compatível com `MagicItemEntrySchema` (suporte honesto `reference` por padrão; `partial` nos hosts integrados). */
export function buildArmorOfDragonshapeCompendiumEntry(
  color: DragonshapeColor,
  options?: {
    support?: SupportLevel;
    supportedModes?: readonly SupportedMode[];
    limitationsPt?: string;
  },
): MagicItemEntry {
  const v = ARMOR_DRAGONSHAPE_VARIANT_BY_COLOR[color];
  const m = v.mechanics;
  const support = options?.support ?? ARMOR_DRAGONSHAPE_DEFAULT_SUPPORT;
  const supportedModes: SupportedMode[] = options?.supportedModes
    ? [...options.supportedModes]
    : support === "reference"
      ? ["compendium"]
      : [...ARMOR_DRAGONSHAPE_INTEGRATED_MODES];
  const limitationsPt =
    options?.limitationsPt ??
    (support === "reference"
      ? "Fatia A/B isolada: contrato puro validado; loja, compra, equipamento na ficha, runtime de transformação e persistência de carga diária entram apenas na integração serial pós-Wild/Clasp."
      : ARMOR_DRAGONSHAPE_INTEGRATED_LIMITATIONS_PT);
  return {
    id: v.itemId,
    kind: "magic-item",
    category: "specific-armor",
    slot: "armor",
    ruleset: COMPENDIUM_RULESET,
    rulesVersion: COMPENDIUM_RULES_VERSION,
    editionScope: "dvinte-variant",
    namePt: v.namePt,
    nameEn: v.nameEn,
    aliases: [...v.aliases],
    tags: [
      "item-magico",
      "armadura-especifica",
      "armadura",
      "dragoncraft",
      "dragonhide",
      "forma-selvagem",
      "druida",
      "draconomicon",
      `dragao-${v.color}`,
      `resistencia-${v.energyType}`,
      "dvinte-variant",
    ],
    source: {
      collection: ARMOR_DRAGONSHAPE_SOURCE_COLLECTION_PT,
      file: "lib/rules/armor-dragonshape/catalog.ts",
      anchor: v.itemId,
      commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
      license: "non-ogl-supplement-mechanics",
      oglStatus: "mechanics-only-non-ogl",
    },
    translation: { status: "reviewed-pt", wave: 1 },
    summaryPt: variantSummaryPt(v),
    descriptionPt: variantDescriptionPt(v),
    support,
    supportedModes,
    limitationsPt,
    effectRef: "equipment.specific-armor.armor-dragonshape",
    relatedIds: ["armor-hide", "material-dragonhide"],
    price: { kind: "priced", amountCp: m.priceCp },
    weightLb: m.weightLb,
    aura: { strength: m.auraStrength, schools: [m.auraSchool] },
    casterLevel: m.casterLevel,
    activation: "special",
    usesPerDay: m.usesPerDay,
    prerequisites: {
      feats: ["craft-magic-arms-and-armor", "dragoncrafter"],
      spells: [],
      minCasterLevel: m.casterLevel,
      otherPt: [
        "Habilidade de classe Forma Selvagem (fabricação)",
        `Couro de dragão ${v.colorLabelPt.toLowerCase()} (dragoncraft)`,
      ],
    },
    bonuses: [
      {
        target: "ac",
        bonusType: "enhancement",
        amount: m.enhancementBonus,
      },
    ],
    baseId: m.baseArmorId,
  };
}

/** Entrada de índice compatível com `CompendiumIndexEntrySchema`. */
export function buildArmorOfDragonshapeIndexEntry(
  color: DragonshapeColor,
  options?: { support?: SupportLevel; supportedModes?: readonly SupportedMode[]; limitationsPt?: string },
): CompendiumIndexEntry {
  const entry = buildArmorOfDragonshapeCompendiumEntry(color, options);
  return {
    id: entry.id,
    kind: entry.kind,
    category: entry.category,
    editionScope: entry.editionScope,
    namePt: entry.namePt,
    nameEn: entry.nameEn,
    aliases: [...entry.aliases],
    tags: [...entry.tags],
    summaryPt: entry.summaryPt,
    support: entry.support,
    supportedModes: [...entry.supportedModes],
    priceCp: ARMOR_DRAGONSHAPE_PRICE_CP,
    priced: true,
    slot: "armor",
    translationStatus: entry.translation.status,
    rulesVersion: entry.rulesVersion,
  };
}

/**
 * Constrói uma instância de inventário imutável da Armadura da Forma Dracônica.
 * Jamais preenche `charges`/`maxCharges` de consumível destrutivo (carga diária fica no ledger separado).
 */
export function buildArmorOfDragonshapeInventoryInstance(
  input: ArmorDragonshapeInventoryBuildInput,
): InventoryItemInstance {
  const instanceId = input.instanceId.trim();
  if (!instanceId) {
    throw new Error("instanceId obrigatório para criar instância da Armadura da Forma Dracônica.");
  }
  if (!isDragonshapeColor(input.color)) {
    throw new Error(`Cor inválida para Armadura da Forma Dracônica: "${String(input.color)}".`);
  }
  const variant = ARMOR_DRAGONSHAPE_VARIANT_BY_COLOR[input.color];
  return {
    instanceId,
    itemId: variant.itemId,
    quantity: 1,
    identified: true,
    origin: input.origin,
    ...(input.boundSlot ? { boundSlot: input.boundSlot } : {}),
    ...(input.paidCp !== undefined ? { paidCp: input.paidCp } : {}),
    ...(input.campaignId ? { campaignId: input.campaignId } : {}),
    rulesVersion: COMPENDIUM_RULES_VERSION,
    resolved: buildArmorOfDragonshapeResolvedSnapshot(input.color, {
      support: input.support,
    }),
  };
}

/**
 * Validação autoritativa estrita de integridade de uma instância da Armadura da Forma Dracônica.
 * Rejeita itens sem cor, IDs forjados, instâncias não identificadas, uso indevido do campo
 * destrutivo `charges`, adulteração de aprimoramento/preço ou injeção automática de `Wild`.
 */
export function validateArmorOfDragonshapeInstance(
  instance: InventoryItemInstance | null | undefined,
): ArmorDragonshapeInstanceValidation {
  if (!instance) {
    return {
      valid: false,
      variant: null,
      instanceId: null,
      errorsPt: ["Instância de armadura ausente."],
    };
  }
  const errorsPt: string[] = [];
  const instanceId = typeof instance.instanceId === "string" ? instance.instanceId.trim() : "";
  if (!instanceId) {
    errorsPt.push("Instância da Armadura da Forma Dracônica sem instanceId válido.");
  }

  const variant = isArmorOfDragonshapeItemId(instance.itemId)
    ? ARMOR_DRAGONSHAPE_VARIANT_BY_ITEM_ID[instance.itemId]
    : null;
  if (!variant) {
    errorsPt.push(
      `ID de item inválido ou sem variante de cor canônica: "${String(instance.itemId)}".`,
    );
  }

  if (instance.identified === false) {
    errorsPt.push("A armadura não está identificada e não pode ter seu poder dracônico ativado.");
  }

  if (instance.quantity !== 1) {
    errorsPt.push(
      `Uma instância específica de Armadura da Forma Dracônica deve ter quantity = 1 (recebido: ${instance.quantity}).`,
    );
  }

  if (instance.charges !== undefined || instance.maxCharges !== undefined) {
    errorsPt.push(
      "A carga diária da Armadura da Forma Dracônica não pode usar InventoryItemInstance.charges (consumível destrutivo); use o ledger diário por instância.",
    );
  }

  if (instance.composition?.specialAbilityIds?.includes(WILD_PROPERTY_ID_GUARD)) {
    errorsPt.push(
      "A Armadura da Forma Dracônica não herda automaticamente a propriedade Wild (+3) sem adjudicação/composição específica.",
    );
  }

  if (instance.resolved) {
    if (instance.resolved.slot !== "armor") {
      errorsPt.push(`Slot resolvido inválido (${instance.resolved.slot}); esperado "armor".`);
    }
    if (instance.resolved.consumable) {
      errorsPt.push("Armadura da Forma Dracônica não pode ser marcada como consumível.");
    }
    if (instance.resolved.priceCp !== ARMOR_DRAGONSHAPE_PRICE_CP) {
      errorsPt.push(
        `Preço resolvido divergente (${String(instance.resolved.priceCp)} PC; esperado ${ARMOR_DRAGONSHAPE_PRICE_CP} PC).`,
      );
    }
    const enhancementBonuses = instance.resolved.bonuses.filter(
      (b) => b.target === "ac" && b.bonusType === "enhancement",
    );
    const enhancementTotal = enhancementBonuses.reduce((sum, b) => sum + b.amount, 0);
    if (enhancementBonuses.length !== 1 || enhancementTotal !== ARMOR_DRAGONSHAPE_ENHANCEMENT_BONUS) {
      errorsPt.push(
        `Aprimoramento de CA inválido na instância (${enhancementTotal}; esperado exatamente +3 único sem duplicação).`,
      );
    }
    const masterworkBonuses = instance.resolved.bonuses.filter((b) => b.bonusType === "masterwork");
    if (masterworkBonuses.length > 0 && instance.resolved.armorStats?.checkPenalty === -1) {
      errorsPt.push(
        "Bônus masterwork duplicado com ACP -1 já reduzida por dragoncraft (reduziria ACP indevidamente para 0).",
      );
    }
    if (instance.resolved.armorStats) {
      if (instance.resolved.armorStats.armorBonus !== ARMOR_DRAGONSHAPE_BASE_ARMOR_BONUS) {
        errorsPt.push(
          `armorStats.armorBonus deve ser a base +3 do gibão de peles (recebido: +${instance.resolved.armorStats.armorBonus}) para não somar +3 duas vezes.`,
        );
      }
      if (instance.resolved.armorStats.maxDex !== ARMOR_DRAGONSHAPE_MAX_DEX) {
        errorsPt.push(
          `DES máxima inválida (${String(instance.resolved.armorStats.maxDex)}; esperado +4).`,
        );
      }
      if (instance.resolved.armorStats.checkPenalty !== ARMOR_DRAGONSHAPE_CHECK_PENALTY) {
        errorsPt.push(
          `Penalidade de armadura inválida (${instance.resolved.armorStats.checkPenalty}; esperado -1 para dragoncraft hide).`,
        );
      }
      if (instance.resolved.armorStats.spellFailure !== ARMOR_DRAGONSHAPE_SPELL_FAILURE) {
        errorsPt.push(
          `Falha arcana inválida (${instance.resolved.armorStats.spellFailure}%; esperado 20%).`,
        );
      }
    }
  }

  return {
    valid: errorsPt.length === 0 && variant !== null && instanceId.length > 0,
    variant,
    instanceId: instanceId || null,
    errorsPt,
  };
}
