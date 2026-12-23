import {
  abilityModifier,
  armorClass,
  iterativePenalties,
  SIZE_ATTACK_MOD,
} from "../character";
import {
  addCondition,
  applyActiveEffect,
  applyDamage,
  bypassesDamageReduction,
  canAct,
  formatDrLabel,
  hasCondition,
  heal,
  isHelpless,
  isOutOfFight,
  removeCondition,
  tickActiveEffects,
  type DamageOptions,
} from "../conditions";
import {
  SAVE_LABEL,
  applyReflexDamageWithEvasion,
  immunityReasonForSave,
  resolveDyingStabilizeCheck,
  resolveHealStabilizeCheck,
  resolveSavingThrow,
  type SaveContext,
} from "../checks";
import { createRng, parseDice, restoreRng, rollD20, rollDice, rollDie, type Rng } from "../dice";
import {
  countPathDiagonals,
  distanceFeet,
  inBounds,
  keyOf,
  linePath,
  pathCostFeet,
} from "../grid";
import {
  buildMoveRouteOption,
  computeReachableMoveRoutes,
  type CellRoutePair,
  type MoveAooTrigger,
  type MoveRouteOption,
  type MoveSquarePreview,
  type MovementThreatSpec,
} from "./movement-preview";
import {
  canMeleeReach,
  canOccupyAnchor,
  canUseClimbEdge,
  climbModifier,
  climbMovementCostFeet,
  combatCoverBonus,
  combatDistanceFeet,
  edgesFrom,
  elevationAt,
  findEdge,
  footprintSupported,
  hasCombatLineOfSight,
  hasTerrain,
  higherGroundMeleeBonus,
  isCombatFlanking,
  isCombatThreatenedBy,
  isValidWalkPath,
  occupiedTerrainKeys,
  parseCellKey,
  resolveClimbFall,
  surfaceAt,
  terrainDistanceFeet,
  terrainPathCostFeet,
  validateTerrainLayout,
} from "../terrain";
import { getSpell } from "../spells/catalog";
import {
  canSpringAttack,
  concentrationBonus,
  expertiseValue,
  finesseAbility,
  hasFeat,
  manyshotCount,
  manyshotPenalty,
  penetrationBonus,
  powerAttackDamageBonus,
  powerAttackValue,
  spellFocusBonus,
  springMoveLeft,
  stanceCap,
} from "./feats";
import {
  aooDeniedText,
  aooText,
  attackModifiers,
  bleedText,
  formatAttackRoll,
  formatOpposedCheck,
  chargeText,
  damageText,
  downText,
  healText,
  sneakDeniedText,
  formatMeters,
  moveText,
  stepText,
  withdrawText,
} from "./log-text";
import { MONSTER_CATALOG_REVISION } from "@/lib/data/srd/monster-abilities";
import {
  availableNaturalSlots,
  canCastInGrappleState,
  canStartBasicGrapple,
  canTripTarget,
  canUseAttackInGrappleState,
  cleanupInvalidHolds,
  DEFAULT_NEW_COMBAT_RULES,
  effectiveRulesVersion,
  escapeArtistModifier,
  findAdhesiveAbility,
  findConstrictAbility,
  findImprovedGrabAbility,
  grappleModifier,
  hasLegalExitForPair,
  hasNaturalMultiAttack,
  holdsByGrappler,
  holdsForCombatant,
  holdsOnTarget,
  isChecksV3,
  isGloballyGrappled,
  isGrapplingWith,
  isMemberOccupied,
  isTacticsV2,
  occupiedMemberIds,
  releaseHold,
  resolveOpposedCheck,
  resolveTripCheck,
  syncGrappledConditions,
  unarmedGrappleDamageDice,
} from "./maneuvers";
import type {
  Ability,
  AbilitySpec,
  AiDifficulty,
  AooMode,
  ArenaMap,
  CombatAction,
  CombatRuleVersion,
  Combatant,
  AttackProfile,
  CombatEvent,
  CombatState,
  DieRoll,
  FullAttackSequenceStep,
  GrappleIntent,
  Hold,
  Position,
  RollModifier,
} from "../types";

export interface ApplyActionOptions {
  aooMode?: AooMode;
  /** Predicado explícito de quais combatentes pausam para escolha de AoO quando aooMode === "prompt". */
  shouldPromptAoo?: (reactor: Combatant) => boolean;
  /** Controla se o PV numérico de um combatente aparece nas mensagens de log do motor. */
  revealHpInLog?: (target: Combatant) => boolean;
  /** Regra opcional D&D 3.5 (F3): retorna 0, 20 ou 50 (% de falha por camuflagem de iluminação). */
  getConcealmentPercent?: (attacker: Combatant, target: Combatant, state: CombatState) => number;
}

let activeActionOptions: ApplyActionOptions | undefined;

type MoveOpts = {
  withdraw?: boolean;
  step?: boolean;
  charge?: boolean;
  chargeTargetName?: string;
};
type ProvokeResult = "ok" | "paused" | "stopped" | "prone";

function cloneState(state: CombatState): CombatState {
  return structuredClone(state);
}

function wallsOf(map: ArenaMap): Set<string> {
  return new Set(map.walls);
}

function living(state: CombatState, team?: Combatant["team"]): Combatant[] {
  return state.combatants.filter(
    (c) => (!team || c.team === team) && !hasCondition(c, "dead") && c.hp > -10,
  );
}

function isTargetableEnemy(c: Combatant): boolean {
  if (hasCondition(c, "dead") || hasCondition(c, "dying") || hasCondition(c, "stable")) {
    return false;
  }
  if (c.hp < 0) return false;
  if (c.kind === "monster" && c.hp <= 0) return false;
  return true;
}

function occupiedKeys(state: CombatState, exceptId?: string): Set<string> {
  return occupiedTerrainKeys(state, exceptId);
}

function log(state: CombatState, event: CombatEvent): void {
  state.log.push(event);
}

function diceFromRolls(sides: number, rolls: number[]): DieRoll[] {
  return rolls.map((value) => ({ sides, value }));
}

function sumDice(dice: DieRoll[]): number {
  return dice.reduce((sum, die) => sum + die.value, 0);
}

export function currentActor(state: CombatState): Combatant {
  const entry = state.initiative[state.turnIndex];
  const actor = state.combatants.find((c) => c.id === entry.id);
  if (!actor) throw new Error("Ator atual não encontrado");
  return actor;
}

function abilityScore(combatant: Combatant, ability: Ability): number {
  let score = combatant.abilities[ability] + (combatant.abilityBonus?.[ability] ?? 0);
  if (hasCondition(combatant, "fatigued") && (ability === "str" || ability === "dex")) score -= 2;
  if (hasCondition(combatant, "raging") && (ability === "str" || ability === "con")) score += 4;
  return score;
}

function combatantAc(
  target: Combatant,
  attacker: Combatant | null,
  kind: "normal" | "touch" | "flat",
  cover: number,
  opts: { movementAoo?: boolean; state?: CombatState; attackRange?: "melee" | "ranged" } = {},
): number {
  const dexMod = abilityModifier(abilityScore(target, "dex"));
  const helpless = isHelpless(target);
  const flat = kind === "flat" || target.flatFooted || hasCondition(target, "flat-footed");
  const grappledVsThirdParty = Boolean(
    opts.state &&
      isGloballyGrappled(opts.state, target.id) &&
      (!attacker || !isGrapplingWith(opts.state, target.id, attacker.id)),
  );
  const denyDex = helpless || (flat && !target.uncannyDodge) || grappledVsThirdParty;
  const mobility = opts.movementAoo && hasFeat(target, "mobility") ? 4 : 0;
  const dodge =
    target.dodge +
    expertiseValue(target) +
    mobility +
    (hasCondition(target, "total-defense") ? 4 : 0);
  const chargingPenalty = hasCondition(target, "charging") ? -2 : 0;
  const ragePenalty = hasCondition(target, "raging") ? -2 : 0;
  const proneMod = hasCondition(target, "prone")
    ? opts.attackRange === "ranged"
      ? 4
      : -4
    : 0;
  if (kind === "touch") {
    return (
      10 +
      (denyDex ? 0 : Math.min(dexMod, target.maxDex ?? dexMod)) +
      SIZE_ATTACK_MOD[target.size] +
      target.deflection +
      dodge +
      chargingPenalty +
      proneMod +
      ragePenalty
    );
  }
  const ac = armorClass({
    dexMod: denyDex ? 0 : dexMod,
    size: target.size,
    armorBonus: target.armorBonus,
    shieldBonus: target.shieldBonus,
    naturalArmor: target.naturalArmor,
    deflection: target.deflection,
    dodge,
    maxDex: denyDex ? 0 : target.maxDex,
  });
  return ac + chargingPenalty + proneMod + ragePenalty + (cover >= 99 ? 0 : cover);
}

function normalizeFacing(value: number): number {
  return ((value % 360) + 360) % 360;
}

function facingToward(from: Position, to: Position): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return 0;
  return normalizeFacing((Math.atan2(dx, dy) * 180) / Math.PI);
}

function faceToward(actor: Combatant, target: Position): void {
  if (actor.position.x === target.x && actor.position.y === target.y) return;
  actor.facing = facingToward(actor.position, target);
}

function teamCenter(combatants: Combatant[], team: Combatant["team"]): Position | null {
  const members = combatants.filter((c) => c.team === team);
  if (members.length === 0) return null;
  return {
    x: members.reduce((sum, c) => sum + c.position.x, 0) / members.length,
    y: members.reduce((sum, c) => sum + c.position.y, 0) / members.length,
  };
}

function assignInitialFacing(combatants: Combatant[]): void {
  const party = teamCenter(combatants, "party");
  const monsters = teamCenter(combatants, "monsters");
  for (const combatant of combatants) {
    const lookAt = combatant.team === "party" ? monsters : party;
    combatant.facing = lookAt ? facingToward(combatant.position, lookAt) : 0;
  }
}

function canSpendMoveAction(actor: Combatant): boolean {
  return (
    !actor.usedMove &&
    !actor.usedFullRound &&
    !actor.fiveFootStepUsed &&
    (actor.movedFeet ?? 0) === 0 &&
    !actor.movedThisTurn
  );
}

function hasStandardAction(actor: Combatant): boolean {
  if (!actor.usedStandard && !actor.usedFullRound) return true;
  return (actor.extraStandardRemaining ?? 0) > 0;
}

function spendStandardAction(actor: Combatant): void {
  if (!actor.springTargetId && ((actor.movedFeet ?? 0) > 0 || actor.movedThisTurn)) {
    actor.moveLockedAfterStandard = true;
  }
  if (!actor.usedStandard && !actor.usedFullRound) {
    actor.usedStandard = true;
    return;
  }
  if ((actor.extraStandardRemaining ?? 0) > 0) {
    actor.extraStandardRemaining = (actor.extraStandardRemaining ?? 0) - 1;
    return;
  }
  actor.usedStandard = true;
}

function resetTurnFlags(c: Combatant): void {
  c.usedStandard = false;
  c.usedMove = false;
  c.usedFullRound = false;
  c.fiveFootStepUsed = false;
  c.movedThisTurn = false;
  c.movedFeet = 0;
  c.diagonalsMoved = 0;
  c.moveLockedAfterStandard = false;
  c.standardSpentByMove = false;
  c.extraStandardRemaining = c.extraStandardPerRound ?? 0;
  c.aooRemaining =
    1 +
    (c.feats.includes("combat-reflexes")
      ? Math.max(0, abilityModifier(c.abilities.dex))
      : 0);
  c.aooMovementFrom = [];
  c.powerAttack = 0;
  c.combatExpertise = 0;
  c.cleavesUsed = 0;
  c.springTargetId = undefined;
  c.drewWeapon = false;
  c.swapSpentMove = false;
  removeCondition(c, "total-defense");
  removeCondition(c, "charging");
  removeCondition(c, "withdrawing");
}

function cleanupAndLogHolds(state: CombatState): void {
  const removed = cleanupInvalidHolds(state);
  for (const hold of removed) {
    const target = state.combatants.find((c) => c.id === hold.targetId);
    const grappler = state.combatants.find((c) => c.id === hold.grapplerId);
    log(state, {
      type: "grapple-release",
      actorId: hold.grapplerId,
      targetId: hold.targetId,
      holdId: hold.id,
      message: `Vínculo encerrado: ${target?.name ?? hold.targetId} não está mais preso por ${grappler?.name ?? hold.grapplerId}.`,
    });
  }
}

function checkEnd(state: CombatState): void {
  const partyUp = living(state, "party").some((c) => c.hp > 0 || hasCondition(c, "stable") || hasCondition(c, "disabled"));
  const monstersUp = living(state, "monsters").some(
    (c) => !isOutOfFight(c) || hasCondition(c, "disabled"),
  );
  const partyConscious = state.combatants.some(
    (c) => c.team === "party" && c.hp > 0 && !hasCondition(c, "dead"),
  );
  const monstersConscious = state.combatants.some(
    (c) => c.team === "monsters" && c.hp > 0 && !hasCondition(c, "dead"),
  );
  if (state.endPolicy === "manual-gm") {
    cleanupAndLogHolds(state);
    const lastType = state.log[state.log.length - 1]?.type;
    if (!monstersConscious && lastType !== "end-advisory") {
      log(state, {
        type: "end-advisory",
        message: "Nenhum adversário ativo no tabuleiro. O mestre pode encerrar o encontro ou revelar reforços.",
      });
    } else if (!partyConscious && lastType !== "end-advisory") {
      log(state, {
        type: "end-advisory",
        message: "Nenhum herói consciente no tabuleiro. O mestre pode encerrar o encontro ou intervir.",
      });
    }
    void partyUp;
    void monstersUp;
    return;
  }
  if (!monstersConscious) {
    state.status = "party_won";
    cleanupAndLogHolds(state);
    log(state, { type: "end", message: "O grupo venceu o encontro." });
  } else if (!partyConscious) {
    state.status = "party_lost";
    cleanupAndLogHolds(state);
    log(state, { type: "end", message: "O grupo foi derrotado." });
  } else {
    cleanupAndLogHolds(state);
  }
  void partyUp;
  void monstersUp;
}

function rollInitiative(state: CombatState, rng: Rng): void {
  state.initiative = state.combatants
    .map((c) => {
      const roll = rollD20(rng);
      const total = roll + c.initiativeBonus;
      log(state, {
        type: "initiative",
        actorId: c.id,
        dice: [{ sides: 20, value: roll }],
        bonus: c.initiativeBonus,
        total,
        message: `${c.name} iniciativa ${total} (d20 ${roll} + ${c.initiativeBonus})`,
      });
      return { id: c.id, total, dex: c.abilities.dex };
    })
    .sort((a, b) => b.total - a.total || b.dex - a.dex);
}

export function startCombat(input: {
  seed: number;
  party: Combatant[];
  monsters: Combatant[];
  map: ArenaMap;
  rulesVersion?: CombatRuleVersion;
  catalogRevision?: string;
  aiDifficulty?: AiDifficulty;
  endPolicy?: "auto" | "manual-gm";
}): CombatState {
  const terrainErrors = validateTerrainLayout(input.map);
  if (terrainErrors.length > 0) {
    throw new Error(`TerrainLayout inválido: ${terrainErrors[0]}`);
  }
  const rng = createRng(input.seed);
  const rulesVersion = input.rulesVersion ?? DEFAULT_NEW_COMBAT_RULES;
  const state: CombatState = {
    seed: input.seed,
    rngState: rng.state(),
    round: 1,
    turnIndex: 0,
    initiative: [],
    combatants: structuredClone([...input.party, ...input.monsters]),
    map: structuredClone(input.map),
    log: [],
    status: "active",
    actionLog: [],
    pendingAoo: undefined,
    lastMove: undefined,
    rulesVersion,
    catalogRevision: input.catalogRevision ?? MONSTER_CATALOG_REVISION,
    ...(input.aiDifficulty ? { aiDifficulty: input.aiDifficulty } : {}),
    ...(input.endPolicy ? { endPolicy: input.endPolicy } : {}),
    holds: [],
    nextHoldSeq: 1,
  };
  for (const c of state.combatants) {
    c.flatFooted = true;
    resetTurnFlags(c);
  }
  assignInitialFacing(state.combatants);
  rollInitiative(state, rng);
  state.rngState = rng.state();
  skipInactive(state, rng);
  state.rngState = rng.state();
  return state;
}

const SMITE_TYPES = ["undead", "humanoid", "giant", "aberration", "dragon", "outsider"];

function creatureTypesMatch(favored: string, creatureType: string | undefined): boolean {
  if (!creatureType) return false;
  return creatureType.toLowerCase() === favored.toLowerCase();
}

function smiteTarget(target: Combatant): boolean {
  const type = (target.creatureType ?? "").toLowerCase();
  return SMITE_TYPES.some((name) => type.includes(name));
}

function beginRage(state: CombatState, actor: Combatant): void {
  if (actor.rageRemaining <= 0 || hasCondition(actor, "raging") || hasCondition(actor, "fatigued")) return;
  actor.rageRemaining -= 1;
  addCondition(actor, "raging");
  const bonus = 2 * Math.max(1, actor.level);
  actor.rageHpBonus = bonus;
  actor.hp += bonus;
  actor.maxHp += bonus;
  actor.rageRounds = 3 + abilityModifier(abilityScore(actor, "con"));
  log(state, {
    type: "buff",
    actorId: actor.id,
    message: `${actor.name} entra em fúria (${actor.rageRounds} rodadas).`,
  });
}

function endRage(state: CombatState, actor: Combatant): void {
  if (!hasCondition(actor, "raging")) return;
  removeCondition(actor, "raging");
  actor.rageRounds = 0;
  const bonus = actor.rageHpBonus;
  actor.rageHpBonus = 0;
  actor.maxHp = Math.max(1, actor.maxHp - bonus);
  actor.hp -= bonus;
  addCondition(actor, "fatigued");
  if (actor.hp <= -10) {
    actor.conditions = ["dead"];
    log(state, { type: "dead", actorId: actor.id, message: `${actor.name} morreu ao fim da fúria.` });
  } else if (actor.hp < 0) {
    addCondition(actor, "dying");
    addCondition(actor, "unconscious");
    log(state, { type: "down", actorId: actor.id, message: `${actor.name} desaba ao fim da fúria.` });
  }
  log(state, { type: "buff", actorId: actor.id, message: `${actor.name} fica fatigado.` });
}

function skipInactive(state: CombatState, rng: Rng): void {
  if (state.initiative.length === 0) return;
  const anyonePending = state.combatants.some(
    (c) =>
      (!hasCondition(c, "dead") && c.hp > -10 && !(c.kind === "monster" && c.hp <= 0)) &&
      (canAct(c) || hasCondition(c, "dying") || hasCondition(c, "disabled") || hasCondition(c, "dazed") || hasCondition(c, "paralyzed")),
  );
  if (!anyonePending) return;
  let guard = 0;
  while (state.status === "active" && guard < 50) {
    const actor = currentActor(state);
    if (hasCondition(actor, "dead") || actor.hp <= -10 || (actor.kind === "monster" && actor.hp <= 0)) {
      advanceTurn(state, rng, false);
      guard += 1;
      continue;
    }
    if (hasCondition(actor, "dying")) {
      if (isChecksV3(state)) {
        const res = resolveDyingStabilizeCheck(rng, actor, effectiveRulesVersion(state));
        if (res.stabilized) {
          removeCondition(actor, "dying");
          addCondition(actor, "stable");
          log(state, {
            type: "stabilize",
            actorId: actor.id,
            targetId: actor.id,
            dice: res.outcome.dice,
            bonus: 0,
            dc: 10,
            total: res.roll,
            check: res.outcome,
            message: `${actor.name} estabilizou (d% ${res.roll} ≤ 10%).`,
          });
        } else {
          actor.hp -= 1;
          log(state, {
            type: "dying",
            actorId: actor.id,
            targetId: actor.id,
            dice: res.outcome.dice,
            bonus: 0,
            dc: 10,
            total: res.roll,
            check: res.outcome,
            message: `${actor.name} não estabilizou (d% ${res.roll} > 10%): ${bleedText({ name: actor.name, hp: listedHp(actor) })}`,
          });
          if (actor.hp <= -10) {
            actor.conditions = ["dead"];
            actor.activeEffects = [];
            log(state, {
              type: "dead",
              actorId: actor.id,
              message: `${actor.name} morreu.`,
            });
          }
        }
      } else {
        const roll = rollD20(rng);
        const fort = roll + actor.saves.fort;
        if (fort >= 10) {
          removeCondition(actor, "dying");
          addCondition(actor, "stable");
          log(state, {
            type: "stabilize",
            actorId: actor.id,
            dice: [{ sides: 20, value: roll }],
            bonus: actor.saves.fort,
            dc: 10,
            total: fort,
            message: `${actor.name} estabilizou (Fort ${fort}).`,
          });
        } else {
          actor.hp -= 1;
          log(state, {
            type: "dying",
            actorId: actor.id,
            dice: [{ sides: 20, value: roll }],
            bonus: actor.saves.fort,
            dc: 10,
            total: fort,
            message: bleedText({ name: actor.name, hp: listedHp(actor) }),
          });
          if (actor.hp <= -10) {
            actor.conditions = ["dead"];
            actor.activeEffects = [];
            log(state, {
              type: "dead",
              actorId: actor.id,
              message: `${actor.name} morreu.`,
            });
          }
        }
      }
      checkEnd(state);
      if (state.status !== "active") return;
      advanceTurn(state, rng, false);
      guard += 1;
      continue;
    }
    if (hasCondition(actor, "stable") || hasCondition(actor, "sleeping") || hasCondition(actor, "unconscious")) {
      advanceTurn(state, rng, false);
      guard += 1;
      continue;
    }
    if (hasCondition(actor, "paralyzed")) {
      const expired = tickActiveEffects(actor);
      log(state, {
        type: "condition",
        actorId: actor.id,
        targetId: actor.id,
        tag: "paralyzed",
        message: `${actor.name} está paralisado e perde o turno.`,
      });
      for (const eff of expired) {
        log(state, {
          type: "condition-end",
          actorId: actor.id,
          targetId: actor.id,
          message: `${actor.name} recuperou os movimentos (${eff.label ?? eff.effectSpecId} encerrou).`,
        });
      }
      advanceTurn(state, rng, false);
      guard += 1;
      continue;
    }
    if (hasCondition(actor, "dazed")) {
      removeCondition(actor, "dazed");
      log(state, {
        type: "daze",
        actorId: actor.id,
        message: `${actor.name} está atordoado e perde o turno.`,
      });
      advanceTurn(state, rng, false);
      guard += 1;
      continue;
    }
    for (const eff of tickActiveEffects(actor)) {
      log(state, {
        type: "condition-end",
        actorId: actor.id,
        targetId: actor.id,
        message: `Efeito encerrado em ${actor.name}: ${eff.label ?? eff.effectSpecId}.`,
      });
    }
    if (hasCondition(actor, "raging")) {
      actor.rageRounds -= 1;
      if (actor.rageRounds <= 0) endRage(state, actor);
      if (!canAct(actor)) {
        advanceTurn(state, rng, false);
        guard += 1;
        continue;
      }
    }
    if ((actor.burning ?? 0) > 0) {
      const burned = hurt(state, actor, 1, { ignoreDr: true });
      actor.burning = 0;
      log(state, {
        type: "damage",
        actorId: actor.id,
        dealt: burned,
        message: `${actor.name} sofre 1 de dano de fogo.`,
      });
      checkEnd(state);
      if (state.status !== "active" || !canAct(actor)) {
        advanceTurn(state, rng, false);
        guard += 1;
        continue;
      }
    }
    resetTurnFlags(actor);
    actor.flatFooted = false;
    log(state, {
      type: "turn",
      actorId: actor.id,
      message: `Vez de ${actor.name}.`,
    });
    break;
  }
}

function advanceTurn(state: CombatState, rng: Rng, fromAction: boolean): void {
  if (state.status !== "active") return;
  const actor = currentActor(state);
  if (fromAction) actor.flatFooted = false;
  state.turnIndex += 1;
  if (state.turnIndex >= state.initiative.length) {
    state.turnIndex = 0;
    state.round += 1;
    log(state, { type: "round", message: `Rodada ${state.round}.` });
  }
  skipInactive(state, rng);
}

function aooMax(c: Combatant): number {
  return (
    1 +
    (c.feats.includes("combat-reflexes")
      ? Math.max(0, abilityModifier(c.abilities.dex))
      : 0)
  );
}

function meleeAttack(c: Combatant, state?: CombatState): AttackProfile | undefined {
  const occupied = state ? occupiedMemberIds(state, c.id) : null;
  return c.attacks.find((attack) => {
    if (isRangedAttack(attack)) return false;
    if (occupied && occupied.has(attack.slotId ?? attack.id)) return false;
    return true;
  });
}

function canThreaten(c: Combatant, state?: CombatState): boolean {
  if (state && isGloballyGrappled(state, c.id)) return false;
  return Boolean(meleeAttack(c, state)) && !isOutOfFight(c);
}

function canMakeAoo(c: Combatant, state?: CombatState): boolean {
  if (state && isGloballyGrappled(state, c.id)) return false;
  if (!canAct(c) || c.aooRemaining <= 0 || !meleeAttack(c, state)) return false;
  const flat = c.flatFooted || hasCondition(c, "flat-footed");
  if (flat && !c.feats.includes("combat-reflexes")) return false;
  return true;
}

function listedHp(target: Combatant): number | undefined {
  if (activeActionOptions?.revealHpInLog) {
    return activeActionOptions.revealHpInLog(target) ? target.hp : undefined;
  }
  return (target.team === "party" || target.ownerId) ? target.hp : undefined;
}

function noteDown(state: CombatState, target: Combatant, hpBefore: number): void {
  const dead = hasCondition(target, "dead") || target.hp <= -10;
  if (dead && hpBefore > -10) {
    log(state, {
      type: "down",
      targetId: target.id,
      message: downText({ name: target.name, hp: listedHp(target), dead: true }),
    });
    return;
  }
  if (target.hp < 0 && hpBefore >= 0) {
    log(state, {
      type: "down",
      targetId: target.id,
      message: downText({ name: target.name, hp: listedHp(target), dead: false }),
    });
  }
}

function hasMagicNaturalAttacks(attacker: Combatant): boolean {
  return (
    attacker.damageReduction > 0 &&
    Boolean(attacker.damageReductionBypass?.toLowerCase().includes("magic"))
  );
}

function appliedDrLabel(
  target: Combatant,
  amount: number,
  dealt: number,
  options?: DamageOptions,
): string | undefined {
  if (
    dealt >= amount ||
    target.damageReduction <= 0 ||
    bypassesDamageReduction(target.damageReductionBypass, options)
  ) {
    return undefined;
  }
  return formatDrLabel(target.damageReduction, target.damageReductionBypass);
}

function hurt(
  state: CombatState,
  target: Combatant,
  amount: number,
  options?: DamageOptions,
): number {
  const hpBefore = target.hp;
  const dealt = applyDamage(target, amount, options);
  noteDown(state, target, hpBefore);
  return dealt;
}

function alreadyTookMovementAoo(reactor: Combatant, moverId: string): boolean {
  return reactor.aooMovementFrom?.includes(moverId) ?? false;
}

function markMovementAoo(reactor: Combatant, moverId: string): void {
  if (!reactor.aooMovementFrom) reactor.aooMovementFrom = [];
  if (!reactor.aooMovementFrom.includes(moverId)) reactor.aooMovementFrom.push(moverId);
}

function listAooReactors(
  state: CombatState,
  mover: Combatant,
  from: Position,
  movement: boolean,
): Combatant[] {
  return state.combatants.filter(
    (enemy) =>
      enemy.team !== mover.team &&
      canMakeAoo(enemy, state) &&
      (!movement || !alreadyTookMovementAoo(enemy, mover.id)) &&
      isCombatThreatenedBy(state, from, mover.size, enemy.position, enemy.size, enemy.reachFeet),
  );
}

function resolveOneAoo(
  state: CombatState,
  reactor: Combatant,
  mover: Combatant,
  rng: Rng,
  reason: string,
): void {
  const attack = meleeAttack(reactor, state);
  if (!attack) return;
  const max = aooMax(reactor);
  const used = max - reactor.aooRemaining + 1;
  reactor.aooRemaining -= 1;
  log(state, {
    type: "aoo",
    actorId: reactor.id,
    targetId: mover.id,
    message: aooText({
      reactor: reactor.name,
      mover: mover.name,
      reason,
      used,
      max,
      combatReflexes: reactor.feats.includes("combat-reflexes"),
    }),
  });
  resolveAttack(state, reactor, mover, attack, rng, {
    aoo: true,
    movementAoo: reason === "saiu de quadrado ameaçado",
  });
}

function logDeniedAoo(
  state: CombatState,
  mover: Combatant,
  from: Position,
  movement: boolean,
): void {
  for (const enemy of state.combatants) {
    if (enemy.team === mover.team || !meleeAttack(enemy, state)) continue;
    if (isGloballyGrappled(state, enemy.id)) continue;
    if (!isCombatThreatenedBy(state, from, mover.size, enemy.position, enemy.size, enemy.reachFeet)) continue;
    const max = aooMax(enemy);
    const used = Math.max(0, max - enemy.aooRemaining);
    const flat = enemy.flatFooted || hasCondition(enemy, "flat-footed");
    let reason: "spent" | "flat-footed" | "same-move" | null = null;
    if (enemy.aooRemaining <= 0) reason = "spent";
    else if (flat && !enemy.feats.includes("combat-reflexes")) reason = "flat-footed";
    else if (movement && alreadyTookMovementAoo(enemy, mover.id)) reason = "same-move";
    if (!reason) continue;
    if (!canAct(enemy) && reason !== "spent") continue;
    log(state, {
      type: "aoo-denied",
      actorId: enemy.id,
      targetId: mover.id,
      message: aooDeniedText({ reactor: enemy.name, reason, used: used || max, max }),
    });
  }
}

function provokeAoo(
  state: CombatState,
  mover: Combatant,
  from: Position,
  rng: Rng,
  reason: string,
  opts: {
    aooMode: AooMode;
    interrupted: CombatAction;
    remainingPath: Position[];
    remainingReactorIds?: string[];
    moveOpts: MoveOpts;
    movement?: boolean;
    onlyReactorId?: string;
    initiatorHpBefore?: number;
  },
): ProvokeResult {
  const movement = Boolean(opts.movement);
  const wasProne = hasCondition(mover, "prone");
  if (!opts.remainingReactorIds && !opts.onlyReactorId) logDeniedAoo(state, mover, from, movement);
  const reactors =
    opts.remainingReactorIds
      ?.map((id) => state.combatants.find((c) => c.id === id))
      .filter((c): c is Combatant => Boolean(c)) ??
    (opts.onlyReactorId
      ? state.combatants.filter(
          (c) =>
            c.id === opts.onlyReactorId &&
            c.team !== mover.team &&
            canMakeAoo(c, state) &&
            isCombatThreatenedBy(state, from, mover.size, c.position, c.size, c.reachFeet),
        )
      : listAooReactors(state, mover, from, movement));

  for (let i = 0; i < reactors.length; i++) {
    const reactor = reactors[i];
    if (!canMakeAoo(reactor, state)) continue;
    if (movement && alreadyTookMovementAoo(reactor, mover.id)) continue;
    const promptParty =
      opts.aooMode === "prompt" &&
      (activeActionOptions?.shouldPromptAoo
        ? activeActionOptions.shouldPromptAoo(reactor)
        : reactor.team === "party" || Boolean(reactor.ownerId));
    if (promptParty) {
      if (movement) markMovementAoo(reactor, mover.id);
      state.pendingAoo = {
        reactorId: reactor.id,
        moverId: mover.id,
        from: { ...from },
        reason,
        remainingPath: opts.remainingPath.map((p) => ({ ...p })),
        remainingReactorIds: reactors.slice(i + 1).map((c) => c.id),
        interrupted: structuredClone(opts.interrupted),
        moveOpts: { ...opts.moveOpts },
        ...(opts.initiatorHpBefore !== undefined ? { initiatorHpBefore: opts.initiatorHpBefore } : {}),
      };
      log(state, {
        type: "aoo-window",
        actorId: reactor.id,
        targetId: mover.id,
        message: `${reactor.name} pode fazer ataque de oportunidade contra ${mover.name} (${reason}).`,
      });
      return "paused";
    }
    if (movement) markMovementAoo(reactor, mover.id);
    resolveOneAoo(state, reactor, mover, rng, reason);
    if (!canAct(mover) && mover.hp <= 0) return "stopped";
    if (state.status !== "active") return "stopped";
    if (!wasProne && hasCondition(mover, "prone")) return "prone";
  }
  return "ok";
}

export function wouldFlank(
  state: CombatState,
  actor: Combatant,
  from: Position,
  target: Combatant,
): boolean {
  if (isGloballyGrappled(state, actor.id)) return false;
  return state.combatants.some(
    (ally) =>
      ally.team === actor.team &&
      ally.id !== actor.id &&
      canAct(ally) &&
      canThreaten(ally, state) &&
      isCombatFlanking(
        state,
        from,
        actor.size,
        actor.reachFeet,
        ally.position,
        ally.size,
        ally.reachFeet,
        target.position,
        target.size,
      ),
  );
}

function flankingBonus(state: CombatState, attacker: Combatant, target: Combatant): number {
  return wouldFlank(state, attacker, attacker.position, target) ? 2 : 0;
}

function nextHoldId(state: CombatState): string {
  const seq = state.nextHoldSeq ?? (state.holds?.length ?? 0) + 1;
  state.nextHoldSeq = seq + 1;
  return `hold-${seq}`;
}

function applyConstrictDamage(
  state: CombatState,
  grappler: Combatant,
  target: Combatant,
  constrict: AbilitySpec,
  rng: Rng,
): void {
  const expr = constrict.effect.damage;
  if (!expr || target.hp <= 0 || hasCondition(target, "dead")) return;
  const parsed = parseDice(expr);
  const rolled = rollDice(rng, expr);
  const dice = diceFromRolls(parsed.sides, rolled.rolls);
  const total = Math.max(1, rolled.total);
  const bonus = total - sumDice(dice);
  const constrictDamageOpts: DamageOptions = {
    damageType: "bludgeoning",
    magical: hasMagicNaturalAttacks(grappler),
  };
  const dealt = hurt(state, target, total, constrictDamageOpts);
  const drLabel = appliedDrLabel(target, total, dealt, constrictDamageOpts);
  log(state, {
    type: "constrict",
    actorId: grappler.id,
    targetId: target.id,
    sourceAbilityId: constrict.id,
    dice,
    bonus,
    total,
    dealt,
    ...(drLabel ? { drLabel } : {}),
    message: `${grappler.name} aplica ${constrict.name} em ${target.name}: ${damageText({
      name: target.name,
      amount: total,
      dealt,
      drLabel,
      source: constrict.name.toLowerCase(),
      hp: listedHp(target),
    })}`,
  });

  if (constrict.effect.extraDamage && target.hp > -10 && !hasCondition(target, "dead")) {
    const extra = constrict.effect.extraDamage;
    const extraParsed = parseDice(extra.dice);
    const extraRolled = rollDice(rng, extra.dice);
    const extraDice = diceFromRolls(extraParsed.sides, extraRolled.rolls);
    const extraAmount = Math.max(1, extraRolled.total);
    const extraDealt = hurt(state, target, extraAmount, { ignoreDr: true });
    log(state, {
      type: "damage",
      actorId: grappler.id,
      targetId: target.id,
      sourceAbilityId: constrict.id,
      dice: extraDice,
      bonus: extraAmount - sumDice(extraDice),
      total: extraAmount,
      dealt: extraDealt,
      message: damageText({
        name: target.name,
        amount: extraAmount,
        source: extra.label ?? extra.type,
        hp: listedHp(target),
      }),
    });
  }
}

function tryPostHitGrabOrAdhesive(
  state: CombatState,
  attacker: Combatant,
  target: Combatant,
  attack: AttackProfile,
  rng: Rng,
  grabIntent?: GrappleIntent,
): void {
  if (!isTacticsV2(state) || grabIntent === "off") return;
  if (target.hp <= 0 || isOutOfFight(target) || isOutOfFight(attacker)) return;
  if (isGrapplingWith(state, attacker.id, target.id)) return;
  // MVP: não empilhar múltiplos agarradores na mesma vítima antes de testes de grupo.
  if (holdsOnTarget(state, target.id).length > 0) return;

  if (!hasCombatLineOfSight(state, attacker.position, target.position, attacker.size, target.size)) return;
  if (
    hasTerrain(state.map) &&
    (elevationAt(state.map, attacker.position) !== elevationAt(state.map, target.position) ||
      !footprintSupported(state.map, attacker.position, target.size))
  ) {
    return;
  }

  // 1. Adesivo (ex.: Mímico) — prende automaticamente ao acertar pancada.
  const adhesive = findAdhesiveAbility(attacker, attack.id, target);
  if (adhesive) {
    if (isGloballyGrappled(state, attacker.id) || holdsByGrappler(state, attacker.id).length > 0) {
      return;
    }
    if (!hasLegalExitForPair(state, target.id, attacker.position, target.position)) return;
    const hold: Hold = {
      id: nextHoldId(state),
      grapplerId: attacker.id,
      targetId: target.id,
      mode: "adhesive",
      sourceAbilityId: adhesive.id,
      memberId: attack.slotId ?? attack.id,
      initiatingAttackId: attack.id,
      anchor: { ...attacker.position },
      escapeSquare: { ...target.position },
      roundStarted: state.round,
    };
    state.holds = [...(state.holds ?? []), hold];
    target.position = { ...attacker.position };
    syncGrappledConditions(state);
    const dc = adhesive.effect.escapeDc ?? 16;
    log(state, {
      type: "grapple-hold",
      actorId: attacker.id,
      targetId: target.id,
      holdId: hold.id,
      sourceAbilityId: adhesive.id,
      dc,
      message: `${target.name} fica preso ao adesivo de ${attacker.name} (Força CD ${dc} para se desprender).`,
    });
    return;
  }

  // 2. Improved Grab (Agarrar Melhorado) — teste oposto grátis sem toque e sem AoO.
  const grabSpec = findImprovedGrabAbility(attacker, attack.id, target);
  if (!grabSpec) return;

  const slotKey = attack.slotId ?? attack.id;
  if (isMemberOccupied(state, attacker.id, slotKey)) return;

  const wantsMember =
    grabIntent === "member" &&
    Boolean(grabSpec.effect.memberHoldAllowed) &&
    Boolean(attack.slotId) &&
    !isGloballyGrappled(state, attacker.id);
  const mode: Hold["mode"] = wantsMember ? "member" : "normal";

  if (mode === "normal" && (isGloballyGrappled(state, attacker.id) || holdsByGrappler(state, attacker.id).length > 0)) {
    return;
  }
  if (!hasLegalExitForPair(state, target.id, attacker.position, target.position)) return;

  const memberPenalty = mode === "member" ? (grabSpec.effect.memberHoldPenalty ?? -20) : 0;
  const actorBonus = grappleModifier(attacker, { memberPenalty });
  const targetBonus = grappleModifier(target);
  const check = resolveOpposedCheck(rng, "grapple", actorBonus, targetBonus);
  const summary = formatOpposedCheck({
    actorName: attacker.name,
    targetName: target.name,
    actorRoll: check.actorRoll,
    actorBonus: check.actorBonus,
    actorTotal: check.actorTotal,
    targetRoll: check.targetRoll!,
    targetBonus: check.targetBonus!,
    targetTotal: check.targetTotal!,
    rerolls: check.rerolls,
  });

  if (check.winner === "actor") {
    const hold: Hold = {
      id: nextHoldId(state),
      grapplerId: attacker.id,
      targetId: target.id,
      mode,
      sourceAbilityId: grabSpec.id,
      memberId: slotKey,
      initiatingAttackId: attack.id,
      anchor: { ...attacker.position },
      escapeSquare: { ...target.position },
      roundStarted: state.round,
    };
    state.holds = [...(state.holds ?? []), hold];
    target.position = { ...attacker.position };
    syncGrappledConditions(state);
    const modeNote = mode === "member" ? " (mantido com o membro, −20)" : "";
    log(state, {
      type: "grapple-hold",
      actorId: attacker.id,
      targetId: target.id,
      holdId: hold.id,
      sourceAbilityId: grabSpec.id,
      dice: [{ sides: 20, value: check.actorRoll }],
      bonus: check.actorBonus,
      total: check.actorTotal,
      opposed: check,
      message: `${attack.name} prendeu ${target.name} (${check.actorTotal} × ${check.targetTotal})${modeNote}. ${summary}.`,
    });
    const constrict = findConstrictAbility(attacker);
    if (constrict) {
      applyConstrictDamage(state, attacker, target, constrict, rng);
    }
  } else {
    log(state, {
      type: "grapple-fail",
      actorId: attacker.id,
      targetId: target.id,
      sourceAbilityId: grabSpec.id,
      dice: [{ sides: 20, value: check.actorRoll }],
      bonus: check.actorBonus,
      total: check.actorTotal,
      opposed: check,
      message: `${attacker.name} tenta prender ${target.name}, mas falha (${check.actorTotal} × ${check.targetTotal}). ${summary}.`,
    });
  }
}

function tryPostHitSaveEffect(
  state: CombatState,
  attacker: Combatant,
  target: Combatant,
  attack: AttackProfile,
  rng: Rng,
): void {
  if (!isChecksV3(state)) return;
  if (target.hp <= 0 || isOutOfFight(target) || isOutOfFight(attacker)) return;
  const specs = (attacker.abilitiesSpec ?? []).filter(
    (spec) =>
      spec.trigger === "on-hit" &&
      spec.effect.kind === "save-effect" &&
      (!spec.attackIds || spec.attackIds.includes(attack.id)),
  );
  for (const spec of specs) {
    if (target.hp <= 0 || isOutOfFight(target)) break;
    const save = spec.effect.save;
    const dc = spec.effect.saveDc;
    if (!save || typeof dc !== "number") continue;
    const onFail = spec.effect.onFail;
    const descriptor =
      onFail?.condition === "paralyzed"
        ? ("paralysis" as const)
        : onFail?.condition === "shaken" ||
            onFail?.condition === "frightened" ||
            onFail?.condition === "panicked"
          ? ("fear" as const)
          : undefined;
    const res = resolveSavingThrow(
      rng,
      target,
      save,
      dc,
      {
        source: "ability",
        descriptor,
        sourceLabel: `${attacker.name} · ${spec.name}`,
        immuneCreatureTypes: onFail?.immuneCreatureTypes,
        immuneRaces: onFail?.immuneRaces,
      },
      {
        actorId: attacker.id,
        naturalAuto: true,
        rulesVersion: effectiveRulesVersion(state),
        dynamic: true,
      },
    );
    const label = SAVE_LABEL[save];
    if (res.immune) {
      log(state, {
        type: "save",
        actorId: attacker.id,
        targetId: target.id,
        sourceAbilityId: spec.id,
        saveType: save,
        dc,
        check: res.outcome,
        message: `${target.name} é imune a ${spec.name} de ${attacker.name} (${res.immuneReason}).`,
      });
      continue;
    }
    const natNote =
      res.natural === 20
        ? " (20 natural)"
        : res.natural === 1
          ? " (1 natural)"
          : "";
    log(state, {
      type: "save",
      actorId: attacker.id,
      targetId: target.id,
      sourceAbilityId: spec.id,
      saveType: save,
      dice: res.outcome.dice,
      bonus: res.bonus,
      dc,
      total: res.total,
      modifiers: res.modifiers,
      natural: res.natural,
      check: res.outcome,
      message: res.passed
        ? `${target.name} resiste a ${spec.name} (${label} ${res.total} contra CD ${dc})${natNote}.`
        : `${target.name} falha contra ${spec.name} (${label} ${res.total} contra CD ${dc})${natNote}.`,
    });
    if (!res.passed && onFail) {
      if (onFail.condition) {
        let durationRounds: number | null = null;
        if (onFail.durationDice) {
          durationRounds = Math.max(1, rollDice(rng, onFail.durationDice).total);
        }
        applyActiveEffect(target, {
          id: `eff-${spec.id}-${state.round}-${state.log.length}`,
          effectSpecId: spec.id,
          rulesVersion: effectiveRulesVersion(state),
          sourceActorId: attacker.id,
          appliedRound: state.round,
          durationRounds,
          remainingRounds: durationRounds,
          conditions: [onFail.condition],
          dc,
          label: spec.name,
        });
        const condName =
          onFail.condition === "paralyzed" ? "paralisado" : onFail.condition;
        const durText =
          durationRounds !== null
            ? ` por ${durationRounds} rodada${durationRounds > 1 ? "s" : ""}`
            : "";
        log(state, {
          type: "condition",
          actorId: attacker.id,
          targetId: target.id,
          sourceAbilityId: spec.id,
          tag: onFail.condition,
          message: `${target.name} fica ${condName}${durText} (${spec.name}).`,
        });
      }
      if (onFail.damage && target.hp > -10 && !hasCondition(target, "dead")) {
        const parsed = parseDice(onFail.damage);
        const rolled = rollDice(rng, onFail.damage);
        const dice = diceFromRolls(parsed.sides, rolled.rolls);
        const amt = Math.max(1, rolled.total);
        const dealt = hurt(state, target, amt, { ignoreDr: true });
        log(state, {
          type: "damage",
          actorId: attacker.id,
          targetId: target.id,
          sourceAbilityId: spec.id,
          dice,
          bonus: amt - sumDice(dice),
          total: amt,
          dealt,
          message: damageText({
            name: target.name,
            amount: amt,
            source: spec.name.toLowerCase(),
            hp: listedHp(target),
          }),
        });
      }
    }
  }
}

function resolveAttack(
  state: CombatState,
  attacker: Combatant,
  target: Combatant,
  attack: Combatant["attacks"][number],
  rng: Rng,
  opts: {
    aoo?: boolean;
    charge?: boolean;
    skipProvoke?: boolean;
    movementAoo?: boolean;
    attackPenalty?: number;
    cleave?: boolean;
    grabIntent?: GrappleIntent;
  } = {},
): void {
  if (!isTargetableEnemy(target)) return;
  const ranged = attack.kind === "ranged" || attack.kind === "ranged-touch";
  const cover = combatCoverBonus(state, attacker, target, { melee: !ranged });
  if (cover >= 99) {
    log(state, {
      type: "miss",
      actorId: attacker.id,
      targetId: target.id,
      message: `${attacker.name} não tem linha de efeito até ${target.name}.`,
    });
    return;
  }
  faceToward(attacker, target.position);
  const dist = combatDistanceFeet(state, attacker, target);
  if (!ranged && dist > attack.reachFeet) {
    log(state, {
      type: "miss",
      message: `${attacker.name} está fora de alcance.`,
    });
    return;
  }
  if (!canUseAttackWhileProne(attacker, attack)) {
    log(state, {
      type: "miss",
      actorId: attacker.id,
      targetId: target.id,
      message: `${attacker.name} não pode usar ${attack.name} enquanto está caído.`,
    });
    return;
  }
  const grappleCheck = isTacticsV2(state)
    ? canUseAttackInGrappleState(state, attacker, attack, target.id)
    : { allowed: true, penalty: 0 };
  if (!grappleCheck.allowed) {
    log(state, {
      type: "miss",
      actorId: attacker.id,
      targetId: target.id,
      message: `${attacker.name} não pode usar ${attack.name}: ${grappleCheck.reason ?? "bloqueado por agarrar"}.`,
    });
    return;
  }
  if (ranged) {
    const threatened = state.combatants.some(
      (e) =>
        e.team !== attacker.team &&
        canThreaten(e, state) &&
        isCombatThreatenedBy(state, attacker.position, attacker.size, e.position, e.size, e.reachFeet),
    );
    if (threatened && !opts.aoo && !opts.skipProvoke) {
      provokeAoo(state, attacker, attacker.position, rng, "ataque à distância em combate corpo a corpo", {
        aooMode: "auto",
        interrupted: { type: "attack", actorId: attacker.id, targetId: target.id, attackId: attack.id },
        remainingPath: [],
        moveOpts: {},
      });
    }
  }

  const strMod = abilityModifier(abilityScore(attacker, "str"));
  const dexMod = abilityModifier(abilityScore(attacker, "dex"));
  const sizeMod = SIZE_ATTACK_MOD[attacker.size];
  const chosen = finesseAbility(attacker, attack, strMod, dexMod);
  const ability = chosen.value;
  const flank = !ranged ? flankingBonus(state, attacker, target) : 0;
  const higherGround = higherGroundMeleeBonus(state.map, attacker.position, target.position, attack.kind);
  const charge = opts.charge ? 2 : 0;
  const bless = attacker.feats.includes("blessed") ? 1 : 0;
  const pointBlank = attack.kind === "ranged" && dist <= 30 && attacker.feats.includes("point-blank-shot") ? 1 : 0;
  const favored =
    attacker.favoredEnemy && creatureTypesMatch(attacker.favoredEnemy, target.creatureType) ? 2 : 0;
  const smite =
    attacker.smiteArmed && !ranged && smiteTarget(target) ? Math.max(0, abilityModifier(attacker.abilities.cha)) : 0;
  const power = !ranged && attack.kind !== "touch" ? powerAttackValue(attacker) : 0;
  const expertise = !ranged && attack.kind !== "touch" ? expertiseValue(attacker) : 0;
  const intoMelee =
    ranged && engagedInMelee(state, attacker, target) && !hasFeat(attacker, "precise-shot") ? -4 : 0;
  const pronePenalty = !ranged && hasCondition(attacker, "prone") ? -4 : 0;
  const stylePenalty = opts.attackPenalty ?? 0;
  const grapplePenalty = grappleCheck.penalty;
  const attackBonus =
    attacker.bab +
    ability +
    sizeMod +
    attack.attackBonus +
    flank +
    higherGround +
    charge +
    bless +
    pointBlank +
    favored +
    smite -
    power -
    expertise +
    intoMelee +
    pronePenalty +
    stylePenalty +
    grapplePenalty;
  const modifiers = attackModifiers({
    bab: attacker.bab,
    abilityName: chosen.name,
    ability,
    size: sizeMod,
    weapon: attack.attackBonus,
    flank,
    charge,
    bless,
  });
  if (higherGround) modifiers.push({ label: "terreno elevado", value: higherGround });
  if (pointBlank) modifiers.push({ label: "Tiro certeiro", value: 1 });
  if (favored) modifiers.push({ label: "Inimigo predileto", value: 2 });
  if (smite) modifiers.push({ label: "Destruir o Mal", value: smite });
  if (power) modifiers.push({ label: "Ataque Poderoso", value: -power });
  if (expertise) modifiers.push({ label: "Especialização em Combate", value: -expertise });
  if (intoMelee) modifiers.push({ label: "corpo a corpo", value: intoMelee });
  if (pronePenalty) modifiers.push({ label: "caído", value: pronePenalty });
  if (stylePenalty) modifiers.push({ label: "estilo", value: stylePenalty });
  if (grapplePenalty) modifiers.push({ label: "agarrado", value: grapplePenalty });
  const d20 = rollD20(rng);
  const total = d20 + attackBonus;
  const touch = attack.kind === "touch" || attack.kind === "ranged-touch";
  const ignoreCover = ranged && hasFeat(attacker, "improved-precise-shot") && cover < 99;
  const appliedCover = touch || cover >= 99 || ignoreCover ? 0 : cover;
  const ac = combatantAc(target, attacker, touch ? "touch" : "normal", ignoreCover ? 0 : cover, {
    movementAoo: opts.movementAoo,
    state,
    attackRange: ranged ? "ranged" : "melee",
  });
  const threat = d20 >= attack.critRange;
  const autoHit = d20 === 20;
  const autoMiss = d20 === 1;
  const hits = !autoMiss && (autoHit || total >= ac);

  log(state, {
    type: hits ? "hit" : "miss",
    actorId: attacker.id,
    targetId: target.id,
    attackKind: attack.kind,
    dice: [{ sides: 20, value: d20 }],
    bonus: attackBonus,
    dc: ac,
    total,
    modifiers: modifiers.filter((mod) => mod.value !== 0),
    cover: appliedCover,
    message: `${attacker.name} ataca ${target.name} com ${attack.name}: ${formatAttackRoll({
      d20,
      total,
      ac,
      cover: appliedCover,
      modifiers,
    })} → ${hits ? "acerto" : "erro"}.`,
  });

  if (attacker.smiteArmed && !ranged) attacker.smiteArmed = false;
  if (!hits) return;

  const concealment = activeActionOptions?.getConcealmentPercent?.(attacker, target, state) ?? 0;
  if (concealment > 0) {
    const pctRoll = rollDie(rng, 100);
    const missedByConcealment = pctRoll <= concealment;
    const label =
      concealment >= 50
        ? "Camuflagem total (escuridão 50%)"
        : `Camuflagem (penumbra ${concealment}%)`;
    const check = {
      kind: "special" as const,
      subkind: "custom" as const,
      actorId: attacker.id,
      targetId: target.id,
      sourceLabel: label,
      dice: [{ sides: 100, value: pctRoll }],
      total: pctRoll,
      dc: concealment,
      status: missedByConcealment ? ("fail" as const) : ("success" as const),
      appliedSummary: missedByConcealment ? "Erro por camuflagem" : "Supera a camuflagem",
      rulesVersion: state.rulesVersion,
    };
    log(state, {
      type: missedByConcealment ? "miss" : "check",
      actorId: attacker.id,
      targetId: target.id,
      attackKind: attack.kind,
      dice: [{ sides: 100, value: pctRoll }],
      dc: concealment,
      total: pctRoll,
      check,
      message: missedByConcealment
        ? `${label}: d% ${pctRoll} ≤ ${concealment}% — o golpe de ${attacker.name} erra ${target.name} na baixa iluminação!`
        : `${label}: d% ${pctRoll} > ${concealment}% — ${attacker.name} supera a camuflagem.`,
    });
    if (missedByConcealment) return;
  }

  let multiplier = 1;
  if (threat) {
    const confirmRoll = rollD20(rng);
    const confirm = confirmRoll + attackBonus;
    if (confirmRoll === 20 || confirm >= ac) {
      multiplier = attack.critMultiplier;
      log(state, {
        type: "crit",
        actorId: attacker.id,
        targetId: target.id,
        dice: [{ sides: 20, value: confirmRoll }],
        bonus: attackBonus,
        dc: ac,
        total: confirm,
        message: `Crítico confirmado (${confirm}).`,
      });
    }
  }

  const damageSides = parseDice(attack.damage).sides;
  const damageDice: DieRoll[] = [];
  let damage = 0;
  const effectiveStrDamage =
    ranged
      ? 0
      : isTacticsV2(state) && attack.strMultiplier !== undefined && strMod >= 0
        ? Math.floor(strMod * attack.strMultiplier)
        : strMod;
  for (let i = 0; i < multiplier; i++) {
    const rolled = rollDice(rng, attack.damage);
    const favoredDamage = favored ? 2 : 0;
    const smiteDamage = smite ? attacker.level : 0;
    const powerDamage = powerAttackDamageBonus(attacker, attack);
    damageDice.push(...diceFromRolls(damageSides, rolled.rolls));
    damage += Math.max(
      1,
      rolled.total + attack.damageBonus + effectiveStrDamage + pointBlank + favoredDamage + smiteDamage + powerDamage,
    );
  }

  const exposed = target.flatFooted || flank > 0 || hasCondition(target, "sleeping");
  const sneakBlock = target.undead ? "undead" : target.construct ? "construct" : exposed ? null : "position";
  if (attacker.sneakAttackDice > 0 && !sneakBlock) {
    const sneak = rollDice(rng, `${attacker.sneakAttackDice}d6`);
    damage += sneak.total;
    log(state, {
      type: "sneak",
      actorId: attacker.id,
      targetId: target.id,
      dice: diceFromRolls(6, sneak.rolls),
      bonus: 0,
      total: sneak.total,
      message: `Ataque furtivo +${sneak.total}.`,
    });
  } else if (attacker.sneakAttackDice > 0 && sneakBlock) {
    log(state, {
      type: "sneak-denied",
      actorId: attacker.id,
      targetId: target.id,
      message: sneakDeniedText({ target: target.name, reason: sneakBlock }),
    });
  }

  const attackDamageOpts: DamageOptions = {
    damageType: attack.damageType,
    magical: Boolean(attack.magical) || (attack.kind === "natural" && hasMagicNaturalAttacks(attacker)),
  };
  const dealt = hurt(state, target, damage, attackDamageOpts);
  const drLabel = appliedDrLabel(target, damage, dealt, attackDamageOpts);
  log(state, {
    type: "damage",
    actorId: attacker.id,
    targetId: target.id,
    dice: damageDice,
    bonus: damage - sumDice(damageDice),
    total: damage,
    dealt,
    ...(drLabel ? { drLabel } : {}),
    message: damageText({ name: target.name, amount: damage, dealt, drLabel, hp: listedHp(target) }),
  });

  // Dano elemental adicional da ficha (ex.: ácido da Gelatina Ocre), não multiplicado em crítico.
  if (isTacticsV2(state) && attack.extraDamage && target.hp > -10 && !hasCondition(target, "dead")) {
    const extra = attack.extraDamage;
    const extraSides = parseDice(extra.dice).sides;
    const extraRolled = rollDice(rng, extra.dice);
    const extraDice = diceFromRolls(extraSides, extraRolled.rolls);
    const extraAmount = Math.max(1, extraRolled.total);
    const extraDealt = hurt(state, target, extraAmount, { ignoreDr: true });
    log(state, {
      type: "damage",
      actorId: attacker.id,
      targetId: target.id,
      dice: extraDice,
      bonus: extraAmount - sumDice(extraDice),
      total: extraAmount,
      dealt: extraDealt,
      message: damageText({
        name: target.name,
        amount: extraAmount,
        source: extra.label ?? extra.type,
        hp: listedHp(target),
      }),
    });
  }

  const hasTripAbility =
    Boolean(attack.trip) ||
    Boolean(
      isTacticsV2(state) &&
        attacker.abilitiesSpec?.some(
          (spec) =>
            spec.effect.kind === "trip" &&
            (!spec.attackIds || spec.attackIds.includes(attack.id)),
        ),
    );

  if (hasTripAbility) {
    if (isTacticsV2(state)) {
      if (canTripTarget(attacker, target)) {
        const check = resolveTripCheck(rng, attacker, target);
        const summary = formatOpposedCheck({
          actorName: attacker.name,
          targetName: target.name,
          actorRoll: check.actorRoll,
          actorBonus: check.actorBonus,
          actorTotal: check.actorTotal,
          targetRoll: check.targetRoll!,
          targetBonus: check.targetBonus!,
          targetTotal: check.targetTotal!,
          rerolls: check.rerolls,
        });
        if (check.winner === "actor") {
          addCondition(target, "prone");
          log(state, {
            type: "trip",
            actorId: attacker.id,
            targetId: target.id,
            dice: [{ sides: 20, value: check.actorRoll }],
            bonus: check.actorBonus,
            total: check.actorTotal,
            opposed: check,
            message: `${target.name} foi derrubado (${check.actorTotal} × ${check.targetTotal}). ${summary}.`,
          });
        } else {
          log(state, {
            type: "trip-fail",
            actorId: attacker.id,
            targetId: target.id,
            dice: [{ sides: 20, value: check.actorRoll }],
            bonus: check.actorBonus,
            total: check.actorTotal,
            opposed: check,
            message: `${target.name} resiste à tentativa de derrubar (${check.actorTotal} × ${check.targetTotal}). ${summary}.`,
          });
        }
      }
    } else if (target.hp > 0 && !hasCondition(target, "prone")) {
      const trip = rollD20(rng) + attacker.bab + strMod + SIZE_ATTACK_MOD[attacker.size];
      const defend =
        rollD20(rng) +
        target.bab +
        Math.max(abilityModifier(target.abilities.str), abilityModifier(target.abilities.dex)) +
        SIZE_ATTACK_MOD[target.size];
      if (trip >= defend) {
        addCondition(target, "prone");
        log(state, {
          type: "trip",
          actorId: attacker.id,
          targetId: target.id,
          message: `${target.name} foi derrubado.`,
        });
      }
    }
  }

  if (hasCondition(target, "sleeping") && damage > 0) {
    removeCondition(target, "sleeping");
    removeCondition(target, "unconscious");
  }

  // Improved Grab / Adesivo pós-acerto (tactics-v2+). Não dispara em AoO durante deslocamento.
  if (isTacticsV2(state) && !opts.aoo) {
    tryPostHitGrabOrAdhesive(state, attacker, target, attack, rng, opts.grabIntent);
  }
  // Habilidades de monstro com teste de resistência pós-acerto (checks-v3, ex.: Paralisia do Carniçal).
  if (isChecksV3(state) && !opts.aoo) {
    tryPostHitSaveEffect(state, attacker, target, attack, rng);
  }

  if (!opts.aoo && !ranged && foeDown(target)) {
    tryCleave(state, attacker, target, attack, rng);
  }
  if (!opts.aoo && canSpringAttack(attacker, ranged)) {
    attacker.springTargetId = target.id;
  }

  checkEnd(state);
}

function foeDown(target: Combatant): boolean {
  return hasCondition(target, "dead") || target.hp <= 0 || (target.kind === "monster" && target.hp <= 0);
}

function engagedInMelee(state: CombatState, attacker: Combatant, target: Combatant): boolean {
  return state.combatants.some(
    (other) =>
      other.id !== attacker.id &&
      other.id !== target.id &&
      other.team !== target.team &&
      !hasCondition(other, "dead") &&
      other.hp > -10 &&
      combatDistanceFeet(state, other, target) <= 5,
  );
}

function tryCleave(
  state: CombatState,
  attacker: Combatant,
  fallen: Combatant,
  attack: AttackProfile,
  rng: Rng,
): void {
  if (!hasFeat(attacker, "cleave") && !hasFeat(attacker, "great-cleave")) return;
  const used = attacker.cleavesUsed ?? 0;
  if (!hasFeat(attacker, "great-cleave") && used >= 1) return;
  const next = state.combatants
    .filter(
      (enemy) =>
        enemy.team !== attacker.team &&
        enemy.id !== fallen.id &&
        !hasCondition(enemy, "dead") &&
        enemy.hp > 0 &&
        canMeleeReach(state, attacker.position, attacker.size, attack.reachFeet, enemy.position, enemy.size),
    )
    .sort((a, b) => a.hp - b.hp)[0];
  if (!next) return;
  attacker.cleavesUsed = used + 1;
  log(state, {
    type: "cleave",
    actorId: attacker.id,
    targetId: next.id,
    message: `${attacker.name} trespassa e ataca ${next.name}.`,
  });
  resolveAttack(state, attacker, next, attack, rng, { skipProvoke: true, cleave: true });
}

function resolveNaturalFullAttack(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  rng: Rng,
): void {
  const steps: FullAttackSequenceStep[] =
    action.sequence && action.sequence.length > 0
      ? action.sequence
      : availableNaturalSlots(state, actor).map((slot) => ({
          slotId: slot.id,
          attackId: slot.attackId,
          targetId: action.targetId ?? "",
          grabIntent: action.grabIntent,
        }));

  const usedSlots = new Set<string>();
  for (const step of steps) {
    if (state.status !== "active" || !canAct(actor)) break;
    if (usedSlots.has(step.slotId)) continue;
    if (isMemberOccupied(state, actor.id, step.slotId)) continue;
    const attack = actor.attacks.find((a) => a.id === step.attackId);
    if (!attack) continue;
    usedSlots.add(step.slotId);

    let target = state.combatants.find((c) => c.id === step.targetId);
    if (
      !target ||
      !isTargetableEnemy(target) ||
      !canMeleeReach(state, actor.position, actor.size, attack.reachFeet, target.position, target.size)
    ) {
      // Se o primeiro alvo caiu, escolhe determinísticamente outro alvo legal alcançável para os slots remanescentes.
      target = state.combatants
        .filter(
          (enemy) =>
            enemy.team !== actor.team &&
            isTargetableEnemy(enemy) &&
            canMeleeReach(state, actor.position, actor.size, attack.reachFeet, enemy.position, enemy.size) &&
            canUseAttackInGrappleState(state, actor, attack, enemy.id).allowed,
        )
        .sort(
          (a, b) =>
            combatDistanceFeet(state, actor, a) - combatDistanceFeet(state, actor, b) ||
            a.hp - b.hp ||
            a.id.localeCompare(b.id),
        )[0];
    }
    if (!target) continue;
    if (!canUseAttackInGrappleState(state, actor, attack, target.id).allowed) continue;

    resolveAttack(state, actor, target, attack, rng, {
      skipProvoke: true,
      grabIntent: step.grabIntent ?? action.grabIntent,
    });
  }
}

function validateCustomMoveAction(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
): CombatAction | undefined {
  if (action.type !== "move" || !action.path || action.path.length < 2) return undefined;
  const tacticsV2 = isTacticsV2(state);
  if (tacticsV2 && holdsForCombatant(state, actor.id).length > 0) return undefined;
  if (hasCondition(actor, "prone") || hasCondition(actor, "disabled") || actor.usedFullRound) {
    return undefined;
  }
  const remaining = remainingMoveFeet(actor);
  if (remaining < 5) return undefined;
  const first = action.path[0]!;
  const last = action.path[action.path.length - 1]!;
  if (first.x !== actor.position.x || first.y !== actor.position.y) return undefined;
  if (action.destination && (action.destination.x !== last.x || action.destination.y !== last.y)) {
    return undefined;
  }
  if (last.x === actor.position.x && last.y === actor.position.y) return undefined;
  if (!isValidWalkPath(state, actor, action.path)) return undefined;
  const maxStep = Math.min(remaining, actor.speed);
  const cost = walkPathCost(state, actor, action.path);
  if (cost <= 0 || cost > maxStep) return undefined;
  return {
    type: "move",
    actorId: actor.id,
    path: action.path.map((p) => ({ x: p.x, y: p.y })),
    destination: { x: last.x, y: last.y },
  };
}

function validateCustomNaturalSequence(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
): boolean {
  if (!isTacticsV2(state) || action.type !== "full-attack" || !action.sequence || action.sequence.length === 0) {
    return false;
  }
  const canFull =
    !actor.usedStandard &&
    !actor.usedFullRound &&
    (actor.movedFeet ?? 0) === 0 &&
    (!actor.usedMove || actor.fiveFootStepUsed) &&
    (!actor.drewWeapon || hasFeat(actor, "quick-draw"));
  if (!canFull) return false;
  const slots = actor.naturalSlots ?? [];
  if (slots.length === 0) return false;
  const slotById = new Map(slots.map((s) => [s.id, s]));
  const occupied = occupiedMemberIds(state, actor.id);
  const seen = new Set<string>();
  for (const step of action.sequence) {
    const slot = slotById.get(step.slotId);
    if (!slot || slot.attackId !== step.attackId) return false;
    if (seen.has(step.slotId) || occupied.has(step.slotId)) return false;
    seen.add(step.slotId);
    const attack = actor.attacks.find((a) => a.id === step.attackId);
    const target = state.combatants.find((c) => c.id === step.targetId);
    if (!attack || !target || target.team === actor.team || !isTargetableEnemy(target)) return false;
    if (!canMeleeReach(state, actor.position, actor.size, attack.reachFeet, target.position, target.size)) return false;
    if (!canUseAttackInGrappleState(state, actor, attack, target.id).allowed) return false;
  }
  return seen.size > 0;
}

function resolveFullAttack(
  state: CombatState,
  actor: Combatant,
  target: Combatant,
  attack: AttackProfile,
  rng: Rng,
  style?: CombatAction["style"],
  action?: CombatAction,
): void {
  if (isTacticsV2(state) && !style && (action?.sequence?.length || hasNaturalMultiAttack(actor))) {
    resolveNaturalFullAttack(state, actor, action ?? { type: "full-attack", actorId: actor.id, targetId: target.id }, rng);
    return;
  }
  if (style === "whirlwind") {
    const foes = state.combatants.filter(
      (enemy) =>
        enemy.team !== actor.team &&
        isTargetableEnemy(enemy) &&
        canMeleeReach(state, actor.position, actor.size, attack.reachFeet, enemy.position, enemy.size) &&
        (!isTacticsV2(state) || canUseAttackInGrappleState(state, actor, attack, enemy.id).allowed),
    );
    for (const foe of foes) {
      resolveAttack(state, actor, foe, attack, rng, { skipProvoke: true });
    }
    return;
  }
  const rapid = style === "rapid-shot" && hasFeat(actor, "rapid-shot") && isRangedAttack(attack);
  const penalties =
    isTacticsV2(state) && attack.kind === "natural" ? [0] : iterativePenalties(actor.bab);
  if (rapid) penalties.push(0);
  const stylePenalty = rapid ? -2 : 0;
  for (const penalty of penalties) {
    if (foeDown(target) || target.hp <= -10) break;
    resolveAttack(state, actor, target, { ...attack, attackBonus: attack.attackBonus + penalty }, rng, {
      skipProvoke: true,
      attackPenalty: stylePenalty,
    });
  }
}

function resolveGrappleStart(
  state: CombatState,
  actor: Combatant,
  target: Combatant,
  rng: Rng,
  opts: { initiatorHpBefore?: number } = {},
): void {
  if (!isTargetableEnemy(target) || !canAct(actor)) return;
  if (opts.initiatorHpBefore !== undefined && actor.hp < opts.initiatorHpBefore) {
    log(state, {
      type: "grapple-fail",
      actorId: actor.id,
      targetId: target.id,
      message: `${actor.name} sofreu dano no ataque de oportunidade e perdeu a tentativa de agarrar ${target.name}.`,
    });
    return;
  }
  const checkLegal = canStartBasicGrapple(state, actor, target);
  if (!checkLegal.allowed) {
    log(state, {
      type: "grapple-fail",
      actorId: actor.id,
      targetId: target.id,
      message: `${actor.name} não consegue agarrar ${target.name}: ${checkLegal.reason}.`,
    });
    return;
  }
  faceToward(actor, target.position);

  // Passo 2 do SRD: ataque de toque corpo a corpo.
  const strMod = abilityModifier(abilityScore(actor, "str"));
  const sizeMod = SIZE_ATTACK_MOD[actor.size];
  const touchBonus = actor.bab + strMod + sizeMod;
  const touchD20 = rollD20(rng);
  const touchTotal = touchD20 + touchBonus;
  const touchAc = combatantAc(target, actor, "touch", 0, { state, attackRange: "melee" });
  const touchHits = touchD20 !== 1 && (touchD20 === 20 || touchTotal >= touchAc);
  log(state, {
    type: touchHits ? "hit" : "miss",
    actorId: actor.id,
    targetId: target.id,
    attackKind: "touch",
    dice: [{ sides: 20, value: touchD20 }],
    bonus: touchBonus,
    dc: touchAc,
    total: touchTotal,
    message: `${actor.name} tenta tocar ${target.name} para agarrar: d20 ${touchD20} ${touchBonus >= 0 ? `+ ${touchBonus}` : `− ${Math.abs(touchBonus)}`} = ${touchTotal} vs CA toque ${touchAc} → ${touchHits ? "acerto" : "erro"}.`,
  });
  if (!touchHits) return;

  // Passo 3 do SRD: teste oposto de Agarrar.
  const actorBonus = grappleModifier(actor);
  const targetBonus = grappleModifier(target);
  const check = resolveOpposedCheck(rng, "grapple", actorBonus, targetBonus);
  const summary = formatOpposedCheck({
    actorName: actor.name,
    targetName: target.name,
    actorRoll: check.actorRoll,
    actorBonus: check.actorBonus,
    actorTotal: check.actorTotal,
    targetRoll: check.targetRoll!,
    targetBonus: check.targetBonus!,
    targetTotal: check.targetTotal!,
    rerolls: check.rerolls,
  });

  if (check.winner !== "actor") {
    log(state, {
      type: "grapple-fail",
      actorId: actor.id,
      targetId: target.id,
      dice: [{ sides: 20, value: check.actorRoll }],
      bonus: check.actorBonus,
      total: check.actorTotal,
      opposed: check,
      message: `${actor.name} falha ao agarrar ${target.name} (${check.actorTotal} × ${check.targetTotal}). ${summary}.`,
    });
    return;
  }

  // Passo 4 do SRD: estabelece vínculo, entra no espaço do alvo e causa dano desarmado.
  const hold: Hold = {
    id: nextHoldId(state),
    grapplerId: actor.id,
    targetId: target.id,
    mode: "normal",
    sourceAbilityId: "basic-grapple",
    initiatingAttackId: "unarmed",
    anchor: { ...target.position },
    escapeSquare: { ...actor.position },
    roundStarted: state.round,
  };
  state.holds = [...(state.holds ?? []), hold];
  actor.position = { ...target.position };
  syncGrappledConditions(state);

  log(state, {
    type: "grapple-hold",
    actorId: actor.id,
    targetId: target.id,
    holdId: hold.id,
    sourceAbilityId: "basic-grapple",
    dice: [{ sides: 20, value: check.actorRoll }],
    bonus: check.actorBonus,
    total: check.actorTotal,
    opposed: check,
    message: `${actor.name} agarra ${target.name} (${check.actorTotal} × ${check.targetTotal}). ${summary}.`,
  });

  const unarmedExpr = unarmedGrappleDamageDice(actor.size);
  const rolled = rollDice(rng, unarmedExpr);
  const sides = parseDice(unarmedExpr).sides;
  const dice = diceFromRolls(sides, rolled.rolls);
  const dmg = Math.max(1, rolled.total + strMod);
  const grappleOpts: DamageOptions = {
    damageType: "bludgeoning",
    magical: hasMagicNaturalAttacks(actor),
  };
  const dealt = hurt(state, target, dmg, grappleOpts);
  const drLabel = appliedDrLabel(target, dmg, dealt, grappleOpts);
  log(state, {
    type: "damage",
    actorId: actor.id,
    targetId: target.id,
    holdId: hold.id,
    dice,
    bonus: dmg - sumDice(dice),
    total: dmg,
    dealt,
    ...(drLabel ? { drLabel } : {}),
    message: damageText({ name: target.name, amount: dmg, dealt, drLabel, source: "agarrar", hp: listedHp(target) }),
  });

  const constrict = findConstrictAbility(actor);
  if (constrict && target.hp > 0 && !hasCondition(target, "dead")) {
    applyConstrictDamage(state, actor, target, constrict, rng);
  }
  checkEnd(state);
}

function resolveGrappleEscape(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  rng: Rng,
): void {
  const hold = (state.holds ?? []).find(
    (h) => h.id === action.holdId && h.targetId === actor.id,
  );
  if (!hold) throw new Error("Vínculo de agarrar inválido");
  const grappler = state.combatants.find((c) => c.id === hold.grapplerId);
  if (!grappler) throw new Error("Agarrador não encontrado");

  if (hold.mode === "adhesive" || action.escapeMethod === "strength") {
    const adhesive = grappler.abilitiesSpec?.find((s) => s.id === hold.sourceAbilityId);
    const dc = adhesive?.effect.escapeDc ?? 16;
    const strMod = abilityModifier(abilityScore(actor, "str"));
    const roll = rollD20(rng);
    const total = roll + strMod;
    const ok = total >= dc;
    if (ok) {
      releaseHold(state, hold.id);
    }
    log(state, {
      type: "grapple-escape",
      actorId: actor.id,
      targetId: grappler.id,
      holdId: hold.id,
      dice: [{ sides: 20, value: roll }],
      bonus: strMod,
      dc,
      total,
      opposed: {
        kind: "adhesive-break",
        actorRoll: roll,
        actorBonus: strMod,
        actorTotal: total,
        dc,
        winner: ok ? "actor" : "target",
      },
      message: ok
        ? `${actor.name} rompe o adesivo de ${grappler.name} (Força d20 ${roll} ${strMod >= 0 ? `+ ${strMod}` : `− ${Math.abs(strMod)}`} = ${total} vs CD ${dc}). Livre.`
        : `${actor.name} tenta se soltar do adesivo de ${grappler.name} (Força ${total} vs CD ${dc}) e continua preso.`,
    });
    return;
  }

  const useEscapeArtist = action.escapeMethod === "escape-artist";
  const eaBonus = useEscapeArtist ? escapeArtistModifier(actor) : null;
  if (useEscapeArtist && eaBonus === null) {
    throw new Error("Arte da Fuga indisponível para esta ficha");
  }
  const actorBonus = useEscapeArtist ? eaBonus! : grappleModifier(actor);
  const memberPenalty = hold.mode === "member" ? -20 : 0;
  const grapplerBonus = grappleModifier(grappler, { memberPenalty });
  const check = resolveOpposedCheck(
    rng,
    useEscapeArtist ? "escape-artist" : "grapple",
    actorBonus,
    grapplerBonus,
  );
  const summary = formatOpposedCheck({
    actorName: actor.name,
    targetName: grappler.name,
    actorRoll: check.actorRoll,
    actorBonus: check.actorBonus,
    actorTotal: check.actorTotal,
    targetRoll: check.targetRoll!,
    targetBonus: check.targetBonus!,
    targetTotal: check.targetTotal!,
    rerolls: check.rerolls,
  });
  const methodLabel = useEscapeArtist ? "Arte da Fuga" : "Agarrar";

  if (check.winner === "actor") {
    releaseHold(state, hold.id);
    log(state, {
      type: "grapple-escape",
      actorId: actor.id,
      targetId: grappler.id,
      holdId: hold.id,
      dice: [{ sides: 20, value: check.actorRoll }],
      bonus: check.actorBonus,
      total: check.actorTotal,
      opposed: check,
      message: `${actor.name} tenta libertar-se com ${methodLabel} (${check.actorTotal} × ${check.targetTotal}). Livre. ${summary}.`,
    });
  } else {
    log(state, {
      type: "grapple-escape",
      actorId: actor.id,
      targetId: grappler.id,
      holdId: hold.id,
      dice: [{ sides: 20, value: check.actorRoll }],
      bonus: check.actorBonus,
      total: check.actorTotal,
      opposed: check,
      message: `${actor.name} tenta libertar-se com ${methodLabel} (${check.actorTotal} × ${check.targetTotal}), mas continua preso. ${summary}.`,
    });
  }
}

function resolveGrappleDamage(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  rng: Rng,
): void {
  const hold = (state.holds ?? []).find(
    (h) =>
      h.id === action.holdId &&
      (h.grapplerId === actor.id || (h.targetId === actor.id && h.mode === "normal")),
  );
  if (!hold) throw new Error("Vínculo de agarrar inválido");
  const opponentId = hold.grapplerId === actor.id ? hold.targetId : hold.grapplerId;
  const opponent = state.combatants.find((c) => c.id === opponentId);
  if (!opponent || !isTargetableEnemy(opponent)) throw new Error("Alvo inválido");

  const actorPenalty = hold.grapplerId === actor.id && hold.mode === "member" ? -20 : 0;
  const oppPenalty = hold.grapplerId === opponent.id && hold.mode === "member" ? -20 : 0;
  const actorBonus = grappleModifier(actor, { memberPenalty: actorPenalty });
  const oppBonus = grappleModifier(opponent, { memberPenalty: oppPenalty });
  const check = resolveOpposedCheck(rng, "grapple", actorBonus, oppBonus);
  const summary = formatOpposedCheck({
    actorName: actor.name,
    targetName: opponent.name,
    actorRoll: check.actorRoll,
    actorBonus: check.actorBonus,
    actorTotal: check.actorTotal,
    targetRoll: check.targetRoll!,
    targetBonus: check.targetBonus!,
    targetTotal: check.targetTotal!,
    rerolls: check.rerolls,
  });

  if (check.winner !== "actor") {
    log(state, {
      type: "grapple-damage",
      actorId: actor.id,
      targetId: opponent.id,
      holdId: hold.id,
      dice: [{ sides: 20, value: check.actorRoll }],
      bonus: check.actorBonus,
      total: check.actorTotal,
      opposed: check,
      message: `${actor.name} tenta causar dano no agarrar contra ${opponent.name} (${check.actorTotal} × ${check.targetTotal}) e falha. ${summary}.`,
    });
    return;
  }

  log(state, {
    type: "grapple-damage",
    actorId: actor.id,
    targetId: opponent.id,
    holdId: hold.id,
    dice: [{ sides: 20, value: check.actorRoll }],
    bonus: check.actorBonus,
    total: check.actorTotal,
    opposed: check,
    message: `${actor.name} vence o teste de agarrar contra ${opponent.name} (${check.actorTotal} × ${check.targetTotal}). ${summary}.`,
  });

  const constrict = findConstrictAbility(actor);
  if (constrict) {
    applyConstrictDamage(state, actor, opponent, constrict, rng);
    checkEnd(state);
    return;
  }

  // Sem Constrict: dano da arma natural que iniciou o vínculo ou dano desarmado por tamanho.
  const strMod = abilityModifier(abilityScore(actor, "str"));
  const initAttack =
    hold.grapplerId === actor.id
      ? actor.attacks.find((a) => a.id === hold.initiatingAttackId && a.kind === "natural")
      : undefined;
  const expr = initAttack?.damage ?? unarmedGrappleDamageDice(actor.size);
  const rolled = rollDice(rng, expr);
  const sides = parseDice(expr).sides;
  const dice = diceFromRolls(sides, rolled.rolls);
  const effectiveStr =
    initAttack?.strMultiplier !== undefined && strMod >= 0
      ? Math.floor(strMod * initAttack.strMultiplier)
      : strMod;
  const dmg = Math.max(1, rolled.total + (initAttack?.damageBonus ?? 0) + effectiveStr);
  const grappleOpts: DamageOptions = {
    damageType: initAttack?.damageType ?? "bludgeoning",
    magical: Boolean(initAttack?.magical) || hasMagicNaturalAttacks(actor),
  };
  const dealt = hurt(state, opponent, dmg, grappleOpts);
  const drLabel = appliedDrLabel(opponent, dmg, dealt, grappleOpts);
  log(state, {
    type: "damage",
    actorId: actor.id,
    targetId: opponent.id,
    holdId: hold.id,
    dice,
    bonus: dmg - sumDice(dice),
    total: dmg,
    dealt,
    ...(drLabel ? { drLabel } : {}),
    message: damageText({ name: opponent.name, amount: dmg, dealt, drLabel, source: "agarrar", hp: listedHp(opponent) }),
  });
  checkEnd(state);
}

function resolveGrappleRelease(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
): void {
  const hold = (state.holds ?? []).find(
    (h) => h.id === action.holdId && h.grapplerId === actor.id,
  );
  if (!hold) throw new Error("Vínculo de agarrar inválido");
  const target = state.combatants.find((c) => c.id === hold.targetId);
  releaseHold(state, hold.id);
  log(state, {
    type: "grapple-release",
    actorId: actor.id,
    targetId: hold.targetId,
    holdId: hold.id,
    message: `${actor.name} larga ${target?.name ?? hold.targetId}.`,
  });
}

function resolveManyshot(
  state: CombatState,
  actor: Combatant,
  target: Combatant,
  attack: AttackProfile,
  rng: Rng,
): void {
  const arrows = manyshotCount(actor.bab);
  const penalty = manyshotPenalty(arrows);
  const before = state.log.length;
  resolveAttack(state, actor, target, attack, rng, { skipProvoke: true, attackPenalty: penalty });
  const hit = state.log.slice(before).some((entry) => entry.type === "hit" && entry.targetId === target.id);
  if (!hit) return;
  for (let i = 1; i < arrows; i++) {
    if (foeDown(target)) break;
    const rolled = rollDice(rng, attack.damage);
    const pointBlank =
      combatDistanceFeet(state, actor, target) <= 30 && hasFeat(actor, "point-blank-shot") ? 1 : 0;
    const damage = Math.max(1, rolled.total + attack.damageBonus + pointBlank);
    const manyshotOpts: DamageOptions = {
      damageType: attack.damageType,
      magical: Boolean(attack.magical),
    };
    const dealt = hurt(state, target, damage, manyshotOpts);
    const drLabel = appliedDrLabel(target, damage, dealt, manyshotOpts);
    log(state, {
      type: "damage",
      actorId: actor.id,
      targetId: target.id,
      dice: diceFromRolls(parseDice(attack.damage).sides, rolled.rolls),
      bonus: damage - rolled.total,
      total: damage,
      dealt,
      ...(drLabel ? { drLabel } : {}),
      message: damageText({ name: target.name, amount: damage, dealt, drLabel, hp: listedHp(target) }),
    });
  }
}

function spellAvailable(actor: Combatant, spellId: string): boolean {
  let spell;
  try {
    spell = getSpell(spellId);
  } catch {
    return false;
  }
  if (actor.spellcasting === "spontaneous") {
    return (
      actor.spells.some((entry) => entry.id === spellId) &&
      actor.spellSlots.some((slot) => slot.level >= spell.level && slot.remaining > 0)
    );
  }
  return actor.spells.some((entry) => entry.id === spellId && entry.remaining > 0);
}

function spendSpell(actor: Combatant, spellId: string): boolean {
  const spell = getSpell(spellId);
  if (actor.spellcasting === "spontaneous") {
    if (!actor.spells.some((entry) => entry.id === spellId)) return false;
    const slot = actor.spellSlots
      .filter((entry) => entry.level >= spell.level && entry.remaining > 0)
      .sort((a, b) => a.level - b.level)[0];
    if (!slot) return false;
    slot.remaining -= 1;
    return true;
  }
  const prepared = actor.spells.find((entry) => entry.id === spellId && entry.remaining > 0);
  if (!prepared) return false;
  prepared.remaining -= 1;
  return true;
}

function spellDc(actor: Combatant, level: number, school?: string): number {
  const ability = actor.spellAbility ?? "int";
  return 10 + level + abilityModifier(actor.abilities[ability]) + (school ? spellFocusBonus(actor, school) : 0);
}

function spellResisted(state: CombatState, actor: Combatant, target: Combatant, rng: Rng): boolean {
  const sr = target.spellResistance ?? 0;
  if (sr <= 0 || target.team === actor.team) return false;
  const roll = rollD20(rng);
  const bonus = Math.max(1, actor.casterLevel) + penetrationBonus(actor);
  const total = roll + bonus;
  const ok = total >= sr;
  const modifiers: RollModifier[] = [
    { label: "nível de conjurador", value: Math.max(1, actor.casterLevel) },
  ];
  const pen = penetrationBonus(actor);
  if (pen) modifiers.push({ label: "penetração", value: pen });
  log(state, {
    type: "spell-resistance",
    actorId: actor.id,
    targetId: target.id,
    dice: [{ sides: 20, value: roll }],
    bonus,
    dc: sr,
    total,
    modifiers,
    check: {
      kind: "special",
      subkind: "spell-resistance",
      actorId: actor.id,
      targetId: target.id,
      sourceLabel: "Resistência à Magia",
      dice: [{ sides: 20, value: roll }],
      bonus,
      modifiers,
      total,
      dc: sr,
      status: ok ? "success" : "fail",
      appliedSummary: ok ? "Venceu RM" : "Magia resistida",
      rulesVersion: effectiveRulesVersion(state),
    },
    message: ok
      ? `${actor.name} vence a Resistência à Magia de ${target.name} (${total} contra ${sr}).`
      : `${target.name} resiste à magia (${total} contra Resistência ${sr}).`,
  });
  return !ok;
}

function spellSave(
  state: CombatState,
  actor: Combatant,
  target: Combatant,
  level: number,
  save: "will" | "ref" | "fort",
  rng: Rng,
  school?: string,
  ctx?: Partial<SaveContext>,
): boolean {
  const dc = spellDc(actor, level, school);
  const label = SAVE_LABEL[save];
  const v3 = isChecksV3(state);
  const res = resolveSavingThrow(
    rng,
    target,
    save,
    dc,
    {
      source: "spell",
      school,
      sourceLabel: ctx?.sourceLabel ?? label,
      ...ctx,
    },
    {
      actorId: actor.id,
      naturalAuto: v3,
      dynamic: v3,
      rulesVersion: effectiveRulesVersion(state),
    },
  );
  if (res.immune) {
    log(state, {
      type: "save",
      actorId: actor.id,
      targetId: target.id,
      saveType: save,
      dc,
      check: res.outcome,
      message: `${target.name} é imune (${res.immuneReason}).`,
    });
    return true;
  }
  const natNote =
    res.natural === 20
      ? " (20 natural)"
      : res.natural === 1
        ? " (1 natural)"
        : "";
  log(state, {
    type: "save",
    actorId: actor.id,
    targetId: target.id,
    saveType: save,
    dice: res.outcome.dice,
    bonus: res.bonus,
    dc,
    total: res.total,
    modifiers: res.modifiers,
    natural: res.natural,
    check: res.outcome,
    message: res.passed
      ? `${target.name} resiste (${label} ${res.total} contra CD ${dc})${natNote}.`
      : `${target.name} falha em ${label} (${res.total} contra CD ${dc})${natNote}.`,
  });
  return res.passed;
}

function inCone(origin: Position, toward: Position, point: Position, feet: number): boolean {
  if (distanceFeet(origin, point) > feet) return false;
  if (point.x === toward.x && point.y === toward.y) return true;
  const dx1 = toward.x - origin.x;
  const dy1 = toward.y - origin.y;
  const dx2 = point.x - origin.x;
  const dy2 = point.y - origin.y;
  const mag1 = Math.hypot(dx1, dy1);
  const mag2 = Math.hypot(dx2, dy2);
  if (mag1 === 0 || mag2 === 0) return false;
  return (dx1 * dx2 + dy1 * dy2) / (mag1 * mag2) >= Math.cos(Math.PI / 4);
}

function areaVictims(state: CombatState, actor: Combatant, focus: Combatant, spell: ReturnType<typeof getSpell>): Combatant[] {
  return state.combatants.filter((enemy) => {
    if (enemy.team === actor.team || enemy.hp <= 0 || hasCondition(enemy, "dead")) return false;
    if (spell.shape === "burst") {
      if (combatDistanceFeet(state, focus, enemy) > (spell.radiusFeet ?? 10)) return false;
      if (
        hasTerrain(state.map) &&
        !hasCombatLineOfSight(state, focus.position, enemy.position, focus.size, enemy.size)
      ) {
        return false;
      }
      return true;
    }
    if (hasTerrain(state.map)) {
      if (combatDistanceFeet(state, actor, enemy) > spell.rangeFeet) return false;
      if (!hasCombatLineOfSight(state, actor.position, enemy.position, actor.size, enemy.size)) return false;
      return inCone(actor.position, focus.position, enemy.position, spell.rangeFeet);
    }
    return inCone(actor.position, focus.position, enemy.position, spell.rangeFeet);
  });
}

function resolveSpell(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  rng: Rng,
  opts: { skipProvoke?: boolean; skipGrappleCheck?: boolean } = {},
): void {
  if (!action.spellId) throw new Error("Magia não informada");
  const spell = getSpell(action.spellId);
  if (isTacticsV2(state) && isGloballyGrappled(state, actor.id)) {
    const check = canCastInGrappleState(state, actor, spell);
    if (!check.allowed) {
      throw new Error(check.reason ?? "Conjuração bloqueada enquanto agarrado");
    }
    if (!opts.skipGrappleCheck && check.concentrationDc !== null) {
      const dc = check.concentrationDc;
      const roll = rollD20(rng);
      const bonus = concentrationBonus(actor);
      const total = roll + bonus;
      log(state, {
        type: "concentration",
        actorId: actor.id,
        dice: [{ sides: 20, value: roll }],
        bonus,
        dc,
        total,
        message:
          total >= dc
            ? `${actor.name} mantém Concentração agarrado (${total} contra CD ${dc}).`
            : `${actor.name} perde a magia agarrado (Concentração ${total} contra CD ${dc}).`,
      });
      if (total < dc) {
        spendSpell(actor, spell.id);
        return;
      }
    }
  }
  const spellTarget = state.combatants.find((c) => c.id === action.targetId);
  if (spellTarget) faceToward(actor, spellTarget.position);
  const threatened = state.combatants.some(
    (e) =>
      e.team !== actor.team &&
      canThreaten(e, state) &&
      isCombatThreatenedBy(state, actor.position, actor.size, e.position, e.size, e.reachFeet),
  );
  if (threatened && action.defensive && !opts.skipProvoke) {
    const dc = 15 + spell.level;
    const roll = rollD20(rng);
    const bonus = concentrationBonus(actor);
    const total = roll + bonus;
    log(state, {
      type: "concentration",
      actorId: actor.id,
      dice: [{ sides: 20, value: roll }],
      bonus,
      dc,
      total,
      message:
        total >= dc
          ? `${actor.name} conjura na defensiva (${total} contra CD ${dc}).`
          : `${actor.name} falha na Concentração (${total} contra CD ${dc}) e perde a magia.`,
    });
    if (total < dc) {
      spendSpell(actor, spell.id);
      return;
    }
  } else if (threatened && !opts.skipProvoke) {
    provokeAoo(state, actor, actor.position, rng, "conjuração", {
      aooMode: "auto",
      interrupted: action,
      remainingPath: [],
      moveOpts: {},
    });
    if (!canAct(actor)) return;
  }
  if (!spendSpell(actor, spell.id)) {
    throw new Error("Sem espaços ou magias preparadas");
  }

  log(state, {
    type: "cast",
    actorId: actor.id,
    message: `${actor.name} conjura ${spell.name}.`,
  });

  if (spell.id === "magic-missile") {
    const target = state.combatants.find((c) => c.id === action.targetId);
    if (!target) throw new Error("Alvo inválido");
    if (spellResisted(state, actor, target, rng)) {
      checkEnd(state);
      return;
    }
    const missiles = 1 + Math.floor((Math.max(actor.casterLevel, 1) - 1) / 2);
    const missileDice: DieRoll[] = [];
    let damage = 0;
    for (let i = 0; i < missiles; i++) {
      const rolled = rollDice(rng, "1d4+1");
      missileDice.push(...diceFromRolls(4, rolled.rolls));
      damage += rolled.total;
    }
    const dealt = hurt(state, target, damage, { ignoreDr: true });
    log(state, {
      type: "damage",
      actorId: actor.id,
      targetId: target.id,
      attackKind: "ranged-touch",
      dice: missileDice,
      bonus: damage - sumDice(missileDice),
      total: damage,
      dealt,
      message: damageText({
        name: target.name,
        amount: damage,
        source: "mísseis mágicos",
        hp: listedHp(target),
      }),
    });
  } else if (
    spell.id === "cure-light-wounds" ||
    spell.id === "cure-minor-wounds" ||
    spell.id === "cure-moderate-wounds" ||
    spell.id === "cure-serious-wounds" ||
    spell.id === "cure-critical-wounds"
  ) {
    const target = state.combatants.find((c) => c.id === action.targetId) ?? actor;
    const cl = Math.max(1, actor.casterLevel);
    let amount = 1;
    let healDice: DieRoll[] = [{ sides: 1, value: 1 }];
    if (spell.id === "cure-light-wounds") {
      const rolled = rollDice(rng, "1d8");
      healDice = diceFromRolls(8, rolled.rolls);
      amount = rolled.total + Math.min(5, cl);
    } else if (spell.id === "cure-moderate-wounds") {
      const rolled = rollDice(rng, "2d8");
      healDice = diceFromRolls(8, rolled.rolls);
      amount = rolled.total + Math.min(10, cl);
    } else if (spell.id === "cure-serious-wounds") {
      const rolled = rollDice(rng, "3d8");
      healDice = diceFromRolls(8, rolled.rolls);
      amount = rolled.total + Math.min(15, cl);
    } else if (spell.id === "cure-critical-wounds") {
      const rolled = rollDice(rng, "4d8");
      healDice = diceFromRolls(8, rolled.rolls);
      amount = rolled.total + Math.min(20, cl);
    }
    heal(target, amount);
    log(state, {
      type: "heal",
      actorId: actor.id,
      targetId: target.id,
      dice: healDice,
      bonus: amount - sumDice(healDice),
      total: amount,
      message: healText({ name: target.name, amount, hp: listedHp(target) }),
    });
  } else if (spell.id === "mage-armor") {
    const target = state.combatants.find((c) => c.id === action.targetId) ?? actor;
    target.armorBonus = Math.max(target.armorBonus, 4);
    log(state, { type: "buff", actorId: actor.id, targetId: target.id, message: `${target.name} recebe Armadura Arcana.` });
  } else if (spell.id === "shield") {
    actor.spellShieldBonus = Math.max(actor.spellShieldBonus ?? 0, 4);
    refreshShield(actor);
    log(state, { type: "buff", actorId: actor.id, targetId: actor.id, message: `${actor.name} ergue Escudo Arcano.` });
  } else if (spell.id === "bless") {
    for (const ally of state.combatants.filter((c) => c.team === actor.team)) {
      if (!ally.feats.includes("blessed")) ally.feats.push("blessed");
    }
    log(state, { type: "buff", actorId: actor.id, message: "O grupo recebe Bênção (+1 ataque)." });
  } else if (spell.id === "resistance") {
    const target = state.combatants.find((c) => c.id === action.targetId) ?? actor;
    if (!target.feats.includes("resistance")) {
      target.feats.push("resistance");
      target.saves.fort += 1;
      target.saves.ref += 1;
      target.saves.will += 1;
    }
    log(state, { type: "buff", actorId: actor.id, targetId: target.id, message: `${target.name} recebe Resistência (+1).` });
  } else if (spell.id === "shield-of-faith") {
    const target = state.combatants.find((c) => c.id === action.targetId) ?? actor;
    target.deflection = Math.max(target.deflection, 2);
    log(state, { type: "buff", actorId: actor.id, targetId: target.id, message: `${target.name} recebe Escudo da Fé (+2).` });
  } else if (spell.id === "bulls-strength") {
    const target = state.combatants.find((c) => c.id === action.targetId) ?? actor;
    target.abilityBonus = { ...target.abilityBonus, str: Math.max(target.abilityBonus?.str ?? 0, 4) };
    log(state, { type: "buff", actorId: actor.id, targetId: target.id, message: `${target.name} recebe Força do Touro (+4).` });
  } else if (
    spell.id === "light" ||
    spell.id === "daylight" ||
    spell.id === "darkness" ||
    spell.id === "darkvision" ||
    spell.id === "see-invisibility"
  ) {
    const target =
      spell.id === "see-invisibility"
        ? actor
        : (state.combatants.find((c) => c.id === action.targetId) ?? actor);
    const cl = Math.max(1, actor.casterLevel);
    const durationRounds = spell.id === "darkvision" ? cl * 600 : cl * 100;
    const labels: Record<string, string> = {
      light: "Luz (6 m / 12 m)",
      daylight: "Luz do Dia (18 m / 36 m)",
      darkness: "Escuridão (6 m)",
      darkvision: "Visão no Escuro (18 m)",
      "see-invisibility": "Ver o Invisível",
    };
    applyActiveEffect(target, {
      id: `spell-${spell.id}-${actor.id}-${state.round}`,
      effectSpecId: `spell:${spell.id}`,
      rulesVersion: state.rulesVersion,
      sourceActorId: actor.id,
      appliedRound: state.round,
      durationRounds,
      remainingRounds: durationRounds,
      conditions: [],
      label: labels[spell.id],
    });
    log(state, {
      type: "buff",
      actorId: actor.id,
      targetId: target.id,
      message: `${target.name} recebe ${labels[spell.id]}.`,
    });
  } else if (spell.id === "daze") {
    const target = state.combatants.find((c) => c.id === action.targetId);
    if (!target) throw new Error("Alvo inválido");
    if (spellResisted(state, actor, target, rng)) {
      checkEnd(state);
      return;
    }
    const type = (target.creatureType ?? "humanoid").toLowerCase();
    const hd = Math.max(1, Math.round(target.maxHp / 4));
    if (!type.includes("humanoid") || hd > 4) {
      log(state, { type: "miss", actorId: actor.id, targetId: target.id, message: "Pasmar não afeta esse alvo." });
    } else if (!spellSave(state, actor, target, spell.level, "will", rng, spell.school)) {
      addCondition(target, "dazed");
      log(state, { type: "daze", actorId: actor.id, targetId: target.id, message: `${target.name} fica pasmo.` });
    }
  } else if (
    spell.id === "ray-of-frost" ||
    spell.id === "disrupt-undead" ||
    spell.id === "acid-splash" ||
    spell.id === "shocking-grasp" ||
    spell.id === "scorching-ray" ||
    spell.id === "touch-of-fatigue" ||
    spell.id === "inflict-light-wounds"
  ) {
    const target = state.combatants.find((c) => c.id === action.targetId);
    if (!target) throw new Error("Alvo inválido");
    if (spellResisted(state, actor, target, rng)) {
      checkEnd(state);
      return;
    }
    const touch = spell.rangeFeet <= 5;
    const cl = Math.max(1, actor.casterLevel);
    const rayDamage =
      spell.id === "ray-of-frost" || spell.id === "acid-splash"
        ? "1d3"
        : spell.id === "disrupt-undead"
          ? "1d6"
          : spell.id === "shocking-grasp"
            ? `${Math.min(5, cl)}d6`
            : spell.id === "scorching-ray"
              ? "4d6"
              : spell.id === "inflict-light-wounds"
                ? "1d8"
                : "1d1-1";
    const damageType =
      spell.id === "ray-of-frost"
        ? ("cold" as const)
        : spell.id === "acid-splash"
          ? ("acid" as const)
          : spell.id === "shocking-grasp"
            ? ("electricity" as const)
            : spell.id === "scorching-ray"
              ? ("fire" as const)
              : ("force" as const);
    const fake = {
      id: spell.id,
      name: spell.name,
      kind: touch ? ("touch" as const) : ("ranged-touch" as const),
      damage: rayDamage,
      damageType,
      critRange: 20,
      critMultiplier: 2,
      rangeIncrement: spell.rangeFeet,
      reachFeet: touch ? 5 : spell.rangeFeet,
      attackBonus: 0,
      damageBonus: spell.id === "inflict-light-wounds" ? Math.min(5, cl) : 0,
    };
    if (spell.id === "disrupt-undead" && !target.undead) {
      log(state, { type: "miss", actorId: actor.id, targetId: target.id, message: "Romper Mortos-Vivos só afeta mortos-vivos." });
    } else if (spell.id === "inflict-light-wounds" && isChecksV3(state)) {
      // checks-v3: resolve ataque de toque e teste de Vontade ANTES de aplicar dano,
      // evitando matar o alvo antes da redução à metade.
      const strMod = abilityModifier(abilityScore(actor, "str"));
      const sizeMod = SIZE_ATTACK_MOD[actor.size];
      const touchBonus = actor.bab + strMod + sizeMod;
      const touchD20 = rollD20(rng);
      const touchTotal = touchD20 + touchBonus;
      const touchAc = combatantAc(target, actor, "touch", 0, { state, attackRange: "melee" });
      const touchHits = touchD20 !== 1 && (touchD20 === 20 || touchTotal >= touchAc);
      const touchMods: RollModifier[] = [
        { label: "BBA", value: actor.bab },
        { label: "Força", value: strMod },
        ...(sizeMod ? [{ label: "tamanho", value: sizeMod }] : []),
      ];
      log(state, {
        type: touchHits ? "hit" : "miss",
        actorId: actor.id,
        targetId: target.id,
        attackKind: "touch",
        dice: [{ sides: 20, value: touchD20 }],
        bonus: touchBonus,
        dc: touchAc,
        total: touchTotal,
        modifiers: touchMods,
        message: `${actor.name} tenta tocar ${target.name} com ${spell.name}: d20 ${touchD20} ${touchBonus >= 0 ? `+ ${touchBonus}` : `− ${Math.abs(touchBonus)}`} = ${touchTotal} vs CA toque ${touchAc} → ${touchHits ? "acerto" : "erro"}.`,
      });
      if (touchHits) {
        const rolled = rollDice(rng, "1d8");
        const dice = diceFromRolls(8, rolled.rolls);
        const fullDamage = rolled.total + Math.min(5, cl);
        const saved = spellSave(state, actor, target, spell.level, "will", rng, spell.school, {
          sourceLabel: spell.name,
          halfOnSave: true,
        });
        const applied = saved ? Math.floor(fullDamage / 2) : fullDamage;
        const dealt = hurt(state, target, applied, { ignoreDr: true });
        log(state, {
          type: "damage",
          actorId: actor.id,
          targetId: target.id,
          attackKind: "touch",
          dice,
          bonus: fullDamage - sumDice(dice),
          total: fullDamage,
          dealt,
          message: damageText({
            name: target.name,
            amount: applied,
            source: spell.name.toLowerCase(),
            hp: listedHp(target),
          }),
        });
      }
    } else {
      const before = target.hp;
      const mark = state.log.length;
      resolveAttack(state, actor, target, fake, rng, { skipProvoke: true });
      const struck = state.log.slice(mark).some((entry) => entry.type === "hit" && entry.targetId === target.id);
      if (struck && spell.id === "touch-of-fatigue") addCondition(target, "fatigued");
      if (struck && spell.id === "inflict-light-wounds" && spellSave(state, actor, target, spell.level, "will", rng, spell.school)) {
        const dealt = before - target.hp;
        const giveBack = Math.ceil(dealt / 2);
        if (giveBack > 0) heal(target, giveBack);
        const event = [...state.log]
          .reverse()
          .find((entry) => entry.type === "damage" && entry.actorId === actor.id && entry.targetId === target.id);
        if (event) event.dealt = Math.max(0, before - target.hp);
      }
    }
  } else if (spell.id === "sleep") {
    const focus = state.combatants.find((c) => c.id === action.targetId);
    if (!focus) throw new Error("Alvo inválido");
    let hd = 4;
    const victims = areaVictims(state, actor, focus, spell)
      .filter((victim) => !victim.undead && !victim.construct)
      .sort((a, b) => a.maxHp - b.maxHp);
    for (const victim of victims) {
      const victimHd = Math.max(1, Math.round(victim.maxHp / 4));
      if (victimHd > 4 || victimHd > hd) continue;
      if (isChecksV3(state)) {
        const sleepImmune = immunityReasonForSave(victim, {
          source: "spell",
          school: spell.school,
          descriptor: "sleep",
        });
        if (sleepImmune) {
          log(state, {
            type: "save",
            actorId: actor.id,
            targetId: victim.id,
            saveType: "will",
            dc: spellDc(actor, spell.level, spell.school),
            check: {
              kind: "save",
              saveType: "will",
              actorId: actor.id,
              targetId: victim.id,
              sourceLabel: spell.name,
              dice: [],
              bonus: 0,
              modifiers: [],
              total: 0,
              dc: spellDc(actor, spell.level, spell.school),
              status: "immune",
              appliedSummary: sleepImmune,
              rulesVersion: effectiveRulesVersion(state),
            },
            message: `${victim.name} é imune a ${spell.name} (${sleepImmune}).`,
          });
          continue;
        }
      }
      if (spellResisted(state, actor, victim, rng)) continue;
      if (
        spellSave(state, actor, victim, spell.level, "will", rng, spell.school, {
          sourceLabel: spell.name,
          descriptor: "sleep",
        })
      ) {
        continue;
      }
      hd -= victimHd;
      addCondition(victim, "sleeping");
      addCondition(victim, "unconscious");
      log(state, {
        type: "sleep",
        actorId: actor.id,
        targetId: victim.id,
        message: `${victim.name} adormece.`,
      });
      log(state, {
        type: "down",
        targetId: victim.id,
        message: `${victim.name} caiu, dormindo.`,
      });
      if (hd <= 0) break;
    }
  } else if (
    spell.id === "fireball" ||
    spell.id === "ice-storm" ||
    spell.id === "cone-of-cold" ||
    spell.id === "flame-strike"
  ) {
    const focus = state.combatants.find((c) => c.id === action.targetId);
    if (!focus) throw new Error("Alvo inválido");
    const cl = Math.max(1, actor.casterLevel);
    const victims = areaVictims(state, actor, focus, spell);
    if (isChecksV3(state)) {
      // SRD 3.5: magia de área rola o dano base UMA única vez para todos os alvos.
      const baseDice: DieRoll[] = [];
      let baseDmg = 0;
      let source = "fogo";
      if (spell.id === "ice-storm") {
        const blunt = rollDice(rng, "3d6");
        const cold = rollDice(rng, "2d6");
        baseDice.push(...diceFromRolls(6, blunt.rolls), ...diceFromRolls(6, cold.rolls));
        baseDmg = blunt.total + cold.total;
        source = "gelo";
      } else {
        const count =
          spell.id === "fireball" ? Math.min(10, cl) : Math.min(15, cl);
        for (let i = 0; i < count; i++) {
          const rolled = rollDice(rng, "1d6");
          baseDice.push(...diceFromRolls(6, rolled.rolls));
          baseDmg += rolled.total;
        }
        source = spell.id === "cone-of-cold" ? "frio" : "fogo";
      }
      for (const enemy of victims) {
        if (spellResisted(state, actor, enemy, rng)) continue;
        let dmg = baseDmg;
        let evasionNote = "";
        if (spell.save === "ref") {
          const saved = spellSave(state, actor, enemy, spell.level, "ref", rng, spell.school, {
            sourceLabel: spell.name,
            halfOnSave: true,
            evasionEligible: true,
          });
          const res = applyReflexDamageWithEvasion(baseDmg, saved, enemy, true);
          dmg = res.damage;
          if (res.evasionApplied === "evasion") evasionNote = " (Evasão)";
          else if (res.evasionApplied === "improved-evasion") evasionNote = " (Evasão Aprimorada)";
        }
        const dealt = dmg > 0 ? hurt(state, enemy, dmg, { ignoreDr: true }) : 0;
        log(state, {
          type: "damage",
          actorId: actor.id,
          targetId: enemy.id,
          attackKind: "ranged-touch",
          dice: baseDice.map((d) => ({ ...d })),
          bonus: dmg - sumDice(baseDice),
          total: dmg,
          dealt,
          message:
            dmg === 0 && evasionNote
              ? `${enemy.name} esquiva totalmente de ${spell.name}${evasionNote} (0 de dano).`
              : `${damageText({ name: enemy.name, amount: dmg, source, hp: listedHp(enemy) })}${evasionNote}`,
        });
      }
    } else {
      for (const enemy of victims) {
        if (spellResisted(state, actor, enemy, rng)) continue;
        const dice: DieRoll[] = [];
        let dmg = 0;
        let source = "fogo";
        if (spell.id === "ice-storm") {
          const blunt = rollDice(rng, "3d6");
          const cold = rollDice(rng, "2d6");
          dice.push(...diceFromRolls(6, blunt.rolls), ...diceFromRolls(6, cold.rolls));
          dmg = blunt.total + cold.total;
          source = "gelo";
        } else {
          const count =
            spell.id === "fireball" ? Math.min(10, cl) : Math.min(15, cl);
          for (let i = 0; i < count; i++) {
            const rolled = rollDice(rng, "1d6");
            dice.push(...diceFromRolls(6, rolled.rolls));
            dmg += rolled.total;
          }
          source = spell.id === "cone-of-cold" ? "frio" : "fogo";
          if (spell.save === "ref" && spellSave(state, actor, enemy, spell.level, "ref", rng, spell.school)) {
            dmg = Math.floor(dmg / 2);
          }
        }
        const dealt = hurt(state, enemy, dmg, { ignoreDr: true });
        log(state, {
          type: "damage",
          actorId: actor.id,
          targetId: enemy.id,
          attackKind: "ranged-touch",
          dice,
          bonus: dmg - sumDice(dice),
          total: dmg,
          dealt,
          message: damageText({ name: enemy.name, amount: dmg, source, hp: listedHp(enemy) }),
        });
      }
    }
  } else if (spell.id === "burning-hands" || spell.id === "color-spray") {
    const focus = state.combatants.find((c) => c.id === action.targetId);
    if (!focus) throw new Error("Alvo inválido");
    const cl = Math.max(1, actor.casterLevel);
    const victims = areaVictims(state, actor, focus, spell);
    if (spell.id === "burning-hands" && isChecksV3(state)) {
      const fireDice: DieRoll[] = [];
      let baseDmg = 0;
      for (let i = 0; i < cl; i++) {
        const rolled = rollDice(rng, "1d4");
        fireDice.push(...diceFromRolls(4, rolled.rolls));
        baseDmg += rolled.total;
      }
      for (const enemy of victims) {
        if (spellResisted(state, actor, enemy, rng)) continue;
        const saved = spellSave(state, actor, enemy, spell.level, "ref", rng, spell.school, {
          sourceLabel: spell.name,
          halfOnSave: true,
          evasionEligible: true,
        });
        const res = applyReflexDamageWithEvasion(baseDmg, saved, enemy, true);
        const dmg = res.damage;
        const evasionNote =
          res.evasionApplied === "evasion"
            ? " (Evasão)"
            : res.evasionApplied === "improved-evasion"
              ? " (Evasão Aprimorada)"
              : "";
        const dealt = dmg > 0 ? hurt(state, enemy, dmg, { ignoreDr: true }) : 0;
        log(state, {
          type: "damage",
          actorId: actor.id,
          targetId: enemy.id,
          attackKind: "ranged-touch",
          dice: fireDice.map((d) => ({ ...d })),
          bonus: dmg - sumDice(fireDice),
          total: dmg,
          dealt,
          message:
            dmg === 0 && evasionNote
              ? `${enemy.name} esquiva totalmente de ${spell.name}${evasionNote} (0 de dano).`
              : `${damageText({ name: enemy.name, amount: dmg, source: "fogo", hp: listedHp(enemy) })}${evasionNote}`,
        });
      }
    } else {
      for (const enemy of victims) {
        if (spellResisted(state, actor, enemy, rng)) continue;
        if (spell.id === "burning-hands") {
          const fireDice: DieRoll[] = [];
          let dmg = 0;
          for (let i = 0; i < cl; i++) {
            const rolled = rollDice(rng, "1d4");
            fireDice.push(...diceFromRolls(4, rolled.rolls));
            dmg += rolled.total;
          }
          if (spellSave(state, actor, enemy, spell.level, "ref", rng, spell.school)) dmg = Math.floor(dmg / 2);
          const dealt = hurt(state, enemy, dmg, { ignoreDr: true });
          log(state, {
            type: "damage",
            actorId: actor.id,
            targetId: enemy.id,
            attackKind: "ranged-touch",
            dice: fireDice,
            bonus: dmg - sumDice(fireDice),
            total: dmg,
            dealt,
            message: damageText({ name: enemy.name, amount: dmg, source: "fogo", hp: listedHp(enemy) }),
          });
        } else {
          if (
            spellSave(state, actor, enemy, spell.level, "will", rng, spell.school, {
              sourceLabel: spell.name,
              descriptor: "mind-affecting",
            })
          ) {
            continue;
          }
          const hd = Math.max(1, Math.round(enemy.maxHp / 5));
          if (hd <= 2) {
            addCondition(enemy, "unconscious");
            log(state, { type: "daze", actorId: actor.id, targetId: enemy.id, message: `${enemy.name} cai inconsciente.` });
            log(state, {
              type: "down",
              targetId: enemy.id,
              message: `${enemy.name} caiu, inconsciente.`,
            });
          } else if (hd <= 4) {
            addCondition(enemy, "dazed");
            log(state, { type: "daze", actorId: actor.id, targetId: enemy.id, message: `${enemy.name} fica atordoado.` });
          }
        }
      }
    }
  }
  checkEnd(state);
}

function isRangedAttack(attack: AttackProfile): boolean {
  return attack.kind === "ranged" || attack.kind === "ranged-touch";
}

export function isCrossbowAttack(attack: AttackProfile): boolean {
  return (
    Boolean(attack.crossbow) ||
    /crossbow|besta/i.test(attack.id) ||
    /\bcrossbow\b|\bbesta\b/i.test(attack.name)
  );
}

/** SRD 3.5: caído pode atacar corpo a corpo (−4) e usar bestas, mas não outras armas à distância. */
export function canUseAttackWhileProne(actor: Combatant, attack: AttackProfile): boolean {
  if (!hasCondition(actor, "prone")) return true;
  if (attack.kind !== "ranged") return true;
  return isCrossbowAttack(attack);
}

function rangedReachFeet(attack: AttackProfile): number {
  const maxRange = attack.rangeIncrement * 5 || 50;
  return Math.max(maxRange, attack.rangeIncrement * 10);
}

function sees(
  state: CombatState,
  from: Position,
  to: Position,
  fromSize: Combatant["size"] = "medium",
  toSize: Combatant["size"] = "medium",
): boolean {
  return hasCombatLineOfSight(state, from, to, fromSize, toSize);
}

function squaresWithin(
  state: CombatState,
  origin: Position,
  feet: number,
  needSight: boolean,
  originSize: Combatant["size"] = "medium",
  melee = false,
): Position[] {
  const squares: Position[] = [];
  const walls = wallsOf(state.map);
  const terrain = hasTerrain(state.map);
  for (let y = 0; y < state.map.height; y++) {
    for (let x = 0; x < state.map.width; x++) {
      const pos = { x, y };
      if (pos.x === origin.x && pos.y === origin.y) continue;
      if (walls.has(keyOf(pos))) continue;
      if (terrain && surfaceAt(state.map, pos).support !== "walkable") continue;
      if (melee) {
        if (!canMeleeReach(state, origin, originSize, feet, pos, "medium")) continue;
      } else {
        if (terrainDistanceFeet(state.map, origin, originSize, pos, "medium") > feet) continue;
        if (needSight && !sees(state, origin, pos, originSize, "medium")) continue;
      }
      squares.push(pos);
    }
  }
  return squares;
}

function overlayActor(state: CombatState, actorId: string): Combatant | null {
  if (state.status !== "active" || state.pendingAoo) return null;
  const actor = state.combatants.find((c) => c.id === actorId);
  if (!actor || actor.id !== currentActor(state).id) return null;
  if (!canAct(actor) && !hasCondition(actor, "disabled")) return null;
  return actor;
}

export function remainingMoveFeet(actor: Combatant): number {
  if (actor.usedFullRound || actor.fiveFootStepUsed || actor.swapSpentMove) return 0;
  const moved = actor.movedFeet ?? 0;
  if (actor.usedStandard) {
    if (actor.springTargetId) return springMoveLeft(actor);
    if (actor.moveLockedAfterStandard) return 0;
    if (actor.standardSpentByMove) return Math.max(0, actor.speed * 2 - moved);
    return Math.max(0, actor.speed - moved);
  }
  return Math.max(0, actor.speed * 2 - moved);
}

/** Pés restantes na ação de movimento atual sem consumir a ação padrão. */
export function moveActionRemainingFeet(actor: Combatant): number {
  const total = remainingMoveFeet(actor);
  if (total <= 0) return 0;
  if (actor.usedStandard) return total;
  return Math.max(0, actor.speed - (actor.movedFeet ?? 0));
}

function syncMoveFlag(actor: Combatant): void {
  actor.usedMove = remainingMoveFeet(actor) < 5;
}

function walkPathCost(
  state: CombatState,
  actor: Combatant,
  path: Position[] | undefined,
  startingDiagonals = actor.diagonalsMoved ?? 0,
): number {
  if (!path || path.length < 2) return 0;
  return terrainPathCostFeet(state.map, path, actor.size, startingDiagonals);
}

function spendWalk(state: CombatState, actor: Combatant, path: Position[] | undefined): void {
  const cost = walkPathCost(state, actor, path);
  actor.movedFeet = (actor.movedFeet ?? 0) + cost;
  if (path && path.length >= 2) {
    actor.diagonalsMoved = (actor.diagonalsMoved ?? 0) + countPathDiagonals(path);
  }
  actor.movedThisTurn = true;
  if (!actor.usedStandard && actor.movedFeet > actor.speed) {
    actor.usedStandard = true;
    actor.standardSpentByMove = true;
  }
  syncMoveFlag(actor);
}

function canAffordClimbMove(actor: Combatant, costFeet: number): boolean {
  if (costFeet > actor.speed) return false;
  return remainingMoveFeet(actor) >= costFeet;
}

function spendClimbMoveAction(actor: Combatant, costFeet: number): void {
  const prevMoved = actor.movedFeet ?? 0;
  const nextMoved = prevMoved + costFeet;
  if (!actor.usedStandard && prevMoved < actor.speed && nextMoved <= actor.speed) {
    actor.movedFeet = actor.speed;
  } else if (!actor.usedStandard) {
    actor.usedStandard = true;
    actor.standardSpentByMove = true;
    actor.movedFeet = actor.speed * 2;
  } else {
    actor.movedFeet = Math.max(actor.standardSpentByMove ? actor.speed * 2 : actor.speed, nextMoved);
  }
  actor.movedThisTurn = true;
  syncMoveFlag(actor);
}

function resolveClimb(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  rng: Rng,
): void {
  if (!hasTerrain(state.map)) throw new Error("Escalar exige mapa com terrainLayout");
  const layout = state.map.terrainLayout;
  if (!action.edgeId) throw new Error("Aresta de escalada não informada");
  if (action.expectedRevision !== layout.revision) {
    throw new Error("Revisão de terreno divergente");
  }
  const edge = findEdge(state.map, action.edgeId);
  if (!edge || edge.mode !== "climb") throw new Error("Aresta de escalada inválida");
  if (edge.from !== keyOf(actor.position)) throw new Error("Ator não está na origem da aresta");
  if (!canUseClimbEdge(actor, edge)) throw new Error("Ator não pode escalar esta aresta");
  const to = parseCellKey(edge.to, state.map);
  if (!to || !canOccupyAnchor(state, actor, to)) {
    throw new Error("Destino de escalada ocupado ou sem suporte");
  }

  const accelerated = Boolean(action.accelerated);
  const costFeet = climbMovementCostFeet(edge, actor, accelerated);
  if (!canAffordClimbMove(actor, costFeet)) {
    throw new Error("Deslocamento insuficiente para escalar");
  }

  const from = { ...actor.position };
  const fromElev = elevationAt(state.map, from);
  const toElev = elevationAt(state.map, to);
  const baseMod = climbModifier(actor);
  const accelPenalty = accelerated ? -5 : 0;
  const bonus = baseMod + accelPenalty;
  const dc = edge.dc ?? 5;
  const roll = rollD20(rng);
  const total = roll + bonus;
  const modifiers: RollModifier[] = [{ label: "Escalar", value: baseMod }];
  if (accelPenalty) modifiers.push({ label: "acelerada", value: accelPenalty });

  spendClimbMoveAction(actor, costFeet);
  faceToward(actor, to);

  const verb = toElev > fromElev ? "sobe" : toElev < fromElev ? "desce" : "escala";
  const accelLabel = accelerated ? " (acelerada −5)" : "";

  if (total >= dc) {
    actor.position = { ...to };
    state.lastMove = { actorId: actor.id, path: [from, { ...to }], tag: "climb" };
    log(state, {
      type: "climb",
      actorId: actor.id,
      dice: [{ sides: 20, value: roll }],
      bonus,
      dc,
      total,
      path: [from, { ...to }],
      tag: "climb",
      modifiers,
      message: `${actor.name} ${verb} com sucesso${accelLabel} (Escalar ${total} vs CD ${dc}, nível ${formatMeters(toElev)}).`,
    });
    return;
  }

  const margin = dc - total;
  if (margin < 5) {
    log(state, {
      type: "climb-fail",
      actorId: actor.id,
      dice: [{ sides: 20, value: roll }],
      bonus,
      dc,
      total,
      modifiers,
      message: `${actor.name} falha ao escalar${accelLabel} (${total} vs CD ${dc}) e permanece em ${formatMeters(fromElev)}.`,
    });
    return;
  }

  const fall = resolveClimbFall(state.map, edge);
  const fellDown = fall.destination.x !== from.x || fall.destination.y !== from.y;
  if (fellDown) {
    actor.position = { ...fall.destination };
    state.lastMove = { actorId: actor.id, path: [from, { ...fall.destination }], tag: "fall" };
  }
  log(state, {
    type: "climb-fail",
    actorId: actor.id,
    dice: [{ sides: 20, value: roll }],
    bonus,
    dc,
    total,
    ...(fellDown ? { path: [from, { ...fall.destination }], tag: "fall" } : {}),
    modifiers,
    message: fellDown
      ? `${actor.name} falha por 5 ou mais ao escalar${accelLabel} (${total} vs CD ${dc}) e cai de ${formatMeters(fromElev)} para ${formatMeters(toElev)}.`
      : `${actor.name} falha por 5 ou mais ao escalar${accelLabel} (${total} vs CD ${dc}) e escorrega de volta à origem (${formatMeters(fromElev)}).`,
  });

  if (fall.diceCount > 0) {
    const rolled = rollDice(rng, `${fall.diceCount}d6`);
    const dice = diceFromRolls(6, rolled.rolls);
    const dealt = hurt(state, actor, rolled.total, { ignoreDr: true });
    addCondition(actor, "prone");
    log(state, {
      type: "fall",
      actorId: actor.id,
      dice,
      total: rolled.total,
      dealt,
      message: `${actor.name} sofre ${dealt} de dano de queda (${fall.diceCount}d6 de ${formatMeters(fall.fallHeightFeet)}) e cai no chão.`,
    });
  }
}

export type { MoveAooTrigger, MoveRouteOption, MoveSquarePreview };

function movementThreatsFor(state: CombatState, actor: Combatant): MovementThreatSpec[] {
  const specs: MovementThreatSpec[] = [];
  for (const enemy of state.combatants) {
    if (enemy.team === actor.team) continue;
    if (!canThreaten(enemy, state)) continue;
    specs.push({
      id: enemy.id,
      name: enemy.name,
      position: enemy.position,
      size: enemy.size,
      reachFeet: enemy.reachFeet,
      canReact: canMakeAoo(enemy, state) && !alreadyTookMovementAoo(enemy, actor.id),
      springExempt: enemy.id === actor.springTargetId,
    });
  }
  return specs;
}

function reachableMoves(
  state: CombatState,
  actor: Combatant,
  maxFeet: number,
  startingDiagonals = actor.diagonalsMoved ?? 0,
  opts: { avoidAoo?: boolean; firstStepSafe?: boolean } = {},
): CombatAction[] {
  const actions: CombatAction[] = [];
  const threats = opts.avoidAoo === false ? [] : movementThreatsFor(state, actor);
  const routes = computeReachableMoveRoutes(state, actor, maxFeet, threats, {
    startingDiagonals,
    avoidAoo: opts.avoidAoo !== false,
    firstStepSafe: opts.firstStepSafe,
  });
  for (let y = 0; y < state.map.height; y++) {
    for (let x = 0; x < state.map.width; x++) {
      if (x === actor.position.x && y === actor.position.y) continue;
      const dest = { x, y };
      const pair = routes.get(keyOf(dest));
      if (pair) {
        actions.push({ type: "move", actorId: actor.id, path: pair.safe, destination: dest });
      }
    }
  }
  return actions;
}

export interface MoveRouteIndex {
  actorId: string;
  routes: Map<string, CellRoutePair>;
  threats: MovementThreatSpec[];
}

export function getMoveRouteIndex(state: CombatState, actorId: string): MoveRouteIndex | null {
  const actor = overlayActor(state, actorId);
  if (!actor) return null;
  if (hasCondition(actor, "prone") || hasCondition(actor, "disabled") || actor.usedFullRound) {
    return null;
  }
  if (isTacticsV2(state) && holdsForCombatant(state, actor.id).length > 0) return null;
  const remaining = remainingMoveFeet(actor);
  if (remaining < 5) return null;
  const threats = movementThreatsFor(state, actor);
  const routes = computeReachableMoveRoutes(
    state,
    actor,
    Math.min(remaining, actor.speed),
    threats,
    { startingDiagonals: actor.diagonalsMoved ?? 0, avoidAoo: true },
  );
  return { actorId: actor.id, routes, threats };
}

export function previewMoveTo(
  state: CombatState,
  actorId: string,
  destination: Position,
  opts: {
    mode?: "move" | "step";
    preferDirect?: boolean;
    routeIndex?: MoveRouteIndex | null;
    legal?: CombatAction[];
  } = {},
): MoveSquarePreview | null {
  const actor = overlayActor(state, actorId);
  if (!actor) return null;
  const mode = opts.mode ?? "move";
  if (mode === "step") {
    const legal = opts.legal ?? getLegalActions(state, actor.id);
    const step = legal.find(
      (a) =>
        a.type === "five-foot-step" &&
        a.destination?.x === destination.x &&
        a.destination?.y === destination.y &&
        a.path &&
        a.path.length === 2,
    );
    if (!step?.path) return null;
    const option = buildMoveRouteOption(state, actor, step.path, [], "step");
    return {
      mode: "step",
      destination: { ...destination },
      active: option,
      safe: option,
      directAlternative: null,
      usingDirect: false,
    };
  }

  const index = opts.routeIndex !== undefined ? opts.routeIndex : getMoveRouteIndex(state, actor.id);
  if (!index || index.actorId !== actor.id) return null;
  const pair = index.routes.get(keyOf(destination));
  if (!pair) return null;

  const safe = buildMoveRouteOption(state, actor, pair.safe, index.threats, "move");
  const direct = buildMoveRouteOption(state, actor, pair.direct, index.threats, "move");
  const hasDirectShortcut =
    direct.distanceFeet < safe.distanceFeet && direct.aooCount > safe.aooCount;
  const directAlternative = hasDirectShortcut ? direct : null;
  const usingDirect = Boolean(opts.preferDirect && directAlternative);
  const active = usingDirect && directAlternative ? directAlternative : safe;

  return {
    mode: "move",
    destination: { ...destination },
    active,
    safe,
    directAlternative,
    usingDirect,
  };
}

function refreshShield(actor: Combatant): void {
  const worn = actor.weaponTwoHanded ? 0 : (actor.wornShieldBonus ?? 0);
  actor.shieldBonus = Math.max(worn, actor.spellShieldBonus ?? 0);
}

type SwapTarget = {
  source: "spare" | "ground";
  ready: boolean;
  index: number;
};

export type SwapCost = {
  allowed: boolean;
  moves: number;
  provokes: boolean;
  spendsTurn: boolean;
  stillAttacks: boolean;
};

function findSwapTarget(actor: Combatant, itemId: string | undefined, map?: ArenaMap): SwapTarget | null {
  if (!itemId) return null;
  const spare = actor.spareWeapons ?? [];
  const spareIndex = spare.findIndex((weapon) => weapon.itemId === itemId);
  if (spareIndex >= 0) {
    return { source: "spare", ready: spare[spareIndex]!.ready !== false, index: spareIndex };
  }
  const dropped = actor.droppedWeapons ?? [];
  const dropIndex = dropped.findIndex(
    (weapon) =>
      weapon.itemId === itemId &&
      (map
        ? terrainDistanceFeet(map, actor.position, actor.size, weapon.position, "medium") <= 5
        : distanceFeet(actor.position, weapon.position) <= 5),
  );
  if (dropIndex >= 0) return { source: "ground", ready: false, index: dropIndex };
  return null;
}

function swapMoveOpen(actor: Combatant): boolean {
  return (
    (!actor.usedMove || actor.fiveFootStepUsed) &&
    !actor.usedFullRound &&
    (actor.movedFeet ?? 0) === 0 &&
    !actor.movedThisTurn &&
    !actor.swapSpentMove
  );
}

function canPaySwapMoves(actor: Combatant, moves: number): boolean {
  if (actor.usedFullRound) return false;
  if (moves <= 0) return true;
  if (moves === 1) return swapMoveOpen(actor) || !actor.usedStandard;
  return swapMoveOpen(actor) && !actor.usedStandard;
}

export function swapCost(actor: Combatant, itemId: string | undefined, drop = false, map?: ArenaMap): SwapCost {
  const target = findSwapTarget(actor, itemId, map);
  const denied = { allowed: false, moves: 0, provokes: false, spendsTurn: false, stillAttacks: false };
  if (!target) return denied;

  let moves = 0;
  let provokes = false;
  if (!drop) {
    moves += 1;
    provokes = true;
  }

  const walked = (actor.movedFeet ?? 0) > 0 || Boolean(actor.movedThisTurn);
  const quick = hasFeat(actor, "quick-draw");
  if (target.source === "ground" || !target.ready) {
    moves += 1;
    provokes = true;
  } else if (!quick && !(actor.bab >= 1 && walked && !actor.drewWeapon)) {
    moves += 1;
  }

  const allowed = canPaySwapMoves(actor, moves);
  const stillAttacks =
    allowed &&
    !actor.usedStandard &&
    (moves === 0 || (moves === 1 && swapMoveOpen(actor)));
  return { allowed, moves, provokes, spendsTurn: allowed && !stillAttacks, stillAttacks };
}

function paySwapCost(actor: Combatant, cost: SwapCost, drewFreeAfterMove: boolean): void {
  if (drewFreeAfterMove) actor.drewWeapon = true;
  if (cost.moves <= 0) return;
  if (cost.moves === 1 && swapMoveOpen(actor)) {
    actor.swapSpentMove = true;
    actor.usedMove = true;
    return;
  }
  if (cost.moves === 1) {
    actor.usedStandard = true;
    return;
  }
  actor.swapSpentMove = true;
  actor.usedMove = true;
  actor.usedStandard = true;
}

function swapWeapon(state: CombatState, actor: Combatant, itemId: string | undefined, drop: boolean): void {
  const target = findSwapTarget(actor, itemId, state.map);
  if (!target || !itemId) throw new Error("Arma inválida");
  const current = {
    itemId: actor.weaponItemId ?? actor.attacks[0]?.id ?? "",
    attack: actor.attacks[0]!,
    twoHanded: actor.weaponTwoHanded ?? false,
  };
  let nextWeapon: { itemId: string; attack: AttackProfile; twoHanded: boolean };
  if (target.source === "spare") {
    const spare = actor.spareWeapons ?? [];
    nextWeapon = spare[target.index]!;
    const rest = [...spare.slice(0, target.index), ...spare.slice(target.index + 1)];
    if (drop) {
      actor.spareWeapons = rest;
      actor.droppedWeapons = [
        ...(actor.droppedWeapons ?? []),
        { ...current, position: { ...actor.position } },
      ];
    } else {
      actor.spareWeapons = [...rest, { ...current, ready: true }];
    }
  } else {
    const dropped = actor.droppedWeapons ?? [];
    nextWeapon = dropped[target.index]!;
    const rest = [...dropped.slice(0, target.index), ...dropped.slice(target.index + 1)];
    if (drop) {
      actor.droppedWeapons = [...rest, { ...current, position: { ...actor.position } }];
    } else {
      actor.droppedWeapons = rest;
      actor.spareWeapons = [...(actor.spareWeapons ?? []), { ...current, ready: true }];
    }
  }
  actor.attacks = [nextWeapon.attack, ...actor.attacks.slice(1)];
  actor.weaponItemId = nextWeapon.itemId;
  actor.weaponTwoHanded = nextWeapon.twoHanded;
  refreshShield(actor);
  const release = drop ? "larga" : "guarda";
  const acquire = target.source === "ground" ? "pega" : "saca";
  log(state, {
    type: "swap",
    actorId: actor.id,
    message: `${actor.name} ${release} ${current.attack.name} e ${acquire} ${nextWeapon.attack.name}.`,
  });
}

function resolveSwap(state: CombatState, actor: Combatant, action: CombatAction): void {
  const drop = Boolean(action.drop);
  const cost = swapCost(actor, action.itemId, drop, state.map);
  if (!cost.allowed) throw new Error("Arma inválida");
  const target = findSwapTarget(actor, action.itemId, state.map);
  const walked = (actor.movedFeet ?? 0) > 0 || Boolean(actor.movedThisTurn);
  const drewFreeAfterMove =
    Boolean(target?.ready) &&
    actor.bab >= 1 &&
    walked &&
    !actor.drewWeapon &&
    !hasFeat(actor, "quick-draw") &&
    cost.moves === (drop ? 0 : 1);
  swapWeapon(state, actor, action.itemId, drop);
  paySwapCost(actor, cost, drewFreeAfterMove);
}

function consumeItem(actor: Combatant, itemId: string): void {
  const bag = actor.consumables ?? [];
  const index = bag.indexOf(itemId);
  if (index < 0) throw new Error("Item inválido");
  actor.consumables = [...bag.slice(0, index), ...bag.slice(index + 1)];
  actor.usedItems = [...(actor.usedItems ?? []), itemId];
}

function holyWaterHits(target: Combatant): boolean {
  if (target.undead) return true;
  const type = (target.creatureType ?? "").toLowerCase();
  return type.includes("outsider") && type.includes("evil");
}

function resolveItem(state: CombatState, actor: Combatant, action: CombatAction, rng: Rng): void {
  const itemId = action.itemId;
  if (!itemId) throw new Error("Item inválido");
  consumeItem(actor, itemId);
  if (itemId.startsWith("potion-cure-")) {
    const rolled =
      itemId === "potion-cure-serious"
        ? rollDice(rng, "3d8")
        : itemId === "potion-cure-moderate"
          ? rollDice(rng, "2d8")
          : rollDice(rng, "1d8");
    const dice = diceFromRolls(8, rolled.rolls);
    const bonus = itemId === "potion-cure-serious" ? 5 : itemId === "potion-cure-moderate" ? 3 : 1;
    const amount = rolled.total + bonus;
    heal(actor, amount);
    log(state, {
      type: "heal",
      actorId: actor.id,
      targetId: actor.id,
      dice,
      bonus,
      total: amount,
      message: healText({ name: actor.name, amount, hp: listedHp(actor) }),
    });
    return;
  }
  const target = state.combatants.find((combatant) => combatant.id === action.targetId);
  if (!target || !isTargetableEnemy(target)) throw new Error("Alvo inválido");
  faceToward(actor, target.position);
  const attack: AttackProfile = {
    id: itemId,
    name: itemId === "holy-water" ? "Água benta" : "Fogo alquímico",
    kind: "ranged-touch",
    damage: itemId === "holy-water" ? "2d4" : "1d6",
    damageType: itemId === "holy-water" ? "piercing" : "fire",
    critRange: 20,
    critMultiplier: 2,
    rangeIncrement: 10,
    reachFeet: 5,
    attackBonus: actor.bab + abilityModifier(actor.abilities.dex) + SIZE_ATTACK_MOD[actor.size],
    damageBonus: 0,
  };
  const intoMelee = engagedInMelee(state, actor, target) && !hasFeat(actor, "precise-shot") ? -4 : 0;
  const d20 = rollD20(rng);
  const total = d20 + attack.attackBonus + intoMelee;
  const ac = combatantAc(target, actor, "touch", 0, { state, attackRange: "ranged" });
  const hits = d20 !== 1 && (d20 === 20 || total >= ac);
  log(state, {
    type: hits ? "hit" : "miss",
    actorId: actor.id,
    targetId: target.id,
    attackKind: "ranged-touch",
    dice: [{ sides: 20, value: d20 }],
    bonus: attack.attackBonus + intoMelee,
    dc: ac,
    total,
    modifiers: intoMelee ? [{ label: "corpo a corpo", value: intoMelee }] : undefined,
    message: `${actor.name} arremessa ${attack.name} em ${target.name}: ${total} contra CA ${ac}${
      intoMelee ? " (corpo a corpo −4)" : ""
    } → ${hits ? "acerto" : "erro"}.`,
  });
  if (!hits) return;
  if (itemId === "holy-water") {
    if (!holyWaterHits(target)) {
      log(state, {
        type: "miss",
        actorId: actor.id,
        targetId: target.id,
        message: `${target.name} não é afetado pela água benta.`,
      });
      return;
    }
    const rolled = rollDice(rng, "2d4");
    const dice = diceFromRolls(4, rolled.rolls);
    const dealt = hurt(state, target, rolled.total, { ignoreDr: true });
    log(state, {
      type: "damage",
      actorId: actor.id,
      targetId: target.id,
      dice,
      dealt,
      message: damageText({ name: target.name, amount: dealt, hp: listedHp(target) }),
    });
    return;
  }
  const rolled = rollDice(rng, "1d6");
  const dice = diceFromRolls(6, rolled.rolls);
  const dealt = hurt(state, target, rolled.total, { ignoreDr: true });
  target.burning = 1;
  log(state, {
    type: "damage",
    actorId: actor.id,
    targetId: target.id,
    dice,
    dealt,
    message: damageText({ name: target.name, amount: dealt, hp: listedHp(target) }),
  });
}

export function getLegalActions(state: CombatState, actorId?: string): CombatAction[] {
  if (state.status !== "active") return [];
  if (state.pendingAoo) {
    const reactorId = state.pendingAoo.reactorId;
    if (actorId && actorId !== reactorId) return [];
    return [
      { type: "aoo", actorId: reactorId, targetId: state.pendingAoo.moverId },
      { type: "decline-aoo", actorId: reactorId },
    ];
  }
  const actor = actorId
    ? state.combatants.find((c) => c.id === actorId)
    : currentActor(state);
  if (!actor || actor.id !== currentActor(state).id) return [];
  if (!canAct(actor) && !hasCondition(actor, "disabled")) {
    return [{ type: "end-turn", actorId: actor.id }];
  }

  const actions: CombatAction[] = [{ type: "end-turn", actorId: actor.id }];
  const enemies = state.combatants.filter(
    (c) => c.team !== actor.team && isTargetableEnemy(c),
  );
  const allies = state.combatants.filter(
    (c) => c.team === actor.team && !hasCondition(c, "dead") && c.hp > -10,
  );
  const disabledOnly = hasCondition(actor, "disabled");

  const movedFeet = actor.movedFeet ?? 0;
  const prone = hasCondition(actor, "prone");
  const tacticsV2 = isTacticsV2(state);
  const activeHolds = tacticsV2 ? holdsForCombatant(state, actor.id) : [];
  const hasActiveHold = activeHolds.length > 0;
  const globallyGrappled = tacticsV2 && isGloballyGrappled(state, actor.id);

  if (!hasActiveHold && prone && canSpendMoveAction(actor) && !disabledOnly) {
    actions.push({ type: "stand-up", actorId: actor.id });
  }
  if (
    !hasActiveHold &&
    !prone &&
    (!actor.usedMove || actor.swapSpentMove) &&
    !actor.usedFullRound &&
    !actor.fiveFootStepUsed &&
    movedFeet === 0 &&
    !actor.movedThisTurn
  ) {
    const steps = reachableMoves(state, actor, 5, 0, { avoidAoo: false }).filter(
      (a) => a.path && a.path.length === 2,
    );
    for (const step of steps) {
      actions.push({ ...step, type: "five-foot-step" });
    }
  }

  const remaining = remainingMoveFeet(actor);
  if (!hasActiveHold && !prone && remaining >= 5 && !actor.usedFullRound && !disabledOnly) {
    actions.push(...reachableMoves(state, actor, Math.min(remaining, actor.speed)));
    if (!actor.usedStandard && movedFeet === 0) {
      const withdrawPath = reachableMoves(state, actor, actor.speed * 2, 0, {
        avoidAoo: true,
        firstStepSafe: true,
      });
      for (const move of withdrawPath) {
        actions.push({ ...move, type: "withdraw" });
      }
    }
    if (hasTerrain(state.map) && !actor.fiveFootStepUsed && !actor.swapSpentMove) {
      const revision = state.map.terrainLayout.revision;
      for (const edge of edgesFrom(state.map, actor.position)) {
        if (edge.mode !== "climb") continue;
        if (!canUseClimbEdge(actor, edge)) continue;
        const to = parseCellKey(edge.to, state.map);
        if (!to || !canOccupyAnchor(state, actor, to)) continue;
        const normalCost = climbMovementCostFeet(edge, actor, false);
        if (canAffordClimbMove(actor, normalCost)) {
          actions.push({
            type: "climb",
            actorId: actor.id,
            edgeId: edge.id,
            accelerated: false,
            destination: to,
            expectedRevision: revision,
          });
        }
        if ((actor.climbSpeed ?? 0) <= 0) {
          const accelCost = climbMovementCostFeet(edge, actor, true);
          if (accelCost < normalCost && canAffordClimbMove(actor, accelCost)) {
            actions.push({
              type: "climb",
              actorId: actor.id,
              edgeId: edge.id,
              accelerated: true,
              destination: to,
              expectedRevision: revision,
            });
          }
        }
      }
    }
  }

  if (actor.rageRemaining > 0 && !hasCondition(actor, "raging") && !hasCondition(actor, "fatigued")) {
    actions.push({ type: "rage", actorId: actor.id });
  }
  if (actor.smiteRemaining > 0 && !actor.smiteArmed) {
    actions.push({ type: "smite", actorId: actor.id });
  }

  // Soltura voluntária pelo agarrador é ação livre.
  if (tacticsV2) {
    for (const hold of holdsByGrappler(state, actor.id)) {
      actions.push({
        type: "grapple-release",
        actorId: actor.id,
        holdId: hold.id,
        targetId: hold.targetId,
      });
    }
  }

  const canStandard = hasStandardAction(actor);
  if (canStandard && !globallyGrappled && actor.layOnHands > 0) {
    for (const ally of allies) {
      if (ally.hp >= ally.maxHp) continue;
      if (combatDistanceFeet(state, actor, ally) > 5) continue;
      actions.push({ type: "lay-on-hands", actorId: actor.id, targetId: ally.id });
    }
  }
  if (!disabledOnly && !actor.usedFullRound && !globallyGrappled) {
    const swapIds = [
      ...(actor.spareWeapons ?? []).map((weapon) => weapon.itemId),
      ...(actor.droppedWeapons ?? [])
        .filter((weapon) => terrainDistanceFeet(state.map, actor.position, actor.size, weapon.position, "medium") <= 5)
        .map((weapon) => weapon.itemId),
    ];
    for (const itemId of swapIds) {
      for (const drop of [true, false]) {
        if (!swapCost(actor, itemId, drop, state.map).allowed) continue;
        actions.push({ type: "swap-weapon", actorId: actor.id, itemId, drop });
      }
    }
  }
  if (canStandard && hasFeat(actor, "power-attack") && !actor.usedFullRound) {
    for (let amount = 0; amount <= actor.bab; amount++) {
      actions.push({ type: "power-attack", actorId: actor.id, amount });
    }
  }
  if (canStandard && hasFeat(actor, "combat-expertise") && !actor.usedFullRound) {
    for (let amount = 0; amount <= stanceCap(actor.bab); amount++) {
      actions.push({ type: "combat-expertise", actorId: actor.id, amount });
    }
  }
  if (canStandard) {
    if (tacticsV2) {
      // Soltar-se (vítima de qualquer hold)
      for (const hold of holdsOnTarget(state, actor.id)) {
        if (hold.mode === "adhesive") {
          actions.push({
            type: "grapple-escape",
            actorId: actor.id,
            holdId: hold.id,
            targetId: hold.grapplerId,
            escapeMethod: "strength",
          });
        } else {
          actions.push({
            type: "grapple-escape",
            actorId: actor.id,
            holdId: hold.id,
            targetId: hold.grapplerId,
            escapeMethod: "grapple",
          });
          if (escapeArtistModifier(actor) !== null) {
            actions.push({
              type: "grapple-escape",
              actorId: actor.id,
              holdId: hold.id,
              targetId: hold.grapplerId,
              escapeMethod: "escape-artist",
            });
          }
        }
      }

      // Causar dano / Constrição no vínculo ativo
      for (const hold of activeHolds) {
        const canDamage =
          hold.grapplerId === actor.id ||
          (hold.targetId === actor.id && hold.mode === "normal");
        if (!canDamage) continue;
        const opponentId = hold.grapplerId === actor.id ? hold.targetId : hold.grapplerId;
        const opponent = state.combatants.find((c) => c.id === opponentId);
        if (!opponent || !isTargetableEnemy(opponent)) continue;
        actions.push({
          type: "grapple-damage",
          actorId: actor.id,
          holdId: hold.id,
          targetId: opponentId,
        });
      }

      // Iniciar agarrar básico (manobra padrão 3.5)
      if (!disabledOnly) {
        for (const enemy of enemies) {
          if (canStartBasicGrapple(state, actor, enemy).allowed) {
            actions.push({
              type: "grapple-start",
              actorId: actor.id,
              targetId: enemy.id,
            });
          }
        }
      }
    }

    if (!globallyGrappled) {
      for (const itemId of actor.consumables ?? []) {
        if (itemId.startsWith("potion-")) {
          actions.push({ type: "use-item", actorId: actor.id, itemId, targetId: actor.id });
          continue;
        }
        for (const enemy of enemies) {
          if (combatDistanceFeet(state, actor, enemy) > 50) continue;
          if (!sees(state, actor.position, enemy.position, actor.size, enemy.size)) continue;
          actions.push({ type: "use-item", actorId: actor.id, itemId, targetId: enemy.id });
        }
      }
    }
    if (!disabledOnly && !globallyGrappled) {
      actions.push({ type: "total-defense", actorId: actor.id });
    }
    for (const attack of actor.attacks) {
      if (!canUseAttackWhileProne(actor, attack)) continue;
      for (const enemy of enemies) {
        const ranged = isRangedAttack(attack);
        if (ranged) {
          if (combatDistanceFeet(state, actor, enemy) > rangedReachFeet(attack)) continue;
          if (!sees(state, actor.position, enemy.position, actor.size, enemy.size)) continue;
        } else {
          if (
            !canMeleeReach(state, actor.position, actor.size, attack.reachFeet, enemy.position, enemy.size)
          ) {
            continue;
          }
        }
        if (tacticsV2 && !canUseAttackInGrappleState(state, actor, attack, enemy.id).allowed) {
          continue;
        }
        actions.push({
          type: "attack",
          actorId: actor.id,
          targetId: enemy.id,
          attackId: attack.id,
        });
        if (tacticsV2 && !globallyGrappled && attack.slotId) {
          const grab = findImprovedGrabAbility(actor, attack.id, enemy);
          if (grab?.effect.memberHoldAllowed) {
            actions.push({
              type: "attack",
              actorId: actor.id,
              targetId: enemy.id,
              attackId: attack.id,
              grabIntent: "member",
            });
          }
        }
        if (
          !globallyGrappled &&
          ranged &&
          hasFeat(actor, "manyshot") &&
          combatDistanceFeet(state, actor, enemy) <= 30
        ) {
          actions.push({
            type: "attack",
            actorId: actor.id,
            targetId: enemy.id,
            attackId: attack.id,
            style: "manyshot",
          });
        }
      }
    }
    if (!globallyGrappled && threatenedByEnemy(state, actor)) {
      const seenDefensive = new Set<string>();
      for (const spell of actor.spells) {
        if (seenDefensive.has(spell.id) || !spellAvailable(actor, spell.id)) continue;
        seenDefensive.add(spell.id);
        const def = getSpell(spell.id);
        if (tacticsV2 && !canCastInGrappleState(state, actor, def).allowed) continue;
        if (def.target === "self") {
          actions.push({
            type: "cast",
            actorId: actor.id,
            spellId: spell.id,
            targetId: actor.id,
            defensive: true,
          });
        } else if (def.target === "ally") {
          for (const ally of allies) {
            if (
              combatDistanceFeet(state, actor, ally) <= def.rangeFeet &&
              sees(state, actor.position, ally.position, actor.size, ally.size)
            ) {
              actions.push({
                type: "cast",
                actorId: actor.id,
                spellId: spell.id,
                targetId: ally.id,
                defensive: true,
              });
            }
          }
        } else {
          for (const enemy of enemies) {
            if (
              combatDistanceFeet(state, actor, enemy) <= def.rangeFeet &&
              sees(state, actor.position, enemy.position, actor.size, enemy.size)
            ) {
              actions.push({
                type: "cast",
                actorId: actor.id,
                spellId: spell.id,
                targetId: enemy.id,
                defensive: true,
              });
            }
          }
        }
      }
    }
    if (
      !hasActiveHold &&
      !prone &&
      !actor.movedThisTurn &&
      !actor.usedMove &&
      !actor.fiveFootStepUsed &&
      !disabledOnly
    ) {
      for (const attack of actor.attacks.filter((a) => a.kind === "melee" || a.kind === "natural")) {
        for (const enemy of enemies) {
          const charge = chargeAction(state, actor, enemy, attack);
          if (charge) actions.push(charge);
        }
      }
    }
    const seenSpells = new Set<string>();
    for (const spell of actor.spells) {
      if (seenSpells.has(spell.id) || !spellAvailable(actor, spell.id)) continue;
      seenSpells.add(spell.id);
      const def = getSpell(spell.id);
      if (tacticsV2 && !canCastInGrappleState(state, actor, def).allowed) continue;
      if (def.target === "self") {
        actions.push({ type: "cast", actorId: actor.id, spellId: spell.id, targetId: actor.id });
      } else if (def.target === "ally") {
        for (const ally of allies) {
          if (
            combatDistanceFeet(state, actor, ally) <= def.rangeFeet &&
            sees(state, actor.position, ally.position, actor.size, ally.size)
          ) {
            actions.push({ type: "cast", actorId: actor.id, spellId: spell.id, targetId: ally.id });
          }
        }
      } else {
        for (const enemy of enemies) {
          if (
            combatDistanceFeet(state, actor, enemy) <= def.rangeFeet &&
            sees(state, actor.position, enemy.position, actor.size, enemy.size)
          ) {
            actions.push({ type: "cast", actorId: actor.id, spellId: spell.id, targetId: enemy.id });
          }
        }
      }
    }
  }

  const canFullAttack =
    !actor.usedStandard &&
    !actor.usedFullRound &&
    (actor.movedFeet ?? 0) === 0 &&
    (!actor.usedMove || actor.fiveFootStepUsed) &&
    (!actor.drewWeapon || hasFeat(actor, "quick-draw"));
  if (canFullAttack) {
    if (tacticsV2 && hasNaturalMultiAttack(actor)) {
      const freeSlots = availableNaturalSlots(state, actor);
      const slotAttacks = freeSlots
        .map((slot) => ({
          slot,
          attack: actor.attacks.find((a) => a.id === slot.attackId),
        }))
        .filter(
          (entry): entry is { slot: (typeof freeSlots)[number]; attack: AttackProfile } =>
            Boolean(entry.attack),
        );

      if (slotAttacks.length >= 2) {
        // Ataque total focado em um alvo alcançável pelos membros livres
        for (const enemy of enemies) {
          const steps: FullAttackSequenceStep[] = [];
          let hasMemberGrab = false;
          for (const { slot, attack } of slotAttacks) {
            if (!canMeleeReach(state, actor.position, actor.size, attack.reachFeet, enemy.position, enemy.size)) continue;
            if (!canUseAttackInGrappleState(state, actor, attack, enemy.id).allowed) continue;
            if (!globallyGrappled && findImprovedGrabAbility(actor, attack.id, enemy)?.effect.memberHoldAllowed) {
              hasMemberGrab = true;
            }
            steps.push({ slotId: slot.id, attackId: attack.id, targetId: enemy.id });
          }
          if (steps.length >= 2) {
            actions.push({
              type: "full-attack",
              actorId: actor.id,
              targetId: enemy.id,
              attackId: steps[0]!.attackId,
              sequence: steps,
            });
            if (hasMemberGrab) {
              actions.push({
                type: "full-attack",
                actorId: actor.id,
                targetId: enemy.id,
                attackId: steps[0]!.attackId,
                grabIntent: "member",
                sequence: steps.map((step, index) =>
                  index === 0 ? { ...step, grabIntent: "member" } : step,
                ),
              });
            }
          }
        }

        // Ataque total dividido entre dois alvos (ex.: tentáculo A prende herói A em modo membro, tentáculo B golpeia herói B)
        if (!globallyGrappled && enemies.length >= 2) {
          for (const enemyA of enemies) {
            for (const enemyB of enemies) {
              if (enemyA.id === enemyB.id) continue;
              const first = slotAttacks[0]!;
              const second = slotAttacks[1]!;
              if (!canMeleeReach(state, actor.position, actor.size, first.attack.reachFeet, enemyA.position, enemyA.size)) continue;
              if (!canMeleeReach(state, actor.position, actor.size, second.attack.reachFeet, enemyB.position, enemyB.size)) continue;
              if (!canUseAttackInGrappleState(state, actor, first.attack, enemyA.id).allowed) continue;
              if (!canUseAttackInGrappleState(state, actor, second.attack, enemyB.id).allowed) continue;
              const firstGrab = findImprovedGrabAbility(actor, first.attack.id, enemyA);
              const firstIntent: GrappleIntent | undefined = firstGrab?.effect.memberHoldAllowed
                ? "member"
                : undefined;
              const splitSteps: FullAttackSequenceStep[] = [
                {
                  slotId: first.slot.id,
                  attackId: first.attack.id,
                  targetId: enemyA.id,
                  ...(firstIntent ? { grabIntent: firstIntent } : {}),
                },
                {
                  slotId: second.slot.id,
                  attackId: second.attack.id,
                  targetId: enemyB.id,
                  ...(findImprovedGrabAbility(actor, second.attack.id, enemyB)?.effect.memberHoldAllowed
                    ? { grabIntent: "member" as const }
                    : {}),
                },
              ];
              for (const extra of slotAttacks.slice(2)) {
                const candidate = [enemyA, enemyB].find(
                  (e) =>
                    canMeleeReach(state, actor.position, actor.size, extra.attack.reachFeet, e.position, e.size) &&
                    canUseAttackInGrappleState(state, actor, extra.attack, e.id).allowed,
                );
                if (candidate) {
                  splitSteps.push({
                    slotId: extra.slot.id,
                    attackId: extra.attack.id,
                    targetId: candidate.id,
                  });
                }
              }
              actions.push({
                type: "full-attack",
                actorId: actor.id,
                targetId: enemyA.id,
                attackId: first.attack.id,
                sequence: splitSteps,
              });
            }
          }
        }
      }
    } else {
      for (const enemy of enemies) {
        const attack = actor.attacks[0];
        if (!attack) continue;
        if (!canUseAttackWhileProne(actor, attack)) continue;
        const ranged = isRangedAttack(attack);
        if (ranged) {
          if (combatDistanceFeet(state, actor, enemy) > rangedReachFeet(attack)) continue;
          if (!sees(state, actor.position, enemy.position, actor.size, enemy.size)) continue;
        } else {
          if (!canMeleeReach(state, actor.position, actor.size, attack.reachFeet, enemy.position, enemy.size)) continue;
        }
        if (tacticsV2 && !canUseAttackInGrappleState(state, actor, attack, enemy.id).allowed) {
          continue;
        }
        const allowIterative = !(tacticsV2 && attack.kind === "natural");
        if ((allowIterative && iterativePenalties(actor.bab).length > 1) || (ranged && hasFeat(actor, "rapid-shot"))) {
          actions.push({
            type: "full-attack",
            actorId: actor.id,
            targetId: enemy.id,
            attackId: attack.id,
          });
        }
        if (!globallyGrappled && ranged && hasFeat(actor, "rapid-shot")) {
          actions.push({
            type: "full-attack",
            actorId: actor.id,
            targetId: enemy.id,
            attackId: attack.id,
            style: "rapid-shot",
          });
        }
        if (!globallyGrappled && !ranged && hasFeat(actor, "whirlwind-attack")) {
          actions.push({
            type: "full-attack",
            actorId: actor.id,
            targetId: enemy.id,
            attackId: attack.id,
            style: "whirlwind",
          });
        }
      }
    }
  }

  if (canStandard && (actor.team === "party" || actor.ownerId)) {
    for (const ally of allies) {
      if (hasCondition(ally, "dying") && combatDistanceFeet(state, actor, ally) <= 5) {
        actions.push({ type: "stabilize", actorId: actor.id, targetId: ally.id });
      }
    }
  }

  return actions;
}

function chargeAction(
  state: CombatState,
  actor: Combatant,
  enemy: Combatant,
  attack: Combatant["attacks"][number],
): CombatAction | null {
  if (canMeleeReach(state, actor.position, actor.size, attack.reachFeet, enemy.position, enemy.size)) {
    return null;
  }
  const blocked = occupiedKeys(state, actor.id);
  const grid = { width: state.map.width, height: state.map.height };
  const terrain = hasTerrain(state.map);
  const squares: { dest: Position; path: Position[]; cost: number; open: boolean }[] = [];
  for (let y = 0; y < state.map.height; y++) {
    for (let x = 0; x < state.map.width; x++) {
      const dest = { x, y };
      if (dest.x === actor.position.x && dest.y === actor.position.y) continue;
      if (!inBounds(dest, grid)) continue;
      if (!canMeleeReach(state, dest, actor.size, attack.reachFeet, enemy.position, enemy.size)) continue;
      const path = linePath(actor.position, dest);
      if (!path || path.length < 2) continue;
      if (terrain) {
        if (!isValidWalkPath(state, actor, path)) continue;
        const cost = terrainPathCostFeet(state.map, path, actor.size);
        squares.push({ dest, path, cost, open: true });
      } else {
        const cost = pathCostFeet(path);
        const clear = path.every(
          (step, index) => index === 0 || !blocked.has(keyOf(step)),
        );
        squares.push({ dest, path, cost, open: clear && !blocked.has(keyOf(dest)) });
      }
    }
  }
  if (squares.length === 0) return null;
  const closest = Math.min(...squares.map((item) => item.cost));
  const pick = squares.find(
    (item) => item.cost === closest && item.open && item.cost >= 10 && item.cost <= actor.speed * 2,
  );
  if (!pick) return null;
  return {
    type: "charge",
    actorId: actor.id,
    targetId: enemy.id,
    attackId: attack.id,
    path: pick.path,
    destination: pick.dest,
  };
}

export function canChargeFrom(
  state: CombatState,
  actor: Combatant,
  from: Position,
  target: Combatant,
): boolean {
  const probe = { ...actor, position: from };
  return actor.attacks.some(
    (attack) =>
      (attack.kind === "melee" || attack.kind === "natural") &&
      chargeAction(state, probe, target, attack) !== null,
  );
}

export function getAttackOverlay(
  state: CombatState,
  actorId: string,
): { melee: Position[]; ranged: Position[]; charge: Position[] } {
  const empty = { melee: [] as Position[], ranged: [] as Position[], charge: [] as Position[] };
  const actor = overlayActor(state, actorId);
  if (!actor || !hasStandardAction(actor)) return empty;
  const meleeKeys = new Set<string>();
  const rangedKeys = new Set<string>();
  const melee: Position[] = [];
  const ranged: Position[] = [];
  const globallyGrappled = isTacticsV2(state) && isGloballyGrappled(state, actor.id);
  const occupied = occupiedMemberIds(state, actor.id);
  for (const attack of actor.attacks) {
    if (occupied.has(attack.slotId ?? attack.id)) continue;
    if (!canUseAttackWhileProne(actor, attack)) continue;
    if (globallyGrappled && !(attack.kind === "natural" || attack.light || attack.unarmed)) continue;
    const rangedAttack = isRangedAttack(attack);
    const reach = rangedAttack ? rangedReachFeet(attack) : attack.reachFeet;
    for (const pos of squaresWithin(state, actor.position, reach, rangedAttack, actor.size, !rangedAttack)) {
      const key = keyOf(pos);
      if (rangedAttack) {
        if (rangedKeys.has(key)) continue;
        rangedKeys.add(key);
        ranged.push(pos);
      } else if (!meleeKeys.has(key)) {
        meleeKeys.add(key);
        melee.push(pos);
      }
    }
  }
  const charge: Position[] = [];
  const hasHold = isTacticsV2(state) && holdsForCombatant(state, actor.id).length > 0;
  const canCharge =
    !hasHold &&
    !hasCondition(actor, "prone") &&
    !actor.movedThisTurn &&
    !actor.usedMove &&
    !actor.fiveFootStepUsed &&
    !hasCondition(actor, "disabled");
  if (canCharge) {
    const seen = new Set<string>();
    const enemies = state.combatants.filter(
      (c) => c.team !== actor.team && isTargetableEnemy(c),
    );
    for (const attack of actor.attacks) {
      if (attack.kind !== "melee" && attack.kind !== "natural") continue;
      for (const enemy of enemies) {
        const action = chargeAction(state, actor, enemy, attack);
        if (!action?.destination) continue;
        for (const pos of [action.destination, enemy.position]) {
          const key = keyOf(pos);
          if (seen.has(key)) continue;
          seen.add(key);
          charge.push({ ...pos });
        }
      }
    }
  }
  return { melee, ranged, charge };
}

export function getSpellOverlay(state: CombatState, actorId: string, spellId: string): Position[] {
  const actor = overlayActor(state, actorId);
  if (!actor || !hasStandardAction(actor)) return [];
  if (!spellAvailable(actor, spellId)) return [];
  let spell;
  try {
    spell = getSpell(spellId);
  } catch {
    return [];
  }
  if (isTacticsV2(state) && !canCastInGrappleState(state, actor, spell).allowed) return [];
  if (spell.target === "self" || spell.rangeFeet <= 0) return [];
  return squaresWithin(state, actor.position, spell.rangeFeet, true, actor.size);
}

function walkedMessage(state: CombatState, actor: Combatant, traversed: Position[], opts: MoveOpts): string {
  const feet = walkPathCost(state, actor, traversed);
  if (opts.step) return stepText(actor.name);
  if (opts.charge) return `${actor.name} avança ${formatMeters(feet)} na investida.`;
  if (opts.withdraw) return `${actor.name} conclui a retirada após ${formatMeters(feet)}.`;
  return moveText({
    actor: actor.name,
    feet,
    squares: Math.max(0, traversed.length - 1),
    maxFeet: actor.speed,
  });
}

function logWalkedPath(
  state: CombatState,
  actor: Combatant,
  traversed: Position[],
  opts: MoveOpts,
): void {
  const tag = opts.step ? "five-foot-step" : opts.charge ? "charge" : opts.withdraw ? "withdraw" : undefined;
  state.lastMove = { actorId: actor.id, path: traversed, tag };
  if (traversed.length < 2) return;
  log(state, {
    type: "move",
    actorId: actor.id,
    path: traversed.map((step) => ({ ...step })),
    tag,
    message: walkedMessage(state, actor, traversed, opts),
  });
}

function executeMove(
  state: CombatState,
  actor: Combatant,
  path: Position[],
  rng: Rng,
  opts: MoveOpts,
  context: {
    aooMode: AooMode;
    interrupted: CombatAction;
    resume?: boolean;
    startIndex?: number;
  },
): ProvokeResult {
  if (!context.resume) {
    if (hasTerrain(state.map) && !isValidWalkPath(state, actor, path)) {
      throw new Error("Caminho inválido no terreno");
    }
    const cost = walkPathCost(state, actor, path, opts.step ? 0 : actor.diagonalsMoved ?? 0);
    const max = opts.step
      ? 5
      : opts.withdraw || opts.charge
        ? actor.speed * 2
        : Math.min(remainingMoveFeet(actor), actor.speed);
    if (opts.charge && cost < 10) throw new Error("Investida exige pelo menos 3 metros");
    if (cost > max) throw new Error("Movimento além do deslocamento");
    if (opts.charge) {
      log(state, {
        type: "charge",
        actorId: actor.id,
        message: chargeText({
          actor: actor.name,
          target: opts.chargeTargetName ?? "o alvo",
          feet: cost,
          maxFeet: actor.speed * 2,
        }),
      });
    } else if (opts.withdraw) {
      log(state, {
        type: "withdraw",
        actorId: actor.id,
        message: withdrawText({ actor: actor.name, feet: cost }),
      });
    }
  }
  const startIndex = context.startIndex ?? 1;
  const traversed: Position[] = path.slice(0, startIndex).map((p) => ({ ...p }));
  let skipLeaveCheck = Boolean(context.resume);
  for (let i = startIndex; i < path.length; i++) {
    const from = path[i - 1];
    const to = path[i];
    const firstWithdrawSquare = opts.withdraw && i === 1;
    if (!opts.step && !firstWithdrawSquare && !skipLeaveCheck) {
      const leavesThreat = state.combatants.some(
        (e) =>
          e.team !== actor.team &&
          e.id !== actor.springTargetId &&
          canThreaten(e, state) &&
          isCombatThreatenedBy(state, from, actor.size, e.position, e.size, e.reachFeet) &&
          !isCombatThreatenedBy(state, to, actor.size, e.position, e.size, e.reachFeet),
      );
      if (leavesThreat) {
        const result = provokeAoo(state, actor, from, rng, "saiu de quadrado ameaçado", {
          aooMode: context.aooMode,
          interrupted: context.interrupted,
          remainingPath: path.slice(i - 1),
          moveOpts: opts,
          movement: true,
        });
        if (result !== "ok") {
          logWalkedPath(state, actor, traversed, opts);
          return result;
        }
      }
      if (!canAct(actor) && actor.hp <= 0) {
        logWalkedPath(state, actor, traversed, opts);
        return "stopped";
      }
      if (hasCondition(actor, "prone")) {
        logWalkedPath(state, actor, traversed, opts);
        return "prone";
      }
    }
    skipLeaveCheck = false;
    actor.facing = facingToward(from, to);
    actor.position = { ...to };
    traversed.push({ ...to });
    if (hasCondition(actor, "prone")) {
      logWalkedPath(state, actor, traversed, opts);
      return "prone";
    }
  }
  actor.movedThisTurn = !opts.step;
  if (traversed.length >= 2) {
    actor.facing = facingToward(traversed[traversed.length - 2], traversed[traversed.length - 1]);
  }
  logWalkedPath(state, actor, traversed, opts);
  return "ok";
}

function spendStandUp(actor: Combatant): void {
  actor.movedFeet = (actor.movedFeet ?? 0) + actor.speed;
  actor.movedThisTurn = true;
  actor.usedMove = true;
}

function spendInterruptedMove(state: CombatState, actor: Combatant, action: CombatAction, traversed?: Position[]): void {
  if (action.type === "five-foot-step") {
    actor.fiveFootStepUsed = true;
    actor.usedMove = true;
    return;
  }
  if (action.type === "climb") {
    const edge = action.edgeId ? findEdge(state.map, action.edgeId) : undefined;
    const cost = edge ? climbMovementCostFeet(edge, actor, Boolean(action.accelerated)) : actor.speed;
    spendClimbMoveAction(actor, cost);
    return;
  }
  if (action.type === "withdraw") {
    actor.usedMove = true;
    actor.usedStandard = true;
    actor.movedFeet = (actor.movedFeet ?? 0) + walkPathCost(state, actor, traversed ?? action.path);
    actor.movedThisTurn = true;
    return;
  }
  if (action.type === "charge") {
    actor.usedFullRound = true;
    actor.usedStandard = true;
    actor.usedMove = true;
    actor.movedFeet = (actor.movedFeet ?? 0) + walkPathCost(state, actor, traversed ?? action.path);
    actor.movedThisTurn = true;
    return;
  }
  spendWalk(state, actor, traversed ?? action.path);
  if ((actor.movedFeet ?? 0) < actor.speed) {
    actor.movedFeet = actor.speed;
  }
  actor.movedThisTurn = true;
  actor.usedMove = true;
}

function threatenedByEnemy(state: CombatState, actor: Combatant): boolean {
  return state.combatants.some(
    (enemy) =>
      enemy.team !== actor.team &&
      canThreaten(enemy, state) &&
      isCombatThreatenedBy(state, actor.position, actor.size, enemy.position, enemy.size, enemy.reachFeet),
  );
}

function finishInterruptedAction(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  rng: Rng,
  initiatorHpBefore?: number,
): void {
  if (action.type === "move") {
    spendWalk(state, actor, action.path);
  } else if (action.type === "five-foot-step") {
    actor.fiveFootStepUsed = true;
    actor.usedMove = true;
  } else if (action.type === "climb") {
    if (canAct(actor) && actor.hp > 0 && !hasCondition(actor, "prone")) {
      resolveClimb(state, actor, action, rng);
    } else {
      spendInterruptedMove(state, actor, action);
    }
  } else if (action.type === "withdraw") {
    actor.usedMove = true;
    actor.usedStandard = true;
    actor.movedFeet = (actor.movedFeet ?? 0) + walkPathCost(state, actor, action.path);
  } else if (action.type === "attack") {
    const target = state.combatants.find((c) => c.id === action.targetId);
    const attack = actor.attacks.find((a) => a.id === action.attackId) ?? actor.attacks[0];
    if (!target) throw new Error("Alvo inválido");
    if (action.style === "manyshot") resolveManyshot(state, actor, target, attack, rng);
    else resolveAttack(state, actor, target, attack, rng, { skipProvoke: true, grabIntent: action.grabIntent });
    spendStandardAction(actor);
  } else if (action.type === "full-attack") {
    const target = state.combatants.find((c) => c.id === action.targetId);
    const attack = actor.attacks.find((a) => a.id === action.attackId) ?? actor.attacks[0];
    if (!target && !action.sequence?.length) throw new Error("Alvo inválido");
    resolveFullAttack(
      state,
      actor,
      target ?? actor,
      attack,
      rng,
      action.style,
      action,
    );
    actor.usedFullRound = true;
    actor.usedStandard = true;
    actor.usedMove = true;
  } else if (action.type === "charge") {
    addCondition(actor, "charging");
    const target = state.combatants.find((c) => c.id === action.targetId);
    const attack = actor.attacks.find((a) => a.id === action.attackId) ?? actor.attacks[0];
    if (target && canAct(actor)) {
      resolveAttack(state, actor, target, attack, rng, {
        charge: true,
        skipProvoke: true,
        grabIntent: action.grabIntent,
      });
    }
    actor.usedFullRound = true;
    actor.usedStandard = true;
    actor.usedMove = true;
    actor.movedFeet = (actor.movedFeet ?? 0) + walkPathCost(state, actor, action.path);
  } else if (action.type === "grapple-start") {
    const target = state.combatants.find((c) => c.id === action.targetId);
    if (target) {
      resolveGrappleStart(state, actor, target, rng, { initiatorHpBefore });
    }
    spendStandardAction(actor);
  } else if (action.type === "cast") {
    resolveSpell(state, actor, action, rng, { skipProvoke: true });
    spendStandardAction(actor);
  } else if (action.type === "use-item") {
    resolveItem(state, actor, action, rng);
    spendStandardAction(actor);
  } else if (action.type === "swap-weapon") {
    resolveSwap(state, actor, action);
  } else if (action.type === "stand-up") {
    if (canAct(actor) && actor.hp > 0) {
      removeCondition(actor, "prone");
      log(state, { type: "stand-up", actorId: actor.id, message: `${actor.name} se levanta.` });
    }
    spendStandUp(actor);
  }
  syncMoveFlag(actor);
}

function resumeAfterAoo(
  state: CombatState,
  rng: Rng,
  aooMode: AooMode,
): void {
  const pending = state.pendingAoo;
  if (!pending) return;
  const mover = state.combatants.find((c) => c.id === pending.moverId);
  if (!mover) {
    state.pendingAoo = undefined;
    return;
  }

  if (pending.remainingReactorIds.length > 0 && canAct(mover) && mover.hp > 0) {
    const result = provokeAoo(state, mover, pending.from, rng, pending.reason, {
      aooMode,
      interrupted: pending.interrupted,
      remainingPath: pending.remainingPath,
      remainingReactorIds: pending.remainingReactorIds,
      moveOpts: pending.moveOpts,
      movement:
        pending.reason === "saiu de quadrado ameaçado" ||
        pending.reason === "escalada em área ameaçada",
      initiatorHpBefore: pending.initiatorHpBefore,
    });
    if (result === "paused") return;
    if (result === "stopped") {
      state.pendingAoo = undefined;
      return;
    }
    if (result === "prone") {
      state.pendingAoo = undefined;
      spendInterruptedMove(state, mover, pending.interrupted, state.lastMove?.path);
      return;
    }
  } else {
    state.pendingAoo = undefined;
  }

  if (state.pendingAoo) state.pendingAoo = undefined;
  if (!canAct(mover) && mover.hp <= 0) return;
  if (state.status !== "active") return;
  if (hasCondition(mover, "prone") && (pending.remainingPath.length > 1 || pending.interrupted.type === "climb")) {
    spendInterruptedMove(state, mover, pending.interrupted, pending.remainingPath.slice(0, 1));
    return;
  }

  if (pending.remainingPath.length > 1) {
    const moveResult = executeMove(state, mover, pending.remainingPath, rng, pending.moveOpts, {
      aooMode,
      interrupted: pending.interrupted,
      resume: true,
    });
    if (moveResult === "prone") {
      spendInterruptedMove(state, mover, pending.interrupted, state.lastMove?.path);
      return;
    }
    if (moveResult !== "ok") return;
  }

  finishInterruptedAction(state, mover, pending.interrupted, rng, pending.initiatorHpBefore);
}

function applyPendingReaction(
  state: CombatState,
  action: CombatAction,
  rng: Rng,
  aooMode: AooMode,
): void {
  const pending = state.pendingAoo;
  if (!pending) throw new Error("Não há ataque de oportunidade pendente");
  if (action.actorId !== pending.reactorId) {
    throw new Error("Não é a vez deste combatente reagir");
  }
  if (action.type !== "aoo" && action.type !== "decline-aoo") {
    throw new Error("Há um ataque de oportunidade pendente");
  }
  const reactor = state.combatants.find((c) => c.id === pending.reactorId);
  const mover = state.combatants.find((c) => c.id === pending.moverId);
  if (!reactor || !mover) throw new Error("Combatente da reação não encontrado");

  if (action.type === "aoo") {
    if (action.targetId && action.targetId !== mover.id) {
      throw new Error("Alvo inválido");
    }
    if (!canMakeAoo(reactor, state)) throw new Error("Ataque de oportunidade indisponível");
    resolveOneAoo(state, reactor, mover, rng, pending.reason);
  } else {
    log(state, {
      type: "aoo-declined",
      actorId: reactor.id,
      targetId: mover.id,
      message: `${reactor.name} deixou passar o ataque de oportunidade.`,
    });
  }

  resumeAfterAoo(state, rng, aooMode);
}

export function applyAction(
  state: CombatState,
  action: CombatAction,
  options: ApplyActionOptions = {},
): CombatState {
  const previousOptions = activeActionOptions;
  activeActionOptions = options;
  try {
    return applyActionImpl(state, action, options);
  } finally {
    activeActionOptions = previousOptions;
  }
}

function applyActionImpl(
  state: CombatState,
  action: CombatAction,
  options: ApplyActionOptions = {},
): CombatState {
  const aooMode = options.aooMode ?? "auto";
  const next = cloneState(state);
  if (next.status !== "active") throw new Error("O combate já terminou");
  const rng = restoreRng(next.rngState);

  if (next.pendingAoo) {
    next.actionLog.push(action);
    applyPendingReaction(next, action, rng, aooMode);
    next.rngState = rng.state();
    checkEnd(next);
    if (next.status === "active" && !next.pendingAoo && !canAct(currentActor(next))) {
      advanceTurn(next, rng, false);
      next.rngState = rng.state();
    }
    return next;
  }

  const actor = currentActor(next);
  if (action.actorId !== actor.id) throw new Error("Não é o turno deste combatente");
  if (action.type === "face") {
    if (typeof action.facing !== "number" || !Number.isFinite(action.facing)) {
      throw new Error("Direção inválida");
    }
    if (!canAct(actor) && !hasCondition(actor, "disabled")) {
      throw new Error("Ação ilegal: face");
    }
    actor.facing = normalizeFacing(action.facing);
    next.actionLog.push(action);
    next.rngState = rng.state();
    return next;
  }
  const customMove =
    action.type === "move" && action.path && action.path.length >= 2
      ? validateCustomMoveAction(next, actor, action)
      : undefined;
  const legal = customMove ? [] : getLegalActions(next, actor.id);
  const match =
    customMove ??
    legal.find((candidate) => actionsEqual(candidate, action)) ??
    (validateCustomNaturalSequence(next, actor, action) ? action : undefined);
  if (!match && action.type !== "end-turn") {
    throw new Error(`Ação ilegal: ${action.type}`);
  }

  next.actionLog.push(action);
  const chosen = match ?? action;
  let paused = false;

  if (action.type === "end-turn") {
    advanceTurn(next, rng, true);
  } else if (action.type === "move" && chosen.path) {
    const result = executeMove(next, actor, chosen.path, rng, {}, {
      aooMode,
      interrupted: chosen,
    });
    if (result === "ok") spendWalk(next, actor, chosen.path);
    else if (result === "prone") spendInterruptedMove(next, actor, chosen, next.lastMove?.path);
    paused = result === "paused";
  } else if (action.type === "five-foot-step" && chosen.path) {
    const result = executeMove(next, actor, chosen.path, rng, { step: true }, {
      aooMode,
      interrupted: chosen,
    });
    if (result === "ok") {
      actor.fiveFootStepUsed = true;
      actor.usedMove = true;
    } else if (result === "prone") spendInterruptedMove(next, actor, chosen, next.lastMove?.path);
    paused = result === "paused";
  } else if (action.type === "climb") {
    const threatened = threatenedByEnemy(next, actor);
    if (threatened) {
      const result = provokeAoo(next, actor, actor.position, rng, "escalada em área ameaçada", {
        aooMode,
        interrupted: chosen,
        remainingPath: [],
        moveOpts: {},
        movement: true,
      });
      if (result === "paused") {
        paused = true;
      } else if (result === "ok" && canAct(actor) && !hasCondition(actor, "prone")) {
        resolveClimb(next, actor, chosen, rng);
      } else if (result === "prone") {
        spendInterruptedMove(next, actor, chosen);
      }
    } else {
      resolveClimb(next, actor, chosen, rng);
    }
  } else if (action.type === "withdraw" && chosen.path) {
    addCondition(actor, "withdrawing");
    const result = executeMove(next, actor, chosen.path, rng, { withdraw: true }, {
      aooMode,
      interrupted: chosen,
    });
    if (result === "ok") {
      actor.usedMove = true;
      actor.usedStandard = true;
      actor.movedFeet = (actor.movedFeet ?? 0) + walkPathCost(next, actor, chosen.path);
    } else if (result === "prone") spendInterruptedMove(next, actor, chosen, next.lastMove?.path);
    paused = result === "paused";
  } else if (action.type === "stand-up") {
    const threatened = threatenedByEnemy(next, actor);
    if (threatened) {
      const result = provokeAoo(next, actor, actor.position, rng, "levantar", {
        aooMode,
        interrupted: action,
        remainingPath: [],
        moveOpts: {},
      });
      if (result === "paused") paused = true;
      else if (result === "ok" && canAct(actor)) {
        removeCondition(actor, "prone");
        spendStandUp(actor);
        log(next, { type: "stand-up", actorId: actor.id, message: `${actor.name} se levanta.` });
      } else if (result === "prone" || result === "stopped") {
        spendStandUp(actor);
      }
    } else {
      removeCondition(actor, "prone");
      spendStandUp(actor);
      log(next, { type: "stand-up", actorId: actor.id, message: `${actor.name} se levanta.` });
    }
  } else if (action.type === "attack") {
    const target = next.combatants.find((c) => c.id === action.targetId);
    const attack = actor.attacks.find((a) => a.id === action.attackId) ?? actor.attacks[0];
    if (!target) throw new Error("Alvo inválido");
    const ranged = attack.kind === "ranged" || attack.kind === "ranged-touch";
    const finishAttack = () => {
      if (action.style === "manyshot") resolveManyshot(next, actor, target, attack, rng);
      else resolveAttack(next, actor, target, attack, rng, { skipProvoke: true, grabIntent: chosen.grabIntent });
      spendStandardAction(actor);
    };
    if (ranged && threatenedByEnemy(next, actor)) {
      const result = provokeAoo(
        next,
        actor,
        actor.position,
        rng,
        "ataque à distância em combate corpo a corpo",
        { aooMode, interrupted: chosen, remainingPath: [], moveOpts: {} },
      );
      if (result === "paused") paused = true;
      else if (result === "ok" && canAct(actor)) finishAttack();
    } else {
      finishAttack();
    }
  } else if (action.type === "full-attack") {
    const target = next.combatants.find((c) => c.id === chosen.targetId);
    const attack = actor.attacks.find((a) => a.id === chosen.attackId) ?? actor.attacks[0];
    if (!target && !chosen.sequence?.length) throw new Error("Alvo inválido");
    const ranged = attack ? attack.kind === "ranged" || attack.kind === "ranged-touch" : false;
    const finishFull = () => {
      resolveFullAttack(next, actor, target ?? actor, attack, rng, chosen.style, chosen);
      actor.usedFullRound = true;
      actor.usedStandard = true;
      actor.usedMove = true;
    };
    if (ranged && threatenedByEnemy(next, actor)) {
      const result = provokeAoo(
        next,
        actor,
        actor.position,
        rng,
        "ataque à distância em combate corpo a corpo",
        { aooMode, interrupted: chosen, remainingPath: [], moveOpts: {} },
      );
      if (result === "paused") paused = true;
      else if (result === "ok" && canAct(actor)) finishFull();
    } else {
      finishFull();
    }
  } else if (action.type === "grapple-start") {
    const target = next.combatants.find((c) => c.id === chosen.targetId);
    if (!target) throw new Error("Alvo inválido");
    const provokes = !hasFeat(actor, "improved-grapple");
    const hpBefore = actor.hp;
    if (
      provokes &&
      canMakeAoo(target, next) &&
      isCombatThreatenedBy(next, actor.position, actor.size, target.position, target.size, target.reachFeet)
    ) {
      const result = provokeAoo(next, actor, actor.position, rng, "tentativa de agarrar", {
        aooMode,
        interrupted: chosen,
        remainingPath: [],
        moveOpts: {},
        onlyReactorId: target.id,
        initiatorHpBefore: hpBefore,
      });
      if (result === "paused") {
        paused = true;
      } else if (result === "ok" && canAct(actor)) {
        resolveGrappleStart(next, actor, target, rng, { initiatorHpBefore: hpBefore });
        spendStandardAction(actor);
      } else if (result === "prone" || result === "stopped") {
        spendStandardAction(actor);
      }
    } else {
      resolveGrappleStart(next, actor, target, rng);
      spendStandardAction(actor);
    }
  } else if (action.type === "grapple-escape") {
    resolveGrappleEscape(next, actor, chosen, rng);
    spendStandardAction(actor);
  } else if (action.type === "grapple-damage") {
    resolveGrappleDamage(next, actor, chosen, rng);
    spendStandardAction(actor);
  } else if (action.type === "grapple-release") {
    resolveGrappleRelease(next, actor, chosen);
  } else if (action.type === "charge" && chosen.path) {
    const chargeTarget = next.combatants.find((c) => c.id === action.targetId);
    const result = executeMove(
      next,
      actor,
      chosen.path,
      rng,
      { charge: true, chargeTargetName: chargeTarget?.name },
      {
        aooMode,
        interrupted: chosen,
      },
    );
    if (result === "ok") {
      finishInterruptedAction(next, actor, action, rng);
    } else if (result === "prone") {
      spendInterruptedMove(next, actor, chosen, next.lastMove?.path);
    }
    paused = result === "paused";
  } else if (action.type === "total-defense") {
    addCondition(actor, "total-defense");
    spendStandardAction(actor);
    log(next, { type: "defend", actorId: actor.id, message: `${actor.name} assume defesa total.` });
  } else if (action.type === "rage") {
    beginRage(next, actor);
  } else if (action.type === "smite") {
    if (actor.smiteRemaining > 0 && !actor.smiteArmed) {
      actor.smiteRemaining -= 1;
      actor.smiteArmed = true;
      log(next, { type: "buff", actorId: actor.id, message: `${actor.name} prepara Destruir o Mal.` });
    }
  } else if (action.type === "lay-on-hands") {
    const target = next.combatants.find((c) => c.id === action.targetId);
    if (target && actor.layOnHands > 0) {
      const amount = Math.min(actor.layOnHands, Math.max(0, target.maxHp - target.hp));
      if (amount > 0) {
        actor.layOnHands -= amount;
        heal(target, amount);
        log(next, {
          type: "heal",
          actorId: actor.id,
          targetId: target.id,
          dice: [{ sides: 1, value: 1 }],
          bonus: amount - 1,
          total: amount,
          message: healText({ name: target.name, amount, hp: listedHp(target) }),
        });
      }
    }
    spendStandardAction(actor);
  } else if (action.type === "power-attack") {
    const amount = action.amount ?? 0;
    if (!hasFeat(actor, "power-attack") || amount < 0 || amount > actor.bab) {
      throw new Error("Ataque Poderoso inválido");
    }
    actor.powerAttack = amount;
    log(next, {
      type: "stance",
      actorId: actor.id,
      message:
        amount > 0
          ? `${actor.name} usa Ataque Poderoso (−${amount} ataque).`
          : `${actor.name} encerra o Ataque Poderoso.`,
    });
  } else if (action.type === "combat-expertise") {
    const amount = action.amount ?? 0;
    if (!hasFeat(actor, "combat-expertise") || amount < 0 || amount > stanceCap(actor.bab)) {
      throw new Error("Especialização em Combate inválida");
    }
    actor.combatExpertise = amount;
    log(next, {
      type: "stance",
      actorId: actor.id,
      message:
        amount > 0
          ? `${actor.name} usa Especialização em Combate (−${amount} ataque, +${amount} CA).`
          : `${actor.name} encerra a Especialização em Combate.`,
    });
  } else if (action.type === "cast") {
    if (isTacticsV2(next) && isGloballyGrappled(next, actor.id)) {
      resolveSpell(next, actor, action, rng, { skipProvoke: true });
      spendStandardAction(actor);
    } else if (action.defensive && threatenedByEnemy(next, actor)) {
      const spell = action.spellId ? getSpell(action.spellId) : null;
      if (!spell) throw new Error("Magia não informada");
      const dc = 15 + spell.level;
      const roll = rollD20(rng);
      const bonus = concentrationBonus(actor);
      const total = roll + bonus;
      log(next, {
        type: "concentration",
        actorId: actor.id,
        dice: [{ sides: 20, value: roll }],
        bonus,
        dc,
        total,
        message:
          total >= dc
            ? `${actor.name} conjura na defensiva (${total} contra CD ${dc}).`
            : `${actor.name} falha na Concentração (${total} contra CD ${dc}) e perde a magia.`,
      });
      if (total < dc) {
        spendSpell(actor, spell.id);
        spendStandardAction(actor);
      } else {
        resolveSpell(next, actor, action, rng, { skipProvoke: true });
        spendStandardAction(actor);
      }
    } else if (threatenedByEnemy(next, actor)) {
      const result = provokeAoo(next, actor, actor.position, rng, "conjuração", {
        aooMode,
        interrupted: action,
        remainingPath: [],
        moveOpts: {},
      });
      if (result === "paused") paused = true;
      else if (result === "ok" && canAct(actor)) {
        resolveSpell(next, actor, action, rng, { skipProvoke: true });
        spendStandardAction(actor);
      }
    } else {
      resolveSpell(next, actor, action, rng, { skipProvoke: true });
      spendStandardAction(actor);
    }
  } else if (action.type === "swap-weapon") {
    const cost = swapCost(actor, action.itemId, Boolean(action.drop), next.map);
    if (cost.provokes && threatenedByEnemy(next, actor)) {
      const result = provokeAoo(next, actor, actor.position, rng, action.drop ? "pegar arma" : "guardar arma", {
        aooMode,
        interrupted: action,
        remainingPath: [],
        moveOpts: {},
      });
      if (result === "paused") paused = true;
      else if (result === "ok" && canAct(actor)) resolveSwap(next, actor, action);
    } else {
      resolveSwap(next, actor, action);
    }
  } else if (action.type === "use-item") {
    if (threatenedByEnemy(next, actor)) {
      const result = provokeAoo(next, actor, actor.position, rng, "uso de item", {
        aooMode,
        interrupted: action,
        remainingPath: [],
        moveOpts: {},
      });
      if (result === "paused") paused = true;
      else if (result === "ok" && canAct(actor)) {
        resolveItem(next, actor, action, rng);
        spendStandardAction(actor);
      }
    } else {
      resolveItem(next, actor, action, rng);
      spendStandardAction(actor);
    }
  } else if (action.type === "stabilize") {
    const target = next.combatants.find((c) => c.id === action.targetId);
    if (target) {
      if (isChecksV3(next)) {
        const res = resolveHealStabilizeCheck(rng, actor, target, effectiveRulesVersion(next));
        if (res.stabilized) {
          removeCondition(target, "dying");
          addCondition(target, "stable");
        }
        log(next, {
          type: "stabilize",
          actorId: actor.id,
          targetId: target.id,
          dice: res.outcome.dice,
          bonus: res.bonus,
          dc: 15,
          total: res.total,
          modifiers: res.outcome.modifiers,
          check: res.outcome,
          message: res.stabilized
            ? `${actor.name} estabiliza ${target.name} (Cura ${res.total} contra CD 15).`
            : `${actor.name} falha ao estabilizar ${target.name} (Cura ${res.total} contra CD 15).`,
        });
      } else {
        removeCondition(target, "dying");
        addCondition(target, "stable");
        log(next, { type: "stabilize", targetId: target.id, message: `${target.name} foi estabilizado.` });
      }
    }
    spendStandardAction(actor);
  }

  if (!paused) syncMoveFlag(actor);

  const strenuous =
    action.type === "attack" ||
    action.type === "full-attack" ||
    action.type === "charge" ||
    action.type === "total-defense" ||
    action.type === "withdraw" ||
    action.type === "cast" ||
    action.type === "use-item" ||
    action.type === "stabilize" ||
    action.type === "grapple-start" ||
    action.type === "grapple-escape" ||
    action.type === "grapple-damage";
  if (!paused && hasCondition(actor, "disabled") && strenuous) {
    const hpBefore = actor.hp;
    actor.hp -= 1;
    if (actor.hp < 0) {
      addCondition(actor, "dying");
      addCondition(actor, "unconscious");
    }
    noteDown(next, actor, hpBefore);
  }

  next.rngState = rng.state();
  checkEnd(next);
  if (next.status === "active" && !paused && !next.pendingAoo && !canAct(currentActor(next))) {
    advanceTurn(next, rng, false);
    next.rngState = rng.state();
  }
  return next;
}

function sequenceEqual(a?: FullAttackSequenceStep[], b?: FullAttackSequenceStep[]): boolean {
  if (!a && !b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every(
    (step, i) =>
      step.slotId === b[i]!.slotId &&
      step.attackId === b[i]!.attackId &&
      step.targetId === b[i]!.targetId &&
      (step.grabIntent ?? "") === (b[i]!.grabIntent ?? ""),
  );
}

function actionsEqual(a: CombatAction, b: CombatAction): boolean {
  if (a.type !== b.type || a.actorId !== b.actorId) return false;
  if ((a.targetId ?? "") !== (b.targetId ?? "")) return false;
  if ((a.attackId ?? "") !== (b.attackId ?? "")) return false;
  if ((a.spellId ?? "") !== (b.spellId ?? "")) return false;
  if ((a.itemId ?? "") !== (b.itemId ?? "")) return false;
  if ((a.holdId ?? "") !== (b.holdId ?? "")) return false;
  if ((a.escapeMethod ?? "") !== (b.escapeMethod ?? "")) return false;
  if ((a.grabIntent ?? "") !== (b.grabIntent ?? "")) return false;
  if ((a.edgeId ?? "") !== (b.edgeId ?? "")) return false;
  if (Boolean(a.accelerated) !== Boolean(b.accelerated)) return false;
  if ((a.expectedRevision ?? "") !== (b.expectedRevision ?? "")) return false;
  if (!sequenceEqual(a.sequence, b.sequence)) return false;
  if (Boolean(a.drop) !== Boolean(b.drop)) return false;
  if ((a.style ?? "") !== (b.style ?? "")) return false;
  if (Boolean(a.defensive) !== Boolean(b.defensive)) return false;
  if ((a.amount ?? 0) !== (b.amount ?? 0) && (a.amount !== undefined || b.amount !== undefined)) return false;
  if (a.destination && b.destination) {
    return a.destination.x === b.destination.x && a.destination.y === b.destination.y;
  }
  if (a.path && b.path) {
    return (
      a.path.length === b.path.length &&
      a.path.every((p, i) => p.x === b.path![i].x && p.y === b.path![i].y)
    );
  }
  if (a.facing !== undefined || b.facing !== undefined) {
    return a.facing === b.facing;
  }
  return true;
}

export function replayCombat(input: {
  seed: number;
  party: Combatant[];
  monsters: Combatant[];
  map: ArenaMap;
  actions: CombatAction[];
  rulesVersion?: CombatRuleVersion;
  catalogRevision?: string;
  aiDifficulty?: AiDifficulty;
}): CombatState {
  let state = startCombat(input);
  for (const action of input.actions) {
    state = applyAction(state, action);
  }
  return state;
}

export function publicAc(
  c: Combatant,
  state?: CombatState,
  attackRange: "melee" | "ranged" = "melee",
): number {
  return combatantAc(c, null, c.flatFooted ? "flat" : "normal", 0, { state, attackRange });
}
