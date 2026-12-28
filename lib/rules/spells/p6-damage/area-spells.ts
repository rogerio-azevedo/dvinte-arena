import { isImmuneToStun } from "../../conditions";
import { hasAntimagicSuppressionAt } from "../../flight";
import {
  combatantElevationFeet,
  elevationAt,
  hasCombatLineOfEffect,
  hasCombatantLineOfSight,
  terrainDistanceFeet,
} from "../../terrain";
import type { Combatant, Position } from "../../types";
import { blinkAreaDamageMultiplier, isValidSpellDestination } from "../p2-rules";
import { computeSpellRangeFeet } from "../runtime-contract";
import { getP6DamageSpec } from "./specs";
import {
  applyP6PostSaveDamage,
  assertDirectCombatantPerceived,
  buildP6FrozenRollPlan,
  collectBurstOrSpreadTargetsIncludingAlliesAndSelf,
  collectConeTargetsIncludingAllies,
  evaluateP6AuthoritativeSave,
  evaluateP6SrCheck,
  evaluateP6TouchAttack,
  findD20Roll,
  findDiceRollByKey,
  findDurationRollByKey,
  findSaveRoll,
  isCombatantDeadOrDestroyed,
  isOozeOrUltravioletUnit,
  isP6Failure,
  isUndeadUnit,
  isWaterElementalUnit,
  p6Failure,
  previewBurnedObscuringMistCells,
  previewDispelledDarknessInBurst,
  previewP6EnergyMitigation,
  validateAuthoritativeDiceRoll,
  validateP6AuthoritativePerception,
  validateP6CastOrigin,
  validateP6ExecutionContext,
  verifyP6FrozenPlanAndRollSources,
} from "./shared";
import type {
  P6BurstAreaRequest,
  P6ConeShoutRequest,
  P6HostPrivatePlannedEvent,
  P6HostPrivateResolutionResult,
  P6HostPrivateRollRequirement,
  P6MeteorSphereTargetBreakdown,
  P6MeteorSwarmRequest,
  P6PlannedConditionEffect,
  P6TargetOutcome,
} from "./types";

/** SRD 3.5 Shout: 5d6 sônico padrão, ou 1d6/NC (máx. 15d6) contra criatura cristalina. */
export function computeShoutDiceCount(casterLevel: number, crystalline: boolean): number {
  if (!crystalline) return 5;
  return Math.min(15, Math.max(1, Math.floor(casterLevel)));
}

/** SRD 3.5 Greater Shout: 10d6 sônico padrão, ou 1d6/NC (máx. 20d6) contra criatura cristalina. */
export function computeShoutGreaterDiceCount(casterLevel: number, crystalline: boolean): number {
  if (!crystalline) return 10;
  return Math.min(20, Math.max(1, Math.floor(casterLevel)));
}

/** SRD 3.5 Sunburst: 6d6 padrão (×2 se luz solar prejudicial) ou 1d6/NC (máx. 25d6) contra mortos-vivos/limos/fungos. */
export function computeSunburstUndeadDiceCount(casterLevel: number): number {
  return Math.min(25, Math.max(1, Math.floor(casterLevel)));
}

/** SRD 3.5 Delayed Blast Fireball: 1d6 de fogo/NC (máx. 20d6). */
export function computeDelayedBlastFireballDiceCount(casterLevel: number): number {
  return Math.min(20, Math.max(1, Math.floor(casterLevel)));
}

/** SRD 3.5 Freezing Sphere: 1d6/NC (máx. 15d6) padrão ou 1d8/NC (máx. 15d8) contra elementais da água. */
export function computeFreezingSphereDiceCount(casterLevel: number): number {
  return Math.min(15, Math.max(1, Math.floor(casterLevel)));
}

// ============================================================================
// 1. SHOUT & SHOUT, GREATER (CONES SÔNICOS 30 / 60 PÉS)
// ============================================================================

/**
 * Resolver puro (PRIVADO DO HOST) para **Shout (`shout`)** e **Shout, Greater (`shout-greater`)**.
 *
 * - Cone de 30 pés (`shout`) ou 60 pés (`shout-greater`): inclui aliados no cone (exclui quadrado do conjurador).
 * - Não pode ser conjurado em Silêncio (componente Verbal) e **não penetra zonas de Silêncio** (bloqueia alvos dentro OU atrás de Silêncio).
 * - **Works on objects (`affectsObjects: true`)**: mortos-vivos e constructos rolam Fortitude normalmente!
 * - `shout`: 5d6 sônico (1d6/NC máx. 15d6 cristalina) + Surdo 2d6 rodadas; sucesso em Fortitude reduz dano à metade e **anula** surdez.
 * - `shout-greater`: 10d6 sônico (1d6/NC máx. 20d6 cristalina) + Atordoado 1 rodada (`isImmuneToStun`) + Surdo 4d6 rodadas;
 *   sucesso em Fortitude anula atordoamento e **reduz à metade tanto o dano quanto a duração da surdez**.
 */
export function resolveShoutConePlan(request: P6ConeShoutRequest): P6HostPrivateResolutionResult {
  const execCheck = validateP6ExecutionContext(request.execution);
  if (!execCheck.ok) return execCheck;

  const permCheck = validateP6AuthoritativePerception(request.perception, request.actor);
  if (!permCheck.ok) return permCheck;

  const { execution } = execCheck;
  const { perception } = permCheck;
  const spec = getP6DamageSpec(request.spellId);
  const isGreater = request.spellId === "shout-greater";
  const coneLengthFeet = isGreater ? 60 : 30;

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

  let towardPos = request.towardPosition;
  let towardElev = request.towardElevationFeet;

  if (request.focusTargetId) {
    const focusPermErr = assertDirectCombatantPerceived(perception, request.focusTargetId, request.actor.id);
    if (focusPermErr) return focusPermErr;
    const focus = request.state.combatants.find((c) => c.id === request.focusTargetId);
    if (!focus) return p6Failure("TARGET_NOT_FOUND", "Alvo selecionado indisponível.");
    towardPos = towardPos ?? focus.position;
    towardElev = towardElev ?? combatantElevationFeet(request.state.map, focus);
  }

  if (!towardPos || !isValidSpellDestination(request.state.map, towardPos)) {
    return p6Failure(
      "INVALID_AREA_GEOMETRY",
      `Informe uma direção válida dentro do mapa para o cone de ${spec.namePt}.`,
    );
  }
  if (towardPos.x === request.actor.position.x && towardPos.y === request.actor.position.y) {
    return p6Failure(
      "INVALID_AREA_GEOMETRY",
      `A direção do cone de ${spec.namePt} não pode coincidir com o quadrado do conjurador.`,
    );
  }

  const resolvedTowardElev = towardElev ?? elevationAt(request.state.map, towardPos);
  const cl = origin.effectiveCasterLevel;
  const victims = collectConeTargetsIncludingAllies({
    state: request.state,
    actor: request.actor,
    towardPosition: towardPos,
    towardElevationFeet: resolvedTowardElev,
    lengthFeet: coneLengthFeet,
    perception,
  });

  const targetSnapshotIds = victims.map((v) => v.combatant.id);
  const gmHiddenTargetCount = victims.filter((v) => !v.perceivedByCaster).length;
  const contextTag = `cone:${request.spellId}:${towardPos.x},${towardPos.y},${resolvedTowardElev}`;
  const usedRollSourcesByKey: Record<string, string> = {};
  const requiredRolls: P6HostPrivateRollRequirement[] = [];
  const events: P6HostPrivatePlannedEvent[] = [];

  const srMap = new Map<string, ReturnType<typeof evaluateP6SrCheck>>();
  const saveMap = new Map<string, ReturnType<typeof evaluateP6AuthoritativeSave>>();
  let needsStandardDmg = false;
  let needsCrystallineDmg = false;

  for (const v of victims) {
    const unit = v.combatant;
    if (v.blockedBySilence || hasAntimagicSuppressionAt(request.state, unit)) continue;

    const traits = request.targetTraitsById?.[unit.id];
    const srKey = `sr:${request.spellId}:${unit.id}`;
    const srEval = evaluateP6SrCheck({
      state: request.state,
      actor: request.actor,
      target: unit,
      spec,
      effectiveCl: cl,
      perceivedByCaster: v.perceivedByCaster,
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
        spellId: request.spellId,
        casterId: request.actor.id,
        targetId: unit.id,
        targetName: unit.name,
        perceivedByCaster: v.perceivedByCaster,
        casterLevel: cl,
        penetrationBonus: srEval.penetration,
        effectiveSr: srEval.effectiveSr,
        naturalAutoApplies: false,
        reasonPt: `Teste de RM contra ${unit.name} para ${spec.namePt}.`,
      });
      continue;
    }
    if (srEval.status === "resolved" && srEval.record.resisted) continue;

    if (traits?.crystalline) needsCrystallineDmg = true;
    else needsStandardDmg = true;

    const saveKey = `save:${request.spellId}:${unit.id}`;
    const saveEval = evaluateP6AuthoritativeSave({
      state: request.state,
      actor: request.actor,
      target: unit,
      spec,
      saveType: "fort",
      dc: origin.saveDc,
      evasionEligible: false,
      affectsObjects: true,
      perceivedByCaster: v.perceivedByCaster,
      injectedRoll: findSaveRoll(request.rolls?.saves, saveKey, unit.id, "fort"),
    });
    if (isP6Failure(saveEval)) return saveEval;
    saveMap.set(unit.id, saveEval);
    if (saveEval.status === "needs-roll") {
      requiredRolls.push({
        visibility: "host-private",
        rollKey: saveKey,
        kind: "save",
        spellId: request.spellId,
        casterId: request.actor.id,
        targetId: unit.id,
        targetName: unit.name,
        perceivedByCaster: v.perceivedByCaster,
        saveType: "fort",
        dc: origin.saveDc,
        evasionEligible: false,
        affectsObjects: true,
        reasonPt: `TR de Fortitude de ${unit.name} contra ${spec.namePt}.`,
      });
    } else if (saveEval.status === "resolved") {
      const sonicImmune = Boolean(unit.damageImmunities?.includes("sonic"));
      const needsDeafRoll =
        !sonicImmune &&
        saveEval.record.status !== "immune" &&
        (isGreater || saveEval.record.status === "failed");
      if (needsDeafRoll) {
        const deafKey = `duration:${request.spellId}:deafened:${unit.id}`;
        const deafDice = isGreater ? 4 : 2;
        if (!findDurationRollByKey(request.rolls, deafKey)) {
          requiredRolls.push({
            visibility: "host-private",
            rollKey: deafKey,
            kind: "duration",
            spellId: request.spellId,
            targetId: unit.id,
            targetName: unit.name,
            perceivedByCaster: v.perceivedByCaster,
            condition: "deafened",
            diceCount: deafDice,
            dieSides: 6,
            formula: `${deafDice}d6`,
            reasonPt: `Duração da surdez (${deafDice}d6 rodadas) em ${unit.name} por ${spec.namePt}.`,
          });
        }
      }
    }
  }

  const stdDice = isGreater ? computeShoutGreaterDiceCount(cl, false) : computeShoutDiceCount(cl, false);
  const cryDice = isGreater ? computeShoutGreaterDiceCount(cl, true) : computeShoutDiceCount(cl, true);
  const stdDmgKey = `damage:${request.spellId}:standard`;
  const cryDmgKey = `damage:${request.spellId}:crystalline`;
  const stdRoll = needsStandardDmg ? findDiceRollByKey(request.rolls, stdDmgKey, !needsCrystallineDmg) : undefined;
  const cryRoll = needsCrystallineDmg ? findDiceRollByKey(request.rolls, cryDmgKey, !needsStandardDmg) : undefined;

  if (needsStandardDmg && !stdRoll) {
    requiredRolls.push({
      visibility: "host-private",
      rollKey: stdDmgKey,
      kind: "damage",
      spellId: request.spellId,
      diceCount: stdDice,
      dieSides: 6,
      flatBonus: 0,
      formula: `${stdDice}d6`,
      damageType: "sonic",
      reasonPt: `Dano sônico padrão (${stdDice}d6) de ${spec.namePt}.`,
    });
  }
  if (needsCrystallineDmg && !cryRoll) {
    requiredRolls.push({
      visibility: "host-private",
      rollKey: cryDmgKey,
      kind: "damage",
      spellId: request.spellId,
      diceCount: cryDice,
      dieSides: 6,
      flatBonus: 0,
      formula: `${cryDice}d6`,
      damageType: "sonic",
      reasonPt: `Dano sônico contra criatura cristalina (${cryDice}d6) de ${spec.namePt}.`,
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
      spellId: request.spellId,
      origin,
      aooContract,
      shouldSpendSlot: false,
      shouldSpendAction: false,
      frozenPlan,
      requiredRolls,
      events: [],
      gmHiddenTargetCount,
    };
  }

  let stdRes: { dice: { sides: number; value: number }[]; total: number } | undefined;
  let cryRes: { dice: { sides: number; value: number }[]; total: number } | undefined;
  if (needsStandardDmg) {
    const c = validateAuthoritativeDiceRoll(stdRoll!, stdDice, 6, `dano padrão de ${spec.namePt}`);
    if (!c.ok) return c;
    stdRes = c;
    usedRollSourcesByKey[stdDmgKey] = stdRoll!.rollSourceId;
  }
  if (needsCrystallineDmg) {
    const c = validateAuthoritativeDiceRoll(cryRoll!, cryDice, 6, `dano cristalino de ${spec.namePt}`);
    if (!c.ok) return c;
    cryRes = c;
    usedRollSourcesByKey[cryDmgKey] = cryRoll!.rollSourceId;
  }

  const outcomes: P6TargetOutcome[] = [];
  let gmHiddenOutcomeCount = 0;

  for (const v of victims) {
    const unit = v.combatant;
    if (!v.perceivedByCaster) gmHiddenOutcomeCount += 1;

    if (v.blockedBySilence) {
      events.push({
        visibility: "host-private",
        hiddenFromPlayers: !v.perceivedByCaster,
        containsSecretDcOrSr: false,
        type: "info",
        actorId: request.actor.id,
        targetId: unit.id,
        tag: "silence-blocked-sonic",
        messagePt: `Silêncio mágico impede ${spec.namePt} de alcançar ${unit.name}.`,
      });
      outcomes.push({
        targetId: unit.id,
        targetName: unit.name,
        isAlly: v.isAlly,
        isSelf: false,
        perceivedByCaster: v.perceivedByCaster,
        status: "blocked-silence",
        rawDamage: 0,
        finalDamage: 0,
        conditionsApplied: [],
        notes: ["bloqueado por Silêncio mágico (alvo ou trajeto)"],
      });
      continue;
    }

    if (hasAntimagicSuppressionAt(request.state, unit)) {
      events.push({
        visibility: "host-private",
        hiddenFromPlayers: !v.perceivedByCaster,
        containsSecretDcOrSr: false,
        type: "info",
        actorId: request.actor.id,
        targetId: unit.id,
        tag: "antimagic-suppressed",
        messagePt: `Campo Antimagia protege ${unit.name} contra ${spec.namePt}.`,
      });
      outcomes.push({
        targetId: unit.id,
        targetName: unit.name,
        isAlly: v.isAlly,
        isSelf: false,
        perceivedByCaster: v.perceivedByCaster,
        status: "suppressed-antimagic",
        rawDamage: 0,
        finalDamage: 0,
        conditionsApplied: [],
        notes: ["suprimido por Campo Antimagia"],
      });
      continue;
    }

    const srEval = srMap.get(unit.id);
    if (srEval && !("ok" in srEval) && srEval.status === "resolved") {
      events.push(srEval.event);
      if (srEval.record.rollSourceId) usedRollSourcesByKey[`sr:${request.spellId}:${unit.id}`] = srEval.record.rollSourceId;
      if (srEval.record.resisted) {
        outcomes.push({
          targetId: unit.id,
          targetName: unit.name,
          isAlly: v.isAlly,
          isSelf: false,
          perceivedByCaster: v.perceivedByCaster,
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
        usedRollSourcesByKey[`save:${request.spellId}:${unit.id}`] = saveEval.record.rollSourceId;
      }
    }

    const traits = request.targetTraitsById?.[unit.id];
    const pool = traits?.crystalline ? cryRes! : stdRes!;
    let postSave = applyP6PostSaveDamage(pool.total, saveRecord, unit, "partial", false).damage;
    const blinkMult = blinkAreaDamageMultiplier(request.state, unit, "sonic");
    if (blinkMult < 1) postSave = Math.floor(postSave * blinkMult);

    const mitigation = previewP6EnergyMitigation(unit, postSave, "sonic");
    const conditionsApplied: P6PlannedConditionEffect[] = [];
    const notes: string[] = [
      ...(traits?.crystalline ? ["criatura cristalina (1d6/NC sônico)"] : []),
      ...mitigation.notes,
      ...(blinkMult < 1 ? ["Piscar reduz dano de área pela metade"] : []),
    ];

    // Condições (apenas se não imune a sônico e não imune ao TR)
    if (!mitigation.immune && saveRecord && saveRecord.status !== "immune") {
      const saved = saveRecord.status === "passed";
      if (isGreater && !saved) {
        const stunImm = isImmuneToStun(unit);
        conditionsApplied.push({
          condition: "stunned",
          durationKind: "rounds",
          durationRounds: 1,
          dispellable: false,
          sourceLabelPt: spec.namePt,
          applied: !stunImm.immune,
          ...(stunImm.immune ? { immuneReasonPt: stunImm.reasonPt ?? "imune a atordoamento" } : {}),
        });
        events.push({
          visibility: "host-private",
          hiddenFromPlayers: !v.perceivedByCaster,
          containsSecretDcOrSr: false,
          type: "condition",
          actorId: request.actor.id,
          targetId: unit.id,
          tag: stunImm.immune ? "stun-immune" : "stunned",
          messagePt: stunImm.immune
            ? `${unit.name} é imune ao atordoamento de ${spec.namePt} (${stunImm.reasonPt}).`
            : `${unit.name} fica atordoado por 1 rodada por ${spec.namePt}.`,
        });
      }

      if (isGreater || !saved) {
        const deafKey = `duration:${request.spellId}:deafened:${unit.id}`;
        const deafDice = isGreater ? 4 : 2;
        const deafRoll = findDurationRollByKey(request.rolls, deafKey)!;
        const deafCheck = validateAuthoritativeDiceRoll(
          deafRoll,
          deafDice,
          6,
          `duração de surdez de ${spec.namePt}`,
        );
        if (!deafCheck.ok) return deafCheck;
        usedRollSourcesByKey[deafKey] = deafRoll.rollSourceId;
        const deafRounds = isGreater && saved ? Math.floor(deafCheck.total / 2) : deafCheck.total;
        conditionsApplied.push({
          condition: "deafened",
          durationKind: "rounds",
          durationRounds: deafRounds,
          dispellable: false,
          sourceLabelPt: spec.namePt,
          applied: deafRounds > 0,
        });
        events.push({
          visibility: "host-private",
          hiddenFromPlayers: !v.perceivedByCaster,
          containsSecretDcOrSr: false,
          type: "condition",
          actorId: request.actor.id,
          targetId: unit.id,
          tag: "deafened",
          dice: deafCheck.dice,
          total: deafRounds,
          messagePt: `${unit.name} fica surdo por ${deafRounds} rodada${deafRounds === 1 ? "" : "s"} por ${spec.namePt}${isGreater && saved ? " (duração reduzida à metade por Fortitude)" : ""}.`,
        });
      } else {
        notes.push("Fortitude anulou surdez");
      }
    }

    events.push({
      visibility: "host-private",
      hiddenFromPlayers: !v.perceivedByCaster,
      containsSecretDcOrSr: false,
      type: "damage",
      actorId: request.actor.id,
      targetId: unit.id,
      tag: "sonic-damage",
      dice: pool.dice,
      bonus: 0,
      total: postSave,
      dealt: mitigation.finalAmount,
      messagePt: mitigation.immune
        ? `${unit.name} é imune a dano sônico de ${spec.namePt} (0 de dano).`
        : `${unit.name} sofre ${mitigation.finalAmount} de dano sônico por ${spec.namePt}.`,
    });

    outcomes.push({
      targetId: unit.id,
      targetName: unit.name,
      isAlly: v.isAlly,
      isSelf: false,
      perceivedByCaster: v.perceivedByCaster,
      status: mitigation.immune ? "immune" : "damaged",
      sr: srEval && !("ok" in srEval) && srEval.status !== "needs-roll" ? srEval.record : undefined,
      save: saveRecord,
      damageType: "sonic",
      rawDamage: pool.total,
      finalDamage: mitigation.finalAmount,
      energyMitigation: mitigation,
      conditionsApplied,
      notes,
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
    spellId: request.spellId,
    origin,
    aooContract,
    shouldSpendSlot: true,
    shouldSpendAction: true,
    executionReceipt: verified.receipt,
    targetOutcomes: outcomes,
    events,
    gmHiddenOutcomeCount,
  };
}

export function resolveShoutPlan(
  request: Omit<P6ConeShoutRequest, "spellId">,
): P6HostPrivateResolutionResult {
  return resolveShoutConePlan({ ...request, spellId: "shout" });
}

export function resolveShoutGreaterPlan(
  request: Omit<P6ConeShoutRequest, "spellId">,
): P6HostPrivateResolutionResult {
  return resolveShoutConePlan({ ...request, spellId: "shout-greater" });
}

// ============================================================================
// 2. SUNBURST, DELAYED BLAST FIREBALL (IMMEDIATE) & FREEZING SPHERE (IMMEDIATE)
// ============================================================================

function resolveBurstOrigin(request: P6BurstAreaRequest, rangeFeet: number):
  | { ok: true; centerPos: Position; centerElev: number }
  | ReturnType<typeof p6Failure> {
  let centerPos = request.originPosition;
  let centerElev = request.originElevationFeet;

  if (request.focusTargetId) {
    const focusPermErr = assertDirectCombatantPerceived(
      request.perception,
      request.focusTargetId,
      request.actor.id,
    );
    if (focusPermErr) return focusPermErr;
    const focus = request.state.combatants.find((c) => c.id === request.focusTargetId);
    if (!focus) return p6Failure("TARGET_NOT_FOUND", "Alvo selecionado indisponível.");
    centerPos = centerPos ?? focus.position;
    centerElev = centerElev ?? combatantElevationFeet(request.state.map, focus);
  }

  if (!centerPos || !isValidSpellDestination(request.state.map, centerPos)) {
    return p6Failure("INVALID_AREA_GEOMETRY", "Informe uma posição válida dentro do mapa para a explosão.");
  }

  const resolvedElev = centerElev ?? elevationAt(request.state.map, centerPos);
  const actorElev = combatantElevationFeet(request.state.map, request.actor);
  const dist = terrainDistanceFeet(
    request.state.map,
    request.actor.position,
    request.actor.size,
    centerPos,
    "medium",
    actorElev,
    resolvedElev,
  );
  if (dist > rangeFeet) {
    return p6Failure(
      "OUT_OF_RANGE",
      `Ponto (${centerPos.x},${centerPos.y}) está a ${dist} pés, fora do alcance Longo (${rangeFeet} pés).`,
    );
  }
  if (
    !hasCombatLineOfEffect(
      request.state,
      request.actor.position,
      centerPos,
      request.actor.size,
      "medium",
      actorElev,
      resolvedElev,
    )
  ) {
    return p6Failure("NO_LINE_OF_EFFECT", `Sem linha de efeito até (${centerPos.x},${centerPos.y}).`);
  }

  return { ok: true, centerPos, centerElev: resolvedElev };
}

/**
 * Resolver puro (PRIVADO DO HOST) para **Explosão Solar (`sunburst`)**,
 * **Bola de Fogo Controlável (`delayed-blast-fireball`, detonação imediata `delayRounds = 0`)**
 * e **Freezing Sphere (`freezing-sphere`, modo explosão imediata `immediate-burst`)**.
 */
export function resolveBurstAreaPlan(request: P6BurstAreaRequest): P6HostPrivateResolutionResult {
  // Gates fail-closed explícitos para modos adiados ANTES de gastar slot ou pedir rolagens.
  if (request.spellId === "delayed-blast-fireball") {
    const delay = request.delayRounds ?? 0;
    if (!Number.isInteger(delay) || delay < 0 || delay > 5) {
      return p6Failure(
        "INVALID_AREA_GEOMETRY",
        `delayRounds inválido em Bola de Fogo Controlável: ${String(delay)} (SRD permite 0..5 rodadas).`,
      );
    }
    if (delay > 0) {
      return p6Failure(
        "DELAYED_BEAD_RUNTIME_PENDING",
        `Bola de Fogo Controlável com atraso de ${delay} rodada${delay === 1 ? "" : "s"} exige primitiva de conta luminosa temporizada e arremesso (10 pés / 25% detonação) ainda não modelada no runtime; somente detonação imediata (delayRounds = 0) é executável agora.`,
        {
          missingPrimitives: [
            "timed-explosive-bead-entity (atraso 1..5 rodadas no relógio canônico)",
            "pickup-and-throw-bead-action (alcance 10 pés + 25% de detonação ao manusear a 1 rodada do fim)",
          ],
        },
      );
    }
  }
  if (
    request.spellId === "freezing-sphere" &&
    request.freezingSphereMode &&
    request.freezingSphereMode !== "immediate-burst"
  ) {
    return p6Failure(
      "FREEZING_SPHERE_MODE_UNSUPPORTED",
      `Modo "${request.freezingSphereMode}" de Freezing Sphere exige primitivas de superfície aquática congelada (CD 25) ou carga retida cronometrada ainda ausentes no runtime; somente "immediate-burst" é executável agora.`,
      {
        missingPrimitives: [
          "water-body-freezing-terrain (100 pés²/NC, aprisionamento CD 25 FOR/Arte da Fuga)",
          "held-globe-charge-timer (1 rodada/NC com autodetonação sem TR no término)",
        ],
      },
    );
  }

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

  const cl = origin.effectiveCasterLevel;
  const rangeFeet = computeSpellRangeFeet(spec.rangeSpec, 400, cl);
  const centerCheck = resolveBurstOrigin(request, rangeFeet);
  if (!centerCheck.ok) return centerCheck;
  const { centerPos, centerElev } = centerCheck;

  const radiusFeet = spec.areaGeometry?.radiusFeet ?? 20;
  const victims = collectBurstOrSpreadTargetsIncludingAlliesAndSelf({
    state: request.state,
    actor: request.actor,
    centerPosition: centerPos,
    centerElevationFeet: centerElev,
    radiusFeet,
    perception,
  });

  const targetSnapshotIds = victims.map((v) => v.combatant.id);
  const gmHiddenTargetCount = victims.filter((v) => !v.perceivedByCaster).length;
  const contextTag = `burst:${request.spellId}:${centerPos.x},${centerPos.y},${centerElev}`;
  const usedRollSourcesByKey: Record<string, string> = {};
  const requiredRolls: P6HostPrivateRollRequirement[] = [];
  const events: P6HostPrivatePlannedEvent[] = [];

  const srMap = new Map<string, ReturnType<typeof evaluateP6SrCheck>>();
  const saveMap = new Map<string, ReturnType<typeof evaluateP6AuthoritativeSave>>();
  let needsPoolA = false; // padrão (6d6 sunburst, 1d6/NC DBF, 1d6/NC freezing sphere)
  let needsPoolB = false; // agravado (1d6/NC undead/ooze sunburst, 1d8/NC water elemental freezing sphere)

  for (const v of victims) {
    const unit = v.combatant;
    if (hasAntimagicSuppressionAt(request.state, unit)) continue;

    const traits = request.targetTraitsById?.[unit.id];
    const srKey = `sr:${request.spellId}:${unit.id}`;
    const srEval = evaluateP6SrCheck({
      state: request.state,
      actor: request.actor,
      target: unit,
      spec,
      effectiveCl: cl,
      perceivedByCaster: v.perceivedByCaster,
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
        spellId: request.spellId,
        casterId: request.actor.id,
        targetId: unit.id,
        targetName: unit.name,
        perceivedByCaster: v.perceivedByCaster,
        casterLevel: cl,
        penetrationBonus: srEval.penetration,
        effectiveSr: srEval.effectiveSr,
        naturalAutoApplies: false,
        reasonPt: `Teste de RM contra ${unit.name} para ${spec.namePt}.`,
      });
      continue;
    }
    if (srEval.status === "resolved" && srEval.record.resisted) continue;

    if (request.spellId === "sunburst") {
      if (isUndeadUnit(unit) || isOozeOrUltravioletUnit(unit, traits)) needsPoolB = true;
      else needsPoolA = true;
    } else if (request.spellId === "freezing-sphere") {
      if (isWaterElementalUnit(unit, traits)) needsPoolB = true;
      else needsPoolA = true;
    } else {
      needsPoolA = true;
    }

    const saveKey = `save:${request.spellId}:${unit.id}`;
    const saveEval = evaluateP6AuthoritativeSave({
      state: request.state,
      actor: request.actor,
      target: unit,
      spec,
      saveType: "ref",
      dc: origin.saveDc,
      evasionEligible: true,
      affectsObjects: false,
      perceivedByCaster: v.perceivedByCaster,
      injectedRoll: findSaveRoll(request.rolls?.saves, saveKey, unit.id, "ref"),
    });
    if (isP6Failure(saveEval)) return saveEval;
    saveMap.set(unit.id, saveEval);
    if (saveEval.status === "needs-roll") {
      requiredRolls.push({
        visibility: "host-private",
        rollKey: saveKey,
        kind: "save",
        spellId: request.spellId,
        casterId: request.actor.id,
        targetId: unit.id,
        targetName: unit.name,
        perceivedByCaster: v.perceivedByCaster,
        saveType: "ref",
        dc: origin.saveDc,
        evasionEligible: true,
        affectsObjects: false,
        reasonPt: `TR de Reflexos de ${unit.name} contra ${spec.namePt}.`,
      });
    }
  }

  const poolAConfig =
    request.spellId === "sunburst"
      ? { key: "damage:sunburst:standard", count: 6, sides: 6 as const, type: "magic" as const }
      : request.spellId === "delayed-blast-fireball"
        ? {
            key: "damage:delayed-blast-fireball:fire",
            count: computeDelayedBlastFireballDiceCount(cl),
            sides: 6 as const,
            type: "fire" as const,
          }
        : {
            key: "damage:freezing-sphere:standard",
            count: computeFreezingSphereDiceCount(cl),
            sides: 6 as const,
            type: "cold" as const,
          };

  const poolBConfig =
    request.spellId === "sunburst"
      ? {
          key: "damage:sunburst:undead-or-ooze",
          count: computeSunburstUndeadDiceCount(cl),
          sides: 6 as const,
          type: "magic" as const,
        }
      : {
          key: "damage:freezing-sphere:water-elemental",
          count: computeFreezingSphereDiceCount(cl),
          sides: 8 as const,
          type: "cold" as const,
        };

  const poolARoll = needsPoolA ? findDiceRollByKey(request.rolls, poolAConfig.key, !needsPoolB) : undefined;
  const poolBRoll = needsPoolB ? findDiceRollByKey(request.rolls, poolBConfig.key, !needsPoolA) : undefined;

  if (needsPoolA && !poolARoll) {
    requiredRolls.push({
      visibility: "host-private",
      rollKey: poolAConfig.key,
      kind: "damage",
      spellId: request.spellId,
      diceCount: poolAConfig.count,
      dieSides: poolAConfig.sides,
      flatBonus: 0,
      formula: `${poolAConfig.count}d${poolAConfig.sides}`,
      damageType: poolAConfig.type,
      reasonPt: `Dano principal (${poolAConfig.count}d${poolAConfig.sides}) de ${spec.namePt}.`,
    });
  }
  if (needsPoolB && !poolBRoll) {
    requiredRolls.push({
      visibility: "host-private",
      rollKey: poolBConfig.key,
      kind: "damage",
      spellId: request.spellId,
      diceCount: poolBConfig.count,
      dieSides: poolBConfig.sides,
      flatBonus: 0,
      formula: `${poolBConfig.count}d${poolBConfig.sides}`,
      damageType: poolBConfig.type,
      reasonPt: `Dano agravado (${poolBConfig.count}d${poolBConfig.sides}) de ${spec.namePt}.`,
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
      spellId: request.spellId,
      origin,
      aooContract,
      shouldSpendSlot: false,
      shouldSpendAction: false,
      frozenPlan,
      requiredRolls,
      events: [],
      gmHiddenTargetCount,
    };
  }

  let poolARes: { dice: { sides: number; value: number }[]; total: number } | undefined;
  let poolBRes: { dice: { sides: number; value: number }[]; total: number } | undefined;
  if (needsPoolA) {
    const c = validateAuthoritativeDiceRoll(
      poolARoll!,
      poolAConfig.count,
      poolAConfig.sides,
      `dano de ${spec.namePt}`,
    );
    if (!c.ok) return c;
    poolARes = c;
    usedRollSourcesByKey[poolAConfig.key] = poolARoll!.rollSourceId;
  }
  if (needsPoolB) {
    const c = validateAuthoritativeDiceRoll(
      poolBRoll!,
      poolBConfig.count,
      poolBConfig.sides,
      `dano agravado de ${spec.namePt}`,
    );
    if (!c.ok) return c;
    poolBRes = c;
    usedRollSourcesByKey[poolBConfig.key] = poolBRoll!.rollSourceId;
  }

  const burnedObscuringMistCells =
    request.spellId === "delayed-blast-fireball"
      ? previewBurnedObscuringMistCells(request.state, centerPos, radiusFeet)
      : undefined;
  const dispelledDarknessEffects =
    request.spellId === "sunburst"
      ? previewDispelledDarknessInBurst(request.state, centerPos, radiusFeet, 9)
      : undefined;

  if (dispelledDarknessEffects?.length) {
    for (const dark of dispelledDarknessEffects) {
      events.push({
        visibility: "host-private",
        hiddenFromPlayers: false,
        containsSecretDcOrSr: false,
        type: "dispel-darkness",
        actorId: request.actor.id,
        ...(dark.carrierCombatantId ? { targetId: dark.carrierCombatantId } : {}),
        tag: "sunburst-dispel-darkness",
        messagePt: `Explosão Solar dissipa ${dark.labelPt} (${dark.spellLevel}º círculo < 9º) na área.`,
      });
    }
  }

  const outcomes: P6TargetOutcome[] = [];
  let gmHiddenOutcomeCount = 0;

  for (const v of victims) {
    const unit = v.combatant;
    if (!v.perceivedByCaster) gmHiddenOutcomeCount += 1;

    if (hasAntimagicSuppressionAt(request.state, unit)) {
      events.push({
        visibility: "host-private",
        hiddenFromPlayers: !v.perceivedByCaster,
        containsSecretDcOrSr: false,
        type: "info",
        actorId: request.actor.id,
        targetId: unit.id,
        tag: "antimagic-suppressed",
        messagePt: `Campo Antimagia protege ${unit.name} contra ${spec.namePt}.`,
      });
      outcomes.push({
        targetId: unit.id,
        targetName: unit.name,
        isAlly: v.isAlly,
        isSelf: v.isSelf,
        perceivedByCaster: v.perceivedByCaster,
        status: "suppressed-antimagic",
        rawDamage: 0,
        finalDamage: 0,
        conditionsApplied: [],
        notes: ["suprimido por Campo Antimagia"],
      });
      continue;
    }

    const srEval = srMap.get(unit.id);
    if (srEval && !("ok" in srEval) && srEval.status === "resolved") {
      events.push(srEval.event);
      if (srEval.record.rollSourceId) usedRollSourcesByKey[`sr:${request.spellId}:${unit.id}`] = srEval.record.rollSourceId;
      if (srEval.record.resisted) {
        outcomes.push({
          targetId: unit.id,
          targetName: unit.name,
          isAlly: v.isAlly,
          isSelf: v.isSelf,
          perceivedByCaster: v.perceivedByCaster,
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
        usedRollSourcesByKey[`save:${request.spellId}:${unit.id}`] = saveEval.record.rollSourceId;
      }
    }

    const traits = request.targetTraitsById?.[unit.id];
    const notes: string[] = [];
    const conditionsApplied: P6PlannedConditionEffect[] = [];

    // Caso especial SRD 3.5 Sunburst: morto-vivo especificamente ferido por luz intensa é DESTRUÍDO se falhar em Reflexos!
    if (
      request.spellId === "sunburst" &&
      isUndeadUnit(unit) &&
      traits?.destroyedByBrightLight &&
      saveRecord?.status === "failed"
    ) {
      events.push({
        visibility: "host-private",
        hiddenFromPlayers: !v.perceivedByCaster,
        containsSecretDcOrSr: false,
        type: "destroy",
        actorId: request.actor.id,
        targetId: unit.id,
        tag: "sunburst-destroyed-undead",
        messagePt: `${unit.name} (morto-vivo vulnerável à luz intensa) falha em Reflexos e é destruído por Explosão Solar!`,
      });
      outcomes.push({
        targetId: unit.id,
        targetName: unit.name,
        isAlly: v.isAlly,
        isSelf: v.isSelf,
        perceivedByCaster: v.perceivedByCaster,
        status: "destroyed",
        sr: srEval && !("ok" in srEval) && srEval.status !== "needs-roll" ? srEval.record : undefined,
        save: saveRecord,
        damageType: "magic",
        rawDamage: poolBRes!.total,
        finalDamage: poolBRes!.total,
        destroyedByBrightLight: true,
        conditionsApplied: [],
        notes: ["morto-vivo vulnerável à luz intensa destruído por falha em Reflexos"],
      });
      continue;
    }

    const usesPoolB =
      (request.spellId === "sunburst" && (isUndeadUnit(unit) || isOozeOrUltravioletUnit(unit, traits))) ||
      (request.spellId === "freezing-sphere" && isWaterElementalUnit(unit, traits));
    const pool = usesPoolB ? poolBRes! : poolARes!;
    let rawBeforeSave = pool.total;

    if (request.spellId === "sunburst" && !usesPoolB && traits?.sunlightHarmfulOrUnnatural) {
      rawBeforeSave *= 2;
      notes.push("dano dobrado (luz solar prejudicial/antinatural)");
    } else if (request.spellId === "sunburst" && usesPoolB) {
      notes.push("dano agravado 1d6/NC (morto-vivo, limo ou fungo)");
    } else if (request.spellId === "freezing-sphere" && usesPoolB) {
      notes.push("dano agravado 1d8/NC frio (elemental da água)");
    }

    const postSaveRes = applyP6PostSaveDamage(
      rawBeforeSave,
      saveRecord,
      unit,
      spec.save.effect,
      true,
    );
    const enrichedSave =
      saveRecord && postSaveRes.evasionApplied
        ? { ...saveRecord, evasionApplied: postSaveRes.evasionApplied }
        : saveRecord;
    let postSave = postSaveRes.damage;
    if (postSaveRes.evasionApplied) {
      notes.push(
        postSaveRes.evasionApplied === "evasion"
          ? "Evasão anulou o dano"
          : "Evasão Aprimorada reduziu dano",
      );
    }

    const blinkMult = blinkAreaDamageMultiplier(request.state, unit, spec.damageProfile.primaryType);
    if (blinkMult < 1) {
      postSave = Math.floor(postSave * blinkMult);
      notes.push("Piscar reduz dano de área pela metade");
    }

    const mitigation = previewP6EnergyMitigation(unit, postSave, spec.damageProfile.primaryType);
    notes.push(...mitigation.notes);

    // Sunburst: cegueira permanente (não dissipável — duração Instantânea!) em falha de Reflexos
    if (request.spellId === "sunburst" && saveRecord?.status === "failed") {
      conditionsApplied.push({
        condition: "blinded",
        durationKind: "permanent",
        durationRounds: null,
        dispellable: false,
        sourceLabelPt: "Explosão Solar",
        applied: true,
      });
      events.push({
        visibility: "host-private",
        hiddenFromPlayers: !v.perceivedByCaster,
        containsSecretDcOrSr: false,
        type: "condition",
        actorId: request.actor.id,
        targetId: unit.id,
        tag: "blinded-permanent",
        messagePt: `${unit.name} fica cego permanentemente por Explosão Solar (removível por Remover Cegueira/Surdez ou Cura Completa).`,
      });
    } else if (request.spellId === "sunburst" && saveRecord?.status === "passed") {
      notes.push("Reflexos anulou cegueira");
    }

    const status: P6TargetOutcome["status"] =
      mitigation.immune
        ? "immune"
        : postSave === 0 && postSaveRes.evasionApplied === "evasion"
          ? "evaded"
          : "damaged";

    events.push({
      visibility: "host-private",
      hiddenFromPlayers: !v.perceivedByCaster,
      containsSecretDcOrSr: false,
      type: "damage",
      actorId: request.actor.id,
      targetId: unit.id,
      tag: `${request.spellId}-damage`,
      dice: pool.dice,
      bonus: 0,
      total: postSave,
      dealt: mitigation.finalAmount,
      messagePt:
        status === "evaded"
          ? `${unit.name} esquiva totalmente de ${spec.namePt} (Evasão — 0 de dano).`
          : mitigation.immune
            ? `${unit.name} é imune ao dano de ${spec.namePt} (0 de dano).`
            : `${unit.name} sofre ${mitigation.finalAmount} de dano por ${spec.namePt}.`,
    });

    outcomes.push({
      targetId: unit.id,
      targetName: unit.name,
      isAlly: v.isAlly,
      isSelf: v.isSelf,
      perceivedByCaster: v.perceivedByCaster,
      status,
      sr: srEval && !("ok" in srEval) && srEval.status !== "needs-roll" ? srEval.record : undefined,
      save: enrichedSave,
      damageType: spec.damageProfile.primaryType,
      rawDamage: rawBeforeSave,
      finalDamage: mitigation.finalAmount,
      energyMitigation: mitigation,
      conditionsApplied,
      notes,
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
    spellId: request.spellId,
    origin,
    aooContract,
    shouldSpendSlot: true,
    shouldSpendAction: true,
    executionReceipt: verified.receipt,
    targetOutcomes: outcomes,
    ...(burnedObscuringMistCells?.length ? { burnedObscuringMistCells } : {}),
    ...(dispelledDarknessEffects?.length ? { dispelledDarknessEffects } : {}),
    events,
    gmHiddenOutcomeCount,
  };
}

export function resolveSunburstPlan(
  request: Omit<P6BurstAreaRequest, "spellId">,
): P6HostPrivateResolutionResult {
  return resolveBurstAreaPlan({ ...request, spellId: "sunburst" });
}

export function resolveDelayedBlastFireballPlan(
  request: Omit<P6BurstAreaRequest, "spellId">,
): P6HostPrivateResolutionResult {
  return resolveBurstAreaPlan({ ...request, spellId: "delayed-blast-fireball" });
}

export function resolveFreezingSpherePlan(
  request: Omit<P6BurstAreaRequest, "spellId">,
): P6HostPrivateResolutionResult {
  return resolveBurstAreaPlan({ ...request, spellId: "freezing-sphere" });
}

// ============================================================================
// 3. METEOR SWARM (4 ESFERAS: TOQUE 2d6 CONTUSÃO + 40 PÉS 6d6 FOGO)
// ============================================================================

/**
 * Resolver puro (PRIVADO DO HOST) para **Chuva de Meteoros (`meteor-swarm`)**.
 *
 * - Exige exatamente 4 esferas (`sphereIndex: 0..3`) dentro do alcance Longo (`400 + 40 × NC` pés).
 * - Cada esfera pode visar uma criatura (`directTargetId` — ataque de toque à distância; acerto causa 2d6 contusão
 *   com crítico 20/×2 elegível e **remove o TR de Reflexos contra os 6d6 de fogo daquela esfera**; erro explode no
 *   canto mais próximo com TR normal) OU um ponto no mapa (`destination`).
 * - **RM: 1 único teste por criatura afetada para toda a conjuração** (não 4 testes).
 * - **Sobreposição SRD 3.5:** cada esfera sobreposta gera seu próprio TR de Reflexos (exceto esfera que acertou direto);
 *   **Resistência a Fogo aplica-se individualmente a cada esfera**, enquanto **Proteção contra Energia (fogo)**
 *   drena cumulativamente entre as esferas!
 * - Atinge aliados e o próprio conjurador em qualquer dispersão de 40 pés; queima `obscuring-mist`.
 */
export function resolveMeteorSwarmPlan(
  request: Omit<P6MeteorSwarmRequest, "spellId"> & { spellId?: "meteor-swarm" },
): P6HostPrivateResolutionResult {
  const execCheck = validateP6ExecutionContext(request.execution);
  if (!execCheck.ok) return execCheck;

  const permCheck = validateP6AuthoritativePerception(request.perception, request.actor);
  if (!permCheck.ok) return permCheck;

  const { execution } = execCheck;
  const { perception } = permCheck;
  const spec = getP6DamageSpec("meteor-swarm");

  const originCheck = validateP6CastOrigin(
    request.state,
    request.actor,
    "meteor-swarm",
    request.origin,
    Boolean(request.defensive),
    request.hostOrigin,
  );
  if (!originCheck.ok) return originCheck;
  const { origin, aooContract } = originCheck;

  if (!Array.isArray(request.spheres) || request.spheres.length !== 4) {
    return p6Failure(
      "INVALID_AREA_GEOMETRY",
      "Chuva de Meteoros exige exatamente 4 esferas (índices 0..3).",
    );
  }
  const sphereIndices = new Set<number>();
  const cl = origin.effectiveCasterLevel;
  const rangeFeet = computeSpellRangeFeet(spec.rangeSpec, 400, cl);
  const actorElev = combatantElevationFeet(request.state.map, request.actor);

  const resolvedSpheres: Array<{
    sphereIndex: 0 | 1 | 2 | 3;
    directTarget?: Combatant;
    impactPosition: Position;
    impactElevationFeet: number;
    victims: ReturnType<typeof collectBurstOrSpreadTargetsIncludingAlliesAndSelf>;
  }> = [];

  for (const s of request.spheres) {
    if (![0, 1, 2, 3].includes(s.sphereIndex) || sphereIndices.has(s.sphereIndex)) {
      return p6Failure("INVALID_AREA_GEOMETRY", "Os índices das 4 esferas devem ser únicos em 0..3.");
    }
    sphereIndices.add(s.sphereIndex);

    let directTarget: Combatant | undefined;
    let impactPos: Position | undefined = s.destination;
    let impactElev = s.destinationElevationFeet;

    if (s.directTargetId) {
      const directPermErr = assertDirectCombatantPerceived(perception, s.directTargetId, request.actor.id);
      if (directPermErr) return directPermErr;
      const found = request.state.combatants.find((c) => c.id === s.directTargetId);
      if (!found) return p6Failure("TARGET_NOT_FOUND", "Alvo direto da esfera indisponível.");
      if (isCombatantDeadOrDestroyed(found)) {
        return p6Failure("TARGET_DEAD", `${found.name} já está morto/destruído.`);
      }
      if (!hasCombatantLineOfSight(request.state, request.actor, found)) {
        return p6Failure("NO_LINE_OF_SIGHT", `Sem linha de visão até ${found.name} na esfera ${s.sphereIndex + 1}.`);
      }
      directTarget = found;
      impactPos = found.position;
      impactElev = combatantElevationFeet(request.state.map, found);
    }

    if (!impactPos || !isValidSpellDestination(request.state.map, impactPos)) {
      return p6Failure(
        "INVALID_AREA_GEOMETRY",
        `Esfera ${s.sphereIndex + 1} requer directTargetId ou destination válido no mapa.`,
      );
    }
    const resolvedElev = impactElev ?? elevationAt(request.state.map, impactPos);
    const dist = terrainDistanceFeet(
      request.state.map,
      request.actor.position,
      request.actor.size,
      impactPos,
      directTarget?.size ?? "medium",
      actorElev,
      resolvedElev,
    );
    if (dist > rangeFeet) {
      return p6Failure(
        "OUT_OF_RANGE",
        `Esfera ${s.sphereIndex + 1} (${impactPos.x},${impactPos.y}) está fora do alcance Longo (${rangeFeet} pés).`,
      );
    }
    if (
      !hasCombatLineOfEffect(
        request.state,
        request.actor.position,
        impactPos,
        request.actor.size,
        directTarget?.size ?? "medium",
        actorElev,
        resolvedElev,
      )
    ) {
      return p6Failure(
        "NO_LINE_OF_EFFECT",
        `Sem linha de efeito até a esfera ${s.sphereIndex + 1} (${impactPos.x},${impactPos.y}).`,
      );
    }

    const victims = collectBurstOrSpreadTargetsIncludingAlliesAndSelf({
      state: request.state,
      actor: request.actor,
      centerPosition: impactPos,
      centerElevationFeet: resolvedElev,
      radiusFeet: 40,
      perception,
    });
    resolvedSpheres.push({
      sphereIndex: s.sphereIndex,
      ...(directTarget ? { directTarget } : {}),
      impactPosition: impactPos,
      impactElevationFeet: resolvedElev,
      victims,
    });
  }
  resolvedSpheres.sort((a, b) => a.sphereIndex - b.sphereIndex);

  // União determinística de todas as criaturas afetadas em ao menos uma esfera
  const uniqueUnits = new Map<
    string,
    { combatant: Combatant; isAlly: boolean; isSelf: boolean; perceivedByCaster: boolean }
  >();
  for (const s of resolvedSpheres) {
    for (const v of s.victims) {
      if (!uniqueUnits.has(v.combatant.id)) {
        uniqueUnits.set(v.combatant.id, v);
      }
    }
  }

  const allVictims = [...uniqueUnits.values()];
  const targetSnapshotIds = allVictims.map((v) => v.combatant.id);
  const gmHiddenTargetCount = allVictims.filter((v) => !v.perceivedByCaster).length;
  const contextTag = `meteor-swarm:${resolvedSpheres
    .map((s) => `${s.sphereIndex}:${s.directTarget?.id ?? `${s.impactPosition.x},${s.impactPosition.y}`}`)
    .join(";")}`;

  const usedRollSourcesByKey: Record<string, string> = {};
  const requiredRolls: P6HostPrivateRollRequirement[] = [];
  const events: P6HostPrivatePlannedEvent[] = [];

  // Fase 1: 1 teste de RM por alvo único em toda a conjuração
  const srMap = new Map<string, ReturnType<typeof evaluateP6SrCheck>>();
  const resistedSet = new Set<string>();
  const antimagicSet = new Set<string>();

  for (const v of allVictims) {
    const unit = v.combatant;
    if (hasAntimagicSuppressionAt(request.state, unit)) {
      antimagicSet.add(unit.id);
      continue;
    }
    const traits = request.targetTraitsById?.[unit.id];
    const srKey = `sr:meteor-swarm:${unit.id}`;
    const srEval = evaluateP6SrCheck({
      state: request.state,
      actor: request.actor,
      target: unit,
      spec,
      effectiveCl: cl,
      perceivedByCaster: v.perceivedByCaster,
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
        spellId: "meteor-swarm",
        casterId: request.actor.id,
        targetId: unit.id,
        targetName: unit.name,
        perceivedByCaster: v.perceivedByCaster,
        casterLevel: cl,
        penetrationBonus: srEval.penetration,
        effectiveSr: srEval.effectiveSr,
        naturalAutoApplies: false,
        reasonPt: `Teste único de RM contra ${unit.name} para Chuva de Meteoros.`,
      });
    } else if (srEval.status === "resolved" && srEval.record.resisted) {
      resistedSet.add(unit.id);
    }
  }

  // Fase 2: ataques de toque (esferas direcionadas), dados de contusão/fogo e TRs de Reflexos por esfera
  const touchEvalBySphere = new Map<number, ReturnType<typeof evaluateP6TouchAttack>>();
  const bludgRollBySphere = new Map<number, { dice: { sides: number; value: number }[]; total: number; sourceId: string }>();
  const bludgCritRollBySphere = new Map<number, { dice: { sides: number; value: number }[]; total: number; sourceId: string }>();
  const fireRollBySphere = new Map<number, { dice: { sides: number; value: number }[]; total: number; sourceId: string }>();
  const saveBySphereAndTarget = new Map<string, ReturnType<typeof evaluateP6AuthoritativeSave>>();

  for (const s of resolvedSpheres) {
    let directHitTargetId: string | undefined;

    if (
      s.directTarget &&
      !antimagicSet.has(s.directTarget.id) &&
      !resistedSet.has(s.directTarget.id) &&
      srMap.get(s.directTarget.id)?.status !== "needs-roll"
    ) {
      const target = s.directTarget;
      const touchEval = evaluateP6TouchAttack({
        state: request.state,
        actor: request.actor,
        target,
        spec,
        attackKind: "ranged-touch",
        allowsCritical: true,
        damageType: "bludgeoning",
        perceivedByCaster: true,
        sphereIndex: s.sphereIndex,
        rollKeys: {
          blinkKey: `blink:meteor-swarm:s${s.sphereIndex}:${target.id}`,
          attackKey: `touch:meteor-swarm:s${s.sphereIndex}:${target.id}`,
          confirmKey: `crit:meteor-swarm:s${s.sphereIndex}:${target.id}`,
          fortificationKey: `fort:meteor-swarm:s${s.sphereIndex}:${target.id}`,
        },
        rolls: request.rolls,
      });
      if (isP6Failure(touchEval)) return touchEval;
      touchEvalBySphere.set(s.sphereIndex, touchEval);

      if (touchEval.status === "needs-roll") {
        const need = touchEval.need;
        if (need.kind === "blink-miss") {
          requiredRolls.push({
            visibility: "host-private",
            rollKey: need.rollKey,
            kind: "blink-miss",
            spellId: "meteor-swarm",
            targetId: target.id,
            targetName: target.name,
            perceivedByCaster: true,
            missChancePercent: need.missChancePercent,
            sphereIndex: s.sphereIndex,
            reasonPt: `Falha de Piscar contra ${target.name} (esfera ${s.sphereIndex + 1}).`,
          });
        } else if (need.kind === "touch-attack") {
          requiredRolls.push({
            visibility: "host-private",
            rollKey: need.rollKey,
            kind: "touch-attack",
            spellId: "meteor-swarm",
            casterId: request.actor.id,
            targetId: target.id,
            targetName: target.name,
            perceivedByCaster: true,
            attackKind: "ranged-touch",
            attackBonus: need.attackBonus,
            touchAc: need.touchAc,
            coverBonus: need.coverBonus,
            allowsCritical: true,
            sphereIndex: s.sphereIndex,
            reasonPt: `Ataque de toque à distância da esfera ${s.sphereIndex + 1} contra ${target.name}.`,
          });
        } else if (need.kind === "crit-confirm") {
          requiredRolls.push({
            visibility: "host-private",
            rollKey: need.rollKey,
            kind: "crit-confirm",
            spellId: "meteor-swarm",
            casterId: request.actor.id,
            targetId: target.id,
            targetName: target.name,
            perceivedByCaster: true,
            attackKind: "ranged-touch",
            attackBonus: need.attackBonus,
            touchAc: need.touchAc,
            sphereIndex: s.sphereIndex,
            reasonPt: `Confirmação de crítico (2d6 contusão ×2) da esfera ${s.sphereIndex + 1} contra ${target.name}.`,
          });
        } else {
          requiredRolls.push({
            visibility: "host-private",
            rollKey: need.rollKey,
            kind: "fortification",
            spellId: "meteor-swarm",
            targetId: target.id,
            targetName: target.name,
            perceivedByCaster: true,
            fortificationPercent: need.fortificationPercent,
            sphereIndex: s.sphereIndex,
            reasonPt: `Fortificação contra crítico da esfera ${s.sphereIndex + 1} em ${target.name}.`,
          });
        }
      } else if (touchEval.record.hit) {
        directHitTargetId = target.id;
        const bludgKey = `damage:meteor-swarm:s${s.sphereIndex}:bludgeoning`;
        const bRoll = findDiceRollByKey(request.rolls, bludgKey, false);
        if (!bRoll) {
          requiredRolls.push({
            visibility: "host-private",
            rollKey: bludgKey,
            kind: "damage",
            spellId: "meteor-swarm",
            diceCount: 2,
            dieSides: 6,
            flatBonus: 0,
            formula: "2d6",
            damageType: "bludgeoning",
            targetId: target.id,
            perceivedByCaster: true,
            sphereIndex: s.sphereIndex,
            reasonPt: `Dano de impacto direto (2d6 contusão) da esfera ${s.sphereIndex + 1} em ${target.name}.`,
          });
        } else {
          const c = validateAuthoritativeDiceRoll(bRoll, 2, 6, `2d6 contusão esfera ${s.sphereIndex + 1}`);
          if (!c.ok) return c;
          bludgRollBySphere.set(s.sphereIndex, { ...c, sourceId: bRoll.rollSourceId });
        }

        if (touchEval.record.critConfirmed) {
          const bludgCritKey = `damage:meteor-swarm:s${s.sphereIndex}:bludgeoning-crit`;
          const bcRoll = findDiceRollByKey(request.rolls, bludgCritKey, false);
          if (!bcRoll) {
            requiredRolls.push({
              visibility: "host-private",
              rollKey: bludgCritKey,
              kind: "damage",
              spellId: "meteor-swarm",
              diceCount: 2,
              dieSides: 6,
              flatBonus: 0,
              formula: "2d6",
              damageType: "bludgeoning",
              isCriticalExtra: true,
              targetId: target.id,
              perceivedByCaster: true,
              sphereIndex: s.sphereIndex,
              reasonPt: `Dano extra de crítico (2d6 contusão ×2) da esfera ${s.sphereIndex + 1} em ${target.name}.`,
            });
          } else {
            const c = validateAuthoritativeDiceRoll(bcRoll, 2, 6, `2d6 crítico esfera ${s.sphereIndex + 1}`);
            if (!c.ok) return c;
            bludgCritRollBySphere.set(s.sphereIndex, { ...c, sourceId: bcRoll.rollSourceId });
          }
        }
      }
    }

    // Vítimas elegíveis para o fogo 6d6 desta esfera
    const susceptibleVictims = s.victims.filter(
      (v) =>
        !antimagicSet.has(v.combatant.id) &&
        !resistedSet.has(v.combatant.id) &&
        srMap.get(v.combatant.id)?.status !== "needs-roll",
    );
    if (susceptibleVictims.length > 0) {
      const fireKey = `damage:meteor-swarm:s${s.sphereIndex}:fire`;
      const fRoll = findDiceRollByKey(request.rolls, fireKey, false);
      if (!fRoll) {
        requiredRolls.push({
          visibility: "host-private",
          rollKey: fireKey,
          kind: "damage",
          spellId: "meteor-swarm",
          diceCount: 6,
          dieSides: 6,
          flatBonus: 0,
          formula: "6d6",
          damageType: "fire",
          sphereIndex: s.sphereIndex,
          reasonPt: `Dano de explosão de fogo (6d6) da esfera ${s.sphereIndex + 1} de Chuva de Meteoros.`,
        });
      } else {
        const c = validateAuthoritativeDiceRoll(fRoll, 6, 6, `6d6 fogo esfera ${s.sphereIndex + 1}`);
        if (!c.ok) return c;
        fireRollBySphere.set(s.sphereIndex, { ...c, sourceId: fRoll.rollSourceId });
      }

      for (const v of susceptibleVictims) {
        // Impacto direto de toque remove o TR de Reflexos APENAS desta esfera!
        if (v.combatant.id === directHitTargetId) continue;
        // Se o ataque de toque desta esfera ainda aguarda rolagem, aguarda antes de pedir TR para o alvo direto
        if (s.directTarget?.id === v.combatant.id && touchEvalBySphere.get(s.sphereIndex)?.status === "needs-roll") {
          continue;
        }
        const saveKey = `save:meteor-swarm:s${s.sphereIndex}:${v.combatant.id}`;
        const saveEval = evaluateP6AuthoritativeSave({
          state: request.state,
          actor: request.actor,
          target: v.combatant,
          spec,
          saveType: "ref",
          dc: origin.saveDc,
          evasionEligible: true,
          affectsObjects: false,
          perceivedByCaster: v.perceivedByCaster,
          injectedRoll: findSaveRoll(request.rolls?.saves, saveKey, v.combatant.id, "ref"),
        });
        if (isP6Failure(saveEval)) return saveEval;
        saveBySphereAndTarget.set(saveKey, saveEval);
        if (saveEval.status === "needs-roll") {
          requiredRolls.push({
            visibility: "host-private",
            rollKey: saveKey,
            kind: "save",
            spellId: "meteor-swarm",
            casterId: request.actor.id,
            targetId: v.combatant.id,
            targetName: v.combatant.name,
            perceivedByCaster: v.perceivedByCaster,
            saveType: "ref",
            dc: origin.saveDc,
            evasionEligible: true,
            affectsObjects: false,
            sphereIndex: s.sphereIndex,
            reasonPt: `TR de Reflexos de ${v.combatant.name} contra esfera ${s.sphereIndex + 1} de Chuva de Meteoros.`,
          });
        }
      }
    }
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
      spellId: "meteor-swarm",
      origin,
      aooContract,
      shouldSpendSlot: false,
      shouldSpendAction: false,
      frozenPlan,
      requiredRolls,
      events: [],
      gmHiddenTargetCount,
    };
  }

  // Consome fontes de dano por esfera e registra eventos de ataque de toque
  for (const s of resolvedSpheres) {
    const touchEval = touchEvalBySphere.get(s.sphereIndex);
    if (touchEval && !("ok" in touchEval) && touchEval.status === "resolved") {
      Object.assign(usedRollSourcesByKey, touchEval.usedRollSources);
      events.push(...touchEval.events);
    }
    const bludg = bludgRollBySphere.get(s.sphereIndex);
    if (bludg) usedRollSourcesByKey[`damage:meteor-swarm:s${s.sphereIndex}:bludgeoning`] = bludg.sourceId;
    const bludgCrit = bludgCritRollBySphere.get(s.sphereIndex);
    if (bludgCrit) {
      usedRollSourcesByKey[`damage:meteor-swarm:s${s.sphereIndex}:bludgeoning-crit`] = bludgCrit.sourceId;
    }
    const fire = fireRollBySphere.get(s.sphereIndex);
    if (fire) usedRollSourcesByKey[`damage:meteor-swarm:s${s.sphereIndex}:fire`] = fire.sourceId;
  }

  // Queima células de Névoa Obscurecente em todas as 4 esferas
  const burnedCellsSet = new Set<string>();
  for (const s of resolvedSpheres) {
    for (const c of previewBurnedObscuringMistCells(request.state, s.impactPosition, 40)) {
      burnedCellsSet.add(c);
    }
  }
  const burnedObscuringMistCells = [...burnedCellsSet].sort();

  const outcomes: P6TargetOutcome[] = [];
  let gmHiddenOutcomeCount = 0;

  for (const v of allVictims) {
    const unit = v.combatant;
    if (!v.perceivedByCaster) gmHiddenOutcomeCount += 1;

    if (antimagicSet.has(unit.id)) {
      events.push({
        visibility: "host-private",
        hiddenFromPlayers: !v.perceivedByCaster,
        containsSecretDcOrSr: false,
        type: "info",
        actorId: request.actor.id,
        targetId: unit.id,
        tag: "antimagic-suppressed",
        messagePt: `Campo Antimagia protege ${unit.name} contra Chuva de Meteoros.`,
      });
      outcomes.push({
        targetId: unit.id,
        targetName: unit.name,
        isAlly: v.isAlly,
        isSelf: v.isSelf,
        perceivedByCaster: v.perceivedByCaster,
        status: "suppressed-antimagic",
        rawDamage: 0,
        finalDamage: 0,
        conditionsApplied: [],
        notes: ["suprimido por Campo Antimagia"],
      });
      continue;
    }

    const srEval = srMap.get(unit.id);
    if (srEval && !("ok" in srEval) && srEval.status === "resolved") {
      events.push(srEval.event);
      if (srEval.record.rollSourceId) usedRollSourcesByKey[`sr:meteor-swarm:${unit.id}`] = srEval.record.rollSourceId;
      if (srEval.record.resisted) {
        outcomes.push({
          targetId: unit.id,
          targetName: unit.name,
          isAlly: v.isAlly,
          isSelf: v.isSelf,
          perceivedByCaster: v.perceivedByCaster,
          status: "resisted",
          sr: srEval.record,
          rawDamage: 0,
          finalDamage: 0,
          conditionsApplied: [],
          notes: ["resistiu a toda a Chuva de Meteoros por RM (1 teste único)"],
        });
        continue;
      }
    }

    // Pool cumulativo de Proteção contra Energia (fogo) entre esferas; resistência a fogo aplica-se por esfera!
    const protectionPool = new Map<string, number>();
    const sphereBreakdowns: P6MeteorSphereTargetBreakdown[] = [];
    const notes: string[] = [];
    let totalRaw = 0;
    let totalFinal = 0;

    for (const s of resolvedSpheres) {
      if (!s.victims.some((sv) => sv.combatant.id === unit.id)) continue;

      const directTargetAttempted = s.directTarget?.id === unit.id;
      const touchEval = directTargetAttempted ? touchEvalBySphere.get(s.sphereIndex) : undefined;
      const touchRecord =
        touchEval && !("ok" in touchEval) && touchEval.status === "resolved"
          ? touchEval.record
          : undefined;
      const directHit = Boolean(touchRecord?.hit);

      let bludgRaw = 0;
      let bludgFinal = 0;
      if (directHit) {
        const b = bludgRollBySphere.get(s.sphereIndex)!;
        const bc = bludgCritRollBySphere.get(s.sphereIndex);
        bludgRaw = b.total + (bc?.total ?? 0);
        // Dano de contusão de magia ignora RD (SRD 3.5); apenas imunidade explícita a bludgeoning anularia.
        bludgFinal = unit.damageImmunities?.includes("bludgeoning") ? 0 : bludgRaw;
        notes.push(
          `esfera ${s.sphereIndex + 1}: impacto direto ${bludgFinal} contusão${bc ? " [crítico ×2]" : ""} (sem Reflexos no fogo desta esfera)`,
        );
      }

      const fireRoll = fireRollBySphere.get(s.sphereIndex)!;
      const fireRaw = fireRoll.total;
      let firePostSave = fireRaw;
      let fireSave: P6MeteorSphereTargetBreakdown["fireSave"];

      if (!directHit) {
        const saveKey = `save:meteor-swarm:s${s.sphereIndex}:${unit.id}`;
        const saveEval = saveBySphereAndTarget.get(saveKey);
        if (saveEval && !("ok" in saveEval) && saveEval.status === "resolved") {
          events.push(saveEval.event);
          if (saveEval.record.rollSourceId) usedRollSourcesByKey[saveKey] = saveEval.record.rollSourceId;
          const postRes = applyP6PostSaveDamage(fireRaw, saveEval.record, unit, "half", true);
          firePostSave = postRes.damage;
          fireSave = postRes.evasionApplied
            ? { ...saveEval.record, evasionApplied: postRes.evasionApplied }
            : saveEval.record;
        }
      } else {
        fireSave = {
          saveType: "ref",
          dc: origin.saveDc,
          status: "skipped",
        };
      }

      const blinkMult = blinkAreaDamageMultiplier(request.state, unit, "fire");
      if (blinkMult < 1) firePostSave = Math.floor(firePostSave * blinkMult);

      const fireMit = previewP6EnergyMitigation(unit, firePostSave, "fire", protectionPool);
      const sphereFinal = bludgFinal + fireMit.finalAmount;
      totalRaw += bludgRaw + fireRaw;
      totalFinal += sphereFinal;

      if (fireMit.notes.length > 0) {
        notes.push(`esfera ${s.sphereIndex + 1} fogo: ${fireMit.notes.join("; ")}`);
      }

      sphereBreakdowns.push({
        sphereIndex: s.sphereIndex,
        impactPosition: { ...s.impactPosition },
        directTargetAttempted,
        directHit,
        bludgeoningRaw: bludgRaw,
        bludgeoningFinal: bludgFinal,
        ...(touchRecord ? { touchAttack: touchRecord } : {}),
        ...(fireSave ? { fireSave } : {}),
        fireMitigation: fireMit,
        fireRaw,
        fireFinal: fireMit.finalAmount,
      });
    }

    const allFireImmuneAndNoBludg =
      totalFinal === 0 &&
      sphereBreakdowns.every((b) => b.bludgeoningFinal === 0 && b.fireMitigation?.immune);
    const allEvaded =
      totalFinal === 0 &&
      sphereBreakdowns.every((b) => !b.directHit && b.fireSave?.evasionApplied === "evasion");

    events.push({
      visibility: "host-private",
      hiddenFromPlayers: !v.perceivedByCaster,
      containsSecretDcOrSr: false,
      type: "damage",
      actorId: request.actor.id,
      targetId: unit.id,
      tag: "meteor-swarm-damage",
      total: totalRaw,
      dealt: totalFinal,
      messagePt: `${unit.name} sofre ${totalFinal} de dano total de Chuva de Meteoros (${sphereBreakdowns.length} esfera${sphereBreakdowns.length === 1 ? "" : "s"}).`,
    });

    outcomes.push({
      targetId: unit.id,
      targetName: unit.name,
      isAlly: v.isAlly,
      isSelf: v.isSelf,
      perceivedByCaster: v.perceivedByCaster,
      status: allFireImmuneAndNoBludg ? "immune" : allEvaded ? "evaded" : "damaged",
      sr: srEval && !("ok" in srEval) && srEval.status !== "needs-roll" ? srEval.record : undefined,
      damageType: "fire",
      rawDamage: totalRaw,
      finalDamage: totalFinal,
      conditionsApplied: [],
      sphereBreakdowns,
      notes,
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
    spellId: "meteor-swarm",
    origin,
    aooContract,
    shouldSpendSlot: true,
    shouldSpendAction: true,
    executionReceipt: verified.receipt,
    targetOutcomes: outcomes,
    ...(burnedObscuringMistCells.length ? { burnedObscuringMistCells } : {}),
    events,
    gmHiddenOutcomeCount,
  };
}
