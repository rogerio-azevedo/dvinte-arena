import { z } from "zod";
import { BaneDesignationSchema } from "./bane-designation";
import { COMPENDIUM_RULESET, COMPENDIUM_SCHEMA_VERSION } from "./legal";

export const AbilitySchema = z.enum(["str", "dex", "con", "int", "wis", "cha"]);

export const CompendiumKindSchema = z.enum([
  "weapon",
  "armor",
  "shield",
  "goods",
  "magic-item",
  "potion",
  "spell",
  "feat",
  "skill",
  "class",
  "prestige-class",
  "race",
  "rule",
  "condition",
  "monster",
  "special-material",
  "equipment-ability",
]);
export type CompendiumKind = z.infer<typeof CompendiumKindSchema>;

export const SupportLevelSchema = z.enum(["automated", "partial", "manual", "reference"]);
export type SupportLevel = z.infer<typeof SupportLevelSchema>;

export const SupportedModeSchema = z.enum([
  "compendium",
  "sheet",
  "shop",
  "arena",
  "story",
  "mesa",
]);
export type SupportedMode = z.infer<typeof SupportedModeSchema>;

export const EditionScopeSchema = z.enum([
  "core",
  "epic",
  "psionic",
  "divine",
  "dvinte-variant",
]);
export type EditionScope = z.infer<typeof EditionScopeSchema>;

export const TranslationMetaSchema = z.object({
  status: z.enum(["reviewed-pt", "structured-pt", "en-fallback"]),
  wave: z.number().int().min(0).optional(),
});

export const SourceMetaSchema = z.object({
  collection: z.string().min(1),
  file: z.string().min(1),
  anchor: z.string().min(1),
  commit: z.string().regex(/^[0-9a-f]{40}$/),
  license: z.enum(["OGL-1.0a", "non-ogl-supplement-mechanics"]),
  oglStatus: z.enum(["open-game-content", "mechanics-only-non-ogl"]),
});

export const BodySlotSchema = z.enum([
  "weapon",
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
  "ring",
  "waist",
  "feet",
  "slotless",
  "consumable",
  "goods",
]);
export type BodySlot = z.infer<typeof BodySlotSchema>;

export const BonusTypeSchema = z.enum([
  "armor",
  "shield",
  "natural",
  "deflection",
  "resistance",
  "enhancement",
  "competence",
  "luck",
  "morale",
  "dodge",
  "insight",
  "sacred",
  "profane",
  "untyped",
  "masterwork",
]);
export type BonusType = z.infer<typeof BonusTypeSchema>;

export const TypedBonusSchema = z.object({
  target: z.enum([
    "ac",
    "save",
    "ability",
    "attack",
    "damage",
    "skill",
    "speed",
    "spell-resistance",
    "damage-reduction",
  ]),
  bonusType: BonusTypeSchema,
  amount: z.number().int(),
  ability: AbilitySchema.optional(),
  skillId: z.string().min(1).optional(),
  saveType: z.enum(["all", "fort", "ref", "will"]).optional(),
});
export type TypedBonus = z.infer<typeof TypedBonusSchema>;

export const MarketPriceSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("priced"),
    amountCp: z.number().int().min(0),
  }),
  z.object({
    kind: z.literal("unpriced"),
    reasonPt: z.string().min(1),
  }),
]);
export type MarketPrice = z.infer<typeof MarketPriceSchema>;

export const PhysicalDamageTypeSchema = z.enum(["bludgeoning", "piercing", "slashing"]);
export type PhysicalDamageType = z.infer<typeof PhysicalDamageTypeSchema>;

export const CompendiumBaseSchema = z.object({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  ruleset: z.literal(COMPENDIUM_RULESET),
  rulesVersion: z.string().min(1),
  editionScope: EditionScopeSchema,
  namePt: z.string().min(1),
  nameEn: z.string().min(1),
  aliases: z.array(z.string().min(1)),
  tags: z.array(z.string().min(1)),
  source: SourceMetaSchema,
  translation: TranslationMetaSchema,
  summaryPt: z.string().min(1),
  descriptionPt: z.string().min(1),
  descriptionEn: z.string().min(1).optional(),
  support: SupportLevelSchema,
  supportedModes: z.array(SupportedModeSchema).min(1),
  limitationsPt: z.string().min(1).optional(),
  effectRef: z.string().min(1).optional(),
  relatedIds: z.array(z.string().min(1)),
});

export const WeaponEntrySchema = CompendiumBaseSchema.extend({
  kind: z.literal("weapon"),
  slot: z.literal("weapon"),
  proficiency: z.enum(["simple", "martial", "exotic"]),
  attackKind: z.enum(["melee", "ranged"]),
  handedness: z.enum(["unarmed", "light", "one-handed", "two-handed", "ranged", "ammunition"]),
  damageBySize: z.object({
    tiny: z.string().min(1).optional(),
    small: z.string().min(1).nullable(),
    medium: z.string().min(1).nullable(),
    large: z.string().min(1).optional(),
  }),
  damageTypes: z.array(PhysicalDamageTypeSchema),
  damageTypeMode: z.enum(["single", "and", "or", "none"]),
  critRange: z.number().int().min(15).max(20),
  critMultiplier: z.number().int().min(2).max(4),
  rangeIncrementFeet: z.number().int().min(0),
  weightLb: z.number().min(0).nullable(),
  packQuantity: z.number().int().min(1).optional(),
  price: MarketPriceSchema,
  properties: z.object({
    twoHanded: z.boolean(),
    light: z.boolean(),
    finesse: z.boolean(),
    reach: z.boolean(),
    doubleWeapon: z.boolean(),
    crossbow: z.boolean(),
    thrown: z.boolean(),
    monk: z.boolean(),
    trip: z.boolean(),
    disarm: z.boolean(),
    nonlethal: z.boolean(),
    setVsCharge: z.boolean(),
    ammunition: z.boolean().default(false),
    materialBase: z.enum(["metal", "wood", "mixed", "other"]),
  }),
  bonuses: z.array(TypedBonusSchema),
});
export type WeaponEntry = z.infer<typeof WeaponEntrySchema>;

export const ArmorEntrySchema = CompendiumBaseSchema.extend({
  kind: z.literal("armor"),
  slot: z.literal("armor"),
  armorCategory: z.enum(["light", "medium", "heavy", "extra"]),
  armorBonus: z.number().int().min(0),
  maxDex: z.number().int().min(0).nullable(),
  checkPenalty: z.number().int().max(0),
  spellFailure: z.number().int().min(0).max(100),
  speed30Feet: z.number().int().min(0).nullable(),
  speed20Feet: z.number().int().min(0).nullable(),
  weightLb: z.number().min(0),
  price: MarketPriceSchema,
  materialBase: z.enum(["metal", "leather", "cloth", "wood", "other"]),
  bonuses: z.array(TypedBonusSchema),
});
export type ArmorEntry = z.infer<typeof ArmorEntrySchema>;

export const ShieldEntrySchema = CompendiumBaseSchema.extend({
  kind: z.literal("shield"),
  slot: z.literal("shield"),
  shieldCategory: z.enum(["buckler", "light", "heavy", "tower", "extra"]),
  shieldBonus: z.number().int().min(0),
  maxDex: z.number().int().min(0).nullable(),
  checkPenalty: z.number().int().max(0),
  spellFailure: z.number().int().min(0).max(100),
  weightLb: z.number().min(0),
  price: MarketPriceSchema,
  materialBase: z.enum(["metal", "wood", "other"]),
  bonuses: z.array(TypedBonusSchema),
});
export type ShieldEntry = z.infer<typeof ShieldEntrySchema>;

export const GoodsCategorySchema = z.enum([
  "adventuring-gear",
  "special-substance",
  "tool-kit",
  "clothing",
  "food-lodging",
  "mount-gear",
  "transport",
  "service",
  "trade-good",
]);
export type GoodsCategory = z.infer<typeof GoodsCategorySchema>;

export const GoodsEntrySchema = CompendiumBaseSchema.extend({
  kind: z.literal("goods"),
  slot: z.literal("goods"),
  category: GoodsCategorySchema,
  price: MarketPriceSchema,
  priceNotePt: z.string().min(1).optional(),
  weightLb: z.number().min(0).nullable(),
  smallWeightQuarter: z.boolean().optional(),
  uses: z.number().int().min(1).optional(),
  bonuses: z.array(TypedBonusSchema),
});
export type GoodsEntry = z.infer<typeof GoodsEntrySchema>;

export const SpecialMaterialIdSchema = z.enum([
  "adamantine",
  "darkwood",
  "dragonhide",
  "cold-iron",
  "mithral",
  "alchemical-silver",
]);
export type SpecialMaterialId = z.infer<typeof SpecialMaterialIdSchema>;

export const SpecialMaterialEntrySchema = CompendiumBaseSchema.extend({
  kind: z.literal("special-material"),
  materialId: SpecialMaterialIdSchema,
  appliesTo: z.array(z.enum(["weapon", "armor", "shield", "ammunition"])).min(1),
  includesMasterwork: z.boolean(),
  hardness: z.number().int().min(0),
  hpPerInch: z.number().int().min(1),
  costModifiersPt: z.array(
    z.object({
      targetPt: z.string().min(1),
      modifierPt: z.string().min(1),
    }),
  ),
});
export type SpecialMaterialEntry = z.infer<typeof SpecialMaterialEntrySchema>;

export const EquipmentAbilityEntrySchema = CompendiumBaseSchema.extend({
  kind: z.literal("equipment-ability"),
  appliesTo: z.array(z.enum(["armor", "shield", "melee-weapon", "ranged-weapon"])).min(1),
  pricing: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("bonus-equivalent"),
      bonusEquivalent: z.number().int().min(1).max(5),
    }),
    z.object({
      kind: z.literal("flat-cp"),
      amountCp: z.number().int().min(0),
    }),
  ]),
  aura: z
    .object({
      strength: z.enum(["faint", "moderate", "strong", "overwhelming"]),
      schools: z.array(z.string().min(1)).min(1),
    })
    .optional(),
  casterLevel: z.number().int().min(1).optional(),
  bonuses: z.array(TypedBonusSchema),
});
export type EquipmentAbilityEntry = z.infer<typeof EquipmentAbilityEntrySchema>;

export const MagicItemAuraSchema = z.object({
  strength: z.enum(["faint", "moderate", "strong", "overwhelming"]),
  schools: z.array(z.string().min(1)).min(1),
});

export const MagicItemPrerequisitesSchema = z.object({
  feats: z.array(z.string().min(1)),
  spells: z.array(z.string().min(1)),
  minCasterLevel: z.number().int().min(1).optional(),
  otherPt: z.array(z.string().min(1)).optional(),
});

export const MagicItemEntrySchema = CompendiumBaseSchema.extend({
  kind: z.literal("magic-item"),
  category: z.enum([
    "wondrous",
    "ring",
    "rod",
    "staff",
    "wand",
    "specific-armor",
    "specific-shield",
    "specific-weapon",
    "scroll",
    "minor-artifact",
    "major-artifact",
    "cursed",
  ]),
  slot: BodySlotSchema,
  price: MarketPriceSchema,
  weightLb: z.number().min(0).nullable(),
  aura: MagicItemAuraSchema.optional(),
  casterLevel: z.number().int().min(1).optional(),
  activation: z.enum([
    "continuous",
    "use-activated",
    "command-word",
    "spell-trigger",
    "spell-completion",
    "special",
  ]),
  maxCharges: z.number().int().min(1).optional(),
  usesPerDay: z.number().int().min(1).optional(),
  prerequisites: MagicItemPrerequisitesSchema,
  bonuses: z.array(TypedBonusSchema),
  baseId: z.string().min(1).optional(),
});
export type MagicItemEntry = z.infer<typeof MagicItemEntrySchema>;

export const PotionEntrySchema = CompendiumBaseSchema.extend({
  kind: z.literal("potion"),
  form: z.enum(["potion", "oil"]),
  slot: z.literal("consumable"),
  spellId: z.string().min(1),
  spellLevel: z.number().int().min(0).max(3),
  casterLevel: z.number().int().min(1),
  price: MarketPriceSchema,
  weightLb: z.number().min(0),
  aura: MagicItemAuraSchema,
  activation: z.enum(["drink", "apply"]),
  singleUse: z.literal(true),
  prerequisites: MagicItemPrerequisitesSchema,
  bonuses: z.array(TypedBonusSchema),
});
export type PotionEntry = z.infer<typeof PotionEntrySchema>;

export const SpellEntrySchema = CompendiumBaseSchema.extend({
  kind: z.literal("spell"),
  school: z.string().min(1),
  subschool: z.string().min(1).optional(),
  descriptors: z.array(z.string().min(1)),
  /** Nível do círculo por lista de classe ou domínio (ex.: { wizard: 3, sorcerer: 3, "domain:fire": 3 }). */
  levelsByList: z.record(z.string().min(1), z.number().int().min(0).max(9)),
  baseSpellId: z.string().min(1).optional(),
  components: z.object({
    verbal: z.boolean(),
    somatic: z.boolean(),
    material: z.boolean(),
    focus: z.boolean(),
    divineFocus: z.boolean(),
    xpCost: z.boolean(),
    materialTextPt: z.string().min(1).optional(),
    materialCostCp: z.number().int().min(0).optional(),
  }),
  castingTimePt: z.string().min(1),
  range: z.object({
    kind: z.enum(["personal", "touch", "close", "medium", "long", "fixed", "unlimited", "special"]),
    baseFeet: z.number().int().min(0).optional(),
    perLevelFeet: z.number().int().min(0).optional(),
    stepLevels: z.number().int().min(1).optional(),
    textPt: z.string().min(1),
  }),
  targeting: z.object({
    kind: z.enum(["self", "target", "area", "effect"]),
    shape: z
      .enum(["burst", "emanation", "spread", "cone", "line", "cylinder", "sphere", "special"])
      .optional(),
    radiusFeet: z.number().int().min(0).optional(),
    textPt: z.string().min(1),
  }),
  duration: z.object({
    kind: z.enum([
      "instantaneous",
      "permanent",
      "concentration",
      "rounds",
      "minutes",
      "hours",
      "days",
      "special",
    ]),
    perLevel: z.boolean().optional(),
    dismissible: z.boolean().optional(),
    textPt: z.string().min(1),
  }),
  savingThrow: z.object({
    save: z.enum(["fort", "ref", "will", "none", "special"]),
    effect: z.enum(["negates", "half", "partial", "disbelief", "harmless", "none", "special"]),
    textPt: z.string().min(1),
  }),
  spellResistance: z.object({
    applies: z.boolean(),
    harmless: z.boolean().optional(),
    textPt: z.string().min(1),
  }),
  legacyCombat: z
    .object({
      target: z.enum(["enemy", "ally", "self", "area"]),
      rangeFeet: z.number().int().min(0),
      shape: z.enum(["cone", "burst", "line"]).optional(),
      radiusFeet: z.number().int().min(0).optional(),
    })
    .optional(),
});
export type SpellEntry = z.infer<typeof SpellEntrySchema>;

export const FeatEntrySchema = CompendiumBaseSchema.extend({
  kind: z.literal("feat"),
  featType: z.enum(["general", "item-creation", "metamagic", "special"]),
  fighterBonus: z.boolean(),
  repeatable: z.boolean(),
  prerequisitesTextPt: z.string().min(1).optional(),
  prerequisitesTextEn: z.string().min(1).optional(),
  benefitPt: z.string().min(1),
  normalPt: z.string().min(1).optional(),
  specialPt: z.string().min(1).optional(),
});
export type FeatEntry = z.infer<typeof FeatEntrySchema>;

export const SkillEntrySchema = CompendiumBaseSchema.extend({
  kind: z.literal("skill"),
  keyAbility: z.enum(["str", "dex", "con", "int", "wis", "cha", "none"]),
  trainedOnly: z.boolean(),
  armorCheckMultiplier: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  hasSubskills: z.boolean(),
  synergiesPt: z.array(z.string().min(1)),
});
export type SkillEntry = z.infer<typeof SkillEntrySchema>;

export const BabProgressionSchema = z.enum(["full", "three-quarter", "half"]);
export const SaveProgressionSchema = z.enum(["good", "poor"]);

export const ClassEntrySchema = CompendiumBaseSchema.extend({
  kind: z.literal("class"),
  hitDie: z.number().int().min(4).max(12),
  bab: BabProgressionSchema,
  saves: z.object({
    fort: SaveProgressionSchema,
    ref: SaveProgressionSchema,
    will: SaveProgressionSchema,
  }),
  skillPointsPerLevel: z.number().int().min(2).max(8),
  classSkills: z.array(z.string().min(1)),
  alignmentRulePt: z.string().min(1),
  proficienciesPt: z.string().min(1),
  caster: z.enum(["none", "arcane", "divine"]),
  casting: z.enum(["prepared", "spontaneous"]).optional(),
  spellAbility: AbilitySchema.optional(),
  spellsPerDay: z.record(z.string(), z.array(z.number().int().min(0))).optional(),
  spellsKnown: z.record(z.string(), z.array(z.number().int().min(0))).optional(),
  startingGoldGp: z.number().int().min(0),
  featuresByLevel: z.array(
    z.object({
      level: z.number().int().min(1).max(20),
      features: z.array(z.string().min(1)),
    }),
  ),
});
export type ClassEntry = z.infer<typeof ClassEntrySchema>;

export const PrestigeClassEntrySchema = CompendiumBaseSchema.extend({
  kind: z.literal("prestige-class"),
  maxLevels: z.union([z.literal(3), z.literal(5), z.literal(10)]),
  hitDie: z.number().int().min(4).max(12),
  bab: BabProgressionSchema,
  saves: z.object({
    fort: SaveProgressionSchema,
    ref: SaveProgressionSchema,
    will: SaveProgressionSchema,
  }),
  skillPointsPerLevel: z.number().int().min(2).max(8),
  classSkills: z.array(z.string().min(1)),
  requirements: z.object({
    alignmentPt: z.string().min(1).optional(),
    minBab: z.number().int().min(0).optional(),
    skills: z.array(z.object({ skillId: z.string().min(1), ranks: z.number().int().min(1) })),
    feats: z.array(z.string().min(1)),
    spellcastingPt: z.string().min(1).optional(),
    otherPt: z.array(z.string().min(1)),
  }),
  spellcastingAdvancement: z.enum([
    "none",
    "full-arcane",
    "full-divine",
    "full-any",
    "dual-arcane-divine",
    "partial",
    "even-arcane",
    "invoking-full",
    "own-list",
  ]),
  ownSpellListId: z.string().min(1).optional(),
  featuresByLevel: z.array(
    z.object({
      level: z.number().int().min(1).max(10),
      features: z.array(z.string().min(1)),
    }),
  ),
});
export type PrestigeClassEntry = z.infer<typeof PrestigeClassEntrySchema>;

export const RaceEntrySchema = CompendiumBaseSchema.extend({
  kind: z.literal("race"),
  size: z.enum(["small", "medium"]),
  speedFeet: z.number().int().min(15).max(40),
  abilityMods: z.partialRecord(AbilitySchema, z.number().int()),
  favoredClassPt: z.string().min(1),
  automaticLanguagesPt: z.array(z.string().min(1)),
  bonusLanguagesPt: z.array(z.string().min(1)),
  traitsPt: z.array(z.string().min(1)),
});
export type RaceEntry = z.infer<typeof RaceEntrySchema>;

export const ConditionEntrySchema = CompendiumBaseSchema.extend({
  kind: z.literal("condition"),
  engineConditionId: z.string().min(1).optional(),
  mechanicalEffectsPt: z.array(z.string().min(1)),
});
export type ConditionEntry = z.infer<typeof ConditionEntrySchema>;

export const RuleEntrySchema = CompendiumBaseSchema.extend({
  kind: z.literal("rule"),
  category: z.enum(["combat", "magic", "special-ability", "exploration", "economy", "character"]),
  formulaPt: z.string().min(1).optional(),
  examplePt: z.string().min(1).optional(),
});
export type RuleEntry = z.infer<typeof RuleEntrySchema>;

export const MonsterEntrySchema = CompendiumBaseSchema.extend({
  kind: z.literal("monster"),
  cr: z.number().min(0),
  size: z.enum([
    "fine",
    "diminutive",
    "tiny",
    "small",
    "medium",
    "large",
    "huge",
    "gargantuan",
    "colossal",
  ]),
  creatureType: z.string().min(1),
  hp: z.number().int().min(1),
  ac: z.number().int(),
  bab: z.number().int(),
  speedFeet: z.number().int().min(0),
  reachFeet: z.number().int().min(0),
  saves: z.object({ fort: z.number().int(), ref: z.number().int(), will: z.number().int() }),
  hasCuratedTactics: z.boolean(),
  tacticalProfile: z.string().min(1).optional(),
  tokenStatus: z.enum(["unique", "generic", "missing"]),
  specialAttacksText: z.string().min(1).optional(),
  specialQualitiesText: z.string().min(1).optional(),
});
export type MonsterEntry = z.infer<typeof MonsterEntrySchema>;

export const CompendiumEntrySchema = z.discriminatedUnion("kind", [
  WeaponEntrySchema,
  ArmorEntrySchema,
  ShieldEntrySchema,
  GoodsEntrySchema,
  SpecialMaterialEntrySchema,
  EquipmentAbilityEntrySchema,
  MagicItemEntrySchema,
  PotionEntrySchema,
  SpellEntrySchema,
  FeatEntrySchema,
  SkillEntrySchema,
  ClassEntrySchema,
  PrestigeClassEntrySchema,
  RaceEntrySchema,
  ConditionEntrySchema,
  RuleEntrySchema,
  MonsterEntrySchema,
]);
export type CompendiumEntry = z.infer<typeof CompendiumEntrySchema>;

export const EquipmentCompositionSchema = z.object({
  baseId: z.string().min(1),
  masterwork: z.boolean().default(false),
  materialId: SpecialMaterialIdSchema.optional(),
  enhancement: z.number().int().min(0).max(5).default(0),
  specialAbilityIds: z.array(z.string().min(1)).default([]),
  baneDesignation: BaneDesignationSchema.optional(),
});
export type EquipmentComposition = z.infer<typeof EquipmentCompositionSchema>;

export const ResolvedInstanceSnapshotSchema = z.object({
  namePt: z.string().min(1),
  slot: BodySlotSchema,
  summaryPt: z.string().min(1),
  magical: z.boolean(),
  priceCp: z.number().int().min(0).nullable(),
  weightLb: z.number().min(0).nullable(),
  support: SupportLevelSchema,
  bonuses: z.array(TypedBonusSchema),
  baseId: z.string().min(1).optional(),
  twoHanded: z.boolean().optional(),
  proficiency: z.enum(["simple", "martial", "exotic"]).optional(),
  armorKind: z.enum(["light", "medium", "heavy", "shield", "extra"]).optional(),
  weaponStats: z
    .object({
      kind: z.enum(["melee", "ranged"]),
      damageMedium: z.string().min(1),
      damageSmall: z.string().min(1),
      damageType: PhysicalDamageTypeSchema,
      critRange: z.number().int().min(15).max(20),
      critMultiplier: z.number().int().min(2).max(4),
      rangeIncrement: z.number().int().min(0),
      light: z.boolean().optional(),
      finesse: z.boolean().optional(),
      crossbow: z.boolean().optional(),
    })
    .optional(),
  armorStats: z
    .object({
      armorBonus: z.number().int().min(0),
      maxDex: z.number().int().min(0).nullable(),
      checkPenalty: z.number().int().max(0),
      spellFailure: z.number().int().min(0).max(100),
    })
    .optional(),
  tradeGood: z.boolean().optional(),
  consumable: z.boolean().optional(),
});
export type ResolvedInstanceSnapshot = z.infer<typeof ResolvedInstanceSnapshotSchema>;

export const CampaignArtifactInventoryLinkSchema = z.object({
  artifactInstanceId: z.string().min(1),
  definitionId: z.string().min(1),
  definitionRevision: z.number().int().min(1),
  campaignId: z.string().min(1),
  category: z.string().min(1),
  homebrew: z.boolean().default(true),
});
export type CampaignArtifactInventoryLink = z.infer<typeof CampaignArtifactInventoryLinkSchema>;

export const InventoryItemInstanceSchema = z.object({
  instanceId: z.string().min(1),
  itemId: z.string().min(1),
  quantity: z.number().int().min(1).default(1),
  charges: z.number().int().min(0).optional(),
  maxCharges: z.number().int().min(1).optional(),
  composition: EquipmentCompositionSchema.optional(),
  identified: z.boolean().default(true),
  paidCp: z.number().int().min(0).optional(),
  origin: z.enum(["starting", "shop", "loot", "trade", "gm", "legacy-migration"]),
  boundSlot: z.string().min(1).optional(),
  campaignId: z.string().min(1).optional(),
  rulesVersion: z.string().min(1),
  resolved: ResolvedInstanceSnapshotSchema.optional(),
  campaignArtifact: CampaignArtifactInventoryLinkSchema.optional(),
});
export type InventoryItemInstance = z.infer<typeof InventoryItemInstanceSchema>;

export const EconomyLedgerEntrySchema = z.object({
  txId: z.string().min(1),
  at: z.string().min(1),
  kind: z.enum(["buy", "sell", "compose-buy", "scroll-buy", "consume", "gm-adjust"]),
  itemId: z.string().min(1),
  instanceId: z.string().min(1).optional(),
  labelPt: z.string().min(1),
  quantity: z.number().int().min(1),
  deltaCp: z.number().int(),
  balanceAfterCp: z.number().int(),
  idempotencyKey: z.string().min(1).optional(),
  notePt: z.string().min(1).optional(),
});
export type EconomyLedgerEntry = z.infer<typeof EconomyLedgerEntrySchema>;

export const CompendiumIndexEntrySchema = z.object({
  id: z.string().min(1),
  kind: CompendiumKindSchema,
  category: z.string().min(1).optional(),
  editionScope: EditionScopeSchema,
  namePt: z.string().min(1),
  nameEn: z.string().min(1),
  aliases: z.array(z.string()),
  tags: z.array(z.string()),
  summaryPt: z.string().min(1),
  support: SupportLevelSchema,
  supportedModes: z.array(SupportedModeSchema),
  priceCp: z.number().int().min(0).nullable(),
  priced: z.boolean(),
  slot: BodySlotSchema.optional(),
  spellLevels: z.record(z.string(), z.number().int().min(0).max(9)).optional(),
  cr: z.number().min(0).optional(),
  translationStatus: TranslationMetaSchema.shape.status,
  rulesVersion: z.string().min(1),
});
export type CompendiumIndexEntry = z.infer<typeof CompendiumIndexEntrySchema>;

export const CompendiumManifestSchema = z.object({
  schemaVersion: z.literal(COMPENDIUM_SCHEMA_VERSION),
  ruleset: z.literal(COMPENDIUM_RULESET),
  rulesVersion: z.string().min(1),
  slice: z.string().min(1),
  shards: z.array(z.string().min(1)).min(1),
  source: z.object({
    collection: z.string().min(1),
    repoUrl: z.string().url(),
    archiveUrl: z.string().url(),
    pinnedCommit: z.string().regex(/^[0-9a-f]{40}$/),
    license: z.literal("OGL-1.0a"),
  }),
  contentSha256: z.string().regex(/^[0-9a-f]{64}$/),
  countsByKind: z.record(z.string(), z.number().int().min(0)),
  countsBySupport: z.record(SupportLevelSchema, z.number().int().min(0)),
  countsByTranslation: z.record(TranslationMetaSchema.shape.status, z.number().int().min(0)),
  explicitExclusions: z.array(
    z.object({
      name: z.string().min(1),
      reason: z.string().min(1),
    }),
  ),
  crossRefErrors: z.array(z.string()),
});
export type CompendiumManifest = z.infer<typeof CompendiumManifestSchema>;
