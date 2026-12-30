import {hasConditionClock,isDetachedConditionClock} from "./condition-clock";
import type { ActiveEffect, Condition } from "./types";

export const EFFECT_ROUND_SECONDS = 6;
export const HOURS_24_SECONDS = 24 * 3600;
export const HOURS_24_ROUNDS = HOURS_24_SECONDS / EFFECT_ROUND_SECONDS; // 14400
export const LONG_REST_SECONDS = 8 * 3600; // 28800

/** Efeitos cujo efeito principal inclui concessão de PV temporários (SRD 3.5). */
const TEMP_HP_EFFECT_SPEC_IDS = new Set([
  "spell:aid",
  "spell:false-life",
  "spell:vampiric-touch",
  "spell:virtue",
  "spell:heroism-greater",
  "spell:heroes-feast",
]);

/**
 * Indica se um `ActiveEffect` representa efeito instantâneo (duração 0) ou já expirado,
 * não devendo ser listado como buff contínuo nem persistido em `HeroVitals`.
 *
 * IMPORTANTE: nunca classifica `remainingRounds: null` sem `durationKind: "permanent"`
 * como permanente nem como instantâneo — `null` é tratado como duração indefinida (Mestre)
 * ou mantida/concentração conforme `durationKind`.
 */
export function isInstantaneousOrExpiredEffect(eff: ActiveEffect): boolean {
  const kind = eff.durationKind;
  if (kind === "permanent") return false;
  if (kind === "unknown-gm") return false;

  if (typeof eff.durationSeconds === "number" && eff.durationSeconds <= 0) return true;
  if (typeof eff.durationRounds === "number" && eff.durationRounds <= 0) return true;

  if (typeof eff.remainingSeconds === "number" && eff.remainingSeconds <= 0) return true;
  if (typeof eff.remainingRounds === "number" && eff.remainingRounds <= 0) return true;

  return false;
}

/** PV reais já concedidos por Vigor do Urso em Massa. O recibo é por
 * instância (sem duplicar IDs); não confundir com PV temporários nem recalcular
 * pela CON atual, que pode ter sido alterada depois da conjuração. */
export const P6_MASS_CON_EFFECT_ID = "spell:bears-endurance-mass";

export function p6ConHpReceipts(effects: readonly ActiveEffect[] | undefined): number {
  const seen = new Set<string>();
  let bonus = 0;
  for (const effect of effects ?? []) {
    const amount = effect.conBonusHpGranted;
    if (effect.effectSpecId !== P6_MASS_CON_EFFECT_ID || seen.has(effect.id) ||
        typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) continue;
    seen.add(effect.id);
    bonus += Math.floor(amount);
  }
  return bonus;
}

/**
 * Normaliza e sanitiza `ActiveEffect[]` para persistência em `HeroVitals`:
 * - Remove efeitos instantâneos ou já expirados (`<= 0`).
 * - Sincroniza `remainingSeconds` e `remainingRounds` (6s/rodada) em durações finitas.
 * - Preserva `durationKind` explicitamente, sem jamais promover `null` para `"permanent"`.
 */
export function sanitizePersistedActiveEffects(
  effects: readonly ActiveEffect[] | undefined,
): ActiveEffect[] {
  if (!effects || effects.length === 0) return [];
  const result: ActiveEffect[] = [];

  for (const eff of effects) {
    if (isInstantaneousOrExpiredEffect(eff)) continue;
    const cloned = structuredClone(eff);

    if (cloned.durationKind === "permanent") {
      cloned.remainingRounds = null;
      delete cloned.remainingSeconds;
      result.push(cloned);
      continue;
    }

    const hasFiniteSec = typeof cloned.remainingSeconds === "number" && Number.isFinite(cloned.remainingSeconds);
    const hasFiniteRounds = typeof cloned.remainingRounds === "number" && Number.isFinite(cloned.remainingRounds);

    if (hasFiniteSec) {
      const sec = Math.max(1, Math.floor(cloned.remainingSeconds!));
      cloned.remainingSeconds = sec;
      cloned.remainingRounds = Math.ceil(sec / EFFECT_ROUND_SECONDS);
    } else if (hasFiniteRounds) {
      const rounds = Math.max(1, Math.floor(cloned.remainingRounds!));
      cloned.remainingRounds = rounds;
      cloned.remainingSeconds = rounds * EFFECT_ROUND_SECONDS;
    } else if (!cloned.durationKind) {
      // Legado com `remainingRounds: null` sem semântica explícita: explicita como indefinido do Mestre,
      // nunca assumindo "permanent".
      cloned.durationKind = "unknown-gm";
    }

    const isPersistent =
      Boolean(cloned.isPersistentSpell) || cloned.metamagic?.featId === "persistent-spell";
    if (isPersistent && cloned.durationKind !== "hours-24") {
      cloned.durationKind = "hours-24";
      cloned.isPersistentSpell = true;
      if (cloned.remainingSeconds === undefined) {
        cloned.remainingSeconds = HOURS_24_SECONDS;
        cloned.remainingRounds = HOURS_24_ROUNDS;
      }
      if (cloned.durationSeconds === undefined) {
        cloned.durationSeconds = HOURS_24_SECONDS;
        cloned.durationRounds = HOURS_24_ROUNDS;
      }
    }

    result.push(cloned);
  }

  return result;
}

export interface TickActiveEffectsResult {
  next: ActiveEffect[];
  expired: ActiveEffect[];
  removedConditions: Condition[];
  tempHpEffectExpired: boolean;
}

/**
 * Avança o tempo de jogo (em segundos narrativos, jamais relógio de parede) sobre `ActiveEffect[]`.
 *
 * Regras:
 * - `elapsedSeconds <= 0` sem descanso/limpeza: não expira nada (mesa pausada preserva todos os efeitos).
 * - `"permanent"`: jamais expira por relógio ou descanso longo (somente dissipação/remoção explícita).
 * - `"concentration"`: expira imediatamente em descanso longo (`isLongRest: true`) ou ao atingir o limite finito.
 * - `"sustained"`: respeita limite finito se existir; se indefinido, permanece até limpeza explícita.
 * - `"unknown-gm"`: jamais vira permanente e não expira sozinho por relógio; só limpa se `clearTemporaryConditions: true`.
 * - Finitos (`"rounds"`, `"minutes"`, `"hours"`, `"hours-24"`): decrementam em segundos exatos (6s/rodada)
 *   e expiram ao atingir `<= 0` (ou se `clearTemporaryConditions: true`).
 *   Assim, uma Magia Persistente (24h = 86.400s) após descanso de 8h (28.800s) continua ativa com 16h restantes,
 *   mas expira após 24h completas (diferente de `"permanent"`).
 */
export function tickActiveEffectsGameTime(
  effects: readonly ActiveEffect[] | undefined,
  elapsedSeconds: number,
  opts?: {
    isLongRest?: boolean;
    clearTemporaryConditions?: boolean;
  },
): TickActiveEffectsResult {
  const sanitized = sanitizePersistedActiveEffects(effects);
  const deltaSec = Math.max(0, Math.floor(elapsedSeconds));
  const isLongRest = Boolean(opts?.isLongRest);
  const clearTemporary = Boolean(opts?.clearTemporaryConditions);

  if (sanitized.length === 0 || (deltaSec === 0 && !isLongRest && !clearTemporary)) {
    return {
      next: sanitized,
      expired: [],
      removedConditions: [],
      tempHpEffectExpired: false,
    };
  }

  const next: ActiveEffect[] = [];
  const expired: ActiveEffect[] = [];

  for (const eff of sanitized) {
    const kind = eff.durationKind;
    // An undetached/invalid combat anchor is not a game-time clock. Explicit
    // cleanup may still remove it; otherwise avoid guessing elapsed time.
    if(hasConditionClock(eff)&&!isDetachedConditionClock(eff)){
      if(clearTemporary)expired.push(eff);else next.push(eff);continue;
    }

    // 1. Efeito permanente sobrevive ao relógio e ao descanso comum
    if (kind === "permanent") {
      next.push(eff);
      continue;
    }

    // 2. Concentração não se mantém durante descanso longo (sono) ou limpeza explícita
    if (kind === "concentration") {
      if (isLongRest || clearTemporary) {
        expired.push(eff);
        continue;
      }
      if (typeof eff.remainingSeconds === "number") {
        const rem = Math.max(0, eff.remainingSeconds - deltaSec);
        if (rem <= 0) {
          expired.push(eff);
          continue;
        }
        next.push({
          ...eff,
          remainingSeconds: rem,
          remainingRounds: Math.ceil(rem / EFFECT_ROUND_SECONDS),
        });
      } else {
        next.push(eff);
      }
      continue;
    }

    // 3. Mantido / sustentado
    if (kind === "sustained") {
      if (clearTemporary) {
        expired.push(eff);
        continue;
      }
      if (typeof eff.remainingSeconds === "number") {
        const rem = Math.max(0, eff.remainingSeconds - deltaSec);
        if (rem <= 0) {
          expired.push(eff);
          continue;
        }
        next.push({
          ...eff,
          remainingSeconds: rem,
          remainingRounds: Math.ceil(rem / EFFECT_ROUND_SECONDS),
        });
      } else {
        next.push(eff);
      }
      continue;
    }

    // 4. Duração indefinida do Mestre (nunca vira permanente; só limpa se explicitamente pedido)
    if (kind === "unknown-gm" || typeof eff.remainingSeconds !== "number") {
      if (clearTemporary) {
        expired.push(eff);
      } else {
        next.push(eff);
      }
      continue;
    }

    // 5. Duração finita (rodadas / minutos / horas / dias / 24h persistente)
    if (clearTemporary) {
      expired.push(eff);
      continue;
    }
    const rem = Math.max(0, eff.remainingSeconds - deltaSec);
    if (rem <= 0) {
      expired.push(eff);
      continue;
    }
    next.push({
      ...eff,
      remainingSeconds: rem,
      remainingRounds: Math.ceil(rem / EFFECT_ROUND_SECONDS),
    });
  }

  // Overlapping Mass Bear's Endurance sources are independent clocks with
  // one real-HP receipt. Preserve the already-paid receipt on a surviving
  // occurrence rather than removing HP while a same-strength cast is active.
  const survivingMass = next.find(e => e.effectSpecId === P6_MASS_CON_EFFECT_ID);
  const transferred = p6ConHpReceipts(expired);
  if (survivingMass && transferred > 0) {
    const paid = p6ConHpReceipts(next) + transferred;
    for (const eff of [...next, ...expired]) {
      if (eff.effectSpecId === P6_MASS_CON_EFFECT_ID) delete eff.conBonusHpGranted;
    }
    survivingMass.conBonusHpGranted = paid;
  }

  const survivingConditions = new Set<Condition>();
  for (const eff of next) {
    for (const c of eff.conditions) survivingConditions.add(c);
  }
  const removedConditionSet = new Set<Condition>();
  const rawClaims=new Set(expired.flatMap(e=>e.untrackedConditionClaims??[]));
  for (const eff of expired) {
    for (const c of eff.conditions) {
      if (!survivingConditions.has(c)&&!rawClaims.has(c)) removedConditionSet.add(c);
    }
  }

  const tempHpEffectExpired = expired.some((eff) => TEMP_HP_EFFECT_SPEC_IDS.has(eff.effectSpecId));

  return {
    next,
    expired,
    removedConditions: Array.from(removedConditionSet),
    tempHpEffectExpired,
  };
}

/** Verifica se há ao menos um efeito sobrevivente conhecido que concede PV temporários. */
export function hasSurvivingTempHpEffect(effects: readonly ActiveEffect[] | undefined): boolean {
  return Boolean(effects?.some((eff) => TEMP_HP_EFFECT_SPEC_IDS.has(eff.effectSpecId)));
}
