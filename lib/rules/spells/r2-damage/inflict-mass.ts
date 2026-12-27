import { hasCondition } from "../../conditions";
import { hasAntimagicSuppressionAt } from "../../flight";
import {
  combatDistanceFeet,
  hasCombatantLineOfEffect,
  hasCombatantLineOfSight,
} from "../../terrain";
import type { CombatState, Combatant } from "../../types";
import { hasDeathWardProtection } from "../p1a-rules";
import { validateMultiTargetPairwiseSpread } from "../p1b-rules";
import { computeSpellRangeFeet } from "../runtime-contract";
import { canonicalizeR2SpellId, getR2SpellSpec, isR2InflictMassSpellId } from "./specs";
import {
  assertDirectCombatantPerceived,
  buildR2FrozenRollPlan,
  evaluateAuthoritativeSave,
  evaluateAuthoritativeSrCheck,
  hasIdInCollection,
  r2Failure,
  validateAuthoritativeDiceRoll,
  validateAuthoritativePerception,
  validateR2CastOrigin,
  validateR2ExecutionContext,
  verifyFrozenPlanAndRollSources,
} from "./shared";
import type {
  InflictMassRequest,
  InflictMassResolutionResult,
  InflictMassTargetClassification,
  InflictMassTargetOutcome,
  R2AuthoritativePerceptionContext,
  R2HostPrivatePlannedEvent,
  R2HostPrivateRollRequirement,
  R2InflictMassSpellId,
  R2ValidationFailure,
} from "./types";

/**
 * Classificação estrita de alvo para energia negativa (SRD 3.5).
 * Jamais infere morto-vivo por nome do combatente e rejeita flags contraditórias (`undead && construct`).
 */
export function classifyInflictMassTarget(target: Combatant): InflictMassTargetClassification {
  const isUndead = Boolean(target.undead || /\bundead\b/i.test(target.creatureType ?? ""));
  const isConstruct = Boolean(target.construct || /\bconstruct\b/i.test(target.creatureType ?? ""));
  if (isUndead && isConstruct) {
    return "ambiguous";
  }
  if (hasCondition(target, "dead") || target.hp <= -10 || ((isUndead || isConstruct) && target.hp <= 0)) {
    return "dead";
  }
  if (isUndead) return "undead";
  if (isConstruct) return "construct";
  return "living";
}

/**
 * Helper de elegibilidade para uso futuro em `getLegalActions` (integrador pós-P2):
 * distingue alvos vivos (dano), mortos-vivos (cura) e evita sugerir alvos mortos, construtos ou ambíguos.
 */
export function getInflictMassTargetMenuEligibility(
  target: Combatant,
): { eligible: boolean; classification: InflictMassTargetClassification; reasonPt?: string } {
  const classification = classifyInflictMassTarget(target);
  switch (classification) {
    case "living":
      return { eligible: true, classification };
    case "undead":
      return { eligible: true, classification };
    case "construct":
      return {
        eligible: false,
        classification,
        reasonPt: `${target.name} é um construto e é imune a energia negativa.`,
      };
    case "dead":
      return {
        eligible: false,
        classification,
        reasonPt: `${target.name} está morto/destruído e não é alvo válido.`,
      };
    case "ambiguous":
      return {
        eligible: false,
        classification,
        reasonPt: `${target.name} possui classificação contraditória (morto-vivo e construto simultaneamente).`,
      };
  }
}

/**
 * Valida seleção multi-alvo de `inflict-*-wounds-mass` exigindo contexto autoritativo de percepção
 * e reusando diretamente `validateMultiTargetPairwiseSpread` (30 pés / 9 m) de P1B.
 * Gate de percepção roda ANTES de inspecionar o estado de cada alvo (erros genéricos sem vazamento).
 */
export function validateInflictMassTargets(input: {
  state: InflictMassRequest["state"];
  actor: Combatant;
  spellId: R2InflictMassSpellId;
  targetIds: readonly string[];
  effectiveCl: number;
  perception: R2AuthoritativePerceptionContext;
}):
  | {
      ok: true;
      targets: Array<{ combatant: Combatant; classification: "living" | "undead" | "construct" }>;
      rangeFeet: number;
      maxTargets: number;
    }
  | R2ValidationFailure {
  const { state, actor, spellId, targetIds, effectiveCl, perception } = input;
  const spec = getR2SpellSpec(spellId);
  const meta = spec.inflictMass!;
  const cl = Math.max(1, Math.floor(effectiveCl));
  const maxTargets = cl * meta.maxTargetsPerCl;
  const rangeFeet = computeSpellRangeFeet(spec.rangeSpec, 25, cl);

  if (!Array.isArray(targetIds) || targetIds.length === 0) {
    return r2Failure("EMPTY_TARGETS", `Selecione ao menos 1 alvo válido para ${spec.namePt}.`);
  }

  const seen = new Set<string>();
  for (const id of targetIds) {
    if (seen.has(id)) {
      return r2Failure("DUPLICATE_TARGET", `${spec.namePt} não permite selecionar o mesmo alvo duas vezes.`);
    }
    seen.add(id);
  }

  if (targetIds.length > maxTargets) {
    return r2Failure(
      "TOO_MANY_TARGETS",
      `${spec.namePt} permite no máximo ${maxTargets} alvo${maxTargets > 1 ? "s" : ""} (1 criatura/NC no NC ${cl}).`,
    );
  }

  const resolved: Array<{ combatant: Combatant; classification: "living" | "undead" | "construct" }> = [];
  for (const id of targetIds) {
    // Gate fail-closed de percepção ANTES de consultar `state.combatants` (zero vazamento de entidade oculta).
    const permErr = assertDirectCombatantPerceived(perception, id);
    if (permErr) return permErr;

    const target = state.combatants.find((c) => c.id === id);
    if (!target) {
      return r2Failure("TARGET_NOT_FOUND", "Alvo selecionado indisponível.");
    }
    const classification = classifyInflictMassTarget(target);
    if (classification === "dead") {
      return r2Failure("TARGET_DEAD", `${target.name} está morto/destruído e não pode ser alvo de ${spec.namePt}.`);
    }
    if (classification === "ambiguous") {
      return r2Failure(
        "AMBIGUOUS_CREATURE_CLASSIFICATION",
        `${target.name} possui classificação inválida/contraditória (morto-vivo e construto); falha fechada para impedir cura arbitrária.`,
      );
    }
    if (combatDistanceFeet(state, actor, target) > rangeFeet) {
      return r2Failure(
        "OUT_OF_RANGE",
        `${target.name} está fora do alcance Curto (${rangeFeet} pés) de ${spec.namePt}.`,
      );
    }
    if (!hasCombatantLineOfSight(state, actor, target)) {
      return r2Failure("NO_LINE_OF_SIGHT", `Sem linha de visão até ${target.name}.`);
    }
    if (!hasCombatantLineOfEffect(state, actor, target)) {
      return r2Failure("NO_LINE_OF_EFFECT", `Sem linha de efeito até ${target.name}.`);
    }
    resolved.push({ combatant: target, classification });
  }

  // Reuso direto do contrato de dispersão par-a-par <= 30 pés de P1B (sem duplicar fórmula nem editar P1B).
  const spreadErr = validateMultiTargetPairwiseSpread(
    state as CombatState,
    resolved.map((r) => r.combatant),
    meta.maxSpreadFeet,
  );
  if (spreadErr) {
    return r2Failure("SPREAD_EXCEEDED", spreadErr);
  }

  return { ok: true, targets: resolved, rangeFeet, maxTargets };
}

/**
 * Resolver puro (PRIVADO DO HOST) para a família **Inflict Light/Moderate/Serious/Critical Wounds, Mass** (4 IDs).
 *
 * - Exige `execution` (trava `actionId`/`stateRevision`/`frozenPlan`) e `perception` autoritativa.
 * - Origem canônica estrita (zero fallback legado; conversão espontânea/domínio verificados via `hostOrigin`).
 * - Um único roll autoritativo `Nd8 + min(cap, NC)`, preservando RM e TR individuais, 1 evento por alvo.
 */
export function resolveInflictMassPlan(request: InflictMassRequest): InflictMassResolutionResult {
  const execCheck = validateR2ExecutionContext(request.execution);
  if (!execCheck.ok) return execCheck;

  const perceptionCheck = validateAuthoritativePerception(request.perception, request.actor);
  if (!perceptionCheck.ok) return perceptionCheck;

  const { execution } = execCheck;
  const { perception } = perceptionCheck;

  const canonical = canonicalizeR2SpellId(request.spellId);
  if (!isR2InflictMassSpellId(canonical)) {
    return r2Failure(
      "UNKNOWN_R2_SPELL",
      `${request.spellId} não pertence à família Inflict Wounds, Mass.`,
    );
  }

  const spec = getR2SpellSpec(canonical);
  const meta = spec.inflictMass!;
  const originCheck = validateR2CastOrigin(
    request.state,
    request.actor,
    canonical,
    request.origin,
    Boolean(request.defensive),
    request.hostOrigin,
  );
  if (!originCheck.ok) return originCheck;

  const { origin, aooContract } = originCheck;
  const cl = origin.effectiveCasterLevel;
  const clBonus = Math.min(meta.maxClBonus, cl);

  const targetsCheck = validateInflictMassTargets({
    state: request.state,
    actor: request.actor,
    spellId: canonical,
    targetIds: request.targetIds,
    effectiveCl: cl,
    perception,
  });
  if (!targetsCheck.ok) return targetsCheck;

  const { state, actor } = request;
  const requiredRolls: R2HostPrivateRollRequirement[] = [];
  const usedRollSourcesByKey: Record<string, string> = {};
  const srResults = new Map<
    string,
    Exclude<ReturnType<typeof evaluateAuthoritativeSrCheck>, { status: "needs-roll" } | R2ValidationFailure>
  >();
  const saveResults = new Map<
    string,
    Exclude<ReturnType<typeof evaluateAuthoritativeSave>, { status: "needs-roll" } | R2ValidationFailure>
  >();

  let needsSharedEnergyRoll = false;
  const targetSnapshotIds = targetsCheck.targets.map((t) => t.combatant.id);
  const dmgKey = `damage:${canonical}`;

  // Fase 1: Avaliar imunidades, antimágia, RM e TR de todos os alvos sem emitir nenhum evento ainda.
  for (const { combatant: target, classification } of targetsCheck.targets) {
    if (hasAntimagicSuppressionAt(state, target)) continue;
    if (classification === "construct") continue;
    if (classification === "living" && hasDeathWardProtection(target).active) continue;

    const srKey = `sr:${target.id}`;
    const srEval = evaluateAuthoritativeSrCheck({
      state,
      actor,
      target,
      spec,
      effectiveCl: cl,
      perceivedByCaster: true,
      loweredVoluntarily: hasIdInCollection(request.loweredSrTargetIds, target.id),
      injectedRoll: request.rolls?.srChecks?.find((r) => r.targetId === target.id),
    });
    if ("ok" in srEval) return srEval;
    if (srEval.status === "needs-roll") {
      requiredRolls.push({
        visibility: "host-private",
        rollKey: srKey,
        kind: "spell-resistance",
        spellId: canonical,
        casterId: actor.id,
        targetId: target.id,
        targetName: target.name,
        perceivedByCaster: true,
        casterLevel: cl,
        penetrationBonus: srEval.penetration,
        effectiveSr: srEval.effectiveSr,
        naturalAutoApplies: false,
        reasonPt: `Teste de nível de conjurador contra RM ${srEval.effectiveSr} de ${target.name} para ${spec.namePt}.`,
      });
      continue;
    }
    srResults.set(target.id, srEval);
    if (srEval.status === "resolved" && srEval.record.rollSourceId) {
      usedRollSourcesByKey[srKey] = srEval.record.rollSourceId;
    }
    if (srEval.record.resisted) continue;

    if (classification === "undead") {
      const unwilling = hasIdInCollection(request.unwillingUndeadTargetIds, target.id);
      if (unwilling) {
        const saveKey = `save:will:${target.id}`;
        const saveEval = evaluateAuthoritativeSave({
          state,
          actor,
          target,
          saveType: "will",
          dc: origin.saveDc,
          saveCtx: {
            source: "spell",
            school: spec.school,
            sourceLabel: spec.namePt,
            halfOnSave: false,
            evasionEligible: false,
          },
          perceivedByCaster: true,
          injectedRoll: request.rolls?.saves?.find((r) => r.targetId === target.id),
        });
        if ("ok" in saveEval) return saveEval;
        if (saveEval.status === "needs-roll") {
          requiredRolls.push({
            visibility: "host-private",
            rollKey: saveKey,
            kind: "save",
            spellId: canonical,
            casterId: actor.id,
            targetId: target.id,
            targetName: target.name,
            perceivedByCaster: true,
            saveType: "will",
            dc: origin.saveDc,
            bonus: saveEval.bonus,
            modifiers: saveEval.modifiers,
            effect: "negates",
            evasionEligible: false,
            naturalAutoApplies: saveEval.naturalAuto,
            reasonPt: `Vontade anula (inofensivo) de ${target.name} (morto-vivo involuntário, CD ${origin.saveDc}).`,
          });
          continue;
        }
        saveResults.set(target.id, saveEval);
        if (saveEval.record.rollSourceId) usedRollSourcesByKey[saveKey] = saveEval.record.rollSourceId;
        if (!saveEval.record.passed) {
          needsSharedEnergyRoll = true;
        }
      } else {
        needsSharedEnergyRoll = true;
      }
      continue;
    }

    needsSharedEnergyRoll = true;
    const saveKey = `save:will:${target.id}`;
    const saveEval = evaluateAuthoritativeSave({
      state,
      actor,
      target,
      saveType: "will",
      dc: origin.saveDc,
      saveCtx: {
        source: "spell",
        school: spec.school,
        sourceLabel: spec.namePt,
        halfOnSave: true,
        evasionEligible: false,
      },
      perceivedByCaster: true,
      injectedRoll: request.rolls?.saves?.find((r) => r.targetId === target.id),
    });
    if ("ok" in saveEval) return saveEval;
    if (saveEval.status === "needs-roll") {
      requiredRolls.push({
        visibility: "host-private",
        rollKey: saveKey,
        kind: "save",
        spellId: canonical,
        casterId: actor.id,
        targetId: target.id,
        targetName: target.name,
        perceivedByCaster: true,
        saveType: "will",
        dc: origin.saveDc,
        bonus: saveEval.bonus,
        modifiers: saveEval.modifiers,
        effect: "half",
        evasionEligible: false,
        naturalAutoApplies: saveEval.naturalAuto,
        reasonPt: `Vontade metade (CD ${origin.saveDc}) de ${target.name} contra ${spec.namePt}.`,
      });
      continue;
    }
    saveResults.set(target.id, saveEval);
    if (saveEval.record.rollSourceId) usedRollSourcesByKey[saveKey] = saveEval.record.rollSourceId;
  }

  if (needsSharedEnergyRoll && !request.rolls?.damageRoll) {
    requiredRolls.unshift({
      visibility: "host-private",
      rollKey: dmgKey,
      kind: "damage",
      spellId: canonical,
      diceCount: meta.diceCount,
      dieSides: meta.dieSides,
      flatBonus: clBonus,
      formula: `${meta.diceCount}d${meta.dieSides}+${clBonus}`,
      damageCategory: "negative-energy",
      allowsCritical: false,
      reasonPt: `Rolagem única de energia negativa para ${spec.namePt} (${meta.diceCount}d8 + ${clBonus}, teto +${meta.maxClBonus}).`,
    });
  }

  if (requiredRolls.length > 0) {
    const frozenPlan = buildR2FrozenRollPlan({
      execution,
      origin,
      casterId: actor.id,
      targetSnapshotIds,
      requiredRollKeys: requiredRolls.map((r) => r.rollKey),
      contextTag: `inflict-mass:${canonical}`,
    });
    return {
      ok: true,
      visibility: "host-private",
      status: "needs-rolls",
      spellId: canonical,
      origin,
      aooContract,
      frozenPlan,
      requiredRolls,
      events: [],
      shouldSpendSlot: false,
      shouldSpendAction: false,
      costCommitNotePt:
        "Aguardando rolagens autoritativas (energia negativa, RM e/ou Vontade) antes de emitir qualquer evento.",
    };
  }

  let rolledDice: { sides: number; value: number }[] = [];
  let diceTotal = 0;
  let rollSourceId = "not-rolled-all-immune-or-resisted";
  if (request.rolls?.damageRoll) {
    const validRoll = validateAuthoritativeDiceRoll(
      request.rolls.damageRoll,
      meta.diceCount,
      meta.dieSides,
      spec.namePt,
    );
    if (!validRoll.ok) return validRoll;
    rolledDice = validRoll.dice;
    diceTotal = validRoll.total;
    rollSourceId = request.rolls.damageRoll.rollSourceId;
    usedRollSourcesByKey[dmgKey] = rollSourceId;
  } else if (needsSharedEnergyRoll) {
    return r2Failure(
      "INVALID_ROLL_PAYLOAD",
      `Rolagem autoritativa de energia negativa obrigatória para ${spec.namePt}.`,
    );
  }

  const currentPlan = buildR2FrozenRollPlan({
    execution,
    origin,
    casterId: actor.id,
    targetSnapshotIds,
    requiredRollKeys: Object.keys(usedRollSourcesByKey),
    contextTag: `inflict-mass:${canonical}`,
  });
  const lockCheck = verifyFrozenPlanAndRollSources({
    execution,
    currentPlan,
    rolls: request.rolls,
    usedRollSourcesByKey,
  });
  if (!lockCheck.ok) return lockCheck;

  const baseAmount = needsSharedEnergyRoll || request.rolls?.damageRoll ? diceTotal + clBonus : 0;
  const outcomes: InflictMassTargetOutcome[] = [];
  const events: R2HostPrivatePlannedEvent[] = [];

  for (const { combatant: target, classification } of targetsCheck.targets) {
    if (hasAntimagicSuppressionAt(state, target)) {
      const msg = `${target.name} está dentro de um Campo Antimagia; ${spec.namePt} é suprimida.`;
      outcomes.push({
        targetId: target.id,
        targetName: target.name,
        perceivedByCaster: true,
        classification,
        verdict: "suppressed-antimagic",
        baseAmount: 0,
        postSaveAmount: 0,
        finalDamage: 0,
        finalHealing: 0,
        effectiveHpRestored: 0,
        engineDamageType: "magic",
        energyKind: "negative-energy",
        ignoreDr: true,
        immuneReason: "Campo Antimagia",
        summaryPt: msg,
      });
      events.push({
        visibility: "host-private",
        hiddenFromPlayers: false,
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: msg,
      });
      continue;
    }

    if (classification === "construct") {
      const msg = `${target.name} é um construto e é imune à energia negativa de ${spec.namePt}.`;
      outcomes.push({
        targetId: target.id,
        targetName: target.name,
        perceivedByCaster: true,
        classification,
        verdict: "immune-construct",
        baseAmount: 0,
        postSaveAmount: 0,
        finalDamage: 0,
        finalHealing: 0,
        effectiveHpRestored: 0,
        engineDamageType: "magic",
        energyKind: "negative-energy",
        ignoreDr: true,
        immuneReason: "constructo imune a energia negativa",
        summaryPt: msg,
      });
      events.push({
        visibility: "host-private",
        hiddenFromPlayers: false,
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: msg,
      });
      continue;
    }

    if (classification === "living") {
      const dw = hasDeathWardProtection(target);
      if (dw.active) {
        const reason = dw.fromSoulfire
          ? "Soulfire — energia negativa/morte"
          : "Proteção contra a Morte — energia negativa/morte";
        const msg = `${target.name} é imune a ${spec.namePt} (${reason}).`;
        outcomes.push({
          targetId: target.id,
          targetName: target.name,
          perceivedByCaster: true,
          classification,
          verdict: "immune-death-ward",
          baseAmount: 0,
          postSaveAmount: 0,
          finalDamage: 0,
          finalHealing: 0,
          effectiveHpRestored: 0,
          engineDamageType: "magic",
          energyKind: "negative-energy",
          ignoreDr: true,
          immuneReason: reason,
          summaryPt: msg,
        });
        events.push({
          visibility: "host-private",
          hiddenFromPlayers: false,
          type: "info",
          actorId: actor.id,
          targetId: target.id,
          message: msg,
        });
        continue;
      }
    }

    const srEval = srResults.get(target.id)!;
    if (srEval.status === "resolved") events.push(srEval.event);
    if (srEval.record.resisted) {
      const msg = `${target.name} resiste à energia negativa de ${spec.namePt} via RM.`;
      outcomes.push({
        targetId: target.id,
        targetName: target.name,
        perceivedByCaster: true,
        classification,
        verdict: "resisted-sr",
        baseAmount: 0,
        postSaveAmount: 0,
        finalDamage: 0,
        finalHealing: 0,
        effectiveHpRestored: 0,
        engineDamageType: "magic",
        energyKind: "negative-energy",
        ignoreDr: true,
        sr: srEval.record,
        summaryPt: msg,
      });
      continue;
    }

    if (classification === "undead") {
      const unwillingSave = saveResults.get(target.id);
      if (unwillingSave) {
        events.push(unwillingSave.event);
        if (unwillingSave.record.passed) {
          const msg = `${target.name} (morto-vivo) recusa a cura de energia negativa de ${spec.namePt}.`;
          outcomes.push({
            targetId: target.id,
            targetName: target.name,
            perceivedByCaster: true,
            classification,
            verdict: "undead-refused-save",
            baseAmount,
            postSaveAmount: 0,
            finalDamage: 0,
            finalHealing: 0,
            effectiveHpRestored: 0,
            engineDamageType: "magic",
            energyKind: "negative-energy",
            ignoreDr: true,
            sr: srEval.record,
            save: unwillingSave.record,
            summaryPt: msg,
          });
          continue;
        }
      }

      const effectiveHpRestored = Math.max(0, Math.min(target.maxHp - target.hp, baseAmount));
      const msg = `${target.name} (morto-vivo) recupera ${effectiveHpRestored} PV por energia negativa (${spec.namePt}, rolagem ${baseAmount}).`;
      outcomes.push({
        targetId: target.id,
        targetName: target.name,
        perceivedByCaster: true,
        classification,
        verdict: "healed-undead",
        baseAmount,
        postSaveAmount: baseAmount,
        finalDamage: 0,
        finalHealing: baseAmount,
        effectiveHpRestored,
        engineDamageType: "magic",
        energyKind: "negative-energy",
        ignoreDr: true,
        sr: srEval.record,
        ...(unwillingSave ? { save: unwillingSave.record } : {}),
        summaryPt: msg,
      });
      events.push({
        visibility: "host-private",
        hiddenFromPlayers: false,
        type: "heal",
        actorId: actor.id,
        targetId: target.id,
        dice: rolledDice.map((d) => ({ ...d })),
        bonus: clBonus,
        total: baseAmount,
        hpHealed: effectiveHpRestored,
        rollSourceId,
        message: msg,
        r2Meta: {
          spellId: canonical,
          energyKind: "negative-energy",
          classification: "undead",
          effectiveHpRestored,
          baseAmount,
        },
      });
      continue;
    }

    const saveEval = saveResults.get(target.id)!;
    events.push(saveEval.event);
    const postSaveAmount = saveEval.record.passed ? Math.floor(baseAmount / 2) : baseAmount;
    const msg = `${target.name} sofre ${postSaveAmount} de dano de energia negativa (${spec.namePt}${saveEval.record.passed ? ", Vontade reduziu à metade" : ""}).`;

    outcomes.push({
      targetId: target.id,
      targetName: target.name,
      perceivedByCaster: true,
      classification,
      verdict: "damaged-living",
      baseAmount,
      postSaveAmount,
      finalDamage: postSaveAmount,
      finalHealing: 0,
      effectiveHpRestored: 0,
      engineDamageType: "magic",
      energyKind: "negative-energy",
      ignoreDr: true,
      sr: srEval.record,
      save: saveEval.record,
      summaryPt: msg,
    });
    events.push({
      visibility: "host-private",
      hiddenFromPlayers: false,
      type: "damage",
      actorId: actor.id,
      targetId: target.id,
      dice: rolledDice.map((d) => ({ ...d })),
      bonus: postSaveAmount - diceTotal,
      total: postSaveAmount,
      dealt: postSaveAmount,
      rollSourceId,
      message: msg,
      r2Meta: {
        spellId: canonical,
        energyKind: "negative-energy",
        engineDamageType: "magic",
        ignoreDr: true,
        baseAmount,
        postSaveAmount,
        savedHalf: saveEval.record.passed,
        criticalHitAllowed: false,
      },
    });
  }

  return {
    ok: true,
    visibility: "host-private",
    status: "resolved",
    spellId: canonical,
    origin,
    aooContract,
    executionReceipt: lockCheck.receipt,
    rangeFeet: targetsCheck.rangeFeet,
    maxTargets: targetsCheck.maxTargets,
    maxSpreadFeet: 30,
    shouldSpendSlot: true,
    shouldSpendAction: true,
    sharedRoll: {
      rollSourceId,
      diceCount: meta.diceCount,
      dieSides: meta.dieSides,
      rolledDice,
      diceTotal,
      clBonus,
      clBonusCap: meta.maxClBonus,
      baseAmount,
    },
    outcomes,
    events,
  };
}
