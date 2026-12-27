import { applyReflexDamageWithEvasion } from "../../checks";
import { hasCondition } from "../../conditions";
import { hasAntimagicSuppressionAt } from "../../flight";
import {
  ceilingAt,
  combatantElevationFeet,
  dnd3dGridFeet,
  elevationAt,
  footprintCells,
  hasCombatLineOfEffect,
  terrainDistanceFeet,
  verticalSpaceFeet,
} from "../../terrain";
import type { Combatant } from "../../types";
import { computeSpellRangeFeet } from "../runtime-contract";
import { getR2SpellSpec } from "./specs";
import {
  assertDirectCombatantPerceived,
  buildR2FrozenRollPlan,
  evaluateAuthoritativeSave,
  evaluateAuthoritativeSrCheck,
  hasIdInCollection,
  previewPureEnergyMitigation,
  r2Failure,
  validateAuthoritativeDiceRoll,
  validateAuthoritativePerception,
  validateR2CastOrigin,
  validateR2ExecutionContext,
  verifyFrozenPlanAndRollSources,
} from "./shared";
import type {
  FlameStrikeCylinderGeometry,
  FlameStrikeDamageSplit,
  FlameStrikeEnergyBreakdown,
  FlameStrikeRequest,
  FlameStrikeResolutionResult,
  FlameStrikeTargetOutcome,
  R2AuthoritativePerceptionContext,
  R2HostPrivatePlannedEvent,
  R2HostPrivateRollRequirement,
  R2ValidationFailure,
} from "./types";

/** SRD 3.5 Coluna de Chamas: 1d6 por NC, máximo 15d6. */
export function computeFlameStrikeDiceCount(casterLevel: number): number {
  return Math.min(15, Math.max(1, Math.floor(casterLevel)));
}

/**
 * Divide o dano pós-Reflexos/Evasão de Coluna de Chamas a partir de UM ÚNICO roll autoritativo
 * sem duplicação de RNG e sem perda de pontos por arredondamento duplo:
 * - `divineDamage = Math.floor(total / 2)`
 * - `fireDamage = total - divineDamage` (`fireDamage + divineDamage === total`)
 */
export function splitFlameStrikeDamage(postSaveTotal: number): FlameStrikeDamageSplit {
  const total = Math.max(0, Math.floor(postSaveTotal));
  const divineDamage = Math.floor(total / 2);
  const fireDamage = total - divineDamage;
  return {
    total,
    fireDamage,
    divineDamage,
    roundingRule: "divine-floor-fire-remainder",
  };
}

/**
 * Avalia mitigação elemental de Coluna de Chamas de forma estritamente separada:
 * - Imunidade/Proteção/Resistência/Vulnerabilidade a fogo aplicam-se EXCLUSIVAMENTE à parcela `fireDamage`.
 * - A parcela `divineDamage` permanece 100% intacta.
 */
export function evaluateFlameStrikeEnergyBreakdown(
  target: Pick<
    Combatant,
    "id" | "damageImmunities" | "damageResistances" | "damageVulnerabilities" | "activeEffects"
  >,
  split: FlameStrikeDamageSplit,
): FlameStrikeEnergyBreakdown {
  const fireMit = previewPureEnergyMitigation(target, split.fireDamage, "fire");
  const divineFinal = split.divineDamage;
  const totalFinal = fireMit.finalAmount + divineFinal;
  return {
    fireRaw: split.fireDamage,
    fireImmune: fireMit.immune,
    fireAbsorbedByProtection: fireMit.absorbedByProtection,
    fireReducedByResistance: fireMit.reducedByResistance,
    fireResistanceApplied: fireMit.resistanceApplied,
    fireVulnerabilityAdded: fireMit.vulnerabilityAdded,
    fireFinal: fireMit.finalAmount,
    divineRaw: split.divineDamage,
    divineFinal,
    totalFinal,
    suppressesFireRegeneration: fireMit.finalAmount > 0,
    notes: fireMit.notes,
    absorptionDeltas: fireMit.absorptionDeltas,
  };
}

/**
 * Coleta TODAS as criaturas vivas/mortas-vivas/constructos no cilindro 3D SRD 3.5 de Coluna de Chamas
 * (raio 10 pés, altura 40 pés, respeitando teto do mapa/terreno e LoE a partir da origem).
 *
 * REGRA SRD 3.5 INVIOLÁVEL:
 * - Jamais poupa aliados nem o próprio conjurador quando dentro do cilindro.
 * - Exige `perception` autoritativa: foco direto (`focusTargetId`) falha fechado com erro genérico se oculto;
 *   alvos ocultos dentro da área ainda sofrem dano no host e são marcados com `perceivedByCaster: false`.
 */
export function collectFlameStrikeCylinderTargets(input: {
  state: FlameStrikeRequest["state"];
  actor: Combatant;
  perception: R2AuthoritativePerceptionContext;
  focusTargetId?: string;
  originPosition?: FlameStrikeRequest["originPosition"];
  originElevationFeet?: number;
  rangeFeet: number;
}):
  | {
      ok: true;
      cylinder: FlameStrikeCylinderGeometry;
      targets: Array<{
        combatant: Combatant;
        isAlly: boolean;
        isSelf: boolean;
        perceivedByCaster: boolean;
      }>;
    }
  | R2ValidationFailure {
  const { state, actor, perception, focusTargetId, originPosition, originElevationFeet, rangeFeet } = input;

  const permCheck = validateAuthoritativePerception(perception, actor);
  if (!permCheck.ok) return permCheck;

  let originPos = originPosition;
  let baseElev = originElevationFeet;

  if (focusTargetId) {
    // Gate de percepção ANTES de consultar `state.combatants` (erro genérico, zero vazamento de oculto).
    const focusPermErr = assertDirectCombatantPerceived(perception, focusTargetId);
    if (focusPermErr) return focusPermErr;

    const focus = state.combatants.find((c) => c.id === focusTargetId);
    if (!focus) {
      return r2Failure("TARGET_NOT_FOUND", "Alvo selecionado indisponível.");
    }
    if (!originPosition && (hasCondition(focus, "dead") || focus.hp <= -10)) {
      return r2Failure("TARGET_DEAD", `${focus.name} já está morto e não é foco de entidade válido.`);
    }
    originPos = originPos ?? focus.position;
    baseElev = baseElev ?? combatantElevationFeet(state.map, focus);
  }

  if (!originPos) {
    return r2Failure(
      "TARGET_NOT_FOUND",
      "Informe `originPosition` ou `focusTargetId` válido para posicionar o cilindro de Coluna de Chamas.",
    );
  }
  if (
    originPos.x < 0 ||
    originPos.y < 0 ||
    originPos.x >= state.map.width ||
    originPos.y >= state.map.height
  ) {
    return r2Failure(
      "OUT_OF_RANGE",
      `Ponto de origem (${originPos.x},${originPos.y}) está fora dos limites do mapa (${state.map.width}×${state.map.height}).`,
    );
  }

  const resolvedBaseElev = baseElev ?? elevationAt(state.map, originPos);
  const actorElev = combatantElevationFeet(state.map, actor);
  const originDist = terrainDistanceFeet(
    state.map,
    actor.position,
    actor.size,
    originPos,
    "medium",
    actorElev,
    resolvedBaseElev,
  );
  if (originDist > rangeFeet) {
    return r2Failure(
      "OUT_OF_RANGE",
      `Ponto de origem (${originPos.x},${originPos.y}) está fora do alcance Médio (${rangeFeet} pés) de Coluna de Chamas.`,
    );
  }
  if (!hasCombatLineOfEffect(state, actor.position, originPos, actor.size, "medium", actorElev, resolvedBaseElev)) {
    return r2Failure(
      "NO_LINE_OF_EFFECT",
      `Sem linha de efeito até a origem (${originPos.x},${originPos.y}) de Coluna de Chamas.`,
    );
  }

  const unclippedTop = resolvedBaseElev + 40;
  const originCeiling = ceilingAt(state.map, originPos);
  const effectiveTop = Math.min(unclippedTop, originCeiling);
  const cylinder: FlameStrikeCylinderGeometry = {
    originPosition: { ...originPos },
    baseElevationFeet: resolvedBaseElev,
    unclippedTopElevationFeet: unclippedTop,
    effectiveTopElevationFeet: effectiveTop,
    clippedByCeiling: originCeiling < unclippedTop,
    radiusFeet: 10,
    heightFeet: 40,
  };

  const targets: Array<{
    combatant: Combatant;
    isAlly: boolean;
    isSelf: boolean;
    perceivedByCaster: boolean;
  }> = [];

  // SRD 3.5: TODAS as criaturas no cilindro (inimigos, aliados e o próprio conjurador) são afetadas.
  for (const unit of state.combatants) {
    if (hasCondition(unit, "dead") || unit.hp <= -10) continue;
    if ((unit.undead || unit.construct) && unit.hp <= 0) continue;

    const cells = footprintCells(unit.position, unit.size);
    const inRadius = cells.some(
      (cell) => dnd3dGridFeet(Math.abs(cell.x - originPos.x), Math.abs(cell.y - originPos.y), 0) <= 10,
    );
    if (!inRadius) continue;

    const unitBottomZ = combatantElevationFeet(state.map, unit);
    const unitTopZ = unitBottomZ + verticalSpaceFeet(unit.size);
    const localTopZ = Math.min(unclippedTop, ceilingAt(state.map, unit.position));
    const verticallyInside = unitBottomZ < localTopZ && unitTopZ > resolvedBaseElev;
    if (!verticallyInside) continue;

    if (!hasCombatLineOfEffect(state, originPos, unit.position, "medium", unit.size, resolvedBaseElev, unitBottomZ)) {
      continue;
    }

    const isSelf = unit.id === actor.id;
    targets.push({
      combatant: unit,
      isAlly: unit.team === actor.team,
      isSelf,
      perceivedByCaster: isSelf || hasIdInCollection(perception.perceivedCombatantIds, unit.id),
    });
  }

  return { ok: true, cylinder, targets };
}

/**
 * Preview estritamente visual/tático para UI (ActionBar/aviso de fogo amigo).
 * Separa visualmente apenas entidades PERCEBIDAS pelo conjurador (jamais revela ocultos e jamais filtra dano real).
 */
export function previewFlameStrikeCylinderForUi(input: {
  state: FlameStrikeRequest["state"];
  actor: Combatant;
  perception: R2AuthoritativePerceptionContext;
  focusTargetId?: string;
  originPosition?: FlameStrikeRequest["originPosition"];
  originElevationFeet?: number;
  rangeFeet: number;
}):
  | {
      ok: true;
      visibility: "viewer-redacted";
      cylinder: FlameStrikeCylinderGeometry;
      perceivedEnemyIds: readonly string[];
      perceivedAllyIds: readonly string[];
      selfIncluded: boolean;
      hasFriendlyFireWarning: boolean;
    }
  | R2ValidationFailure {
  const collected = collectFlameStrikeCylinderTargets(input);
  if (!collected.ok) return collected;

  const perceivedEnemyIds: string[] = [];
  const perceivedAllyIds: string[] = [];
  let selfIncluded = false;

  for (const t of collected.targets) {
    if (!t.perceivedByCaster) continue;
    if (t.isSelf) {
      selfIncluded = true;
      perceivedAllyIds.push(t.combatant.id);
    } else if (t.isAlly) {
      perceivedAllyIds.push(t.combatant.id);
    } else {
      perceivedEnemyIds.push(t.combatant.id);
    }
  }

  return {
    ok: true,
    visibility: "viewer-redacted",
    cylinder: collected.cylinder,
    perceivedEnemyIds,
    perceivedAllyIds,
    selfIncluded,
    hasFriendlyFireWarning: perceivedAllyIds.length > 0,
  };
}

/**
 * Resolver puro (PRIVADO DO HOST) de **Coluna de Chamas (`flame-strike`)**.
 *
 * - Jamais permite poupar aliados ou o próprio conjurador dentro do cilindro.
 * - Exige `execution` (trava `actionId`/`stateRevision`/`frozenPlan`) e `perception` autoritativa.
 * - Um único roll autoritativo `min(15, NC)d6`, zero duplicação RNG, zero crítico em dano.
 * - Retorno privado do host deve ser projetado via `projectR2ResolutionForViewer` antes de enviar a jogadores.
 */
export function resolveFlameStrikePlan(request: FlameStrikeRequest): FlameStrikeResolutionResult {
  const execCheck = validateR2ExecutionContext(request.execution);
  if (!execCheck.ok) return execCheck;

  const perceptionCheck = validateAuthoritativePerception(request.perception, request.actor);
  if (!perceptionCheck.ok) return perceptionCheck;

  const { execution } = execCheck;
  const { perception } = perceptionCheck;

  const spec = getR2SpellSpec("flame-strike");
  const originCheck = validateR2CastOrigin(
    request.state,
    request.actor,
    "flame-strike",
    request.origin,
    Boolean(request.defensive),
    request.hostOrigin,
  );
  if (!originCheck.ok) return originCheck;

  const { origin, aooContract } = originCheck;
  const cl = origin.effectiveCasterLevel;
  const rangeFeet = computeSpellRangeFeet(spec.rangeSpec, 100, cl);
  const diceCount = computeFlameStrikeDiceCount(cl);

  const areaCheck = collectFlameStrikeCylinderTargets({
    state: request.state,
    actor: request.actor,
    perception,
    focusTargetId: request.focusTargetId,
    originPosition: request.originPosition,
    originElevationFeet: request.originElevationFeet,
    rangeFeet,
  });
  if (!areaCheck.ok) return areaCheck;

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

  let needsDamageRoll = false;
  const targetSnapshotIds = areaCheck.targets.map((t) => t.combatant.id);
  const dmgKey = "damage:flame-strike";
  const areaTag = `flame-strike:${areaCheck.cylinder.originPosition.x},${areaCheck.cylinder.originPosition.y},${areaCheck.cylinder.baseElevationFeet}`;

  for (const entry of areaCheck.targets) {
    const target = entry.combatant;
    if (hasAntimagicSuppressionAt(state, target)) continue;

    const srKey = `sr:${target.id}`;
    const srEval = evaluateAuthoritativeSrCheck({
      state,
      actor,
      target,
      spec,
      effectiveCl: cl,
      perceivedByCaster: entry.perceivedByCaster,
      loweredVoluntarily: hasIdInCollection(request.loweredSrTargetIds, target.id),
      injectedRoll: request.rolls?.srChecks?.find((r) => r.targetId === target.id),
    });
    if ("ok" in srEval) return srEval;
    if (srEval.status === "needs-roll") {
      requiredRolls.push({
        visibility: "host-private",
        rollKey: srKey,
        kind: "spell-resistance",
        spellId: "flame-strike",
        casterId: actor.id,
        targetId: target.id,
        targetName: target.name,
        perceivedByCaster: entry.perceivedByCaster,
        casterLevel: cl,
        penetrationBonus: srEval.penetration,
        effectiveSr: srEval.effectiveSr,
        naturalAutoApplies: false,
        reasonPt: `Teste de NC contra RM ${srEval.effectiveSr} de ${target.name} para Coluna de Chamas.`,
      });
      continue;
    }
    srResults.set(target.id, srEval);
    if (srEval.status === "resolved" && srEval.record.rollSourceId) {
      usedRollSourcesByKey[srKey] = srEval.record.rollSourceId;
    }
    if (srEval.record.resisted) continue;

    needsDamageRoll = true;
    const saveKey = `save:ref:${target.id}`;
    const saveEval = evaluateAuthoritativeSave({
      state,
      actor,
      target,
      saveType: "ref",
      dc: origin.saveDc,
      saveCtx: {
        source: "spell",
        school: spec.school,
        sourceLabel: spec.namePt,
        halfOnSave: true,
        evasionEligible: true,
      },
      perceivedByCaster: entry.perceivedByCaster,
      injectedRoll: request.rolls?.saves?.find((r) => r.targetId === target.id),
    });
    if ("ok" in saveEval) return saveEval;
    if (saveEval.status === "needs-roll") {
      requiredRolls.push({
        visibility: "host-private",
        rollKey: saveKey,
        kind: "save",
        spellId: "flame-strike",
        casterId: actor.id,
        targetId: target.id,
        targetName: target.name,
        perceivedByCaster: entry.perceivedByCaster,
        saveType: "ref",
        dc: origin.saveDc,
        bonus: saveEval.bonus,
        modifiers: saveEval.modifiers,
        effect: "half",
        evasionEligible: true,
        naturalAutoApplies: saveEval.naturalAuto,
        reasonPt: `Reflexos metade (CD ${origin.saveDc}) de ${target.name} contra Coluna de Chamas.`,
      });
      continue;
    }
    saveResults.set(target.id, saveEval);
    if (saveEval.record.rollSourceId) usedRollSourcesByKey[saveKey] = saveEval.record.rollSourceId;
  }

  if (needsDamageRoll && !request.rolls?.damageRoll) {
    requiredRolls.unshift({
      visibility: "host-private",
      rollKey: dmgKey,
      kind: "damage",
      spellId: "flame-strike",
      diceCount,
      dieSides: 6,
      flatBonus: 0,
      formula: `${diceCount}d6`,
      damageCategory: "fire-divine-split",
      allowsCritical: false,
      reasonPt: `Rolagem única autoritativa de Coluna de Chamas (${diceCount}d6, NC ${cl}, máx. 15d6 — metade fogo, metade divino).`,
    });
  }

  if (requiredRolls.length > 0) {
    const frozenPlan = buildR2FrozenRollPlan({
      execution,
      origin,
      casterId: actor.id,
      targetSnapshotIds,
      requiredRollKeys: requiredRolls.map((r) => r.rollKey),
      contextTag: areaTag,
    });
    return {
      ok: true,
      visibility: "host-private",
      status: "needs-rolls",
      spellId: "flame-strike",
      origin,
      aooContract,
      frozenPlan,
      requiredRolls,
      events: [],
      shouldSpendSlot: false,
      shouldSpendAction: false,
      costCommitNotePt:
        "Aguardando rolagem única autoritativa de Coluna de Chamas, RM e/ou Reflexos antes de emitir eventos.",
    };
  }

  let rolledDice: { sides: number; value: number }[] = [];
  let rawTotal = 0;
  let rollSourceId = "not-rolled-no-affected-targets";
  if (request.rolls?.damageRoll) {
    const validRoll = validateAuthoritativeDiceRoll(
      request.rolls.damageRoll,
      diceCount,
      6,
      spec.namePt,
    );
    if (!validRoll.ok) return validRoll;
    rolledDice = validRoll.dice;
    rawTotal = validRoll.total;
    rollSourceId = request.rolls.damageRoll.rollSourceId;
    usedRollSourcesByKey[dmgKey] = rollSourceId;
  } else if (needsDamageRoll) {
    return r2Failure("INVALID_ROLL_PAYLOAD", "Rolagem autoritativa de dano obrigatória para Coluna de Chamas.");
  }

  const currentPlan = buildR2FrozenRollPlan({
    execution,
    origin,
    casterId: actor.id,
    targetSnapshotIds,
    requiredRollKeys: Object.keys(usedRollSourcesByKey),
    contextTag: areaTag,
  });
  const lockCheck = verifyFrozenPlanAndRollSources({
    execution,
    currentPlan,
    rolls: request.rolls,
    usedRollSourcesByKey,
  });
  if (!lockCheck.ok) return lockCheck;

  const outcomes: FlameStrikeTargetOutcome[] = [];
  const events: R2HostPrivatePlannedEvent[] = [];
  const rulesV3 = (state.rulesVersion ?? "checks-v3") === "checks-v3";

  for (const entry of areaCheck.targets) {
    const target = entry.combatant;

    if (hasAntimagicSuppressionAt(state, target)) {
      const zeroSplit = splitFlameStrikeDamage(0);
      const zeroEnergy = evaluateFlameStrikeEnergyBreakdown(target, zeroSplit);
      const msg = `${target.name} está dentro de um Campo Antimagia; Coluna de Chamas é suprimida (0 de dano).`;
      outcomes.push({
        targetId: target.id,
        targetName: target.name,
        isAlly: entry.isAlly,
        isSelf: entry.isSelf,
        perceivedByCaster: entry.perceivedByCaster,
        verdict: "suppressed-antimagic",
        rawDamage: 0,
        postSaveDamage: 0,
        split: zeroSplit,
        energyBreakdown: zeroEnergy,
        finalDamage: 0,
        ignoreDr: true,
        summaryPt: msg,
      });
      events.push({
        visibility: "host-private",
        hiddenFromPlayers: !entry.perceivedByCaster,
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: msg,
      });
      continue;
    }

    const srEval = srResults.get(target.id)!;
    if (srEval.status === "resolved") events.push(srEval.event);
    if (srEval.record.resisted) {
      const zeroSplit = splitFlameStrikeDamage(0);
      const zeroEnergy = evaluateFlameStrikeEnergyBreakdown(target, zeroSplit);
      const msg = `${target.name} resiste à Coluna de Chamas via RM (0 de dano).`;
      outcomes.push({
        targetId: target.id,
        targetName: target.name,
        isAlly: entry.isAlly,
        isSelf: entry.isSelf,
        perceivedByCaster: entry.perceivedByCaster,
        verdict: "resisted-sr",
        rawDamage: 0,
        postSaveDamage: 0,
        split: zeroSplit,
        energyBreakdown: zeroEnergy,
        finalDamage: 0,
        ignoreDr: true,
        sr: srEval.record,
        summaryPt: msg,
      });
      continue;
    }

    const saveEval = saveResults.get(target.id)!;
    events.push(saveEval.event);

    let postSaveDamage: number;
    let evasionApplied: "evasion" | "improved-evasion" | undefined;
    if (rulesV3) {
      const ev = applyReflexDamageWithEvasion(rawTotal, saveEval.record.passed, target, true);
      postSaveDamage = ev.damage;
      evasionApplied = ev.evasionApplied;
    } else {
      postSaveDamage = saveEval.record.passed ? Math.floor(rawTotal / 2) : rawTotal;
    }

    const split = splitFlameStrikeDamage(postSaveDamage);
    const energyBreakdown = evaluateFlameStrikeEnergyBreakdown(target, split);
    const evasionLabel =
      evasionApplied === "evasion"
        ? " (Evasão)"
        : evasionApplied === "improved-evasion"
          ? " (Evasão Aprimorada)"
          : "";

    const verdict = postSaveDamage === 0 && evasionApplied ? "evaded" : "damaged";
    const fireNote = energyBreakdown.notes.length > 0 ? ` [${energyBreakdown.notes.join("; ")}]` : "";
    const msg =
      verdict === "evaded"
        ? `${target.name} esquiva totalmente de Coluna de Chamas${evasionLabel} (0 de dano).`
        : `${target.name} sofre ${energyBreakdown.totalFinal} de dano de Coluna de Chamas (${energyBreakdown.fireFinal} fogo${fireNote} + ${energyBreakdown.divineFinal} divino)${evasionLabel}.`;

    outcomes.push({
      targetId: target.id,
      targetName: target.name,
      isAlly: entry.isAlly,
      isSelf: entry.isSelf,
      perceivedByCaster: entry.perceivedByCaster,
      verdict,
      rawDamage: rawTotal,
      postSaveDamage,
      ...(evasionApplied ? { evasionApplied } : {}),
      split,
      energyBreakdown,
      finalDamage: energyBreakdown.totalFinal,
      ignoreDr: true,
      sr: srEval.record,
      save: saveEval.record,
      summaryPt: msg,
    });

    events.push({
      visibility: "host-private",
      hiddenFromPlayers: !entry.perceivedByCaster,
      type: "damage",
      actorId: actor.id,
      targetId: target.id,
      dice: rolledDice.map((d) => ({ ...d })),
      bonus: postSaveDamage - rawTotal,
      total: postSaveDamage,
      dealt: energyBreakdown.totalFinal,
      rollSourceId,
      message: msg,
      r2Meta: {
        spellId: "flame-strike",
        singleAuthoritativeRoll: true,
        rawTotal,
        postSaveDamage,
        fireRaw: energyBreakdown.fireRaw,
        fireFinal: energyBreakdown.fireFinal,
        divineRaw: energyBreakdown.divineRaw,
        divineFinal: energyBreakdown.divineFinal,
        totalFinal: energyBreakdown.totalFinal,
        suppressesFireRegeneration: energyBreakdown.suppressesFireRegeneration,
        isAlly: entry.isAlly,
        isSelf: entry.isSelf,
        perceivedByCaster: entry.perceivedByCaster,
        criticalHitAllowed: false,
      },
    });
  }

  return {
    ok: true,
    visibility: "host-private",
    status: "resolved",
    spellId: "flame-strike",
    origin,
    aooContract,
    executionReceipt: lockCheck.receipt,
    rangeFeet,
    cylinder: areaCheck.cylinder,
    shouldSpendSlot: true,
    shouldSpendAction: true,
    sharedRoll: {
      rollSourceId,
      diceCount,
      dieSides: 6,
      maxDice: 15,
      rolledDice,
      rawTotal,
    },
    outcomes,
    events,
  };
}
