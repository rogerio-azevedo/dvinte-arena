import { resolveSavingThrow, type SaveContext } from "../checks";
import { applyActiveEffect } from "../conditions";
import type { Rng } from "../dice";
import type { RollContinuation, CanonicalRollResult } from "../interactive-rolls/types";
import type { CombatState, Combatant, CombatEvent, SaveType } from "../types";

export const BRIMSTONE_BURN_SPEC = "invocation:brimstone-burn";
export function hasBrimstoneFlames(actor: Combatant): boolean {
  return (actor.activeEffects ?? []).some(e => e.effectSpecId === BRIMSTONE_BURN_SPEC &&
    (e.remainingRounds === null || (e.remainingRounds ?? 0) > 0));
}

/** Complete Arcane p.132: one 2d6 packet per victim per round, even with multiple sources.
 * Preserve source-specific receipts/duration; merely choose the longest remaining flame for the tick. */
export function brimstoneTickEffect(actor: Combatant) {
  return (actor.activeEffects ?? []).filter(e => e.effectSpecId === BRIMSTONE_BURN_SPEC &&
    (e.remainingRounds === null || (e.remainingRounds ?? 0) > 0))
    .reduce<NonNullable<Combatant["activeEffects"]>[number] | undefined>((longest, e) =>
      !longest || (e.remainingRounds ?? Infinity) > (longest.remainingRounds ?? Infinity) ? e : longest, undefined);
}

export function extinguishBrimstoneFlames(actor: Combatant): boolean {
  if (!hasBrimstoneFlames(actor)) return false;
  actor.activeEffects = (actor.activeEffects ?? []).filter(e => e.effectSpecId !== BRIMSTONE_BURN_SPEC);
  return true;
}

export type SavingEssenceId = "brimstone-blast" | "hellrime-blast" | "frightful-blast";
export interface GlaiveContinuation {
  penalties: number[];
  essenceId?: string;
  hellfire: boolean;
  payPerAttack: boolean;
}

export function isSavingEssence(id: string): id is SavingEssenceId {
  return id === "brimstone-blast" || id === "hellrime-blast" || id === "frightful-blast";
}

export function essenceSaveContext(id: SavingEssenceId): { saveType: SaveType; context: SaveContext } {
  switch (id) {
    case "brimstone-blast": return { saveType: "ref", context: {source: "ability", sourceLabel: "Rajada de Enxofre"} };
    case "hellrime-blast": return { saveType: "fort", context: {source: "ability", sourceLabel: "Rajada de Geada Infernal"} };
    case "frightful-blast": return { saveType: "will", context: {source: "ability", descriptor: "fear", sourceLabel: "Rajada Aterradora"} };
  }
}

/** Shared resolver for AI and deliberate P3 requests; no re-hit or resource debit. */
export function resolveEssenceSave(
  state: CombatState, target: Combatant,
  cont: Extract<RollContinuation, {kind: "warlock-essence-save"}>, rng: Rng,
  log: (state: CombatState, event: CombatEvent) => void,
): CanonicalRollResult {
  const { saveType, context } = essenceSaveContext(cont.essenceId);
  const save = resolveSavingThrow(rng, target, saveType, cont.dc, context,
    { actorId: cont.actorId, naturalAuto: true, rulesVersion: cont.rulesVersion, dynamic: true });
  const failed = !save.immune && !save.passed;
  let outcome = save.immune ? `é imune (${save.immuneReason})` : save.passed ? "resiste" : "falha";
  if (failed) {
    const common = {rulesVersion: cont.rulesVersion, sourceActorId: cont.actorId, appliedRound: state.round, dc: cont.dc};
    switch (cont.essenceId) {
      case "brimstone-blast":
        applyActiveEffect(target, {...common, id: `brimstone-${cont.actorId}-${state.round}-${state.log.length}`,
          effectSpecId: BRIMSTONE_BURN_SPEC, durationRounds: cont.dotRounds, remainingRounds: cont.dotRounds,
          conditions: [], label: "Chamas de Enxofre", dotDamageDice: "2d6", dotDamageType: "fire"});
        outcome = `pega fogo (2d6 fogo/rodada por ${cont.dotRounds} rodada(s))`;
        break;
      case "hellrime-blast":
        applyActiveEffect(target, {...common, id: `hellrime-${cont.actorId}-${state.round}-${state.log.length}`,
          effectSpecId: "invocation:hellrime-dex-penalty", durationRounds: 100, remainingRounds: 100,
          conditions: [], label: "Geada Infernal (−4 DES)", abilityBonus: {dex: -4}});
        outcome = "sofre −4 em Destreza por 10 min";
        break;
      case "frightful-blast":
        applyActiveEffect(target, {...common, id: `frightful-${cont.actorId}-${state.round}-${state.log.length}`,
          effectSpecId: "invocation:frightful-shaken", durationRounds: 10, remainingRounds: 10,
          conditions: ["shaken"], label: "Rajada Aterradora (Abalado)"});
        outcome = "fica abalado por 10 rodadas";
        break;
    }
  }
  const summaryPt = `${target.name} ${outcome} contra ${context.sourceLabel} (${saveType === "ref" ? "Ref" : saveType === "fort" ? "Fort" : "Von"} ${save.total} vs CD ${cont.dc}).`;
  log(state, { type: "save", actorId: cont.actorId, targetId: target.id, saveType,
    dice: save.outcome.dice, bonus: save.bonus, dc: cont.dc, total: save.total,
    modifiers: save.modifiers, natural: save.natural, check: save.outcome, message: summaryPt });
  const natural = save.roll ?? 0;
  return {naturalRolls: [natural], natural, bonus: save.bonus, total: save.total, dc: cont.dc,
    passed: !failed, summaryPt, ...(save.natural === 20 ? {natural20: true} : save.natural === 1 ? {natural1: true} : {})};
}
