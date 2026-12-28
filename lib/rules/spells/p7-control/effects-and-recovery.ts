import { effectiveAbilityBreakdown } from "../../ability-breakdown";
import { hasCondition, removeCondition, syncVitalConditions } from "../../conditions";
import { EFFECT_ROUND_SECONDS } from "../../effect-duration";
import { activeNegativeLevels } from "../p1b-rules";
import { buildRepeatedSaveCheckSpec, canAttemptHoldRepeatedSave } from "../p2-rules";
import type {
  Ability,
  ActiveEffect,
  CheckSpec,
  Combatant,
  Condition,
} from "../../types";
import type {
  P7AbilityDamageProposal,
  P7AbilityPenaltyProposal,
  P7BestowCurseChoice,
  P7ChillTouchChargePool,
  P7ControlSpellSpec,
  P7DurationSchedule,
  P7NegativeLevelProposal,
  P7TempHpGrantProposal,
} from "./types";

export const P7_SECONDS_PER_HOUR = 3600;
export const P7_ROUNDS_PER_HOUR = P7_SECONDS_PER_HOUR / EFFECT_ROUND_SECONDS; // 600

/**
 * Calcula a agenda de duração SRD 3.5 (com suporte a Estender Magia quando elegível).
 */
export function buildP7DurationSchedule(
  spec: P7ControlSpellSpec,
  casterLevel: number,
  extended = false,
): P7DurationSchedule {
  const cl = Math.max(1, Math.floor(casterLevel));
  const mult = extended && spec.metamagic.extendEligible ? 2 : 1;

  switch (spec.duration.kind) {
    case "instantaneous":
      return {
        durationKind: "instantaneous",
        durationRounds: null,
        durationSeconds: null,
        extended: false,
        dispellable: false,
        dismissible: false,
        recoverySummaryPt: spec.duration.textPt,
      };
    case "permanent":
      return {
        durationKind: "permanent",
        durationRounds: null,
        durationSeconds: null,
        extended: false,
        dispellable: false,
        dismissible: false,
        recoverySummaryPt:
          "Permanente (não dissipável por Dissipar Magia; removível por Remover Maldição, Quebrar Encantamento, Dissipar Magia Maior, Desejo ou Milagre).",
      };
    case "instantaneous-with-timed-negative-levels": {
      const hours = Math.min(spec.duration.negativeLevelMaxHours ?? 15, cl);
      const rounds = hours * P7_ROUNDS_PER_HOUR;
      return {
        durationKind: "hours",
        durationRounds: rounds,
        durationSeconds: hours * P7_SECONDS_PER_HOUR,
        extended: false,
        dispellable: false,
        dismissible: false,
        recoverySummaryPt: `Níveis negativos duram ${hours} h (sem risco de dreno permanente; removíveis por Restauração). PV temporários em morto-vivo duram 1 h.`,
      };
    }
    case "rounds-per-cl":
    case "minutes-per-cl":
    case "ten-minutes-per-cl": {
      const baseRoundsPerCl = spec.duration.roundsPerCl ?? 1;
      const rounds = baseRoundsPerCl * cl * mult;
      return {
        durationKind: spec.duration.activeEffectDurationKind,
        durationRounds: rounds,
        durationSeconds: rounds * EFFECT_ROUND_SECONDS,
        extended: mult === 2,
        dispellable: spec.duration.dispellable,
        dismissible: spec.duration.dismissible,
        recoverySummaryPt: `${spec.duration.textPt}${mult === 2 ? " (Estendida ×2)" : ""}.`,
      };
    }
  }
}

/**
 * Contraste SRD 3.5 — PENALIDADE DE ATRIBUTO (piso estrito 1) vs DANO DE ATRIBUTO (pode zerar):
 * - Calcula valor efetivo após aplicar uma penalidade mágica com piso 1 (`touch-of-idiocy`, `bestow-curse`).
 * - Jamais reduz um atributo positivo abaixo de 1 (se o score atual já for >= 1).
 */
export function computeAbilityScoreAfterPenaltyFloor1(
  currentScore: number,
  penaltyMagnitude: number,
): { afterScore: number; effectiveDrop: number } {
  if (currentScore <= 0 || penaltyMagnitude <= 0) {
    return { afterScore: Math.max(0, currentScore), effectiveDrop: 0 };
  }
  const afterScore = Math.max(1, currentScore - Math.floor(penaltyMagnitude));
  return { afterScore, effectiveDrop: currentScore - afterScore };
}

/**
 * Avalia o impacto de `touch-of-idiocy` (ou `bestow-curse` em atributo mental) sobre a capacidade
 * de conjuração de um alvo (SRD 3.5: requer atributo >= `10 + círculo` para conjurar cada círculo).
 */
export function evaluateMentalPenaltySpellcastingImpact(
  target: Combatant,
  penalties: Partial<Record<Ability, number>>,
): {
  castingAbility: Ability;
  scoreBefore: number;
  scoreAfter: number;
  maxCastableSpellLevelAfter: number | null;
  blockedSpellCircles: number[];
} {
  const castingAbility = target.spellAbility;
  const scoreBefore = effectiveAbilityBreakdown(target, castingAbility).score ?? 10;
  const pen = Math.max(0, penalties[castingAbility] ?? 0);
  const { afterScore } = computeAbilityScoreAfterPenaltyFloor1(scoreBefore, pen);
  const maxCastable = afterScore >= 10 ? Math.min(9, afterScore - 10) : null;

  const knownCircles = new Set<number>();
  for (const slot of target.spellSlots ?? []) {
    if (slot.max > 0) knownCircles.add(slot.level);
  }
  for (const entry of target.preparedEntries ?? []) {
    if (!entry.spent) knownCircles.add(entry.circle);
  }

  const blockedSpellCircles = [...knownCircles]
    .filter((circle) => afterScore < 10 + circle)
    .sort((a, b) => a - b);

  return {
    castingAbility,
    scoreBefore,
    scoreAfter: afterScore,
    maxCastableSpellLevelAfter: maxCastable,
    blockedSpellCircles,
  };
}

/**
 * Resolve penalidade não-empilhável de `touch-of-idiocy` (1d6 em INT, SAB e CAR, piso 1).
 * Se o alvo já estiver sob `spell:touch-of-idiocy`, mantém a MAIOR penalidade (nunca soma).
 */
export function buildTouchOfIdiocyPenaltyProposal(
  target: Combatant,
  rolledPenalty: number,
): {
  proposal: P7AbilityPenaltyProposal;
  effectiveMagnitude: number;
  replacesEffectIds: string[];
} {
  const clampedRoll = Math.max(1, Math.min(6, Math.floor(rolledPenalty)));
  let existingMax = 0;
  const replacesEffectIds: string[] = [];
  for (const eff of target.activeEffects ?? []) {
    if (eff.effectSpecId === "spell:touch-of-idiocy") {
      replacesEffectIds.push(eff.id);
      const prevPen = Math.abs(eff.abilityBonus?.int ?? eff.abilityBonus?.wis ?? eff.abilityBonus?.cha ?? 0);
      if (prevPen > existingMax) existingMax = prevPen;
    }
  }
  const effectiveMagnitude = Math.max(existingMax, clampedRoll);
  const penalties: Partial<Record<Ability, number>> = {
    int: effectiveMagnitude,
    wis: effectiveMagnitude,
    cha: effectiveMagnitude,
  };
  const impact = evaluateMentalPenaltySpellcastingImpact(target, penalties);

  return {
    proposal: {
      kind: "ability-penalty",
      spellId: "touch-of-idiocy",
      penalties,
      minimumScoreFloor: 1,
      isAbilityDamage: false,
      blockedSpellCircles: impact.blockedSpellCircles,
      maxCastableSpellLevelAfter: impact.maxCastableSpellLevelAfter,
    },
    effectiveMagnitude,
    replacesEffectIds,
  };
}

/**
 * Contraste SRD 3.5 — DANO REAL DE ATRIBUTO (`chill-touch`: 1 de dano de FOR, 2 em crítico):
 * - PODE zerar Força → criatura cai `paralyzed` + `helpless`.
 * - Persiste após o combate (duração Instantânea; não dissipável; recupera por descanso ou Restauração).
 */
export function evaluateChillTouchAbilityDamage(
  target: Combatant,
  amount: number,
): {
  proposal: P7AbilityDamageProposal;
  scoreBefore: number;
  scoreAfter: number;
  triggersZeroStrParalysis: boolean;
} {
  const scoreBefore = effectiveAbilityBreakdown(target, "str").score ?? 10;
  const dmg = Math.max(1, Math.floor(amount));
  const scoreAfter = Math.max(0, scoreBefore - dmg);
  return {
    proposal: {
      kind: "ability-damage",
      spellId: "chill-touch",
      ability: "str",
      amount: dmg,
      canReduceToZero: true,
      isAbilityDamage: true,
    },
    scoreBefore,
    scoreAfter,
    triggersZeroStrParalysis: scoreAfter <= 0,
  };
}

export interface P7FatigueTransitionResult {
  applied: boolean;
  conditionsToAdd: Condition[];
  conditionsToRemove: Condition[];
  resultingCondition: "fatigued" | "exhausted" | null;
  noEffectReasonPt?: string;
}

/**
 * Motor exato SRD 3.5 de transição/escalonamento de Fadiga e Exaustão:
 * - `ray-of-exhaustion`:
 *   - já `exhausted` → sem efeito;
 *   - já `fatigued` → torna-se `exhausted` MESMO SE PASSAR NO TR DE FORTITUDE;
 *   - normal + falha Fort → `exhausted`; normal + sucesso Fort → `fatigued`.
 * - `waves-of-fatigue`:
 *   - já `fatigued` ou `exhausted` → sem efeito (NUNCA escala para `exhausted`!);
 *   - normal → `fatigued`.
 * - `waves-of-exhaustion`:
 *   - já `exhausted` → sem efeito;
 *   - normal ou `fatigued` → `exhausted` (substitui `fatigued` sem empilhar −2 com −6).
 */
export function evaluateFatigueExhaustionTransition(input: {
  spellId: "ray-of-exhaustion" | "waves-of-fatigue" | "waves-of-exhaustion";
  target: Pick<Combatant, "conditions">;
  saveSucceeded?: boolean;
}): P7FatigueTransitionResult {
  const { spellId, target, saveSucceeded } = input;
  const isExhausted = hasCondition(target as Combatant, "exhausted");
  const isFatigued = hasCondition(target as Combatant, "fatigued");

  if (spellId === "ray-of-exhaustion") {
    if (isExhausted) {
      return {
        applied: false,
        conditionsToAdd: [],
        conditionsToRemove: [],
        resultingCondition: null,
        noEffectReasonPt: "Alvo já está exausto — Raio da Exaustão não tem efeito.",
      };
    }
    if (isFatigued) {
      return {
        applied: true,
        conditionsToAdd: ["exhausted"],
        conditionsToRemove: [],
        resultingCondition: "exhausted",
      };
    }
    if (saveSucceeded) {
      return {
        applied: true,
        conditionsToAdd: ["fatigued"],
        conditionsToRemove: [],
        resultingCondition: "fatigued",
      };
    }
    return {
      applied: true,
      conditionsToAdd: ["exhausted"],
      conditionsToRemove: [],
      resultingCondition: "exhausted",
    };
  }

  if (spellId === "waves-of-fatigue") {
    if (isExhausted || isFatigued) {
      return {
        applied: false,
        conditionsToAdd: [],
        conditionsToRemove: [],
        resultingCondition: null,
        noEffectReasonPt: isExhausted
          ? "Alvo já está exausto — Ondas de Fadiga não tem efeito."
          : "Alvo já está fatigado — Ondas de Fadiga não escala para exaustão.",
      };
    }
    return {
      applied: true,
      conditionsToAdd: ["fatigued"],
      conditionsToRemove: [],
      resultingCondition: "fatigued",
    };
  }

  // waves-of-exhaustion
  if (isExhausted) {
    return {
      applied: false,
      conditionsToAdd: [],
      conditionsToRemove: [],
      resultingCondition: null,
      noEffectReasonPt: "Alvo já está exausto — Ondas de Exaustão não tem efeito.",
    };
  }
  return {
    applied: true,
    conditionsToAdd: ["exhausted"],
    conditionsToRemove: isFatigued ? ["fatigued"] : [],
    resultingCondition: "exhausted",
  };
}

export type P7FearStage = "none" | "shaken" | "frightened" | "panicked";

export function currentFearStage(target: Pick<Combatant, "conditions">): P7FearStage {
  if (hasCondition(target as Combatant, "panicked")) return "panicked";
  if (hasCondition(target as Combatant, "frightened")) return "frightened";
  if (hasCondition(target as Combatant, "shaken")) return "shaken";
  return "none";
}

/**
 * Escalonamento cumulativo de Medo SRD 3.5 (`rule-sa-fear`):
 * - `shaken` + `shaken` → `frightened`
 * - `shaken` + `frightened` → `panicked`
 * - `frightened` + `shaken` → `panicked`
 * - `frightened` + `frightened` → `panicked`
 * - `panicked` + qualquer medo → `panicked`
 * Nota: penalidade numérica em ataques/TRs/perícias/testes permanece −2 (nunca −4).
 */
export function evaluateFearEscalation(
  existing: P7FearStage,
  incoming: Exclude<P7FearStage, "none">,
): {
  resulting: Exclude<P7FearStage, "none">;
  escalated: boolean;
  conditionsToRemove: Condition[];
  penaltyRemainsMinusTwo: true;
} {
  if (existing === "none") {
    return {
      resulting: incoming,
      escalated: false,
      conditionsToRemove: [],
      penaltyRemainsMinusTwo: true,
    };
  }
  if (existing === "panicked" || incoming === "panicked") {
    return {
      resulting: "panicked",
      escalated: existing !== "panicked",
      conditionsToRemove: existing === "shaken" ? ["shaken"] : existing === "frightened" ? ["frightened"] : [],
      penaltyRemainsMinusTwo: true,
    };
  }
  if (existing === "shaken" && incoming === "shaken") {
    return {
      resulting: "frightened",
      escalated: true,
      conditionsToRemove: ["shaken"],
      penaltyRemainsMinusTwo: true,
    };
  }
  // shaken + frightened | frightened + shaken | frightened + frightened => panicked
  return {
    resulting: "panicked",
    escalated: true,
    conditionsToRemove: [existing],
    penaltyRemainsMinusTwo: true,
  };
}

/**
 * Avalia `enervation` sobre alvo vivo (níveis negativos acumuláveis, sem dreno permanente,
 * morte instantânea quando `totalNegativeLevels >= hitDiceCount` se DV conhecido, e impacto de slots).
 */
export function buildEnervationLivingProposal(input: {
  target: Combatant;
  casterLevel: number;
  rolledNegativeLevels: number;
}): P7NegativeLevelProposal {
  const { target, casterLevel, rolledNegativeLevels } = input;
  const count = Math.max(1, Math.floor(rolledNegativeLevels));
  const durationHours = Math.min(15, Math.max(1, Math.floor(casterLevel)));
  const durationRounds = durationHours * P7_ROUNDS_PER_HOUR;
  const durationSeconds = durationHours * P7_SECONDS_PER_HOUR;

  const prevNeg = activeNegativeLevels(target);
  const totalAfter = prevNeg + count;
  const hasReliableHd =
    typeof target.hitDiceCount === "number" &&
    Number.isFinite(target.hitDiceCount) &&
    target.hitDiceCount > 0;
  const causesInstantDeath = hasReliableHd && totalAfter >= target.hitDiceCount!;

  // Verifica se o alvo é conjurador e tem múltiplas magias preparadas no maior círculo disponível
  const availablePrepared = (target.preparedEntries ?? []).filter((e) => !e.spent);
  const availableSpontaneous =
    target.spellcasting === "prepared" && availablePrepared.length > 0
      ? []
      : (target.spellSlots ?? []).filter((s) => s.remaining > 0);
  const maxPreparedCircle =
    availablePrepared.length > 0 ? Math.max(...availablePrepared.map((e) => e.circle)) : -1;
  const maxSpontCircle =
    availableSpontaneous.length > 0 ? Math.max(...availableSpontaneous.map((s) => s.level)) : -1;
  const highestCircle = Math.max(maxPreparedCircle, maxSpontCircle);
  const preparedAtHighest =
    highestCircle >= 0 ? availablePrepared.filter((e) => e.circle === highestCircle) : [];
  const distinctPreparedSpellIds = new Set(preparedAtHighest.map((e) => e.spellId));
  const requiresPlayerSlotChoice = distinctPreparedSpellIds.size > 1;

  return {
    count,
    durationHours,
    durationRounds,
    durationSeconds,
    risksPermanentDrain: false,
    causesInstantDeath,
    totalNegativeLevelsAfter: totalAfter,
    requiresPlayerSlotChoice,
    ...(highestCircle >= 0 ? { highestSpellCircleAffected: highestCircle } : {}),
  };
}

/** Avalia `enervation` sobre morto-vivo: `1d4 × 5` PV temporários por 1 hora (não dobra em crítico). */
export function buildEnervationUndeadTempHpProposal(
  rolled1d4: number,
): P7TempHpGrantProposal {
  const d4 = Math.max(1, Math.min(4, Math.floor(rolled1d4)));
  return {
    sourceId: "spell:enervation-undead-temp-hp",
    amount: d4 * 5,
    durationHours: 1,
    durationRounds: P7_ROUNDS_PER_HOUR,
    durationSeconds: P7_SECONDS_PER_HOUR,
  };
}

/**
 * Verifica sobreposição de modos em `bestow-curse`:
 * - Mesma modalidade/atributo não empilha (substitui efeito equivalente de `bestow-curse`).
 * - Modalidades distintas (ex.: `ability-decrease:str` e `rolls-penalty`) coexistem!
 */
export function bestowCurseSpecIdForChoice(
  choice: Exclude<P7BestowCurseChoice, { mode: "custom" }>,
): string {
  if (choice.mode === "ability-decrease") {
    return `spell:bestow-curse:ability-${choice.ability}`;
  }
  return `spell:bestow-curse:${choice.mode}`;
}

/**
 * Avalia deterministicamente o turno de uma criatura sob `bestow-curse` modo 50% de inação,
 * consumindo rolagem d100 autoritativa injetada (1..50 = age normalmente; 51..100 = perde a ação).
 */
export function evaluateBestowCurseTurnAction(
  target: Pick<Combatant, "activeEffects">,
  authoritativeD100: number,
): {
  hasInactionCurse: boolean;
  canActThisTurn: boolean;
  roll: number;
  summaryPt: string;
} {
  const hasCurse = (target.activeEffects ?? []).some(
    (e) => e.effectSpecId === "spell:bestow-curse:inaction-chance",
  );
  if (!hasCurse) {
    return {
      hasInactionCurse: false,
      canActThisTurn: true,
      roll: authoritativeD100,
      summaryPt: "Sem maldição de 50% de inação ativa.",
    };
  }
  const roll = Math.max(1, Math.min(100, Math.floor(authoritativeD100)));
  const canActThisTurn = roll <= 50;
  return {
    hasInactionCurse: true,
    canActThisTurn,
    roll,
    summaryPt: canActThisTurn
      ? `Rogar Maldição (50%): rolagem ${roll} (≤ 50) — age normalmente neste turno.`
      : `Rogar Maldição (50%): rolagem ${roll} (> 50) — não realiza nenhuma ação neste turno.`,
  };
}

/** Pool puro de cargas de toque de `chill-touch` (1 toque por NC; cancela ao conjurar outra magia). */
export function createChillTouchChargePool(input: {
  casterId: string;
  castActionId: string;
  casterLevel: number;
  saveDc: number;
  initialTouchConsumed: boolean;
}): P7ChillTouchChargePool {
  const total = Math.max(1, Math.floor(input.casterLevel));
  const remaining = Math.max(0, total - (input.initialTouchConsumed ? 1 : 0));
  return {
    casterId: input.casterId,
    castActionId: input.castActionId,
    casterLevel: total,
    saveDc: input.saveDc,
    totalTouches: total,
    remainingTouches: remaining,
    active: remaining > 0,
  };
}

export function consumeChillTouchCharge(
  pool: P7ChillTouchChargePool,
): { consumed: boolean; nextPool: P7ChillTouchChargePool } {
  if (!pool.active || pool.remainingTouches <= 0) {
    return { consumed: false, nextPool: { ...pool, active: false, remainingTouches: 0 } };
  }
  const nextRemaining = pool.remainingTouches - 1;
  return {
    consumed: true,
    nextPool: {
      ...pool,
      remainingTouches: nextRemaining,
      active: nextRemaining > 0,
    },
  };
}

export function cancelChillTouchOnOtherSpell(
  pool: P7ChillTouchChargePool,
): P7ChillTouchChargePool {
  return {
    ...pool,
    remainingTouches: 0,
    active: false,
  };
}

/**
 * Avalia quebra imediata de `halt-undead` quando um morto-vivo imobilizado é atacado ou sofre dano.
 * - `policy: "per-target"` (padrão prático): libera apenas o morto-vivo atacado/ferido.
 * - `policy: "all-from-cast"` (leitura literal plural opcional do Mestre): libera todos os alvos
 *   da mesma conjuração (`castActionId` compartilhado).
 */
export function evaluateHaltUndeadBreakTrigger(input: {
  combatants: readonly Combatant[];
  attackedOrDamagedTargetId: string;
  policy?: "per-target" | "all-from-cast";
}): {
  broken: boolean;
  freedCombatantIds: string[];
  removedEffectIdsByCombatant: Record<string, string[]>;
} {
  const policy = input.policy ?? "per-target";
  const victim = input.combatants.find((c) => c.id === input.attackedOrDamagedTargetId);
  if (!victim) {
    return { broken: false, freedCombatantIds: [], removedEffectIdsByCombatant: {} };
  }
  const victimHaltEffects = (victim.activeEffects ?? []).filter(
    (e) => e.effectSpecId === "spell:halt-undead",
  );
  if (victimHaltEffects.length === 0) {
    return { broken: false, freedCombatantIds: [], removedEffectIdsByCombatant: {} };
  }

  const removedEffectIdsByCombatant: Record<string, string[]> = {};
  if (policy === "per-target") {
    removedEffectIdsByCombatant[victim.id] = victimHaltEffects.map((e) => e.id);
    return {
      broken: true,
      freedCombatantIds: [victim.id],
      removedEffectIdsByCombatant,
    };
  }

  const castSources = new Set(
    victimHaltEffects.map((e) => `${e.sourceActorId ?? ""}:${e.appliedRound}`),
  );
  const freedIds: string[] = [];
  for (const unit of input.combatants) {
    const matched = (unit.activeEffects ?? []).filter(
      (e) =>
        e.effectSpecId === "spell:halt-undead" &&
        castSources.has(`${e.sourceActorId ?? ""}:${e.appliedRound}`),
    );
    if (matched.length > 0) {
      freedIds.push(unit.id);
      removedEffectIdsByCombatant[unit.id] = matched.map((e) => e.id);
    }
  }
  return {
    broken: freedIds.length > 0,
    freedCombatantIds: freedIds,
    removedEffectIdsByCombatant,
  };
}

/** Constrói `CheckSpec` canônico para o TR repetido de `hold-animal` no turno do animal imobilizado. */
export function buildHoldAnimalRepeatedSaveSpec(
  target: Combatant,
): { eligible: boolean; checkSpec: CheckSpec | null; reasonPt?: string } {
  const eff = (target.activeEffects ?? []).find((e) => e.effectSpecId === "spell:hold-animal");
  if (!eff) {
    return { eligible: false, checkSpec: null, reasonPt: "Nenhum efeito ativo de Imobilizar Animal." };
  }
  if (!canAttemptHoldRepeatedSave(target)) {
    return {
      eligible: false,
      checkSpec: null,
      reasonPt: "Alvo não pode tentar o TR repetido de rodada completa neste turno.",
    };
  }
  return {
    eligible: true,
    checkSpec: buildRepeatedSaveCheckSpec(eff),
  };
}

/** Desperta alvo de `spell:deep-slumber` sem remover inconsciência real por PV/não-letal ou outro efeito. */
export function awakenDeepSlumberTarget(target: Combatant): boolean {
  const hasDeepSlumber = (target.activeEffects ?? []).some(
    (e) => e.effectSpecId === "spell:deep-slumber" && e.conditions.includes("sleeping"),
  );
  if (!hasDeepSlumber || hasCondition(target, "dead")) return false;
  target.activeEffects = (target.activeEffects ?? []).filter(
    (e) => !(e.effectSpecId === "spell:deep-slumber" && e.conditions.includes("sleeping")),
  );
  const remaining = new Set(target.activeEffects.flatMap((e) => e.conditions));
  if (!remaining.has("sleeping")) removeCondition(target, "sleeping");
  syncVitalConditions(target);
  if (remaining.has("unconscious") && !target.conditions.includes("unconscious")) {
    target.conditions.push("unconscious");
  }
  return true;
}

/** Constrói `ActiveEffect` 100% compatível com `lib/rules/types.ts` para efeitos duradouros P7. */
export function buildP7ActiveEffect(input: {
  id: string;
  spec: P7ControlSpellSpec;
  effectSpecId?: string;
  sourceActorId: string;
  appliedRound: number;
  casterLevel: number;
  spellLevel: number;
  schedule: P7DurationSchedule;
  conditions: Condition[];
  saveDc?: number;
  saveType?: ActiveEffect["saveType"];
  sourceHiddenFromPlayers?: boolean;
  label?: string;
  description?: string;
  attackBonus?: number;
  saveBonus?: number;
  abilityBonus?: Partial<Record<Ability, number>>;
  isCurse?: boolean;
  removableByRemoveCurse?: boolean;
  repeatedSave?: ActiveEffect["repeatedSave"];
  remainingRoundsOverride?: number | null;
  remainingSecondsOverride?: number | null;
}): ActiveEffect {
  const durationRounds =
    input.remainingRoundsOverride !== undefined
      ? input.remainingRoundsOverride
      : input.schedule.durationRounds;
  const durationSeconds =
    input.remainingSecondsOverride !== undefined
      ? input.remainingSecondsOverride
      : input.schedule.durationSeconds;

  return {
    id: input.id,
    effectSpecId: input.effectSpecId ?? `spell:${input.spec.id}`,
    sourceActorId: input.sourceActorId,
    appliedRound: input.appliedRound,
    durationRounds,
    remainingRounds: durationRounds,
    durationKind:
      input.schedule.durationKind === "instantaneous"
        ? "rounds"
        : input.schedule.durationKind,
    durationSeconds,
    remainingSeconds: durationSeconds,
    sourceLabel: "Magia",
    label: input.label ?? input.spec.namePt,
    ...(input.description ? { description: input.description } : {}),
    visibility: "public",
    ...(input.sourceHiddenFromPlayers ? { sourceHiddenFromPlayers: true } : {}),
    conditions: [...input.conditions],
    ...(input.saveDc !== undefined ? { dc: input.saveDc } : {}),
    casterLevel: input.casterLevel,
    spellLevel: input.spellLevel,
    dispellable: input.schedule.dispellable,
    school: input.spec.school,
    ...(input.saveType ? { saveType: input.saveType } : {}),
    ...(input.attackBonus !== undefined ? { attackBonus: input.attackBonus } : {}),
    ...(input.saveBonus !== undefined ? { saveBonus: input.saveBonus } : {}),
    ...(input.abilityBonus ? { abilityBonus: input.abilityBonus } : {}),
    ...(input.isCurse ? { isCurse: true } : {}),
    ...(input.removableByRemoveCurse ? { removableByRemoveCurse: true } : {}),
    ...(input.repeatedSave ? { repeatedSave: input.repeatedSave } : {}),
  };
}

export type P7RecoveryMethod =
  | "dispel-magic"
  | "dispel-magic-greater"
  | "remove-curse"
  | "break-enchantment"
  | "restoration-lesser"
  | "restoration"
  | "restoration-greater"
  | "heal-or-heal-mass"
  | "remove-paralysis"
  | "remove-fear"
  | "rest-1-hour"
  | "rest-8-hours"
  | "sleep-wake-damage-or-aid"
  | "dismiss-by-caster";

export interface P7RecoveryEvaluation {
  canRemoveOrAlleviate: boolean;
  action: "remove" | "downgrade-exhausted-to-fatigued" | "suppress" | "not-effective";
  requiresCasterLevelCheck: boolean;
  reasonPt: string;
}

/**
 * Matriz pura de recuperação / dissipação SRD 3.5 para todos os efeitos negativos de P7.
 * Garante conformidade literal (ex.: `bestow-curse` NÃO é removida por `dispel-magic`,
 * `waves-of-fatigue`/`waves-of-exhaustion` são Instantâneas e NÃO são dissipáveis,
 * `restoration-lesser` rebaixa `exhausted → fatigued` e remove penalidade mágica `touch-of-idiocy`).
 */
export function evaluateP7RecoveryAction(
  effectSpecId: string,
  method: P7RecoveryMethod,
  opts?: { targetCondition?: Condition },
): P7RecoveryEvaluation {
  const isBestowCurse = effectSpecId.startsWith("spell:bestow-curse");
  const isDeepSlumber = effectSpecId === "spell:deep-slumber";
  const isHoldAnimal = effectSpecId === "spell:hold-animal";
  const isLaughter = effectSpecId === "spell:hideous-laughter";
  const isHaltUndead = effectSpecId === "spell:halt-undead";
  const isScare = effectSpecId === "spell:scare";
  const isRayExhaust = effectSpecId === "spell:ray-of-exhaustion";
  const isWavesFatigue = effectSpecId === "spell:waves-of-fatigue";
  const isWavesExhaust = effectSpecId === "spell:waves-of-exhaustion";
  const isIdiocy = effectSpecId === "spell:touch-of-idiocy";
  const isChillTouchStr = effectSpecId === "spell:chill-touch:str-damage";
  const isChillTouchPanic = effectSpecId === "spell:chill-touch:undead-panic";
  const isEnervation = effectSpecId === "spell:enervation";

  if (method === "dispel-magic") {
    if (isBestowCurse) {
      return {
        canRemoveOrAlleviate: false,
        action: "not-effective",
        requiresCasterLevelCheck: false,
        reasonPt: "Rogar Maldição NÃO pode ser dissipada por Dissipar Magia comum (SRD 3.5).",
      };
    }
    if (isWavesFatigue || isWavesExhaust || isChillTouchStr || isEnervation) {
      return {
        canRemoveOrAlleviate: false,
        action: "not-effective",
        requiresCasterLevelCheck: false,
        reasonPt: "Efeito Instantâneo (fadiga/exaustão de Ondas, dano de FOR ou níveis negativos) não pode ser dissipado por Dissipar Magia.",
      };
    }
    return {
      canRemoveOrAlleviate: true,
      action: "remove",
      requiresCasterLevelCheck: true,
      reasonPt: "Efeito mágico duradouro elegível a Dissipar Magia (teste de NC contra 11 + NC).",
    };
  }

  if (method === "dispel-magic-greater") {
    if (isWavesFatigue || isWavesExhaust || isChillTouchStr || isEnervation) {
      return {
        canRemoveOrAlleviate: false,
        action: "not-effective",
        requiresCasterLevelCheck: false,
        reasonPt: "Efeito Instantâneo não é dissipável por Dissipar Magia Maior.",
      };
    }
    return {
      canRemoveOrAlleviate: true,
      action: "remove",
      requiresCasterLevelCheck: true,
      reasonPt: isBestowCurse
        ? "Dissipar Magia Maior remove maldições elegíveis a Remover Maldição (teste de NC)."
        : "Efeito elegível a Dissipar Magia Maior.",
    };
  }

  if (method === "remove-curse") {
    if (isBestowCurse) {
      return {
        canRemoveOrAlleviate: true,
        action: "remove",
        requiresCasterLevelCheck: false,
        reasonPt: "Remover Maldição remove instantaneamente Rogar Maldição.",
      };
    }
    return {
      canRemoveOrAlleviate: false,
      action: "not-effective",
      requiresCasterLevelCheck: false,
      reasonPt: "Remover Maldição não remove este efeito.",
    };
  }

  if (method === "break-enchantment") {
    if (isBestowCurse || isDeepSlumber || isHoldAnimal || isLaughter || isIdiocy) {
      return {
        canRemoveOrAlleviate: true,
        action: "remove",
        requiresCasterLevelCheck: true,
        reasonPt: "Quebrar Encantamento liberta encantamentos e maldições ≤ 5º círculo (teste de NC, teto +15).",
      };
    }
    return {
      canRemoveOrAlleviate: false,
      action: "not-effective",
      requiresCasterLevelCheck: false,
      reasonPt: "Quebrar Encantamento aplica-se a encantamentos, transmutações e maldições.",
    };
  }

  if (method === "restoration-lesser") {
    if (isIdiocy) {
      return {
        canRemoveOrAlleviate: true,
        action: "remove",
        requiresCasterLevelCheck: false,
        reasonPt: "Restauração Menor dissipa efeitos mágicos que reduzem atributos (penalidade de Toque da Idiotice).",
      };
    }
    if (isChillTouchStr) {
      return {
        canRemoveOrAlleviate: true,
        action: "remove",
        requiresCasterLevelCheck: false,
        reasonPt: "Restauração Menor cura 1d4 pontos de dano temporário de Força.",
      };
    }
    if (isWavesExhaust || (isRayExhaust && opts?.targetCondition === "exhausted")) {
      return {
        canRemoveOrAlleviate: true,
        action: "downgrade-exhausted-to-fatigued",
        requiresCasterLevelCheck: false,
        reasonPt: "Restauração Menor reduz Exausto para Fatigado.",
      };
    }
    if (isWavesFatigue || (isRayExhaust && opts?.targetCondition === "fatigued")) {
      return {
        canRemoveOrAlleviate: true,
        action: "remove",
        requiresCasterLevelCheck: false,
        reasonPt: "Restauração Menor elimina a condição Fatigado.",
      };
    }
    return {
      canRemoveOrAlleviate: false,
      action: "not-effective",
      requiresCasterLevelCheck: false,
      reasonPt: "Restauração Menor não remove este efeito (nem níveis negativos nem maldições).",
    };
  }

  if (method === "restoration" || method === "restoration-greater") {
    if (isIdiocy || isChillTouchStr || isWavesFatigue || isWavesExhaust || isRayExhaust || isEnervation) {
      return {
        canRemoveOrAlleviate: true,
        action: "remove",
        requiresCasterLevelCheck: false,
        reasonPt:
          isEnervation
            ? "Restauração remove todos os níveis negativos temporários de Drenar Temporário."
            : "Restauração remove fadiga, exaustão, penalidade mágica de atributo e dano de atributo.",
      };
    }
    return {
      canRemoveOrAlleviate: false,
      action: "not-effective",
      requiresCasterLevelCheck: false,
      reasonPt: "Restauração não remove este efeito.",
    };
  }

  if (method === "heal-or-heal-mass") {
    if (isWavesFatigue || isWavesExhaust || isRayExhaust || isChillTouchStr) {
      return {
        canRemoveOrAlleviate: true,
        action: "remove",
        requiresCasterLevelCheck: false,
        reasonPt: "Cura Completa elimina fadiga, exaustão e dano de atributo.",
      };
    }
    return {
      canRemoveOrAlleviate: false,
      action: "not-effective",
      requiresCasterLevelCheck: false,
      reasonPt: "Cura Completa não remove este efeito.",
    };
  }

  if (method === "remove-paralysis") {
    if (isHoldAnimal || isHaltUndead) {
      return {
        canRemoveOrAlleviate: true,
        action: "remove",
        requiresCasterLevelCheck: false,
        reasonPt: "Remover Paralisia liberta criatura imobilizada/paralisada.",
      };
    }
    return {
      canRemoveOrAlleviate: false,
      action: "not-effective",
      requiresCasterLevelCheck: false,
      reasonPt: "Remover Paralisia aplica-se apenas a paralisia/lentidão.",
    };
  }

  if (method === "remove-fear") {
    if (isScare || isChillTouchPanic) {
      return {
        canRemoveOrAlleviate: true,
        action: "suppress",
        requiresCasterLevelCheck: false,
        reasonPt: "Remover Medo suprime efeitos de medo ativos durante sua duração.",
      };
    }
    return {
      canRemoveOrAlleviate: false,
      action: "not-effective",
      requiresCasterLevelCheck: false,
      reasonPt: "Remover Medo atua apenas sobre efeitos de medo.",
    };
  }

  if (method === "rest-1-hour") {
    if (isWavesExhaust) {
      return {
        canRemoveOrAlleviate: true,
        action: "downgrade-exhausted-to-fatigued",
        requiresCasterLevelCheck: false,
        reasonPt: "1 hora de descanso completo reduz Exausto (Ondas de Exaustão) para Fatigado.",
      };
    }
    return {
      canRemoveOrAlleviate: false,
      action: "not-effective",
      requiresCasterLevelCheck: false,
      reasonPt: "1 hora de descanso não remove este efeito.",
    };
  }

  if (method === "rest-8-hours") {
    if (isWavesFatigue || isWavesExhaust) {
      return {
        canRemoveOrAlleviate: true,
        action: "remove",
        requiresCasterLevelCheck: false,
        reasonPt: "8 horas de descanso completo eliminam fadiga (e 1h+8h eliminam exaustão).",
      };
    }
    if (isChillTouchStr) {
      return {
        canRemoveOrAlleviate: true,
        action: "remove",
        requiresCasterLevelCheck: false,
        reasonPt: "Descanso completo noturno recupera 1 ponto de dano de atributo por dia (2 em repouso total).",
      };
    }
    return {
      canRemoveOrAlleviate: false,
      action: "not-effective",
      requiresCasterLevelCheck: false,
      reasonPt: "Descanso de 8 horas não remove este efeito.",
    };
  }

  if (method === "sleep-wake-damage-or-aid") {
    if (isDeepSlumber) {
      return {
        canRemoveOrAlleviate: true,
        action: "remove",
        requiresCasterLevelCheck: false,
        reasonPt: "Dano ou ação padrão (Ajuda) desperta o alvo de Sono Profundo.",
      };
    }
    return {
      canRemoveOrAlleviate: false,
      action: "not-effective",
      requiresCasterLevelCheck: false,
      reasonPt: "Despertar físico aplica-se apenas a efeitos de sono.",
    };
  }

  // dismiss-by-caster
  if (isHoldAnimal) {
    return {
      canRemoveOrAlleviate: true,
      action: "remove",
      requiresCasterLevelCheck: false,
      reasonPt: "Imobilizar Animal possui duração dispensável (D) pelo conjurador.",
    };
  }
  return {
    canRemoveOrAlleviate: false,
    action: "not-effective",
    requiresCasterLevelCheck: false,
    reasonPt: "Esta magia não possui duração dispensável (D).",
  };
}
