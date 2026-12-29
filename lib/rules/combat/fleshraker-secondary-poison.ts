/** MM III pp. 40–41 (primary photos supplied by the GM), DMG poison timing.
 * Pilot is isolated training only. Each genuine injury carries an independent
 * Fortitude DC frozen at the exposure and a second 1d6 Dex save in ten rounds,
 * including injuries whose initial save succeeded. No cross-encounter carry. */
import type { ActiveEffect, Combatant, CombatState } from "../types";
import { isFleshrakerMm3Actor } from "./fleshraker";
import { applyActiveEffect, hasCondition } from "../conditions";

export const FLESHRAKER_SECONDARY_POISON_ID = "fleshraker-poison-secondary";
export const FLESHRAKER_SECONDARY_POISON_LABEL = "Veneno de Fleshraker (secundário)";
const PREFIX = "poison:fleshraker-secondary:";

/** A new encounter in isolated training starts fresh. Never transplant a dose
 * or an initiative anchor to another combat or legacy host. */
export function clearFleshrakerTrainingDosesAtFreshEncounter(combatants: Combatant[]): void {
  for (const unit of combatants) if (unit.activeEffects?.some(e => e.effectSpecId.startsWith(PREFIX))) {
    unit.activeEffects = unit.activeEffects.filter(e => !e.effectSpecId.startsWith(PREFIX));
  }
}

export function recordFleshrakerSecondaryPoisonDose(state: CombatState, source: Combatant, target: Combatant, attackId: string, dc: number): void {
  if (state.fleshrakerPoisonPractice !== true || !isFleshrakerMm3Actor(state, source) ||
      !["claw-left", "claw-right", "tail"].includes(attackId) || !Number.isSafeInteger(dc) || dc <= 0 ||
      !state.initiative[state.turnIndex] || state.status !== "active") return;
  // One independent effect per source hit. The normal condition clock skips
  // target-turn decrement; the exact exposure initiative cursor drives dosing.
  // The poison: prefix deliberately shares the existing purge rules of Heal,
  // Heal Mass and Neutralize Poison, even after the INITIAL save passed.
  const id = `fleshraker-dose-${state.round}-${state.turnIndex}-${state.log.length}-${(target.activeEffects ?? []).length}`;
  const dose: ActiveEffect = {
    id, effectSpecId: `${PREFIX}${id}`, appliedRound: state.round, sourceActorId: source.id,
    durationKind: "rounds", durationRounds: 10, remainingRounds: 10, durationSeconds: 60, remainingSeconds: 60,
    conditions: [], dc, label: FLESHRAKER_SECONDARY_POISON_LABEL, dispellable: false,
    conditionClock: { version: "condition-clock-v1", mode: "manual", casterActorId: source.id, castActionId: id },
    fleshrakerPoisonExposureTurnIndex: state.turnIndex,
  };
  applyActiveEffect(target, dose);
}

/** Settles an exposure once at its actual initiative cursor in round N+10.
 * Remove BEFORE roll/enqueue; durable pending request takes over on reload.
 * Source may have died/reverted: neither circumstance retroactively ends dose. */
export function takeDueFleshrakerSecondaryPoisonDose(state: CombatState): { target: Combatant; sourceActorId: string; dc: number } | null {
  if (state.fleshrakerPoisonPractice !== true || state.status !== "active") return null;
  for (const target of state.combatants) {
    const effects = target.activeEffects ?? [];
    for (let i = 0; i < effects.length; i++) {
      const dose = effects[i]!;
      if (!dose.effectSpecId.startsWith(PREFIX)) continue;
      const exposure = dose.fleshrakerPoisonExposureTurnIndex;
      const valid = Number.isSafeInteger(exposure) && exposure! >= 0 && exposure! < state.initiative.length &&
        Number.isSafeInteger(dose.appliedRound) && dose.appliedRound > 0 && dose.appliedRound <= state.round &&
        Number.isSafeInteger(dose.dc) && dose.dc! > 0 && Boolean(dose.sourceActorId) &&
        dose.conditionClock?.mode === "manual" && dose.conditionClock.castActionId === dose.id;
      const dead = target.hp <= -10 || hasCondition(target, "dead") || (target.kind === "monster" && target.hp <= 0 && !target.companionMeta);
      if (!valid || dead) { effects.splice(i--, 1); continue; }
      const elapsed = Math.max(0, state.round - dose.appliedRound - (state.turnIndex < exposure! ? 1 : 0));
      if (elapsed < 10) {
        dose.remainingRounds = 10 - elapsed;
        dose.remainingSeconds = dose.remainingRounds * 6;
        continue;
      }
      effects.splice(i, 1);
      return { target, sourceActorId: dose.sourceActorId!, dc: dose.dc! };
    }
  }
  return null;
}
