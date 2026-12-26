import { keyOf } from "../grid";
import { elevationAt, longJumpLane } from "../terrain";
import { isDifficultTerrainCell } from "./monster-specials";
import type { CombatState, Combatant, TerrainEdge } from "../types";

/** Prova conservadora de corrida reta: últimos 20 pés consecutivos do último movimento
 * normal, no turno atual, na direção e altura do salto, sem terreno difícil. */
export function longJumpDc(state: CombatState, actor: Combatant, edge: TerrainEdge): number {
  const lane = longJumpLane(state.map, actor, edge);
  const move = state.lastMove;
  if (!lane || !move || move.actorId !== actor.id || move.tag ||
      move.runUpTurn !== `${state.round}:${state.turnIndex}` || (actor.movedFeet ?? 0) < 20) return 20;
  const previous = [...state.actionLog].reverse().find(a =>
    a.type !== "aoo" && a.type !== "decline-aoo" && a.type !== "long-jump");
  if (!previous || previous.type !== "move" || previous.actorId !== actor.id) return 20;
  const path = move.path.slice(-5);
  if (path.length !== 5 || keyOf(path[4]) !== edge.from) return 20;
  const dx = lane[1].x - lane[0].x, dy = lane[1].y - lane[0].y;
  for (let i = 0; i < path.length; i++) {
    if (elevationAt(state.map, path[i]) !== elevationAt(state.map, lane[0]) || isDifficultTerrainCell(state, path[i])) return 20;
    if (i && (path[i].x - path[i - 1].x !== dx || path[i].y - path[i - 1].y !== dy)) return 20;
  }
  return 10;
}
