import rawArmors from "./generated/armors.json";
import rawClasses from "./generated/classes.json";
import rawConditions from "./generated/conditions.json";
import rawAbilities from "./generated/equipment-abilities.json";
import rawFeats from "./generated/feats.json";
import rawGoods from "./generated/goods.json";
import rawMagicItems from "./generated/magic-items.json";
import rawMaterials from "./generated/materials.json";
import rawMonsters from "./generated/monsters.json";
import rawPotions from "./generated/potions.json";
import rawPrestigeClasses from "./generated/prestige-classes.json";
import rawRaces from "./generated/races.json";
import rawRules from "./generated/rules.json";
import rawShields from "./generated/shields.json";
import rawSkills from "./generated/skills.json";
import rawSpells from "./generated/spells.json";
import rawWeapons from "./generated/weapons.json";
import {
  ArmorEntrySchema,
  ClassEntrySchema,
  ConditionEntrySchema,
  EquipmentAbilityEntrySchema,
  FeatEntrySchema,
  GoodsEntrySchema,
  MagicItemEntrySchema,
  MonsterEntrySchema,
  PotionEntrySchema,
  PrestigeClassEntrySchema,
  RaceEntrySchema,
  RuleEntrySchema,
  ShieldEntrySchema,
  SkillEntrySchema,
  SpecialMaterialEntrySchema,
  SpellEntrySchema,
  WeaponEntrySchema,
  type ArmorEntry,
  type ClassEntry,
  type CompendiumEntry,
  type CompendiumKind,
  type ConditionEntry,
  type EquipmentAbilityEntry,
  type FeatEntry,
  type GoodsEntry,
  type MagicItemEntry,
  type MonsterEntry,
  type PotionEntry,
  type PrestigeClassEntry,
  type RaceEntry,
  type RuleEntry,
  type ShieldEntry,
  type SkillEntry,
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
let featsCache: readonly FeatEntry[] | null = null;
let skillsCache: readonly SkillEntry[] | null = null;
let classesCache: readonly ClassEntry[] | null = null;
let prestigeClassesCache: readonly PrestigeClassEntry[] | null = null;
let racesCache: readonly RaceEntry[] | null = null;
let conditionsCache: readonly ConditionEntry[] | null = null;
let rulesCache: readonly RuleEntry[] | null = null;
let monstersCache: readonly MonsterEntry[] | null = null;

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
  // The pinned import used the homonymous armor Ghost Touch paragraph for the weapon.
  // Runtime erratum preserves source manifest and pricing while correcting the distinct ID.
  abilitiesCache ??= rawAbilities.map((row) => EquipmentAbilityEntrySchema.parse(row.id==="ability-weap-ghost-touch"?{...row,
    descriptionPt:"Toque Espectral (arma): causa dano normal a criaturas incorpóreas, sem a chance de 50% de ignorarem dano de fonte corpórea. Uma criatura incorpórea pode empunhar a arma. Equivalente a +1; NC 9º; aura moderada de Transmutação.",
    descriptionEn:"Weapon property: normal damage against incorporeal creatures, without their 50% avoidance against corporeal sources. Incorporeal creatures may wield this weapon. Price +1 equivalent; CL 9th; moderate transmutation.",
    casterLevel:9,aura:{strength:"moderate",schools:["transmutation"]},
  }:row));
  return abilitiesCache;
}

export function getSpellShard(): readonly SpellEntry[] {
  spellsCache ??= rawSpells.map((row) => SpellEntrySchema.parse(row));
  return spellsCache;
}

export function getFeatShard(): readonly FeatEntry[] {
  featsCache ??= rawFeats.map((row) => FeatEntrySchema.parse(row));
  return featsCache;
}

export function getSkillShard(): readonly SkillEntry[] {
  skillsCache ??= rawSkills.map((row) => SkillEntrySchema.parse(row));
  return skillsCache;
}

export function getClassShard(): readonly ClassEntry[] {
  classesCache ??= rawClasses.map((row) => ClassEntrySchema.parse(row));
  return classesCache;
}

export function getPrestigeClassShard(): readonly PrestigeClassEntry[] {
  prestigeClassesCache ??= rawPrestigeClasses.map((row) => PrestigeClassEntrySchema.parse(row));
  return prestigeClassesCache;
}

export function getRaceShard(): readonly RaceEntry[] {
  racesCache ??= rawRaces.map((row) => RaceEntrySchema.parse(row));
  return racesCache;
}

export function getConditionShard(): readonly ConditionEntry[] {
  conditionsCache ??= rawConditions.map((row) => ConditionEntrySchema.parse(row));
  return conditionsCache;
}

export function getRuleShard(): readonly RuleEntry[] {
  rulesCache ??= rawRules.map((row) => RuleEntrySchema.parse(row));
  return rulesCache;
}

export function getMonsterShard(): readonly MonsterEntry[] {
  monstersCache ??= rawMonsters.map((row) => MonsterEntrySchema.parse(row));
  return monstersCache;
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
    case "feat":
      return getFeatShard();
    case "skill":
      return getSkillShard();
    case "class":
      return getClassShard();
    case "prestige-class":
      return getPrestigeClassShard();
    case "race":
      return getRaceShard();
    case "condition":
      return getConditionShard();
    case "rule":
      return getRuleShard();
    case "monster":
      return getMonsterShard();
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
    ...getFeatShard(),
    ...getSkillShard(),
    ...getClassShard(),
    ...getPrestigeClassShard(),
    ...getRaceShard(),
    ...getConditionShard(),
    ...getRuleShard(),
    ...getMonsterShard(),
  ].sort((a, b) => a.id.localeCompare(b.id) || a.kind.localeCompare(b.kind));
}
