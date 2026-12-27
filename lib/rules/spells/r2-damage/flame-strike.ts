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
  checkR2Idempotency,
  evaluateAuthoritativeSave,
  evaluateAuthoritativeSrCheck,
  hasIdInCollection,
  previewPureEnergyMitigation,
  r2Failure,
  validateAuthoritativeDiceRoll,
  validateR2CastOrigin,
} from "./shared";
import type {
  FlameStrikeCylinderGeometry,
  FlameStrikeDamageSplit,
  FlameStrikeEnergyBreakdown,
  FlameStrikeRequest,
  FlameStrikeResolutionResult,
  FlameStrikeTargetOutcome,
  R2PlannedEvent,
  R2RollRequirement,
  R2ValidationFailure,
} from "./types";

/** SRD 3.5 Coluna de Chamas: 1d6 por NC, máximo 15d6. */
export function computeFlameStrikeDiceCount(casterLevel: number): number {
  return Math.min(15, Math.max(1, Math.floor(casterLevel)));
}

/**
 * Divide o dano pós-Reflexos/Evasão de Coluna de Chamas a partir de UM ÚNICO roll autoritativo
 * sem duplicação de RNG e sem perda de pontos por arredondamento duplo:
 * - `divineDamage = Math.floor(total / 2)` (imune a resistência/imunidade a fogo; respeita SRD "sempre arredonde para baixo" em alvos imunes a fogo).
 * - `fireDamage = total - divineDamage` (conservação exata: `fireDamage + divineDamage === total`).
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
 * - Imunidade a fogo, Proteção contra Energia (fogo), Resistir a Energia/resistência inata a fogo
 *   e vulnerabilidade a fogo aplicam-se EXCLUSIVAMENTE à parcela `fireDamage`.
 * - A parcela `divineDamage` permanece 100% intacta contra resistência/imunidade/vulnerabilidade a fogo.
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
 * Coleta alvos no cilindro 3D SRD 3.5 de Coluna de Chamas (raio 10 pés, altura 40 pés,
 * respeitando teto do mapa/terreno, LoE a partir da origem, aliados e status de percepção).
 */
export function collectFlameStrikeCylinderTargets(input: {
  state: FlameStrikeRequest["state"];
  actor: Combatant;
  focusTargetId?: string;
  originPosition?: FlameStrikeRequest["originPosition"];
  originElevationFeet?: number;
  rangeFeet: number;
  includeAllies?: boolean;
  perceivedTargetIds?: ReadonlySet<string> | readonly string[];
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
  const {
    state,
    actor,
    focusTargetId,
    originPosition,
    originElevationFeet,
    rangeFeet,
    includeAllies = true,
    perceivedTargetIds,
  } = input;

  let originPos = originPosition;
  let baseElev = originElevationFeet;

  if (focusTargetId) {
    const focus = state.combatants.find((c) => c.id === focusTargetId);
    if (!focus) {
      return r2Failure("TARGET_NOT_FOUND", `Foco ${focusTargetId} não encontrado para Coluna de Chamas.`);
    }
    if (!originPosition && (hasCondition(focus, "dead") || focus.hp <= -10)) {
      return r2Failure("TARGET_DEAD", `${focus.name} já está morto e não é foco de entidade válido.`);
    }
    if (perceivedTargetIds && !hasIdInCollection(perceivedTargetIds, focus.id)) {
      return r2Failure(
        "TARGET_NOT_PERCEIVED",
        `${focus.name} não está percebido por ${actor.name} e não pode ser usado como foco direto de Coluna de Chamas.`,
      );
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

  for (const unit of state.combatants) {
    if (hasCondition(unit, "dead") || unit.hp <= -10) continue;
    if ((unit.undead || unit.construct) && unit.hp <= 0) continue;
    const isAlly = unit.team === actor.team;
    if (!includeAllies && isAlly) continue;

    // Interseção horizontal 10 pés (regra D&D 5/10 sobre qualquer quadrado ocupado pela criatura).
    const cells = footprintCells(unit.position, unit.size);
    const inRadius = cells.some(
      (cell) => dnd3dGridFeet(Math.abs(cell.x - originPos.x), Math.abs(cell.y - originPos.y), 0) <= 10,
    );
    if (!inRadius) continue;

    // Interseção vertical com o cilindro [baseZ, min(baseZ + 40, teto da célula)].
    const unitBottomZ = combatantElevationFeet(state.map, unit);
    const unitTopZ = unitBottomZ + verticalSpaceFeet(unit.size);
    const localTopZ = Math.min(unclippedTop, ceilingAt(state.map, unit.position));
    const verticallyInside = unitBottomZ < localTopZ && unitTopZ > resolvedBaseElev;
    if (!verticallyInside) continue;

    // Linha de efeito da origem do cilindro até o alvo (paredes sólidas bloqueiam).
    if (!hasCombatLineOfEffect(state, originPos, unit.position, "medium", unit.size, resolvedBaseElev, unitBottomZ)) {
      continue;
    }

    targets.push({
      combatant: unit,
      isAlly,
      isSelf: unit.id === actor.id,
      perceivedByCaster: perceivedTargetIds ? hasIdInCollection(perceivedTargetIds, unit.id) : true,
    });
  }

  return { ok: true, cylinder, targets };
}

/**
 * Resolver puro de **Coluna de Chamas (`flame-strike`, Evocação [Fogo], Clérigo 5 / Druida 4 / Sol 5 / Guerra 5)**.
 *
 * - Um único roll autoritativo `min(15, NC)d6`, zero duplicação RNG, zero crítico em dano.
 * - Ordem SRD 3.5 coerente: Campo Antimagia -> RM (incl. Imunidade à Magia, já que Druida 4 <= 4º) ->
 *   Reflexos metade + Evasão / Evasão Aprimorada -> divisão 50% fogo / 50% divino ->
 *   mitigação de fogo SOMENTE sobre a metade fogo (Imunidade -> Proteção contra Energia -> Resistir a Energia -> Vulnerabilidade) ->
 *   metade divina intacta -> 1 evento canônico de dano por alvo.
 */
export function resolveFlameStrikePlan(request: FlameStrikeRequest): FlameStrikeResolutionResult {
  const dup = checkR2Idempotency(request.actionId, request.processedActionIds);
  if (dup) return dup;

  const spec = getR2SpellSpec("flame-strike");
  const originCheck = validateR2CastOrigin(
    request.state,
    request.actor,
    "flame-strike",
    request.origin,
    Boolean(request.defensive),
  );
  if (!originCheck.ok) return originCheck;

  const { origin, aooContract } = originCheck;
  const cl = origin.effectiveCasterLevel;
  const rangeFeet = computeSpellRangeFeet(spec.rangeSpec, 100, cl);
  const diceCount = computeFlameStrikeDiceCount(cl);

  const areaCheck = collectFlameStrikeCylinderTargets({
    state: request.state,
    actor: request.actor,
    focusTargetId: request.focusTargetId,
    originPosition: request.originPosition,
    originElevationFeet: request.originElevationFeet,
    rangeFeet,
    includeAllies: request.includeAllies ?? true,
    perceivedTargetIds: request.perceivedTargetIds,
  });
  if (!areaCheck.ok) return areaCheck;

  const { state, actor } = request;
  const requiredRolls: R2RollRequirement[] = [];
  const srResults = new Map<
    string,
    Exclude<ReturnType<typeof evaluateAuthoritativeSrCheck>, { status: "needs-roll" } | R2ValidationFailure>
  >();
  const saveResults = new Map<
    string,
    Exclude<ReturnType<typeof evaluateAuthoritativeSave>, { status: "needs-roll" } | R2ValidationFailure>
  >();

  let needsDamageRoll = false;

  for (const entry of areaCheck.targets) {
    const target = entry.combatant;
    if (hasAntimagicSuppressionAt(state, target)) continue;

    const srEval = evaluateAuthoritativeSrCheck({
      state,
      actor,
      target,
      spec,
      effectiveCl: cl,
      loweredVoluntarily: hasIdInCollection(request.loweredSrTargetIds, target.id),
      injectedRoll: request.rolls?.srChecks?.find((r) => r.targetId === target.id),
    });
    if ("ok" in srEval) return srEval;
    if (srEval.status === "needs-roll") {
      requiredRolls.push({
        kind: "spell-resistance",
        spellId: "flame-strike",
        casterId: actor.id,
        targetId: target.id,
        targetName: target.name,
        casterLevel: cl,
        penetrationBonus: srEval.penetration,
        effectiveSr: srEval.effectiveSr,
        naturalAutoApplies: false,
        reasonPt: `Teste de NC contra RM ${srEval.effectiveSr} de ${target.name} para Coluna de Chamas.`,
      });
      continue;
    }
    srResults.set(target.id, srEval);
    if (srEval.record.resisted) continue;

    needsDamageRoll = true;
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
      injectedRoll: request.rolls?.saves?.find((r) => r.targetId === target.id),
    });
    if ("ok" in saveEval) return saveEval;
    if (saveEval.status === "needs-roll") {
      requiredRolls.push({
        kind: "save",
        spellId: "flame-strike",
        casterId: actor.id,
        targetId: target.id,
        targetName: target.name,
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
  }

  if (needsDamageRoll && !request.rolls?.damageRoll) {
    requiredRolls.unshift({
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
    return {
      ok: true,
      status: "needs-rolls",
      spellId: "flame-strike",
      origin,
      aooContract,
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
  } else if (needsDamageRoll) {
    return r2Failure("INVALID_ROLL_PAYLOAD", "Rolagem autoritativa de dano obrigatória para Coluna de Chamas.");
  }

  const outcomes: FlameStrikeTargetOutcome[] = [];
  const events: R2PlannedEvent[] = [];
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
      events.push({ type: "info", actorId: actor.id, targetId: target.id, message: msg });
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
        perceivedByCaster: entry.perceivedByCaster,
        criticalHitAllowed: false,
      },
    });
  }

  return {
    ok: true,
    status: "resolved",
    spellId: "flame-strike",
    origin,
    aooContract,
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
