import type { BaneDesignation } from "@/lib/data/compendium/bane-designation";
import { parseLegacyComposedId } from "@/lib/data/compendium/aliases";
import {
  COMPENDIUM_RULESET,
  COMPENDIUM_RULES_VERSION,
  SRD_UPSTREAM_SOURCE,
} from "@/lib/data/compendium/legal";
import type {
  CompendiumIndexEntry,
  InventoryItemInstance,
  MagicItemEntry,
  SpecialMaterialId,
  SupportLevel,
} from "@/lib/data/compendium/schema";
import type { CatalogItem, ItemBonus, Loadout } from "@/lib/data/srd/items";
import type { MonsterDef } from "@/lib/data/srd/monsters";
import {
  ARMOR_DRAGONSHAPE_INTEGRATED_LIMITATIONS_PT,
  ARMOR_DRAGONSHAPE_INTEGRATED_SUPPORT,
  buildArmorOfDragonshapeCompendiumEntry,
  isArmorOfDragonshapeItemId,
  parseArmorOfDragonshapeItemId,
} from "./armor-dragonshape/catalog";
import type {
  Ability,
  AbilityScores,
  ActiveTransformation,
  CharacterBuild,
  Combatant,
  EquipSlot,
  GearKey,
  RollModifier,
  SaveType,
  TransformationBaseSnapshot,
  TransformationSourceKind,
} from "./types";

/** ID canônico da propriedade especial Wild (SRD 3.5 OGL 1.0a, equivalente +3). */
export const WILD_PROPERTY_ID = "ability-prot-wild" as const;

/** ID canônico do Fecho Selvagem (Magic Item Compendium, p. 190, 4.000 PO). */
export const WILDING_CLASP_ITEM_ID = "wilding-clasp" as const;

/** Preço canônico do Wilding Clasp (MIC p. 190): 4.000 PO = 400.000 PC. */
export const WILDING_CLASP_PRICE_GP = 4_000;
export const WILDING_CLASP_PRICE_CP = WILDING_CLASP_PRICE_GP * 100;

/** Versão da máscara de equipamento por instância em transformações. */
export const WILD_SHAPE_EQUIPMENT_MASK_VERSION = "ws-equip-v1" as const;

export const WORN_GEAR_SLOTS: readonly GearKey[] = [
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

const WORN_GEAR_SLOT_SET = new Set<string>(WORN_GEAR_SLOTS);

/**
 * Espaços elegíveis para vínculo com Fecho Selvagem (Wilding Clasp, MIC p. 190):
 * itens vestidos no corpo. Armas empunhadas, bens de mochila, itens slotless e
 * armaduras/escudos (cobertos pela propriedade SRD Wild +3) ficam bloqueados.
 */
export function canAttachWildingClaspToSlot(slot: string | null | undefined): slot is GearKey {
  return Boolean(slot && WORN_GEAR_SLOT_SET.has(slot));
}

export const SLOT_LABEL_PT: Readonly<Record<EquipSlot | "slotless", string>> = {
  weapon: "Arma",
  weapon2: "Arma secundária",
  armor: "Armadura",
  shield: "Escudo",
  head: "Cabeça",
  eyes: "Olhos",
  neck: "Pescoço",
  shoulders: "Ombros",
  body: "Corpo",
  torso: "Torso",
  arms: "Braços",
  hands: "Mãos",
  ring1: "Anel 1",
  ring2: "Anel 2",
  waist: "Cintura",
  feet: "Pés",
  slotless: "Sem espaço",
};

/**
 * Bases legais para forja em Couro de Dragão (Dragonhide, SRD 3.5 special-materials.md):
 * gibão de peles, loriga segmentada, meia-armadura, peitoral, armadura completa e escudos leves/pesados.
 */
export const DRAGONHIDE_ELIGIBLE_BASE_IDS = new Set<string>([
  "armor-hide",
  "hide",
  "banded-mail",
  "half-plate",
  "breastplate",
  "full-plate",
  "light-wooden",
  "shield-heavy-wooden",
  "shield-light-steel",
  "heavy-steel",
]);

/** Armaduras base sem metal permitidas ao Druida sem alterar material (PHB 3.5 p. 35). */
const NON_METAL_BASE_ARMOR_IDS = new Set<string>([
  "none",
  "padded",
  "leather",
  "armor-hide",
  "hide",
  "leather-soulfire",
]);

/** Armaduras base que contêm metal e violam o juramento do Druida se não forem de Couro de Dragão. */
const METAL_BASE_ARMOR_IDS = new Set<string>([
  "studded-leather",
  "chain-shirt",
  "scale-mail",
  "chainmail",
  "breastplate",
  "splint-mail",
  "banded-mail",
  "half-plate",
  "full-plate",
]);

/** Escudos base que contêm metal e violam o juramento do Druida se não forem de madeira/madeira negra/couro de dragão. */
const METAL_BASE_SHIELD_IDS = new Set<string>([
  "buckler",
  "shield-light-steel",
  "heavy-steel",
]);

const METAL_SPECIAL_MATERIALS = new Set<SpecialMaterialId>([
  "adamantine",
  "cold-iron",
  "mithral",
  "alchemical-silver",
]);

const NON_METAL_SPECIAL_MATERIALS = new Set<SpecialMaterialId>([
  "dragonhide",
  "darkwood",
]);

/** Extrai o bônus (+1..+5) do Amuleto dos Punhos Poderosos (SRD 3.5, slot pescoço). */
export function amuletOfMightyFistsBonus(itemId: string | null | undefined): number {
  if (!itemId) return 0;
  const match = itemId.trim().toLowerCase().match(/^amulet-(?:of-)?mighty-fists-([1-5])$/);
  return match ? Number(match[1]) : 0;
}

export function isAmuletOfMightyFistsId(itemId: string | null | undefined): boolean {
  return amuletOfMightyFistsBonus(itemId) > 0;
}

/** Catálogo suplementar isolado para Fecho Selvagem (MIC p. 190) — texto mecânico próprio, sem cópia comercial. */
export const WILDING_CLASP_CATALOG_ITEM: CatalogItem = {
  id: WILDING_CLASP_ITEM_ID,
  name: "Fecho Selvagem (Wilding Clasp)",
  slot: "goods",
  summary:
    "Magic Item Compendium, p. 190 (4.000 PO): prende-se a 1 item vestido equipado antes da Forma Selvagem (sem ocupar espaço extra) para preservá-lo ativo se a forma animal puder vesti-lo.",
  price: WILDING_CLASP_PRICE_GP,
  magical: true,
  editionScope: "dvinte-variant",
  bonuses: [],
  special: {
    sourceRefPt: "Magic Item Compendium, p. 190 (4.000 PO)",
  },
};

export const WILDING_CLASP_COMPENDIUM_ENTRY: MagicItemEntry = {
  id: WILDING_CLASP_ITEM_ID,
  kind: "magic-item",
  category: "wondrous",
  slot: "slotless",
  ruleset: COMPENDIUM_RULESET,
  rulesVersion: COMPENDIUM_RULES_VERSION,
  editionScope: "dvinte-variant",
  namePt: "Fecho Selvagem (Wilding Clasp)",
  nameEn: "Wilding Clasp",
  aliases: [
    "wilding clasp",
    "wilding-clasp",
    "fecho selvagem",
    "broche selvagem",
    "clasp",
  ],
  tags: ["item-magico", "maravilhoso", "slotless", "forma-selvagem", "druida", "mic", "dvinte-variant"],
  source: {
    collection: "Suplemento D&D 3.5 — Magic Item Compendium, p. 190 (regras mecânicas em texto próprio)",
    file: "lib/rules/wild-shape-equipment.ts",
    anchor: "wilding-clasp",
    commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
    license: "non-ogl-supplement-mechanics",
    oglStatus: "mechanics-only-non-ogl",
  },
  translation: { status: "reviewed-pt", wave: 1 },
  summaryPt:
    "Fecho de ouro sem espaço corporal (4.000 PO, MIC p. 190): prende-se a 1 item vestido equipado na forma normal para evitar que se funda na Forma Selvagem, desde que a nova forma possa vesti-lo.",
  descriptionPt:
    "Corrente curta com fecho (Magic Item Compendium, p. 190; 4.000 PO; NC 5º; Transmutação tênue). Prende-se a uma única instância de item vestido equipada antes de usar Forma Selvagem, sem consumir espaço corporal adicional. Evita que o item vinculado se funda à forma animal desde que a anatomia da nova forma permita vesti-lo. Não concede mãos, fala ou ativação impossível, não funciona em armaduras/escudos (cobertos pela propriedade Wild +3) nem em Metamorfose genérica.",
  support: "partial",
  supportedModes: ["compendium", "sheet", "shop"],
  relatedIds: [WILD_PROPERTY_ID],
  price: { kind: "priced", amountCp: WILDING_CLASP_PRICE_CP },
  weightLb: 0,
  aura: { strength: "faint", schools: ["transmutation"] },
  casterLevel: 5,
  activation: "continuous",
  prerequisites: {
    feats: ["craft-wondrous-item"],
    spells: [],
    minCasterLevel: 5,
    otherPt: ["Habilidade de classe Forma Selvagem (fabricação)"],
  },
  bonuses: [],
};

export const WILDING_CLASP_INDEX_ENTRY: CompendiumIndexEntry = {
  id: WILDING_CLASP_COMPENDIUM_ENTRY.id,
  kind: "magic-item",
  category: "wondrous",
  editionScope: "dvinte-variant",
  namePt: WILDING_CLASP_COMPENDIUM_ENTRY.namePt,
  nameEn: WILDING_CLASP_COMPENDIUM_ENTRY.nameEn,
  aliases: WILDING_CLASP_COMPENDIUM_ENTRY.aliases,
  tags: WILDING_CLASP_COMPENDIUM_ENTRY.tags,
  summaryPt: WILDING_CLASP_COMPENDIUM_ENTRY.summaryPt,
  support: "partial",
  supportedModes: WILDING_CLASP_COMPENDIUM_ENTRY.supportedModes,
  priceCp: WILDING_CLASP_PRICE_CP,
  priced: true,
  slot: "slotless",
  translationStatus: "reviewed-pt",
  rulesVersion: COMPENDIUM_RULES_VERSION,
};

const AMULET_OF_MIGHTY_FISTS_PRICES_GP: Readonly<Record<number, number>> = {
  1: 6_000,
  2: 24_000,
  3: 54_000,
  4: 96_000,
  5: 150_000,
};

/** Resolve itens suplementares isolados (Wilding Clasp e Amulet of Mighty Fists +1..+5) para `getCatalogItem`. */
export function getWildShapeSupplementCatalogItem(id: string | null | undefined): CatalogItem | null {
  if (!id) return null;
  const norm = id.trim().toLowerCase();
  if (norm === WILDING_CLASP_ITEM_ID) {
    return WILDING_CLASP_CATALOG_ITEM;
  }
  const mightyBonus = amuletOfMightyFistsBonus(norm);
  if (mightyBonus > 0) {
    return {
      id: `amulet-of-mighty-fists-${mightyBonus}`,
      name: `Amuleto dos Punhos Poderosos +${mightyBonus}`,
      slot: "neck",
      summary: `SRD 3.5 (Pescoço): +${mightyBonus} de aprimoramento nas jogadas de ataque e dano com armas naturais e golpes desarmados (não acumula com Presa Mágica Maior; funde na Forma Selvagem salvo com Fecho Selvagem).`,
      price: AMULET_OF_MIGHTY_FISTS_PRICES_GP[mightyBonus]!,
      magical: true,
      editionScope: "core",
      bonuses: [],
      special: {
        sourceRefPt: "SRD 3.5 (OGL 1.0a) — Wondrous Items (Neck)",
      },
    };
  }
  return null;
}

/** Resolve entrada comercial isolada para `economy.ts` (Wilding Clasp e Armadura da Forma Dracônica). */
export function findWildShapeSupplementCompendiumEntry(
  id: string | null | undefined,
): MagicItemEntry | null {
  if (!id) return null;
  const norm = id.trim().toLowerCase();
  if (norm === WILDING_CLASP_ITEM_ID) {
    return WILDING_CLASP_COMPENDIUM_ENTRY;
  }
  const dragonColor = parseArmorOfDragonshapeItemId(norm);
  if (dragonColor) {
    return buildArmorOfDragonshapeCompendiumEntry(dragonColor, {
      support: ARMOR_DRAGONSHAPE_INTEGRATED_SUPPORT,
    });
  }
  return null;
}

/** Sobreposições verdadeiras de nível de suporte para a Loja/Forja após implementação e testes. */
export function getWildShapeCatalogSupportOverride(
  id: string,
): { support: SupportLevel; notePt: string } | null {
  const norm = id.trim().toLowerCase();
  if (isArmorOfDragonshapeItemId(norm)) {
    return {
      support: ARMOR_DRAGONSHAPE_INTEGRATED_SUPPORT,
      notePt: ARMOR_DRAGONSHAPE_INTEGRATED_LIMITATIONS_PT,
    };
  }
  if (norm === WILD_PROPERTY_ID) {
    return {
      support: "partial",
      notePt:
        "SRD 3.5 (Wild, +3 equiv.): preserva automaticamente apenas o bônus de armadura/escudo e seu aprimoramento durante Forma Selvagem (sem penalidade de armadura nem limite de DES). Demais propriedades do item e outros equipamentos continuam fundidos.",
    };
  }
  if (norm === WILDING_CLASP_ITEM_ID) {
    return {
      support: "partial",
      notePt:
        "MIC p. 190 (4.000 PO): prende-se a 1 item vestido equipado na forma normal para mantê-lo ativo na Forma Selvagem (quando compatível com a anatomia da forma).",
    };
  }
  if (isAmuletOfMightyFistsId(norm)) {
    const bonus = amuletOfMightyFistsBonus(norm);
    return {
      support: "partial",
      notePt: `SRD 3.5 (Pescoço): aplica +${bonus} de aprimoramento em ataque e dano apenas em armas naturais/desarmados (sem acumular com Presa Mágica Maior). Na Forma Selvagem funde-se salvo com Fecho Selvagem; conflita no espaço Pescoço com Periapto.`,
    };
  }
  return null;
}

/** Verifica se o personagem possui ao menos 1 nível de Druida. */
export function isDruidBuild(
  build: Pick<CharacterBuild, "classId" | "classes">,
): boolean {
  if (build.classId === "druid") return true;
  return Boolean(build.classes?.some((entry) => entry.classId === "druid" && entry.level > 0));
}

/** Extrai metadados de composição de uma instância ou ID composto legado/canônico. */
export function extractItemCompositionMeta(
  itemId: string | null | undefined,
  instance?: InventoryItemInstance,
): {
  baseId: string;
  materialId?: SpecialMaterialId;
  enhancement: number;
  specialAbilityIds: string[];
} {
  if (instance?.composition) {
    return {
      baseId: instance.composition.baseId,
      ...(instance.composition.materialId ? { materialId: instance.composition.materialId } : {}),
      enhancement: instance.composition.enhancement ?? 0,
      specialAbilityIds: [...(instance.composition.specialAbilityIds ?? [])],
    };
  }
  const parsed = itemId ? parseLegacyComposedId(itemId) : null;
  if (parsed) {
    return {
      baseId: parsed.baseId,
      ...(parsed.materialId ? { materialId: parsed.materialId } : {}),
      enhancement: parsed.enhancement ?? 0,
      specialAbilityIds: [...(parsed.specialAbilityIds ?? [])],
    };
  }
  return {
    baseId: instance?.resolved?.baseId ?? itemId ?? "",
    enhancement: 0,
    specialAbilityIds: [],
  };
}

/** Verifica se uma armadura/escudo possui a propriedade mágica legal `Wild` (+3 equiv., requer +1 mínimo). */
export function itemHasWildProperty(
  itemId: string | null | undefined,
  instance?: InventoryItemInstance,
  expectedSlot?: "armor" | "shield",
): boolean {
  if (!itemId || itemId === "none") return false;
  if (expectedSlot && instance?.resolved?.slot && instance.resolved.slot !== expectedSlot) {
    return false;
  }
  const meta = extractItemCompositionMeta(itemId, instance);
  if (!meta.specialAbilityIds.includes(WILD_PROPERTY_ID)) return false;
  // SRD 3.5: propriedades mágicas exigem ao menos +1 de aprimoramento mágico.
  if (meta.enhancement < 1) return false;
  return true;
}

/** Indica se uma armadura ou escudo é metálico segundo o SRD 3.5 (tratando Gibão de Peles e Armadura da Forma Dracônica como não metálicos). */
export function isMetalArmorOrShield(
  itemId: string | null | undefined,
  instance?: InventoryItemInstance,
): boolean {
  if (!itemId || itemId === "none") return false;
  if (isArmorOfDragonshapeItemId(itemId) || isArmorOfDragonshapeItemId(instance?.itemId)) {
    return false;
  }
  const meta = extractItemCompositionMeta(itemId, instance);
  const baseId = meta.baseId.toLowerCase();
  if (meta.materialId) {
    if (NON_METAL_SPECIAL_MATERIALS.has(meta.materialId)) return false;
    if (METAL_SPECIAL_MATERIALS.has(meta.materialId)) return true;
  }
  if (NON_METAL_BASE_ARMOR_IDS.has(baseId)) return false;
  if (METAL_BASE_ARMOR_IDS.has(baseId)) return true;
  if (METAL_BASE_SHIELD_IDS.has(baseId)) return true;
  return false;
}

/** Valida a restrição de não metal do Druida (PHB 3.5 p. 35) para armaduras e escudos. */
export function druidMetalEquipmentError(
  build: Pick<CharacterBuild, "classId" | "classes">,
  itemId: string | null | undefined,
  instance?: InventoryItemInstance,
): string | null {
  if (!isDruidBuild(build)) return null;
  if (!isMetalArmorOrShield(itemId, instance)) return null;
  const label = instance?.resolved?.namePt ?? itemId ?? "este item";
  return `Druidas não podem usar armaduras ou escudos metálicos (${label}). Utilize versões de couro, gibão de peles, madeira, madeira negra ou couro de dragão (dragonhide).`;
}

/** Valida se um item base pode ser forjado em Couro de Dragão (Dragonhide, SRD 3.5). */
export function isDragonhideEligibleBase(baseId: string): boolean {
  return DRAGONHIDE_ELIGIBLE_BASE_IDS.has(baseId.trim().toLowerCase());
}

/** Vínculo estável 1:1 de um Fecho Selvagem (Wilding Clasp) a uma instância equipada. */
export interface WildingClaspBinding {
  claspInstanceId: string;
  targetInstanceId: string;
  targetSlot?: GearKey;
  attachedAt?: string;
}

export type WildShapeGearStatus =
  | "melded"
  | "compatible"
  | "preserved-wild"
  | "preserved-clasp"
  | "unavailable";

export interface WildShapeEquipmentMaskEntry {
  slot: EquipSlot | "slotless";
  slotLabelPt: string;
  instanceId?: string;
  itemId: string;
  namePt: string;
  status: WildShapeGearStatus;
  preservationSource?: "wild-property" | "wilding-clasp" | "compatible-form";
  claspInstanceId?: string;
  reasonPt: string;
  activeEffectsPt: string[];
  suppressedEffectsPt: string[];
}

export interface EquippedItemRuntimeSnapshot {
  slot: EquipSlot | "slotless";
  instanceId?: string;
  itemId: string;
  namePt: string;
  hasWildProperty: boolean;
  isDruidMetalViolation: boolean;
  wildingClaspInstanceId?: string;
  armorBonus: number;
  armorEnhancement: number;
  shieldBonus: number;
  shieldEnhancement: number;
  naturalArmorEnhancement: number;
  deflection: number;
  resistance: number;
  speedBonus: number;
  abilities: Partial<AbilityScores>;
  skills: Record<string, number>;
  naturalAttackEnhancement: number;
  freedomOfMovement: boolean;
  deathAndNegativeEnergyImmune: boolean;
  blindnessImmune: boolean;
  fearAuraSuppressRadiusFeet: number;
  /** Poderes de ativação manual/palavra de comando que exigem fala ou mãos (nunca liberados em forma animal). */
  commandWordPowerLabelPt?: string;
  /** Outras propriedades não protegidas pela propriedade Wild (ex.: Soulfire em armadura). */
  nonWildSpecialLabelsPt: string[];
  /** Exact bound weapon composition, independent from legacy projected equivalent bonus. */
  weaponV7Evidence?: {enhancement:number;propertyIds:string[];baseId:string;canonicalItemId:string;kind:"melee"|"ranged";rangeIncrement:number;critMultiplier:number;};
  weaponV2Evidence?: {enhancement:number;propertyIds:string[];baneDesignation?:BaneDesignation;baseId?:string;canonicalItemId?:string;};
  /** Actual wondrous item instance bound to its expected body slot. */
  roundItemEvidence?: "cloak-of-displacement-major";
}

export interface CombatantEquipmentProfile {
  schemaVersion: 1;
  isDruid: boolean;
  items: EquippedItemRuntimeSnapshot[];
  baseResistance: number;
  baseDeflection: number;
  baseNaturalArmorEnhancement: number;
  baseSpeedBonus: number;
  baseNaturalAttackEnhancement: number;
  baseFreedomOfMovement: boolean;
  baseDeathAndNegativeEnergyImmune: boolean;
  baseBlindnessImmune: boolean;
  baseFearAuraSuppressRadiusFeet: number;
  baseSkillBonuses: Record<string, number>;
}

export interface WildShapeEquipmentState {
  schemaVersion: 1;
  /** Narrow new snapshot pilot: exact held Medium melee profile in a Large Cave/War Troll. */
  polymorphCaveTrollFit?: { weaponInstanceId: string; weaponAttackId: string; occupiedHands: string[];
    effort: "light" | "one-handed"; sizeAttackPenalty: number };
  /** Curated Large Troll Polymorph gear mask (melds Medium armor, suspends shield even when unarmed). */
  polymorphTrollGearMask?: { formId: "cave-troll" | "war-troll"; armorMelded: boolean; shieldUnavailable: boolean };
  formId: string;
  formNamePt: string;
  sourceKind: TransformationSourceKind;
  equipmentMelds: boolean;
  items: WildShapeEquipmentMaskEntry[];
  preservedArmorBonus: number;
  preservedArmorEnhancement: number;
  preservedArmorLabelPt?: string;
  preservedArmorIsWild: boolean;
  preservedShieldBonus: number;
  preservedShieldEnhancement: number;
  preservedShieldLabelPt?: string;
  preservedShieldIsWild: boolean;
  preservedDeflection: number;
  preservedDeflectionLabelPt?: string;
  preservedResistance: number;
  preservedResistanceLabelPt?: string;
  preservedNaturalArmorEnhancement: number;
  preservedNaturalArmorLabelPt?: string;
  preservedSpeedBonus: number;
  preservedSpeedLabelPt?: string;
  preservedAbilities: Partial<AbilityScores>;
  preservedAbilityLabels: Partial<Record<Ability, string>>;
  preservedSkills: Record<string, number>;
  preservedNaturalAttackEnhancement: number;
  preservedNaturalAttackLabelPt?: string;
  preservedFreedomOfMovement: boolean;
  preservedDeathAndNegativeEnergyImmune: boolean;
  preservedBlindnessImmune: boolean;
  preservedFearAuraSuppressRadiusFeet: number;
  baseResistance: number;
  baseDeflection: number;
}

export interface TransformationBaseEquipmentSnapshot {
  /** Exact pre-shape armor+shield failure probability; absent legacy saves keep prior behavior. */
  arcaneSpellFailurePercent?: number;
  wornArmorEnhancement: number;
  wornShieldEnhancement: number;
  deflection: number;
  wornDeflection: number;
  baseResistance: number;
  equipmentSpeedBonus: number;
  naturalAttackEnhancement: number;
  freedomOfMovement: boolean;
  deathAndNegativeEnergyImmune: boolean;
  blindnessImmune: boolean;
  fearAuraSuppressRadiusFeet: number;
  saveParts?: Record<SaveType, RollModifier[]>;
}

type BuildWithWildShapeExt = CharacterBuild & {
  wildingClaspBindings?: WildingClaspBinding[];
};

type CombatantWithWildShapeExt = Partial<Combatant> & {
  equipmentProfile?: CombatantEquipmentProfile;
  wildShapeEquipmentState?: WildShapeEquipmentState;
  naturalAttackEnhancement?: number;
};

type TransformationWithWildShapeExt = ActiveTransformation & {
  equipmentMaskVersion?: typeof WILD_SHAPE_EQUIPMENT_MASK_VERSION;
  wildShapeEquipmentState?: WildShapeEquipmentState;
};

type BaseSnapshotWithWildShapeExt = TransformationBaseSnapshot & {
  baseEquipmentSnapshot?: TransformationBaseEquipmentSnapshot;
};

export function getWildingClaspBindings(
  build: Pick<CharacterBuild, "inventoryInstances"> | null | undefined,
): WildingClaspBinding[] {
  const raw = (build as BuildWithWildShapeExt | null | undefined)?.wildingClaspBindings;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((binding: unknown) => {
    if (!binding || typeof binding !== "object") return [];
    const b = binding as Partial<WildingClaspBinding>;
    if (typeof b.claspInstanceId !== "string" || !b.claspInstanceId ||
      typeof b.targetInstanceId !== "string" || !b.targetInstanceId) return [];
    return [{
      claspInstanceId: b.claspInstanceId,
      targetInstanceId: b.targetInstanceId,
      ...(canAttachWildingClaspToSlot(b.targetSlot) ? { targetSlot: b.targetSlot } : {}),
      ...(typeof b.attachedAt === "string" ? { attachedAt: b.attachedAt } : {}),
    }];
  });
}

export function withWildingClaspBindings(
  build: CharacterBuild,
  bindings: readonly WildingClaspBinding[],
): CharacterBuild {
  const next: BuildWithWildShapeExt = { ...build };
  if (bindings.length > 0) {
    next.wildingClaspBindings = bindings.map((b) => ({ ...b }));
  } else {
    delete next.wildingClaspBindings;
  }
  return next;
}

export function getCombatantEquipmentProfile(
  actor: Partial<Combatant> | null | undefined,
): CombatantEquipmentProfile | undefined {
  return (actor as CombatantWithWildShapeExt | null | undefined)?.equipmentProfile;
}

export function setCombatantEquipmentProfile(
  actor: Combatant,
  profile: CombatantEquipmentProfile | undefined,
): void {
  const ext = actor as CombatantWithWildShapeExt;
  if (profile) ext.equipmentProfile = profile;
  else delete ext.equipmentProfile;
}

export function getWildShapeEquipmentState(
  actorOrTr: Partial<Combatant> | Partial<ActiveTransformation> | null | undefined,
): WildShapeEquipmentState | undefined {
  if (!actorOrTr) return undefined;
  const fromDirect = (actorOrTr as CombatantWithWildShapeExt).wildShapeEquipmentState;
  if (fromDirect) return fromDirect;
  const tr = (actorOrTr as Partial<Combatant>).activeTransformation as
    | TransformationWithWildShapeExt
    | undefined;
  return tr?.wildShapeEquipmentState;
}

export function setWildShapeEquipmentStateOnTransformation(
  tr: ActiveTransformation,
  state: WildShapeEquipmentState | undefined,
): void {
  const ext = tr as TransformationWithWildShapeExt;
  if (state) {
    ext.equipmentMaskVersion = WILD_SHAPE_EQUIPMENT_MASK_VERSION;
    ext.wildShapeEquipmentState = state;
  } else {
    delete ext.equipmentMaskVersion;
    delete ext.wildShapeEquipmentState;
  }
}

export function setWildShapeEquipmentStateOnCombatant(
  actor: Combatant,
  state: WildShapeEquipmentState | undefined,
): void {
  const ext = actor as CombatantWithWildShapeExt;
  if (state) ext.wildShapeEquipmentState = state;
  else delete ext.wildShapeEquipmentState;
}

export function getCombatantNaturalAttackEnhancement(
  actor: Partial<Combatant> | null | undefined,
): number {
  const ext = actor as CombatantWithWildShapeExt | null | undefined;
  if (!ext) return 0;
  const wsState = getWildShapeEquipmentState(ext);
  if (wsState) return wsState.preservedNaturalAttackEnhancement;
  if (ext.meldedEquipment) return 0;
  return Math.max(0, ext.naturalAttackEnhancement ?? 0);
}

export function setCombatantNaturalAttackEnhancement(actor: Combatant, bonus: number): void {
  const ext = actor as CombatantWithWildShapeExt;
  if (bonus > 0) ext.naturalAttackEnhancement = bonus;
  else delete ext.naturalAttackEnhancement;
}

export function getSnapshotEquipmentState(
  snap: TransformationBaseSnapshot | null | undefined,
): TransformationBaseEquipmentSnapshot | undefined {
  return (snap as BaseSnapshotWithWildShapeExt | null | undefined)?.baseEquipmentSnapshot;
}

export function setSnapshotEquipmentState(
  snap: TransformationBaseSnapshot,
  state: TransformationBaseEquipmentSnapshot,
): void {
  (snap as BaseSnapshotWithWildShapeExt).baseEquipmentSnapshot = state;
}

export function isLegacyTransformationSnapshot(
  tr: ActiveTransformation | null | undefined,
): boolean {
  if (!tr) return false;
  const ext = tr as TransformationWithWildShapeExt;
  return !ext.equipmentMaskVersion && !ext.wildShapeEquipmentState;
}

/** Garante instâncias estáveis mínimas quando uma ficha antiga tem gear/bag sem `inventoryInstances`. */
function ensureStableInstancesForClasp(build: CharacterBuild): InventoryItemInstance[] {
  if (build.inventoryInstances && build.inventoryInstances.length > 0) {
    return build.inventoryInstances.map((inst) => ({ ...inst }));
  }
  const rulesVersion = build.rulesVersion ?? COMPENDIUM_RULES_VERSION;
  const out: InventoryItemInstance[] = [];
  const push = (itemId: string | null | undefined, slotKey: string, boundSlot?: string) => {
    if (!itemId || itemId === "none") return;
    const comp = parseLegacyComposedId(itemId) ?? undefined;
    out.push({
      instanceId: `legacy:${slotKey}:${itemId}`,
      itemId,
      quantity: 1,
      ...(comp ? { composition: comp } : {}),
      identified: true,
      origin: "legacy-migration",
      ...(boundSlot ? { boundSlot } : {}),
      rulesVersion,
    });
  };
  push(build.weaponId, "weapon", "weapon");
  push(build.secondaryWeaponId, "weapon2", "weapon2");
  push(build.armorId, "armor", "armor");
  push(build.shieldId, "shield", "shield");
  for (const [slot, itemId] of Object.entries(build.gear ?? {})) {
    push(itemId, `gear-${slot}`, slot);
  }
  for (const [index, itemId] of (build.bag ?? []).entries()) {
    push(itemId, `bag-${index}`);
  }
  return out;
}

/** Localiza a instância equipada correspondente a um slot corporal da ficha. */
export function findEquippedInstanceForSlot(
  build: Pick<
    CharacterBuild,
    "weaponId" | "secondaryWeaponId" | "armorId" | "shieldId" | "gear" | "inventoryInstances"
  >,
  slot: EquipSlot,
): InventoryItemInstance | undefined {
  const itemId =
    slot === "weapon"
      ? build.weaponId
      : slot === "weapon2"
        ? build.secondaryWeaponId
        : slot === "armor"
          ? build.armorId
          : slot === "shield"
            ? build.shieldId
            : build.gear?.[slot];
  if (!itemId || itemId === "none") return undefined;
  const instances = build.inventoryInstances;
  if (!instances) return undefined;
  return (
    instances.find(
      (inst) => inst.boundSlot === slot && (inst.itemId === itemId || inst.instanceId === itemId),
    ) ??
    instances.find((inst) => inst.boundSlot === slot) ??
    instances.find((inst) => inst.itemId === itemId || inst.instanceId === itemId)
  );
}

/** Retorna todos os vínculos válidos de Wilding Clasp, removendo automaticamente vínculos órfãos/desequipados. */
export function reconcileWildingClaspBindings(build: CharacterBuild): CharacterBuild {
  const bindings = getWildingClaspBindings(build);
  if (bindings.length === 0) return build;
  const instances = build.inventoryInstances ?? [];
  const byInstanceId = new Map(instances.map((inst) => [inst.instanceId, inst]));
  const usedClasps = new Set<string>();
  const usedTargets = new Set<string>();
  const valid: WildingClaspBinding[] = [];

  for (const binding of bindings) {
    if (!binding.claspInstanceId || !binding.targetInstanceId) continue;
    if (binding.claspInstanceId === binding.targetInstanceId) continue;
    if (usedClasps.has(binding.claspInstanceId) || usedTargets.has(binding.targetInstanceId)) {
      continue;
    }
    const claspInst = byInstanceId.get(binding.claspInstanceId);
    const targetInst = byInstanceId.get(binding.targetInstanceId);
    if (!claspInst || claspInst.itemId !== WILDING_CLASP_ITEM_ID) continue;
    if (!targetInst || targetInst.itemId === WILDING_CLASP_ITEM_ID) continue;
    const targetSlot = targetInst.boundSlot;
    if (!canAttachWildingClaspToSlot(targetSlot)) continue;
    const equippedInSlot = build.gear?.[targetSlot];
    if (
      !equippedInSlot ||
      (equippedInSlot !== targetInst.itemId && equippedInSlot !== targetInst.instanceId)
    ) {
      continue;
    }
    usedClasps.add(binding.claspInstanceId);
    usedTargets.add(binding.targetInstanceId);
    valid.push({
      claspInstanceId: binding.claspInstanceId,
      targetInstanceId: binding.targetInstanceId,
      targetSlot,
      ...(binding.attachedAt ? { attachedAt: binding.attachedAt } : {}),
    });
  }

  return withWildingClaspBindings(build, valid);
}

/** Verifica se uma instância específica de Fecho Selvagem está presa a um item equipado. */
export function findWildingClaspBindingByClasp(
  build: CharacterBuild,
  claspInstanceId: string,
): WildingClaspBinding | undefined {
  return getWildingClaspBindings(reconcileWildingClaspBindings(build)).find(
    (b) => b.claspInstanceId === claspInstanceId,
  );
}

/** Verifica se uma instância equipada (ou slot) possui um Fecho Selvagem preso. */
export function findWildingClaspBindingForSlotOrInstance(
  build: CharacterBuild,
  target: { targetInstanceId?: string; targetSlot?: EquipSlot },
): WildingClaspBinding | undefined {
  const reconciled = reconcileWildingClaspBindings(build);
  const bindings = getWildingClaspBindings(reconciled);
  if (target.targetInstanceId) {
    return bindings.find((b) => b.targetInstanceId === target.targetInstanceId);
  }
  if (target.targetSlot && canAttachWildingClaspToSlot(target.targetSlot)) {
    const inst = findEquippedInstanceForSlot(reconciled, target.targetSlot);
    if (inst) {
      return bindings.find((b) => b.targetInstanceId === inst.instanceId);
    }
    return bindings.find((b) => b.targetSlot === target.targetSlot);
  }
  return undefined;
}

/** Lista instâncias de Fecho Selvagem (Wilding Clasp) livres (não presas a nenhum item). */
export function listUnboundWildingClaspInstances(build: CharacterBuild): InventoryItemInstance[] {
  const reconciled = reconcileWildingClaspBindings(build);
  const used = new Set(getWildingClaspBindings(reconciled).map((b) => b.claspInstanceId));
  const instances = reconciled.inventoryInstances ?? ensureStableInstancesForClasp(reconciled);
  return instances.filter(
    (inst) => inst.itemId === WILDING_CLASP_ITEM_ID && !used.has(inst.instanceId),
  );
}

export type WildingClaspCommandResult =
  | { ok: true; build: CharacterBuild; binding?: WildingClaspBinding }
  | { ok: false; error: string };

/**
 * Prende um Fecho Selvagem (Wilding Clasp, MIC p. 190) a 1 instância de item vestido equipada.
 * - Exige forma normal (`isTransformed` falso).
 * - Registra vínculo estável 1:1 por `instanceId` (nunca 1 clasp para múltiplos itens).
 * - Não consome espaço corporal adicional.
 */
export function attachWildingClasp(
  build: CharacterBuild,
  input: {
    claspInstanceId?: string;
    targetInstanceId?: string;
    targetSlot?: EquipSlot;
    isTransformed?: boolean;
  },
): WildingClaspCommandResult {
  if (input.isTransformed) {
    return {
      ok: false,
      error: "O Fecho Selvagem deve ser preso na forma normal, antes de entrar em Forma Selvagem.",
    };
  }

  let working: CharacterBuild = build;
  if (!working.inventoryInstances) {
    working = {
      ...working,
      inventoryInstances: ensureStableInstancesForClasp(working),
    };
  }
  working = reconcileWildingClaspBindings(working);
  const instances = working.inventoryInstances ?? [];
  const bindings = getWildingClaspBindings(working);

  // 1. Localiza instância do item alvo equipado
  let targetInst: InventoryItemInstance | undefined;
  if (input.targetInstanceId) {
    targetInst = instances.find((i) => i.instanceId === input.targetInstanceId);
    if (!targetInst) {
      return { ok: false, error: "Instância do item alvo não encontrada no inventário." };
    }
    if (!targetInst.boundSlot) {
      return {
        ok: false,
        error: "Equipe o item antes de prender um Fecho Selvagem.",
      };
    }
  } else if (input.targetSlot) {
    if (!canAttachWildingClaspToSlot(input.targetSlot)) {
      return {
        ok: false,
        error:
          input.targetSlot === "armor" || input.targetSlot === "shield"
            ? "Armaduras e escudos não aceitam Fecho Selvagem; utilize a propriedade mágica Selvagem (Wild, +3)."
            : "Fecho Selvagem só pode ser preso a itens vestidos no corpo (não a armas empunhadas).",
      };
    }
    targetInst = findEquippedInstanceForSlot(working, input.targetSlot);
    if (!targetInst) {
      return { ok: false, error: "Não há nenhum item equipado nesse espaço." };
    }
  } else {
    return { ok: false, error: "Informe o espaço ou a instância equipada para prender o Fecho Selvagem." };
  }

  if (!canAttachWildingClaspToSlot(targetInst.boundSlot)) {
    return {
      ok: false,
      error:
        targetInst.boundSlot === "armor" || targetInst.boundSlot === "shield"
          ? "Armaduras e escudos não aceitam Fecho Selvagem; utilize a propriedade mágica Selvagem (Wild, +3)."
          : "Fecho Selvagem só pode ser preso a um item vestido equipado (cabeça, olhos, pescoço, ombros, corpo, torso, braços, mãos, anéis, cintura ou pés).",
    };
  }
  if (targetInst.itemId === WILDING_CLASP_ITEM_ID) {
    return { ok: false, error: "Não é possível prender um Fecho Selvagem a outro Fecho Selvagem." };
  }
  if (bindings.some((b) => b.targetInstanceId === targetInst!.instanceId)) {
    return { ok: false, error: "Este item equipado já possui um Fecho Selvagem preso." };
  }

  // 2. Localiza instância disponível do Fecho Selvagem
  let claspInst: InventoryItemInstance | undefined;
  if (input.claspInstanceId) {
    claspInst = instances.find((i) => i.instanceId === input.claspInstanceId);
    if (!claspInst || claspInst.itemId !== WILDING_CLASP_ITEM_ID) {
      return { ok: false, error: "Fecho Selvagem não encontrado no inventário." };
    }
    if (bindings.some((b) => b.claspInstanceId === claspInst!.instanceId)) {
      return {
        ok: false,
        error: "Este Fecho Selvagem já está preso a outro item. Cada fecho preserva apenas 1 peça.",
      };
    }
  } else {
    const available = listUnboundWildingClaspInstances(working);
    claspInst = available[0];
    if (!claspInst) {
      return {
        ok: false,
        error: "Nenhum Fecho Selvagem livre disponível na mochila.",
      };
    }
  }

  const newBinding: WildingClaspBinding = {
    claspInstanceId: claspInst.instanceId,
    targetInstanceId: targetInst.instanceId,
    targetSlot: targetInst.boundSlot,
    attachedAt: new Date().toISOString(),
  };

  return {
    ok: true,
    binding: newBinding,
    build: withWildingClaspBindings(working, [...bindings, newBinding]),
  };
}

/**
 * Solta um Fecho Selvagem preso a um item equipado (permitido apenas na forma normal).
 * O fecho permanece intacto no inventário para uso posterior.
 */
export function detachWildingClasp(
  build: CharacterBuild,
  input: {
    claspInstanceId?: string;
    targetInstanceId?: string;
    targetSlot?: EquipSlot;
    isTransformed?: boolean;
  },
): WildingClaspCommandResult {
  if (input.isTransformed) {
    return {
      ok: false,
      error: "O Fecho Selvagem só pode ser solto na forma normal.",
    };
  }
  const working = reconcileWildingClaspBindings(build);
  const bindings = getWildingClaspBindings(working);
  let targetIdx = -1;

  if (input.claspInstanceId) {
    targetIdx = bindings.findIndex((b) => b.claspInstanceId === input.claspInstanceId);
  } else if (input.targetInstanceId) {
    targetIdx = bindings.findIndex((b) => b.targetInstanceId === input.targetInstanceId);
  } else if (input.targetSlot && canAttachWildingClaspToSlot(input.targetSlot)) {
    const inst = findEquippedInstanceForSlot(working, input.targetSlot);
    targetIdx = inst
      ? bindings.findIndex((b) => b.targetInstanceId === inst.instanceId)
      : bindings.findIndex((b) => b.targetSlot === input.targetSlot);
  }

  if (targetIdx < 0) {
    return { ok: false, error: "Nenhum Fecho Selvagem preso foi encontrado para soltar." };
  }

  const removed = bindings[targetIdx]!;
  const nextBindings = [...bindings.slice(0, targetIdx), ...bindings.slice(targetIdx + 1)];
  return {
    ok: true,
    binding: removed,
    build: withWildingClaspBindings(working, nextBindings),
  };
}

/**
 * Avalia se a anatomia da criatura assumida comporta vestir um item no espaço corporal indicado
 * (Magic Item Compendium, p. 190: "as long as the item could reasonably be worn by the new form").
 */
export function canAnimalFormWearSlot(
  monster: Pick<MonsterDef, "id" | "name" | "type">,
  slot: GearKey,
): { wearable: boolean; reasonPt?: string } {
  const baseType = monster.type.replace(/\([^)]*\)/g, "").trim().toLowerCase();
  if (
    baseType === "humanoid" ||
    baseType === "giant" ||
    baseType === "fey" ||
    baseType === "monstrous humanoid"
  ) {
    return { wearable: true };
  }

  const key = `${monster.id} ${monster.name}`.toLowerCase();

  // Primatas (gorila/macaco): anatomia com mãos, dedos e pés compatíveis com todos os espaços vestidos
  if (/\b(?:ape|dire-ape|baboon|monkey|gorilla|chimpanzee)\b/.test(key)) {
    return { wearable: true };
  }

  // Serpentes e criaturas sem membros: apenas cabeça, olhos, pescoço e corpo/torso
  if (/\b(?:snake|viper|constrictor|eel|worm|anaconda|python|cobra)\b/.test(key)) {
    if (
      slot === "hands" ||
      slot === "feet" ||
      slot === "arms" ||
      slot === "ring1" ||
      slot === "ring2" ||
      slot === "shoulders" ||
      slot === "waist"
    ) {
      return {
        wearable: false,
        reasonPt: `${monster.name} não possui anatomia compatível para vestir item no espaço ${SLOT_LABEL_PT[slot]}.`,
      };
    }
    return { wearable: true };
  }

  // Cetáceos, peixes e criaturas aquáticas sem mãos/pés/dedos (ex.: Orca, Baleia, Tubarão)
  if (
    /\b(?:orca|whale|porpoise|dolphin|shark|manta|ray|fish|squid|octopus|barracuda)\b/.test(key)
  ) {
    if (slot === "hands" || slot === "feet" || slot === "arms" || slot === "ring1" || slot === "ring2") {
      return {
        wearable: false,
        reasonPt: `${monster.name} (forma aquática) não possui mãos, dedos ou pés para usar item em ${SLOT_LABEL_PT[slot]}.`,
      };
    }
    return { wearable: true };
  }

  // Aves e morcegos (asas em vez de mãos humanoides)
  if (/\b(?:bat|dire-bat|eagle|hawk|owl|raven|falcon|roc|bird|vulture|pteranodon)\b/.test(key)) {
    if (slot === "hands") {
      return {
        wearable: false,
        reasonPt: `${monster.name} possui asas em vez de mãos para vestir luvas/manoplas.`,
      };
    }
    return { wearable: true };
  }

  // Quadrúpedes e dinossauros com garras/patas (Fleshraker, Megaraptor, Urso, Lobo, Tigre etc.):
  // não possuem mãos humanoides para luvas/manoplas (`hands`), mas vestem periapto, manto, cinto, anel/faixa, etc.
  if (slot === "hands") {
    return {
      wearable: false,
      reasonPt: `${monster.name} não possui mãos humanoides para vestir luvas/manoplas.`,
    };
  }
  return { wearable: true };
}

function summarizeBonusesFromCatalogItem(item: CatalogItem): {
  abilities: Partial<AbilityScores>;
  skills: Record<string, number>;
  naturalArmorEnhancement: number;
  deflection: number;
  resistance: number;
  speedBonus: number;
  extraArmor: number;
  extraShield: number;
} {
  const abilities: Partial<AbilityScores> = {};
  const skills: Record<string, number> = {};
  let naturalArmorEnhancement = 0;
  let deflection = 0;
  let resistance = 0;
  let speedBonus = 0;
  let extraArmor = 0;
  let extraShield = 0;

  for (const bonus of item.bonuses as readonly ItemBonus[]) {
    if (bonus.kind === "ability") {
      abilities[bonus.ability] = Math.max(abilities[bonus.ability] ?? 0, bonus.amount);
    } else if (bonus.kind === "skill") {
      skills[bonus.skillId] = Math.max(skills[bonus.skillId] ?? 0, bonus.amount);
    } else if (bonus.kind === "natural") {
      naturalArmorEnhancement = Math.max(naturalArmorEnhancement, bonus.amount);
    } else if (bonus.kind === "deflection") {
      deflection = Math.max(deflection, bonus.amount);
    } else if (bonus.kind === "resistance") {
      resistance = Math.max(resistance, bonus.amount);
    } else if (bonus.kind === "speed") {
      speedBonus = Math.max(speedBonus, bonus.amount);
    } else if (bonus.kind === "armor") {
      extraArmor = Math.max(extraArmor, bonus.amount);
    } else if (bonus.kind === "shield") {
      extraShield = Math.max(extraShield, bonus.amount);
    }
  }
  return {
    abilities,
    skills,
    naturalArmorEnhancement,
    deflection,
    resistance,
    speedBonus,
    extraArmor,
    extraShield,
  };
}

function describeActiveItemEffectsPt(item: EquippedItemRuntimeSnapshot, wildOnly = false): string[] {
  const out: string[] = [];
  if (wildOnly) {
    if (item.armorBonus > 0) {
      out.push(
        `+${item.armorBonus} CA de armadura${item.armorEnhancement > 0 ? ` (inclui +${item.armorEnhancement} aprim.)` : ""}`,
      );
    }
    if (item.shieldBonus > 0) {
      out.push(
        `+${item.shieldBonus} CA de escudo${item.shieldEnhancement > 0 ? ` (inclui +${item.shieldEnhancement} aprim.)` : ""}`,
      );
    }
    return out;
  }

  if (item.armorBonus > 0) out.push(`+${item.armorBonus} CA armadura`);
  if (item.shieldBonus > 0) out.push(`+${item.shieldBonus} CA escudo`);
  if (item.naturalArmorEnhancement > 0) out.push(`+${item.naturalArmorEnhancement} arm. natural (melhoria)`);
  if (item.deflection > 0) out.push(`+${item.deflection} CA deflexão`);
  if (item.resistance > 0) out.push(`+${item.resistance} resistência (TRs)`);
  if (item.speedBonus > 0) out.push(`+${item.speedBonus} pés deslocamento`);
  if (item.naturalAttackEnhancement > 0) {
    out.push(`+${item.naturalAttackEnhancement} ataque/dano natural (melhoria)`);
  }
  const abShort: Record<Ability, string> = {
    str: "FOR",
    dex: "DES",
    con: "CON",
    int: "INT",
    wis: "SAB",
    cha: "CAR",
  };
  for (const ab of ["str", "dex", "con", "int", "wis", "cha"] as const) {
    const val = item.abilities[ab];
    if (val && val > 0) out.push(`+${val} ${abShort[ab]} (melhoria)`);
  }
  for (const [skillId, val] of Object.entries(item.skills)) {
    if (val > 0) out.push(`+${val} perícia (${skillId})`);
  }
  if (item.freedomOfMovement) out.push("Movimentação Livre");
  if (item.deathAndNegativeEnergyImmune) out.push("Imune a morte/energia negativa");
  if (item.blindnessImmune) out.push("Imune a cegueira/ofuscamento");
  if (item.fearAuraSuppressRadiusFeet > 0) out.push("Aura suprime medo");
  return out;
}

/**
 * Constrói o perfil autoritativo de equipamentos vestidos/empunhados do `Combatant` a partir da ficha,
 * registrando por instância: propriedade `Wild`, restrição metálica de Druida, vínculo de `Wilding Clasp`
 * e todos os bônus tipados individuais.
 */
export function buildCombatantEquipmentProfile(
  build: CharacterBuild,
  loadout: Loadout,
  resolveItem: (id: string | null | undefined) => CatalogItem | null,
): CombatantEquipmentProfile {
  const reconciled = reconcileWildingClaspBindings(build);
  const bindings = getWildingClaspBindings(reconciled);
  const claspByTargetInstance = new Map<string, string>();
  const claspByTargetSlot = new Map<string, string>();
  for (const b of bindings) {
    claspByTargetInstance.set(b.targetInstanceId, b.claspInstanceId);
    if (b.targetSlot) claspByTargetSlot.set(b.targetSlot, b.claspInstanceId);
  }

  const druid = isDruidBuild(reconciled);
  const items: EquippedItemRuntimeSnapshot[] = [];

  // 1. Arma principal
  if (reconciled.weaponId && reconciled.weaponId !== "none") {
    const inst = findEquippedInstanceForSlot(reconciled, "weapon");
    items.push({
      slot: "weapon",
      ...(inst ? { instanceId: inst.instanceId } : {}),
      ...(inst?.boundSlot==="weapon" && inst.quantity===1 &&
          (inst.itemId===reconciled.weaponId || inst.instanceId===reconciled.weaponId) &&
          typeof inst.composition?.enhancement==="number"
        ? {weaponV2Evidence:{enhancement:inst.composition.enhancement,propertyIds:[...(inst.composition.specialAbilityIds??[])],...(inst.composition.baneDesignation?{baneDesignation:inst.composition.baneDesignation}:{}),baseId:inst.composition.baseId,canonicalItemId:inst.itemId}}
        : {}),
      ...(inst?.boundSlot==="weapon" && inst.quantity===1 && inst.composition && inst.resolved?.weaponStats &&
          (inst.itemId===reconciled.weaponId || inst.instanceId===reconciled.weaponId)
        ? {weaponV7Evidence:{enhancement:inst.composition.enhancement,propertyIds:[...(inst.composition.specialAbilityIds??[])],baseId:inst.composition.baseId,canonicalItemId:inst.itemId,kind:inst.resolved.weaponStats.kind,rangeIncrement:inst.resolved.weaponStats.rangeIncrement,critMultiplier:inst.resolved.weaponStats.critMultiplier}} : {}),
      itemId: reconciled.weaponId,
      namePt: loadout.weaponLabel,
      hasWildProperty: false,
      isDruidMetalViolation: false,
      armorBonus: 0,
      armorEnhancement: 0,
      shieldBonus: 0,
      shieldEnhancement: 0,
      naturalArmorEnhancement: 0,
      deflection: 0,
      resistance: 0,
      speedBonus: 0,
      abilities: {},
      skills: {},
      naturalAttackEnhancement: 0,
      freedomOfMovement: false,
      deathAndNegativeEnergyImmune: false,
      blindnessImmune: false,
      fearAuraSuppressRadiusFeet: 0,
      nonWildSpecialLabelsPt: [],
    });
  }

  // 2. Armadura vestida
  if (reconciled.armorId && reconciled.armorId !== "none" && loadout.armor.id !== "none") {
    const inst = findEquippedInstanceForSlot(reconciled, "armor");
    const cat = resolveItem(inst?.instanceId ?? reconciled.armorId);
    const hasWild = itemHasWildProperty(reconciled.armorId, inst, "armor");
    const metalViolation = druid && isMetalArmorOrShield(reconciled.armorId, inst);
    const wornBaseArmor = loadout.armor.armorBonus + loadout.armorEnhancement;
    const nonWildSpecials: string[] = [];
    if (cat?.special?.deathAndNegativeEnergyImmune) {
      nonWildSpecials.push("Soulfire (imunidade a morte/energia negativa)");
    }
    if (cat?.special?.freedomOfMovement) {
      nonWildSpecials.push("Movimentação Livre");
    }
    const meta = extractItemCompositionMeta(reconciled.armorId, inst);
    for (const abId of meta.specialAbilityIds) {
      if (abId !== WILD_PROPERTY_ID) {
        nonWildSpecials.push(`Propriedade especial (${abId})`);
      }
    }
    items.push({
      slot: "armor",
      ...(inst ? { instanceId: inst.instanceId } : {}),
      itemId: reconciled.armorId,
      namePt: loadout.armorLabel,
      hasWildProperty: hasWild,
      isDruidMetalViolation: metalViolation,
      armorBonus: wornBaseArmor,
      armorEnhancement: loadout.armorEnhancement,
      shieldBonus: 0,
      shieldEnhancement: 0,
      naturalArmorEnhancement: 0,
      deflection: 0,
      resistance: 0,
      speedBonus: 0,
      abilities: {},
      skills: {},
      naturalAttackEnhancement: 0,
      freedomOfMovement: Boolean(cat?.special?.freedomOfMovement),
      deathAndNegativeEnergyImmune: Boolean(cat?.special?.deathAndNegativeEnergyImmune),
      blindnessImmune: false,
      fearAuraSuppressRadiusFeet: 0,
      nonWildSpecialLabelsPt: nonWildSpecials,
    });
  }

  // 3. Escudo equipado
  if (reconciled.shieldId && reconciled.shieldId !== "none" && loadout.shield.id !== "none") {
    const inst = findEquippedInstanceForSlot(reconciled, "shield");
    const hasWild = itemHasWildProperty(reconciled.shieldId, inst, "shield");
    const metalViolation = druid && isMetalArmorOrShield(reconciled.shieldId, inst);
    const wornBaseShield = loadout.shield.armorBonus + loadout.shieldEnhancement;
    const meta = extractItemCompositionMeta(reconciled.shieldId, inst);
    const nonWildSpecials = meta.specialAbilityIds
      .filter((id) => id !== WILD_PROPERTY_ID)
      .map((id) => `Propriedade especial (${id})`);
    items.push({
      slot: "shield",
      ...(inst ? { instanceId: inst.instanceId } : {}),
      itemId: reconciled.shieldId,
      namePt: loadout.shieldLabel,
      hasWildProperty: hasWild,
      isDruidMetalViolation: metalViolation,
      armorBonus: 0,
      armorEnhancement: 0,
      shieldBonus: wornBaseShield,
      shieldEnhancement: loadout.shieldEnhancement,
      naturalArmorEnhancement: 0,
      deflection: 0,
      resistance: 0,
      speedBonus: 0,
      abilities: {},
      skills: {},
      naturalAttackEnhancement: 0,
      freedomOfMovement: false,
      deathAndNegativeEnergyImmune: false,
      blindnessImmune: false,
      fearAuraSuppressRadiusFeet: 0,
      nonWildSpecialLabelsPt: nonWildSpecials,
    });
  }

  // 4. Itens maravilhosos e anéis nos 12 espaços corporais (`gear`)
  for (const slot of WORN_GEAR_SLOTS) {
    const itemId = reconciled.gear?.[slot];
    if (!itemId || itemId === "none") continue;
    const inst = findEquippedInstanceForSlot(reconciled, slot);
    const cat = resolveItem(inst?.instanceId ?? itemId);
    const parsed = cat
      ? summarizeBonusesFromCatalogItem(cat)
      : {
          abilities: {},
          skills: {},
          naturalArmorEnhancement: 0,
          deflection: 0,
          resistance: 0,
          speedBonus: 0,
          extraArmor: 0,
          extraShield: 0,
        };
    const claspId =
      (inst ? claspByTargetInstance.get(inst.instanceId) : undefined) ??
      claspByTargetSlot.get(slot);
    const mightyBonus = amuletOfMightyFistsBonus(itemId);
    items.push({
      slot,
      ...(inst ? { instanceId: inst.instanceId } : {}),
      ...(slot==="shoulders"&&itemId==="cloak-of-displacement-major"&&inst?.boundSlot==="shoulders"&&inst.quantity===1&&inst.itemId===itemId
        ? {roundItemEvidence:"cloak-of-displacement-major" as const} : {}),
      itemId,
      namePt: cat?.name ?? inst?.resolved?.namePt ?? itemId,
      hasWildProperty: false,
      isDruidMetalViolation: false,
      ...(claspId ? { wildingClaspInstanceId: claspId } : {}),
      armorBonus: parsed.extraArmor,
      armorEnhancement: 0,
      shieldBonus: parsed.extraShield,
      shieldEnhancement: 0,
      naturalArmorEnhancement: parsed.naturalArmorEnhancement,
      deflection: parsed.deflection,
      resistance: parsed.resistance,
      speedBonus: parsed.speedBonus,
      abilities: parsed.abilities,
      skills: parsed.skills,
      naturalAttackEnhancement: mightyBonus,
      freedomOfMovement: Boolean(cat?.special?.freedomOfMovement),
      deathAndNegativeEnergyImmune: Boolean(cat?.special?.deathAndNegativeEnergyImmune),
      blindnessImmune: Boolean(cat?.special?.blindnessImmune),
      fearAuraSuppressRadiusFeet: cat?.special?.fearAuraSuppressRadiusFeet ?? 0,
      ...(cat?.special?.dailyEffect ? { commandWordPowerLabelPt: cat.special.dailyEffect.labelPt } : {}),
      nonWildSpecialLabelsPt: [],
    });
  }

  // 5. Itens slotless ativos (ex.: Pele Ectoplásmica, Dente de Dahlver-Nar)
  for (const itemId of reconciled.slotlessGear ?? []) {
    if (!itemId || itemId === "none") continue;
    const inst = reconciled.inventoryInstances?.find(
      (i) => i.boundSlot === "slotless" && (i.itemId === itemId || i.instanceId === itemId),
    );
    const cat = resolveItem(inst?.instanceId ?? itemId);
    const parsed = cat
      ? summarizeBonusesFromCatalogItem(cat)
      : {
          abilities: {},
          skills: {},
          naturalArmorEnhancement: 0,
          deflection: 0,
          resistance: 0,
          speedBonus: 0,
          extraArmor: 0,
          extraShield: 0,
        };
    items.push({
      slot: "slotless",
      ...(inst ? { instanceId: inst.instanceId } : {}),
      itemId,
      namePt: cat?.name ?? inst?.resolved?.namePt ?? itemId,
      hasWildProperty: false,
      isDruidMetalViolation: false,
      armorBonus: parsed.extraArmor,
      armorEnhancement: 0,
      shieldBonus: parsed.extraShield,
      shieldEnhancement: 0,
      naturalArmorEnhancement: parsed.naturalArmorEnhancement,
      deflection: parsed.deflection,
      resistance: parsed.resistance,
      speedBonus: parsed.speedBonus,
      abilities: parsed.abilities,
      skills: parsed.skills,
      naturalAttackEnhancement: 0,
      freedomOfMovement: Boolean(cat?.special?.freedomOfMovement),
      deathAndNegativeEnergyImmune: Boolean(cat?.special?.deathAndNegativeEnergyImmune),
      blindnessImmune: Boolean(cat?.special?.blindnessImmune),
      fearAuraSuppressRadiusFeet: cat?.special?.fearAuraSuppressRadiusFeet ?? 0,
      nonWildSpecialLabelsPt: [],
    });
  }

  const baseNaturalAttackEnhancement = items.reduce(
    (best, item) => Math.max(best, item.naturalAttackEnhancement),
    0,
  );

  return {
    schemaVersion: 1,
    isDruid: druid,
    items,
    baseResistance: loadout.resistance,
    baseDeflection: loadout.deflection,
    baseNaturalArmorEnhancement: loadout.natural,
    baseSpeedBonus: loadout.speedBonus,
    baseNaturalAttackEnhancement,
    baseFreedomOfMovement: loadout.freedomOfMovement,
    baseDeathAndNegativeEnergyImmune: loadout.deathAndNegativeEnergyImmune,
    baseBlindnessImmune: loadout.blindnessImmune,
    baseFearAuraSuppressRadiusFeet: loadout.fearAuraSuppressRadiusFeet,
    baseSkillBonuses: { ...loadout.skills },
  };
}

/**
 * Avalia deterministicamente a máscara de status por instância (`fundido`, `compatível`,
 * `preservado-wild`, `preservado-clasp`, `indisponível`) e agrega os bônus efetivos tipados
 * (sem jamais somar dois bônus do mesmo tipo!).
 */
export function evaluateWildShapeEquipmentForForm(
  profile: CombatantEquipmentProfile,
  monster: Pick<MonsterDef, "id" | "name" | "type">,
  sourceKind: TransformationSourceKind,
  equipmentMelds: boolean,
  polymorphCaveTrollFit?: WildShapeEquipmentState["polymorphCaveTrollFit"],
  polymorphTrollGearMask?: WildShapeEquipmentState["polymorphTrollGearMask"],
): WildShapeEquipmentState {
  const isWildShape = sourceKind === "wild-shape";
  const isWildShapeLike = sourceKind === "wild-shape" || sourceKind === "armor-dragonshape";
  const entries: WildShapeEquipmentMaskEntry[] = [];

  let preservedArmorBonus = 0;
  let preservedArmorEnhancement = 0;
  let preservedArmorLabelPt: string | undefined;
  let preservedArmorIsWild = false;

  let preservedShieldBonus = 0;
  let preservedShieldEnhancement = 0;
  let preservedShieldLabelPt: string | undefined;
  let preservedShieldIsWild = false;

  let preservedDeflection = 0;
  let preservedDeflectionLabelPt: string | undefined;

  let preservedResistance = 0;
  let preservedResistanceLabelPt: string | undefined;

  let preservedNaturalArmorEnhancement = 0;
  let preservedNaturalArmorLabelPt: string | undefined;

  let preservedSpeedBonus = 0;
  let preservedSpeedLabelPt: string | undefined;

  const preservedAbilities: Partial<AbilityScores> = {};
  const preservedAbilityLabels: Partial<Record<Ability, string>> = {};
  const preservedSkills: Record<string, number> = {};

  let preservedNaturalAttackEnhancement = 0;
  let preservedNaturalAttackLabelPt: string | undefined;

  let preservedFreedomOfMovement = false;
  let preservedDeathAndNegativeEnergyImmune = false;
  let preservedBlindnessImmune = false;
  let preservedFearAuraSuppressRadiusFeet = 0;

  const absorbFullItemBonuses = (item: EquippedItemRuntimeSnapshot, sourceSuffix: string) => {
    const label = `${item.namePt}${sourceSuffix}`;
    if (item.armorBonus > preservedArmorBonus) {
      preservedArmorBonus = item.armorBonus;
      preservedArmorEnhancement = item.armorEnhancement;
      preservedArmorLabelPt = label;
      preservedArmorIsWild = false;
    } else if (
      item.armorBonus === preservedArmorBonus &&
      item.armorEnhancement > preservedArmorEnhancement
    ) {
      preservedArmorEnhancement = item.armorEnhancement;
    }
    if (item.shieldBonus > preservedShieldBonus) {
      preservedShieldBonus = item.shieldBonus;
      preservedShieldEnhancement = item.shieldEnhancement;
      preservedShieldLabelPt = label;
      preservedShieldIsWild = false;
    } else if (
      item.shieldBonus === preservedShieldBonus &&
      item.shieldEnhancement > preservedShieldEnhancement
    ) {
      preservedShieldEnhancement = item.shieldEnhancement;
    }
    if (item.deflection > preservedDeflection) {
      preservedDeflection = item.deflection;
      preservedDeflectionLabelPt = label;
    }
    if (item.resistance > preservedResistance) {
      preservedResistance = item.resistance;
      preservedResistanceLabelPt = label;
    }
    if (item.naturalArmorEnhancement > preservedNaturalArmorEnhancement) {
      preservedNaturalArmorEnhancement = item.naturalArmorEnhancement;
      preservedNaturalArmorLabelPt = label;
    }
    if (item.speedBonus > preservedSpeedBonus) {
      preservedSpeedBonus = item.speedBonus;
      preservedSpeedLabelPt = label;
    }
    if (item.naturalAttackEnhancement > preservedNaturalAttackEnhancement) {
      preservedNaturalAttackEnhancement = item.naturalAttackEnhancement;
      preservedNaturalAttackLabelPt = label;
    }
    for (const ab of ["str", "dex", "con", "int", "wis", "cha"] as const) {
      const val = item.abilities[ab] ?? 0;
      if (val > (preservedAbilities[ab] ?? 0)) {
        preservedAbilities[ab] = val;
        preservedAbilityLabels[ab] = label;
      }
    }
    for (const [skillId, val] of Object.entries(item.skills)) {
      if (val > (preservedSkills[skillId] ?? 0)) {
        preservedSkills[skillId] = val;
      }
    }
    if (item.freedomOfMovement) preservedFreedomOfMovement = true;
    if (item.deathAndNegativeEnergyImmune) preservedDeathAndNegativeEnergyImmune = true;
    if (item.blindnessImmune) preservedBlindnessImmune = true;
    if (item.fearAuraSuppressRadiusFeet > preservedFearAuraSuppressRadiusFeet) {
      preservedFearAuraSuppressRadiusFeet = item.fearAuraSuppressRadiusFeet;
    }
  };

  for (const item of profile.items) {
    const slotLabelPt = SLOT_LABEL_PT[item.slot] ?? item.slot;

    // Curated Large Troll mask (Cave Troll / War Troll under Polymorph / Draconic Polymorph):
    // Medium armor never auto-resizes to Large (melds); shield strap/size fit unproven (unavailable).
    // Compatible magic clothing/jewelry (cloak, boots, rings, belt, etc.) stay equipped below.
    const isPolymorphLike = sourceKind === "polymorph" || sourceKind === "draconic-polymorph";
    const curatedLargeTrollMask =
      Boolean(polymorphTrollGearMask) ||
      (Boolean(polymorphCaveTrollFit) && (monster.id === "cave-troll" || monster.id === "war-troll"));
    if (curatedLargeTrollMask && isPolymorphLike &&
        (monster.id === "cave-troll" || monster.id === "war-troll") &&
        (item.slot === "armor" || item.slot === "shield")) {
      entries.push({
        slot: item.slot, slotLabelPt, ...(item.instanceId ? {instanceId:item.instanceId} : {}),
        itemId:item.itemId, namePt:item.namePt,
        status:item.slot === "armor" ? "melded" : "unavailable",
        reasonPt:item.slot === "armor" ? "Armadura Média não se redimensiona para o Troll Grande; fundida até retornar." :
          "Compatibilidade de tamanho/empunhadura do escudo não comprovada nesta forma; proteção suspensa.",
        activeEffectsPt:[], suppressedEffectsPt:describeActiveItemEffectsPt(item,false),
      });
      continue;
    }
    // Caso 1: Forma compatível (ex.: Metamorfose em Gigante / Troll das Cavernas, equipmentMelds === false)
    if (!equipmentMelds) {
      absorbFullItemBonuses(item, "");
      entries.push({
        slot: item.slot,
        slotLabelPt,
        ...(item.instanceId ? { instanceId: item.instanceId } : {}),
        itemId: item.itemId,
        namePt: item.namePt,
        status: "compatible",
        preservationSource: "compatible-form",
        reasonPt: `Compatível com a forma ${monster.name} (equipamento permanece vestido e ativo).`,
        activeEffectsPt: describeActiveItemEffectsPt(item, false),
        suppressedEffectsPt: [],
      });
      continue;
    }

    // Caso 2: Armadura ou escudo com propriedade Wild em Forma Selvagem (SRD 3.5 — nunca em Polymorph genérico!)
    if (
      isWildShape &&
      (item.slot === "armor" || item.slot === "shield") &&
      item.hasWildProperty
    ) {
      if (profile.isDruid && item.isDruidMetalViolation) {
        entries.push({
          slot: item.slot,
          slotLabelPt,
          ...(item.instanceId ? { instanceId: item.instanceId } : {}),
          itemId: item.itemId,
          namePt: item.namePt,
          status: "unavailable",
          reasonPt:
            "Armadura/escudo metálico viola a restrição do Druida; propriedade Wild bloqueada.",
          activeEffectsPt: [],
          suppressedEffectsPt: describeActiveItemEffectsPt(item, false),
        });
        continue;
      }

      if (item.slot === "armor" && item.armorBonus > preservedArmorBonus) {
        preservedArmorBonus = item.armorBonus;
        preservedArmorEnhancement = item.armorEnhancement;
        preservedArmorLabelPt = `${item.namePt} (Selvagem / Wild)`;
        preservedArmorIsWild = true;
      } else if (item.slot === "shield" && item.shieldBonus > preservedShieldBonus) {
        preservedShieldBonus = item.shieldBonus;
        preservedShieldEnhancement = item.shieldEnhancement;
        preservedShieldLabelPt = `${item.namePt} (Selvagem / Wild)`;
        preservedShieldIsWild = true;
      }

      // SRD 3.5 Wild: preserva APENAS bônus de armadura/escudo e aprimoramento; ACP/MaxDex e demais efeitos NÃO passam!
      const suppressed: string[] = [
        "Penalidade de armadura e limite de DES suspensos enquanto fundida (SRD 3.5 Wild)",
        ...item.nonWildSpecialLabelsPt,
      ];
      entries.push({
        slot: item.slot,
        slotLabelPt,
        ...(item.instanceId ? { instanceId: item.instanceId } : {}),
        itemId: item.itemId,
        namePt: item.namePt,
        status: "preserved-wild",
        preservationSource: "wild-property",
        reasonPt:
          "Propriedade Selvagem (Wild, SRD 3.5): preserva apenas bônus de armadura/escudo e aprimoramento na Forma Selvagem.",
        activeEffectsPt: describeActiveItemEffectsPt(item, true),
        suppressedEffectsPt: suppressed,
      });
      continue;
    }

    // Caso 3: Item vestido preso por Fecho Selvagem (Wilding Clasp, MIC p. 190 — Forma Selvagem e Armadura da Forma Dracônica!)
    if (
      isWildShapeLike &&
      item.wildingClaspInstanceId &&
      canAttachWildingClaspToSlot(item.slot)
    ) {
      const wearCheck = canAnimalFormWearSlot(monster, item.slot);
      if (!wearCheck.wearable) {
        entries.push({
          slot: item.slot,
          slotLabelPt,
          ...(item.instanceId ? { instanceId: item.instanceId } : {}),
          itemId: item.itemId,
          namePt: item.namePt,
          status: "unavailable",
          claspInstanceId: item.wildingClaspInstanceId,
          reasonPt:
            wearCheck.reasonPt ??
            `Fecho Selvagem preso, mas a forma ${monster.name} não pode vestir este espaço.`,
          activeEffectsPt: [],
          suppressedEffectsPt: describeActiveItemEffectsPt(item, false),
        });
        continue;
      }

      absorbFullItemBonuses(item, " (Fecho Selvagem)");
      const suppressed: string[] = [];
      if (item.commandWordPowerLabelPt) {
        suppressed.push(
          `${item.commandWordPowerLabelPt} — indisponível sem fala/mãos na forma animal`,
        );
      }
      entries.push({
        slot: item.slot,
        slotLabelPt,
        ...(item.instanceId ? { instanceId: item.instanceId } : {}),
        itemId: item.itemId,
        namePt: item.namePt,
        status: "preserved-clasp",
        preservationSource: "wilding-clasp",
        claspInstanceId: item.wildingClaspInstanceId,
        reasonPt: `Preservado por Fecho Selvagem (MIC p. 190) — compatível com ${monster.name}; não concede mãos nem fala.`,
        activeEffectsPt: describeActiveItemEffectsPt(item, false),
        suppressedEffectsPt: suppressed,
      });
      continue;
    }

    // Caso 4: Equipamento fundido (regra padrão Alternate Form SRD 3.5)
    const meldReason = isArmorOfDragonshapeItemId(item.itemId)
      ? `Armadura da Forma Dracônica fundida na forma ${monster.name} (não herda Wild automaticamente; +6 CA e resistência 5 Ext ficam suspensos enquanto fundida salvo adjudicação contrária).`
      : !isWildShape && item.hasWildProperty
        ? "Propriedade Wild atua apenas em Forma Selvagem (não em Metamorfose genérica); item fundido."
        : !isWildShapeLike && item.wildingClaspInstanceId
          ? "Fecho Selvagem atua apenas em Forma Selvagem (não em Metamorfose genérica); item fundido."
          : `Fundido na forma ${monster.name} (inativo até retornar à forma natural).`;

    entries.push({
      slot: item.slot,
      slotLabelPt,
      ...(item.instanceId ? { instanceId: item.instanceId } : {}),
      itemId: item.itemId,
      namePt: item.namePt,
      status: "melded",
      ...(item.wildingClaspInstanceId ? { claspInstanceId: item.wildingClaspInstanceId } : {}),
      reasonPt: meldReason,
      activeEffectsPt: [],
      suppressedEffectsPt: describeActiveItemEffectsPt(item, false),
    });
  }

  return {
    schemaVersion: 1,
    ...(polymorphCaveTrollFit ? {polymorphCaveTrollFit} : {}),
    ...(polymorphTrollGearMask ? {polymorphTrollGearMask} : {}),
    formId: monster.id,
    formNamePt: monster.name,
    sourceKind,
    equipmentMelds,
    items: entries,
    preservedArmorBonus,
    preservedArmorEnhancement,
    ...(preservedArmorLabelPt ? { preservedArmorLabelPt } : {}),
    preservedArmorIsWild,
    preservedShieldBonus,
    preservedShieldEnhancement,
    ...(preservedShieldLabelPt ? { preservedShieldLabelPt } : {}),
    preservedShieldIsWild,
    preservedDeflection,
    ...(preservedDeflectionLabelPt ? { preservedDeflectionLabelPt } : {}),
    preservedResistance,
    ...(preservedResistanceLabelPt ? { preservedResistanceLabelPt } : {}),
    preservedNaturalArmorEnhancement,
    ...(preservedNaturalArmorLabelPt ? { preservedNaturalArmorLabelPt } : {}),
    preservedSpeedBonus,
    ...(preservedSpeedLabelPt ? { preservedSpeedLabelPt } : {}),
    preservedAbilities,
    preservedAbilityLabels,
    preservedSkills,
    preservedNaturalAttackEnhancement,
    ...(preservedNaturalAttackLabelPt ? { preservedNaturalAttackLabelPt } : {}),
    preservedFreedomOfMovement,
    preservedDeathAndNegativeEnergyImmune,
    preservedBlindnessImmune,
    preservedFearAuraSuppressRadiusFeet,
    baseResistance: profile.baseResistance,
    baseDeflection: profile.baseDeflection,
  };
}
