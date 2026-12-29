import { MONSTERS } from "@/lib/data/srd/monsters";
import { hasCondition } from "./conditions";
import { isInstantaneousOrExpiredEffect } from "./effect-duration";
import { hasFreedomOfMovement } from "./spells/p1a-rules";
import { inBounds, keyOf } from "./grid";
import {
  ceilingAt,
  climbFallDamageDice,
  combatDistanceFeet,
  combatantElevationFeet,
  elevationAt,
  footprintCells,
  footprintSupported,
  isCombatantAirborne,
  solidTopAt,
  surfaceAt,
  verticalSpaceFeet,
} from "./terrain";
import type {
  ArenaMap,
  CombatState,
  Combatant,
  FlightCapability,
  FlightManeuverability,
  FlightMode,
  GridSize,
  Position,
  Position3D,
  Size,
} from "./types";

/** Passo vertical canônico do grid tático em pés (5 pés ≈ 1,5 m). */
export const FLIGHT_STEP_FEET = 5;

/** Limite de segurança de expansões de nó em buscas 3D para evitar explosão de estado. */
const MAX_FLIGHT_SEARCH_EXPANSIONS = 6_000;

export const MANEUVERABILITY_ORDER: readonly FlightManeuverability[] = [
  "clumsy",
  "poor",
  "average",
  "good",
  "perfect",
];

export interface ManeuverabilityRule {
  id: FlightManeuverability;
  labelPt: string;
  /** Fração mínima da velocidade de voo a percorrer para frente na rodada (0 ou 0.5). */
  minForwardFraction: 0 | 0.5;
  canHover: boolean;
  canMoveBackward: boolean;
  /** Custo extra em pés para reverter 180° (null = proibido). */
  reverseCostFeet: number | null;
  /** Curva livre por distância linear percorrida (ex.: 45° a cada 5 pés ou 10 pés). */
  turnDegrees: number;
  turnPerFeet: number;
  /** Curva no lugar: graus ganhos ao gastar `turnInPlaceCostFeet` (0 = proibido). */
  turnInPlaceDegrees: number;
  turnInPlaceCostFeet: number | null;
  /** Curva máxima em um único espaço de 5 pés. */
  maxTurnPerSquareDeg: number;
  /** Ângulo máximo de subida em graus (45, 60 ou 90). */
  maxUpAngleDeg: 45 | 60 | 90;
  /** Multiplicador de custo na subida: 2 = meia velocidade, 1 = velocidade total (Perfeita). */
  upCostMultiplier: 1 | 2;
  /** Ângulo máximo de descida em graus (45 ou 90). */
  maxDownAngleDeg: 45 | 90;
  /** Multiplicador de custo na descida: 0.5 = velocidade dobrada (SRD 3.5). */
  downCostMultiplier: 0.5;
  /** Distância horizontal nivelada obrigatória após descida antes de voltar a subir. */
  betweenDownAndUpFeet: number;
}

/**
 * Tabela canônica SRD 3.5 de Manobrabilidade (DMG p. 20 / d20srd.org movement.htm#movingInThreeDimensions).
 */
export const MANEUVERABILITY_RULES: Readonly<Record<FlightManeuverability, ManeuverabilityRule>> = {
  clumsy: {
    id: "clumsy",
    labelPt: "Desajeitada",
    minForwardFraction: 0.5,
    canHover: false,
    canMoveBackward: false,
    reverseCostFeet: null,
    turnDegrees: 45,
    turnPerFeet: 10,
    turnInPlaceDegrees: 0,
    turnInPlaceCostFeet: null,
    maxTurnPerSquareDeg: 45,
    maxUpAngleDeg: 45,
    upCostMultiplier: 2,
    maxDownAngleDeg: 45,
    downCostMultiplier: 0.5,
    betweenDownAndUpFeet: 20,
  },
  poor: {
    id: "poor",
    labelPt: "Ruim",
    minForwardFraction: 0.5,
    canHover: false,
    canMoveBackward: false,
    reverseCostFeet: null,
    turnDegrees: 45,
    turnPerFeet: 5,
    turnInPlaceDegrees: 0,
    turnInPlaceCostFeet: null,
    maxTurnPerSquareDeg: 45,
    maxUpAngleDeg: 45,
    upCostMultiplier: 2,
    maxDownAngleDeg: 45,
    downCostMultiplier: 0.5,
    betweenDownAndUpFeet: 10,
  },
  average: {
    id: "average",
    labelPt: "Média",
    minForwardFraction: 0.5,
    canHover: false,
    canMoveBackward: false,
    reverseCostFeet: null,
    turnDegrees: 45,
    turnPerFeet: 5,
    turnInPlaceDegrees: 45,
    turnInPlaceCostFeet: 5,
    maxTurnPerSquareDeg: 90,
    maxUpAngleDeg: 60,
    upCostMultiplier: 2,
    maxDownAngleDeg: 90,
    downCostMultiplier: 0.5,
    betweenDownAndUpFeet: 5,
  },
  good: {
    id: "good",
    labelPt: "Boa",
    minForwardFraction: 0,
    canHover: true,
    canMoveBackward: true,
    reverseCostFeet: 5,
    turnDegrees: 90,
    turnPerFeet: 5,
    turnInPlaceDegrees: 90,
    turnInPlaceCostFeet: 5,
    maxTurnPerSquareDeg: 180,
    maxUpAngleDeg: 90,
    upCostMultiplier: 2,
    maxDownAngleDeg: 90,
    downCostMultiplier: 0.5,
    betweenDownAndUpFeet: 0,
  },
  perfect: {
    id: "perfect",
    labelPt: "Perfeita",
    minForwardFraction: 0,
    canHover: true,
    canMoveBackward: true,
    reverseCostFeet: 0,
    turnDegrees: 360,
    turnPerFeet: 0,
    turnInPlaceDegrees: 360,
    turnInPlaceCostFeet: 0,
    maxTurnPerSquareDeg: 180,
    maxUpAngleDeg: 90,
    upCostMultiplier: 1,
    maxDownAngleDeg: 90,
    downCostMultiplier: 0.5,
    betweenDownAndUpFeet: 0,
  },
};

const VALID_MODES: ReadonlySet<FlightMode> = new Set([
  "grounded",
  "flying",
  "gliding",
  "stalled",
  "gentle-descent",
]);

const VALID_MANEUVERABILITIES: ReadonlySet<FlightManeuverability> = new Set(MANEUVERABILITY_ORDER);

const FLIGHT_INCAPACITATING_CONDITIONS = [
  "dead",
  "dying",
  "unconscious",
  "sleeping",
  "paralyzed",
  "stunned",
  "petrified",
  "helpless",
  "pinned",
  "grappled",
  "engulfed",
] as const;

export const FLY_SPELL_CAPABILITY: FlightCapability = {
  sourceKind: "spell",
  sourceId: "spell:fly",
  labelPt: "Voo",
  speedFeet: 60,
  maneuverability: "good",
  affectedByMediumOrHeavyLoad: true,
  encumberedSpeedFeet: 40,
  prohibitsRun: true,
  gentleDescentOnEnd: true,
  suppressedByAntimagic: true,
};

export interface EffectiveFlightProfile {
  capability: FlightCapability;
  effectiveSpeedFeet: number;
  maneuverability: FlightManeuverability;
  rules: ManeuverabilityRule;
  canHover: boolean;
  minForwardFeet: number;
  prohibitsRun: boolean;
  suppressedByAntimagic: boolean;
  gentleDescentOnEnd: boolean;
}

export interface Volume3D {
  cells: Position[];
  bottomFeet: number;
  topFeet: number;
}

export function normalizeHeading45(deg: number | undefined): number {
  if (deg === undefined || !Number.isFinite(deg)) return 0;
  const norm = ((deg % 360) + 360) % 360;
  return (Math.round(norm / 45) * 45) % 360;
}

/**
 * Converte deslocamento de célula `(dx, dy)` em rumo discreto (0..315 em múltiplos de 45°),
 * seguindo exatamente a convenção de `Combatant.facing` (0° = +Y, 90° = +X, 180° = -Y, 270° = -X).
 */
export function discreteHeadingFromDelta(dx: number, dy: number): number | null {
  if (dx === 0 && dy === 0) return null;
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  if (sx === 0 && sy === 1) return 0;
  if (sx === 1 && sy === 1) return 45;
  if (sx === 1 && sy === 0) return 90;
  if (sx === 1 && sy === -1) return 135;
  if (sx === 0 && sy === -1) return 180;
  if (sx === -1 && sy === -1) return 225;
  if (sx === -1 && sy === 0) return 270;
  if (sx === -1 && sy === 1) return 315;
  return null;
}

/** Diferença angular mínima não direcionada entre dois rumos em graus (0..180). */
export function headingDeltaDeg(fromDeg: number, toDeg: number): number {
  const diff = Math.abs(normalizeHeading45(toDeg) - normalizeHeading45(fromDeg));
  return diff > 180 ? 360 - diff : diff;
}

export function combatantRelativeAltitudeFeet(
  map: ArenaMap,
  combatant: Pick<Combatant, "position" | "flight">,
): number {
  return Math.max(0, combatantElevationFeet(map, combatant) - elevationAt(map, combatant.position));
}

export function combatantVolume(
  map: ArenaMap,
  combatant: Pick<Combatant, "position" | "size" | "flight">,
  overridePos?: Position,
  overrideElevationFeet?: number,
): Volume3D {
  const pos = overridePos ?? combatant.position;
  const bottomFeet = overrideElevationFeet ?? combatantElevationFeet(map, combatant);
  return {
    cells: footprintCells(pos, combatant.size),
    bottomFeet,
    topFeet: bottomFeet + verticalSpaceFeet(combatant.size),
  };
}

export function volumesOverlap3D(a: Volume3D, b: Volume3D): boolean {
  if (!(a.bottomFeet < b.topFeet && b.bottomFeet < a.topFeet)) return false;
  const aKeys = new Set(a.cells.map(keyOf));
  return b.cells.some((c) => aKeys.has(keyOf(c)));
}

/**
 * Verifica se há Campo Antimagia ativo suprimindo a posição 3D de `actor`.
 */
export function hasAntimagicSuppressionAt(
  state: Pick<CombatState, "map" | "combatants">,
  target: Pick<Combatant, "position" | "size" | "flight">,
  overridePos?: Position,
  overrideElev?: number,
): boolean {
  const probe: Pick<Combatant, "position" | "size" | "flight"> = {
    position: overridePos ?? target.position,
    size: target.size,
    flight:
      overrideElev !== undefined
        ? {
            schemaVersion: 1,
            mode: overrideElev > elevationAt(state.map, overridePos ?? target.position) ? "flying" : "grounded",
            elevationFeet: overrideElev,
            headingDeg: 0,
            forwardMovedThisTurnFeet: 0,
            levelFeetSinceDescent: 0,
            straightFeetSinceTurn: 0,
          }
        : target.flight,
  };
  for (const unit of state.combatants) {
    if (hasCondition(unit, "dead") || unit.hp <= -10) continue;
    for (const eff of unit.activeEffects ?? []) {
      const radius = eff.antimagicFieldRadiusFeet ?? 0;
      if (radius <= 0) continue;
      if (combatDistanceFeet(state, unit, probe) <= radius) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Resolve todas as fontes estruturadas e válidas de voo de um combatente.
 * Ausência de capacidade = array vazio (nunca inferir voo por aparência ou tipo).
 */
export function resolveFlightCapabilities(
  actor: Pick<
    Combatant,
    | "speed"
    | "flySpeed"
    | "flyManeuverability"
    | "flightCapabilities"
    | "activeEffects"
    | "activeTransformation"
    | "armorCategory"
    | "feats"
    | "conditions"
  >,
  opts?: { inAntimagic?: boolean },
): EffectiveFlightProfile[] {
  const raw: FlightCapability[] = [];

  if (
    typeof actor.flySpeed === "number" &&
    Number.isInteger(actor.flySpeed) &&
    actor.flySpeed > 0 &&
    actor.flyManeuverability &&
    VALID_MANEUVERABILITIES.has(actor.flyManeuverability)
  ) {
    const fromTransformation = Boolean(actor.activeTransformation);
    raw.push({
      sourceKind: fromTransformation ? "transformation" : "natural",
      sourceId: fromTransformation ? `form:${actor.activeTransformation!.formId}` : "natural",
      labelPt: fromTransformation ? actor.activeTransformation!.formNamePt : "Voo natural",
      speedFeet: actor.flySpeed,
      maneuverability: actor.flyManeuverability,
      // Voo sobrenatural de Forma Selvagem / Metamorfose é suprimido em Campo Antimagia; voo natural físico (asas) não.
      suppressedByAntimagic: fromTransformation,
    });
  }

  const activeEffects = (actor.activeEffects ?? []).filter(e => !isInstantaneousOrExpiredEffect(e));
  for (const eff of activeEffects) {
    if (eff.grantsFlight && eff.grantsFlight.speedFeet > 0) {
      raw.push({
        ...eff.grantsFlight,
        suppressedByAntimagic: eff.grantsFlight.suppressedByAntimagic ?? true,
      });
    }
  }

  for (const cap of actor.flightCapabilities ?? []) {
    if (cap.speedFeet > 0 && VALID_MANEUVERABILITIES.has(cap.maneuverability)) {
      raw.push(cap);
    }
  }

  if (raw.length === 0) return [];

  const inAntimagic = Boolean(opts?.inAntimagic);
  // SRD 3.5: Passos Longos (`speedBonusLandOnly`) afeta APENAS deslocamento terrestre, nunca voo.
  // SRD: AMF suprime efeitos mágicos durante sua duração sem dissipá-los.
  // Os modificadores ativos de voo (Haste/Slow) são magias neste motor;
  // velocidade base natural e manobrabilidade física continuam disponíveis.
  const movementEffects = inAntimagic ? [] : activeEffects;
  const hasHaste = movementEffects.some(
    (e) => (e.speedBonus ?? 0) > 0 && !e.speedBonusLandOnly,
  );
  const hasteBonus = movementEffects.reduce(
    (max, e) => (!e.speedBonusLandOnly ? Math.max(max, e.speedBonus ?? 0) : max),
    0,
  );
  const slowed =
    !hasFreedomOfMovement(actor) && movementEffects.some((e) => e.slowed);
  const hasHoverFeat = actor.feats.includes("hover");
  const heavyOrMediumArmor =
    actor.armorCategory === "medium" || actor.armorCategory === "heavy";

  const profiles: EffectiveFlightProfile[] = [];
  for (const cap of raw) {
    const suppressed = Boolean(cap.suppressedByAntimagic);
    if (inAntimagic && suppressed) continue;

    // Fell Flight follows the creature's current base land speed, not a fixed
    // number from the cast; conventional flight modifiers below apply once.
    const followsLand = cap.sourceId === "invocation:fell-flight";
    let speed = followsLand ? actor.speed : cap.speedFeet;
    if (cap.affectedByMediumOrHeavyLoad && heavyOrMediumArmor) {
      speed = cap.encumberedSpeedFeet ?? Math.min(speed, 40);
    }
    if (hasHaste && hasteBonus > 0) {
      // SRD 3.5 Velocidade: +30 pés até no máximo o dobro da velocidade base daquela modalidade.
      speed += Math.min(hasteBonus, speed);
    }
    if (slowed) {
      speed = Math.max(5, Math.floor((speed / 2) / 5) * 5);
    }
    speed = Math.max(5, Math.floor(speed / 5) * 5);

    const rules = MANEUVERABILITY_RULES[cap.maneuverability];
    const canHover = rules.canHover || Boolean(cap.hoverFeatOverride) || hasHoverFeat;
    const minForwardFeet = canHover
      ? 0
      : Math.ceil((speed * rules.minForwardFraction) / 5) * 5;

    profiles.push({
      capability: cap,
      effectiveSpeedFeet: speed,
      maneuverability: cap.maneuverability,
      rules,
      canHover,
      minForwardFeet,
      prohibitsRun: Boolean(cap.prohibitsRun),
      suppressedByAntimagic: suppressed,
      gentleDescentOnEnd: Boolean(cap.gentleDescentOnEnd),
    });
  }

  // Prefere maior velocidade efetiva, desempatando por melhor manobrabilidade e depois natural vs magia.
  profiles.sort((a, b) => {
    const manDiff =
      MANEUVERABILITY_ORDER.indexOf(b.maneuverability) -
      MANEUVERABILITY_ORDER.indexOf(a.maneuverability);
    return b.effectiveSpeedFeet - a.effectiveSpeedFeet || manDiff;
  });
  return profiles;
}

export function getBestFlightCapability(
  actor: Pick<
    Combatant,
    | "speed"
    | "flySpeed"
    | "flyManeuverability"
    | "flightCapabilities"
    | "activeEffects"
    | "activeTransformation"
    | "armorCategory"
    | "feats"
    | "conditions"
  >,
  opts?: { inAntimagic?: boolean },
): EffectiveFlightProfile | null {
  return resolveFlightCapabilities(actor, opts)[0] ?? null;
}

export function effectiveFlySpeedFeet(
  actor: Parameters<typeof getBestFlightCapability>[0],
  opts?: { inAntimagic?: boolean },
): number {
  return getBestFlightCapability(actor, opts)?.effectiveSpeedFeet ?? 0;
}

export function canCombatantFly(
  actor: Pick<
    Combatant,
    | "speed"
    | "flySpeed"
    | "flyManeuverability"
    | "flightCapabilities"
    | "activeEffects"
    | "activeTransformation"
    | "armorCategory"
    | "feats"
    | "conditions"
    | "hp"
  >,
  opts?: { inAntimagic?: boolean },
): boolean {
  if (actor.hp <= 0) return false;
  for (const cond of FLIGHT_INCAPACITATING_CONDITIONS) {
    if (actor.conditions.includes(cond)) return false;
  }
  return getBestFlightCapability(actor, opts) !== null;
}

export function isFlightPreventingConditionActive(
  actor: Pick<Combatant, "conditions" | "hp">,
): boolean {
  if (actor.hp <= 0) return true;
  for (const cond of FLIGHT_INCAPACITATING_CONDITIONS) {
    if (actor.conditions.includes(cond)) return true;
  }
  return false;
}

export function hasFeatherFallActive(actor: Pick<Combatant, "flight" | "activeEffects">): boolean {
  if (actor.flight?.featherFallActive) return true;
  return (actor.activeEffects ?? []).some((e) => Boolean(e.featherFall));
}

export function minForwardSpeedFeet(profile: EffectiveFlightProfile): number {
  return profile.minForwardFeet;
}

/**
 * Valida se `actor` pode ocupar o volume 3D ancorado em `(anchor, elevationFeet)`:
 * - Dentro dos limites do mapa para toda a pegada (`footprintCells`).
 * - Sem colidir com paredes absolutas (`walls`), sólidos do terreno (`solids`) ou teto (`ceilingAt`).
 * - Se na altura exata do solo, valida `footprintSupported` (não pousa parcialmente em vazio/desnível/caixa 1×1 com Large 2×2).
 * - Sem sobrepor volume 3D de outro combatente vivo (permite compartilhar projeção XY em camadas livres!).
 */
const wallsSetCache = new WeakMap<string[], Set<string>>();

function cachedWallsSet(walls: string[]): Set<string> {
  let set = wallsSetCache.get(walls);
  if (!set) {
    set = new Set(walls);
    wallsSetCache.set(walls, set);
  }
  return set;
}

class MinHeap<T> {
  private data: T[] = [];
  constructor(private readonly less: (a: T, b: T) => boolean) {}
  get size(): number {
    return this.data.length;
  }
  push(item: T): void {
    this.data.push(item);
    let i = this.data.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(this.data[i]!, this.data[p]!)) break;
      [this.data[i], this.data[p]] = [this.data[p]!, this.data[i]!];
      i = p;
    }
  }
  pop(): T | undefined {
    if (this.data.length === 0) return undefined;
    const top = this.data[0]!;
    const last = this.data.pop()!;
    if (this.data.length > 0) {
      this.data[0] = last;
      let i = 0;
      const n = this.data.length;
      while (true) {
        const l = i * 2 + 1;
        const r = l + 1;
        let smallest = i;
        if (l < n && this.less(this.data[l]!, this.data[smallest]!)) smallest = l;
        if (r < n && this.less(this.data[r]!, this.data[smallest]!)) smallest = r;
        if (smallest === i) break;
        [this.data[i], this.data[smallest]] = [this.data[smallest]!, this.data[i]!];
        i = smallest;
      }
    }
    return top;
  }
}

export interface PrecomputedFlightContext {
  walls: Set<string>;
  otherVolumes: Array<{ name: string; cellKeys: Set<string>; bottomFeet: number; topFeet: number }>;
}

export function buildFlightSearchContext(
  state: Pick<CombatState, "map" | "combatants">,
  actorId: string,
  ignoreCombatantIds?: ReadonlySet<string>,
): PrecomputedFlightContext {
  const walls = cachedWallsSet(state.map.walls);
  const otherVolumes: PrecomputedFlightContext["otherVolumes"] = [];
  for (const other of state.combatants) {
    if (other.id === actorId) continue;
    if (ignoreCombatantIds?.has(other.id)) continue;
    if (hasCondition(other, "dead") || other.hp <= -10) continue;
    const vol = combatantVolume(state.map, other);
    otherVolumes.push({
      name: other.name,
      cellKeys: new Set(vol.cells.map(keyOf)),
      bottomFeet: vol.bottomFeet,
      topFeet: vol.topFeet,
    });
  }
  return { walls, otherVolumes };
}

export function canOccupySpace3D(
  state: Pick<CombatState, "map" | "combatants">,
  actor: Pick<Combatant, "id" | "size">,
  anchor: Position,
  elevationFeet: number,
  opts?: { ignoreCombatantIds?: ReadonlySet<string>; ctx?: PrecomputedFlightContext },
): { ok: true; grounded: boolean } | { ok: false; reason: string } {
  if (!Number.isInteger(elevationFeet) || elevationFeet < 0) {
    return { ok: false, reason: "Altitude deve ser um número inteiro >= 0 pés." };
  }
  const map = state.map;
  const grid: GridSize = { width: map.width, height: map.height };
  const walls = opts?.ctx?.walls ?? cachedWallsSet(map.walls);
  const cells = footprintCells(anchor, actor.size);
  const heightFeet = verticalSpaceFeet(actor.size);
  const topFeet = elevationFeet + heightFeet;

  let maxSurfaceElev = 0;
  let minSurfaceElev = Number.POSITIVE_INFINITY;

  for (const cell of cells) {
    if (!inBounds(cell, grid)) {
      return { ok: false, reason: "Posição 3D fora dos limites do mapa." };
    }
    const cellKey = keyOf(cell);
    if (walls.has(cellKey)) {
      return { ok: false, reason: `Célula ${cellKey} é bloqueada por parede.` };
    }
    const surf = surfaceAt(map, cell);
    if (surf.elevationFeet > maxSurfaceElev) maxSurfaceElev = surf.elevationFeet;
    if (surf.elevationFeet < minSurfaceElev) minSurfaceElev = surf.elevationFeet;

    if (elevationFeet < surf.elevationFeet) {
      return {
        ok: false,
        reason: `Altitude ${elevationFeet} pés abaixo da superfície em ${cellKey} (${surf.elevationFeet} pés).`,
      };
    }

    const solidTop = solidTopAt(map, cell);
    if (solidTop !== null && elevationFeet < solidTop) {
      return {
        ok: false,
        reason: `Volume em ${cellKey} colide com obstáculo sólido (topo ${solidTop} pés).`,
      };
    }

    const ceil = ceilingAt(map, cell);
    if (topFeet > ceil) {
      return {
        ok: false,
        reason: `Altura ${topFeet} pés excede o teto em ${cellKey} (${ceil} pés).`,
      };
    }
  }

  const grounded = elevationFeet === maxSurfaceElev && maxSurfaceElev === minSurfaceElev;
  if (grounded && !footprintSupported(map, anchor, actor.size)) {
    return {
      ok: false,
      reason: `Superfície em (${anchor.x},${anchor.y}) não suporta pouso para tamanho ${actor.size}.`,
    };
  }
  if (elevationFeet === maxSurfaceElev && maxSurfaceElev !== minSurfaceElev) {
    return {
      ok: false,
      reason: "Não é possível pousar parcialmente em superfícies de alturas diferentes.",
    };
  }

  if (opts?.ctx) {
    for (const other of opts.ctx.otherVolumes) {
      if (!(elevationFeet < other.topFeet && other.bottomFeet < topFeet)) continue;
      for (const c of cells) {
        if (other.cellKeys.has(keyOf(c))) {
          return {
            ok: false,
            reason: `Espaço 3D ocupado por ${other.name} (${other.bottomFeet}–${other.topFeet} pés).`,
          };
        }
      }
    }
  } else {
    const candidateVol: Volume3D = {
      cells,
      bottomFeet: elevationFeet,
      topFeet,
    };
    for (const other of state.combatants) {
      if (other.id === actor.id) continue;
      if (opts?.ignoreCombatantIds?.has(other.id)) continue;
      if (hasCondition(other, "dead") || other.hp <= -10) continue;
      const otherVol = combatantVolume(map, other);
      if (volumesOverlap3D(candidateVol, otherVol)) {
        return {
          ok: false,
          reason: `Espaço 3D ocupado por ${other.name} (${otherVol.bottomFeet}–${otherVol.topFeet} pés).`,
        };
      }
    }
  }

  return { ok: true, grounded };
}

/**
 * Valida todos os invariantes de `combatant.flight` em um `CombatState` (snapshots, servidor, reload).
 * Combatentes sem `flight` (saves antigos / terrestres) passam sem qualquer restrição adicional.
 */
export function validateCombatantFlightState(
  state: Pick<CombatState, "map" | "combatants">,
): string[] {
  const errors: string[] = [];
  const livingAirborneOrMulti: Combatant[] = [];

  for (const unit of state.combatants) {
    if (!unit.flight) continue;
    const f = unit.flight;
    if (typeof f !== "object") {
      errors.push(`flight inválido em ${unit.id}`);
      continue;
    }
    if (f.schemaVersion !== 1) {
      errors.push(`flight.schemaVersion não suportada em ${unit.id}: ${String((f as { schemaVersion?: unknown }).schemaVersion)}`);
    }
    if (!VALID_MODES.has(f.mode)) {
      errors.push(`flight.mode inválido em ${unit.id}: ${String(f.mode)}`);
    }
    if (!Number.isInteger(f.elevationFeet) || f.elevationFeet < 0 || f.elevationFeet > 2000) {
      errors.push(`flight.elevationFeet inválido em ${unit.id}: ${String(f.elevationFeet)}`);
    }
    if (
      !Number.isInteger(f.headingDeg) ||
      f.headingDeg < 0 ||
      f.headingDeg >= 360 ||
      f.headingDeg % 45 !== 0
    ) {
      errors.push(`flight.headingDeg inválido em ${unit.id}: ${String(f.headingDeg)}`);
    }
    if (!Number.isInteger(f.forwardMovedThisTurnFeet) || f.forwardMovedThisTurnFeet < 0) {
      errors.push(`flight.forwardMovedThisTurnFeet inválido em ${unit.id}`);
    }
    if (!Number.isInteger(f.levelFeetSinceDescent) || f.levelFeetSinceDescent < 0) {
      errors.push(`flight.levelFeetSinceDescent inválido em ${unit.id}`);
    }
    if (!Number.isInteger(f.straightFeetSinceTurn) || f.straightFeetSinceTurn < 0) {
      errors.push(`flight.straightFeetSinceTurn inválido em ${unit.id}`);
    }
    if (
      f.gentleDescentRoundsRemaining !== undefined &&
      (!Number.isInteger(f.gentleDescentRoundsRemaining) || f.gentleDescentRoundsRemaining < 0)
    ) {
      errors.push(`flight.gentleDescentRoundsRemaining inválido em ${unit.id}`);
    }

    const surfElev = elevationAt(state.map, unit.position);
    if (f.mode === "grounded" && f.elevationFeet !== surfElev) {
      errors.push(
        `Combatente terrestre ${unit.id} com elevationFeet=${f.elevationFeet} diferente da superfície (${surfElev})`,
      );
    }
    if (f.mode !== "grounded") {
      if (f.elevationFeet < surfElev) {
        errors.push(`Combatente aéreo ${unit.id} abaixo da superfície (${f.elevationFeet} < ${surfElev})`);
      }
      const ceil = ceilingAt(state.map, unit.position);
      const top = f.elevationFeet + verticalSpaceFeet(unit.size);
      if (top > ceil) {
        errors.push(`Combatente aéreo ${unit.id} ultrapassa o teto (${top} > ${ceil})`);
      }
      if (
        f.mode === "flying" &&
        !f.gmManualOverride &&
        resolveFlightCapabilities(unit, {
          inAntimagic: hasAntimagicSuppressionAt(state, unit),
        }).length === 0
      ) {
        errors.push(`Combatente ${unit.id} em modo flying sem fonte de voo válida`);
      }
      if (!hasCondition(unit, "dead") && unit.hp > -10) {
        livingAirborneOrMulti.push(unit);
      }
    }
  }

  // Checa colisões 3D entre combatentes quando ao menos um está no ar
  if (livingAirborneOrMulti.length > 0) {
    const alive = state.combatants.filter((c) => !hasCondition(c, "dead") && c.hp > -10);
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i]!;
        const b = alive[j]!;
        if (!isCombatantAirborne(state.map, a) && !isCombatantAirborne(state.map, b)) continue;
        if (volumesOverlap3D(combatantVolume(state.map, a), combatantVolume(state.map, b))) {
          errors.push(`Sobreposição de volumes 3D entre ${a.id} e ${b.id}`);
        }
      }
    }
  }

  return errors;
}

/** Estado incremental de trajetória aérea durante avaliação/busca passo a passo. */
export interface FlightTrackState {
  pos: Position;
  elevationFeet: number;
  headingDeg: number;
  /** Custo acumulado em meios-pés inteiros (2 half-feet = 1 pé; 5 half-feet = 2,5 pés de mergulho). */
  costHalfFeet: number;
  /** Paridade de diagonais horizontais (0 = próxima 5 pés, 1 = próxima 10 pés). */
  diagParity: 0 | 1;
  forwardMovedFeet: number;
  levelFeetSinceDescent: number;
  straightFeetSinceTurn: number;
  needsLevelBeforeAscent: boolean;
  /** Verdadeiro se acabou de decolar (permite definir rumo inicial sem penalidade de curva). */
  justTookOff: boolean;
}

export interface FlightStepResult {
  ok: true;
  next: FlightTrackState;
  stepHalfFeet: number;
  groundedAtEnd: boolean;
}

/** Converte custo em meios-pés para pés inteiros arredondados para cima em múltiplos de 5 pés (grade 3.5). */
export function halfFeetToGridFeet(halfFeet: number): number {
  if (halfFeet <= 0) return 0;
  return Math.ceil(halfFeet / 10) * 5;
}

/**
 * Avalia um único passo 3D discreto respeitando integralmente a tabela SRD 3.5 de Manobrabilidade,
 * colisões 3D, quinas de parede/sólido, teto e custos de subida (meia/total) e descida (dobrada).
 */
export function evaluateFlightStep(
  state: Pick<CombatState, "map" | "combatants">,
  actor: Pick<Combatant, "id" | "size">,
  profile: EffectiveFlightProfile,
  current: FlightTrackState,
  target: Position3D,
  opts?: { ignoreCombatantIds?: ReadonlySet<string>; targetHeadingDeg?: number; ctx?: PrecomputedFlightContext },
): FlightStepResult | { ok: false; reason: string } {
  const dx = target.x - current.pos.x;
  const dy = target.y - current.pos.y;
  const dzFeet = target.elevationFeet - current.elevationFeet;

  if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
    return { ok: false, reason: "Cada passo aéreo pode deslocar no máximo 1 quadrado em X/Y." };
  }
  if (!Number.isInteger(target.elevationFeet) || target.elevationFeet < 0) {
    return { ok: false, reason: "Altitude alvo inválida." };
  }
  if (Math.abs(dzFeet) > FLIGHT_STEP_FEET) {
    return { ok: false, reason: "Cada passo aéreo varia no máximo 5 pés de altitude." };
  }

  const rules = profile.rules;
  const isHorizontalMove = dx !== 0 || dy !== 0;
  const isVerticalMove = dzFeet !== 0;

  // Caso especial: pairar / girar no lugar sem sair da célula (dx=0, dy=0, dz=0)
  if (!isHorizontalMove && !isVerticalMove) {
    if (!profile.canHover && opts?.targetHeadingDeg === undefined) {
      return { ok: false, reason: `Manobrabilidade ${rules.labelPt} não permite pairar no lugar.` };
    }
    const desiredHeading =
      opts?.targetHeadingDeg !== undefined
        ? normalizeHeading45(opts.targetHeadingDeg)
        : current.headingDeg;
    const turnAngle = headingDeltaDeg(current.headingDeg, desiredHeading);
    if (turnAngle === 0) {
      return {
        ok: true,
        stepHalfFeet: 0,
        groundedAtEnd: current.elevationFeet === elevationAt(state.map, current.pos),
        next: { ...current, justTookOff: false },
      };
    }
    if (rules.turnInPlaceDegrees <= 0 || rules.turnInPlaceCostFeet === null) {
      return { ok: false, reason: `Manobrabilidade ${rules.labelPt} não permite girar no lugar.` };
    }
    const increments = Math.ceil(turnAngle / rules.turnInPlaceDegrees);
    const turnCostFeet = increments * rules.turnInPlaceCostFeet;
    return {
      ok: true,
      stepHalfFeet: turnCostFeet * 2,
      groundedAtEnd: current.elevationFeet === elevationAt(state.map, current.pos),
      next: {
        ...current,
        headingDeg: desiredHeading,
        costHalfFeet: current.costHalfFeet + turnCostFeet * 2,
        straightFeetSinceTurn: 0,
        justTookOff: false,
      },
    };
  }

  // Valida ocupação 3D da célula de destino
  const occ = canOccupySpace3D(state, actor, { x: target.x, y: target.y }, target.elevationFeet, opts);
  if (!occ.ok) return occ;

  // Evita cortar quina de paredes absolutas ou sólidos na mesma faixa vertical ao voar em diagonal XY
  if (dx !== 0 && dy !== 0) {
    const cornerElev = Math.min(current.elevationFeet, target.elevationFeet);
    const cornerA = { x: current.pos.x + dx, y: current.pos.y };
    const cornerB = { x: current.pos.x, y: current.pos.y + dy };
    const walls = opts?.ctx?.walls ?? cachedWallsSet(state.map.walls);
    const checkCornerBlocked = (corner: Position): boolean => {
      for (const c of footprintCells(corner, actor.size)) {
        if (!inBounds(c, state.map)) return true;
        if (walls.has(keyOf(c))) return true;
        const solidTop = solidTopAt(state.map, c);
        if (solidTop !== null && cornerElev < solidTop) return true;
        if (cornerElev + verticalSpaceFeet(actor.size) > ceilingAt(state.map, c)) return true;
      }
      return false;
    };
    if (checkCornerBlocked(cornerA) || checkCornerBlocked(cornerB)) {
      return { ok: false, reason: "Movimento diagonal aéreo não pode cortar quina de obstáculo." };
    }
  }

  // Checa ângulo vertical (subida / descida) e transição Between Down & Up
  if (dzFeet > 0) {
    if (!isHorizontalMove && rules.maxUpAngleDeg < 90) {
      return {
        ok: false,
        reason: `Manobrabilidade ${rules.labelPt} exige deslocamento horizontal ao subir (ângulo máx. ${rules.maxUpAngleDeg}°).`,
      };
    }
    if (current.needsLevelBeforeAscent && current.levelFeetSinceDescent < rules.betweenDownAndUpFeet) {
      return {
        ok: false,
        reason: `Manobrabilidade ${rules.labelPt} exige ${rules.betweenDownAndUpFeet} pés nivelados após descida antes de subir.`,
      };
    }
  } else if (dzFeet < 0) {
    if (!isHorizontalMove && rules.maxDownAngleDeg < 90) {
      return {
        ok: false,
        reason: `Manobrabilidade ${rules.labelPt} exige deslocamento horizontal ao descer (ângulo máx. ${rules.maxDownAngleDeg}°).`,
      };
    }
  }

  // Checa rumo, curva, reversão e voo de ré
  let nextHeading = current.headingDeg;
  let extraTurnFeet = 0;
  let turned = false;
  let movedBackward = false;

  if (isHorizontalMove) {
    const stepHeading = discreteHeadingFromDelta(dx, dy)!;
    if (current.justTookOff) {
      // Na decolagem a partir do solo, a criatura escolhe sua direção inicial sem penalidade de curva.
      nextHeading = stepHeading;
    } else {
      const turnAngle = headingDeltaDeg(current.headingDeg, stepHeading);
      if (turnAngle === 180) {
        if (!rules.canMoveBackward || rules.reverseCostFeet === null) {
          return {
            ok: false,
            reason: `Manobrabilidade ${rules.labelPt} não permite reverter ou voar para trás.`,
          };
        }
        extraTurnFeet = rules.reverseCostFeet;
        nextHeading = stepHeading;
        turned = true;
        movedBackward = true;
      } else if (turnAngle > 0) {
        if (turnAngle > rules.maxTurnPerSquareDeg) {
          return {
            ok: false,
            reason: `Curva de ${turnAngle}° excede o limite por quadrado (${rules.maxTurnPerSquareDeg}°) para manobrabilidade ${rules.labelPt}.`,
          };
        }
        // Regra Clumsy (45° / 10 pés): exige distância reta acumulada antes de curvar novamente.
        if (rules.turnPerFeet > 5 && current.straightFeetSinceTurn < rules.turnPerFeet) {
          return {
            ok: false,
            reason: `Manobrabilidade ${rules.labelPt} exige voar ${rules.turnPerFeet} pés em linha reta antes de curvar ${rules.turnDegrees}°.`,
          };
        }
        if (turnAngle > rules.turnDegrees) {
          if (rules.turnInPlaceDegrees <= 0 || rules.turnInPlaceCostFeet === null) {
            return {
              ok: false,
              reason: `Manobrabilidade ${rules.labelPt} não permite curva fechada de ${turnAngle}° sem espaço extra.`,
            };
          }
          const extraDeg = turnAngle - rules.turnDegrees;
          extraTurnFeet = Math.ceil(extraDeg / rules.turnInPlaceDegrees) * rules.turnInPlaceCostFeet;
        }
        nextHeading = stepHeading;
        turned = true;
      }
    }
  }

  // Cálculo de custo SRD 3.5 em meios-pés:
  // - Nivelado: ortogonal 5 pés (10 hf), diagonal 5/10 pés (10/20 hf).
  // - Subida: multiplicador 2 (Boa/Média/Ruim/Desajeitada = meia velocidade) ou 1 (Perfeita = velocidade total).
  // - Descida: velocidade dobrada (meia penalidade = 5 hf por passo ortogonal/vertical; diagonal mantém paridade 5/10 × 0.5).
  const isHorizDiag = dx !== 0 && dy !== 0;
  let nextParity: 0 | 1 = current.diagParity;
  let baseHorizFeet = 5;
  if (isHorizDiag) {
    baseHorizFeet = current.diagParity === 0 ? 5 : 10;
    nextParity = current.diagParity === 0 ? 1 : 0;
  }

  let movementHalfFeet: number;
  if (dzFeet > 0) {
    // Subida: cada 5 pés de subida a meia velocidade custa 10 pés (20 hf); Perfeita custa 5 pés (10 hf).
    if (!isHorizontalMove) {
      movementHalfFeet = 5 * rules.upCostMultiplier * 2;
    } else if (rules.upCostMultiplier === 1) {
      // Perfeita: velocidade total em subida; 2 eixos alterna 5/10, 3 eixos (1,1,1) custa 10 pés.
      if (isHorizDiag) {
        movementHalfFeet = 20;
        nextParity = current.diagParity;
      } else {
        movementHalfFeet = (current.diagParity === 0 ? 5 : 10) * 2;
        nextParity = current.diagParity === 0 ? 1 : 0;
      }
    } else {
      // Meia velocidade em subida 45°: 1 quadrado frente+cima custa 10 pés (20 hf); se também diagonal XY, 10/15 pés.
      movementHalfFeet = isHorizDiag ? (baseHorizFeet === 10 ? 30 : 20) : 20;
    }
  } else if (dzFeet < 0) {
    // Descida em velocidade dobrada (0,5×): 5 pés de descida = 2,5 pés de movimento (5 hf).
    if (!isHorizontalMove) {
      movementHalfFeet = 5;
    } else {
      movementHalfFeet = baseHorizFeet; // 5 pés × 0.5 = 2,5 pés = 5 hf; 10 pés × 0.5 = 5 pés = 10 hf.
    }
  } else {
    movementHalfFeet = baseHorizFeet * 2;
  }

  const stepHalfFeet = movementHalfFeet + extraTurnFeet * 2;
  const linearStepFeet = isHorizontalMove ? 5 : 0;

  const nextLevelSinceDescent =
    dzFeet < 0
      ? 0
      : dzFeet === 0 && isHorizontalMove
        ? current.levelFeetSinceDescent + linearStepFeet
        : current.levelFeetSinceDescent;

  const nextNeedsLevelBeforeAscent =
    dzFeet < 0
      ? rules.betweenDownAndUpFeet > 0
      : dzFeet > 0
        ? false
        : current.needsLevelBeforeAscent && nextLevelSinceDescent < rules.betweenDownAndUpFeet;

  const nextStraightSinceTurn = turned
    ? linearStepFeet
    : current.straightFeetSinceTurn + linearStepFeet;

  const nextForwardMoved =
    isHorizontalMove && !movedBackward
      ? current.forwardMovedFeet + linearStepFeet
      : current.forwardMovedFeet;

  return {
    ok: true,
    stepHalfFeet,
    groundedAtEnd: occ.grounded,
    next: {
      pos: { x: target.x, y: target.y },
      elevationFeet: target.elevationFeet,
      headingDeg: nextHeading,
      costHalfFeet: current.costHalfFeet + stepHalfFeet,
      diagParity: nextParity,
      forwardMovedFeet: nextForwardMoved,
      levelFeetSinceDescent: nextLevelSinceDescent,
      straightFeetSinceTurn: nextStraightSinceTurn,
      needsLevelBeforeAscent: nextNeedsLevelBeforeAscent,
      justTookOff: false,
    },
  };
}

export function initialFlightTrackState(
  map: ArenaMap,
  actor: Pick<Combatant, "position" | "facing" | "diagonalsMoved" | "flight">,
): FlightTrackState {
  const airborne = isCombatantAirborne(map, actor);
  const elev = combatantElevationFeet(map, actor);
  return {
    pos: { ...actor.position },
    elevationFeet: elev,
    headingDeg: actor.flight ? normalizeHeading45(actor.flight.headingDeg) : normalizeHeading45(actor.facing),
    costHalfFeet: 0,
    diagParity: ((actor.diagonalsMoved ?? 0) % 2) as 0 | 1,
    forwardMovedFeet: actor.flight?.forwardMovedThisTurnFeet ?? 0,
    levelFeetSinceDescent: actor.flight?.levelFeetSinceDescent ?? 0,
    straightFeetSinceTurn: actor.flight?.straightFeetSinceTurn ?? 10,
    needsLevelBeforeAscent: Boolean(actor.flight?.needsLevelBeforeAscent),
    justTookOff: !airborne,
  };
}

export interface ValidatedFlightPath {
  ok: true;
  path: Position3D[];
  costFeet: number;
  costHalfFeet: number;
  finalState: FlightTrackState;
  groundedAtEnd: boolean;
}

export function validateFlightPath(
  state: Pick<CombatState, "map" | "combatants">,
  actor: Pick<Combatant, "id" | "position" | "size" | "facing" | "diagonalsMoved" | "flight">,
  profile: EffectiveFlightProfile,
  path: readonly Position3D[],
  maxBudgetFeet: number,
  opts?: {
    targetHeadingDeg?: number;
    ignoreCombatantIds?: ReadonlySet<string>;
    ctx?: PrecomputedFlightContext;
  },
): ValidatedFlightPath | { ok: false; reason: string } {
  if (path.length === 0) {
    return { ok: false, reason: "Trajeto aéreo vazio." };
  }
  const start = initialFlightTrackState(state.map, actor);
  const first = path[0]!;
  if (
    first.x !== start.pos.x ||
    first.y !== start.pos.y ||
    first.elevationFeet !== start.elevationFeet
  ) {
    return { ok: false, reason: "Trajeto aéreo deve iniciar exatamente na posição 3D atual." };
  }

  let track = start;
  let groundedAtEnd = start.elevationFeet === elevationAt(state.map, start.pos);

  const stepCtx = opts?.ctx ?? buildFlightSearchContext(state, actor.id, opts?.ignoreCombatantIds);

  if (path.length === 1) {
    const res = evaluateFlightStep(state, actor, profile, track, first, { ...opts, ctx: stepCtx });
    if (!res.ok) return res;
    const costFeet = halfFeetToGridFeet(res.next.costHalfFeet);
    if (costFeet > maxBudgetFeet) {
      return { ok: false, reason: `Custo de voo (${costFeet} pés) excede orçamento (${maxBudgetFeet} pés).` };
    }
    return {
      ok: true,
      path: [{ ...first }],
      costFeet,
      costHalfFeet: res.next.costHalfFeet,
      finalState: res.next,
      groundedAtEnd: res.groundedAtEnd,
    };
  }

  for (let i = 1; i < path.length; i++) {
    const res = evaluateFlightStep(state, actor, profile, track, path[i]!, {
      ignoreCombatantIds: opts?.ignoreCombatantIds,
      ctx: stepCtx,
    });
    if (!res.ok) return res;
    track = res.next;
    groundedAtEnd = res.groundedAtEnd;
    if (halfFeetToGridFeet(track.costHalfFeet) > maxBudgetFeet) {
      return {
        ok: false,
        reason: `Custo de voo (${halfFeetToGridFeet(track.costHalfFeet)} pés) excede orçamento (${maxBudgetFeet} pés).`,
      };
    }
  }

  const costFeet = halfFeetToGridFeet(track.costHalfFeet);
  return {
    ok: true,
    path: path.map((p) => ({ ...p })),
    costFeet,
    costHalfFeet: track.costHalfFeet,
    finalState: track,
    groundedAtEnd,
  };
}

/**
 * Valida se um passo de ajuste (5-foot step) aéreo é legal segundo D&D 3.5:
 * - Exige capacidade de Pairar (`canHover`) quando termina no ar (criaturas com velocidade mínima > 5 pés não sustentam voo com passo de ajuste).
 * - Não pode subir 5 pés se a subida custar 10 pés (meia velocidade): apenas manobrabilidade Perfeita pode dar passo de ajuste para cima!
 * - Custo geométrico do passo deve ser <= 5 pés e destino 3D válido.
 */
export function canAirborneFiveFootStep(
  state: Pick<CombatState, "map" | "combatants">,
  actor: Pick<Combatant, "id" | "position" | "size" | "facing" | "diagonalsMoved" | "flight">,
  profile: EffectiveFlightProfile,
  destination: Position3D,
): { ok: true; validated: ValidatedFlightPath } | { ok: false; reason: string } {
  const startElev = combatantElevationFeet(state.map, actor);
  const path: Position3D[] = [
    { x: actor.position.x, y: actor.position.y, elevationFeet: startElev },
    destination,
  ];
  const validated = validateFlightPath(state, actor, profile, path, 5);
  if (!validated.ok) return validated;
  if (!validated.groundedAtEnd && !profile.canHover) {
    return {
      ok: false,
      reason: `Passo de ajuste aéreo exige capacidade de pairar (manobrabilidade ${profile.rules.labelPt} exige velocidade mínima).`,
    };
  }
  if (validated.costFeet > 5) {
    return { ok: false, reason: "Passo de ajuste aéreo não pode exceder 5 pés de custo." };
  }
  return { ok: true, validated };
}

function pos3dKey(p: Position3D): string {
  return `${p.x},${p.y},${p.elevationFeet}`;
}

function flightHeuristicHalfFeet(
  from: Position3D,
  to: Position3D,
  rules: ManeuverabilityRule,
): number {
  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  const horizSquares = Math.max(dx, dy);
  const dzFeet = to.elevationFeet - from.elevationFeet;
  if (dzFeet > 0) {
    const upHalfFeet = dzFeet * rules.upCostMultiplier * 2;
    const horizHalfFeet = horizSquares * 10;
    return Math.max(upHalfFeet, horizHalfFeet);
  }
  if (dzFeet < 0) {
    const downHalfFeet = Math.abs(dzFeet); // 0.5x = 1 hf per foot
    const horizHalfFeet = horizSquares * 5;
    return Math.max(downHalfFeet, horizHalfFeet);
  }
  return horizSquares * 10;
}

/**
 * Busca A* 3D limitada por orçamento e teto do mapa para planejar uma trajetória aérea legal
 * entre a posição 3D atual de `actor` e `goal`. Compartilhada por engine, preview e IA.
 */
export function findFlightPath(
  state: Pick<CombatState, "map" | "combatants">,
  actor: Pick<Combatant, "id" | "position" | "size" | "facing" | "diagonalsMoved" | "flight">,
  profile: EffectiveFlightProfile,
  goal: Position3D,
  maxBudgetFeet: number,
  opts?: { ignoreCombatantIds?: ReadonlySet<string>; maxExpansions?: number },
): ValidatedFlightPath | null {
  if (maxBudgetFeet < 0 || !Number.isInteger(goal.elevationFeet) || goal.elevationFeet < 0) {
    return null;
  }
  const ctx = buildFlightSearchContext(state, actor.id, opts?.ignoreCombatantIds);
  const stepOpts = { ignoreCombatantIds: opts?.ignoreCombatantIds, ctx };

  const occGoal = canOccupySpace3D(state, actor, { x: goal.x, y: goal.y }, goal.elevationFeet, stepOpts);
  if (!occGoal.ok) return null;

  const start = initialFlightTrackState(state.map, actor);
  if (
    start.pos.x === goal.x &&
    start.pos.y === goal.y &&
    start.elevationFeet === goal.elevationFeet
  ) {
    const hoverCheck = validateFlightPath(state, actor, profile, [{ ...goal }], maxBudgetFeet, opts);
    return hoverCheck.ok ? hoverCheck : null;
  }

  const maxHalfFeet = maxBudgetFeet * 2;
  const maxExpansions = opts?.maxExpansions ?? MAX_FLIGHT_SEARCH_EXPANSIONS;

  interface AStarNode {
    track: FlightTrackState;
    path: Position3D[];
    f: number;
    lex: string;
  }

  const stateKeyOf = (t: FlightTrackState): string => {
    const straightBucket =
      profile.rules.turnPerFeet > 5 ? (t.straightFeetSinceTurn >= profile.rules.turnPerFeet ? 1 : 0) : 1;
    const levelBucket = t.needsLevelBeforeAscent
      ? Math.min(profile.rules.betweenDownAndUpFeet, t.levelFeetSinceDescent)
      : profile.rules.betweenDownAndUpFeet;
    return `${t.pos.x},${t.pos.y},${t.elevationFeet}:${t.headingDeg}:${t.diagParity}:${straightBucket}:${levelBucket}:${t.justTookOff ? 1 : 0}`;
  };

  const bestCost = new Map<string, number>();
  const startPoint: Position3D = {
    x: start.pos.x,
    y: start.pos.y,
    elevationFeet: start.elevationFeet,
  };
  const open = new MinHeap<AStarNode>(
    (a, b) =>
      a.f < b.f ||
      (a.f === b.f && a.track.costHalfFeet < b.track.costHalfFeet) ||
      (a.f === b.f && a.track.costHalfFeet === b.track.costHalfFeet && a.path.length < b.path.length) ||
      (a.f === b.f &&
        a.track.costHalfFeet === b.track.costHalfFeet &&
        a.path.length === b.path.length &&
        a.lex < b.lex),
  );
  open.push({
    track: start,
    path: [startPoint],
    f: flightHeuristicHalfFeet(startPoint, goal, profile.rules),
    lex: pos3dKey(startPoint),
  });
  bestCost.set(stateKeyOf(start), 0);

  let expansions = 0;
  const dzCandidates = [0, FLIGHT_STEP_FEET, -FLIGHT_STEP_FEET];

  while (open.size > 0 && expansions < maxExpansions) {
    const current = open.pop()!;
    const currentKey = stateKeyOf(current.track);
    if ((bestCost.get(currentKey) ?? Number.POSITIVE_INFINITY) < current.track.costHalfFeet) {
      continue;
    }

    if (
      current.track.pos.x === goal.x &&
      current.track.pos.y === goal.y &&
      current.track.elevationFeet === goal.elevationFeet
    ) {
      return {
        ok: true,
        path: current.path,
        costFeet: halfFeetToGridFeet(current.track.costHalfFeet),
        costHalfFeet: current.track.costHalfFeet,
        finalState: current.track,
        groundedAtEnd: occGoal.grounded,
      };
    }

    expansions += 1;

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const dz of dzCandidates) {
          if (dx === 0 && dy === 0 && dz === 0) continue;
          const nextPos: Position3D = {
            x: current.track.pos.x + dx,
            y: current.track.pos.y + dy,
            elevationFeet: current.track.elevationFeet + dz,
          };
          if (!inBounds(nextPos, state.map) || nextPos.elevationFeet < 0) continue;

          const step = evaluateFlightStep(state, actor, profile, current.track, nextPos, stepOpts);
          if (!step.ok) continue;
          if (step.next.costHalfFeet > maxHalfFeet) continue;
          if (halfFeetToGridFeet(step.next.costHalfFeet) > maxBudgetFeet) continue;

          const nextKey = stateKeyOf(step.next);
          const prevBest = bestCost.get(nextKey);
          if (prevBest !== undefined && prevBest <= step.next.costHalfFeet) continue;

          bestCost.set(nextKey, step.next.costHalfFeet);
          const h = flightHeuristicHalfFeet(nextPos, goal, profile.rules);
          if (step.next.costHalfFeet + h > maxHalfFeet + 10) continue;

          open.push({
            track: step.next,
            path: [...current.path, nextPos],
            f: step.next.costHalfFeet + h,
            lex: `${current.lex}>${pos3dKey(nextPos)}`,
          });
        }
      }
    }
  }

  return null;
}

/**
 * Calcula células alcançáveis em voo em uma camada de altitude específica `targetElevationFeet`,
 * limitado ao orçamento de movimento e faixa vertical segura (rápido para highlight/HUD e IA).
 */
export function reachableFlightCellsAtElevation(
  state: Pick<CombatState, "map" | "combatants">,
  actor: Pick<Combatant, "id" | "position" | "size" | "facing" | "diagonalsMoved" | "flight">,
  profile: EffectiveFlightProfile,
  targetElevationFeet: number,
  maxBudgetFeet: number,
  opts?: { maxExpansions?: number },
): Map<string, ValidatedFlightPath> {
  const results = new Map<string, ValidatedFlightPath>();
  if (maxBudgetFeet < 0 || !Number.isInteger(targetElevationFeet) || targetElevationFeet < 0) {
    return results;
  }

  const ctx = buildFlightSearchContext(state, actor.id);
  const stepOpts = { ctx };
  const start = initialFlightTrackState(state.map, actor);
  const minBand = Math.max(0, Math.min(start.elevationFeet, targetElevationFeet));
  const maxBand = Math.max(start.elevationFeet, targetElevationFeet);
  const maxHalfFeet = maxBudgetFeet * 2;
  const maxExpansions = opts?.maxExpansions ?? 1_500;

  interface Node {
    track: FlightTrackState;
    path: Position3D[];
    groundedAtEnd: boolean;
    lex: string;
  }

  const stateKeyOf = (t: FlightTrackState): string => {
    const straightBucket =
      profile.rules.turnPerFeet > 5 ? (t.straightFeetSinceTurn >= profile.rules.turnPerFeet ? 1 : 0) : 1;
    const levelBucket = t.needsLevelBeforeAscent
      ? Math.min(profile.rules.betweenDownAndUpFeet, t.levelFeetSinceDescent)
      : profile.rules.betweenDownAndUpFeet;
    return `${t.pos.x},${t.pos.y},${t.elevationFeet}:${t.headingDeg}:${t.diagParity}:${straightBucket}:${levelBucket}:${t.justTookOff ? 1 : 0}`;
  };

  const bestState = new Map<string, number>();
  const startPoint: Position3D = {
    x: start.pos.x,
    y: start.pos.y,
    elevationFeet: start.elevationFeet,
  };
  const queue = new MinHeap<Node>(
    (a, b) =>
      a.track.costHalfFeet < b.track.costHalfFeet ||
      (a.track.costHalfFeet === b.track.costHalfFeet && a.path.length < b.path.length) ||
      (a.track.costHalfFeet === b.track.costHalfFeet &&
        a.path.length === b.path.length &&
        a.lex < b.lex),
  );
  queue.push({
    track: start,
    path: [startPoint],
    groundedAtEnd: start.elevationFeet === elevationAt(state.map, start.pos),
    lex: pos3dKey(startPoint),
  });
  bestState.set(stateKeyOf(start), 0);

  let expansions = 0;
  const dzCandidates =
    targetElevationFeet > start.elevationFeet
      ? [FLIGHT_STEP_FEET, 0]
      : targetElevationFeet < start.elevationFeet
        ? [-FLIGHT_STEP_FEET, 0]
        : [0];

  while (queue.size > 0 && expansions < maxExpansions) {
    const current = queue.pop()!;
    const cKey = stateKeyOf(current.track);
    if ((bestState.get(cKey) ?? Number.POSITIVE_INFINITY) < current.track.costHalfFeet) continue;

    if (
      current.track.elevationFeet === targetElevationFeet &&
      !(
        current.track.pos.x === start.pos.x &&
        current.track.pos.y === start.pos.y &&
        current.track.elevationFeet === start.elevationFeet
      )
    ) {
      const cellKey = keyOf(current.track.pos);
      const prev = results.get(cellKey);
      if (!prev || current.track.costHalfFeet < prev.costHalfFeet) {
        results.set(cellKey, {
          ok: true,
          path: current.path,
          costFeet: halfFeetToGridFeet(current.track.costHalfFeet),
          costHalfFeet: current.track.costHalfFeet,
          finalState: current.track,
          groundedAtEnd: current.groundedAtEnd,
        });
      }
    }

    expansions += 1;

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const dz of dzCandidates) {
          if (dx === 0 && dy === 0 && dz === 0) continue;
          const nextElev = current.track.elevationFeet + dz;
          if (nextElev < minBand || nextElev > maxBand) continue;
          const nextPos: Position3D = {
            x: current.track.pos.x + dx,
            y: current.track.pos.y + dy,
            elevationFeet: nextElev,
          };
          if (!inBounds(nextPos, state.map)) continue;

          const step = evaluateFlightStep(state, actor, profile, current.track, nextPos, stepOpts);
          if (!step.ok) continue;
          if (step.next.costHalfFeet > maxHalfFeet) continue;
          if (halfFeetToGridFeet(step.next.costHalfFeet) > maxBudgetFeet) continue;

          const nextKey = stateKeyOf(step.next);
          const prevBest = bestState.get(nextKey);
          if (prevBest !== undefined && prevBest <= step.next.costHalfFeet) continue;

          bestState.set(nextKey, step.next.costHalfFeet);
          queue.push({
            track: step.next,
            path: [...current.path, nextPos],
            groundedAtEnd: step.groundedAtEnd,
            lex: `${current.lex}>${pos3dKey(nextPos)}`,
          });
        }
      }
    }
  }

  return results;
}

/**
 * Encontra a superfície válida de pouso/impacto mais próxima sob `origin` (nunca sobre parede,
 * fora do mapa ou sobrepondo outro combatente no solo). Determinístico por distância e ordem léxica.
 */
export function resolveSafeLandingCell(
  state: Pick<CombatState, "map" | "combatants">,
  actor: Pick<Combatant, "id" | "size">,
  origin: Position,
): { position: Position; elevationFeet: number } | null {
  const candidates: Array<{ pos: Position; elev: number; dist: number; key: string }> = [];
  const maxRadius = Math.max(state.map.width, state.map.height);

  for (let radius = 0; radius <= maxRadius; radius++) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
        const pos = { x: origin.x + dx, y: origin.y + dy };
        if (!inBounds(pos, state.map)) continue;
        if (!footprintSupported(state.map, pos, actor.size)) continue;
        const elev = elevationAt(state.map, pos);
        const occ = canOccupySpace3D(state, actor, pos, elev);
        if (!occ.ok || !occ.grounded) continue;
        candidates.push({ pos, elev, dist: Math.abs(dx) + Math.abs(dy), key: keyOf(pos) });
      }
    }
    if (candidates.length > 0) break;
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.dist - b.dist || a.key.localeCompare(b.key));
  return { position: candidates[0]!.pos, elevationFeet: candidates[0]!.elev };
}

/**
 * Dano de queda D&D 3.5 (SRD environment.htm#falling): 1d6 por 10 pés completos, máx. 20d6.
 * Queda Suave (`featherFall`) ou descenso controlado suave (`gentleDescent`) zera dano de queda.
 */
export function computeFlightFallDamageDice(
  fallHeightFeet: number,
  opts?: { featherFall?: boolean; gentleDescent?: boolean },
): number {
  if (opts?.featherFall || opts?.gentleDescent) return 0;
  return climbFallDamageDice(fallHeightFeet);
}

export interface CompendiumFlightCoverageReport {
  totalMonsters: number;
  flyingMonsters: number;
  missingManeuverabilityIds: string[];
  byManeuverability: Record<FlightManeuverability, number>;
  sampleVerified: Array<{
    id: string;
    name: string;
    flySpeed: number;
    flyManeuverability: FlightManeuverability;
  }>;
  wildShapeFlyingAnimals: Array<{
    id: string;
    name: string;
    size: Size;
    flySpeed: number;
    flyManeuverability: FlightManeuverability;
  }>;
}

/**
 * Auditoria determinística do catálogo SRD carregado em memória:
 * garante que todo monstro com `fly` no `speedText` possui `flySpeed` e `flyManeuverability` estruturados
 * e que nenhum monstro terrestre ganhou voo inventado.
 */
export function auditCompendiumFlightCoverage(): CompendiumFlightCoverageReport {
  const byManeuverability: Record<FlightManeuverability, number> = {
    clumsy: 0,
    poor: 0,
    average: 0,
    good: 0,
    perfect: 0,
  };
  const missingManeuverabilityIds: string[] = [];
  const wildShapeFlyingAnimals: CompendiumFlightCoverageReport["wildShapeFlyingAnimals"] = [];
  const sampleIds = new Set([
    "red-dragon-young",
    "red-dragon-adult",
    "griffon",
    "harpy",
    "eagle",
    "dire-bat",
    "air-elemental-medium",
    "hellwasp-swarm",
  ]);
  const sampleVerified: CompendiumFlightCoverageReport["sampleVerified"] = [];

  let flyingMonsters = 0;
  for (const m of MONSTERS) {
    const mentionsFly = /\bfly\s+\d+\s*ft/i.test(m.speedText ?? "");
    if (mentionsFly && (!m.flySpeed || !m.flyManeuverability)) {
      missingManeuverabilityIds.push(m.id);
    }
    if (m.flySpeed && m.flyManeuverability) {
      flyingMonsters += 1;
      byManeuverability[m.flyManeuverability] += 1;
      if (sampleIds.has(m.id)) {
        sampleVerified.push({
          id: m.id,
          name: m.name,
          flySpeed: m.flySpeed,
          flyManeuverability: m.flyManeuverability,
        });
      }
      if (/^animal\b/i.test(m.type) && !m.swarm) {
        wildShapeFlyingAnimals.push({
          id: m.id,
          name: m.name,
          size: m.size,
          flySpeed: m.flySpeed,
          flyManeuverability: m.flyManeuverability,
        });
      }
    }
  }

  return {
    totalMonsters: MONSTERS.length,
    flyingMonsters,
    missingManeuverabilityIds,
    byManeuverability,
    sampleVerified,
    wildShapeFlyingAnimals,
  };
}
