import type { Combatant, CombatPreparedSpellEntry } from "../types";
import { getSpell } from "./catalog";
import { effectiveAbilityScore } from "../combat/maneuvers";

export const CLERIC_SINGLE_CURES = ["cure-light-wounds", "cure-moderate-wounds", "cure-serious-wounds", "cure-critical-wounds"] as const;

export function isLivingCureTarget(target: Combatant): boolean {
  return !target.undead && !target.construct &&
    !/\b(?:undead|construct|deathless)\b/i.test(target.creatureType ?? "") &&
    !target.conditions.includes("dead") && target.hp > -10;
}

/** SRD 3.5 cleric spontaneous cure: lose a specific normal prepared slot equal to or
 * above the cure's native cleric circle. P0 only living-target single touch cures;
 * no metamagic/Anyspell/domain or unknown/manual prepared entries. */
export function resolveClericCureConversion(actor: Combatant, cureId: string, entryId: string | undefined): CombatPreparedSpellEntry | undefined {
  if (!actor.clericCureConversionEnabled || actor.turnUndeadMode !== "turn" || !entryId ||
      !(CLERIC_SINGLE_CURES as readonly string[]).includes(cureId)) return undefined;
  const progression=actor.casterProgressions?.find(p=>p.listId==="cleric" && p.caster==="divine" && p.casting==="prepared");
  const entry=actor.preparedEntries?.find(e=>e.entryId===entryId);
  if (!progression || !entry || entry.progressionId!==progression.listId || entry.spent || !entry.executable ||
      entry.domainRestricted || entry.viaAnyspell || entry.preparedMetamagic) return undefined;
  const targetCircle=getSpell(cureId).levelsByList?.cleric;
  if (targetCircle===undefined || targetCircle<1 || targetCircle>4 || !Number.isInteger(entry.circle) ||
      entry.circle<targetCircle || entry.circle>progression.maxUnlockedCircle || entry.circle>9 ||
      effectiveAbilityScore(actor, progression.spellAbility)<10+targetCircle) return undefined;
  return entry;
}
