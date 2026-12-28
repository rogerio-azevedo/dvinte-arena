import { hasAntimagicSuppressionAt } from "../../flight";
import {
  combatDistanceFeet,
  hasCombatantLineOfEffect,
  hasCombatantLineOfSight,
} from "../../terrain";
import type { Combatant,Condition } from "../../types";
import { hasDeathWardProtection } from "../p1a-rules";
import { validateMultiTargetPairwiseSpread } from "../p1b-rules";
import { computeSpellRangeFeet } from "../runtime-contract";
import { getP6DamageSpec } from "./specs";
import {
  assertDirectCombatantPerceived,
  applyP6PostSaveDamage,
  buildP6FrozenRollPlan,
  evaluateP6AuthoritativeSave,
  evaluateP6SrCheck,
  evaluateP6TouchAttack,
  findD20Roll,
  findDiceRollByKey,
  findSaveRoll,
  isCombatantDeadOrDestroyed,
  isConstructUnit,
  isLivingUnit,
  isP6Failure,
  isPlantUnit,
  isUndeadUnit,
  isWaterElementalUnit,
  p6Failure,
  validateAuthoritativeDiceRoll,
  validateP6AuthoritativePerception,
  validateP6CastOrigin,
  validateP6ExecutionContext,
  verifyP6FrozenPlanAndRollSources,
} from "./shared";
import type {
  P6HostPrivatePlannedEvent,
  P6HostPrivateResolutionResult,
  P6HostPrivateRollRequirement,
  P6HorridWiltingRequest,
  P6TargetOutcome,
  P6TouchNecromancyRequest,
} from "./types";

const HARM_UNDEAD_HEAL_CLEARED_CONDITIONS: readonly Condition[] = [
  "blinded",
  "deafened",
  "diseased",
  "confused",
  "dazed",
  "stunned",
  "fatigued",
  "exhausted",
  "shaken",
  "frightened",
  "panicked",
  "paralyzed",
];

/** SRD 3.5 Doença Plena (Harm): 10 pontos por NC, máximo 150 (NC 15). */
export function computeHarmAmount(casterLevel: number): number {
  return Math.min(150, Math.max(1, Math.floor(casterLevel)) * 10);
}

/** PHB 3.5 p145: temporary hit points absorb damage before real HP.
 * FAQ 30/06/2008 p83 confirms Harm cannot lower real HP below one on
 * either save outcome. Use only the absorbable pool matching applyDamage;
 * never invent temp HP from a missing or inconsistent ledger. */
export function harmLivingDamageCeiling(target:Pick<Combatant,"hp"|"tempHp"|"tempHpSources">):number{
  const real=Number.isFinite(target.hp)?Math.max(0,target.hp-1):0;
  const displayed=typeof target.tempHp==="number"&&Number.isSafeInteger(target.tempHp)&&target.tempHp>0?target.tempHp:0;
  if(!displayed)return real;
  if(!target.tempHpSources)return real+displayed; // legacy pool, normal applyDamage hydration
  const valid=target.tempHpSources.every(p=>Number.isSafeInteger(p.remaining)&&p.remaining>=0);
  if(!valid)return real;
  const ledger=target.tempHpSources.reduce((sum,p)=>sum+p.remaining,0);
  return real+Math.min(displayed,ledger);
}

/** SRD 3.5 Blight: 1d6/NC (máximo 15d6) em uma criatura do tipo Planta tocada. */
export function computeBlightDiceCount(casterLevel: number): number {
  return Math.min(15, Math.max(1, Math.floor(casterLevel)));
}

/** SRD 3.5 Horrid Wilting: 1d6/NC (máx. 20d6) ou 1d8/NC (máx. 20d8) em elementais da água e plantas. */
export function computeHorridWiltingDiceCount(casterLevel: number): number {
  return Math.min(20, Math.max(1, Math.floor(casterLevel)));
}

/**
 * Resolver puro (PRIVADO DO HOST) para **Doença Plena (`harm`)** e **Inflict Minor Wounds (`inflict-minor-wounds`)**.
 *
 * - Energia negativa em alcance de toque (5 pés):
 *   - Constructo: imune.
 *   - Proteção contra a Morte / Soulfire (vivos): imune.
 *   - Morto-vivo: cura (`harm` age como `heal`: até 150 PV + limpa condições e dano de atributo; `inflict-minor-wounds`: +1 PV).
 *     Aliado morto-vivo voluntário dispensa ataque de toque e TR; morto-vivo inimigo ainda exige toque/RM.
 *   - Criatura viva: RM → ataque de toque corpo a corpo (sem crítico) → TR Vontade (`harm` metade com **piso mínimo de 1 PV**; `inflict-minor-wounds` anula).
 */
export function resolveTouchNegativeEnergyPlan(
  request: P6TouchNecromancyRequest & { spellId: "harm" | "inflict-minor-wounds" },
): P6HostPrivateResolutionResult {
  const execCheck = validateP6ExecutionContext(request.execution);
  if (!execCheck.ok) return execCheck;

  const permCheck = validateP6AuthoritativePerception(request.perception, request.actor);
  if (!permCheck.ok) return permCheck;

  const { execution } = execCheck;
  const { perception } = permCheck;
  const spec = getP6DamageSpec(request.spellId);

  const originCheck = validateP6CastOrigin(
    request.state,
    request.actor,
    request.spellId,
    request.origin,
    Boolean(request.defensive),
    request.hostOrigin,
  );
  if (!originCheck.ok) return originCheck;
  const { origin, aooContract } = originCheck;

  const directPermErr = assertDirectCombatantPerceived(perception, request.targetId, request.actor.id);
  if (directPermErr) return directPermErr;

  const target = request.state.combatants.find((c) => c.id === request.targetId);
  if (!target) return p6Failure("TARGET_NOT_FOUND", "Alvo selecionado indisponível.");
  if (isCombatantDeadOrDestroyed(target)) {
    return p6Failure("TARGET_DEAD", `${target.name} já está morto/destruído.`);
  }

  const cl = origin.effectiveCasterLevel;
  const rangeFeet = computeSpellRangeFeet(spec.rangeSpec, 5, cl);
  const dist = combatDistanceFeet(request.state, request.actor, target);
  if (dist > rangeFeet) {
    return p6Failure(
      "OUT_OF_RANGE",
      `${target.name} está a ${dist} pés, fora do alcance de Toque (${rangeFeet} pés) de ${spec.namePt}.`,
    );
  }
  if (!hasCombatantLineOfSight(request.state, request.actor, target)) {
    return p6Failure("NO_LINE_OF_SIGHT", `Sem linha de visão até ${target.name}.`);
  }
  if (!hasCombatantLineOfEffect(request.state, request.actor, target)) {
    return p6Failure("NO_LINE_OF_EFFECT", `Sem linha de efeito até ${target.name}.`);
  }

  const traits = request.targetTraitsById?.[target.id];
  const isAlly = target.team === request.actor.team;
  const isSelf = target.id === request.actor.id;
  const contextTag = `touch-neg:${request.spellId}:${target.id}`;
  const usedRollSourcesByKey: Record<string, string> = {};
  const requiredRolls: P6HostPrivateRollRequirement[] = [];
  const events: P6HostPrivatePlannedEvent[] = [];

  const finalizeImmediate = (outcome: P6TargetOutcome): P6HostPrivateResolutionResult => {
    const frozenPlan = buildP6FrozenRollPlan({
      execution,
      origin,
      casterId: request.actor.id,
      targetSnapshotIds: [target.id],
      requiredRollKeys: [],
      contextTag,
    });
    const verified = verifyP6FrozenPlanAndRollSources({
      execution,
      currentPlan: frozenPlan,
      usedRollSourcesByKey,
    });
    if (!verified.ok) return verified;
    return {
      ok: true,
      visibility: "host-private",
      status: "resolved",
      spellId: request.spellId,
      origin,
      aooContract,
      shouldSpendSlot: true,
      shouldSpendAction: true,
      executionReceipt: verified.receipt,
      targetOutcomes: [outcome],
      events,
      gmHiddenOutcomeCount: 0,
    };
  };

  if (hasAntimagicSuppressionAt(request.state, target)) {
    events.push({
      visibility: "host-private",
      hiddenFromPlayers: false,
      containsSecretDcOrSr: false,
      type: "info",
      actorId: request.actor.id,
      targetId: target.id,
      tag: "antimagic-suppressed",
      messagePt: `Campo Antimagia protege ${target.name} contra ${spec.namePt}.`,
    });
    return finalizeImmediate({
      targetId: target.id,
      targetName: target.name,
      isAlly,
      isSelf,
      perceivedByCaster: true,
      status: "suppressed-antimagic",
      rawDamage: 0,
      finalDamage: 0,
      conditionsApplied: [],
      notes: ["suprimido por Campo Antimagia"],
    });
  }

  if (isConstructUnit(target)) {
    events.push({
      visibility: "host-private",
      hiddenFromPlayers: false,
      containsSecretDcOrSr: false,
      type: "info",
      actorId: request.actor.id,
      targetId: target.id,
      tag: "construct-immune",
      messagePt: `${target.name} é um constructo e é imune à energia negativa de ${spec.namePt}.`,
    });
    return finalizeImmediate({
      targetId: target.id,
      targetName: target.name,
      isAlly,
      isSelf,
      perceivedByCaster: true,
      status: "immune",
      rawDamage: 0,
      finalDamage: 0,
      conditionsApplied: [],
      notes: ["constructo imune a energia negativa"],
    });
  }

  const undeadTarget = isUndeadUnit(target);
  const livingDeathWard = !undeadTarget ? hasDeathWardProtection(target) : { active: false, fromSoulfire: false };
  if (livingDeathWard.active) {
    const label = livingDeathWard.fromSoulfire ? "Soulfire" : "Proteção contra a Morte";
    events.push({
      visibility: "host-private",
      hiddenFromPlayers: false,
      containsSecretDcOrSr: false,
      type: "info",
      actorId: request.actor.id,
      targetId: target.id,
      tag: "death-ward-immune",
      messagePt: `${target.name} é imune a ${spec.namePt} (${label} — energia negativa).`,
    });
    return finalizeImmediate({
      targetId: target.id,
      targetName: target.name,
      isAlly,
      isSelf,
      perceivedByCaster: true,
      status: "immune",
      rawDamage: 0,
      finalDamage: 0,
      conditionsApplied: [],
      notes: [`imune por ${label}`],
    });
  }

  const willingUndead =
    undeadTarget && ((isAlly && traits?.willingTarget !== false) || traits?.willingTarget === true);
  const loweredSr =
    traits?.loweredSrVoluntarily ?? (willingUndead ? true : false);

  // 1. RM (voluntariamente abaixada por morto-vivo aliado voluntário, verificada nos demais casos)
  const srKey = `sr:${request.spellId}:${target.id}`;
  const srEval = evaluateP6SrCheck({
    state: request.state,
    actor: request.actor,
    target,
    spec,
    effectiveCl: cl,
    perceivedByCaster: true,
    loweredVoluntarily: loweredSr,
    injectedRoll: findD20Roll(request.rolls?.srChecks, srKey, target.id),
  });
  if (isP6Failure(srEval)) return srEval;
  if (srEval.status === "needs-roll") {
    requiredRolls.push({
      visibility: "host-private",
      rollKey: srKey,
      kind: "spell-resistance",
      spellId: request.spellId,
      casterId: request.actor.id,
      targetId: target.id,
      targetName: target.name,
      perceivedByCaster: true,
      casterLevel: cl,
      penetrationBonus: srEval.penetration,
      effectiveSr: srEval.effectiveSr,
      naturalAutoApplies: false,
      reasonPt: `Teste de RM contra ${target.name} para ${spec.namePt}.`,
    });
    const frozenPlan = buildP6FrozenRollPlan({
      execution,
      origin,
      casterId: request.actor.id,
      targetSnapshotIds: [target.id],
      requiredRollKeys: requiredRolls.map((r) => r.rollKey),
      contextTag,
    });
    return {
      ok: true,
      visibility: "host-private",
      status: "needs-rolls",
      spellId: request.spellId,
      origin,
      aooContract,
      shouldSpendSlot: false,
      shouldSpendAction: false,
      frozenPlan,
      requiredRolls,
      events: [],
      gmHiddenTargetCount: 0,
    };
  }
  if (srEval.status === "resolved") {
    events.push(srEval.event);
    if (srEval.record.rollSourceId) usedRollSourcesByKey[srKey] = srEval.record.rollSourceId;
    if (srEval.record.resisted) {
      return finalizeImmediate({
        targetId: target.id,
        targetName: target.name,
        isAlly,
        isSelf,
        perceivedByCaster: true,
        status: "resisted",
        sr: srEval.record,
        rawDamage: 0,
        finalDamage: 0,
        conditionsApplied: [],
        notes: [
          srEval.record.immuneBySpellImmunity
            ? "bloqueado por Imunidade à Magia"
            : "resistido por RM",
        ],
      });
    }
  }

  // 2. Ataque de toque corpo a corpo (dispensado para morto-vivo aliado voluntário)
  let touchRecord: P6TargetOutcome["touchAttack"];
  if (!willingUndead) {
    const attackEval = evaluateP6TouchAttack({
      state: request.state,
      actor: request.actor,
      target,
      spec,
      attackKind: "melee-touch",
      allowsCritical: false,
      damageType: "magic",
      perceivedByCaster: true,
      rollKeys: {
        blinkKey: `blink:${request.spellId}:${target.id}`,
        attackKey: `touch:${request.spellId}:${target.id}`,
        confirmKey: `crit:${request.spellId}:${target.id}`,
        fortificationKey: `fort:${request.spellId}:${target.id}`,
      },
      rolls: request.rolls,
    });
    if (isP6Failure(attackEval)) return attackEval;
    if (attackEval.status === "needs-roll") {
      const need = attackEval.need;
      if (need.kind === "blink-miss") {
        requiredRolls.push({
          visibility: "host-private",
          rollKey: need.rollKey,
          kind: "blink-miss",
          spellId: request.spellId,
          targetId: target.id,
          targetName: target.name,
          perceivedByCaster: true,
          missChancePercent: need.missChancePercent,
          reasonPt: `Chance de falha por Piscar (${need.missChancePercent}%) contra ${target.name}.`,
        });
      } else if (need.kind === "touch-attack") {
        requiredRolls.push({
          visibility: "host-private",
          rollKey: need.rollKey,
          kind: "touch-attack",
          spellId: request.spellId,
          casterId: request.actor.id,
          targetId: target.id,
          targetName: target.name,
          perceivedByCaster: true,
          attackKind: "melee-touch",
          attackBonus: need.attackBonus,
          touchAc: need.touchAc,
          coverBonus: need.coverBonus,
          allowsCritical: false,
          reasonPt: `Ataque de toque corpo a corpo de ${spec.namePt} contra ${target.name}.`,
        });
      }
      const frozenPlan = buildP6FrozenRollPlan({
        execution,
        origin,
        casterId: request.actor.id,
        targetSnapshotIds: [target.id],
        requiredRollKeys: requiredRolls.map((r) => r.rollKey),
        contextTag,
      });
      return {
        ok: true,
        visibility: "host-private",
        status: "needs-rolls",
        spellId: request.spellId,
        origin,
        aooContract,
        shouldSpendSlot: false,
        shouldSpendAction: false,
        frozenPlan,
        requiredRolls,
        events: [],
        gmHiddenTargetCount: 0,
      };
    }

    Object.assign(usedRollSourcesByKey, attackEval.usedRollSources);
    events.push(...attackEval.events);
    touchRecord = attackEval.record;

    if (!attackEval.record.hit) {
      return finalizeImmediate({
        targetId: target.id,
        targetName: target.name,
        isAlly,
        isSelf,
        perceivedByCaster: true,
        status: "missed",
        sr: srEval.record,
        touchAttack: touchRecord,
        rawDamage: 0,
        finalDamage: 0,
        conditionsApplied: [],
        notes: [
          attackEval.record.blinkMissed
            ? "errou por Piscar"
            : "ataque de toque corpo a corpo errou",
        ],
      });
    }
  }

  // 3A. Morto-vivo: cura por energia negativa (`harm` age como Cura Completa; `inflict-minor-wounds` cura 1 PV)
  if (undeadTarget) {
    const rawHeal = request.spellId === "harm" ? computeHarmAmount(cl) : 1;
    const missingHp = Math.max(0, target.maxHp - target.hp);
    const effectiveHeal = Math.min(rawHeal, missingHp);
    const clearsConditions = request.spellId === "harm" ? HARM_UNDEAD_HEAL_CLEARED_CONDITIONS : undefined;
    const clearsAbilityDamage = request.spellId === "harm" ? true : undefined;

    events.push({
      visibility: "host-private",
      hiddenFromPlayers: false,
      containsSecretDcOrSr: false,
      type: "heal",
      actorId: request.actor.id,
      targetId: target.id,
      tag: request.spellId === "harm" ? "harm-heals-undead-like-heal" : "negative-energy-heal",
      total: rawHeal,
      healed: effectiveHeal,
      messagePt:
        request.spellId === "harm"
          ? `${target.name} (morto-vivo) recebe energia negativa de Doença Plena (como Cura Completa): +${effectiveHeal} PV (teórico ${rawHeal}) e limpeza de condições/dano de atributo.`
          : `${target.name} (morto-vivo) recupera +${effectiveHeal} PV pela energia negativa de Inflict Minor Wounds.`,
    });

    return finalizeImmediate({
      targetId: target.id,
      targetName: target.name,
      isAlly,
      isSelf,
      perceivedByCaster: true,
      status: "healed",
      sr: srEval.record,
      ...(touchRecord ? { touchAttack: touchRecord } : {}),
      rawDamage: 0,
      finalDamage: 0,
      healedAmount: effectiveHeal,
      ...(clearsConditions ? { clearsConditions } : {}),
      ...(clearsAbilityDamage ? { clearsAbilityDamage } : {}),
      conditionsApplied: [],
      notes: [
        request.spellId === "harm"
          ? `morto-vivo curado como Cura Completa (${rawHeal} teórico, +${effectiveHeal} efetivo)`
          : `morto-vivo curado (+${effectiveHeal} PV)`,
      ],
    });
  }

  // 3B. Criatura viva: TR Vontade (`harm` metade + piso 1 PV; `inflict-minor-wounds` anula)
  const saveKey = `save:${request.spellId}:${target.id}`;
  const saveEval = evaluateP6AuthoritativeSave({
    state: request.state,
    actor: request.actor,
    target,
    spec,
    saveType: "will",
    dc: origin.saveDc,
    evasionEligible: false,
    affectsObjects: false,
    perceivedByCaster: true,
    injectedRoll: findSaveRoll(request.rolls?.saves, saveKey, target.id, "will"),
  });
  if (isP6Failure(saveEval)) return saveEval;
  if (saveEval.status === "needs-roll") {
    requiredRolls.push({
      visibility: "host-private",
      rollKey: saveKey,
      kind: "save",
      spellId: request.spellId,
      casterId: request.actor.id,
      targetId: target.id,
      targetName: target.name,
      perceivedByCaster: true,
      saveType: "will",
      dc: origin.saveDc,
      evasionEligible: false,
      affectsObjects: false,
      reasonPt: `TR de Vontade de ${target.name} contra ${spec.namePt}.`,
    });
    const frozenPlan = buildP6FrozenRollPlan({
      execution,
      origin,
      casterId: request.actor.id,
      targetSnapshotIds: [target.id],
      requiredRollKeys: requiredRolls.map((r) => r.rollKey),
      contextTag,
    });
    return {
      ok: true,
      visibility: "host-private",
      status: "needs-rolls",
      spellId: request.spellId,
      origin,
      aooContract,
      shouldSpendSlot: false,
      shouldSpendAction: false,
      frozenPlan,
      requiredRolls,
      events: [],
      gmHiddenTargetCount: 0,
    };
  }

  events.push(saveEval.event);
  if (saveEval.record.rollSourceId) usedRollSourcesByKey[saveKey] = saveEval.record.rollSourceId;

  const baseDamage = request.spellId === "harm" ? computeHarmAmount(cl) : 1;
  const postSave = applyP6PostSaveDamage(
    baseDamage,
    saveEval.record,
    target,
    spec.save.effect,
    false,
  ).damage;

  let finalDamage = postSave;
  let clampedToMinOneHp = false;
  let hpFloorApplied: number | undefined;

  if (request.spellId === "harm") {
    // SRD 3.5 literal: "it cannot reduce the target's hit points to less than 1."
    const maxAllowable = harmLivingDamageCeiling(target);
    if (postSave > maxAllowable) {
      finalDamage = maxAllowable;
      clampedToMinOneHp = true;
      hpFloorApplied = 1;
    }
  }

  events.push({
    visibility: "host-private",
    hiddenFromPlayers: false,
    containsSecretDcOrSr: false,
    type: "damage",
    actorId: request.actor.id,
    targetId: target.id,
    tag: clampedToMinOneHp ? "harm-min-1-hp-floor" : "negative-energy-damage",
    total: postSave,
    dealt: finalDamage,
    messagePt:
      finalDamage === 0 && saveEval.record.status === "passed" && spec.save.effect === "negates"
        ? `${target.name} anula o dano de ${spec.namePt} com sucesso em Vontade.`
        : `${target.name} sofre ${finalDamage} de dano de energia negativa por ${spec.namePt}${clampedToMinOneHp ? " (limitado ao mínimo de 1 PV)" : ""}.`,
  });

  return finalizeImmediate({
    targetId: target.id,
    targetName: target.name,
    isAlly,
    isSelf,
    perceivedByCaster: true,
    status: finalDamage > 0 ? "damaged" : saveEval.record.status === "immune" ? "immune" : "damaged",
    sr: srEval.record,
    ...(touchRecord ? { touchAttack: touchRecord } : {}),
    save: saveEval.record,
    damageType: "magic",
    rawDamage: baseDamage,
    finalDamage,
    ...(clampedToMinOneHp ? { clampedToMinOneHp: true, hpFloorApplied } : {}),
    conditionsApplied: [],
    notes: [
      ...(clampedToMinOneHp ? ["piso SRD 3.5 aplicado: PV não pode cair abaixo de 1"] : []),
      ...(saveEval.record.status === "passed"
        ? [spec.save.effect === "negates" ? "Vontade anulou dano" : "Vontade reduziu dano à metade"]
        : []),
    ],
  });
}

export function resolveHarmPlan(
  request: Omit<P6TouchNecromancyRequest, "spellId">,
): P6HostPrivateResolutionResult {
  return resolveTouchNegativeEnergyPlan({ ...request, spellId: "harm" });
}

export function resolveInflictMinorWoundsPlan(
  request: Omit<P6TouchNecromancyRequest, "spellId">,
): P6HostPrivateResolutionResult {
  return resolveTouchNegativeEnergyPlan({ ...request, spellId: "inflict-minor-wounds" });
}

/**
 * Resolver puro (PRIVADO DO HOST) para **Blight (`blight`)**.
 *
 * - Alcance de toque (5 pés), exige criatura do tipo Planta (`TARGET_INVALID_TYPE` para não-plantas sem gastar espaço).
 * - RM → ataque de toque corpo a corpo (plantas são imunes a críticos) → `min(15, NC)d6` → Fortitude reduz à metade.
 */
export function resolveBlightPlan(
  request: Omit<P6TouchNecromancyRequest, "spellId">,
): P6HostPrivateResolutionResult {
  const execCheck = validateP6ExecutionContext(request.execution);
  if (!execCheck.ok) return execCheck;

  const permCheck = validateP6AuthoritativePerception(request.perception, request.actor);
  if (!permCheck.ok) return permCheck;

  const { execution } = execCheck;
  const { perception } = permCheck;
  const spec = getP6DamageSpec("blight");

  const originCheck = validateP6CastOrigin(
    request.state,
    request.actor,
    "blight",
    request.origin,
    Boolean(request.defensive),
    request.hostOrigin,
  );
  if (!originCheck.ok) return originCheck;
  const { origin, aooContract } = originCheck;

  const directPermErr = assertDirectCombatantPerceived(perception, request.targetId, request.actor.id);
  if (directPermErr) return directPermErr;

  const target = request.state.combatants.find((c) => c.id === request.targetId);
  if (!target) return p6Failure("TARGET_NOT_FOUND", "Alvo selecionado indisponível.");
  if (isCombatantDeadOrDestroyed(target)) {
    return p6Failure("TARGET_DEAD", `${target.name} já está morto/destruído.`);
  }

  const traits = request.targetTraitsById?.[target.id];
  if (!isPlantUnit(target, traits)) {
    return p6Failure(
      "TARGET_INVALID_TYPE",
      `Blight afeta exclusivamente criaturas do tipo Planta (${target.name} não é Planta).`,
    );
  }

  const cl = origin.effectiveCasterLevel;
  const rangeFeet = computeSpellRangeFeet(spec.rangeSpec, 5, cl);
  const dist = combatDistanceFeet(request.state, request.actor, target);
  if (dist > rangeFeet) {
    return p6Failure(
      "OUT_OF_RANGE",
      `${target.name} está a ${dist} pés, fora do alcance de Toque (${rangeFeet} pés) de Blight.`,
    );
  }
  if (!hasCombatantLineOfSight(request.state, request.actor, target)) {
    return p6Failure("NO_LINE_OF_SIGHT", `Sem linha de visão até ${target.name}.`);
  }
  if (!hasCombatantLineOfEffect(request.state, request.actor, target)) {
    return p6Failure("NO_LINE_OF_EFFECT", `Sem linha de efeito até ${target.name}.`);
  }

  const isAlly = target.team === request.actor.team;
  const isSelf = target.id === request.actor.id;
  const contextTag = `blight:${target.id}`;
  const usedRollSourcesByKey: Record<string, string> = {};
  const requiredRolls: P6HostPrivateRollRequirement[] = [];
  const events: P6HostPrivatePlannedEvent[] = [];

  if (hasAntimagicSuppressionAt(request.state, target)) {
    const frozenPlan = buildP6FrozenRollPlan({
      execution,
      origin,
      casterId: request.actor.id,
      targetSnapshotIds: [target.id],
      requiredRollKeys: [],
      contextTag,
    });
    const verified = verifyP6FrozenPlanAndRollSources({
      execution,
      currentPlan: frozenPlan,
      usedRollSourcesByKey,
    });
    if (!verified.ok) return verified;
    events.push({
      visibility: "host-private",
      hiddenFromPlayers: false,
      containsSecretDcOrSr: false,
      type: "info",
      actorId: request.actor.id,
      targetId: target.id,
      tag: "antimagic-suppressed",
      messagePt: `Campo Antimagia protege ${target.name} contra Blight.`,
    });
    return {
      ok: true,
      visibility: "host-private",
      status: "resolved",
      spellId: "blight",
      origin,
      aooContract,
      shouldSpendSlot: true,
      shouldSpendAction: true,
      executionReceipt: verified.receipt,
      targetOutcomes: [
        {
          targetId: target.id,
          targetName: target.name,
          isAlly,
          isSelf,
          perceivedByCaster: true,
          status: "suppressed-antimagic",
          rawDamage: 0,
          finalDamage: 0,
          conditionsApplied: [],
          notes: ["suprimido por Campo Antimagia"],
        },
      ],
      events,
      gmHiddenOutcomeCount: 0,
    };
  }

  // 1. RM
  const srKey = `sr:blight:${target.id}`;
  const srEval = evaluateP6SrCheck({
    state: request.state,
    actor: request.actor,
    target,
    spec,
    effectiveCl: cl,
    perceivedByCaster: true,
    loweredVoluntarily: traits?.loweredSrVoluntarily,
    injectedRoll: findD20Roll(request.rolls?.srChecks, srKey, target.id),
  });
  if (isP6Failure(srEval)) return srEval;
  if (srEval.status === "needs-roll") {
    requiredRolls.push({
      visibility: "host-private",
      rollKey: srKey,
      kind: "spell-resistance",
      spellId: "blight",
      casterId: request.actor.id,
      targetId: target.id,
      targetName: target.name,
      perceivedByCaster: true,
      casterLevel: cl,
      penetrationBonus: srEval.penetration,
      effectiveSr: srEval.effectiveSr,
      naturalAutoApplies: false,
      reasonPt: `Teste de RM contra ${target.name} para Blight.`,
    });
    const frozenPlan = buildP6FrozenRollPlan({
      execution,
      origin,
      casterId: request.actor.id,
      targetSnapshotIds: [target.id],
      requiredRollKeys: requiredRolls.map((r) => r.rollKey),
      contextTag,
    });
    return {
      ok: true,
      visibility: "host-private",
      status: "needs-rolls",
      spellId: "blight",
      origin,
      aooContract,
      shouldSpendSlot: false,
      shouldSpendAction: false,
      frozenPlan,
      requiredRolls,
      events: [],
      gmHiddenTargetCount: 0,
    };
  }
  if (srEval.status === "resolved") {
    events.push(srEval.event);
    if (srEval.record.rollSourceId) usedRollSourcesByKey[srKey] = srEval.record.rollSourceId;
    if (srEval.record.resisted) {
      const frozenPlan = buildP6FrozenRollPlan({
        execution,
        origin,
        casterId: request.actor.id,
        targetSnapshotIds: [target.id],
        requiredRollKeys: [],
        contextTag,
      });
      const verified = verifyP6FrozenPlanAndRollSources({
        execution,
        currentPlan: frozenPlan,
        usedRollSourcesByKey,
      });
      if (!verified.ok) return verified;
      return {
        ok: true,
        visibility: "host-private",
        status: "resolved",
        spellId: "blight",
        origin,
        aooContract,
        shouldSpendSlot: true,
        shouldSpendAction: true,
        executionReceipt: verified.receipt,
        targetOutcomes: [
          {
            targetId: target.id,
            targetName: target.name,
            isAlly,
            isSelf,
            perceivedByCaster: true,
            status: "resisted",
            sr: srEval.record,
            rawDamage: 0,
            finalDamage: 0,
            conditionsApplied: [],
            notes: ["resistido por RM"],
          },
        ],
        events,
        gmHiddenOutcomeCount: 0,
      };
    }
  }

  // 2. Ataque de toque corpo a corpo (sem crítico — plantas são imunes a críticos)
  const attackEval = evaluateP6TouchAttack({
    state: request.state,
    actor: request.actor,
    target,
    spec,
    attackKind: "melee-touch",
    allowsCritical: false,
    damageType: "magic",
    perceivedByCaster: true,
    rollKeys: {
      blinkKey: `blink:blight:${target.id}`,
      attackKey: `touch:blight:${target.id}`,
      confirmKey: `crit:blight:${target.id}`,
      fortificationKey: `fort:blight:${target.id}`,
    },
    rolls: request.rolls,
  });
  if (isP6Failure(attackEval)) return attackEval;
  if (attackEval.status === "needs-roll") {
    const need = attackEval.need;
    if (need.kind === "blink-miss") {
      requiredRolls.push({
        visibility: "host-private",
        rollKey: need.rollKey,
        kind: "blink-miss",
        spellId: "blight",
        targetId: target.id,
        targetName: target.name,
        perceivedByCaster: true,
        missChancePercent: need.missChancePercent,
        reasonPt: `Falha de Piscar contra ${target.name}.`,
      });
    } else if (need.kind === "touch-attack") {
      requiredRolls.push({
        visibility: "host-private",
        rollKey: need.rollKey,
        kind: "touch-attack",
        spellId: "blight",
        casterId: request.actor.id,
        targetId: target.id,
        targetName: target.name,
        perceivedByCaster: true,
        attackKind: "melee-touch",
        attackBonus: need.attackBonus,
        touchAc: need.touchAc,
        coverBonus: need.coverBonus,
        allowsCritical: false,
        reasonPt: `Ataque de toque corpo a corpo de Blight contra ${target.name}.`,
      });
    }
    const frozenPlan = buildP6FrozenRollPlan({
      execution,
      origin,
      casterId: request.actor.id,
      targetSnapshotIds: [target.id],
      requiredRollKeys: requiredRolls.map((r) => r.rollKey),
      contextTag,
    });
    return {
      ok: true,
      visibility: "host-private",
      status: "needs-rolls",
      spellId: "blight",
      origin,
      aooContract,
      shouldSpendSlot: false,
      shouldSpendAction: false,
      frozenPlan,
      requiredRolls,
      events: [],
      gmHiddenTargetCount: 0,
    };
  }

  Object.assign(usedRollSourcesByKey, attackEval.usedRollSources);
  events.push(...attackEval.events);

  if (!attackEval.record.hit) {
    const frozenPlan = buildP6FrozenRollPlan({
      execution,
      origin,
      casterId: request.actor.id,
      targetSnapshotIds: [target.id],
      requiredRollKeys: [],
      contextTag,
    });
    const verified = verifyP6FrozenPlanAndRollSources({
      execution,
      currentPlan: frozenPlan,
      usedRollSourcesByKey,
    });
    if (!verified.ok) return verified;
    return {
      ok: true,
      visibility: "host-private",
      status: "resolved",
      spellId: "blight",
      origin,
      aooContract,
      shouldSpendSlot: true,
      shouldSpendAction: true,
      executionReceipt: verified.receipt,
      targetOutcomes: [
        {
          targetId: target.id,
          targetName: target.name,
          isAlly,
          isSelf,
          perceivedByCaster: true,
          status: "missed",
          sr: srEval.record,
          touchAttack: attackEval.record,
          rawDamage: 0,
          finalDamage: 0,
          conditionsApplied: [],
          notes: ["ataque de toque corpo a corpo errou"],
        },
      ],
      events,
      gmHiddenOutcomeCount: 0,
    };
  }

  // 3. Dano min(15, NC)d6 + Fortitude metade
  const diceCount = computeBlightDiceCount(cl);
  const dmgKey = `damage:blight:${target.id}`;
  const saveKey = `save:blight:${target.id}`;
  const dmgRoll = findDiceRollByKey(request.rolls, dmgKey, true);
  if (!dmgRoll) {
    requiredRolls.push({
      visibility: "host-private",
      rollKey: dmgKey,
      kind: "damage",
      spellId: "blight",
      diceCount,
      dieSides: 6,
      flatBonus: 0,
      formula: `${diceCount}d6`,
      damageType: "magic",
      targetId: target.id,
      perceivedByCaster: true,
      reasonPt: `Dano de murchamento de Blight (${diceCount}d6) contra ${target.name}.`,
    });
  }
  const saveEval = evaluateP6AuthoritativeSave({
    state: request.state,
    actor: request.actor,
    target,
    spec,
    saveType: "fort",
    dc: origin.saveDc,
    evasionEligible: false,
    affectsObjects: false,
    perceivedByCaster: true,
    injectedRoll: findSaveRoll(request.rolls?.saves, saveKey, target.id, "fort"),
  });
  if (isP6Failure(saveEval)) return saveEval;
  if (saveEval.status === "needs-roll") {
    requiredRolls.push({
      visibility: "host-private",
      rollKey: saveKey,
      kind: "save",
      spellId: "blight",
      casterId: request.actor.id,
      targetId: target.id,
      targetName: target.name,
      perceivedByCaster: true,
      saveType: "fort",
      dc: origin.saveDc,
      evasionEligible: false,
      affectsObjects: false,
      reasonPt: `TR de Fortitude de ${target.name} contra Blight.`,
    });
  }

  if (requiredRolls.length > 0) {
    const frozenPlan = buildP6FrozenRollPlan({
      execution,
      origin,
      casterId: request.actor.id,
      targetSnapshotIds: [target.id],
      requiredRollKeys: requiredRolls.map((r) => r.rollKey),
      contextTag,
    });
    return {
      ok: true,
      visibility: "host-private",
      status: "needs-rolls",
      spellId: "blight",
      origin,
      aooContract,
      shouldSpendSlot: false,
      shouldSpendAction: false,
      frozenPlan,
      requiredRolls,
      events: [],
      gmHiddenTargetCount: 0,
    };
  }

  const dmgCheck = validateAuthoritativeDiceRoll(dmgRoll!, diceCount, 6, "dano de Blight");
  if (!dmgCheck.ok) return dmgCheck;
  usedRollSourcesByKey[dmgKey] = dmgRoll!.rollSourceId;
  if (saveEval.status === "resolved") {
    events.push(saveEval.event);
    if (saveEval.record.rollSourceId) usedRollSourcesByKey[saveKey] = saveEval.record.rollSourceId;
  }

  const frozenPlan = buildP6FrozenRollPlan({
    execution,
    origin,
    casterId: request.actor.id,
    targetSnapshotIds: [target.id],
    requiredRollKeys: [],
    contextTag,
  });
  const verified = verifyP6FrozenPlanAndRollSources({
    execution,
    currentPlan: frozenPlan,
    usedRollSourcesByKey,
  });
  if (!verified.ok) return verified;

  const finalDamage = applyP6PostSaveDamage(
    dmgCheck.total,
    saveEval.status === "resolved" ? saveEval.record : undefined,
    target,
    "half",
    false,
  ).damage;

  events.push({
    visibility: "host-private",
    hiddenFromPlayers: false,
    containsSecretDcOrSr: false,
    type: "damage",
    actorId: request.actor.id,
    targetId: target.id,
    tag: "plant-desiccation",
    dice: dmgCheck.dice,
    bonus: 0,
    total: dmgCheck.total,
    dealt: finalDamage,
    messagePt: `${target.name} (Planta) sofre ${finalDamage} de dano de murchamento por Blight.`,
  });

  return {
    ok: true,
    visibility: "host-private",
    status: "resolved",
    spellId: "blight",
    origin,
    aooContract,
    shouldSpendSlot: true,
    shouldSpendAction: true,
    executionReceipt: verified.receipt,
    targetOutcomes: [
      {
        targetId: target.id,
        targetName: target.name,
        isAlly,
        isSelf,
        perceivedByCaster: true,
        status: "damaged",
        sr: srEval.record,
        touchAttack: attackEval.record,
        save: saveEval.status === "resolved" ? saveEval.record : undefined,
        damageType: "magic",
        rawDamage: dmgCheck.total,
        finalDamage,
        conditionsApplied: [],
        notes: ["planta atingida por murchamento (imune a críticos)"],
      },
    ],
    events,
    gmHiddenOutcomeCount: 0,
  };
}

/**
 * Resolver puro (PRIVADO DO HOST) para **Murchar Horrendo (`horrid-wilting`)**.
 *
 * - Alcance Longo (`400 + 40 × NC` pés); seleção explícita de alvos vivos sem limite numérico,
 *   distando no máximo 60 pés entre quaisquer dois (`validateMultiTargetPairwiseSpread(..., 60)`).
 * - Criaturas vivas padrão: `1d6/NC` (máx. `20d6`); Elementais da Água e Plantas: `1d8/NC` (máx. `20d8`).
 * - Mortos-vivos e Constructos: imunes (sem gastar RM/TR).
 * - **SRD 3.5:** NÃO tem descritor `[Death]` nem energia negativa — `Death Ward` NÃO bloqueia!
 * - Fortitude reduz à metade (sem Evasão); seleção de alvos permite poupar aliados.
 */
export function resolveHorridWiltingPlan(
  request: Omit<P6HorridWiltingRequest, "spellId"> & { spellId?: "horrid-wilting" },
): P6HostPrivateResolutionResult {
  const execCheck = validateP6ExecutionContext(request.execution);
  if (!execCheck.ok) return execCheck;

  const permCheck = validateP6AuthoritativePerception(request.perception, request.actor);
  if (!permCheck.ok) return permCheck;

  const { execution } = execCheck;
  const { perception } = permCheck;
  const spec = getP6DamageSpec("horrid-wilting");

  const originCheck = validateP6CastOrigin(
    request.state,
    request.actor,
    "horrid-wilting",
    request.origin,
    Boolean(request.defensive),
    request.hostOrigin,
  );
  if (!originCheck.ok) return originCheck;
  const { origin, aooContract } = originCheck;

  if (!Array.isArray(request.targetIds) || request.targetIds.length === 0) {
    return p6Failure("TARGET_NOT_FOUND", "Selecione ao menos um alvo vivo para Murchar Horrendo.");
  }
  const seen = new Set<string>();
  for (const id of request.targetIds) {
    if (seen.has(id)) {
      return p6Failure("DUPLICATE_TARGET", "Murchar Horrendo não permite selecionar o mesmo alvo duas vezes.");
    }
    seen.add(id);
    // Gate fail-closed de percepção ANTES de consultar o estado.
    const directPermErr = assertDirectCombatantPerceived(perception, id, request.actor.id);
    if (directPermErr) return directPermErr;
  }

  const cl = origin.effectiveCasterLevel;
  const rangeFeet = computeSpellRangeFeet(spec.rangeSpec, 400, cl);
  const targets = [];
  for (const id of request.targetIds) {
    const unit = request.state.combatants.find((c) => c.id === id);
    if (!unit) return p6Failure("TARGET_NOT_FOUND", "Alvo selecionado indisponível.");
    if (isCombatantDeadOrDestroyed(unit)) {
      return p6Failure("TARGET_DEAD", `${unit.name} já está morto/destruído.`);
    }
    const dist = combatDistanceFeet(request.state, request.actor, unit);
    if (dist > rangeFeet) {
      return p6Failure(
        "OUT_OF_RANGE",
        `${unit.name} está a ${dist} pés, fora do alcance Longo (${rangeFeet} pés) de Murchar Horrendo.`,
      );
    }
    if (!hasCombatantLineOfSight(request.state, request.actor, unit)) {
      return p6Failure("NO_LINE_OF_SIGHT", `Sem linha de visão até ${unit.name}.`);
    }
    if (!hasCombatantLineOfEffect(request.state, request.actor, unit)) {
      return p6Failure("NO_LINE_OF_EFFECT", `Sem linha de efeito até ${unit.name}.`);
    }
    targets.push(unit);
  }

  const spreadErr = validateMultiTargetPairwiseSpread(request.state, targets, 60);
  if (spreadErr) {
    return p6Failure("SPREAD_EXCEEDED", spreadErr);
  }

  const targetSnapshotIds = targets.map((t) => t.id);
  const contextTag = `horrid-wilting:${targetSnapshotIds.join(",")}`;
  const usedRollSourcesByKey: Record<string, string> = {};
  const requiredRolls: P6HostPrivateRollRequirement[] = [];
  const events: P6HostPrivatePlannedEvent[] = [];

  const srMap = new Map<string, ReturnType<typeof evaluateP6SrCheck>>();
  const saveMap = new Map<string, ReturnType<typeof evaluateP6AuthoritativeSave>>();
  let needsD6Pool = false;
  let needsD8Pool = false;

  for (const unit of targets) {
    if (hasAntimagicSuppressionAt(request.state, unit)) continue;
    if (!isLivingUnit(unit)) continue;

    const traits = request.targetTraitsById?.[unit.id];
    const srKey = `sr:horrid-wilting:${unit.id}`;
    const srEval = evaluateP6SrCheck({
      state: request.state,
      actor: request.actor,
      target: unit,
      spec,
      effectiveCl: cl,
      perceivedByCaster: true,
      loweredVoluntarily: traits?.loweredSrVoluntarily,
      injectedRoll: findD20Roll(request.rolls?.srChecks, srKey, unit.id),
    });
    if (isP6Failure(srEval)) return srEval;
    srMap.set(unit.id, srEval);

    if (srEval.status === "needs-roll") {
      requiredRolls.push({
        visibility: "host-private",
        rollKey: srKey,
        kind: "spell-resistance",
        spellId: "horrid-wilting",
        casterId: request.actor.id,
        targetId: unit.id,
        targetName: unit.name,
        perceivedByCaster: true,
        casterLevel: cl,
        penetrationBonus: srEval.penetration,
        effectiveSr: srEval.effectiveSr,
        naturalAutoApplies: false,
        reasonPt: `Teste de RM contra ${unit.name} para Murchar Horrendo.`,
      });
      continue;
    }
    if (srEval.status === "resolved" && srEval.record.resisted) continue;

    if (isWaterElementalUnit(unit, traits) || isPlantUnit(unit, traits)) {
      needsD8Pool = true;
    } else {
      needsD6Pool = true;
    }

    const saveKey = `save:horrid-wilting:${unit.id}`;
    const saveEval = evaluateP6AuthoritativeSave({
      state: request.state,
      actor: request.actor,
      target: unit,
      spec,
      saveType: "fort",
      dc: origin.saveDc,
      evasionEligible: false,
      affectsObjects: false,
      perceivedByCaster: true,
      injectedRoll: findSaveRoll(request.rolls?.saves, saveKey, unit.id, "fort"),
    });
    if (isP6Failure(saveEval)) return saveEval;
    saveMap.set(unit.id, saveEval);
    if (saveEval.status === "needs-roll") {
      requiredRolls.push({
        visibility: "host-private",
        rollKey: saveKey,
        kind: "save",
        spellId: "horrid-wilting",
        casterId: request.actor.id,
        targetId: unit.id,
        targetName: unit.name,
        perceivedByCaster: true,
        saveType: "fort",
        dc: origin.saveDc,
        evasionEligible: false,
        affectsObjects: false,
        reasonPt: `TR de Fortitude de ${unit.name} contra Murchar Horrendo.`,
      });
    }
  }

  const diceCount = computeHorridWiltingDiceCount(cl);
  const d6Key = "damage:horrid-wilting:standard";
  const d8Key = "damage:horrid-wilting:water-or-plant";
  const d6Roll = needsD6Pool ? findDiceRollByKey(request.rolls, d6Key, !needsD8Pool) : undefined;
  const d8Roll = needsD8Pool ? findDiceRollByKey(request.rolls, d8Key, !needsD6Pool) : undefined;

  if (needsD6Pool && !d6Roll) {
    requiredRolls.push({
      visibility: "host-private",
      rollKey: d6Key,
      kind: "damage",
      spellId: "horrid-wilting",
      diceCount,
      dieSides: 6,
      flatBonus: 0,
      formula: `${diceCount}d6`,
      damageType: "magic",
      reasonPt: `Dano de Murchar Horrendo (${diceCount}d6) para criaturas vivas.`,
    });
  }
  if (needsD8Pool && !d8Roll) {
    requiredRolls.push({
      visibility: "host-private",
      rollKey: d8Key,
      kind: "damage",
      spellId: "horrid-wilting",
      diceCount,
      dieSides: 8,
      flatBonus: 0,
      formula: `${diceCount}d8`,
      damageType: "magic",
      reasonPt: `Dano agravado de Murchar Horrendo (${diceCount}d8) para elementais da água e plantas.`,
    });
  }

  if (requiredRolls.length > 0) {
    const frozenPlan = buildP6FrozenRollPlan({
      execution,
      origin,
      casterId: request.actor.id,
      targetSnapshotIds,
      requiredRollKeys: requiredRolls.map((r) => r.rollKey),
      contextTag,
    });
    return {
      ok: true,
      visibility: "host-private",
      status: "needs-rolls",
      spellId: "horrid-wilting",
      origin,
      aooContract,
      shouldSpendSlot: false,
      shouldSpendAction: false,
      frozenPlan,
      requiredRolls,
      events: [],
      gmHiddenTargetCount: 0,
    };
  }

  let d6Result: { dice: { sides: number; value: number }[]; total: number } | undefined;
  let d8Result: { dice: { sides: number; value: number }[]; total: number } | undefined;
  if (needsD6Pool) {
    const check = validateAuthoritativeDiceRoll(d6Roll!, diceCount, 6, "dano padrão de Murchar Horrendo");
    if (!check.ok) return check;
    d6Result = check;
    usedRollSourcesByKey[d6Key] = d6Roll!.rollSourceId;
  }
  if (needsD8Pool) {
    const check = validateAuthoritativeDiceRoll(d8Roll!, diceCount, 8, "dano agravado de Murchar Horrendo");
    if (!check.ok) return check;
    d8Result = check;
    usedRollSourcesByKey[d8Key] = d8Roll!.rollSourceId;
  }

  const outcomes: P6TargetOutcome[] = [];
  for (const unit of targets) {
    const isAlly = unit.team === request.actor.team;
    const isSelf = unit.id === request.actor.id;

    if (hasAntimagicSuppressionAt(request.state, unit)) {
      events.push({
        visibility: "host-private",
        hiddenFromPlayers: false,
        containsSecretDcOrSr: false,
        type: "info",
        actorId: request.actor.id,
        targetId: unit.id,
        tag: "antimagic-suppressed",
        messagePt: `Campo Antimagia protege ${unit.name} contra Murchar Horrendo.`,
      });
      outcomes.push({
        targetId: unit.id,
        targetName: unit.name,
        isAlly,
        isSelf,
        perceivedByCaster: true,
        status: "suppressed-antimagic",
        rawDamage: 0,
        finalDamage: 0,
        conditionsApplied: [],
        notes: ["suprimido por Campo Antimagia"],
      });
      continue;
    }

    if (!isLivingUnit(unit)) {
      const reason = isUndeadUnit(unit) ? "morto-vivo (não vivo)" : "constructo (não vivo)";
      events.push({
        visibility: "host-private",
        hiddenFromPlayers: false,
        containsSecretDcOrSr: false,
        type: "info",
        actorId: request.actor.id,
        targetId: unit.id,
        tag: "non-living-immune",
        messagePt: `${unit.name} é imune a Murchar Horrendo (${reason}).`,
      });
      outcomes.push({
        targetId: unit.id,
        targetName: unit.name,
        isAlly,
        isSelf,
        perceivedByCaster: true,
        status: "immune",
        rawDamage: 0,
        finalDamage: 0,
        conditionsApplied: [],
        notes: [`imune: ${reason}`],
      });
      continue;
    }

    const srEval = srMap.get(unit.id);
    if (srEval && !("ok" in srEval) && srEval.status === "resolved") {
      events.push(srEval.event);
      if (srEval.record.rollSourceId) usedRollSourcesByKey[`sr:horrid-wilting:${unit.id}`] = srEval.record.rollSourceId;
      if (srEval.record.resisted) {
        outcomes.push({
          targetId: unit.id,
          targetName: unit.name,
          isAlly,
          isSelf,
          perceivedByCaster: true,
          status: "resisted",
          sr: srEval.record,
          rawDamage: 0,
          finalDamage: 0,
          conditionsApplied: [],
          notes: ["resistido por RM"],
        });
        continue;
      }
    }

    const saveEval = saveMap.get(unit.id);
    const saveRecord =
      saveEval && !("ok" in saveEval) && saveEval.status === "resolved" ? saveEval.record : undefined;
    if (saveEval && !("ok" in saveEval) && saveEval.status === "resolved") {
      events.push(saveEval.event);
      if (saveEval.record.rollSourceId) {
        usedRollSourcesByKey[`save:horrid-wilting:${unit.id}`] = saveEval.record.rollSourceId;
      }
    }

    const traits = request.targetTraitsById?.[unit.id];
    const aggravated = isWaterElementalUnit(unit, traits) || isPlantUnit(unit, traits);
    const pool = aggravated ? d8Result! : d6Result!;
    const finalDamage = applyP6PostSaveDamage(pool.total, saveRecord, unit, "half", false).damage;

    events.push({
      visibility: "host-private",
      hiddenFromPlayers: false,
      containsSecretDcOrSr: false,
      type: "damage",
      actorId: request.actor.id,
      targetId: unit.id,
      tag: aggravated ? "desiccation-aggravated" : "desiccation",
      dice: pool.dice,
      bonus: 0,
      total: pool.total,
      dealt: finalDamage,
      messagePt: `${unit.name} sofre ${finalDamage} de dano de desidratação por Murchar Horrendo${aggravated ? " (d8 — elemental da água/planta)" : ""}.`,
    });

    outcomes.push({
      targetId: unit.id,
      targetName: unit.name,
      isAlly,
      isSelf,
      perceivedByCaster: true,
      status: saveRecord?.status === "immune" ? "immune" : "damaged",
      sr: srEval && !("ok" in srEval) && srEval.status !== "needs-roll" ? srEval.record : undefined,
      save: saveRecord,
      damageType: "magic",
      rawDamage: pool.total,
      finalDamage,
      conditionsApplied: [],
      notes: [
        aggravated ? "dano agravado 1d8/NC (elemental da água ou planta)" : "dano padrão 1d6/NC (criatura viva)",
      ],
    });
  }

  const frozenPlan = buildP6FrozenRollPlan({
    execution,
    origin,
    casterId: request.actor.id,
    targetSnapshotIds,
    requiredRollKeys: [],
    contextTag,
  });
  const verified = verifyP6FrozenPlanAndRollSources({
    execution,
    currentPlan: frozenPlan,
    usedRollSourcesByKey,
  });
  if (!verified.ok) return verified;

  return {
    ok: true,
    visibility: "host-private",
    status: "resolved",
    spellId: "horrid-wilting",
    origin,
    aooContract,
    shouldSpendSlot: true,
    shouldSpendAction: true,
    executionReceipt: verified.receipt,
    targetOutcomes: outcomes,
    events,
    gmHiddenOutcomeCount: 0,
  };
}
