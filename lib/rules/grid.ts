import type { GridSize, Position } from "./types";

export function keyOf(pos: Position): string {
  return `${pos.x},${pos.y}`;
}

export function chebyshevSquares(a: Position, b: Position): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

export function distanceFeet(a: Position, b: Position): number {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  const diag = Math.min(dx, dy);
  const straight = Math.max(dx, dy) - diag;
  let feet = straight * 5;
  for (let i = 1; i <= diag; i++) {
    feet += i % 2 === 1 ? 5 : 10;
  }
  return feet;
}

export function inBounds(pos: Position, grid: GridSize): boolean {
  return pos.x >= 0 && pos.y >= 0 && pos.x < grid.width && pos.y < grid.height;
}

export function neighbors(pos: Position, grid: GridSize): Position[] {
  const result: Position[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const next = { x: pos.x + dx, y: pos.y + dy };
      if (inBounds(next, grid)) result.push(next);
    }
  }
  return result;
}

export function threatenedSquares(
  origin: Position,
  reachFeet: number,
  grid: GridSize,
): Position[] {
  const reachSquares = Math.max(1, Math.floor(reachFeet / 5));
  const result: Position[] = [];
  for (let y = origin.y - reachSquares; y <= origin.y + reachSquares; y++) {
    for (let x = origin.x - reachSquares; x <= origin.x + reachSquares; x++) {
      const pos = { x, y };
      if (!inBounds(pos, grid)) continue;
      if (pos.x === origin.x && pos.y === origin.y) continue;
      if (distanceFeet(origin, pos) <= reachFeet) result.push(pos);
    }
  }
  return result;
}

export function isThreatenedBy(
  target: Position,
  attacker: Position,
  reachFeet: number,
): boolean {
  if (target.x === attacker.x && target.y === attacker.y) return false;
  return distanceFeet(attacker, target) <= reachFeet;
}

function bresenham(a: Position, b: Position): Position[] {
  const points: Position[] = [];
  let x0 = a.x;
  let y0 = a.y;
  const x1 = b.x;
  const y1 = b.y;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  while (true) {
    points.push({ x: x0, y: y0 });
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }
  return points;
}

export function hasLineOfSight(
  from: Position,
  to: Position,
  walls: Set<string>,
  grid: GridSize,
): boolean {
  const line = bresenham(from, to);
  for (const point of line) {
    if (!inBounds(point, grid)) return false;
    if (point.x === from.x && point.y === from.y) continue;
    if (point.x === to.x && point.y === to.y) continue;
    if (walls.has(keyOf(point))) return false;
  }
  return true;
}

export function coverBonus(
  from: Position,
  to: Position,
  occupied: Position[],
  walls: Set<string>,
): number {
  const line = bresenham(from, to);
  const occupiedKeys = new Set(occupied.map(keyOf));
  for (const point of line) {
    if (point.x === from.x && point.y === from.y) continue;
    if (point.x === to.x && point.y === to.y) continue;
    if (walls.has(keyOf(point))) return 99;
    if (occupiedKeys.has(keyOf(point))) return 4;
  }
  return 0;
}

export function isFlanking(
  attacker: Position,
  ally: Position,
  target: Position,
): boolean {
  if (chebyshevSquares(attacker, target) > 1) return false;
  if (chebyshevSquares(ally, target) > 1) return false;
  const ax = attacker.x - target.x;
  const ay = attacker.y - target.y;
  const bx = ally.x - target.x;
  const by = ally.y - target.y;
  return ax === -bx && ay === -by && (ax !== 0 || ay !== 0);
}

export function linePath(from: Position, to: Position): Position[] | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return [{ ...from }];
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  if (dx % steps !== 0 || dy % steps !== 0) return null;
  const stepX = dx / steps;
  const stepY = dy / steps;
  const points: Position[] = [];
  for (let i = 0; i <= steps; i++) {
    points.push({ x: from.x + stepX * i, y: from.y + stepY * i });
  }
  return points;
}

export function countPathDiagonals(path: Position[]): number {
  if (path.length < 2) return 0;
  let diagonals = 0;
  for (let i = 1; i < path.length; i++) {
    const dx = Math.abs(path[i]!.x - path[i - 1]!.x);
    const dy = Math.abs(path[i]!.y - path[i - 1]!.y);
    if (dx === 1 && dy === 1) diagonals += 1;
  }
  return diagonals;
}

export function pathCostFeet(path: Position[], startingDiagonals = 0): number {
  if (path.length < 2) return 0;
  let total = 0;
  let diagonals = startingDiagonals;
  for (let i = 1; i < path.length; i++) {
    const dx = Math.abs(path[i].x - path[i - 1].x);
    const dy = Math.abs(path[i].y - path[i - 1].y);
    if (dx > 1 || dy > 1) {
      throw new Error("Passo de movimento inválido");
    }
    if (dx === 1 && dy === 1) {
      diagonals += 1;
      total += diagonals % 2 === 1 ? 5 : 10;
    } else {
      total += 5;
    }
  }
  return total;
}

export function findPath(
  start: Position,
  goal: Position,
  grid: GridSize,
  blocked: Set<string>,
  maxFeet: number,
  startingDiagonals = 0,
): Position[] | null {
  if (start.x === goal.x && start.y === goal.y) return [start];
  const goalKey = keyOf(goal);
  if (blocked.has(goalKey)) return null;
  return reachablePaths(start, grid, blocked, maxFeet, startingDiagonals).get(goalKey) ?? null;
}

export function reachablePaths(
  start: Position,
  grid: GridSize,
  blocked: Set<string>,
  maxFeet: number,
  startingDiagonals = 0,
): Map<string, Position[]> {
  const startKey = keyOf(start);
  const startParity = (startingDiagonals % 2) as 0 | 1;
  interface Node {
    pos: Position;
    key: string;
    parity: 0 | 1;
    cost: number;
    path: Position[];
    lex: string;
  }

  const bestState = new Map<string, { cost: number; steps: number; lex: string }>();
  const bestCell = new Map<string, { cost: number; steps: number; lex: string; path: Position[] }>();
  const queue: Node[] = [
    {
      pos: start,
      key: startKey,
      parity: startParity,
      cost: 0,
      path: [{ ...start }],
      lex: startKey,
    },
  ];
  bestState.set(`${startKey}:${startParity}`, { cost: 0, steps: 1, lex: startKey });

  while (queue.length > 0) {
    queue.sort(
      (a, b) =>
        a.cost - b.cost ||
        a.path.length - b.path.length ||
        a.lex.localeCompare(b.lex),
    );
    const current = queue.shift()!;
    const currentStateKey = `${current.key}:${current.parity}`;
    const recorded = bestState.get(currentStateKey);
    if (
      recorded &&
      (current.cost > recorded.cost ||
        (current.cost === recorded.cost && current.path.length > recorded.steps) ||
        (current.cost === recorded.cost &&
          current.path.length === recorded.steps &&
          current.lex > recorded.lex))
    ) {
      continue;
    }

    for (const next of neighbors(current.pos, grid)) {
      const nextKey = keyOf(next);
      if (blocked.has(nextKey)) continue;
      const isDiag = next.x !== current.pos.x && next.y !== current.pos.y;
      const stepCost = isDiag ? (current.parity === 0 ? 5 : 10) : 5;
      const nextCost = current.cost + stepCost;
      if (nextCost > maxFeet) continue;

      const nextParity: 0 | 1 = isDiag ? (current.parity === 0 ? 1 : 0) : current.parity;
      const nextPath = [...current.path, next];
      const nextLex = `${current.lex}>${nextKey}`;
      const stateKey = `${nextKey}:${nextParity}`;
      const prevState = bestState.get(stateKey);
      const betterForState =
        !prevState ||
        nextCost < prevState.cost ||
        (nextCost === prevState.cost && nextPath.length < prevState.steps) ||
        (nextCost === prevState.cost &&
          nextPath.length === prevState.steps &&
          nextLex < prevState.lex);
      if (!betterForState) continue;

      bestState.set(stateKey, { cost: nextCost, steps: nextPath.length, lex: nextLex });
      queue.push({
        pos: next,
        key: nextKey,
        parity: nextParity,
        cost: nextCost,
        path: nextPath,
        lex: nextLex,
      });

      if (nextKey !== startKey) {
        const prevCell = bestCell.get(nextKey);
        const betterForCell =
          !prevCell ||
          nextCost < prevCell.cost ||
          (nextCost === prevCell.cost && nextPath.length < prevCell.steps) ||
          (nextCost === prevCell.cost &&
            nextPath.length === prevCell.steps &&
            nextLex < prevCell.lex);
        if (betterForCell) {
          bestCell.set(nextKey, {
            cost: nextCost,
            steps: nextPath.length,
            lex: nextLex,
            path: nextPath,
          });
        }
      }
    }
  }

  const found = new Map<string, Position[]>();
  for (const [k, entry] of bestCell) {
    found.set(k, entry.path);
  }
  return found;
}
