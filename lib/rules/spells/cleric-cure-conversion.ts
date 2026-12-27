import type { Combatant, CombatPreparedSpellEntry } from "../types";
import { getSpell } from "./catalog";
import { effectiveAbilityScore } from "../combat/maneuvers";

export const CLERIC_SINGLE_CURES = ["cure-light-wounds", "cure-moderate-wounds", "cure-serious-wounds", "cure-critical-wounds"] as const;
export const CLERIC_MASS_CURES = ["cure-light-wounds-mass", "cure-moderate-wounds-mass", "cure-serious-wounds-mass", "cure-critical-wounds-mass"] as const;
export const CLERIC_SPONTANEOUS_CURES = [...CLERIC_SINGLE_CURES, ...CLERIC_MASS_CURES] as const;

export const CLERIC_SINGLE_INFLICTS = ["inflict-light-wounds", "inflict-moderate-wounds", "inflict-serious-wounds", "inflict-critical-wounds"] as const;
export const CLERIC_MASS_INFLICTS = ["inflict-light-wounds-mass", "inflict-moderate-wounds-mass", "inflict-serious-wounds-mass", "inflict-critical-wounds-mass"] as const;
export const CLERIC_SPONTANEOUS_INFLICTS = [...CLERIC_SINGLE_INFLICTS, ...CLERIC_MASS_INFLICTS] as const;

export function isLivingCureTarget(target: Combatant): boolean {
  return !target.undead && !target.construct &&
    !/\b(?:undead|construct|deathless)\b/i.test(target.creatureType ?? "") &&
    !target.conditions.includes("dead") && target.hp > -10;
}

/** SRD 3.5 cleric spontaneous cure: lose a specific normal prepared slot equal to or
 * above the cure's native cleric circle. Covers single touch cures (1st-4th) and mass
 * cure spells (5th-8th); never Heal/Mass Heal, metamagic, Anyspell, domain, or non-executable entries. */
export function resolveClericCureConversion(actor: Combatant, cureId: string, entryId: string | undefined): CombatPreparedSpellEntry | undefined {
  if (!actor.clericCureConversionEnabled || actor.turnUndeadMode !== "turn" || !entryId ||
      !(CLERIC_SPONTANEOUS_CURES as readonly string[]).includes(cureId)) return undefined;
  const progression=actor.casterProgressions?.find(p=>p.listId==="cleric" && p.caster==="divine" && p.casting==="prepared");
  const entry=actor.preparedEntries?.find(e=>e.entryId===entryId);
  if (!progression || !entry || entry.progressionId!==progression.listId || entry.spent || !entry.executable ||
      entry.domainRestricted || entry.viaAnyspell || entry.preparedMetamagic) return undefined;
  const targetCircle=getSpell(cureId).levelsByList?.cleric;
  if (targetCircle===undefined || targetCircle<1 || targetCircle>8 || !Number.isInteger(entry.circle) ||
      entry.circle<targetCircle || entry.circle>progression.maxUnlockedCircle || entry.circle>9 ||
      effectiveAbilityScore(actor, progression.spellAbility)<10+targetCircle) return undefined;
  return entry;
}

/** SRD 3.5 cleric spontaneous inflict: strictly for clerics who rebuke/command undead
 * (`turnUndeadMode === "rebuke"` and non-Good alignment). Sacrifices a specific normal
 * prepared cleric slot equal to or above the inflict spell's native circle (1st-4th single
 * touch inflicts and 5th-8th mass inflicts); never domain, Anyspell, metamagic, or non-executable entries. */
export function resolveClericInflictConversion(actor: Combatant, inflictId: string, entryId: string | undefined): CombatPreparedSpellEntry | undefined {
  if (!actor.clericInflictConversionEnabled || actor.turnUndeadMode !== "rebuke" ||
      actor.alignment?.endsWith("B") || !entryId ||
      !(CLERIC_SPONTANEOUS_INFLICTS as readonly string[]).includes(inflictId)) return undefined;
  const progression = actor.casterProgressions?.find(p => p.listId === "cleric" && p.caster === "divine" && p.casting === "prepared");
  const entry = actor.preparedEntries?.find(e => e.entryId === entryId);
  if (!progression || !entry || entry.progressionId !== progression.listId || entry.spent || !entry.executable ||
      entry.domainRestricted || entry.viaAnyspell || entry.preparedMetamagic) return undefined;
  const targetCircle = getSpell(inflictId).levelsByList?.cleric;
  if (targetCircle === undefined || targetCircle < 1 || targetCircle > 8 || !Number.isInteger(entry.circle) ||
      entry.circle < targetCircle || entry.circle > progression.maxUnlockedCircle || entry.circle > 9 ||
      effectiveAbilityScore(actor, progression.spellAbility) < 10 + targetCircle) return undefined;
  return entry;
}
