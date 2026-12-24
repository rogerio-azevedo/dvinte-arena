import * as THREE from "three";
import type { DiceStageKind } from "@/lib/game/dice-feed";
import {
  d4FaceCornerLabels,
  dieFaceLabels,
  type DieModel,
} from "./polyhedra";
import {
  BOARD_DICE_FLOOR_Y,
  DICE_FIXED_DT,
  DICE_MAX_STEPS,
  DICE_STABLE_FRAMES,
  boardDiceZone,
  boardDieSize,
  createBoardDiceTable,
  freezeBody,
  isBodyStable,
  planBoardDice,
  restoreBody,
  type BoardObstacle,
  type DiceWorld,
} from "./throw";

export interface BoardDieThrow {
  sides: number;
  value: number;
  kind: DiceStageKind;
}

export interface BoardDiceState {
  key: string;
  throws: BoardDieThrow[];
  monster?: boolean;
  fading?: boolean;
}

export interface BoardDiceContext {
  mapWidth: number;
  mapHeight: number;
  obstacles: BoardObstacle[];
  focus: { x: number; z: number };
  yaw: number;
}

const FADE_DURATION_S = 0.3;
const TEXTURE_SIZE = 256;

const PALETTE: Record<string, { dice: string; label: string }> = {
  attack: { dice: "#f4efe4", label: "#1a120e" },
  confirm: { dice: "#f0c36a", label: "#1a120e" },
  damage: { dice: "#6b1f1f", label: "#f3e6d0" },
  sneak: { dice: "#3b1d5c", label: "#e9d5ff" },
  heal: { dice: "#1d4a32", label: "#d1fae5" },
  monster: { dice: "#3a2a1c", label: "#f0c36a" },
};

interface DieView {
  mesh: THREE.Mesh;
  materials: THREE.MeshStandardMaterial[];
}

function createTextTexture(
  text: string,
  color: string,
  backColor: string,
  anisotropy: number,
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = TEXTURE_SIZE;
  canvas.height = TEXTURE_SIZE;
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = backColor;
    context.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
    context.font = `bold ${Math.round(TEXTURE_SIZE / 3)}pt Arial, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = color;
    context.fillText(text, TEXTURE_SIZE / 2, TEXTURE_SIZE / 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

export interface D4CornerPlacement {
  /** Posição no canvas em pixels (origem no canto superior esquerdo). */
  x: number;
  y: number;
  /** Rotação em radianos (horária no Canvas 2D) para o topo do dígito apontar para o vértice. */
  rotation: number;
}

/**
 * Mapeia o índice de canto `k ∈ {0, 1, 2}` de uma face do tetraedro em `D4_FACES`
 * para a posição e rotação no canvas correspondente ao UV `af + k * (2π/3)` (`af = 7π/6`).
 * - `k = 0` (210°): canto inferior esquerdo → rotação `4π/3` (-120°)
 * - `k = 1` (330°): canto inferior direito → rotação `2π/3` (+120°)
 * - `k = 2` (90°):  topo central → rotação `0`
 */
export function d4CornerPlacement(cornerIndex: number, textureSize = TEXTURE_SIZE): D4CornerPlacement {
  const rotations = [(Math.PI * 4) / 3, (Math.PI * 2) / 3, 0];
  const rotation = rotations[cornerIndex] ?? 0;
  const half = textureSize / 2;
  const offset = textureSize * 0.27;
  return {
    x: half + Math.sin(rotation) * offset,
    y: half - Math.cos(rotation) * offset,
    rotation,
  };
}

function createD4Texture(
  corners: string[],
  color: string,
  backColor: string,
  anisotropy: number,
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = TEXTURE_SIZE;
  canvas.height = TEXTURE_SIZE;
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = backColor;
    context.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
    context.fillStyle = color;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = `bold ${Math.round(TEXTURE_SIZE / 5.5)}pt Arial, sans-serif`;
    const half = TEXTURE_SIZE / 2;
    const offset = TEXTURE_SIZE * 0.27;
    corners.forEach((text, index) => {
      const { rotation } = d4CornerPlacement(index, TEXTURE_SIZE);
      context.save();
      context.translate(half, half);
      context.rotate(rotation);
      context.fillText(text, 0, -offset);
      context.restore();
    });
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

function dieColors(kind: DiceStageKind, monster: boolean): { dice: string; label: string } {
  if (monster && (kind === "attack" || kind === "confirm")) return PALETTE.monster;
  return PALETTE[kind] ?? PALETTE.attack;
}

function paintDie(
  die: DieModel,
  colors: { dice: string; label: string },
  anisotropy: number,
): THREE.MeshStandardMaterial[] {
  const makeMaterial = (map: THREE.CanvasTexture | null) =>
    new THREE.MeshStandardMaterial({
      color: map ? 0xffffff : colors.dice,
      roughness: 0.56,
      metalness: 0.04,
      flatShading: true,
      map,
    });

  if (die.read === "vertex") {
    const corners = d4FaceCornerLabels(die);
    return [
      makeMaterial(createTextTexture(" ", colors.label, colors.dice, anisotropy)),
      ...corners.map((label) =>
        makeMaterial(createD4Texture(label, colors.label, colors.dice, anisotropy)),
      ),
    ];
  }
  return dieFaceLabels(die).map((text) =>
    makeMaterial(createTextTexture(text, colors.label, colors.dice, anisotropy)),
  );
}

function copyCannonToMesh(
  mesh: THREE.Mesh,
  body: {
    position: { x: number; y: number; z: number };
    quaternion: { x: number; y: number; z: number; w: number };
  },
) {
  mesh.position.set(body.position.x, body.position.y, body.position.z);
  mesh.quaternion.set(
    body.quaternion.x,
    body.quaternion.y,
    body.quaternion.z,
    body.quaternion.w,
  );
}

function throwSignature(item: BoardDieThrow, monster: boolean): string {
  return `${monster ? "m" : "p"}:${item.kind}:${item.sides}:${item.value}`;
}

function arraysEqual(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function isPrefix(prefix: string[], full: string[]): boolean {
  return prefix.length < full.length && prefix.every((value, index) => value === full[index]);
}

export class BoardDice {
  readonly group = new THREE.Group();
  private session: DiceWorld | null = null;
  private views: DieView[] = [];
  private rollKey = "";
  private signatures: string[] = [];
  private settled = true;
  private stableCount = 0;
  private elapsedSteps = 0;
  private accumulator = 0;
  private notified = true;
  private fading = false;
  private opacity = 1;
  private onSettled?: () => void;

  constructor(
    private options: {
      anisotropy?: number;
      reducedMotion?: boolean;
      rng?: () => number;
    } = {},
  ) {
    this.group.name = "board-dice";
  }

  get meshes(): readonly THREE.Mesh[] {
    return this.views.map((view) => view.mesh);
  }

  get isSettled(): boolean {
    return this.settled;
  }

  sync(
    state: BoardDiceState | undefined,
    context: BoardDiceContext,
    onSettled?: () => void,
  ): void {
    this.onSettled = onSettled;
    if (!state || state.throws.length === 0) {
      if (this.views.length > 0 || this.session) this.clear();
      return;
    }

    const monster = Boolean(state.monster);
    const nextSignatures = state.throws.map((item) => throwSignature(item, monster));
    this.fading = Boolean(state.fading);

    if (this.rollKey === state.key && arraysEqual(this.signatures, nextSignatures)) {
      return;
    }

    const canAppend =
      this.rollKey === state.key &&
      state.key !== "" &&
      this.session !== null &&
      this.settled &&
      isPrefix(this.signatures, nextSignatures);

    if (canAppend && this.session) {
      this.appendThrows(
        state.throws.slice(this.signatures.length),
        monster,
        context,
      );
      this.signatures = nextSignatures;
      return;
    }

    this.playFresh(state.key, state.throws, monster, context);
    this.signatures = nextSignatures;
  }

  clear(): void {
    for (const view of this.views) {
      this.group.remove(view.mesh);
      view.mesh.geometry.dispose();
      for (const material of view.materials) {
        material.map?.dispose();
        material.dispose();
      }
    }
    this.views = [];
    this.session = null;
    this.rollKey = "";
    this.signatures = [];
    this.settled = true;
    this.stableCount = 0;
    this.elapsedSteps = 0;
    this.accumulator = 0;
    this.notified = true;
    this.fading = false;
    this.opacity = 1;
  }

  step(dt: number): void {
    if (this.session && !this.settled) {
      this.accumulator += Math.min(Math.max(dt, 0), 0.1);
      while (this.accumulator >= DICE_FIXED_DT && !this.settled) {
        this.accumulator -= DICE_FIXED_DT;
        this.session.world.step(DICE_FIXED_DT);
        this.elapsedSteps += 1;
        const stable = this.session.dice.every((instance) => isBodyStable(instance.body));
        this.stableCount = stable ? this.stableCount + 1 : 0;
        if (this.stableCount >= DICE_STABLE_FRAMES || this.elapsedSteps >= DICE_MAX_STEPS) {
          this.settled = true;
          if (!this.notified) {
            this.notified = true;
            this.onSettled?.();
          }
        }
      }
      this.syncMeshes();
    }

    if (this.views.length > 0) {
      const target = this.fading ? 0 : 1;
      if (this.opacity !== target) {
        const delta = Math.max(dt, 0) / FADE_DURATION_S;
        this.opacity =
          target < this.opacity
            ? Math.max(0, this.opacity - delta)
            : Math.min(1, this.opacity + delta);
        this.applyOpacity();
      }
    }
  }

  dispose(): void {
    this.clear();
  }

  private playFresh(
    key: string,
    throws: BoardDieThrow[],
    monster: boolean,
    context: BoardDiceContext,
  ): void {
    this.clear();
    const zone = boardDiceZone(context.mapWidth, context.mapHeight);
    const size = boardDieSize(context.mapWidth, context.mapHeight);
    const specs = throws.map((item) => ({ sides: item.sides, value: item.value }));

    let session = createBoardDiceTable(zone, context.obstacles, BOARD_DICE_FLOOR_Y);
    let plan = planBoardDice(session, specs, size, {
      obstacles: context.obstacles,
      focus: context.focus,
      yaw: context.yaw,
      rng: this.options.rng,
    });

    if (!plan.clean && context.obstacles.some((obs) => obs.kind === "mini")) {
      const wallsOnly = context.obstacles.filter((obs) => obs.kind === "wall");
      const fallbackSession = createBoardDiceTable(zone, wallsOnly, BOARD_DICE_FLOOR_Y);
      const fallbackPlan = planBoardDice(fallbackSession, specs, size, {
        obstacles: wallsOnly,
        focus: context.focus,
        yaw: context.yaw,
        rng: this.options.rng,
      });
      if (fallbackPlan.clean) {
        for (const item of session.dice) item.die.geometry.dispose();
        session = fallbackSession;
        plan = fallbackPlan;
      } else {
        for (const item of fallbackSession.dice) item.die.geometry.dispose();
      }
    }

    this.session = session;
    this.rollKey = key;
    this.mountViews(throws, monster, plan.added, plan.restingSnapshots);
  }

  private appendThrows(
    nextThrows: BoardDieThrow[],
    monster: boolean,
    context: BoardDiceContext,
  ): void {
    const session = this.session;
    if (!session || nextThrows.length === 0) return;

    for (const instance of session.dice) {
      freezeBody(instance.body);
    }

    const size = boardDieSize(context.mapWidth, context.mapHeight);
    const specs = nextThrows.map((item) => ({ sides: item.sides, value: item.value }));
    const plan = planBoardDice(session, specs, size, {
      obstacles: context.obstacles,
      focus: context.focus,
      yaw: context.yaw,
      rng: this.options.rng,
    });

    this.mountViews(nextThrows, monster, plan.added, plan.restingSnapshots);
  }

  private mountViews(
    throws: BoardDieThrow[],
    monster: boolean,
    added: DiceWorld["dice"],
    restingSnapshots: ReturnType<typeof planBoardDice>["restingSnapshots"],
  ): void {
    const anisotropy = this.options.anisotropy ?? 1;
    const reducedMotion = Boolean(this.options.reducedMotion);

    added.forEach((instance, index) => {
      if (reducedMotion) {
        restoreBody(instance.body, restingSnapshots[index]!);
      }
      const colors = dieColors(throws[index]!.kind, monster);
      const materials = paintDie(instance.die, colors, anisotropy);
      const mesh = new THREE.Mesh(instance.die.geometry, materials);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      copyCannonToMesh(mesh, instance.body);
      this.group.add(mesh);
      this.views.push({ mesh, materials });
    });

    this.opacity = 1;
    this.applyOpacity();
    this.stableCount = 0;
    this.elapsedSteps = 0;
    this.accumulator = 0;

    if (reducedMotion) {
      this.settled = true;
      this.notified = true;
      this.onSettled?.();
    } else {
      this.settled = false;
      this.notified = false;
    }
  }

  private syncMeshes(): void {
    if (!this.session) return;
    this.views.forEach((view, index) => {
      const body = this.session?.dice[index]?.body;
      if (body) copyCannonToMesh(view.mesh, body);
    });
  }

  private applyOpacity(): void {
    const transparent = this.opacity < 0.999;
    for (const view of this.views) {
      view.mesh.castShadow = this.opacity > 0.35;
      for (const material of view.materials) {
        if (material.transparent !== transparent) {
          material.transparent = transparent;
          material.needsUpdate = true;
        }
        material.opacity = this.opacity;
      }
    }
  }
}
