import { brimstoneTickEffect } from "@/lib/rules/combat/warlock-essence-save";
import {isInvisibleInCombat} from "@/lib/rules/spells/invisibility-purge/runtime";
import { hasPotentialHideWardTarget, hideWardBlocksObserver } from "@/lib/rules/spells/hide-from-undead/runtime";
import { visionMagicSuppressedAt } from "@/lib/rules/vision-magic";
import {
  computeZoneSightObstruction,
  getActiveMentalInfluenceEffect,
  glitterdustHidePenalty,
  hasActiveSeeInvisibility,
  hasActiveTrueSeeing,
  isFogVisionZoneKind,
} from "@/lib/rules/spells/p2-rules";
import { effectiveSpellResistance } from "@/lib/rules/spells/p1b-rules";
import { effectiveBab } from "@/lib/rules/base-attack";
import { effectiveAbilityScoreDetailed } from "@/lib/rules/ability-damage";
import { abilityModifier, SIZE_ATTACK_MOD } from "@/lib/rules/character";
import { canAct, hasCondition, isOutOfFight } from "@/lib/rules/conditions";
import { hasBlockingPendingRolls } from "@/lib/rules/interactive-rolls/core";
import { parseDice } from "@/lib/rules/dice";
import {
  applyAction,
  areaVictims,
  collectAreaDamageSpellVictims,
  currentActor,
  getLegalActions,
  publicAc,
  publicTouchAc,
  wouldFlank,
  type ApplyActionOptions,
} from "@/lib/rules/combat/engine";
import { hasDeathWardProtection } from "@/lib/rules/spells/p1a-rules";
import { hasFeat, penetrationBonus, spellFocusBonus } from "@/lib/rules/combat/feats";
import { applyReflexDamageWithEvasion, estimateSavingThrowFailureProbability, immunityReasonForSave } from "@/lib/rules/checks";
import {
  adhesiveEscapeDc,
  canTripTarget,
  effectiveAbilityScore,
  escapeArtistModifier,
  engulfEscapeDc,
  fixedD20CheckProbability,
  findAdhesiveAbility,
  findConstrictAbility,
  findImprovedGrabAbility,
  grappleModifier,
  holdsByGrappler,
  holdsOnTarget,
  isGloballyGrappled,
  isChecksV3,
  isTacticsV2,
  tripAttackerBonus,
  tripDefenderBonus,
} from "@/lib/rules/combat/maneuvers";
import {
  adjustDamageForType,
  estimateBreathVictims,
  findPoisonAbilities,
  findPounceAbility,
  findPowerfulChargeAbility,
  findRendAbility,
  magicCircleEvilBonus,
} from "@/lib/rules/combat/monster-specials";
import { distanceFeet, keyOf, neighbors } from "@/lib/rules/grid";
import {
  canMeleeReach,
  climbFallDamageDice,
  climbModifier,
  combatCoverBonus,
  combatDistanceFeet,
  combatantElevationFeet,
  combatantHigherGroundBonus,
  edgesFrom,
  elevationAt,
  evaluateWalkStep,
  findEdge,
  hasCombatLineOfSight,
  hasCombatantLineOfSight,
  hasTerrain,
  higherGroundMeleeBonus,
  isCombatThreatenedBy,
  isCombatantAirborne,
  occupiedTerrainKeys,
  parseCellKey,
  terrainDistanceFeet,
  terrainPathCostFeet,
} from "@/lib/rules/terrain";
import {
  getBestFlightCapability,
  hasAntimagicSuppressionAt,
} from "@/lib/rules/flight";
import { getSpell, type SpellDef } from "@/lib/rules/spells/catalog";
import { getSpellEffect, type SpellEffectFamily } from "@/lib/rules/spells/effects";
import { allocateSleepTargets, srdSleepImmunity, usesSrdSleepAllocation } from "@/lib/rules/sleep-allocation";
import { combatantVisionObserver, hasBlindsightOnTarget } from "@/lib/rules/combat-vision";
import {
  collectCombatSpellLightSources,
  computeLightField,
  computeObserverVision,
  isTargetPreciselyDetected,
  isCombatantInvisible,
  getVisionOpaqueWalls,
  type SessionVisionState,
} from "@/lib/rules/vision";
import type {
  AiDifficulty,
  AttackProfile,
  CombatAction,
  CombatState,
  Combatant,
  Position,
  TacticalProfile,
} from "@/lib/rules/types";

export type PcAiTacticalPosture =
  | "balanced"
  | "defensive"
  | "aggressive"
  | "protect_allies";

export interface PcAiPolicyFilter {
  /** Filtro estrito de política: retorna true somente para ações/recursos autorizados pela lease. */
  isActionAllowed: (action: CombatAction) => boolean;
  /** Postura tática escolhida pelo Mestre dentro dos limites do jogador. */
  tactic: PcAiTacticalPosture;
}

export interface TacticalOptions {
  difficulty?: AiDifficulty;
  /** Quando definido com Cloud of War ativo, limita a percepção da IA somente aos inimigos realmente visíveis. */
  vision?: SessionVisionState | null;
  visibleEnemyIds?: ReadonlySet<string> | null;
  /** Política conservadora aplicada quando a IA local controla temporariamente um PC ausente. */
  pcPolicy?: PcAiPolicyFilter | null;
}

export interface ScoredAction {
  action: CombatAction;
  score: number;
  reasons: string[];
}

type Cunning = "mindless" | "animal" | "simple" | "smart";

function cunning(actor: Combatant): Cunning {
  if (actor.intelligence <= 0) return "mindless";
  if (actor.intelligence <= 2) return "animal";
  if (actor.intelligence < 8) return "simple";
  return "smart";
}

function resolveProfile(actor: Combatant): TacticalProfile {
  if (actor.tacticalProfile) return actor.tacticalProfile;
  const level = cunning(actor);
  if (level === "mindless") return "mindless";
  if (actor.spells.some((s) => s.remaining > 0)) return "caster";
  if (
    actor.abilitiesSpec?.some(
      (a) => a.effect.kind === "improved-grab" || a.effect.kind === "adhesive",
    )
  ) {
    return "controller";
  }
  if (actor.attacks.some((a) => a.trip) && level === "animal") return "pack";
  if (actor.size === "large" || actor.size === "huge" || actor.size === "gargantuan") {
    return "brute";
  }
  if (actor.speed >= 40) return "skirmisher";
  return "soldier";
}

function averageDiceExpr(expr: string): number {
  try {
    const parsed = parseDice(expr);
    return (parsed.count * (parsed.sides + 1)) / 2 + parsed.bonus;
  } catch {
    const match = expr.match(/(\d+)d(\d+)/);
    if (!match) return 4;
    return (Number(match[1]) * (Number(match[2]) + 1)) / 2;
  }
}

export function expectedAttackDamage(actor: Combatant, attack: AttackProfile | undefined): number {
  if (!attack) return 3;
  const ranged = attack.kind === "ranged" || attack.kind === "ranged-touch";
  const strMod = abilityModifier(effectiveAbilityScore(actor, "str"));
  const strBonus = ranged
    ? 0
    : attack.strMultiplier !== undefined && strMod >= 0
      ? Math.floor(strMod * attack.strMultiplier)
      : strMod;
  const base = Math.max(1, averageDiceExpr(attack.damage) + attack.damageBonus + strBonus);
  const extra = attack.extraDamage ? averageDiceExpr(attack.extraDamage.dice) : 0;
  return base + extra;
}

function estimateHitProbability(
  state: CombatState,
  actor: Combatant,
  attack: AttackProfile,
  target: Combatant,
  opts: { charge?: boolean; penalty?: number } = {},
): number {
  const ranged = attack.kind === "ranged" || attack.kind === "ranged-touch";
  const strMod = abilityModifier(effectiveAbilityScore(actor, "str"));
  const dexMod = abilityModifier(effectiveAbilityScore(actor, "dex"));
  const ability = ranged ? dexMod : hasFeat(actor, "weapon-finesse") && attack.finesse && dexMod > strMod ? dexMod : strMod;
  const flank = !ranged && wouldFlank(state, actor, actor.position, target) ? 2 : 0;
  const higherGround = combatantHigherGroundBonus(state.map, actor, target, attack.kind);
  const charge = opts.charge ? 2 : 0;
  const pronePenalty = !ranged && hasCondition(actor, "prone") ? -4 : 0;
  const bonus =
    effectiveBab(actor) +
    ability +
    SIZE_ATTACK_MOD[actor.size] +
    attack.attackBonus +
    flank +
    higherGround +
    charge +
    pronePenalty +
    (opts.penalty ?? 0);
  const rawCover =
    hasTerrain(state.map) || isCombatantAirborne(state.map, actor) || isCombatantAirborne(state.map, target)
      ? combatCoverBonus(state, actor, target, { melee: !ranged })
      : 0;
  if (rawCover >= 99) return 0;
  const cover = ranged && hasFeat(actor, "improved-precise-shot") ? 0 : rawCover;
  const touch = attack.kind === "touch" || attack.kind === "ranged-touch";
  const baseAc = touch
    ? publicTouchAc(target, state, ranged ? "ranged" : "melee")
    : publicAc(target, state, ranged ? "ranged" : "melee");
  const ac = baseAc + cover;
  const needed = ac - bonus;
  const hitsOn = Math.max(1, Math.min(19, 21 - needed));
  return hitsOn / 20;
}

/** Probabilidade exata (sem RNG) de vencer um teste oposto d20+A vs d20+B com desempate pelo maior bônus. */
export function opposedWinProbability(actorBonus: number, targetBonus: number): number {
  let wins = 0;
  for (let a = 1; a <= 20; a++) {
    for (let b = 1; b <= 20; b++) {
      const ta = a + actorBonus;
      const tb = b + targetBonus;
      if (ta > tb) wins += 1;
      else if (ta === tb) {
        if (actorBonus > targetBonus) wins += 1;
        else if (actorBonus === targetBonus) wins += 0.5;
      }
    }
  }
  return wins / 400;
}

/**
 * Calcula quais oponentes o ator de IA realmente enxerga sob seu perfil de visão 3.5
 * (ex.: Visão no Escuro de 18 m do orc, paredes opacas e fontes de luz).
 * Impede onisciência contra heróis atrás de curvas ou no breu fora de alcance.
 */
export function resolveAiVisibleEnemyIds(
  state: CombatState,
  actor: Combatant,
  vision: SessionVisionState | null | undefined,
): Set<string> | null {
  const hasInvisibleOrFog =
    hasPotentialHideWardTarget(state, actor.id) || Boolean(
      state.zones?.some(
        (z) => z.expiresRound >= state.round && isFogVisionZoneKind(z.kind),
      ),
    ) ||
    state.combatants.some(
      (c) =>
        c.team !== actor.team &&
        Boolean(c.activeEffects?.length) &&
        isCombatantInvisible(c, false) &&
        isInvisibleInCombat(state,c),
    );
  if (!vision?.enabled || vision.mode === "off") {
    if (!hasInvisibleOrFog) return null;
    // Mesmo sem Cloud of War, IA não tem onisciência contra invisíveis ou através de névoa/Sleet Storm.
    const observer = combatantVisionObserver(state.map, actor, undefined, state);
    const visible = new Set<string>();
    const allOpen = {
      enabled: false,
      width: state.map.width,
      height: state.map.height,
      cells: new Uint8Array(state.map.width * state.map.height).fill(4),
    };
    const emptyOverride = { forcedVisible: [], forcedHidden: [] };
    for (const target of state.combatants) {
      if (target.team === actor.team) continue;
      const targetSuppressed = visionMagicSuppressedAt(state, target);
      if (
        isTargetPreciselyDetected({
          map: state.map,
          observer,
          visualProjection: allOpen,
          target: {
            id: target.id, position: target.position,
            size: target.size,
            elevationFeet: combatantElevationFeet(state.map, target),
            invisible: isInvisibleInCombat(state,target),
          },
          gmOverride: emptyOverride,
          combat: state,
          hidePenalty: glitterdustHidePenalty(target, targetSuppressed),
        })
      ) {
        visible.add(target.id);
      }
    }
    return visible;
  }

  const actorPositions = new Map<string, Position>();
  const actorElevations = new Map<string, number>();
  const actorFacings = new Map<string, number>();
  for (const c of state.combatants) {
    actorPositions.set(c.id, c.position);
    actorElevations.set(c.id, combatantElevationFeet(state.map, c));
    if (c.facing !== undefined) actorFacings.set(c.id, c.facing);
  }
  const spellLights = collectCombatSpellLightSources(state);
  const allSources = spellLights.length
    ? [...vision.lightSources, ...spellLights]
    : vision.lightSources;
  const opaqueWalls = getVisionOpaqueWalls(state.map);

  const observer = combatantVisionObserver(state.map, actor, undefined, state);

  const lightField = computeLightField(state.map, allSources, {
    actorPositions,
    actorElevations,
    actorFacings,
    opaqueWalls,
    maxMultiplier: Math.max(2, observer.profile.lowLightMultiplier),
  });

  const grid = computeObserverVision(state.map, { ...observer, profile: { ...observer.profile, blindsightFeet: 0 } }, {
    ambientLight: vision.ambientLight,
    lightField,
    opaqueWalls,
  });

  const visible = new Set<string>();
  const visualProjection = { enabled: true, width: state.map.width, height: state.map.height, cells: grid };
  // Overrides do Mestre são da visão dos jogadores, não da percepção dos monstros.
  const gmOverride = actor.team === "party" ? vision.gmOverride : { forcedVisible: [], forcedHidden: [] };
  for (const target of state.combatants) {
    if (target.team === actor.team) continue;
    const targetSuppressed = visionMagicSuppressedAt(state, target);
    if (isTargetPreciselyDetected({ map: state.map, observer, visualProjection,
      target: { id: target.id, position: target.position, size: target.size, elevationFeet: combatantElevationFeet(state.map, target), invisible: isInvisibleInCombat(state,target) },
      gmOverride, stealth: vision.stealthedUnits?.[target.id],
      spotBonus: abilityModifier(effectiveAbilityScore(actor, "wis")),
      combat: state,
      hidePenalty: glitterdustHidePenalty(target, targetSuppressed),
    })) visible.add(target.id);
  }
  return visible;
}

function livingEnemies(
  state: CombatState,
  actor: Combatant,
  visibleEnemyIds?: ReadonlySet<string> | null,
): Combatant[] {
  const canSee = (c: Combatant) => !hideWardBlocksObserver(state, actor.id, c.id) && (!visibleEnemyIds || visibleEnemyIds.has(c.id));
  const fighting = state.combatants.filter(
    (c) => c.team !== actor.team && canSee(c) && !isOutOfFight(c) && !c.restraint && c.hp >= 0,
  );
  if (fighting.length > 0) return fighting;
  return state.combatants.filter(
    (c) =>
      c.team !== actor.team &&
      canSee(c) &&
      c.hp > 0 &&
      !hasCondition(c, "dead") &&
      !hasCondition(c, "dying") &&
      !hasCondition(c, "stable"),
  );
}

function effectiveReach(actor: Combatant): number {
  const melee = actor.attacks
    .filter((a) => a.kind !== "ranged" && a.kind !== "ranged-touch")
    .map((a) => a.reachFeet);
  return Math.max(actor.reachFeet, ...melee, 5);
}

function targetPriorityValue(target: Combatant, difficulty: AiDifficulty, level: Cunning): number {
  let value = 1;
  if (level === "mindless") return value;
  const hpRatio = target.maxHp > 0 ? target.hp / target.maxHp : 1;
  if (hpRatio <= 0.35) value += difficulty === "explorer" ? 0.15 : 0.45;
  if (
    (level === "smart" || difficulty === "heroic" || difficulty === "nightmare") &&
    target.casterLevel > 0
  ) {
    value += difficulty === "nightmare" ? 0.55 : 0.3;
  }
  return value;
}

function difficultyWeights(difficulty: AiDifficulty): {
  flank: number;
  focus: number;
  control: number;
  multiLimb: number;
} {
  if (difficulty === "explorer") {
    return { flank: 0.5, focus: 0.6, control: 0.65, multiLimb: 0.3 };
  }
  if (difficulty === "heroic") {
    return { flank: 1.25, focus: 1.25, control: 1.2, multiLimb: 1.25 };
  }
  if (difficulty === "nightmare") {
    return { flank: 1.45, focus: 1.45, control: 1.4, multiLimb: 1.6 };
  }
  return { flank: 1, focus: 1, control: 1, multiLimb: 1 };
}

function actionTieBreakKey(action: CombatAction): string {
  const dest = action.destination ? `${action.destination.x},${action.destination.y}` : "";
  const seq = action.sequence
    ? action.sequence.map((s) => `${s.slotId}:${s.targetId}:${s.grabIntent ?? ""}`).join("|")
    : "";
  return [
    action.type,
    action.abilityId ?? "",
    action.targetId ?? "",
    action.attackId ?? "",
    action.spellId ?? "",
    action.holdId ?? "",
    action.escapeMethod ?? "",
    action.grabIntent ?? "",
    action.damageMode ?? "",
    action.restraintKind ?? "",
    action.style ?? "",
    action.edgeId ?? "",
    action.accelerated ? "accel" : "",
    dest,
    seq,
  ].join("#");
}

interface TerrainApproachGuide {
  /** Distância caminhável real (em passos) de cada célula até um quadrado que ameaça o alvo. */
  distToThreaten: Map<string, number>;
  /** Distância caminhável real até uma saída de descida do alvo (fallback quando o alvo é inalcançável por melee). */
  distToGuardExit: Map<string, number>;
  /** Verdadeiro se existe rota caminhável até ameaçar o alvo a partir da posição atual. */
  reachableFromCurrent: boolean;
}

function buildReverseWalkDistances(
  state: CombatState,
  actor: Combatant,
  goals: { x: number; y: number }[],
): Map<string, number> {
  const dist = new Map<string, number>();
  if (goals.length === 0) return dist;
  const occupied = occupiedTerrainKeys(state, actor.id);
  const grid = { width: state.map.width, height: state.map.height };
  const queue: { x: number; y: number; d: number }[] = [];
  for (const goal of goals) {
    const k = keyOf(goal);
    if (dist.has(k)) continue;
    dist.set(k, 0);
    queue.push({ x: goal.x, y: goal.y, d: 0 });
  }
  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const prev of neighbors(curr, grid)) {
      const pk = keyOf(prev);
      if (dist.has(pk)) continue;
      // Verifica se o ator pode caminhar de `prev` até `curr` (incluindo rampas/escadas caminháveis).
      const step = evaluateWalkStep(state.map, prev, curr, actor.size, occupied);
      if (!step.ok) continue;
      const nextD = curr.d + 1;
      dist.set(pk, nextD);
      queue.push({ x: prev.x, y: prev.y, d: nextD });
    }
  }
  return dist;
}

function buildTerrainApproachGuide(
  state: CombatState,
  actor: Combatant,
  target: Combatant,
  reach: number,
): TerrainApproachGuide {
  const occupied = occupiedTerrainKeys(state, actor.id);
  const threatenGoals: { x: number; y: number }[] = [];
  for (let y = 0; y < state.map.height; y++) {
    for (let x = 0; x < state.map.width; x++) {
      const pos = { x, y };
      const k = keyOf(pos);
      if (k !== keyOf(actor.position) && occupied.has(k)) continue;
      if (canMeleeReach(state, pos, actor.size, reach, target.position, target.size)) {
        threatenGoals.push(pos);
      }
    }
  }
  const distToThreaten = buildReverseWalkDistances(state, actor, threatenGoals);
  const reachableFromCurrent = distToThreaten.has(keyOf(actor.position));

  const exitGoals: { x: number; y: number }[] = [];
  if (!reachableFromCurrent) {
    for (const edge of edgesFrom(state.map, target.position)) {
      const exitPos = parseCellKey(edge.to, state.map);
      if (exitPos) exitGoals.push(exitPos);
    }
  }
  const distToGuardExit = buildReverseWalkDistances(state, actor, exitGoals);
  return { distToThreaten, distToGuardExit, reachableFromCurrent };
}

function hasRangedOption(actor: Combatant): boolean {
  return actor.attacks.some((a) => a.kind === "ranged" || a.kind === "ranged-touch");
}

function scoreClimbAction(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  enemies: Combatant[],
  focus: Combatant | undefined,
  reach: number,
  difficulty: AiDifficulty,
  guides: Map<string, TerrainApproachGuide>,
): ScoredAction {
  const reasons: string[] = ["escalar"];
  if (!hasTerrain(state.map) || !action.edgeId || !focus) {
    return { action, score: 0, reasons: ["semAlvo"] };
  }
  const edge = findEdge(state.map, action.edgeId);
  if (!edge || edge.mode !== "climb") return { action, score: 0, reasons: ["arestaInvalida"] };
  const to = parseCellKey(edge.to, state.map);
  if (!to) return { action, score: 0, reasons: ["destinoInvalido"] };

  const from = actor.position;
  const fromElev = elevationAt(state.map, from);
  const toElev = elevationAt(state.map, to);
  const mod = climbModifier(actor) + (action.accelerated ? -5 : 0);
  const dc = edge.dc ?? 5;
  const pSuccess = Math.max(0.05, Math.min(0.95, (21 - (dc - mod)) / 20));
  const rangedActor = hasRangedOption(actor);

  const canHitNow = enemies.some((e) =>
    canMeleeReach(state, from, actor.size, reach, e.position, e.size),
  );
  const canHitAtDest = enemies.some((e) =>
    canMeleeReach(state, to, actor.size, reach, e.position, e.size),
  );
  const focusElev = elevationAt(state.map, focus.position);
  const distBefore = terrainDistanceFeet(state.map, from, actor.size, focus.position, focus.size);
  const distAfter = terrainDistanceFeet(state.map, to, actor.size, focus.position, focus.size);
  const guide = guides.get(focus.id);
  const walkBefore = guide?.distToThreaten.get(keyOf(from)) ?? Number.POSITIVE_INFINITY;
  const walkAfter = guide?.distToThreaten.get(keyOf(to)) ?? Number.POSITIVE_INFINITY;

  const gainsReach = !canHitNow && canHitAtDest;
  const gainsHighGroundMelee =
    canHitAtDest && toElev > focusElev && toElev > fromElev && !actor.usedStandard;
  const gainsRangedVantage =
    rangedActor &&
    toElev > fromElev &&
    !canHitNow &&
    enemies.some(
      (e) =>
        hasCombatLineOfSight(state, to, e.position, actor.size, e.size) &&
        (!hasCombatLineOfSight(state, from, e.position, actor.size, e.size) ||
          combatCoverBonus(state, { ...actor, position: to }, e) <
            combatCoverBonus(state, actor, e)),
    );
  const closesIn = distAfter < distBefore || walkAfter < walkBefore;
  const descendsTowardEnemy = toElev < fromElev && !canHitNow && closesIn;

  // Nunca escalar sem ganho tático real (evita ciclos sobe-desce).
  if (!gainsReach && !gainsHighGroundMelee && !gainsRangedVantage && !descendsTowardEnemy && !closesIn) {
    return { action, score: -4, reasons: ["escaladaSemGanho"] };
  }

  let value = 0;
  if (gainsReach) {
    value += 25;
    reasons.push("alcancaAlvo");
  }
  if (gainsHighGroundMelee) {
    value += difficulty === "explorer" ? 5 : 11;
    reasons.push("terrenoElevado");
  }
  if (gainsRangedVantage) {
    value += 14;
    reasons.push("visaoElevada");
  }
  if (descendsTowardEnemy) {
    value += 16;
    reasons.push("desceParaPerseguir");
  } else if (closesIn && !canHitNow) {
    value += 10;
    reasons.push("aproximaEscalando");
  }

  // Se já tem ataque corpo a corpo em terreno igual/superior, não abandona ataque para escalar à toa.
  if (canHitNow && !gainsHighGroundMelee) {
    value -= 12;
  }

  // Risco de AoO na origem e risco de queda em descida >= 10 pés.
  const threatenedAtOrigin = enemies.some((e) =>
    isCombatThreatenedBy(state, from, actor.size, e.position, e.size, e.reachFeet),
  );
  if (threatenedAtOrigin) {
    value -= 8;
    reasons.push("riscoAoO");
  }
  const fallDice = fromElev > toElev ? climbFallDamageDice(fromElev - toElev) : 0;
  if (fallDice > 0) {
    value -= fallDice * 6 * (1 - pSuccess);
    reasons.push("riscoQueda");
  }
  if (action.accelerated) {
    value -= 2.5;
    reasons.push("acelerada");
  }

  const score = value * pSuccess;
  return { action, score, reasons };
}

function scoreAttackHitValue(
  state: CombatState,
  actor: Combatant,
  attack: AttackProfile,
  target: Combatant,
  difficulty: AiDifficulty,
  level: Cunning,
  profile: TacticalProfile,
  opts: { charge?: boolean; grabIntent?: CombatAction["grabIntent"]; damageMode?: "lethal" | "nonlethal";
    perceivedEnemies: readonly Combatant[]; conditionMissProbability?: Map<string, number> },
): { value: number; reasons: string[] } {
  const weights = difficultyWeights(difficulty);
  const reasons: string[] = [];
  const effectiveMode: "lethal" | "nonlethal" =
    opts.damageMode ?? (attack.defaultNonlethal ? "nonlethal" : "lethal");
  const isNonlethal = effectiveMode === "nonlethal";
  const sobCustodia = isNonlethal && attack.kind === "melee" && (actor.justiciarLevel ?? 0) >= 1;
  const modePenalty =
    isNonlethal && !attack.defaultNonlethal && !sobCustodia
      ? -4
      : !isNonlethal && Boolean(attack.defaultNonlethal)
        ? -4
        : 0;
  const hitProb = estimateHitProbability(state, actor, attack, target, {
    charge: opts.charge,
    penalty: (isGloballyGrappled(state, actor.id) ? -4 : 0) + modePenalty,
  });
  const avgDmg = expectedAttackDamage(actor, attack);
  let value = avgDmg * (0.4 + hitProb * 0.6);
  if (isNonlethal && !attack.defaultNonlethal && !sobCustodia) {
    // Criaturas/NPCs sem Sob Custódia não preferem golpe não letal com -4 por padrão.
    value -= 12;
    reasons.push("naoLetalPenalidade");
  } else if (sobCustodia && !target.undead && !target.construct && !target.nonlethalImmune) {
    const jLvl = actor.justiciarLevel ?? 0;
    const exaurirDice = jLvl >= 10 ? 4 : jLvl >= 7 ? 3 : jLvl >= 4 ? 2 : 1;
    const exposed =
      wouldFlank(state, actor, actor.position, target) ||
      target.flatFooted ||
      hasCondition(target, "flat-footed") ||
      hasCondition(target, "pinned");
    if (exposed) {
      const exaurirAvg = exaurirDice * 3.5;
      value += exaurirAvg * (0.4 + hitProb * 0.6) + (jLvl >= 2 ? 3 : 0);
      reasons.push(`exaurir+${exaurirDice}d6`);
    }
  } else if (isNonlethal && (target.undead || target.construct || target.nonlethalImmune)) {
    value = -20;
    reasons.push("imuneNaoLetal");
  }
  reasons.push(`danoEsperado=${avgDmg.toFixed(1)} pAcerto=${hitProb.toFixed(2)}`);

  // Onda M2: Bote (Pounce) e Investida Poderosa valorizam MUITO a investida!
  if (opts.charge) {
    if (findPounceAbility(actor) && (actor.naturalSlots?.length ?? 0) > 1) {
      const pounceExtra = avgDmg * ((actor.naturalSlots?.length ?? 2) - 1) * 0.85 + 14;
      value += pounceExtra;
      reasons.push(`bote=+${pounceExtra.toFixed(1)}`);
    }
    const pCharge = findPowerfulChargeAbility(actor);
    if (pCharge?.effect.damage) {
      const pcDmg = averageDiceExpr(pCharge.effect.damage);
      const gain = Math.max(8, (pcDmg - avgDmg) * (0.5 + hitProb * 0.5) + 12);
      value += gain;
      reasons.push(`investidaPoderosa=+${gain.toFixed(1)}`);
    }
  }

  // Valor da habilidade pós-acerto vem do mesmo teste de resistência do motor.
  // Não presume uma habilidade por espécie/nome; o ataque precisa constar no spec.
  // Efeitos já ativos não somam controle novamente, e sequência natural estima
  // a chance de aplicar a condição pela primeira vez sem rolar dados.
  if (!isOutOfFight(target) && target.hp > 0) {
    const common = { magicCircleEvilBonus: magicCircleEvilBonus(state, target, actor) };
    if (isChecksV3(state)) {
      for (const spec of actor.abilitiesSpec ?? []) {
        const effect = spec.effect;
        if (spec.trigger !== "on-hit" || effect.kind !== "save-effect" ||
            (spec.attackIds && !spec.attackIds.includes(attack.id)) ||
            !effect.save || typeof effect.saveDc !== "number") continue;
        const onFail = effect.onFail;
        if (!onFail) continue;
        const condition = onFail.condition;
        const descriptor = condition === "paralyzed" ? "paralysis" as const
          : condition === "shaken" || condition === "frightened" || condition === "panicked" ? "fear" as const
          : undefined;
        const fail = estimateSavingThrowFailureProbability(target, effect.save, effect.saveDc, {
          ...common, source: "ability", descriptor, sourceLabel: `${actor.name} · ${spec.name}`,
          immuneCreatureTypes: onFail.immuneCreatureTypes, immuneRaces: onFail.immuneRaces,
        });
        const p = hitProb * fail;
        let bonus = onFail.damage ? p * averageDiceExpr(onFail.damage) : 0;
        if (condition && !hasCondition(target, condition)) {
          const duration = onFail.durationDice ? averageDiceExpr(onFail.durationDice) : 5;
          const base = condition === "paralyzed" || condition === "petrified" ? 12 + 4 * Math.min(5, duration)
            : condition === "frightened" || condition === "panicked" ? 16 : 8;
          const key = `${target.id}:${condition}`;
          const stillUnaffected = opts.conditionMissProbability?.get(key) ?? 1;
          bonus += p * stillUnaffected * base;
          opts.conditionMissProbability?.set(key, stillUnaffected * (1 - p));
        }
        if (bonus > 0) {
          value += bonus * weights.control;
          reasons.push(`efeitoPosAcerto(${spec.id}) pFalha=${fail.toFixed(2)}`);
        }
      }
    }

    if (isTacticsV2(state) && !target.immuneToAbilityDamage) {
      for (const spec of findPoisonAbilities(actor, attack.id)) {
        const { saveDc, ability, abilityDamageDice } = spec.effect;
        if (typeof saveDc !== "number" || !ability || !abilityDamageDice) continue;
        const score = effectiveAbilityScoreDetailed(target, ability);
        if (score === null || score <= 0) continue;
        const fail = estimateSavingThrowFailureProbability(target, "fort", saveDc, {
          ...common, source: "poison", descriptor: "poison", sourceLabel: `${actor.name} · ${spec.name}`,
          poisonWardSuppressed: hasAntimagicSuppressionAt(state,target),
          immuneCreatureTypes: ["undead", "construct"],
        });
        const damage = averageDiceExpr(abilityDamageDice);
        // Dano a CON ameaça PV/vida; outros atributos podem impedir ação em zero.
        const utility = Math.min(score, damage) * (ability === "con" ? 3.5 : 2.5)
          + (damage >= score ? 12 : 0);
        const bonus = hitProb * fail * utility * weights.control;
        if (bonus > 0) {
          value += bonus;
          reasons.push(`veneno(${spec.id}) pFalha=${fail.toFixed(2)}`);
        }
      }
    }
  }

  if (avgDmg >= target.hp) {
    value += 6 * weights.focus;
    reasons.push("finalizacao");
  }

  // Avaliar Trip somente contra alvo em pé e derrubável (nunca desperdiçar valor em alvo já caído).
  const hasTrip =
    Boolean(attack.trip) ||
    Boolean(
      actor.abilitiesSpec?.some(
        (s) => s.effect.kind === "trip" && (!s.attackIds || s.attackIds.includes(attack.id)),
      ),
    );
  if (hasTrip && canTripTarget(actor, target)) {
    const tripProb = opposedWinProbability(tripAttackerBonus(actor), tripDefenderBonus(target));
    const tripValue = hitProb * tripProb * (profile === "pack" ? 10 : 7) * weights.control;
    value += tripValue;
    reasons.push(`trip=${tripValue.toFixed(1)}`);
  }

  // Avaliar Adesivo ou Improved Grab + Constrict.
  if (isTacticsV2(state) && holdsOnTarget(state, target.id).length === 0 && opts.grabIntent !== "off") {
    const adhesive = findAdhesiveAbility(actor, attack.id, target);
    const grab = findImprovedGrabAbility(actor, attack.id, target);
    const constrict = findConstrictAbility(actor);
    const constrictAvg = constrict?.effect.damage
      ? averageDiceExpr(constrict.effect.damage) +
        (constrict.effect.extraDamage ? averageDiceExpr(constrict.effect.extraDamage.dice) : 0)
      : 0;

    if (adhesive) {
      const holdValue = hitProb * (11 + constrictAvg * 0.5) * weights.control;
      value += holdValue;
      reasons.push(`adesivo=${holdValue.toFixed(1)}`);
    } else if (grab) {
      const memberMode = opts.grabIntent === "member" && Boolean(grab.effect.memberHoldAllowed);
      const penalty = memberMode ? (grab.effect.memberHoldPenalty ?? -20) : 0;
      const grabProb = opposedWinProbability(
        grappleModifier(actor, { memberPenalty: penalty }),
        grappleModifier(target),
      );
      const verbalLockBonus = grab.effect.blocksVerbal && target.casterLevel > 0 ? 6 : 0;
      const controlBase = (10 + constrictAvg + verbalLockBonus) * targetPriorityValue(target, difficulty, level);
      let grabScore = hitProb * grabProb * controlBase * weights.control;
      if (memberMode) {
        // Modo membro preserva ameaça e membros livres quando há mais inimigos por perto.
        const otherThreats = opts.perceivedEnemies.filter((e) => e.id !== target.id).length;
        if (otherThreats > 0 && difficulty !== "explorer") {
          grabScore += 3.5 * weights.multiLimb;
          reasons.push("membroLivre");
        } else {
          grabScore -= 4;
        }
      }
      value += grabScore;
      reasons.push(`grab=${grabScore.toFixed(1)}`);
    }
  }

  return { value, reasons };
}

/** Chance de ultrapassar RM (teste de NC, sem falha/sucesso automático 1/20). */
function spellPenetrationProbability(actor: Combatant, target: Combatant, action: CombatAction): number {
  const sr = effectiveSpellResistance(target);
  if (sr <= 0 || actor.id === target.id) return 1;
  const entry = actor.preparedEntries?.find((p) => p.entryId === action.preparedEntryId);
  const cl = entry?.viaAnyspell?.casterLevel ?? actor.casterLevel;
  return Math.max(0, Math.min(20, 21 + Math.max(1, cl) + penetrationBonus(actor) - sr)) / 20;
}

/** Projeção determinística de utilidade, não rolagem; só vítimas percebidas. */
function estimateControlSpell(
  state: CombatState, actor: Combatant, focus: Combatant, spell: SpellDef,
  action: CombatAction, effect: Extract<SpellEffectFamily, { kind: "control" }>,
  visibleEnemies: Combatant[],
): number {
  const ids = new Set(visibleEnemies.map((e) => e.id));
  const victims = spell.target === "area"
    ? areaVictims(state, actor, focus, spell).filter((v) => ids.has(v.id))
    : [focus];
  const dynamic = isChecksV3(state);
  const dc = 10 + spell.level + abilityModifier(actor.abilities[actor.spellAbility ?? "int"])
    + spellFocusBonus(actor, spell.school);
  const ctx = (v: Combatant) => ({
    source: "spell" as const, school: spell.school, descriptor: effect.descriptor,
    magicCircleEvilBonus: magicCircleEvilBonus(state, v, actor),
  });
  const failure = (v: Combatant) => estimateSavingThrowFailureProbability(
    v, effect.save, dc, ctx(v), { dynamic, naturalAuto: dynamic },
  );
  const eligible = (v: Combatant) =>
    !(effect.livingOnly && (v.undead || v.construct))
    && !(effect.humanoidOnly && !(v.creatureType ?? "humanoid").toLowerCase().includes("humanoid"))
    && !(dynamic && immunityReasonForSave(v, ctx(v)));
  // Mirrors existing snapshot DV estimates. Actual HD and correct SRD allocation
  // belong in a versioned engine update, not in a private AI-only approximation.
  const hd = (v: Combatant) => Math.max(1, Math.round(v.maxHp / (effect.colorSpray ? 5 : 4)));
  if (effect.hdBudget && usesSrdSleepAllocation(state)) {
    const knownIds = new Set([...ids, ...state.combatants.filter((c) => c.team === actor.team).map((c) => c.id)]);
    const chosen = allocateSleepTargets(state, focus, effect.hdBudget, spell.radiusFeet ?? 10, knownIds);
    return Math.max(0, chosen.reduce((total, v) => {
      if (srdSleepImmunity(v)) return total;
      const p = estimateSavingThrowFailureProbability(v, "will", dc, ctx(v), {
        dynamic: true, naturalAuto: true,
      }) * spellPenetrationProbability(actor, v, action);
      return total + (v.team === actor.team ? -45 : 36) * p;
    }, 0));
  }
  if (effect.hdBudget) {
    // The legacy resolver subtracts HD only on a failed save. Propagate the
    // exact distribution of remaining budget; no random samples/hidden targets.
    const budget = effect.hdBudget;
    let probs = Array<number>(budget + 1).fill(0);
    probs[budget] = 1;
    let value = 0;
    for (const victim of [...victims].filter(eligible).sort((a, b) => a.maxHp - b.maxHp)) {
      const cost = hd(victim);
      if (cost > (effect.maxTargetHd ?? budget) || cost > budget) continue;
      const p = failure(victim) * spellPenetrationProbability(actor, victim, action);
      const next = Array<number>(budget + 1).fill(0);
      for (let remaining = 0; remaining <= budget; remaining++) {
        const available = probs[remaining];
        if (remaining < cost) { next[remaining] += available; continue; }
        next[remaining - cost] += available * p;
        next[remaining] += available * (1 - p);
        if (!hasCondition(victim, "sleeping") && !hasCondition(victim, "unconscious")) {
          value += 36 * available * p;
        }
      }
      probs = next;
    }
    return value;
  }
  return victims.filter(eligible).reduce((value, v) => {
    if (effect.maxTargetHd && hd(v) > effect.maxTargetHd) return value;
    if (effect.descriptor === "fear" && (hasCondition(v, "panicked") || hasCondition(v, "frightened"))) return value;
    const already = v.activeEffects?.some((active) => active.effectSpecId === effect.effectId && (active.remainingRounds ?? Infinity) > 1);
    if (already || (effect.onFailCondition && hasCondition(v, effect.onFailCondition))) return value;
    if (effect.colorSpray && hd(v) > 4) return value; // runtime has no condition beyond 4 DV.
    if (hasCondition(v, "unconscious") || hasCondition(v, "petrified")) return value;
    const fail = failure(v);
    const failValue = effect.colorSpray
      ? (hd(v) <= 2 ? 36 : 22)
      : effect.onFailCondition === "paralyzed" || effect.onFailCondition === "panicked" ? 36
      : effect.onFailCondition === "frightened" || effect.onFailCondition === "dazed" ? 24
      : effect.onFailSlowed || effect.onFailCondition === "entangled" ? 20 : 10;
    const saveValue = effect.onSaveCondition && !hasCondition(v, effect.onSaveCondition) ? 5 : 0;
    return value + spellPenetrationProbability(actor, v, action) * (fail * failValue + (1 - fail) * saveValue);
  }, 0);
}

function scoreAction(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  difficulty: AiDifficulty,
  guides: Map<string, TerrainApproachGuide>,
  visibleEnemyIds?: ReadonlySet<string> | null,
): ScoredAction {
  const level = cunning(actor);
  const profile = resolveProfile(actor);
  const weights = difficultyWeights(difficulty);
  const enemies = livingEnemies(state, actor, visibleEnemyIds);
  const reach = effectiveReach(actor);
  const reasons: string[] = [];
  const terrain = hasTerrain(state.map);
  const rangedActor = hasRangedOption(actor);
  const actorFlightProfile = getBestFlightCapability(actor, {
    inAntimagic: hasAntimagicSuppressionAt(state, actor),
  });
  const canFly = Boolean(actorFlightProfile);

  // Criaturas terrestres melee sem ataque à distância priorizam inimigos alcançáveis
  // (no chão ou via rampa) e nunca ficam presas tentando bater em voador fora de alcance.
  const reachableEnemies =
    !rangedActor && !canFly
      ? enemies.filter((e) => {
          if (isCombatantAirborne(state.map, e)) {
            const eElev = combatantElevationFeet(state.map, e);
            return eElev - elevationAt(state.map, e.position) <= reach;
          }
          return terrain ? Boolean(guides.get(e.id)?.reachableFromCurrent) : true;
        })
      : enemies;
  const focusPool = reachableEnemies.length > 0 ? reachableEnemies : enemies;

  const weakest = [...focusPool].sort(
    (a, b) =>
      a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp) ||
      a.hp - b.hp ||
      a.id.localeCompare(b.id),
  )[0];
  const minDist = enemies.reduce(
    (best, enemy) => Math.min(best, combatDistanceFeet(state, actor, enemy)),
    Number.POSITIVE_INFINITY,
  );
  const closest = [...focusPool].sort(
    (a, b) =>
      combatDistanceFeet(state, actor, a) - combatDistanceFeet(state, actor, b) ||
      a.hp - b.hp ||
      a.id.localeCompare(b.id),
  )[0];
  const focus =
    level === "smart" || (difficulty === "nightmare" && level !== "mindless" && level !== "animal")
      ? weakest
      : closest;

  if (action.type === "stand-up") {
    return { action, score: 54, reasons: ["levantar"] };
  }

  if (action.type === "climb") {
    return scoreClimbAction(state, actor, action, enemies, focus, reach, difficulty, guides);
  }

  if (action.type === "fly" && focus) {
    if (!actorFlightProfile) return { action, score: 0, reasons: ["semVoo"] };
    const destPos = action.destination ?? actor.position;
    const destElev = action.destinationElevationFeet ?? combatantElevationFeet(state.map, actor);
    const focusElev = combatantElevationFeet(state.map, focus);
    const curAirborne = isCombatantAirborne(state.map, actor);
    const groundedAtEnd = destElev <= elevationAt(state.map, destPos);

    // Avalia risco de estol (manobrabilidade sem pairar exige velocidade mínima para frente na rodada!)
    const pathLenSteps = Math.max(0, (action.flightPath?.length ?? 1) - 1);
    const horizSteps = action.flightPath
      ? action.flightPath.slice(1).filter((p, idx) => {
          const prev = action.flightPath![idx]!;
          return p.x !== prev.x || p.y !== prev.y;
        }).length
      : 0;
    const projectedForward = (actor.flight?.forwardMovedThisTurnFeet ?? 0) + horizSteps * 5;
    const avoidsStall =
      actorFlightProfile.canHover ||
      groundedAtEnd ||
      projectedForward >= actorFlightProfile.minForwardFeet;
    const currentlyAtStallRisk =
      curAirborne &&
      !actorFlightProfile.canHover &&
      (actor.flight?.forwardMovedThisTurnFeet ?? 0) < actorFlightProfile.minForwardFeet;

    // Sem ação padrão sobrando, só voa se precisar evitar estol ou recuar em segurança.
    const hasStandardLeft = !actor.usedStandard || (actor.extraStandardRemaining ?? 0) > 0;
    if (!hasStandardLeft && !currentlyAtStallRisk) {
      return { action, score: 0, reasons: ["semPadraoParaVoar"] };
    }

    if (action.flightIntent === "hover") {
      if (!actorFlightProfile.canHover) return { action, score: 0, reasons: ["naoPodePairar"] };
      return { action, score: 0.5, reasons: ["pairar"] };
    }

    const distBefore = combatDistanceFeet(state, actor, focus);
    const distAfter = terrainDistanceFeet(
      state.map,
      destPos,
      actor.size,
      focus.position,
      focus.size,
      destElev,
      focusElev,
    );
    const canMeleeAfter = canMeleeReach(
      state,
      destPos,
      actor.size,
      reach,
      focus.position,
      focus.size,
      destElev,
      focusElev,
    );
    const readyBreathRangeFeet = (actor.abilitiesSpec ?? []).reduce((best, s) => {
      if (s.effect.kind !== "breath-weapon") return best;
      const cdUntil = actor.abilityState?.[s.id]?.cooldownUntilRound ?? 0;
      if (cdUntil > state.round) return best;
      return Math.max(best, s.effect.rangeFeet ?? 30);
    }, 0);
    const hasReadyBreath = readyBreathRangeFeet > 0;
    const hasBreathOrRanged =
      rangedActor ||
      hasReadyBreath ||
      actor.spells.some((s) => s.remaining > 0);

    // Criatura no solo só prefere decolar se o alvo estiver elevado/aéreo, se tiver sopro/ataque à distância
    // para vantagem aérea, ou se a rota terrestre estiver bloqueada (evita saltos desnecessários em arena plana).
    const focusElevatedOrAirborne =
      isCombatantAirborne(state.map, focus) ||
      focusElev > combatantElevationFeet(state.map, actor);

    let score = 0;
    if (currentlyAtStallRisk && avoidsStall) {
      // Prioridade máxima: manter sustentação ou pousar sem entrar em estol!
      score += 35;
      reasons.push(groundedAtEnd ? "pousoEvitaEstol" : "mantemVelocidadeMinima");
    } else if (!avoidsStall && !groundedAtEnd) {
      // Evita escolher trajetos curtos que deixariam a criatura em estol no fim do turno
      score -= 18;
      reasons.push("riscoEstol");
    }

    const optimalAirRange = Math.max(35, readyBreathRangeFeet);
    if (
      !groundedAtEnd &&
      avoidsStall &&
      hasBreathOrRanged &&
      destElev >= 15 &&
      destElev <= 45 &&
      distAfter <= optimalAirRange
    ) {
      // Voador com sopro/magia/arco mantém superioridade aérea dentro do alcance 3D real!
      score += 34;
      reasons.push("vantagemAereaAlcance");
    } else if (canMeleeAfter) {
      if (!curAirborne && !focusElevatedOrAirborne && !terrain) {
        score += 18;
      } else {
        score += 24;
        if (!groundedAtEnd && destElev <= focusElev + reach) {
          score += 3;
        }
      }
      reasons.push("vooAlcanceMelee");
    } else if (curAirborne && !groundedAtEnd && avoidsStall && hasBreathOrRanged && destElev >= 15) {
      score += 22 + Math.max(0, 6 - Math.abs(distAfter - optimalAirRange) / 10);
      reasons.push("patrulhaAerea");
    } else if (distAfter < distBefore) {
      score += (curAirborne || focusElevatedOrAirborne ? 14 : 9) + Math.min(8, (distBefore - distAfter) / 5);
      reasons.push("aproximacaoAerea");
    } else if (currentlyAtStallRisk && avoidsStall) {
      score += Math.max(0, 10 - distAfter / 10);
    }

    if (groundedAtEnd && curAirborne && (hasReadyBreath || rangedActor)) {
      score -= 14;
      reasons.push("evitaPerderVantagemAerea");
    }

    // Penaliza custo excessivo e prefere caminhos limpos
    score -= pathLenSteps * 0.2;
    if (!avoidsStall && !currentlyAtStallRisk) {
      return { action, score: Math.max(0, score), reasons };
    }
    return { action, score: Math.max(0, score), reasons };
  }

  // Priorizar escape quando o próprio monstro está preso como vítima (ou algemado).
  if (action.type === "grapple-escape") {
    const fixedEscape = (dc: number, bonus: number, kind: string): ScoredAction => {
      const prob = fixedD20CheckProbability(bonus, dc);
      return { action, score: prob === 0 ? 3 : 44 + prob * 20,
        reasons: [`${kind}(${action.escapeMethod}) p=${prob.toFixed(2)}`] };
    };
    const strength = abilityModifier(effectiveAbilityScore(actor, "str"));
    if (action.holdId === "restraint" && actor.restraint) {
      const ea = action.escapeMethod === "escape-artist";
      const bonus = ea ? escapeArtistModifier(actor) : strength;
      if (bonus === null) return { action, score: 0, reasons: ["semArteDaFuga"] };
      return fixedEscape(ea ? actor.restraint.useRopeDc : actor.restraint.strengthDc, bonus, "escaparAmarras");
    }
    if (hasCondition(actor, "engulfed") && actor.engulfedById && action.holdId === `engulf:${actor.engulfedById}`) {
      const engulfer = state.combatants.find(c => c.id === actor.engulfedById);
      const bonus = action.escapeMethod === "escape-artist" ? escapeArtistModifier(actor) : strength;
      if (bonus === null) return { action, score: 0, reasons: ["semArteDaFuga"] };
      return fixedEscape(engulfEscapeDc(engulfer), bonus, "escaparEngolfamento");
    }
    const hold = holdsOnTarget(state, actor.id).find((h) => h.id === action.holdId);
    if (!hold) return { action, score: 0, reasons: ["holdInvalido"] };
    const grappler = state.combatants.find((c) => c.id === hold.grapplerId);
    if (!grappler) return { action, score: 0, reasons: ["semAgarrador"] };
    let prob = 0.25;
    if (hold.mode === "adhesive" || action.escapeMethod === "strength") {
      return fixedEscape(adhesiveEscapeDc(grappler, hold), strength, "escaparAdesivo");
    } else if (action.escapeMethod === "escape-artist") {
      const ea = escapeArtistModifier(actor);
      if (ea === null) return { action, score: 0, reasons: ["semArteDaFuga"] };
      prob = opposedWinProbability(
        ea,
        grappleModifier(grappler, { memberPenalty: hold.mode === "member" ? -20 : 0 }),
      );
    } else {
      prob = opposedWinProbability(
        grappleModifier(actor),
        grappleModifier(grappler, { memberPenalty: hold.mode === "member" ? -20 : 0 }),
      );
    }
    const base = profile === "caster" ? 46 : 38;
    const score = base + prob * 18;
    return { action, score, reasons: [`escapar(${action.escapeMethod}) p=${prob.toFixed(2)}`] };
  }

  if (action.type === "grapple-pin") {
    const hold = (state.holds ?? []).find((h) => h.id === action.holdId);
    const target = enemies.find((e) => e.id === action.targetId);
    if (!hold || !target) return { action, score: 0, reasons: ["semAlvo"] };
    const winProb = opposedWinProbability(grappleModifier(actor), grappleModifier(target));
    const wantsHogTie =
      (actor.justiciarLevel ?? 0) >= 5 &&
      (actor.justiciarLevel ?? 0) < 8 &&
      (actor.restraints?.some((r) => r.count > 0) ?? false);
    const score = wantsHogTie ? 44 + winProb * 18 : 18 + winProb * 10;
    return { action, score, reasons: [`imobilizar p=${winProb.toFixed(2)}`] };
  }

  if (action.type === "grapple-hog-tie") {
    const target = enemies.find((e) => e.id === action.targetId);
    if (!target) return { action, score: 0, reasons: ["semAlvo"] };
    const winProb = opposedWinProbability(grappleModifier(actor), grappleModifier(target));
    return { action, score: 56 + winProb * 20, reasons: [`algemar p=${winProb.toFixed(2)}`] };
  }

  if (action.type === "grapple-damage") {
    const hold = (state.holds ?? []).find((h) => h.id === action.holdId);
    const target = enemies.find((e) => e.id === action.targetId);
    if (!hold || !target) return { action, score: 0, reasons: ["semAlvo"] };
    const actorPenalty = hold.grapplerId === actor.id && hold.mode === "member" ? -20 : 0;
    const oppPenalty = hold.grapplerId === target.id && hold.mode === "member" ? -20 : 0;
    const winProb = opposedWinProbability(
      grappleModifier(actor, { memberPenalty: actorPenalty }),
      grappleModifier(target, { memberPenalty: oppPenalty }),
    );
    const constrict = findConstrictAbility(actor);
    const avgDmg = constrict?.effect.damage
      ? averageDiceExpr(constrict.effect.damage) +
        (constrict.effect.extraDamage ? averageDiceExpr(constrict.effect.extraDamage.dice) : 0)
      : expectedAttackDamage(
          actor,
          actor.attacks.find((a) => a.id === hold.initiatingAttackId) ?? actor.attacks[0],
        );
    // Se segura em modo membro e ainda há outro alvo livre alcançável, só prefere constrict se for superior.
    const score = 34 + winProb * (avgDmg * 1.4 + (constrict ? 12 : 4)) * weights.control;
    return {
      action,
      score,
      reasons: [`constrição/danoAgarrar p=${winProb.toFixed(2)} dano=${avgDmg.toFixed(1)}`],
    };
  }

  if (action.type === "grapple-release") {
    const hold = holdsByGrappler(state, actor.id).find((h) => h.id === action.holdId);
    if (!hold) return { action, score: 0, reasons: ["semVinculo"] };
    const target = state.combatants.find((c) => c.id === hold.targetId);
    if (!target || isOutOfFight(target)) {
      return { action, score: 48, reasons: ["soltarAlvoCaido"] };
    }
    return { action, score: -5, reasons: ["manterVinculo"] };
  }

  if (action.type === "grapple-start") {
    const target = enemies.find((e) => e.id === action.targetId);
    if (!target || holdsOnTarget(state, target.id).length > 0) {
      return { action, score: 0, reasons: ["alvoJaPresoOuInvalido"] };
    }
    // Não escolher agarrar básico aleatoriamente sem aptidão real (evita goblins/lobos agarrarem sem motivo).
    const hasGrappleAptitude =
      hasFeat(actor, "improved-grapple") ||
      Boolean(findConstrictAbility(actor)) ||
      profile === "controller";
    if (!hasGrappleAptitude) {
      return { action, score: 4, reasons: ["semAptidaoAgarrar"] };
    }
    const winProb = opposedWinProbability(grappleModifier(actor), grappleModifier(target));
    if (winProb < 0.45) return { action, score: 6, reasons: ["baixaChanceAgarrar"] };
    const aooRisk = !hasFeat(actor, "improved-grapple") ? -6 : 2;
    const score =
      26 +
      winProb * 18 * targetPriorityValue(target, difficulty, level) * weights.control +
      aooRisk;
    return { action, score, reasons: [`agarrarBasico p=${winProb.toFixed(2)}`] };
  }

  if (action.type === "monster-ability" && action.abilityId) {
    const spec = (actor.abilitiesSpec ?? []).find((s) => s.id === action.abilityId);
    if (!spec) return { action, score: 0, reasons: ["habilidadeInvalida"] };

    if (spec.effect.kind === "breath-weapon") {
      const target = enemies.find((e) => e.id === action.targetId);
      if (!target) return { action, score: 0, reasons: ["semAlvoSopro"] };
      const { enemies: actualEnemies, allies: hitAllies } = estimateBreathVictims(
        state,
        actor,
        spec,
        target.position,
      );
      // A resolução pode atingir inimigos que a IA não enxerga, mas escolher o cone
      // não pode ganhar valor por conhecer sua posição/defesa secreta.
      const hitEnemies = actualEnemies.filter((unit) => enemies.some((visible) => visible.id === unit.id));
      if (hitEnemies.length === 0) return { action, score: 0, reasons: ["soproVazio"] };
      const avgBreath = spec.effect.damage ? averageDiceExpr(spec.effect.damage) : 0;
      const save = spec.effect.save ?? "ref";
      const dc = spec.effect.saveDc ?? 15;
      const value = (victim: Combatant) => {
        const failProb = estimateSavingThrowFailureProbability(victim, save, dc, {
          source: "ability",
          sourceLabel: `${actor.name} · ${spec.name}`,
          halfOnSave: spec.effect.onSave === "half",
          evasionEligible: save === "ref" && spec.effect.onSave === "half",
          magicCircleEvilBonus: magicCircleEvilBonus(state, victim, actor),
        });
        const half = spec.effect.onSave === "half";
        const negates = spec.effect.onSave === "negates";
        const postSave = (passed: boolean) =>
          save === "ref" && half
            ? applyReflexDamageWithEvasion(avgBreath, passed, victim).damage
            : passed ? (negates ? 0 : Math.floor(avgBreath / 2)) : avgBreath;
        const condition = spec.effect.onFail?.condition;
        const controlValue = condition && !hasCondition(victim, condition)
          ? (condition === "petrified" ? 20 : 6) * failProb
          : 0;
        return failProb * postSave(false) + (1 - failProb) * postSave(true) + controlValue;
      };
      const expectedEnemyValue = hitEnemies.reduce((sum, victim) => sum + value(victim), 0);
      const friendlyPenalty = level === "smart"
        ? hitAllies.reduce((sum, ally) => sum + value(ally) * 0.9, 0)
        : hitAllies.length * 4;
      const multiBonus = hitEnemies.length >= 2 ? 16 * (hitEnemies.length - 1) : 0;
      const score = 38 + expectedEnemyValue * 0.8 + multiBonus - friendlyPenalty;
      return {
        action,
        score,
        reasons: [`sopro(${spec.name}) alvos=${hitEnemies.length}`],
      };
    }

    if (spec.effect.kind === "web") {
      const target = enemies.find((e) => e.id === action.targetId);
      if (!target) return { action, score: 0, reasons: ["semAlvoTeia"] };
      if (hasCondition(target, "entangled")) return { action, score: 4, reasons: ["jaEnredado"] };
      const dist = combatDistanceFeet(state, actor, target);
      const outOfMeleeBonus = dist > reach ? 18 : 6;
      const priority = targetPriorityValue(target, difficulty, level);
      const score = 36 + outOfMeleeBonus + 10 * priority * weights.control;
      return { action, score, reasons: [`teia->${target.id}`] };
    }

    if (spec.effect.kind === "gaze") {
      const target = enemies.find((e) => e.id === action.targetId);
      if (!target || hasCondition(target, spec.effect.onFail?.condition ?? "petrified")) {
        return { action, score: 0, reasons: ["alvoImuneOlhar"] };
      }
      const dc = spec.effect.saveDc ?? 13;
      const failProb = estimateSavingThrowFailureProbability(target, spec.effect.save ?? "fort", dc, {
        source: "ability",
        sourceLabel: `${actor.name} · ${spec.name}`,
        immuneCreatureTypes: spec.effect.onFail?.immuneCreatureTypes ?? ["construct", "undead"],
        magicCircleEvilBonus: magicCircleEvilBonus(state, target, actor),
      });
      if (failProb === 0) return { action, score: 0, reasons: ["alvoImuneOlhar"] };
      const score = 44 + failProb * 28 * targetPriorityValue(target, difficulty, level) * weights.control;
      return { action, score, reasons: [`olharPetrificante pFalha=${failProb.toFixed(2)}`] };
    }

    if (spec.effect.kind === "frightful-presence") {
      const radius = spec.effect.radiusFeet ?? 30;
      const unfeared = enemies.filter(
        (e) =>
          !hasCondition(e, "frightened") &&
          !hasCondition(e, "panicked") &&
          !hasCondition(e, "shaken") &&
          combatDistanceFeet(state, actor, e) <= radius &&
          hasCombatantLineOfSight(state, actor, e),
      );
      const dc = spec.effect.saveDc ?? 16;
      const expected = unfeared.reduce((sum, v) => sum + estimateSavingThrowFailureProbability(
        v, "will", dc, {
          source: "ability", descriptor: "fear", sourceLabel: spec.name,
          magicCircleEvilBonus: magicCircleEvilBonus(state, v, actor),
        },
      ), 0);
      if (expected === 0) return { action, score: 0, reasons: ["todosImunesOuComMedo"] };
      return { action, score: expected * 40 * weights.control,
        reasons: [`presencaAterradora esperados=${expected.toFixed(2)}`] };
    }

    if (spec.effect.kind === "engulf") {
      const pathKeys = new Set((action.path ?? []).slice(1).map(keyOf));
      const victims = enemies.filter((e) => pathKeys.has(keyOf(e.position)) && !hasCondition(e, "engulfed"));
      if (victims.length === 0) return { action, score: 0, reasons: ["engolfarVazio"] };
      const refDc = spec.effect.saveDc ?? 13;
      const fortDc = spec.effect.engulfParalysisDc;
      const acid = spec.effect.engulfAcidDice ? averageDiceExpr(spec.effect.engulfAcidDice) : 0;
      const duration = spec.effect.engulfParalysisDurationDice ? averageDiceExpr(spec.effect.engulfParalysisDurationDice) : 3;
      let expected = 0;
      for (const v of victims) {
        const common = { source: "ability" as const, magicCircleEvilBonus: magicCircleEvilBonus(state, v, actor) };
        const engulf = estimateSavingThrowFailureProbability(v, "ref", refDc, {
          ...common, sourceLabel: `${actor.name} · ${spec.name}`,
        });
        const paralysis = fortDc && !hasCondition(v, "paralyzed")
          ? estimateSavingThrowFailureProbability(v, "fort", fortDc, {
            ...common, descriptor: "paralysis", sourceLabel: `${actor.name} · Paralisia`,
            immuneCreatureTypes: ["undead", "construct"],
          }) : 0;
        // Conservative: a passed Reflex save normally escapes. We don't inspect
        // occupancy of unseen creatures to decide whether escape space exists.
        expected += engulf * (30 + acid + paralysis * (12 + 4 * Math.min(5, duration)));
      }
      const score = 30 + expected * weights.control;
      return { action, score, reasons: [`engolfar alvos=${victims.length} valor=${expected.toFixed(2)}`] };
    }

    if (spec.effect.kind === "trample") {
      const pathKeys = new Set((action.path ?? []).slice(1).map(keyOf));
      const trampledCount = enemies.filter((e) => pathKeys.has(keyOf(e.position))).length;
      if (trampledCount === 0) return { action, score: 0, reasons: ["atropelarVazio"] };
      const avgTrample = spec.effect.damage ? averageDiceExpr(spec.effect.damage) : 14;
      const score = 42 + trampledCount * (avgTrample * 0.85 + 8);
      return { action, score, reasons: [`atropelar alvos=${trampledCount}`] };
    }

    return { action, score: 25, reasons: [`habilidade:${spec.id}`] };
  }

  if ((action.type === "cast" || action.type === "convert-cleric-inflict") && action.spellId) {
    let spell;
    try {
      spell = getSpell(action.spellId);
    } catch {
      return { action, score: 0, reasons: ["magiaInvalida"] };
    }
    const effect = getSpellEffect(spell.id);
    if (effect?.kind === "p6-multi-damage") {
      const targetEnemy = enemies.find((e) => e.id === action.targetId);
      if (
        !targetEnemy ||
        targetEnemy.construct ||
        /\bconstruct\b/i.test(targetEnemy.creatureType ?? "") ||
        targetEnemy.undead ||
        /\bundead\b/i.test(targetEnemy.creatureType ?? "")
      ) {
        return { action, score: 0, reasons: [`imuneDesidratacao:${spell.id}`] };
      }
      return {
        action,
        score: 32 + (focus && targetEnemy.id === focus.id ? 6 * weights.focus : 0),
        reasons: [`desidratacaoMultiAlvo:${spell.id}`],
      };
    }
    if (effect?.kind === "mass-negative-energy") {
      const targetEnemy = enemies.find((e) => e.id === action.targetId);
      if (targetEnemy) {
        if (
          targetEnemy.construct ||
          /\bconstruct\b/i.test(targetEnemy.creatureType ?? "") ||
          targetEnemy.undead ||
          /\bundead\b/i.test(targetEnemy.creatureType ?? "") ||
          hasDeathWardProtection(targetEnemy).active
        ) {
          return { action, score: 0, reasons: [`imuneEnergiaNegativa:${spell.id}`] };
        }
        return {
          action,
          score: 28 + (focus && targetEnemy.id === focus.id ? 6 * weights.focus : 0),
          reasons: [`energiaNegativaMassa:${spell.id}`],
        };
      }
      const undeadAlly = state.combatants.find(
        (c) =>
          c.id === action.targetId &&
          c.team === actor.team &&
          !hasCondition(c, "dead") &&
          c.hp > 0 &&
          c.hp < c.maxHp &&
          (c.undead || /\bundead\b/i.test(c.creatureType ?? "")),
      );
      if (undeadAlly) {
        return { action, score: 26, reasons: [`curaMortoVivo:${spell.id}`] };
      }
      return { action, score: 0, reasons: ["semAlvoEnergiaNegativa"] };
    }
    if (spell.target === "enemy" || spell.target === "area") {
      const target = enemies.find((e) => e.id === action.targetId);
      if (!target) return { action, score: 0, reasons: ["semAlvo"] };
      if (action.spellId === "magic-missile") {
        return {
          action,
          score: 40 + (focus && target.id === focus.id ? 8 * weights.focus : 0),
          reasons: ["misseisMagicos"],
        };
      }
      if (effect?.kind === "area-damage" && effect.affectsAlliesAndSelf) {
        const perceivedEnemyIds = new Set(enemies.map((e) => e.id));
        const victims = collectAreaDamageSpellVictims(state, actor, target, spell, actor.casterLevel);
        const enemiesHit = victims.filter((v) => perceivedEnemyIds.has(v.id)).length;
        const alliesHit = victims.filter((v) => v.team === actor.team).length;
        const score = Math.max(0, enemiesHit * 24 - alliesHit * 36);
        return {
          action,
          score,
          reasons: [`areaFogoDivino(${spell.id}) inimigos=${enemiesHit} aliados=${alliesHit}`],
        };
      }
      if (effect?.kind === "control") {
        const value = estimateControlSpell(state, actor, target, spell, action, effect, enemies);
        return { action, score: value * weights.control, reasons: [`controle(${spell.id}) valor=${value.toFixed(2)}`] };
      }
      return { action, score: 24, reasons: [`magia:${spell.id}`] };
    }
    if (spell.target === "ally") {
      const ally = state.combatants.find(
        (c) =>
          c.id === action.targetId &&
          c.team === actor.team &&
          !hasCondition(c, "dead") &&
          c.hp > -10,
      );
      if (ally) return { action, score: 20, reasons: [`suporte:${spell.id}`] };
      const effect = getSpellEffect(spell.id);
      const undeadEnemy =
        effect?.kind === "cure"
          ? enemies.find((e) => e.id === action.targetId && (e.undead || /\bundead\b/i.test(e.creatureType ?? "")))
          : undefined;
      if (undeadEnemy) {
        return { action, score: 26, reasons: [`energiaPositiva:${spell.id}`] };
      }
      return { action, score: 0, reasons: ["semAliado"] };
    }
    return { action, score: 20, reasons: [`suporte:${spell.id}`] };
  }

  if (action.type === "full-attack") {
    if (action.sequence && action.sequence.length > 0) {
      let total = 32;
      const targetsHit = new Set<string>();
      const grabbedTargets = new Set<string>();
      const conditionMissProbability = new Map<string, number>();
      let hasMemberHoldStep = false;
      let hasNormalHoldStep = false;
      for (const step of action.sequence) {
        const target = enemies.find((e) => e.id === step.targetId);
        const attack = actor.attacks.find((a) => a.id === step.attackId);
        if (!target || !attack) continue;
        targetsHit.add(target.id);
        const effectiveIntent =
          grabbedTargets.has(target.id) ? "off" : (step.grabIntent ?? action.grabIntent);
        const evalStep = scoreAttackHitValue(state, actor, attack, target, difficulty, level, profile, {
          grabIntent: effectiveIntent, perceivedEnemies: enemies, conditionMissProbability,
        });
        total += evalStep.value;
        if (effectiveIntent !== "off" && findImprovedGrabAbility(actor, attack.id, target)) {
          grabbedTargets.add(target.id);
          if (effectiveIntent === "member") hasMemberHoldStep = true;
          else hasNormalHoldStep = true;
        }
        reasons.push(`${step.slotId}->${target.id}(${evalStep.value.toFixed(1)})`);
      }
      const otherThreats = enemies.filter((e) => !grabbedTargets.has(e.id)).length;
      if (hasNormalHoldStep && otherThreats > 0 && difficulty !== "explorer") {
        // Entrar em agarrar normal com outro inimigo livre ao lado expõe a CA (perde Des e ameaça).
        total -= 6 * weights.multiLimb;
        reasons.push("expostoNormalGrab");
      }
      if (targetsHit.size >= 2 && difficulty !== "explorer") {
        // Controlador multi-membro dividindo controle e pressão contra 2 heróis!
        total += (hasMemberHoldStep ? 11 : 7) * weights.multiLimb;
        reasons.push("multiAlvo");
      }
      const rend = findRendAbility(actor);
      if (rend?.effect.damage) {
        const rendCounts = new Map<string, number>();
        for (const step of action.sequence) {
          if (!rend.attackIds || rend.attackIds.includes(step.attackId)) {
            rendCounts.set(step.targetId, (rendCounts.get(step.targetId) ?? 0) + 1);
          }
        }
        const minHits = rend.effect.minHits ?? 2;
        for (const count of rendCounts.values()) {
          if (count >= minHits) {
            const rendBonus = averageDiceExpr(rend.effect.damage) * 0.75 + 6;
            total += rendBonus;
            reasons.push(`dilacerar=+${rendBonus.toFixed(1)}`);
            break;
          }
        }
      }
      if (holdsByGrappler(state, actor.id).length > 0) {
        // Já segura A com um membro; usar membros livres contra B é taticamente excelente.
        total += 6 * weights.multiLimb;
        reasons.push("membroLivreAtaca");
      }
      return { action, score: total, reasons };
    }
    const target = enemies.find((e) => e.id === action.targetId);
    const attack = actor.attacks.find((a) => a.id === action.attackId) ?? actor.attacks[0];
    if (!target || !attack) return { action, score: 0, reasons: ["semAlvo"] };
    const evalAtk = scoreAttackHitValue(state, actor, attack, target, difficulty, level, profile, {
      grabIntent: action.grabIntent,
      damageMode: action.damageMode,
      perceivedEnemies: enemies,
    });
    let score = 34 + evalAtk.value * 1.45;
    if (level === "smart" && weakest && target.id === weakest.id) score += 10 * weights.focus;
    if (level !== "smart" && closest && target.id === closest.id) score += 8;
    if (level === "smart" && wouldFlank(state, actor, actor.position, target)) {
      score += 4 * weights.flank;
    }
    return { action, score, reasons: ["ataqueTotal", ...evalAtk.reasons] };
  }

  if (action.type === "attack" || action.type === "charge") {
    const target = enemies.find((e) => e.id === action.targetId);
    const attack = actor.attacks.find((a) => a.id === action.attackId) ?? actor.attacks[0];
    if (!target || !attack) return { action, score: 0, reasons: ["semAlvo"] };
    const evalAtk = scoreAttackHitValue(state, actor, attack, target, difficulty, level, profile, {
      charge: action.type === "charge",
      grabIntent: action.grabIntent,
      damageMode: action.damageMode,
      perceivedEnemies: enemies,
    });
    let score = 30 + evalAtk.value;
    if (level === "smart" && weakest && target.id === weakest.id) score += 10 * weights.focus;
    if (level !== "smart" && combatDistanceFeet(state, actor, target) <= minDist) score += 8;
    if (action.type === "charge") score += profile === "brute" ? 6 : 4;
    if (
      (level === "animal" || level === "mindless") &&
      combatDistanceFeet(state, actor, target) <= reach
    ) {
      score += 6;
    }
    if (
      (level === "smart" || profile === "pack") &&
      wouldFlank(state, actor, actor.position, target)
    ) {
      score += (profile === "pack" ? 5 : 4) * weights.flank;
      reasons.push("flanco");
    }
    // Se já segura um alvo com membro livre e ataca outro alvo no alcance, valoriza pressão dupla.
    if (holdsByGrappler(state, actor.id).length > 0 && !holdsByGrappler(state, actor.id).some((h) => h.targetId === target.id)) {
      score += 5 * weights.multiLimb;
      reasons.push("ataqueMembroLivre");
    }
    return { action, score, reasons: [action.type, ...evalAtk.reasons, ...reasons] };
  }

  if (action.type === "five-foot-step" && action.destination && focus) {
    if (actor.usedStandard && (actor.extraStandardRemaining ?? 0) <= 0) {
      return { action, score: 0, reasons: ["semPadrao"] };
    }
    const before = combatDistanceFeet(state, actor, focus);
    const after = terrainDistanceFeet(state.map, action.destination, actor.size, focus.position, focus.size);
    const flank =
      (level === "smart" || (profile === "pack" && difficulty !== "explorer")) &&
      wouldFlank(state, actor, action.destination, focus);
    if (terrain) {
      const guide = guides.get(focus.id);
      if (guide && !guide.reachableFromCurrent) {
        const guardCur = guide.distToGuardExit.get(keyOf(actor.position));
        const guardDest = guide.distToGuardExit.get(keyOf(action.destination));
        if (guardDest === undefined || (guardCur !== undefined && guardDest >= guardCur)) {
          return { action, score: 0, reasons: ["mantemGuarda"] };
        }
      }
      if (after >= before && !flank) return { action, score: 0, reasons: ["ajusteNeutro"] };
    }
    if (after >= before && !flank) return { action, score: 3, reasons: ["ajusteNeutro"] };
    let score = after <= reach ? 26 : 4;
    if (flank) {
      score += 15 * weights.flank;
      reasons.push("buscaFlanco");
    }
    return { action, score, reasons };
  }

  if (action.type === "withdraw" && action.destination && focus) {
    if (level === "mindless") return { action, score: 0, reasons: ["semMente"] };
    const fleeing = actor.hp < actor.maxHp / 3;
    const before = combatDistanceFeet(state, actor, focus);
    const after = terrainDistanceFeet(state.map, action.destination, actor.size, focus.position, focus.size);
    if (!fleeing || after <= before) return { action, score: 0, reasons: ["naoRecua"] };
    return { action, score: 22 + (level === "animal" ? 4 : 0), reasons: ["retirada"] };
  }

  if (action.type === "move" && action.destination && focus) {
    if (actor.usedStandard && (actor.extraStandardRemaining ?? 0) <= 0) {
      return { action, score: 0, reasons: ["semPadrao"] };
    }
    const cost = action.path
      ? terrainPathCostFeet(state.map, action.path, actor.size, actor.diagonalsMoved ?? 0)
      : 0;
    if (terrain) {
      const guide = guides.get(focus.id);
      const canHitAtDest = canMeleeReach(
        state,
        action.destination,
        actor.size,
        reach,
        focus.position,
        focus.size,
      );
      const curSteps = guide?.distToThreaten.get(keyOf(actor.position));
      const destSteps = guide?.distToThreaten.get(keyOf(action.destination));
      let score: number;
      if (canHitAtDest) {
        score = 22 - cost / 100;
        const elevBonus = higherGroundMeleeBonus(state.map, action.destination, focus.position, "melee");
        if (elevBonus > 0 && difficulty !== "explorer") {
          score += 5;
          reasons.push("moveTerrenoElevado");
        }
      } else if (destSteps !== undefined) {
        // Segue a distância real caminhável (incluindo rampas e desvios), evitando travar sob desnível.
        score = 16 - destSteps * 1.4 - cost / 100;
        if (curSteps !== undefined && destSteps < curSteps) {
          score += 4;
          reasons.push("rotaCaminhavel");
        }
      } else {
        // Alvo inalcançável por melee: pressiona/cerca a saída de descida sem entrar em ciclo.
        const guardCur = guide?.distToGuardExit.get(keyOf(actor.position));
        const guardDest = guide?.distToGuardExit.get(keyOf(action.destination));
        if (guardDest !== undefined && (guardCur === undefined || guardDest < guardCur)) {
          score = 10 - guardDest - cost / 100;
          reasons.push("cercaSaida");
        } else {
          score = 0;
          reasons.push("aguardaSaida");
        }
      }
      if (level === "animal" || level === "mindless") score += score > 0 ? 4 : 0;
      if (
        canHitAtDest &&
        (level === "smart" || (profile === "pack" && difficulty !== "explorer")) &&
        wouldFlank(state, actor, action.destination, focus)
      ) {
        score += (profile === "pack" ? 12 : 15) * weights.flank;
        reasons.push("moveFlanco");
      }
      return { action, score, reasons };
    }
    const focusAirborneUnreachable =
      isCombatantAirborne(state.map, focus) &&
      !rangedActor &&
      !canFly &&
      !canMeleeReach(
        state,
        action.destination,
        actor.size,
        reach,
        focus.position,
        focus.size,
        elevationAt(state.map, action.destination),
        combatantElevationFeet(state.map, focus),
      ) &&
      combatantElevationFeet(state.map, focus) - elevationAt(state.map, focus.position) > reach;
    if (focusAirborneUnreachable) {
      // Alvo aéreo fora de alcance melee: não entrar em loop andando sob o dragão.
      return { action, score: 0, reasons: ["alvoAereoInalcancavel"] };
    }
    const after = distanceFeet(action.destination, focus.position);
    const inReach = after <= reach && !isCombatantAirborne(state.map, focus);
    let score = (inReach ? 22 : 12 - after / 5) - cost / 100;
    if (level === "animal" || level === "mindless") score += 4;
    if (
      (level === "smart" || (profile === "pack" && difficulty !== "explorer")) &&
      wouldFlank(state, actor, action.destination, focus)
    ) {
      score += (profile === "pack" ? 12 : 15) * weights.flank;
      reasons.push("moveFlanco");
    }
    return { action, score, reasons };
  }

  if (action.type === "extinguish-brimstone") {
    const flames = brimstoneTickEffect(actor);
    if (!flames || level === "mindless" || level === "animal") return {action,score:0,reasons:["semExtincaoConsciente"]};
    const perRound = adjustDamageForType(actor,7,"fire").adjusted;
    const remaining = Math.max(0, Math.min(3, flames.remainingRounds ?? 3));
    const expected = perRound * remaining;
    return {action,score:expected * (expected >= actor.hp ? 4 : 1.5),reasons:["apagarEnxofre"]};
  }

  if (action.type === "total-defense") {
    if (level === "mindless") return { action, score: 0, reasons: ["semMente"] };
    return { action, score: actor.hp < actor.maxHp / 3 ? 14 : 2, reasons: ["defesaTotal"] };
  }

  if (action.type === "wake-ally" && action.targetId) {
    const ally = state.combatants.find(c => c.id === action.targetId && c.team === actor.team);
    if (!ally || level === "mindless" || level === "animal") return { action, score: 0, reasons: ["semAjudaConsciente"] };
    return { action, score: 56, reasons: ["despertarAliado"] };
  }

  if (action.type === "stabilize" && action.targetId) {
    const ally = state.combatants.find(
      (c) =>
        c.id === action.targetId &&
        c.team === actor.team &&
        hasCondition(c, "dying"),
    );
    if (!ally) return { action, score: 0, reasons: ["semAliadoMorrendo"] };
    return { action, score: 32, reasons: ["estabilizarAliado"] };
  }

  if (action.type === "revert-form") {
    return { action, score: 0, reasons: ["manterForma"] };
  }

  if (action.type === "morphic-weapon") {
    const hasAlready = (actor.activeTransformation?.morphicWeapons?.length ?? 0) > 0;
    if (hasAlready || enemies.length === 0) {
      return { action, score: 0, reasons: ["armaMorficaAtiva"] };
    }
    const preferred = action.morphicWeaponKind === "claw" || action.morphicWeaponKind === "bite" ? 18 : 12;
    return { action, score: preferred, reasons: ["armasMorficas"] };
  }

  if (action.type === "morphic-heal") {
    const missing = Math.max(0, actor.maxHp - actor.hp);
    const score = missing >= 15 && actor.hp < actor.maxHp * 0.4 ? 26 : 0;
    return { action, score, reasons: score > 0 ? ["curaMorfica"] : ["pvSuficiente"] };
  }

  if (action.type === "transform") {
    if (actor.activeTransformation) {
      return { action, score: 0, reasons: ["jaTransformado"] };
    }
    if (enemies.length === 0 || actor.hp < actor.maxHp * 0.2) {
      return { action, score: 0, reasons: ["naoTransformaAgora"] };
    }
    const isWarshaper = (actor.warshaperLevel ?? 0) >= 1;
    const priorityRank = ["fleshraker", "megaraptor", "deinonychus", "bear-brown", "dire-wolf", "tiger"].indexOf(
      action.formId ?? "",
    );
    const rankBonus = priorityRank >= 0 ? Math.max(2, 10 - priorityRank) : 0;
    const baseScore = (isWarshaper ? 38 : 28) + rankBonus;
    return { action, score: baseScore, reasons: ["formaSelvagem"] };
  }

  if (action.type === "end-turn") return { action, score: 1, reasons: ["encerrar"] };
  return { action, score: 0, reasons: [] };
}

function applyPcPolicyTacticAdjustment(
  state: CombatState,
  actor: Combatant,
  scored: ScoredAction,
  tactic: PcAiTacticalPosture,
): ScoredAction {
  const { action } = scored;
  const hpRatio = actor.maxHp > 0 ? actor.hp / actor.maxHp : 1;
  let delta = 0;
  const extraReasons: string[] = [];

  if (tactic === "defensive") {
    if (action.type === "total-defense") {
      delta += hpRatio < 0.6 ? 34 : 18;
      extraReasons.push("taticaDefensiva");
    } else if (action.type === "withdraw" && hpRatio < 0.5) {
      delta += 22;
      extraReasons.push("recuoDefensivo");
    } else if (action.type === "charge") {
      delta -= 14;
      extraReasons.push("evitaInvestida");
    }
  } else if (tactic === "protect_allies") {
    if (action.type === "stabilize" || action.type === "wake-ally") {
      delta += 48;
      extraReasons.push("protegerAliadoCaido");
    } else if (
      (action.type === "attack" || action.type === "full-attack" || action.type === "charge") &&
      action.targetId
    ) {
      const target = state.combatants.find((c) => c.id === action.targetId);
      const woundedAllies = state.combatants.filter(
        (c) =>
          c.team === actor.team &&
          c.id !== actor.id &&
          !hasCondition(c, "dead") &&
          c.hp < c.maxHp * 0.65,
      );
      if (
        target &&
        woundedAllies.some((a) => distanceFeet(target.position, a.position) <= 10)
      ) {
        delta += 14;
        extraReasons.push("defenderAliadoFerido");
      }
    }
  } else if (tactic === "aggressive") {
    if (action.type === "full-attack") {
      delta += 10;
      extraReasons.push("taticaAgressiva");
    } else if (action.type === "attack" || action.type === "charge") {
      delta += 6;
      extraReasons.push("taticaAgressiva");
    } else if (action.type === "move" && scored.score > 0) {
      delta += 5;
      extraReasons.push("avancoAgressivo");
    }
  } else {
    // balanced
    if (action.type === "stabilize" || action.type === "wake-ally") {
      delta += 14;
      extraReasons.push("estabilizarEquilibrado");
    } else if (action.type === "total-defense" && hpRatio < 0.35) {
      delta += 20;
      extraReasons.push("sobrevivencia");
    }
  }

  return delta === 0
    ? scored
    : {
        ...scored,
        score: scored.score + delta,
        reasons: [...scored.reasons, ...extraReasons],
      };
}

export function evaluateMonsterActions(
  state: CombatState,
  options: TacticalOptions = {},
): { chosen: CombatAction; candidates: ScoredAction[] } {
  const actor = currentActor(state);
  const suppliedVisibility = options.visibleEnemyIds !== undefined
    ? options.visibleEnemyIds : resolveAiVisibleEnemyIds(state, actor, options.vision);
  const visibleEnemyIds = hasPotentialHideWardTarget(state, actor.id)
    ? new Set(state.combatants.filter(c => c.team !== actor.team &&
        !hideWardBlocksObserver(state, actor.id, c.id) &&
        (!suppliedVisibility || suppliedVisibility.has(c.id))).map(c => c.id))
    : suppliedVisibility;
  // Descer por salto com risco de dano exige escolha consciente, nunca delegação automática.
  const allLegal = getLegalActions(state, actor.id).filter(action => action.type !== "jump-down" && action.type !== "long-jump" && action.type !== "dominate-command" && action.spellId !== "align-weapon" && !(action.type === "climb" && action.edgeId && findEdge(state.map, action.edgeId)?.requiresFreeHands));

  // Lote P2: influência mental ativa (Enfeitiçar / Dominar) aplica-se apenas a NPCs —
  // jamais sequestra PC real nem restringe IA de PC ausente (`pcPolicy` / `ownerId` / `kind === "pc"`) sem decisão explícita.
  const isRealPcActor = Boolean(actor.ownerId) || actor.kind === "pc" || Boolean(options.pcPolicy);
  const activeInfluence = isRealPcActor ? null : getActiveMentalInfluenceEffect(state, actor);
  if (
    activeInfluence?.mentalInfluence?.kind === "dominate" &&
    !activeInfluence.mentalInfluence.requiresGmArbitration
  ) {
    const directive = activeInfluence.mentalInfluence.directive ?? "stand-still";
    if (directive === "stand-still") {
      const endAction: CombatAction = { type: "end-turn", actorId: actor.id };
      return { chosen: endAction, candidates: [{ action: endAction, score: 1, reasons: ["dominadoParado"] }] };
    }
    if (directive === "retreat") {
      const controller = state.combatants.find((c) => c.id === activeInfluence.mentalInfluence!.controllerActorId);
      const moves = allLegal.filter((a) => a.type === "move" && a.destination);
      if (moves.length > 0 && controller) {
        moves.sort(
          (a, b) =>
            distanceFeet(b.destination!, controller.position) -
            distanceFeet(a.destination!, controller.position),
        );
        return { chosen: moves[0]!, candidates: [{ action: moves[0]!, score: 1, reasons: ["dominadoRecuar"] }] };
      }
      const endAction: CombatAction = { type: "end-turn", actorId: actor.id };
      return { chosen: endAction, candidates: [{ action: endAction, score: 1, reasons: ["dominadoRecuar"] }] };
    }
    if (directive === "fight-for-caster") {
      // Diretiva limitada: ataca inimigos do controlador que este NPC realmente enxerga (sem onisciência IA).
      const ctrlTeam = activeInfluence.mentalInfluence.controllerTeam;
      const foesOfController = state.combatants.filter((c) => {
        if (c.id === actor.id || c.team === ctrlTeam || isOutOfFight(c) || c.hp <= 0 || hideWardBlocksObserver(state, actor.id, c.id)) return false;
        if (hasBlindsightOnTarget(state, actor, c)) return true;
        if (
          isInvisibleInCombat(state,c) &&
          !hasActiveSeeInvisibility(state, actor, c) &&
          !hasActiveTrueSeeing(state, actor, c)
        ) {
          return false;
        }
        if (
          computeZoneSightObstruction(state, actor.position, c.position, {
            fromElevationFeet: combatantElevationFeet(state.map, actor),
            toElevationFeet: combatantElevationFeet(state.map, c),
          }).blocksSight
        ) {
          return false;
        }
        return true;
      });
      if (foesOfController.length === 0) {
        const endAction: CombatAction = { type: "end-turn", actorId: actor.id };
        return { chosen: endAction, candidates: [{ action: endAction, score: 1, reasons: ["dominadoSemAlvo"] }] };
      }
      const endAction: CombatAction = { type: "end-turn", actorId: actor.id };
      return { chosen: endAction, candidates: [{ action: endAction, score: 1, reasons: ["dominadoAguardando"] }] };
    }
  }

  const charmedControllerId =
    activeInfluence?.mentalInfluence?.kind === "charm" &&
    !activeInfluence.mentalInfluence.requiresGmArbitration
      ? activeInfluence.mentalInfluence.controllerActorId
      : null;
  const effectiveVisibleEnemyIds =
    charmedControllerId
      ? new Set(
          (visibleEnemyIds
            ? [...visibleEnemyIds]
            : state.combatants.filter((c) => c.team !== actor.team).map((c) => c.id)
          ).filter((id) => id !== charmedControllerId),
        )
      : visibleEnemyIds;
  const enemies = livingEnemies(state, actor, effectiveVisibleEnemyIds);

  // Sem inimigos visíveis sob Cloud of War ou Enfeitiçar: mantém guarda sem onisciência.
  if (effectiveVisibleEnemyIds && enemies.length === 0) {
    const safePool = options.pcPolicy
      ? allLegal.filter(options.pcPolicy.isActionAllowed)
      : allLegal;
    const defendAction =
      options.pcPolicy ? safePool.find((a) => a.type === "total-defense") : undefined;
    const endAction: CombatAction =
      defendAction ??
      safePool.find((a) => a.type === "end-turn") ?? { type: "end-turn", actorId: actor.id };
    return { chosen: endAction, candidates: [{ action: endAction, score: 1, reasons: ["semAlvoVisivel"] }] };
  }

  const visionFiltered = effectiveVisibleEnemyIds
    ? allLegal.filter((a) => {
        if (a.targetId) {
          const target = state.combatants.find((c) => c.id === a.targetId);
          if (target && target.team !== actor.team && !effectiveVisibleEnemyIds.has(target.id)) {
            return false;
          }
        }
        if (a.sequence?.some((step) => !effectiveVisibleEnemyIds.has(step.targetId))) {
          return false;
        }
        return true;
      })
    : allLegal;

  // Aplica filtro estrito de política de recursos/ações quando IA controla um PC ausente
  const legal = options.pcPolicy
    ? visionFiltered.filter(options.pcPolicy.isActionAllowed)
    : visionFiltered;

  if (legal.length === 0) {
    const fallback: CombatAction = { type: "end-turn", actorId: actor.id };
    return { chosen: fallback, candidates: [{ action: fallback, score: 1, reasons: ["vazio"] }] };
  }
  const difficulty = options.difficulty ?? state.aiDifficulty ?? "adventurer";
  const guides = new Map<string, TerrainApproachGuide>();
  if (hasTerrain(state.map)) {
    const reach = effectiveReach(actor);
    for (const enemy of enemies) {
      guides.set(enemy.id, buildTerrainApproachGuide(state, actor, enemy, reach));
    }
  }
  const scored = legal
    .map((action) => {
      const base = scoreAction(state, actor, action, difficulty, guides, visibleEnemyIds);
      return options.pcPolicy
        ? applyPcPolicyTacticAdjustment(state, actor, base, options.pcPolicy.tactic)
        : base;
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        actionTieBreakKey(a.action).localeCompare(actionTieBreakKey(b.action)),
    );

  // Fallback conservador para PC sob IA: se não há ação ofensiva/tática positiva válida, defende ou encerra turno.
  if (options.pcPolicy) {
    const top = scored[0]!;
    if (top.score <= 2) {
      const defend = scored.find((entry) => entry.action.type === "total-defense");
      if (defend) return { chosen: defend.action, candidates: scored };
      const end = scored.find((entry) => entry.action.type === "end-turn");
      if (end) return { chosen: end.action, candidates: scored };
    }
  }

  const stand = scored.find((entry) => entry.action.type === "stand-up");
  if (stand) return { chosen: stand.action, candidates: scored };

  if (actor.intelligence <= 3) {
    const topAction = scored[0]!;
    if (
      topAction.action.type === "monster-ability" ||
      topAction.action.type === "grapple-escape" ||
      topAction.action.type === "grapple-damage" ||
      topAction.action.type === "grapple-release"
    ) {
      return { chosen: topAction.action, candidates: scored };
    }
    const attack = scored.find(
      (entry) =>
        entry.score > 0 &&
        (entry.action.type === "monster-ability" ||
          entry.action.type === "full-attack" ||
          entry.action.type === "attack" ||
          entry.action.type === "charge" ||
          entry.action.type === "grapple-damage"),
    );
    if (attack) return { chosen: attack.action, candidates: scored };
  }
  return { chosen: scored[0]!.action, candidates: scored };
}

export function chooseMonsterAction(
  state: CombatState,
  options: TacticalOptions = {},
): CombatAction {
  return evaluateMonsterActions(state, options).chosen;
}

export interface StepAiActionOptions extends ApplyActionOptions {
  difficulty?: AiDifficulty;
  vision?: SessionVisionState | null;
  /** Política conservadora para PC sob controle temporário de IA local. */
  pcPolicy?: PcAiPolicyFilter | null;
  /** Quando true, executa somente 1 ação do motor sem encerrar o turno automaticamente em seguida. */
  singleAction?: boolean;
}

/**
 * Seleciona de forma conservadora e legal a reação de Ataque de Oportunidade para um combatente
 * sob IA local (usado quando um PC ausente possui lease `game_ai` ativa).
 */
export function chooseAiAooReaction(
  state: CombatState,
  reactorId: string,
  options: { pcPolicy?: PcAiPolicyFilter | null } = {},
): CombatAction | null {
  if (!state.pendingAoo || state.pendingAoo.reactorId !== reactorId) return null;
  const reactor = state.combatants.find((c) => c.id === reactorId);
  const mover = state.combatants.find((c) => c.id === state.pendingAoo!.moverId);
  if (!reactor) return null;

  const legal = getLegalActions(state, reactorId);
  const allowed = options.pcPolicy
    ? legal.filter(options.pcPolicy.isActionAllowed)
    : legal;

  const aooAct = allowed.find((a) => a.type === "aoo");
  if (aooAct && mover && mover.team !== reactor.team) {
    return aooAct;
  }
  return (
    allowed.find((a) => a.type === "decline-aoo") ?? {
      type: "decline-aoo",
      actorId: reactorId,
    }
  );
}

/**
 * Executa uma ação de IA para o ator atual (agnóstico de time: funciona para monstros,
 * vilões com ficha de classe, NPCs aliados e PCs ausentes com lease autorizada).
 * Nunca atravessa pausa ou reação pendente.
 */
export function stepAiAction(
  state: CombatState,
  actorId?: string,
  options: StepAiActionOptions = {},
): CombatState {
  if (state.status !== "active") return state;
  if (state.pendingAoo || state.pendingHellfireShield || hasBlockingPendingRolls(state)) return state;
  const actor = currentActor(state);
  if (actorId && actor.id !== actorId) return state;
  if (!canAct(actor)) return state;
  const visibleEnemyIds = resolveAiVisibleEnemyIds(state, actor, options.vision);
  const applyOpts: ApplyActionOptions = {
    aooMode: options.aooMode ?? "auto",
    aiAuto: true,
    enforceAdjudicatedInvisibility: options.enforceAdjudicatedInvisibility,
    isTargetDetectable: (attacker, target, current) =>
      (options.isTargetDetectable?.(attacker, target, current) ?? true) &&
      (!visibleEnemyIds || visibleEnemyIds.has(target.id)),
    ...(options.shouldPromptAoo ? { shouldPromptAoo: options.shouldPromptAoo } : {}),
    ...(options.revealHpInLog ? { revealHpInLog: options.revealHpInLog } : {}),
    ...(options.getConcealmentPercent
      ? { getConcealmentPercent: options.getConcealmentPercent }
      : {}),
  };
  try {
    const action = chooseMonsterAction(state, {
      difficulty: options.difficulty,
      vision: options.vision,
      visibleEnemyIds,
      pcPolicy: options.pcPolicy,
    });
    let next = applyAction(state, action, applyOpts);
    if (next.pendingAoo || next.pendingHellfireShield || hasBlockingPendingRolls(next) || next.status !== "active") return next;
    if (action.type === "end-turn" || options.singleAction) return next;
    const still = currentActor(next);
    if (still.id !== actor.id) return next;
    const rawLeftover = getLegalActions(next, actor.id).filter(
      (a) => a.type !== "end-turn" && a.type !== "grapple-release" && a.type !== "jump-down" && a.type !== "long-jump" && a.spellId !== "align-weapon" && !(a.type === "climb" && a.edgeId && findEdge(state.map, a.edgeId)?.requiresFreeHands),
    );
    const leftover = options.pcPolicy
      ? rawLeftover.filter(options.pcPolicy.isActionAllowed)
      : rawLeftover;
    if (leftover.length === 0) {
      next = applyAction(next, { type: "end-turn", actorId: actor.id }, applyOpts);
    }
    return next;
  } catch {
    if (state.status !== "active") return state;
    try {
      return applyAction(state, { type: "end-turn", actorId: actor.id }, applyOpts);
    } catch {
      return state;
    }
  }
}

/**
 * Executa o turno completo de UMA única unidade na IA, parando imediatamente se o turno mudar,
 * se abrir uma reação (pendingAoo), ou se o combate encerrar.
 */
export function playAiUnitTurn(
  state: CombatState,
  actorId: string,
  options: Omit<StepAiActionOptions, "singleAction"> = {},
  limit = 12,
): CombatState {
  let next = state;
  let steps = 0;
  let stagnant = 0;
  while (next.status === "active" && !next.pendingAoo && !next.pendingHellfireShield && !hasBlockingPendingRolls(next) && steps < limit) {
    const actor = currentActor(next);
    if (actor.id !== actorId || !canAct(actor)) break;
    const before = next;
    const prevKey = `${before.round}:${before.turnIndex}:${before.actionLog.length}:${before.holds?.length ?? 0}`;
    next = stepAiAction(next, actorId, options);
    const nextKey = `${next.round}:${next.turnIndex}:${next.actionLog.length}:${next.holds?.length ?? 0}`;
    if (next === before || nextKey === prevKey) {
      stagnant += 1;
      if (stagnant >= 2) {
        try {
          next = applyAction(
            next,
            { type: "end-turn", actorId },
            {
              aooMode: options.aooMode ?? "auto",
              ...(options.shouldPromptAoo ? { shouldPromptAoo: options.shouldPromptAoo } : {}),
              ...(options.revealHpInLog ? { revealHpInLog: options.revealHpInLog } : {}),
            },
          );
        } catch {
          break;
        }
      }
    } else {
      stagnant = 0;
    }
    steps += 1;
  }
  return next;
}

export function stepMonsterAction(
  state: CombatState,
  options: { aooMode?: "auto" | "prompt"; difficulty?: AiDifficulty; vision?: SessionVisionState | null } = {},
): CombatState {
  if (state.status !== "active") return state;
  if (state.pendingAoo || state.pendingHellfireShield || hasBlockingPendingRolls(state)) return state;
  const actor = currentActor(state);
  if (actor.team !== "monsters" || !canAct(actor)) return state;
  return stepAiAction(state, actor.id, options);
}

export function playMonsterTurns(
  state: CombatState,
  limit = 40,
  options: { aooMode?: "auto" | "prompt"; difficulty?: AiDifficulty; vision?: SessionVisionState | null } = {},
): CombatState {
  let next = state;
  let steps = 0;
  let stagnant = 0;
  while (next.status === "active" && steps < limit) {
    if (next.pendingAoo || next.pendingHellfireShield || hasBlockingPendingRolls(next)) break;
    const actor = currentActor(next);
    if (actor.team !== "monsters" || !canAct(actor)) break;
    const before = next;
    const prevKey = `${before.round}:${before.turnIndex}:${before.actionLog.length}:${before.holds?.length ?? 0}`;
    next = stepMonsterAction(next, options);
    const nextKey = `${next.round}:${next.turnIndex}:${next.actionLog.length}:${next.holds?.length ?? 0}`;
    if (next === before || nextKey === prevKey) {
      stagnant += 1;
      if (stagnant >= 2) {
        try {
          next = applyAction(next, { type: "end-turn", actorId: actor.id }, { aooMode: options.aooMode ?? "auto" });
        } catch {
          break;
        }
      }
    } else {
      stagnant = 0;
    }
    steps += 1;
  }
  return next;
}
