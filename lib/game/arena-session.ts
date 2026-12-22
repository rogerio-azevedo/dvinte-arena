import { playMonsterTurns } from "@/lib/ai/tactics";
import { buildEncounter, partyStartPositions } from "@/lib/ai/encounter";
import { applyAction, currentActor, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { hasCondition } from "@/lib/rules/conditions";
import type { CharacterBuild, CombatAction, CombatState } from "@/lib/rules/types";
import { combatantFromBuild } from "./build-character";
import { awardXp } from "./progression";

export function startArenaCombat(input: {
  builds: CharacterBuild[];
  stage: number;
  seed: number;
  autoMonsters?: boolean;
}): { combat: CombatState; title: string } {
  const encounter = buildEncounter({
    partyLevels: input.builds.map((b) => b.level),
    stage: input.stage,
    seed: input.seed,
  });
  const spots = partyStartPositions(input.builds.length);
  const party = input.builds.map((build, index) =>
    combatantFromBuild(build, spots[index]),
  );
  let combat = startCombat({
    seed: input.seed,
    party,
    monsters: encounter.monsters,
    map: encounter.map,
  });
  if (
    input.autoMonsters !== false &&
    combat.status === "active" &&
    currentActor(combat).team === "monsters"
  ) {
    combat = playMonsterTurns(combat, 40, { aooMode: "prompt" });
  }
  return { combat, title: encounter.title };
}

export function applyPlayerAction(
  combat: CombatState,
  action: CombatAction,
  options?: { autoMonsters?: boolean },
): CombatState {
  let next = applyAction(combat, action, { aooMode: "prompt" });
  if (
    options?.autoMonsters !== false &&
    next.status === "active" &&
    !next.pendingAoo &&
    currentActor(next).team === "monsters"
  ) {
    next = playMonsterTurns(next, 40, { aooMode: "prompt" });
  }
  return next;
}

export const AOO_TIMEOUT_MS = 60_000;

export function expiredAooDecline(
  combat: CombatState,
  pendingSinceMs: number,
  nowMs: number,
): CombatAction | null {
  const pending = combat.pendingAoo;
  if (!pending || nowMs - pendingSinceMs < AOO_TIMEOUT_MS) return null;
  return { type: "decline-aoo", actorId: pending.reactorId };
}

export function expiredDisabledTurn(
  combat: CombatState,
  pendingSinceMs: number,
  nowMs: number,
): CombatAction | null {
  if (combat.status !== "active" || combat.pendingAoo) return null;
  if (nowMs - pendingSinceMs < AOO_TIMEOUT_MS) return null;
  const actor = currentActor(combat);
  if (actor.team !== "party" || !hasCondition(actor, "disabled")) return null;
  return { type: "end-turn", actorId: actor.id };
}

export const IDLE_END_TURN_MS = 5_000;

export function onlyEndTurnRemains(combat: CombatState, actorId: string): boolean {
  const legal = getLegalActions(combat, actorId);
  return legal.length > 0 && legal.every((action) => action.type === "end-turn" || action.type === "swap-weapon");
}

export function expiredIdleTurn(
  combat: CombatState,
  pendingSinceMs: number,
  nowMs: number,
): CombatAction | null {
  if (combat.status !== "active" || combat.pendingAoo) return null;
  if (nowMs - pendingSinceMs < IDLE_END_TURN_MS) return null;
  const actor = currentActor(combat);
  if (actor.team !== "party") return null;
  if (!onlyEndTurnRemains(combat, actor.id)) return null;
  return { type: "end-turn", actorId: actor.id };
}

export function settleVictory(
  builds: CharacterBuild[],
  combat: CombatState,
): CharacterBuild[] {
  if (combat.status !== "party_won") return builds;
  const monsters = combat.combatants.filter((c) => c.team === "monsters");
  const each = awardXp(builds, monsters);
  return each.map((build, index) => {
    const used = combat.combatants.find((combatant) => combatant.id === builds[index]?.id)?.usedItems ?? [];
    if (used.length === 0) return build;
    const bag = [...(build.bag ?? [])];
    for (const id of used) {
      const at = bag.indexOf(id);
      if (at >= 0) bag.splice(at, 1);
    }
    return { ...build, bag };
  });
}
