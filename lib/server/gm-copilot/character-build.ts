import { createHash } from "node:crypto";
import { z } from "zod";
import {
  CLASSES,
  DEITY_CAUSE_ID,
  FEATS,
  RACES,
  SKILLS,
  clericDomainDeityError,
  domainAlignmentError,
  getCatalogItem,
  getFeat,
  getPrestigeClass,
  getRace,
  isPrestigeClassId,
  isSelectableClericDomain,
  isValidDeityId,
  listKnownGmRitualIds,
  selectableDomainsForCleric,
  type CatalogItem,
} from "@/lib/data/srd";
import {
  SPELL_COMPENDIUM_GM_DOMAINS,
  SPELL_DOMAIN_GM_APPROVAL_ID,
} from "@/lib/data/compendium/glossary";
import {
  compendiumMagicItemToLegacyCatalogItem,
  toLegacySlot,
  typedBonusesToLegacyItemBonuses,
} from "@/lib/data/compendium/adapters";
import { parseLegacyComposedId } from "@/lib/data/compendium/aliases";
import {
  findCompendiumEntry,
  getCompendiumManifest,
  resolveComposedProtectionById,
  resolveComposedWeaponById,
} from "@/lib/data/compendium/query";
import {
  InventoryItemInstanceSchema,
  type InventoryItemInstance,
  type ResolvedInstanceSnapshot,
  type SpellEntry,
} from "@/lib/data/compendium/schema";
import { getSpellShard } from "@/lib/data/compendium/shards";
import {
  combatantFromBuild,
  defaultSpellsForClass,
  hasArenaSpellList,
  knownSpellBudget,
  preparedSpellsFit,
  spellSlotsFor,
  summarizeBuild,
  type BuildSummary,
} from "@/lib/game/build-character";
import {
  featBlockReason,
  featSlotsForBuild,
  focusWeaponsForBuild,
  isStackableFeat,
  metamagicFeatsIn,
  spellSchoolsInGame,
} from "@/lib/game/feats";
import { POINT_BUY_ARRAYS } from "@/lib/game/generate-character";
import {
  checkPrestigeRequirements,
  classLevelOf,
  describePrestigeClassSupport,
  druidWildShapeUsesPerDay,
  effectiveBinderProgression,
  effectiveCasterProgressions,
  effectiveDomains,
  effectiveInvokingProgression,
  formatClassSummaryPt,
  maxSelectableDomains,
  multiclassClassSkills,
  multiclassProficiencies,
  multiclassSkillBudget,
  totalCharacterLevel,
  type ActiveCasterProgression,
} from "@/lib/game/multiclass";
import {
  buildLegacyImportAudit,
  legacyImportBlueprintSchema,
  reconcileLegacyImport,
  rolledAbilityPoolSchema,
  validateLegacyImportBuild,
  type LegacyImportActorContext,
  type LegacyReconciliationReport,
} from "@/lib/rules/legacy-import";
import { getVestige } from "@/lib/rules/binder";
import { getWarlockInvocation, validateWarlockInvocationsSelection } from "@/lib/rules/warlock";
import {
  sanitizePhysicalProfile,
  validatePhysicalProfile,
  validateRolledAbilities,
} from "@/lib/rules/physical";
import { budgetCp, priceCp } from "@/lib/game/shop";
import { defaultTokenForClass, isHeroTokenId, suggestedTokenForWeapon } from "@/lib/minis/kaykit";
import {
  DEFAULT_POINT_BUY_BUDGET,
  abilityIncreasesAt,
  abilityModifier,
  applyLevelScores,
  applyRacialScores,
  isValidPointBuyBudget,
  pointBuyTotal,
  xpForLevel,
} from "@/lib/rules/character";
import { createRng, type Rng } from "@/lib/rules/dice";
import { SPELLS, type SpellList } from "@/lib/rules/spells/catalog";
import { isSpellRuntimeExecutable } from "@/lib/rules/spells/runtime-contract";
import type {
  Ability,
  AbilityGenerationMethod,
  AbilityScores,
  Alignment,
  AttackKind,
  CharacterBuild,
  CharacterGrimoire,
  ClassLevelEntry,
  Combatant,
  GearKey,
  GrimoireSpellSnapshot,
  LegacyImportAudit,
  PointBuyBudget,
} from "@/lib/rules/types";
import { VARIANT_DOMAIN_SPELLS, dailyGrimoireSlots } from "@/lib/server/grimoire";
import { VALID_FAVORED_ENEMIES } from "./character-catalog";

const HTML_OR_SCRIPT_PATTERN = /<\s*\/?\s*[a-z][^>]*>|javascript:|data:text\/html/i;
const EXTERNAL_URL_PATTERN = /https?:\/\/|www\./i;

export function assertSafeNarrativeString(value: string, fieldLabel: string): string | null {
  if (HTML_OR_SCRIPT_PATTERN.test(value)) {
    return `${fieldLabel} não pode conter HTML ou scripts.`;
  }
  if (EXTERNAL_URL_PATTERN.test(value)) {
    return `${fieldLabel} não pode conter URLs externas.`;
  }
  return null;
}

export const safeShortTextSchema = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .refine((v) => !HTML_OR_SCRIPT_PATTERN.test(v), `${label} não pode conter HTML/scripts.`)
    .refine((v) => !EXTERNAL_URL_PATTERN.test(v), `${label} não pode conter URLs externas.`);

export const safeOptionalTextSchema = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((v) => !HTML_OR_SCRIPT_PATTERN.test(v), `${label} não pode conter HTML/scripts.`)
    .refine((v) => !EXTERNAL_URL_PATTERN.test(v), `${label} não pode conter URLs externas.`)
    .optional();

export const ALIGNMENT_VALUES = ["LB", "NB", "CB", "LN", "N", "CN", "LM", "NM", "CM"] as const;
const GEAR_KEYS = [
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
] as const satisfies readonly GearKey[];

const GEAR_KEY_TO_ITEM_SLOT: Record<GearKey, string> = {
  head: "head",
  eyes: "eyes",
  neck: "neck",
  shoulders: "shoulders",
  body: "body",
  torso: "torso",
  arms: "arms",
  hands: "hands",
  ring1: "ring",
  ring2: "ring",
  waist: "waist",
  feet: "feet",
};

const VALID_SKILLS = new Set<string>(SKILLS.map((s) => s.id));
const VALID_GEAR_KEYS = new Set<string>(GEAR_KEYS);

const abilityScoresInputSchema = z
  .object({
    str: z.number().int().min(3).max(18),
    dex: z.number().int().min(3).max(18),
    con: z.number().int().min(3).max(18),
    int: z.number().int().min(3).max(18),
    wis: z.number().int().min(3).max(18),
    cha: z.number().int().min(3).max(18),
  })
  .strict();

const levelScoresInputSchema = z
  .object({
    str: z.number().int().min(0).max(5).optional(),
    dex: z.number().int().min(0).max(5).optional(),
    con: z.number().int().min(0).max(5).optional(),
    int: z.number().int().min(0).max(5).optional(),
    wis: z.number().int().min(0).max(5).optional(),
    cha: z.number().int().min(0).max(5).optional(),
  })
  .strict();

const classStackEntrySchema = z
  .object({
    classId: z.string().trim().min(1).max(40),
    level: z.number().int().min(1).max(20),
    advancesClassId: z.string().trim().min(1).max(40).optional(),
  })
  .strict();

const grimoireInputSchema = z
  .object({
    spellbook: z.array(z.string().trim().min(1).max(80)).max(120).optional(),
    knownSpells: z.array(z.string().trim().min(1).max(80)).max(80).optional(),
    preparedSpells: z
      .record(z.string().regex(/^[0-9]$/), z.array(z.string().trim().min(1).max(80)).max(20))
      .optional(),
  })
  .strict();

const gearInputSchema = z
  .object({
    head: z.string().trim().min(1).max(80).optional(),
    eyes: z.string().trim().min(1).max(80).optional(),
    neck: z.string().trim().min(1).max(80).optional(),
    shoulders: z.string().trim().min(1).max(80).optional(),
    body: z.string().trim().min(1).max(80).optional(),
    torso: z.string().trim().min(1).max(80).optional(),
    arms: z.string().trim().min(1).max(80).optional(),
    hands: z.string().trim().min(1).max(80).optional(),
    ring1: z.string().trim().min(1).max(80).optional(),
    ring2: z.string().trim().min(1).max(80).optional(),
    waist: z.string().trim().min(1).max(80).optional(),
    feet: z.string().trim().min(1).max(80).optional(),
  })
  .strict();

const preferencesInputSchema = z
  .object({
    melee: z.boolean().optional(),
    ranged: z.boolean().optional(),
    shield: z.boolean().optional(),
    twoHanded: z.boolean().optional(),
    magicGear: z.boolean().optional(),
    preferredWeaponId: z.string().trim().min(1).max(80).optional(),
    preferredArmorId: z.string().trim().min(1).max(80).nullable().optional(),
    preferredShieldId: z.string().trim().min(1).max(80).nullable().optional(),
    requestedFeatIds: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
    requestedSpellIds: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
  })
  .strict();

const boundVestigePactSchema = z
  .object({
    vestigeId: z.string().trim().min(1).max(40),
    pactQuality: z.enum(["good", "poor"]),
    bindingCheckRoll: z.number().int().min(1).max(20),
    bindingCheckTotal: z.number().int().min(-10).max(80),
    bindingDc: z.number().int().min(1).max(50),
    effectiveBinderLevel: z.number().int().min(1).max(20),
    boundAtIso: z.string().trim().max(40).optional(),
    expiresAtIso: z.string().trim().max(40).optional(),
    signShown: z.boolean(),
    influenceActive: z.boolean(),
  })
  .strict();

const binderStateInputSchema = z
  .object({
    activePacts: z.array(boundVestigePactSchema).max(4).default([]),
    candidateVestigeId: z.string().trim().min(1).max(40).optional(),
  })
  .strict();

const supplementRulingsInputSchema = z
  .object({
    gsaAdvancesWarlockCasterLevel: z.boolean().optional(),
    ectoplasmicSkinAsfAppliesToWarlock: z.boolean().optional(),
    hellfireGlaiveCostPolicy: z.enum(["per-activation", "per-attack"]).optional(),
  })
  .strict();

const physicalProfileInputSchema = z
  .object({
    gender: safeOptionalTextSchema(40, "profile.gender"),
    age: z.number().int().min(1).max(1500).optional(),
    heightCm: z.number().int().min(30).max(350).optional(),
    weightKg: z.number().min(3).max(600).optional(),
    eyes: safeOptionalTextSchema(60, "profile.eyes"),
    hair: safeOptionalTextSchema(60, "profile.hair"),
    skin: safeOptionalTextSchema(60, "profile.skin"),
    title: safeOptionalTextSchema(80, "profile.title"),
    distinguishingMarks: safeOptionalTextSchema(180, "profile.distinguishingMarks"),
    biography: safeOptionalTextSchema(2000, "profile.biography"),
  })
  .strict();

/**
 * Contrato estrito do blueprint de ficha aceito pelo MCP.
 * `.strict()` rejeita campos proibidos: id, ownerId, xp, hp, ac, bab, saves,
 * goldCp, economyLog, inventoryInstances, shopRevision, processedEconomyKeys, URLs ou scripts.
 */
export const characterBlueprintSchema = z
  .object({
    name: safeShortTextSchema(2, 60, "name"),
    mode: z.enum(["auto", "custom"]).default("auto"),
    raceId: z.string().trim().min(1).max(40),
    classId: z.string().trim().min(1).max(40),
    level: z.number().int().min(1).max(20),
    classes: z.array(classStackEntrySchema).min(1).max(5).optional(),
    deityId: z.string().trim().min(1).max(40).optional(),
    alignment: z.enum(ALIGNMENT_VALUES).optional(),
    abilityMethod: z.enum(["point-buy", "rolled-4d6", "gm-legacy-import"]).optional(),
    rolledAbilityPool: rolledAbilityPoolSchema.optional(),
    legacyImport: legacyImportBlueprintSchema.optional(),
    pointBuyBudget: z
      .union([
        z.literal(15),
        z.literal(22),
        z.literal(25),
        z.literal(28),
        z.literal(32),
      ])
      .default(DEFAULT_POINT_BUY_BUDGET),
    role: z
      .enum([
        "tank-leader",
        "striker",
        "archer",
        "skirmisher",
        "caster-blaster",
        "caster-support",
        "controller",
        "stealth",
        "balanced",
      ])
      .optional(),
    preferences: preferencesInputSchema.optional(),
    baseScores: abilityScoresInputSchema.optional(),
    levelScores: levelScoresInputSchema.optional(),
    skillRanks: z.record(z.string().trim().min(1).max(50), z.number().int().min(0).max(23)).optional(),
    feats: z.array(z.string().trim().min(1).max(60)).max(25).optional(),
    weaponFocusId: z.string().trim().min(1).max(80).optional(),
    spellFocusSchool: z.string().trim().min(1).max(40).optional(),
    skillFocusId: z.string().trim().min(1).max(50).optional(),
    divineMetamagicFeatId: z.string().trim().min(1).max(60).optional(),
    favoredEnemy: z.string().trim().min(1).max(40).optional(),
    domains: z.array(z.string().trim().min(1).max(40)).max(5).optional(),
    spells: z.array(z.string().trim().min(1).max(80)).max(80).optional(),
    grimoire: grimoireInputSchema.optional(),
    languages: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
    warlockInvocations: z.array(z.string().trim().min(1).max(60)).max(15).optional(),
    binderState: binderStateInputSchema.optional(),
    gmApprovedRituals: z.array(z.string().trim().min(1).max(60)).max(10).optional(),
    supplementRulings: supplementRulingsInputSchema.optional(),
    weaponId: z.string().trim().min(1).max(80).optional(),
    secondaryWeaponId: z.string().trim().min(1).max(80).nullable().optional(),
    armorId: z.string().trim().min(1).max(80).nullable().optional(),
    shieldId: z.string().trim().min(1).max(80).nullable().optional(),
    gear: gearInputSchema.optional(),
    slotlessGear: z.array(z.string().trim().min(1).max(80)).max(16).optional(),
    bag: z.array(z.string().trim().min(1).max(80)).max(24).optional(),
    profile: physicalProfileInputSchema.optional(),
    tokenId: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

export type CharacterBlueprint = z.infer<typeof characterBlueprintSchema>;

export interface BuildValidationIssue {
  field: string;
  code: string;
  message: string;
  suggestion?: string;
}

export interface SupportBreakdownItem {
  kind: "feat" | "spell" | "class" | "domain" | "item";
  id: string;
  name: string;
  note: string;
}

export interface CharacterSupportBreakdown {
  executable: SupportBreakdownItem[];
  sheetOnly: SupportBreakdownItem[];
  unsupported: SupportBreakdownItem[];
}

export interface CompiledCharacterResult {
  status: "valid" | "valid_with_warnings" | "invalid";
  valid: boolean;
  seed: number;
  previewHash: string | null;
  rulesVersion: string;
  build: CharacterBuild | null;
  summary: BuildSummary | null;
  combatantSmoke: {
    hp: number;
    ac: number;
    touchAc: number;
    flatFootedAc: number;
    bab: number;
    initiative: number;
    speed: number;
    saves: { fort: number; ref: number; will: number };
    primaryAttack: {
      name: string;
      attackBonus: number;
      damage: string;
      damageBonus: number;
      critRange: number;
      critMultiplier: number;
      kind: AttackKind;
    };
    secondaryWeapon: string | null;
    casterLevel: number;
    executableSpellIds: string[];
    spellSlots: Array<{ level: number; max: number }>;
    classSummary: string;
    tacticalRole: string;
    tokenId: string;
    canonicalHp?: number;
    hpDivergence?: number;
    druidWildShapePerDay?: number;
  } | null;
  budget: {
    budgetGp: number;
    spentGp: number;
    remainingGp: number;
    budgetCp: number;
    spentCp: number;
    remainingCp: number;
  } | null;
  errors: BuildValidationIssue[];
  warnings: string[];
  supportBreakdown: CharacterSupportBreakdown;
  legacyReconciliation?: LegacyReconciliationReport;
}

const ROLE_PRIORITY_OVERRIDE: Partial<Record<NonNullable<CharacterBlueprint["role"]>, Ability[]>> = {
  "tank-leader": ["str", "con", "cha", "dex", "wis", "int"],
  striker: ["str", "con", "dex", "wis", "int", "cha"],
  archer: ["dex", "str", "con", "wis", "int", "cha"],
  skirmisher: ["dex", "con", "str", "int", "wis", "cha"],
  stealth: ["dex", "int", "con", "wis", "cha", "str"],
};

const BASE_CLASS_PRIORITY: Record<string, Ability[]> = {
  fighter: ["str", "con", "dex", "wis", "int", "cha"],
  cleric: ["wis", "con", "str", "cha", "dex", "int"],
  rogue: ["dex", "int", "con", "wis", "cha", "str"],
  wizard: ["int", "dex", "con", "wis", "cha", "str"],
  ranger: ["dex", "str", "con", "wis", "int", "cha"],
  barbarian: ["str", "con", "dex", "wis", "cha", "int"],
  paladin: ["str", "cha", "con", "wis", "dex", "int"],
  sorcerer: ["cha", "dex", "con", "wis", "int", "str"],
  bard: ["cha", "dex", "int", "con", "wis", "str"],
  druid: ["wis", "con", "dex", "int", "str", "cha"],
  monk: ["dex", "wis", "str", "con", "int", "cha"],
  warlock: ["cha", "dex", "con", "str", "int", "wis"],
  binder: ["cha", "con", "str", "dex", "int", "wis"],
};

const AUTO_CLASS_FEATS: Record<string, string[]> = {
  fighter: [
    "weapon-focus",
    "power-attack",
    "cleave",
    "weapon-specialization",
    "improved-initiative",
    "iron-will",
    "greater-weapon-focus",
    "greater-weapon-specialization",
    "improved-critical",
    "toughness",
    "combat-reflexes",
    "dodge",
    "combat-expertise",
  ],
  cleric: [
    "combat-casting",
    "improved-initiative",
    "toughness",
    "extend-spell",
    "extra-turning",
    "spell-focus",
    "power-attack",
    "weapon-focus",
    "dodge",
  ],
  rogue: [
    "weapon-finesse",
    "improved-initiative",
    "dodge",
    "mobility",
    "weapon-focus",
    "combat-reflexes",
    "toughness",
  ],
  wizard: [
    "combat-casting",
    "improved-initiative",
    "spell-focus",
    "spell-penetration",
    "greater-spell-focus",
    "extend-spell",
    "toughness",
    "dodge",
  ],
  ranger: [
    "point-blank-shot",
    "precise-shot",
    "rapid-shot",
    "weapon-focus",
    "improved-initiative",
    "manyshot",
    "dodge",
    "toughness",
  ],
  barbarian: [
    "power-attack",
    "cleave",
    "improved-initiative",
    "weapon-focus",
    "toughness",
    "combat-reflexes",
    "dodge",
  ],
  paladin: [
    "power-attack",
    "weapon-focus",
    "cleave",
    "improved-initiative",
    "toughness",
    "dodge",
  ],
  sorcerer: [
    "combat-casting",
    "improved-initiative",
    "spell-focus",
    "spell-penetration",
    "greater-spell-focus",
    "extend-spell",
    "toughness",
    "dodge",
  ],
  bard: [
    "combat-casting",
    "improved-initiative",
    "weapon-finesse",
    "spell-focus",
    "dodge",
    "toughness",
  ],
  druid: [
    "combat-casting",
    "spell-focus",
    "improved-initiative",
    "iron-will",
    "toughness",
    "dodge",
  ],
  monk: [
    "dodge",
    "weapon-finesse",
    "improved-initiative",
    "combat-reflexes",
    "mobility",
    "toughness",
  ],
  warlock: [
    "point-blank-shot",
    "precise-shot",
    "combat-casting",
    "improved-initiative",
    "spell-penetration",
    "dodge",
    "toughness",
  ],
  binder: [
    "improved-initiative",
    "toughness",
    "iron-will",
    "dodge",
    "combat-reflexes",
  ],
};

function canonicalSerialize(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalSerialize(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalSerialize(v)}`).join(",")}}`;
}

export function computeBuildPreviewHash(build: CharacterBuild): string {
  const { id: _ignoredId, ownerId: _ignoredOwner, legacyImport, ...rest } = build;
  void _ignoredId;
  void _ignoredOwner;
  const normalizedLegacy = legacyImport
    ? { ...legacyImport, authorizedAt: undefined }
    : undefined;
  return createHash("sha256")
    .update(
      canonicalSerialize({
        ...rest,
        ...(normalizedLegacy ? { legacyImport: normalizedLegacy } : {}),
      }),
    )
    .digest("hex");
}

function deterministicSeedFromBlueprint(blueprint: CharacterBlueprint): number {
  const hex = createHash("sha256")
    .update(canonicalSerialize(blueprint))
    .digest("hex")
    .slice(0, 8);
  const parsed = Number.parseInt(hex, 16) % 2_147_483_647;
  return parsed > 0 ? parsed : 1337;
}

function allowedAlignmentsForClassStack(stack: readonly ClassLevelEntry[]): Alignment[] {
  return ALIGNMENT_VALUES.filter((alignment) => {
    for (const entry of stack) {
      if (entry.classId === "paladin" && alignment !== "LB") return false;
      if ((entry.classId === "barbarian" || entry.classId === "bard") && alignment.startsWith("L")) {
        return false;
      }
      if (entry.classId === "monk" && !alignment.startsWith("L")) return false;
      if (entry.classId === "druid" && !alignment.includes("N")) return false;
      if (entry.classId === "warlock" && !alignment.startsWith("C") && !alignment.endsWith("M")) {
        return false;
      }
      const prestige = getPrestigeClass(entry.classId);
      if (prestige) {
        const reqAlign = prestige.requirements.alignment;
        if (reqAlign === "lawful" && !alignment.startsWith("L")) return false;
        if (reqAlign === "non-lawful" && alignment.startsWith("L")) return false;
        if (reqAlign === "evil" && !alignment.endsWith("M")) return false;
        if (reqAlign === "lawful-good-or-neutral" && alignment !== "LB" && alignment !== "LN") {
          return false;
        }
        if (reqAlign === "neutral-good" && alignment !== "NB") return false;
        if (reqAlign === "chaotic-or-evil" && !alignment.startsWith("C") && !alignment.endsWith("M")) {
          return false;
        }
      }
    }
    return true;
  });
}

function snapshotSpellEntry(spell: SpellEntry, circle: number): GrimoireSpellSnapshot {
  return {
    id: spell.id,
    namePt: spell.namePt,
    nameEn: spell.nameEn,
    school: spell.school,
    circle,
    support: spell.support,
    summaryPt: spell.summaryPt,
    castingTimePt: spell.castingTimePt,
    rangeTextPt: spell.range.textPt,
    saveTextPt: spell.savingThrow.textPt,
    srTextPt: spell.spellResistance.textPt,
  };
}

function resolveCompendiumSpellCircle(
  spell: SpellEntry,
  prog: ActiveCasterProgression,
  domains: readonly string[] | undefined,
  allowDivineDomains = false,
): number | null {
  if (spell.levelsByList[prog.listId] !== undefined) {
    return spell.levelsByList[prog.listId]!;
  }
  if ((prog.listId === "cleric" || (allowDivineDomains && prog.caster === "divine")) && domains?.length) {
    for (const dom of domains) {
      if (spell.levelsByList[dom] !== undefined) {
        return spell.levelsByList[dom]!;
      }
      const variantCircle = VARIANT_DOMAIN_SPELLS[dom]?.[spell.id];
      if (variantCircle !== undefined) {
        return variantCircle;
      }
    }
  }
  return null;
}

function autoBuildScores(
  classId: string,
  budget: PointBuyBudget,
  role: CharacterBlueprint["role"],
): AbilityScores {
  const priority =
    (role && ROLE_PRIORITY_OVERRIDE[role]) ||
    BASE_CLASS_PRIORITY[classId] ||
    BASE_CLASS_PRIORITY.fighter!;
  const array = POINT_BUY_ARRAYS[budget];
  const scores: AbilityScores = { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 };
  priority.forEach((ab, idx) => {
    scores[ab] = array[idx]!;
  });
  return scores;
}

function autoAssignSkills(
  rng: Rng,
  build: Pick<CharacterBuild, "raceId" | "classId" | "level" | "classes" | "domains">,
  intScore: number,
  requiredSkills: Array<{ skillId: string; ranks: number }>,
  anyKnowledgeReq?: { count: number; ranks: number },
): Record<string, number> {
  const race = getRace(build.raceId);
  const totalLevel = totalCharacterLevel(build);
  const classSkillSet = multiclassClassSkills(build);
  const classMax = totalLevel + 3;
  const crossMax = Math.floor((totalLevel + 3) / 2);
  let remaining = multiclassSkillBudget(build, intScore, race.extraSkillPoints);
  const ranks: Record<string, number> = {};

  const allocate = (skillId: string, desired: number) => {
    if (!VALID_SKILLS.has(skillId) || remaining <= 0) return;
    const cap = classSkillSet.has(skillId) ? classMax : crossMax;
    const target = Math.min(cap, desired);
    const current = ranks[skillId] ?? 0;
    if (target <= current) return;
    const add = Math.min(remaining, target - current);
    if (add > 0) {
      ranks[skillId] = current + add;
      remaining -= add;
    }
  };

  for (const req of requiredSkills) {
    allocate(req.skillId, req.ranks);
  }
  if (anyKnowledgeReq) {
    const knowledgeClass = SKILLS.filter(
      (s) => s.parentSkillId === "knowledge" && classSkillSet.has(s.id),
    ).map((s) => s.id);
    const knowledgeFallback = SKILLS.filter((s) => s.parentSkillId === "knowledge").map((s) => s.id);
    const candidates = knowledgeClass.length >= anyKnowledgeReq.count ? knowledgeClass : knowledgeFallback;
    for (const kId of candidates.slice(0, anyKnowledgeReq.count)) {
      allocate(kId, anyKnowledgeReq.ranks);
    }
  }

  // Prioriza perícias táticas e sociais de classe antes de distribuir sobras
  const priorityOrder = [
    "concentration",
    "spellcraft",
    "intimidate",
    "diplomacy",
    "spot",
    "listen",
    "tumble",
    "hide",
    "move-silently",
    "search",
    "sense-motive",
    "heal",
    "climb",
    "jump",
    "ride",
  ];
  const classList = Array.from(classSkillSet).filter((id) => VALID_SKILLS.has(id));
  const orderedClass = [
    ...priorityOrder.filter((id) => classSkillSet.has(id)),
    ...classList.filter((id) => !priorityOrder.includes(id)),
  ];
  // Embaralhamento leve determinístico nas caudas
  const tailStart = Math.min(4, orderedClass.length);
  const head = orderedClass.slice(0, tailStart);
  const tail = orderedClass.slice(tailStart);
  for (let i = tail.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    [tail[i], tail[j]] = [tail[j]!, tail[i]!];
  }
  const finalClass = [...head, ...tail];

  let progressed = true;
  while (remaining > 0 && progressed) {
    progressed = false;
    for (const id of finalClass) {
      if (remaining <= 0) break;
      const cur = ranks[id] ?? 0;
      if (cur >= classMax) continue;
      ranks[id] = cur + 1;
      remaining -= 1;
      progressed = true;
    }
  }

  const crossList = SKILLS.map((s) => s.id).filter((id) => !classSkillSet.has(id));
  progressed = true;
  while (remaining > 0 && progressed) {
    progressed = false;
    for (const id of crossList) {
      if (remaining <= 0) break;
      const cur = ranks[id] ?? 0;
      if (cur >= crossMax) continue;
      ranks[id] = cur + 1;
      remaining -= 1;
      progressed = true;
    }
  }

  return ranks;
}

function autoAssignFeats(
  build: Pick<
    CharacterBuild,
    "raceId" | "classId" | "level" | "classes" | "baseScores" | "skillRanks" | "levelScores"
  >,
  requiredFeats: string[],
  requestedFeats: string[],
  unsupportedOut: SupportBreakdownItem[],
  warningsOut: string[],
): string[] {
  const slots = featSlotsForBuild(build);
  const draft = { ...build, feats: [] as string[] } as CharacterBuild;
  const chosen: string[] = [];

  const tryPick = (id: string, fromUserRequest: boolean): boolean => {
    if (chosen.length >= slots) return false;
    const feat = FEATS.find((f) => f.id === id);
    if (!feat) {
      if (fromUserRequest) {
        unsupportedOut.push({
          kind: "feat",
          id,
          name: id,
          note: "Talento não encontrado no catálogo SRD/DVinte.",
        });
      }
      return false;
    }
    if (feat.effect === "none") {
      if (fromUserRequest) {
        unsupportedOut.push({
          kind: "feat",
          id: feat.id,
          name: feat.name,
          note: "Talento ainda não suportado pelo motor (effect: none); não incluído na ficha mecânica. Registre o conceito nas notas narrativas do NPC.",
        });
      }
      return false;
    }
    if (chosen.includes(id) && !(feat.repeatable && isStackableFeat(id))) {
      return false;
    }
    const block = featBlockReason(draft, id, chosen);
    if (block) {
      if (fromUserRequest) {
        warningsOut.push(`Talento solicitado "${feat.name}" ignorado por pré-requisito: ${block}`);
      }
      return false;
    }
    chosen.push(id);
    return true;
  };

  // Resolve pré-requisitos em múltiplas passagens (caso a ordem de entrada tenha cadeia de pré-requisitos)
  const pendingRequired = [...requiredFeats];
  for (let pass = 0; pass < 3 && pendingRequired.length > 0; pass += 1) {
    let anyPicked = false;
    for (let i = pendingRequired.length - 1; i >= 0; i -= 1) {
      const id = pendingRequired[i]!;
      const feat = FEATS.find((f) => f.id === id);
      if (feat && feat.effect === "none") {
        unsupportedOut.push({
          kind: "feat",
          id: feat.id,
          name: feat.name,
          note: "Talento pré-requisito ainda não suportado no motor (effect: none).",
        });
        pendingRequired.splice(i, 1);
        continue;
      }
      if (tryPick(id, false)) {
        pendingRequired.splice(i, 1);
        anyPicked = true;
      }
    }
    if (!anyPicked) break;
  }

  for (const id of requestedFeats) {
    tryPick(id, true);
  }

  const classPreferred = AUTO_CLASS_FEATS[build.classId] ?? [];
  const allActive = FEATS.filter((f) => f.effect !== "none").map((f) => f.id);
  const pool = [...classPreferred, ...allActive];
  for (const id of pool) {
    if (chosen.length >= slots) break;
    tryPick(id, false);
  }
  // Se ainda faltar slot em níveis épicos/altos, completa com empilháveis válidos (Vitalidade)
  while (chosen.length < slots) {
    if (!tryPick("toughness", false)) break;
  }
  return chosen;
}

interface ResolvedBlueprintEquipment {
  item: CatalogItem;
  priceCp: number;
  isMetalArmor: boolean;
  instance?: InventoryItemInstance;
}

function resolveBlueprintEquipmentItem(
  rawId: string | null | undefined,
  boundSlot: string,
  rulesVersion: string,
): ResolvedBlueprintEquipment | null {
  if (!rawId || rawId === "none") return null;
  const direct = getCatalogItem(rawId);
  if (direct) {
    const baseArmorId = direct.baseId ?? direct.id;
    const compArmor =
      direct.slot === "armor" ? findCompendiumEntry(baseArmorId, "armor") : null;
    const isMetalArmor =
      direct.slot === "armor" &&
      compArmor?.kind === "armor" &&
      compArmor.materialBase === "metal";
    return {
      item: direct,
      priceCp: Math.round(direct.price * 100),
      isMetalArmor,
    };
  }

  // Resolve composições SRD 3.5 (ex.: breastplate--mat-dragonhide, breastplate--mat-dragonhide--plus1)
  const composedProt = resolveComposedProtectionById(rawId);
  if (composedProt) {
    const baseEntry = findCompendiumEntry(composedProt.baseId);
    if (baseEntry && (baseEntry.kind === "armor" || baseEntry.kind === "shield")) {
      const parsedComp = parseLegacyComposedId(rawId) ?? {
        baseId: composedProt.baseId,
        masterwork: composedProt.masterwork,
        ...(composedProt.materialId ? { materialId: composedProt.materialId } : {}),
        enhancement: composedProt.enhancement,
        specialAbilityIds: [],
      };
      const isShield = baseEntry.kind === "shield";
      const armorKind: ResolvedInstanceSnapshot["armorKind"] = isShield
        ? "shield"
        : composedProt.effectiveCategory === "light" ||
            composedProt.effectiveCategory === "medium" ||
            composedProt.effectiveCategory === "heavy"
          ? composedProt.effectiveCategory
          : baseEntry.armorCategory;
      const snapshot: ResolvedInstanceSnapshot = {
        namePt: composedProt.namePt,
        slot: isShield ? "shield" : "armor",
        summaryPt: `+${composedProt.armorOrShieldBonus} de ${isShield ? "escudo" : "armadura"} na CA${composedProt.notesPt.length ? ` · ${composedProt.notesPt.join("; ")}` : ""}.`,
        magical: composedProt.magical,
        priceCp: composedProt.totalPriceCp,
        weightLb: composedProt.weightLb,
        support: baseEntry.support,
        bonuses: composedProt.bonuses,
        baseId: baseEntry.id,
        armorKind,
        armorStats: {
          armorBonus: composedProt.armorOrShieldBonus,
          maxDex: composedProt.maxDex,
          checkPenalty: composedProt.checkPenalty,
          spellFailure: composedProt.spellFailure,
        },
      };
      const instance = InventoryItemInstanceSchema.parse({
        instanceId: `comp:${boundSlot}:${rawId}`,
        itemId: rawId,
        quantity: 1,
        composition: parsedComp,
        resolved: snapshot,
        identified: true,
        origin: "gm",
        boundSlot,
        rulesVersion,
      });
      const isMetalArmor =
        !isShield &&
        baseEntry.materialBase === "metal" &&
        composedProt.materialId !== "dragonhide";
      return {
        item: {
          id: rawId,
          name: snapshot.namePt,
          slot: isShield ? "shield" : "armor",
          summary: snapshot.summaryPt,
          price: composedProt.totalPriceCp / 100,
          magical: composedProt.magical,
          armorKind: armorKind && armorKind !== "extra" ? armorKind : undefined,
          baseId: baseEntry.id,
          bonuses: typedBonusesToLegacyItemBonuses(composedProt.bonuses),
        },
        priceCp: composedProt.totalPriceCp,
        isMetalArmor,
        instance,
      };
    }
  }

  const composedWeap = resolveComposedWeaponById(rawId);
  if (composedWeap) {
    const baseEntry = findCompendiumEntry(composedWeap.baseId, "weapon");
    if (baseEntry && baseEntry.kind === "weapon" && baseEntry.proficiency !== "exotic") {
      const parsedComp = parseLegacyComposedId(rawId) ?? {
        baseId: composedWeap.baseId,
        masterwork: composedWeap.masterwork,
        ...(composedWeap.materialId ? { materialId: composedWeap.materialId } : {}),
        enhancement: composedWeap.enhancement,
        specialAbilityIds: [],
      };
      const damageMedium = baseEntry.damageBySize.medium?.split("/")[0] ?? "1d4";
      const damageSmall = baseEntry.damageBySize.small?.split("/")[0] ?? damageMedium;
      const snapshot: ResolvedInstanceSnapshot = {
        namePt: composedWeap.namePt,
        slot: "weapon",
        summaryPt: `${damageMedium}, ${baseEntry.attackKind === "ranged" ? "distância" : "corpo a corpo"}${composedWeap.notesPt.length ? ` · ${composedWeap.notesPt.join("; ")}` : ""}.`,
        magical: composedWeap.magical,
        priceCp: composedWeap.totalPriceCp,
        weightLb: composedWeap.weightLb,
        support: baseEntry.support,
        bonuses: composedWeap.bonuses,
        baseId: baseEntry.id,
        twoHanded: baseEntry.properties.twoHanded,
        proficiency: baseEntry.proficiency,
        weaponStats: {
          kind: baseEntry.attackKind,
          damageMedium,
          damageSmall,
          damageType: baseEntry.damageTypes[0] ?? "bludgeoning",
          critRange: baseEntry.critRange,
          critMultiplier: baseEntry.critMultiplier,
          rangeIncrement: baseEntry.rangeIncrementFeet,
          ...(baseEntry.properties.light ? { light: true } : {}),
          ...(baseEntry.properties.finesse ? { finesse: true } : {}),
          ...(baseEntry.properties.crossbow ? { crossbow: true } : {}),
        },
      };
      const instance = InventoryItemInstanceSchema.parse({
        instanceId: `comp:${boundSlot}:${rawId}`,
        itemId: rawId,
        quantity: 1,
        composition: parsedComp,
        resolved: snapshot,
        identified: true,
        origin: "gm",
        boundSlot,
        rulesVersion,
      });
      return {
        item: {
          id: rawId,
          name: snapshot.namePt,
          slot: "weapon",
          summary: snapshot.summaryPt,
          price: composedWeap.totalPriceCp / 100,
          magical: composedWeap.magical,
          twoHanded: baseEntry.properties.twoHanded,
          proficiency: baseEntry.proficiency,
          baseId: baseEntry.id,
          bonuses: typedBonusesToLegacyItemBonuses(composedWeap.bonuses),
        },
        priceCp: composedWeap.totalPriceCp,
        isMetalArmor: false,
        instance,
      };
    }
  }

  // Fallback seguro para itens mágicos automatizados precificados do Compêndio SRD (ex.: outros itens maravilhosos)
  const compEntry = findCompendiumEntry(rawId);
  if (
    compEntry &&
    compEntry.kind === "magic-item" &&
    compEntry.support === "automated" &&
    compEntry.price.kind === "priced"
  ) {
    const legacy = compendiumMagicItemToLegacyCatalogItem(compEntry);
    const snapshot: ResolvedInstanceSnapshot = {
      namePt: compEntry.namePt,
      slot: compEntry.slot,
      summaryPt: compEntry.summaryPt,
      magical: true,
      priceCp: compEntry.price.amountCp,
      weightLb: compEntry.weightLb,
      support: compEntry.support,
      bonuses: compEntry.bonuses,
      ...(compEntry.baseId ? { baseId: compEntry.baseId } : {}),
    };
    const instance = InventoryItemInstanceSchema.parse({
      instanceId: `comp:${boundSlot}:${compEntry.id}`,
      itemId: compEntry.id,
      quantity: 1,
      resolved: snapshot,
      identified: true,
      origin: "gm",
      boundSlot,
      rulesVersion,
    });
    return {
      item: { ...legacy, slot: toLegacySlot(compEntry.slot) },
      priceCp: compEntry.price.amountCp,
      isMetalArmor: false,
      instance,
    };
  }

  return null;
}

function isWeaponItemProficientForBuild(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
  item: CatalogItem,
): boolean {
  if (item.slot !== "weapon") return false;
  const prof = multiclassProficiencies(build);
  const baseId = item.baseId ?? item.id;
  if (item.proficiency === "simple") return true;
  if (item.proficiency === "martial") {
    return prof.weaponProficiency === "martial" || prof.extraWeaponProficiencies.has(baseId);
  }
  return prof.extraWeaponProficiencies.has(baseId);
}

function isArmorItemProficientForBuild(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
  item: CatalogItem,
): boolean {
  if (item.slot !== "armor") return false;
  const prof = multiclassProficiencies(build);
  if (prof.armorProficiency === "none") return false;
  if (prof.armorProficiency === "light") return item.armorKind === "light";
  if (prof.armorProficiency === "medium") return item.armorKind !== "heavy";
  return true;
}

function isWeaponProficientForBuild(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
  itemId: string,
): boolean {
  const item = getCatalogItem(itemId);
  if (!item) return false;
  return isWeaponItemProficientForBuild(build, item);
}

function isArmorProficientForBuild(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
  itemId: string | null | undefined,
): boolean {
  if (!itemId || itemId === "none") return true;
  const item = getCatalogItem(itemId);
  if (!item) return false;
  return isArmorItemProficientForBuild(build, item);
}

function isShieldProficientForBuild(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
  itemId: string | null | undefined,
): boolean {
  if (!itemId || itemId === "none") return true;
  const item = getCatalogItem(itemId);
  if (!item || item.slot !== "shield") return false;
  const prof = multiclassProficiencies(build);
  return prof.shield;
}

function autoAssignEquipment(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
  blueprint: CharacterBlueprint,
  primaryAbility: Ability,
): {
  weaponId: string;
  secondaryWeaponId: string | null;
  armorId: string | null;
  shieldId: string | null;
  gear: Partial<Record<GearKey, string>>;
  bag: string[];
  goldCp: number;
} {
  const totalLevel = totalCharacterLevel(build);
  const budget = budgetCp(build.classId, totalLevel);
  const prof = multiclassProficiencies(build);
  const prefs = blueprint.preferences;
  const allowMagic = prefs?.magicGear !== false && totalLevel >= 4;
  const wantsRanged = Boolean(prefs?.ranged) || blueprint.role === "archer";
  const wantsTwoHanded = Boolean(prefs?.twoHanded) && !prefs?.shield;
  const wantsShield =
    (prefs?.shield === true ||
      (prefs?.shield !== false &&
        !wantsTwoHanded &&
        !wantsRanged &&
        prof.shield &&
        (blueprint.role === "tank-leader" ||
          build.classId === "fighter" ||
          build.classId === "paladin" ||
          build.classId === "cleric"))) &&
    prof.shield;

  // Escolhe base de arma
  let baseWeaponId =
    blueprint.weaponId ??
    prefs?.preferredWeaponId ??
    (() => {
      if (wantsRanged) {
        return prof.weaponProficiency === "martial" || prof.extraWeaponProficiencies.has("longbow")
          ? "longbow"
          : "light-crossbow";
      }
      if (wantsTwoHanded && prof.weaponProficiency === "martial") {
        return "greatsword";
      }
      if (prof.weaponProficiency === "martial") {
        return wantsShield ? "longsword" : "longsword";
      }
      if (prof.extraWeaponProficiencies.has("rapier")) return "rapier";
      if (build.classId === "cleric") return "mace";
      if (build.classId === "rogue") return "dagger";
      return "quarterstaff";
    })();

  if (!isWeaponProficientForBuild(build, baseWeaponId)) {
    baseWeaponId = prof.weaponProficiency === "martial" ? "longsword" : "quarterstaff";
  }

  const baseWeaponCatalog = getCatalogItem(baseWeaponId);
  const rawBaseWeapon = baseWeaponCatalog?.baseId ?? baseWeaponId;
  const weaponIsTwoHanded = Boolean(baseWeaponCatalog?.twoHanded);

  // Escolhe base de armadura
  const monkOrArcane =
    classLevelOf(build, "monk") > 0 ||
    classLevelOf(build, "wizard") > 0 ||
    classLevelOf(build, "sorcerer") > 0;
  const isDruid = classLevelOf(build, "druid") > 0;
  let baseArmorId: string | null =
    blueprint.armorId !== undefined
      ? blueprint.armorId
      : prefs?.preferredArmorId !== undefined
        ? prefs.preferredArmorId
        : (() => {
            if (monkOrArcane || prof.armorProficiency === "none") return null;
            if (isDruid) {
              return budget >= 70_000 * 2 ? "breastplate--mat-dragonhide" : "leather";
            }
            if (prof.armorProficiency === "heavy") {
              return budget >= priceCp("full-plate") * 2 ? "full-plate" : "chain-shirt";
            }
            if (prof.armorProficiency === "medium") {
              return budget >= priceCp("breastplate") * 2 ? "breastplate" : "chain-shirt";
            }
            return budget >= priceCp("chain-shirt") * 2 ? "chain-shirt" : "leather";
          })();

  if (
    baseArmorId &&
    baseArmorId !== "breastplate--mat-dragonhide" &&
    !isArmorProficientForBuild(build, baseArmorId)
  ) {
    baseArmorId = null;
  }

  // Escolhe base de escudo
  let baseShieldId: string | null =
    blueprint.shieldId !== undefined
      ? blueprint.shieldId
      : prefs?.preferredShieldId !== undefined
        ? prefs.preferredShieldId
        : wantsShield && !weaponIsTwoHanded
          ? isDruid
            ? "light-wooden"
            : "heavy-steel"
          : null;

  if (weaponIsTwoHanded || !isShieldProficientForBuild(build, baseShieldId)) {
    baseShieldId = null;
  }

  // Garante custo mínimo dentro do orçamento em nível 1
  const safeItemCost = (id: string | null | undefined): number => {
    if (!id || id === "none") return 0;
    if (getCatalogItem(id)) return priceCp(id);
    const composed = resolveComposedProtectionById(id) ?? resolveComposedWeaponById(id);
    return composed ? composed.totalPriceCp : 0;
  };
  const currentCoreCost = (w: string, a: string | null, s: string | null) =>
    safeItemCost(w) + safeItemCost(a) + safeItemCost(s);

  if (currentCoreCost(baseWeaponId, baseArmorId, baseShieldId) > budget) {
    if (baseArmorId && priceCp(baseWeaponId) + priceCp("leather") <= budget) {
      baseArmorId = "leather";
    } else if (baseArmorId && currentCoreCost(baseWeaponId, baseArmorId, baseShieldId) > budget) {
      baseArmorId = null;
    }
    if (baseShieldId && currentCoreCost(baseWeaponId, baseArmorId, baseShieldId) > budget) {
      baseShieldId = isShieldProficientForBuild(build, "light-wooden") &&
        currentCoreCost(baseWeaponId, baseArmorId, "light-wooden") <= budget
        ? "light-wooden"
        : null;
    }
    if (priceCp(baseWeaponId) > budget) {
      baseWeaponId = "quarterstaff";
    }
  }

  let weaponId = baseWeaponId;
  let armorId = baseArmorId;
  let shieldId = baseShieldId;

  // Upgrades mágicos proporcionais ao nível (respeitando teto de riqueza SRD 3.5)
  if (allowMagic) {
    const desiredPlus =
      totalLevel >= 18 ? 4 : totalLevel >= 14 ? 3 : totalLevel >= 10 ? 2 : 1;

    if (!blueprint.weaponId && !prefs?.preferredWeaponId) {
      for (let plus = desiredPlus; plus >= 1; plus -= 1) {
        const cand = `plus${plus}-${rawBaseWeapon}`;
        if (getCatalogItem(cand) && currentCoreCost(cand, armorId, shieldId) <= budget * 0.45) {
          weaponId = cand;
          break;
        }
      }
    }
    if (armorId && blueprint.armorId === undefined && prefs?.preferredArmorId === undefined) {
      const rawArmor = getCatalogItem(armorId)?.baseId ?? armorId;
      for (let plus = Math.min(desiredPlus, 3); plus >= 1; plus -= 1) {
        const cand = armorId.includes("--mat-")
          ? `${armorId}--plus${plus}`
          : `plus${plus}-${rawArmor}`;
        const canResolve = armorId.includes("--mat-")
          ? Boolean(resolveComposedProtectionById(cand))
          : Boolean(getCatalogItem(cand));
        if (canResolve && currentCoreCost(weaponId, cand, shieldId) <= budget * 0.65) {
          armorId = cand;
          break;
        }
      }
    }
    if (shieldId && blueprint.shieldId === undefined && prefs?.preferredShieldId === undefined) {
      const rawShield = getCatalogItem(shieldId)?.baseId ?? shieldId;
      for (let plus = Math.min(desiredPlus, 3); plus >= 1; plus -= 1) {
        const cand = `plus${plus}-${rawShield}`;
        if (getCatalogItem(cand) && currentCoreCost(weaponId, armorId, cand) <= budget * 0.72) {
          shieldId = cand;
          break;
        }
      }
    }
  }

  let remaining = budget - currentCoreCost(weaponId, armorId, shieldId);

  // Arma secundária útil
  let secondaryWeaponId: string | null = blueprint.secondaryWeaponId ?? null;
  if (blueprint.secondaryWeaponId === undefined) {
    const fallbackSec = wantsRanged ? "dagger" : "light-crossbow";
    if (
      fallbackSec !== rawBaseWeapon &&
      isWeaponProficientForBuild(build, fallbackSec) &&
      priceCp(fallbackSec) <= remaining * 0.2
    ) {
      secondaryWeaponId = fallbackSec;
      remaining -= priceCp(fallbackSec);
    }
  } else if (secondaryWeaponId) {
    remaining -= priceCp(secondaryWeaponId);
  }

  // Gear mágico (itens maravilhosos/anéis/mantos) dentro do orçamento
  const gear: Partial<Record<GearKey, string>> = { ...(blueprint.gear ?? {}) };
  for (const id of Object.values(gear)) {
    if (id && getCatalogItem(id)) {
      remaining -= priceCp(id);
    }
  }

  if (allowMagic && !blueprint.gear) {
    const abilityItemByPrimary: Partial<Record<Ability, { slot: GearKey; id: string }>> = {
      str: { slot: "hands", id: "gauntlets-ogre-power" },
      dex: { slot: "hands", id: "gloves-dexterity-2" },
      int: { slot: "head", id: "headband-intellect-2" },
      wis: { slot: "neck", id: "periapt-wisdom-2" },
      con: { slot: "neck", id: "amulet-health-2" },
    };

    const candidates: Array<{ slot: GearKey; id: string }> = [
      { slot: "shoulders", id: "cloak-resistance-1" },
      { slot: "ring1", id: "ring-protection-1" },
    ];
    const primaryItem = abilityItemByPrimary[primaryAbility];
    if (primaryItem) candidates.push(primaryItem);
    if (!gear.neck && (!primaryItem || primaryItem.slot !== "neck")) {
      candidates.push({ slot: "neck", id: "amulet-natural-armor-1" });
    }
    if (monkOrArcane) {
      candidates.push({ slot: "arms", id: "bracers-armor-1" });
    }
    candidates.push({ slot: "feet", id: "boots-striding" });

    for (const cand of candidates) {
      if (gear[cand.slot]) continue;
      if (!getCatalogItem(cand.id)) continue;
      const cost = priceCp(cand.id);
      if (cost <= remaining * 0.55 && remaining - cost >= 0) {
        gear[cand.slot] = cand.id;
        remaining -= cost;
      }
    }
  }

  // Consumíveis táticos na mochila
  const bag: string[] = [...(blueprint.bag ?? [])];
  for (const id of bag) {
    if (getCatalogItem(id)) remaining -= priceCp(id);
  }
  if (!blueprint.bag) {
    const potionId =
      totalLevel >= 10
        ? "potion-cure-serious"
        : totalLevel >= 5
          ? "potion-cure-moderate"
          : "potion-cure-light";
    const potionCost = priceCp(potionId);
    const maxPotions = totalLevel >= 6 ? 2 : totalLevel >= 2 ? 1 : 0;
    for (let i = 0; i < maxPotions && remaining >= potionCost; i += 1) {
      bag.push(potionId);
      remaining -= potionCost;
    }
  }

  return {
    weaponId,
    secondaryWeaponId,
    armorId,
    shieldId,
    gear,
    bag,
    goldCp: Math.max(0, remaining),
  };
}

function autoPopulateGrimoire(
  build: CharacterBuild,
  requestedSpellIds: readonly string[] = [],
  unsupportedOut: SupportBreakdownItem[],
): CharacterGrimoire | undefined {
  const progressions = effectiveCasterProgressions(build);
  const primary =
    progressions.find((p) => p.listId === build.classId) ?? progressions[0];
  if (!primary || primary.maxUnlockedCircle < 0) return undefined;

  const slots = dailyGrimoireSlots(build, primary.listId);
  if (slots.every((s) => s <= 0)) return undefined;

  const allSpells = getSpellShard();
  const autoDomains = effectiveDomains(build);
  const allowDivineDomains = classLevelOf(build, "contemplative") >= 1;
  const eligibleByCircle = new Map<number, SpellEntry[]>();
  for (const spell of allSpells) {
    const circle = resolveCompendiumSpellCircle(
      spell,
      primary,
      autoDomains,
      allowDivineDomains,
    );
    if (circle === null || circle < 0 || circle >= slots.length) continue;
    if ((slots[circle] ?? 0) <= 0) continue;
    const arr = eligibleByCircle.get(circle) ?? [];
    arr.push(spell);
    eligibleByCircle.set(circle, arr);
  }
  // Ordena priorizando magias executáveis no motor primeiro
  for (const arr of eligibleByCircle.values()) {
    arr.sort((a, b) => {
      const ea = isSpellRuntimeExecutable(a.id) ? 0 : 1;
      const eb = isSpellRuntimeExecutable(b.id) ? 0 : 1;
      if (ea !== eb) return ea - eb;
      return a.id.localeCompare(b.id);
    });
  }

  const spellSnapshots: Record<string, GrimoireSpellSnapshot> = {};
  const spellbook: string[] = [];
  const knownSpells: string[] = [];
  const preparedSpells: Record<string, string[]> = {};

  // Mapeia pedidos explícitos do usuário/IA
  const requestedByCircle = new Map<number, SpellEntry[]>();
  for (const reqId of requestedSpellIds) {
    const entry = findCompendiumEntry(reqId, "spell");
    if (!entry || entry.kind !== "spell") {
      unsupportedOut.push({
        kind: "spell",
        id: reqId,
        name: reqId,
        note: "Magia não encontrada no compêndio SRD 3.5.",
      });
      continue;
    }
    const circle = resolveCompendiumSpellCircle(
      entry,
      primary,
      autoDomains,
      allowDivineDomains,
    );
    if (circle === null) {
      unsupportedOut.push({
        kind: "spell",
        id: entry.id,
        name: entry.namePt,
        note: `Magia não pertence à lista de ${primary.labelPt}.`,
      });
      continue;
    }
    if (circle >= slots.length || (slots[circle] ?? 0) <= 0) {
      unsupportedOut.push({
        kind: "spell",
        id: entry.id,
        name: entry.namePt,
        note: `Magia de ${circle}º círculo ainda indisponível para este nível/atributo.`,
      });
      continue;
    }
    const list = requestedByCircle.get(circle) ?? [];
    list.push(entry);
    requestedByCircle.set(circle, list);
  }

  if (primary.casting === "spontaneous") {
    const knownTable = primary.spellsKnown ?? [];
    for (let circle = 0; circle < slots.length; circle += 1) {
      const cap = knownTable[circle] ?? 0;
      if (cap <= 0) continue;
      const preferred = [
        ...(requestedByCircle.get(circle) ?? []),
        ...(eligibleByCircle.get(circle) ?? []),
      ];
      let added = 0;
      for (const sp of preferred) {
        if (added >= cap) break;
        if (knownSpells.includes(sp.id)) continue;
        knownSpells.push(sp.id);
        spellSnapshots[sp.id] = snapshotSpellEntry(sp, circle);
        added += 1;
      }
    }
    return {
      knownSpells,
      spellSnapshots,
      revision: 1,
    };
  }

  // Conjurador preparado (Mago, Clérigo, Druida, Paladino, Ranger, Algoz)
  const isWizard = primary.listId === "wizard";
  for (let circle = 0; circle < slots.length; circle += 1) {
    const cap = slots[circle] ?? 0;
    if (cap <= 0) continue;
    const preferred = [
      ...(requestedByCircle.get(circle) ?? []),
      ...(eligibleByCircle.get(circle) ?? []),
    ];
    if (preferred.length === 0) continue;
    const bucket: string[] = [];
    const distinctPool: SpellEntry[] = [];
    const seen = new Set<string>();
    for (const sp of preferred) {
      if (seen.has(sp.id)) continue;
      seen.add(sp.id);
      distinctPool.push(sp);
    }
    for (let i = 0; i < cap; i += 1) {
      const chosen = distinctPool[i % distinctPool.length]!;
      bucket.push(chosen.id);
      spellSnapshots[chosen.id] = snapshotSpellEntry(chosen, circle);
      if (isWizard && circle > 0 && !spellbook.includes(chosen.id)) {
        spellbook.push(chosen.id);
      }
    }
    preparedSpells[String(circle)] = bucket;
  }

  return {
    ...(isWizard ? { spellbook } : {}),
    preparedSpells,
    spellSnapshots,
    revision: 1,
  };
}

export interface CompileCharacterBlueprintOptions {
  seed?: number;
  /** Somente true em fluxos autorizados pelo Mestre (ex.: preview GM / elenco da campanha). */
  allowLegacyImport?: boolean;
  /** Somente true quando o Mestre autoriza aprovações narrativas/rituais de prestígio (ex.: starmetal-infusion, contemplative-divine-contact). */
  allowGmRitualApproval?: boolean;
  /** Identidade auditada do Mestre e campanha autorizando a importação legada. */
  legacyImportActor?: LegacyImportActorContext;
}

/**
 * Compila (modo auto ou custom) e valida integralmente uma ficha D&D 3.5 pelo motor real do DVinte.
 * Não persiste nada no banco; executa smoke test real com `summarizeBuild` + `combatantFromBuild`.
 */
export function compileAndValidateCharacterBlueprint(
  blueprint: CharacterBlueprint,
  options?: CompileCharacterBlueprintOptions,
): CompiledCharacterResult {
  const manifest = getCompendiumManifest();
  const seed = options?.seed ?? deterministicSeedFromBlueprint(blueprint);
  const rng = createRng(seed);
  const errors: BuildValidationIssue[] = [];
  const warnings: string[] = [];
  const supportBreakdown: CharacterSupportBreakdown = {
    executable: [],
    sheetOnly: [],
    unsupported: [],
  };

  // 1. Raça e pilha de classes
  const raceDef = RACES.find((r) => r.id === blueprint.raceId);
  if (!raceDef) {
    errors.push({
      field: "raceId",
      code: "UNKNOWN_RACE",
      message: `Raça desconhecida: "${blueprint.raceId}".`,
      suggestion: `Use get_character_catalog(category="races"). Válidas: ${RACES.map((r) => r.id).join(", ")}.`,
    });
  }

  const baseClassDef = CLASSES.find((c) => c.id === blueprint.classId);
  if (!baseClassDef) {
    errors.push({
      field: "classId",
      code: "UNKNOWN_CLASS",
      message: `Classe base desconhecida: "${blueprint.classId}".`,
      suggestion: `Use get_character_catalog(category="classes"). Válidas: ${CLASSES.map((c) => c.id).join(", ")}.`,
    });
  }

  const classStack: ClassLevelEntry[] = blueprint.classes
    ? blueprint.classes.map((e) => ({
        classId: e.classId,
        level: e.level,
        ...(e.advancesClassId ? { advancesClassId: e.advancesClassId } : {}),
      }))
    : [{ classId: blueprint.classId, level: blueprint.level }];

  if (blueprint.classes) {
    const sum = classStack.reduce((acc, e) => acc + e.level, 0);
    if (sum !== blueprint.level) {
      errors.push({
        field: "classes",
        code: "CLASS_LEVEL_MISMATCH",
        message: `A soma dos níveis em classes (${sum}) difere de level (${blueprint.level}).`,
        suggestion: "Ajuste level ou a distribuição de níveis em classes para que somem exatamente o mesmo valor.",
      });
    }
    if (classStack[0]?.classId !== blueprint.classId) {
      errors.push({
        field: "classes",
        code: "PRIMARY_CLASS_MISMATCH",
        message: `A primeira entrada de classes ("${classStack[0]?.classId}") deve coincidir com classId ("${blueprint.classId}").`,
        suggestion: "Coloque a classe base inicial como primeira entrada de classes e em classId.",
      });
    }
    const seenClasses = new Set<string>();
    for (const entry of classStack) {
      if (seenClasses.has(entry.classId)) {
        errors.push({
          field: "classes",
          code: "DUPLICATE_CLASS",
          message: `Classe repetida em classes: "${entry.classId}".`,
          suggestion: "Agrupe todos os níveis da mesma classe em uma única entrada.",
        });
      }
      seenClasses.add(entry.classId);
      const isBase = CLASSES.some((c) => c.id === entry.classId);
      const prestige = getPrestigeClass(entry.classId);
      if (!isBase && !prestige) {
        errors.push({
          field: "classes",
          code: "UNKNOWN_CLASS",
          message: `Classe desconhecida na pilha: "${entry.classId}".`,
          suggestion: "Consulte get_character_catalog(category='classes' ou 'prestige_classes').",
        });
      } else if (prestige) {
        if (entry.level > prestige.maxLevels) {
          errors.push({
            field: "classes",
            code: "PRESTIGE_MAX_LEVEL_EXCEEDED",
            message: `${prestige.name} permite no máximo ${prestige.maxLevels} níveis (informado: ${entry.level}).`,
            suggestion: `Reduza os níveis de ${prestige.id} para no máximo ${prestige.maxLevels}.`,
          });
        }
        if (entry.advancesClassId && !CLASSES.some((c) => c.id === entry.advancesClassId)) {
          errors.push({
            field: "classes",
            code: "INVALID_ADVANCES_CLASS",
            message: `advancesClassId inválido em ${prestige.name}: "${entry.advancesClassId}".`,
            suggestion: "Informe o ID de uma classe base conjuradora presente na ficha.",
          });
        }
      }
    }
  }

  if (errors.length > 0 || !raceDef || !baseClassDef) {
    return {
      status: "invalid",
      valid: false,
      seed,
      previewHash: null,
      rulesVersion: manifest.rulesVersion,
      build: null,
      summary: null,
      combatantSmoke: null,
      budget: null,
      errors,
      warnings,
      supportBreakdown,
    };
  }

  // Coleta requisitos de classes de prestígio para o modo auto
  const prestigeEntries = classStack.filter((e) => isPrestigeClassId(e.classId));
  const autoRequiredSkills: Array<{ skillId: string; ranks: number }> = [];
  const autoRequiredFeats: string[] = [];
  const autoRequiredSkillFocusIds: string[] = [];
  const autoRequiredDomains: string[] = [];
  let autoAnyKnowledgeReq: { count: number; ranks: number } | undefined;

  for (const pEntry of prestigeEntries) {
    const pDef = getPrestigeClass(pEntry.classId);
    if (!pDef) continue;
    if (pDef.requirements.skills) autoRequiredSkills.push(...pDef.requirements.skills);
    if (pDef.requirements.feats) autoRequiredFeats.push(...pDef.requirements.feats);
    if (pDef.requirements.requiredSkillFocusIds) {
      autoRequiredSkillFocusIds.push(...pDef.requirements.requiredSkillFocusIds);
    }
    if (pDef.requirements.requiredDomains) {
      autoRequiredDomains.push(...pDef.requirements.requiredDomains);
    }
    if (pDef.requirements.anyKnowledgeSkills) {
      autoAnyKnowledgeReq = pDef.requirements.anyKnowledgeSkills;
    }
  }

  // 2. Tendência
  const allowedAlignments = allowedAlignmentsForClassStack(classStack);
  if (allowedAlignments.length === 0) {
    errors.push({
      field: "classes",
      code: "INCOMPATIBLE_CLASS_ALIGNMENTS",
      message: "As classes escolhidas possuem restrições de tendência mutuamente incompatíveis.",
      suggestion: "Revise a combinação de classes base e de prestígio.",
    });
  }
  const alignment: Alignment =
    blueprint.alignment ?? (allowedAlignments[0] ?? "N");
  if (allowedAlignments.length > 0 && !allowedAlignments.includes(alignment)) {
    errors.push({
      field: "alignment",
      code: "INVALID_ALIGNMENT",
      message: `Tendência "${alignment}" incompatível com a combinação de classes escolhida.`,
      suggestion: `Use uma das tendências permitidas: ${allowedAlignments.join(", ")}.`,
    });
  }

  // 3. Método de atributos (compra de pontos, rolagem 4d6 ou importação legada GM) e aumentos por nível
  const abilityMethod: AbilityGenerationMethod =
    blueprint.abilityMethod ??
    (blueprint.legacyImport
      ? "gm-legacy-import"
      : blueprint.rolledAbilityPool
        ? "rolled-4d6"
        : "point-buy");
  const isLegacyImport =
    abilityMethod === "gm-legacy-import" || blueprint.legacyImport !== undefined;
  const legacyAuthorized = Boolean(
    isLegacyImport && options?.allowLegacyImport && options.legacyImportActor,
  );
  if (isLegacyImport && !legacyAuthorized) {
    errors.push({
      field: "legacyImport",
      code: "LEGACY_IMPORT_NOT_AUTHORIZED",
      message:
        "Importação legada é autorizada somente para o Mestre no contexto de campanha/elenco.",
      suggestion:
        "Use o modo padrão point-buy/rolled-4d6 ou execute via ferramenta autorizada do Mestre com identidade auditada.",
    });
  } else if (isLegacyImport && !blueprint.legacyImport) {
    errors.push({
      field: "legacyImport",
      code: "MISSING_LEGACY_IMPORT_AUDIT",
      message: 'abilityMethod="gm-legacy-import" exige o objeto legacyImport com origem e justificativa auditável.',
    });
  }

  const pointBuyBudget: PointBuyBudget = blueprint.pointBuyBudget;
  if (abilityMethod === "point-buy" && !isValidPointBuyBudget(pointBuyBudget)) {
    errors.push({
      field: "pointBuyBudget",
      code: "INVALID_POINT_BUY",
      message: `Orçamento de pontos inválido: ${String(pointBuyBudget)}.`,
      suggestion: "Use 15, 22, 25, 28 ou 32.",
    });
  }

  const priority =
    (blueprint.role && ROLE_PRIORITY_OVERRIDE[blueprint.role]) ||
    BASE_CLASS_PRIORITY[blueprint.classId] ||
    BASE_CLASS_PRIORITY.fighter!;

  let baseScores: AbilityScores;
  if (blueprint.baseScores) {
    baseScores = { ...blueprint.baseScores };
  } else if (blueprint.mode === "custom" || isLegacyImport) {
    errors.push({
      field: "baseScores",
      code: "MISSING_BASE_SCORES",
      message: 'Modo "custom" ou "gm-legacy-import" exige baseScores explícitos.',
      suggestion: `Informe baseScores válidos (ou use mode="auto" com point-buy).`,
    });
    baseScores = autoBuildScores(blueprint.classId, pointBuyBudget, blueprint.role);
  } else {
    baseScores = autoBuildScores(blueprint.classId, pointBuyBudget, blueprint.role);
  }

  if (abilityMethod === "rolled-4d6") {
    const rollErr = validateRolledAbilities(baseScores, blueprint.rolledAbilityPool);
    if (rollErr) {
      errors.push({
        field: "rolledAbilityPool",
        code: "INVALID_ROLLED_ABILITIES",
        message: rollErr,
        suggestion: "Informe as 6 rolagens 4d6 correspondentes aos valores de baseScores.",
      });
    }
  } else if (abilityMethod === "point-buy") {
    try {
      const spentPoints = pointBuyTotal(baseScores);
      if (spentPoints !== pointBuyBudget) {
        errors.push({
          field: "baseScores",
          code: "POINT_BUY_MISMATCH",
          message: `A compra de pontos soma ${spentPoints}, mas pointBuyBudget exige exatamente ${pointBuyBudget}.`,
          suggestion: `Ajuste baseScores para somar ${pointBuyBudget} pontos (ou ajuste pointBuyBudget para ${spentPoints} se for 15/22/25/28/32).`,
        });
      }
    } catch (err) {
      errors.push({
        field: "baseScores",
        code: "INVALID_ABILITY_SCORES",
        message: err instanceof Error ? err.message : "Atributos base inválidos.",
        suggestion: "Todos os atributos base devem ficar entre 8 e 18 na compra de pontos.",
      });
    }
  } else if (isLegacyImport && blueprint.legacyImport) {
    if (blueprint.legacyImport.abilityPolicy === "rolled-4d6") {
      const rollErr = validateRolledAbilities(baseScores, blueprint.rolledAbilityPool);
      if (rollErr) {
        errors.push({
          field: "rolledAbilityPool",
          code: "INVALID_ROLLED_ABILITIES",
          message: rollErr,
          suggestion: 'Informe rolledAbilityPool compatível ou use abilityPolicy="legacy-declared".',
        });
      }
    }
  }

  const sanitizedProfile = sanitizePhysicalProfile(blueprint.profile);
  const profileErr = validatePhysicalProfile(sanitizedProfile);
  if (profileErr) {
    errors.push({
      field: "profile",
      code: "INVALID_PHYSICAL_PROFILE",
      message: profileErr,
    });
  }

  if (blueprint.deityId !== undefined) {
    if (!isValidDeityId(blueprint.deityId)) {
      errors.push({
        field: "deityId",
        code: "UNKNOWN_DEITY",
        message: `Divindade desconhecida: "${blueprint.deityId}".`,
      });
    } else if (
      blueprint.deityId === DEITY_CAUSE_ID &&
      classLevelOf({ classId: blueprint.classId, level: blueprint.level, classes: classStack }, "cleric") <= 0
    ) {
      errors.push({
        field: "deityId",
        code: "INVALID_DEITY_CAUSE",
        message: "Devoção a uma Causa ou Ideal é exclusiva de Clérigos.",
      });
    }
  }

  const maxLevelIncreases = abilityIncreasesAt(blueprint.level);
  let levelScores: Partial<AbilityScores> | undefined;
  if (blueprint.levelScores) {
    levelScores = { ...blueprint.levelScores };
    const totalInc = Object.values(levelScores).reduce((sum, v) => sum + (v ?? 0), 0);
    if (totalInc > maxLevelIncreases) {
      errors.push({
        field: "levelScores",
        code: "LEVEL_SCORES_EXCEEDED",
        message: `levelScores soma ${totalInc}, excedendo o limite de ${maxLevelIncreases} aumento(s) para nível ${blueprint.level}.`,
        suggestion: `Reduza levelScores para no máximo ${maxLevelIncreases} pontos (níveis 4, 8, 12, 16 e 20).`,
      });
    } else if (totalInc < maxLevelIncreases) {
      warnings.push(
        `Personagem nível ${blueprint.level} ainda tem ${maxLevelIncreases - totalInc} ponto(s) de aumento de atributo não distribuído(s).`,
      );
    }
  } else if (blueprint.mode === "auto" && maxLevelIncreases > 0) {
    levelScores = { [priority[0]!]: maxLevelIncreases };
  }

  // 4. Domínios de Clérigo
  const classesField = classStack.length > 1 || isPrestigeClassId(classStack[0]!.classId)
    ? classStack
    : undefined;
  const classCoreForDomains = {
    classId: blueprint.classId,
    level: blueprint.level,
    ...(classesField ? { classes: classesField } : {}),
  };
  const maxDomains = maxSelectableDomains(classCoreForDomains);
  const hasRadiantBonus = classLevelOf(classCoreForDomains, "radiant-servant-of-pelor") >= 5;
  const ritualApprovalAuthorized = Boolean(
    options?.allowGmRitualApproval ||
      options?.allowLegacyImport ||
      options?.legacyImportActor,
  );
  const hasGmSpellDomain =
    ritualApprovalAuthorized &&
    Boolean(blueprint.gmApprovedRituals?.includes(SPELL_DOMAIN_GM_APPROVAL_ID));
  let domains: string[] | undefined;
  if (blueprint.domains !== undefined) {
    if (maxDomains === 0 && blueprint.domains.length > 0) {
      errors.push({
        field: "domains",
        code: "DOMAINS_REQUIRE_CLERIC",
        message: "Domínios só podem ser escolhidos por personagens com níveis de Clérigo ou Contemplativo.",
        suggestion: "Remova domains ou inclua níveis de cleric ou contemplative na ficha.",
      });
    } else {
      const uniqueDomains = Array.from(new Set(blueprint.domains));
      if (uniqueDomains.length !== blueprint.domains.length) {
        errors.push({
          field: "domains",
          code: "DUPLICATE_DOMAIN",
          message: "Não repita o mesmo domínio divino.",
          suggestion: `Escolha até ${maxDomains} domínios distintos.`,
        });
      }
      if (uniqueDomains.length > maxDomains) {
        errors.push({
          field: "domains",
          code: "TOO_MANY_DOMAINS",
          message: `Você pode escolher no máximo ${maxDomains} domínios divinos nesta classe.`,
          suggestion: `Reduza domains para no máximo ${maxDomains} itens.`,
        });
      }
      for (const dom of uniqueDomains) {
        if (!isSelectableClericDomain(dom, hasRadiantBonus, hasGmSpellDomain)) {
          const isGmSpell = (SPELL_COMPENDIUM_GM_DOMAINS as readonly string[]).includes(dom);
          errors.push({
            field: "domains",
            code: isGmSpell ? "GM_DOMAIN_APPROVAL_REQUIRED" : "UNKNOWN_DOMAIN",
            message: isGmSpell
              ? "Domínio do Feitiço (Spell) requer aprovação auditada do Mestre (spell-domain-gm-approval em gmApprovedRituals)."
              : `Domínio inválido ou não selecionável para esta classe: "${dom}".`,
            suggestion: isGmSpell
              ? "Inclua 'spell-domain-gm-approval' em gmApprovedRituals com autorização do Mestre."
              : "Consulte get_character_catalog(category='domains').",
          });
          continue;
        }
        const domAlignErr = domainAlignmentError(dom, alignment);
        if (domAlignErr) {
          errors.push({
            field: "domains",
            code: "DOMAIN_ALIGNMENT_CONFLICT",
            message: domAlignErr,
          });
          continue;
        }
        const domDeityErr = clericDomainDeityError(
          dom,
          blueprint.deityId,
          hasRadiantBonus,
          hasGmSpellDomain,
        );
        if (domDeityErr) {
          errors.push({
            field: "domains",
            code: "DOMAIN_DEITY_CONFLICT",
            message: domDeityErr,
          });
        }
      }
      if (uniqueDomains.length > 0) domains = uniqueDomains;
    }
  } else if (blueprint.mode === "auto" && maxDomains > 0) {
    const allowedPool = selectableDomainsForCleric(
      blueprint.deityId,
      alignment,
      hasRadiantBonus,
      hasGmSpellDomain,
    );
    const preferredOrder = [
      ...autoRequiredDomains,
      ...(hasRadiantBonus ? ["domain:glory", "domain:purification"] : []),
      "domain:war",
      "domain:protection",
      ...allowedPool,
    ];
    const autoDoms = Array.from(new Set(preferredOrder))
      .filter(
        (dom) =>
          isSelectableClericDomain(dom, hasRadiantBonus, hasGmSpellDomain) &&
          allowedPool.includes(dom),
      )
      .slice(0, maxDomains);
    domains = autoDoms;
  }

  const partialCore = {
    raceId: blueprint.raceId,
    classId: blueprint.classId,
    level: blueprint.level,
    ...(classesField ? { classes: classesField } : {}),
    ...(domains ? { domains } : {}),
  };
  const resolvedDomains = effectiveDomains(partialCore);

  const scoresBeforeGear = applyLevelScores(
    applyRacialScores(baseScores, raceDef.abilityMods),
    levelScores,
  );

  // 5. Perícias
  let skillRanks: Record<string, number>;
  const skillBudgetTotal = multiclassSkillBudget(
    partialCore,
    scoresBeforeGear.int,
    raceDef.extraSkillPoints,
  );
  const classSkillSet = multiclassClassSkills(partialCore);
  const maxClassRank = blueprint.level + 3;
  const maxCrossRank = Math.floor((blueprint.level + 3) / 2);

  if (blueprint.skillRanks) {
    skillRanks = {};
    let totalSpentRanks = 0;
    for (const [skillId, rank] of Object.entries(blueprint.skillRanks)) {
      if (!VALID_SKILLS.has(skillId)) {
        errors.push({
          field: `skillRanks.${skillId}`,
          code: "UNKNOWN_SKILL",
          message: `Perícia desconhecida: "${skillId}".`,
          suggestion: "Consulte get_character_catalog(category='skills') para IDs válidos (ex.: knowledge-arcana).",
        });
        continue;
      }
      if (rank === 0) continue;
      const cap = classSkillSet.has(skillId) ? maxClassRank : maxCrossRank;
      if (rank > cap) {
        errors.push({
          field: `skillRanks.${skillId}`,
          code: "SKILL_RANK_EXCEEDS_CAP",
          message: `Perícia "${skillId}" tem ${rank} graduações, acima do máximo ${cap} (${classSkillSet.has(skillId) ? "de classe" : "cruzada"}).`,
          suggestion: `Reduza "${skillId}" para no máximo ${cap}.`,
        });
      }
      skillRanks[skillId] = rank;
      totalSpentRanks += rank;
    }
    if (totalSpentRanks > skillBudgetTotal) {
      errors.push({
        field: "skillRanks",
        code: "SKILL_BUDGET_EXCEEDED",
        message: `Total de graduações (${totalSpentRanks}) excede o orçamento da ficha (${skillBudgetTotal}).`,
        suggestion: `Reduza ${totalSpentRanks - skillBudgetTotal} graduação(ões) em skillRanks.`,
      });
    } else if (totalSpentRanks < skillBudgetTotal) {
      warnings.push(
        `Perícias têm ${skillBudgetTotal - totalSpentRanks} graduação(ões) não distribuída(s) de ${skillBudgetTotal}.`,
      );
    }
  } else if (blueprint.mode === "auto") {
    skillRanks = autoAssignSkills(
      rng,
      partialCore,
      scoresBeforeGear.int,
      autoRequiredSkills,
      autoAnyKnowledgeReq,
    );
  } else {
    skillRanks = {};
    warnings.push(`Nenhuma perícia distribuída (orçamento disponível: ${skillBudgetTotal}).`);
  }

  // 6. Equipamento e economia (resolve antes de Weapon Focus para ter weaponId disponível)
  let weaponId: string;
  let secondaryWeaponId: string | null;
  let armorId: string | null;
  let shieldId: string | null;
  let gear: Partial<Record<GearKey, string>> | undefined;
  let bag: string[];
  let goldCp: number;

  if (blueprint.mode === "auto") {
    const eq = autoAssignEquipment(partialCore, blueprint, priority[0]!);
    weaponId = eq.weaponId;
    secondaryWeaponId = eq.secondaryWeaponId;
    armorId = eq.armorId;
    shieldId = eq.shieldId;
    gear = Object.keys(eq.gear).length > 0 ? eq.gear : undefined;
    bag = eq.bag;
    goldCp = eq.goldCp;
  } else {
    weaponId = blueprint.weaponId ?? "";
    secondaryWeaponId = blueprint.secondaryWeaponId ?? null;
    armorId = blueprint.armorId ?? null;
    shieldId = blueprint.shieldId ?? null;
    gear = blueprint.gear && Object.keys(blueprint.gear).length > 0 ? { ...blueprint.gear } : undefined;
    bag = [...(blueprint.bag ?? [])];
    goldCp = 0;
  }

  // Validação estrita de equipamento (ambos os modos; suporta itens compostos SRD 3.5 certificados no servidor)
  const certifiedInstances: InventoryItemInstance[] = [];
  const itemPriceByKey = new Map<string, number>();
  const registerResolved = (slotKey: string, res: ResolvedBlueprintEquipment) => {
    itemPriceByKey.set(`${slotKey}:${res.item.id}`, res.priceCp);
    if (res.instance) certifiedInstances.push(res.instance);
  };
  const hasDruidLevels = classLevelOf(partialCore, "druid") > 0;

  const resolvedWeapon = resolveBlueprintEquipmentItem(weaponId, "weapon", manifest.rulesVersion);
  const weaponItem = resolvedWeapon?.item ?? null;
  if (!weaponItem || weaponItem.slot !== "weapon") {
    errors.push({
      field: "weaponId",
      code: "INVALID_WEAPON",
      message: weaponId
        ? `Arma inválida ou inexistente no catálogo: "${weaponId}".`
        : "Escolha uma weaponId válida no catálogo.",
      suggestion: "Consulte get_character_catalog(category='equipment', equipmentSlot='weapon').",
    });
  } else if (!isWeaponItemProficientForBuild(partialCore, weaponItem)) {
    errors.push({
      field: "weaponId",
      code: "WEAPON_NOT_PROFICIENT",
      message: `A combinação de classes não possui proficiência com "${weaponItem.name}" (${weaponId}).`,
      suggestion: "Escolha uma arma simples ou uma arma permitida pela classe.",
    });
  } else if (resolvedWeapon) {
    registerResolved("weapon", resolvedWeapon);
  }

  if (secondaryWeaponId) {
    const resolvedSec = resolveBlueprintEquipmentItem(
      secondaryWeaponId,
      "weapon2",
      manifest.rulesVersion,
    );
    const secItem = resolvedSec?.item ?? null;
    if (!secItem || secItem.slot !== "weapon") {
      errors.push({
        field: "secondaryWeaponId",
        code: "INVALID_SECONDARY_WEAPON",
        message: `Arma secundária inválida: "${secondaryWeaponId}".`,
        suggestion: "Consulte get_character_catalog(category='equipment', equipmentSlot='weapon').",
      });
    } else if (!isWeaponItemProficientForBuild(partialCore, secItem)) {
      errors.push({
        field: "secondaryWeaponId",
        code: "SECONDARY_WEAPON_NOT_PROFICIENT",
        message: `Sem proficiência na arma secundária "${secItem.name}".`,
        suggestion: "Escolha uma arma secundária proficiente ou remova secondaryWeaponId.",
      });
    } else if (resolvedSec) {
      registerResolved("weapon2", resolvedSec);
    }
  }

  if (armorId && armorId !== "none") {
    const resolvedArmor = resolveBlueprintEquipmentItem(armorId, "armor", manifest.rulesVersion);
    const armorItem = resolvedArmor?.item ?? null;
    if (!armorItem || armorItem.slot !== "armor") {
      errors.push({
        field: "armorId",
        code: "INVALID_ARMOR",
        message: `Armadura inválida: "${armorId}".`,
        suggestion:
          "Consulte get_character_catalog(category='equipment', equipmentSlot='armor') ou use composição válida (ex.: breastplate--mat-dragonhide).",
      });
    } else if (!isArmorItemProficientForBuild(partialCore, armorItem)) {
      errors.push({
        field: "armorId",
        code: "ARMOR_NOT_PROFICIENT",
        message: `Sem proficiência para usar a armadura "${armorItem.name}".`,
        suggestion: "Escolha uma armadura compatível com a proficiência da classe ou armorId=null.",
      });
    } else if (hasDruidLevels && resolvedArmor?.isMetalArmor) {
      errors.push({
        field: "armorId",
        code: "DRUID_METAL_ARMOR_FORBIDDEN",
        message: `Druida não pode vestir armadura metálica ("${armorItem.name}") sem violar votos druídicos.`,
        suggestion:
          "Use armadura não metálica (ex.: leather, padded, hide--mat-dragonhide ou breastplate--mat-dragonhide).",
      });
    } else if (resolvedArmor) {
      registerResolved("armor", resolvedArmor);
    }
  } else {
    armorId = null;
  }

  if (shieldId && shieldId !== "none") {
    const resolvedShield = resolveBlueprintEquipmentItem(shieldId, "shield", manifest.rulesVersion);
    const shieldItem = resolvedShield?.item ?? null;
    if (!shieldItem || shieldItem.slot !== "shield") {
      errors.push({
        field: "shieldId",
        code: "INVALID_SHIELD",
        message: `Escudo inválido: "${shieldId}".`,
        suggestion: "Consulte get_character_catalog(category='equipment', equipmentSlot='shield').",
      });
    } else if (!multiclassProficiencies(partialCore).shield) {
      errors.push({
        field: "shieldId",
        code: "SHIELD_NOT_PROFICIENT",
        message: `Sem proficiência para usar o escudo "${shieldItem.name}".`,
        suggestion: "Defina shieldId=null.",
      });
    } else if (weaponItem?.twoHanded) {
      errors.push({
        field: "shieldId",
        code: "TWO_HANDED_WITH_SHIELD",
        message: `Arma de duas mãos ("${weaponItem.name}") não pode ser usada com escudo ("${shieldItem.name}").`,
        suggestion: "Troque para uma arma de uma mão ou defina shieldId=null.",
      });
    } else if (resolvedShield) {
      registerResolved("shield", resolvedShield);
    }
  } else {
    shieldId = null;
  }

  if (gear) {
    for (const [slotKey, itemId] of Object.entries(gear)) {
      if (!itemId) continue;
      if (!VALID_GEAR_KEYS.has(slotKey)) {
        errors.push({
          field: `gear.${slotKey}`,
          code: "INVALID_GEAR_SLOT",
          message: `Slot de equipamento inválido: "${slotKey}".`,
        });
        continue;
      }
      const resolvedGear = resolveBlueprintEquipmentItem(itemId, slotKey, manifest.rulesVersion);
      const item = resolvedGear?.item ?? null;
      const expectedSlot = GEAR_KEY_TO_ITEM_SLOT[slotKey as GearKey];
      if (!item) {
        errors.push({
          field: `gear.${slotKey}`,
          code: "UNKNOWN_GEAR_ITEM",
          message: `Item mágico/equipamento desconhecido: "${itemId}".`,
          suggestion: `Consulte get_character_catalog(category='equipment', equipmentSlot='${expectedSlot}').`,
        });
      } else if (item.slot !== expectedSlot) {
        errors.push({
          field: `gear.${slotKey}`,
          code: "GEAR_SLOT_MISMATCH",
          message: `"${item.name}" pertence ao slot "${item.slot}", não "${slotKey}".`,
          suggestion: `Mova "${itemId}" para o slot correto.`,
        });
      } else if (resolvedGear) {
        registerResolved(`gear-${slotKey}`, resolvedGear);
      }
    }
  }

  for (let bagIdx = 0; bagIdx < bag.length; bagIdx += 1) {
    const bagItemId = bag[bagIdx]!;
    const resolvedBag = resolveBlueprintEquipmentItem(
      bagItemId,
      `bag-${bagIdx}`,
      manifest.rulesVersion,
    );
    if (!resolvedBag) {
      errors.push({
        field: "bag",
        code: "UNKNOWN_BAG_ITEM",
        message: `Item desconhecido na mochila: "${bagItemId}".`,
        suggestion: "Consulte get_character_catalog(category='equipment').",
      });
    } else {
      registerResolved(`bag-${bagIdx}`, resolvedBag);
    }
  }

  const slotlessGear = [...(blueprint.slotlessGear ?? [])];
  for (const slId of slotlessGear) {
    const slItem = getCatalogItem(slId);
    if (!slItem) {
      errors.push({
        field: "slotlessGear",
        code: "UNKNOWN_SLOTLESS_ITEM",
        message: `Item slotless desconhecido: "${slId}".`,
        suggestion: "Consulte get_character_catalog(category='equipment', equipmentSlot='slotless').",
      });
    } else if (slItem.slot !== "slotless") {
      errors.push({
        field: "slotlessGear",
        code: "INVALID_SLOTLESS_SLOT",
        message: `"${slItem.name}" pertence ao slot "${slItem.slot}", não é slotless.`,
      });
    }
  }

  const standardWealthBudgetCp = budgetCp(blueprint.classId, blueprint.level);
  const approvedLegacyWealthGp =
    legacyAuthorized && blueprint.legacyImport?.gmApprovedWealthOverrideGp !== undefined
      ? blueprint.legacyImport.gmApprovedWealthOverrideGp
      : null;
  const totalWealthBudgetCp =
    approvedLegacyWealthGp !== null
      ? Math.max(standardWealthBudgetCp, Math.round(approvedLegacyWealthGp * 100))
      : standardWealthBudgetCp;
  let totalSpentCp = 0;
  const allEquipValid = !errors.some((e) =>
    ["weaponId", "secondaryWeaponId", "armorId", "shieldId", "bag", "slotlessGear"].includes(e.field) ||
    e.field.startsWith("gear."),
  );
  if (allEquipValid) {
    try {
      const priceForSlot = (slotKey: string, id: string | null | undefined): number => {
        if (!id || id === "none") return 0;
        const resolvedPrice = itemPriceByKey.get(`${slotKey}:${id}`);
        if (resolvedPrice !== undefined) return resolvedPrice;
        return priceCp(id);
      };
      totalSpentCp =
        priceForSlot("weapon", weaponId) +
        priceForSlot("weapon2", secondaryWeaponId) +
        priceForSlot("armor", armorId) +
        priceForSlot("shield", shieldId) +
        Object.entries(gear ?? {}).reduce(
          (sum, [slotKey, id]) => sum + priceForSlot(`gear-${slotKey}`, id),
          0,
        ) +
        (slotlessGear ?? []).reduce(
          (sum, id, idx) => sum + priceForSlot(`slotless-${idx}`, id),
          0,
        ) +
        bag.reduce((sum, id, idx) => sum + priceForSlot(`bag-${idx}`, id), 0);
      if (totalSpentCp > totalWealthBudgetCp) {
        errors.push({
          field: "equipment",
          code: "EQUIPMENT_OVER_BUDGET",
          message: `Equipamento custa ${(totalSpentCp / 100).toFixed(2)} PO, excedendo o orçamento de nível ${blueprint.level} (${(totalWealthBudgetCp / 100).toFixed(2)} PO).`,
          suggestion: "Reduza aprimoramentos mágicos ou itens maravilhosos para caber na riqueza por nível.",
        });
      } else {
        goldCp = totalWealthBudgetCp - totalSpentCp;
      }
    } catch (err) {
      errors.push({
        field: "equipment",
        code: "EQUIPMENT_COST_ERROR",
        message: err instanceof Error ? err.message : "Falha ao calcular custo de equipamento.",
      });
    }
  }

  // Invocações de Bruxo, Pactos de Pactuante, Idiomas e Rituais aprovados
  const languages = blueprint.languages ? [...blueprint.languages] : undefined;
  const warlockInvocations = blueprint.warlockInvocations
    ? [...blueprint.warlockInvocations]
    : undefined;
  const rawGmRituals = blueprint.gmApprovedRituals
    ? Array.from(new Set(blueprint.gmApprovedRituals))
    : undefined;
  let gmApprovedRituals: string[] | undefined;
  if (rawGmRituals && rawGmRituals.length > 0) {
    if (!ritualApprovalAuthorized) {
      errors.push({
        field: "gmApprovedRituals",
        code: "GM_RITUAL_APPROVAL_NOT_AUTHORIZED",
        message:
          "Aprovações narrativas/rituais de prestígio exigem autorização auditada do Mestre.",
        suggestion:
          "Solicite aprovação do Mestre na campanha/MCP ou remova gmApprovedRituals.",
      });
    } else {
      const knownRituals = new Set(listKnownGmRitualIds());
      const unknown = rawGmRituals.filter((id) => !knownRituals.has(id));
      if (unknown.length > 0) {
        errors.push({
          field: "gmApprovedRituals",
          code: "UNKNOWN_GM_RITUAL",
          message: `Aprovação narrativa/ritual desconhecida: ${unknown.join(", ")}.`,
          suggestion: `IDs válidos: ${Array.from(knownRituals).join(", ")}.`,
        });
      } else {
        gmApprovedRituals = rawGmRituals;
      }
    }
  }
  const invokingForValidation = effectiveInvokingProgression({
    ...partialCore,
    supplementRulings: blueprint.supplementRulings,
  });
  if (warlockInvocations && warlockInvocations.length > 0) {
    const invErrs = validateWarlockInvocationsSelection(
      warlockInvocations,
      invokingForValidation?.effectiveInvokingLevel ?? 0,
    );
    for (const msg of invErrs) {
      errors.push({
        field: "warlockInvocations",
        code: "INVALID_WARLOCK_INVOCATION",
        message: msg,
        suggestion: "Consulte get_character_catalog(category='invocations').",
      });
    }
  }
  const binderForValidation = effectiveBinderProgression(partialCore);
  if (blueprint.binderState?.activePacts && blueprint.binderState.activePacts.length > 0) {
    if (!binderForValidation) {
      errors.push({
        field: "binderState",
        code: "BINDER_REQUIRED",
        message: "Pactos de vestígios exigem níveis de Pactuante (binder).",
      });
    } else {
      if (blueprint.binderState.activePacts.length > binderForValidation.maxBoundVestiges) {
        errors.push({
          field: "binderState",
          code: "TOO_MANY_BOUND_VESTIGES",
          message: `Pactuante nível ${binderForValidation.effectiveBinderLevel} suporta no máximo ${binderForValidation.maxBoundVestiges} vestígio(s) ativo(s).`,
        });
      }
      for (const pact of blueprint.binderState.activePacts) {
        const v = getVestige(pact.vestigeId);
        if (!v) {
          errors.push({
            field: "binderState",
            code: "UNKNOWN_VESTIGE",
            message: `Vestígio desconhecido: "${pact.vestigeId}".`,
          });
        } else if (v.vestigeLevel > binderForValidation.maxVestigeLevel) {
          errors.push({
            field: "binderState",
            code: "VESTIGE_LEVEL_EXCEEDED",
            message: `${v.namePt} (${v.vestigeLevel}º nível) excede o máximo acessível (${binderForValidation.maxVestigeLevel}º) para Pactuante nível ${binderForValidation.effectiveBinderLevel}.`,
          });
        }
      }
    }
  }

  // 7. Talentos e escolhas dependentes
  const requiredFeatSlots = featSlotsForBuild(partialCore);
  let feats: string[];
  if (blueprint.feats) {
    feats = [...blueprint.feats];
  } else if (blueprint.mode === "auto") {
    feats = autoAssignFeats(
      {
        ...partialCore,
        baseScores,
        skillRanks,
        levelScores,
      },
      autoRequiredFeats,
      blueprint.preferences?.requestedFeatIds ?? [],
      supportBreakdown.unsupported,
      warnings,
    );
  } else {
    feats = [];
  }

  const allowIncompleteLegacyFeats = Boolean(
    legacyAuthorized && blueprint.legacyImport?.allowIncompleteChoices,
  );
  if (feats.length > requiredFeatSlots || (feats.length !== requiredFeatSlots && !allowIncompleteLegacyFeats)) {
    errors.push({
      field: "feats",
      code: "FEAT_SLOT_COUNT_MISMATCH",
      message: `Quantidade de talentos (${feats.length}) deve ser exatamente ${requiredFeatSlots} para ${raceDef.name} ${formatClassSummaryPt(partialCore)}.`,
      suggestion: `Informe exatamente ${requiredFeatSlots} talento(s) suportado(s).`,
    });
  } else if (allowIncompleteLegacyFeats && feats.length < requiredFeatSlots) {
    warnings.push(
      `Rascunho legado incompleto: ${requiredFeatSlots - feats.length} talento(s) ainda não confirmado(s) pelo jogador (não preenchido silenciosamente).`,
    );
  }

  const featCounts = new Map<string, number>();
  for (const id of feats) featCounts.set(id, (featCounts.get(id) ?? 0) + 1);
  for (const [id, count] of featCounts) {
    const featDef = FEATS.find((f) => f.id === id);
    if (!featDef) {
      errors.push({
        field: "feats",
        code: "UNKNOWN_FEAT",
        message: `Talento desconhecido: "${id}".`,
        suggestion: "Consulte get_character_catalog(category='feats', onlyExecutable=true).",
      });
      continue;
    }
    if (featDef.effect === "none") {
      supportBreakdown.unsupported.push({
        kind: "feat",
        id: featDef.id,
        name: featDef.name,
        note: "Talento ainda não suportado pelo motor (effect: none).",
      });
      errors.push({
        field: "feats",
        code: "UNSUPPORTED_FEAT",
        message: `Talento "${featDef.name}" (${featDef.id}) ainda não é suportado no motor de regras.`,
        suggestion: "Substitua por um talento suportado e registre o conceito nas notas narrativas do NPC.",
      });
      continue;
    }
    if (count > 1 && !(featDef.repeatable && isStackableFeat(id))) {
      errors.push({
        field: "feats",
        code: "DUPLICATE_FEAT",
        message: `O talento "${featDef.name}" não pode ser repetido.`,
        suggestion: "Remova duplicatas (somente Vitalidade e Expulsão Adicional são empilháveis).",
      });
    }
  }

  const featCheckDraft: CharacterBuild = {
    id: "preview",
    name: blueprint.name,
    ...partialCore,
    alignment,
    abilityMethod,
    pointBuyBudget,
    baseScores,
    levelScores,
    skillRanks,
    feats,
    ...(languages ? { languages } : {}),
    ...(warlockInvocations ? { warlockInvocations } : {}),
    ...(gmApprovedRituals ? { gmApprovedRituals } : {}),
    ...(blueprint.supplementRulings ? { supplementRulings: blueprint.supplementRulings } : {}),
    weaponId: weaponId || "quarterstaff",
    armorId,
    shieldId,
    spells: [],
    xp: xpForLevel(blueprint.level),
  };

  for (const id of feats) {
    const featDef = FEATS.find((f) => f.id === id);
    if (!featDef || featDef.effect === "none") continue;
    const reason = featBlockReason(featCheckDraft, id, feats);
    if (reason) {
      errors.push({
        field: "feats",
        code: "FEAT_PREREQUISITE_FAILED",
        message: `Pré-requisito não atendido para "${featDef.name}": ${reason}`,
        suggestion: "Ajuste atributos, graduações de perícia, talentos prévios ou substitua o talento.",
      });
    }
  }

  // Escolhas dependentes de talentos
  const baseWeaponForFocus = weaponItem?.baseId ?? weaponId;
  const allowedFocusWeapons = focusWeaponsForBuild(partialCore);
  let weaponFocusId = blueprint.weaponFocusId;
  if (feats.includes("weapon-focus")) {
    if (!weaponFocusId && blueprint.mode === "auto") {
      weaponFocusId = allowedFocusWeapons.some((w) => w.id === baseWeaponForFocus)
        ? baseWeaponForFocus
        : allowedFocusWeapons[0]?.id;
    }
    const normalizedFocus = weaponFocusId
      ? (getCatalogItem(weaponFocusId)?.baseId ?? weaponFocusId)
      : undefined;
    if (
      !normalizedFocus ||
      !allowedFocusWeapons.some((w) => w.id === normalizedFocus)
    ) {
      errors.push({
        field: "weaponFocusId",
        code: "INVALID_WEAPON_FOCUS",
        message: "Foco em Arma exige weaponFocusId válido e proficiente para o personagem.",
        suggestion: `Informe uma arma base proficiente (ex.: "${baseWeaponForFocus}").`,
      });
    } else {
      weaponFocusId = normalizedFocus;
    }
  } else {
    weaponFocusId = undefined;
  }

  const validSchools = spellSchoolsInGame();
  let spellFocusSchool = blueprint.spellFocusSchool;
  if (feats.includes("spell-focus")) {
    if (!spellFocusSchool && blueprint.mode === "auto") {
      spellFocusSchool = "evocation";
    }
    if (!spellFocusSchool || !validSchools.some((s) => s.id === spellFocusSchool)) {
      errors.push({
        field: "spellFocusSchool",
        code: "INVALID_SPELL_FOCUS_SCHOOL",
        message: "Foco em Magia exige uma spellFocusSchool suportada.",
        suggestion: `Escolas disponíveis: ${validSchools.map((s) => s.id).join(", ")}.`,
      });
    }
  } else {
    spellFocusSchool = undefined;
  }

  let skillFocusId = blueprint.skillFocusId;
  if (feats.includes("skill-focus")) {
    if (!skillFocusId && blueprint.mode === "auto") {
      skillFocusId =
        autoRequiredSkillFocusIds[0] ??
        Object.entries(skillRanks).sort((a, b) => b[1] - a[1])[0]?.[0] ??
        "spot";
    }
    if (!skillFocusId || !VALID_SKILLS.has(skillFocusId)) {
      errors.push({
        field: "skillFocusId",
        code: "INVALID_SKILL_FOCUS",
        message: "Foco em Perícia exige skillFocusId válido.",
        suggestion: "Consulte get_character_catalog(category='skills').",
      });
    }
  } else {
    skillFocusId = undefined;
  }

  let divineMetamagicFeatId = blueprint.divineMetamagicFeatId;
  if (feats.includes("divine-metamagic")) {
    const availableMeta = metamagicFeatsIn(feats);
    if (!divineMetamagicFeatId && blueprint.mode === "auto") {
      divineMetamagicFeatId = availableMeta[0]?.id;
    }
    if (!divineMetamagicFeatId || !availableMeta.some((m) => m.id === divineMetamagicFeatId)) {
      errors.push({
        field: "divineMetamagicFeatId",
        code: "INVALID_DIVINE_METAMAGIC",
        message: "Metamagia Divina exige divineMetamagicFeatId de um talento metamágico presente na ficha.",
        suggestion: "Inclua um talento metamágico (ex.: extend-spell ou persistent-spell) e referencie-o em divineMetamagicFeatId.",
      });
    }
  } else {
    divineMetamagicFeatId = undefined;
  }

  // Ranger favoredEnemy
  const rangerLevels = classLevelOf(partialCore, "ranger");
  let favoredEnemy = blueprint.favoredEnemy;
  if (rangerLevels > 0) {
    if (!favoredEnemy && blueprint.mode === "auto") {
      favoredEnemy = "humanoid";
    }
    if (!favoredEnemy || !VALID_FAVORED_ENEMIES.has(favoredEnemy)) {
      errors.push({
        field: "favoredEnemy",
        code: "INVALID_FAVORED_ENEMY",
        message: "Ranger exige favoredEnemy válido.",
        suggestion: `Valores válidos: ${Array.from(VALID_FAVORED_ENEMIES).join(", ")}.`,
      });
    }
  } else {
    favoredEnemy = undefined;
  }

  // 8. Validação de pré-requisitos de Classes de Prestígio (avaliada no estado pré-prestígio)
  if (prestigeEntries.length > 0) {
    const prefixClasses: ClassLevelEntry[] = [];
    for (const entry of classStack) {
      if (isPrestigeClassId(entry.classId)) {
        if (prefixClasses.length === 0) {
          errors.push({
            field: "classes",
            code: "PRESTIGE_REQUIRES_BASE_CLASS",
            message: `Classe de prestígio "${entry.classId}" exige níveis prévios de classe base.`,
            suggestion: "Adicione a classe base antes da classe de prestígio em classes.",
          });
          continue;
        }
        const preLevel = prefixClasses.reduce((s, c) => s + c.level, 0);
        const preBuild: CharacterBuild = {
          ...featCheckDraft,
          ...(weaponFocusId ? { weaponFocusId } : {}),
          ...(spellFocusSchool ? { spellFocusSchool } : {}),
          ...(skillFocusId ? { skillFocusId } : {}),
          ...(divineMetamagicFeatId ? { divineMetamagicFeatId } : {}),
          ...(favoredEnemy ? { favoredEnemy } : {}),
          classId: prefixClasses[0]!.classId,
          level: preLevel,
          classes: prefixClasses,
        };
        const elig = checkPrestigeRequirements(preBuild, entry.classId);
        if (!elig.eligible) {
          const pDef = getPrestigeClass(entry.classId);
          errors.push({
            field: "classes",
            code: "PRESTIGE_PREREQUISITE_FAILED",
            message: `Pré-requisitos não atendidos para ${pDef?.name ?? entry.classId}: ${elig.missing.join("; ")}.`,
            suggestion: "Ajuste níveis prévios, perícias, talentos, tendência, raça ou domínios conforme os pré-requisitos listados.",
          });
        }
      }
      prefixClasses.push(entry);
    }
  }

  // 9. Magias (lista de combate + Grimório 0º–9º)
  const progressions = effectiveCasterProgressions(partialCore);
  const primaryProgression =
    progressions.find((p) => p.listId === blueprint.classId) ?? progressions[0] ?? null;

  let spells: string[] = [];
  if (primaryProgression && hasArenaSpellList(primaryProgression.listId)) {
    const effectiveAbility = primaryProgression.spellAbility;
    const castScore = scoresBeforeGear[effectiveAbility];
    const effectiveLevel = primaryProgression.effectiveTableLevel;
    if (blueprint.spells) {
      spells = [...blueprint.spells];
      const expected =
        primaryProgression.casting === "spontaneous"
          ? knownSpellBudget(primaryProgression.listId, effectiveLevel)
          : spellSlotsFor(primaryProgression.listId, effectiveLevel, castScore);
      const seen = new Set<string>();
      let foreign = false;
      for (const sId of spells) {
        const sp = SPELLS.find((item) => item.id === sId);
        if (!sp || !sp.classes.includes(primaryProgression.listId as SpellList)) {
          errors.push({
            field: "spells",
            code: "SPELL_NOT_IN_CLASS_LIST",
            message: `Magia de combate "${sId}" não pertence à lista executável de ${primaryProgression.labelPt}.`,
            suggestion: `Consulte get_character_catalog(category='spells', classId='${primaryProgression.listId}', onlyExecutable=true).`,
          });
          foreign = true;
          break;
        }
        if (primaryProgression.casting === "spontaneous" && seen.has(sId)) {
          errors.push({
            field: "spells",
            code: "DUPLICATE_SPONTANEOUS_SPELL",
            message: `Conjurador espontâneo não pode repetir magia conhecida ("${sId}").`,
            suggestion: "Remova duplicatas de spells.",
          });
          foreign = true;
          break;
        }
        seen.add(sId);
      }
      if (!foreign && primaryProgression.casting === "spontaneous") {
        const counts = expected.map(() => 0);
        for (const sId of spells) {
          const sp = SPELLS.find((item) => item.id === sId);
          if (sp && sp.level < counts.length) counts[sp.level] += 1;
        }
        if (counts.some((count, lvl) => count !== (expected[lvl] ?? 0))) {
          errors.push({
            field: "spells",
            code: "SPELL_SLOTS_MISMATCH",
            message: `Magias conhecidas (${JSON.stringify(counts)}) não correspondem aos espaços esperados (${JSON.stringify(expected)}).`,
            suggestion: "Preencha exatamente a quantidade de magias conhecidas por círculo.",
          });
        }
      } else if (!foreign && !preparedSpellsFit(spells, expected)) {
        errors.push({
          field: "spells",
          code: "SPELL_SLOTS_MISMATCH",
          message: `Magias preparadas em spells não cabem exatamente nos espaços diários (${JSON.stringify(expected)}).`,
          suggestion: "Ajuste a lista de magias preparadas para preencher os espaços diários.",
        });
      }
    } else {
      spells = defaultSpellsForClass(primaryProgression.listId, effectiveLevel, castScore);
    }
  } else if (blueprint.spells && blueprint.spells.length > 0) {
    errors.push({
      field: "spells",
      code: "NON_CASTER_HAS_SPELLS",
      message: "Esta classe não possui lista de magias de combate.",
      suggestion: "Remova spells da ficha.",
    });
  }

  // Token
  let tokenId = blueprint.tokenId;
  if (tokenId) {
    if (!isHeroTokenId(tokenId)) {
      errors.push({
        field: "tokenId",
        code: "INVALID_TOKEN",
        message: `Token 3D desconhecido: "${tokenId}".`,
        suggestion: "Consulte get_character_catalog(category='tokens') para IDs de tokens válidos.",
      });
    }
  } else {
    tokenId = weaponId
      ? suggestedTokenForWeapon(weaponId, blueprint.classId)
      : defaultTokenForClass(blueprint.classId);
  }

  // Monta build candidato para validar/popular Grimório 0º–9º e auditar importação legada
  const candidateBuild: CharacterBuild = {
    id: `npc_preview_${seed.toString(36)}`,
    name: blueprint.name,
    raceId: blueprint.raceId,
    classId: blueprint.classId,
    level: blueprint.level,
    ...(classesField ? { classes: classesField } : {}),
    ...(blueprint.deityId ? { deityId: blueprint.deityId } : {}),
    ...(domains ? { domains } : {}),
    alignment,
    ...(abilityMethod !== "point-buy" ? { abilityMethod } : {}),
    ...(abilityMethod === "point-buy" ? { pointBuyBudget } : {}),
    ...(blueprint.rolledAbilityPool ? { rolledAbilityPool: blueprint.rolledAbilityPool } : {}),
    baseScores,
    ...(levelScores ? { levelScores } : {}),
    skillRanks,
    feats,
    ...(weaponFocusId ? { weaponFocusId } : {}),
    ...(spellFocusSchool ? { spellFocusSchool } : {}),
    ...(skillFocusId ? { skillFocusId } : {}),
    ...(divineMetamagicFeatId ? { divineMetamagicFeatId } : {}),
    ...(favoredEnemy ? { favoredEnemy } : {}),
    weaponId: weaponId || "quarterstaff",
    ...(secondaryWeaponId ? { secondaryWeaponId } : {}),
    armorId,
    shieldId,
    ...(gear ? { gear } : {}),
    ...(slotlessGear.length > 0 ? { slotlessGear } : {}),
    bag,
    ...(certifiedInstances.length > 0 ? { inventoryInstances: certifiedInstances } : {}),
    goldCp,
    spells,
    xp: xpForLevel(blueprint.level),
    tokenId,
    ...(sanitizedProfile ? { profile: sanitizedProfile } : {}),
    ...(languages ? { languages } : {}),
    ...(warlockInvocations ? { warlockInvocations } : {}),
    ...(blueprint.binderState ? { binderState: blueprint.binderState } : {}),
    ...(gmApprovedRituals ? { gmApprovedRituals } : {}),
    ...(blueprint.supplementRulings ? { supplementRulings: blueprint.supplementRulings } : {}),
    rulesVersion: manifest.rulesVersion,
  };

  // Auditoria de importação legada (somente quando autorizada pelo Mestre no servidor)
  if (legacyAuthorized && blueprint.legacyImport && options?.legacyImportActor) {
    try {
      const preLegacySummary = summarizeBuild(candidateBuild);
      const toughnessCount = feats.filter((id) => id === "toughness").length;
      const conModForHp = preLegacySummary.hasNoConScore
        ? 0
        : abilityModifier(preLegacySummary.scores.con);
      const constructBonusHp = preLegacySummary.hasNoConScore ? 20 : 0;
      const canonicalMaxHp = preLegacySummary.calculatedHp;
      const legacyImportAudit: LegacyImportAudit = buildLegacyImportAudit(
        blueprint.legacyImport,
        options.legacyImportActor,
        canonicalMaxHp,
      );
      candidateBuild.legacyImport = legacyImportAudit;
      const legacyErrors = validateLegacyImportBuild(
        candidateBuild,
        canonicalMaxHp,
        conModForHp,
        toughnessCount,
        constructBonusHp,
      );
      for (const msg of legacyErrors) {
        errors.push({
          field: "legacyImport",
          code: "INVALID_LEGACY_IMPORT",
          message: msg,
        });
      }
      if (legacyImportAudit.pendingReviewItems.length > 0) {
        warnings.push(
          `Pendências de revisão do legado (${legacyImportAudit.pendingReviewItems.length}): ${legacyImportAudit.pendingReviewItems.map((p) => `[${p.area}] ${p.summary}`).join("; ")}.`,
        );
      }
    } catch (err) {
      errors.push({
        field: "legacyImport",
        code: "INVALID_LEGACY_IMPORT",
        message: err instanceof Error ? err.message : "Importação legada inválida.",
      });
    }
  }

  // Valida ou popula Grimório 0º–9º
  if (blueprint.grimoire) {
    if (!primaryProgression || primaryProgression.maxUnlockedCircle < 0) {
      errors.push({
        field: "grimoire",
        code: "NON_CASTER_HAS_GRIMOIRE",
        message: "Personagem sem progressão de conjuração ativa não pode possuir grimório.",
        suggestion: "Remova grimoire ou inclua níveis de uma classe conjuradora.",
      });
    } else if (errors.length === 0) {
      const slots = dailyGrimoireSlots(candidateBuild, primaryProgression.listId);
      const snapshots: Record<string, GrimoireSpellSnapshot> = {};
      const spellbook = blueprint.grimoire.spellbook ?? [];
      const knownSpells = blueprint.grimoire.knownSpells ?? [];
      const preparedSpells = blueprint.grimoire.preparedSpells ?? {};
      const isWizard = primaryProgression.listId === "wizard";
      const allowDivineDomains = classLevelOf(candidateBuild, "contemplative") >= 1;

      for (const sId of spellbook) {
        const sp = findCompendiumEntry(sId, "spell");
        if (!sp || sp.kind !== "spell") {
          errors.push({
            field: "grimoire.spellbook",
            code: "UNKNOWN_GRIMOIRE_SPELL",
            message: `Magia desconhecida no grimório: "${sId}".`,
            suggestion: "Consulte get_character_catalog(category='spells').",
          });
          continue;
        }
        const circle = resolveCompendiumSpellCircle(
          sp,
          primaryProgression,
          resolvedDomains,
          allowDivineDomains,
        );
        if (circle === null) {
          errors.push({
            field: "grimoire.spellbook",
            code: "GRIMOIRE_SPELL_NOT_IN_LIST",
            message: `Magia "${sp.namePt}" não pertence à lista de ${primaryProgression.labelPt}.`,
          });
          continue;
        }
        if (circle > primaryProgression.maxUnlockedCircle) {
          errors.push({
            field: "grimoire.spellbook",
            code: "GRIMOIRE_CIRCLE_LOCKED",
            message: `Magia "${sp.namePt}" (${circle}º círculo) excede o círculo máximo desbloqueado (${primaryProgression.maxUnlockedCircle}º).`,
          });
          continue;
        }
        snapshots[sp.id] = snapshotSpellEntry(sp, circle);
      }

      if (knownSpells.length > 0) {
        if (primaryProgression.casting !== "spontaneous") {
          errors.push({
            field: "grimoire.knownSpells",
            code: "PREPARED_CASTER_KNOWN_SPELLS",
            message: `${primaryProgression.labelPt} é conjurador preparado; use preparedSpells (e spellbook para Mago).`,
          });
        } else {
          const perCircle = new Map<number, number>();
          const seen = new Set<string>();
          for (const sId of knownSpells) {
            if (seen.has(sId)) {
              errors.push({
                field: "grimoire.knownSpells",
                code: "DUPLICATE_KNOWN_SPELL",
                message: `Magia conhecida duplicada no grimório: "${sId}".`,
              });
              continue;
            }
            seen.add(sId);
            const sp = findCompendiumEntry(sId, "spell");
            if (!sp || sp.kind !== "spell") {
              errors.push({
                field: "grimoire.knownSpells",
                code: "UNKNOWN_GRIMOIRE_SPELL",
                message: `Magia desconhecida em knownSpells: "${sId}".`,
              });
              continue;
            }
            const circle = resolveCompendiumSpellCircle(
              sp,
              primaryProgression,
              resolvedDomains,
              allowDivineDomains,
            );
            if (circle === null) {
              errors.push({
                field: "grimoire.knownSpells",
                code: "GRIMOIRE_SPELL_NOT_IN_LIST",
                message: `Magia "${sp.namePt}" não pertence à lista de ${primaryProgression.labelPt}.`,
              });
              continue;
            }
            const cap = primaryProgression.spellsKnown?.[circle] ?? 0;
            const nextCount = (perCircle.get(circle) ?? 0) + 1;
            perCircle.set(circle, nextCount);
            if (nextCount > cap) {
              errors.push({
                field: "grimoire.knownSpells",
                code: "KNOWN_SPELLS_OVER_CAP",
                message: `Círculo ${circle} excede o limite de ${cap} magias conhecidas de ${primaryProgression.labelPt}.`,
              });
              continue;
            }
            snapshots[sp.id] = snapshotSpellEntry(sp, circle);
          }
        }
      }

      for (const [circleKey, list] of Object.entries(preparedSpells)) {
        const slotCircle = Number(circleKey);
        const cap = slots[slotCircle] ?? 0;
        if (list.length > cap) {
          errors.push({
            field: `grimoire.preparedSpells.${circleKey}`,
            code: "PREPARED_SLOTS_EXCEEDED",
            message: `Círculo ${slotCircle} tem ${list.length} magias preparadas, acima do limite de ${cap} espaço(s).`,
          });
          continue;
        }
        for (const sId of list) {
          const sp = findCompendiumEntry(sId, "spell");
          if (!sp || sp.kind !== "spell") {
            errors.push({
              field: `grimoire.preparedSpells.${circleKey}`,
              code: "UNKNOWN_GRIMOIRE_SPELL",
              message: `Magia desconhecida em preparedSpells.${circleKey}: "${sId}".`,
            });
            continue;
          }
          const nativeCircle = resolveCompendiumSpellCircle(
            sp,
            primaryProgression,
            resolvedDomains,
            allowDivineDomains,
          );
          if (nativeCircle === null) {
            errors.push({
              field: `grimoire.preparedSpells.${circleKey}`,
              code: "GRIMOIRE_SPELL_NOT_IN_LIST",
              message: `Magia "${sp.namePt}" não pertence à lista de ${primaryProgression.labelPt}.`,
            });
            continue;
          }
          if (nativeCircle > slotCircle) {
            errors.push({
              field: `grimoire.preparedSpells.${circleKey}`,
              code: "SPELL_CIRCLE_HIGHER_THAN_SLOT",
              message: `Magia "${sp.namePt}" (${nativeCircle}º círculo) não cabe em um espaço de ${slotCircle}º círculo.`,
            });
            continue;
          }
          if (isWizard && nativeCircle > 0 && !spellbook.includes(sp.id)) {
            errors.push({
              field: `grimoire.preparedSpells.${circleKey}`,
              code: "WIZARD_SPELL_NOT_IN_SPELLBOOK",
              message: `Mago precisa inscrever "${sp.namePt}" (${sp.id}) em grimoire.spellbook antes de prepará-la.`,
              suggestion: `Inclua "${sp.id}" em grimoire.spellbook.`,
            });
            continue;
          }
          snapshots[sp.id] = snapshotSpellEntry(sp, nativeCircle);
        }
      }

      candidateBuild.grimoire = {
        ...(spellbook.length > 0 ? { spellbook } : {}),
        ...(knownSpells.length > 0 ? { knownSpells } : {}),
        ...(Object.keys(preparedSpells).length > 0 ? { preparedSpells } : {}),
        spellSnapshots: snapshots,
        revision: 1,
      };
    }
  } else if (blueprint.mode === "auto" && errors.length === 0 && primaryProgression) {
    const autoGrimoire = autoPopulateGrimoire(
      candidateBuild,
      blueprint.preferences?.requestedSpellIds ?? [],
      supportBreakdown.unsupported,
    );
    if (autoGrimoire) {
      candidateBuild.grimoire = autoGrimoire;
    }
  }

  // Se houve qualquer erro de regra, retorna inválido sem simular
  if (errors.length > 0) {
    return {
      status: "invalid",
      valid: false,
      seed,
      previewHash: null,
      rulesVersion: manifest.rulesVersion,
      build: null,
      summary: null,
      combatantSmoke: null,
      budget: allEquipValid
        ? {
            budgetGp: totalWealthBudgetCp / 100,
            spentGp: totalSpentCp / 100,
            remainingGp: Math.max(0, totalWealthBudgetCp - totalSpentCp) / 100,
            budgetCp: totalWealthBudgetCp,
            spentCp: totalSpentCp,
            remainingCp: Math.max(0, totalWealthBudgetCp - totalSpentCp),
          }
        : null,
      errors,
      warnings,
      supportBreakdown,
    };
  }

  // 10. Classificação honesta de suporte (executable vs sheetOnly vs unsupported)
  for (const id of new Set(candidateBuild.feats)) {
    const f = getFeat(id);
    if (f.effect === "arena") {
      supportBreakdown.executable.push({
        kind: "feat",
        id: f.id,
        name: f.name,
        note: f.summary,
      });
    } else if (f.effect === "sheet") {
      supportBreakdown.sheetOnly.push({
        kind: "feat",
        id: f.id,
        name: f.name,
        note:
          f.id === "track"
            ? "Registrado na ficha para validação de pré-requisitos; rastreamento por Sobrevivência não é automatizado no motor (resolução manual em mesa)."
            : `Bônus passivo na ficha (${f.summary}).`,
      });
    }
  }

  for (const pEntry of prestigeEntries) {
    const pDef = getPrestigeClass(pEntry.classId);
    if (pDef) {
      const support = describePrestigeClassSupport(pDef);
      if (support.tier === "executable") {
        supportBreakdown.executable.push({
          kind: "class",
          id: pDef.id,
          name: `${pDef.name} ${pEntry.level}`,
          note: support.summaryPt,
        });
      } else {
        supportBreakdown.sheetOnly.push({
          kind: "class",
          id: pDef.id,
          name: `${pDef.name} ${pEntry.level}`,
          note: support.summaryPt,
        });
      }
      if (pDef.id === "justiciar") {
        const manualParts: string[] = [];
        if (pEntry.level >= 3) {
          manualParts.push(
            `Manha Urbana +${Math.min(6, Math.floor(pEntry.level / 3) * 2)} (Obter Informação p/ localizar criminosos — ficha/mesa)`,
            "Usar Arma Exótica (algemas na mão inábil — manual em mesa)",
          );
        }
        if (pEntry.level >= 10) {
          manualParts.push("Intuição (Sobrevivência secreta CD 15 + DV, 1×/dia/alvo — manual pelo Mestre)");
        }
        if (manualParts.length > 0) {
          supportBreakdown.sheetOnly.push({
            kind: "class",
            id: pDef.id,
            name: `${pDef.name} (manual/ficha)`,
            note: manualParts.join("; ") + ".",
          });
        }
      } else if (pDef.id === "warshaper") {
        // Todas as 6 capacidades de combate do Metamorfo de Guerra (Nv 1–5) estão executáveis no motor.
      } else if (support.tier === "executable" && pDef.requirements.specialNotePt) {
        supportBreakdown.sheetOnly.push({
          kind: "class",
          id: pDef.id,
          name: pDef.name,
          note: `Habilidades narrativas/especiais de prestígio ficam em registro de ficha (${pDef.requirements.specialNotePt}).`,
        });
      }
    }
  }

  const seenSpellReport = new Set<string>();
  for (const sId of candidateBuild.spells) {
    if (seenSpellReport.has(sId)) continue;
    seenSpellReport.add(sId);
    const sp = SPELLS.find((item) => item.id === sId);
    supportBreakdown.executable.push({
      kind: "spell",
      id: sId,
      name: sp?.name ?? sId,
      note: "Executável automaticamente no motor de combate.",
    });
  }

  if (candidateBuild.grimoire?.spellSnapshots) {
    for (const snap of Object.values(candidateBuild.grimoire.spellSnapshots)) {
      if (seenSpellReport.has(snap.id)) continue;
      seenSpellReport.add(snap.id);
      if (isSpellRuntimeExecutable(snap.id)) {
        supportBreakdown.executable.push({
          kind: "spell",
          id: snap.id,
          name: snap.namePt,
          note: `${snap.circle}º círculo — executável no motor de combate.`,
        });
      } else {
        supportBreakdown.sheetOnly.push({
          kind: "spell",
          id: snap.id,
          name: snap.namePt,
          note: `${snap.circle}º círculo — registrada no grimório (resolução manual pelo Mestre).`,
        });
      }
    }
  }

  // Classificação honesta para invocações, vestígios e itens customizados/suplementares
  for (const invId of candidateBuild.warlockInvocations ?? []) {
    const inv = getWarlockInvocation(invId);
    if (!inv) continue;
    if (inv.support === "executable") {
      supportBreakdown.executable.push({
        kind: "spell",
        id: inv.id,
        name: inv.namePt,
        note: `Invocação (${inv.sourceRefPt}) — executável no motor de combate.`,
      });
    } else {
      supportBreakdown.sheetOnly.push({
        kind: "spell",
        id: inv.id,
        name: inv.namePt,
        note: `Invocação (${inv.sourceRefPt}) — ${inv.support === "sheet-only" ? "bônus/referência na ficha" : "resolução manual pelo Mestre"}.`,
      });
    }
  }
  for (const pact of candidateBuild.binderState?.activePacts ?? []) {
    const vestige = getVestige(pact.vestigeId);
    if (!vestige) continue;
    if (vestige.support === "executable") {
      supportBreakdown.executable.push({
        kind: "class",
        id: `vestige:${vestige.id}`,
        name: `Vestígio ${vestige.namePt} (${pact.pactQuality === "good" ? "pacto bom" : "pacto ruim"})`,
        note: "Recuperação Acelerada de Atributos executável no motor; sinal, influência e poderes sociais/disfarce ficam em ficha/mesa.",
      });
    } else {
      supportBreakdown.sheetOnly.push({
        kind: "class",
        id: `vestige:${vestige.id}`,
        name: `Vestígio ${vestige.namePt}`,
        note: `Suporte declarado: ${vestige.support} (sem execução automática inexistente).`,
      });
    }
  }

  // 11. Smoke test real com summarizeBuild + combatantFromBuild (sem ownerId)
  let summary: BuildSummary;
  let combatant: Combatant;
  try {
    summary = summarizeBuild(candidateBuild);
    combatant = combatantFromBuild(
      { ...structuredClone(candidateBuild), ownerId: undefined },
      { x: 0, y: 0 },
    );
    if (!Number.isFinite(combatant.maxHp) || combatant.maxHp < 1) {
      throw new Error("PV calculado inválido no smoke test de combate.");
    }
    if (combatant.attacks.length === 0) {
      throw new Error("Combatente sem ataques válidos após instanciação.");
    }
    if (combatant.ownerId !== undefined) {
      throw new Error("Invariante violada: combatente NPC não pode ter ownerId.");
    }
  } catch (err) {
    errors.push({
      field: "build",
      code: "COMBAT_INSTANTIATION_FAILED",
      message:
        err instanceof Error
          ? err.message
          : "Falha ao instanciar combatente no motor de regras.",
    });
    return {
      status: "invalid",
      valid: false,
      seed,
      previewHash: null,
      rulesVersion: manifest.rulesVersion,
      build: null,
      summary: null,
      combatantSmoke: null,
      budget: null,
      errors,
      warnings,
      supportBreakdown,
    };
  }

  const legacyReconciliation = candidateBuild.legacyImport
    ? reconcileLegacyImport({
        legacyImport: candidateBuild.legacyImport,
        calculatedBab: summary.bab,
        calculatedHp: summary.calculatedHp,
        calculatedAc: summary.ac,
        calculatedSaves: summary.saves,
        calculatedSpentGp: totalSpentCp / 100,
        standardWealthBudgetGp: standardWealthBudgetCp / 100,
      })
    : undefined;
  if (legacyReconciliation) {
    warnings.push(...legacyReconciliation.warningsPt);
  }

  const primaryAttack = combatant.attacks[0]!;
  const previewHash = computeBuildPreviewHash(candidateBuild);
  const hasWarningsOrPartial =
    warnings.length > 0 ||
    supportBreakdown.sheetOnly.length > 0 ||
    supportBreakdown.unsupported.length > 0;
  const isDraftIncomplete = Boolean(candidateBuild.legacyImport?.allowIncompleteChoices);

  return {
    status: hasWarningsOrPartial ? "valid_with_warnings" : "valid",
    valid: true,
    seed,
    previewHash,
    rulesVersion: manifest.rulesVersion,
    build: candidateBuild,
    summary,
    combatantSmoke: isDraftIncomplete
      ? null
      : {
          hp: combatant.maxHp,
          ac: summary.ac,
          touchAc: summary.touchAc,
          flatFootedAc: summary.flatFootedAc,
          bab: summary.bab,
          initiative: summary.initiative,
          speed: summary.speed,
          saves: { ...summary.saves },
          primaryAttack: {
            name: primaryAttack.name,
            attackBonus: summary.attack,
            damage: primaryAttack.damage,
            damageBonus: summary.damage,
            critRange: primaryAttack.critRange,
            critMultiplier: primaryAttack.critMultiplier,
            kind: primaryAttack.kind,
          },
          secondaryWeapon: candidateBuild.secondaryWeaponId
            ? (getCatalogItem(candidateBuild.secondaryWeaponId)?.name ?? candidateBuild.secondaryWeaponId)
            : null,
          casterLevel: combatant.casterLevel,
          executableSpellIds: combatant.spells.map((s) => s.id),
          spellSlots: combatant.spellSlots
            .filter((s) => s.max > 0)
            .map((s) => ({ level: s.level, max: s.max })),
          classSummary: formatClassSummaryPt(candidateBuild),
          tacticalRole:
            blueprint.role ??
            (combatant.casterLevel > 0 ? "caster" : summary.weapon.kind === "ranged" ? "archer" : "soldier"),
          tokenId: candidateBuild.tokenId ?? defaultTokenForClass(candidateBuild.classId),
          ...(summary.canonicalHp !== undefined ? { canonicalHp: summary.canonicalHp } : {}),
          ...(summary.hpDivergence !== undefined ? { hpDivergence: summary.hpDivergence } : {}),
          ...(druidWildShapeUsesPerDay(classLevelOf(candidateBuild, "druid")) > 0
            ? { druidWildShapePerDay: druidWildShapeUsesPerDay(classLevelOf(candidateBuild, "druid")) }
            : {}),
        },
    budget: {
      budgetGp: totalWealthBudgetCp / 100,
      spentGp: totalSpentCp / 100,
      remainingGp: Math.max(0, totalWealthBudgetCp - totalSpentCp) / 100,
      budgetCp: totalWealthBudgetCp,
      spentCp: totalSpentCp,
      remainingCp: Math.max(0, totalWealthBudgetCp - totalSpentCp),
    },
    errors: [],
    warnings,
    supportBreakdown,
    ...(legacyReconciliation ? { legacyReconciliation } : {}),
  };
}

export function formatCharacterPreviewText(
  result: CompiledCharacterResult,
  label = "Prévia da ficha",
): string {
  if (!result.valid || !result.build || !result.summary) {
    const errLines = result.errors.map(
      (e) => `- [${e.field}] ${e.message}${e.suggestion ? ` (Sugestão: ${e.suggestion})` : ""}`,
    );
    return `${label} INVÁLIDA:\n${errLines.join("\n")}`;
  }

  const b = result.build;
  const s = result.summary;
  if (!result.combatantSmoke) {
    return [
      `${label} (RASCUNHO LEGADO INCOMPLETO — não executável em combate) — ${b.name}: ${s.race.name}, ${formatClassSummaryPt(b)} (${b.alignment})`,
      `PV ${s.hp} (calculado ${s.calculatedHp}) · CA ${s.ac} · BBA +${s.bab} · Resistências Fort ${s.saves.fort} / Ref ${s.saves.ref} / Von ${s.saves.will}`,
      ...(result.warnings.length > 0 ? [`Pendências/Avisos: ${result.warnings.join(" | ")}`] : []),
    ].join("\n");
  }
  const c = result.combatantSmoke;
  const lines = [
    `${label} (${result.status}) — ${b.name}: ${s.race.name}, ${c.classSummary} (${b.alignment})`,
    `PV ${c.hp} · CA ${c.ac} (Toque ${c.touchAc} / Surpreso ${c.flatFootedAc}) · BBA +${c.bab} · Inic ${c.initiative >= 0 ? `+${c.initiative}` : c.initiative} · Desl ${c.speed} pés`,
    `Resistências: Fort ${c.saves.fort >= 0 ? `+${c.saves.fort}` : c.saves.fort} · Ref ${c.saves.ref >= 0 ? `+${c.saves.ref}` : c.saves.ref} · Von ${c.saves.will >= 0 ? `+${c.saves.will}` : c.saves.will}`,
    `Atributos finais: FOR ${s.scores.str} · DES ${s.scores.dex} · CON ${s.scores.con} · INT ${s.scores.int} · SAB ${s.scores.wis} · CAR ${s.scores.cha} (${
      b.abilityMethod === "gm-legacy-import"
        ? `importação legada GM: ${b.legacyImport?.abilityPolicy ?? "legacy-declared"}`
        : b.abilityMethod === "rolled-4d6"
          ? "rolagem 4d6"
          : `compra ${b.pointBuyBudget ?? 25} pts`
    })`,
    `Ataque principal: ${c.primaryAttack.name} (${c.primaryAttack.attackBonus >= 0 ? `+${c.primaryAttack.attackBonus}` : c.primaryAttack.attackBonus}, ${c.primaryAttack.damage}${c.primaryAttack.damageBonus >= 0 ? `+${c.primaryAttack.damageBonus}` : c.primaryAttack.damageBonus})`,
    `Defesas: ${s.armorLabel}${s.shield.id !== "none" ? ` + ${s.shieldLabel}` : ""}${c.secondaryWeapon ? ` · Secundária: ${c.secondaryWeapon}` : ""}`,
    `Talentos (${b.feats.length}): ${b.feats.map((id) => getFeat(id).name).join(", ")}`,
    `Token: ${c.tokenId} · Seed: ${result.seed} · previewHash: ${result.previewHash?.slice(0, 16)}…`,
  ];
  if (result.budget) {
    lines.push(
      `Equipamento: ${result.budget.spentGp.toFixed(0)} / ${result.budget.budgetGp.toFixed(0)} PO (troco ${result.budget.remainingGp.toFixed(0)} PO)`,
    );
  }
  if (result.supportBreakdown.unsupported.length > 0) {
    lines.push(
      `Não suportado no motor: ${result.supportBreakdown.unsupported.map((u) => `${u.name} (${u.note})`).join("; ")}`,
    );
  }
  if (result.warnings.length > 0) {
    lines.push(`Avisos: ${result.warnings.join(" | ")}`);
  }
  return lines.join("\n");
}
