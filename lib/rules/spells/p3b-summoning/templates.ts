/**
 * SRD 3.5 Celestial and Fiendish creature templates + P3B host eligibility.
 * Never silently substitutes an untemplated base creature; manual variants
 * (Lemure, Satyr, Pixie, Grig, Celestial Charger) remain strictly manual.
 */
import { getMonster, isArenaMonsterId } from "@/lib/data/srd/monsters";
import type { MonsterDef } from "@/lib/data/srd/monster-def";
import type { Combatant, DamageType } from "@/lib/rules/types";
import {
  SUMMON_OPTIONS,
  spellTier,
  type Alignment,
  type Descriptor,
  type SummonOption,
  type SummonSpellId,
  type Template,
  type Tier,
} from "./catalog";

export type SummonSpellSource =
  | "cleric"
  | "druid"
  | "ranger"
  | "bard"
  | "sorcerer"
  | "wizard"
  | "blackguard"
  | "domain:animal"
  | "domain:law"
  | "domain:chaos"
  | "domain:good"
  | "domain:evil";

export type SummonCountMode = "one" | "d3" | "d4+1";

const SINGLE_CELL_SIZES = new Set(["fine", "diminutive", "tiny", "small", "medium"]);

/**
 * Parses SRD hit dice count from `MonsterDef.hitDice` (e.g. `"1d8+2 (6 hp)"`,
 * `"1/4 d8 (1 hp)"`, `"4d10+4 (26 hp)"`). Fractional HD (< 1) maps to 1 per
 * SRD 3.5 template tables (1-3 HD band, Smite minimum +1).
 */
export function parseMonsterHitDiceCount(hitDiceText: string | undefined): number | null {
  if (!hitDiceText) return null;
  const frac = hitDiceText.match(/^\s*(\d+)\s*\/\s*(\d+)\s*d\d+/i);
  if (frac) {
    const num = Number(frac[1]);
    const den = Number(frac[2]);
    if (!Number.isFinite(num) || !Number.isFinite(den) || num <= 0 || den <= 0) return null;
    return Math.max(1, Math.floor(num / den));
  }
  const whole = hitDiceText.match(/^\s*(\d+)\s*d\d+/i);
  if (!whole) return null;
  const count = Number(whole[1]);
  return Number.isSafeInteger(count) && count >= 1 ? count : null;
}

function templateResistanceValue(hd: number): 5 | 10 {
  return hd >= 8 ? 10 : 5;
}

function templateDrValue(hd: number): 0 | 5 | 10 {
  if (hd >= 12) return 10;
  if (hd >= 4) return 5;
  return 0;
}

function templateCrDelta(hd: number): 0 | 1 | 2 {
  if (hd >= 8) return 2;
  if (hd >= 4) return 1;
  return 0;
}

function templateResistanceTypes(template: Template): readonly DamageType[] {
  return template === "celestial" ? ["acid", "cold", "electricity"] : ["cold", "fire"];
}

function expectedTemplateName(baseName: string, template: Template): string {
  return `${baseName} ${template === "celestial" ? "celestial" : "infernal"}`;
}

function alignmentMatchesTemplate(alignment: Alignment, template: Template): boolean {
  return template === "celestial" ? alignment.endsWith("B") : alignment.endsWith("M");
}

function hasDarkvisionAtLeast60(combatant: Combatant, baseDef: MonsterDef): boolean {
  const match = baseDef.specialQualitiesText?.match(/darkvision\s+(\d+)\s*ft/i);
  if (match && Number(match[1]) >= 60) return true;
  return Boolean(
    combatant.activeEffects?.some(
      (e) => e.effectSpecId.toLowerCase() === "darkvision" && (e.remainingRounds ?? 0) > 0,
    ),
  );
}

/**
 * Applies the official SRD 3.5 Celestial or Fiendish template to a freshly
 * built combatant. Returns `null` if HD or alignment metadata cannot be
 * verified, so a raw untemplated animal can never slip through.
 */
export function applySrdSummonTemplate(
  combatant: Combatant,
  template: Template,
  baseDef: MonsterDef,
  alignment: Alignment,
): Combatant | null {
  if (template !== "celestial" && template !== "fiendish") return null;
  if (!alignmentMatchesTemplate(alignment, template)) return null;
  const hd = parseMonsterHitDiceCount(baseDef.hitDice);
  if (hd === null) return null;

  const next = structuredClone(combatant);
  next.name = expectedTemplateName(baseDef.name, template);
  next.alignment = alignment;
  if (baseDef.type === "Animal" || baseDef.type === "Vermin") {
    next.creatureType = "Magical Beast";
  }
  const minInt = Math.max(3, next.abilities.int);
  next.abilities = { ...next.abilities, int: minInt };
  next.intelligence = Math.max(3, next.intelligence ?? minInt);

  const resValue = templateResistanceValue(hd);
  const resistances: Partial<Record<DamageType, number>> = { ...(next.damageResistances ?? {}) };
  for (const energy of templateResistanceTypes(template)) {
    resistances[energy] = Math.max(resistances[energy] ?? 0, resValue);
  }
  next.damageResistances = resistances;

  const drValue = templateDrValue(hd);
  if (drValue > (next.damageReduction ?? 0)) {
    next.damageReduction = drValue;
    next.damageReductionBypass = "magic";
  }

  next.spellResistance = Math.max(next.spellResistance ?? 0, Math.min(25, hd + 5));
  next.cr = baseDef.cr + templateCrDelta(hd);

  const effects = [...(next.activeEffects ?? [])];
  if (!hasDarkvisionAtLeast60(next, baseDef)) {
    effects.push({
      id: `template:darkvision:${next.id}`,
      effectSpecId: "darkvision",
      appliedRound: 0,
      remainingRounds: 9999,
      conditions: [],
      label: "Visão no escuro 18 m (template)",
    });
  }
  const smiteBonus = Math.min(20, hd);
  const smiteSpecId = template === "celestial" ? "template:celestial-smite" : "template:fiendish-smite";
  if (!effects.some((e) => e.effectSpecId === smiteSpecId)) {
    effects.push({
      id: `${smiteSpecId}:${next.id}`,
      effectSpecId: smiteSpecId,
      appliedRound: 0,
      remainingRounds: 9999,
      conditions: [],
      label:
        template === "celestial"
          ? `Destruir o Mal 1/dia (+${smiteBonus} dano)`
          : `Destruir o Bem 1/dia (+${smiteBonus} dano)`,
    });
  }
  next.activeEffects = effects;
  return next;
}

/**
 * Post-condition verifier ensuring every SRD template trait was faithfully
 * applied before admitting the temporary creature into combat state.
 */
export function verifySrdSummonTemplateApplied(
  combatant: Combatant,
  template: Template,
  baseDef: MonsterDef,
  alignment: Alignment,
): boolean {
  const hd = parseMonsterHitDiceCount(baseDef.hitDice);
  if (hd === null || !alignmentMatchesTemplate(alignment, template)) return false;
  if (combatant.name !== expectedTemplateName(baseDef.name, template)) return false;
  if (combatant.alignment !== alignment) return false;
  if (
    (baseDef.type === "Animal" || baseDef.type === "Vermin") &&
    combatant.creatureType !== "Magical Beast"
  ) {
    return false;
  }
  if (combatant.abilities.int < 3 || (combatant.intelligence ?? 0) < 3) return false;

  const expectedRes = templateResistanceValue(hd);
  for (const energy of templateResistanceTypes(template)) {
    if ((combatant.damageResistances?.[energy] ?? 0) < expectedRes) return false;
  }
  const expectedDr = templateDrValue(hd);
  if (expectedDr > 0 && (combatant.damageReduction ?? 0) < expectedDr) return false;
  if ((combatant.spellResistance ?? 0) < Math.min(25, hd + 5)) return false;
  if (!hasDarkvisionAtLeast60(combatant, baseDef)) return false;
  const smiteSpecId = template === "celestial" ? "template:celestial-smite" : "template:fiendish-smite";
  if (!combatant.activeEffects?.some((e) => e.effectSpecId === smiteSpecId)) return false;
  return true;
}

/**
 * Conservative dry/flat single-cell eligibility for P3B host execution:
 * - No manual variants (Lemure, Satyr, Pixie, Grig, Celestial Charger)
 * - No aquatic-only creatures on dry ground
 * - No fly-only creatures without 3D vertical geometry
 * - No multi-cell (Large+) footprints on single-cell flat pilot
 * - No `archetype === "caster"` monsters (whose builder injects synthetic spells)
 * - Templates require explicit `allowTemplates: true` and valid HD metadata
 */
export function isSummonOptionDryFlatEligible(
  option: SummonOption,
  opts: { allowTemplates?: boolean } = {},
): boolean {
  if (option.variantManual || !option.baseMonsterId || !isArenaMonsterId(option.baseMonsterId)) {
    return false;
  }
  if (option.aquaticOnly) return false;
  const def = getMonster(option.baseMonsterId);
  if (
    def.aquatic ||
    def.undead ||
    def.construct ||
    def.swarm ||
    def.flyOnly ||
    def.archetype === "caster" ||
    !SINGLE_CELL_SIZES.has(def.size)
  ) {
    return false;
  }
  if (option.template) {
    if (!opts.allowTemplates) return false;
    return parseMonsterHitDiceCount(def.hitDice) !== null;
  }
  return true;
}

export function summonOptionLabelPt(option: SummonOption): string {
  if (!option.baseMonsterId || !isArenaMonsterId(option.baseMonsterId)) return option.key;
  const baseName = getMonster(option.baseMonsterId).name;
  return option.template ? expectedTemplateName(baseName, option.template) : baseName;
}

export function summonCountForTiers(spellTierValue: Tier, optionTier: Tier): SummonCountMode | null {
  const delta = spellTierValue - optionTier;
  if (delta === 0) return "one";
  if (delta === 1) return "d3";
  if (delta >= 2) return "d4+1";
  return null;
}

function opposesAlignment(a: Alignment, d: Descriptor): boolean {
  return (
    (d === "good" && a.endsWith("M")) ||
    (d === "evil" && a.endsWith("B")) ||
    (d === "law" && a.startsWith("C")) ||
    (d === "chaos" && a.startsWith("L"))
  );
}

function matchesAlignment(a: Alignment, d: Descriptor): boolean {
  return (
    (d === "law" && a.startsWith("L")) ||
    (d === "chaos" && a.startsWith("C")) ||
    (d === "good" && a.endsWith("B")) ||
    (d === "evil" && a.endsWith("M"))
  );
}

export function isSpellSourceLegalForSummon(
  spellId: SummonSpellId,
  spellSource: SummonSpellSource,
): boolean {
  const spell = spellTier(spellId);
  if (!spell) return false;
  const allowed: SummonSpellSource[] =
    spell.family === "monster"
      ? [
          "cleric",
          "sorcerer",
          "wizard",
          ...(spell.tier <= 6 ? (["bard"] as const) : []),
          ...(spell.tier <= 4 ? (["blackguard"] as const) : []),
          ...(spell.tier === 9
            ? (["domain:law", "domain:chaos", "domain:good", "domain:evil"] as const)
            : []),
        ]
      : [
          "druid",
          ...(spell.tier <= 4 ? (["ranger"] as const) : []),
          ...(spell.tier === 4 || spell.tier === 8 ? (["domain:animal"] as const) : []),
        ];
  return allowed.includes(spellSource);
}

export interface LegalSummonOptionOffer {
  readonly option: Readonly<SummonOption>;
  readonly count: SummonCountMode;
  readonly labelPt: string;
}

/**
 * Lists strictly legal options for a verified spell + source + caster alignment.
 * Mirrors `planSummonStart` rules so UI/host offers never suggest illegal
 * opposed-alignment, Blackguard non-evil, non-Animal domain, or manual entries.
 */
export function listLegalSummonOptions(input: {
  spellId: SummonSpellId;
  spellSource: SummonSpellSource;
  casterAlignment?: Alignment;
  deityAlignment?: Alignment;
  divineNoDeity?: boolean;
  allowTemplates?: boolean;
  dryFlatOnly?: boolean;
}): LegalSummonOptionOffer[] {
  const spell = spellTier(input.spellId);
  if (!spell || !isSpellSourceLegalForSummon(input.spellId, input.spellSource)) return [];

  const divineRestricted =
    input.spellSource === "cleric" ||
    input.spellSource === "druid" ||
    input.spellSource.startsWith("domain:");
  if (divineRestricted && (!input.casterAlignment || (!input.deityAlignment && !input.divineNoDeity))) {
    return [];
  }
  const alignmentDomain =
    input.spellSource.startsWith("domain:") && input.spellSource !== "domain:animal"
      ? (input.spellSource.slice(7) as Descriptor)
      : null;
  if (
    alignmentDomain &&
    (!input.casterAlignment ||
      !matchesAlignment(input.casterAlignment, alignmentDomain) ||
      (input.deityAlignment && !matchesAlignment(input.deityAlignment, alignmentDomain)))
  ) {
    return [];
  }

  const offers: LegalSummonOptionOffer[] = [];
  for (const option of SUMMON_OPTIONS) {
    if (option.family !== spell.family || option.tier > spell.tier) continue;
    const count = summonCountForTiers(spell.tier, option.tier);
    if (!count) continue;
    if (input.spellSource === "blackguard" && !option.descriptors.includes("evil")) continue;
    if (alignmentDomain && !option.descriptors.includes(alignmentDomain)) continue;
    if (
      divineRestricted &&
      option.descriptors.some(
        (d) =>
          opposesAlignment(input.casterAlignment!, d) ||
          (input.deityAlignment && opposesAlignment(input.deityAlignment, d)),
      )
    ) {
      continue;
    }
    if (option.variantManual || !option.baseMonsterId || !isArenaMonsterId(option.baseMonsterId)) {
      continue;
    }
    if (option.template && !input.allowTemplates) continue;
    if (input.spellSource === "domain:animal" && getMonster(option.baseMonsterId).type !== "Animal") {
      continue;
    }
    if (input.dryFlatOnly && !isSummonOptionDryFlatEligible(option, { allowTemplates: input.allowTemplates })) {
      continue;
    }
    offers.push({ option, count, labelPt: summonOptionLabelPt(option) });
  }
  return offers;
}
