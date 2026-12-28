import { effectiveAbilityBreakdown, hasNoConScore } from "../../ability-breakdown";
import { abilityModifier } from "../../character";
import { hasCondition, syncVitalConditions, tickActiveEffects } from "../../conditions";
import {
  EFFECT_ROUND_SECONDS,
  sanitizePersistedActiveEffects,
  tickActiveEffectsGameTime,
} from "../../effect-duration";
import { grantTemporaryHp, reconcileTemporaryHpSources } from "../../temporary-hp";
import type { ActiveEffect, CombatRuleVersion, Combatant } from "../../types";
import { metamagicDuration, type DurationMetamagic } from "../metamagic";
import type {
  P6ConHpAdjustment,
  P6DurationSchedule,
  P6RageConcentrationState,
  P6SpellSpec,
  P6TempHpGrant,
} from "./types";

/**
 * Calcula a agenda canônica de duração (rodadas e segundos de jogo, 6s/rodada)
 * respeitando SRD 3.5 e metamagia (`extend-spell` dobra apenas duração finita;
 * `rage` inicia em concentração e transiciona para `1 rod/NC` ao cessar concentração).
 */
export function buildP6DurationSchedule(
  spec: P6SpellSpec,
  casterLevel: number,
  metamagic?: DurationMetamagic,
): P6DurationSchedule {
  const cl = Math.max(1, Math.floor(casterLevel));

  if (spec.duration.kind === "concentration-plus-rounds-per-cl") {
    const lingering = Math.max(1, (spec.duration.lingeringRoundsPerCl ?? 1) * cl);
    return {
      durationKind: "concentration",
      durationRounds: null,
      remainingRounds: null,
      durationSeconds: null,
      remainingSeconds: null,
      isConcentration: true,
      lingeringRoundsOnConcentrationEnd: lingering,
      dismissible: spec.duration.dismissible,
      extended: false,
      persistent: false,
      labelPt: `Concentração + ${lingering} rod. (D)`,
    };
  }

  const baseRounds =
    spec.duration.kind === "fixed-minutes"
      ? Math.max(1, spec.duration.fixedRounds ?? 10)
      : Math.max(1, (spec.duration.roundsPerCl ?? 10) * cl);

  const metaDur = metamagicDuration(baseRounds, spec.duration.activeEffectDurationKind, metamagic);
  const rounds = metaDur.durationRounds ?? baseRounds;
  const seconds = rounds * EFFECT_ROUND_SECONDS;
  const minutes = Math.floor(seconds / 60);
  const extended = metamagic?.featId === "extend-spell";

  return {
    durationKind: metaDur.durationKind ?? spec.duration.activeEffectDurationKind,
    durationRounds: rounds,
    remainingRounds: rounds,
    durationSeconds: seconds,
    remainingSeconds: seconds,
    isConcentration: false,
    dismissible: spec.duration.dismissible,
    extended,
    persistent: false,
    labelPt: `${minutes} min (${rounds} rod.)${extended ? " · Estendida" : ""}`,
  };
}

/**
 * Calcula PV temporários determinísticos do lote P6-BUFFS:
 * - `heroism-greater`: `min(20, max(1, NC))` (jamais inflado por Estender Magia nem excedendo 20).
 * - `virtue`: `1` fixo (jamais escalado por NC nem inflado por Estender Magia).
 */
export function computeP6TempHpGrant(
  spec: P6SpellSpec,
  targetId: string,
  effectId: string,
  casterLevel: number,
): P6TempHpGrant | null {
  const tempSpec = spec.numericEffect.tempHp;
  if (!tempSpec) return null;
  const cl = Math.max(1, Math.floor(casterLevel));
  if (tempSpec.kind === "flat") {
    return {
      targetId,
      effectId,
      sourceId: spec.numericEffect.effectSpecId,
      amount: tempSpec.amount,
    };
  }
  const amount = Math.min(tempSpec.maxAmount, Math.max(1, cl * tempSpec.perCl));
  return {
    targetId,
    effectId,
    sourceId: spec.numericEffect.effectSpecId,
    amount,
    cappedAt: tempSpec.maxAmount,
  };
}

/**
 * Calcula o ajuste reversível de PV derivado de aumento temporário de Constituição
 * (`bears-endurance-mass` +4 melhoria CON; `rage` +2 moral CON) conforme SRD 3.5:
 * - Considera bônus pré-existentes do MESMO tipo para evitar dupla contagem (ex.: item +2 CON + Vigor do Urso +4 = ganho líquido +2 CON -> +1 mod).
 * - Criaturas sem Constituição (constructos/mortos-vivos) recebem exatamente 0 PV.
 * - SRD 3.5: PV derivados de CON NÃO são PV temporários (`isTemporaryHp: false`): elevam `maxHp` e `hp`
 *   na entrada e são subtraídos de ambos ao encerrar/dissipar (podendo derrubar criatura ferida).
 */
export function computeP6ConBonusHpDelta(
  target: Combatant,
  spec: P6SpellSpec,
  effectId: string,
): P6ConHpAdjustment | null {
  const abSpec = spec.numericEffect.abilityBonus;
  const conBonus = abSpec?.bonuses.con ?? 0;
  if (!abSpec?.grantsReversibleConHp || conBonus <= 0) return null;

  const hd = Math.max(1, Math.floor(target.hitDiceCount ?? target.level ?? 1));
  if (hasNoConScore(target)) {
    return {
      targetId: target.id,
      effectId,
      spellId: spec.id,
      hitDice: hd,
      previousConScore: null,
      newConScore: null,
      conModDelta: 0,
      hpDelta: 0,
      isTemporaryHp: false,
    };
  }

  const beforeBreakdown = effectiveAbilityBreakdown(target, "con");
  const prevScore = beforeBreakdown.score ?? target.abilities.con;

  // Calcula ganho líquido respeitando não-empilhamento por tipo de bônus (enhancement vs morale)
  let netConGain = 0;
  if (abSpec.bonusType === "enhancement") {
    const existingEnh = Math.max(
      beforeBreakdown.activeEquipmentEnhancement,
      beforeBreakdown.maxEffectEnhancement,
    );
    netConGain = Math.max(0, conBonus - existingEnh);
  } else {
    // `morale`: não empilha com Fúria Bárbara (+4 moral) nem com outra magia Fúria (+2 moral)
    const existingMorale = hasCondition(target, "raging")
      ? 4
      : (target.activeEffects ?? []).some((e) => e.effectSpecId === "spell:rage")
        ? 2
        : 0;
    netConGain = Math.max(0, conBonus - existingMorale);
  }

  const nextScore = prevScore + netConGain;
  const conModDelta = abilityModifier(nextScore) - abilityModifier(prevScore);
  const hpDelta = Math.max(0, conModDelta * hd);

  return {
    targetId: target.id,
    effectId,
    spellId: spec.id,
    hitDice: hd,
    previousConScore: prevScore,
    newConScore: nextScore,
    conModDelta,
    hpDelta,
    isTemporaryHp: false,
  };
}

/** Aplica ajuste de PV derivado de CON (não PV temporários) sobre `target` em simulação controlada. */
export function applyP6ConBonusHp(target: Combatant, adjustment: P6ConHpAdjustment): void {
  if (adjustment.hpDelta <= 0 || hasNoConScore(target)) return;
  target.maxHp += adjustment.hpDelta;
  target.hp += adjustment.hpDelta;
  syncVitalConditions(target);
}

/**
 * Reverte PV derivados de CON ao encerrar ou dissipar `bears-endurance-mass` ou `rage`.
 * SRD 3.5: estes PV não são absorvidos primeiro como PV temporários; ao perdê-los,
 * tanto `maxHp` quanto `hp` diminuem pelo mesmo delta (podendo levar o alvo a <= 0 PV / morrendo).
 */
export function revertP6ConBonusHp(target: Combatant, adjustment: P6ConHpAdjustment): void {
  if (adjustment.hpDelta <= 0 || hasNoConScore(target)) return;
  target.maxHp = Math.max(1, target.maxHp - adjustment.hpDelta);
  target.hp = Math.min(target.maxHp, target.hp - adjustment.hpDelta);
  syncVitalConditions(target);
}

/**
 * Constrói um `ActiveEffect` 100% compatível com o tipo compartilhado `lib/rules/types.ts`
 * sem alterar nenhum arquivo compartilhado.
 *
 * ATENÇÃO DE SEGURANÇA (`rage`):
 * - Jamais popula `conditions: ["raging"]` (que injetaria +4 FOR/+4 CON/+2 Vont e fadiga do Bárbaro).
 * - Jamais popula `abilityBonus: { str: 2, con: 2 }` (hoje tratado como `enhancement` em `ability-breakdown.ts`).
 * - Jamais popula `saveBonus: 1` (que inflaria Fortitude e Reflexos além de Vontade).
 * - Aplica `acBonus: -2` (nativo e correto em normal/toque/surpreso) e carrega identidade `spell:rage`
 *   para o avaliador P6 e futura extensão mínima de `ability-breakdown.ts`/`checks.ts`.
 */
export function buildP6ActiveEffect(input: {
  spec: P6SpellSpec;
  effectId: string;
  casterId: string;
  casterLevel: number;
  spellLevel: number;
  appliedRound: number;
  schedule: P6DurationSchedule;
  rulesVersion?: CombatRuleVersion;
  saveDc?: number;
  metamagic?: DurationMetamagic;
  tempHpAmount?: number;
  sourceHiddenFromPlayers?: boolean;
}): ActiveEffect {
  const {
    spec,
    effectId,
    casterId,
    casterLevel,
    spellLevel,
    appliedRound,
    schedule,
    rulesVersion = "checks-v3",
    saveDc,
    metamagic,
    tempHpAmount,
    sourceHiddenFromPlayers,
  } = input;

  const num = spec.numericEffect;
  const isEnhancementAbility = num.abilityBonus?.bonusType === "enhancement";

  const description = buildActiveEffectDescriptionPt(spec, casterLevel, tempHpAmount);

  return {
    id: effectId,
    effectSpecId: num.effectSpecId,
    rulesVersion,
    sourceActorId: casterId,
    appliedRound,
    durationKind: schedule.durationKind,
    durationRounds: schedule.durationRounds,
    remainingRounds: schedule.remainingRounds,
    ...(schedule.durationSeconds !== null ? { durationSeconds: schedule.durationSeconds } : {}),
    ...(schedule.remainingSeconds !== null ? { remainingSeconds: schedule.remainingSeconds } : {}),
    sourceLabel: "Magia",
    description,
    conditions: [],
    label: spec.namePt,
    casterLevel,
    spellLevel,
    dispellable: true,
    school: spec.school,
    bonusType: num.bonusType,
    ...(saveDc !== undefined && spec.save.type !== "none"
      ? { dc: saveDc, saveType: spec.save.type }
      : {}),
    ...(metamagic
      ? {
          metamagic: {
            featId: metamagic.featId,
            ...(metamagic.paidWithDmm ? { paidWithDmm: true, turnUndeadSpent: 2 } : {}),
          },
        }
      : {}),
    ...(sourceHiddenFromPlayers ? { sourceHiddenFromPlayers: true } : {}),
    ...(isEnhancementAbility && num.abilityBonus
      ? { abilityBonus: { ...num.abilityBonus.bonuses } }
      : {}),
    ...(num.attackBonus !== undefined ? { attackBonus: num.attackBonus } : {}),
    ...(num.weaponDamageBonus !== undefined ? { weaponDamageBonus: num.weaponDamageBonus } : {}),
    ...(num.allSavesBonus !== undefined ? { saveBonus: num.allSavesBonus } : {}),
    ...(num.acPenalty !== undefined ? { acBonus: num.acPenalty } : {}),
  };
}

function buildActiveEffectDescriptionPt(
  spec: P6SpellSpec,
  casterLevel: number,
  tempHpAmount?: number,
): string {
  switch (spec.id) {
    case "bears-endurance-mass":
      return "+4 melhoria em Constituição (+2 PV/DV reais enquanto durar; sem efeito sem CON).";
    case "bulls-strength-mass":
      return "+4 melhoria em Força.";
    case "cats-grace-mass":
      return "+4 melhoria em Destreza.";
    case "eagles-splendor-mass":
      return "+4 melhoria em Carisma (eleva CD sem conceder espaços bônus).";
    case "foxs-cunning-mass":
      return "+4 melhoria em Inteligência (eleva CD sem conceder espaços nem perícias extras).";
    case "owls-wisdom-mass":
      return "+4 melhoria em Sabedoria (eleva Vontade e CD sem conceder espaços bônus).";
    case "good-hope":
      return "+2 moral em ataques, TRs, dano de arma, testes de perícia e testes de atributo.";
    case "crushing-despair":
      return "−2 em ataques, TRs, dano de arma, testes de perícia e testes de atributo.";
    case "heroism-greater":
      return `+4 moral em ataques, TRs e perícias; imunidade a medo; +${tempHpAmount ?? Math.min(20, casterLevel)} PV temporários.`;
    case "rage":
      return `+2 moral FOR/CON, +1 moral Vontade, −2 CA; restrições de fúria sem fadiga ao encerrar (Concentração + ${casterLevel} rod.).`;
    case "virtue":
      return "+1 PV temporário (1 min fixo).";
  }
}

/**
 * Avalia interação SRD 3.5 de contramágica/dissipação mútua (`good-hope` <-> `crushing-despair`):
 * - Pelo FAQ oficial D&D 3.5, quando magia A "counters and dispels" magia B já ativa no alvo,
 *   ambas se cancelam mutuamente naquele alvo (B é removida e A não permanece ativa nele);
 *   outros alvos sem B no mesmo lançamento recebem A normalmente.
 */
export function evaluateP6CounterDispelInteraction(
  target: Combatant,
  spec: P6SpellSpec,
): { cancelsOpposing: boolean; opposingEffectIds: readonly string[] } {
  const opp = spec.numericEffect.countersAndDispelsSpellId;
  if (!opp) return { cancelsOpposing: false, opposingEffectIds: [] };
  const oppSpecId = `spell:${opp}`;
  const matching = (target.activeEffects ?? [])
    .filter((e) => e.effectSpecId === oppSpecId)
    .map((e) => e.id);
  return {
    cancelsOpposing: matching.length > 0,
    opposingEffectIds: matching,
  };
}

// === Ciclo de vida de duas fases da Concentração de `rage` (Concentração + 1 rod/NC (D)) ===

export function createP6RageConcentrationState(input: {
  castActionId: string;
  casterId: string;
  casterLevel: number;
  startedRound: number;
  effectIdsByTargetId: Readonly<Record<string, string>>;
}): P6RageConcentrationState {
  const cl = Math.max(1, Math.floor(input.casterLevel));
  return {
    castActionId: input.castActionId,
    casterId: input.casterId,
    casterLevel: cl,
    phase: "concentrating",
    startedRound: input.startedRound,
    lastSustainedRound: input.startedRound,
    lingeringRoundsTotal: cl,
    affectedTargetIds: Object.keys(input.effectIdsByTargetId),
    effectIdsByTargetId: { ...input.effectIdsByTargetId },
  };
}

/** Mantém a concentração ativa em uma rodada (gasta ação padrão do conjurador no motor). */
export function sustainP6RageConcentration(
  state: P6RageConcentrationState,
  currentRound: number,
): P6RageConcentrationState {
  if (state.phase !== "concentrating") return state;
  return {
    ...state,
    lastSustainedRound: Math.max(state.lastSustainedRound, currentRound),
  };
}

/**
 * Encerra a fase de concentração de `rage` (voluntariamente, por falha de Concentração ou outra ação):
 * - NÃO termina o efeito imediatamente: transiciona cada `spell:rage` ativo de `durationKind: "concentration"`
 *   para `durationKind: "rounds"` com exatamente `cl` rodadas remanescentes (`6 * cl` segundos).
 * - Jamais aplica a condição `"fatigued"`.
 */
export function endP6RageConcentration(
  concState: P6RageConcentrationState,
  targets: readonly Combatant[],
  reason: "concentration-broken" | "long-rest" = "concentration-broken",
): {
  nextState: P6RageConcentrationState;
  updatedTargets: Combatant[];
} {
  if (concState.phase !== "concentrating") {
    return { nextState: concState, updatedTargets: targets.map((t) => structuredClone(t)) };
  }

  const lingeringRounds = Math.max(1, concState.lingeringRoundsTotal);
  const lingeringSeconds = lingeringRounds * EFFECT_ROUND_SECONDS;

  const updatedTargets = targets.map((orig) => {
    const clone = structuredClone(orig);
    const targetEffectId = concState.effectIdsByTargetId[clone.id];
    if (!targetEffectId || !clone.activeEffects) return clone;

    if (reason === "long-rest") {
      // Em descanso longo (8h), tanto concentração quanto os segundos residuais de Fúria expiram.
      clone.activeEffects = clone.activeEffects.filter((e) => e.id !== targetEffectId);
      return clone;
    }

    clone.activeEffects = clone.activeEffects.map((e) =>
      e.id === targetEffectId
        ? {
            ...e,
            durationKind: "rounds",
            durationRounds: lingeringRounds,
            remainingRounds: lingeringRounds,
            durationSeconds: lingeringSeconds,
            remainingSeconds: lingeringSeconds,
          }
        : e,
    );
    return clone;
  });

  const nextState: P6RageConcentrationState = {
    ...concState,
    phase: reason === "long-rest" ? "ended" : "lingering",
    ...(reason === "long-rest" ? { endedReason: "long-rest" } : {}),
  };

  return { nextState, updatedTargets };
}

/**
 * Dispensa voluntária `(D)` da magia `rage` pelo conjurador:
 * remove o efeito imediatamente de todos os alvos, reverte PV derivados de CON se fornecidos,
 * e JAMAIS aplica `"fatigued"`.
 */
export function dismissP6RageEffect(
  concState: P6RageConcentrationState,
  targets: readonly Combatant[],
  conAdjustmentsByTargetId?: Readonly<Record<string, P6ConHpAdjustment>>,
): {
  nextState: P6RageConcentrationState;
  updatedTargets: Combatant[];
} {
  const updatedTargets = targets.map((orig) => {
    const clone = structuredClone(orig);
    const targetEffectId = concState.effectIdsByTargetId[clone.id];
    if (targetEffectId && clone.activeEffects) {
      const had = clone.activeEffects.some((e) => e.id === targetEffectId);
      clone.activeEffects = clone.activeEffects.filter((e) => e.id !== targetEffectId);
      if (had && conAdjustmentsByTargetId?.[clone.id]) {
        revertP6ConBonusHp(clone, conAdjustmentsByTargetId[clone.id]!);
      }
    }
    return clone;
  });

  return {
    nextState: {
      ...concState,
      phase: "ended",
      endedReason: "dismissed",
    },
    updatedTargets,
  };
}

/**
 * Avança 1 rodada de combate nos efeitos de um combatente usando o `tickActiveEffects`
 * canônico + reconciliação de PV temporários + reversão de PV derivados de CON quando
 * `bears-endurance-mass` ou `rage` expira — garantindo ZERO fadiga no fim de `spell:rage`.
 */
export function tickP6CombatantRound(
  combatant: Combatant,
  conAdjustments?: readonly P6ConHpAdjustment[],
): { expired: ActiveEffect[]; revertedConAdjustments: P6ConHpAdjustment[] } {
  const expired = tickActiveEffects(combatant);
  reconcileTemporaryHpSources(combatant);
  const expiredIds = new Set(expired.map((e) => e.id));
  const revertedConAdjustments: P6ConHpAdjustment[] = [];
  for (const adj of conAdjustments ?? []) {
    if (adj.targetId === combatant.id && expiredIds.has(adj.effectId)) {
      revertP6ConBonusHp(combatant, adj);
      revertedConAdjustments.push(adj);
    }
  }
  return { expired, revertedConAdjustments };
}

/**
 * Avança tempo de jogo em segundos (fora de combate / cena / descanso longo) usando o
 * `tickActiveEffectsGameTime` canônico, reconcilia reservas de PV temporários (inclusive
 * `spell:heroism-greater` e `spell:virtue`) e reverte ajustes de PV de CON expirados.
 */
export function advanceP6CombatantGameTime(
  combatant: Combatant,
  elapsedSeconds: number,
  opts?: {
    isLongRest?: boolean;
    clearTemporaryConditions?: boolean;
    conAdjustments?: readonly P6ConHpAdjustment[];
  },
): { expired: ActiveEffect[]; revertedConAdjustments: P6ConHpAdjustment[] } {
  const tick = tickActiveEffectsGameTime(combatant.activeEffects, elapsedSeconds, {
    isLongRest: opts?.isLongRest,
    clearTemporaryConditions: opts?.clearTemporaryConditions,
  });
  combatant.activeEffects = sanitizePersistedActiveEffects(tick.next);
  reconcileTemporaryHpSources(combatant);

  const expiredIds = new Set(tick.expired.map((e) => e.id));
  const revertedConAdjustments: P6ConHpAdjustment[] = [];
  for (const adj of opts?.conAdjustments ?? []) {
    if (adj.targetId === combatant.id && expiredIds.has(adj.effectId)) {
      revertP6ConBonusHp(combatant, adj);
      revertedConAdjustments.push(adj);
    }
  }
  return { expired: tick.expired, revertedConAdjustments };
}

/** Aplica grant de PV temporário via `grantTemporaryHp` canônico (mesma fonte não empilha; fontes distintas empilham). */
export function applyP6TempHpGrant(target: Combatant, grant: P6TempHpGrant): void {
  grantTemporaryHp(target, grant.sourceId, grant.amount, grant.effectId);
}
