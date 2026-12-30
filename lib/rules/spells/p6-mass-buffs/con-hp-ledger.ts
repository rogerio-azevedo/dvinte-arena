import { effectiveAbilityBreakdown } from "../../ability-breakdown";
import { hasCondition, syncVitalConditions } from "../../conditions";
import { isInstantaneousOrExpiredEffect, P6_MASS_CON_EFFECT_ID, p6ConHpReceipts } from "../../effect-duration";
import type { ActiveEffect, Combatant } from "../../types";

/** Reconcile exactly the real HP attributable to active Mass Bear's Endurance,
 * independently of equally strong overlapping casts.  Receipts are persisted on
 * a live occurrence, not counted as temporary HP.  No other spell owns this pool.
 * `removed` must be the batch already removed by the canonical host. */
export function reconcileMassConHp(target: Combatant, removed: readonly ActiveEffect[] = []): number {
  const effects = target.activeEffects ?? [];
  const previous = p6ConHpReceipts([...effects, ...removed]);
  const active = effects.filter(e => e.effectSpecId === P6_MASS_CON_EFFECT_ID && !isInstantaneousOrExpiredEffect(e));
  if (active.length === 0 && previous === 0) return 0;
  const allCon = effectiveAbilityBreakdown({
    ...target,
    activeEffects: effects.filter(e => e.effectSpecId !== P6_MASS_CON_EFFECT_ID || !isInstantaneousOrExpiredEffect(e)),
  }, "con", { ignoreAbilityLoss: true });
  const withoutMass = effectiveAbilityBreakdown({
    ...target,
    activeEffects: effects.filter(e => e.effectSpecId !== P6_MASS_CON_EFFECT_ID),
  }, "con", { ignoreAbilityLoss: true });
  const hd = Math.max(1, Math.floor(target.hitDiceCount ?? target.level ?? 1));
  const dead = hasCondition(target, "dead");
  const desired = active.length && !dead && allCon.score !== null && withoutMass.score !== null
    ? Math.max(0, allCon.modifier - withoutMass.modifier) * hd
    : 0;
  // Prefer the existing owner of the receipt to avoid needless instance churn.
  const owner = active.find(e => (e.conBonusHpGranted ?? 0) > 0) ?? active[0];
  target.activeEffects = effects.map(e => {
    if (e.effectSpecId !== P6_MASS_CON_EFFECT_ID) return e;
    const rest = { ...e };
    delete rest.conBonusHpGranted;
    return e.id === owner?.id && desired > 0 ? { ...rest, conBonusHpGranted: desired } : rest;
  });
  const delta = desired - previous;
  if (delta !== 0) {
    target.maxHp = Math.max(1, target.maxHp + delta);
    if (!dead) {
      target.hp = Math.min(target.maxHp, target.hp + delta);
      syncVitalConditions(target);
    }
  }
  return delta;
}
