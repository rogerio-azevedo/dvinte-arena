import { elandor } from "./elandor";
import type { GmMapVisualSpec } from "@/lib/game/gm-campaign/map-draft";
import { buildCustomMapScenery } from "./custom-map-scenery";
import { combatantVisualMiniId } from "./monster-tokens";
import {softenBase} from "@/lib/minis/token-base";
import {socket, poseArrow, arrowPoint, arrowMs, SOLAR_DRAW_MS} from "./solar-projectile";
import * as THREE from "three";
import { moveStepMs } from "@/lib/game/move-animation";
import type { AttackFx, WhirlwindFxPayload, WhirlwindImpactFx } from "@/lib/game/attack-fx";
import {
  attackFxPending,
  nextProneVisual,
  resolveVoluntaryPosturePlan,
  shouldAnimateMove,
  targetReactionClip,
  type VoluntaryPosture,
} from "@/lib/game/board-anim";
import { getCatalogItem } from "@/lib/data/srd";
import { publicAc } from "@/lib/rules/combat/engine";
import { formatMeters } from "@/lib/rules/combat/log-text";
import { isOutOfFight } from "@/lib/rules/conditions";
import {
  combatantElevationFeet,
  elevationAt,
  isCombatantAirborne,
} from "@/lib/rules/terrain";
import type { CombatState, Combatant, Condition, HighlightSquare, Position, Position3D, Size, Team } from "@/lib/rules/types";
import {
  TEAM_COLORS,
  disposeObject,
  floatSpriteScale,
  loadFigure,
  loadKaykitProp,
  ringTexture,
  showsHpNumbers,
  statusSpriteHeight,
  statusSpriteWidth,
  statusTexture,
  textTexture,
  type FigureMotion,
} from "./figure";
import {
  SPELL_FLIGHT_MS,
  SPELL_RELEASE_MS,
  arcaneCharge,
  arcaneFlight,
  arcaneImpact,
  disposeFx,
} from "./fx/arcane";
import {
  type BreathVisual,
  BREATH_DURATION_MS,
  BREATH_RELEASE_MS,
  dragonBreathCharge,
  dragonBreathImpact,
  dragonBreathJet,
} from "./fx/fire-breath";
import {
  applyRageTint,
  captureRageBaseColors,
  clearRageTint,
  createRageAura,
  isRaging,
  ragePulse,
  updateRageAura,
} from "./fx/rage";
import {
  DEFAULT_VIEW,
  cameraDir,
  defaultViewFor,
  orbitBy,
  pinchBy,
  zoomBy,
  type CameraView,
} from "./camera-orbit";
import {
  WHIRLWIND_SPIN_DURATION_MS,
  computeWhirlwindImpactSchedule,
  createWhirlwindSlashArc,
  whirlwindArcRadii,
} from "./fx/whirlwind";
import {
  KAYKIT_ARROW_URL,
  attackVisual,
  kaykitAttackClip,
  monsterMotionClips,
  resolveHeroToken,
  resolveMonsterToken,
  resolveWhirlwindClip,
} from "./kaykit";
import { baseRadius, miniSpec, sizeScale } from "./manifest";
import { buildCaravanScenery, resolveBoardScenePreset, type BoardScenePreset } from "./caravan-scenery";
import { buildCampaignBattleScenery } from "./campaign-battle-scenery";
import { addCampaignGround } from "./campaign-ground";
import { buildCampNightScenery, updateCampFireFlicker, type CampFireFlickerHandle } from "./camp-scenery";
import {
  CloudOfWarLayer,
  applyDarkvisionTint,
  clearDarkvisionTint,
  lightRigForAmbient,
  resolveTokenVisionDisplay,
  visionMatchesMap,
} from "./cloud-of-war";
import { spawnPerceptionCueFx, type ActivePerceptionCueFx } from "./fx/perception-cues";
import { CELL_VISION_CODE, type ViewerVisionProjection } from "@/lib/rules/vision";
import { resolveBoardFlankedIds } from "./flanking-highlight";
import type { EphemeralCueBroadcast, HeroSceneStance } from "@/lib/tabletop/scene";
import {
  buildTerrainGeometry,
  elevationToWorldY,
  rampSlopeAt,
  surfaceWorldY,
  terrainDiceObstacles,
  terrainLayoutKey,
} from "./terrain-scene";
import {
  BoardDice,
  resolveThrowAppearance,
  type BoardDiceState,
} from "@/lib/dice3d/board-dice";
import { dieAppearanceSignature } from "@/lib/dice3d/styles";
import type { BoardObstacle } from "@/lib/dice3d/throw";

export type { BoardDiceState };

import { isDefeatedForDisplay } from "@/lib/game/hp-display";
import type { FallImpactFootprint } from "@/lib/rules/combat/fall-impact";

export interface BoardPathPreview {
  path: Position[];
  flightPath?: Position3D[];
  tone: "move" | "step" | "fly";
}

export interface BoardExplorationMarker {
  id: string;
  x: number;
  y: number;
  kind: "chest" | "clue" | "secret" | "mechanism";
  label: string;
  looted?: boolean;
}

export interface BoardSceneProps {
  combat: CombatState;
  /** IDs from current viewer-projected combat, before presentation HP delay. Never an unprojected enemy list. */
  defeatedVisualIds?: readonly string[];
  /** Visual only: never persisted and never determines collision or legality. */
  scenePreset?: BoardScenePreset;
  /** Custom campaign map visual layers (walls, interactive doors, KayKit props, R2 background). */
  customVisual?: GmMapVisualSpec;
  /** Only the bestiary inspection uses a side view; gameplay retains defaultViewFor. */
  inspectionView?: boolean;
  /** Tabletop mode: "combat" (default) or "exploration" (formation/camp outside initiative). */
  sceneMode?: "combat" | "exploration";
  /** Optional per-hero stances rendered on the tabletop during exploration scenes. */
  heroStances?: Record<string, HeroSceneStance>;
  /** Ephemeral perception visual cue (e.g. low-opacity passing shadow), played once per cueOccurrenceId. */
  liveCue?: EphemeralCueBroadcast | null;
  /** Marcadores 3D de baús, pistas e segredos na exploração pós-combate. */
  explorationMarkers?: BoardExplorationMarker[];
  /** Callback ao clicar diretamente em um marcador 3D de exploração. */
  onClickMarker?: (markerId: string) => void;
  /** Projeção opcional de Cloud of War e iluminação dinâmica (D&D 3.5). */
  vision?: ViewerVisionProjection | null;
  /** Quando true (visão do GM), exibe PV numérico também nos tokens de inimigos. */
  showEnemyHpNumbers?: boolean;
  /** Time do espectador atual (usado para exibir barra/números de PV de aliados e ocultar de adversários no PvP). */
  viewerTeam?: Team;
  /** GM board receives authoritative combat, including hidden actors when authorized. */
  flankingGmView?: boolean;
  /** Incrementado quando há snap de sincronização online (cancela walk em curso sem desmontar o WebGL). */
  resetEpoch?: number;
  selectedId?: string;
  currentId?: string;
  highlights: HighlightSquare[];
  pathPreview?: BoardPathPreview | null;
  /** Terrain-only visual guide, intentionally excluded from hit testing and combat state. */
  fallImpactPreview?: FallImpactFootprint | null;
  canDragCurrent: boolean;
  fx: AttackFx[];
  dice?: BoardDiceState;
  holdFalls?: boolean;
  hoverId?: string;
  onSquare: (pos: Position) => void;
  onHoverSquare?: (pos: Position | null) => void;
  onToken: (id: string) => void;
  onDrop: (pos: Position) => boolean;
  /** Optional drag-drop handler receiving the dragged token ID (used in formation/exploration mode). */
  onDropToken?: (id: string, pos: Position) => boolean;
  onAnimatingChange?: (animating: boolean) => void;
  /** Chamado quando a animação de movimento muda de célula (null ao concluir/cancelar). */
  onMoveStep?: (step: { actorId: string; position: Position } | null) => void;
  onFxImpact?: (impact: { targetId: string; damage?: number; nonlethal?: boolean }) => void;
  onFxDone?: () => void;
  onDiceSettled?: () => void;
}

export interface TokenScreenRect {
  id: string;
  x: number;
  y: number;
  r: number;
}

interface ScreenPoint {
  clientX: number;
  clientY: number;
}

function slopFor(event: PointerEvent): number {
  return event.pointerType === "touch" ? TAP_SLOP_PX : CLICK_SLOP_PX;
}

function midpoint(points: ScreenPoint[]): ScreenPoint {
  return {
    clientX: points.reduce((sum, point) => sum + point.clientX, 0) / points.length,
    clientY: points.reduce((sum, point) => sum + point.clientY, 0) / points.length,
  };
}

function spread([a, b]: ScreenPoint[]): number {
  return a && b ? Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) : 0;
}

interface Tween {
  start: number;
  duration: number;
  update: (t: number) => void;
  resolve: () => void;
}

interface Mini {
  id: string;
  miniId?: string;
  size: Size;
  root: THREE.Group;
  figure: THREE.Group;
  base: THREE.Mesh;
  ring: THREE.Mesh;
  turnRing: THREE.Mesh;
  flankRing: THREE.Mesh;
  facingMark: THREE.Mesh;
  status: THREE.Sprite;
  radius: number;
  height: number;
  visualHeight: number;
  elevation: number;
  airborne: boolean;
  elevationFeet: number;
  ringKey: string;
  statusKey: string;
  fallen: boolean;
  prone: boolean;
  voluntaryPosture: VoluntaryPosture;
  legacyRigidLie: boolean;
  postureToken: number;
  figureLoadToken: number;
  flash: number;
  flashMaterials: THREE.MeshStandardMaterial[];
  motion?: FigureMotion;
  posedDeath: boolean;
  loadoutKey: string;
  raging: boolean;
  darkvisionTinted: boolean;
  rageAura?: THREE.Group;
  rageBaseColors: THREE.Color[];
}

const CONDITION_LABELS: Partial<Record<Condition, string>> = {
  dead: "MORTO",
  dying: "MORRENDO",
  unconscious: "INCONSCIENTE",
  sleeping: "DORMINDO",
  blinded: "CEGO",
  dazed: "ATURDIDO",
  laughing: "GARGALHANDO",
  stunned: "ATORDOADO",
  rebuked: "REPREENDIDO",
  fatigued: "FATIGADO",
  exhausted: "EXAUSTO",
  deafened: "SURDO",
  diseased: "DOENTE",
  confused: "CONFUSO",
  raging: "EM FÚRIA",
  grappled: "AGARRADO",
  prone: "CAÍDO",
  entangled: "ENREDADO",
  stable: "ESTÁVEL",
  disabled: "DEBILITADO",
  "total-defense": "DEFESA TOTAL",
};

const CONDITION_PRIORITY: Condition[] = [
  "dead",
  "dying",
  "unconscious",
  "sleeping",
  "blinded",
  "stunned",
  "rebuked",
  "laughing",
  "dazed",
  "grappled",
  "raging",
  "exhausted",
  "confused",
  "fatigued",
  "deafened",
  "diseased",
  "prone",
  "entangled",
  "stable",
  "disabled",
  "total-defense",
];

const BASE_HEIGHT = 0.08;
const FRAME_MARGIN = 0.97;
const CLICK_SLOP_PX = 6;
const TAP_SLOP_PX = 12;

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function easeOut(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function conditionLabel(c: Combatant): string {
  for (const condition of CONDITION_PRIORITY) {
    if (c.conditions.includes(condition)) return CONDITION_LABELS[condition] ?? "";
  }
  return "";
}

function isGone(c: Combatant): boolean {
  return isOutOfFight(c);
}

export function isPermanentlyDead(c: Combatant): boolean {
  return isDefeatedForDisplay(c);
}

export class BoardScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private props: BoardSceneProps;
  private minis = new Map<string, Mini>();
  private boardGroup = new THREE.Group();
  private zoneGroup = new THREE.Group();
  private highlightGroup = new THREE.Group();
  private previewGroup = new THREE.Group();
  private fallImpactPreviewGroup = new THREE.Group();
  private flightOverlayGroup = new THREE.Group();
  private holdGroup = new THREE.Group();
  private markerGroup = new THREE.Group();
  private fxGroup = new THREE.Group();
  private markerKey = "";
  private animatedMarkers: THREE.Object3D[] = [];
  private boardDice: BoardDice;
  private cellMeshes: THREE.Mesh[] = [];
  private flightCellMeshes: THREE.Mesh[] = [];
  private terrainOccluders: THREE.Mesh[] = [];
  private mapKey = "";
  private zoneKey = "";
  private highlightKey = "";
  private previewKey = "";
  private fallImpactPreviewKey = "";
  private hoveredCellKey: string | null = null;
  private holdKey = "";
  private tweens: Tween[] = [];
  private frame = 0;
  private lastTime = 0;
  private disposed = false;
  private reducedMotion = false;
  private cameraBase = new THREE.Vector3();
  private cameraTarget = new THREE.Vector3();
  private playCameraBase = new THREE.Vector3();
  private playCameraTarget = new THREE.Vector3();
  private cameraFocus: "play" | "attack" = "play";
  private view: CameraView = { ...DEFAULT_VIEW };
  private viewTouched = false;
  private pan = new THREE.Vector3();
  private touches = new Map<number, ScreenPoint>();
  private panning = false;
  private fitCache: {
    yaw: number;
    pitch: number;
    mapW: number;
    mapH: number;
    viewW: number;
    viewH: number;
    distance: number;
  } | null = null;
  private shake = 0;
  private moving: { id: string; path: Position[]; flightPath?: Position3D[]; index: number; started: number; stepMs: number; tag?: string } | null = null;
  private fxQueue: AttackFx[] = [];
  private fxRunning = false;
  private fxEpoch = 0;
  private primed = false;
  private animatingFlag = false;
  private drag: { id: string; startX: number; startY: number; active: boolean } | null = null;
  private orbit: { x: number; y: number } | null = null;
  private mousePan: ScreenPoint | null = null;
  private pointerDownAt: { x: number; y: number } | null = null;
  private resizeObserver: ResizeObserver;
  private textureLoader = new THREE.TextureLoader();
  private ambientLight: THREE.AmbientLight;
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private campFireFlicker: CampFireFlickerHandle | null = null;
  private campfireLit = true;
  private gridMaterial: THREE.LineBasicMaterial | null = null;
  private cloudOfWar: CloudOfWarLayer | null = null;
  private lastVisionSynced: ViewerVisionProjection | null | undefined = undefined;
  private lastViewerTeam: Team | undefined = undefined;
  private visionSyncPrimed = false;
  private lastMoveStepKey: string | null = null;
  private seenTransformEvents = new Set<string>();
  private fogObjects: THREE.Object3D[] = [];
  private diceSyncKey = "";
  private fogPixelRatioActive = false;
  private dynamicLightsGroup = new THREE.Group();
  private dynamicPointLights: THREE.PointLight[] = [];
  private activeCueFx: ActivePerceptionCueFx[] = [];
  private playedCueIds = new Set<string>();

  constructor(
    private mount: HTMLElement,
    props: BoardSceneProps,
  ) {
    this.props = props;
    this.reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.touchAction = "none";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    mount.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
    this.boardDice = new BoardDice({
      anisotropy: Math.min(8, Math.max(1, this.renderer.capabilities.getMaxAnisotropy())),
      reducedMotion: this.reducedMotion,
    });
    this.scene.add(
      this.boardGroup,
      this.zoneGroup,
      this.highlightGroup,
      this.previewGroup,
      this.fallImpactPreviewGroup,
      this.flightOverlayGroup,
      this.holdGroup,
      this.markerGroup,
      this.fxGroup,
      this.dynamicLightsGroup,
      this.boardDice.group,
    );

    this.ambientLight = new THREE.AmbientLight(0xf3e9dc, 0.75);
    this.hemiLight = new THREE.HemisphereLight(0xfff4e0, 0x3a2a1c, 0.5);
    this.keyLight = new THREE.DirectionalLight(0xfff1dc, 1.6);
    this.keyLight.position.set(-6, 14, 8);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 60;
    this.keyLight.shadow.camera.left = -14;
    this.keyLight.shadow.camera.right = 14;
    this.keyLight.shadow.camera.top = 14;
    this.keyLight.shadow.camera.bottom = -14;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.ambientLight, this.hemiLight, this.keyLight);

    const canvas = this.renderer.domElement;
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerCancel);
    canvas.addEventListener("pointerleave", this.onPointerLeave);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    canvas.addEventListener("contextmenu", this.onContextMenu);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(mount);

    this.update(props);
    this.resize();
    this.lastTime = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  update(props: BoardSceneProps): void {
    const previous = this.props;
    this.props = props;
    const { combat } = props;

    const cv = props.customVisual;
    const customKey = cv
      ? `${cv.floorColor}|${cv.floorStyle}|${cv.ambientLight}|${cv.backgroundUrl ?? ""}|${cv.backgroundTransform ? `${cv.backgroundTransform.scale},${cv.backgroundTransform.offsetX},${cv.backgroundTransform.offsetY},${cv.backgroundTransform.rotationDeg},${cv.backgroundTransform.extendEdgeColor ?? ""}` : ""}|${cv.walls.join(",")}|${cv.doors.map((d) => `${d.cell}:${d.state}:${d.orientation}`).join(",")}|${cv.props.map((p) => `${p.id}:${p.kind}:${p.cell}:${p.rotationDeg}:${p.scale}`).join(",")}|${cv.spawns.map((s) => `${s.kind}:${s.cell}`).join(",")}`
      : "";
    const previousMapKey = this.mapKey;
    const mapKey = `${combat.map.width}x${combat.map.height}|${combat.map.walls.join(";")}|${combat.map.background ?? ""}|${this.sceneryPreset() ?? ""}|${terrainLayoutKey(combat.map)}|${customKey}`;
    if (mapKey !== this.mapKey) {
      this.mapKey = mapKey;
      this.zoneKey = "";
      this.diceSyncKey = "";
      this.boardDice.clear();
      this.buildBoard();
      this.resize();
    }
    const activeZones = (combat.zones ?? []).filter((z) => z.expiresRound >= combat.round);
    const zoneKey = `${mapKey}|${activeZones.map((z) => `${z.id}:${z.kind}:${z.cells.join(",")}`).join(";")}`;
    if (zoneKey !== this.zoneKey) {
      this.zoneKey = zoneKey;
      this.syncZones();
    }
    const highlightKey = this.props.highlights
      .map((p) => `${p.tone}:${p.x},${p.y}:${p.elevationFeet ?? ""}`)
      .join("|");
    if (highlightKey !== this.highlightKey) {
      this.highlightKey = highlightKey;
      this.syncHighlights();
    }
    const preview = this.props.pathPreview;
    const previewKey = preview
      ? `${mapKey}|${preview.tone}|${
          preview.flightPath
            ? preview.flightPath.map((p) => `${p.x},${p.y},${p.elevationFeet}`).join(">")
            : preview.path.map((p) => `${p.x},${p.y}`).join(">")
        }`
      : "";
    if (previewKey !== this.previewKey) {
      this.previewKey = previewKey;
      this.syncPathPreview();
    }
    const fallPreview = props.fallImpactPreview;
    const fallPreviewKey = fallPreview
      ? `${mapKey}|${fallPreview.ground}|${fallPreview.cells.map(p => `${p.x},${p.y}`).join(";")}`
      : "";
    if (fallPreviewKey !== this.fallImpactPreviewKey) {
      this.fallImpactPreviewKey = fallPreviewKey;
      this.syncFallImpactPreview();
    }
    const markerKey = (this.props.explorationMarkers ?? [])
      .map((m) => `${m.id}:${m.x},${m.y}:${m.kind}:${m.looted ? 1 : 0}`)
      .join("|");
    if (markerKey !== this.markerKey) {
      this.markerKey = markerKey;
      this.syncExplorationMarkers();
    }

    const wasPrimed = this.primed;
    const epochChanged = (props.resetEpoch ?? 0) !== (previous.resetEpoch ?? 0);
    if (epochChanged) {
      if (this.moving) {
        this.moving = null;
        this.reportMoveStep(null);
      }
      this.fxQueue = [];
      this.fxEpoch += 1;
    }
    const incomingMove =
      !epochChanged &&
      previous.combat !== combat &&
      shouldAnimateMove(previous.combat.lastMove, combat.lastMove)
        ? combat.lastMove!
        : null;
    this.syncMinis(incomingMove?.actorId, !wasPrimed || epochChanged);
    this.syncTransformationTransitionFx(combat, !wasPrimed || epochChanged);
    if (incomingMove) {
      this.startMove(
        incomingMove.actorId,
        incomingMove.path,
        incomingMove.tag,
        incomingMove.flightPath,
      );
    }
    if (previous.hoverId !== props.hoverId) {
      this.syncMinis();
    }

    const initialFx = !wasPrimed && props.fx.length > 0;
    if (
      initialFx ||
      props.fx.length > previous.fx.length ||
      (props.fx.length > 0 && previous.fx.length === 0)
    ) {
      const start = initialFx ? 0 : Math.max(0, previous.fx.length);
      for (const fx of props.fx.slice(start)) this.fxQueue.push(fx);
      void this.runFxQueue();
    }
    if (props.liveCue && !this.playedCueIds.has(props.liveCue.cueOccurrenceId)) {
      this.playedCueIds.add(props.liveCue.cueOccurrenceId);
      const cueHandle = spawnPerceptionCueFx(
        this.fxGroup,
        props.liveCue,
        combat.map,
        performance.now(),
        this.reducedMotion,
      );
      if (cueHandle) this.activeCueFx.push(cueHandle);
    }
    const visionChanged =
      !this.visionSyncPrimed ||
      this.lastVisionSynced !== props.vision ||
      mapKey !== previousMapKey ||
      epochChanged ||
      this.lastViewerTeam !== props.viewerTeam;
    if (visionChanged) {
      this.visionSyncPrimed = true;
      this.lastVisionSynced = props.vision;
      this.lastViewerTeam = props.viewerTeam;
      this.syncVisionState(epochChanged || mapKey !== previousMapKey);
    } else {
      this.syncMinisVision();
      this.syncMovingDynamicLights();
    }
    this.syncDice();
    this.reportAnimating();
  }

  getTokenScreenRects(): TokenScreenRect[] {
    const canvas = this.renderer.domElement;
    const width = canvas.clientWidth || this.mount.clientWidth;
    const height = canvas.clientHeight || this.mount.clientHeight;
    const rects: TokenScreenRect[] = [];
    for (const mini of this.minis.values()) {
      if (!mini.root.visible) continue;
      const combatant = this.props.combat.combatants.find((c) => c.id === mini.id);
      if (combatant && this.isVisualDefeated(combatant)) continue;
      const world = mini.root.position.clone();
      world.y += mini.height * 0.45;
      const projected = world.project(this.camera);
      const x = ((projected.x + 1) / 2) * width;
      const y = ((1 - projected.y) / 2) * height;
      const edge = mini.root.position.clone();
      edge.x += mini.radius;
      const projectedEdge = edge.project(this.camera);
      const ex = ((projectedEdge.x + 1) / 2) * width;
      const ey = ((1 - projectedEdge.y) / 2) * height;
      const r = Math.max(16, Math.hypot(ex - x, ey - y));
      rects.push({ id: mini.id, x, y, r });
    }
    return rects;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener("pointerdown", this.onPointerDown);
    canvas.removeEventListener("pointermove", this.onPointerMove);
    canvas.removeEventListener("pointerup", this.onPointerUp);
    canvas.removeEventListener("pointercancel", this.onPointerCancel);
    canvas.removeEventListener("pointerleave", this.onPointerLeave);
    canvas.removeEventListener("wheel", this.onWheel);
    canvas.removeEventListener("contextmenu", this.onContextMenu);
    for (const tween of this.tweens) tween.resolve();
    this.tweens = [];
    for (const cueFx of this.activeCueFx) cueFx.dispose();
    this.activeCueFx = [];
    this.campFireFlicker = null;
    if (this.cloudOfWar) {
      this.scene.remove(this.cloudOfWar.group);
      this.cloudOfWar.dispose();
      this.cloudOfWar = null;
    }
    disposeObject(this.dynamicLightsGroup);
    this.dynamicLightsGroup.clear();
    this.dynamicPointLights = [];
    for (const mini of this.minis.values()) disposeObject(mini.root);
    this.minis.clear();
    disposeObject(this.boardGroup);
    disposeObject(this.zoneGroup);
    disposeObject(this.highlightGroup);
    disposeObject(this.previewGroup);
    disposeObject(this.fallImpactPreviewGroup);
    disposeObject(this.flightOverlayGroup);
    disposeObject(this.holdGroup);
    disposeObject(this.markerGroup);
    this.animatedMarkers = [];
    disposeObject(this.fxGroup);
    this.boardDice.dispose();
    this.renderer.dispose();
    if (canvas.parentNode === this.mount) this.mount.removeChild(canvas);
    if (this.animatingFlag) this.props.onAnimatingChange?.(false);
  }

  private syncDice(): void {
    const dice = this.props.dice;
    const throwsKey = dice?.throws.length
      ? `${dice.key}|${dice.monster ? 1 : 0}|${dice.fading ? 1 : 0}|${dice.throws
          .map(
            (t) =>
              `${t.kind}:${t.sides}:${t.value}:${dieAppearanceSignature(
                resolveThrowAppearance(t, Boolean(dice.monster), dice.customization),
              )}`,
          )
          .join(",")}`
      : "";
    if (throwsKey === this.diceSyncKey) return;
    this.diceSyncKey = throwsKey;
    if (!throwsKey) {
      if (this.boardDice.meshes.length > 0) {
        this.boardDice.clear();
      }
      return;
    }
    const { width, height, walls } = this.props.combat.map;
    const obstacles: BoardObstacle[] = [];
    for (const key of walls) {
      const [wx, wy] = key.split(",").map(Number);
      if (!Number.isFinite(wx) || !Number.isFinite(wy)) continue;
      const world = this.cellToWorld({ x: wx, y: wy });
      obstacles.push({
        x: world.x,
        z: world.z,
        radius: 0.48,
        height: 0.78,
        kind: "wall",
      });
    }
    obstacles.push(...terrainDiceObstacles(this.props.combat.map));
    for (const combatant of this.props.combat.combatants) {
      if (isCombatantAirborne(this.props.combat.map, combatant)) continue;
      const world = this.cellToWorld(combatant.position);
      const radius = baseRadius(combatant.size);
      const height = world.y + (isGone(combatant) ? 0.45 : sizeScale(combatant.size));
      obstacles.push({
        x: world.x,
        z: world.z,
        radius,
        height,
        kind: "mini",
      });
    }
    this.boardDice.sync(
      this.props.dice,
      {
        mapWidth: width,
        mapHeight: height,
        obstacles,
        focus: { x: this.pan.x, z: this.pan.z },
        yaw: this.view.yaw,
      },
      this.props.onDiceSettled,
    );
  }

  private cellToWorld(pos: Position, elevationFeet?: number): THREE.Vector3 {
    const { width, height } = this.props.combat.map;
    return new THREE.Vector3(
      pos.x + 0.5 - width / 2,
      elevationFeet !== undefined
        ? elevationToWorldY(elevationFeet)
        : surfaceWorldY(this.props.combat.map, pos),
      pos.y + 0.5 - height / 2,
    );
  }

  private combatantWorldPosition(combatant: Combatant): THREE.Vector3 {
    if (isCombatantAirborne(this.props.combat.map, combatant)) {
      return this.cellToWorld(
        combatant.position,
        combatantElevationFeet(this.props.combat.map, combatant),
      );
    }
    return this.cellToWorld(combatant.position);
  }

  private worldToCell(point: THREE.Vector3): Position {
    const { width, height } = this.props.combat.map;
    return {
      x: Math.floor(point.x + width / 2),
      y: Math.floor(point.z + height / 2),
    };
  }

  private sceneryPreset(): BoardScenePreset | undefined {
    return resolveBoardScenePreset(this.props.combat.map,this.props.scenePreset);
  }

  private buildBoard(): void {
    disposeObject(this.boardGroup);
    this.boardGroup.clear();
    this.cellMeshes = [];
    this.terrainOccluders = [];
    const { width, height, walls, background } = this.props.combat.map;

    this.campFireFlicker = null;
    this.gridMaterial = null;
    const scenery = this.sceneryPreset();
    const customVisual = !scenery ? this.props.customVisual : undefined;
    const effectiveAmbient = this.props.vision?.ambientLight ?? customVisual?.ambientLight;
    const liftDarkness =
      !this.props.vision?.enabled || Boolean(this.props.vision?.gmTranslucentOverlay);
    const rig = lightRigForAmbient(effectiveAmbient, scenery === "camp-night", liftDarkness);
    this.ambientLight.color.setHex(rig.ambientColor);
    this.ambientLight.intensity = rig.ambientIntensity;
    this.hemiLight.color.setHex(rig.hemiSkyColor);
    this.hemiLight.groundColor.setHex(rig.hemiGroundColor);
    this.hemiLight.intensity = rig.hemiIntensity;
    this.keyLight.color.setHex(rig.keyColor);
    this.keyLight.intensity = rig.keyIntensity;
    this.boardDice.setSceneKeyIntensity(rig.keyIntensity);
    if (scenery) {
      const group = new THREE.Group();
      this.boardGroup.add(group);
      const alive = () => !this.disposed && group.parent === this.boardGroup;
      if (scenery === "valdoria-caravan") {
        void buildCaravanScenery(group, alive).then(() => {
          if (alive()) {
            this.rebuildFogObjectCache();
            this.syncSceneryFogVisibility(this.props.vision ?? null);
          }
        });
        void addCampaignGround(group, scenery, this.props.combat.map, alive);
      } else if (scenery === "camp-night") {
        const built = buildCampNightScenery(group, alive);
        this.campFireFlicker = built.flicker;
        void built.ready.then(() => {
          if (alive()) {
            this.rebuildFogObjectCache();
            this.syncSceneryFogVisibility(this.props.vision ?? null);
          }
        });
      } else {
        void buildCampaignBattleScenery(group, scenery, alive).then(() => {
          if (alive()) {
            this.rebuildFogObjectCache();
            this.syncSceneryFogVisibility(this.props.vision ?? null);
          }
        });
        void addCampaignGround(group, scenery, this.props.combat.map, alive);
      }
    } else if (customVisual) {
      const group = new THREE.Group();
      this.boardGroup.add(group);
      const alive = () => !this.disposed && group.parent === this.boardGroup;
      const built = buildCustomMapScenery(group, customVisual, this.props.combat.map, alive);
      this.terrainOccluders = built.occluders;
      this.gridMaterial = built.gridMaterial;
      void built.ready.then(() => {
        if (alive()) {
          this.rebuildFogObjectCache();
          this.syncSceneryFogVisibility(this.props.vision ?? null);
        }
      });
    }
    const floorMaterial = new THREE.MeshStandardMaterial({ color: 0x2a1f16, roughness: 0.95 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, height), floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    if (!scenery && !customVisual) this.boardGroup.add(floor);
    else { floor.geometry.dispose(); floorMaterial.dispose(); }
    if (background && !scenery && !customVisual) {
      this.textureLoader.load(background, (texture) => {
        if (this.disposed) {
          texture.dispose();
          return;
        }
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
        floorMaterial.map = texture;
        floorMaterial.color.set(0xffffff);
        floorMaterial.needsUpdate = true;
      });
    }

    if (!customVisual) {
      const gridPoints: number[] = [];
      for (let x = 0; x <= width; x++) {
        gridPoints.push(x - width / 2, 0.01, -height / 2, x - width / 2, 0.01, height / 2);
      }
      for (let y = 0; y <= height; y++) {
        gridPoints.push(-width / 2, 0.01, y - height / 2, width / 2, 0.01, y - height / 2);
      }
      const gridGeometry = new THREE.BufferGeometry();
      gridGeometry.setAttribute("position", new THREE.Float32BufferAttribute(gridPoints, 3));
      this.gridMaterial = new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: rig.gridOpacity,
      });
      const grid = new THREE.LineSegments(gridGeometry, this.gridMaterial);
      this.boardGroup.add(grid);
    }

    if (this.cloudOfWar) {
      this.scene.remove(this.cloudOfWar.group);
      this.cloudOfWar.dispose();
    }
    this.cloudOfWar = new CloudOfWarLayer(this.props.combat.map, this.reducedMotion);
    this.scene.add(this.cloudOfWar.group);

    const cellGeometry = new THREE.PlaneGeometry(1, 1);
    const cellMaterial = new THREE.MeshBasicMaterial({ visible: false });
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const cell = new THREE.Mesh(cellGeometry, cellMaterial);
        cell.rotation.x = -Math.PI / 2;
        const pos = this.cellToWorld({ x, y });
        cell.position.set(pos.x, pos.y + 0.006, pos.z);
        cell.userData.cell = { x, y };
        this.cellMeshes.push(cell);
        this.boardGroup.add(cell);
      }
    }

    if (this.props.combat.map.terrainLayout && !customVisual) {
      const terrainGroup = new THREE.Group();
      this.boardGroup.add(terrainGroup);
      const alive = () => !this.disposed && terrainGroup.parent === this.boardGroup;
      const built = buildTerrainGeometry(terrainGroup, this.props.combat.map, alive);
      this.terrainOccluders = built.occluders;
    }

    // Walls remain the sole source of logical obstacles; scenery provides the corresponding visuals.
    const wallSet = new Set(scenery || customVisual ? [] : walls);
    for (const key of wallSet) {
      const [x, y] = key.split(",").map(Number);
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(0.96, 0.7, 0.96),
        new THREE.MeshStandardMaterial({
          color: 0x3a2a1c,
          transparent: true,
          opacity: 0.78,
          roughness: 0.9,
        }),
      );
      wall.position.copy(this.cellToWorld({ x, y })).setY(0.35);
      wall.userData.fogWorldPos = { x: wall.position.x, z: wall.position.z };
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.boardGroup.add(wall);
    }

    if (!customVisual) {
      const rim = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.4, 0.12, height + 0.4),
        new THREE.MeshStandardMaterial({ color: 0x1a120e, roughness: 0.8 }),
      );
      rim.position.y = -0.07;
      rim.receiveShadow = true;
      this.boardGroup.add(rim);
    }
    this.rebuildFogObjectCache();
  }

  private rebuildFogObjectCache(): void {
    const items: THREE.Object3D[] = [];
    this.boardGroup.traverse((obj) => {
      if (obj.userData.fogWorldPos) items.push(obj);
    });
    for (const child of this.zoneGroup.children) {
      if (child.userData.fogWorldPos) items.push(child);
    }
    this.fogObjects = items;
  }

  private syncZones(): void {
    disposeObject(this.zoneGroup);
    this.zoneGroup.clear();
    const { combat } = this.props;
    const activeZones = (combat.zones ?? []).filter((z) => z.expiresRound >= combat.round);
    if (activeZones.length === 0) {
      this.rebuildFogObjectCache();
      return;
    }

    const seen = new Set<string>();
    const webFillGeo = new THREE.PlaneGeometry(0.94, 0.94);
    webFillGeo.rotateX(-Math.PI / 2);
    const webFillMat = new THREE.MeshBasicMaterial({
      color: 0xdbe3d8,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const webStrandMat = new THREE.LineBasicMaterial({
      color: 0xf4f9f1,
      transparent: true,
      opacity: 0.72,
    });
    const roughFillMat = new THREE.MeshBasicMaterial({
      color: 0xd99b42,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const roughLineMat = new THREE.LineBasicMaterial({
      color: 0xf5c869,
      transparent: true,
      opacity: 0.78,
    });
    const fogFillMat = new THREE.MeshBasicMaterial({
      color: 0xcfdbe8,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const fogLineMat = new THREE.LineBasicMaterial({
      color: 0xe6f0fa,
      transparent: true,
      opacity: 0.65,
    });
    const solidFogFillMat = new THREE.MeshBasicMaterial({
      color: 0x8ea9ba,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const sleetFillMat = new THREE.MeshBasicMaterial({
      color: 0xb8e6ff,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const silenceFillMat = new THREE.MeshBasicMaterial({
      color: 0x9b89d9,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const silenceLineMat = new THREE.LineBasicMaterial({
      color: 0xc9b8ff,
      transparent: true,
      opacity: 0.62,
    });

    for (const zone of activeZones) {
      const isWeb = zone.kind === "web";
      const isFog = zone.kind === "obscuring-mist" || zone.kind === "fog-cloud";
      const isSolidFog = zone.kind === "solid-fog";
      const isSleet = zone.kind === "sleet-storm";
      const isSilence = zone.kind === "silence";
      const chosenFillMat = isWeb
        ? webFillMat
        : isSolidFog
          ? solidFogFillMat
          : isSleet
            ? sleetFillMat
            : isFog
              ? fogFillMat
              : isSilence
                ? silenceFillMat
                : roughFillMat;
      const chosenLineMat = isWeb
        ? webStrandMat
        : isSilence
          ? silenceLineMat
          : isFog || isSolidFog || isSleet
            ? fogLineMat
            : roughLineMat;
      for (const cellKey of zone.cells) {
        if (seen.has(cellKey)) continue;
        seen.add(cellKey);
        const [xStr, yStr] = cellKey.split(",");
        const x = Number(xStr);
        const y = Number(yStr);
        if (!Number.isInteger(x) || !Number.isInteger(y)) continue;
        if (x < 0 || y < 0 || x >= combat.map.width || y >= combat.map.height) continue;

        const world = this.cellToWorld({ x, y });
        const holder = new THREE.Group();
        holder.position.set(world.x, world.y + 0.014, world.z);
        holder.userData.fogWorldPos = { x: world.x, z: world.z };

        const fill = new THREE.Mesh(webFillGeo.clone(), chosenFillMat.clone());
        fill.renderOrder = 2;
        fill.raycast = () => {};
        holder.add(fill);

        const pts: number[] = isWeb
          ? [
              // Fios radiais e anel octogonal de teia dentro da casa
              -0.44, 0.003, -0.44, 0.44, 0.003, 0.44,
              -0.44, 0.003, 0.44, 0.44, 0.003, -0.44,
              -0.46, 0.003, 0, 0.46, 0.003, 0,
              0, 0.003, -0.46, 0, 0.003, 0.46,
              -0.28, 0.003, 0, 0, 0.003, -0.28,
              0, 0.003, -0.28, 0.28, 0.003, 0,
              0.28, 0.003, 0, 0, 0.003, 0.28,
              0, 0.003, 0.28, -0.28, 0.003, 0,
            ]
          : [
              // Borda e hachura diagonal nítida para terreno difícil / zonas mágicas
              -0.45, 0.003, -0.45, 0.45, 0.003, -0.45,
              0.45, 0.003, -0.45, 0.45, 0.003, 0.45,
              0.45, 0.003, 0.45, -0.45, 0.003, 0.45,
              -0.45, 0.003, 0.45, -0.45, 0.003, -0.45,
              -0.42, 0.003, -0.42, 0.42, 0.003, 0.42,
              -0.42, 0.003, 0.0, 0.0, 0.003, 0.42,
              0.0, 0.003, -0.42, 0.42, 0.003, 0.0,
            ];
        const lineGeo = new THREE.BufferGeometry();
        lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
        const strands = new THREE.LineSegments(lineGeo, chosenLineMat.clone());
        strands.renderOrder = 3;
        strands.raycast = () => {};
        holder.add(strands);

        this.zoneGroup.add(holder);
      }
    }
    webFillGeo.dispose();
    webFillMat.dispose();
    webStrandMat.dispose();
    roughFillMat.dispose();
    roughLineMat.dispose();
    fogFillMat.dispose();
    fogLineMat.dispose();
    solidFogFillMat.dispose();
    sleetFillMat.dispose();
    silenceFillMat.dispose();
    silenceLineMat.dispose();

    this.rebuildFogObjectCache();
    this.syncSceneryFogVisibility(this.props.vision ?? null);
  }

  private syncHighlights(): void {
    disposeObject(this.highlightGroup);
    this.highlightGroup.clear();
    this.flightCellMeshes = [];
    const colors = {
      move: { fill: 0x4f8a3c, edge: 0x9fd67f },
      step: { fill: 0x267a8a, edge: 0x7de4f0 },
      melee: { fill: 0x8a3030, edge: 0xe07a72 },
      charge: { fill: 0xa8842a, edge: 0xf0d080 },
      ranged: { fill: 0x2a4f86, edge: 0x7eb0e0 },
      climb: { fill: 0xd97706, edge: 0xfde68a },
      fly: { fill: 0x0ea5e9, edge: 0x7dd3fc },
    };
    const skyCellGeo = new THREE.PlaneGeometry(0.96, 0.96);
    const skyCellMat = new THREE.MeshBasicMaterial({ visible: false });
    for (const spot of this.props.highlights) {
      const tone = colors[spot.tone];
      const groundWorld = this.cellToWorld(spot);
      const elevated =
        spot.elevationFeet !== undefined &&
        elevationToWorldY(spot.elevationFeet) > groundWorld.y + 0.04;
      const world = elevated ? this.cellToWorld(spot, spot.elevationFeet) : groundWorld;
      const ramp = elevated ? null : rampSlopeAt(this.props.combat.map, spot);
      const holder = new THREE.Group();
      holder.position.set(world.x, world.y + 0.015, world.z);
      if (ramp) {
        holder.rotation.order = "YXZ";
        holder.rotation.y = Math.atan2(-ramp.dz, ramp.dx);
        holder.rotation.z = ramp.angle;
      }

      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(0.92, 0.92),
        new THREE.MeshBasicMaterial({
          color: tone.fill,
          transparent: true,
          opacity:
            spot.tone === "climb" || spot.tone === "step"
              ? 0.58
              : spot.tone === "fly"
                ? 0.42
                : 0.5,
          side: spot.tone === "fly" ? THREE.DoubleSide : THREE.FrontSide,
          depthWrite: false,
        }),
      );
      plane.rotation.x = -Math.PI / 2;
      holder.add(plane);
      const line = new THREE.LineSegments(
        new THREE.EdgesGeometry(plane.geometry),
        new THREE.LineBasicMaterial({ color: tone.edge }),
      );
      line.rotation.x = -Math.PI / 2;
      line.position.y = 0.002;
      holder.add(line);

      if (elevated) {
        const hitMesh = new THREE.Mesh(skyCellGeo, skyCellMat);
        hitMesh.rotation.x = -Math.PI / 2;
        hitMesh.position.set(world.x, world.y + 0.02, world.z);
        hitMesh.userData.cell = { x: spot.x, y: spot.y };
        this.flightCellMeshes.push(hitMesh);
        this.highlightGroup.add(hitMesh);

        // Haste vertical sutil conectando a camada aérea ao piso para leitura espacial imediata.
        const dropLen = Math.max(0.1, world.y - groundWorld.y);
        const tickGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(world.x, groundWorld.y + 0.02, world.z),
          new THREE.Vector3(world.x, groundWorld.y + 0.02 + dropLen, world.z),
        ]);
        const tickLine = new THREE.Line(
          tickGeo,
          new THREE.LineBasicMaterial({
            color: tone.edge,
            transparent: true,
            opacity: 0.24,
            depthWrite: false,
          }),
        );
        this.highlightGroup.add(tickLine);
      }

      // Marcador geométrico extra em Passo de ajuste (anel interno para não depender apenas de cor).
      if (spot.tone === "step") {
        const ring = new THREE.LineLoop(
          new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(-0.26, 0.006, -0.26),
            new THREE.Vector3(0.26, 0.006, -0.26),
            new THREE.Vector3(0.26, 0.006, 0.26),
            new THREE.Vector3(-0.26, 0.006, 0.26),
          ]),
          new THREE.LineBasicMaterial({ color: 0xd8f8fc }),
        );
        holder.add(ring);
      }

      // Marcador geométrico extra em alvos de escalada (não depender apenas de cor).
      if (spot.tone === "climb") {
        const diamond = new THREE.LineLoop(
          new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(0, 0.006, -0.32),
            new THREE.Vector3(0.32, 0.006, 0),
            new THREE.Vector3(0, 0.006, 0.32),
            new THREE.Vector3(-0.32, 0.006, 0),
          ]),
          new THREE.LineBasicMaterial({ color: 0xfff3c4 }),
        );
        holder.add(diamond);
      }

      this.highlightGroup.add(holder);
    }
  }

  private syncFallImpactPreview(): void {
    disposeObject(this.fallImpactPreviewGroup);
    this.fallImpactPreviewGroup.clear();
    const preview = this.props.fallImpactPreview;
    if (!preview) return;
    // Not an action highlight: the visual has no pick meshes or unit ids.
    for (const cell of preview.cells) {
      const world = this.cellToWorld(cell, preview.ground);
      const holder = new THREE.Group();
      holder.position.set(world.x, world.y + 0.035, world.z);
      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(0.88, 0.88),
        new THREE.MeshBasicMaterial({
          color: 0xf59e0b,
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      plane.rotation.x = -Math.PI / 2;
      holder.add(plane);
      // Cross/outline convey uncertainty and hazard without relying on red/green.
      const points = [
        -0.44, 0.003, -0.44, 0.44, 0.003, -0.44,
        0.44, 0.003, -0.44, 0.44, 0.003, 0.44,
        0.44, 0.003, 0.44, -0.44, 0.003, 0.44,
        -0.44, 0.003, 0.44, -0.44, 0.003, -0.44,
        -0.33, 0.003, -0.33, 0.33, 0.003, 0.33,
        -0.33, 0.003, 0.33, 0.33, 0.003, -0.33,
      ];
      holder.add(new THREE.LineSegments(
        new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(points, 3)),
        new THREE.LineBasicMaterial({ color: 0xffd18a, transparent: true, opacity: 0.9, depthWrite: false }),
      ));
      this.fallImpactPreviewGroup.add(holder);
    }
  }

  private syncPathPreview(): void {
    disposeObject(this.previewGroup);
    this.previewGroup.clear();
    const preview = this.props.pathPreview;
    const rawCount = preview?.flightPath ? preview.flightPath.length : (preview?.path.length ?? 0);
    if (!preview || rawCount < 2) return;

    const palette =
      preview.tone === "fly"
        ? { line: 0x38bdf8, marker: 0xe0f2fe }
        : preview.tone === "step"
          ? { line: 0x7de4f0, marker: 0xd8f8fc }
          : { line: 0xb8f28a, marker: 0xe9ffd2 };

    const points = preview.flightPath
      ? preview.flightPath.map((cell) => {
          const world = this.cellToWorld(cell, cell.elevationFeet);
          world.y += 0.085;
          return world;
        })
      : preview.path.map((cell) => {
          const world = this.cellToWorld(cell);
          world.y += 0.085;
          return world;
        });

    const curvePath = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 1; i < points.length; i++) {
      if (points[i - 1]!.distanceToSquared(points[i]!) > 1e-6) {
        curvePath.add(new THREE.LineCurve3(points[i - 1]!, points[i]!));
      }
    }
    if (curvePath.curves.length > 0) {
      const tubularSegments = Math.max(8, (points.length - 1) * 8);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curvePath, tubularSegments, 0.048, 6, false),
        new THREE.MeshBasicMaterial({
          color: palette.line,
          transparent: true,
          opacity: 0.92,
          depthWrite: false,
        }),
      );
      this.previewGroup.add(tube);
    }

    // Marcadores discretos nos passos intermediários (mostra cada casa percorrida).
    for (let i = 1; i < points.length - 1; i++) {
      const dot = new THREE.Mesh(
        new THREE.CircleGeometry(0.11, 14),
        new THREE.MeshBasicMaterial({
          color: palette.marker,
          transparent: true,
          opacity: 0.9,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      dot.rotation.x = -Math.PI / 2;
      dot.position.copy(points[i]!);
      dot.position.y += 0.005;
      this.previewGroup.add(dot);
    }

    // Anel nítido no destino final.
    const destPoint = points[points.length - 1]!;
    const destRing = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.36, 24),
      new THREE.MeshBasicMaterial({
        color: palette.marker,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    destRing.rotation.x = -Math.PI / 2;
    destRing.position.copy(destPoint);
    destRing.position.y += 0.006;
    this.previewGroup.add(destRing);

    // Quando o destino final está no ar, projeta linha vertical e anel no solo abaixo.
    if (preview.flightPath) {
      const last3d = preview.flightPath[preview.flightPath.length - 1]!;
      const groundWorld = this.cellToWorld(last3d);
      if (destPoint.y > groundWorld.y + 0.16) {
        const dropGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(destPoint.x, groundWorld.y + 0.02, destPoint.z),
          new THREE.Vector3(destPoint.x, destPoint.y, destPoint.z),
        ]);
        const dropLine = new THREE.Line(
          dropGeo,
          new THREE.LineBasicMaterial({
            color: palette.line,
            transparent: true,
            opacity: 0.65,
            depthWrite: false,
          }),
        );
        const floorRing = new THREE.Mesh(
          new THREE.RingGeometry(0.18, 0.28, 20),
          new THREE.MeshBasicMaterial({
            color: palette.line,
            transparent: true,
            opacity: 0.55,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        );
        floorRing.rotation.x = -Math.PI / 2;
        floorRing.position.set(destPoint.x, groundWorld.y + 0.022, destPoint.z);
        this.previewGroup.add(dropLine, floorRing);
      }
    }
  }

  private syncExplorationMarkers(): void {
    disposeObject(this.markerGroup);
    this.markerGroup.clear();
    this.animatedMarkers = [];
    const markers = this.props.explorationMarkers ?? [];
    for (const marker of markers) {
      const world = this.cellToWorld({ x: marker.x, y: marker.y });
      const holder = new THREE.Group();
      holder.position.copy(world);
      holder.userData.markerId = marker.id;

      const isChest = marker.kind === "chest";
      const accent = marker.looted
        ? 0x6b5b4a
        : isChest
          ? 0xf0c36a
          : marker.kind === "secret"
            ? 0x7dd3fc
            : 0xfbbf24;

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.28, 0.4, 24),
        new THREE.MeshBasicMaterial({
          color: accent,
          transparent: true,
          opacity: marker.looted ? 0.25 : 0.78,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.025;
      ring.userData.markerId = marker.id;
      holder.add(ring);

      if (isChest) {
        const wood = new THREE.MeshStandardMaterial({
          color: marker.looted ? 0x3b2d22 : 0x6e411d,
          roughness: 0.7,
        });
        const brass = new THREE.MeshStandardMaterial({
          color: accent,
          emissive: accent,
          emissiveIntensity: marker.looted ? 0 : 0.2,
          roughness: 0.35,
          metalness: 0.65,
        });
        const addChestPart = (
          size: [number, number, number],
          position: [number, number, number],
          material: THREE.Material,
        ) => {
          const part = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
          part.position.set(...position);
          part.userData.markerId = marker.id;
          part.castShadow = true;
          holder.add(part);
        };

        addChestPart([0.54, 0.24, 0.38], [0, 0.14, 0], wood);
        addChestPart([0.58, 0.05, 0.42], [0, 0.275, 0], brass);
        addChestPart([0.52, 0.09, 0.36], [0, 0.335, 0], wood);
        addChestPart([0.38, 0.035, 0.3], [0, 0.39, 0], wood);
        for (const x of [-0.19, 0.19]) {
          addChestPart([0.045, 0.24, 0.4], [x, 0.14, 0], brass);
          addChestPart([0.045, 0.095, 0.37], [x, 0.34, 0], brass);
        }
        addChestPart([0.11, 0.11, 0.035], [0, 0.255, 0.211], brass);
        addChestPart([0.025, 0.04, 0.012], [0, 0.25, 0.232], wood);
      } else {
        const crystal = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.16, 0),
          new THREE.MeshStandardMaterial({
            color: accent,
            emissive: marker.looted ? 0x000000 : accent,
            emissiveIntensity: marker.looted ? 0 : 0.65,
            roughness: 0.25,
            metalness: 0.2,
          }),
        );
        crystal.position.y = 0.38;
        crystal.userData.markerId = marker.id;
        crystal.userData.baseY = 0.38;
        holder.add(crystal);
        if (!marker.looted) this.animatedMarkers.push(crystal);
      }

      this.markerGroup.add(holder);
    }
  }

  private syncMinis(skipId?: string, snapPosture = false): void {
    const { combat, currentId, selectedId } = this.props;
    const visible = combat.combatants;
    const visibleIds = new Set(visible.map((c) => c.id));

    for (const [id, mini] of this.minis) {
      if (!visibleIds.has(id)) {
        this.scene.remove(mini.root);
        disposeObject(mini.root);
        this.minis.delete(id);
      }
    }

    // Agrupa ocupantes por (x, y, elevação) para NÃO deslocar lateralmente combatentes
    // empilhados em camadas verticais distintas (ex.: guerreiro no solo sob dragão a 12 m).
    const cellOccupants = new Map<string, Combatant[]>();
    for (const c of visible) {
      if (isGone(c)) continue;
      const elev = combatantElevationFeet(combat.map, c);
      const key = `${c.position.x},${c.position.y}:${elev}`;
      const list = cellOccupants.get(key) ?? [];
      list.push(c);
      cellOccupants.set(key, list);
    }

    for (const combatant of visible) {
      let mini = this.minis.get(combatant.id);
      if (!mini) {
        mini = this.createMini(combatant);
        this.minis.set(combatant.id, mini);
        this.scene.add(mini.root);
      }
      const busyWith =
        this.moving?.id === combatant.id ||
        this.drag?.id === combatant.id ||
        this.fxRunning ||
        combatant.id === skipId;
      if (!busyWith) {
        const basePos = this.combatantWorldPosition(combatant);
        const elev = combatantElevationFeet(combat.map, combatant);
        const co = cellOccupants.get(`${combatant.position.x},${combatant.position.y}:${elev}`) ?? [];
        if (co.length > 1) {
          const idx = co.findIndex((item) => item.id === combatant.id);
          const angle = (idx / co.length) * Math.PI * 2 + Math.PI / 4;
          const shift = Math.min(0.32, 0.24 + (co.length > 2 ? 0.05 : 0));
          basePos.x += Math.cos(angle) * shift;
          basePos.z += Math.sin(angle) * shift;
        }
        mini.root.position.copy(basePos);
      }
      const loadoutKey = figureLoadoutKey(combatant);
      if (mini.loadoutKey !== loadoutKey) {
        mini.loadoutKey = loadoutKey;
        this.reloadFigure(mini, combatant);
      }
      this.refreshMini(
        mini,
        combatant,
        currentId === combatant.id,
        selectedId === combatant.id,
        snapPosture,
      );
    }
    this.syncHoldLinks();
    this.syncMinisVision();
    this.syncFlightOverlays();
    this.primed = true;
  }

  /**
   * Renderiza sombra projetada no solo + haste vertical translúcida sob cada token suspenso no ar.
   * Limpa automaticamente ao pousar, cair ou ficar oculto sob Névoa de Guerra.
   */
  private syncFlightOverlays(): void {
    disposeObject(this.flightOverlayGroup);
    this.flightOverlayGroup.clear();
    const map = this.props.combat.map;
    const byId = new Map(this.props.combat.combatants.map((c) => [c.id, c]));

    for (const mini of this.minis.values()) {
      if (!mini.root.visible) continue;
      const combatant = byId.get(mini.id);
      if (!combatant || isGone(combatant)) continue;

      const cell = this.worldToCell(mini.root.position);
      const clampedCell = {
        x: Math.max(0, Math.min(map.width - 1, cell.x)),
        y: Math.max(0, Math.min(map.height - 1, cell.y)),
      };
      const groundY = surfaceWorldY(map, clampedCell);
      const altitudeWorld = mini.root.position.y - groundY;
      if (altitudeWorld <= 0.06) continue;

      const shadowScale = Math.max(0.55, Math.min(1.0, 1 - altitudeWorld * 0.035));
      const shadowRadius = Math.max(0.32, mini.radius * 0.96 * shadowScale);

      // Sombra projetada no terreno abaixo do token aéreo
      const shadowDisc = new THREE.Mesh(
        new THREE.CircleGeometry(shadowRadius, 32),
        new THREE.MeshBasicMaterial({
          color: 0x050302,
          transparent: true,
          opacity: 0.48,
          depthWrite: false,
        }),
      );
      shadowDisc.rotation.x = -Math.PI / 2;
      shadowDisc.position.set(mini.root.position.x, groundY + 0.014, mini.root.position.z);
      this.flightOverlayGroup.add(shadowDisc);

      // Contorno sutil na projeção XY para leitura inequívoca da célula abaixo do voador
      const accent = combatant.team === "party" ? 0x38bdf8 : 0xfb923c;
      const shadowRing = new THREE.Mesh(
        new THREE.RingGeometry(shadowRadius * 0.92, shadowRadius * 1.04, 32),
        new THREE.MeshBasicMaterial({
          color: accent,
          transparent: true,
          opacity: 0.52,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      shadowRing.rotation.x = -Math.PI / 2;
      shadowRing.position.set(mini.root.position.x, groundY + 0.017, mini.root.position.z);
      this.flightOverlayGroup.add(shadowRing);

      // Linha vertical translúcida ligando a base suspensa do token à sua sombra no solo
      const tetherGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(mini.root.position.x, groundY + 0.02, mini.root.position.z),
        new THREE.Vector3(mini.root.position.x, mini.root.position.y, mini.root.position.z),
      ]);
      const tether = new THREE.Line(
        tetherGeo,
        new THREE.LineBasicMaterial({
          color: accent,
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
        }),
      );
      this.flightOverlayGroup.add(tether);
    }
  }

  private syncHoldLinks(): void {
    const holds = this.props.combat.holds ?? [];
    const key = holds
      .map((h) => {
        const a = this.minis.get(h.grapplerId)?.root.position;
        const b = this.minis.get(h.targetId)?.root.position;
        return `${h.id}:${h.mode}:${a ? `${a.x.toFixed(2)},${a.z.toFixed(2)}` : ""}:${b ? `${b.x.toFixed(2)},${b.z.toFixed(2)}` : ""}`;
      })
      .join("|");
    if (key === this.holdKey) return;
    this.holdKey = key;
    disposeObject(this.holdGroup);
    this.holdGroup.clear();
    for (const hold of holds) {
      const aMini = this.minis.get(hold.grapplerId);
      const bMini = this.minis.get(hold.targetId);
      if (!aMini || !bMini) continue;
      const start = aMini.root.position.clone().setY(aMini.root.position.y + 0.35);
      const end = bMini.root.position.clone().setY(bMini.root.position.y + 0.35);
      const dir = end.clone().sub(start);
      const length = dir.length();
      const color = hold.mode === "adhesive" ? 0xf59e0b : hold.mode === "member" ? 0xf97316 : 0xe05a47;
      if (length > 0.04) {
        const cord = new THREE.Mesh(
          new THREE.CylinderGeometry(0.025, 0.025, length, 8),
          new THREE.MeshStandardMaterial({
            color,
            emissive: color,
            emissiveIntensity: 0.45,
            roughness: 0.5,
          }),
        );
        cord.position.copy(start).add(end).multiplyScalar(0.5);
        cord.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
        this.holdGroup.add(cord);
      }
      const victimRing = new THREE.Mesh(
        new THREE.TorusGeometry(bMini.radius * 1.18, 0.03, 8, 32),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.55,
          roughness: 0.4,
        }),
      );
      victimRing.rotation.x = Math.PI / 2;
      victimRing.position.set(
        bMini.root.position.x,
        bMini.root.position.y + BASE_HEIGHT + 0.05,
        bMini.root.position.z,
      );
      this.holdGroup.add(victimRing);
    }
  }

  private createMini(combatant: Combatant): Mini {
    const radius = baseRadius(combatant.size);
    const height = sizeScale(combatant.size);
    const spec = miniSpec(combatantVisualMiniId(combatant));
    const visualHeight = height * (spec?.scale ?? 1);
    const elevation = spec?.elevation ?? 0;
    const root = new THREE.Group();
    root.userData.combatantId = combatant.id;
    const colors = TEAM_COLORS[combatant.team];

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius * 1.04, BASE_HEIGHT, 40),
      new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.35, metalness: 0.1 }),
    );
    base.position.y = BASE_HEIGHT / 2;
    softenBase(base, colors.trim, 0);
    base.receiveShadow = true;

    const ring = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 1.045, radius * 1.045, BASE_HEIGHT * 0.7, 40, 1, true),
      new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide }),
    );
    ring.position.y = BASE_HEIGHT / 2;

    const turnRing = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 1.15, 0.035, 10, 48),
      new THREE.MeshStandardMaterial({
        color: 0xf0c36a,
        emissive: 0xf0c36a,
        emissiveIntensity: 0.9,
        roughness: 0.4,
      }),
    );
    turnRing.rotation.x = Math.PI / 2;
    turnRing.position.y = 0.02;
    turnRing.visible = false;

    // Independent, higher-radius orange halo: no replacement of team base,
    // selected/turn/AoO ring or changes to hit testing.
    const flankRing = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 1.38, 0.052, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0xff851b }),
    );
    flankRing.rotation.x = Math.PI / 2;
    flankRing.position.y = 0.045;
    flankRing.visible = false;
    flankRing.raycast = () => {};

    const facingMark = new THREE.Mesh(
      new THREE.ConeGeometry(radius * 0.2, radius * 0.38, 3),
      new THREE.MeshStandardMaterial({
        color: colors.trim,
        emissive: colors.trim,
        emissiveIntensity: 0.4,
        roughness: 0.45,
      }),
    );
    facingMark.rotation.x = Math.PI / 2;
    facingMark.position.set(0, BASE_HEIGHT + 0.03, radius * 0.78);

    const figure = new THREE.Group();
    figure.rotation.order = "YXZ";
    figure.position.y = BASE_HEIGHT + elevation;

    const status = new THREE.Sprite(
      new THREE.SpriteMaterial({ transparent: true, depthTest: false }),
    );
    const viewerTeam = this.props.viewerTeam ?? "party";
    status.scale.set(
      1.3,
      showsHpNumbers(combatant.team, {
        showEnemyHpNumbers: this.props.showEnemyHpNumbers,
        viewerTeam,
      })
        ? 0.57
        : 0.28,
      1,
    );
    status.position.y = BASE_HEIGHT + elevation + visualHeight + 0.3;
    status.renderOrder = 5;
    // Floating name/PV is decorative, never an occluding hit target.
    status.raycast = () => {};

    root.add(base, ring, turnRing, flankRing, facingMark, figure, status);
    root.traverse((child) => {
      child.userData.combatantId = combatant.id;
    });

    const mini: Mini = {
      id: combatant.id,
      miniId: combatantVisualMiniId(combatant),
      size: combatant.size,
      root,
      figure,
      base,
      ring,
      turnRing,
      flankRing,
      facingMark,
      status,
      radius,
      height,
      visualHeight,
      elevation,
      airborne: isCombatantAirborne(this.props.combat.map, combatant),
      elevationFeet: combatantElevationFeet(this.props.combat.map, combatant),
      ringKey: "",
      statusKey: "",
      fallen: false,
      prone: false,
      voluntaryPosture: "standing",
      legacyRigidLie: false,
      postureToken: 0,
      figureLoadToken: 0,
      flash: 0,
      flashMaterials: [],
      posedDeath: false,
      loadoutKey: figureLoadoutKey(combatant),
      raging: false,
      darkvisionTinted: false,
      rageBaseColors: [],
    };

    this.reloadFigure(mini, combatant);
    return mini;
  }

  private resizeMiniFootprint(mini: Mini, combatant: Combatant): void {
    const radius = baseRadius(combatant.size);
    const height = sizeScale(combatant.size);
    const spec = miniSpec(combatantVisualMiniId(combatant));
    const visualHeight = height * (spec?.scale ?? 1);
    const elevation = spec?.elevation ?? 0;

    mini.size = combatant.size;
    mini.radius = radius;
    mini.height = height;
    mini.visualHeight = visualHeight;
    mini.elevation = elevation;
    mini.ringKey = "";

    const oldBaseGeo = mini.base.geometry;
    mini.base.geometry = new THREE.CylinderGeometry(radius, radius * 1.04, BASE_HEIGHT, 40);
    oldBaseGeo.dispose();

    const oldRingGeo = mini.ring.geometry;
    mini.ring.geometry = new THREE.CylinderGeometry(
      radius * 1.045,
      radius * 1.045,
      BASE_HEIGHT * 0.7,
      40,
      1,
      true,
    );
    oldRingGeo.dispose();

    const oldTurnGeo = mini.turnRing.geometry;
    mini.turnRing.geometry = new THREE.TorusGeometry(radius * 1.15, 0.035, 10, 48);
    oldTurnGeo.dispose();

    const oldFlankGeo = mini.flankRing.geometry;
    mini.flankRing.geometry = new THREE.TorusGeometry(radius * 1.38, 0.052, 8, 48);
    oldFlankGeo.dispose();

    const oldFacingGeo = mini.facingMark.geometry;
    mini.facingMark.geometry = new THREE.ConeGeometry(radius * 0.2, radius * 0.38, 3);
    oldFacingGeo.dispose();
    mini.facingMark.position.set(0, BASE_HEIGHT + 0.03, radius * 0.78);

    mini.figure.position.y = BASE_HEIGHT + elevation;
    mini.status.position.y = BASE_HEIGHT + elevation + visualHeight + 0.3;
  }

  private syncTransformationTransitionFx(combat: CombatState, seedOnly: boolean): void {
    if (seedOnly) {
      this.seenTransformEvents.clear();
    }
    (combat.log ?? []).forEach((event, index) => {
      if (event.type !== "transform" && event.type !== "revert-form") return;
      const key = `${event.seq ?? index}:${event.transformationActivationId ?? ""}:${event.transformationRevision ?? 0}:${event.type}`;
      if (this.seenTransformEvents.has(key)) return;
      this.seenTransformEvents.add(key);
      if (seedOnly) return;
      const targetId = event.targetId ?? event.actorId;
      if (!targetId) return;
      const mini = this.minis.get(targetId);
      if (!mini) return;
      this.playTransformTransitionFx(mini, event.type === "revert-form");
    });
  }

  private playTransformTransitionFx(mini: Mini, reverting: boolean): void {
    if (this.reducedMotion || this.disposed) return;
    const color = reverting ? 0x93c5fd : 0x34d399;
    const ringGeo = new THREE.TorusGeometry(Math.max(0.45, mini.radius * 1.05), 0.055, 10, 36);
    const ringMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 1.2,
      transparent: true,
      opacity: 0.9,
      roughness: 0.3,
    });
    const pulseRing = new THREE.Mesh(ringGeo, ringMat);
    pulseRing.rotation.x = Math.PI / 2;
    pulseRing.position.copy(mini.root.position);
    pulseRing.position.y += BASE_HEIGHT + 0.12;
    this.fxGroup.add(pulseRing);

    const haloGeo = new THREE.CylinderGeometry(
      mini.radius * 0.9,
      mini.radius * 1.15,
      Math.max(1.1, mini.visualHeight * 1.15),
      24,
      1,
      true,
    );
    const haloMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.copy(mini.root.position);
    halo.position.y += BASE_HEIGHT + Math.max(0.55, mini.visualHeight * 0.55);
    this.fxGroup.add(halo);

    void this.tween(480, (t) => {
      const eased = easeOut(t);
      const scale = 0.75 + eased * 0.95;
      pulseRing.scale.set(scale, scale, 1);
      pulseRing.position.y = mini.root.position.y + BASE_HEIGHT + 0.12 + eased * mini.visualHeight * 0.8;
      ringMat.opacity = 0.9 * (1 - t);
      halo.scale.set(1 + eased * 0.25, 1, 1 + eased * 0.25);
      haloMat.opacity = 0.35 * (1 - t);
    }).then(() => {
      this.fxGroup.remove(pulseRing, halo);
      ringGeo.dispose();
      ringMat.dispose();
      haloGeo.dispose();
      haloMat.dispose();
    });
  }

  private reloadFigure(mini: Mini, combatant: Combatant): void {
    const colors = TEAM_COLORS[combatant.team];
    const token = ++mini.figureLoadToken;
    mini.miniId = combatantVisualMiniId(combatant);
    if (mini.size !== combatant.size) {
      this.resizeMiniFootprint(mini, combatant);
    }
    const spec = miniSpec(mini.miniId);
    mini.visualHeight = mini.height * (spec?.scale ?? 1);
    mini.status.position.y = BASE_HEIGHT + mini.elevation + mini.visualHeight + 0.3;

    void loadFigure(
      mini.miniId,
      combatant.team,
      combatant.name.slice(0, 2).toUpperCase(),
      mini.height,
      {
        weaponId: figureWeaponId(combatant),
        shield: combatant.shieldBonus > 0,
      },
    ).then((loaded) => {
      if (
        this.disposed ||
        this.minis.get(combatant.id) !== mini ||
        mini.figureLoadToken !== token
      ) {
        disposeObject(loaded);
        return;
      }
      while (mini.figure.children.length > 0) {
        const child = mini.figure.children[0]!;
        mini.figure.remove(child);
        disposeObject(child);
      }
      mini.motion = loaded.userData.motion as FigureMotion | undefined;
      mini.elevation = loaded.userData.placeholder ? 0 : ((loaded.userData.elevation as number) ?? 0);
      mini.status.position.y = BASE_HEIGHT + mini.elevation + mini.visualHeight + 0.3;
      if (!mini.fallen) {
        this.syncVoluntaryPosture(mini, mini.voluntaryPosture, true);
        this.applyRestingPose(mini);
      } else if (mini.motion) {
        const deathClip = this.snapDeath(mini);
        if (deathClip) {
          mini.posedDeath = true;
          mini.figure.rotation.x = 0;
          // O próprio clipe Death de criaturas voadoras já desce o root até a base no chão.
          mini.figure.position.y = BASE_HEIGHT + mini.elevation;
          mini.figure.position.z = 0;
        } else {
          mini.posedDeath = false;
          mini.figure.rotation.x = -Math.PI / 2;
          mini.figure.position.y = BASE_HEIGHT + mini.radius * 0.6;
          mini.figure.position.z = mini.radius * 0.3;
        }
      }
      mini.figure.add(loaded);
      loaded.traverse((child) => {
        child.userData.combatantId = combatant.id;
      });
      mini.flashMaterials = [];
      loaded.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const cloned = materials.map((m) => {
          const std =
            (m as THREE.MeshStandardMaterial).isMeshStandardMaterial
              ? (m as THREE.MeshStandardMaterial).clone()
              : new THREE.MeshStandardMaterial({
                  color: (m as THREE.MeshPhongMaterial).color ?? new THREE.Color(colors.body),
                  map: (m as THREE.MeshPhongMaterial).map ?? null,
                });
          mini.flashMaterials.push(std);
          return std;
        });
        mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
      });
      mini.rageBaseColors = captureRageBaseColors(mini.flashMaterials);
      this.syncMinisVision();
      // GLB/fallback may arrive after the death or revival snapshot. Never restore
      // the caption of a defeated foe (including the initials on a fallback pawn).
      const latest = this.props.combat.combatants.find((unit) => unit.id === mini.id);
      if (latest) this.syncCorpseChrome(mini, latest);
      if (mini.darkvisionTinted && !mini.raging) {
        applyDarkvisionTint(mini.flashMaterials, mini.rageBaseColors, mini.flash);
      }
    });
  }

  private isVisualDefeated(combatant: Combatant): boolean {
    return this.props.defeatedVisualIds
      ? this.props.defeatedVisualIds.includes(combatant.id)
      : isPermanentlyDead(combatant);
  }

  /** Presentation only. A corpse stays in the scene; its chrome is not tied
   * to an animation promise or holdFalls, and our own fallen units keep PV/name. */
  private syncCorpseChrome(mini: Mini, combatant: Combatant): boolean {
    const hide = combatant.team !== (this.props.viewerTeam ?? "party") && this.isVisualDefeated(combatant);
    mini.base.visible = !hide;
    mini.ring.visible = !hide;
    mini.facingMark.visible = !hide;
    mini.status.visible = !hide;
    for (const figure of mini.figure.children) {
      if (!figure.userData.placeholder) continue;
      figure.traverse((child) => {
        if (child.userData.fallbackTokenCaption) child.visible = !hide;
      });
    }
    if (hide) { mini.turnRing.visible = false; mini.flankRing.visible = false; }
    return hide;
  }

  private refreshMini(
    mini: Mini,
    combatant: Combatant,
    isCurrent: boolean,
    isSelected: boolean,
    snapPosture = false,
  ): void {
    const pending = this.props.combat.pendingAoo;
    const aoo = pending?.moverId === combatant.id || pending?.reactorId === combatant.id;
    const hovered = this.props.hoverId === combatant.id;
    mini.turnRing.visible = isCurrent || isSelected || aoo || hovered;
    const ringMaterial = mini.turnRing.material as THREE.MeshStandardMaterial;
    const ringColor = aoo ? 0xf97316 : isCurrent ? 0xf0c36a : hovered ? 0xf3e6d0 : 0xf3e6d0;
    ringMaterial.color.set(ringColor);
    ringMaterial.emissive.set(ringColor);

    const stance = this.props.heroStances?.[combatant.id];
    const stanceLabel =
      this.props.sceneMode === "exploration"
        ? stance === "watch"
          ? "VIGIA"
          : stance === "seated"
            ? "SENTADO"
            : stance === "sleeping"
              ? "DORMINDO"
              : ""
        : "";
    const companionLabel = combatant.companionMeta ? "COMPANHEIRO" : "";
    const label = conditionLabel(combatant) || stanceLabel || companionLabel;
    const raging = isRaging(combatant.conditions);
    const ringKey = `${combatant.team}|${label}|${raging ? 1 : 0}`;
    if (ringKey !== mini.ringKey) {
      mini.ringKey = ringKey;
      const material = mini.ring.material as THREE.MeshStandardMaterial;
      material.map?.dispose();
      material.map = ringTexture(label, combatant.team, raging);
      material.needsUpdate = true;
    }
    this.syncRageLook(mini, raging);

    const elevFeet = combatantElevationFeet(this.props.combat.map, combatant);
    const surfFeet = elevationAt(this.props.combat.map, combatant.position);
    const relAltFeet = Math.max(0, elevFeet - surfFeet);
    const isAirborne = !isGone(combatant) && relAltFeet > 0;
    const airborneChanged = mini.airborne !== isAirborne;
    mini.airborne = isAirborne;
    mini.elevationFeet = elevFeet;
    const altitudeLabel = isAirborne ? `+${formatMeters(relAltFeet)}` : undefined;

    const pendingAttack = attackFxPending([...this.fxQueue, ...this.props.fx], combatant.id);
    const showAc = isCurrent || isSelected;
    const showEnemyHp = Boolean(this.props.showEnemyHpNumbers);
    const viewerTeam = this.props.viewerTeam ?? "party";
    const statusKey = `${combatant.name}|${combatant.hp}|${combatant.maxHp}|${showEnemyHp ? 1 : 0}|${viewerTeam}|${showAc ? publicAc(combatant) : ""}|${altitudeLabel ?? ""}`;
    if (statusKey !== mini.statusKey) {
      mini.statusKey = statusKey;
      const material = mini.status.material as THREE.SpriteMaterial;
      material.map?.dispose();
      material.map = statusTexture(combatant, {
        showEnemyHpNumbers: showEnemyHp,
        viewerTeam,
        altitudeLabel,
      });
      material.needsUpdate = true;
      const canvas = material.map.image as HTMLCanvasElement;
      mini.status.scale.set(
        statusSpriteWidth(canvas.width),
        statusSpriteHeight(canvas.height),
        1,
      );
    }
    if (airborneChanged && !mini.fallen && !this.fxRunning && !this.moving) {
      this.playIdle(mini);
    }

    const holdFalls = Boolean(this.props.holdFalls) || pendingAttack;
    const dead = this.isVisualDefeated(combatant);
    const gone = isGone(combatant) || dead;
    if (gone && !holdFalls && !mini.fallen) {
      if (!this.primed) {
        mini.fallen = true;
        mini.posedDeath = true;
        mini.figure.rotation.x = -Math.PI / 2;
        mini.figure.position.y = (dead ? 0 : BASE_HEIGHT) + mini.radius * 0.45;
        mini.figure.position.z = mini.radius * 0.3;
      } else if (!this.fxRunning) {
        void this.fall(mini, dead);
      }
    } else if (!gone && mini.fallen && !holdFalls) {
      this.standUp(mini);
    }
    const hideCorpseChrome = this.syncCorpseChrome(mini, combatant);
    const wantsProne = combatant.conditions.includes("prone");
    const wasProne = mini.prone;
    if (!this.primed) {
      mini.prone = wantsProne && !mini.fallen;
    } else {
      mini.prone = nextProneVisual(mini.prone, wantsProne, mini.fallen, holdFalls);
    }
    const targetPosture: VoluntaryPosture =
      !mini.fallen && !mini.prone && this.props.sceneMode === "exploration"
        ? stance === "seated"
          ? "seated"
          : stance === "sleeping"
            ? "sleeping"
            : "standing"
        : "standing";
    const stoodUpFromCombatProne =
      wasProne && !mini.prone && !mini.fallen && !snapPosture && this.primed && !this.fxRunning;
    if (stoodUpFromCombatProne && !this.reducedMotion && mini.motion?.clips.includes("Lie_StandUp")) {
      mini.voluntaryPosture = "standing";
      mini.legacyRigidLie = false;
      this.playOneShotPosture(mini, "Lie_StandUp", "Idle_A", 1.5);
    } else if (
      targetPosture !== mini.voluntaryPosture ||
      (snapPosture && targetPosture !== "standing")
    ) {
      this.syncVoluntaryPosture(mini, targetPosture, snapPosture || !this.primed);
    }
    if (!this.fxRunning) {
      if (mini.fallen && !mini.posedDeath) {
        mini.figure.rotation.x = -Math.PI / 2;
        mini.figure.position.y = (hideCorpseChrome ? 0 : BASE_HEIGHT) + mini.radius * 0.45;
        mini.figure.position.z = mini.radius * 0.3;
      } else if (!mini.fallen) {
        this.applyRestingPose(mini);
      }
      this.applyFacing(mini, combatant.facing ?? 0);
    }
  }

  private playOneShotPosture(
    mini: Mini,
    clipName: string,
    thenClip: string | undefined,
    timeScale = 1.25,
  ): void {
    const token = ++mini.postureToken;
    const played = mini.motion?.play(clipName, { restart: true, timeScale });
    if (!played) {
      if (thenClip === "Idle_A") this.playIdle(mini);
      else if (thenClip) mini.motion?.play(thenClip);
      return;
    }
    if (!thenClip) return;
    const durationMs = Math.max(120, ((mini.motion?.duration(clipName) ?? 0.8) * 1000) / timeScale);
    void this.wait(durationMs).then(() => {
      if (this.disposed || mini.postureToken !== token || mini.fallen) return;
      if (thenClip === "Idle_A") this.playIdle(mini);
      else mini.motion?.play(thenClip);
    });
  }

  private syncVoluntaryPosture(mini: Mini, next: VoluntaryPosture, snap: boolean): void {
    const previous = mini.voluntaryPosture;
    mini.voluntaryPosture = next;
    mini.postureToken += 1;
    if (mini.fallen || mini.prone) {
      mini.legacyRigidLie = false;
      return;
    }
    const plan = resolveVoluntaryPosturePlan({
      previous,
      next,
      availableClips: mini.motion?.clips ?? [],
      snap,
      reducedMotion: this.reducedMotion,
    });
    mini.legacyRigidLie = plan.legacyRigidLie;
    if (!mini.motion) return;
    if (!plan.clip) {
      if (next === "standing" || plan.legacyRigidLie || next === "seated") {
        this.playIdle(mini);
      }
      return;
    }
    if (plan.thenClip && !plan.immediate) {
      const speed = plan.clip.startsWith("Lie_") ? 1.45 : 1.15;
      this.playOneShotPosture(mini, plan.clip, plan.thenClip, speed);
      return;
    }
    if (plan.clip === "Idle_A") {
      const clips = monsterMotionClips(mini.miniId);
      mini.motion.playFirst(clips.idle, { immediate: plan.immediate });
    } else {
      mini.motion.play(plan.clip, { immediate: plan.immediate });
    }
  }

  private applyRestingPose(mini: Mini): void {
    const rigidTilted = mini.prone || mini.legacyRigidLie;
    mini.figure.rotation.x = rigidTilted ? -Math.PI / 2.4 : 0;
    mini.figure.position.y = BASE_HEIGHT + (rigidTilted ? 0 : mini.elevation);
    mini.figure.position.z = rigidTilted ? mini.radius * 0.4 : 0;
  }

  private syncRageLook(mini: Mini, raging: boolean): void {
    if (raging && !mini.rageAura) {
      mini.rageAura = createRageAura(mini.radius, mini.height);
      mini.root.add(mini.rageAura);
    } else if (!raging && mini.rageAura) {
      mini.root.remove(mini.rageAura);
      disposeObject(mini.rageAura);
      mini.rageAura = undefined;
    }
    if (mini.raging && !raging) {
      clearRageTint(mini.flashMaterials, mini.rageBaseColors);
      const ringMaterial = mini.ring.material as THREE.MeshStandardMaterial;
      ringMaterial.emissive.setRGB(0, 0, 0);
      ringMaterial.emissiveIntensity = 1;
      if (mini.darkvisionTinted && mini.flashMaterials.length > 0) {
        applyDarkvisionTint(mini.flashMaterials, mini.rageBaseColors, mini.flash);
      }
    }
    mini.raging = raging;
    if (raging && mini.flashMaterials.length > 0 && mini.rageBaseColors.length !== mini.flashMaterials.length) {
      mini.rageBaseColors = captureRageBaseColors(mini.flashMaterials);
    }
  }

  private syncVisionState(snap: boolean): void {
    const vision = this.props.vision ?? null;
    const map = this.props.combat.map;
    const visionValid = visionMatchesMap(vision, map);
    const isCampNight = this.sceneryPreset() === "camp-night";
    const fogActive = Boolean(vision?.enabled && visionValid);
    if (fogActive !== this.fogPixelRatioActive && typeof window !== "undefined") {
      this.fogPixelRatioActive = fogActive;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, fogActive ? 1.5 : 2));
    }

    if (this.cloudOfWar) {
      if (!this.cloudOfWar.matchesDimensions(map.width, map.height)) {
        this.scene.remove(this.cloudOfWar.group);
        this.cloudOfWar.dispose();
        this.cloudOfWar = new CloudOfWarLayer(map, this.reducedMotion);
        this.scene.add(this.cloudOfWar.group);
      }
      this.cloudOfWar.sync(visionValid ? vision : null, snap);
    }

    // Iluminação global modulada pelo ambiente de visão (bright | dim | darkness)
    const effectiveAmbient =
      (visionValid ? vision?.ambientLight : undefined) ?? this.props.customVisual?.ambientLight;
    const hasDarkvisionCells = Boolean(
      vision &&
        visionValid &&
        vision.enabled &&
        !vision.gmTranslucentOverlay &&
        vision.cells.some((c) => c === CELL_VISION_CODE["visible-darkvision"]),
    );
    const liftDarkness =
      hasDarkvisionCells ||
      !fogActive ||
      Boolean(vision?.gmTranslucentOverlay);
    const rig = lightRigForAmbient(effectiveAmbient, isCampNight, liftDarkness);
    this.ambientLight.color.setHex(rig.ambientColor);
    this.ambientLight.intensity = rig.ambientIntensity;
    this.hemiLight.color.setHex(rig.hemiSkyColor);
    this.hemiLight.groundColor.setHex(rig.hemiGroundColor);
    this.hemiLight.intensity = rig.hemiIntensity;
    this.keyLight.color.setHex(rig.keyColor);
    this.keyLight.intensity = rig.keyIntensity;
    this.boardDice.setSceneKeyIntensity(rig.keyIntensity);
    if (this.gridMaterial) {
      this.gridMaterial.opacity = rig.gridOpacity;
    }

    // Fogueira 3D do acampamento acompanha o estado da fonte "campfire"/"bonfire"
    if (vision && visionValid) {
      this.campfireLit = vision.visibleLightSources.some(
        (s) => s.kind === "campfire" || s.kind === "bonfire",
      );
    } else {
      this.campfireLit = true;
    }

    // Pool fixo de até 4 PointLights dinâmicas (tochas, lanternas, braseiros, magia Luz)
    const MAX_DYNAMIC_LIGHTS = 4;
    const extraSources = (visionValid ? (vision?.visibleLightSources ?? []) : [])
      .filter((s) => s.polarity !== "darkness" && !(isCampNight && (s.kind === "campfire" || s.kind === "bonfire")))
      .slice(0, MAX_DYNAMIC_LIGHTS);

    while (this.dynamicPointLights.length < extraSources.length) {
      const pt = new THREE.PointLight(0xffa04a, 0, 8, 1.5);
      pt.castShadow = false;
      this.dynamicLightsGroup.add(pt);
      this.dynamicPointLights.push(pt);
    }
    for (let i = 0; i < this.dynamicPointLights.length; i += 1) {
      const light = this.dynamicPointLights[i]!;
      const src = extraSources[i];
      if (!src) {
        light.intensity = 0;
        light.visible = false;
        light.userData.anchorActorId = null;
        light.userData.baseWorldPos = null;
        continue;
      }
      const world = this.cellToWorld(src.position);
      light.visible = true;
      light.color.setHex(src.colorHex ?? 0xff9d47);
      light.position.set(world.x, world.y + 1.15, world.z);
      light.userData.anchorActorId = src.anchorActorId ?? null;
      light.userData.baseWorldPos = { x: world.x, y: world.y + 1.15, z: world.z };
      light.distance = Math.max(4, (src.dimFeet / 5) * 1.45);
      light.intensity = Math.min(11, 5.5 + (src.brightFeet / 5) * 0.9);
    }

    this.syncMovingDynamicLights();
    this.syncMinisVision();
    // Oculta obstáculos 3D e árvores fora da área explorada/visível (evita copas furando as nuvens)
    this.syncSceneryFogVisibility(visionValid ? vision : null);
  }

  private syncMovingDynamicLights(): void {
    const moving = this.moving;
    const movingMini = moving ? this.minis.get(moving.id) : undefined;
    for (const light of this.dynamicPointLights) {
      if (!light.visible) continue;
      const anchorActorId = light.userData.anchorActorId as string | null | undefined;
      if (moving && movingMini && anchorActorId && anchorActorId === moving.id) {
        light.position.set(
          movingMini.root.position.x,
          movingMini.root.position.y + 1.15,
          movingMini.root.position.z,
        );
        continue;
      }
      const basePos = light.userData.baseWorldPos as
        | { x: number; y: number; z: number }
        | null
        | undefined;
      if (basePos) {
        light.position.set(basePos.x, basePos.y, basePos.z);
      }
    }
  }

  private syncMinisVision(): void {
    const vision = this.props.vision ?? null;
    const viewerTeam = this.props.viewerTeam ?? "party";
    const map = this.props.combat.map;
    const moving = this.moving;
    for (const combatant of this.props.combat.combatants) {
      const mini = this.minis.get(combatant.id);
      if (!mini) continue;
      const overridePos =
        moving && moving.id === combatant.id
          ? this.worldToCell(mini.root.position)
          : undefined;
      const display = resolveTokenVisionDisplay(
        combatant,
        vision,
        map,
        viewerTeam,
        overridePos,
      );
      mini.root.visible = display.visible;
      this.syncCorpseChrome(mini, combatant);

      if (display.darkvisionTinted !== mini.darkvisionTinted) {
        mini.darkvisionTinted = display.darkvisionTinted;
        if (
          mini.flashMaterials.length > 0 &&
          mini.rageBaseColors.length !== mini.flashMaterials.length
        ) {
          mini.rageBaseColors = captureRageBaseColors(mini.flashMaterials);
        }
        if (!mini.raging) {
          if (display.darkvisionTinted) {
            applyDarkvisionTint(mini.flashMaterials, mini.rageBaseColors, mini.flash);
          } else {
            clearDarkvisionTint(mini.flashMaterials, mini.rageBaseColors);
          }
        }
      }
    }
    const flankedIds = this.props.sceneMode === "exploration"
      ? new Set<string>()
      : resolveBoardFlankedIds({
          combat: this.props.combat, vision, viewerTeam,
          gm: this.props.flankingGmView,
          defeatedIds: this.props.defeatedVisualIds,
          movingId: moving?.id,
          renderedVisibleIds: new Set([...this.minis.values()].filter(mini => mini.root.visible).map(mini => mini.id)),
        });
    for (const mini of this.minis.values()) {
      mini.flankRing.visible = flankedIds.has(mini.id) && mini.root.visible && !mini.fallen;
    }
    this.syncFlightOverlays();
  }

  private reportMoveStep(step: { actorId: string; position: Position } | null): void {
    const nextKey = step ? `${step.actorId}:${step.position.x},${step.position.y}` : null;
    if (nextKey === this.lastMoveStepKey) return;
    this.lastMoveStepKey = nextKey;
    this.props.onMoveStep?.(step);
  }

  private syncSceneryFogVisibility(vision: ViewerVisionProjection | null): void {
    const enforceHide = Boolean(
      vision &&
        vision.enabled &&
        !vision.gmTranslucentOverlay &&
        visionMatchesMap(vision, this.props.combat.map),
    );
    const width = vision?.width ?? this.props.combat.map.width;
    const height = vision?.height ?? this.props.combat.map.height;

    for (const obj of this.fogObjects) {
      const pos = obj.userData.fogWorldPos as { x: number; z: number } | undefined;
      if (!pos) continue;
      if (!enforceHide || !vision) {
        obj.visible = true;
        continue;
      }
      const rawX = Math.floor(pos.x + width / 2);
      const rawY = Math.floor(pos.z + height / 2);
      const inside = rawX >= 0 && rawX < width && rawY >= 0 && rawY < height;
      if (inside) {
        const code = vision.cells[rawY * width + rawX] ?? 0;
        obj.visible = code >= CELL_VISION_CODE.explored;
        continue;
      }
      const bx = Math.max(0, Math.min(width - 1, rawX));
      const by = Math.max(0, Math.min(height - 1, rawY));
      const edgeCode = vision.cells[by * width + bx] ?? 0;
      if (edgeCode < CELL_VISION_CODE.explored) {
        obj.visible = false;
        continue;
      }
      if (
        edgeCode === CELL_VISION_CODE["visible-bright"] ||
        edgeCode === CELL_VISION_CODE["visible-darkvision"]
      ) {
        obj.visible = true;
        continue;
      }
      const alongX = rawY < 0 || rawY >= height;
      const prevCode = alongX
        ? vision.cells[by * width + Math.max(0, bx - 1)] ?? 0
        : vision.cells[Math.max(0, by - 1) * width + bx] ?? 0;
      const nextCode = alongX
        ? vision.cells[by * width + Math.min(width - 1, bx + 1)] ?? 0
        : vision.cells[Math.min(height - 1, by + 1) * width + bx] ?? 0;
      obj.visible = prevCode >= CELL_VISION_CODE.explored && nextCode >= CELL_VISION_CODE.explored;
    }
  }

  private applyFacing(mini: Mini, facing: number): void {
    const yaw = (facing * Math.PI) / 180;
    mini.figure.rotation.y = yaw;
    mini.facingMark.rotation.x = Math.PI / 2;
    mini.facingMark.rotation.y = yaw;
    mini.facingMark.position.set(
      Math.sin(yaw) * mini.radius * 0.78,
      BASE_HEIGHT + 0.03,
      Math.cos(yaw) * mini.radius * 0.78,
    );
  }

  private resize(): void {
    const { width, height } = this.props.combat.map;
    const w = Math.max(this.mount.clientWidth, 320);
    const fallback = Math.round(Math.min(Math.max((w * height) / width + 8, 360), 760));
    const h = Math.max(this.mount.clientHeight || fallback, 200);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (!this.viewTouched) {
      this.view = defaultViewFor({ width: w, height: h }, { width, height });
      if (this.props.inspectionView) this.view = { yaw: 0, pitch: Math.PI / 6, zoom: 0.72 };
      if (this.sceneryPreset()) this.view = { ...this.view, yaw: this.view.yaw + Math.PI / 7, pitch: Math.PI * .325 };
    }
    this.applyView();
  }

  resetCamera(): void {
    this.viewTouched = false;
    this.pan.set(0, 0, 0);
    this.resize();
  }

  private applyView(): void {
    const { width, height } = this.props.combat.map;
    this.playCameraTarget.set(0, 0, 0);
    const distance = this.cachedFitDistance(width, height) * this.view.zoom;
    this.playCameraTarget.copy(this.pan);
    this.playCameraBase.copy(this.playCameraTarget).addScaledVector(cameraDir(this.view), distance);
    if (this.cameraFocus === "play") {
      this.cameraTarget.copy(this.playCameraTarget);
      this.cameraBase.copy(this.playCameraBase);
      this.camera.position.copy(this.cameraBase);
      this.camera.lookAt(this.cameraTarget);
    }
  }

  private cachedFitDistance(width: number, height: number): number {
    const viewW = this.renderer.domElement.clientWidth;
    const viewH = this.renderer.domElement.clientHeight;
    const cache = this.fitCache;
    if (
      cache &&
      cache.yaw === this.view.yaw &&
      cache.pitch === this.view.pitch &&
      cache.mapW === width &&
      cache.mapH === height &&
      cache.viewW === viewW &&
      cache.viewH === viewH
    ) {
      return cache.distance;
    }
    const distance = this.fitDistance(width, height);
    this.fitCache = {
      yaw: this.view.yaw,
      pitch: this.view.pitch,
      mapW: width,
      mapH: height,
      viewW,
      viewH,
      distance,
    };
    return distance;
  }

  private fitDistance(width: number, height: number): number {
    const pad = 0.42;
    let maxAirborneY = 0;
    for (const c of this.props.combat.combatants) {
      if (isGone(c)) continue;
      if (!isCombatantAirborne(this.props.combat.map, c)) continue;
      const y = elevationToWorldY(combatantElevationFeet(this.props.combat.map, c)) + sizeScale(c.size);
      if (y > maxAirborneY) maxAirborneY = y;
    }
    const head = Math.max(1.05, Math.min(9.5, maxAirborneY > 1 ? maxAirborneY * 0.72 : 1.05));
    const dir = cameraDir(this.view);
    const corners = [
      new THREE.Vector3(-width / 2 - pad, 0, -height / 2 - pad),
      new THREE.Vector3(width / 2 + pad, 0, -height / 2 - pad),
      new THREE.Vector3(-width / 2 - pad, 0, height / 2 + pad),
      new THREE.Vector3(width / 2 + pad, 0, height / 2 + pad),
      new THREE.Vector3(-width / 2, head, -height / 2),
      new THREE.Vector3(width / 2, head, -height / 2),
      new THREE.Vector3(-width / 2, head, height / 2),
      new THREE.Vector3(width / 2, head, height / 2),
    ];
    if (maxAirborneY > 1) {
      corners.push(new THREE.Vector3(0, Math.min(10.5, maxAirborneY + 0.6), 0));
    }
    let near = 2;
    let far = 80;
    for (let i = 0; i < 22; i++) {
      const mid = (near + far) / 2;
      this.camera.position.copy(this.playCameraTarget).addScaledVector(dir, mid);
      this.camera.lookAt(this.playCameraTarget);
      this.camera.updateMatrixWorld();
      const fits = corners.every((corner) => {
        const projected = corner.clone().project(this.camera);
        return (
          Math.abs(projected.x) <= FRAME_MARGIN &&
          Math.abs(projected.y) <= FRAME_MARGIN &&
          projected.z < 1
        );
      });
      if (fits) far = mid;
      else near = mid;
    }
    return far;
  }

  private tween(duration: number, update: (t: number) => void): Promise<void> {
    if (this.reducedMotion || this.disposed) {
      update(1);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.tweens.push({ start: performance.now(), duration, update, resolve });
    });
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => window.setTimeout(resolve, this.reducedMotion ? 0 : ms));
  }

  private tick = (time: number): void => {
    if (this.disposed) return;
    try {
      this.stepFrame(time);
    } catch (error) {
      console.error(error);
    }
    this.frame = requestAnimationFrame(this.tick);
  };

  private stepFrame(time: number): void {
    const dt = Math.min(0.25, Math.max(0, (time - this.lastTime) / 1000));
    this.lastTime = time;

    const now = performance.now();
    const finished: Tween[] = [];
    for (const tween of this.tweens) {
      const t = Math.min(1, (now - tween.start) / tween.duration);
      tween.update(t);
      if (t >= 1) finished.push(tween);
    }
    if (finished.length > 0) {
      this.tweens = this.tweens.filter((tween) => !finished.includes(tween));
      for (const tween of finished) tween.resolve();
    }

    this.stepMove(now);

    if (this.campFireFlicker) {
      updateCampFireFlicker(
        this.campFireFlicker,
        time / 1000,
        this.reducedMotion,
        this.campfireLit,
      );
    }
    this.cloudOfWar?.step(dt);
    if (this.activeCueFx.length > 0) {
      this.activeCueFx = this.activeCueFx.filter((cueFx) => cueFx.update(now));
    }
    if (!this.reducedMotion && this.animatedMarkers.length > 0) {
      const t = time / 1000;
      for (const obj of this.animatedMarkers) {
        const baseY = (obj.userData.baseY as number | undefined) ?? 0.38;
        obj.rotation.y += dt * 1.4;
        obj.position.y = baseY + Math.sin(t * 2.6 + obj.id) * 0.06;
      }
    }

    for (const mini of this.minis.values()) {
      mini.motion?.mixer.update(dt);
    }

    for (const mini of this.minis.values()) {
      if (mini.flash > 0) {
        mini.flash = Math.max(0, mini.flash - dt * 3);
        for (const material of mini.flashMaterials) {
          material.emissive.setRGB(mini.flash, 0, 0);
          material.emissiveIntensity = 1;
        }
        if (mini.flash === 0 && mini.darkvisionTinted && !mini.raging) {
          applyDarkvisionTint(mini.flashMaterials, mini.rageBaseColors, 0);
        }
      }
      if (mini.raging) {
        if (mini.flashMaterials.length > 0 && mini.rageBaseColors.length !== mini.flashMaterials.length) {
          mini.rageBaseColors = captureRageBaseColors(mini.flashMaterials);
        }
        const pulse = ragePulse(now, this.reducedMotion);
        applyRageTint(mini.flashMaterials, mini.rageBaseColors, pulse, mini.flash);
        const ringMaterial = mini.ring.material as THREE.MeshStandardMaterial;
        ringMaterial.emissive.setHex(0xff3b1f);
        ringMaterial.emissiveIntensity = pulse.ringGlow;
        if (mini.rageAura) updateRageAura(mini.rageAura, pulse);
      }
      if (mini.turnRing.visible) {
        mini.turnRing.rotation.z += dt * 0.8;
      }
    }

    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 4);
      const amp = this.shake * 0.25;
      this.camera.position.set(
        this.cameraBase.x + (Math.random() - 0.5) * amp,
        this.cameraBase.y + (Math.random() - 0.5) * amp,
        this.cameraBase.z + (Math.random() - 0.5) * amp,
      );
      this.camera.lookAt(this.cameraTarget);
    } else if (!this.camera.position.equals(this.cameraBase)) {
      this.camera.position.copy(this.cameraBase);
      this.camera.lookAt(this.cameraTarget);
    }

    this.boardDice.step(dt);
    this.renderer.render(this.scene, this.camera);
  };

  private findFlyClip(mini: Mini): string | null {
    const clips = mini.motion?.clips;
    if (!clips || clips.length === 0) return null;
    const match = clips.find(
      (name) =>
        /(?:fly|hover|glide|soar)/i.test(name) &&
        !/(?:death|die|hit|attack|breath|bite|claw)/i.test(name),
    );
    return match ?? null;
  }

  private playIdle(mini: Mini): void {
    if (mini.airborne) {
      const flyClip = this.findFlyClip(mini);
      if (flyClip && mini.motion?.play(flyClip)) return;
    }
    const clips = monsterMotionClips(mini.miniId);
    mini.motion?.playFirst(clips.idle);
  }

  private playWalk(mini: Mini, flying = false): void {
    if (flying || mini.airborne) {
      const flyClip = this.findFlyClip(mini);
      if (flyClip && mini.motion?.play(flyClip)) return;
    }
    const clips = monsterMotionClips(mini.miniId);
    mini.motion?.playFirst(clips.walk, { timeScale: clips.walkTimeScale });
  }

  private playHit(mini: Mini): string | null {
    const clips = monsterMotionClips(mini.miniId);
    return mini.motion?.playFirst(clips.hit, { restart: true }) ?? null;
  }

  private playDeath(mini: Mini): string | null {
    const clips = monsterMotionClips(mini.miniId);
    return mini.motion?.playFirst(clips.death, { restart: true }) ?? null;
  }

  private snapDeath(mini: Mini): string | null {
    const clips = monsterMotionClips(mini.miniId);
    return mini.motion?.snapFirstToEnd(clips.death) ?? null;
  }

  private startMove(id: string, path: Position[], tag?: string, flightPath?: Position3D[]): void {
    const mini = this.minis.get(id);
    const totalSteps = flightPath ? flightPath.length : path.length;
    if (!mini || totalSteps < 2) return;
    mini.postureToken += 1;
    mini.voluntaryPosture = "standing";
    mini.legacyRigidLie = false;
    this.applyRestingPose(mini);
    const waypointWorld = (idx: number): THREE.Vector3 =>
      flightPath
        ? this.cellToWorld(flightPath[idx]!, flightPath[idx]!.elevationFeet)
        : this.cellToWorld(path[idx]!);
    if (this.reducedMotion) {
      mini.root.position.copy(waypointWorld(totalSteps - 1));
      this.lastMoveStepKey = null;
      this.props.onMoveStep?.(null);
      this.syncMinisVision();
      this.syncFlightOverlays();
      this.syncMovingDynamicLights();
      return;
    }
    mini.root.position.copy(waypointWorld(0));
    this.moving = {
      id,
      path,
      ...(flightPath ? { flightPath } : {}),
      index: 1,
      started: performance.now(),
      stepMs: moveStepMs(tag),
      tag,
    };
    this.playWalk(mini, Boolean(flightPath) || tag === "fly");
    this.reportMoveStep({ actorId: id, position: path[0]! });
    this.syncMinisVision();
    this.syncFlightOverlays();
    this.syncMovingDynamicLights();
    this.reportAnimating();
  }

  private stepMove(now: number): void {
    const move = this.moving;
    if (!move) return;
    const mini = this.minis.get(move.id);
    if (!mini) {
      this.moving = null;
      this.reportMoveStep(null);
      this.syncFlightOverlays();
      this.syncMovingDynamicLights();
      this.reportAnimating();
      return;
    }
    const fp = move.flightPath;
    const totalLen = fp ? fp.length : move.path.length;
    let elapsed = now - move.started;
    while (elapsed >= move.stepMs && move.index < totalLen - 1) {
      move.index += 1;
      move.started += move.stepMs;
      elapsed -= move.stepMs;
    }
    const from = fp
      ? this.cellToWorld(fp[move.index - 1]!, fp[move.index - 1]!.elevationFeet)
      : this.cellToWorld(move.path[move.index - 1]!);
    const to = fp
      ? this.cellToWorld(fp[move.index]!, fp[move.index]!.elevationFeet)
      : this.cellToWorld(move.path[move.index]!);
    const t = Math.min(1, elapsed / move.stepMs);
    const walking = Boolean(mini.motion);
    if (walking && (Math.abs(to.x - from.x) > 1e-3 || Math.abs(to.z - from.z) > 1e-3)) {
      this.faceTowards(mini, to);
    }
    const k = move.tag === "climb" || move.tag === "hop-up" || move.tag === "long-jump" || move.tag === "fly" ? easeInOut(t) : walking ? t : easeInOut(t);
    mini.root.position.lerpVectors(from, to, k);
    if (move.tag === "climb") {
      mini.root.position.y = THREE.MathUtils.lerp(from.y, to.y, k) + Math.sin(t * Math.PI) * 0.22;
    } else if (move.tag === "long-jump") {
      mini.root.position.y = THREE.MathUtils.lerp(from.y, to.y, k) + Math.sin(t * Math.PI) * 0.5;
    } else if (move.tag === "hop-up") {
      mini.root.position.y = THREE.MathUtils.lerp(from.y, to.y, k) + Math.sin(t * Math.PI) * 0.2;
    } else if (move.tag === "fall" || move.tag === "jump-down") {
      mini.root.position.y = THREE.MathUtils.lerp(from.y, to.y, t * t);
    } else if (fp || move.tag === "fly") {
      mini.root.position.y = THREE.MathUtils.lerp(from.y, to.y, k);
    } else {
      mini.root.position.y = THREE.MathUtils.lerp(from.y, to.y, k) + (walking ? 0 : Math.sin(t * Math.PI) * 0.12);
    }
    if (t >= 1) {
      this.playIdle(mini);
      mini.root.position.copy(to);
      this.moving = null;
      this.reportMoveStep(null);
      this.syncMinis();
      this.syncMovingDynamicLights();
      this.reportAnimating();
      return;
    }
    const stepPos = t >= 0.5 ? move.path[Math.min(move.index, move.path.length - 1)]! : move.path[Math.min(move.index - 1, move.path.length - 1)]!;
    this.reportMoveStep({ actorId: move.id, position: stepPos });
    this.syncMinisVision();
    this.syncFlightOverlays();
    this.syncMovingDynamicLights();
  }

  private reportAnimating(): void {
    const animating = Boolean(this.moving) || this.fxRunning || this.fxQueue.length > 0;
    if (animating !== this.animatingFlag) {
      this.animatingFlag = animating;
      this.props.onAnimatingChange?.(animating);
    }
  }

  private async runFxQueue(): Promise<void> {
    if (this.fxRunning) return;
    this.fxRunning = true;
    this.reportAnimating();
    while (this.fxQueue.length > 0 && !this.disposed) {
      if (this.moving) {
        await this.wait(this.moving.stepMs);
        continue;
      }
      const myEpoch = this.fxEpoch;
      const fx = this.fxQueue.shift()!;
      await this.playFx(fx, myEpoch);
      if (this.disposed || this.fxEpoch !== myEpoch) break;
      this.props.onFxDone?.();
    }
    this.fxRunning = false;
    if (!this.disposed) this.syncMinis();
    this.reportAnimating();
  }

  private faceTowards(mini: Mini, target: THREE.Vector3): void {
    const dx = target.x - mini.root.position.x;
    const dz = target.z - mini.root.position.z;
    this.applyFacing(mini, (Math.atan2(dx, dz) * 180) / Math.PI);
  }

  private async playFx(fx: AttackFx, fxEpoch = this.fxEpoch): Promise<void> {
    if (fx.whirlwind) {
      await this.playWhirlwindFx(fx, fx.whirlwind, fxEpoch);
      return;
    }
    const target = this.minis.get(fx.targetId);
    const actor = fx.actorId ? this.minis.get(fx.actorId) : undefined;
    if (!target) return;
    const targetCombatant = this.props.combat.combatants.find((c) => c.id === fx.targetId);
    const actorCombatant = fx.actorId
      ? this.props.combat.combatants.find((c) => c.id === fx.actorId)
      : undefined;
    const actorMiniId = actorCombatant ? combatantVisualMiniId(actorCombatant) : undefined;
    const targetPos = target.root.position.clone();

    if (fx.support) {
      if (fx.gesture !== false && actor) {
        if (target && actor !== target) this.faceTowards(actor, targetPos);
        await this.playCastGesture(actor, actorMiniId);
      }
      if (fx.healed !== undefined && target) {
        this.floatText(targetPos, `+${fx.healed}`, "#4ade80", 1);
      }
      return;
    }

    let attackerRecovery: Promise<void> | null = null;
    const customMonster = resolveMonsterToken(actorMiniId);

    if (fx.gesture !== false && actor && actor !== target) {
      const actorPos = actor.root.position.clone();
      this.faceTowards(actor, targetPos);
      const ranged = fx.attackKind === "ranged" || (fx.attackKind === "ranged-touch" && !customMonster?.attackClips.rangedContact);
      const weaponId =
        fx.attackKind === "natural" && fx.attackId
          ? fx.attackId
          : actorCombatant
            ? figureWeaponId(actorCombatant)
            : undefined;
      const visual = attackVisual(actorMiniId, fx.attackKind, weaponId);
      const clip = kaykitAttackClip(actorMiniId, fx.attackKind, weaponId);
      const hero = elandor(actorMiniId);
      const impactMs = customMonster?.impactCueMs ?? hero?.impactCueMs;
      const drawClip = customMonster?.attackClips.rangedDraw;
      if (visual === "bow" && drawClip && clip && actor.motion?.play(drawClip, { timeScale: 1.8, restart: true })) {
        const drawMs = (actor.motion.duration(drawClip) / 1.8) * 1000;
        await this.wait(Math.max(320, Math.min(680, drawMs)));
        actor.motion.play(clip, { restart: true });
        const releaseMs = customMonster.projectileReleaseMs ?? 280;
        const clipMs = actor.motion.duration(clip) * 1000;
        await this.wait(releaseMs);
        await this.playProjectile(
          actor,
          actorPos,
          targetPos,
          fx.outcome === "miss",
          customMonster.projectileSocket,
        );
        await this.wait(Math.max(120, clipMs - releaseMs));
        this.playIdle(actor);
      } else if (clip && actor.motion?.play(clip, { restart: true })) {
        const clipMs = actor.motion.duration(clip) * 1000;
        if (visual === "spell") {
          const solar = actorMiniId?.startsWith("solar-") || hero;
          const releaseMs = hero?.spellReleaseMs ?? 300;
          if(solar && fx.attackKind==="touch"){
            await this.wait(releaseMs);
          }else{
            await this.playSpell(actor, actorMiniId, targetPos, fx.outcome === "miss");
          }
          if(solar) attackerRecovery=this.wait(Math.max(120,clipMs-releaseMs-(fx.attackKind==="touch"?0:SPELL_FLIGHT_MS))).then(()=>this.playIdle(actor));
          else this.playIdle(actor);
        } else if (ranged || visual === "bow") {
          const releaseAt = clip === "Solar_Bow" ? SOLAR_DRAW_MS : customMonster?.projectileReleaseMs ?? Math.max(280, clipMs * 0.72);
          await this.wait(releaseAt);
          await this.playProjectile(
            actor,
            actorPos,
            targetPos,
            fx.outcome === "miss",
            clip === "Solar_Bow" ? "Arrow_Origin" : customMonster?.projectileSocket,
          );
          if(clip==="Solar_Bow"){
            attackerRecovery=this.wait(Math.max(120,clipMs-releaseAt-arrowMs(actorPos,targetPos))).then(()=>this.playIdle(actor));
          }else{
            await this.wait(Math.max(120, clipMs - releaseAt));
            this.playIdle(actor);
          }
        } else if (impactMs && impactMs < clipMs) {
          const cueMs = impactMs;
          await this.wait(cueMs);
          attackerRecovery = this.wait(Math.max(120, clipMs - cueMs)).then(() => {
            if (!this.disposed) this.playIdle(actor);
          });
        } else {
          if (resolveHeroToken(actorMiniId)?.id === "dvinte-clerigo") {
            this.holyPulse(actor.root.position.clone().setY(actor.root.position.y + actor.height * 0.65));
          }
          await this.wait(Math.max(700, clipMs));
          this.playIdle(actor);
        }
      } else if (ranged) {
        await this.playRanged(actor, actorPos, targetPos, visual, fx.outcome === "miss");
      } else {
        await this.playMelee(actor, actorPos, targetPos, fx.outcome === "crit");
      }
    }

    if (fx.outcome === "miss") {
      this.floatText(targetPos, "Errou", "#c9b8a0", 0.9);
      if (targetReactionClip(target.fallen, fx.outcome, target.prone) === "none") {
        await attackerRecovery;
        return;
      }
      if (target.motion?.play("Dodge_Backward")) {
        await this.wait(Math.max(400, target.motion.duration("Dodge_Backward") * 1000));
        this.playIdle(target);
      } else if (!this.reducedMotion) {
        const side = new THREE.Vector3(1, 0, 0);
        if (actor) side.subVectors(targetPos, actor.root.position).setY(0).normalize().cross(new THREE.Vector3(0, 1, 0));
        const start = target.root.position.clone();
        await this.tween(260, (t) => {
          const k = Math.sin(t * Math.PI) * 0.18;
          target.root.position.copy(start).addScaledVector(side, k);
        });
        target.root.position.copy(start);
      }
      await attackerRecovery;
      return;
    }

    target.flash = 1;
    const crit = fx.outcome === "crit";
    if (crit) this.shake = 1;
    else if (customMonster?.heavyImpactShake) this.shake = Math.max(this.shake, customMonster.heavyImpactShake);
    if (fx.damage !== undefined) {
      if (fx.drReduced && fx.damage === 0) {
        this.floatText(targetPos, `0 (${fx.drLabel ?? "RD"})`, "#c9b8a0", 0.95);
      } else {
        const drSuffix = fx.drReduced ? " (RD)" : "";
        this.floatText(
          targetPos,
          `${crit ? "Crítico! " : ""}-${fx.damage}${drSuffix}`,
          crit ? "#f0c36a" : "#ff6b5a",
          crit ? 1.3 : 1,
        );
      }
    }
    const reaction = targetReactionClip(target.fallen, fx.outcome, target.prone);
    if (reaction === "none") {
      await attackerRecovery;
      return;
    }
    const hitClip = reaction === "hit" && !(fx.killed && targetCombatant) ? this.playHit(target) : null;
    if (hitClip) {
      await this.wait(Math.max(360, (target.motion?.duration(hitClip) ?? 0.4) * 1000));
      this.playIdle(target);
    } else if (!this.reducedMotion) {
      const start = target.root.position.clone();
      await this.tween(crit ? 420 : 300, (t) => {
        const k = Math.sin(t * Math.PI * 6) * (1 - t) * (crit ? 0.14 : 0.09);
        target.root.position.set(start.x + k, start.y, start.z);
      });
      target.root.position.copy(start);
    } else {
      await this.wait(300);
    }

    if (fx.killed && targetCombatant && !target.fallen) {
      await this.fall(target, isPermanentlyDead(targetCombatant));
    }
    await attackerRecovery;
  }

  private async triggerWhirlwindTargetImpact(
    actor: Mini | undefined,
    impact: WhirlwindImpactFx,
    myEpoch: number,
  ): Promise<void> {
    if (this.disposed || this.fxEpoch !== myEpoch) return;
    this.props.onFxImpact?.({
      targetId: impact.targetId,
      damage: impact.damage,
      nonlethal: impact.nonlethal,
    });
    const target = this.minis.get(impact.targetId);
    if (!target) return;
    const targetCombatant = this.props.combat.combatants.find((c) => c.id === impact.targetId);
    const targetPos = target.root.position.clone();

    if (impact.outcome === "miss") {
      this.floatText(targetPos, "Errou", "#c9b8a0", 0.9);
      if (targetReactionClip(target.fallen, impact.outcome, target.prone) === "none") return;
      if (!this.reducedMotion && target.motion?.play("Dodge_Backward")) {
        await this.wait(Math.max(360, target.motion.duration("Dodge_Backward") * 1000));
        if (!this.disposed && !target.fallen) this.playIdle(target);
      } else if (!this.reducedMotion) {
        const side = new THREE.Vector3(1, 0, 0);
        if (actor) {
          side
            .subVectors(targetPos, actor.root.position)
            .setY(0)
            .normalize()
            .cross(new THREE.Vector3(0, 1, 0));
        }
        const start = target.root.position.clone();
        await this.tween(240, (t) => {
          const k = Math.sin(t * Math.PI) * 0.16;
          target.root.position.copy(start).addScaledVector(side, k);
        });
        target.root.position.copy(start);
      }
      return;
    }

    target.flash = 1;
    const crit = impact.outcome === "crit";
    if (crit) this.shake = 1;
    if (impact.damage !== undefined) {
      if (impact.drReduced && impact.damage === 0) {
        this.floatText(targetPos, `0 (${impact.drLabel ?? "RD"})`, "#c9b8a0", 0.95);
      } else {
        const drSuffix = impact.drReduced ? " (RD)" : "";
        this.floatText(
          targetPos,
          `${crit ? "Crítico! " : ""}-${impact.damage}${drSuffix}`,
          crit ? "#f0c36a" : "#ff6b5a",
          crit ? 1.3 : 1,
        );
      }
    }

    const reaction = targetReactionClip(target.fallen, impact.outcome, target.prone);
    if (reaction === "none") return;
    if (impact.killed && targetCombatant && !target.fallen) {
      await this.fall(target, isPermanentlyDead(targetCombatant));
      return;
    }
    const hitClip = !this.reducedMotion && reaction === "hit" ? this.playHit(target) : null;
    if (hitClip) {
      await this.wait(Math.max(320, (target.motion?.duration(hitClip) ?? 0.4) * 1000));
      if (!this.disposed && !target.fallen) this.playIdle(target);
    } else if (!this.reducedMotion) {
      const start = target.root.position.clone();
      await this.tween(crit ? 360 : 260, (t) => {
        const k = Math.sin(t * Math.PI * 6) * (1 - t) * (crit ? 0.14 : 0.09);
        target.root.position.set(start.x + k, start.y, start.z);
      });
      target.root.position.copy(start);
    }
  }

  private async playWhirlwindFx(
    fx: AttackFx,
    whirlwind: WhirlwindFxPayload,
    myEpoch: number,
  ): Promise<void> {
    const actor = fx.actorId ? this.minis.get(fx.actorId) : undefined;
    if (!actor || whirlwind.impacts.length === 0) {
      for (const impact of whirlwind.impacts) {
        await this.triggerWhirlwindTargetImpact(actor, impact, myEpoch);
      }
      return;
    }

    const actorCombatant = fx.actorId
      ? this.props.combat.combatants.find((c) => c.id === fx.actorId)
      : undefined;
    const actorMiniId = actorCombatant ? combatantVisualMiniId(actorCombatant) : undefined;
    const actorPos = actor.root.position.clone();
    const restoredFacing =
      actorCombatant?.facing ?? (actor.figure.rotation.y * 180) / Math.PI;

    const firstMini = this.minis.get(whirlwind.impacts[0]!.targetId);
    const startYaw = firstMini
      ? Math.atan2(
          firstMini.root.position.x - actorPos.x,
          firstMini.root.position.z - actorPos.z,
        )
      : (restoredFacing * Math.PI) / 180;

    const scheduled = computeWhirlwindImpactSchedule(
      { x: actorPos.x, z: actorPos.z },
      startYaw,
      whirlwind.impacts.map((impact) => {
        const mini = this.minis.get(impact.targetId);
        return {
          targetId: impact.targetId,
          impact,
          x: mini ? mini.root.position.x : actorPos.x,
          z: mini ? mini.root.position.z : actorPos.z,
        };
      }),
    );

    const reactionPromises: Promise<void>[] = [];
    if (this.reducedMotion) {
      for (const item of scheduled) {
        reactionPromises.push(this.triggerWhirlwindTargetImpact(actor, item.impact, myEpoch));
      }
      await Promise.all(reactionPromises);
      if (!this.disposed) {
        actor.root.position.copy(actorPos);
        this.applyFacing(actor, restoredFacing);
        this.playIdle(actor);
      }
      return;
    }

    const weaponId =
      fx.attackKind === "natural" && fx.attackId
        ? fx.attackId
        : actorCombatant
          ? figureWeaponId(actorCombatant)
          : undefined;
    const spinClip = resolveWhirlwindClip(actor.motion?.clips);
    const usesNativeSpin = Boolean(
      spinClip &&
        actor.motion?.play(spinClip, {
          restart: true,
          timeScale: spinClip === "Melee_2H_Attack_Spin" ? 2.4 : 1,
        }),
    );
    const spinDurationMs =
      usesNativeSpin && spinClip === "Melee_2H_Attack_Spinning"
        ? Math.max(480, Math.round((actor.motion?.duration(spinClip) ?? 0.67) * 1000))
        : WHIRLWIND_SPIN_DURATION_MS;

    if (!usesNativeSpin) {
      const meleeClip = kaykitAttackClip(actorMiniId, fx.attackKind ?? "melee", weaponId);
      if (meleeClip && actor.motion) {
        const clipSec = actor.motion.duration(meleeClip);
        const timeScale =
          clipSec > 0 ? Math.max(0.75, Math.min(2.2, (clipSec * 1000) / spinDurationMs)) : 1;
        actor.motion.play(meleeClip, { restart: true, timeScale });
      }
    }

    const radii = whirlwindArcRadii(whirlwind.reachFeet, actor.radius);
    const arc = createWhirlwindSlashArc({
      innerRadius: radii.innerRadius,
      outerRadius: radii.outerRadius,
      hasCrit: whirlwind.impacts.some((i) => i.outcome === "crit"),
    });
    const waistOffsetY = Math.max(0.45, BASE_HEIGHT + actor.elevation + actor.visualHeight * 0.52);
    this.fxGroup.add(arc.group);

    const fired = new Set<string>();
    const fireEntry = (entry: (typeof scheduled)[number]) => {
      if (fired.has(entry.targetId)) return;
      fired.add(entry.targetId);
      reactionPromises.push(this.triggerWhirlwindTargetImpact(actor, entry.impact, myEpoch));
    };

    try {
      this.applyFacing(actor, (startYaw * 180) / Math.PI);
      await this.tween(spinDurationMs, (t) => {
        if (this.disposed || this.fxEpoch !== myEpoch) return;
        const currentYaw = startYaw - Math.PI * 2 * t;
        // Mantém o token estritamente centrado na célula (zero translação/falso movimento).
        actor.root.position.copy(actorPos);
        if (!usesNativeSpin) {
          this.applyFacing(actor, (currentYaw * 180) / Math.PI);
        }
        arc.update(t, actorPos, currentYaw, waistOffsetY);
        for (const entry of scheduled) {
          if (t >= entry.triggerT) fireEntry(entry);
        }
      });
      if (!this.disposed && this.fxEpoch === myEpoch) {
        for (const entry of scheduled) fireEntry(entry);
        await Promise.all(reactionPromises);
      }
    } finally {
      this.fxGroup.remove(arc.group);
      arc.dispose();
      if (!this.disposed) {
        actor.root.position.copy(actorPos);
        this.applyFacing(actor, restoredFacing);
        this.playIdle(actor);
      }
    }
  }

  private standUp(mini: Mini): void {
    mini.fallen = false;
    mini.prone = false;
    mini.voluntaryPosture = "standing";
    mini.legacyRigidLie = false;
    mini.postureToken += 1;
    mini.posedDeath = false;
    mini.base.visible = true;
    mini.ring.visible = true;
    mini.facingMark.visible = true;
    mini.status.visible = true;
    mini.figure.rotation.x = 0;
    mini.figure.position.y = BASE_HEIGHT + mini.elevation;
    mini.figure.position.z = 0;
    this.playIdle(mini);
  }

  private async playMelee(
    actor: Mini,
    actorPos: THREE.Vector3,
    targetPos: THREE.Vector3,
    crit: boolean,
  ): Promise<void> {
    const dir = targetPos.clone().sub(actorPos).setY(0);
    const distance = dir.length();
    dir.normalize();
    const reach = Math.min(distance * 0.4, distance - actor.radius - 0.1);
    const peak = actorPos.clone().addScaledVector(dir, Math.max(0.1, reach));
    const hop = actor.prone ? 0 : crit ? 0.45 : 0.28;
    const baseRotX = actor.prone ? -Math.PI / 2.4 : 0;

    await this.tween(140, (t) => {
      actor.figure.rotation.x = baseRotX - 0.25 * easeOut(t);
    });
    await this.tween(crit ? 260 : 200, (t) => {
      const k = easeOut(t);
      actor.root.position.lerpVectors(actorPos, peak, k);
      actor.root.position.y = actorPos.y + Math.sin(t * Math.PI) * hop;
      actor.figure.rotation.x = baseRotX - 0.25 + 0.5 * k;
    });
    this.slashArc(peak.clone().addScaledVector(dir, actor.radius + 0.15), dir, crit);
    await this.tween(220, (t) => {
      const k = easeInOut(t);
      actor.root.position.lerpVectors(peak, actorPos, k);
      actor.root.position.y = actorPos.y + Math.sin(t * Math.PI) * hop * 0.5;
      actor.figure.rotation.x = baseRotX + 0.25 * (1 - k);
    });
    actor.root.position.copy(actorPos);
    actor.figure.rotation.x = baseRotX;
  }

  private async playRanged(
    actor: Mini,
    actorPos: THREE.Vector3,
    targetPos: THREE.Vector3,
    visual: "melee" | "bow" | "spell",
    miss: boolean,
  ): Promise<void> {
    const dir = targetPos.clone().sub(actorPos).setY(0).normalize();
    const baseRotX = actor.prone ? -Math.PI / 2.4 : 0;
    await this.tween(120, (t) => {
      actor.root.position.copy(actorPos).addScaledVector(dir, -0.12 * Math.sin(t * Math.PI));
      actor.figure.rotation.x = baseRotX - 0.15 * Math.sin(t * Math.PI);
    });
    actor.root.position.copy(actorPos);
    actor.figure.rotation.x = baseRotX;
    if (visual === "spell") {
      await this.playSpell(actor, undefined, targetPos, miss);
      return;
    }
    await this.playProjectile(actor, actorPos, targetPos, miss);
  }

  private spellOrigin(actor: Mini, nodeName = "Spell_Origin"): THREE.Vector3 {
    const node = actor.figure.getObjectByName(nodeName);
    if (node) {
      const world = new THREE.Vector3();
      node.getWorldPosition(world);
      return world;
    }
    return actor.root.position.clone().setY(actor.root.position.y + actor.height * 0.75);
  }

  private missTarget(targetPos: THREE.Vector3, from: THREE.Vector3): THREE.Vector3 {
    const side = targetPos.clone().sub(from).setY(0).normalize().cross(new THREE.Vector3(0, 1, 0));
    return targetPos.clone().addScaledVector(side, 0.55).setY(targetPos.y + 0.55);
  }

  private async playCastGesture(actor: Mini, miniId: string | undefined): Promise<void> {
    const clip = kaykitAttackClip(miniId, "ranged-touch", undefined);
    const played = Boolean(clip && actor.motion?.play(clip));
    const releaseMs = resolveHeroToken(miniId)?.spellReleaseMs ?? SPELL_RELEASE_MS;
    const clipMs = played && clip ? actor.motion!.duration(clip) * 1000 : 0;
    const charge = arcaneCharge();
    this.fxGroup.add(charge.group);
    const started = performance.now();
    await this.tween(Math.max(releaseMs, clipMs), () => {
      const p = Math.min(1, (performance.now() - started) / Math.max(releaseMs, 1));
      charge.update(this.spellOrigin(actor), this.reducedMotion ? 1 : p);
    });
    this.fxGroup.remove(charge.group);
    disposeFx(charge.group);
    if (played) this.playIdle(actor);
  }

  private async playSpell(
    actor: Mini,
    miniId: string | undefined,
    targetPos: THREE.Vector3,
    miss: boolean,
  ): Promise<void> {
    const monsterTok = resolveMonsterToken(miniId);
    const origin = () => miniId?.startsWith("solar-")
      ? socket(actor.figure, "Spell_Origin", actor.root.position.clone().setY(actor.root.position.y + actor.height * 0.75)).from
      : this.spellOrigin(actor, monsterTok?.spellReleaseMs ? monsterTok.projectileSocket : undefined);
    if (monsterTok?.breathVisual) {
      await this.playDragonBreath(actor, monsterTok.breathVisual, monsterTok.breathReleaseMs ?? BREATH_RELEASE_MS, targetPos, miss);
      return;
    }
    const releaseMs = monsterTok?.spellReleaseMs ?? resolveHeroToken(miniId)?.spellReleaseMs ?? SPELL_RELEASE_MS;
    if (resolveHeroToken(miniId)?.id === "dvinte-clerigo") {
      this.holyPulse(actor.root.position.clone().setY(actor.root.position.y + actor.height * 0.7));
    }
    const charge = arcaneCharge();
    this.fxGroup.add(charge.group);
    const started = performance.now();
    await this.tween(releaseMs, () => {
      const p = Math.min(1, (performance.now() - started) / releaseMs);
      charge.update(origin(), this.reducedMotion ? 1 : p);
    });
    const from = origin();
    this.fxGroup.remove(charge.group);
    disposeFx(charge.group);

    const to = miss ? this.missTarget(targetPos, from) : targetPos.clone().setY(targetPos.y + 0.55);
    const flight = arcaneFlight(from, to);
    this.fxGroup.add(flight.group);
    await this.tween(SPELL_FLIGHT_MS, (t) => flight.update(t));
    this.fxGroup.remove(flight.group);
    disposeFx(flight.group);

    if (!miss) {
      const impact = arcaneImpact(to);
      this.fxGroup.add(impact.group);
      const finish = this.tween(280, (t) => impact.update(t)).then(()=>{
        this.fxGroup.remove(impact.group);
        disposeFx(impact.group);
      });
      if(!miniId?.startsWith("solar-") && !elandor(miniId))await finish;
    }
  }

  private async playDragonBreath(
    actor: Mini,
    visual: BreathVisual,
    releaseMs: number,
    targetPos: THREE.Vector3,
    miss: boolean,
  ): Promise<void> {
    const scaleFactor = Math.max(0.75, Math.min(2.4, actor.height / 1.4));
    const charge = dragonBreathCharge(visual, scaleFactor);
    this.fxGroup.add(charge.group);
    const started = performance.now();
    await this.tween(releaseMs, () => {
      const p = Math.min(1, (performance.now() - started) / Math.max(1, releaseMs));
      charge.update(this.spellOrigin(actor), this.reducedMotion ? 1 : p);
    });
    const from = this.spellOrigin(actor);
    this.fxGroup.remove(charge.group);
    disposeFx(charge.group);

    const to = miss ? this.missTarget(targetPos, from) : targetPos.clone().setY(targetPos.y + 0.55);
    const jet = dragonBreathJet(visual, from, to, scaleFactor);
    this.fxGroup.add(jet.group);
    await this.tween(BREATH_DURATION_MS, (t) => jet.update(t, this.spellOrigin(actor)));
    this.fxGroup.remove(jet.group);
    disposeFx(jet.group);

    if (!miss) {
      const impact = dragonBreathImpact(visual, to, scaleFactor);
      this.fxGroup.add(impact.group);
      await this.tween(320, (t) => impact.update(t));
      this.fxGroup.remove(impact.group);
      disposeFx(impact.group);
    }
  }

  private projectileOrigin(actor: Mini, actorPos: THREE.Vector3, dir: THREE.Vector3, socketName?: string): THREE.Vector3 {
    if (socketName) {
      const node = actor.figure.getObjectByName(socketName);
      if (node) {
        actor.root.updateMatrixWorld(true);
        const world = new THREE.Vector3();
        node.getWorldPosition(world);
        return world;
      }
    }
    return actorPos
      .clone()
      .addScaledVector(dir, actor.radius)
      .setY(actorPos.y + BASE_HEIGHT + actor.elevation + actor.visualHeight * 0.7);
  }

  private async playProjectile(
    actor: Mini,
    actorPos: THREE.Vector3,
    targetPos: THREE.Vector3,
    miss: boolean,
    socketName?: string,
  ): Promise<void> {
    const dir = targetPos.clone().sub(actorPos).setY(0).normalize();
    const from = this.projectileOrigin(actor, actorPos, dir, socketName);
    const to = miss ? this.missTarget(targetPos, from) : targetPos.clone().setY(targetPos.y + 0.5);
    const loaded = await loadKaykitProp(KAYKIT_ARROW_URL);
    const projectile = new THREE.Group();
    const arrow = loaded ?? new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 0.42, 6),
      new THREE.MeshStandardMaterial({ color: 0xd9c7a3, roughness: 0.6 }),
    );
    if (loaded) arrow.scale.setScalar(0.48);
    else arrow.rotation.x = Math.PI / 2;
    // KayKit centers its shaft at the origin. Anchor both meshes at the string.
    const bounds = new THREE.Box3().setFromObject(arrow, true);
    const length = bounds.max.z - bounds.min.z;
    arrow.position.z -= bounds.min.z;
    projectile.add(arrow);
    poseArrow(projectile, from, to, 0, length);
    this.fxGroup.add(projectile);

    const trail: THREE.Mesh[] = [];
    if (!this.reducedMotion) {
      for (let i = 0; i < 6; i++) {
        const bead = new THREE.Mesh(
          new THREE.SphereGeometry(0.018 - i * 0.002, 6, 6),
          new THREE.MeshBasicMaterial({
            color: 0xf0e2c0,
            transparent: true,
            opacity: 0.45 - i * 0.06,
            depthWrite: false,
          }),
        );
        this.fxGroup.add(bead);
        trail.push(bead);
      }
    }

    await this.tween(arrowMs(from, to), (t) => {
      poseArrow(projectile, from, to, t, length);
      trail.forEach((bead, i) => {
        const k = Math.max(0, t - (i + 1) * 0.06);
        arrowPoint(from, to, k, bead.position);
        bead.visible = t > (i + 1) * 0.06;
      });
    });
    this.fxGroup.remove(projectile);
    disposeObject(projectile);
    for (const bead of trail) {
      this.fxGroup.remove(bead);
      disposeObject(bead);
    }
  }

  private holyPulse(at: THREE.Vector3): void {
    if (this.reducedMotion) return;
    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 12, 10),
      new THREE.MeshBasicMaterial({
        color: 0xffe08a,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    glow.position.copy(at);
    this.fxGroup.add(glow);
    void this.tween(320, (t) => {
      glow.scale.setScalar(1 + t * 1.8);
      (glow.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - t);
    }).then(() => {
      this.fxGroup.remove(glow);
      disposeObject(glow);
    });
  }

  private slashArc(center: THREE.Vector3, dir: THREE.Vector3, crit: boolean): void {
    if (this.reducedMotion) return;
    const arc = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.025, 6, 24, Math.PI * 0.9),
      new THREE.MeshBasicMaterial({
        color: crit ? 0xf0c36a : 0xffffff,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      }),
    );
    arc.position.copy(center).setY(center.y + 0.55);
    arc.lookAt(center.clone().add(dir));
    arc.rotation.z = Math.PI * 0.55;
    this.fxGroup.add(arc);
    void this.tween(260, (t) => {
      (arc.material as THREE.MeshBasicMaterial).opacity = 0.95 * (1 - t);
      arc.scale.setScalar(1 + t * 0.4);
    }).then(() => {
      this.fxGroup.remove(arc);
      disposeObject(arc);
    });
  }

  private floatText(at: THREE.Vector3, text: string, color: string, scale: number): void {
    const map = textTexture(text, color);
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map, transparent: true, depthTest: false }),
    );
    const canvas = map.image as HTMLCanvasElement;
    const size = floatSpriteScale(canvas.width, canvas.height, scale);
    const baseFloatY = at.y + 1.2;
    sprite.scale.set(size.width, size.height, 1);
    sprite.position.copy(at).setY(baseFloatY);
    sprite.renderOrder = 10;
    this.fxGroup.add(sprite);
    const duration = this.reducedMotion ? 900 : 1000;
    const start = performance.now();
    const step = () => {
      if (this.disposed) return;
      const t = Math.min(1, (performance.now() - start) / duration);
      sprite.position.y = baseFloatY + t * 0.7;
      (sprite.material as THREE.SpriteMaterial).opacity = 1 - t * t;
      if (t < 1) requestAnimationFrame(step);
      else {
        this.fxGroup.remove(sprite);
        disposeObject(sprite);
      }
    };
    requestAnimationFrame(step);
  }

  private async fall(mini: Mini, permanentDeath = false): Promise<void> {
    const wasProne = mini.prone;
    mini.fallen = true;
    mini.prone = false;
    mini.voluntaryPosture = "standing";
    mini.legacyRigidLie = false;
    mini.postureToken += 1;
    mini.turnRing.visible = false;
    mini.flankRing.visible = false;
    const refreshChrome = () => {
      // Fall may finish after a new state, perspective or a revival. Use the
      // current visual snapshot, not the captured permanentDeath flag.
      const latest = this.props.combat.combatants.find((unit) => unit.id === mini.id);
      if (latest && this.minis.get(mini.id) === mini) this.syncCorpseChrome(mini, latest);
    };
    const deathClip = wasProne ? null : this.playDeath(mini);
    if (deathClip) {
      mini.posedDeath = true;
      const durationMs = Math.max(500, (mini.motion?.duration(deathClip) ?? 0.6) * 1000);
      await this.wait(durationMs);
      refreshChrome();
      return;
    }
    mini.posedDeath = false;
    const startRotX = mini.figure.rotation.x;
    const startY = mini.figure.position.y;
    const startZ = mini.figure.position.z;
    const endY = (permanentDeath ? 0 : BASE_HEIGHT) + mini.radius * 0.45;
    const endZ = mini.radius * 0.3;
    await this.tween(wasProne ? 260 : 500, (t) => {
      const k = easeOut(t);
      mini.figure.rotation.x = startRotX + (-Math.PI / 2 - startRotX) * k;
      mini.figure.position.y = startY + (endY - startY) * k;
      mini.figure.position.z = startZ + (endZ - startZ) * k;
    });
    mini.figure.rotation.x = -Math.PI / 2;
    mini.figure.position.y = endY;
    mini.figure.position.z = endZ;
    refreshChrome();
    await this.wait(wasProne ? 200 : 400);
  }

  private setPointer(event: ScreenPoint): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }

  private pickMini(): string | null {
    const byId = new Map(this.props.combat.combatants.map((c) => [c.id, c]));
    const roots = [...this.minis.values()]
      .filter((mini) => {
        if (!mini.root.visible) return false;
        const unit = byId.get(mini.id);
        return !(unit && this.isVisualDefeated(unit));
      })
      .map((mini) => mini.root);
    if (roots.length === 0) return null;
    const hits = this.raycaster.intersectObjects(roots, true);
    let fallbackDeadOrDown: string | null = null;
    for (const hit of hits) {
      const id = hit.object.userData.combatantId as string | undefined;
      if (!id) continue;
      const unit = byId.get(id);
      if (unit && !isGone(unit)) return id;
      if (!fallbackDeadOrDown) fallbackDeadOrDown = id;
    }
    return fallbackDeadOrDown;
  }

  private pickCell(): Position | null {
    if (this.flightCellMeshes.length > 0) {
      const skyHits = this.raycaster.intersectObjects(this.flightCellMeshes, false);
      if (skyHits.length > 0 && skyHits[0]!.object.userData.cell) {
        return skyHits[0]!.object.userData.cell as Position;
      }
    }
    const targets =
      this.terrainOccluders.length > 0
        ? [...this.cellMeshes, ...this.terrainOccluders]
        : this.cellMeshes;
    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length === 0) return null;
    const first = hits[0]!.object;
    if (first.userData.cell) return first.userData.cell as Position;
    if (first.userData.terrainOccluder) {
      const surfaceCell = first.userData.surfaceCell as Position | undefined;
      if (
        surfaceCell &&
        this.props.highlights.some(
          (h) => h.tone === "climb" && h.x === surfaceCell.x && h.y === surfaceCell.y,
        )
      ) {
        return surfaceCell;
      }
      // Clique na lateral sólida de um bloco não atravessa para selecionar célula escondida atrás.
      return null;
    }
    return null;
  }

  private groundPoint(): THREE.Vector3 | null {
    const point = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.groundPlane, point) ? point : null;
  }

  private groundAt(point: ScreenPoint): THREE.Vector3 | null {
    this.camera.updateMatrixWorld();
    this.setPointer(point);
    return this.groundPoint();
  }

  /** Keeps the ground under the fingers while they drag and pinch. */
  private moveTouches(before: ScreenPoint[], after: ScreenPoint[]): void {
    if (this.cameraFocus !== "play") return;
    const from = this.groundAt(midpoint(before));
    const oldSpread = spread(before);
    const newSpread = spread(after);
    if (oldSpread > 0 && newSpread > 0) this.view = pinchBy(this.view, newSpread / oldSpread);
    this.viewTouched = true;
    this.applyView();
    const to = this.groundAt(midpoint(after));
    if (!from || !to) return;
    const { width, height } = this.props.combat.map;
    this.pan.add(from.sub(to));
    this.pan.set(
      THREE.MathUtils.clamp(this.pan.x, -width / 2, width / 2),
      0,
      THREE.MathUtils.clamp(this.pan.z, -height / 2, height / 2),
    );
    this.applyView();
  }

  private cancelDrag(): void {
    if (!this.drag) return;
    const mini = this.minis.get(this.drag.id);
    const combatant = this.props.combat.combatants.find((c) => c.id === this.drag!.id);
    if (mini && combatant) {
      mini.root.scale.setScalar(1);
      mini.root.position.copy(this.combatantWorldPosition(combatant));
      this.syncFlightOverlays();
    }
    this.drag = null;
  }

  private onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === "touch") {
      this.touches.set(event.pointerId, { clientX: event.clientX, clientY: event.clientY });
      this.renderer.domElement.setPointerCapture(event.pointerId);
      if (this.touches.size > 1) {
        this.cancelDrag();
        this.pointerDownAt = null;
        this.panning = true;
        return;
      }
    }
    if (event.button === 1 || event.button === 2) {
      event.preventDefault();
      this.cancelDrag();
      this.pointerDownAt = null;
      if (event.button === 2) {
        this.orbit = null;
        this.mousePan = { clientX: event.clientX, clientY: event.clientY };
      } else {
        this.mousePan = null;
        this.orbit = { x: event.clientX, y: event.clientY };
      }
      this.renderer.domElement.setPointerCapture(event.pointerId);
      this.renderer.domElement.style.cursor = "grabbing";
      return;
    }
    if (event.button !== 0) return;
    this.setPointer(event);
    this.pointerDownAt = { x: event.clientX, y: event.clientY };
    const id = this.pickMini();
    const canDragId =
      Boolean(id) &&
      (this.props.sceneMode === "exploration"
        ? Boolean(this.props.onDropToken || this.props.canDragCurrent)
        : id === this.props.currentId && this.props.canDragCurrent);
    if (id && canDragId && !this.fxRunning && !this.moving) {
      this.drag = { id, startX: event.clientX, startY: event.clientY, active: false };
      this.renderer.domElement.setPointerCapture(event.pointerId);
    } else if (event.pointerType === "mouse") {
      this.renderer.domElement.setPointerCapture(event.pointerId);
    }
  };

  private reportHoverCell(cell: Position | null): void {
    const nextKey = cell ? `${cell.x},${cell.y}` : null;
    if (nextKey === this.hoveredCellKey) return;
    this.hoveredCellKey = nextKey;
    this.props.onHoverSquare?.(cell ? { x: cell.x, y: cell.y } : null);
  }

  private onPointerMove = (event: PointerEvent): void => {
    if (this.mousePan) {
      this.reportHoverCell(null);
      this.moveTouches([this.mousePan], [event]);
      this.mousePan = { clientX: event.clientX, clientY: event.clientY };
      return;
    }
    if (
      event.pointerType === "mouse" &&
      !this.drag &&
      !this.orbit &&
      (event.buttons & 1) &&
      this.pointerDownAt &&
      Math.hypot(event.clientX - this.pointerDownAt.x, event.clientY - this.pointerDownAt.y) >=
        CLICK_SLOP_PX
    ) {
      this.orbit = this.pointerDownAt;
      this.pointerDownAt = null;
      this.reportHoverCell(null);
      this.renderer.domElement.style.cursor = "grabbing";
    }
    if (this.orbit) {
      this.reportHoverCell(null);
      const dx = event.clientX - this.orbit.x;
      const dy = event.clientY - this.orbit.y;
      this.orbit.x = event.clientX;
      this.orbit.y = event.clientY;
      this.view = orbitBy(this.view, dx, dy);
      if(this.sceneryPreset()) this.view.pitch = Math.max(Math.PI*.255,this.view.pitch);
      this.viewTouched = true;
      this.applyView();
      return;
    }
    if (this.touches.has(event.pointerId) && !this.drag) {
      this.reportHoverCell(null);
      const down = this.pointerDownAt;
      if (!this.panning && down && Math.hypot(event.clientX - down.x, event.clientY - down.y) < TAP_SLOP_PX) return;
      this.panning = true;
      const before = [...this.touches.values()].slice(0, 2);
      this.touches.set(event.pointerId, { clientX: event.clientX, clientY: event.clientY });
      this.moveTouches(before, [...this.touches.values()].slice(0, 2));
      return;
    }
    if (!this.drag) {
      if (event.pointerType === "mouse" && this.props.onHoverSquare) {
        this.setPointer(event);
        this.reportHoverCell(this.pickCell());
      }
      return;
    }
    const mini = this.minis.get(this.drag.id);
    if (!mini) return;
    const moved = Math.hypot(event.clientX - this.drag.startX, event.clientY - this.drag.startY);
    if (!this.drag.active && moved < slopFor(event)) return;
    this.drag.active = true;
    this.setPointer(event);
    const picked = this.pickCell();
    const point = this.groundPoint();
    if (!point && !picked) return;
    const hoverCell = picked ?? this.worldToCell(point!);
    this.reportHoverCell(hoverCell);
    const liftY = surfaceWorldY(this.props.combat.map, hoverCell) + 0.35;
    if (picked) {
      const world = this.cellToWorld(picked);
      mini.root.position.set(world.x, liftY, world.z);
    } else {
      mini.root.position.set(point!.x, liftY, point!.z);
    }
    mini.root.scale.setScalar(1.08);
    this.renderer.domElement.style.cursor = "grabbing";
  };

  private onPointerUp = (event: PointerEvent): void => {
    this.touches.delete(event.pointerId);
    if (this.panning) {
      this.pointerDownAt = null;
      this.panning = this.touches.size > 0;
      return;
    }
    this.setPointer(event);
    const canvas = this.renderer.domElement;
    canvas.style.cursor = "";
    if (this.orbit || this.mousePan) {
      this.orbit = null; this.mousePan=null; this.pointerDownAt=null;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      return;
    }
    if (this.drag) {
      const drag = this.drag;
      this.drag = null;
      const mini = this.minis.get(drag.id);
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      if (mini) {
        mini.root.scale.setScalar(1);
        if (drag.active) {
          const cell = this.worldToCell(mini.root.position);
          const accepted = this.props.onDropToken
            ? this.props.onDropToken(drag.id, cell)
            : this.props.onDrop(cell);
          const combatant = this.props.combat.combatants.find((c) => c.id === drag.id);
          if (!accepted && combatant) {
            const from = mini.root.position.clone();
            const to = this.cellToWorld(combatant.position);
            void this.tween(220, (t) => {
              mini.root.position.lerpVectors(from, to, easeOut(t));
            });
          } else {
            mini.root.position.y = surfaceWorldY(this.props.combat.map, cell);
          }
          this.pointerDownAt = null;
          return;
        }
        const combatant = this.props.combat.combatants.find((c) => c.id === drag.id);
        if (combatant) mini.root.position.copy(this.cellToWorld(combatant.position));
      }
    }
    const down = this.pointerDownAt;
    this.pointerDownAt = null;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > slopFor(event)) return;
    const markerId = this.pickMarker();
    if (markerId && this.props.onClickMarker) {
      this.props.onClickMarker(markerId);
      return;
    }
    const id = this.pickMini();
    if (id) {
      this.props.onToken(id);
      return;
    }
    const cell = this.pickCell();
    if (cell) this.props.onSquare(cell);
  };

  private pickMarker(): string | null {
    if (this.markerGroup.children.length === 0) return null;
    const hits = this.raycaster.intersectObjects(this.markerGroup.children, true);
    for (const hit of hits) {
      const id = hit.object.userData.markerId as string | undefined;
      if (id) return id;
    }
    return null;
  }

  private onPointerLeave = (): void => {
    this.reportHoverCell(null);
  };

  private onPointerCancel = (event: PointerEvent): void => {
    this.touches.delete(event.pointerId);
    this.panning = this.touches.size > 0;
    this.cancelDrag();
    this.reportHoverCell(null);
    this.orbit = null;
    this.mousePan = null;
    this.pointerDownAt = null;
    this.renderer.domElement.style.cursor = "";
  };

  private onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    this.view = zoomBy(this.view, event.deltaY);
    this.viewTouched = true;
    this.applyView();
  };

  private onContextMenu = (event: Event): void => {
    event.preventDefault();
  };
}

function figureWeaponId(combatant: Combatant): string | undefined {
  const id = combatant.weaponItemId ?? combatant.attacks[0]?.id;
  return getCatalogItem(id)?.baseId ?? id;
}

export function figureLoadoutKey(combatant: Combatant): string {
  const formKey = combatant.activeTransformation
    ? `${combatant.activeTransformation.formId}@${combatant.activeTransformation.formRevision}`
    : "base";
  const companionKey = combatant.companionMeta
    ? `companion:${combatant.companionMeta.companionId}`
    : "self";
  return `${combatantVisualMiniId(combatant) ?? ""}:${combatant.size}:${formKey}:${companionKey}:${figureWeaponId(combatant) ?? ""}:${combatant.shieldBonus > 0 ? 1 : 0}`;
}
