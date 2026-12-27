import type {
  ConcurrentConcealmentSource,
  EntropicShieldAttackInput,
  EntropicShieldAttackResult,
  EntropicShieldState,
  ExistingDamageReductionCandidate,
  ProtectionFromArrowsHitInput,
  ProtectionFromArrowsHitResult,
  ProtectionFromArrowsState,
} from "./types";

/**
 * Reserva máxima de absorção de Protection From Arrows (SRD 3.5: 10 PV/NC, máx. 100).
 * Estender Magia dobra a duração temporal, mas NUNCA multiplica esta reserva.
 */
export function computeProtectionFromArrowsPool(casterLevel: number): number {
  const cl = Math.max(1, Math.floor(casterLevel));
  return Math.min(100, cl * 10);
}

export function createProtectionFromArrowsState(
  casterLevel: number,
): ProtectionFromArrowsState {
  const cl = Math.max(1, Math.floor(casterLevel));
  const maxAbsorption = computeProtectionFromArrowsPool(cl);
  return {
    spellId: "protection-from-arrows",
    casterLevel: cl,
    drAmount: 10,
    bypass: "magic",
    scope: "ranged-weapons-only",
    grantsDrBypassOnOwnAttacks: false,
    maxAbsorption,
    remainingAbsorption: maxAbsorption,
    active: true,
    discharged: false,
  };
}

function selectBestOtherDr(
  candidates: readonly ExistingDamageReductionCandidate[] | undefined,
):
  | { readonly ok: true; readonly best: ExistingDamageReductionCandidate | null }
  | { readonly ok: false; readonly missingStateKeys: readonly string[] } {
  if (!candidates || candidates.length === 0) {
    return { ok: true, best: null };
  }
  let best: ExistingDamageReductionCandidate | null = null;
  for (const c of candidates) {
    if (c.amount <= 0) continue;
    if (c.bypassedByThisHit === "unknown") {
      return { ok: false, missingStateKeys: ["otherActiveDrs.bypassedByThisHit"] };
    }
    if (c.bypassedByThisHit === true) continue;
    if (!best) {
      best = c;
      continue;
    }
    if (c.amount > best.amount) {
      best = c;
    } else if (c.amount === best.amount && !c.hasFinitePool && best.hasFinitePool) {
      // Em empate de valor, RD permanente/sem reserva prevalece para preservar reservas finitas.
      best = c;
    }
  }
  return { ok: true, best };
}

/**
 * Resolve um golpe recebido sob `protection-from-arrows` (SRD 3.5):
 * - Aplica RD 10/mágico EXCLUSIVAMENTE contra armas à distância não-mágicas (`attackKind === "ranged-weapon"`).
 * - NÃO afeta corpo a corpo, raios, toques à distância, magias, armas à distância mágicas ou munição mágica.
 * - NÃO acumula com outra RD: vence a maior RD aplicável; se outra RD permanente empatar ou superar,
 *   a reserva de `protection-from-arrows` NÃO é drenada.
 * - Descarrega imediatamente quando `remainingAbsorption` atinge 0.
 * - Falha fechado (`blocked-missing-state`) se `attackKind`, `isMagicalWeapon` ou bypass de outra RD forem desconhecidos.
 */
export function evaluateProtectionFromArrowsHit(
  input: ProtectionFromArrowsHitInput,
): ProtectionFromArrowsHitResult {
  const { state } = input;
  const rawDamage = Math.max(0, Math.floor(input.rawDamage));

  if (input.attackKind === "unknown") {
    return {
      status: "blocked-missing-state",
      spellId: "protection-from-arrows",
      missingStateKeys: ["attackKind"],
      reasonPt:
        "Protection From Arrows exige classificação do ataque (`ranged-weapon` vs corpo a corpo/magia) para validar elegibilidade de RD.",
    };
  }

  const otherDrEval = selectBestOtherDr(input.otherActiveDrs);
  if (!otherDrEval.ok) {
    return {
      status: "blocked-missing-state",
      spellId: "protection-from-arrows",
      missingStateKeys: otherDrEval.missingStateKeys,
      reasonPt:
        "Há outra RD ativa com status de superação desconhecido; impossível arbitrar sobreposição de RD sem drenar reserva indevidamente.",
    };
  }
  const bestOther = otherDrEval.best;

  const fallbackWithOtherDr = (reasonPt: string): ProtectionFromArrowsHitResult => {
    const otherPrev = bestOther ? Math.min(rawDamage, bestOther.amount) : 0;
    return {
      status: "resolved",
      spellId: "protection-from-arrows",
      applied: false,
      damagePreventedBySpell: 0,
      damagePreventedByOtherDr: otherPrev,
      effectiveDamageTaken: Math.max(0, rawDamage - otherPrev),
      winningDrLabel: otherPrev > 0 && bestOther ? bestOther.sourceLabel : null,
      nextState: state,
      reasonPt,
    };
  };

  if (!state.active || state.discharged || state.remainingAbsorption <= 0) {
    return fallbackWithOtherDr("Protection From Arrows já está inativa ou descarregada.");
  }

  if (input.suppressedByAntimagic) {
    return fallbackWithOtherDr("Protection From Arrows está suprimida por Campo Antimagia.");
  }

  if (rawDamage === 0) {
    return fallbackWithOtherDr("Nenhum dano bruto a reduzir; reserva preservada.");
  }

  if (input.attackKind !== "ranged-weapon") {
    return fallbackWithOtherDr(
      `Protection From Arrows protege apenas contra armas à distância (recebido: ${input.attackKind}); reserva preservada.`,
    );
  }

  if (input.isMagicalWeapon === "unknown") {
    return {
      status: "blocked-missing-state",
      spellId: "protection-from-arrows",
      missingStateKeys: ["isMagicalWeapon"],
      reasonPt:
        "Protection From Arrows exige saber se a arma ou munição à distância é mágica para avaliar superação da RD 10/mágico.",
    };
  }

  if (input.isMagicalWeapon === true) {
    return fallbackWithOtherDr(
      "Arma/munição à distância mágica supera RD 10/mágico de Protection From Arrows; reserva preservada.",
    );
  }

  const spellCap = Math.min(state.drAmount, state.remainingAbsorption);

  // SRD 3.5: RD não acumula (sobreposição). Se outra RD aplicável for maior — ou igual e sem reserva finita — ela vence.
  if (
    bestOther &&
    (bestOther.amount > spellCap || (bestOther.amount === spellCap && !bestOther.hasFinitePool))
  ) {
    const otherPrev = Math.min(rawDamage, bestOther.amount);
    return {
      status: "resolved",
      spellId: "protection-from-arrows",
      applied: false,
      damagePreventedBySpell: 0,
      damagePreventedByOtherDr: otherPrev,
      effectiveDamageTaken: Math.max(0, rawDamage - otherPrev),
      winningDrLabel: bestOther.sourceLabel,
      nextState: state,
      reasonPt: `Outra RD aplicável (${bestOther.sourceLabel}: ${bestOther.amount}) sobrepõe Protection From Arrows (${spellCap}); reserva preservada.`,
    };
  }

  const prevented = Math.min(rawDamage, spellCap);
  const nextRemaining = Math.max(0, state.remainingAbsorption - prevented);
  const discharged = nextRemaining === 0;
  const nextState: ProtectionFromArrowsState = {
    ...state,
    remainingAbsorption: nextRemaining,
    discharged,
    active: !discharged,
  };

  return {
    status: "resolved",
    spellId: "protection-from-arrows",
    applied: prevented > 0,
    damagePreventedBySpell: prevented,
    damagePreventedByOtherDr: 0,
    effectiveDamageTaken: Math.max(0, rawDamage - prevented),
    winningDrLabel: "Protection From Arrows (RD 10/mágico à distância)",
    nextState,
    reasonPt: discharged
      ? `Protection From Arrows preveniu ${prevented} de dano e descarregou ao esgotar a reserva (${state.maxAbsorption}/${state.maxAbsorption}).`
      : `Protection From Arrows preveniu ${prevented} de dano (reserva restante: ${nextRemaining}/${state.maxAbsorption}).`,
  };
}

export function createEntropicShieldState(
  casterId: string,
  casterLevel: number,
): EntropicShieldState {
  return {
    spellId: "entropic-shield",
    casterId,
    casterLevel: Math.max(1, Math.floor(casterLevel)),
    missChancePercent: 20,
    school: "abjuration",
    negatedByTrueSeeing: false,
    negatedBySeeInvisibility: false,
    negatedByBlindsight: false,
    active: true,
  };
}

function isOtherConcealmentActiveAgainstAttacker(
  src: ConcurrentConcealmentSource,
  input: EntropicShieldAttackInput,
): boolean {
  if (input.attackerHasTrueSeeing && src.negatedByTrueSeeing) return false;
  if (input.attackerHasSeeInvisibility && src.negatedBySeeInvisibility) return false;
  if (input.attackerHasBlindsight && src.negatedByBlindsight) return false;
  return true;
}

/**
 * Resolve chance de falha sob `entropic-shield` (SRD 3.5):
 * - 20% de chance de falha contra ataques à distância que exijam jogada de ataque (flechas, raios, toques à distância).
 * - NÃO afeta ataques corpo a corpo nem efeitos à distância sem jogada de ataque (ex.: Mísseis Mágicos, Bola de Fogo).
 * - Como é Abjuração (campo defletor físico-mágico), NÃO é anulada por Visão da Verdade, Ver o Invisível ou Visão às Cegas.
 * - NÃO acumula com Nublar/Deslocamento/Invisibilidade/névoa: prevalece a maior chance de falha aplicável.
 * - Falha fechado (`blocked-missing-state`) se distância (`ranged`/`melee`) ou exigência de jogada de ataque forem desconhecidas.
 */
export function evaluateEntropicShieldAttack(
  input: EntropicShieldAttackInput,
): EntropicShieldAttackResult {
  const missing: string[] = [];
  if (input.attackDistanceKind === "unknown") missing.push("attackDistanceKind");
  if (input.requiresAttackRoll === "unknown") missing.push("requiresAttackRoll");
  if (missing.length > 0) {
    return {
      status: "blocked-missing-state",
      spellId: "entropic-shield",
      missingStateKeys: missing,
      reasonPt:
        "Entropic Shield exige saber se o ataque é à distância e se requer jogada de ataque.",
    };
  }

  let bestPercent: 0 | 20 | 50 = 0;
  let winningSourceLabel: string | null = null;

  for (const src of input.otherConcealmentSources ?? []) {
    if (!isOtherConcealmentActiveAgainstAttacker(src, input)) continue;
    if (src.percent > bestPercent) {
      bestPercent = src.percent;
      winningSourceLabel = src.sourceLabel;
    }
  }

  const eligibleAttack =
    input.attackDistanceKind === "ranged" && input.requiresAttackRoll === true;
  const entropicActive = input.state.active && !input.suppressedByAntimagic && eligibleAttack;
  const entropicPercent: 0 | 20 = entropicActive ? 20 : 0;

  if (entropicPercent > bestPercent) {
    bestPercent = 20;
    winningSourceLabel = "Entropic Shield (20%)";
  }

  if (!input.state.active) {
    return {
      status: "resolved",
      spellId: "entropic-shield",
      entropicShieldApplies: false,
      entropicShieldPercent: 0,
      effectiveMissChancePercent: bestPercent,
      winningSourceLabel,
      stacked: false,
      reasonPt: "Entropic Shield está inativo.",
    };
  }

  if (input.suppressedByAntimagic) {
    return {
      status: "resolved",
      spellId: "entropic-shield",
      entropicShieldApplies: false,
      entropicShieldPercent: 0,
      effectiveMissChancePercent: bestPercent,
      winningSourceLabel,
      stacked: false,
      reasonPt: "Entropic Shield está suprimido por Campo Antimagia.",
    };
  }

  if (!eligibleAttack) {
    return {
      status: "resolved",
      spellId: "entropic-shield",
      entropicShieldApplies: false,
      entropicShieldPercent: 0,
      effectiveMissChancePercent: bestPercent,
      winningSourceLabel,
      stacked: false,
      reasonPt:
        input.attackDistanceKind === "melee"
          ? "Entropic Shield não protege contra ataques corpo a corpo."
          : "Entropic Shield não protege contra efeitos à distância sem jogada de ataque (ex.: Mísseis Mágicos ou áreas).",
    };
  }

  return {
    status: "resolved",
    spellId: "entropic-shield",
    entropicShieldApplies: true,
    entropicShieldPercent: 20,
    effectiveMissChancePercent: bestPercent,
    winningSourceLabel,
    stacked: false,
    reasonPt:
      winningSourceLabel === "Entropic Shield (20%)"
        ? "Entropic Shield concede 20% de chance de falha contra ataque à distância com jogada de ataque (abjuração imune a Visão da Verdade/Ver o Invisível/Visão às Cegas)."
        : `Entropic Shield (20%) está ativo, mas sobreposto sem acumular por ${winningSourceLabel} (${bestPercent}%).`,
  };
}
