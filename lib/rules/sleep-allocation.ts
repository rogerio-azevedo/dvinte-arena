import { hasCondition, removeCondition, syncVitalConditions } from "./conditions";
import { immunityReasonForSave } from "./checks";
import { combatDistanceFeet, hasCombatantLineOfEffect } from "./terrain";
import type { Combatant, CombatState } from "./types";

/** Raw SRD dice only, including fractional and multiclass dice; never infer from HP/CR. */
export function parseSrdHitDiceCount(text?: string): number | undefined {
  const expression = text?.split("(")[0]?.trim();
  if (!expression || !/^\d+(?:\s*\/\s*\d+)?\s*d\d+/i.test(expression)) return undefined;
  let total = 0;
  for (const term of expression.matchAll(/(\d+)(?:\s*\/\s*(\d+))?\s*d\d+/gi)) {
    const denominator = term[2] ? Number(term[2]) : 1;
    if (denominator <= 0) return undefined;
    total += Number(term[1]) / denominator;
  }
  return Number.isFinite(total) && total > 0 ? total : undefined;
}

export function usesSrdSleepAllocation(state: CombatState): boolean {
  return state.sleepAllocationVersion === "srd-hd-v1" || state.sleepAllocationVersion === "srd-hd-wake-v2";
}

/** Distinguish the new awakening rules from encounters already saved with v1. */
export function usesSrdSleepWake(state: CombatState): boolean {
  return state.sleepAllocationVersion === "srd-hd-wake-v2";
}

export function hasMagicalSleep(target: Combatant): boolean {
  return hasCondition(target, "sleeping") && !!target.activeEffects?.some(effect =>
    effect.effectSpecId === "spell:sleep" && effect.conditions.includes("sleeping"),
  );
}

/** Remove only magical Sleep sources; preserve other conditions and actual unconsciousness. */
export function awakenMagicalSleep(target: Combatant): boolean {
  if (!hasMagicalSleep(target) || hasCondition(target, "dead")) return false;
  target.activeEffects = (target.activeEffects ?? []).filter(e =>
    !(e.effectSpecId === "spell:sleep" && e.conditions.includes("sleeping")),
  );
  const remaining = new Set(target.activeEffects.flatMap(e => e.conditions));
  if (!remaining.has("sleeping")) removeCondition(target, "sleeping");
  syncVitalConditions(target);
  // syncVitalConditions may remove unconscious on a healthy creature, but a
  // different continuing magical effect can still sustain it.
  if (remaining.has("unconscious") && !target.conditions.includes("unconscious")) {
    target.conditions.push("unconscious");
  }
  return true;
}

/** Additional type-trait immunity; does not rewrite the generic checks-v3 behavior for old saves. */
export function srdSleepImmunity(target: Combatant): string | undefined {
  const type = (target.creatureType ?? "").toLowerCase();
  if (/\bdragon\b/.test(type)) return "dragão imune a sono mágico";
  if (/\b(ooze|plant|vermin)\b/.test(type)) return "tipo de criatura imune a efeitos mentais";
  return immunityReasonForSave(target, { source: "spell", school: "enchantment", descriptor: "sleep" }) ?? undefined;
}

/**
 * Fixed allocation before any dice, by actual HD then distance from the origin.
 * Explicit non-targets are excluded; other immunity and saves apply AFTER selection,
 * without retargeting. Ally creatures are not magically exempt.
 * If a creature's HD is genuinely unknown, the engine does not guess from PV or CR.
 */
export function allocateSleepTargets(
  state: CombatState,
  focus: Combatant,
  budget = 4,
  radiusFeet = 10,
  allowedIds?: ReadonlySet<string>,
): Combatant[] {
  const candidates = state.combatants.filter((c) => {
    if (allowedIds && !allowedIds.has(c.id)) return false;
    const type = (c.creatureType ?? "").toLowerCase();
    return c.hp > 0 && !hasCondition(c, "dead") && !hasCondition(c, "unconscious")
      && !hasCondition(c, "sleeping") && !c.undead && !c.construct
      && !/\b(undead|construct)\b/.test(type)
      && typeof c.hitDiceCount === "number" && Number.isFinite(c.hitDiceCount) && c.hitDiceCount > 0
      && combatDistanceFeet(state, focus, c) <= radiusFeet
      && hasCombatantLineOfEffect(state, focus, c);
  }).sort((a, b) => a.hitDiceCount! - b.hitDiceCount!
    || combatDistanceFeet(state, focus, a) - combatDistanceFeet(state, focus, b)
    || a.id.localeCompare(b.id));
  const selected: Combatant[] = [];
  for (const c of candidates) {
    if (c.hitDiceCount! > budget + 1e-9) break;
    budget -= c.hitDiceCount!;
    selected.push(c);
  }
  return selected;
}
