import { canAct, hasCondition, isOutOfFight } from "@/lib/rules/conditions";
import {
  applyAction,
  canChargeFrom,
  currentActor,
  getLegalActions,
  wouldFlank,
} from "@/lib/rules/combat/engine";
import { distanceFeet, pathCostFeet } from "@/lib/rules/grid";
import { getSpell } from "@/lib/rules/spells/catalog";
import type { CombatAction, CombatState, Combatant } from "@/lib/rules/types";

function expectedDamage(actor: Combatant): number {
  const attack = actor.attacks[0];
  if (!attack) return 3;
  const match = attack.damage.match(/(\d+)d(\d+)/);
  if (!match) return 4;
  return (Number(match[1]) * (Number(match[2]) + 1)) / 2;
}

type Cunning = "mindless" | "animal" | "simple" | "smart";

function cunning(actor: Combatant): Cunning {
  if (actor.intelligence <= 0) return "mindless";
  if (actor.intelligence <= 2) return "animal";
  if (actor.intelligence < 8) return "simple";
  return "smart";
}

function livingEnemies(state: CombatState, actor: Combatant): Combatant[] {
  const fighting = state.combatants.filter(
    (c) => c.team !== actor.team && !isOutOfFight(c) && c.hp >= 0,
  );
  if (fighting.length > 0) return fighting;
  return state.combatants.filter(
    (c) =>
      c.team !== actor.team &&
      c.hp > 0 &&
      !hasCondition(c, "dead") &&
      !hasCondition(c, "dying") &&
      !hasCondition(c, "stable"),
  );
}

function scoreAction(state: CombatState, actor: Combatant, action: CombatAction): number {
  const level = cunning(actor);
  const enemies = livingEnemies(state, actor);
  const weakest = [...enemies].sort((a, b) => a.hp - b.hp)[0];
  const closest = [...enemies].sort(
    (a, b) =>
      distanceFeet(actor.position, a.position) - distanceFeet(actor.position, b.position) ||
      a.hp - b.hp,
  )[0];
  const focus = level === "smart" ? weakest : closest;

  if (action.type === "stand-up") return 50;

  if (action.type === "cast" && action.spellId) {
    let spell;
    try {
      spell = getSpell(action.spellId);
    } catch {
      return 0;
    }
    if (spell.target === "enemy") {
      const target = enemies.find((e) => e.id === action.targetId);
      if (!target) return 0;
      if (action.spellId === "magic-missile") {
        return 40 + (focus && target.id === focus.id ? 8 : 0);
      }
      if (action.spellId === "sleep") {
        if (
          hasCondition(target, "sleeping") ||
          hasCondition(target, "unconscious") ||
          target.undead ||
          target.construct
        ) {
          return 0;
        }
        return 36;
      }
      return 20;
    }
    if (spell.target === "ally") {
      const ally = state.combatants.find(
        (c) =>
          c.id === action.targetId &&
          c.team === actor.team &&
          !hasCondition(c, "dead") &&
          c.hp > -10,
      );
      if (!ally) return 0;
    }
    return 20;
  }

  if (action.type === "attack" || action.type === "charge" || action.type === "full-attack") {
    const target = enemies.find((e) => e.id === action.targetId);
    if (!target) return 0;
    let score = 30 + expectedDamage(actor);
    if (level === "smart" && weakest && target.id === weakest.id) score += 10;
    if (level !== "smart" && closest && target.id === closest.id) score += 8;
    if (action.type === "charge") score += 4;
    if (
      (level === "animal" || level === "mindless") &&
      distanceFeet(actor.position, target.position) <= actor.reachFeet
    ) {
      score += 6;
    }
    if (level === "smart" && wouldFlank(state, actor, actor.position, target)) score += 4;
    return score;
  }

  if (action.type === "five-foot-step" && action.destination && focus) {
    if (actor.usedStandard) return 0;
    const before = distanceFeet(actor.position, focus.position);
    const after = distanceFeet(action.destination, focus.position);
    const setup =
      (level === "simple" || level === "smart") &&
      !canChargeFrom(state, actor, actor.position, focus) &&
      canChargeFrom(state, actor, action.destination, focus);
    const flank = level === "smart" && wouldFlank(state, actor, action.destination, focus);
    if (after >= before && !setup && !flank) return 3;
    let score = after <= actor.reachFeet ? 26 : 4;
    if (setup) score += 30;
    if (flank) score += 15;
    return score;
  }

  if (action.type === "withdraw" && action.destination && focus) {
    if (level === "mindless") return 0;
    const fleeing = actor.hp < actor.maxHp / 3;
    const before = distanceFeet(actor.position, focus.position);
    const after = distanceFeet(action.destination, focus.position);
    if (!fleeing || after <= before) return 0;
    return 22 + (level === "animal" ? 4 : 0);
  }

  if (action.type === "move" && action.destination && focus) {
    if (actor.usedStandard) return 0;
    const after = distanceFeet(action.destination, focus.position);
    const inReach = after <= actor.reachFeet;
    const cost = action.path ? pathCostFeet(action.path) : 0;
    let score = (inReach ? 22 : 12 - after / 5) - cost / 100;
    if (level === "animal" || level === "mindless") score += 4;
    if (level === "smart" && wouldFlank(state, actor, action.destination, focus)) score += 15;
    return score;
  }

  if (action.type === "total-defense") {
    if (level === "mindless") return 0;
    return actor.hp < actor.maxHp / 3 ? 14 : 2;
  }

  if (action.type === "end-turn") return 1;
  return 0;
}

export function chooseMonsterAction(state: CombatState): CombatAction {
  const actor = currentActor(state);
  const legal = getLegalActions(state, actor.id);
  if (legal.length === 0) return { type: "end-turn", actorId: actor.id };
  const scored = legal
    .map((action) => ({ action, score: scoreAction(state, actor, action) }))
    .sort((a, b) => b.score - a.score);
  const stand = scored.find((entry) => entry.action.type === "stand-up");
  if (stand) return stand.action;
  if (actor.intelligence <= 3) {
    const attack = scored.find(
      (entry) =>
        entry.score > 0 &&
        (entry.action.type === "full-attack" ||
          entry.action.type === "attack" ||
          entry.action.type === "charge"),
    );
    if (attack) return attack.action;
  }
  return scored[0]!.action;
}

export function stepMonsterAction(
  state: CombatState,
  options: { aooMode?: "auto" | "prompt" } = {},
): CombatState {
  if (state.status !== "active") return state;
  if (state.pendingAoo) return state;
  const actor = currentActor(state);
  if (actor.team !== "monsters" || !canAct(actor)) return state;
  const aooMode = options.aooMode ?? "auto";
  try {
    const action = chooseMonsterAction(state);
    let next = applyAction(state, action, { aooMode });
    if (next.pendingAoo || next.status !== "active") return next;
    if (action.type === "end-turn") return next;
    const still = currentActor(next);
    if (still.id !== actor.id) return next;
    const leftover = getLegalActions(next, actor.id).filter((a) => a.type !== "end-turn");
    if (leftover.length === 0) {
      next = applyAction(next, { type: "end-turn", actorId: actor.id }, { aooMode });
    }
    return next;
  } catch {
    if (state.status !== "active") return state;
    try {
      return applyAction(state, { type: "end-turn", actorId: actor.id }, { aooMode });
    } catch {
      return state;
    }
  }
}

export function playMonsterTurns(
  state: CombatState,
  limit = 40,
  options: { aooMode?: "auto" | "prompt" } = {},
): CombatState {
  let next = state;
  let steps = 0;
  while (next.status === "active" && steps < limit) {
    if (next.pendingAoo) break;
    const actor = currentActor(next);
    if (actor.team !== "monsters" || !canAct(actor)) break;
    const before = next;
    next = stepMonsterAction(next, options);
    if (next === before) break;
    steps += 1;
  }
  return next;
}
