import { sizeFootprintSquares } from "../character";
import {
  addCondition,
  canAct,
  hasCondition,
  isOutOfFight,
} from "../conditions";
import { applyReflexDamageWithEvasion, effectiveSaveBreakdown, resolveSavingThrow } from "../checks";
import { enqueuePendingRoll, shouldPromptInteractiveRollForCombatant } from "../interactive-rolls/core";
import { saveBannerText } from "../interactive-rolls/combat-runtime";
import { fallImpactDice, fallImpactProjection, fallImpactReflexDc, isSmallerImpactTarget } from "./fall-impact";
import { parseDice, rollDice, rollDie, type Rng } from "../dice";
import { keyOf } from "../grid";
import {
  FLIGHT_STEP_FEET,
  buildFlightSearchContext,
  canAirborneFiveFootStep,
  canCombatantFly,
  combatantRelativeAltitudeFeet,
  computeFlightFallDamageDice,
  evaluateFlightStep,
  findFlightPath,
  getBestFlightCapability,
  halfFeetToGridFeet,
  hasAntimagicSuppressionAt,
  hasFeatherFallActive,
  initialFlightTrackState,
  normalizeHeading45,
  reachableFlightCellsAtElevation,
  resolveFlightCapabilities,
  resolveSafeLandingCell,
  validateFlightPath,
  type EffectiveFlightProfile,
  type FlightTrackState,
  type ValidatedFlightPath,
} from "../flight";
import {
  ceilingAt,
  combatantElevationFeet,
  elevationAt,
  hasTerrain,
  isCombatantAirborne,
  verticalSpaceFeet,
} from "../terrain";
import type {
  ActiveEffect,
  CombatAction,
  CombatEvent,
  CombatRuleVersion,
  CombatState,
  Combatant,
  DieRoll,
  Position3D,
} from "../types";
import {
  analyzeFlightPathAoo,
  type FlightSquarePreview,
  type MovementThreatSpec,
} from "./movement-preview";

export interface FlightRuntimeHooks {
  log: (state: CombatState, event: CombatEvent) => void;
  hurt: (
    state: CombatState,
    target: Combatant,
    amount: number,
    opts?: { ignoreDr?: boolean; damageType?: "bludgeoning" },
  ) => number;
  checkEnd: (state: CombatState) => void;
  effectiveRulesVersion: (state: Pick<CombatState, "rulesVersion">) => CombatRuleVersion;
  isChecksV3: (state: Pick<CombatState, "rulesVersion">) => boolean;
  isSlowed: (c: Combatant) => boolean;
  effectiveSpeedFeet: (c: Combatant) => number;
  hasActiveHold: (state: CombatState, actorId: string) => boolean;
  formatMeters: (feet: number) => string;
}

function diceFromRolls(sides: number, rolls: number[]): DieRoll[] {
  return rolls.map((value) => ({ sides, value }));
}

/**
 * Converte pés já gastos em deslocamento terrestre para equivalente proporcional no orçamento de voo,
 * garantindo que alternar entre andar e voar nunca conceda deslocamento gratuito.
 */
function equivalentMovedFeetForFlight(
  actor: Combatant,
  landSpeed: number,
  flySpeed: number,
): number {
  const moved = actor.movedFeet ?? 0;
  if (moved <= 0) return 0;
  // Se já está em voo neste turno (inclusive subida/descida puramente vertical),
  // `movedFeet` já está contabilizado na escala de voo.
  if (
    (actor.flight && actor.flight.mode !== "grounded") ||
    (actor.flight?.forwardMovedThisTurnFeet ?? 0) > 0
  ) {
    return moved;
  }
  if (landSpeed <= 0 || flySpeed <= landSpeed) return moved;
  return Math.ceil(((moved / landSpeed) * flySpeed) / 5) * 5;
}

export function remainingFlyFeet(
  state: Pick<CombatState, "map" | "combatants">,
  actor: Combatant,
  opts?: { effectiveLandSpeed?: number },
): number {
  if (actor.usedFullRound || actor.fiveFootStepUsed || actor.swapSpentMove) return 0;
  if (
    hasCondition(actor, "engulfed") ||
    hasCondition(actor, "pinned") ||
    hasCondition(actor, "prone") ||
    hasCondition(actor, "disabled") ||
    Boolean(actor.restraint)
  ) {
    return 0;
  }
  const inAntimagic = hasAntimagicSuppressionAt(state, actor);
  if (!canCombatantFly(actor, { inAntimagic })) return 0;
  const profile = getBestFlightCapability(actor, { inAntimagic });
  if (!profile) return 0;

  const flySpeed = profile.effectiveSpeedFeet;
  const landSpeed = opts?.effectiveLandSpeed ?? actor.speed;
  const moved = equivalentMovedFeetForFlight(actor, landSpeed, flySpeed);
  const slowed = (actor.activeEffects ?? []).some((e) => e.slowed);

  if (slowed || hasCondition(actor, "staggered")) {
    if (actor.usedStandard || (actor.movedFeet ?? 0) > 0) return 0;
    return flySpeed;
  }
  if (actor.usedStandard) {
    if (actor.moveLockedAfterStandard) return 0;
    if (actor.standardSpentByMove) return Math.max(0, flySpeed * 2 - moved);
    return Math.max(0, flySpeed - moved);
  }
  return Math.max(0, flySpeed * 2 - moved);
}

export function flightMoveActionRemainingFeet(
  state: Pick<CombatState, "map" | "combatants">,
  actor: Combatant,
  opts?: { effectiveLandSpeed?: number },
): number {
  const total = remainingFlyFeet(state, actor, opts);
  if (total <= 0) return 0;
  if (actor.usedStandard) return total;
  const inAntimagic = hasAntimagicSuppressionAt(state, actor);
  const profile = getBestFlightCapability(actor, { inAntimagic });
  if (!profile) return 0;
  const flySpeed = profile.effectiveSpeedFeet;
  const landSpeed = opts?.effectiveLandSpeed ?? actor.speed;
  const moved = equivalentMovedFeetForFlight(actor, landSpeed, flySpeed);
  return Math.max(0, flySpeed - moved);
}

export function spendFlightBudget(
  actor: Combatant,
  costFeet: number,
  flySpeed: number,
  landSpeed: number,
  isSlowedActor: boolean,
): void {
  const prevEquivalent = equivalentMovedFeetForFlight(actor, landSpeed, flySpeed);
  actor.movedFeet = prevEquivalent + costFeet;
  actor.movedThisTurn = true;
  actor.attackSequence = undefined;
  if (isSlowedActor || hasCondition(actor, "staggered")) {
    actor.usedStandard = true;
    actor.moveLockedAfterStandard = true;
  } else if (!actor.usedStandard && actor.movedFeet > flySpeed) {
    actor.usedStandard = true;
    actor.standardSpentByMove = true;
  }
  const maxTotal = actor.usedStandard
    ? actor.standardSpentByMove
      ? flySpeed * 2
      : flySpeed
    : flySpeed * 2;
  actor.usedMove = maxTotal - actor.movedFeet < 5;
}

export interface ValidatedFlightActionResult {
  ok: true;
  profile: EffectiveFlightProfile;
  validated: ValidatedFlightPath;
  intent: "takeoff" | "fly" | "land" | "hover";
  singleMoveCapFeet: number;
}

export function validateFlightActionRequest(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  hooks: Pick<FlightRuntimeHooks, "effectiveSpeedFeet" | "hasActiveHold">,
): ValidatedFlightActionResult | { ok: false; error: string } {
  if (action.type !== "fly") return { ok: false, error: "Tipo de ação inválido para voo." };
  if (hooks.hasActiveHold(state, actor.id)) {
    return { ok: false, error: "Não é possível voar enquanto estiver em um vínculo de agarrar." };
  }
  if (hasCondition(actor, "prone")) {
    return { ok: false, error: "Levante-se antes de decolar." };
  }
  if (hasCondition(actor, "disabled") || actor.usedFullRound) {
    return { ok: false, error: "Sem ação de movimento disponível para voar." };
  }
  if (
    action.expectedRevision &&
    hasTerrain(state.map) &&
    action.expectedRevision !== state.map.terrainLayout.revision
  ) {
    return { ok: false, error: "Revisão de terreno divergente." };
  }

  const inAntimagic = hasAntimagicSuppressionAt(state, actor);
  if (!canCombatantFly(actor, { inAntimagic })) {
    return {
      ok: false,
      error: inAntimagic
        ? "Voo mágico suprimido por Campo Antimagia."
        : `${actor.name} não possui capacidade de voo ativa.`,
    };
  }
  const profile = getBestFlightCapability(actor, { inAntimagic });
  if (!profile) return { ok: false, error: "Sem fonte de voo ativa." };

  const landSpeed = hooks.effectiveSpeedFeet(actor);
  const remaining = remainingFlyFeet(state, actor, { effectiveLandSpeed: landSpeed });
  const singleMoveCapFeet = Math.min(remaining, profile.effectiveSpeedFeet);

  const startElev = combatantElevationFeet(state.map, actor);
  const wasAirborne = isCombatantAirborne(state.map, actor);

  let validated: ValidatedFlightPath | null = null;
  if (action.flightPath && action.flightPath.length > 0) {
    const res = validateFlightPath(state, actor, profile, action.flightPath, singleMoveCapFeet, {
      targetHeadingDeg: action.flightHeadingDeg,
    });
    if (!res.ok) return { ok: false, error: res.reason };
    validated = res;
  } else {
    const destPos = action.destination ?? actor.position;
    const destElev =
      action.destinationElevationFeet !== undefined
        ? action.destinationElevationFeet
        : startElev;
    if (!Number.isInteger(destElev) || destElev < 0) {
      return { ok: false, error: "Altitude de destino inválida." };
    }
    const goal: Position3D = { x: destPos.x, y: destPos.y, elevationFeet: destElev };
    if (
      goal.x === actor.position.x &&
      goal.y === actor.position.y &&
      goal.elevationFeet === startElev
    ) {
      const hoverRes = validateFlightPath(state, actor, profile, [goal], singleMoveCapFeet, {
        targetHeadingDeg: action.flightHeadingDeg,
      });
      if (!hoverRes.ok) return { ok: false, error: hoverRes.reason };
      validated = hoverRes;
    } else {
      if (singleMoveCapFeet < 5) {
        return { ok: false, error: "Deslocamento de voo insuficiente neste turno." };
      }
      validated = findFlightPath(state, actor, profile, goal, singleMoveCapFeet);
      if (!validated) {
        return {
          ok: false,
          error: "Trajeto aéreo ilegal para o orçamento, teto, obstáculos ou manobrabilidade atual.",
        };
      }
    }
  }

  const end = validated.path[validated.path.length - 1]!;
  const intent: "takeoff" | "fly" | "land" | "hover" =
    action.flightIntent ??
    (validated.groundedAtEnd && wasAirborne
      ? "land"
      : !wasAirborne && !validated.groundedAtEnd
        ? "takeoff"
        : validated.path.length === 1 && end.elevationFeet === startElev
          ? "hover"
          : "fly");

  return {
    ok: true,
    profile,
    validated,
    intent,
    singleMoveCapFeet,
  };
}

export function applyFlightStateAfterPath(
  state: CombatState,
  actor: Combatant,
  profile: EffectiveFlightProfile,
  validated: ValidatedFlightPath,
  opts?: { interruptedAtStep?: number },
): void {
  const endIndex =
    opts?.interruptedAtStep !== undefined
      ? Math.max(0, Math.min(validated.path.length - 1, opts.interruptedAtStep))
      : validated.path.length - 1;
  const end = validated.path[endIndex]!;
  actor.position = { x: end.x, y: end.y };
  actor.facing = validated.finalState.headingDeg;

  const surfElev = elevationAt(state.map, end);
  if (end.elevationFeet <= surfElev) {
    actor.flight = undefined;
  } else {
    actor.flight = {
      schemaVersion: 1,
      mode: "flying",
      elevationFeet: end.elevationFeet,
      headingDeg: normalizeHeading45(validated.finalState.headingDeg),
      sourceKind: profile.capability.sourceKind,
      sourceId: profile.capability.sourceId,
      forwardMovedThisTurnFeet: validated.finalState.forwardMovedFeet,
      levelFeetSinceDescent: validated.finalState.levelFeetSinceDescent,
      straightFeetSinceTurn: validated.finalState.straightFeetSinceTurn,
      ...(validated.finalState.needsLevelBeforeAscent ? { needsLevelBeforeAscent: true } : {}),
      ...(hasFeatherFallActive(actor) ? { featherFallActive: true } : {}),
    };
  }
}

/**
 * Resolve queda aérea determinística (estol, perda de fonte de voo, Campo Antimagia ou incapacitação).
 * SRD 3.5: 150 pés na 1ª rodada de queda (300 pés em falha de recuperação); 1d6/10 pés (máx. 20d6);
 * com Queda Suave (Feather Fall), desce 60 pés/rodada sem dano e aterrissa em pé.
 */
export function resolveFlightFall(
  state: CombatState,
  unit: Combatant,
  rng: Rng,
  hooks: FlightRuntimeHooks,
  opts: {
    reasonPt: string;
    maxDropFeet?: number;
    allowStallRecovery?: boolean;
  },
): void {
  const fromElev = combatantElevationFeet(state.map, unit);
  const surfBelow = elevationAt(state.map, unit.position);
  if (fromElev <= surfBelow) {
    unit.flight = undefined;
    return;
  }

  const fromPos = { ...unit.position };
  const featherFall = hasFeatherFallActive(unit);

  if (featherFall) {
    const dropFeet = Math.min(fromElev - surfBelow, 60);
    const nextElev = fromElev - dropFeet;
    if (nextElev <= surfBelow) {
      const landing = resolveSafeLandingCell(state, unit, unit.position) ?? {
        position: fromPos,
        elevationFeet: surfBelow,
      };
      const flightPath: Position3D[] = [
        { x: fromPos.x, y: fromPos.y, elevationFeet: fromElev },
        { x: landing.position.x, y: landing.position.y, elevationFeet: landing.elevationFeet },
      ];
      unit.position = { ...landing.position };
      unit.flight = undefined;
      state.lastMove = {
        actorId: unit.id,
        path: [fromPos, { ...landing.position }],
        flightPath,
        tag: "fall",
      };
      hooks.log(state, {
        type: "fly-descent",
        actorId: unit.id,
        fromElevationFeet: fromElev,
        elevationFeet: landing.elevationFeet,
        path: [fromPos, { ...landing.position }],
        flightPath,
        tag: "fall",
        message: `${unit.name} desce suavemente (${opts.reasonPt}) sob Queda Suave até o solo sem sofrer dano.`,
      });
      return;
    }
    const flightPath: Position3D[] = [
      { x: fromPos.x, y: fromPos.y, elevationFeet: fromElev },
      { x: fromPos.x, y: fromPos.y, elevationFeet: nextElev },
    ];
    unit.flight = {
      schemaVersion: 1,
      mode: "gentle-descent",
      elevationFeet: nextElev,
      headingDeg: normalizeHeading45(unit.flight?.headingDeg ?? unit.facing),
      forwardMovedThisTurnFeet: 0,
      levelFeetSinceDescent: 0,
      straightFeetSinceTurn: 0,
      featherFallActive: true,
      gentleDescentRoundsRemaining: Math.max(1, Math.ceil((nextElev - surfBelow) / 60)),
    };
    state.lastMove = { actorId: unit.id, path: [fromPos, fromPos], flightPath, tag: "fall" };
    hooks.log(state, {
      type: "fly-descent",
      actorId: unit.id,
      fromElevationFeet: fromElev,
      elevationFeet: nextElev,
      flightPath,
      tag: "fall",
      message: `${unit.name} desce suavemente sob Queda Suave para ${hooks.formatMeters(nextElev)} (${opts.reasonPt}).`,
    });
    return;
  }

  const maxDrop = opts.maxDropFeet ?? 150;
  const legalLanding = resolveSafeLandingCell(state, unit, unit.position);
  const landing = legalLanding ?? {
    position: fromPos,
    elevationFeet: surfBelow,
  };
  // Resolve impact only where the original vertical column is legal and a
  // nearby legal accommodation on the same surface exists. Never target the
  // units from a lateral fallback square or fabricate a collision.
  const impact = state.fallImpactEnabled === true && legalLanding
    && Math.max(Math.abs(landing.position.x - fromPos.x), Math.abs(landing.position.y - fromPos.y))
      <= sizeFootprintSquares(unit.size) + 1
    && landing.elevationFeet === surfBelow
    ? fallImpactProjection(state, unit, fromPos, fromElev)
    : null;
  if (state.fallImpactEnabled === true && !legalLanding) {
    // A forced landing in a completely occupied map must not stack live tokens.
    // Preserve the last airborne volume and let the GM resolve space manually.
    unit.flight = {
      schemaVersion: 1, mode: "stalled", elevationFeet: fromElev,
      headingDeg: normalizeHeading45(unit.flight?.headingDeg ?? unit.facing),
      forwardMovedThisTurnFeet: 0, levelFeetSinceDescent: 0, straightFeetSinceTurn: 0,
      stalledPendingRecovery: false,
    };
    hooks.log(state, {
      type: "info", actorId: unit.id, manualAdjudication: true,
      message: "Queda sem espaço de pouso: arbitragem necessária; nenhum impacto aplicado.",
    });
    return;
  }
  const totalHeight = Math.max(0, fromElev - landing.elevationFeet);

  if (totalHeight > maxDrop && opts.allowStallRecovery) {
    // Queda parcial em altura muito elevada: desce `maxDrop` pés e permite teste de Reflexos CD 20 na próxima rodada.
    const nextElev = fromElev - maxDrop;
    const flightPath: Position3D[] = [
      { x: fromPos.x, y: fromPos.y, elevationFeet: fromElev },
      { x: fromPos.x, y: fromPos.y, elevationFeet: nextElev },
    ];
    unit.flight = {
      schemaVersion: 1,
      mode: "stalled",
      elevationFeet: nextElev,
      headingDeg: normalizeHeading45(unit.flight?.headingDeg ?? unit.facing),
      sourceKind: unit.flight?.sourceKind,
      sourceId: unit.flight?.sourceId,
      forwardMovedThisTurnFeet: 0,
      levelFeetSinceDescent: 0,
      straightFeetSinceTurn: 0,
      stalledPendingRecovery: true,
    };
    state.lastMove = { actorId: unit.id, path: [fromPos, fromPos], flightPath, tag: "fall" };
    hooks.log(state, {
      type: "fly-stall",
      actorId: unit.id,
      fromElevationFeet: fromElev,
      elevationFeet: nextElev,
      flightPath,
      tag: "fall",
      message: `${unit.name} entra em estol (${opts.reasonPt}) e despenca ${hooks.formatMeters(maxDrop)} até ${hooks.formatMeters(nextElev)} (Reflexos CD 20 no próximo turno para recuperar).`,
    });
    return;
  }

  const flightPath: Position3D[] = [
    { x: fromPos.x, y: fromPos.y, elevationFeet: fromElev },
    { x: landing.position.x, y: landing.position.y, elevationFeet: landing.elevationFeet },
  ];
  unit.position = { ...landing.position };
  unit.flight = undefined;
  state.lastMove = {
    actorId: unit.id,
    path: [fromPos, { ...landing.position }],
    flightPath,
    tag: "fall",
  };

  // Capture the body before hurt can revert a dead transformation.
  const impactSize = unit.size;
  const impactName = unit.name;
  const diceCount = computeFlightFallDamageDice(totalHeight);
  if (diceCount > 0) {
    const expr = `${diceCount}d6`;
    const parsed = parseDice(expr);
    const rolled = rollDice(rng, expr);
    const dice = diceFromRolls(parsed.sides, rolled.rolls);
    const dealt = hooks.hurt(state, unit, rolled.total, { ignoreDr: true });
    if (!hasCondition(unit, "dead")) {
      addCondition(unit, "prone");
    }
    hooks.log(state, {
      type: "fall",
      actorId: unit.id,
      dice,
      total: rolled.total,
      dealt,
      fromElevationFeet: fromElev,
      elevationFeet: landing.elevationFeet,
      path: [fromPos, { ...landing.position }],
      flightPath,
      tag: "fall",
      message: `${unit.name} cai de ${hooks.formatMeters(fromElev)} (${opts.reasonPt}) e sofre ${dealt} de dano de queda (${diceCount}d6), ficando caído.`,
    });
    if (impact) {
      const impactCount = fallImpactDice(fromElev - impact.ground, impactSize);
      for (const victim of impact.targets) {
        if (hasCondition(victim, "dead") || victim.incorporeal) continue;
        const dc = fallImpactReflexDc(impactSize, victim.size);
        if (state.interactiveRolls?.enabled && shouldPromptInteractiveRollForCombatant(state, victim)) {
          const bd = effectiveSaveBreakdown(victim, "ref", {
            source: "ability",
            sourceLabel: "Impacto de queda (regra opcional DVinte)",
            evasionEligible: true,
          });
          const banner = saveBannerText("ref", "Impacto de queda", "ability");
          enqueuePendingRoll(state.interactiveRolls, {
            kind: "save",
            subkind: "fall-impact",
            actor: victim,
            dieSides: 20,
            bonus: bd.total,
            modifiers: bd.modifiers,
            dc,
            saveType: "ref",
            sourceActorId: unit.id,
            sourceActorName: unit.name,
            title: banner.title,
            narrative: `${impactName} cai em sua direção! Role Reflexos para desviar.`,
            tooltip: banner.tooltip,
            continuation: {
              kind: "fall-impact-save",
              fallingActorId: unit.id,
              victimId: victim.id,
              dc,
              impactDiceCount: impactCount,
              rulesVersion: hooks.effectiveRulesVersion(state),
            },
          });
          continue;
        }
        const save = resolveSavingThrow(rng, victim, "ref", dc,
          { source: "ability", sourceLabel: "Impacto de queda (regra opcional DVinte)", evasionEligible: true },
          { actorId: victim.id, naturalAuto: hooks.isChecksV3(state), dynamic: hooks.isChecksV3(state), rulesVersion: hooks.effectiveRulesVersion(state) });
        hooks.log(state, {
          type: "save", actorId: victim.id, targetId: victim.id, saveType: "ref",
          dice: save.outcome.dice, bonus: save.bonus, dc, total: save.total,
          modifiers: save.outcome.modifiers, natural: save.natural, check: save.outcome,
          message: `${victim.name} ${save.passed ? "supera" : "falha em"} Reflexos contra impacto (CD ${dc}).`,
        });
        const rolledImpact = rollDice(rng, `${impactCount}d6`);
        const reduced = applyReflexDamageWithEvasion(rolledImpact.total, save.passed, victim);
        const dealtImpact = hooks.hurt(state, victim, reduced.damage, { damageType: "bludgeoning" });
        if (!save.passed && !hasCondition(victim, "dead") && isSmallerImpactTarget(impactSize, victim.size)) {
          addCondition(victim, "prone");
        }
        hooks.log(state, {
          type: "fall-impact", actorId: unit.id, targetId: victim.id,
          dice: diceFromRolls(6, rolledImpact.rolls), total: rolledImpact.total, dealt: dealtImpact,
          fromElevationFeet: fromElev, elevationFeet: impact.ground,
          tag: "fall-impact",
          message: `${impactName}: impacto de queda opcional sobre ${victim.name}, ${dealtImpact} de dano contundente (${impactCount}d6${reduced.evasionApplied ? ", Evasão" : save.passed ? ", Reflexos metade" : ""}).`,
        });
      }
    }
    hooks.checkEnd(state);
  } else {
    // SRD 3.5: queda abaixo de 3 m (10 pés) não causa dano (0d6) e não derruba a criatura caída (prone).
    hooks.log(state, {
      type: "fall",
      actorId: unit.id,
      fromElevationFeet: fromElev,
      elevationFeet: landing.elevationFeet,
      path: [fromPos, { ...landing.position }],
      flightPath,
      tag: "fall",
      message: `${unit.name} desce ao solo de ${hooks.formatMeters(fromElev)} (${opts.reasonPt}) sem sofrer dano de queda.`,
    });
  }
}

/**
 * Descenso controlado SRD 3.5 da magia Voo ao expirar ou ser dissipada (NÃO em Campo Antimagia):
 * flutua para baixo 60 pés/rodada por 1d6 rodadas; se alcançar o solo, pousa em segurança.
 */
export function triggerGentleDescent(
  state: CombatState,
  unit: Combatant,
  rng: Rng,
  hooks: FlightRuntimeHooks,
  reasonPt: string,
): void {
  const fromElev = combatantElevationFeet(state.map, unit);
  const surfBelow = elevationAt(state.map, unit.position);
  if (fromElev <= surfBelow) {
    unit.flight = undefined;
    return;
  }
  const rounds = rollDie(rng, 6);
  const fromPos = { ...unit.position };
  const dropFeet = Math.min(fromElev - surfBelow, 60);
  const nextElev = fromElev - dropFeet;
  const remainingAfter = rounds - 1;

  if (nextElev <= surfBelow) {
    const landing = resolveSafeLandingCell(state, unit, unit.position) ?? {
      position: fromPos,
      elevationFeet: surfBelow,
    };
    const flightPath: Position3D[] = [
      { x: fromPos.x, y: fromPos.y, elevationFeet: fromElev },
      { x: landing.position.x, y: landing.position.y, elevationFeet: landing.elevationFeet },
    ];
    unit.position = { ...landing.position };
    unit.flight = undefined;
    state.lastMove = {
      actorId: unit.id,
      path: [fromPos, { ...landing.position }],
      flightPath,
      tag: "fly",
    };
    hooks.log(state, {
      type: "fly-descent",
      actorId: unit.id,
      dice: [{ sides: 6, value: rounds }],
      total: rounds,
      fromElevationFeet: fromElev,
      elevationFeet: landing.elevationFeet,
      path: [fromPos, { ...landing.position }],
      flightPath,
      tag: "fly",
      message: `${unit.name} inicia descenso suave (${reasonPt}, 1d6=${rounds} rod. a 18 m/rod.) e pousa com segurança no solo.`,
    });
    return;
  }

  const flightPath: Position3D[] = [
    { x: fromPos.x, y: fromPos.y, elevationFeet: fromElev },
    { x: fromPos.x, y: fromPos.y, elevationFeet: nextElev },
  ];
  unit.flight = {
    schemaVersion: 1,
    mode: "gentle-descent",
    elevationFeet: nextElev,
    headingDeg: normalizeHeading45(unit.flight?.headingDeg ?? unit.facing),
    forwardMovedThisTurnFeet: 0,
    levelFeetSinceDescent: 0,
    straightFeetSinceTurn: 0,
    gentleDescentRoundsRemaining: remainingAfter,
  };
  state.lastMove = { actorId: unit.id, path: [fromPos, fromPos], flightPath, tag: "fly" };
  hooks.log(state, {
    type: "fly-descent",
    actorId: unit.id,
    dice: [{ sides: 6, value: rounds }],
    total: rounds,
    fromElevationFeet: fromElev,
    elevationFeet: nextElev,
    flightPath,
    tag: "fly",
    message: `${unit.name} inicia descenso suave (${reasonPt}, 1d6=${rounds} rod.), descendo para ${hooks.formatMeters(nextElev)}.`,
  });

  if (remainingAfter <= 0) {
    resolveFlightFall(state, unit, rng, hooks, {
      reasonPt: "fim do descenso suave de Voo",
    });
  }
}

export function handleFlightEffectsRemoved(
  state: CombatState,
  unit: Combatant,
  removedEffects: readonly ActiveEffect[],
  rng: Rng,
  hooks: FlightRuntimeHooks,
  reason: "expired" | "dispelled",
): void {
  if (!isCombatantAirborne(state.map, unit)) return;
  if (unit.flight?.gmManualOverride) return;
  const removedFlight = removedEffects.filter((e) => Boolean(e.grantsFlight));
  if (removedFlight.length === 0) return;

  const inAntimagic = hasAntimagicSuppressionAt(state, unit);
  const remainingCaps = resolveFlightCapabilities(unit, { inAntimagic });
  if (remainingCaps.length > 0) return;

  const hasGentle = removedFlight.some((e) => Boolean(e.grantsFlight?.gentleDescentOnEnd));
  const label = reason === "dispelled" ? "efeito de voo dissipado" : "efeito de voo expirou";
  if (hasGentle && !inAntimagic) {
    triggerGentleDescent(state, unit, rng, hooks, label);
  } else {
    resolveFlightFall(state, unit, rng, hooks, { reasonPt: label });
  }
}

/**
 * Reavalia todos os combatentes aéreos contra Campos Antimagia ativos (SRD 3.5:
 * Campo Antimagia nega imediatamente voo mágico/sobrenatural SEM descenso suave!).
 */
export function reconcileAntimagicFlightSuppression(
  state: CombatState,
  rng: Rng,
  hooks: FlightRuntimeHooks,
): void {
  for (const unit of state.combatants) {
    if (!isCombatantAirborne(state.map, unit)) continue;
    if (unit.flight?.gmManualOverride) continue;
    if (!hasAntimagicSuppressionAt(state, unit)) continue;
    const stillCanFly = resolveFlightCapabilities(unit, { inAntimagic: true }).length > 0;
    if (stillCanFly) continue;
    resolveFlightFall(state, unit, rng, hooks, {
      reasonPt: "voo mágico anulado por Campo Antimagia",
    });
  }
}

/**
 * Reavalia se um combatente aéreo perdeu sustentação após dano, morte, paralisia,
 * atordoamento, sono ou reversão de Forma Selvagem/Metamorfose.
 */
export function reconcileAirborneAfterStateChange(
  state: CombatState,
  unit: Combatant,
  rng: Rng,
  hooks: FlightRuntimeHooks,
  reasonPt: string,
): void {
  if (!isCombatantAirborne(state.map, unit)) return;
  if (unit.flight?.gmManualOverride) return;

  const inAntimagic = hasAntimagicSuppressionAt(state, unit);
  const profile = getBestFlightCapability(unit, { inAntimagic });
  if (!profile) {
    resolveFlightFall(state, unit, rng, hooks, { reasonPt });
    return;
  }

  // Morto/inconsciente/petrificado cai imediatamente; paralisado/atordoado/dormindo sem voo mágico que paire cai.
  const deadOrHelpless =
    hasCondition(unit, "dead") ||
    unit.hp <= -10 ||
    hasCondition(unit, "petrified") ||
    hasCondition(unit, "unconscious") ||
    hasCondition(unit, "dying") ||
    hasCondition(unit, "sleeping");

  if (deadOrHelpless) {
    resolveFlightFall(state, unit, rng, hooks, { reasonPt });
    return;
  }

  const incapacitated =
    hasCondition(unit, "paralyzed") ||
    hasCondition(unit, "stunned") ||
    hasCondition(unit, "helpless");

  if (incapacitated && (!profile.canHover || profile.capability.sourceKind === "natural" || profile.capability.sourceKind === "transformation")) {
    resolveFlightFall(state, unit, rng, hooks, { reasonPt, allowStallRecovery: false });
  }
}

/**
 * Processa início de turno aéreo:
 * - Reseta `forwardMovedThisTurnFeet` de combatentes em voo.
 * - Avança descenso controlado (60 pés/rodada).
 * - Resolve teste de Reflexos CD 20 para recuperação de estol pendente.
 */
export function tickStartOfTurnFlight(
  state: CombatState,
  actor: Combatant,
  rng: Rng,
  hooks: FlightRuntimeHooks,
): { consumedTurn: boolean } {
  if (!isCombatantAirborne(state.map, actor) || !actor.flight) {
    return { consumedTurn: false };
  }

  if (actor.flight.mode === "gentle-descent") {
    const fromElev = actor.flight.elevationFeet;
    const surfBelow = elevationAt(state.map, actor.position);
    const fromPos = { ...actor.position };
    const dropFeet = Math.min(fromElev - surfBelow, 60);
    const nextElev = fromElev - dropFeet;
    const remaining = Math.max(0, (actor.flight.gentleDescentRoundsRemaining ?? 1) - 1);

    if (nextElev <= surfBelow) {
      const landing = resolveSafeLandingCell(state, actor, actor.position) ?? {
        position: fromPos,
        elevationFeet: surfBelow,
      };
      const flightPath: Position3D[] = [
        { x: fromPos.x, y: fromPos.y, elevationFeet: fromElev },
        { x: landing.position.x, y: landing.position.y, elevationFeet: landing.elevationFeet },
      ];
      actor.position = { ...landing.position };
      actor.flight = undefined;
      state.lastMove = {
        actorId: actor.id,
        path: [fromPos, { ...landing.position }],
        flightPath,
        tag: "fly",
      };
      hooks.log(state, {
        type: "fly-descent",
        actorId: actor.id,
        fromElevationFeet: fromElev,
        elevationFeet: landing.elevationFeet,
        path: [fromPos, { ...landing.position }],
        flightPath,
        tag: "fly",
        message: `${actor.name} conclui o descenso suave e pousa com segurança no solo.`,
      });
      return { consumedTurn: false };
    }

    actor.flight.elevationFeet = nextElev;
    actor.flight.gentleDescentRoundsRemaining = remaining;
    hooks.log(state, {
      type: "fly-descent",
      actorId: actor.id,
      fromElevationFeet: fromElev,
      elevationFeet: nextElev,
      message: `${actor.name} continua em descenso suave até ${hooks.formatMeters(nextElev)} (${remaining} rod. restante${remaining === 1 ? "" : "s"}).`,
    });
    if (remaining <= 0) {
      resolveFlightFall(state, actor, rng, hooks, {
        reasonPt: "descenso suave esgotado antes de atingir o solo",
      });
    }
    return { consumedTurn: false };
  }

  if (actor.flight.mode === "stalled" && actor.flight.stalledPendingRecovery) {
    if (!canAct(actor)) {
      resolveFlightFall(state, actor, rng, hooks, {
        reasonPt: "incapaz de recuperar estol",
        maxDropFeet: 300,
        allowStallRecovery: true,
      });
      return { consumedTurn: true };
    }
    if (state.interactiveRolls?.enabled && shouldPromptInteractiveRollForCombatant(state, actor)) {
      const bd = effectiveSaveBreakdown(actor, "ref", {
        source: "ability",
        sourceLabel: "Recuperar voo (Estol)",
      });
      enqueuePendingRoll(state.interactiveRolls, {
        kind: "save",
        subkind: "flight-stall",
        actor,
        dieSides: 20,
        bonus: bd.total,
        modifiers: bd.modifiers,
        dc: 20,
        saveType: "ref",
        title: "Reflexos — Recuperar voo!",
        narrative: `${actor.name} entrou em estol aéreo! Role Reflexos CD 20 para recuperar o controle.`,
        tooltip: "SRD 3.5: teste de Reflexos CD 20 para recuperar de estol em voo.",
        continuation: {
          kind: "flight-stall-save",
          actorId: actor.id,
          dc: 20,
          rulesVersion: hooks.effectiveRulesVersion(state),
        },
      });
      state.interactiveRolls.resumeAfterPending = { kind: "skip-inactive" };
      return { consumedTurn: false };
    }
    const res = resolveSavingThrow(
      rng,
      actor,
      "ref",
      20,
      { source: "ability", sourceLabel: "Recuperar voo (Estol)" },
      {
        actorId: actor.id,
        naturalAuto: hooks.isChecksV3(state),
        dynamic: hooks.isChecksV3(state),
        rulesVersion: hooks.effectiveRulesVersion(state),
      },
    );
    hooks.log(state, {
      type: "save",
      actorId: actor.id,
      targetId: actor.id,
      saveType: "ref",
      dice: res.outcome.dice,
      bonus: res.bonus,
      dc: 20,
      total: res.total,
      modifiers: res.outcome.modifiers,
      natural: res.natural,
      check: res.outcome,
      message: res.passed
        ? `${actor.name} recupera o controle do voo após estol (Reflexos ${res.total} vs CD 20).`
        : `${actor.name} falha ao recuperar o voo do estol (Reflexos ${res.total} vs CD 20).`,
    });
    if (res.passed) {
      actor.flight.mode = "flying";
      actor.flight.stalledPendingRecovery = false;
      actor.flight.forwardMovedThisTurnFeet = 0;
      return { consumedTurn: true };
    }
    resolveFlightFall(state, actor, rng, hooks, {
      reasonPt: "falha ao recuperar estol",
      maxDropFeet: 300,
      allowStallRecovery: true,
    });
    return { consumedTurn: true };
  }

  // Turno normal em voo: zera distância percorrida para frente neste turno.
  actor.flight.forwardMovedThisTurnFeet = 0;
  return { consumedTurn: false };
}

/**
 * Verificação de fim de turno SRD 3.5: criaturas sem Pairar (Clumsy/Poor/Average)
 * que não mantiveram sua velocidade mínima para frente entram em estol e caem!
 */
export function checkEndOfTurnFlightStall(
  state: CombatState,
  actor: Combatant,
  rng: Rng,
  hooks: FlightRuntimeHooks,
): void {
  if (!isCombatantAirborne(state.map, actor) || !actor.flight) return;
  if (actor.flight.mode !== "flying" || actor.flight.gmManualOverride) return;
  if (isOutOfFight(actor)) {
    resolveFlightFall(state, actor, rng, hooks, { reasonPt: "fora de combate no ar" });
    return;
  }

  const inAntimagic = hasAntimagicSuppressionAt(state, actor);
  const profile = getBestFlightCapability(actor, { inAntimagic });
  if (!profile) {
    resolveFlightFall(state, actor, rng, hooks, {
      reasonPt: inAntimagic ? "Campo Antimagia" : "perda da fonte de voo",
    });
    return;
  }

  if (!profile.canHover && actor.flight.forwardMovedThisTurnFeet < profile.minForwardFeet) {
    const forwardMoved = actor.flight.forwardMovedThisTurnFeet;
    const fromElev = combatantElevationFeet(state.map, actor);
    const surfBelow = elevationAt(state.map, actor.position);
    const heightAboveGround = Math.max(0, fromElev - surfBelow);
    // SRD 3.5 (Moving in Three Dimensions — Minimum Forward Speed):
    // "If a flying creature fails to maintain its minimum forward speed, it must land at the end of its movement.
    //  If it is too high above the ground to land, it falls straight down..."
    if (canAct(actor) && heightAboveGround <= 5) {
      const fromPos = { ...actor.position };
      const landing = resolveSafeLandingCell(state, actor, actor.position) ?? {
        position: fromPos,
        elevationFeet: surfBelow,
      };
      const flightPath: Position3D[] = [
        { x: fromPos.x, y: fromPos.y, elevationFeet: fromElev },
        { x: landing.position.x, y: landing.position.y, elevationFeet: landing.elevationFeet },
      ];
      actor.position = { ...landing.position };
      actor.flight = undefined;
      state.lastMove = {
        actorId: actor.id,
        path: [fromPos, { ...landing.position }],
        flightPath,
        tag: "fly",
      };
      hooks.log(state, {
        type: "fly-descent",
        actorId: actor.id,
        fromElevationFeet: fromElev,
        elevationFeet: landing.elevationFeet,
        path: [fromPos, { ...landing.position }],
        flightPath,
        tag: "fly",
        message: `${actor.name} não manteve velocidade mínima (${hooks.formatMeters(forwardMoved)}/${hooks.formatMeters(profile.minForwardFeet)}) e pousa de ${hooks.formatMeters(fromElev)} em ${hooks.formatMeters(landing.elevationFeet)}.`,
      });
      return;
    }
    resolveFlightFall(state, actor, rng, hooks, {
      reasonPt: `estol por não manter velocidade mínima (${hooks.formatMeters(forwardMoved)}/${hooks.formatMeters(profile.minForwardFeet)})`,
      maxDropFeet: 150,
      allowStallRecovery: true,
    });
  }
}

/**
 * Preview autoritativo compartilhado por HUD, Arena, Mesa e IA para um destino 3D `(destPos, destElev)`.
 */
export function buildFlightSquarePreview(
  state: CombatState,
  actor: Combatant,
  destination: Position3D,
  threats: MovementThreatSpec[],
  hooks: Pick<FlightRuntimeHooks, "effectiveSpeedFeet" | "hasActiveHold" | "formatMeters">,
): FlightSquarePreview | null {
  const res = validateFlightActionRequest(
    state,
    actor,
    {
      type: "fly",
      actorId: actor.id,
      destination: { x: destination.x, y: destination.y },
      destinationElevationFeet: destination.elevationFeet,
    },
    hooks,
  );
  if (!res.ok) return null;

  const { profile, validated, intent } = res;
  const landSpeed = hooks.effectiveSpeedFeet(actor);
  const totalBudgetBefore = remainingFlyFeet(state, actor, { effectiveLandSpeed: landSpeed });
  const moveOnlyBefore = flightMoveActionRemainingFeet(state, actor, { effectiveLandSpeed: landSpeed });
  const spendsStandardAction = !actor.usedStandard && validated.costFeet > moveOnlyBefore;
  const remainingAfterFeet = Math.max(0, totalBudgetBefore - validated.costFeet);
  const end = validated.path[validated.path.length - 1]!;
  const fromElevationFeet = combatantElevationFeet(state.map, actor);
  const relativeAltitudeFeet = Math.max(0, end.elevationFeet - elevationAt(state.map, end));
  const aooTriggers = analyzeFlightPathAoo(state, actor, validated.path, threats);
  const aooCount = aooTriggers.reduce((sum, item) => sum + item.reactors.length, 0);

  let minForwardWarningPt: string | undefined;
  if (
    !validated.groundedAtEnd &&
    !profile.canHover &&
    validated.finalState.forwardMovedFeet < profile.minForwardFeet
  ) {
    const missing = profile.minForwardFeet - validated.finalState.forwardMovedFeet;
    minForwardWarningPt = `Manobrabilidade ${profile.rules.labelPt}: faltam ${hooks.formatMeters(missing)} para frente antes do fim do turno para evitar estol.`;
  }

  return {
    destination: { ...end },
    flightPath: validated.path,
    distanceFeet: validated.costFeet,
    remainingAfterFeet,
    spendsStandardAction,
    fromElevationFeet,
    toElevationFeet: end.elevationFeet,
    relativeAltitudeFeet,
    groundedAtEnd: validated.groundedAtEnd,
    intent,
    maneuverability: profile.maneuverability,
    aooTriggers,
    aooCount,
    ...(minForwardWarningPt ? { minForwardWarningPt } : {}),
  };
}

/**
 * Gera ações legais canônicas de voo (`fly` e `five-foot-step` aéreo) para `getLegalActions`.
 * Qualquer destino 3D válido adicional também é aceito via `validateFlightActionRequest` em `applyAction`.
 */
export function listLegalFlightActions(
  state: CombatState,
  actor: Combatant,
  hooks: Pick<FlightRuntimeHooks, "effectiveSpeedFeet" | "hasActiveHold">,
): CombatAction[] {
  const actions: CombatAction[] = [];
  if (hooks.hasActiveHold(state, actor.id)) return actions;
  if (hasCondition(actor, "prone") || hasCondition(actor, "disabled")) {
    return actions;
  }

  const inAntimagic = hasAntimagicSuppressionAt(state, actor);
  if (!canCombatantFly(actor, { inAntimagic })) return actions;
  const profile = getBestFlightCapability(actor, { inAntimagic });
  if (!profile) return actions;

  const airborne = isCombatantAirborne(state.map, actor);
  const currElev = combatantElevationFeet(state.map, actor);
  const surfHere = elevationAt(state.map, actor.position);
  const ceilHere = ceilingAt(state.map, actor.position);
  const actorHeight = verticalSpaceFeet(actor.size);
  const revision = hasTerrain(state.map) ? state.map.terrainLayout.revision : undefined;

  // 1. Passo de ajuste aéreo (5-foot step) quando já está no ar — legal antes, entre ou depois de ataque total (SRD 3.5)
  if (
    airborne &&
    !actor.fiveFootStepUsed &&
    (actor.movedFeet ?? 0) === 0 &&
    !actor.movedThisTurn
  ) {
    const seenStep = new Set<string>();
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const dz of [0, FLIGHT_STEP_FEET, -FLIGHT_STEP_FEET]) {
          if (dx === 0 && dy === 0 && dz === 0) continue;
          const dest: Position3D = {
            x: actor.position.x + dx,
            y: actor.position.y + dy,
            elevationFeet: currElev + dz,
          };
          const check = canAirborneFiveFootStep(state, actor, profile, dest);
          if (!check.ok) continue;
          const key = `${dest.x},${dest.y},${dest.elevationFeet}`;
          if (seenStep.has(key)) continue;
          seenStep.add(key);
          actions.push({
            type: "five-foot-step",
            actorId: actor.id,
            destination: { x: dest.x, y: dest.y },
            destinationElevationFeet: dest.elevationFeet,
            path: check.validated.path.map((p) => ({ x: p.x, y: p.y })),
            flightPath: check.validated.path,
          });
        }
      }
    }
  }

  if (actor.usedFullRound) return actions;

  const landSpeed = hooks.effectiveSpeedFeet(actor);
  const remaining = remainingFlyFeet(state, actor, { effectiveLandSpeed: landSpeed });
  const singleCap = Math.min(remaining, profile.effectiveSpeedFeet);
  if (singleCap < 5) return actions;

  const ctx = buildFlightSearchContext(state, actor.id);
  const stepOpts = { ctx };
  const startTrack = initialFlightTrackState(state.map, actor);
  const startPoint: Position3D = {
    x: actor.position.x,
    y: actor.position.y,
    elevationFeet: currElev,
  };

  const seenFly = new Set<string>();
  const pushFlightCandidate = (
    path: Position3D[],
    finalState: FlightTrackState,
    groundedAtEnd: boolean,
    intentOverride?: CombatAction["flightIntent"],
  ) => {
    const end = path[path.length - 1]!;
    const key = `${end.x},${end.y},${end.elevationFeet}`;
    if (seenFly.has(key)) return;
    seenFly.add(key);
    const intent: CombatAction["flightIntent"] =
      intentOverride ??
      (groundedAtEnd && airborne
        ? "land"
        : !airborne && !groundedAtEnd
          ? "takeoff"
          : "fly");
    actions.push({
      type: "fly",
      actorId: actor.id,
      destination: { x: end.x, y: end.y },
      destinationElevationFeet: end.elevationFeet,
      flightPath: path.map((p) => ({ ...p })),
      flightIntent: intent,
      ...(revision ? { expectedRevision: revision } : {}),
    });
  };

  // 2. Subida / descida rápida direta na coluna atual (O(passos) incremental com ctx compartilhado)
  if (profile.rules.maxUpAngleDeg >= 90) {
    let track = startTrack;
    const path: Position3D[] = [startPoint];
    const maxSteps = Math.min(2, Math.floor((ceilHere - actorHeight - currElev) / FLIGHT_STEP_FEET));
    for (let s = 1; s <= maxSteps; s++) {
      const nextPos: Position3D = {
        x: actor.position.x,
        y: actor.position.y,
        elevationFeet: currElev + s * FLIGHT_STEP_FEET,
      };
      const step = evaluateFlightStep(state, actor, profile, track, nextPos, stepOpts);
      if (!step.ok || halfFeetToGridFeet(step.next.costHalfFeet) > singleCap) break;
      track = step.next;
      path.push(nextPos);
      pushFlightCandidate(path, track, step.groundedAtEnd);
    }
  }
  if (airborne && profile.rules.maxDownAngleDeg >= 90) {
    let track = startTrack;
    const path: Position3D[] = [startPoint];
    const maxDownSteps = Math.floor((currElev - surfHere) / FLIGHT_STEP_FEET);
    for (let s = 1; s <= maxDownSteps; s++) {
      const targetElev = currElev - s * FLIGHT_STEP_FEET;
      const nextPos: Position3D = {
        x: actor.position.x,
        y: actor.position.y,
        elevationFeet: targetElev,
      };
      const step = evaluateFlightStep(state, actor, profile, track, nextPos, stepOpts);
      if (!step.ok || halfFeetToGridFeet(step.next.costHalfFeet) > singleCap) break;
      track = step.next;
      path.push(nextPos);
      if (s === 1 || s === 2 || step.groundedAtEnd) {
        pushFlightCandidate(path, track, step.groundedAtEnd);
      }
      if (step.groundedAtEnd) break;
    }
  }

  // 3. Decolagem rápida em 45° nos 8 rumos (quando no solo) ou raios incrementais de cruzeiro/mergulho (quando no ar).
  // Nota: qualquer outro destino 3D arbitrário clicado no tabuleiro é validado autoritativamente via validateFlightActionRequest!
  if (!airborne) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const p1: Position3D = { x: actor.position.x + dx, y: actor.position.y + dy, elevationFeet: currElev + 5 };
        const step = evaluateFlightStep(state, actor, profile, startTrack, p1, stepOpts);
        if (step.ok && halfFeetToGridFeet(step.next.costHalfFeet) <= singleCap) {
          pushFlightCandidate([startPoint, p1], step.next, step.groundedAtEnd, "takeoff");
        }
      }
    }
  } else {
    // Raios diretos incrementais O(passos) — cada passo custa O(1) usando `ctx` compartilhado!
    const headingToDelta = (h: number): [number, number] => {
      const norm = normalizeHeading45(h);
      if (norm === 0) return [0, 1];
      if (norm === 45) return [1, 1];
      if (norm === 90) return [1, 0];
      if (norm === 135) return [1, -1];
      if (norm === 180) return [0, -1];
      if (norm === 225) return [-1, -1];
      if (norm === 270) return [-1, 0];
      return [-1, 1];
    };
    const fp = sizeFootprintSquares(actor.size);
    const inBounds = (x: number, y: number): boolean =>
      x >= 0 && y >= 0 && x + fp <= state.map.width && y + fp <= state.map.height;
    const baseHeading = normalizeHeading45(actor.flight?.headingDeg ?? actor.facing);
    const headingOffsets = profile.canHover
      ? [0, 45, -45, 90, -90, 180]
      : [0, 45, -45];
    const dzModes: Array<-5 | 0 | 5> = [-5, 0, 5];

    for (const hOff of headingOffsets) {
      const h1 = normalizeHeading45(baseHeading + hOff);
      const [dx, dy] = headingToDelta(h1);
      for (const dz of dzModes) {
        const turnOrders: ReadonlyArray<readonly [number, number]> =
          dz === 0 && !profile.canHover ? [[45, -45], [-45, 45]] : [[45, -45]];
        for (const turnOrder of turnOrders) {
          let track = startTrack;
          const path: Position3D[] = [startPoint];
          let curHeading = h1;
          let curDx = dx;
          let curDy = dy;
          let recordedMinForward = false;
          const maxRaySteps = !profile.canHover
            ? Math.min(28, Math.floor(singleCap / 5))
            : Math.min(20, Math.floor(singleCap / 5) * 2);
          let lastValidTrack: FlightTrackState | null = null;
          let lastValidGrounded = false;

          const turnMargin = profile.rules.maxTurnPerSquareDeg <= 45 ? 2 : 1;
          const willApproachEdge = (x: number, y: number, dxStep: number, dyStep: number): boolean => {
            const fx = x + dxStep * turnMargin;
            const fy = y + dyStep * turnMargin;
            return fx < 0 || fy < 0 || fx + fp > state.map.width || fy + fp > state.map.height;
          };

          for (let stepIdx = 1; stepIdx <= maxRaySteps; stepIdx++) {
            const tryHeading = (heading: number) => {
              const [tdx, tdy] = headingToDelta(heading);
              const tx = track.pos.x + tdx;
              const ty = track.pos.y + tdy;
              if (!inBounds(tx, ty)) return null;
              const surfNext = elevationAt(state.map, { x: tx, y: ty });
              const tz =
                dz < 0
                  ? Math.max(surfNext, track.elevationFeet + dz)
                  : track.elevationFeet + dz;
              const nextPos: Position3D = { x: tx, y: ty, elevationFeet: tz };
              const stepRes = evaluateFlightStep(state, actor, profile, track, nextPos, stepOpts);
              if (!stepRes.ok || halfFeetToGridFeet(stepRes.next.costHalfFeet) > singleCap) {
                return null;
              }
              return { heading, tdx, tdy, nextPos, stepRes };
            };

            // Em voo contínuo próximo da borda (com margem de raio de curva da manobrabilidade),
            // inicia curva suave ±45° para dentro da arena respeitando evaluateFlightStep.
            let chosen = null;
            const shouldBankEarly =
              !profile.canHover &&
              willApproachEdge(track.pos.x, track.pos.y, curDx, curDy) &&
              track.straightFeetSinceTurn >= profile.rules.turnPerFeet;
            if (shouldBankEarly) {
              for (const d of turnOrder) {
                const candidate = tryHeading(normalizeHeading45(curHeading + d));
                if (candidate) {
                  chosen = candidate;
                  break;
                }
              }
            }
            if (!chosen) {
              chosen = tryHeading(curHeading);
            }
            if (!chosen) {
              for (const d of turnOrder) {
                const candidate = tryHeading(normalizeHeading45(curHeading + d));
                if (candidate) {
                  chosen = candidate;
                  break;
                }
              }
            }
            if (!chosen) break;

            curHeading = chosen.heading;
            curDx = chosen.tdx;
            curDy = chosen.tdy;
            track = chosen.stepRes.next;
            path.push(chosen.nextPos);
            lastValidTrack = track;
            lastValidGrounded = chosen.stepRes.groundedAtEnd;

            const hitMinForward =
              !profile.canHover &&
              !recordedMinForward &&
              track.forwardMovedFeet >= profile.minForwardFeet;
            if (hitMinForward) recordedMinForward = true;

            const postMinForwardSample =
              !profile.canHover &&
              track.forwardMovedFeet >= profile.minForwardFeet &&
              stepIdx % 3 === 0;

            if (
              chosen.stepRes.groundedAtEnd ||
              stepIdx === 1 ||
              stepIdx === 3 ||
              hitMinForward ||
              postMinForwardSample
            ) {
              pushFlightCandidate(path, track, chosen.stepRes.groundedAtEnd);
            }
            if (chosen.stepRes.groundedAtEnd) break;
          }

          if (lastValidTrack && path.length > 1) {
            pushFlightCandidate(path, lastValidTrack, lastValidGrounded);
          }
        }
      }
    }

    // Se voador está no ar sem Hover e ainda não achou pouso seguro nos raios diretos, usa A* curto para pouso
    if (!profile.canHover && !actions.some((a) => a.type === "fly" && a.flightIntent === "land")) {
      const landing = resolveSafeLandingCell(state, actor, actor.position);
      if (landing) {
        const landPath = findFlightPath(
          state,
          actor,
          profile,
          { x: landing.position.x, y: landing.position.y, elevationFeet: landing.elevationFeet },
          singleCap,
          { maxExpansions: 200 },
        );
        if (landPath) {
          pushFlightCandidate(landPath.path, landPath.finalState, landPath.groundedAtEnd, "land");
        }
      }
    }
  }

  // 4. Pairar explícito no ar (quando legal)
  if (airborne && profile.canHover) {
    const hoverKey = `${actor.position.x},${actor.position.y},${currElev}`;
    if (!seenFly.has(hoverKey)) {
      actions.push({
        type: "fly",
        actorId: actor.id,
        destination: { ...actor.position },
        destinationElevationFeet: currElev,
        flightPath: [{ x: actor.position.x, y: actor.position.y, elevationFeet: currElev }],
        flightIntent: "hover",
        ...(revision ? { expectedRevision: revision } : {}),
      });
    }
  }

  return actions;
}

export function getFlightReachableLayer(
  state: CombatState,
  actor: Combatant,
  targetElevationFeet: number,
  hooks: Pick<FlightRuntimeHooks, "effectiveSpeedFeet" | "hasActiveHold">,
): Map<string, ValidatedFlightPath> {
  const inAntimagic = hasAntimagicSuppressionAt(state, actor);
  if (!canCombatantFly(actor, { inAntimagic }) || hooks.hasActiveHold(state, actor.id)) {
    return new Map();
  }
  const profile = getBestFlightCapability(actor, { inAntimagic });
  if (!profile) return new Map();

  const landSpeed = hooks.effectiveSpeedFeet(actor);
  const remaining = remainingFlyFeet(state, actor, { effectiveLandSpeed: landSpeed });
  const singleCap = Math.min(remaining, profile.effectiveSpeedFeet);
  if (singleCap < 5) return new Map();

  const results = reachableFlightCellsAtElevation(state, actor, profile, targetElevationFeet, singleCap, {
    maxExpansions: 2_500,
  });

  // Inclui a própria coluna XY se mudar de altitude for alcançável (ex.: subir/descer reto)
  const currElev = combatantElevationFeet(state.map, actor);
  if (targetElevationFeet !== currElev) {
    const selfVert = findFlightPath(
      state,
      actor,
      profile,
      { x: actor.position.x, y: actor.position.y, elevationFeet: targetElevationFeet },
      singleCap,
      { maxExpansions: 800 },
    );
    if (selfVert) {
      results.set(keyOf(actor.position), selfVert);
    }
  }

  return results;
}

export function formatFlightIntentLogMessage(
  actor: Combatant,
  intent: "takeoff" | "fly" | "land" | "hover",
  fromElev: number,
  toElev: number,
  costFeet: number,
  maxFeet: number,
  relAltFeet: number,
  formatMeters: (feet: number) => string,
): string {
  if (intent === "hover") {
    return `${actor.name} paira a ${formatMeters(toElev)} de altitude.`;
  }
  if (intent === "takeoff") {
    return `${actor.name} decola e voa até ${formatMeters(toElev)} de altitude (${formatMeters(costFeet)}/${formatMeters(maxFeet)}).`;
  }
  if (intent === "land") {
    return `${actor.name} pousa de ${formatMeters(fromElev)} em ${formatMeters(toElev)} (${formatMeters(costFeet)}/${formatMeters(maxFeet)}).`;
  }
  const relNote = relAltFeet > 0 && relAltFeet !== toElev ? ` (+${formatMeters(relAltFeet)} do solo)` : "";
  if (toElev > fromElev) {
    return `${actor.name} sobe em voo de ${formatMeters(fromElev)} para ${formatMeters(toElev)}${relNote} (${formatMeters(costFeet)}/${formatMeters(maxFeet)}).`;
  }
  if (toElev < fromElev) {
    return `${actor.name} desce em voo de ${formatMeters(fromElev)} para ${formatMeters(toElev)}${relNote} (${formatMeters(costFeet)}/${formatMeters(maxFeet)}).`;
  }
  return `${actor.name} voa ${formatMeters(costFeet)} a ${formatMeters(toElev)}${relNote} (${formatMeters(costFeet)}/${formatMeters(maxFeet)}).`;
}

export { combatantRelativeAltitudeFeet };
