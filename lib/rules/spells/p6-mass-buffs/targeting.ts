import { hasNoConScore } from "../../ability-breakdown";
import { inConeArea } from "../../combat/monster-specials";
import { hasCondition } from "../../conditions";
import { hasAntimagicSuppressionAt } from "../../flight";
import {
  combatDistanceFeet,
  combatantElevationFeet,
  footprintCells,
  hasCombatantLineOfEffect,
  hasCombatantLineOfSight,
  hasTerrain,
  isCombatantAirborne,
} from "../../terrain";
import type { CombatState, Combatant, Position } from "../../types";
import { hasSpellImmunityAgainst } from "../p1a-rules";
import { effectiveSpellResistance, validateMultiTargetPairwiseSpread } from "../p1b-rules";
import { computeSpellRangeFeet } from "../runtime-contract";
import type {
  P6PerceptionContext,
  P6PlannedTarget,
  P6SpellSpec,
  P6TargetingRequest,
  P6TargetingValidationResult,
} from "./types";

/** Erro genérico proposital para impedir oráculo entre alvo oculto e alvo inexistente. */
export const P6_GENERIC_UNPERCEIVED_TARGET_ERROR =
  "Alvo inválido ou indisponível para esta conjuração.";

function isLivingCreature(unit: Combatant): boolean {
  if (unit.undead || unit.construct) return false;
  const type = (unit.creatureType ?? "").toLowerCase();
  return !type.includes("undead") && !type.includes("construct");
}

function isDeadOrDestroyed(unit: Combatant): boolean {
  if (hasCondition(unit, "dead") || unit.hp <= -10) return true;
  if ((unit.undead || unit.construct) && unit.hp <= 0) return true;
  return false;
}

function isMindAffectingImmune(unit: Combatant): boolean {
  if (unit.undead || unit.construct) return true;
  const type = (unit.creatureType ?? "").toLowerCase();
  if (
    type.includes("undead") ||
    type.includes("construct") ||
    type.includes("ooze") ||
    type.includes("plant") ||
    type.includes("vermin")
  ) {
    return true;
  }
  return false;
}

function isPerceivedByCaster(
  targetId: string,
  casterId: string,
  perception?: P6PerceptionContext,
): boolean {
  if (!perception) return true;
  if (targetId === casterId) return true;
  if (perception.perceivedCombatantIds instanceof Set) {
    return perception.perceivedCombatantIds.has(targetId);
  }
  return (perception.perceivedCombatantIds as readonly string[]).includes(targetId);
}

function defaultWillingness(actor: Combatant, target: Combatant, explicit?: boolean): boolean {
  if (explicit !== undefined) return explicit;
  return target.team === actor.team;
}

function findOpposingActiveEffectIds(target: Combatant, spec: P6SpellSpec): string[] {
  const opp = spec.numericEffect.countersAndDispelsSpellId;
  if (!opp) return [];
  const oppSpecId = `spell:${opp}`;
  return (target.activeEffects ?? [])
    .filter((e) => e.effectSpecId === oppSpecId)
    .map((e) => e.id);
}

/**
 * Calcula o limite máximo de alvos SRD 3.5 para a magia no NC efetivo:
 * - `single-creature`: 1
 * - `multi-creature` (`1/NC`): `cl`
 * - `multi-creature` (`rage`, `1/3 NC`): `Math.floor(cl / 3)` (exige `cl >= 3`)
 * - `cone-burst`: `null` (todas as criaturas no cone)
 */
export function computeP6MaxTargets(spec: P6SpellSpec, casterLevel: number): number | null {
  const cl = Math.max(1, Math.floor(casterLevel));
  if (spec.targeting.mode === "cone-burst") return null;
  if (spec.targeting.mode === "single-creature") return 1;
  const divisor = Math.max(1, spec.targeting.targetsPerClDivisor ?? 1);
  if (
    spec.targeting.minCasterLevelForOneTarget !== undefined &&
    cl < spec.targeting.minCasterLevelForOneTarget
  ) {
    return 0;
  }
  return Math.floor(cl / divisor);
}

/**
 * Coleta TODAS as criaturas vivas/não-mortas dentro do cone 3D SRD 3.5 de `crushing-despair` (30 pés / 9 m).
 *
 * REGRA SRD 3.5 INVIOLÁVEL:
 * - Jamais poupa aliados dentro do cone (exclui apenas o próprio conjurador na origem do cone).
 * - Respeita paredes/LoE, alcance 30 pés, footprint de criaturas grandes e abertura vertical ±45° em terreno 3D/voo.
 */
export function collectP6ConeTargets(
  state: CombatState,
  actor: Combatant,
  towardPos: Position,
  coneLengthFeet = 30,
  towardElevationFeet?: number,
): Combatant[] {
  const actorElev = combatantElevationFeet(state.map, actor);
  const focusElev = towardElevationFeet ?? actorElev;
  const anyAirborne = isCombatantAirborne(state.map, actor);
  const use3d = hasTerrain(state.map) || anyAirborne || towardElevationFeet !== undefined;

  const victims: Combatant[] = [];
  for (const unit of state.combatants) {
    if (unit.id === actor.id) continue;
    if (isDeadOrDestroyed(unit)) continue;

    const cells = footprintCells(unit.position, unit.size);
    const inHorizCone = cells.some((cell) =>
      inConeArea(actor.position, towardPos, cell, coneLengthFeet),
    );
    if (!inHorizCone) continue;

    if (combatDistanceFeet(state, actor, unit) > coneLengthFeet) continue;
    if (!hasCombatantLineOfEffect(state, actor, unit)) continue;

    if (use3d || isCombatantAirborne(state.map, unit)) {
      const unitElev = combatantElevationFeet(state.map, unit);
      const horizUnit = Math.hypot(
        (unit.position.x - actor.position.x) * 5,
        (unit.position.y - actor.position.y) * 5,
      );
      const horizFocus = Math.max(
        5,
        Math.hypot(
          (towardPos.x - actor.position.x) * 5,
          (towardPos.y - actor.position.y) * 5,
        ),
      );
      const expectedZ = actorElev + ((focusElev - actorElev) * horizUnit) / horizFocus;
      if (Math.abs(unitElev - expectedZ) > Math.max(5, horizUnit)) continue;
    }

    victims.push(unit);
  }

  // Ordem determinística estável para replay (distância crescente, depois ID).
  victims.sort((a, b) => {
    const distDiff = combatDistanceFeet(state, actor, a) - combatDistanceFeet(state, actor, b);
    if (distDiff !== 0) return distDiff;
    return a.id.localeCompare(b.id);
  });

  return victims;
}

function classifyPlannedTarget(
  state: CombatState,
  actor: Combatant,
  target: Combatant,
  spec: P6SpellSpec,
  saveDc: number,
  perceivedByCaster: boolean,
  willing: boolean,
): P6PlannedTarget {
  const distanceFeet = combatDistanceFeet(state, actor, target);
  const opposingIds = findOpposingActiveEffectIds(target, spec);
  const base: Omit<
    P6PlannedTarget,
    "status" | "reasonPt" | "requiresSrCheck" | "spellResistanceValue" | "requiresSave" | "willCounterDispelOpposing"
  > = {
    targetId: target.id,
    targetName: target.name,
    team: target.team,
    perceivedByCaster,
    willing,
    distanceFeet,
    existingOpposingEffectIds: opposingIds,
    ...(spec.save.type !== "none" ? { saveType: spec.save.type, saveDc } : {}),
  };

  if (hasAntimagicSuppressionAt(state, target)) {
    return {
      ...base,
      status: "suppressed-antimagic",
      reasonPt: `Campo Antimagia suprime ${spec.namePt} sobre ${target.name}.`,
      requiresSrCheck: false,
      spellResistanceValue: 0,
      requiresSave: false,
      willCounterDispelOpposing: false,
    };
  }

  if (spec.targeting.livingOnly && !isLivingCreature(target)) {
    return {
      ...base,
      status: "ineligible-non-living",
      reasonPt: `${spec.namePt} afeta apenas criaturas vivas.`,
      requiresSrCheck: false,
      spellResistanceValue: 0,
      requiresSave: false,
      willCounterDispelOpposing: false,
    };
  }

  if (spec.targeting.willingOnly && !willing) {
    return {
      ...base,
      status: "ineligible-unwilling",
      reasonPt: `${spec.namePt} exige criatura viva voluntária.`,
      requiresSrCheck: false,
      spellResistanceValue: 0,
      requiresSave: false,
      willCounterDispelOpposing: false,
    };
  }

  if (spec.descriptors.includes("mind-affecting") && isMindAffectingImmune(target)) {
    return {
      ...base,
      status: "immune-mind-affecting",
      reasonPt: `${target.name} é imune a efeitos que afetam a mente.`,
      requiresSrCheck: false,
      spellResistanceValue: 0,
      requiresSave: false,
      willCounterDispelOpposing: false,
    };
  }

  if (spec.targeting.requiresConScoreForBenefit && hasNoConScore(target)) {
    return {
      ...base,
      status: "no-con-score",
      reasonPt: `${target.name} não possui valor de Constituição e não recebe benefício de ${spec.namePt}.`,
      requiresSrCheck: false,
      spellResistanceValue: 0,
      requiresSave: false,
      willCounterDispelOpposing: false,
    };
  }

  if (hasSpellImmunityAgainst(target, spec.id)) {
    return {
      ...base,
      status: "immune-spell-immunity",
      reasonPt: `${target.name} possui Imunidade à Magia ativa contra ${spec.namePt}.`,
      requiresSrCheck: false,
      spellResistanceValue: 0,
      requiresSave: false,
      willCounterDispelOpposing: false,
    };
  }

  const srValue = effectiveSpellResistance(target);
  const isSelf = target.id === actor.id;
  // SRD 3.5: magia inofensiva sobre aliado voluntário ou próprio conjurador não exige teste de RM nem TR;
  // alvos involuntários ou magias hostis (como Desespero Esmagador) sempre testam RM e TR.
  // Para `rage` (SR: Sim, não marcado harmless no SRD, mas exige alvo voluntário): aliado voluntário com RM
  // precisaria baixar RM como ação padrão no SRD 3.5 estrito; portanto checamos RM se `srValue > 0 && !isSelf && !spec.spellResistance.harmless`.
  const requiresSrCheck =
    spec.spellResistance.applies &&
    srValue > 0 &&
    !isSelf &&
    !(spec.spellResistance.harmless && willing);

  const requiresSave =
    spec.save.type !== "none" &&
    (spec.save.effect === "negates" || (spec.save.effect === "harmless" && !willing));

  return {
    ...base,
    status: "eligible",
    requiresSrCheck,
    spellResistanceValue: srValue,
    requiresSave,
    willCounterDispelOpposing: opposingIds.length > 0,
  };
}

/**
 * Valida alcance, geometria, percepção, limite de alvos e dispersão 3D par-a-par (<= 30 pés)
 * para todas as 11 magias P6-BUFFS.
 */
export function resolveP6Targets(
  state: CombatState,
  actor: Combatant,
  spec: P6SpellSpec,
  targeting: P6TargetingRequest,
  casterLevel: number,
  saveDc: number,
): P6TargetingValidationResult {
  const cl = Math.max(1, Math.floor(casterLevel));
  const rangeFeet = computeSpellRangeFeet(spec.rangeSpec, spec.rangeSpec.baseFeet ?? 5, cl);
  const maxTargets = computeP6MaxTargets(spec, cl);

  if (
    targeting.perception &&
    (!targeting.perception.verifiedByHost || targeting.perception.viewerActorId !== actor.id)
  ) {
    return {
      ok: false,
      code: "UNPERCEIVED_TARGET",
      errorPt: P6_GENERIC_UNPERCEIVED_TARGET_ERROR,
    };
  }

  // Modo 1: Cone de 30 pés (`crushing-despair`)
  if (spec.targeting.mode === "cone-burst") {
    let towardPos: Position | undefined = targeting.focusPosition;
    let towardElev: number | undefined;

    if (!towardPos && targeting.targetId) {
      if (!isPerceivedByCaster(targeting.targetId, actor.id, targeting.perception)) {
        return {
          ok: false,
          code: "UNPERCEIVED_TARGET",
          errorPt: P6_GENERIC_UNPERCEIVED_TARGET_ERROR,
        };
      }
      const focusUnit = state.combatants.find((c) => c.id === targeting.targetId);
      if (!focusUnit || isDeadOrDestroyed(focusUnit)) {
        return {
          ok: false,
          code: "INVALID_CONE_DIRECTION",
          errorPt: "Direção ou alvo focal inválido para o cone.",
        };
      }
      towardPos = focusUnit.position;
      towardElev = combatantElevationFeet(state.map, focusUnit);
    }

    if (
      !towardPos ||
      (towardPos.x === actor.position.x && towardPos.y === actor.position.y)
    ) {
      return {
        ok: false,
        code: "INVALID_CONE_DIRECTION",
        errorPt: `${spec.namePt} exige uma direção distinta da posição do conjurador para o cone de 9 m.`,
      };
    }

    const coneTargets = collectP6ConeTargets(
      state,
      actor,
      towardPos,
      spec.targeting.coneLengthFeet ?? 30,
      towardElev,
    );

    const planned = coneTargets.map((unit) => {
      const perceived = isPerceivedByCaster(unit.id, actor.id, targeting.perception);
      // Cone ofensivo: ninguém é voluntário por padrão para receber penalidade (mesmo aliados).
      const willing = targeting.willingByTargetId?.[unit.id] ?? false;
      return classifyPlannedTarget(state, actor, unit, spec, saveDc, perceived, willing);
    });

    return {
      ok: true,
      rangeFeet,
      maxTargets: null,
      targets: planned,
    };
  }

  // Modos 2 & 3: Alvo único (`heroism-greater`, `virtue`) ou multi-alvo (`*-mass`, `good-hope`, `rage`)
  const rawIds =
    targeting.targetIds !== undefined
      ? [...targeting.targetIds]
      : targeting.targetId
        ? [targeting.targetId]
        : [];

  if (rawIds.length === 0) {
    return {
      ok: false,
      code: "INVALID_TARGETS",
      errorPt: `Selecione ao menos um alvo válido para ${spec.namePt}.`,
    };
  }

  const unique = new Set(rawIds);
  if (unique.size !== rawIds.length) {
    return {
      ok: false,
      code: "DUPLICATE_TARGET",
      errorPt: `${spec.namePt} não permite selecionar o mesmo alvo mais de uma vez.`,
    };
  }

  if (maxTargets !== null && rawIds.length > maxTargets) {
    return {
      ok: false,
      code: "TOO_MANY_TARGETS",
      errorPt:
        maxTargets === 0
          ? `${spec.namePt} exige nível de conjurador mínimo ${spec.targeting.minCasterLevelForOneTarget ?? 3} para afetar ao menos 1 alvo.`
          : `${spec.namePt} permite no máximo ${maxTargets} alvo${maxTargets > 1 ? "s" : ""} no NC ${cl}.`,
    };
  }

  const resolvedUnits: Combatant[] = [];
  for (const id of rawIds) {
    // Percepção checada ANTES de consultar existência/estado para impedir oráculo de alvos ocultos.
    if (!isPerceivedByCaster(id, actor.id, targeting.perception)) {
      return {
        ok: false,
        code: "UNPERCEIVED_TARGET",
        errorPt: P6_GENERIC_UNPERCEIVED_TARGET_ERROR,
      };
    }
    const unit = state.combatants.find((c) => c.id === id);
    if (!unit || isDeadOrDestroyed(unit)) {
      return {
        ok: false,
        code: "INVALID_TARGETS",
        errorPt: P6_GENERIC_UNPERCEIVED_TARGET_ERROR,
      };
    }

    const dist = combatDistanceFeet(state, actor, unit);
    if (dist > rangeFeet) {
      return {
        ok: false,
        code: "OUT_OF_RANGE",
        errorPt: `${unit.name} está fora do alcance de ${spec.namePt} (${dist} pés > ${rangeFeet} pés).`,
      };
    }

    if (
      unit.id !== actor.id &&
      (!hasCombatantLineOfSight(state, actor, unit) ||
        !hasCombatantLineOfEffect(state, actor, unit))
    ) {
      return {
        ok: false,
        code: "NO_LINE_OF_SIGHT_OR_EFFECT",
        errorPt: `Sem linha de visão/efeito até ${unit.name}.`,
      };
    }

    // Validação explícita de elegibilidade estrita em seleção direta para `rage` (exige criatura viva voluntária)
    const willing = defaultWillingness(actor, unit, targeting.willingByTargetId?.[unit.id]);
    if (spec.targeting.willingOnly && !willing) {
      return {
        ok: false,
        code: "INELIGIBLE_TARGET",
        errorPt: `${spec.namePt} só pode ter como alvo criaturas voluntárias (${unit.name} não é voluntário).`,
      };
    }
    if (spec.targeting.livingOnly && !isLivingCreature(unit)) {
      return {
        ok: false,
        code: "INELIGIBLE_TARGET",
        errorPt: `${spec.namePt} afeta apenas criaturas vivas (${unit.name} não é viva).`,
      };
    }

    resolvedUnits.push(unit);
  }

  // Validação par-a-par <= 30 pés (9 m) entre TODOS os pares selecionados (reusando P1B)
  if (spec.targeting.maxPairwiseSpreadFeet && resolvedUnits.length > 1) {
    const spreadErr = validateMultiTargetPairwiseSpread(
      state,
      resolvedUnits,
      spec.targeting.maxPairwiseSpreadFeet,
    );
    if (spreadErr) {
      return { ok: false, code: "SPREAD_EXCEEDED", errorPt: spreadErr };
    }
  }

  const planned = resolvedUnits.map((unit) => {
    const willing = defaultWillingness(actor, unit, targeting.willingByTargetId?.[unit.id]);
    return classifyPlannedTarget(state, actor, unit, spec, saveDc, true, willing);
  });

  return {
    ok: true,
    rangeFeet,
    maxTargets,
    targets: planned,
  };
}
