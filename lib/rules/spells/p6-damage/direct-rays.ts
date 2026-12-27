import { hasAntimagicSuppressionAt } from "../../flight";
import {
  combatDistanceFeet,
  hasCombatantLineOfEffect,
  hasCombatantLineOfSight,
} from "../../terrain";
import { computeSpellRangeFeet } from "../runtime-contract";
import { getP6DamageSpec } from "./specs";
import {
  assertDirectCombatantPerceived,
  buildP6FrozenRollPlan,
  evaluateP6SrCheck,
  evaluateP6TouchAttack,
  findD20Roll,
  findDiceRollByKey,
  isCombatantDeadOrDestroyed,
  isConstructUnit,
  isP6Failure,
  isUndeadUnit,
  p6Failure,
  previewP6EnergyMitigation,
  validateAuthoritativeDiceRoll,
  validateP6AuthoritativePerception,
  validateP6CastOrigin,
  validateP6ExecutionContext,
  verifyP6FrozenPlanAndRollSources,
} from "./shared";
import type {
  P6DirectRayRequest,
  P6HostPrivatePlannedEvent,
  P6HostPrivateResolutionResult,
  P6HostPrivateRollRequirement,
  P6TargetHostTraits,
  P6TargetOutcome,
} from "./types";

/** SRD 3.5 Raio Polar: 1d6 de frio por NC (máximo 25d6). */
export function computePolarRayDiceCount(casterLevel: number): number {
  return Math.min(25, Math.max(1, Math.floor(casterLevel)));
}

/**
 * SRD 3.5 Searing Light:
 * - Criatura padrão: 1d8 a cada 2 NC (máx. 5d8)
 * - Morto-vivo: 1d6/NC (máx. 10d6)
 * - Morto-vivo particularmente vulnerável à luz intensa: 1d8/NC (máx. 10d8)
 * - Constructo: 1d6 a cada 2 NC (máx. 5d6)
 */
export function computeSearingLightDiceSpec(
  casterLevel: number,
  target: Pick<P6DirectRayRequest["actor"], "undead" | "construct" | "creatureType">,
  traits?: P6TargetHostTraits,
): { diceCount: number; dieSides: 6 | 8; categoryLabelPt: string } {
  const cl = Math.max(1, Math.floor(casterLevel));
  if (isConstructUnit(target)) {
    return {
      diceCount: Math.min(5, Math.max(1, Math.floor(cl / 2))),
      dieSides: 6,
      categoryLabelPt: "constructo",
    };
  }
  if (isUndeadUnit(target)) {
    if (traits?.brightLightVulnerable) {
      return {
        diceCount: Math.min(10, cl),
        dieSides: 8,
        categoryLabelPt: "morto-vivo vulnerável à luz intensa",
      };
    }
    return {
      diceCount: Math.min(10, cl),
      dieSides: 6,
      categoryLabelPt: "morto-vivo",
    };
  }
  return {
    diceCount: Math.min(5, Math.max(1, Math.floor(cl / 2))),
    dieSides: 8,
    categoryLabelPt: "criatura padrão",
  };
}

/**
 * Resolver puro (PRIVADO DO HOST) para **Raio Polar (`polar-ray`)** e **Searing Light (`searing-light`)**.
 *
 * - Ataque de toque à distância (CA de toque + cobertura), crítico 20/×2 sujeito a `isImmuneToCriticalHits` e fortificação.
 * - RM verificada sem sucesso/falha automática em 20/1 natural; sem teste de resistência.
 * - `polar-ray`: frio (mitigação elemental completa); `searing-light`: luz não elemental (`magic`, ignora RD e resistência a fogo).
 */
export function resolveDirectRayPlan(request: P6DirectRayRequest): P6HostPrivateResolutionResult {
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

  // Gate fail-closed de percepção ANTES de consultar `state.combatants`.
  const directPermErr = assertDirectCombatantPerceived(perception, request.targetId, request.actor.id);
  if (directPermErr) return directPermErr;

  const target = request.state.combatants.find((c) => c.id === request.targetId);
  if (!target) {
    return p6Failure("TARGET_NOT_FOUND", "Alvo selecionado indisponível.");
  }
  if (isCombatantDeadOrDestroyed(target)) {
    return p6Failure("TARGET_DEAD", `${target.name} já está morto/destruído.`);
  }

  const cl = origin.effectiveCasterLevel;
  const rangeFeet = computeSpellRangeFeet(
    spec.rangeSpec,
    request.spellId === "polar-ray" ? 25 : 100,
    cl,
  );
  const dist = combatDistanceFeet(request.state, request.actor, target);
  if (dist > rangeFeet) {
    return p6Failure(
      "OUT_OF_RANGE",
      `${target.name} está a ${dist} pés, fora do alcance (${rangeFeet} pés) de ${spec.namePt}.`,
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
  const contextTag = `ray:${request.spellId}:${target.id}`;
  const usedRollSourcesByKey: Record<string, string> = {};
  const requiredRolls: P6HostPrivateRollRequirement[] = [];
  const events: P6HostPrivatePlannedEvent[] = [];

  // 1. Campo Antimagia no alvo suprime o raio sem gastar rolagens extras (espaço é gasto).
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
      messagePt: `Campo Antimagia protege ${target.name} contra ${spec.namePt}.`,
    });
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

  // 2. Resistência à Magia (SRD 3.5)
  const srKey = `sr:${request.spellId}:${target.id}`;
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
      spellId: request.spellId,
      casterId: request.actor.id,
      targetId: target.id,
      targetName: target.name,
      perceivedByCaster: true,
      casterLevel: cl,
      penetrationBonus: srEval.penetration,
      effectiveSr: srEval.effectiveSr,
      naturalAutoApplies: false,
      reasonPt: `Teste de NC (${cl}${srEval.penetration ? ` + ${srEval.penetration}` : ""}) contra RM de ${target.name} para ${spec.namePt}.`,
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
    if (srEval.record.rollSourceId) {
      usedRollSourcesByKey[srKey] = srEval.record.rollSourceId;
    }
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
        spellId: request.spellId,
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
            notes: [
              srEval.record.immuneBySpellImmunity
                ? "bloqueado por Imunidade à Magia"
                : "resistido por RM",
            ],
          },
        ],
        events,
        gmHiddenOutcomeCount: 0,
      };
    }
  }

  // 3. Ataque de toque à distância + confirmação de crítico 20/×2
  const damageType = spec.damageProfile.primaryType;
  const attackEval = evaluateP6TouchAttack({
    state: request.state,
    actor: request.actor,
    target,
    spec,
    attackKind: "ranged-touch",
    allowsCritical: true,
    damageType,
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
        attackKind: "ranged-touch",
        attackBonus: need.attackBonus,
        touchAc: need.touchAc,
        coverBonus: need.coverBonus,
        allowsCritical: true,
        reasonPt: `Ataque de toque à distância de ${spec.namePt} contra ${target.name}.`,
      });
    } else if (need.kind === "crit-confirm") {
      requiredRolls.push({
        visibility: "host-private",
        rollKey: need.rollKey,
        kind: "crit-confirm",
        spellId: request.spellId,
        casterId: request.actor.id,
        targetId: target.id,
        targetName: target.name,
        perceivedByCaster: true,
        attackKind: "ranged-touch",
        attackBonus: need.attackBonus,
        touchAc: need.touchAc,
        reasonPt: `Confirmação de crítico (20/×2) de ${spec.namePt} contra ${target.name}.`,
      });
    } else {
      requiredRolls.push({
        visibility: "host-private",
        rollKey: need.rollKey,
        kind: "fortification",
        spellId: request.spellId,
        targetId: target.id,
        targetName: target.name,
        perceivedByCaster: true,
        fortificationPercent: need.fortificationPercent,
        reasonPt: `Fortificação (${need.fortificationPercent}%) de ${target.name} contra crítico de ${spec.namePt}.`,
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
      spellId: request.spellId,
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
          notes: [
            attackEval.record.blinkMissed
              ? "errou por Piscar (Plano Etéreo)"
              : "ataque de toque à distância errou",
          ],
        },
      ],
      events,
      gmHiddenOutcomeCount: 0,
    };
  }

  // 4. Dados de dano (+ dados extras de crítico ×2 quando confirmado)
  const diceSpec =
    request.spellId === "polar-ray"
      ? { diceCount: computePolarRayDiceCount(cl), dieSides: 6 as const, categoryLabelPt: "frio" }
      : computeSearingLightDiceSpec(cl, target, traits);

  const baseDmgKey = `damage:${request.spellId}:${target.id}`;
  const critDmgKey = `damage:${request.spellId}:crit:${target.id}`;
  const baseRoll = findDiceRollByKey(request.rolls, baseDmgKey, !attackEval.record.critConfirmed);
  if (!baseRoll) {
    requiredRolls.push({
      visibility: "host-private",
      rollKey: baseDmgKey,
      kind: "damage",
      spellId: request.spellId,
      diceCount: diceSpec.diceCount,
      dieSides: diceSpec.dieSides,
      flatBonus: 0,
      formula: `${diceSpec.diceCount}d${diceSpec.dieSides}`,
      damageType,
      targetId: target.id,
      perceivedByCaster: true,
      reasonPt: `Dano de ${spec.namePt} (${diceSpec.categoryLabelPt}) contra ${target.name}.`,
    });
  }
  const critRoll = attackEval.record.critConfirmed
    ? findDiceRollByKey(request.rolls, critDmgKey, false)
    : undefined;
  if (attackEval.record.critConfirmed && !critRoll) {
    requiredRolls.push({
      visibility: "host-private",
      rollKey: critDmgKey,
      kind: "damage",
      spellId: request.spellId,
      diceCount: diceSpec.diceCount,
      dieSides: diceSpec.dieSides,
      flatBonus: 0,
      formula: `${diceSpec.diceCount}d${diceSpec.dieSides}`,
      damageType,
      isCriticalExtra: true,
      targetId: target.id,
      perceivedByCaster: true,
      reasonPt: `Dados extras de acerto crítico (×2) de ${spec.namePt} contra ${target.name}.`,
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

  const baseCheck = validateAuthoritativeDiceRoll(
    baseRoll!,
    diceSpec.diceCount,
    diceSpec.dieSides,
    `dano de ${spec.namePt}`,
  );
  if (!baseCheck.ok) return baseCheck;
  usedRollSourcesByKey[baseDmgKey] = baseRoll!.rollSourceId;

  let allDice = [...baseCheck.dice];
  let rawDamage = baseCheck.total;

  if (attackEval.record.critConfirmed) {
    const critCheck = validateAuthoritativeDiceRoll(
      critRoll!,
      diceSpec.diceCount,
      diceSpec.dieSides,
      `dano crítico de ${spec.namePt}`,
    );
    if (!critCheck.ok) return critCheck;
    usedRollSourcesByKey[critDmgKey] = critRoll!.rollSourceId;
    allDice = [...allDice, ...critCheck.dice];
    rawDamage += critCheck.total;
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

  // SRD 3.5: mitigação de energia aplica-se UMA VEZ ao total combinado do raio (base + crítico).
  const mitigation = previewP6EnergyMitigation(target, rawDamage, damageType);
  const finalDamage = mitigation.finalAmount;

  events.push({
    visibility: "host-private",
    hiddenFromPlayers: false,
    containsSecretDcOrSr: false,
    type: "damage",
    actorId: request.actor.id,
    targetId: target.id,
    tag: attackEval.record.critConfirmed ? "critical-damage" : "spell-damage",
    dice: allDice,
    bonus: 0,
    total: rawDamage,
    dealt: finalDamage,
    messagePt:
      mitigation.immune
        ? `${target.name} é imune ao dano de ${spec.namePt} (0 de dano).`
        : `${target.name} sofre ${finalDamage} de dano (${request.spellId === "polar-ray" ? "frio" : `luz — ${diceSpec.categoryLabelPt}`}) de ${spec.namePt}${attackEval.record.critConfirmed ? " [crítico ×2]" : ""}.`,
  });

  const outcome: P6TargetOutcome = {
    targetId: target.id,
    targetName: target.name,
    isAlly,
    isSelf,
    perceivedByCaster: true,
    status: mitigation.immune ? "immune" : "damaged",
    sr: srEval.record,
    touchAttack: attackEval.record,
    damageType,
    rawDamage,
    finalDamage,
    energyMitigation: mitigation,
    conditionsApplied: [],
    notes: [
      `categoria: ${diceSpec.categoryLabelPt}`,
      ...mitigation.notes,
      ...(attackEval.record.critConfirmed ? ["crítico 20/×2 aplicado"] : []),
    ],
  };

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
}

export function resolvePolarRayPlan(
  request: Omit<P6DirectRayRequest, "spellId">,
): P6HostPrivateResolutionResult {
  return resolveDirectRayPlan({ ...request, spellId: "polar-ray" });
}

export function resolveSearingLightPlan(
  request: Omit<P6DirectRayRequest, "spellId">,
): P6HostPrivateResolutionResult {
  return resolveDirectRayPlan({ ...request, spellId: "searing-light" });
}
