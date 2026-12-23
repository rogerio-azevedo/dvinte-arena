export {
  COMPENDIUM_RULESET,
  COMPENDIUM_RULES_VERSION,
  COMPENDIUM_SCHEMA_VERSION,
  OGL_NOTICE_PT,
  OGL_PRODUCT_IDENTITY_BLOCKLIST,
  OGL_SECTION_15,
  SRD_UPSTREAM_SOURCE,
} from "./legal";

export {
  AURA_STRENGTH_PT,
  BODY_SLOT_PT,
  DAMAGE_TYPE_PT,
  DESCRIPTOR_PT,
  PROFICIENCY_PT,
  SCHOOL_PT,
  SPELL_LIST_PT,
  SUPPORT_LEVEL_PT,
  TERM_GLOSSARY_PT,
  feetToMetersLabel,
  foldSearchText,
  normalizeSearchTokens,
  poundsToKgLabel,
} from "./glossary";

export {
  LEGACY_ID_ALIASES,
  UnknownCompendiumEntryError,
  normalizeCompendiumId,
  parseLegacyComposedId,
} from "./aliases";

export {
  ARMOR_ENHANCEMENT_BONUS_GP,
  MASTERWORK_ARMOR_CP,
  MASTERWORK_WEAPON_CP,
  MATERIAL_LABEL_PT,
  WEAPON_ENHANCEMENT_BONUS_GP,
  composeWeapon,
  composedWeaponId,
} from "./compose";
export type {
  ComposedWeaponResult,
  PriceBreakdownLine,
  WeaponSpecialAbilitySpec,
} from "./compose";

export {
  AbilitySchema,
  BodySlotSchema,
  BonusTypeSchema,
  CompendiumBaseSchema,
  CompendiumEntrySchema,
  CompendiumIndexEntrySchema,
  CompendiumKindSchema,
  CompendiumManifestSchema,
  EditionScopeSchema,
  EquipmentCompositionSchema,
  InventoryItemInstanceSchema,
  MagicItemAuraSchema,
  MagicItemEntrySchema,
  MagicItemPrerequisitesSchema,
  MarketPriceSchema,
  PhysicalDamageTypeSchema,
  PotionEntrySchema,
  SourceMetaSchema,
  SpecialMaterialIdSchema,
  SpellEntrySchema,
  SupportLevelSchema,
  SupportedModeSchema,
  TranslationMetaSchema,
  TypedBonusSchema,
  WeaponEntrySchema,
} from "./schema";
export type {
  BodySlot,
  BonusType,
  CompendiumEntry,
  CompendiumIndexEntry,
  CompendiumKind,
  CompendiumManifest,
  EditionScope,
  EquipmentComposition,
  InventoryItemInstance,
  MagicItemEntry,
  MarketPrice,
  PhysicalDamageType,
  PotionEntry,
  SpecialMaterialId,
  SpellEntry,
  SupportLevel,
  SupportedMode,
  TypedBonus,
  WeaponEntry,
} from "./schema";

export {
  findCompendiumEntry,
  getCompendiumIndex,
  getCompendiumManifest,
  listCompendiumEntries,
  resolveCompendiumEntry,
  resolveComposedWeaponById,
  searchCompendium,
} from "./query";
export type { CompendiumSearchOptions, CompendiumSearchResult } from "./query";

export {
  compendiumMagicItemToLegacyCatalogItem,
  compendiumPotionToLegacyCatalogItem,
  compendiumSpellToLegacySpellDef,
  compendiumWeaponToLegacyWeaponDef,
  getLegacyMagicItemFromCompendium,
  getLegacyPotionFromCompendium,
  getLegacySpellFromCompendium,
  getLegacyWeaponFromCompendium,
  hydrateLegacyInventory,
  typedBonusesToLegacyItemBonuses,
} from "./adapters";
