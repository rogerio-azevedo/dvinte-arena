export { RACES, getRace } from "./races";
export {
  CLASSES,
  KNOWLEDGE_SKILL_IDS,
  SKILLS,
  WEALTH_BY_LEVEL,
  getClass,
  getSkillLabel,
  isKnowledgeSkillId,
  wealthForLevel,
} from "./classes";
export type { ClassDef, KnowledgeSkillId, SkillDef } from "./classes";
export {
  PRESTIGE_CLASSES,
  getPrestigeClass,
  isPrestigeClassId,
  listKnownGmRitualIds,
} from "./prestige-classes";
export type {
  PrestigeClassDef,
  PrestigeClassRequirements,
  PrestigeSpellAdvancement,
} from "./prestige-classes";
export {
  CLERIC_DOMAINS_CATALOG,
  getClericDomain,
  isCoreClericDomain,
  isGmSpellDomain,
  isSelectableClericDomain,
} from "./domains";
export type { ClericDomainDef, ClericDomainSource } from "./domains";
export {
  DEITIES_CATALOG,
  DEITY_CAUSE_ID,
  allowedClericAlignmentsForDeity,
  clericDeityAlignmentError,
  clericDeityRaceError,
  clericDomainDeityError,
  domainAlignmentError,
  formatDeityLabelPt,
  formatRaceListPt,
  getDeity,
  isClericAlignmentAllowedForDeity,
  isRecommendedDeityFor,
  isValidDeityId,
  matchesDeityQuery,
  recommendedDeitiesFor,
  selectableDomainsForCleric,
} from "./deities";
export type { DeityDef } from "./deities";
export { FEATS, getFeat } from "./feats";
export type { FeatDef, FeatEffect, FeatPrereq } from "./feats";
export { featHasEffect } from "./feats";
export { ARMORS, SHIELDS, WEAPONS, getArmor, getShield, getWeapon } from "./equipment";
export { MAGIC_ITEMS, SUPPLEMENTAL_AND_EXPANDED_MAGIC_ITEMS, isMagicItemId } from "./magic-items";
export {
  GOODS,
  getCatalogItem,
  instanceToCatalogItem,
  listCatalogItems,
  resolveBuildItem,
  resolveLoadout,
} from "./items";
export type {
  CatalogItem,
  CatalogItemSpecialProperties,
  ItemBonus,
  ItemSlot,
  Loadout,
} from "./items";
export { MONSTERS, getMonster, isArenaMonsterId } from "./monsters";
export {
  CURATED_MONSTER_OVERLAYS,
  MONSTER_CATALOG_REVISION,
  describeMonsterSupport,
  getCuratedMonsterOverlay,
  validateCuratedMonsterOverlays,
} from "./monster-abilities";
export { listMonsterCatalog, tokenStatus } from "./catalog";
export { combinedEl, crPower, encounterXp, xpForCr } from "./xp";
export { SPELLS, getSpell } from "@/lib/rules/spells/catalog";
