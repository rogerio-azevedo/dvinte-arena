/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { CAMPAIGN_VALDORIA } from "@/lib/campaign/valdoria";
import { CELL_VISION_CODE, type ViewerVisionProjection } from "@/lib/rules/vision";
import { createDieModel } from "./polyhedra";
import { paintDieMaterials } from "./textures";
import { DICE_PRESETS, DIE_FINISH_META } from "./styles";
import type { CombatState, Position } from "@/lib/rules/types";

vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  class Renderer {
    domElement = document.createElement("canvas");
    shadowMap = { enabled: false, type: 0 };
    capabilities = { getMaxAnisotropy: () => 4 };
    constructor() {
      const c = this.domElement;
      const capture = new Set<number>();
      Object.defineProperty(c, "clientWidth", { value: 1200 });
      Object.defineProperty(c, "clientHeight", { value: 750 });
      c.getBoundingClientRect = () => ({
        x: 0,
        y: 0,
        left: 0,
        right: 1200,
        top: 0,
        bottom: 750,
        width: 1200,
        height: 750,
        toJSON: () => ({}),
      });
      c.setPointerCapture = (id) => {
        capture.add(id);
      };
      c.releasePointerCapture = (id) => {
        capture.delete(id);
      };
      c.hasPointerCapture = (id) => capture.has(id);
    }
    setPixelRatio() {}
    setClearColor() {}
    setSize() {}
    render() {}
    dispose() {}
  }
  return { ...actual, WebGLRenderer: Renderer };
});

vi.mock("@/lib/minis/caravan-scenery", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/minis/caravan-scenery")>();
  return { ...actual, buildCaravanScenery: vi.fn(async () => {}) };
});

import { BoardScene, isPermanentlyDead, type BoardSceneProps } from "@/lib/minis/board-scene";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { BoardDice } from "./board-dice";
import { BOARD_DICE_FLOOR_Y, DICE_MAX_STEPS, displaysBoardDieResult, isDieFlatOnFloor, type DiceWorld } from "./throw";

type InspectBoard = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  boardDice: BoardDice;
  stepFrame: (time: number) => void;
  lastTime: number;
};

let mount: HTMLDivElement;
let board: BoardScene;
let canvas: HTMLCanvasElement;
let inspect: InspectBoard;
let onDiceSettled: ReturnType<typeof vi.fn<() => void>>;
let baseProps: BoardSceneProps;

function pointer(
  type: string,
  x: number,
  y: number,
  { id = 1, kind = "mouse", button = 0, buttons = 1 } = {},
) {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(e, { clientX: x, clientY: y, pointerType: kind, pointerId: id, button, buttons });
  canvas.dispatchEvent(e);
}

function advanceFrames(count: number, stepMs = 1000 / 60) {
  for (let i = 0; i < count; i++) {
    inspect.stepFrame(inspect.lastTime + stepMs);
  }
}

function projectToScreen(world: THREE.Vector3, camera: THREE.PerspectiveCamera) {
  camera.updateMatrixWorld();
  const p = world.clone().project(camera);
  return {
    x: ((p.x + 1) / 2) * 1200,
    y: ((1 - p.y) / 2) * 750,
  };
}

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

  mount = document.createElement("div");
  document.body.append(mount);
  Object.defineProperty(mount, "clientWidth", { value: 1200 });
  Object.defineProperty(mount, "clientHeight", { value: 750 });

  onDiceSettled = vi.fn<() => void>();
  baseProps = {
    combat: {
      map: CAMPAIGN_VALDORIA.chapters[0]!.encounter!.map,
      combatants: [],
    } as unknown as CombatState,
    scenePreset: "valdoria-caravan",
    highlights: [],
    canDragCurrent: false,
    fx: [],
    dice: { key: "", throws: [] },
    onSquare: vi.fn<(pos: Position) => void>(),
    onToken: vi.fn<(id: string) => void>(),
    onDrop: () => false,
    onDiceSettled,
  };

  board = new BoardScene(mount, baseProps);
  canvas = mount.querySelector("canvas")!;
  inspect = board as unknown as InspectBoard;
});

afterEach(() => {
  board?.dispose();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("BoardScene integrated 3D dice geometry", () => {
  it("renders dice inside the board's own 3D scene and settles them inside the 16x12 board plane", () => {
    expect(mount.querySelectorAll("canvas")).toHaveLength(1);

    board.update({
      ...baseProps,
      dice: {
        key: "b1",
        throws: [{ sides: 20, value: 16, kind: "attack" }],
        monster: false,
        fading: false,
      },
    });

    expect(inspect.boardDice.meshes).toHaveLength(1);
    const dieMesh = inspect.boardDice.meshes[0]!;
    expect(inspect.scene.getObjectById(dieMesh.id)).toBe(dieMesh);

    advanceFrames(240);
    expect(inspect.boardDice.isSettled).toBe(true);
    expect(onDiceSettled).toHaveBeenCalledTimes(1);

    // Strictly inside the 16x12 board ([-8, 8] x [-6, 6]) and resting on the board floor
    expect(dieMesh.position.x).toBeGreaterThan(-8);
    expect(dieMesh.position.x).toBeLessThan(8);
    expect(dieMesh.position.z).toBeGreaterThan(-6);
    expect(dieMesh.position.z).toBeLessThan(6);
    expect(dieMesh.position.y).toBeGreaterThan(BOARD_DICE_FLOOR_Y);
    expect(dieMesh.position.y).toBeLessThan(1.0);
  });

  it("keeps customized dice readable in darkness and dim light without changing scene lights, face result or replay", () => {
    const map = baseProps.combat.map;
    const vision: ViewerVisionProjection = {
      enabled: true, mode: "party", ambientLight: "darkness", width: map.width, height: map.height,
      cells: Array(map.width * map.height).fill(CELL_VISION_CODE["visible-dim"]),
      visibleLightSources: [], observerSummary: {heroId:null, heroName:null, badges:[]},
    };
    const appearance = DICE_PRESETS.find(p=>p.id==="obsidian-magma")!.customization.all;
    const dice = {key:"night-readability",throws:[{sides:20,value:16,kind:"attack" as const,appearance}]};
    board.update({...baseProps, vision, dice});
    advanceFrames(240);
    const mesh = inspect.boardDice.meshes[0]!;
    const materials = mesh.material as THREE.MeshStandardMaterial[];
    expect(materials.every(m=>m.emissiveMap===m.map && m.emissiveIntensity===0.8)).toBe(true);
    expect(materials.every(m=>m.emissive.getHex()===0xffffff && m.roughness===DIE_FINISH_META.gloss.roughness)).toBe(true);
    const lightCount = inspect.scene.children.filter(c=>c instanceof THREE.Light).length;
    const key = inspect.scene.children.find(c=>c instanceof THREE.DirectionalLight) as THREE.DirectionalLight;
    const ambient = inspect.scene.children.find(c=>c instanceof THREE.AmbientLight) as THREE.AmbientLight;
    expect(key.intensity).toBe(0.1);
    expect(ambient.intensity).toBe(0.08);
    const session = (inspect.boardDice as unknown as {session:DiceWorld}).session;
    expect(displaysBoardDieResult(session.dice[0]!,16)).toBe(true);
    const pos = mesh.position.clone();
    board.update({...baseProps, vision:{...vision,ambientLight:"dim"},dice});
    expect(inspect.boardDice.meshes[0]).toBe(mesh);
    expect(materials.every(m=>m.emissiveIntensity===0.5)).toBe(true);
    expect(key.intensity).toBe(0.58);
    expect(ambient.intensity).toBe(0.42);
    board.update({...baseProps,vision:{...vision,ambientLight:"bright"},dice});
    expect(mesh.position.equals(pos)).toBe(true);
    expect(materials.every(m=>m.emissiveIntensity===0)).toBe(true);
    expect(key.intensity).toBe(1.6);
    expect(ambient.intensity).toBe(0.75);
    expect(inspect.scene.children.filter(c=>c instanceof THREE.Light).length).toBe(lightCount);
    expect(displaysBoardDieResult(session.dice[0]!,16)).toBe(true);
    expect(onDiceSettled).toHaveBeenCalledTimes(1);
  });

  it("preserves preview materials and D4 corner textures with the same board emission map",()=>{
    const appearance=DICE_PRESETS.find(p=>p.id==="dragon-scales")!.customization.all;
    const die=createDieModel(4,1.2);
    const preview=paintDieMaterials(die,appearance,1);
    const boardMaterials=paintDieMaterials(die,appearance,1,0.8);
    expect(boardMaterials.length).toBe(preview.length);
    expect(preview.every(m=>m.emissiveMap===null && m.emissive.getHex()===0)).toBe(true);
    expect(boardMaterials.every(m=>m.emissiveMap===m.map && m.flatShading && m.metalness===DIE_FINISH_META.metallic.metalness)).toBe(true);
    for(const material of [...preview,...boardMaterials]){material.map?.dispose();material.dispose();}
    die.geometry.dispose();
  });

  it("repairs a cocked timeout pose before notifying once, preserving the authoritative face", () => {
    board.update({ ...baseProps, dice: { key: "cocked-timeout", throws: [{ sides: 20, value: 17, kind: "attack" }] } });
    const internal = inspect.boardDice as unknown as { session: DiceWorld; elapsedSteps: number };
    const instance = internal.session.dice[0]!;
    instance.body.position.set(0, 2, 0);
    instance.body.quaternion.setFromEuler(0.7, 0.4, 0.2);
    instance.body.velocity.set(0, 0, 0);
    instance.body.angularVelocity.set(0, 0, 0);
    internal.elapsedSteps = DICE_MAX_STEPS - 1;
    advanceFrames(3);
    expect(inspect.boardDice.isSettled).toBe(true);
    expect(onDiceSettled).toHaveBeenCalledTimes(1);
    expect(displaysBoardDieResult(instance, 17)).toBe(true);
    expect(isDieFlatOnFloor(instance, internal.session.floorY)).toBe(true);
    expect(inspect.boardDice.meshes[0]!.visible).toBe(true);
    advanceFrames(60);
    expect(onDiceSettled).toHaveBeenCalledTimes(1);
  });

  it("keeps the die locked to the board geometry when orbiting, panning, zooming, and resetting camera", () => {
    board.update({
      ...baseProps,
      dice: {
        key: "b2",
        throws: [{ sides: 20, value: 16, kind: "attack" }],
      },
    });
    advanceFrames(240);
    expect(inspect.boardDice.isSettled).toBe(true);

    const dieMesh = inspect.boardDice.meshes[0]!;
    const anchoredWorld = dieMesh.position.clone();
    const floorUnderDie = new THREE.Vector3(anchoredWorld.x, BOARD_DICE_FLOOR_Y, anchoredWorld.z);

    const initialDieScreen = projectToScreen(anchoredWorld, inspect.camera);
    const initialFloorScreen = projectToScreen(floorUnderDie, inspect.camera);

    // 1. Orbit the board by dragging the background
    pointer("pointerdown", 600, 375);
    pointer("pointermove", 760, 445);
    pointer("pointerup", 760, 445, { buttons: 0 });
    expect(dieMesh.position.distanceTo(anchoredWorld)).toBe(0);
    const orbitedDieScreen = projectToScreen(dieMesh.position, inspect.camera);
    const orbitedFloorScreen = projectToScreen(floorUnderDie, inspect.camera);
    expect(Math.hypot(orbitedDieScreen.x - initialDieScreen.x, orbitedDieScreen.y - initialDieScreen.y)).toBeGreaterThan(20);
    expect(Math.abs(orbitedDieScreen.x - orbitedFloorScreen.x)).toBeLessThan(25);

    // 2. Pan the board with right-drag
    pointer("pointerdown", 600, 375, { button: 2, buttons: 2 });
    pointer("pointermove", 460, 315, { button: -1, buttons: 2 });
    pointer("pointerup", 460, 315, { button: 2, buttons: 0 });
    expect(dieMesh.position.distanceTo(anchoredWorld)).toBe(0);
    const pannedDieScreen = projectToScreen(dieMesh.position, inspect.camera);
    const pannedFloorScreen = projectToScreen(floorUnderDie, inspect.camera);
    expect(Math.hypot(pannedDieScreen.x - orbitedDieScreen.x, pannedDieScreen.y - orbitedDieScreen.y)).toBeGreaterThan(20);
    expect(Math.abs(pannedDieScreen.x - pannedFloorScreen.x)).toBeLessThan(25);

    // 3. Zoom in with mouse wheel — apparent projected radius grows with board scale
    const measureProjectedSize = () => {
      const a = projectToScreen(dieMesh.position, inspect.camera);
      const b = projectToScreen(
        new THREE.Vector3(dieMesh.position.x + 0.8, dieMesh.position.y, dieMesh.position.z),
        inspect.camera,
      );
      return Math.hypot(b.x - a.x, b.y - a.y);
    };
    const sizeBeforeZoom = measureProjectedSize();
    canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: -350, cancelable: true }));
    expect(dieMesh.position.distanceTo(anchoredWorld)).toBe(0);
    expect(measureProjectedSize()).toBeGreaterThan(sizeBeforeZoom * 1.15);

    // 4. Reset camera ("Centralizar") brings both board and die back together
    board.resetCamera();
    const resetDieScreen = projectToScreen(dieMesh.position, inspect.camera);
    const resetFloorScreen = projectToScreen(floorUnderDie, inspect.camera);
    expect(Math.hypot(resetDieScreen.x - initialDieScreen.x, resetDieScreen.y - initialDieScreen.y)).toBeLessThan(0.5);
    expect(Math.hypot(resetFloorScreen.x - initialFloorScreen.x, resetFloorScreen.y - initialFloorScreen.y)).toBeLessThan(0.5);
  });

  it("keeps the settled attack die anchored on the board while appending a damage die, then fades out cleanly", () => {
    board.update({
      ...baseProps,
      dice: {
        key: "batch-hit",
        throws: [{ sides: 20, value: 18, kind: "attack" }],
      },
    });
    advanceFrames(240);
    expect(inspect.boardDice.meshes).toHaveLength(1);
    const attackPos = inspect.boardDice.meshes[0]!.position.clone();
    const attackQuat = inspect.boardDice.meshes[0]!.quaternion.clone();

    board.update({
      ...baseProps,
      dice: {
        key: "batch-hit",
        throws: [
          { sides: 20, value: 18, kind: "attack" },
          { sides: 8, value: 6, kind: "damage" },
        ],
      },
    });
    expect(inspect.boardDice.meshes).toHaveLength(2);
    advanceFrames(240);
    expect(inspect.boardDice.isSettled).toBe(true);
    expect(onDiceSettled).toHaveBeenCalledTimes(2);
    expect(inspect.boardDice.meshes[0]!.position.distanceTo(attackPos)).toBe(0);
    expect(inspect.boardDice.meshes[0]!.quaternion.angleTo(attackQuat)).toBeLessThan(1e-6);

    // Fade out
    board.update({
      ...baseProps,
      dice: {
        key: "batch-hit",
        throws: [
          { sides: 20, value: 18, kind: "attack" },
          { sides: 8, value: 6, kind: "damage" },
        ],
        fading: true,
      },
    });
    advanceFrames(25);
    const materials = inspect.boardDice.meshes[0]!.material as THREE.MeshStandardMaterial[];
    expect(materials[0]!.opacity).toBe(0);
    expect(inspect.boardDice.meshes[0]!.castShadow).toBe(false);

    // Clear
    board.update({
      ...baseProps,
      dice: { key: "", throws: [] },
    });
    expect(inspect.boardDice.meshes).toHaveLength(0);
  });

  it("hides base disc and floating label on dead monsters and lets clicks pass through to cells or living occupants", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      fillStyle: "",
      strokeStyle: "",
      font: "",
      textAlign: "",
      textBaseline: "",
      lineWidth: 1,
      fillRect: () => {},
      strokeText: () => {},
      fillText: () => {},
      measureText: () => ({ width: 80 }),
    } as unknown as CanvasRenderingContext2D);

    const deadKobold = makeCombatant({
      id: "k-dead",
      name: "Kobold 3",
      team: "monsters",
      kind: "monster",
      position: { x: 6, y: 5 },
      abilities: { str: 10, dex: 12, con: 10, int: 10, wis: 10, cha: 10 },
      hp: 4,
      bab: 1,
      attacks: [],
    });
    deadKobold.hp = -4;
    deadKobold.conditions = ["dead"];

    const liveKobold = makeCombatant({
      id: "k-live",
      name: "Kobold 1",
      team: "monsters",
      kind: "monster",
      position: { x: 6, y: 5 },
      abilities: { str: 10, dex: 12, con: 10, int: 10, wis: 10, cha: 10 },
      hp: 4,
      bab: 1,
      attacks: [],
    });

    expect(isPermanentlyDead(deadKobold)).toBe(true);
    expect(isPermanentlyDead(liveKobold)).toBe(false);

    board.update({
      ...baseProps,
      combat: {
        ...baseProps.combat,
        combatants: [deadKobold, liveKobold],
      } as CombatState,
    });

    const minis = (
      board as unknown as {
        minis: Map<
          string,
          {
            base: THREE.Mesh;
            ring: THREE.Mesh;
            facingMark: THREE.Mesh;
            status: THREE.Sprite;
            root: THREE.Group;
          }
        >;
      }
    ).minis;
    const deadMini = minis.get("k-dead")!;
    const liveMini = minis.get("k-live")!;
    expect(deadMini.base.visible).toBe(false);
    expect(deadMini.ring.visible).toBe(false);
    expect(deadMini.facingMark.visible).toBe(false);
    expect(deadMini.status.visible).toBe(false);
    expect(liveMini.base.visible).toBe(true);
    expect(liveMini.status.visible).toBe(true);

    // Click right on the square when ONLY the dead monster is there -> invokes onSquare, NOT onToken!
    const onSquare = vi.fn<(pos: Position) => void>();
    const onToken = vi.fn<(id: string) => void>();
    board.update({
      ...baseProps,
      onSquare,
      onToken,
      combat: {
        ...baseProps.combat,
        combatants: [deadKobold],
      } as CombatState,
    });
    inspect.scene.updateMatrixWorld(true);
    const screenPt = projectToScreen(deadMini.root.position, inspect.camera);
    pointer("pointerdown", screenPt.x, screenPt.y);
    pointer("pointerup", screenPt.x, screenPt.y, { buttons: 0 });
    expect(onToken).not.toHaveBeenCalled();
    expect(onSquare).toHaveBeenCalledWith({ x: 6, y: 5 });
  });

  it("hides only defeated enemies independent of holdFalls; retains bodies, living conditions and ally labels through revival and PvP perspective changes", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      fillStyle: "", strokeStyle: "", font: "", textAlign: "", textBaseline: "",
      lineWidth: 1, fillRect: () => {}, strokeText: () => {}, fillText: () => {},
      measureText: () => ({ width: 80 }),
    } as unknown as CanvasRenderingContext2D);
    const fixture = (id: string, x: number, team: "party" | "monsters", kind: "pc" | "monster") =>
      makeCombatant({id, name: id, team, kind, position: {x,y:5}, hp:8, bab:1, attacks:[],
        abilities: {str:10,dex:10,con:10,int:10,wis:10,cha:10}});
    const enemy = fixture("Skeleton", 1, "monsters", "monster");
    const asleep = fixture("Sleeping enemy", 2, "monsters", "monster");
    asleep.hp = 0; // Mesa GM masks a sleeping monster's real positive HP to zero.
    asleep.conditions = ["sleeping", "unconscious"];
    const prone = fixture("Prone enemy", 3, "monsters", "monster");
    prone.conditions = ["prone", "grappled"];
    const ally = fixture("Ally", 4, "party", "pc");
    ally.hp = 0;
    ally.conditions = ["disabled"];
    const downAlly = fixture("Down ally", 5, "party", "pc");
    downAlly.hp = -2;
    downAlly.conditions = ["dying", "unconscious"];
    const deadAlly = fixture("Dead ally", 6, "party", "pc");
    deadAlly.hp = -10;
    deadAlly.conditions = ["dead"];
    const units = [enemy, asleep, prone, ally, downAlly, deadAlly];
    const update = (viewerTeam: "party" | "monsters" = "party") => board.update({
      ...baseProps, viewerTeam, holdFalls: true, selectedId: enemy.id,
      combat: {...baseProps.combat, combatants: structuredClone(units)} as CombatState,
    });
    update();
    const minis = (board as unknown as {minis: Map<string, {
      base: THREE.Mesh; ring: THREE.Mesh; facingMark: THREE.Mesh;
      status: THREE.Sprite; turnRing: THREE.Mesh; root: THREE.Group;
      figure: THREE.Group; fallen: boolean;
    }>}).minis;
    const mini = (id:string) => minis.get(id)!;
    const skeleton = mini(enemy.id);
    // Synthetic fallback caption: body and figure remain independently rendered.
    const fallback = new THREE.Group();
    fallback.userData.placeholder = true;
    const caption = new THREE.Sprite();
    caption.userData.fallbackTokenCaption = true;
    fallback.add(caption);
    skeleton.figure.add(fallback);
    expect(skeleton.status.visible).toBe(true);

    // A stale presentation hold cannot leave dead nameplates on the map.
    enemy.hp = 0;
    enemy.conditions = ["dead"];
    update();
    expect(skeleton.fallen).toBe(false);
    for (const part of [skeleton.base,skeleton.ring,skeleton.status,skeleton.facingMark,skeleton.turnRing,caption])
      expect(part.visible).toBe(false);
    expect(skeleton.root.visible).toBe(true);
    expect(skeleton.figure.visible).toBe(true);
    for (const unit of [asleep,prone,ally,downAlly,deadAlly]) {
      expect(mini(unit.id).status.visible, unit.id).toBe(true);
      expect(mini(unit.id).ring.visible, unit.id).toBe(true);
    }

    // Revival updates the chrome even while the old fall animation is held.
    enemy.hp = 3;
    enemy.conditions = [];
    update();
    expect(skeleton.status.visible).toBe(true);
    expect(skeleton.ring.visible).toBe(true);
    expect(caption.visible).toBe(true);

    // PvP: the spectator's own side retains its fallen markers.
    enemy.hp = 0;
    enemy.conditions = ["dead"];
    update("monsters");
    expect(skeleton.status.visible).toBe(true);
    expect(mini(deadAlly.id).status.visible).toBe(false);
    expect(mini(downAlly.id).status.visible).toBe(true);
  });

  it("keeps a corpse's chrome hidden through stance re-render, stale HP presentation and fog refresh, but not on revival", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      fillStyle: "", strokeStyle: "", font: "", textAlign: "", textBaseline: "",
      lineWidth: 1, fillRect: () => {}, strokeText: () => {}, fillText: () => {},
      measureText: () => ({ width: 80 }),
    } as unknown as CanvasRenderingContext2D);
    const actor = makeCombatant({ id: "hero", name: "Hero", team: "party", kind: "pc", position: { x: 4, y: 5 }, hp: 20, bab: 3, attacks: [], abilities: {str: 15,dex: 12,con: 14,int: 10,wis: 10,cha: 10} });
    const enemy = makeCombatant({ id: "dead-orc", name: "Orc", team: "monsters", kind: "monster", position: { x: 6,y: 5 }, hp: 8, bab: 1, attacks: [], abilities: {str: 10,dex: 10,con: 10,int: 10,wis: 10,cha: 10} });
    // The visible HP layer may still hold the earlier 8 PV while the canonical viewer state marks the enemy dead.
    const update = (powerAttack: number, ids: string[]) => board.update({ ...baseProps, holdFalls: true, defeatedVisualIds: ids, combat: { ...baseProps.combat, combatants: [{ ...actor, powerAttack }, {...enemy}] } as CombatState });
    const minis = (board as unknown as {minis: Map<string, {root: THREE.Group; figure: THREE.Group; status: THREE.Sprite; ring: THREE.Mesh}>}).minis;
    update(0, [enemy.id]);
    expect(minis.get(enemy.id)?.status.visible).toBe(false);
    expect(minis.get(enemy.id)?.root.visible).toBe(true);
    update(1, [enemy.id]); // + de Ataque Poderoso, nova identidade do combat + sync visual/fog
    expect(minis.get(enemy.id)?.status.visible).toBe(false);
    expect(minis.get(enemy.id)?.ring.visible).toBe(false);
    expect(minis.get(enemy.id)?.figure.visible).toBe(true);
    update(1, []); // authoritative revival, not stale sticky mask
    expect(minis.get(enemy.id)?.status.visible).toBe(true);
  });

  it.each(["mouse", "touch"])("decorative floating label lets %s hit the cell behind, but token body is still selectable", kind => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      fillStyle: "", strokeStyle: "", font: "", textAlign: "", textBaseline: "",
      lineWidth: 1, fillRect: () => {}, strokeText: () => {}, fillText: () => {},
      measureText: () => ({ width: 80 }),
    } as unknown as CanvasRenderingContext2D);
    const hero = makeCombatant({ id: "hero-label", name: "Ramza Beoulve QA", team: "party", kind: "pc", position: { x: 7, y: 6 }, hp: 20, bab: 3, attacks: [], abilities: {str: 15,dex: 12,con: 14,int: 10,wis: 10,cha: 10} });
    const onSquare = vi.fn<(pos: Position) => void>(), onToken = vi.fn<(id: string) => void>();
    board.update({ ...baseProps, onSquare, onToken, canDragCurrent: false, combat: {...baseProps.combat, combatants:[hero]} as CombatState });
    const minis = (board as unknown as {minis: Map<string, {root: THREE.Group; status: THREE.Sprite}>}).minis;
    const mini = minis.get(hero.id)!;
    inspect.scene.updateMatrixWorld(true);
    const label = mini.status.getWorldPosition(new THREE.Vector3());
    const screenPt = projectToScreen(label, inspect.camera);
    pointer("pointerdown", screenPt.x, screenPt.y, {kind});
    pointer("pointerup", screenPt.x, screenPt.y, {kind, buttons:0});
    expect(onToken).not.toHaveBeenCalled();
    expect(onSquare).toHaveBeenCalled();
    const tokenPt = projectToScreen(mini.root.position, inspect.camera);
    pointer("pointerdown", tokenPt.x, tokenPt.y, {kind});
    pointer("pointerup", tokenPt.x, tokenPt.y, {kind, buttons:0});
    expect(onToken).toHaveBeenCalledWith(hero.id);
  });

  it("paints custom finishes and per-die overrides across d20 and damage dice, and updates when customization changes", () => {
    const customization = {
      all: {
        diceColor: "#121736",
        labelColor: "#f7e3a1",
        pattern: "galaxy" as const,
        patternColor: "#8b5cf6",
        finish: "gloss" as const,
      },
      bySides: {
        20: {
          diceColor: "#17131a",
          labelColor: "#ffe099",
          pattern: "crackle" as const,
          patternColor: "#ff5a1f",
          finish: "metallic" as const,
        },
      },
    };

    board.update({
      ...baseProps,
      dice: {
        key: "custom-roll-1",
        throws: [
          { sides: 20, value: 20, kind: "attack" },
          { sides: 8, value: 7, kind: "damage" },
        ],
        monster: false,
        fading: false,
        customization,
      },
    });

    expect(inspect.boardDice.meshes).toHaveLength(2);
    const d20Mats = inspect.boardDice.meshes[0]!.material as THREE.MeshStandardMaterial[];
    const d8Mats = inspect.boardDice.meshes[1]!.material as THREE.MeshStandardMaterial[];
    // d20 uses metallic override; d8 uses gloss base set
    expect(d20Mats[0]!.metalness).toBeGreaterThan(0.25);
    expect(d8Mats[0]!.metalness).toBeLessThan(0.15);
    expect(d8Mats[0]!.roughness).toBeLessThan(0.3);

    // Updating customization with same key re-syncs materials instead of being skipped
    board.update({
      ...baseProps,
      dice: {
        key: "custom-roll-1",
        throws: [
          { sides: 20, value: 20, kind: "attack" },
          { sides: 8, value: 7, kind: "damage" },
        ],
        monster: false,
        fading: false,
        customization: {
          all: {
            diceColor: "#f4efe4",
            labelColor: "#1a120e",
            pattern: "solid",
            patternColor: "#d9ccb4",
            finish: "matte",
          },
        },
      },
    });
    const updatedD20Mats = inspect.boardDice.meshes[0]!.material as THREE.MeshStandardMaterial[];
    expect(updatedD20Mats[0]!.roughness).toBeGreaterThan(0.6);
    expect(updatedD20Mats[0]!.metalness).toBeLessThan(0.05);
  });
});
