import { effectiveBab } from "../base-attack";
import {
  applyCombatantAbilityDamage,
  canPayAbilityDamageCost,
  healCombatantAbilityDamage,
} from "../ability-damage";
import { hasBoundVestige, resolveVestigeBindingCheck } from "../binder";
import { abilityModifier, iterativePenalties, SIZE_ATTACK_MOD } from "../character";
import { applyReflexDamageWithEvasion, effectiveSaveBreakdown, resolveSavingThrow } from "../checks";
import { enqueuePendingRoll, shouldPromptInteractiveRollForCombatant } from "../interactive-rolls/core";
import { saveBannerText } from "../interactive-rolls/combat-runtime";
import { applyActiveEffect, hasCondition, heal, isImmuneToCriticalHits } from "../conditions";
import { rollD20, rollDice, rollDie, type Rng } from "../dice";
import {
  combatCoverBonus,
  combatDistanceFeet,
  hasCombatantLineOfEffect,
  hasCombatantLineOfSight,
} from "../terrain";
import { effectiveSpellResistance } from "../spells/p1b-rules";
import { computeP2SpellConcealment } from "../spells/p2-rules";
import type {
  CombatAction,
  CombatEvent,
  CombatState,
  Combatant,
  DamageType,
  DieRoll,
  PendingHellfireShield,
} from "../types";
import {
  getWarlockInvocation,
  hellfireBlastExtraDice,
  hellfireShieldSaveDc,
  resolveEldritchBlastMetrics,
} from "../warlock";
import { concentrationBonus, hasFeat, penetrationBonus } from "./feats";
import { visionMagicSuppressedAt } from "../vision-magic";
import { computeHiddenEnemyIdsForTeam } from "../combat-vision";
import { canCastSpellInCurrentForm } from "../transformation";
import { activeNegativeLevels } from "../negative-levels";
import { effectiveAbilityScore, effectiveRulesVersion } from "./maneuvers";
import { activeEffectAttackBonus, adjustDamageForType } from "./monster-specials";

export interface WarlockCombatHooks {
  log: (state: CombatState, event: CombatEvent) => void;
  hurt: (
    state: CombatState,
    target: Combatant,
    amount: number,
    optionsOrType?: { ignoreDr?: boolean; damageType?: DamageType } | DamageType,
  ) => number;
  combatantAc: (
    target: Combatant,
    attacker: Combatant | null,
    kind: "normal" | "touch" | "flat",
    cover: number,
    opts?: { movementAoo?: boolean; state?: CombatState; attackRange?: "melee" | "ranged" },
  ) => number;
  faceToward: (actor: Combatant, pos: Combatant["position"]) => void;
  flankingBonus: (state: CombatState, attacker: Combatant, target: Combatant) => number;
  engagedInMelee: (state: CombatState, attacker: Combatant, target: Combatant) => boolean;
  listedHp: (target: Combatant) => number | undefined;
  checkEnd: (state: CombatState) => void;
  getConcealmentPercent?: (attacker: Combatant, target: Combatant, state: CombatState) => number;
}

function checkInvocationConcealment(
  state: CombatState,
  actor: Combatant,
  target: Combatant,
  rng: Rng,
  label: string,
  ranged: boolean,
  hooks: WarlockCombatHooks,
): boolean {
  const externalConcealment = hooks.getConcealmentPercent?.(actor, target, state) ?? 0;
  const p2Concealment = computeP2SpellConcealment(state, actor, target, {
    isRangedAttackRoll: ranged,
  });
  const concealment = Math.max(externalConcealment, p2Concealment.percent);
  if (concealment <= 0) return true;
  const isAbjurationMissChance =
    Boolean(p2Concealment.fromAbjuration) && p2Concealment.percent >= externalConcealment;
  if (!isAbjurationMissChance && ranged && hasFeat(actor, "improved-precise-shot") && concealment < 50) return true;
  const pctRoll = rollDie(rng, 100);
  const missed = pctRoll <= concealment;
  const desc =
    concealment >= 50
      ? `Camuflagem total (${concealment}%)`
      : `Camuflagem (${concealment}%)`;
  hooks.log(state, {
    type: missed ? "miss" : "check",
    actorId: actor.id,
    targetId: target.id,
    dice: [{ sides: 100, value: pctRoll }],
    dc: concealment,
    total: pctRoll,
    tag: "concealment",
    message: missed
      ? `${label} erra ${target.name} por ${desc}: d% ${pctRoll} ≤ ${concealment}%.`
      : `${label} atravessa ${desc} contra ${target.name}: d% ${pctRoll} > ${concealment}%.`,
  });
  return !missed;
}

const EXECUTABLE_ESSENCE_IDS = new Set([
  "brimstone-blast",
  "hellrime-blast",
  "frightful-blast",
  "vitriolic-blast",
]);

const EXECUTABLE_UTILITY_IDS = new Set(["see-the-unseen", "fell-flight"]);

export function actorKnowsInvocation(actor: Combatant, id: string): boolean {
  return Boolean(actor.warlockInvocations?.includes(id));
}

export function executableEssencesForActor(actor: Combatant): string[] {
  return (actor.warlockInvocations ?? []).filter((id) => EXECUTABLE_ESSENCE_IDS.has(id));
}

export function glaiveReachForActor(actor: Combatant): number {
  return actor.size === "large" ? 15 : 10;
}

export function isProtectedByStormsEyeAura(state: CombatState, target: Combatant): boolean {
  if ((target.fearAuraSuppressRadiusFeet ?? 0) > 0) return true;
  for (const ally of state.combatants) {
    if (ally.team !== target.team || hasCondition(ally, "dead") || ally.hp <= 0) continue;
    const radius = ally.fearAuraSuppressRadiusFeet ?? 0;
    if (radius <= 0) continue;
    if (combatDistanceFeet(state, ally, target) <= radius) return true;
  }
  return false;
}

function rollArcaneSpellFailureForInvocation(
  state: CombatState,
  actor: Combatant,
  rng: Rng,
  label: string,
  hooks: WarlockCombatHooks,
): boolean {
  const asf = Math.max(0, Math.min(100, actor.warlockInvocationAsfPercent ?? 0));
  if (asf <= 0) return true;
  const pct = rollDie(rng, 100);
  const failed = pct <= asf;
  hooks.log(state, {
    type: failed ? "miss" : "check",
    actorId: actor.id,
    dice: [{ sides: 100, value: pct }],
    dc: asf,
    total: pct,
    tag: "asf",
    check: {
      kind: "special",
      subkind: "custom",
      actorId: actor.id,
      targetId: actor.id,
      sourceLabel: `Falha Arcana (${asf}%)`,
      dice: [{ sides: 100, value: pct }],
      total: pct,
      dc: asf,
      status: failed ? "fail" : "success",
      appliedSummary: failed ? "Invocação perdida por falha arcana" : "Supera falha arcana",
      rulesVersion: effectiveRulesVersion(state),
    },
    message: failed
      ? `Falha arcana (${asf}%): d% ${pct} ≤ ${asf}% — ${actor.name} falha ao canalizar ${label}.`
      : `Falha arcana (${asf}%): d% ${pct} > ${asf}% — ${actor.name} supera a interferência de armadura.`,
  });
  return !failed;
}

/** Utility invocations are spell-like, at will, self-only and pay a standard action
 * through the same host/AoO continuation used by blast. One atomic effect per
 * invocation: dispelling See the Unseen removes both of its benefits. */
export function resolveWarlockUtilityAction(
  state: CombatState, actor: Combatant, action: CombatAction, rng: Rng,
  hooks: WarlockCombatHooks, opts: { skipConcentration?: boolean } = {},
): void {
  const id = action.abilityId ?? "";
  const inv = getWarlockInvocation(id);
  if (!EXECUTABLE_UTILITY_IDS.has(id) || !inv || !actorKnowsInvocation(actor, id) ||
      (id === "fell-flight" && actor.speed < 5) ||
      (actor.effectiveInvokingLevel ?? actor.warlockClassLevel ?? 0) <= 0 ||
      action.targetId !== actor.id || !canCastSpellInCurrentForm(actor).allowed) {
    throw new Error("Invocação utilitária indisponível.");
  }
  if (visionMagicSuppressedAt(state, actor)) return;
  if (!opts.skipConcentration && action.defensive) {
    const dc = 15 + inv.equivalentSpellLevel;
    const roll = rollD20(rng);
    const bonus = concentrationBonus(actor);
    const total = roll + bonus;
    hooks.log(state, {
      type: "concentration", actorId: actor.id, dice: [{ sides: 20, value: roll }],
      bonus, dc, total,
      message: total >= dc
        ? `${actor.name} invoca ${inv.namePt} na defensiva (${total} vs CD ${dc}).`
        : `${actor.name} falha na Concentração (${total} vs CD ${dc}) e perde ${inv.namePt}.`,
    });
    if (total < dc) return;
  }
  if (!rollArcaneSpellFailureForInvocation(state, actor, rng, inv.namePt, hooks)) return;
  const durationRounds = 14400; // 24h at six seconds per round, independent of CL
  const cl = Math.max(1, (actor.invocationCasterLevel ?? actor.effectiveInvokingLevel ?? actor.casterLevel) - activeNegativeLevels(actor));
  const spec = `invocation:${id}`;
  applyActiveEffect(actor, {
    id: `eff-${id}-${actor.id}-${state.round}-${state.log.length}`,
    effectSpecId: spec, rulesVersion: effectiveRulesVersion(state),
    sourceActorId: actor.id, sourceLabel: "Invocação", label: inv.namePt,
    appliedRound: state.round, durationKind: "hours", durationRounds,
    remainingRounds: durationRounds, durationSeconds: 86400, remainingSeconds: 86400,
    casterLevel: cl, dispellable: true, school: id === "fell-flight" ? "transmutation" : "divination",
    conditions: [],
    ...(id === "fell-flight" ? { grantsFlight: {
      sourceKind: "ability" as const, sourceId: spec, labelPt: inv.namePt,
      speedFeet: Math.max(5, actor.speed), maneuverability: "good" as const,
      suppressedByAntimagic: true,
    } } : {}),
  });
  hooks.log(state, {
    type: "buff", actorId: actor.id, targetId: actor.id, tag: "warlock-invocation",
    message: `${actor.name} invoca ${inv.namePt} durante 24 horas.`,
  });
}

function checkInvocationSpellResistance(
  state: CombatState,
  actor: Combatant,
  target: Combatant,
  rng: Rng,
  label: string,
  srApplies: boolean,
  hooks: WarlockCombatHooks,
): boolean {
  const sr = effectiveSpellResistance(target);
  if (!srApplies || sr <= 0) return true;
  const cl = Math.max(1, actor.invocationCasterLevel ?? actor.effectiveInvokingLevel ?? actor.casterLevel);
  const pen = penetrationBonus(actor);
  const roll = rollD20(rng);
  const bonus = cl + pen;
  const total = roll + bonus;
  const passed = total >= sr;
  hooks.log(state, {
    type: passed ? "check" : "miss",
    actorId: actor.id,
    targetId: target.id,
    dice: [{ sides: 20, value: roll }],
    bonus,
    dc: sr,
    total,
    tag: "spell-resistance",
    check: {
      kind: "special",
      subkind: "spell-resistance",
      actorId: actor.id,
      targetId: target.id,
      sourceLabel: `Resistência à Magia (${label})`,
      dice: [{ sides: 20, value: roll }],
      bonus,
      modifiers: [
        { label: "NC Invocação", value: cl },
        ...(pen > 0 ? [{ label: "Penetração", value: pen }] : []),
      ],
      total,
      dc: sr,
      status: passed ? "success" : "fail",
      appliedSummary: passed ? "Supera RM" : "Bloqueado por RM",
      rulesVersion: effectiveRulesVersion(state),
    },
    message: passed
      ? `${actor.name} vence a Resistência à Magia de ${target.name} com ${label} (${roll}+${bonus}=${total} vs RM ${sr}).`
      : `${target.name} resiste a ${label} de ${actor.name} pela Resistência à Magia (${roll}+${bonus}=${total} vs RM ${sr}).`,
  });
  return passed;
}

function payHellfireConCost(
  state: CombatState,
  actor: Combatant,
  sourceLabel: string,
  hooks: WarlockCombatHooks,
): boolean {
  const check = canPayAbilityDamageCost(actor, "con", 1);
  if (!check.ok) {
    throw new Error(check.reason);
  }
  const outcome = applyCombatantAbilityDamage(actor, "con", 1);
  hooks.log(state, {
    type: "condition",
    actorId: actor.id,
    targetId: actor.id,
    tag: "hellfire-con-cost",
    total: 1,
    message: `${actor.name} paga 1 de dano de CON por ${sourceLabel} (CON efetiva: ${outcome.remainingScore}${outcome.hpDelta !== 0 ? `, PV ${outcome.hpDelta}` : ""}${outcome.died ? " — morre por CON 0!" : ""}).`,
  });
  if (outcome.died) {
    hooks.checkEnd(state);
    return false;
  }
  return true;
}

function applyEssenceRiderEffect(
  state: CombatState,
  actor: Combatant,
  target: Combatant,
  essenceId: string | undefined,
  saveDc: number,
  rng: Rng,
  hooks: WarlockCombatHooks,
): void {
  if (!essenceId || hasCondition(target, "dead") || target.hp <= -10) return;
  const invLevel = Math.max(1, actor.effectiveInvokingLevel ?? actor.warlockClassLevel ?? 1);
  const dotRounds = Math.max(1, Math.floor(invLevel / 5));
  const rulesVersion = effectiveRulesVersion(state);

  if (essenceId === "brimstone-blast") {
    const save = resolveSavingThrow(
      rng,
      target,
      "ref",
      saveDc,
      { source: "ability", sourceLabel: "Rajada de Enxofre" },
      { actorId: actor.id, naturalAuto: true, rulesVersion, dynamic: true },
    );
    hooks.log(state, {
      type: "save",
      actorId: actor.id,
      targetId: target.id,
      saveType: "ref",
      dice: save.outcome.dice,
      bonus: save.bonus,
      dc: saveDc,
      total: save.total,
      modifiers: save.modifiers,
      natural: save.natural,
      check: save.outcome,
      message: save.passed
        ? `${target.name} evita incendiar-se contra Rajada de Enxofre (Ref ${save.total} vs CD ${saveDc}).`
        : `${target.name} pega fogo pela Rajada de Enxofre (Ref ${save.total} vs CD ${saveDc}; 2d6 fogo/rodada por ${dotRounds} rodada${dotRounds > 1 ? "s" : ""}).`,
    });
    if (!save.passed) {
      applyActiveEffect(target, {
        id: `brimstone-${actor.id}-${state.round}-${state.log.length}`,
        effectSpecId: "invocation:brimstone-burn",
        rulesVersion,
        sourceActorId: actor.id,
        appliedRound: state.round,
        durationRounds: dotRounds,
        remainingRounds: dotRounds,
        conditions: [],
        dc: saveDc,
        label: "Chamas de Enxofre",
        dotDamageDice: "2d6",
        dotDamageType: "fire",
      });
    }
  } else if (essenceId === "hellrime-blast") {
    const save = resolveSavingThrow(
      rng,
      target,
      "fort",
      saveDc,
      { source: "ability", sourceLabel: "Rajada de Geada Infernal" },
      { actorId: actor.id, naturalAuto: true, rulesVersion, dynamic: true },
    );
    hooks.log(state, {
      type: "save",
      actorId: actor.id,
      targetId: target.id,
      saveType: "fort",
      dice: save.outcome.dice,
      bonus: save.bonus,
      dc: saveDc,
      total: save.total,
      modifiers: save.modifiers,
      natural: save.natural,
      check: save.outcome,
      message: save.passed
        ? `${target.name} resiste ao frio entorpecente da Geada Infernal (Fort ${save.total} vs CD ${saveDc}).`
        : `${target.name} sofre −4 em Destreza por 10 min pela Geada Infernal (Fort ${save.total} vs CD ${saveDc}).`,
    });
    if (!save.passed) {
      applyActiveEffect(target, {
        id: `hellrime-${actor.id}-${state.round}-${state.log.length}`,
        effectSpecId: "invocation:hellrime-dex-penalty",
        rulesVersion,
        sourceActorId: actor.id,
        appliedRound: state.round,
        durationRounds: 100,
        remainingRounds: 100,
        conditions: [],
        dc: saveDc,
        label: "Geada Infernal (−4 DES)",
        abilityBonus: { dex: -4 },
      });
    }
  } else if (essenceId === "frightful-blast") {
    if (isProtectedByStormsEyeAura(state, target)) {
      hooks.log(state, {
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: `${target.name} está protegido contra o medo da Rajada Aterradora pelo Estandarte do Olho da Tempestade.`,
      });
      return;
    }
    const save = resolveSavingThrow(
      rng,
      target,
      "will",
      saveDc,
      { source: "ability", descriptor: "fear", sourceLabel: "Rajada Aterradora" },
      { actorId: actor.id, naturalAuto: true, rulesVersion, dynamic: true },
    );
    hooks.log(state, {
      type: "save",
      actorId: actor.id,
      targetId: target.id,
      saveType: "will",
      dice: save.outcome.dice,
      bonus: save.bonus,
      dc: saveDc,
      total: save.total,
      modifiers: save.modifiers,
      natural: save.natural,
      check: save.outcome,
      message: save.immune
        ? `${target.name} é imune à Rajada Aterradora (${save.immuneReason}).`
        : save.passed
          ? `${target.name} resiste à Rajada Aterradora (Von ${save.total} vs CD ${saveDc}).`
          : `${target.name} fica abalado por 10 rodadas pela Rajada Aterradora (Von ${save.total} vs CD ${saveDc}).`,
    });
    if (!save.immune && !save.passed) {
      applyActiveEffect(target, {
        id: `frightful-${actor.id}-${state.round}-${state.log.length}`,
        effectSpecId: "invocation:frightful-shaken",
        rulesVersion,
        sourceActorId: actor.id,
        appliedRound: state.round,
        durationRounds: 10,
        remainingRounds: 10,
        conditions: ["shaken"],
        dc: saveDc,
        label: "Rajada Aterradora (Abalado)",
      });
    }
  } else if (essenceId === "vitriolic-blast") {
    applyActiveEffect(target, {
      id: `vitriolic-${actor.id}-${state.round}-${state.log.length}`,
      effectSpecId: "invocation:vitriolic-acid",
      rulesVersion,
      sourceActorId: actor.id,
      appliedRound: state.round,
      durationRounds: dotRounds,
      remainingRounds: dotRounds,
      conditions: [],
      label: "Ácido Vitriólico",
      dotDamageDice: "2d6",
      dotDamageType: "acid",
    });
  }
}

function resolveBlastCritMultiplier(
  state: CombatState,
  actor: Combatant,
  target: Combatant,
  d20: number,
  attackBonus: number,
  touchAc: number,
  rng: Rng,
  label: string,
  preposition: "na" | "com",
  hooks: WarlockCombatHooks,
): number {
  if (d20 !== 20) return 1;
  const critImmunity = isImmuneToCriticalHits(target);
  if (critImmunity.immune) {
    hooks.log(state, {
      type: "crit-fail",
      actorId: actor.id,
      targetId: target.id,
      tag: "crit-immune",
      message: `${target.name} é imune a acertos críticos (${critImmunity.reasonPt}) — acerto normal ${preposition} ${label}.`,
    });
    return 1;
  }

  const confirmRoll = rollD20(rng);
  const confirmTotal = confirmRoll + attackBonus;
  const confirmNatural: 1 | 20 | undefined =
    confirmRoll === 20 ? 20 : confirmRoll === 1 ? 1 : undefined;
  const confirmed = confirmRoll !== 1 && (confirmRoll === 20 || confirmTotal >= touchAc);
  let critMultiplier = 1;
  let negatedByFort = false;
  if (confirmed) {
    const fort = target.fortificationPercent ?? 0;
    if (fort > 0) {
      const fortRoll = rollDie(rng, 100);
      if (fortRoll <= fort) {
        negatedByFort = true;
        hooks.log(state, {
          type: "info",
          actorId: target.id,
          targetId: target.id,
          dice: [{ sides: 100, value: fortRoll }],
          dc: fort,
          total: fortRoll,
          tag: "fortification",
          message: `Fortificação (${fort}%): d% ${fortRoll} ≤ ${fort}% — ${target.name} anula o dano crítico!`,
        });
      } else {
        critMultiplier = 2;
      }
    } else {
      critMultiplier = 2;
    }
  }
  hooks.log(state, {
    type: critMultiplier > 1 ? "crit" : "crit-fail",
    actorId: actor.id,
    targetId: target.id,
    dice: [{ sides: 20, value: confirmRoll }],
    bonus: attackBonus,
    dc: touchAc,
    total: confirmTotal,
    ...(confirmNatural ? { natural: confirmNatural } : {}),
    message:
      critMultiplier > 1
        ? `Crítico confirmado (×2) ${preposition} ${label}!`
        : negatedByFort
          ? `Dano crítico negado por Fortificação ${preposition} ${label} — acerto normal.`
          : `Crítico não confirmado ${preposition} ${label}.`,
  });
  return critMultiplier;
}

function dealBlastHitDamage(
  state: CombatState,
  actor: Combatant,
  target: Combatant,
  metrics: ReturnType<typeof resolveEldritchBlastMetrics>,
  critMultiplier: number,
  rng: Rng,
  label: string,
  hooks: WarlockCombatHooks,
): void {
  const baseRolls: DieRoll[] = [];
  let baseTotal = 0;
  for (let i = 0; i < critMultiplier; i += 1) {
    const r = rollDice(rng, `${metrics.baseDice}d6`);
    baseTotal += r.total;
    for (const v of r.rolls) baseRolls.push({ sides: 6, value: v });
  }
  // Rajada Mística é Sp (não arma física): ignora RD física; essência define tipo elemental.
  const baseDealt = hooks.hurt(state, target, baseTotal, {
    ignoreDr: true,
    damageType: metrics.damageType,
  });

  let hellfireTotal = 0;
  let hellfireDealt = 0;
  const hellfireRolls: DieRoll[] = [];
  if (metrics.hellfireDice > 0 && !hasCondition(target, "dead")) {
    const hr = rollDice(rng, `${metrics.hellfireDice}d6`);
    hellfireTotal = hr.total;
    for (const v of hr.rolls) hellfireRolls.push({ sides: 6, value: v });
    // Fogo Infernal NÃO é fogo comum: ignora RD física e ignora resistência/imunidade a fogo!
    hellfireDealt = hooks.hurt(state, target, hellfireTotal, {
      ignoreDr: true,
      damageType: "hellfire",
    });
  }

  const totalDealt = baseDealt + hellfireDealt;
  const allDice = [...baseRolls, ...hellfireRolls];
  const hpNote = hooks.listedHp(target);
  const breakdown =
    metrics.hellfireDice > 0
      ? `${baseDealt} (${metrics.baseDice}d6${critMultiplier > 1 ? "×2" : ""} ${metrics.damageType}) + ${hellfireDealt} (${metrics.hellfireDice}d6 fogo infernal)`
      : `${baseDealt} (${metrics.baseDice}d6${critMultiplier > 1 ? "×2" : ""})`;
  hooks.log(state, {
    type: "damage",
    actorId: actor.id,
    targetId: target.id,
    dice: allDice,
    bonus: 0,
    total: baseTotal + hellfireTotal,
    dealt: totalDealt,
    tag: metrics.hellfireDice > 0 ? "hellfire-blast" : "eldritch-blast",
    message: `${target.name} sofre ${totalDealt} de dano de ${label} [${breakdown}]${hpNote !== undefined ? ` (PV ${hpNote})` : ""}.`,
  });

  applyEssenceRiderEffect(state, actor, target, metrics.essence?.id, metrics.saveDc, rng, hooks);
  hooks.checkEnd(state);
}

export function resolveEldritchBlastAction(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  rng: Rng,
  hooks: WarlockCombatHooks,
  opts: { skipConcentration?: boolean; skipAsf?: boolean } = {},
): void {
  const target = state.combatants.find((c) => c.id === action.targetId);
  if (!target) throw new Error("Alvo inválido para Rajada Mística");
  const effInv = actor.effectiveInvokingLevel ?? actor.warlockClassLevel ?? 0;
  if (effInv <= 0) throw new Error("Combatente não possui Rajada Mística.");
  if (action.shapeId && !actorKnowsInvocation(actor, action.shapeId)) {
    throw new Error(`Forma de rajada não conhecida: ${action.shapeId}`);
  }
  if (action.shapeId === "eldritch-glaive") {
    throw new Error("Glaive Mística exige ação de rodada completa (eldritch-glaive).");
  }
  if (action.essenceId && !actorKnowsInvocation(actor, action.essenceId)) {
    throw new Error(`Essência mística não conhecida: ${action.essenceId}`);
  }
  const useHellfire = Boolean(action.hellfire);
  if (useHellfire && (actor.hellfireWarlockLevel ?? 0) <= 0) {
    throw new Error("Fogo Infernal exige níveis em Bruxo do Fogo Infernal (Hellfire Warlock).");
  }

  const metrics = resolveEldritchBlastMetrics({
    effectiveInvokingLevel: effInv,
    invocationCasterLevel: actor.invocationCasterLevel ?? effInv,
    hellfireWarlockLevel: actor.hellfireWarlockLevel ?? 0,
    chaScore: effectiveAbilityScore(actor, "cha"),
    shapeId: action.shapeId,
    essenceId: action.essenceId,
    hellfire: useHellfire,
  });
  if (metrics.error) throw new Error(metrics.error);

  const dist = combatDistanceFeet(state, actor, target);
  if (dist > metrics.rangeFeet) {
    throw new Error(`Alvo fora do alcance da Rajada Mística (${metrics.rangeFeet} pés).`);
  }
  const cover = combatCoverBonus(state, actor, target, { melee: false });
  if (
    cover >= 99 ||
    !hasCombatantLineOfSight(state, actor, target) ||
    !hasCombatantLineOfEffect(state, actor, target)
  ) {
    throw new Error("Sem linha de visão/efeito até o alvo.");
  }

  if (useHellfire) {
    const canPay = canPayAbilityDamageCost(actor, "con", 1);
    if (!canPay.ok) throw new Error(canPay.reason);
  }

  hooks.faceToward(actor, target.position);
  const label = [
    useHellfire ? "Rajada Mística Infernal" : "Rajada Mística",
    metrics.shape ? metrics.shape.namePt : null,
    metrics.essence ? metrics.essence.namePt : null,
  ]
    .filter(Boolean)
    .join(" · ");

  // Conjuração na defensiva (Concentração CD 15 + nível equivalente)
  if (!opts.skipConcentration && action.defensive) {
    const dc = metrics.defensiveConcentrationDc;
    const roll = rollD20(rng);
    const bonus = concentrationBonus(actor);
    const total = roll + bonus;
    hooks.log(state, {
      type: "concentration",
      actorId: actor.id,
      dice: [{ sides: 20, value: roll }],
      bonus,
      dc,
      total,
      message:
        total >= dc
          ? `${actor.name} invoca ${label} na defensiva (${total} vs CD ${dc}).`
          : `${actor.name} falha na Concentração (${total} vs CD ${dc}) e perde ${label}.`,
    });
    if (total < dc) return;
  }

  // Falha Arcana (armadura média/pesada, escudo ou Pele Ectoplásmica conforme regra)
  if (!opts.skipAsf && !rollArcaneSpellFailureForInvocation(state, actor, rng, label, hooks)) {
    return;
  }

  // Custo de 1 CON do Fogo Infernal pago NA ATIVAÇÃO (mesmo se o ataque errar!)
  if (useHellfire) {
    const survived = payHellfireConCost(state, actor, label, hooks);
    if (!survived) return;
  }

  const dexMod = abilityModifier(effectiveAbilityScore(actor, "dex"));
  const sizeMod = SIZE_ATTACK_MOD[actor.size];
  const bless = activeEffectAttackBonus(actor);
  const pointBlank = dist <= 30 && hasFeat(actor, "point-blank-shot") ? 1 : 0;
  const intoMelee =
    hooks.engagedInMelee(state, actor, target) && !hasFeat(actor, "precise-shot") ? -4 : 0;
  const ignoreCover = hasFeat(actor, "improved-precise-shot") && cover < 99;
  const appliedCover = cover >= 99 || ignoreCover ? 0 : cover;
  const attackBonus = effectiveBab(actor) + dexMod + sizeMod + bless + pointBlank + intoMelee;
  const touchAc = hooks.combatantAc(target, actor, "touch", appliedCover, {
    state,
    attackRange: "ranged",
  });
  const d20 = rollD20(rng);
  const total = d20 + attackBonus;
  const hits = d20 !== 1 && (d20 === 20 || total >= touchAc);

  hooks.log(state, {
    type: hits ? "hit" : "miss",
    actorId: actor.id,
    targetId: target.id,
    attackKind: "ranged-touch",
    dice: [{ sides: 20, value: d20 }],
    bonus: attackBonus,
    dc: touchAc,
    total,
    cover: appliedCover,
    tag: useHellfire ? "hellfire-blast" : "eldritch-blast",
    message: `${actor.name} dispara ${label} (toque à distância) em ${target.name}: d20(${d20})+${attackBonus}=${total} vs CA de Toque ${touchAc}${appliedCover > 0 ? ` (cobertura +${appliedCover})` : ""}${intoMelee ? " (corpo a corpo −4)" : ""} → ${hits ? "acerto" : "erro"}.`,
  });

  if (!hits) return;
  if (!checkInvocationConcealment(state, actor, target, rng, label, true, hooks)) {
    return;
  }
  if (!checkInvocationSpellResistance(state, actor, target, rng, label, metrics.srApplies, hooks)) {
    return;
  }

  const critMultiplier = resolveBlastCritMultiplier(
    state,
    actor,
    target,
    d20,
    attackBonus,
    touchAc,
    rng,
    label,
    "na",
    hooks,
  );

  dealBlastHitDamage(state, actor, target, metrics, critMultiplier, rng, label, hooks);
}

/**
 * Executa um único golpe de toque corpo a corpo da Glaive Mística (usado em ataque iterativo E em AoO).
 * Não soma FOR nem dano de arma física; usa CA de toque, RM e crítico 20/×2.
 */
export function resolveSingleEldritchGlaiveStrike(
  state: CombatState,
  actor: Combatant,
  target: Combatant,
  rng: Rng,
  hooks: WarlockCombatHooks,
  opts: {
    essenceId?: string;
    hellfire?: boolean;
    iterativePenalty?: number;
    aoo?: boolean;
    payConCostNow?: boolean;
  } = {},
): void {
  const effInv = actor.effectiveInvokingLevel ?? actor.warlockClassLevel ?? 0;
  if (effInv <= 0) return;

  const useHellfire = Boolean(opts.hellfire && (actor.hellfireWarlockLevel ?? 0) > 0);
  if (useHellfire && opts.payConCostNow) {
    const check = canPayAbilityDamageCost(actor, "con", 1);
    if (!check.ok) {
      hooks.log(state, {
        type: "info",
        actorId: actor.id,
        message: `${actor.name} não pode aplicar Fogo Infernal neste golpe: ${check.reason}`,
      });
      return;
    }
    const survived = payHellfireConCost(
      state,
      actor,
      opts.aoo ? "AoO com Glaive Mística Infernal" : "Glaive Mística Infernal",
      hooks,
    );
    if (!survived) return;
  }

  const metrics = resolveEldritchBlastMetrics({
    effectiveInvokingLevel: effInv,
    invocationCasterLevel: actor.invocationCasterLevel ?? effInv,
    hellfireWarlockLevel: actor.hellfireWarlockLevel ?? 0,
    chaScore: effectiveAbilityScore(actor, "cha"),
    shapeId: "eldritch-glaive",
    essenceId: opts.essenceId,
    hellfire: useHellfire,
  });

  const label = [
    useHellfire ? "Glaive Mística Infernal" : "Glaive Mística",
    opts.aoo ? "(AoO)" : null,
    metrics.essence ? metrics.essence.namePt : null,
  ]
    .filter(Boolean)
    .join(" ");

  const strMod = abilityModifier(effectiveAbilityScore(actor, "str"));
  const dexMod = abilityModifier(effectiveAbilityScore(actor, "dex"));
  const abilMod = hasFeat(actor, "weapon-finesse") && dexMod > strMod ? dexMod : strMod;
  const sizeMod = SIZE_ATTACK_MOD[actor.size];
  const flank = hooks.flankingBonus(state, actor, target);
  const bless = activeEffectAttackBonus(actor);
  const iterPen = opts.iterativePenalty ?? 0;
  const attackBonus = effectiveBab(actor) + iterPen + abilMod + sizeMod + flank + bless;
  const cover = combatCoverBonus(state, actor, target, { melee: true });
  if (cover >= 99) {
    hooks.log(state, {
      type: "miss",
      actorId: actor.id,
      targetId: target.id,
      attackKind: "touch",
      tag: useHellfire ? "hellfire-glaive" : "eldritch-glaive",
      message: `${actor.name} não consegue atingir ${target.name} com ${label}: cobertura total bloqueia a linha de efeito.`,
    });
    return;
  }
  const appliedCover = cover;
  const touchAc = hooks.combatantAc(target, actor, "touch", appliedCover, {
    state,
    attackRange: "melee",
  });
  const d20 = rollD20(rng);
  const total = d20 + attackBonus;
  const hits = d20 !== 1 && (d20 === 20 || total >= touchAc);

  hooks.log(state, {
    type: hits ? "hit" : "miss",
    actorId: actor.id,
    targetId: target.id,
    attackKind: "touch",
    dice: [{ sides: 20, value: d20 }],
    bonus: attackBonus,
    dc: touchAc,
    total,
    cover: appliedCover,
    tag: useHellfire ? "hellfire-glaive" : "eldritch-glaive",
    message: `${actor.name} golpeia ${target.name} com ${label} (toque corpo a corpo): d20(${d20})+${attackBonus}=${total} vs CA de Toque ${touchAc}${appliedCover > 0 ? ` (cobertura +${appliedCover})` : ""} → ${hits ? "acerto" : "erro"}.`,
  });

  if (!hits) return;
  if (!checkInvocationConcealment(state, actor, target, rng, label, false, hooks)) {
    return;
  }
  if (!checkInvocationSpellResistance(state, actor, target, rng, label, metrics.srApplies, hooks)) {
    return;
  }

  const critMultiplier = resolveBlastCritMultiplier(
    state,
    actor,
    target,
    d20,
    attackBonus,
    touchAc,
    rng,
    label,
    "com",
    hooks,
  );

  dealBlastHitDamage(state, actor, target, metrics, critMultiplier, rng, label, hooks);
}

export function resolveEldritchGlaiveAction(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  rng: Rng,
  hooks: WarlockCombatHooks,
  opts: { skipConcentration?: boolean; skipAsf?: boolean } = {},
): void {
  if (!actorKnowsInvocation(actor, "eldritch-glaive")) {
    throw new Error("Combatente não conhece a invocação Glaive Mística.");
  }
  const target = state.combatants.find((c) => c.id === action.targetId);
  if (!target) throw new Error("Alvo inválido para Glaive Mística");
  if (action.essenceId && !actorKnowsInvocation(actor, action.essenceId)) {
    throw new Error(`Essência mística não conhecida: ${action.essenceId}`);
  }
  const useHellfire = Boolean(action.hellfire);
  if (useHellfire && (actor.hellfireWarlockLevel ?? 0) <= 0) {
    throw new Error("Fogo Infernal exige níveis em Bruxo do Fogo Infernal.");
  }
  const reach = glaiveReachForActor(actor);
  const dist = combatDistanceFeet(state, actor, target);
  if (dist > reach) {
    throw new Error(`Alvo fora do alcance da Glaive Mística (${reach} pés / ${reach * 0.3} m).`);
  }
  const cover = combatCoverBonus(state, actor, target, { melee: true });
  if (cover >= 99) throw new Error("Sem linha de efeito até o alvo.");

  if (useHellfire) {
    const canPay = canPayAbilityDamageCost(actor, "con", 1);
    if (!canPay.ok) throw new Error(canPay.reason);
  }

  const effInv = actor.effectiveInvokingLevel ?? actor.warlockClassLevel ?? 1;
  const metrics = resolveEldritchBlastMetrics({
    effectiveInvokingLevel: effInv,
    invocationCasterLevel: actor.invocationCasterLevel ?? effInv,
    hellfireWarlockLevel: actor.hellfireWarlockLevel ?? 0,
    chaScore: effectiveAbilityScore(actor, "cha"),
    shapeId: "eldritch-glaive",
    essenceId: action.essenceId,
    hellfire: useHellfire,
  });

  hooks.faceToward(actor, target.position);
  const label = useHellfire ? "Glaive Mística Infernal" : "Glaive Mística";

  if (!opts.skipConcentration && action.defensive) {
    const dc = metrics.defensiveConcentrationDc;
    const roll = rollD20(rng);
    const bonus = concentrationBonus(actor);
    const total = roll + bonus;
    hooks.log(state, {
      type: "concentration",
      actorId: actor.id,
      dice: [{ sides: 20, value: roll }],
      bonus,
      dc,
      total,
      message:
        total >= dc
          ? `${actor.name} molda ${label} na defensiva (${total} vs CD ${dc}).`
          : `${actor.name} falha na Concentração (${total} vs CD ${dc}) e perde ${label}.`,
    });
    if (total < dc) return;
  }

  if (!opts.skipAsf && !rollArcaneSpellFailureForInvocation(state, actor, rng, label, hooks)) {
    return;
  }

  const policy = actor.hellfireGlaiveCostPolicy ?? "per-activation";
  if (useHellfire && policy === "per-activation") {
    const survived = payHellfireConCost(state, actor, `${label} (ativação completa)`, hooks);
    if (!survived) return;
  }

  // A Glaive ameaça até o início do próximo turno do Bruxo (Dragon Magic, p. 82)
  actor.eldritchGlaiveActive = {
    reachFeet: reach,
    ...(action.essenceId ? { essenceId: action.essenceId } : {}),
    hellfireOnAoo: useHellfire && policy === "per-attack",
  };

  const penalties = iterativePenalties(effectiveBab(actor));
  for (const penalty of penalties) {
    if (hasCondition(actor, "dead") || hasCondition(target, "dead") || target.hp <= -10) break;
    if (state.status !== "active") break;
    resolveSingleEldritchGlaiveStrike(state, actor, target, rng, hooks, {
      essenceId: action.essenceId,
      hellfire: useHellfire,
      iterativePenalty: penalty,
      payConCostNow: useHellfire && policy === "per-attack",
    });
  }
}

export function resolveFiendishResilienceAction(
  state: CombatState,
  actor: Combatant,
  hooks: WarlockCombatHooks,
): void {
  if ((actor.fiendishResilienceRemaining ?? 0) <= 0 || (actor.fiendishResilienceHeal ?? 0) <= 0) {
    throw new Error("Resiliência Infernal indisponível.");
  }
  actor.fiendishResilienceRemaining = (actor.fiendishResilienceRemaining ?? 1) - 1;
  actor.fiendishResilienceRounds = 20;
  hooks.log(state, {
    type: "info",
    actorId: actor.id,
    tag: "fiendish-resilience",
    message: `${actor.name} ativa Resiliência Infernal (Cura Acelerada ${actor.fiendishResilienceHeal} por 20 rodadas; usos restantes: ${actor.fiendishResilienceRemaining}).`,
  });
}

export function resolveHellfireInfusionAction(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  hooks: WarlockCombatHooks,
): void {
  if ((actor.hellfireWarlockLevel ?? 0) < 2) {
    throw new Error("Infusão Infernal exige Bruxo do Fogo Infernal 2º nível.");
  }
  if ((actor.hellfireInfusionRemaining ?? 0) <= 0) {
    throw new Error("Sem usos diários restantes de Infusão Infernal.");
  }
  if (actor.usedSwiftAction) {
    throw new Error("Ação rápida já utilizada neste turno.");
  }
  const meta = action.infusionMetamagic ?? "empower";
  actor.hellfireInfusionRemaining = (actor.hellfireInfusionRemaining ?? 1) - 1;
  actor.usedSwiftAction = true;
  hooks.log(state, {
    type: "info",
    actorId: actor.id,
    tag: "hellfire-infusion",
    message: `${actor.name} canaliza Infusão Infernal (${meta}, ação rápida; usos restantes: ${actor.hellfireInfusionRemaining}).`,
  });
}

export function buildPendingHellfireShield(
  defender: Combatant,
  attacker: Combatant,
): PendingHellfireShield | null {
  if ((defender.hellfireWarlockLevel ?? 0) < 3) return null;
  if (!defender.hellfireShieldArmed) return null;
  if (defender.usedImmediateAction) return null;
  if (hasCondition(defender, "dead") || defender.hp <= 0) return null;
  if (!canPayAbilityDamageCost(defender, "con", 1).ok) return null;
  const effInv = defender.effectiveInvokingLevel ?? defender.warlockClassLevel ?? 0;
  if (effInv <= 0) return null;
  const baseDice = defender.eldritchBlastDice ?? 0;
  const hfDice = hellfireBlastExtraDice(defender.hellfireWarlockLevel ?? 0);
  if (baseDice + hfDice <= 0) return null;
  const saveDc = hellfireShieldSaveDc(defender.level, effectiveAbilityScore(defender, "cha"));
  return {
    defenderId: defender.id,
    attackerId: attacker.id,
    triggerReason: `ataque corpo a corpo de ${attacker.name}`,
    saveDc,
    damageDice: `${baseDice}d6 + ${hfDice}d6`,
    conCost: 1,
  };
}

export function resolveHellfireShieldBlast(
  state: CombatState,
  defender: Combatant,
  attacker: Combatant,
  rng: Rng,
  hooks: WarlockCombatHooks,
): void {
  if ((defender.hellfireWarlockLevel ?? 0) < 3) {
    throw new Error("Escudo Infernal exige Bruxo do Fogo Infernal 3º nível.");
  }
  if (defender.usedImmediateAction) {
    throw new Error("Ação imediata já utilizada neste ciclo.");
  }
  const costOk = canPayAbilityDamageCost(defender, "con", 1);
  if (!costOk.ok) throw new Error(costOk.reason);

  defender.usedImmediateAction = true;
  const survived = payHellfireConCost(state, defender, "Escudo Infernal (reação imediata)", hooks);
  if (!survived) return;

  const effInv = defender.effectiveInvokingLevel ?? defender.warlockClassLevel ?? 1;
  const baseDice = defender.eldritchBlastDice ?? 1;
  const hfDice = hellfireBlastExtraDice(defender.hellfireWarlockLevel ?? 3);
  const saveDc = hellfireShieldSaveDc(defender.level, effectiveAbilityScore(defender, "cha"));

  if (!checkInvocationSpellResistance(state, defender, attacker, rng, "Escudo Infernal", true, hooks)) {
    return;
  }

  const baseRoll = rollDice(rng, `${baseDice}d6`);
  const hfRoll = rollDice(rng, `${hfDice}d6`);
  const rawTotal = baseRoll.total + hfRoll.total;
  const allDice: DieRoll[] = [
    ...baseRoll.rolls.map((v) => ({ sides: 6, value: v })),
    ...hfRoll.rolls.map((v) => ({ sides: 6, value: v })),
  ];

  if (state.interactiveRolls?.enabled && shouldPromptInteractiveRollForCombatant(state, attacker)) {
    const bd = effectiveSaveBreakdown(attacker, "ref", {
      source: "ability",
      sourceLabel: "Escudo Infernal",
      halfOnSave: true,
      evasionEligible: true,
    });
    const banner = saveBannerText("ref", "Escudo Infernal", "ability");
    enqueuePendingRoll(state.interactiveRolls, {
      kind: "save",
      subkind: "hellfire-shield",
      actor: attacker,
      dieSides: 20,
      bonus: bd.total,
      modifiers: bd.modifiers,
      dc: saveDc,
      saveType: "ref",
      sourceActorId: defender.id,
      sourceActorName: defender.name,
      title: banner.title,
      narrative: `${defender.name} retaliou com Escudo Infernal! Role Reflexos para reduzir o dano à metade.`,
      tooltip: banner.tooltip,
      continuation: {
        kind: "hellfire-shield-save",
        defenderId: defender.id,
        attackerId: attacker.id,
        dc: saveDc,
        baseDice: allDice,
        baseDamage: rawTotal,
        rulesVersion: effectiveRulesVersion(state),
      },
    });
    return;
  }

  const save = resolveSavingThrow(
    rng,
    attacker,
    "ref",
    saveDc,
    { source: "ability", sourceLabel: "Escudo Infernal", halfOnSave: true, evasionEligible: true },
    { actorId: defender.id, naturalAuto: true, rulesVersion: effectiveRulesVersion(state), dynamic: true },
  );
  const refDmg = applyReflexDamageWithEvasion(rawTotal, save.passed, attacker);
  const { adjusted } = adjustDamageForType(attacker, refDmg.damage, "hellfire");
  const dealt = adjusted > 0 ? hooks.hurt(state, attacker, adjusted, { ignoreDr: true, damageType: "hellfire" }) : 0;
  const evasionLabel =
    refDmg.evasionApplied === "improved-evasion"
      ? "Evasão Aprimorada"
      : refDmg.evasionApplied === "evasion"
        ? "Evasão"
        : null;

  hooks.log(state, {
    type: "damage",
    actorId: defender.id,
    targetId: attacker.id,
    dice: allDice,
    dc: saveDc,
    total: rawTotal,
    dealt,
    saveType: "ref",
    check: save.outcome,
    tag: "hellfire-shield",
    message: `${defender.name} reage com Escudo Infernal (acerto automático, Ref ${save.total} vs CD ${saveDc}${save.passed ? " — metade" : ""}${evasionLabel ? ` · ${evasionLabel}` : ""}): ${attacker.name} sofre ${dealt} de dano infernal (${baseDice}d6+${hfDice}d6; efetivo nv ${effInv}).`,
  });
  hooks.checkEnd(state);
}

export function resolveBindVestigeCombatAction(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  rng: Rng,
  hooks: WarlockCombatHooks,
): void {
  if (!action.vestigeId) throw new Error("Vestígio não informado.");
  const res = resolveVestigeBindingCheck({
    rng,
    effectiveBinderLevel: actor.binderLevel ?? 0,
    chaScore: effectiveAbilityScore(actor, "cha"),
    vestigeId: action.vestigeId,
    activePacts: actor.boundVestiges ?? [],
  });
  if (!res.ok) throw new Error(res.error);
  actor.boundVestiges = [...(actor.boundVestiges ?? []), res.pact];
  hooks.log(state, {
    type: "check",
    actorId: actor.id,
    dice: [{ sides: 20, value: res.pact.bindingCheckRoll }],
    bonus: res.pact.bindingCheckTotal - res.pact.bindingCheckRoll,
    dc: res.pact.bindingDc,
    total: res.pact.bindingCheckTotal,
    tag: "soul-binding",
    message: `${actor.name} vincula o vestígio ${res.vestige.namePt} (${res.pact.pactQuality === "good" ? "pacto bom" : "pacto ruim — influência ativa"}; teste ${res.pact.bindingCheckTotal} vs CD ${res.pact.bindingDc}).`,
  });
}

/**
 * Fase determinística de início de turno para Bruxo, Pactuante (Naberius) e Hellfire Warlock:
 * 1) Encerra ameaça da Glaive Mística da rodada anterior;
 * 2) Consome ação rápida se ação imediata foi usada fora do turno;
 * 3) Naberius cura exatamente 1 dano de atributo por atributo danificado por rodada (guardado por `naberiusLastHealedRound` — nunca cura dreno, nunca duplica em reload/skip/ação múltipla, nunca cura antes do custo do turno);
 * 4) Resiliência Infernal aplica Cura Acelerada enquanto ativa.
 */
export function tickTurnStartWarlockBinder(
  state: CombatState,
  actor: Combatant,
  hooks: WarlockCombatHooks,
): void {
  // 1) Glaive Mística expira no início do próximo turno do Bruxo
  if (actor.eldritchGlaiveActive) {
    actor.eldritchGlaiveActive = undefined;
  }

  // 2) Economia de ação imediata/rápida
  if (actor.usedImmediateAction) {
    actor.usedSwiftAction = true;
    actor.usedImmediateAction = false;
  } else {
    actor.usedSwiftAction = false;
  }

  if (hasCondition(actor, "dead") || actor.hp <= -10) return;

  // 3) Naberius — Recuperação Acelerada de Atributos (1 ponto de dano/rodada, nunca dreno, máx. 1× por rodada)
  if (
    hasBoundVestige(actor.boundVestiges, "naberius") &&
    actor.naberiusLastHealedRound !== state.round &&
    actor.abilityDamage &&
    Object.values(actor.abilityDamage).some((v) => (v ?? 0) > 0)
  ) {
    const recovered = healCombatantAbilityDamage(actor, 1);
    actor.naberiusLastHealedRound = state.round;
    const entries = Object.entries(recovered.healed).filter(([, v]) => (v ?? 0) > 0);
    if (entries.length > 0) {
      const summary = entries.map(([ab, v]) => `+${v} ${ab.toUpperCase()}`).join(", ");
      hooks.log(state, {
        type: "heal",
        actorId: actor.id,
        targetId: actor.id,
        tag: "naberius-ability-healing",
        total: entries.length,
        message: `Naberius (Recuperação Acelerada) restaura ${summary} em ${actor.name}${recovered.hpDelta > 0 ? ` (+${recovered.hpDelta} PV pela recuperação de CON)` : ""}.`,
      });
    }
  }

  // 4) Resiliência Infernal (Bruxo 8+) — Cura Acelerada enquanto restarem rodadas
  if (
    (actor.fiendishResilienceRounds ?? 0) > 0 &&
    (actor.fiendishResilienceHeal ?? 0) > 0 &&
    actor.hp > 0
  ) {
    const beforeHp = actor.hp;
    const beforeNl = actor.nonlethalDamage ?? 0;
    heal(actor, actor.fiendishResilienceHeal!);
    actor.fiendishResilienceRounds = (actor.fiendishResilienceRounds ?? 1) - 1;
    const gained = actor.hp - beforeHp;
    const nlHealed = beforeNl - (actor.nonlethalDamage ?? 0);
    if (gained > 0 || nlHealed > 0) {
      hooks.log(state, {
        type: "heal",
        actorId: actor.id,
        targetId: actor.id,
        tag: "fiendish-resilience",
        total: Math.max(gained, nlHealed),
        message: `${actor.name} recupera ${gained} PV${nlHealed > 0 ? ` e ${nlHealed} contusão` : ""} por Resiliência Infernal (${actor.fiendishResilienceRounds} rodada(s) restante(s)).`,
      });
    }
  }
}

export function listWarlockBinderLegalActions(
  state: CombatState,
  actor: Combatant,
  enemies: readonly Combatant[],
  opts: {
    canStandard: boolean;
    canFullRound: boolean;
    globallyGrappled: boolean;
    threatened: boolean;
  },
): CombatAction[] {
  const actions: CombatAction[] = [];
  const effInv = actor.effectiveInvokingLevel ?? actor.warlockClassLevel ?? 0;
  const hasHellfire = (actor.hellfireWarlockLevel ?? 0) > 0;
  const canPayHellfire = hasHellfire && canPayAbilityDamageCost(actor, "con", 1).ok;
  const essences = executableEssencesForActor(actor);

  // Resiliência Infernal (ação livre, 1/dia)
  if ((actor.fiendishResilienceRemaining ?? 0) > 0 && (actor.fiendishResilienceHeal ?? 0) > 0) {
    actions.push({ type: "fiendish-resilience", actorId: actor.id });
  }

  // Infusão Infernal (Hellfire Warlock 2+, ação rápida, Car/dia mín. 1)
  if (
    (actor.hellfireWarlockLevel ?? 0) >= 2 &&
    (actor.hellfireInfusionRemaining ?? 0) > 0 &&
    !actor.usedSwiftAction
  ) {
    actions.push({
      type: "hellfire-infusion",
      actorId: actor.id,
      infusionMetamagic: "empower",
    });
  }

  // Consentimento explícito para Escudo Infernal (Hellfire Warlock 3+, ação livre de toggle)
  if ((actor.hellfireWarlockLevel ?? 0) >= 3) {
    actions.push({
      type: "toggle-hellfire-shield",
      actorId: actor.id,
      armed: !actor.hellfireShieldArmed,
    });
  }

  // Utilidades Sp não verbais, pessoais (sem alvo inimigo nem slot de magia).
  // Não oferecer no antimagia nem se a forma/agarre impede invocar.
  if (effInv > 0 && opts.canStandard && !opts.globallyGrappled &&
      canCastSpellInCurrentForm(actor).allowed && !visionMagicSuppressedAt(state, actor)) {
    for (const id of actor.warlockInvocations ?? []) {
      if (!EXECUTABLE_UTILITY_IDS.has(id) || (id === "fell-flight" && actor.speed < 5)) continue;
      actions.push({ type: "warlock-invocation", actorId: actor.id, targetId: actor.id, abilityId: id });
      if (opts.threatened) actions.push({ type: "warlock-invocation", actorId: actor.id, targetId: actor.id, abilityId: id, defensive: true });
    }
  }

  // A mesma projeção de percepção do host impede alvos não percebidos de aparecerem no menu.
  const hidden = effInv > 0 ? computeHiddenEnemyIdsForTeam(state, actor.team) : new Set<string>();
  const perceivedEnemies = enemies.filter((enemy) => !hidden.has(enemy.id));

  // Rajada Mística (Sp, ação padrão, alcance 60 pés ou 250 pés com Lança Mística)
  if (effInv > 0 && opts.canStandard && !opts.globallyGrappled) {
    const shapes: Array<string | undefined> = [undefined];
    if (actorKnowsInvocation(actor, "eldritch-spear")) shapes.push("eldritch-spear");
    const essenceOptions: Array<string | undefined> = [undefined, ...essences];
    const hellfireOptions = canPayHellfire ? [false, true] : [false];
    const defensiveOptions = opts.threatened ? [false, true] : [false];

    for (const shapeId of shapes) {
      const range = shapeId === "eldritch-spear" ? 250 : 60;
      for (const enemy of perceivedEnemies) {
        if (combatDistanceFeet(state, actor, enemy) > range) continue;
        if (combatCoverBonus(state, actor, enemy, { melee: false }) >= 99) continue;
        if (!hasCombatantLineOfSight(state, actor, enemy) || !hasCombatantLineOfEffect(state, actor, enemy)) {
          continue;
        }
        for (const essenceId of essenceOptions) {
          for (const hellfire of hellfireOptions) {
            for (const defensive of defensiveOptions) {
              actions.push({
                type: "eldritch-blast",
                actorId: actor.id,
                targetId: enemy.id,
                ...(shapeId ? { shapeId } : {}),
                ...(essenceId ? { essenceId } : {}),
                ...(hellfire ? { hellfire: true } : {}),
                ...(defensive ? { defensive: true } : {}),
              });
            }
          }
        }
      }
    }
  }

  // Glaive Mística (Sp, ação de rodada completa, alcance 10 pés / 3 m, toque corpo a corpo iterativo)
  if (
    effInv > 0 &&
    actorKnowsInvocation(actor, "eldritch-glaive") &&
    opts.canFullRound &&
    !opts.globallyGrappled
  ) {
    const reach = glaiveReachForActor(actor);
    const essenceOptions: Array<string | undefined> = [undefined, ...essences];
    const hellfireOptions = canPayHellfire ? [false, true] : [false];
    const defensiveOptions = opts.threatened ? [false, true] : [false];

    for (const enemy of perceivedEnemies) {
      if (combatDistanceFeet(state, actor, enemy) > reach) continue;
      if (combatCoverBonus(state, actor, enemy, { melee: true }) >= 99 || !hasCombatantLineOfEffect(state, actor, enemy)) continue;
      for (const essenceId of essenceOptions) {
        for (const hellfire of hellfireOptions) {
          for (const defensive of defensiveOptions) {
            actions.push({
              type: "eldritch-glaive",
              actorId: actor.id,
              targetId: enemy.id,
              ...(essenceId ? { essenceId } : {}),
              ...(hellfire ? { hellfire: true } : {}),
              ...(defensive ? { defensive: true } : {}),
            });
          }
        }
      }
    }
  }

  return actions;
}
