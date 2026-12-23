import rawArmors from "./generated/armors.json";
import rawAbilities from "./generated/equipment-abilities.json";
import rawGoods from "./generated/goods.json";
import rawMagicItems from "./generated/magic-items.json";
import rawMaterials from "./generated/materials.json";
import rawPotions from "./generated/potions.json";
import rawShields from "./generated/shields.json";
import rawSpells from "./generated/spells.json";
import rawWeapons from "./generated/weapons.json";
import {
  ArmorEntrySchema,
  EquipmentAbilityEntrySchema,
  GoodsEntrySchema,
  MagicItemEntrySchema,
  PotionEntrySchema,
  ShieldEntrySchema,
  SpecialMaterialEntrySchema,
  SpellEntrySchema,
  WeaponEntrySchema,
  type ArmorEntry,
  type CompendiumEntry,
  type CompendiumKind,
  type EquipmentAbilityEntry,
  type GoodsEntry,
  type MagicItemEntry,
  type PotionEntry,
  type ShieldEntry,
  type SpecialMaterialEntry,
  type SpellEntry,
  type WeaponEntry,
} from "./schema";

let weaponsCache: readonly WeaponEntry[] | null = null;
let armorsCache: readonly ArmorEntry[] | null = null;
let shieldsCache: readonly ShieldEntry[] | null = null;
let materialsCache: readonly SpecialMaterialEntry[] | null = null;
let goodsCache: readonly GoodsEntry[] | null = null;
let potionsCache: readonly PotionEntry[] | null = null;
let magicItemsCache: readonly MagicItemEntry[] | null = null;
let abilitiesCache: readonly EquipmentAbilityEntry[] | null = null;
let spellsCache: readonly SpellEntry[] | null = null;

export function getWeaponShard(): readonly WeaponEntry[] {
  weaponsCache ??= rawWeapons.map((row) => WeaponEntrySchema.parse(row));
  return weaponsCache;
}

export function getArmorShard(): readonly ArmorEntry[] {
  armorsCache ??= rawArmors.map((row) => ArmorEntrySchema.parse(row));
  return armorsCache;
}

export function getShieldShard(): readonly ShieldEntry[] {
  shieldsCache ??= rawShields.map((row) => ShieldEntrySchema.parse(row));
  return shieldsCache;
}

export function getSpecialMaterialShard(): readonly SpecialMaterialEntry[] {
  materialsCache ??= rawMaterials.map((row) => SpecialMaterialEntrySchema.parse(row));
  return materialsCache;
}

export function getGoodsShard(): readonly GoodsEntry[] {
  goodsCache ??= rawGoods.map((row) => GoodsEntrySchema.parse(row));
  return goodsCache;
}

export function getPotionShard(): readonly PotionEntry[] {
  potionsCache ??= rawPotions.map((row) => PotionEntrySchema.parse(row));
  return potionsCache;
}

export function getMagicItemShard(): readonly MagicItemEntry[] {
  magicItemsCache ??= rawMagicItems.map((row) => MagicItemEntrySchema.parse(row));
  return magicItemsCache;
}

export function getEquipmentAbilityShard(): readonly EquipmentAbilityEntry[] {
  abilitiesCache ??= rawAbilities.map((row) => EquipmentAbilityEntrySchema.parse(row));
  return abilitiesCache;
}

export function getSpellShard(): readonly SpellEntry[] {
  spellsCache ??= rawSpells.map((row) => SpellEntrySchema.parse(row));
  return spellsCache;
}

export function getShardByKind(kind: CompendiumKind): readonly CompendiumEntry[] {
  switch (kind) {
    case "weapon":
      return getWeaponShard();
    case "armor":
      return getArmorShard();
    case "shield":
      return getShieldShard();
    case "special-material":
      return getSpecialMaterialShard();
    case "goods":
      return getGoodsShard();
    case "potion":
      return getPotionShard();
    case "magic-item":
      return getMagicItemShard();
    case "equipment-ability":
      return getEquipmentAbilityShard();
    case "spell":
      return getSpellShard();
    default:
      return [];
  }
}

export function getAllShardedEntries(): CompendiumEntry[] {
  return [
    ...getWeaponShard(),
    ...getArmorShard(),
    ...getShieldShard(),
    ...getSpecialMaterialShard(),
    ...getGoodsShard(),
    ...getPotionShard(),
    ...getMagicItemShard(),
    ...getEquipmentAbilityShard(),
    ...getSpellShard(),
  ].sort((a, b) => a.id.localeCompare(b.id));
}
