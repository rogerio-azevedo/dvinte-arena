import * as THREE from "three";
import { MOVE_STEP_MS } from "@/lib/game/move-animation";
import type { AttackFx } from "@/lib/game/attack-fx";
import { publicAc } from "@/lib/rules/combat/engine";
import type { CombatState, Combatant, Condition, Position } from "@/lib/rules/types";
import {
  TEAM_COLORS,
  disposeObject,
  loadFigure,
  ringTexture,
  statusTexture,
  textTexture,
} from "./figure";
import { baseRadius, sizeScale } from "./manifest";

export interface BoardSceneProps {
  combat: CombatState;
  selectedId?: string;
  currentId?: string;
  highlights: Position[];
  canDragCurrent: boolean;
  fx: AttackFx[];
  onSquare: (pos: Position) => void;
  onToken: (id: string) => void;
  onDrop: (pos: Position) => boolean;
  onAnimatingChange?: (animating: boolean) => void;
  onFxDone?: () => void;
}

interface Tween {
  elapsed: number;
  duration: number;
  update: (t: number) => void;
  resolve: () => void;
}

interface Mini {
  id: string;
  root: THREE.Group;
  figure: THREE.Group;
  base: THREE.Mesh;
  ring: THREE.Mesh;
  turnRing: THREE.Mesh;
  status: THREE.Sprite;
  radius: number;
  height: number;
  ringKey: string;
  statusKey: string;
  fallen: boolean;
  flash: number;
  flashMaterials: THREE.MeshStandardMaterial[];
}

const CONDITION_LABELS: Partial<Record<Condition, string>> = {
  dead: "MORTO",
  dying: "MORRENDO",
  unconscious: "INCONSCIENTE",
  sleeping: "DORMINDO",
  dazed: "ATURDIDO",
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
  "dazed",
  "prone",
  "entangled",
  "stable",
  "disabled",
  "total-defense",
];

const BASE_HEIGHT = 0.08;
const CAMERA_DIR = new THREE.Vector3(0, 0.78, 0.63).normalize();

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
  return c.hp <= -10 || c.conditions.includes("dead");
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
  private highlightGroup = new THREE.Group();
  private fxGroup = new THREE.Group();
  private cellMeshes: THREE.Mesh[] = [];
  private mapKey = "";
  private highlightKey = "";
  private tweens: Tween[] = [];
  private frame = 0;
  private lastTime = 0;
  private disposed = false;
  private reducedMotion = false;
  private cameraBase = new THREE.Vector3();
  private cameraTarget = new THREE.Vector3();
  private shake = 0;
  private lastMoveKey = "";
  private moving: { id: string; path: Position[]; index: number; elapsed: number } | null = null;
  private fxQueue: AttackFx[] = [];
  private fxRunning = false;
  private animatingFlag = false;
  private drag: { id: string; startX: number; startY: number; active: boolean } | null = null;
  private pointerDownAt: { x: number; y: number } | null = null;
  private resizeObserver: ResizeObserver;
  private textureLoader = new THREE.TextureLoader();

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
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.touchAction = "none";
    this.renderer.domElement.style.borderRadius = "12px";
    mount.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
    this.scene.add(this.boardGroup, this.highlightGroup, this.fxGroup);

    this.scene.add(new THREE.AmbientLight(0xf3e9dc, 0.75));
    this.scene.add(new THREE.HemisphereLight(0xfff4e0, 0x3a2a1c, 0.5));
    const key = new THREE.DirectionalLight(0xfff1dc, 1.6);
    key.position.set(-6, 14, 8);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 60;
    key.shadow.camera.left = -14;
    key.shadow.camera.right = 14;
    key.shadow.camera.top = 14;
    key.shadow.camera.bottom = -14;
    key.shadow.bias = -0.0005;
    this.scene.add(key);

    const canvas = this.renderer.domElement;
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerCancel);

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

    const mapKey = `${combat.map.width}x${combat.map.height}|${combat.map.walls.join(";")}|${combat.map.background ?? ""}`;
    if (mapKey !== this.mapKey) {
      this.mapKey = mapKey;
      this.buildBoard();
      this.resize();
    }
    const highlightKey = this.props.highlights.map((p) => `${p.x},${p.y}`).join("|");
    if (highlightKey !== this.highlightKey) {
      this.highlightKey = highlightKey;
      this.syncHighlights();
    }

    const moveKey = combat.lastMove
      ? `${combat.log.length}|${combat.lastMove.actorId}|${combat.lastMove.path.map((p) => `${p.x},${p.y}`).join(">")}`
      : "";
    const incomingMove =
      moveKey && moveKey !== this.lastMoveKey && previous.combat !== combat
        ? combat.lastMove!
        : null;
    this.syncMinis(incomingMove?.actorId);
    if (incomingMove) {
      this.lastMoveKey = moveKey;
      this.startMove(incomingMove.actorId, incomingMove.path);
    } else if (!moveKey) {
      this.lastMoveKey = "";
    }

    if (props.fx.length > previous.fx.length || (props.fx.length > 0 && previous.fx.length === 0)) {
      for (const fx of props.fx.slice(Math.max(0, previous.fx.length))) this.fxQueue.push(fx);
      void this.runFxQueue();
    }
    this.reportAnimating();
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
    for (const tween of this.tweens) tween.resolve();
    this.tweens = [];
    for (const mini of this.minis.values()) disposeObject(mini.root);
    this.minis.clear();
    disposeObject(this.boardGroup);
    disposeObject(this.highlightGroup);
    disposeObject(this.fxGroup);
    this.renderer.dispose();
    if (canvas.parentNode === this.mount) this.mount.removeChild(canvas);
    if (this.animatingFlag) this.props.onAnimatingChange?.(false);
  }

  private cellToWorld(pos: Position): THREE.Vector3 {
    const { width, height } = this.props.combat.map;
    return new THREE.Vector3(pos.x + 0.5 - width / 2, 0, pos.y + 0.5 - height / 2);
  }

  private worldToCell(point: THREE.Vector3): Position {
    const { width, height } = this.props.combat.map;
    return {
      x: Math.floor(point.x + width / 2),
      y: Math.floor(point.z + height / 2),
    };
  }

  private buildBoard(): void {
    disposeObject(this.boardGroup);
    this.boardGroup.clear();
    this.cellMeshes = [];
    const { width, height, walls, background } = this.props.combat.map;

    const floorMaterial = new THREE.MeshStandardMaterial({ color: 0x2a1f16, roughness: 0.95 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, height), floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.boardGroup.add(floor);
    if (background) {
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

    const gridPoints: number[] = [];
    for (let x = 0; x <= width; x++) {
      gridPoints.push(x - width / 2, 0.01, -height / 2, x - width / 2, 0.01, height / 2);
    }
    for (let y = 0; y <= height; y++) {
      gridPoints.push(-width / 2, 0.01, y - height / 2, width / 2, 0.01, y - height / 2);
    }
    const gridGeometry = new THREE.BufferGeometry();
    gridGeometry.setAttribute("position", new THREE.Float32BufferAttribute(gridPoints, 3));
    const grid = new THREE.LineSegments(
      gridGeometry,
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28 }),
    );
    this.boardGroup.add(grid);

    const cellGeometry = new THREE.PlaneGeometry(1, 1);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const cell = new THREE.Mesh(
          cellGeometry,
          new THREE.MeshBasicMaterial({ visible: false }),
        );
        cell.rotation.x = -Math.PI / 2;
        cell.position.copy(this.cellToWorld({ x, y })).setY(0.005);
        cell.userData.cell = { x, y };
        this.cellMeshes.push(cell);
        this.boardGroup.add(cell);
      }
    }

    const wallSet = new Set(walls);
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
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.boardGroup.add(wall);
    }

    const rim = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.4, 0.12, height + 0.4),
      new THREE.MeshStandardMaterial({ color: 0x1a120e, roughness: 0.8 }),
    );
    rim.position.y = -0.07;
    rim.receiveShadow = true;
    this.boardGroup.add(rim);
  }

  private syncHighlights(): void {
    disposeObject(this.highlightGroup);
    this.highlightGroup.clear();
    const geometry = new THREE.PlaneGeometry(0.92, 0.92);
    for (const pos of this.props.highlights) {
      const plane = new THREE.Mesh(
        geometry,
        new THREE.MeshBasicMaterial({
          color: 0x4f8a3c,
          transparent: true,
          opacity: 0.5,
          depthWrite: false,
        }),
      );
      plane.rotation.x = -Math.PI / 2;
      plane.position.copy(this.cellToWorld(pos)).setY(0.015);
      this.highlightGroup.add(plane);
    }
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geometry),
      new THREE.LineBasicMaterial({ color: 0x9fd67f }),
    );
    for (const pos of this.props.highlights) {
      const line = edges.clone();
      line.rotation.x = -Math.PI / 2;
      line.position.copy(this.cellToWorld(pos)).setY(0.017);
      this.highlightGroup.add(line);
    }
    edges.geometry.dispose();
    (edges.material as THREE.Material).dispose();
  }

  private syncMinis(skipId?: string): void {
    const { combat, currentId, selectedId } = this.props;
    const pendingKill = new Set(
      [...this.fxQueue, ...this.props.fx].filter((fx) => fx.killed).map((fx) => fx.targetId),
    );
    const visible = combat.combatants.filter(
      (c) => !isGone(c) || pendingKill.has(c.id) || this.minis.get(c.id)?.fallen,
    );
    const visibleIds = new Set(visible.map((c) => c.id));

    for (const [id, mini] of this.minis) {
      if (!visibleIds.has(id)) {
        this.scene.remove(mini.root);
        disposeObject(mini.root);
        this.minis.delete(id);
      }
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
        mini.root.position.copy(this.cellToWorld(combatant.position));
      }
      this.refreshMini(mini, combatant, currentId === combatant.id, selectedId === combatant.id);
    }
  }

  private createMini(combatant: Combatant): Mini {
    const radius = baseRadius(combatant.size);
    const height = sizeScale(combatant.size);
    const root = new THREE.Group();
    root.userData.combatantId = combatant.id;
    const colors = TEAM_COLORS[combatant.team];

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius * 1.04, BASE_HEIGHT, 40),
      new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.35, metalness: 0.1 }),
    );
    base.position.y = BASE_HEIGHT / 2;
    base.castShadow = true;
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

    const figure = new THREE.Group();
    figure.position.y = BASE_HEIGHT;

    const status = new THREE.Sprite(
      new THREE.SpriteMaterial({ transparent: true, depthTest: false }),
    );
    status.scale.set(1.3, 0.49, 1);
    status.position.y = BASE_HEIGHT + height + 0.3;
    status.renderOrder = 5;

    root.add(base, ring, turnRing, figure, status);
    root.traverse((child) => {
      child.userData.combatantId = combatant.id;
    });

    const mini: Mini = {
      id: combatant.id,
      root,
      figure,
      base,
      ring,
      turnRing,
      status,
      radius,
      height,
      ringKey: "",
      statusKey: "",
      fallen: false,
      flash: 0,
      flashMaterials: [],
    };

    void loadFigure(
      combatant.miniId,
      combatant.team,
      combatant.name.slice(0, 2).toUpperCase(),
      height,
    ).then((loaded) => {
      if (this.disposed || this.minis.get(combatant.id) !== mini) {
        disposeObject(loaded);
        return;
      }
      figure.add(loaded);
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
    });

    return mini;
  }

  private refreshMini(mini: Mini, combatant: Combatant, isCurrent: boolean, isSelected: boolean): void {
    const pending = this.props.combat.pendingAoo;
    const aoo = pending?.moverId === combatant.id || pending?.reactorId === combatant.id;
    mini.turnRing.visible = isCurrent || isSelected || aoo;
    const ringMaterial = mini.turnRing.material as THREE.MeshStandardMaterial;
    const ringColor = aoo ? 0xf97316 : isCurrent ? 0xf0c36a : 0xf3e6d0;
    ringMaterial.color.set(ringColor);
    ringMaterial.emissive.set(ringColor);

    const label = conditionLabel(combatant);
    const ringKey = `${combatant.team}|${label}`;
    if (ringKey !== mini.ringKey) {
      mini.ringKey = ringKey;
      const material = mini.ring.material as THREE.MeshStandardMaterial;
      material.map?.dispose();
      material.map = ringTexture(label, combatant.team);
      material.needsUpdate = true;
    }

    const showAc = isCurrent || isSelected;
    const statusKey = `${combatant.hp}|${combatant.maxHp}|${showAc ? publicAc(combatant) : ""}`;
    if (statusKey !== mini.statusKey) {
      mini.statusKey = statusKey;
      const material = mini.status.material as THREE.SpriteMaterial;
      material.map?.dispose();
      material.map = statusTexture(combatant);
      material.needsUpdate = true;
    }

    const prone = combatant.conditions.includes("prone") && !mini.fallen;
    if (!this.fxRunning) {
      mini.figure.rotation.x = prone ? -Math.PI / 2.4 : 0;
      mini.figure.position.z = prone ? mini.radius * 0.4 : 0;
    }
  }

  private resize(): void {
    const { width, height } = this.props.combat.map;
    const w = Math.max(this.mount.clientWidth, 320);
    const h = Math.round(Math.min(Math.max(w * 0.72, 360), 760));
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    this.cameraTarget.set(0, 0, 0.3);
    const radius = Math.sqrt((width / 2) ** 2 + (height / 2) ** 2) * 0.92;
    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * this.camera.aspect);
    const distance = radius / Math.sin(Math.min(vFov, hFov) / 2);
    this.cameraBase.copy(this.cameraTarget).addScaledVector(CAMERA_DIR, distance * 0.98);
    this.camera.position.copy(this.cameraBase);
    this.camera.lookAt(this.cameraTarget);
  }

  private tween(duration: number, update: (t: number) => void): Promise<void> {
    if (this.reducedMotion || this.disposed) {
      update(1);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.tweens.push({ elapsed: 0, duration, update, resolve });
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
      this.renderer.domElement.dataset.tickError = error instanceof Error ? error.message : String(error);
    }
    this.frame = requestAnimationFrame(this.tick);
  };

  private stepFrame(time: number): void {
    const dt = Math.min(0.05, (time - this.lastTime) / 1000);
    this.lastTime = time;

    const finished: Tween[] = [];
    for (const tween of this.tweens) {
      tween.elapsed += dt * 1000;
      const t = Math.min(1, tween.elapsed / tween.duration);
      tween.update(t);
      if (t >= 1) finished.push(tween);
    }
    if (finished.length > 0) {
      this.tweens = this.tweens.filter((tween) => !finished.includes(tween));
      for (const tween of finished) tween.resolve();
    }

    this.stepMove(dt);

    for (const mini of this.minis.values()) {
      if (mini.flash > 0) {
        mini.flash = Math.max(0, mini.flash - dt * 3);
        for (const material of mini.flashMaterials) {
          material.emissive.setRGB(mini.flash, 0, 0);
          material.emissiveIntensity = 1;
        }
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

    this.renderer.render(this.scene, this.camera);
  };

  private startMove(id: string, path: Position[]): void {
    const mini = this.minis.get(id);
    if (!mini || path.length < 2) return;
    if (this.reducedMotion) {
      mini.root.position.copy(this.cellToWorld(path[path.length - 1]));
      return;
    }
    mini.root.position.copy(this.cellToWorld(path[0]));
    this.moving = { id, path, index: 1, elapsed: 0 };
    this.reportAnimating();
  }

  private stepMove(dt: number): void {
    const move = this.moving;
    if (!move) return;
    const mini = this.minis.get(move.id);
    if (!mini) {
      this.moving = null;
      this.reportAnimating();
      return;
    }
    move.elapsed += dt * 1000;
    const t = Math.min(1, move.elapsed / MOVE_STEP_MS);
    const from = this.cellToWorld(move.path[move.index - 1]);
    const to = this.cellToWorld(move.path[move.index]);
    mini.root.position.lerpVectors(from, to, easeInOut(t));
    mini.root.position.y = Math.sin(t * Math.PI) * 0.12;
    if (t >= 1) {
      move.index += 1;
      move.elapsed = 0;
      if (move.index >= move.path.length) {
        mini.root.position.copy(to);
        this.moving = null;
        this.syncMinis();
        this.reportAnimating();
      }
    }
  }

  private reportAnimating(): void {
    const animating = Boolean(this.moving) || this.fxRunning || this.fxQueue.length > 0;
    this.renderer.domElement.dataset.anim = JSON.stringify({
      moving: this.moving ? { id: this.moving.id, index: this.moving.index, len: this.moving.path.length, elapsed: Math.round(this.moving.elapsed) } : null,
      fxRunning: this.fxRunning,
      fxQueue: this.fxQueue.length,
      propsFx: this.props.fx.length,
      tweens: this.tweens.length,
    });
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
        await this.wait(MOVE_STEP_MS);
        continue;
      }
      const fx = this.fxQueue.shift()!;
      await this.playFx(fx);
      this.props.onFxDone?.();
    }
    this.fxRunning = false;
    if (!this.disposed) this.syncMinis();
    this.reportAnimating();
  }

  private faceTowards(mini: Mini, target: THREE.Vector3): void {
    const dx = target.x - mini.root.position.x;
    const dz = target.z - mini.root.position.z;
    mini.figure.rotation.y = Math.atan2(dx, dz);
  }

  private async playFx(fx: AttackFx): Promise<void> {
    const target = this.minis.get(fx.targetId);
    const actor = fx.actorId ? this.minis.get(fx.actorId) : undefined;
    if (!target) return;
    const targetCombatant = this.props.combat.combatants.find((c) => c.id === fx.targetId);
    const targetPos = target.root.position.clone();

    if (actor && actor !== target) {
      const actorPos = actor.root.position.clone();
      this.faceTowards(actor, targetPos);
      const ranged = fx.attackKind === "ranged" || fx.attackKind === "ranged-touch";
      if (ranged) {
        await this.playRanged(actor, actorPos, targetPos);
      } else {
        await this.playMelee(actor, actorPos, targetPos, fx.outcome === "crit");
      }
    }

    if (fx.outcome === "miss") {
      this.floatText(targetPos, "Errou", "#c9b8a0", 0.9);
      if (!this.reducedMotion) {
        const side = new THREE.Vector3(1, 0, 0);
        if (actor) side.subVectors(targetPos, actor.root.position).setY(0).normalize().cross(new THREE.Vector3(0, 1, 0));
        const start = target.root.position.clone();
        await this.tween(260, (t) => {
          const k = Math.sin(t * Math.PI) * 0.18;
          target.root.position.copy(start).addScaledVector(side, k);
        });
        target.root.position.copy(start);
      }
      return;
    }

    target.flash = 1;
    const crit = fx.outcome === "crit";
    if (crit) this.shake = 1;
    if (fx.damage !== undefined) {
      this.floatText(targetPos, `${crit ? "Crítico! " : ""}-${fx.damage}`, crit ? "#f0c36a" : "#ff6b5a", crit ? 1.3 : 1);
    }
    if (!this.reducedMotion) {
      const start = target.root.position.clone();
      await this.tween(crit ? 420 : 300, (t) => {
        const k = Math.sin(t * Math.PI * 6) * (1 - t) * (crit ? 0.14 : 0.09);
        target.root.position.set(start.x + k, start.y, start.z);
      });
      target.root.position.copy(start);
    } else {
      await this.wait(300);
    }

    if (fx.killed && targetCombatant) {
      await this.fall(target);
    }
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
    const hop = crit ? 0.45 : 0.28;

    await this.tween(140, (t) => {
      actor.figure.rotation.x = -0.25 * easeOut(t);
    });
    await this.tween(crit ? 260 : 200, (t) => {
      const k = easeOut(t);
      actor.root.position.lerpVectors(actorPos, peak, k);
      actor.root.position.y = Math.sin(t * Math.PI) * hop;
      actor.figure.rotation.x = -0.25 + 0.5 * k;
    });
    this.slashArc(peak.clone().addScaledVector(dir, actor.radius + 0.15), dir, crit);
    await this.tween(220, (t) => {
      const k = easeInOut(t);
      actor.root.position.lerpVectors(peak, actorPos, k);
      actor.root.position.y = Math.sin(t * Math.PI) * hop * 0.5;
      actor.figure.rotation.x = 0.25 * (1 - k);
    });
    actor.root.position.copy(actorPos);
    actor.figure.rotation.x = 0;
  }

  private async playRanged(actor: Mini, actorPos: THREE.Vector3, targetPos: THREE.Vector3): Promise<void> {
    const dir = targetPos.clone().sub(actorPos).setY(0).normalize();
    await this.tween(120, (t) => {
      actor.root.position.copy(actorPos).addScaledVector(dir, -0.12 * Math.sin(t * Math.PI));
      actor.figure.rotation.x = -0.15 * Math.sin(t * Math.PI);
    });
    actor.root.position.copy(actorPos);
    actor.figure.rotation.x = 0;

    const projectile = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 0.5, 6),
      new THREE.MeshStandardMaterial({ color: 0xd9c7a3, roughness: 0.6 }),
    );
    const from = actorPos.clone().addScaledVector(dir, actor.radius).setY(actor.height * 0.7);
    const to = targetPos.clone().setY(0.5);
    projectile.position.copy(from);
    this.fxGroup.add(projectile);
    await this.tween(Math.min(600, 180 + from.distanceTo(to) * 40), (t) => {
      projectile.position.lerpVectors(from, to, t);
      projectile.position.y += Math.sin(t * Math.PI) * 0.6;
      const next = from.clone().lerp(to, Math.min(1, t + 0.05));
      next.y += Math.sin(Math.min(1, t + 0.05) * Math.PI) * 0.6;
      projectile.lookAt(next);
      projectile.rotateX(Math.PI / 2);
    });
    this.fxGroup.remove(projectile);
    disposeObject(projectile);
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
    arc.position.copy(center).setY(0.55);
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
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: textTexture(text, color), transparent: true, depthTest: false }),
    );
    sprite.scale.set(1.2 * scale, 0.6 * scale, 1);
    sprite.position.copy(at).setY(1.2);
    sprite.renderOrder = 10;
    this.fxGroup.add(sprite);
    const duration = this.reducedMotion ? 900 : 1000;
    const start = performance.now();
    const step = () => {
      if (this.disposed) return;
      const t = Math.min(1, (performance.now() - start) / duration);
      sprite.position.y = 1.2 + t * 0.7;
      (sprite.material as THREE.SpriteMaterial).opacity = 1 - t * t;
      if (t < 1) requestAnimationFrame(step);
      else {
        this.fxGroup.remove(sprite);
        disposeObject(sprite);
      }
    };
    requestAnimationFrame(step);
  }

  private async fall(mini: Mini): Promise<void> {
    mini.fallen = true;
    mini.turnRing.visible = false;
    await this.tween(500, (t) => {
      const k = easeOut(t);
      mini.figure.rotation.x = (-Math.PI / 2) * k;
      mini.figure.position.y = BASE_HEIGHT + mini.radius * 0.6 * k;
      mini.figure.position.z = mini.radius * 0.3 * k;
    });
    mini.figure.rotation.x = -Math.PI / 2;
    await this.wait(400);
  }

  private setPointer(event: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }

  private pickMini(): string | null {
    const roots = [...this.minis.values()].map((mini) => mini.root);
    const hits = this.raycaster.intersectObjects(roots, true);
    for (const hit of hits) {
      const id = hit.object.userData.combatantId as string | undefined;
      if (id) return id;
    }
    return null;
  }

  private pickCell(): Position | null {
    const hits = this.raycaster.intersectObjects(this.cellMeshes, false);
    if (hits.length > 0) return hits[0].object.userData.cell as Position;
    return null;
  }

  private groundPoint(): THREE.Vector3 | null {
    const point = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.groundPlane, point) ? point : null;
  }

  private onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    this.setPointer(event);
    this.pointerDownAt = { x: event.clientX, y: event.clientY };
    const id = this.pickMini();
    if (
      id &&
      id === this.props.currentId &&
      this.props.canDragCurrent &&
      !this.fxRunning &&
      !this.moving
    ) {
      this.drag = { id, startX: event.clientX, startY: event.clientY, active: false };
      this.renderer.domElement.setPointerCapture(event.pointerId);
    }
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (!this.drag) return;
    const mini = this.minis.get(this.drag.id);
    if (!mini) return;
    const moved = Math.hypot(event.clientX - this.drag.startX, event.clientY - this.drag.startY);
    if (!this.drag.active && moved < 6) return;
    this.drag.active = true;
    this.setPointer(event);
    const point = this.groundPoint();
    if (!point) return;
    mini.root.position.set(point.x, 0.35, point.z);
    mini.root.scale.setScalar(1.08);
    this.renderer.domElement.style.cursor = "grabbing";
  };

  private onPointerUp = (event: PointerEvent): void => {
    this.setPointer(event);
    const canvas = this.renderer.domElement;
    canvas.style.cursor = "";
    if (this.drag) {
      const drag = this.drag;
      this.drag = null;
      const mini = this.minis.get(drag.id);
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      if (mini) {
        mini.root.scale.setScalar(1);
        if (drag.active) {
          const cell = this.worldToCell(mini.root.position);
          const accepted = this.props.onDrop(cell);
          const combatant = this.props.combat.combatants.find((c) => c.id === drag.id);
          if (!accepted && combatant) {
            const from = mini.root.position.clone();
            const to = this.cellToWorld(combatant.position);
            void this.tween(220, (t) => {
              mini.root.position.lerpVectors(from, to, easeOut(t));
            });
          } else {
            mini.root.position.y = 0;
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
    if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 6) return;
    const id = this.pickMini();
    if (id) {
      this.props.onToken(id);
      return;
    }
    const cell = this.pickCell();
    if (cell) this.props.onSquare(cell);
  };

  private onPointerCancel = (): void => {
    if (this.drag) {
      const mini = this.minis.get(this.drag.id);
      const combatant = this.props.combat.combatants.find((c) => c.id === this.drag!.id);
      if (mini && combatant) {
        mini.root.scale.setScalar(1);
        mini.root.position.copy(this.cellToWorld(combatant.position));
      }
    }
    this.drag = null;
    this.pointerDownAt = null;
  };
}
