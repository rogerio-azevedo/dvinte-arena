import type { ArmorDef, WeaponDef } from "@/lib/data/srd/equipment";
import type { CatalogItem, ItemBonus, ItemSlot } from "@/lib/data/srd/items";
import type { SpellDef, SpellList } from "@/lib/rules/spells/catalog";
import type { CharacterBuild } from "@/lib/rules/types";
import rawLegacySubset from "./generated/legacy-runtime-subset.json";
import {
  normalizeCompendiumId,
  parseLegacyComposedId,
  UnknownCompendiumEntryError,
} from "./aliases";
import { COMPENDIUM_RULES_VERSION } from "./legal";
import {
  CompendiumEntrySchema,
  InventoryItemInstanceSchema,
  type ArmorEntry,
  type BodySlot,
  type CompendiumEntry,
  type GoodsEntry,
  type InventoryItemInstance,
  type MagicItemEntry,
  type PotionEntry,
  type ShieldEntry,
  type SpellEntry,
  type TypedBonus,
  type WeaponEntry,
} from "./schema";

let legacySubsetMapCache: ReadonlyMap<string, CompendiumEntry> | null = null;

function getLegacySubsetEntry(id: string): CompendiumEntry {
  legacySubsetMapCache ??= new Map(
    rawLegacySubset.map((row) => {
      const parsed = CompendiumEntrySchema.parse(row);
      return [parsed.id, parsed] as const;
    }),
  );
  const canonicalId = normalizeCompendiumId(id);
  const hit = legacySubsetMapCache.get(canonicalId);
  if (!hit) throw new UnknownCompendiumEntryError(id);
  return hit;
}

function priceGpFromEntry(entry: {
  price: { kind: "priced"; amountCp: number } | { kind: "unpriced" };
}): number {
  if (entry.price.kind !== "priced") {
    throw new Error("Item sem preço de mercado não pode ser adaptado como preço numérico legado.");
  }
  return entry.price.amountCp / 100;
}

export function toLegacySlot(slot: BodySlot): ItemSlot {
  switch (slot) {
    case "weapon":
    case "armor":
    case "shield":
    case "head":
    case "eyes":
    case "neck":
    case "shoulders":
    case "body":
    case "torso":
    case "arms":
    case "hands":
    case "ring":
    case "waist":
    case "feet":
    case "goods":
      return slot;
    case "consumable":
    case "slotless":
      return "goods";
  }
}

export function typedBonusesToLegacyItemBonuses(bonuses: readonly TypedBonus[]): ItemBonus[] {
  const result: ItemBonus[] = [];
  // The legacy weapon schema uses ONE enhancement for both attack and damage.
  // A typed +1 attack / +1 damage pair is not +2 enhancement. Masterwork is
  // likewise a single attack modifier, never an additional magic bonus.
  let weaponEnhancement = 0;
  let weaponMasterwork = 0;
  for (const bonus of bonuses) {
    if (bonus.target === "ability" && bonus.ability) {
      result.push({ kind: "ability", ability: bonus.ability, amount: bonus.amount });
    } else if (bonus.target === "skill" && bonus.skillId) {
      result.push({ kind: "skill", skillId: bonus.skillId, amount: bonus.amount, ...(bonus.skillId==="jump"?{bonusType:bonus.bonusType}:{}) });
    } else if (bonus.target === "speed") {
      result.push({ kind: "speed", amount: bonus.amount });
    } else if (bonus.target === "save" && bonus.bonusType === "resistance") {
      result.push({ kind: "resistance", amount: bonus.amount });
    } else if (bonus.target === "ac") {
      if (
        bonus.bonusType === "armor" ||
        bonus.bonusType === "shield" ||
        bonus.bonusType === "natural" ||
        bonus.bonusType === "deflection" ||
        bonus.bonusType === "enhancement"
      ) {
        result.push({ kind: bonus.bonusType, amount: bonus.amount });
      }
    } else if (bonus.target === "attack" || bonus.target === "damage") {
      if (bonus.bonusType === "enhancement") weaponEnhancement = Math.max(weaponEnhancement, bonus.amount);
      else if (bonus.bonusType === "masterwork" && bonus.target === "attack") weaponMasterwork = Math.max(weaponMasterwork, bonus.amount);
    } else if (bonus.bonusType === "enhancement" || bonus.bonusType === "masterwork") {
      result.push({ kind: bonus.bonusType, amount: bonus.amount });
    }
  }
  if (weaponEnhancement > 0) result.push({ kind: "enhancement", amount: weaponEnhancement });
  else if (weaponMasterwork > 0) result.push({ kind: "masterwork", amount: weaponMasterwork });
  return result;
}

export function compendiumWeaponToLegacyWeaponDef(entry: WeaponEntry): WeaponDef {
  if (entry.proficiency === "exotic") {
    throw new Error(
      `Arma exótica (${entry.id}) requer migração de WeaponDef antes de entrar no adaptador legado.`,
    );
  }
  if (!entry.damageBySize.medium || !entry.damageBySize.small || entry.damageTypes.length === 0) {
    throw new Error(`Arma ${entry.id} não possui dados de dano compatíveis com WeaponDef legado.`);
  }
  return {
    id: entry.id,
    name: entry.namePt,
    proficiency: entry.proficiency,
    kind: entry.attackKind,
    damageMedium: entry.damageBySize.medium.split("/")[0]!,
    damageSmall: entry.damageBySize.small.split("/")[0]!,
    damageType: entry.damageTypes[0]!,
    critRange: entry.critRange,
    critMultiplier: entry.critMultiplier,
    rangeIncrement: entry.rangeIncrementFeet,
    twoHanded: entry.properties.twoHanded,
    ...(entry.properties.light ? { light: true } : {}),
    ...(entry.properties.finesse ? { finesse: true } : {}),
    ...(entry.properties.crossbow ? { crossbow: true } : {}),
    price: priceGpFromEntry(entry),
  };
}

export function compendiumArmorToLegacyArmorDef(entry: ArmorEntry): ArmorDef {
  if (entry.armorCategory === "extra") {
    throw new Error(`Acessório ${entry.id} não é uma armadura base compatível com ArmorDef legado.`);
  }
  return {
    id: entry.id,
    name: entry.namePt,
    kind: entry.armorCategory,
    armorBonus: entry.armorBonus,
    maxDex: entry.maxDex,
    checkPenalty: entry.checkPenalty,
    spellFailure: entry.spellFailure,
    price: priceGpFromEntry(entry),
  };
}

export function compendiumShieldToLegacyArmorDef(entry: ShieldEntry): ArmorDef {
  if (entry.shieldCategory === "extra") {
    throw new Error(`Acessório ${entry.id} não é um escudo base compatível com ArmorDef legado.`);
  }
  return {
    id: entry.id,
    name: entry.namePt,
    kind: "shield",
    armorBonus: entry.shieldBonus,
    maxDex: entry.maxDex,
    checkPenalty: entry.checkPenalty,
    spellFailure: entry.spellFailure,
    price: priceGpFromEntry(entry),
  };
}

export function compendiumGoodsToLegacyCatalogItem(entry: GoodsEntry): CatalogItem {
  return {
    id: entry.id,
    name: entry.namePt,
    slot: "goods",
    summary: entry.summaryPt,
    price: priceGpFromEntry(entry),
    magical: false,
    bonuses: typedBonusesToLegacyItemBonuses(entry.bonuses),
  };
}

export function compendiumMagicItemToLegacyCatalogItem(entry: MagicItemEntry): CatalogItem {
  return {
    id: entry.id,
    name: entry.namePt,
    slot: toLegacySlot(entry.slot),
    summary: entry.summaryPt,
    price: priceGpFromEntry(entry),
    magical: true,
    ...(entry.baseId ? { baseId: entry.baseId } : {}),
    bonuses: typedBonusesToLegacyItemBonuses(entry.bonuses),
  };
}

export function compendiumPotionToLegacyCatalogItem(entry: PotionEntry): CatalogItem {
  return {
    id: entry.id,
    name: entry.namePt,
    slot: "goods",
    summary: entry.summaryPt,
    price: priceGpFromEntry(entry),
    magical: true,
    bonuses: typedBonusesToLegacyItemBonuses(entry.bonuses),
  };
}

const LEGACY_SPELL_LISTS = new Set<SpellList>(["wizard", "sorcerer", "cleric"]);

export function compendiumSpellToLegacySpellDef(entry: SpellEntry): SpellDef {
  const classes = Object.keys(entry.levelsByList).filter((cls): cls is SpellList =>
    LEGACY_SPELL_LISTS.has(cls as SpellList),
  );
  const order: SpellList[] = ["wizard", "sorcerer", "cleric"];
  classes.sort((a, b) => order.indexOf(a) - order.indexOf(b));

  const allLevels = Object.values(entry.levelsByList);
  const primaryLevel =
    classes.length > 0
      ? entry.levelsByList[classes[0]!]!
      : allLevels.length > 0
        ? Math.min(...allLevels)
        : 0;
  const target = entry.legacyCombat?.target ?? "enemy";
  const legacySave =
    target !== "ally" &&
    target !== "self" &&
    entry.savingThrow.effect !== "harmless" &&
    (entry.savingThrow.save === "fort" ||
      entry.savingThrow.save === "ref" ||
      entry.savingThrow.save === "will")
      ? entry.savingThrow.save
      : undefined;

  return {
    id: entry.id,
    name: entry.namePt,
    level: primaryLevel,
    school: entry.school,
    target,
    rangeFeet: entry.legacyCombat?.rangeFeet ?? entry.range.baseFeet ?? 0,
    rangeSpec: {
      kind: entry.range.kind,
      ...(entry.range.baseFeet !== undefined ? { baseFeet: entry.range.baseFeet } : {}),
      ...(entry.range.perLevelFeet !== undefined ? { perLevelFeet: entry.range.perLevelFeet } : {}),
      ...(entry.range.stepLevels !== undefined ? { stepLevels: entry.range.stepLevels } : {}),
    },
    support: entry.support,
    description: entry.summaryPt,
    classes,
    levelsByList: { ...entry.levelsByList },
    ...(entry.descriptors.length > 0 ? { descriptors: [...entry.descriptors] } : {}),
    ...(entry.tags.includes("sanctified") ? { sanctified: true } : {}),
    ...(entry.legacyCombat?.shape ? { shape: entry.legacyCombat.shape } : {}),
    ...(entry.legacyCombat?.radiusFeet !== undefined
      ? { radiusFeet: entry.legacyCombat.radiusFeet }
      : {}),
    ...(legacySave ? { save: legacySave } : {}),
    components: {
      verbal: entry.components.verbal,
      somatic: entry.components.somatic,
      material: entry.components.material,
    },
  };
}

/**
 * Atalhos tipados para os consumidores legados derivarem diretamente da fonte canônica,
 * carregando apenas o subconjunto leve de runtime (72 entradas) sem inchar o bundle cliente.
 */
export function getLegacyWeaponFromCompendium(id: string): WeaponDef {
  const entry = getLegacySubsetEntry(id);
  if (entry.kind !== "weapon") throw new Error(`Entrada ${id} não é arma.`);
  return compendiumWeaponToLegacyWeaponDef(entry);
}

export function getLegacyArmorFromCompendium(id: string): ArmorDef {
  const entry = getLegacySubsetEntry(id);
  if (entry.kind !== "armor") throw new Error(`Entrada ${id} não é armadura.`);
  return compendiumArmorToLegacyArmorDef(entry);
}

export function getLegacyShieldFromCompendium(id: string): ArmorDef {
  const entry = getLegacySubsetEntry(id);
  if (entry.kind !== "shield") throw new Error(`Entrada ${id} não é escudo.`);
  return compendiumShieldToLegacyArmorDef(entry);
}

export function getLegacyGoodsFromCompendium(id: string): CatalogItem {
  const entry = getLegacySubsetEntry(id);
  if (entry.kind !== "goods") throw new Error(`Entrada ${id} não é bem de aventura.`);
  return compendiumGoodsToLegacyCatalogItem(entry);
}

export function getLegacyMagicItemFromCompendium(id: string): CatalogItem {
  const entry = getLegacySubsetEntry(id);
  if (entry.kind !== "magic-item") throw new Error(`Entrada ${id} não é item mágico.`);
  return compendiumMagicItemToLegacyCatalogItem(entry);
}

export function getLegacyPotionFromCompendium(id: string): CatalogItem {
  const entry = getLegacySubsetEntry(id);
  if (entry.kind !== "potion") throw new Error(`Entrada ${id} não é poção.`);
  return compendiumPotionToLegacyCatalogItem(entry);
}

export function getLegacySpellFromCompendium(id: string): SpellDef {
  const entry = getLegacySubsetEntry(id);
  if (entry.kind !== "spell") throw new Error(`Entrada ${id} não é magia.`);
  return compendiumSpellToLegacySpellDef(entry);
}

/**
 * Hidrata uma ficha legada (`weaponId`, `secondaryWeaponId`, `armorId`, `shieldId`, `gear`, `bag`)
 * em instâncias individuais de inventário sem perder nem deduplicar unidades possuídas.
 */
export function hydrateLegacyInventory(
  build: Pick<
    CharacterBuild,
    "weaponId" | "secondaryWeaponId" | "armorId" | "shieldId" | "gear" | "bag"
  >,
  rulesVersion: string = COMPENDIUM_RULES_VERSION,
): InventoryItemInstance[] {
  const instances: InventoryItemInstance[] = [];
  const push = (itemId: string | null | undefined, slotKey: string, boundSlot?: string) => {
    if (!itemId || itemId === "none") return;
    const composition = parseLegacyComposedId(itemId) ?? undefined;
    instances.push(
      InventoryItemInstanceSchema.parse({
        instanceId: `legacy:${slotKey}:${itemId}`,
        itemId: composition ? composition.baseId : itemId,
        quantity: 1,
        ...(composition ? { composition } : {}),
        identified: true,
        origin: "legacy-migration",
        ...(boundSlot ? { boundSlot } : {}),
        rulesVersion,
      }),
    );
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

  return instances;
}
