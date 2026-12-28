import * as THREE from "three";
import type { DiceStageKind } from "@/lib/game/dice-feed";
import {
  derivePatternColor,
  dieAppearanceSignature,
  resolveDieAppearance,
  type DiceCustomization,
  type DieAppearance,
} from "./styles";
import {
  d4CornerPlacement,
  paintDieMaterials,
  type D4CornerPlacement,
} from "./textures";
import {
  BOARD_DICE_FLOOR_Y,
  DICE_FIXED_DT,
  DICE_MAX_STEPS,
  DICE_STABLE_FRAMES,
  accommodateBoardDie,
  displaysBoardDieResult,
  isRestingOnBoard,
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

export { d4CornerPlacement, type D4CornerPlacement };

export interface BoardDieThrow {
  sides: number;
  value: number;
  kind: DiceStageKind;
  appearance?: DieAppearance | null;
}

export interface BoardDiceState {
  key: string;
  throws: BoardDieThrow[];
  monster?: boolean;
  fading?: boolean;
  customization?: DiceCustomization | null;
}

export interface BoardDiceContext {
  mapWidth: number;
  mapHeight: number;
  obstacles: BoardObstacle[];
  focus: { x: number; z: number };
  yaw: number;
}

const FADE_DURATION_S = 0.3;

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
  value: number;
}

function defaultDieAppearance(kind: DiceStageKind, monster: boolean): DieAppearance {
  const colors =
    monster && (kind === "attack" || kind === "confirm")
      ? PALETTE.monster
      : (PALETTE[kind] ?? PALETTE.attack);
  return {
    diceColor: colors.dice,
    labelColor: colors.label,
    pattern: "solid",
    patternColor: derivePatternColor(colors.dice),
    finish: "matte",
  };
}

export function resolveThrowAppearance(
  item: BoardDieThrow,
  monster: boolean,
  customization?: DiceCustomization | null,
): DieAppearance {
  if (item.appearance) return item.appearance;
  if (!monster && customization) {
    const custom = resolveDieAppearance(customization, item.sides);
    if (custom) return custom;
  }
  return defaultDieAppearance(item.kind, monster);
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

function throwSignature(
  item: BoardDieThrow,
  monster: boolean,
  customization?: DiceCustomization | null,
): string {
  const appearance = resolveThrowAppearance(item, monster, customization);
  return `${monster ? "m" : "p"}:${item.kind}:${item.sides}:${item.value}:${dieAppearanceSignature(appearance)}`;
}

function arraysEqual(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function isPrefix(prefix: string[], full: string[]): boolean {
  return prefix.length < full.length && prefix.every((value, index) => value === full[index]);
}

function expandPercentileThrows(throws: BoardDieThrow[]): BoardDieThrow[] {
  const out: BoardDieThrow[] = [];
  for (const item of throws) {
    if (item.sides === 100) {
      const clamped = Math.max(1, Math.min(100, Math.round(item.value)));
      const tens = clamped === 100 ? 10 : Math.floor(clamped / 10) === 0 ? 10 : Math.floor(clamped / 10);
      const units = clamped % 10 === 0 ? 10 : clamped % 10;
      out.push({ ...item, sides: 10, value: tens });
      out.push({ ...item, sides: 10, value: units });
    } else {
      out.push(item);
    }
  }
  return out;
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
  private readabilityFloor = 0;
  private onSettled?: () => void;
  private obstacles: BoardObstacle[] = [];

  constructor(
    private options: {
      anisotropy?: number;
      reducedMotion?: boolean;
      rng?: () => number;
    } = {},
  ) {
    this.group.name = "board-dice";
  }

  /** Keep dice readable in low light without adding lights or rebuilding a roll.
   * The board supplies its existing key intensity, never a guessed fog state.
   */
  setSceneKeyIntensity(keyIntensity: number): void {
    // Existing scene rigs: bright 1.6, dim/darkvision ~0.56, darkness 0.1.
    // Map colors still modulate the PBR response; the luminance floor is neutral.
    const floor = keyIntensity <= 0.2 ? 0.8 : keyIntensity < 1 ? 0.5 : 0;
    if (this.readabilityFloor === floor) return;
    this.readabilityFloor = floor;
    for (const view of this.views) {
      for (const material of view.materials) material.emissiveIntensity = floor;
    }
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
    this.obstacles = context.obstacles;
    if (!state || state.throws.length === 0) {
      if (this.views.length > 0 || this.session) this.clear();
      return;
    }

    const monster = Boolean(state.monster);
    const customization = state.customization ?? null;
    const expandedThrows = expandPercentileThrows(state.throws);
    const nextSignatures = expandedThrows.map((item) =>
      throwSignature(item, monster, customization),
    );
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
        expandedThrows.slice(this.signatures.length),
        monster,
        customization,
        context,
      );
      this.signatures = nextSignatures;
      return;
    }

    this.playFresh(state.key, expandedThrows, monster, customization, context);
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
          this.finishVisualSettlement();
          this.settled = true;
          this.syncMeshes();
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
    customization: DiceCustomization | null,
    context: BoardDiceContext,
  ): void {
    this.clear();
    const zone = boardDiceZone(context.mapWidth, context.mapHeight);
    const size = boardDieSize(context.mapWidth, context.mapHeight);
    const specs = throws.map((item) => ({ sides: item.sides, value: item.value }));

    const session = createBoardDiceTable(zone, context.obstacles, BOARD_DICE_FLOOR_Y);
    const plan = planBoardDice(session, specs, size, {
      obstacles: context.obstacles,
      focus: context.focus,
      yaw: context.yaw,
      rng: this.options.rng,
    });

    this.session = session;
    this.rollKey = key;
    this.mountViews(throws, monster, customization, plan.added, plan.restingSnapshots);
  }

  private appendThrows(
    nextThrows: BoardDieThrow[],
    monster: boolean,
    customization: DiceCustomization | null,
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

    this.mountViews(nextThrows, monster, customization, plan.added, plan.restingSnapshots);
  }

  private mountViews(
    throws: BoardDieThrow[],
    monster: boolean,
    customization: DiceCustomization | null,
    added: DiceWorld["dice"],
    restingSnapshots: ReturnType<typeof planBoardDice>["restingSnapshots"],
  ): void {
    const anisotropy = this.options.anisotropy ?? 1;
    const reducedMotion = Boolean(this.options.reducedMotion);

    added.forEach((instance, index) => {
      if (reducedMotion) {
        restoreBody(instance.body, restingSnapshots[index]!);
      }
      const appearance = resolveThrowAppearance(throws[index]!, monster, customization);
      const materials = paintDieMaterials(instance.die, appearance, anisotropy, this.readabilityFloor);
      const mesh = new THREE.Mesh(instance.die.geometry, materials);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      copyCannonToMesh(mesh, instance.body);
      this.group.add(mesh);
      this.views.push({ mesh, materials, value: throws[index]!.value });
    });

    this.opacity = 1;
    this.applyOpacity();
    this.stableCount = 0;
    this.elapsedSteps = 0;
    this.accumulator = 0;

    if (reducedMotion) {
      this.finishVisualSettlement();
      this.syncMeshes();
      this.settled = true;
      this.notified = true;
      this.onSettled?.();
    } else {
      this.settled = false;
      this.notified = false;
    }
  }

  private finishVisualSettlement(): void {
    const session = this.session;
    if (!session) return;
    session.dice.forEach((instance, index) => {
      const view = this.views[index];
      if (!view || instance.body.mass === 0) return; // prior attack dice stay anchored
      if (!isRestingOnBoard(instance, session.zone, session.floorY, this.obstacles) ||
          !displaysBoardDieResult(instance, view.value)) {
        // The textual dice result remains authoritative if the board is too
        // congested for any collision-free, readable final pose.
        if (!accommodateBoardDie(session, instance, view.value, this.obstacles)) {
          view.mesh.visible = false;
          instance.body.collisionFilterMask = 0;
        }
      }
      freezeBody(instance.body);
    });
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
