import { keyOf, neighbors } from "../grid";
import {
  elevationAt,
  evaluateWalkStep,
  isCombatThreatenedBy,
  isPounceOverlapThreat,
  occupiedTerrainKeys,
  terrainPathCostFeet,
  roughTerrainAt,
} from "../terrain";
import type {
  CombatState,
  Combatant,
  FlightManeuverability,
  GridSize,
  Position,
  Position3D,
  Size,
} from "../types";
import { springMoveLeft } from "./feats";
import { isDifficultTerrainCell } from "./monster-specials";

export interface MovementThreatSpec {
  id: string;
  name: string;
  position: Position;
  elevationFeet?: number;
  size: Size;
  reachFeet: number;
  canReact: boolean;
  springExempt: boolean;
}

export interface FlightSquarePreview {
  destination: Position3D;
  flightPath: Position3D[];
  distanceFeet: number;
  remainingAfterFeet: number;
  spendsStandardAction: boolean;
  fromElevationFeet: number;
  toElevationFeet: number;
  relativeAltitudeFeet: number;
  groundedAtEnd: boolean;
  intent: "takeoff" | "fly" | "land" | "hover";
  maneuverability: FlightManeuverability;
  aooTriggers: MoveAooTrigger[];
  aooCount: number;
  minForwardWarningPt?: string;
}

export interface MoveAooTrigger {
  from: Position;
  to: Position;
  stepIndex: number;
  reactors: { id: string; name: string }[];
}

export interface MoveRouteOption {
  path: Position[];
  distanceFeet: number;
  remainingAfterFeet: number;
  moveActionRemainingAfterFeet: number;
  spendsStandardAction: boolean;
  aooTriggers: MoveAooTrigger[];
  aooCount: number;
  elevationDeltaFeet: number;
}

export interface MoveSquarePreview {
  mode: "move" | "step";
  destination: Position;
  /** Rota ativa a ser exibida e executada (segura por padrão, ou direta se o jogador preferir). */
  active: MoveRouteOption;
  /** Rota sugerida com menor risco de Ataque de Oportunidade. */
  safe: MoveRouteOption;
  /** Rota direta mais curta quando existe desvio seguro mais longo; null se a segura já for a mais curta. */
  directAlternative: MoveRouteOption | null;
  /** Verdadeiro quando o jogador optou pela rota direta arriscada. */
  usingDirect: boolean;
}

export interface CellRoutePair {
  safe: Position[];
  direct: Position[];
}

interface FrontierEntry {
  aoo: number;
  cost: number;
  steps: number;
  lex: string;
  path: Position[];
}

function popcount32(value: number): number {
  let v = value | 0;
  let count = 0;
  while (v !== 0) {
    v &= v - 1;
    count += 1;
  }
  return count;
}

function hasAnyBit(words: number[]): boolean {
  for (let i = 0; i < words.length; i++) {
    if (words[i] !== 0) return true;
  }
  return false;
}

function leavesAnyThreat(fromLeave: number[], toLeave: number[]): boolean {
  for (let i = 0; i < fromLeave.length; i++) {
    if ((fromLeave[i]! & ~toLeave[i]!) !== 0) return true;
  }
  return false;
}

function countAndMergeNewReactors(
  fromReact: number[],
  triggered: number[],
): { added: number; next: number[] } {
  let added = 0;
  let next: number[] | null = null;
  for (let i = 0; i < fromReact.length; i++) {
    const fresh = fromReact[i]! & ~triggered[i]!;
    if (fresh !== 0) {
      added += popcount32(fresh);
      if (!next) next = triggered.slice();
      next[i] = triggered[i]! | fresh;
    }
  }
  return { added, next: next ?? triggered };
}

function isDominatedBy(
  candidate: { aoo: number; cost: number; steps: number; lex: string },
  existing: FrontierEntry,
): boolean {
  if (existing.aoo < candidate.aoo && existing.cost <= candidate.cost) return true;
  if (existing.aoo === candidate.aoo && existing.cost < candidate.cost) return true;
  if (existing.aoo === candidate.aoo && existing.cost === candidate.cost) {
    return (
      existing.steps < candidate.steps ||
      (existing.steps === candidate.steps && existing.lex <= candidate.lex)
    );
  }
  return false;
}

function dominates(
  a: { aoo: number; cost: number; steps: number; lex: string },
  b: FrontierEntry,
): boolean {
  if (a.aoo < b.aoo && a.cost <= b.cost) return true;
  if (a.aoo === b.aoo && a.cost < b.cost) return true;
  if (a.aoo === b.aoo && a.cost === b.cost) {
    return a.steps < b.steps || (a.steps === b.steps && a.lex < b.lex);
  }
  return false;
}

function betterSafe(a: FrontierEntry, b: FrontierEntry): boolean {
  return (
    a.aoo < b.aoo ||
    (a.aoo === b.aoo && a.cost < b.cost) ||
    (a.aoo === b.aoo && a.cost === b.cost && a.steps < b.steps) ||
    (a.aoo === b.aoo && a.cost === b.cost && a.steps === b.steps && a.lex < b.lex)
  );
}

function betterDirect(a: FrontierEntry, b: FrontierEntry): boolean {
  return (
    a.cost < b.cost ||
    (a.cost === b.cost && a.aoo < b.aoo) ||
    (a.cost === b.cost && a.aoo === b.aoo && a.steps < b.steps) ||
    (a.cost === b.cost && a.aoo === b.aoo && a.steps === b.steps && a.lex < b.lex)
  );
}

/**
 * Calcula para cada quadrado alcançável tanto a rota mais segura (menor nº de AoOs,
 * desempatando por menor distância) quanto a rota direta mais curta (menor distância,
 * desempatando por menor nº de AoOs).
 *
 * Usa fronteira de Pareto em (aoo, cost) sobre (célula, paridade diagonal), garantindo
 * 100% de completude: destinos alcançáveis apenas via rota arriscada nunca são ocultados.
 */
export function computeReachableMoveRoutes(
  state: CombatState,
  actor: Pick<Combatant, "id" | "position" | "size" | "diagonalsMoved">,
  maxFeet: number,
  threats: MovementThreatSpec[],
  options: {
    startingDiagonals?: number;
    avoidAoo?: boolean;
    firstStepSafe?: boolean;
  } = {},
): Map<string, CellRoutePair> {
  const result = new Map<string, CellRoutePair>();
  if (maxFeet < 5) return result;

  const grid: GridSize = { width: state.map.width, height: state.map.height };
  const occupied = occupiedTerrainKeys(state, actor.id);
  const startKey = keyOf(actor.position);
  const startingDiagonals = options.startingDiagonals ?? actor.diagonalsMoved ?? 0;
  const startParity = (startingDiagonals % 2) as 0 | 1;
  const activeThreats = options.avoidAoo !== false && threats.some((t) => t.canReact) ? threats : [];
  const wordCount = Math.max(1, Math.ceil(activeThreats.length / 30));

  const threatCache = new Map<string, { leaveMask: number[]; reactMask: number[]; hasLeave: boolean }>();
  const threatAt = (pos: Position): { leaveMask: number[]; reactMask: number[]; hasLeave: boolean } => {
    const k = keyOf(pos);
    const cached = threatCache.get(k);
    if (cached) return cached;
    const leaveMask = new Array<number>(wordCount).fill(0);
    const reactMask = new Array<number>(wordCount).fill(0);
    for (let i = 0; i < activeThreats.length; i++) {
      const enemy = activeThreats[i]!;
      if (
        !isCombatThreatenedBy(
          state,
          pos,
          actor.size,
          enemy.position,
          enemy.size,
          enemy.reachFeet,
          elevationAt(state.map, pos),
          enemy.elevationFeet ?? elevationAt(state.map, enemy.position),
        )
      ) {
        continue;
      }
      const word = Math.floor(i / 30);
      const bit = 1 << (i % 30);
      if (!enemy.springExempt) leaveMask[word] |= bit;
      if (enemy.canReact) reactMask[word] |= bit;
    }
    const info = { leaveMask, reactMask, hasLeave: hasAnyBit(leaveMask) };
    threatCache.set(k, info);
    return info;
  };

  interface QueueNode {
    pos: Position;
    key: string;
    parity: 0 | 1;
    aoo: number;
    triggeredMask: number[];
    cost: number;
    steps: number;
    lex: string;
    path: Position[];
  }

  const frontierByState = new Map<string, FrontierEntry[]>();
  const bestSafeByCell = new Map<string, FrontierEntry>();
  const bestDirectByCell = new Map<string, FrontierEntry>();

  const startEntry: FrontierEntry = {
    aoo: 0,
    cost: 0,
    steps: 1,
    lex: startKey,
    path: [{ ...actor.position }],
  };
  frontierByState.set(`${startKey}:${startParity}`, [startEntry]);

  const queue: QueueNode[] = [
    {
      pos: actor.position,
      key: startKey,
      parity: startParity,
      aoo: 0,
      triggeredMask: new Array<number>(wordCount).fill(0),
      cost: 0,
      steps: 1,
      lex: startKey,
      path: [{ ...actor.position }],
    },
  ];

  while (queue.length > 0) {
    queue.sort(
      (a, b) =>
        a.cost - b.cost ||
        a.aoo - b.aoo ||
        a.steps - b.steps ||
        a.lex.localeCompare(b.lex),
    );
    const current = queue.shift()!;
    const currentFrontier = frontierByState.get(`${current.key}:${current.parity}`);
    if (
      !currentFrontier ||
      !currentFrontier.some(
        (entry) =>
          entry.aoo === current.aoo &&
          entry.cost === current.cost &&
          entry.steps === current.steps &&
          entry.lex === current.lex,
      )
    ) {
      continue;
    }

    const fromThreat = activeThreats.length > 0 ? threatAt(current.pos) : null;
    const adj = neighbors(current.pos, grid);
    adj.sort((a, b) => keyOf(a).localeCompare(keyOf(b)));

    for (const next of adj) {
      const step = evaluateWalkStep(state.map, current.pos, next, actor.size, occupied);
      if (!step.ok) continue;

      let stepCost: number;
      let nextParity: 0 | 1 = current.parity;
      if (step.explicit) {
        stepCost = step.feet;
        if (step.isDiagonal) nextParity = current.parity === 0 ? 1 : 0;
      } else if (step.isDiagonal) {
        stepCost = current.parity === 0 ? 5 : 10;
        nextParity = current.parity === 0 ? 1 : 0;
      } else {
        stepCost = 5;
      }
      if (roughTerrainAt(state.map, next, actor.size) || isDifficultTerrainCell(state, next)) {
        stepCost *= 2;
      }

      const nextCost = current.cost + stepCost;
      if (nextCost > maxFeet) continue;

      let addedAoo = 0;
      let nextTriggered = current.triggeredMask;
      const skipFirstStepAoo = Boolean(options.firstStepSafe && current.steps === 1);
      if (fromThreat && !skipFirstStepAoo) {
        const ordinaryLeave=fromThreat.hasLeave&&leavesAnyThreat(fromThreat.leaveMask,threatAt(next).leaveMask);
        const leaseIndex=activeThreats.findIndex(enemy=>!enemy.springExempt&&enemy.canReact&&
          isPounceOverlapThreat(state,actor.id,enemy.id,current.pos,enemy.position,enemy.reachFeet,elevationAt(state.map,current.pos),enemy.elevationFeet));
        if(ordinaryLeave||leaseIndex>=0){
          const reactMask=ordinaryLeave?[...fromThreat.reactMask]:new Array<number>(wordCount).fill(0);
          if(leaseIndex>=0)reactMask[Math.floor(leaseIndex/30)]!|=1<<(leaseIndex%30);
          const merged=countAndMergeNewReactors(reactMask,current.triggeredMask);
          addedAoo=merged.added;nextTriggered=merged.next;
        }
      }

      const nextAoo = current.aoo + addedAoo;
      const nextKey = keyOf(next);
      const nextSteps = current.steps + 1;
      const nextLex = `${current.lex}>${nextKey}`;
      const stateKey = `${nextKey}:${nextParity}`;
      const existing = frontierByState.get(stateKey) ?? [];
      const candidateMeta = { aoo: nextAoo, cost: nextCost, steps: nextSteps, lex: nextLex };

      if (existing.some((entry) => isDominatedBy(candidateMeta, entry))) {
        continue;
      }

      const nextPath = [...current.path, next];
      const entry: FrontierEntry = {
        aoo: nextAoo,
        cost: nextCost,
        steps: nextSteps,
        lex: nextLex,
        path: nextPath,
      };

      const filtered = existing.filter((old) => !dominates(candidateMeta, old));
      filtered.push(entry);
      frontierByState.set(stateKey, filtered);

      queue.push({
        pos: next,
        key: nextKey,
        parity: nextParity,
        aoo: nextAoo,
        triggeredMask: nextTriggered,
        cost: nextCost,
        steps: nextSteps,
        lex: nextLex,
        path: nextPath,
      });

      if (nextKey !== startKey) {
        const prevSafe = bestSafeByCell.get(nextKey);
        if (!prevSafe || betterSafe(entry, prevSafe)) {
          bestSafeByCell.set(nextKey, entry);
        }
        const prevDirect = bestDirectByCell.get(nextKey);
        if (!prevDirect || betterDirect(entry, prevDirect)) {
          bestDirectByCell.set(nextKey, entry);
        }
      }
    }
  }

  for (const [k, safeEntry] of bestSafeByCell) {
    const directEntry = bestDirectByCell.get(k) ?? safeEntry;
    result.set(k, { safe: safeEntry.path, direct: directEntry.path });
  }
  return result;
}

/** Simula exatamente os gatilhos de AoO de movimento de um caminho, espelhando executeMove. */
export function analyzeMovePathAoo(
  state: CombatState,
  actor: Pick<Combatant, "id" | "size">,
  path: Position[],
  threats: MovementThreatSpec[],
  opts: { step?: boolean; withdraw?: boolean } = {},
): MoveAooTrigger[] {
  if (opts.step || path.length < 2 || threats.length === 0) return [];
  const triggers: MoveAooTrigger[] = [];
  const triggeredIds = new Set<string>();

  for (let i = 1; i < path.length; i++) {
    if (opts.withdraw && i === 1) continue;
    const from = path[i - 1]!;
    const to = path[i]!;
    const leavesThreat = threats.some(
      (enemy) =>
        !enemy.springExempt &&
        isCombatThreatenedBy(
          state,
          from,
          actor.size,
          enemy.position,
          enemy.size,
          enemy.reachFeet,
          elevationAt(state.map, from),
          enemy.elevationFeet ?? elevationAt(state.map, enemy.position),
        ) &&
        !isCombatThreatenedBy(
          state,
          to,
          actor.size,
          enemy.position,
          enemy.size,
          enemy.reachFeet,
          elevationAt(state.map, to),
          enemy.elevationFeet ?? elevationAt(state.map, enemy.position),
        ),
    );
    const leaseReactor=threats.find(enemy=>!enemy.springExempt&&isPounceOverlapThreat(state,actor.id,enemy.id,from,enemy.position,enemy.reachFeet,elevationAt(state.map,from),enemy.elevationFeet));
    if (!leavesThreat&&!leaseReactor) continue;

    const reactors: { id: string; name: string }[] = [];
    for (const enemy of threats) {
      if (!enemy.canReact || triggeredIds.has(enemy.id) || (!leavesThreat&&enemy.id!==leaseReactor?.id)) continue;
      if (
        enemy.id!==leaseReactor?.id&&!isCombatThreatenedBy(
          state,
          from,
          actor.size,
          enemy.position,
          enemy.size,
          enemy.reachFeet,
          elevationAt(state.map, from),
          enemy.elevationFeet ?? elevationAt(state.map, enemy.position),
        )
      ) {
        continue;
      }
      triggeredIds.add(enemy.id);
      reactors.push({ id: enemy.id, name: enemy.name });
    }
    if (reactors.length > 0) {
      triggers.push({
        from: { ...from },
        to: { ...to },
        stepIndex: i,
        reactors,
      });
    }
  }
  return triggers;
}

/** Simula exatamente os gatilhos de AoO 3D de um trajeto aéreo, espelhando executeFlightMove. */
export function analyzeFlightPathAoo(
  state: CombatState,
  actor: Pick<Combatant, "id" | "size">,
  flightPath: readonly Position3D[],
  threats: MovementThreatSpec[],
): MoveAooTrigger[] {
  if (flightPath.length < 2 || threats.length === 0) return [];
  const triggers: MoveAooTrigger[] = [];
  const triggeredIds = new Set<string>();

  for (let i = 1; i < flightPath.length; i++) {
    const from = flightPath[i - 1]!;
    const to = flightPath[i]!;
    const leavesThreat = threats.some(
      (enemy) =>
        !enemy.springExempt &&
        isCombatThreatenedBy(
          state,
          from,
          actor.size,
          enemy.position,
          enemy.size,
          enemy.reachFeet,
          from.elevationFeet,
          enemy.elevationFeet ?? elevationAt(state.map, enemy.position),
        ) &&
        !isCombatThreatenedBy(
          state,
          to,
          actor.size,
          enemy.position,
          enemy.size,
          enemy.reachFeet,
          to.elevationFeet,
          enemy.elevationFeet ?? elevationAt(state.map, enemy.position),
        ),
    );
    if (!leavesThreat) continue;

    const reactors: { id: string; name: string }[] = [];
    for (const enemy of threats) {
      if (!enemy.canReact || triggeredIds.has(enemy.id)) continue;
      if (
        !isCombatThreatenedBy(
          state,
          from,
          actor.size,
          enemy.position,
          enemy.size,
          enemy.reachFeet,
          from.elevationFeet,
          enemy.elevationFeet ?? elevationAt(state.map, enemy.position),
        )
      ) {
        continue;
      }
      triggeredIds.add(enemy.id);
      reactors.push({ id: enemy.id, name: enemy.name });
    }
    if (reactors.length > 0) {
      triggers.push({
        from: { x: from.x, y: from.y },
        to: { x: to.x, y: to.y },
        stepIndex: i,
        reactors,
      });
    }
  }
  return triggers;
}

export function buildMoveRouteOption(
  state: CombatState,
  actor: Combatant,
  path: Position[],
  threats: MovementThreatSpec[],
  mode: "move" | "step",
): MoveRouteOption {
  const dest = path[path.length - 1] ?? actor.position;
  const elevationDeltaFeet = elevationAt(state.map, dest) - elevationAt(state.map, actor.position);

  if (mode === "step") {
    return {
      path: path.map((p) => ({ ...p })),
      distanceFeet: 5,
      remainingAfterFeet: 0,
      moveActionRemainingAfterFeet: 0,
      spendsStandardAction: false,
      aooTriggers: [],
      aooCount: 0,
      elevationDeltaFeet,
    };
  }

  const distanceFeet = terrainPathCostFeet(state.map, path, actor.size, actor.diagonalsMoved ?? 0);
  const nextMoved = (actor.movedFeet ?? 0) + distanceFeet;
  const spendsStandardAction = !actor.usedStandard && nextMoved > actor.speed;

  let remainingAfterFeet: number;
  if (actor.usedStandard) {
    if (actor.springTargetId) {
      remainingAfterFeet = Math.max(0, springMoveLeft({ ...actor, movedFeet: nextMoved }));
    } else if (actor.moveLockedAfterStandard) {
      remainingAfterFeet = 0;
    } else if (actor.standardSpentByMove) {
      remainingAfterFeet = Math.max(0, actor.speed * 2 - nextMoved);
    } else {
      remainingAfterFeet = Math.max(0, actor.speed - nextMoved);
    }
  } else {
    remainingAfterFeet = Math.max(0, actor.speed * 2 - nextMoved);
  }

  const moveActionRemainingAfterFeet =
    actor.usedStandard || spendsStandardAction
      ? remainingAfterFeet
      : Math.max(0, actor.speed - nextMoved);

  const aooTriggers = analyzeMovePathAoo(state, actor, path, threats);
  const aooCount = aooTriggers.reduce((sum, item) => sum + item.reactors.length, 0);

  return {
    path: path.map((p) => ({ ...p })),
    distanceFeet,
    remainingAfterFeet,
    moveActionRemainingAfterFeet,
    spendsStandardAction,
    aooTriggers,
    aooCount,
    elevationDeltaFeet,
  };
}
