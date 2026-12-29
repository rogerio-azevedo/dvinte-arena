import {hasBrilliantEnergy} from "./equipment-property-runtime/weapon-v10-riders";
import {isInvisibleWithoutSpatialContext} from "./spells/invisibility-purge/runtime";
import { hideWardBlocksObserver } from "./spells/hide-from-undead/runtime";
import { RACES } from "@/lib/data/srd/races";
import { distanceFeet, inBounds } from "./grid";
import { footprintCells, hasCombatLineOfEffect, terrainDistanceFeet, traceTerrainRay } from "./terrain";
import { isVisionEffectActive, visionMagicSuppressedAt } from "./vision-magic";
import {
  computeZoneSightObstruction,
  getEffectiveZoneCells,
} from "./spells/p2-rules";
import type { ActiveEffect, ArenaMap, Combatant, CombatState, Condition, Position, Size } from "./types";

export type AmbientLightLevel = "bright" | "dim" | "darkness";
export type FogVisionMode = "off" | "party" | "individual";

export type CellVisionState =
  | "unexplored"
  | "explored"
  | "visible-darkvision"
  | "visible-dim"
  | "visible-bright";

/**
 * Códigos numéricos compactos por célula (índice = y * width + x):
 * 0 = unexplored, 1 = explored, 2 = visible-darkvision, 3 = visible-dim, 4 = visible-bright
 */
export type CellVisionCode = 0 | 1 | 2 | 3 | 4;

export const CELL_VISION_CODE: Record<CellVisionState, CellVisionCode> = {
  unexplored: 0,
  explored: 1,
  "visible-darkvision": 2,
  "visible-dim": 3,
  "visible-bright": 4,
};

export const CODE_TO_CELL_VISION: readonly CellVisionState[] = [
  "unexplored",
  "explored",
  "visible-darkvision",
  "visible-dim",
  "visible-bright",
];

export type VisionStance = "watch" | "awake" | "seated" | "sleeping";

export interface VisionProfile {
  /** Multiplicador de alcance de fontes de luz (1 = normal, 2 = Visão na penumbra 3.5). */
  lowLightMultiplier: number;
  /** Alcance da Visão no escuro em pés (60 = 18 m / 12 quadrados; 0 = nenhuma). */
  darkvisionFeet: number;
  /** Visão às cegas: ignora camuflagem visual dentro do alcance. */
  blindsightFeet: number;
  /** Percepção às cegas localiza criaturas, mas não concede visão nem ignora camuflagem. */
  blindsenseFeet?: number;
  seeInvisibility: boolean;
  /** Visão da Verdade: 120 pés; não concede visão através de sólidos. */
  trueSeeingFeet?: number;
  /** True quando dormindo, inconsciente, morto ou cego. */
  blinded: boolean;
  blindedReason?: string;
  /** Alcance máximo sob iluminação ambiente de penumbra/luar sem fonte próxima (default 30 pés normal / 60 pés low-light). */
  maxAmbientDimFeet?: number;
}

export type LightSourceKind =
  | "campfire"
  | "bonfire"
  | "torch"
  | "lantern-hooded"
  | "lantern-bullseye"
  | "sunrod"
  | "brazier"
  | "spell-light"
  | "spell-daylight"
  | "custom";

export interface LightSourcePreset {
  kind: LightSourceKind;
  label: string;
  brightFeet: number;
  dimFeet: number;
  colorHex: number;
}

/**
 * Raios base D&D 3.5 (PHB Cap. 8 p. 165).
 * Observação: `campfire` (15/25 pés) representa a fogueira baixa de vigília em clareiras 16×11;
 * `bonfire` e `torch` seguem exatamente 20 pés clara / 40 pés penumbra.
 */
export const LIGHT_SOURCE_PRESETS: Record<Exclude<LightSourceKind, "custom">, LightSourcePreset> = {
  campfire: {
    kind: "campfire",
    label: "Fogueira de acampamento",
    brightFeet: 15,
    dimFeet: 25,
    colorHex: 0xff8e3c,
  },
  bonfire: {
    kind: "bonfire",
    label: "Fogueira grande",
    brightFeet: 20,
    dimFeet: 40,
    colorHex: 0xff7b29,
  },
  torch: {
    kind: "torch",
    label: "Tocha",
    brightFeet: 20,
    dimFeet: 40,
    colorHex: 0xff9842,
  },
  "lantern-hooded": {
    kind: "lantern-hooded",
    label: "Lanterna coberta",
    brightFeet: 30,
    dimFeet: 60,
    colorHex: 0xffc66d,
  },
  "lantern-bullseye": {
    kind: "lantern-bullseye",
    label: "Lanterna furta-fogo",
    brightFeet: 60,
    dimFeet: 120,
    colorHex: 0xffd584,
  },
  sunrod: {
    kind: "sunrod",
    label: "Pedra solar",
    brightFeet: 30,
    dimFeet: 60,
    colorHex: 0xffe9a6,
  },
  brazier: {
    kind: "brazier",
    label: "Braseiro",
    brightFeet: 15,
    dimFeet: 30,
    colorHex: 0xff7a30,
  },
  "spell-light": {
    kind: "spell-light",
    label: "Magia: Luz",
    brightFeet: 20,
    dimFeet: 40,
    colorHex: 0xa6dcff,
  },
  "spell-daylight": {
    kind: "spell-daylight",
    label: "Magia: Luz do Dia",
    brightFeet: 60,
    dimFeet: 120,
    colorHex: 0xfff5d6,
  },
};

export interface LightSourceCone {
  /** Direção do cone em graus (0° = +Y, 90° = +X, 180° = -Y, 270° = -X — convenção do Combatant.facing). */
  facingDeg: number;
  /** Metade da abertura angular do cone em graus (default 30° = cone total de 60°). */
  halfAngleDeg: number;
}

export interface LightSource {
  id: string;
  label: string;
  kind: LightSourceKind;
  anchor: { kind: "cell"; position: Position } | { kind: "actor"; actorId: string };
  brightFeet: number;
  dimFeet: number;
  active: boolean;
  polarity?: "light" | "darkness";
  /** Escuridão da magia 3.5 (penumbra mágica), distinta de reduzir luz ambiente do Mestre. */
  magicalDarkness?: boolean;
  colorHex?: number;
  /** Cone direcional opcional (ex.: lantern-bullseye). Quando omitido em bullseye ancorada em ator, segue o facing do ator. */
  cone?: LightSourceCone;
}

export interface StealthedUnitState {
  /** Resultado total de Esconder-se (ou CD definida pelo Mestre). */
  hideTotal: number;
  /** Heróis que já detectaram explicitamente esta criatura furtiva. */
  spottedByHeroIds?: string[];
}

export interface VisionObserver {
  id: string;
  name?: string;
  position: Position;
  size: Size;
  prone?: boolean;
  /** Elevação absoluta da base do observador em pés (0/superfície quando ausente). */
  elevationFeet?: number;
  profile: VisionProfile;
}

export interface GmFogOverride {
  forcedVisible: string[];
  forcedHidden: string[];
}

export interface SessionVisionState {
  schemaVersion: 1;
  enabled: boolean;
  mode: FogVisionMode;
  ambientLight: AmbientLightLevel;
  lightSources: LightSource[];
  /** Memória de exploração compacta em base64 (1 bit por célula) indexada por "party" ou heroId. */
  exploredByKey: Record<string, string>;
  gmOverride: GmFogOverride;
  /** Regra opcional D&D 3.5 (PHB p. 152): chance de falha por camuflagem (20% penumbra / 50% escuridão). */
  enforceConcealment?: boolean;
  /** Unidades em furtividade (Esconder-se vs. Observar) indexadas por combatantId. */
  stealthedUnits?: Record<string, StealthedUnitState>;
}

export interface ProjectedLightSource {
  id: string;
  kind: LightSourceKind;
  position: Position;
  brightFeet: number;
  dimFeet: number;
  colorHex?: number;
  polarity?: "light" | "darkness";
  /** Presente apenas para fontes ancoradas em um observador autorizado (nunca vaza ator inimigo oculto). */
  anchorActorId?: string;
}

export interface ViewerVisionProjection {
  enabled: boolean;
  mode: FogVisionMode;
  ambientLight: AmbientLightLevel;
  width: number;
  height: number;
  /** Array de tamanho width * height (índice = y * width + x) com valores CellVisionCode (0..4). */
  cells: CellVisionCode[];
  visibleLightSources: ProjectedLightSource[];
  /** Sinal público agregado. Jamais carrega contagem, direção, ID ou posição de criaturas. */
  unseenPresence?: true;
  observerSummary: {
    heroId: string | null;
    heroName: string | null;
    badges: string[];
    blindedReason?: string;
  };
  /** Quando true (modo contorno do GM), renderiza névoa translúcida sem ocultar o tabuleiro do mestre. */
  gmTranslucentOverlay?: boolean;
  gmInspectHeroId?: string | null;
}

export interface ComputedLightSource {
  source: LightSource;
  position: Position;
  /** Distância em pés a partir da fonte para cada célula alcançável por LOS (-1 = bloqueada/fora). */
  distances: Int16Array;
}

const DEFAULT_AMBIENT_DIM_FEET = 30;
const RACE_BY_ID = new Map(RACES.map((race) => [race.id, race]));

export function feetToMetersLabel(feet: number): string {
  const meters = Math.round((feet * 0.3) * 10) / 10;
  return Number.isInteger(meters) ? `${meters} m` : `${meters.toString().replace(".", ",")} m`;
}

/**
 * Extrai sentidos de visão a partir do texto `special_qualities` do bestiário SRD 3.5.
 */
export function parseMonsterVisionQualities(specialQualities?: string): Partial<VisionProfile> {
  if (!specialQualities) return {};
  const result: Partial<VisionProfile> = {};
  const darkMatch = specialQualities.match(/darkvision\s+(\d+)\s*ft/i);
  if (darkMatch) {
    result.darkvisionFeet = Number(darkMatch[1]);
  }
  if (/low-light\s+vision/i.test(specialQualities)) {
    result.lowLightMultiplier = 2;
  }
  const blindMatch = specialQualities.match(/blindsight\s+(\d+)\s*ft/i);
  if (blindMatch) {
    result.blindsightFeet = Number(blindMatch[1]);
  }
  const senseMatch = specialQualities.match(/blindsense\s+(\d+)\s*ft/i);
  if (senseMatch) result.blindsenseFeet = Number(senseMatch[1]);
  if (/see\s+invisibility/i.test(specialQualities)) {
    result.seeInvisibility = true;
  }
  if (/true\s+seeing/i.test(specialQualities)) result.trueSeeingFeet = 120;
  return result;
}

/**
 * Resolve o perfil efetivo de visão 3.5 combinando raça, condições, postura,
 * efeitos mágicos ativos e qualidades especiais de monstros.
 */
export function resolveVisionProfile(input: {
  raceId?: string;
  conditions?: readonly Condition[];
  activeEffects?: readonly ActiveEffect[];
  magicSuppressed?: boolean;
  stance?: VisionStance;
  specialQualities?: string;
  override?: Partial<VisionProfile>;
}): VisionProfile {
  const race = input.raceId ? RACE_BY_ID.get(input.raceId) : undefined;
  const monsterParsed = parseMonsterVisionQualities(input.specialQualities);

  let lowLightMultiplier = Math.max(
    race?.vision.lowLightMultiplier ?? 1,
    monsterParsed.lowLightMultiplier ?? 1,
  );
  let darkvisionFeet = Math.max(
    race?.vision.darkvisionFeet ?? 0,
    monsterParsed.darkvisionFeet ?? 0,
  );
  const blindsightFeet = monsterParsed.blindsightFeet ?? 0;
  let seeInvisibility = Boolean(monsterParsed.seeInvisibility);
  let trueSeeingFeet = monsterParsed.trueSeeingFeet ?? 0;

  const conditions = input.conditions ?? [];
  const effects = input.magicSuppressed ? [] : (input.activeEffects ?? []);

  for (const effect of effects) {
    if (!isVisionEffectActive(effect)) continue;
    const spec = effect.effectSpecId.toLowerCase();
    if (spec === "invocation:see-the-unseen") {
      darkvisionFeet = Math.max(darkvisionFeet, 60);
      seeInvisibility = true;
    } else if (spec === "spell:darkvision" || spec === "darkvision") {
      darkvisionFeet = Math.max(darkvisionFeet, 60);
    } else if (spec === "spell:low-light-vision") {
      lowLightMultiplier = Math.max(lowLightMultiplier, 2);
    } else if (spec === "spell:see-invisibility") {
      seeInvisibility = true;
    } else if (spec === "spell:true-seeing") {
      trueSeeingFeet = Math.max(trueSeeingFeet, 120);
    }
  }

  let blinded = false;
  let blindedReason: string | undefined;
  if (conditions.includes("dead")) {
    blinded = true;
    blindedReason = "Morto";
  } else if (conditions.includes("unconscious")) {
    blinded = true;
    blindedReason = "Inconsciente";
  } else if (conditions.includes("sleeping") || input.stance === "sleeping") {
    blinded = true;
    blindedReason = "Dormindo";
  } else if (conditions.includes("blinded")) {
    blinded = true;
    blindedReason = "Cego";
  }

  const profile: VisionProfile = {
    lowLightMultiplier,
    darkvisionFeet,
    blindsightFeet: blinded && blindedReason !== "Cego" ? 0 : blindsightFeet,
    ...(monsterParsed.blindsenseFeet !== undefined ? { blindsenseFeet: blinded && blindedReason !== "Cego" ? 0 : monsterParsed.blindsenseFeet } : {}),
    seeInvisibility,
    ...(trueSeeingFeet > 0 ? { trueSeeingFeet } : {}),
    blinded,
    ...(blindedReason ? { blindedReason } : {}),
  };

  if (input.override) {
    return {
      ...profile,
      ...input.override,
      // A condição de inconsciência/postura física prevalece sobre overrides de sentidos.
      ...(blinded ? { blinded: true, blindedReason } : {}),
      ...(blinded && blindedReason !== "Cego" ? { blindsightFeet: 0, blindsenseFeet: 0 } : {}),
    };
  }
  return profile;
}

export function describeVisionBadges(profile: VisionProfile): string[] {
  if (profile.blinded) {
    const reason = profile.blindedReason ?? "Sem visão";
    const badges = [`${reason} — visão fechada`];
    if (profile.blindsightFeet > 0) {
      badges.push(`Visão às cegas ${feetToMetersLabel(profile.blindsightFeet)}`);
    }
    if ((profile.blindsenseFeet ?? 0) > 0) badges.push(`Percepção às cegas ${feetToMetersLabel(profile.blindsenseFeet!)}`);
    return badges;
  }

  const badges: string[] = [];
  if (profile.lowLightMultiplier >= 2) {
    badges.push(`Visão na penumbra (×${profile.lowLightMultiplier})`);
  }
  if (profile.darkvisionFeet > 0) {
    badges.push(`Visão no escuro ${feetToMetersLabel(profile.darkvisionFeet)}`);
  }
  if (profile.blindsightFeet > 0) {
    badges.push(`Visão às cegas ${feetToMetersLabel(profile.blindsightFeet)}`);
  }
  if ((profile.blindsenseFeet ?? 0) > 0) badges.push(`Percepção às cegas ${feetToMetersLabel(profile.blindsenseFeet!)}`);
  if (profile.seeInvisibility) {
    badges.push("Ver o invisível");
  }
  if ((profile.trueSeeingFeet ?? 0) > 0) {
    badges.push(`Visão da Verdade ${feetToMetersLabel(profile.trueSeeingFeet!)}`);
  }
  if (badges.length === 0) {
    badges.push("Visão normal");
  }
  return badges;
}

/**
 * Separa paredes opacas à visão das paredes que apenas bloqueiam movimento (como fogueiras e caixas baixas).
 */
export function getVisionOpaqueWalls(map: Pick<ArenaMap, "walls" | "transparentWalls" | "visionWalls">): Set<string> {
  if (map.visionWalls) {
    return new Set(map.visionWalls);
  }
  if (!map.transparentWalls || map.transparentWalls.length === 0) {
    return new Set(map.walls);
  }
  const transparent = new Set(map.transparentWalls);
  const opaque = new Set<string>();
  for (const wall of map.walls) {
    if (!transparent.has(wall)) opaque.add(wall);
  }
  return opaque;
}

/**
 * Raycast 2D discreto entre células com proteção contra vazamento em quinas diagonais fechadas.
 * Retorna se a célula de destino é visível e qual foi a última célula atravessada antes do destino
 * (usada para amostrar a iluminação da face frontal de uma parede opaca voltada para o observador).
 */
function traceFlatVisionRay(
  from: Position,
  to: Position,
  opaqueWalls: ReadonlySet<string>,
  width: number,
  height: number,
): { visible: boolean; prevCell: Position } {
  if (from.x === to.x && from.y === to.y) return { visible: true, prevCell: from };
  if (!inBounds(from, { width, height }) || !inBounds(to, { width, height })) {
    return { visible: false, prevCell: from };
  }

  let x0 = from.x;
  let y0 = from.y;
  const x1 = to.x;
  const y1 = to.y;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  while (true) {
    const prevX = x0;
    const prevY = y0;
    const e2 = 2 * err;
    let movedX = false;
    let movedY = false;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
      movedX = true;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
      movedY = true;
    }

    // Impede vazamento de luz/visão através de fresta diagonal entre duas paredes adjacentes
    if (movedX && movedY) {
      const sideA = `${prevX + sx},${prevY}`;
      const sideB = `${prevX},${prevY + sy}`;
      if (opaqueWalls.has(sideA) && opaqueWalls.has(sideB)) {
        return { visible: false, prevCell: { x: prevX, y: prevY } };
      }
    }

    if (x0 === x1 && y0 === y1) return { visible: true, prevCell: { x: prevX, y: prevY } };
    if (opaqueWalls.has(`${x0},${y0}`)) return { visible: false, prevCell: { x: prevX, y: prevY } };
  }
}

/**
 * Linha de visão unificada para iluminação e Fog of War.
 * Em mapas com `terrainLayout` delega ao raycast 3D (`traceTerrainRay`), respeitando elevação e altura dos olhos.
 */
export function hasVisionLineOfSight(
  map: ArenaMap,
  from: Position,
  to: Position,
  opts: {
    fromSize?: Size;
    fromProne?: boolean;
    toSize?: Size;
    fromElevationFeet?: number;
    toElevationFeet?: number;
    opaqueWalls?: ReadonlySet<string>;
  } = {},
): boolean {
  const fromElev = opts.fromElevationFeet;
  const toElev = opts.toElevationFeet;
  const uses3D =
    Boolean(map.terrainLayout) ||
    (fromElev !== undefined && fromElev > 0) ||
    (toElev !== undefined && toElev > 0);
  if (from.x === to.x && from.y === to.y && !uses3D) return true;
  const opaque = opts.opaqueWalls ?? getVisionOpaqueWalls(map);
  if (uses3D) {
    const visionMap: ArenaMap =
      map.visionWalls || map.transparentWalls?.length
        ? { ...map, walls: Array.from(opaque) }
        : map;
    return traceTerrainRay(
      visionMap,
      from,
      opts.fromSize ?? "medium",
      to,
      opts.toSize ?? "medium",
      {
        fromProne: opts.fromProne,
        fromElevationFeet: fromElev,
        toElevationFeet: toElev,
      },
    ).los;
  }
  return traceFlatVisionRay(from, to, opaque, map.width, map.height).visible;
}

/** Sentidos não visuais usam alcance entre pegadas e linha de efeito física em 3D.
 * Não se confundem com a grade visual, que pode conter uma célula visível no solo
 * enquanto a criatura real está muito acima. Vidro/barreiras físicas bloqueiam.
 */
export function hasSpecialSenseToTarget(
  map: ArenaMap,
  observer: VisionObserver,
  target: { position: Position; size: Size; elevationFeet?: number },
  sense: "blindsight" | "blindsense",
): boolean {
  const range = sense === "blindsight" ? observer.profile.blindsightFeet : (observer.profile.blindsenseFeet ?? 0);
  if (range <= 0 || (observer.profile.blinded && observer.profile.blindedReason !== "Cego")) return false;
  if (!inBounds(observer.position, map) || !inBounds(target.position, map)) return false;
  const a = observer.elevationFeet;
  const b = target.elevationFeet;
  const dist = !map.terrainLayout && !(a ?? 0) && !(b ?? 0)
    ? Math.min(...footprintCells(observer.position, observer.size).flatMap(from =>
        footprintCells(target.position, target.size).map(to => distanceFeet(from, to))))
    : terrainDistanceFeet(map, observer.position, observer.size, target.position, target.size, a, b);
  return dist <= range && hasCombatLineOfEffect({ map }, observer.position, target.position,
    observer.size, target.size, a, b);
}

/** True somente quando o Mestre não está escondendo explicitamente nenhum quadrado do alvo. */
export function specialSenseAllowedByOverride(target: { position: Position; size: Size }, gmOverride: GmFogOverride): boolean {
  const hidden = new Set(gmOverride.forcedHidden);
  return !footprintCells(target.position, target.size).some(cell => hidden.has(`${cell.x},${cell.y}`));
}

/** Efeitos existentes/adjudicados; não infere invisibilidade pelo token nem pelo nome.
 * Poeira Ofuscante delineia visivelmente o alvo e anula a ocultação da invisibilidade (SRD 3.5). */
export function isCombatantInvisible(c: Pick<Combatant, "activeEffects">, magicSuppressed = false): boolean {
  return isInvisibleWithoutSpatialContext(c,magicSuppressed);
}

type PerceptionTarget = { id?: string; position: Position; size: Size; elevationFeet?: number; invisible?: boolean };

function targetVisualLos(map: ArenaMap, observer: VisionObserver, target: PerceptionTarget): boolean {
  return footprintCells(target.position, target.size).some(cell => inBounds(cell, map) &&
    hasVisionLineOfSight(map, observer.position, cell, {
      fromSize: observer.size, fromProne: observer.prone, fromElevationFeet: observer.elevationFeet,
      toSize: target.size, toElevationFeet: target.elevationFeet,
    }));
}
function trueSeeingReaches(map: ArenaMap, observer: VisionObserver, target: PerceptionTarget): boolean {
  return !observer.profile.blinded && (observer.profile.trueSeeingFeet ?? 0) > 0 &&
    terrainDistanceFeet(map, observer.position, observer.size, target.position, target.size,
      observer.elevationFeet, target.elevationFeet) <= observer.profile.trueSeeingFeet! &&
    targetVisualLos(map, observer, target);
}
function seesInvisible(map: ArenaMap, observer: VisionObserver, target: PerceptionTarget): boolean {
  return !observer.profile.blinded && (trueSeeingReaches(map, observer, target) ||
    (observer.profile.seeInvisibility && targetVisualLos(map, observer, target)));
}

/** Projeção de alvo precisa, separada de presença vaga (Blindsense).
 * `visualProjection` deve ser a grade individual com blindsight removido.
 */
export function isTargetPreciselyDetected(input: {
  map: ArenaMap;
  observer: VisionObserver;
  visualProjection: { enabled: boolean; width: number; height: number; cells: ArrayLike<number> };
  target: PerceptionTarget;
  gmOverride: GmFogOverride;
  stealth?: StealthedUnitState;
  spotBonus?: number;
  combat?: Pick<CombatState, "map" | "combatants" | "round" | "zones">;
  hidePenalty?: number;
}): boolean {
  const { map, observer, target, visualProjection, gmOverride, stealth } = input;
  if (input.combat && target.id && hideWardBlocksObserver(input.combat, observer.id, target.id)) return false;
  const specialAllowed = specialSenseAllowedByOverride(target, gmOverride);
  if (specialAllowed && hasSpecialSenseToTarget(map, observer, target, "blindsight")) return true;
  // SRD 3.5: Névoa Obscurecente / Fog Cloud / Névoa Sólida (> 5 pés) e Sleet Storm (qualquer distância)
  // bloqueiam TODA visão, inclusive Visão no Escuro e Visão da Verdade (apenas Blindsight supera).
  if (input.combat?.zones?.length) {
    const fogBlock = computeZoneSightObstruction(input.combat, observer.position, target.position, {
      fromElevationFeet: observer.elevationFeet,
      toElevationFeet: target.elevationFeet,
    });
    if (fogBlock.blocksSight) return false;
  }
  if (target.invisible && (!specialAllowed || !seesInvisible(map, observer, target))) return false;
  if (!(specialAllowed && trueSeeingReaches(map, observer, target)) &&
      !isPositionVisibleInProjection(visualProjection, target.position, target.size)) return false;
  if (observer.profile.blinded) {
    // Mostrar célula própria a um cego não significa que enxerga outro ator
    // verticalmente superposto; só uma revelação explícita do Mestre prevalece.
    const forced = new Set(gmOverride.forcedVisible);
    return !stealth && footprintCells(target.position, target.size).some(cell => forced.has(`${cell.x},${cell.y}`));
  }
  if (!stealth) return true;
  if (stealth.spottedByHeroIds?.includes(observer.id)) return true;
  return evaluateSpotVsHide({ observerSpotBonus: input.spotBonus ?? 0, targetHideTotal: stealth.hideTotal + (input.hidePenalty ?? 0),
    distanceFeet: distanceFeet(observer.position, target.position) }).spotted;
}

export function resolveLightSourcePosition(
  source: LightSource,
  actorPositions?: ReadonlyMap<string, Position>,
): Position | null {
  if (source.anchor.kind === "cell") {
    return source.anchor.position;
  }
  return actorPositions?.get(source.anchor.actorId) ?? null;
}

function isCellInLightCone(
  origin: Position,
  target: Position,
  facingDeg: number,
  halfAngleDeg: number,
): boolean {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  if (dx === 0 && dy === 0) return true;
  const len = Math.hypot(dx, dy);
  const rad = (facingDeg * Math.PI) / 180;
  // Convenção Combatant.facing: 0° = +Y, 90° = +X, 180° = -Y, 270° = -X
  const fx = Math.sin(rad);
  const fy = Math.cos(rad);
  const cosAngle = (dx * fx + dy * fy) / len;
  const minCos = Math.cos((halfAngleDeg * Math.PI) / 180) - 1e-6;
  return cosAngle >= minCos;
}

/**
 * Pré-calcula a distância em pés (5/10 D&D 3.5) de cada fonte de luz ativa até todas as células alcançáveis por LOS.
 * Guarda até `dimFeet * maxMultiplier` para permitir avaliar Humano (×1) e Elfo (×2) em O(1) por célula.
 */
export function computeLightField(
  map: ArenaMap,
  sources: readonly LightSource[],
  opts: {
    actorPositions?: ReadonlyMap<string, Position>;
    actorElevations?: ReadonlyMap<string, number>;
    actorFacings?: ReadonlyMap<string, number>;
    opaqueWalls?: ReadonlySet<string>;
    maxMultiplier?: number;
  } = {},
): ComputedLightSource[] {
  const opaqueWalls = opts.opaqueWalls ?? getVisionOpaqueWalls(map);
  const maxMult = Math.max(1, opts.maxMultiplier ?? 2);
  const cellCount = map.width * map.height;
  const computed: ComputedLightSource[] = [];

  for (const source of sources) {
    if (!source.active) continue;
    const pos = resolveLightSourcePosition(source, opts.actorPositions);
    if (!pos || !inBounds(pos, map)) continue;

    const usesCone = Boolean(source.cone || source.kind === "lantern-bullseye");
    const coneFacingDeg =
      source.cone?.facingDeg ??
      (source.anchor.kind === "actor" ? opts.actorFacings?.get(source.anchor.actorId) : undefined) ??
      0;
    const coneHalfAngleDeg = source.cone?.halfAngleDeg ?? 30;

    const maxFeet = Math.max(source.brightFeet, source.dimFeet) * maxMult;
    const maxSquares = Math.ceil(maxFeet / 5);
    const distances = new Int16Array(cellCount);
    distances.fill(-1);

    const minX = Math.max(0, pos.x - maxSquares);
    const maxX = Math.min(map.width - 1, pos.x + maxSquares);
    const minY = Math.max(0, pos.y - maxSquares);
    const maxY = Math.min(map.height - 1, pos.y + maxSquares);

    const sourceElev =
      source.anchor.kind === "actor"
        ? opts.actorElevations?.get(source.anchor.actorId)
        : undefined;

    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        // Não marca paredes opacas como "iluminadas" no campo de luz para evitar vazamento
        // da luz de um lado da parede para observadores no lado oposto.
        if (opaqueWalls.has(`${x},${y}`) && (x !== pos.x || y !== pos.y)) continue;
        const target = { x, y };
        const dist = distanceFeet(pos, target);
        if (dist > maxFeet) continue;
        if (usesCone && !isCellInLightCone(pos, target, coneFacingDeg, coneHalfAngleDeg)) {
          continue;
        }
        if (
          hasVisionLineOfSight(map, pos, target, {
            fromSize: "medium",
            toSize: "medium",
            fromElevationFeet: sourceElev,
            opaqueWalls,
          })
        ) {
          distances[y * map.width + x] = dist;
        }
      }
    }

    computed.push({ source, position: pos, distances });
  }

  return computed;
}

/**
 * Calcula a matriz de visibilidade (0..4) para um único observador segundo as regras D&D 3.5.
 */
/** Interseção física das magias: Luz do Dia e Escuridão anulam-se
 * temporariamente onde seus raios se sobrepõem (SRD Darkness/Daylight).
 * A visão racial não multiplica o raio de anulação da magia.
 */
function magicalShadowAt(lightField: readonly ComputedLightSource[], idx: number): {
  darkness: boolean;
  overlap: boolean;
} {
  const within = (entry: ComputedLightSource) =>
    entry.distances[idx]! >= 0 && entry.distances[idx]! <= entry.source.dimFeet;
  const darkness = lightField.some(entry => entry.source.magicalDarkness && within(entry));
  const daylight = darkness && lightField.some(entry => entry.source.kind === "spell-daylight" && within(entry));
  return { darkness: darkness && !daylight, overlap: Boolean(daylight) };
}

export function computeObserverVision(
  map: ArenaMap,
  observer: VisionObserver,
  opts: {
    ambientLight: AmbientLightLevel;
    lightField: readonly ComputedLightSource[];
    explored?: Uint8Array;
    gmOverride?: GmFogOverride;
    opaqueWalls?: ReadonlySet<string>;
  },
): Uint8Array {
  const { width, height } = map;
  const cellCount = width * height;
  const grid = new Uint8Array(cellCount);
  const explored = opts.explored;

  // Inicializa com memória explorada (1) ou não explorado (0)
  if (explored && explored.length === cellCount) {
    for (let i = 0; i < cellCount; i += 1) {
      if (explored[i]) grid[i] = 1;
    }
  }

  const opaqueWalls = opts.opaqueWalls ?? getVisionOpaqueWalls(map);
  const profile = observer.profile;
  const forcedVisible = opts.gmOverride?.forcedVisible.length
    ? new Set(opts.gmOverride.forcedVisible)
    : null;
  const forcedHidden = opts.gmOverride?.forcedHidden.length
    ? new Set(opts.gmOverride.forcedHidden)
    : null;

  if (inBounds(observer.position, map)) {
    const selfIdx = observer.position.y * width + observer.position.x;

    if (profile.blinded) {
      // Personagem dormindo/cego vê apenas o próprio quadrado (e eventual blindsight)
      grid[selfIdx] = Math.max(grid[selfIdx]!, CELL_VISION_CODE["visible-dim"]);
      if (profile.blindsightFeet > 0) {
        const bsSquares = Math.ceil(profile.blindsightFeet / 5);
        const footprint = footprintCells(observer.position, observer.size);
        const minX = Math.max(0, Math.min(...footprint.map(c => c.x)) - bsSquares);
        const maxX = Math.min(width - 1, Math.max(...footprint.map(c => c.x)) + bsSquares);
        const minY = Math.max(0, Math.min(...footprint.map(c => c.y)) - bsSquares);
        const maxY = Math.min(height - 1, Math.max(...footprint.map(c => c.y)) + bsSquares);
        for (let y = minY; y <= maxY; y += 1) {
          for (let x = minX; x <= maxX; x += 1) {
            const target = { x, y };
            if (hasSpecialSenseToTarget(map, observer, { position: target, size: "medium" }, "blindsight")) {
              const idx = y * width + x;
              grid[idx] = Math.max(grid[idx]!, CELL_VISION_CODE["visible-darkvision"]);
            }
          }
        }
      }
    } else {
      const mult = Math.max(1, profile.lowLightMultiplier);
      const ambientDimRange =
        (profile.maxAmbientDimFeet ?? DEFAULT_AMBIENT_DIM_FEET) * mult;

      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const idx = y * width + x;
          const target = { x, y };

          let lightSampleIdx = idx;
          if (map.terrainLayout || (observer.elevationFeet !== undefined && observer.elevationFeet > 0)) {
            if (
              !hasVisionLineOfSight(map, observer.position, target, {
                fromSize: observer.size,
                fromProne: observer.prone,
                fromElevationFeet: observer.elevationFeet,
                opaqueWalls,
              })
            ) {
              continue;
            }
          } else {
            const ray = traceFlatVisionRay(observer.position, target, opaqueWalls, width, height);
            if (!ray.visible) continue;
            // Se o alvo é uma parede opaca, amostra a luz da célula aberta imediatamente
            // à frente da face voltada para o observador (nunca vaza luz de trás da parede!).
            if (opaqueWalls.has(`${x},${y}`)) {
              lightSampleIdx = ray.prevCell.y * width + ray.prevCell.x;
            }
          }

          const distFromObserver = distanceFeet(observer.position, target);

          // 1. Iluminação base do ambiente + fontes de luz (já multiplicadas pelo low-light 3.5)
          let cellLight: 0 | 1 | 2 =
            opts.ambientLight === "bright"
              ? 2
              : opts.ambientLight === "dim"
                ? 1
                : 0;

          const magicalShadow = magicalShadowAt(opts.lightField, lightSampleIdx);
          let suppressedByDarkness = false;
          let hasLocalSourceLight = false;
          for (const entry of opts.lightField) {
            const lightDist = entry.distances[lightSampleIdx]!;
            if (lightDist < 0) continue;
            if (entry.source.polarity === "darkness") {
              if (entry.source.magicalDarkness) continue;
              if (lightDist <= entry.source.dimFeet) {
                suppressedByDarkness = true;
              }
              continue;
            }
            if (magicalShadow.overlap && entry.source.kind === "spell-daylight") continue;
            const effBright = entry.source.brightFeet * mult;
            const effDim = entry.source.dimFeet * mult;
            if (lightDist <= effBright) {
              cellLight = 2;
              hasLocalSourceLight = true;
            } else if (lightDist <= effDim) {
              hasLocalSourceLight = true;
              if (cellLight < 1) cellLight = 1;
            }
          }

          if (suppressedByDarkness) {
            cellLight = cellLight === 2 ? 1 : 0;
          }
          // Darkness 3.5 cria penumbra mágica até mesmo em local sem luz.
          // Tochas, Luz e outros efeitos inferiores não a tornam luz plena.
          if (magicalShadow.darkness) {
            cellLight = 1;
            hasLocalSourceLight = true;
          }

          let code: CellVisionCode = grid[idx] as CellVisionCode;

          if (cellLight === 2) {
            code = CELL_VISION_CODE["visible-bright"];
          } else if (cellLight === 1) {
            if (hasLocalSourceLight || opts.ambientLight === "bright") {
              code = CELL_VISION_CODE["visible-dim"];
            } else if (opts.ambientLight === "dim" && distFromObserver <= ambientDimRange) {
              // Sob luar/penumbra ambiente: Visão na Penumbra (×2) enxerga com clareza até metade do alcance
              code =
                mult >= 2 && distFromObserver <= ambientDimRange / 2
                  ? CELL_VISION_CODE["visible-bright"]
                  : CELL_VISION_CODE["visible-dim"];
            }
          }

          // Visão da Verdade atravessa escuridão normal/mágica, não objetos sólidos.
          if ((profile.trueSeeingFeet ?? 0) > 0 &&
              trueSeeingReaches(map, observer, { position: target, size: "medium" })) {
            code = CELL_VISION_CODE["visible-bright"];
          }

          // 2. Visão no Escuro (60 pés monocromático na escuridão total) e Visão às Cegas
          if (code < CELL_VISION_CODE["visible-darkvision"]) {
            if (
              (profile.darkvisionFeet > 0 && distFromObserver <= profile.darkvisionFeet) ||
              (profile.blindsightFeet > 0 && hasSpecialSenseToTarget(map, observer, { position: target, size: "medium" }, "blindsight"))
            ) {
              code = CELL_VISION_CODE["visible-darkvision"];
            }
          }

          // 3. O observador sempre enxerga a própria célula ao menos em penumbra
          if (idx === selfIdx && code < CELL_VISION_CODE["visible-dim"]) {
            code = CELL_VISION_CODE["visible-dim"];
          }

          if (code > grid[idx]!) {
            grid[idx] = code;
          }
        }
      }
    }
  }

  // Overrides manuais do Mestre têm precedência final
  if (forcedHidden) {
    for (const key of forcedHidden) {
      const [sx, sy] = key.split(",").map(Number);
      if (Number.isInteger(sx) && Number.isInteger(sy) && inBounds({ x: sx, y: sy }, map)) {
        const idx = sy * width + sx;
        grid[idx] = explored && explored[idx] ? 1 : 0;
      }
    }
  }
  if (forcedVisible) {
    for (const key of forcedVisible) {
      const [sx, sy] = key.split(",").map(Number);
      if (Number.isInteger(sx) && Number.isInteger(sy) && inBounds({ x: sx, y: sy }, map)) {
        grid[sy * width + sx] = CELL_VISION_CODE["visible-bright"];
      }
    }
  }

  return grid;
}

/**
 * Combina múltiplas matrizes de visão pegando o melhor estado de visibilidade por célula (modo `party`).
 */
export function mergeVisionGrids(grids: readonly Uint8Array[], cellCount: number): Uint8Array {
  const merged = new Uint8Array(cellCount);
  for (const grid of grids) {
    const len = Math.min(cellCount, grid.length);
    for (let i = 0; i < len; i += 1) {
      if (grid[i]! > merged[i]!) merged[i] = grid[i]!;
    }
  }
  return merged;
}

/**
 * Atualiza (OR lógico) a memória de exploração com todas as células atualmente visíveis (>= 2).
 */
export function accumulateExplored(explored: Uint8Array, visibleGrid: Uint8Array): Uint8Array {
  const len = visibleGrid.length;
  const next = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    next[i] = (explored[i] ? 1 : 0) | (visibleGrid[i]! >= CELL_VISION_CODE["visible-darkvision"] ? 1 : 0);
  }
  return next;
}

const B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function bytesToBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]!;
    const has1 = i + 1 < bytes.length;
    const has2 = i + 2 < bytes.length;
    const b1 = has1 ? bytes[i + 1]! : 0;
    const b2 = has2 ? bytes[i + 2]! : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += B64_ALPHABET[(triplet >> 18) & 63];
    out += B64_ALPHABET[(triplet >> 12) & 63];
    out += has1 ? B64_ALPHABET[(triplet >> 6) & 63] : "=";
    out += has2 ? B64_ALPHABET[triplet & 63] : "=";
  }
  return out;
}

function base64ToBytes(encoded: string): Uint8Array {
  const clean = encoded.replace(/[^A-Za-z0-9+/=]/g, "");
  if (clean.length === 0) return new Uint8Array(0);
  const pad = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  const outLen = Math.max(0, Math.floor((clean.length * 3) / 4) - pad);
  const out = new Uint8Array(outLen);
  let outIdx = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64_ALPHABET.indexOf(clean[i] ?? "A");
    const c1 = B64_ALPHABET.indexOf(clean[i + 1] ?? "A");
    const c2 = clean[i + 2] === "=" ? 0 : B64_ALPHABET.indexOf(clean[i + 2] ?? "A");
    const c3 = clean[i + 3] === "=" ? 0 : B64_ALPHABET.indexOf(clean[i + 3] ?? "A");
    const triplet = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (outIdx < outLen) out[outIdx++] = (triplet >> 16) & 0xff;
    if (outIdx < outLen) out[outIdx++] = (triplet >> 8) & 0xff;
    if (outIdx < outLen) out[outIdx++] = triplet & 0xff;
  }
  return out;
}

/**
 * Empacota um vetor de células exploradas (0/1) em bitset base64 compacto (1 bit/célula).
 */
export function encodeExploredBitset(explored: Uint8Array): string {
  const byteLen = Math.ceil(explored.length / 8);
  const packed = new Uint8Array(byteLen);
  for (let i = 0; i < explored.length; i += 1) {
    if (explored[i]) {
      packed[i >> 3]! |= 1 << (i & 7);
    }
  }
  return bytesToBase64(packed);
}

export function decodeExploredBitset(encoded: string | undefined, cellCount: number): Uint8Array {
  const explored = new Uint8Array(cellCount);
  if (!encoded) return explored;
  const packed = base64ToBytes(encoded);
  for (let i = 0; i < cellCount; i += 1) {
    const byte = packed[i >> 3];
    if (byte !== undefined && (byte & (1 << (i & 7))) !== 0) {
      explored[i] = 1;
    }
  }
  return explored;
}

/**
 * Verifica se alguma célula da pegada de uma criatura está atualmente visível (>= 2) na projeção.
 */
export function isPositionVisibleInProjection(
  projection: { enabled: boolean; width: number; height: number; cells: ArrayLike<number> },
  pos: Position,
  size: Size = "medium",
): boolean {
  if (!projection.enabled) return true;
  const cells = footprintCells(pos, size);
  for (const cell of cells) {
    if (!inBounds(cell, projection)) continue;
    const code = projection.cells[cell.y * projection.width + cell.x] ?? 0;
    if (code >= CELL_VISION_CODE["visible-darkvision"]) return true;
  }
  return false;
}

export function createInitialSessionVisionState(opts: {
  enabled?: boolean;
  mode?: FogVisionMode;
  ambientLight?: AmbientLightLevel;
  lightSources?: LightSource[];
} = {}): SessionVisionState {
  return {
    schemaVersion: 1,
    enabled: opts.enabled ?? false,
    mode: opts.mode ?? "individual",
    ambientLight: opts.ambientLight ?? "bright",
    lightSources: (opts.lightSources ?? []).map((s) => ({
      ...s,
      anchor:
        s.anchor.kind === "cell"
          ? { kind: "cell", position: { ...s.anchor.position } }
          : { kind: "actor", actorId: s.anchor.actorId },
    })),
    exploredByKey: {},
    gmOverride: { forcedVisible: [], forcedHidden: [] },
  };
}

/**
 * Monta a projeção pronta para envio ao cliente ou consumo direto pelo `BoardScene`.
 */
export function buildViewerVisionProjection(input: {
  map: ArenaMap;
  vision: SessionVisionState;
  observers: readonly VisionObserver[];
  actorPositions?: ReadonlyMap<string, Position>;
  actorElevations?: ReadonlyMap<string, number>;
  actorFacings?: ReadonlyMap<string, number>;
  extraLightSources?: readonly LightSource[];
  exploredKey?: string;
  heroSummary?: { heroId: string | null; heroName: string | null };
  gmTranslucentOverlay?: boolean;
  gmInspectHeroId?: string | null;
}): ViewerVisionProjection {
  const { map, vision } = input;
  const cellCount = map.width * map.height;
  const combinedLightSources = input.extraLightSources?.length
    ? [...vision.lightSources, ...input.extraLightSources]
    : vision.lightSources;

  const observerIds = new Set(input.observers.map((o) => o.id));

  if (!vision.enabled || vision.mode === "off") {
    const allBright = new Array<CellVisionCode>(cellCount).fill(CELL_VISION_CODE["visible-bright"]);
    const allLights: ProjectedLightSource[] = [];
    for (const source of combinedLightSources) {
      if (!source.active) continue;
      const pos = resolveLightSourcePosition(source, input.actorPositions);
      if (!pos) continue;
      const anchorActorId =
        source.anchor.kind === "actor" && observerIds.has(source.anchor.actorId)
          ? source.anchor.actorId
          : undefined;
      allLights.push({
        // The light itself is observable, but a foreign/hidden weapon carrier ID is not.
        id: source.id.startsWith("weapon-brilliant:")&&!anchorActorId?`weapon-light:${pos.x}:${pos.y}`:source.id,
        kind: source.kind,
        position: { ...pos },
        brightFeet: source.brightFeet,
        dimFeet: source.dimFeet,
        colorHex: source.colorHex,
        polarity: source.polarity,
        ...(anchorActorId ? { anchorActorId } : {}),
      });
    }
    return {
      enabled: false,
      mode: vision.mode,
      ambientLight: vision.ambientLight,
      width: map.width,
      height: map.height,
      cells: allBright,
      visibleLightSources: allLights,
      observerSummary: {
        heroId: input.heroSummary?.heroId ?? null,
        heroName: input.heroSummary?.heroName ?? null,
        badges: ["Cloud of War desligado"],
      },
      ...(input.gmTranslucentOverlay ? { gmTranslucentOverlay: true } : {}),
      ...(input.gmInspectHeroId !== undefined ? { gmInspectHeroId: input.gmInspectHeroId } : {}),
    };
  }

  const opaqueWalls = getVisionOpaqueWalls(map);
  const maxMult = input.observers.reduce(
    (best, obs) => Math.max(best, obs.profile.lowLightMultiplier),
    1,
  );
  const lightField = computeLightField(map, combinedLightSources, {
    actorPositions: input.actorPositions,
    actorElevations: input.actorElevations,
    actorFacings: input.actorFacings,
    opaqueWalls,
    maxMultiplier: Math.max(2, maxMult),
  });

  const exploredKey = input.exploredKey ?? (vision.mode === "party" ? "party" : input.observers[0]?.id ?? "party");
  const explored = decodeExploredBitset(vision.exploredByKey[exploredKey], cellCount);

  const grids =
    input.observers.length > 0
      ? input.observers.map((observer) =>
          computeObserverVision(map, observer, {
            ambientLight: vision.ambientLight,
            lightField,
            explored,
            gmOverride: vision.gmOverride,
            opaqueWalls,
          }),
        )
      : [explored];

  const merged = grids.length === 1 ? grids[0]! : mergeVisionGrids(grids, cellCount);
  const cells = Array.from(merged) as CellVisionCode[];

  // O campo iluminado permanece autoritativo em cells, mas só divulgamos a posição
  // exata de uma fonte se sua própria célula está visível. Luz que contorna uma
  // esquina não revela coordenadas/IDs da fonte atrás dela.
  const visibleLightSources: ProjectedLightSource[] = [];
  for (const entry of lightField) {
    const srcIdx = entry.position.y * map.width + entry.position.x;
    if ((merged[srcIdx] ?? 0) >= CELL_VISION_CODE["visible-darkvision"]) {
      const anchorActorId =
        entry.source.anchor.kind === "actor" && observerIds.has(entry.source.anchor.actorId)
          ? entry.source.anchor.actorId
          : undefined;
      visibleLightSources.push({
        id: entry.source.id.startsWith("weapon-brilliant:")&&!anchorActorId?`weapon-light:${entry.position.x}:${entry.position.y}`:entry.source.id,
        kind: entry.source.kind,
        position: { ...entry.position },
        brightFeet: entry.source.brightFeet,
        dimFeet: entry.source.dimFeet,
        colorHex: entry.source.colorHex,
        polarity: entry.source.polarity,
        ...(anchorActorId ? { anchorActorId } : {}),
      });
    }
  }

  const primary = input.observers[0];
  const badges =
    input.observers.length === 1 && primary
      ? describeVisionBadges(primary.profile)
      : input.observers.length > 1
        ? [
            `Visão do grupo (${input.observers.filter((o) => !o.profile.blinded).length}/${input.observers.length} acordados)`,
          ]
        : ["Sem observador ativo"];

  return {
    enabled: true,
    mode: vision.mode,
    ambientLight: vision.ambientLight,
    width: map.width,
    height: map.height,
    cells,
    visibleLightSources,
    observerSummary: {
      heroId: input.heroSummary !== undefined ? input.heroSummary.heroId : (primary?.id ?? null),
      heroName:
        input.heroSummary !== undefined ? input.heroSummary.heroName : (primary?.name ?? null),
      badges,
      ...(input.observers.length === 1 && primary?.profile.blindedReason
        ? { blindedReason: primary.profile.blindedReason }
        : {}),
    },
    ...(input.gmTranslucentOverlay ? { gmTranslucentOverlay: true } : {}),
    ...(input.gmInspectHeroId !== undefined ? { gmInspectHeroId: input.gmInspectHeroId } : {}),
  };
}

/**
 * Deriva fontes dinâmicas de luz/escuridão a partir dos `ActiveEffect` mágicos dos combatentes
 * (`spell:light`, `spell:daylight`, `spell:darkness`) — fonte única da verdade sem duplicação.
 */
export function collectSpellLightSources(
  combatants: readonly Pick<Combatant, "id" | "name" | "conditions" | "activeEffects">[],
  suppressedActorIds: ReadonlySet<string> = new Set(),
): LightSource[] {
  const out: LightSource[] = [];
  for (const c of combatants) {
    if (c.conditions.includes("dead") || suppressedActorIds.has(c.id)) continue;
    for (const eff of c.activeEffects ?? []) {
      if (!isVisionEffectActive(eff)) continue;
      const spec = eff.effectSpecId.toLowerCase();
      if (spec === "spell:light") {
        const preset = LIGHT_SOURCE_PRESETS["spell-light"];
        out.push({
          id: `spell-light:${c.id}:${eff.id}`,
          label: `${preset.label} (${c.name})`,
          kind: "spell-light",
          anchor: { kind: "actor", actorId: c.id },
          brightFeet: preset.brightFeet,
          dimFeet: preset.dimFeet,
          active: true,
          colorHex: preset.colorHex,
        });
      } else if (spec === "spell:daylight" || spec === "spell:luminous-armor-greater") {
        const preset = LIGHT_SOURCE_PRESETS["spell-daylight"];
        const label =
          spec === "spell:luminous-armor-greater"
            ? `Armadura Luminosa Maior (${c.name})`
            : `${preset.label} (${c.name})`;
        out.push({
          id: `spell-daylight:${c.id}:${eff.id}`,
          label,
          kind: "spell-daylight",
          anchor: { kind: "actor", actorId: c.id },
          brightFeet: preset.brightFeet,
          dimFeet: preset.dimFeet,
          active: true,
          colorHex: preset.colorHex,
        });
      } else if (spec === "spell:darkness") {
        out.push({
          id: `spell-darkness:${c.id}:${eff.id}`,
          label: `Magia: Escuridão (${c.name})`,
          kind: "custom",
          anchor: { kind: "actor", actorId: c.id },
          brightFeet: 0,
          dimFeet: 20,
          active: true,
          polarity: "darkness",
          magicalDarkness: true,
          colorHex: 0x1b1d33,
        });
      }
    }
  }
  return out;
}

/** Derivação de fontes somente para combate real: campos suprimem a fonte no portador. */
export function collectCombatSpellLightSources(state: Pick<CombatState,"map"|"combatants">): LightSource[] {
  const suppressed = new Set(state.combatants.filter(c=>visionMagicSuppressedAt(state,c)).map(c=>c.id));
  const sources=collectSpellLightSources(state.combatants,suppressed);
  const preset=LIGHT_SOURCE_PRESETS.torch;
  for(const c of state.combatants){
    if(c.conditions.includes("dead")||suppressed.has(c.id)||!hasBrilliantEnergy(c))continue;
    sources.push({id:`weapon-brilliant:${c.id}`,label:`Energia Brilhante (${c.name})`,kind:"custom",anchor:{kind:"actor",actorId:c.id},brightFeet:preset.brightFeet,dimFeet:preset.dimFeet,active:true,colorHex:0xfff4bf});
  }
  return sources;
}

/**
 * Calcula a porcentagem oficial D&D 3.5 de camuflagem por iluminação (PHB p. 152 & 165):
 * - 0%: luz clara, Visão no Escuro no alcance, Visão na Penumbra sob penumbra, ou Visão às Cegas;
 * - 20%: penumbra contra atacante de visão normal;
 * - 50%: escuridão total / atacante cego sem sentido alternativo.
 */
export function computeTargetConcealmentPercent(input: {
  map: ArenaMap;
  attacker: VisionObserver;
  target: PerceptionTarget;
  ambientLight: AmbientLightLevel;
  lightSources: readonly LightSource[];
  actorPositions?: ReadonlyMap<string, Position>;
  actorFacings?: ReadonlyMap<string, number>;
  combat?: Pick<CombatState, "map" | "combatants" | "round" | "zones">;
}): 0 | 20 | 50 {
  if (hasSpecialSenseToTarget(input.map, input.attacker, input.target, "blindsight")) return 0;
  if (input.attacker.profile.blinded) return 50;
  // SRD 3.5: névoa / Tempestade de Saraiva NÃO são anuladas por Visão da Verdade nem Visão no Escuro.
  let fogConcealment: 0 | 20 | 50 = 0;
  if (input.combat?.zones?.length) {
    fogConcealment = computeZoneSightObstruction(
      input.combat,
      input.attacker.position,
      input.target.position,
      {
        fromElevationFeet: input.attacker.elevationFeet,
        toElevationFeet: input.target.elevationFeet,
      },
    ).concealment;
    if (fogConcealment === 50) return 50;
  }
  if (input.target.invisible && !seesInvisible(input.map, input.attacker, input.target)) return 50;
  if (trueSeeingReaches(input.map, input.attacker, input.target)) return fogConcealment;
  // Fora do alcance físico de Blindsight, calcule só os sentidos visuais.
  // A grade visual do solo não pode emprestar Blindsight a um alvo muito alto.
  const visualObserver = { ...input.attacker, profile: { ...input.attacker.profile, blindsightFeet: 0 } };

  const opaqueWalls = getVisionOpaqueWalls(input.map);
  const lightField = computeLightField(input.map, input.lightSources, {
    actorPositions: input.actorPositions,
    actorFacings: input.actorFacings,
    opaqueWalls,
    maxMultiplier: Math.max(2, input.attacker.profile.lowLightMultiplier),
  });
  const grid = computeObserverVision(input.map, visualObserver, {
    ambientLight: input.ambientLight,
    lightField,
    opaqueWalls,
  });

  let bestConcealment: 0 | 20 | 50 = 50;
  for (const cell of footprintCells(input.target.position, input.target.size)) {
    if (!inBounds(cell, input.map)) continue;
    const code = grid[cell.y * input.map.width + cell.x] ?? 0;
    const dist = distanceFeet(input.attacker.position, cell);
    let cellConcealment: 0 | 20 | 50 = 50;

    const magicalShadow = magicalShadowAt(lightField, cell.y * input.map.width + cell.x);
    if (code >= CELL_VISION_CODE["visible-darkvision"] && magicalShadow.darkness) {
      // A regra específica da magia garante 20% mesmo contra darkvision e
      // low-light. Blindsight não depende da visão, ao contrário de blindsense.
      cellConcealment = 20;
    } else if (
      code === CELL_VISION_CODE["visible-bright"] ||
      code === CELL_VISION_CODE["visible-darkvision"]
    ) {
      cellConcealment = 0;
    } else if (code === CELL_VISION_CODE["visible-dim"]) {
      const ignoresDim =
        input.attacker.profile.lowLightMultiplier >= 2 ||
        (input.attacker.profile.darkvisionFeet > 0 &&
          dist <= input.attacker.profile.darkvisionFeet);
      cellConcealment = ignoresDim ? 0 : 20;
    } else {
      cellConcealment = 50;
    }

    if (cellConcealment < bestConcealment) {
      bestConcealment = cellConcealment;
    }
    if (bestConcealment === 0) return fogConcealment;
  }

  return Math.max(bestConcealment, fogConcealment) as 0 | 20 | 50;
}

const MUNDANE_FLAME_LIGHT_KINDS: ReadonlySet<LightSourceKind> = new Set([
  "torch",
  "campfire",
  "bonfire",
  "brazier",
]);

/**
 * SRD 3.5 Sleet Storm: apaga tochas e pequenas chamas mundanas dentro da área da tempestade,
 * preservando luzes mágicas (`spell-light`, `spell-daylight`), pedras solares e lanternas protegidas.
 */
export function extinguishFlamesInSleetStorm(
  vision: SessionVisionState,
  combat: Pick<CombatState, "map" | "combatants" | "round" | "zones">,
): SessionVisionState {
  const sleetZones = (combat.zones ?? []).filter(
    (z) => z.kind === "sleet-storm" && z.expiresRound >= combat.round,
  );
  if (sleetZones.length === 0 || vision.lightSources.length === 0) return vision;
  const sleetCells = new Set<string>();
  for (const z of sleetZones) {
    for (const c of getEffectiveZoneCells(combat, z)) sleetCells.add(c);
  }
  if (sleetCells.size === 0) return vision;
  const actorPositions = new Map<string, Position>();
  for (const c of combat.combatants) actorPositions.set(c.id, c.position);

  let changed = false;
  const nextLights = vision.lightSources.map((src) => {
    if (!src.active || !MUNDANE_FLAME_LIGHT_KINDS.has(src.kind)) return src;
    const pos = resolveLightSourcePosition(src, actorPositions);
    if (!pos) return src;
    if (sleetCells.has(`${pos.x},${pos.y}`)) {
      changed = true;
      return { ...src, active: false };
    }
    return src;
  });
  return changed ? { ...vision, lightSources: nextLights } : vision;
}

/**
 * Avaliação D&D 3.5 de Observar vs. Esconder-se (PHB p. 83):
 * penalidade de −1 no teste de Observar a cada 10 pés (3 m) de distância.
 */
export function evaluateSpotVsHide(input: {
  observerSpotBonus: number;
  targetHideTotal: number;
  distanceFeet: number;
  /** Quando omitido, usa Observar passivo (10 + bônus + penalidade de distância). */
  activeRollD20?: number;
}): {
  spotted: boolean;
  spotTotal: number;
  distancePenalty: number;
  targetHideTotal: number;
} {
  const distancePenalty = -Math.floor(Math.max(0, input.distanceFeet) / 10);
  const base = input.activeRollD20 ?? 10;
  const spotTotal = base + input.observerSpotBonus + distancePenalty;
  return {
    spotted: spotTotal >= input.targetHideTotal,
    spotTotal,
    distancePenalty,
    targetHideTotal: input.targetHideTotal,
  };
}
