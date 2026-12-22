import { abilityModifier, SIZE_ORDER, sizeFootprintSquares } from "./character";
import { hasCondition } from "./conditions";
import {
  chebyshevSquares,
  coverBonus,
  distanceFeet,
  hasLineOfSight,
  inBounds,
  isFlanking,
  keyOf,
  neighbors,
  pathCostFeet,
  reachablePaths,
} from "./grid";
import { hasFeat } from "./combat/feats";
import type {
  ArenaMap,
  AttackKind,
  CombatState,
  Combatant,
  GridSize,
  Position,
  Size,
  TerrainEdge,
  TerrainEdgeMode,
  TerrainLayout,
  TerrainSolid,
  TerrainSurface,
  TerrainSurfaceKind,
} from "./types";

const VALID_SURFACE_KINDS: ReadonlySet<TerrainSurfaceKind> = new Set([
  "ground",
  "crate-top",
  "ledge",
  "stairs",
  "ramp",
]);

const VALID_EDGE_MODES: ReadonlySet<TerrainEdgeMode> = new Set([
  "walk",
  "stairs",
  "ramp",
  "climb",
]);

const VALID_SIZES: ReadonlySet<Size> = new Set(SIZE_ORDER);

const SIZE_VERTICAL_FEET: Record<Size, number> = {
  fine: 5,
  diminutive: 5,
  tiny: 5,
  small: 5,
  medium: 5,
  large: 10,
  huge: 15,
  gargantuan: 20,
  colossal: 30,
};

const SIZE_EYE_HEIGHT_FEET: Record<Size, number> = {
  fine: 2,
  diminutive: 2,
  tiny: 2,
  small: 3.5,
  medium: 4.5,
  large: 8.5,
  huge: 13,
  gargantuan: 18,
  colossal: 26,
};

const SIZE_BODY_HEIGHT_FEET: Record<Size, number> = {
  fine: 1.5,
  diminutive: 1.5,
  tiny: 1.5,
  small: 2,
  medium: 2.5,
  large: 5,
  huge: 7.5,
  gargantuan: 10,
  colossal: 15,
};

const EPS = 1e-6;

interface IndexedTerrain {
  surfaceByCell: Map<string, TerrainSurface>;
  solidsByCell: Map<string, TerrainSolid[]>;
  edgesByFrom: Map<string, TerrainEdge[]>;
  edgeById: Map<string, TerrainEdge>;
  blockedSurfaceCells: Set<string>;
}

const terrainIndexCache = new WeakMap<TerrainLayout, IndexedTerrain>();

function indexTerrain(layout: TerrainLayout): IndexedTerrain {
  const cached = terrainIndexCache.get(layout);
  if (cached) return cached;

  const surfaceByCell = new Map<string, TerrainSurface>();
  const blockedSurfaceCells = new Set<string>();
  for (const surface of layout.surfaces) {
    surfaceByCell.set(surface.cell, surface);
    if (surface.support === "blocked") {
      blockedSurfaceCells.add(surface.cell);
    }
  }

  const solidsByCell = new Map<string, TerrainSolid[]>();
  for (const solid of layout.solids) {
    const list = solidsByCell.get(solid.cell);
    if (list) list.push(solid);
    else solidsByCell.set(solid.cell, [solid]);
  }

  const edgesByFrom = new Map<string, TerrainEdge[]>();
  const edgeById = new Map<string, TerrainEdge>();
  for (const edge of layout.transitions) {
    edgeById.set(edge.id, edge);
    const list = edgesByFrom.get(edge.from);
    if (list) list.push(edge);
    else edgesByFrom.set(edge.from, [edge]);
  }

  const indexed: IndexedTerrain = {
    surfaceByCell,
    solidsByCell,
    edgesByFrom,
    edgeById,
    blockedSurfaceCells,
  };
  terrainIndexCache.set(layout, indexed);
  return indexed;
}

export function hasTerrain(map: Pick<ArenaMap, "terrainLayout">): map is ArenaMap & { terrainLayout: TerrainLayout } {
  return Boolean(map.terrainLayout);
}

export function parseCellKey(cell: string, grid?: GridSize): Position | null {
  if (typeof cell !== "string" || !/^\d+,\d+$/.test(cell)) return null;
  const [xStr, yStr] = cell.split(",");
  const x = Number(xStr);
  const y = Number(yStr);
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) return null;
  const pos = { x, y };
  if (grid && !inBounds(pos, grid)) return null;
  return pos;
}

export function validateTerrainLayout(map: ArenaMap): string[] {
  const layout = map.terrainLayout;
  if (!layout) return [];

  const errors: string[] = [];
  if (typeof layout !== "object") {
    return ["terrainLayout inválido"];
  }
  if (layout.version !== 1) {
    errors.push(`Versão de terrainLayout não suportada: ${String((layout as { version?: unknown }).version)}`);
  }
  if (typeof layout.revision !== "string" || layout.revision.trim().length === 0) {
    errors.push("terrainLayout.revision deve ser uma string não vazia");
  }
  if (!Array.isArray(layout.surfaces)) {
    errors.push("terrainLayout.surfaces deve ser um array");
  }
  if (!Array.isArray(layout.transitions)) {
    errors.push("terrainLayout.transitions deve ser um array");
  }
  if (!Array.isArray(layout.solids)) {
    errors.push("terrainLayout.solids deve ser um array");
  }
  if (errors.length > 0) return errors;

  const grid: GridSize = { width: map.width, height: map.height };
  const walls = new Set(map.walls);
  const surfaceMap = new Map<string, TerrainSurface>();

  for (const surface of layout.surfaces) {
    if (!surface || typeof surface !== "object") {
      errors.push("Superfície inválida em terrainLayout.surfaces");
      continue;
    }
    const pos = parseCellKey(surface.cell, grid);
    if (!pos) {
      errors.push(`Célula fora dos limites ou inválida em surface: ${String(surface.cell)}`);
      continue;
    }
    if (surfaceMap.has(surface.cell)) {
      errors.push(`Superfície duplicada para célula ${surface.cell}`);
      continue;
    }
    if (!Number.isInteger(surface.elevationFeet) || surface.elevationFeet < 0) {
      errors.push(`Elevação inválida em ${surface.cell}: ${String(surface.elevationFeet)}`);
    }
    if (!VALID_SURFACE_KINDS.has(surface.kind)) {
      errors.push(`Tipo de superfície inválido em ${surface.cell}: ${String(surface.kind)}`);
    }
    if (surface.support !== "walkable" && surface.support !== "blocked") {
      errors.push(`Suporte inválido em ${surface.cell}: ${String(surface.support)}`);
    }
    if (
      surface.maxFootprint !== undefined &&
      (!Number.isInteger(surface.maxFootprint) || surface.maxFootprint < 1)
    ) {
      errors.push(`maxFootprint inválido em ${surface.cell}: ${String(surface.maxFootprint)}`);
    }
    if (surface.support === "walkable" && walls.has(surface.cell)) {
      errors.push(`Célula ${surface.cell} não pode ser walkable e wall ao mesmo tempo`);
    }
    surfaceMap.set(surface.cell, surface);
  }

  for (const solid of layout.solids) {
    if (!solid || typeof solid !== "object") {
      errors.push("Volume sólido inválido em terrainLayout.solids");
      continue;
    }
    const pos = parseCellKey(solid.cell, grid);
    if (!pos) {
      errors.push(`Célula fora dos limites ou inválida em solid: ${String(solid.cell)}`);
      continue;
    }
    if (
      typeof solid.bottomFeet !== "number" ||
      !Number.isFinite(solid.bottomFeet) ||
      solid.bottomFeet < 0 ||
      typeof solid.topFeet !== "number" ||
      !Number.isFinite(solid.topFeet) ||
      solid.topFeet <= solid.bottomFeet
    ) {
      errors.push(`Altura inválida de sólido em ${solid.cell}`);
      continue;
    }
    const surf = surfaceMap.get(solid.cell);
    if (surf && surf.support === "walkable" && solid.topFeet > surf.elevationFeet) {
      errors.push(
        `Sólido em ${solid.cell} (topo ${solid.topFeet} pés) ultrapassa superfície caminhável (${surf.elevationFeet} pés)`,
      );
    }
    if (!surf && !walls.has(solid.cell)) {
      errors.push(
        `Sólido em ${solid.cell} exige superfície explícita (walkable no topo ou blocked)`,
      );
    }
  }

  const seenEdgeIds = new Set<string>();
  const seenTriples = new Set<string>();
  const isCellWalkable = (cell: string): boolean => {
    if (walls.has(cell)) return false;
    const surf = surfaceMap.get(cell);
    return surf ? surf.support === "walkable" : true;
  };

  for (const edge of layout.transitions) {
    if (!edge || typeof edge !== "object") {
      errors.push("Transição inválida em terrainLayout.transitions");
      continue;
    }
    if (typeof edge.id !== "string" || edge.id.trim().length === 0) {
      errors.push("Transição sem id válido");
      continue;
    }
    if (seenEdgeIds.has(edge.id)) {
      errors.push(`ID de transição duplicado: ${edge.id}`);
    }
    seenEdgeIds.add(edge.id);

    const fromPos = parseCellKey(edge.from, grid);
    const toPos = parseCellKey(edge.to, grid);
    if (!fromPos || !toPos) {
      errors.push(`Transição ${edge.id} com extremidade fora dos limites`);
      continue;
    }
    if (edge.from === edge.to) {
      errors.push(`Transição ${edge.id} tem origem igual ao destino`);
    }
    if (!VALID_EDGE_MODES.has(edge.mode)) {
      errors.push(`Modo inválido na transição ${edge.id}: ${String(edge.mode)}`);
    }
    if (!Number.isInteger(edge.traverseFeet) || edge.traverseFeet <= 0) {
      errors.push(`traverseFeet inválido na transição ${edge.id}`);
    }
    if (edge.mode === "climb") {
      if (typeof edge.dc !== "number" || !Number.isInteger(edge.dc) || edge.dc < 0) {
        errors.push(`Transição de escalada ${edge.id} exige dc inteiro >= 0`);
      }
    } else if (edge.dc !== undefined && (!Number.isInteger(edge.dc) || edge.dc < 0)) {
      errors.push(`dc inválido na transição ${edge.id}`);
    }
    if (edge.allowedSizes !== undefined) {
      if (
        !Array.isArray(edge.allowedSizes) ||
        edge.allowedSizes.length === 0 ||
        !edge.allowedSizes.every((size) => VALID_SIZES.has(size))
      ) {
        errors.push(`allowedSizes inválido na transição ${edge.id}`);
      }
    }
    if (!isCellWalkable(edge.from) || !isCellWalkable(edge.to)) {
      errors.push(`Transição ${edge.id} liga célula bloqueada (${edge.from} -> ${edge.to})`);
    }
    const dx = Math.abs(fromPos.x - toPos.x);
    const dy = Math.abs(fromPos.y - toPos.y);
    if (chebyshevSquares(fromPos, toPos) !== 1) {
      errors.push(`Transição ${edge.id} deve ligar células adjacentes (${edge.from} -> ${edge.to})`);
    } else if (edge.mode !== "walk" && dx + dy !== 1) {
      errors.push(`Transição ${edge.id} (${edge.mode}) deve ser ortogonal no MVP`);
    }
    const triple = `${edge.from}|${edge.to}|${edge.mode}`;
    if (seenTriples.has(triple)) {
      errors.push(`Transição duplicada para ${triple}`);
    }
    seenTriples.add(triple);
  }

  return errors;
}

export function surfaceAt(map: ArenaMap, pos: Position): TerrainSurface {
  const cell = keyOf(pos);
  if (map.terrainLayout) {
    const indexed = indexTerrain(map.terrainLayout);
    const declared = indexed.surfaceByCell.get(cell);
    if (declared) return declared;
  }
  const blocked = map.walls.includes(cell);
  return {
    cell,
    elevationFeet: 0,
    kind: "ground",
    support: blocked ? "blocked" : "walkable",
  };
}

export function elevationAt(map: ArenaMap, pos: Position): number {
  if (!map.terrainLayout) return 0;
  return surfaceAt(map, pos).elevationFeet;
}

export function solidTopAt(map: ArenaMap, pos: Position): number | null {
  const cell = keyOf(pos);
  if (map.walls.includes(cell)) return Number.POSITIVE_INFINITY;
  if (!map.terrainLayout) return null;
  const indexed = indexTerrain(map.terrainLayout);
  const solids = indexed.solidsByCell.get(cell);
  if (!solids || solids.length === 0) return null;
  let maxTop = -1;
  for (const solid of solids) {
    if (solid.topFeet > maxTop) maxTop = solid.topFeet;
  }
  return maxTop >= 0 ? maxTop : null;
}

export function edgesFrom(map: ArenaMap, pos: Position): TerrainEdge[] {
  if (!map.terrainLayout) return [];
  const indexed = indexTerrain(map.terrainLayout);
  return indexed.edgesByFrom.get(keyOf(pos)) ?? [];
}

export function findEdge(map: ArenaMap, edgeId: string): TerrainEdge | undefined {
  if (!map.terrainLayout) return undefined;
  return indexTerrain(map.terrainLayout).edgeById.get(edgeId);
}

export function footprintCells(anchor: Position, size: Size): Position[] {
  const span = sizeFootprintSquares(size);
  if (span <= 1) return [{ x: anchor.x, y: anchor.y }];
  const cells: Position[] = [];
  for (let dy = 0; dy < span; dy++) {
    for (let dx = 0; dx < span; dx++) {
      cells.push({ x: anchor.x + dx, y: anchor.y + dy });
    }
  }
  return cells;
}

export function footprintSupported(
  map: ArenaMap,
  anchor: Position,
  size: Size,
): boolean {
  const grid: GridSize = { width: map.width, height: map.height };
  if (!map.terrainLayout) {
    return inBounds(anchor, grid) && !map.walls.includes(keyOf(anchor));
  }
  const span = sizeFootprintSquares(size);
  const cells = footprintCells(anchor, size);
  const walls = new Set(map.walls);
  let baseElevation: number | null = null;
  for (const cell of cells) {
    if (!inBounds(cell, grid)) return false;
    const cellKey = keyOf(cell);
    if (walls.has(cellKey)) return false;
    const surface = surfaceAt(map, cell);
    if (surface.support !== "walkable") return false;
    if (surface.maxFootprint !== undefined && surface.maxFootprint < span) return false;
    if (baseElevation === null) {
      baseElevation = surface.elevationFeet;
    } else if (surface.elevationFeet !== baseElevation) {
      return false;
    }
  }
  return baseElevation !== null;
}

export function occupiedTerrainKeys(
  state: CombatState,
  exceptId?: string,
): Set<string> {
  const keys = new Set<string>(state.map.walls);
  if (state.map.terrainLayout) {
    const indexed = indexTerrain(state.map.terrainLayout);
    for (const blocked of indexed.blockedSurfaceCells) {
      keys.add(blocked);
    }
  }
  for (const combatant of state.combatants) {
    if (combatant.id === exceptId) continue;
    if (hasCondition(combatant, "dead") || combatant.hp <= -10) continue;
    if (state.map.terrainLayout) {
      for (const cell of footprintCells(combatant.position, combatant.size)) {
        keys.add(keyOf(cell));
      }
    } else {
      keys.add(keyOf(combatant.position));
    }
  }
  return keys;
}

export function canOccupyAnchor(
  state: CombatState,
  combatant: Pick<Combatant, "id" | "size">,
  anchor: Position,
  occupied?: Set<string>,
): boolean {
  if (!footprintSupported(state.map, anchor, combatant.size)) return false;
  const blocked = occupied ?? occupiedTerrainKeys(state, combatant.id);
  const cells = state.map.terrainLayout
    ? footprintCells(anchor, combatant.size)
    : [anchor];
  return cells.every((cell) => !blocked.has(keyOf(cell)));
}

export interface WalkStepResult {
  ok: true;
  feet: number;
  mode: TerrainEdgeMode;
  isDiagonal: boolean;
  explicit: boolean;
  edgeId?: string;
}

export function evaluateWalkStep(
  map: ArenaMap,
  from: Position,
  to: Position,
  size: Size,
  occupied: Set<string>,
): WalkStepResult | { ok: false } {
  const grid: GridSize = { width: map.width, height: map.height };
  if (!inBounds(to, grid)) return { ok: false };
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) !== 1) return { ok: false };
  const isDiagonal = dx !== 0 && dy !== 0;

  if (!map.terrainLayout) {
    if (occupied.has(keyOf(to))) return { ok: false };
    return { ok: true, feet: 5, mode: "walk", isDiagonal, explicit: false };
  }

  if (!footprintSupported(map, to, size)) return { ok: false };
  for (const cell of footprintCells(to, size)) {
    if (occupied.has(keyOf(cell))) return { ok: false };
  }

  const toKey = keyOf(to);
  const explicitWalk = edgesFrom(map, from).find(
    (edge) =>
      edge.to === toKey &&
      edge.mode !== "climb" &&
      (!edge.allowedSizes || edge.allowedSizes.includes(size)),
  );
  if (explicitWalk) {
    return {
      ok: true,
      feet: explicitWalk.traverseFeet,
      mode: explicitWalk.mode,
      isDiagonal,
      explicit: true,
      edgeId: explicitWalk.id,
    };
  }

  // Sem aresta explícita: só caminha horizontalmente no mesmo nível.
  const fromElev = elevationAt(map, from);
  const toElev = elevationAt(map, to);
  if (fromElev !== toElev) return { ok: false };

  // Proíbe cortar esquina de parede, célula bloqueada ou mudança de nível em diagonal.
  if (isDiagonal) {
    const cornerA = { x: from.x + dx, y: from.y };
    const cornerB = { x: from.x, y: from.y + dy };
    if (
      !footprintSupported(map, cornerA, size) ||
      !footprintSupported(map, cornerB, size) ||
      elevationAt(map, cornerA) !== fromElev ||
      elevationAt(map, cornerB) !== fromElev
    ) {
      return { ok: false };
    }
  }

  return { ok: true, feet: 5, mode: "walk", isDiagonal, explicit: false };
}

export function terrainPathCostFeet(
  map: ArenaMap,
  path: Position[],
  size: Size = "medium",
  startingDiagonals = 0,
): number {
  if (!map.terrainLayout) return pathCostFeet(path, startingDiagonals);
  if (path.length < 2) return 0;
  let total = 0;
  let diagonals = startingDiagonals;
  const emptyOccupied = new Set<string>();
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1]!;
    const to = path[i]!;
    const step = evaluateWalkStep(map, from, to, size, emptyOccupied);
    if (!step.ok) {
      throw new Error("Passo de movimento inválido no terreno");
    }
    if (step.explicit) {
      total += step.feet;
      if (step.isDiagonal) diagonals += 1;
    } else if (step.isDiagonal) {
      diagonals += 1;
      total += diagonals % 2 === 1 ? 5 : 10;
    } else {
      total += 5;
    }
  }
  return total;
}

export function isValidWalkPath(
  state: CombatState,
  actor: Pick<Combatant, "id" | "size">,
  path: Position[],
): boolean {
  if (path.length < 2) return false;
  const occupied = occupiedTerrainKeys(state, actor.id);
  for (let i = 1; i < path.length; i++) {
    const step = evaluateWalkStep(state.map, path[i - 1]!, path[i]!, actor.size, occupied);
    if (!step.ok) return false;
  }
  return true;
}

function pathLexKey(path: Position[]): string {
  return path.map(keyOf).join(">");
}

export function reachableTerrainPaths(
  state: CombatState,
  actor: Pick<Combatant, "id" | "position" | "size" | "diagonalsMoved">,
  maxFeet: number,
  startingDiagonals = actor.diagonalsMoved ?? 0,
): Map<string, Position[]> {
  const grid: GridSize = { width: state.map.width, height: state.map.height };
  if (!state.map.terrainLayout) {
    const blocked = occupiedTerrainKeys(state, actor.id);
    return reachablePaths(actor.position, grid, blocked, maxFeet, startingDiagonals);
  }

  const occupied = occupiedTerrainKeys(state, actor.id);
  interface Node {
    pos: Position;
    key: string;
    parity: 0 | 1;
    cost: number;
    path: Position[];
    lex: string;
  }

  const startKey = keyOf(actor.position);
  const startParity = (startingDiagonals % 2) as 0 | 1;
  const bestState = new Map<string, { cost: number; steps: number; lex: string }>();
  const bestCell = new Map<string, { cost: number; steps: number; lex: string; path: Position[] }>();
  const queue: Node[] = [
    {
      pos: actor.position,
      key: startKey,
      parity: startParity,
      cost: 0,
      path: [{ ...actor.position }],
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

      const nextCost = current.cost + stepCost;
      if (nextCost > maxFeet) continue;

      const nextKey = keyOf(next);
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

  const result = new Map<string, Position[]>();
  for (const [k, entry] of bestCell) {
    result.set(k, entry.path);
  }
  return result;
}

export function verticalSpaceFeet(size: Size): number {
  return SIZE_VERTICAL_FEET[size];
}

export function eyeHeightFeet(size: Size, prone = false): number {
  return prone ? 1.5 : SIZE_EYE_HEIGHT_FEET[size];
}

export function bodyHeightFeet(size: Size, prone = false): number {
  return prone ? 1.0 : SIZE_BODY_HEIGHT_FEET[size];
}

function dnd3dGridFeet(dx: number, dy: number, dz: number): number {
  const axes = [dx, dy, dz].sort((a, b) => b - a);
  const straight = axes[0]! - axes[1]!;
  const diag = axes[1]!;
  let feet = straight * 5;
  for (let i = 1; i <= diag; i++) {
    feet += i % 2 === 1 ? 5 : 10;
  }
  return feet;
}

export function verticalSquareGap(
  elevA: number,
  sizeA: Size,
  elevB: number,
  sizeB: Size,
): number {
  const topA = elevA + verticalSpaceFeet(sizeA);
  const topB = elevB + verticalSpaceFeet(sizeB);
  if (elevA < topB && elevB < topA) return 0;
  const gap = Math.max(elevB - topA, elevA - topB);
  return 1 + Math.ceil(gap / 5);
}

/**
 * Distância tática 3D no grid D&D 3.5 (diagonais 5/10).
 * Em mapas planos (sem terrainLayout), delega 100% para distanceFeet legado.
 */
export function terrainDistanceFeet(
  map: ArenaMap,
  posA: Position,
  sizeA: Size,
  posB: Position,
  sizeB: Size,
): number {
  if (!map.terrainLayout) return distanceFeet(posA, posB);

  const elevA = elevationAt(map, posA);
  const elevB = elevationAt(map, posB);
  const dz = verticalSquareGap(elevA, sizeA, elevB, sizeB);
  const cellsA = footprintCells(posA, sizeA);
  const cellsB = footprintCells(posB, sizeB);
  let best = Number.POSITIVE_INFINITY;
  for (const a of cellsA) {
    for (const b of cellsB) {
      const dist = dnd3dGridFeet(Math.abs(a.x - b.x), Math.abs(a.y - b.y), dz);
      if (dist < best) best = dist;
    }
  }
  return best;
}

export function combatDistanceFeet(
  state: Pick<CombatState, "map">,
  a: Pick<Combatant, "position" | "size">,
  b: Pick<Combatant, "position" | "size">,
): number {
  return terrainDistanceFeet(state.map, a.position, a.size, b.position, b.size);
}

interface RaySample {
  los: boolean;
  cover: number;
  meleeBlocked: boolean;
}

interface UnitVolume {
  cells: Set<string>;
  bottomFeet: number;
  topFeet: number;
}

function traceSingleCellRay(
  map: ArenaMap,
  fromCell: Position,
  toCell: Position,
  fromEyeZ: number,
  toEyeZ: number,
  fromBodyZ: number,
  toBodyZ: number,
  unitVolumes: UnitVolume[],
): RaySample {
  const grid: GridSize = { width: map.width, height: map.height };
  if (!inBounds(fromCell, grid) || !inBounds(toCell, grid)) {
    return { los: false, cover: 99, meleeBlocked: true };
  }
  const dx = toCell.x - fromCell.x;
  const dy = toCell.y - fromCell.y;
  if (dx === 0 && dy === 0) {
    return { los: true, cover: 0, meleeBlocked: false };
  }

  const x0 = fromCell.x + 0.5;
  const y0 = fromCell.y + 0.5;
  const tValues: number[] = [0, 1];
  if (dx !== 0) {
    const stepX = dx > 0 ? 1 : -1;
    const startBoundary = dx > 0 ? fromCell.x + 1 : fromCell.x;
    const count = Math.abs(dx);
    for (let i = 0; i < count; i++) {
      const x = startBoundary + stepX * i;
      const t = (x - x0) / dx;
      if (t > EPS && t < 1 - EPS) tValues.push(t);
    }
  }
  if (dy !== 0) {
    const stepY = dy > 0 ? 1 : -1;
    const startBoundary = dy > 0 ? fromCell.y + 1 : fromCell.y;
    const count = Math.abs(dy);
    for (let i = 0; i < count; i++) {
      const y = startBoundary + stepY * i;
      const t = (y - y0) / dy;
      if (t > EPS && t < 1 - EPS) tValues.push(t);
    }
  }
  tValues.sort((a, b) => a - b);

  // Agrupa t coincidentes (cruzamento exato de vértice/quina de grid).
  const breaks: number[] = [];
  for (const t of tValues) {
    if (breaks.length === 0 || t - breaks[breaks.length - 1]! > EPS) {
      breaks.push(t);
    }
  }

  const zEyeAt = (t: number) => fromEyeZ + (toEyeZ - fromEyeZ) * t;
  const zBodyAt = (t: number) => fromBodyZ + (toBodyZ - fromBodyZ) * t;
  const fromKey = keyOf(fromCell);
  const toKey = keyOf(toCell);

  let cover = 0;
  let meleeBlocked = false;

  // Verifica cruzamentos exatos de quina (onde o raio toca simultaneamente x inteiro e y inteiro).
  for (let i = 1; i < breaks.length - 1; i++) {
    const t = breaks[i]!;
    const px = x0 + dx * t;
    const py = y0 + dy * t;
    const onIntX = Math.abs(px - Math.round(px)) < 1e-5;
    const onIntY = Math.abs(py - Math.round(py)) < 1e-5;
    if (onIntX && onIntY) {
      const vx = Math.round(px);
      const vy = Math.round(py);
      const prevCell = { x: dx > 0 ? vx - 1 : vx, y: dy > 0 ? vy - 1 : vy };
      const sideA = { x: dx > 0 ? vx : vx - 1, y: prevCell.y };
      const sideB = { x: prevCell.x, y: dy > 0 ? vy : vy - 1 };
      const eyeZ = zEyeAt(t);
      const bodyZ = zBodyAt(t);
      const topA = inBounds(sideA, grid) ? solidTopAt(map, sideA) : Number.POSITIVE_INFINITY;
      const topB = inBounds(sideB, grid) ? solidTopAt(map, sideB) : Number.POSITIVE_INFINITY;

      const blocksEyeA = topA !== null && topA >= eyeZ - EPS;
      const blocksEyeB = topB !== null && topB >= eyeZ - EPS;
      const hardWallA = topA === Number.POSITIVE_INFINITY;
      const hardWallB = topB === Number.POSITIVE_INFINITY;

      if (hardWallA || hardWallB) {
        meleeBlocked = true;
      }
      if (blocksEyeA && blocksEyeB) {
        return { los: false, cover: 99, meleeBlocked: true };
      }
      const coversA = topA !== null && topA > bodyZ + EPS;
      const coversB = topB !== null && topB > bodyZ + EPS;
      if (blocksEyeA || blocksEyeB || coversA || coversB) {
        cover = Math.max(cover, 4);
      }
    }
  }

  // Verifica cada célula intermediária atravessada pelo segmento.
  for (let i = 0; i < breaks.length - 1; i++) {
    const t0 = breaks[i]!;
    const t1 = breaks[i + 1]!;
    const tMid = (t0 + t1) / 2;
    const cx = Math.floor(x0 + dx * tMid);
    const cy = Math.floor(y0 + dy * tMid);
    const cell = { x: cx, y: cy };
    const cellKey = keyOf(cell);
    if (cellKey === fromKey || cellKey === toKey) continue;
    if (!inBounds(cell, grid)) {
      return { los: false, cover: 99, meleeBlocked: true };
    }

    const eyeMin = Math.min(zEyeAt(t0), zEyeAt(t1));
    const bodyMin = Math.min(zBodyAt(t0), zBodyAt(t1));
    const bodyMid = zBodyAt(tMid);

    const solidTop = solidTopAt(map, cell);
    if (solidTop !== null) {
      if (solidTop >= eyeMin - EPS) {
        return { los: false, cover: 99, meleeBlocked: true };
      }
      if (solidTop > bodyMin + EPS) {
        cover = Math.max(cover, 4);
      }
    }

    for (const unit of unitVolumes) {
      if (!unit.cells.has(cellKey)) continue;
      if (bodyMid >= unit.bottomFeet - EPS && bodyMid <= unit.topFeet + EPS) {
        cover = Math.max(cover, 4);
      }
    }
  }

  return { los: true, cover, meleeBlocked };
}

function buildUnitVolumes(
  map: ArenaMap,
  intervening: Pick<Combatant, "position" | "size" | "conditions">[],
): UnitVolume[] {
  return intervening.map((unit) => {
    const elev = elevationAt(map, unit.position);
    const prone = unit.conditions.includes("prone");
    const height = prone ? 2 : verticalSpaceFeet(unit.size);
    return {
      cells: new Set(footprintCells(unit.position, unit.size).map(keyOf)),
      bottomFeet: elev,
      topFeet: elev + height,
    };
  });
}

export function traceTerrainRay(
  map: ArenaMap,
  fromPos: Position,
  fromSize: Size,
  toPos: Position,
  toSize: Size,
  opts: {
    fromProne?: boolean;
    toProne?: boolean;
    intervening?: Pick<Combatant, "position" | "size" | "conditions">[];
  } = {},
): RaySample {
  if (!map.terrainLayout) {
    const walls = new Set(map.walls);
    const grid = { width: map.width, height: map.height };
    const los = hasLineOfSight(fromPos, toPos, walls, grid);
    const occupied = (opts.intervening ?? []).map((u) => u.position);
    const cover = los ? coverBonus(fromPos, toPos, occupied, walls) : 99;
    return { los, cover, meleeBlocked: !los };
  }

  const fromElev = elevationAt(map, fromPos);
  const toElev = elevationAt(map, toPos);
  const fromEyeZ = fromElev + eyeHeightFeet(fromSize, opts.fromProne);
  const toEyeZ = toElev + eyeHeightFeet(toSize, opts.toProne);
  const fromBodyZ = fromElev + bodyHeightFeet(fromSize, opts.fromProne);
  const toBodyZ = toElev + bodyHeightFeet(toSize, opts.toProne);
  const unitVolumes = buildUnitVolumes(map, opts.intervening ?? []);

  const fromCells = footprintCells(fromPos, fromSize);
  const toCells = footprintCells(toPos, toSize);

  let best: RaySample = { los: false, cover: 99, meleeBlocked: true };
  for (const a of fromCells) {
    for (const b of toCells) {
      const sample = traceSingleCellRay(
        map,
        a,
        b,
        fromEyeZ,
        toEyeZ,
        fromBodyZ,
        toBodyZ,
        unitVolumes,
      );
      if (
        (sample.los && !best.los) ||
        (sample.los === best.los && sample.cover < best.cover) ||
        (sample.los === best.los &&
          sample.cover === best.cover &&
          !sample.meleeBlocked &&
          best.meleeBlocked)
      ) {
        best = sample;
      }
      if (best.los && best.cover === 0 && !best.meleeBlocked) return best;
    }
  }
  return best;
}

export function hasCombatLineOfSight(
  state: Pick<CombatState, "map">,
  fromPos: Position,
  toPos: Position,
  fromSize: Size = "medium",
  toSize: Size = "medium",
): boolean {
  if (!state.map.terrainLayout) {
    return hasLineOfSight(fromPos, toPos, new Set(state.map.walls), state.map);
  }
  return traceTerrainRay(state.map, fromPos, fromSize, toPos, toSize).los;
}

export function combatCoverBonus(
  state: CombatState,
  attacker: Pick<Combatant, "id" | "position" | "size" | "conditions">,
  target: Pick<Combatant, "id" | "position" | "size" | "conditions">,
  opts: { melee?: boolean } = {},
): number {
  const intervening = state.combatants.filter(
    (c) => c.id !== attacker.id && c.id !== target.id && !hasCondition(c, "dead"),
  );
  if (!state.map.terrainLayout) {
    return coverBonus(
      attacker.position,
      target.position,
      intervening.map((c) => c.position),
      new Set(state.map.walls),
    );
  }
  const sample = traceTerrainRay(
    state.map,
    attacker.position,
    attacker.size,
    target.position,
    target.size,
    {
      fromProne: attacker.conditions.includes("prone"),
      toProne: target.conditions.includes("prone"),
      intervening,
    },
  );
  if (!sample.los) return 99;
  if (opts.melee && sample.meleeBlocked) return 99;
  return sample.cover;
}

export function canMeleeReach(
  state: Pick<CombatState, "map">,
  attackerPos: Position,
  attackerSize: Size,
  reachFeet: number,
  targetPos: Position,
  targetSize: Size,
): boolean {
  if (!state.map.terrainLayout) {
    return distanceFeet(attackerPos, targetPos) <= reachFeet;
  }
  const dist = terrainDistanceFeet(state.map, attackerPos, attackerSize, targetPos, targetSize);
  if (dist > reachFeet) return false;
  if (attackerPos.x === targetPos.x && attackerPos.y === targetPos.y) return true;
  const ray = traceTerrainRay(state.map, attackerPos, attackerSize, targetPos, targetSize);
  return ray.los && !ray.meleeBlocked;
}

export function isCombatThreatenedBy(
  state: Pick<CombatState, "map">,
  targetPos: Position,
  targetSize: Size,
  attackerPos: Position,
  attackerSize: Size,
  reachFeet: number,
): boolean {
  if (attackerPos.x === targetPos.x && attackerPos.y === targetPos.y) return false;
  return canMeleeReach(state, attackerPos, attackerSize, reachFeet, targetPos, targetSize);
}

/**
 * Bônus de terreno elevado (+1 exclusivamente em ataques corpo a corpo legais).
 * Ataques à distância (ranged / ranged-touch) NÃO recebem +1.
 */
export function higherGroundMeleeBonus(
  map: ArenaMap,
  attackerPos: Position,
  targetPos: Position,
  attackKind: AttackKind,
): number {
  if (!map.terrainLayout) return 0;
  if (attackKind === "ranged" || attackKind === "ranged-touch") return 0;
  return elevationAt(map, attackerPos) > elevationAt(map, targetPos) ? 1 : 0;
}

export function isCombatFlanking(
  state: Pick<CombatState, "map">,
  attackerPos: Position,
  attackerSize: Size,
  attackerReach: number,
  allyPos: Position,
  allySize: Size,
  allyReach: number,
  targetPos: Position,
  targetSize: Size,
): boolean {
  if (!state.map.terrainLayout) {
    return isFlanking(attackerPos, allyPos, targetPos);
  }
  if (
    !canMeleeReach(state, attackerPos, attackerSize, attackerReach, targetPos, targetSize) ||
    !canMeleeReach(state, allyPos, allySize, allyReach, targetPos, targetSize)
  ) {
    return false;
  }
  const attackerCells = footprintCells(attackerPos, attackerSize);
  const allyCells = footprintCells(allyPos, allySize);
  const targetCells = footprintCells(targetPos, targetSize);
  for (const tCell of targetCells) {
    for (const aCell of attackerCells) {
      for (const bCell of allyCells) {
        if (isFlanking(aCell, bCell, tCell)) return true;
      }
    }
  }
  return false;
}

function effectiveStrScore(combatant: Combatant): number {
  let score = combatant.abilities.str + (combatant.abilityBonus?.str ?? 0);
  if (hasCondition(combatant, "fatigued")) score -= 2;
  if (hasCondition(combatant, "raging")) score += 4;
  return score;
}

/**
 * Modificador real de Escalar em combate:
 * Parte do total exato de summarizeBuild (combatant.climb, que já inclui graduação, FOR base,
 * raça, item, talento e penalidade de armadura/escudo) e aplica somente o delta dinâmico de FOR
 * em combate (ex.: Fúria, Força do Touro, Fadiga) sem duplicar penalidade de armadura.
 */
export function climbModifier(combatant: Combatant): number {
  const effectiveStrMod = abilityModifier(effectiveStrScore(combatant));
  if (typeof combatant.climb === "number" && Number.isFinite(combatant.climb)) {
    const baseStrMod = abilityModifier(combatant.abilities.str);
    return combatant.climb + (effectiveStrMod - baseStrMod);
  }
  const acp = combatant.armorCheckPenalty ?? 0;
  const athletic = hasFeat(combatant, "athletic") ? 2 : 0;
  const climbSpeedRacial = (combatant.climbSpeed ?? 0) > 0 ? 8 : 0;
  return effectiveStrMod + acp + athletic + climbSpeedRacial;
}

/**
 * Capacidade biológica/tática de usar arestas mode === "climb".
 * Animais quadrúpedes sem climbSpeed (ex.: lobos) não escalam faces verticais;
 * ainda podem usar rampas e escadarias caminháveis.
 */
export function canUseClimbEdge(
  combatant: Combatant,
  edge: TerrainEdge,
): boolean {
  if (edge.mode !== "climb") return false;
  // Reservado para V2 (paredes altas com 2 mãos livres).
  if (edge.requiresFreeHands) return false;
  if (edge.allowedSizes && !edge.allowedSizes.includes(combatant.size)) return false;
  if (combatant.canClimb === false) return false;
  if (combatant.canClimb === true) return true;
  if ((combatant.climbSpeed ?? 0) > 0) return true;
  if (combatant.kind === "pc") return true;
  const type = (combatant.creatureType ?? "").toLowerCase();
  return (
    type.includes("humanoid") ||
    type.includes("giant")
  );
}

/**
 * Custo de movimento em pés para escalar uma aresta curta:
 * - Criatura com climbSpeed natural: 1:1 (traverseFeet).
 * - Escalada normal (1/4 do deslocamento terrestre): traverseFeet × 4.
 * - Escalada acelerada (1/2 do deslocamento terrestre, −5 no teste): traverseFeet × 2.
 */
export function climbMovementCostFeet(
  edge: TerrainEdge,
  actor: Pick<Combatant, "climbSpeed">,
  accelerated: boolean,
): number {
  if ((actor.climbSpeed ?? 0) > 0) {
    return edge.traverseFeet;
  }
  return accelerated ? edge.traverseFeet * 2 : edge.traverseFeet * 4;
}

/**
 * Dano de queda D&D 3.5 SRD: 1d6 por cada 10 pés completos de queda, máximo 20d6.
 * Caixote de 4 pés ou patamar de 5 pés => 0d6 (sem dano fictício).
 */
export function climbFallDamageDice(fallHeightFeet: number): number {
  if (!Number.isFinite(fallHeightFeet) || fallHeightFeet < 10) return 0;
  return Math.min(20, Math.floor(fallHeightFeet / 10));
}

export function resolveClimbFall(
  map: ArenaMap,
  edge: TerrainEdge,
): { destination: Position; fallHeightFeet: number; diceCount: number } {
  const from = parseCellKey(edge.from, map)!;
  const to = parseCellKey(edge.to, map)!;
  const fromElev = elevationAt(map, from);
  const toElev = elevationAt(map, to);
  // Queda sempre ocorre a partir da altura já atingida (fromElev), nunca da altura pretendida na subida.
  if (fromElev > toElev) {
    const fallHeightFeet = fromElev - toElev;
    return {
      destination: to,
      fallHeightFeet,
      diceCount: climbFallDamageDice(fallHeightFeet),
    };
  }
  return {
    destination: from,
    fallHeightFeet: 0,
    diceCount: 0,
  };
}

export { pathLexKey };
