import {weaponAlignmentNegativeLevels} from "./negative-levels";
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
import { effectiveAbilityBreakdown } from "./ability-breakdown";
import { effectiveSpeedBreakdown } from "./stat-breakdowns";
import { hasFeat } from "./combat/feats";
import { jumpSpellNetBonus } from "./spells/self-utility";
import type {
  ArenaMap,
  AttackKind,
  CombatState,
  Combatant,
  GridSize,
  Position,
  Size,
  TerrainCeilingZone,
  TerrainEdge,
  TerrainEdgeMode,
  TerrainLayout,
  TerrainSolid,
  TerrainSurface,
  TerrainSurfaceKind,
} from "./types";

/** Teto seguro padrão em pés para mapas abertos sem teto explícito (evita busca 3D infinita). */
export const DEFAULT_OPEN_SKY_CEILING_FEET = 200;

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
  "hop",
  "drop",
  "long-jump",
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
  ceilingByCell: Map<string, number>;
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

  const ceilingByCell = new Map<string, number>();
  if (Array.isArray(layout.ceilings)) {
    for (const zone of layout.ceilings) {
      ceilingByCell.set(zone.cell, zone.ceilingFeet);
    }
  }

  const indexed: IndexedTerrain = {
    surfaceByCell,
    solidsByCell,
    edgesByFrom,
    edgeById,
    blockedSurfaceCells,
    ceilingByCell,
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
  const errors: string[] = [];
  if (
    map.ceilingFeet !== undefined &&
    (!Number.isInteger(map.ceilingFeet) || map.ceilingFeet < 5 || map.ceilingFeet > 2000)
  ) {
    errors.push(`ceilingFeet inválido no mapa: ${String(map.ceilingFeet)}`);
  }

  const layout = map.terrainLayout;
  if (!layout) return errors;

  if (typeof layout !== "object") {
    return [...errors, "terrainLayout inválido"];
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
  if (
    layout.defaultCeilingFeet !== undefined &&
    (!Number.isInteger(layout.defaultCeilingFeet) ||
      layout.defaultCeilingFeet < 5 ||
      layout.defaultCeilingFeet > 2000)
  ) {
    errors.push(`terrainLayout.defaultCeilingFeet inválido: ${String(layout.defaultCeilingFeet)}`);
  }
  if (layout.ceilings !== undefined && !Array.isArray(layout.ceilings)) {
    errors.push("terrainLayout.ceilings deve ser um array");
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
    if (surface.roughTerrain !== undefined && (typeof surface.roughTerrain !== "boolean" || surface.support !== "walkable" || surface.kind !== "ground")) {
      errors.push(`Terreno irregular inválido em ${surface.cell}: exige superfície ground walkable`);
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
      if (edge.requiresFreeHands) {
        const rise = Math.abs((surfaceMap.get(edge.to)?.elevationFeet ?? 0) - (surfaceMap.get(edge.from)?.elevationFeet ?? 0));
        if ((rise !== 5 && rise !== 10) || edge.traverseFeet !== rise || edge.dc !== 15) {
          errors.push(`Face com apoios ${edge.id} exige desnível de 5/10 pés, percurso vertical correspondente e CD 15`);
        }
      }
    } else if (edge.mode === "hop") {
      const rise = (surfaceMap.get(edge.to)?.elevationFeet ?? 0) - (surfaceMap.get(edge.from)?.elevationFeet ?? 0);
      if (edge.traverseFeet !== 10 || edge.dc !== 10 || rise < 1 || rise > 2 || edge.requiresFreeHands) {
        errors.push(`Salto curto ${edge.id} exige elevação de 1–2 pés, CD 10, percurso 10 pés e mãos livres não obrigatórias`);
      }
    } else if (edge.mode === "long-jump") {
      const mid = { x: (fromPos.x + toPos.x) / 2, y: (fromPos.y + toPos.y) / 2 };
      const elev = surfaceMap.get(edge.from)?.elevationFeet ?? 0;
      if (edge.traverseFeet !== 10 || edge.dc !== 10 || edge.requiresFreeHands ||
          !surfaceMap.get(keyOf(mid))?.roughTerrain || !isCellWalkable(keyOf(mid)) ||
          surfaceMap.get(edge.from)?.roughTerrain || surfaceMap.get(edge.to)?.roughTerrain ||
          (surfaceMap.get(keyOf(mid))?.elevationFeet ?? 0) !== elev ||
          (surfaceMap.get(edge.to)?.elevationFeet ?? 0) !== elev) {
        errors.push(`Salto horizontal ${edge.id} exige 10 pés sobre solo irregular apoiado de mesma altura, CD base 10`);
      }
    } else if (edge.mode === "drop") {
      const drop = (surfaceMap.get(edge.from)?.elevationFeet ?? 0) - (surfaceMap.get(edge.to)?.elevationFeet ?? 0);
      if (edge.dc !== 15 || drop < 10 || drop > 20 || edge.traverseFeet !== drop + 5 || edge.requiresFreeHands) {
        errors.push(`Descida por salto ${edge.id} exige desnível de 10–20 pés, CD 15 e custo de altura + 5 pés`);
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
    if (edge.mode === "long-jump") {
      if (!((dx === 2 && dy === 0) || (dx === 0 && dy === 2))) errors.push(`Salto horizontal ${edge.id} exige duas casas ortogonais`);
    } else if (chebyshevSquares(fromPos, toPos) !== 1) {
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

  const seenCeilingCells = new Set<string>();
  for (const zone of (layout.ceilings ?? []) as TerrainCeilingZone[]) {
    if (!zone || typeof zone !== "object") {
      errors.push("Zona de teto inválida em terrainLayout.ceilings");
      continue;
    }
    const pos = parseCellKey(zone.cell, grid);
    if (!pos) {
      errors.push(`Célula fora dos limites ou inválida em ceiling: ${String(zone.cell)}`);
      continue;
    }
    if (seenCeilingCells.has(zone.cell)) {
      errors.push(`Teto duplicado para célula ${zone.cell}`);
      continue;
    }
    seenCeilingCells.add(zone.cell);
    if (!Number.isInteger(zone.ceilingFeet) || zone.ceilingFeet < 5 || zone.ceilingFeet > 2000) {
      errors.push(`ceilingFeet inválido em ${zone.cell}: ${String(zone.ceilingFeet)}`);
      continue;
    }
    const surf = surfaceMap.get(zone.cell);
    const floorElev = surf ? surf.elevationFeet : 0;
    if ((!surf || surf.support === "walkable") && !walls.has(zone.cell) && zone.ceilingFeet < floorElev + 5) {
      errors.push(`Teto em ${zone.cell} (${zone.ceilingFeet} pés) abaixo da altura mínima sobre superfície (${floorElev + 5} pés)`);
    }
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

/**
 * Teto livre efetivo em pés inteiros acima da célula `pos`.
 * Precedência: teto explícito por célula -> defaultCeilingFeet do layout -> ceilingFeet do mapa -> céu aberto seguro (200 pés).
 */
export function ceilingAt(map: ArenaMap, pos: Position): number {
  if (map.terrainLayout) {
    const indexed = indexTerrain(map.terrainLayout);
    const cellCeiling = indexed.ceilingByCell.get(keyOf(pos));
    if (cellCeiling !== undefined) return cellCeiling;
    if (map.terrainLayout.defaultCeilingFeet !== undefined) {
      return map.terrainLayout.defaultCeilingFeet;
    }
  }
  if (map.ceilingFeet !== undefined) return map.ceilingFeet;
  return DEFAULT_OPEN_SKY_CEILING_FEET;
}

/**
 * Altitude absoluta da BASE do volume ocupado pelo combatente em pés inteiros.
 * Estado ausente ou `grounded` deriva sempre de `elevationAt(map, position)`.
 */
export function combatantElevationFeet(
  map: ArenaMap,
  combatant: Pick<Combatant, "position" | "flight">,
): number {
  if (!combatant.flight || combatant.flight.mode === "grounded") {
    return elevationAt(map, combatant.position);
  }
  return combatant.flight.elevationFeet;
}

/** Verdadeiro quando o combatente está em voo/suspenso acima da superfície abaixo dele. */
export function isCombatantAirborne(
  map: ArenaMap,
  combatant: Pick<Combatant, "position" | "flight">,
): boolean {
  if (!combatant.flight) return false;
  if (combatant.flight.mode !== "grounded") return true;
  return combatant.flight.elevationFeet > elevationAt(map, combatant.position);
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
  opts?: { moverSize?: Size; moverElevationFeet?: number },
): Set<string> {
  const keys = new Set<string>(state.map.walls);
  if (state.map.terrainLayout) {
    const indexed = indexTerrain(state.map.terrainLayout);
    for (const blocked of indexed.blockedSurfaceCells) {
      keys.add(blocked);
    }
  }
  const moverHeight = verticalSpaceFeet(opts?.moverSize ?? "medium");
  for (const combatant of state.combatants) {
    if (combatant.id === exceptId) continue;
    if (hasCondition(combatant, "dead") || combatant.hp <= -10) continue;
    // Combatente suspenso no ar não bloqueia passagem terrestre sob sua projeção XY se os volumes verticais não se sobrepõem.
    if (isCombatantAirborne(state.map, combatant)) {
      const otherBottom = combatantElevationFeet(state.map, combatant);
      const otherTop = otherBottom + verticalSpaceFeet(combatant.size);
      const cells = footprintCells(combatant.position, combatant.size);
      for (const cell of cells) {
        const moverBottom = opts?.moverElevationFeet ?? elevationAt(state.map, cell);
        const moverTop = moverBottom + moverHeight;
        if (moverBottom < otherTop && otherBottom < moverTop) {
          keys.add(keyOf(cell));
        }
      }
      continue;
    }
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
      edge.mode !== "climb" && edge.mode !== "hop" && edge.mode !== "drop" && edge.mode !== "long-jump" &&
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

/** Terrain roughness affects every occupied square of the mover's footprint. */
export function roughTerrainAt(map: ArenaMap, anchor: Position, size: Size = "medium"): boolean {
  return Boolean(map.terrainLayout && footprintCells(anchor, size).some(p => surfaceAt(map, p).roughTerrain));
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
    const multiplier = roughTerrainAt(map, to, size) ? 2 : 1;
    if (step.explicit) {
      total += step.feet * multiplier;
      if (step.isDiagonal) diagonals += 1;
    } else if (step.isDiagonal) {
      diagonals += 1;
      total += (diagonals % 2 === 1 ? 5 : 10) * multiplier;
    } else {
      total += 5 * multiplier;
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

      if (roughTerrainAt(state.map, next, actor.size)) stepCost *= 2;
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

/**
 * Distância tática 3D no grid D&D 3.5 (regra 5/10 estendida a 3 eixos):
 * `5 * (maiorEixo + floor((segundoEixo + terceiroEixo) / 2))`.
 * - Quando qualquer eixo é 0 (todo caso 2D ou diagonal em 2 eixos), é bit-a-bit idêntica à regra 5/10 oficial.
 * - Quando todos os 3 eixos são > 0 (ex.: 1,1,1 = ~8,66 pés), reflete corretamente a diagonal tridimensional (10 pés).
 */
export function dnd3dGridFeet(dx: number, dy: number, dz: number): number {
  const axes = [dx, dy, dz].sort((a, b) => b - a);
  return (axes[0]! + Math.floor((axes[1]! + axes[2]!) / 2)) * 5;
}

/**
 * Distância euclidiana opcional em pés — EXCLUSIVAMENTE para telemetria/referência visual.
 * NUNCA substituir `dnd3dGridFeet` / `terrainDistanceFeet` nas regras de combate.
 */
export function euclideanDistanceFeet3D(
  posA: Position,
  elevAFeet: number,
  posB: Position,
  elevBFeet: number,
): number {
  const dx = (posA.x - posB.x) * 5;
  const dy = (posA.y - posB.y) * 5;
  const dz = elevAFeet - elevBFeet;
  return Math.hypot(dx, dy, dz);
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
 * Distância tática 3D no grid D&D 3.5 (diagonais 5/10) considerando volumes ocupados e altitude.
 * Em mapas planos (sem terrainLayout) com ambos os combatentes no solo (altitude 0),
 * delega 100% para `distanceFeet` legado.
 */
export function terrainDistanceFeet(
  map: ArenaMap,
  posA: Position,
  sizeA: Size,
  posB: Position,
  sizeB: Size,
  elevAOverride?: number,
  elevBOverride?: number,
): number {
  const elevA = elevAOverride ?? elevationAt(map, posA);
  const elevB = elevBOverride ?? elevationAt(map, posB);
  if (!map.terrainLayout && elevA === 0 && elevB === 0) {
    return distanceFeet(posA, posB);
  }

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
  a: Pick<Combatant, "position" | "size" | "flight">,
  b: Pick<Combatant, "position" | "size" | "flight">,
): number {
  return terrainDistanceFeet(
    state.map,
    a.position,
    a.size,
    b.position,
    b.size,
    combatantElevationFeet(state.map, a),
    combatantElevationFeet(state.map, b),
  );
}

export interface RaySample {
  los: boolean;
  /** Linha de Efeito (SRD 3.5): bloqueada por barreiras físicas sólidas/paredes/tetos (separada de visão/escuridão). */
  loe: boolean;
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
    return { los: false, loe: false, cover: 99, meleeBlocked: true };
  }
  const transparentWalls = map.transparentWalls ? new Set(map.transparentWalls) : null;
  const visionOnlyWalls = map.visionWalls ? new Set(map.visionWalls) : null;
  const dx = toCell.x - fromCell.x;
  const dy = toCell.y - fromCell.y;
  if (dx === 0 && dy === 0) {
    // Raio estritamente vertical na mesma coluna XY (ex.: guerreiro abaixo de dragão pairando).
    const lowZ = Math.min(fromBodyZ, toBodyZ);
    const highZ = Math.max(fromBodyZ, toBodyZ);
    const ceil = ceilingAt(map, fromCell);
    if (Math.max(fromEyeZ, toEyeZ) > ceil + EPS || highZ > ceil + EPS) {
      return { los: false, loe: false, cover: 99, meleeBlocked: true };
    }
    const solidTop = solidTopAt(map, fromCell);
    if (solidTop !== null && solidTop > lowZ + EPS && solidTop < highZ - EPS) {
      return { los: false, loe: false, cover: 99, meleeBlocked: true };
    }
    const colKey = keyOf(fromCell);
    let cover = 0;
    for (const unit of unitVolumes) {
      if (!unit.cells.has(colKey)) continue;
      if (unit.bottomFeet > lowZ - EPS && unit.topFeet < highZ + EPS) {
        cover = Math.max(cover, 4);
      } else if (unit.topFeet > lowZ + EPS && unit.bottomFeet < highZ - EPS) {
        cover = Math.max(cover, 4);
      }
    }
    return { los: true, loe: true, cover, meleeBlocked: false };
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

  let los = true;
  let loe = true;
  let cover = 0;
  let meleeBlocked = false;

  // Verifica teto nas extremidades
  if (fromEyeZ > ceilingAt(map, fromCell) + EPS || toEyeZ > ceilingAt(map, toCell) + EPS) {
    return { los: false, loe: false, cover: 99, meleeBlocked: true };
  }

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
        return { los: false, loe: false, cover: 99, meleeBlocked: true };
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
      return { los: false, loe: false, cover: 99, meleeBlocked: true };
    }

    const eyeMin = Math.min(zEyeAt(t0), zEyeAt(t1));
    const eyeMax = Math.max(zEyeAt(t0), zEyeAt(t1));
    const bodyMin = Math.min(zBodyAt(t0), zBodyAt(t1));
    const bodyMax = Math.max(zBodyAt(t0), zBodyAt(t1));
    const bodyMid = zBodyAt(tMid);

    // Teto da célula intermediária bloqueia linha de visão e linha de efeito quando o raio sobe acima dele.
    const cellCeiling = ceilingAt(map, cell);
    if (eyeMax > cellCeiling + EPS || bodyMax > cellCeiling + EPS) {
      return { los: false, loe: false, cover: 99, meleeBlocked: true };
    }

    const solidTop = solidTopAt(map, cell);
    const isTransparentWall = Boolean(transparentWalls?.has(cellKey));
    const isVisionOnlyWall = Boolean(visionOnlyWalls?.has(cellKey) && solidTop === null);

    if (isVisionOnlyWall) {
      los = false;
    }

    if (solidTop !== null) {
      if (solidTop >= eyeMin - EPS) {
        if (isTransparentWall) {
          // Barreira física transparente (ex.: vidro/grade): bloqueia LoE e corpo a corpo, preserva LoS.
          loe = false;
          meleeBlocked = true;
          cover = Math.max(cover, 99);
        } else {
          return { los: false, loe: false, cover: 99, meleeBlocked: true };
        }
      } else if (solidTop > bodyMin + EPS) {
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

  return { los, loe, cover: loe ? cover : 99, meleeBlocked };
}

function buildUnitVolumes(
  map: ArenaMap,
  intervening: Pick<Combatant, "position" | "size" | "conditions" | "flight">[],
): UnitVolume[] {
  return intervening.map((unit) => {
    const elev = combatantElevationFeet(map, unit);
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
    fromElevationFeet?: number;
    toElevationFeet?: number;
    intervening?: Pick<Combatant, "position" | "size" | "conditions" | "flight">[];
  } = {},
): RaySample {
  const fromElev = opts.fromElevationFeet ?? elevationAt(map, fromPos);
  const toElev = opts.toElevationFeet ?? elevationAt(map, toPos);
  const anyInterveningAirborne = (opts.intervening ?? []).some((u) => isCombatantAirborne(map, u));

  if (
    !map.terrainLayout &&
    fromElev === 0 &&
    toElev === 0 &&
    !anyInterveningAirborne &&
    map.ceilingFeet === undefined &&
    !map.transparentWalls?.length &&
    !map.visionWalls?.length
  ) {
    const walls = new Set(map.walls);
    const grid = { width: map.width, height: map.height };
    const los = hasLineOfSight(fromPos, toPos, walls, grid);
    const occupied = (opts.intervening ?? []).map((u) => u.position);
    const cover = los ? coverBonus(fromPos, toPos, occupied, walls) : 99;
    return { los, loe: los, cover, meleeBlocked: !los };
  }

  const fromEyeZ = fromElev + eyeHeightFeet(fromSize, opts.fromProne);
  const toEyeZ = toElev + eyeHeightFeet(toSize, opts.toProne);
  const fromBodyZ = fromElev + bodyHeightFeet(fromSize, opts.fromProne);
  const toBodyZ = toElev + bodyHeightFeet(toSize, opts.toProne);
  const unitVolumes = buildUnitVolumes(map, opts.intervening ?? []);

  const fromCells = footprintCells(fromPos, fromSize);
  const toCells = footprintCells(toPos, toSize);

  let best: RaySample = { los: false, loe: false, cover: 99, meleeBlocked: true };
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
      const sampleScore = (sample.los ? 2 : 0) + (sample.loe ? 4 : 0);
      const bestScore = (best.los ? 2 : 0) + (best.loe ? 4 : 0);
      if (
        sampleScore > bestScore ||
        (sampleScore === bestScore && sample.cover < best.cover) ||
        (sampleScore === bestScore &&
          sample.cover === best.cover &&
          !sample.meleeBlocked &&
          best.meleeBlocked)
      ) {
        best = sample;
      }
      if (best.los && best.loe && best.cover === 0 && !best.meleeBlocked) return best;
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
  fromElevationFeet?: number,
  toElevationFeet?: number,
): boolean {
  const fElev = fromElevationFeet ?? elevationAt(state.map, fromPos);
  const tElev = toElevationFeet ?? elevationAt(state.map, toPos);
  if (
    !state.map.terrainLayout &&
    fElev === 0 &&
    tElev === 0 &&
    state.map.ceilingFeet === undefined &&
    !state.map.transparentWalls?.length &&
    !state.map.visionWalls?.length
  ) {
    return hasLineOfSight(fromPos, toPos, new Set(state.map.walls), state.map);
  }
  return traceTerrainRay(state.map, fromPos, fromSize, toPos, toSize, {
    fromElevationFeet: fElev,
    toElevationFeet: tElev,
  }).los;
}

/**
 * Linha de Efeito 3D (SRD 3.5) entre dois pontos/combatentes.
 * Diferencia barreiras físicas (paredes, sólidos, tetos, vidro) de obstruções puramente visuais.
 */
export function hasCombatLineOfEffect(
  state: Pick<CombatState, "map">,
  fromPos: Position,
  toPos: Position,
  fromSize: Size = "medium",
  toSize: Size = "medium",
  fromElevationFeet?: number,
  toElevationFeet?: number,
): boolean {
  return traceTerrainRay(state.map, fromPos, fromSize, toPos, toSize, {
    fromElevationFeet,
    toElevationFeet,
  }).loe;
}

/** Legacy ground maps retain the same 5/10 diagonal metric; melee
 * distance/cover for wide creatures uses actual occupied cells. */
function* flatMeleeFootprintPairs(
  attackerPos:Position,attackerSize:Size,targetPos:Position,targetSize:Size,reachFeet:number,
):Generator<{from:Position;to:Position}>{
  const targetCells=footprintCells(targetPos,targetSize);
  for(const from of footprintCells(attackerPos,attackerSize)){
    for(const to of targetCells){
      if(distanceFeet(from,to)<=reachFeet)yield {from,to};
    }
  }
}

export function combatCoverBonus(
  state: CombatState,
  attacker: Pick<Combatant, "id" | "position" | "size" | "conditions" | "flight">,
  target: Pick<Combatant, "id" | "position" | "size" | "conditions" | "flight">,
  opts: { melee?: boolean; reachFeet?: number } = {},
): number {
  const intervening = state.combatants.filter(
    (c) => c.id !== attacker.id && c.id !== target.id && !hasCondition(c, "dead"),
  );
  const fromElev = combatantElevationFeet(state.map, attacker);
  const toElev = combatantElevationFeet(state.map, target);
  const anyInterveningAirborne = intervening.some((u) => isCombatantAirborne(state.map, u));

  if (
    !state.map.terrainLayout &&
    fromElev === 0 &&
    toElev === 0 &&
    !anyInterveningAirborne &&
    state.map.ceilingFeet === undefined
  ) {
    if(opts.melee&&(sizeFootprintSquares(attacker.size)>1||sizeFootprintSquares(target.size)>1)){
      const walls=new Set(state.map.walls);
      const grid={width:state.map.width,height:state.map.height};
      const occupied=intervening.flatMap(c=>footprintCells(c.position,c.size));
      let best=99;
      for(const {from,to} of flatMeleeFootprintPairs(attacker.position,attacker.size,target.position,target.size,opts.reachFeet??Infinity)){
        if(!hasLineOfSight(from,to,walls,grid))continue;
        best=Math.min(best,coverBonus(from,to,occupied,walls));
        if(best===0)break;
      }
      return best;
    }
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
      fromElevationFeet: fromElev,
      toElevationFeet: toElev,
      intervening,
    },
  );
  if (!sample.los || !sample.loe) return 99;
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
  attackerElevationFeet?: number,
  targetElevationFeet?: number,
): boolean {
  const aElev = attackerElevationFeet ?? elevationAt(state.map, attackerPos);
  const tElev = targetElevationFeet ?? elevationAt(state.map, targetPos);
  if (!state.map.terrainLayout && aElev === 0 && tElev === 0) {
    if(sizeFootprintSquares(attackerSize)===1&&sizeFootprintSquares(targetSize)===1)
      return distanceFeet(attackerPos, targetPos) <= reachFeet;
    const walls=new Set(state.map.walls);
    const grid={width:state.map.width,height:state.map.height};
    for(const {from,to} of flatMeleeFootprintPairs(attackerPos,attackerSize,targetPos,targetSize,reachFeet)){
      if(hasLineOfSight(from,to,walls,grid))return true;
    }
    return false;
  }
  const dist = terrainDistanceFeet(
    state.map,
    attackerPos,
    attackerSize,
    targetPos,
    targetSize,
    aElev,
    tElev,
  );
  if (dist > reachFeet) return false;
  const dz = verticalSquareGap(aElev, attackerSize, tElev, targetSize);
  if (attackerPos.x === targetPos.x && attackerPos.y === targetPos.y && dz === 0) return true;
  const ray = traceTerrainRay(state.map, attackerPos, attackerSize, targetPos, targetSize, {
    fromElevationFeet: aElev,
    toElevationFeet: tElev,
  });
  return ray.los && ray.loe && !ray.meleeBlocked;
}

/** Exact overlap exception for a failed Fleshraker pounce only. Reach-zero
 * creatures still threaten no squares. Ordinary same-XY behavior is unchanged. */
export function isPounceOverlapThreat(
  state:Pick<CombatState,"map">&Partial<Pick<CombatState,"fleshrakerPounceGrapplePractice"|"fleshrakerPounceGrappleLedger">>,
  targetId:string|undefined,attackerId:string|undefined,targetPos:Position,attackerPos:Position,reachFeet:number,
  targetElevationFeet?:number,attackerElevationFeet?:number,
):boolean{
  if(!state.fleshrakerPounceGrapplePractice||!targetId||!attackerId||reachFeet<5||targetPos.x!==attackerPos.x||targetPos.y!==attackerPos.y)return false;
  const t=targetElevationFeet??elevationAt(state.map,targetPos),a=attackerElevationFeet??elevationAt(state.map,attackerPos);
  return !!state.fleshrakerPounceGrappleLedger?.leases.some(l=>l.anchor.x===targetPos.x&&l.anchor.y===targetPos.y&&l.elevationFeet===t&&l.elevationFeet===a&&
    ((l.sourceId===attackerId&&l.targetId===targetId)||(l.sourceId===targetId&&l.targetId===attackerId)));
}

export function isCombatThreatenedBy(
  state: Pick<CombatState, "map"> & Partial<Pick<CombatState,"fleshrakerPounceGrapplePractice"|"fleshrakerPounceGrappleLedger">>,
  targetPos: Position,
  targetSize: Size,
  attackerPos: Position,
  attackerSize: Size,
  reachFeet: number,
  targetElevationFeet?: number,
  attackerElevationFeet?: number,
  pouncePair?:{targetId?:string;attackerId?:string},
): boolean {
  const tElev = targetElevationFeet ?? elevationAt(state.map, targetPos);
  const aElev = attackerElevationFeet ?? elevationAt(state.map, attackerPos);
  const dz = verticalSquareGap(aElev, attackerSize, tElev, targetSize);
  // Só ignora mesma célula XY quando também ocupam a mesma camada vertical (dz === 0).
  if (attackerPos.x === targetPos.x && attackerPos.y === targetPos.y && dz === 0) return isPounceOverlapThreat(state,pouncePair?.targetId,pouncePair?.attackerId,targetPos,attackerPos,reachFeet,tElev,aElev);
  return canMeleeReach(
    state,
    attackerPos,
    attackerSize,
    reachFeet,
    targetPos,
    targetSize,
    aElev,
    tElev,
  );
}

/**
 * Bônus de terreno elevado (+1 exclusivamente em ataques corpo a corpo legais de terreno mais alto).
 * Ataques à distância (ranged / ranged-touch) NÃO recebem +1.
 * Estar flutuando/voando no ar NÃO concede +1 automático de terreno elevado (SRD 3.5).
 */
export function higherGroundMeleeBonus(
  map: ArenaMap,
  attackerPos: Position,
  targetPos: Position,
  attackKind: AttackKind,
  opts?: { attackerAirborne?: boolean; targetAirborne?: boolean },
): number {
  if (!map.terrainLayout) return 0;
  if (attackKind === "ranged" || attackKind === "ranged-touch") return 0;
  if (opts?.attackerAirborne || opts?.targetAirborne) return 0;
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
  opts?: {
    attackerElevationFeet?: number;
    allyElevationFeet?: number;
    targetElevationFeet?: number;
  },
): boolean {
  const aElev = opts?.attackerElevationFeet ?? elevationAt(state.map, attackerPos);
  const bElev = opts?.allyElevationFeet ?? elevationAt(state.map, allyPos);
  const tElev = opts?.targetElevationFeet ?? elevationAt(state.map, targetPos);
  if (!state.map.terrainLayout && aElev === 0 && bElev === 0 && tElev === 0) {
    return isFlanking(attackerPos, allyPos, targetPos);
  }
  if (
    !canMeleeReach(state, attackerPos, attackerSize, attackerReach, targetPos, targetSize, aElev, tElev) ||
    !canMeleeReach(state, allyPos, allySize, allyReach, targetPos, targetSize, bElev, tElev)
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

/** Fachada 3D direta por Combatant para alcance corpo a corpo. */
export function canCombatantMeleeReach(
  state: Pick<CombatState, "map">,
  attacker: Pick<Combatant, "position" | "size" | "flight">,
  target: Pick<Combatant, "position" | "size" | "flight">,
  reachFeet: number,
  opts?: { attackerPos?: Position; attackerElevationFeet?: number },
): boolean {
  const aPos = opts?.attackerPos ?? attacker.position;
  const aElev = opts?.attackerElevationFeet ?? combatantElevationFeet(state.map, attacker);
  const tElev = combatantElevationFeet(state.map, target);
  return canMeleeReach(state, aPos, attacker.size, reachFeet, target.position, target.size, aElev, tElev);
}

/** Fachada 3D direta por Combatant para ameaça corpo a corpo (inclui ameaça vertical na mesma coluna XY). */
export function isCombatantThreatenedBy(
  state: Pick<CombatState, "map"> & Partial<Pick<CombatState,"fleshrakerPounceGrapplePractice"|"fleshrakerPounceGrappleLedger">>,
  target: Pick<Combatant, "position" | "size" | "flight"> & Partial<Pick<Combatant,"id">>,
  attacker: Pick<Combatant, "position" | "size" | "flight"> & Partial<Pick<Combatant,"id">>,
  reachFeet: number,
  opts?: { targetPos?: Position; targetElevationFeet?: number },
): boolean {
  const tPos = opts?.targetPos ?? target.position;
  const tElev = opts?.targetElevationFeet ?? combatantElevationFeet(state.map, target);
  const aElev = combatantElevationFeet(state.map, attacker);
  return isCombatThreatenedBy(state, tPos, target.size, attacker.position, attacker.size, reachFeet, tElev, aElev,{targetId:target.id,attackerId:attacker.id});
}

/** Fachada 3D direta por Combatant para Linha de Visão. */
export function hasCombatantLineOfSight(
  state: Pick<CombatState, "map">,
  from: Pick<Combatant, "position" | "size" | "flight">,
  to: Pick<Combatant, "position" | "size" | "flight">,
): boolean {
  return hasCombatLineOfSight(
    state,
    from.position,
    to.position,
    from.size,
    to.size,
    combatantElevationFeet(state.map, from),
    combatantElevationFeet(state.map, to),
  );
}

/** Fachada 3D direta por Combatant para Linha de Efeito. */
export function hasCombatantLineOfEffect(
  state: Pick<CombatState, "map">,
  from: Pick<Combatant, "position" | "size" | "flight">,
  to: Pick<Combatant, "position" | "size" | "flight">,
): boolean {
  return hasCombatLineOfEffect(
    state,
    from.position,
    to.position,
    from.size,
    to.size,
    combatantElevationFeet(state.map, from),
    combatantElevationFeet(state.map, to),
  );
}

/** Fachada 3D para bônus de terreno elevado (+1 somente para atacante apoiado em terreno mais alto; nunca flutuando). */
export function combatantHigherGroundBonus(
  map: ArenaMap,
  attacker: Pick<Combatant, "position" | "flight">,
  target: Pick<Combatant, "position" | "flight">,
  attackKind: AttackKind,
): number {
  return higherGroundMeleeBonus(map, attacker.position, target.position, attackKind, {
    attackerAirborne: isCombatantAirborne(map, attacker),
    targetAirborne: isCombatantAirborne(map, target),
  });
}

function effectiveStrScore(combatant: Combatant): number {
  return effectiveAbilityBreakdown(combatant, "str").score ?? 0;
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
    return combatant.climb + (effectiveStrMod - baseStrMod)-weaponAlignmentNegativeLevels(combatant);
  }
  const acp = combatant.armorCheckPenalty ?? 0;
  const athletic = hasFeat(combatant, "athletic") ? 2 : 0;
  const climbSpeedRacial = (combatant.climbSpeed ?? 0) > 0 ? 8 : 0;
  return effectiveStrMod + acp + athletic + climbSpeedRacial-weaponAlignmentNegativeLevels(combatant);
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
  if (edge.requiresFreeHands && (edge.dc !== 15 || ![5, 10].includes(edge.traverseFeet) || !hasTwoClimbingHands(combatant))) return false;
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

/** Recorte humanoide: sem transformação, item empunhado ou escudo físico.
 * A ficha deve comprovar mãos livres; ID desconhecido falha fechado. Ataque
 * desarmado padrão não ocupa mão. Escudo mágico de força não é empunhado. */
export function hasTwoClimbingHands(actor: Combatant): boolean {
  if (actor.kind !== "pc" || actor.activeTransformation || actor.incorporeal ||
      actor.size !== "small" && actor.size !== "medium" ||
      actor.canClimb === false || (actor.climbSpeed ?? 0) > 0 ||
      actor.restraint || actor.drawnRestraint ||
      (actor.shieldItemId && actor.shieldItemId !== "none") || (actor.wornShieldBonus ?? 0) > 0 ||
      (!actor.shieldItemId && actor.shieldBonus > (actor.spellShieldBonus ?? 0))) return false;
  if (actor.weaponItemId) return actor.weaponItemId === "unarmed-strike" && !actor.weaponTwoHanded;
  return !actor.weaponTwoHanded && actor.attacks.every(a => a.unarmed || a.kind === "natural");
}

/** Coordenadas lógicas de duas superfícies realmente apoiadas. Não cria posição suspensa. */
export function supportedHandholdLane(map: ArenaMap, actor: Combatant, edge: TerrainEdge): Position[] | undefined {
  if (edge.mode !== "climb" || !edge.requiresFreeHands || !canUseClimbEdge(actor, edge) || edge.dc !== 15) return undefined;
  const from = parseCellKey(edge.from, map), to = parseCellKey(edge.to, map);
  if (!from || !to || edge.from !== keyOf(actor.position) ||
      Math.abs(from.x - to.x) + Math.abs(from.y - to.y) !== 1 ||
      !footprintSupported(map, from, actor.size) || !footprintSupported(map, to, actor.size) ||
      roughTerrainAt(map, from, actor.size) || roughTerrainAt(map, to, actor.size)) return undefined;
  const rise = Math.abs(elevationAt(map, from) - elevationAt(map, to));
  const top = Math.max(elevationAt(map, from), elevationAt(map, to)) + verticalSpaceFeet(actor.size);
  if ((rise !== 5 && rise !== 10) || edge.traverseFeet !== rise ||
      ceilingAt(map, from) < top || ceilingAt(map, to) < top) return undefined;
  return [from, to];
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

/** SRD 3.5 Hop Up: salto curto em obstáculo baixo, sem corrida. */
export const HOP_UP_COST_FEET = 10;
export const HOP_UP_DC = 10;

/** Ficha já contém FOR/ranks/penalidade de armadura/raça/itens/talentos; ajuste somente FOR dinâmica e velocidade. */
export function jumpModifier(actor: Combatant, opts?:{inAntimagic?:boolean}): number {
  const effectiveStrMod = abilityModifier(effectiveStrScore(actor));
  const base = typeof actor.jump === "number" && Number.isFinite(actor.jump)
    ? actor.jump + effectiveStrMod - abilityModifier(actor.abilities.str)
    : effectiveStrMod + (actor.armorCheckPenalty ?? 0) + (hasFeat(actor, "acrobatic") ? 2 : 0);
  const speed = effectiveSpeedBreakdown(actor).totalFeet;
  const speedMod = speed < 30 ? -6 * Math.floor((30 - speed) / 10) : 4 * Math.floor((speed - 30) / 10);
  return base + speedMod + jumpSpellNetBonus(actor,opts?.inAntimagic)-weaponAlignmentNegativeLevels(actor);
}

/**
 * Recorte 1x1 para PCs bípedes naturais: degrau explícito de 1 pé (Pequeno)
 * ou até 2 pés (Médio), sob altura livre conservadora em ambas as células.
 * Não atravessa lacunas, paredes, pisos, ou unidades aéreas.
 */
export function canUseHopEdge(map: ArenaMap, actor: Combatant, edge: TerrainEdge): boolean {
  if (edge.mode !== "hop" || edge.traverseFeet !== HOP_UP_COST_FEET || edge.dc !== HOP_UP_DC ||
      actor.kind !== "pc" || actor.activeTransformation || actor.incorporeal ||
      (actor.size !== "small" && actor.size !== "medium") || edge.requiresFreeHands ||
      (edge.allowedSizes && !edge.allowedSizes.includes(actor.size))) return false;
  const from = parseCellKey(edge.from, map);
  const to = parseCellKey(edge.to, map);
  if (!from || !to || keyOf(actor.position) !== edge.from ||
      Math.abs(from.x - to.x) + Math.abs(from.y - to.y) !== 1 ||
      !footprintSupported(map, from, actor.size) || !footprintSupported(map, to, actor.size)) return false;
  const originHeight = elevationAt(map, from);
  const destHeight = elevationAt(map, to);
  const rise = destHeight - originHeight;
  if (rise < 1 || rise > (actor.size === "small" ? 1 : 2)) return false;
  // Altura física de espaço corporal, com 1 pé de margem para o arco visual/elevação.
  const top = destHeight + verticalSpaceFeet(actor.size) + 1;
  return top <= ceilingAt(map, from) && top <= ceilingAt(map, to);
}

/** SRD Jump / Environment: descer deliberadamente; o teste reduz 10 pés.
 * O primeiro dado restante é não letal; os restantes são letais.
 * Recorte só de aterrissagem rígida explicitamente autorizada, sem água/terra macia.
 */
export const JUMP_DOWN_DC = 15;

export function jumpDownDamageDice(heightFeet: number, success: boolean): { nonlethalDice: number; lethalDice: number } {
  const dice = climbFallDamageDice(Math.max(0, heightFeet - (success ? 10 : 0)));
  return { nonlethalDice: Math.min(1, dice), lethalDice: Math.max(0, dice - 1) };
}

export function canUseJumpDownEdge(map: ArenaMap, actor: Combatant, edge: TerrainEdge): boolean {
  if (edge.mode !== "drop" || edge.dc !== JUMP_DOWN_DC || edge.requiresFreeHands ||
      actor.kind !== "pc" || actor.activeTransformation || actor.incorporeal ||
      (actor.size !== "small" && actor.size !== "medium") ||
      (edge.allowedSizes && !edge.allowedSizes.includes(actor.size))) return false;
  const from = parseCellKey(edge.from, map);
  const to = parseCellKey(edge.to, map);
  if (!from || !to || edge.from !== keyOf(actor.position) ||
      Math.abs(from.x - to.x) + Math.abs(from.y - to.y) !== 1 ||
      !footprintSupported(map, from, actor.size) || !footprintSupported(map, to, actor.size)) return false;
  const fromHeight = elevationAt(map, from), toHeight = elevationAt(map, to);
  const drop = fromHeight - toHeight;
  // Conservador: primeiro deslocamento horizontal até a face, depois descida.
  // Não atravessa teto, parede ou superfície no caminho.
  const top = fromHeight + verticalSpaceFeet(actor.size) + 1;
  return drop >= 10 && drop <= 20 && edge.traverseFeet === drop + 5 &&
    top <= ceilingAt(map, from) && top <= ceilingAt(map, to);
}

/** Salto horizontal SRD: dez pés, pista apoiada (nenhum abismo), sem atravessar parede. */
export function longJumpLane(map: ArenaMap, actor: Combatant, edge: TerrainEdge): Position[] | undefined {
  if (edge.mode !== "long-jump" || edge.traverseFeet !== 10 || edge.dc !== 10 ||
      actor.kind !== "pc" || actor.activeTransformation || actor.incorporeal ||
      (actor.size !== "small" && actor.size !== "medium") || edge.requiresFreeHands ||
      (edge.allowedSizes && !edge.allowedSizes.includes(actor.size))) return undefined;
  const from = parseCellKey(edge.from, map), to = parseCellKey(edge.to, map);
  if (!from || !to || edge.from !== keyOf(actor.position) ||
      !((Math.abs(from.x - to.x) === 2 && from.y === to.y) || (Math.abs(from.y - to.y) === 2 && from.x === to.x))) return undefined;
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const height = elevationAt(map, from);
  if (!surfaceAt(map, mid).roughTerrain || surfaceAt(map, from).roughTerrain || surfaceAt(map, to).roughTerrain) return undefined;
  const lane = [from, mid, to];
  if (lane.some(p => !footprintSupported(map, p, actor.size) || elevationAt(map, p) !== height ||
      ceilingAt(map, p) < height + verticalSpaceFeet(actor.size) + 3)) return undefined;
  return lane;
}

export { pathLexKey };
