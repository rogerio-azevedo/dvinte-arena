/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { BRIDGE_GALLERY_ENCOUNTER, BRIDGE_BLOCKADE_ENCOUNTER } from "@/lib/campaign/ch05";
import {
  createCampaignEncounterVision,
  projectCampaignCombatForViewer,
  syncCampaignCombatVision,
  toggleCampaignHeroLight,
} from "@/lib/campaign/vision";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { previewMoveTo } from "@/lib/rules/combat/engine";
import { generateCharacter } from "@/lib/game/generate-character";
import type { CharacterBuild, CombatState, Position } from "@/lib/rules/types";
import {
  CELL_VISION_CODE,
  buildViewerVisionProjection,
  createInitialSessionVisionState,
  resolveVisionProfile,
  type ViewerVisionProjection,
} from "@/lib/rules/vision";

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
    render(scene?: THREE.Scene) {
      scene?.updateMatrixWorld();
    }
    dispose() {}
  }
  return { ...actual, WebGLRenderer: Renderer };
});

vi.mock("./figure", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./figure")>();
  return {
    ...actual,
    loadFigure: vi.fn(async () => {
      const group = new THREE.Group();
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 1.0, 0.5),
        new THREE.MeshStandardMaterial({ color: 0x88aa66 }),
      );
      mesh.position.y = 0.5;
      group.add(mesh);
      return group;
    }),
  };
});

import { BoardScene, type BoardSceneProps } from "./board-scene";

type InspectMini = {
  id: string;
  root: THREE.Group;
  turnRing: THREE.Mesh;
  flankRing: THREE.Mesh;
  base: THREE.Mesh;
  status: THREE.Sprite;
  darkvisionTinted: boolean;
};

type InspectBoard = {
  minis: Map<string, InspectMini>;
  camera: THREE.PerspectiveCamera;
  lastTime: number;
  stepFrame: (time: number) => void;
  pickMini: () => string | null;
  setPointer: (pt: { clientX: number; clientY: number }) => void;
  dynamicPointLights: THREE.PointLight[];
};

let mount: HTMLDivElement;
let board: BoardScene | null = null;
let nowMs = 1000;

function makeHeroBuild(id: string, name: string, raceId: string, bag: string[] = []): CharacterBuild {
  const base = generateCharacter({ classId: "fighter", level: 4, seed: 400 });
  return {
    ...base,
    id,
    name,
    raceId,
    bag,
    inventoryInstances: [],
  };
}

function makeGalleryFixture() {
  const callieBuild = makeHeroBuild("callie", "Callie", "halfling", []);
  const legolasBuild = makeHeroBuild("legolas", "Legolas", "elf", ["torch"]);
  const aldricBuild = makeHeroBuild("aldric", "Aldric", "human", []);

  const callie = makeCombatant({
    id: "callie",
    name: "Callie",
    team: "party",
    kind: "pc",
    raceId: "halfling",
    position: { x: 2, y: 6 },
    abilities: { str: 10, dex: 16, con: 12, int: 10, wis: 12, cha: 10 },
    hp: 24,
    bab: 3,
    attacks: [],
  });
  const legolas = makeCombatant({
    id: "legolas",
    name: "Legolas",
    team: "party",
    kind: "pc",
    raceId: "elf",
    position: { x: 7, y: 3 },
    abilities: { str: 12, dex: 18, con: 12, int: 10, wis: 12, cha: 10 },
    hp: 28,
    bab: 4,
    attacks: [],
  });
  const aldric = makeCombatant({
    id: "aldric",
    name: "Aldric",
    team: "party",
    kind: "pc",
    raceId: "human",
    position: { x: 2, y: 7 },
    abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
    hp: 34,
    bab: 4,
    attacks: [],
  });
  const orcNear = makeCombatant({
    id: "orc-near",
    name: "Orc Batedor 1",
    team: "monsters",
    kind: "monster",
    position: { x: 11, y: 3 },
    abilities: { str: 16, dex: 10, con: 12, int: 8, wis: 8, cha: 8 },
    hp: 15,
    bab: 2,
    attacks: [],
  });
  const orcMid = makeCombatant({
    id: "orc-mid",
    name: "Orc Batedor 2",
    team: "monsters",
    kind: "monster",
    position: { x: 15, y: 7 },
    abilities: { str: 16, dex: 10, con: 12, int: 8, wis: 8, cha: 8 },
    hp: 15,
    bab: 2,
    attacks: [],
  });

  const combat: CombatState = {
    seed: 5302,
    rngState: 5302,
    round: 7,
    turnIndex: 0,
    initiative: [
      { id: "legolas", total: 20, dex: 18 },
      { id: "callie", total: 16, dex: 16 },
      { id: "aldric", total: 12, dex: 12 },
      { id: "orc-near", total: 10, dex: 10 },
      { id: "orc-mid", total: 8, dex: 10 },
    ],
    combatants: [legolas, callie, aldric, orcNear, orcMid],
    map: structuredClone(BRIDGE_GALLERY_ENCOUNTER.map),
    log: [],
    status: "active",
    actionLog: [],
  };

  let visionState = createCampaignEncounterVision(BRIDGE_GALLERY_ENCOUNTER, combat)!;
  // Desliga tocha estática da entrada para isolar a tocha móvel do Legolas e Callie no escuro
  visionState.lightSources = visionState.lightSources.map((s) =>
    s.id === "ch05-gallery-entry-torch" ? { ...s, active: false } : s,
  );
  // Legolas acende a própria tocha
  visionState = toggleCampaignHeroLight({
    vision: visionState,
    combat,
    hero: legolasBuild,
    itemId: "torch",
    active: true,
  });

  return {
    builds: { callie: callieBuild, legolas: legolasBuild, aldric: aldricBuild },
    combat,
    visionState,
  };
}

function advanceBoardFrames(scene: BoardScene, count: number, stepMs = 50) {
  const inspect = scene as unknown as InspectBoard;
  for (let i = 0; i < count; i += 1) {
    nowMs += stepMs;
    inspect.stepFrame(nowMs);
  }
}

function createProps(overrides: Partial<BoardSceneProps> & { combat: CombatState }): BoardSceneProps {
  return {
    highlights: [],
    canDragCurrent: true,
    fx: [],
    onSquare: vi.fn(),
    onToken: vi.fn(),
    onDrop: () => false,
    ...overrides,
  };
}

beforeEach(() => {
  nowMs = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => nowMs);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () =>
      ({
        fillStyle: "",
        strokeStyle: "",
        font: "",
        textAlign: "left",
        textBaseline: "top",
        lineWidth: 1,
        shadowColor: "",
        shadowBlur: 0,
        globalAlpha: 1,
        fillRect: () => {},
        clearRect: () => {},
        strokeRect: () => {},
        beginPath: () => {},
        closePath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        arc: () => {},
        roundRect: () => {},
        fill: () => {},
        stroke: () => {},
        fillText: () => {},
        strokeText: () => {},
        measureText: (text: string) => ({ width: text.length * 10 }),
        save: () => {},
        restore: () => {},
        translate: () => {},
        scale: () => {},
        createLinearGradient: () => ({ addColorStop: () => {} }),
        createRadialGradient: () => ({ addColorStop: () => {} }),
      }) as unknown as CanvasRenderingContext2D,
  );

  mount = document.createElement("div");
  document.body.append(mount);
  Object.defineProperty(mount, "clientWidth", { value: 1200 });
  Object.defineProperty(mount, "clientHeight", { value: 750 });
});

afterEach(() => {
  board?.dispose();
  board = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("P0 Fog of War — BoardScene authorized ally visibility and presentation sync", () => {
  it("Ch06: teias e terreno difícil respeitam Fog, não duplicam célula e desaparecem ao expirar", () => {
    const { combat: initialCombat, visionState } = makeGalleryFixture();
    const projected = projectCampaignCombatForViewer({ combat: initialCombat, vision: visionState });
    const visibility = structuredClone(projected.vision!);
    const visibleIndex = 6 * visibility.width + 2;
    const hiddenIndex = 6 * visibility.width + 3;
    visibility.cells[visibleIndex] = CELL_VISION_CODE["visible-bright"];
    visibility.cells[hiddenIndex] = 0;
    const combat: CombatState = { ...projected.combat, round: 1, zones: [
      { id: "qa-web", kind: "web", cells: ["2,6", "3,6"], expiresRound: 1, sourceActorId: "qa-spider" },
      { id: "qa-rough", kind: "difficult-terrain", cells: ["2,6", "4,6"], expiresRound: 3, sourceActorId: "qa-spider" },
    ] };
    board = new BoardScene(mount, createProps({ combat, vision: visibility, viewerTeam: "party" }));
    const zones = (board as unknown as { zoneGroup: THREE.Group }).zoneGroup;
    expect(zones.children).toHaveLength(3);
    expect(zones.children[0]?.visible).toBe(true);
    expect(zones.children[1]?.visible).toBe(false);
    expect(zones.children[0]?.children.some((object) => object instanceof THREE.LineSegments)).toBe(true);

    const revealed = structuredClone(visibility);
    revealed.cells[hiddenIndex] = CELL_VISION_CODE.explored;
    board.update(createProps({ combat, vision: revealed, viewerTeam: "party" }));
    expect(zones.children).toHaveLength(3);
    expect(zones.children[1]?.visible).toBe(true);

    board.update(createProps({ combat: { ...combat, round: 2 }, vision: revealed, viewerTeam: "party" }));
    expect(zones.children).toHaveLength(2);
    board.update(createProps({ combat: { ...combat, round: 4 }, vision: revealed, viewerTeam: "party" }));
    expect(zones.children).toHaveLength(0);
  });

  it("Cap. 5 Galeria das Correntes: Legolas with lit torch NEVER disappears during two moves with stable vision ref, and torch toggle changes vision/enemies without hiding Legolas", async () => {
    const { builds, combat: initialCombat, visionState: initialVision } = makeGalleryFixture();

    // Posição inicial P0 = (7, 3) (oeste do paredão x=8), Legolas com tocha acesa
    const proj0 = projectCampaignCombatForViewer({ combat: initialCombat, vision: initialVision });
    board = new BoardScene(
      mount,
      createProps({
        combat: proj0.combat,
        vision: proj0.vision,
        currentId: "legolas",
        selectedId: "legolas",
        viewerTeam: "party",
      }),
    );
    const inspect = board as unknown as InspectBoard;
    expect(inspect.minis.get("legolas")?.root.visible).toBe(true);
    expect(board.getTokenScreenRects().map((r) => r.id)).toContain("legolas");

    // Movimento 1 (7,5 m = 5 células): Legolas contorna a parede x=8 de (7,3) até P1 = (9,6)
    // Em P1 = (9,6), o paredão x=8 (8,4..8,9) bloqueia a visão/luz de volta para P0 = (7,3)!
    const move1Path: Position[] = [
      { x: 7, y: 3 },
      { x: 8, y: 3 },
      { x: 9, y: 3 },
      { x: 9, y: 4 },
      { x: 9, y: 5 },
      { x: 9, y: 6 },
    ];
    const combatAfterMove1 = structuredClone(initialCombat);
    combatAfterMove1.combatants.find((c) => c.id === "legolas")!.position = { x: 9, y: 6 };
    combatAfterMove1.lastMove = { actorId: "legolas", path: move1Path };
    const visionAfterMove1 = syncCampaignCombatVision(initialVision, combatAfterMove1)!;
    const proj1 = projectCampaignCombatForViewer({
      combat: combatAfterMove1,
      vision: visionAfterMove1,
    });

    // Confirma a precondição real do bug: na projeção final V1, a célula antiga P0 (7,3) caiu para explored (1)
    expect(proj1.vision!.cells[3 * 20 + 7]).toBe(CELL_VISION_CODE.explored);
    expect(proj1.vision!.cells[6 * 20 + 9]).toBe(CELL_VISION_CODE["visible-bright"]);

    // Frame 1 (useCombatPresentation segura Legolas em P0 antes do playback, mas vision JÁ é V1!)
    const heldAtP0 = structuredClone(proj1.combat);
    heldAtP0.combatants.find((c) => c.id === "legolas")!.position = { x: 7, y: 3 };
    heldAtP0.lastMove = undefined;
    board.update(
      createProps({
        combat: heldAtP0,
        vision: proj1.vision,
        currentId: "legolas",
        selectedId: "legolas",
        viewerTeam: "party",
      }),
    );

    // Legolas (aliado autorizado) NÃO pode sumir nem no frame pré-playback!
    expect(inspect.minis.get("legolas")?.root.visible).toBe(true);
    expect(inspect.minis.get("legolas")?.turnRing.visible).toBe(true);
    expect(inspect.minis.get("legolas")?.status.visible).toBe(true);
    expect(board.getTokenScreenRects().map((r) => r.id)).toContain("legolas");

    // Frame 2 (pump libera o passo de movimento com a MESMA referência proj1.vision!)
    board.update(
      createProps({
        combat: proj1.combat,
        vision: proj1.vision,
        currentId: "legolas",
        selectedId: "legolas",
        viewerTeam: "party",
      }),
    );
    expect(inspect.minis.get("legolas")?.root.visible).toBe(true);

    // Avança a animação passo a passo até o fim
    advanceBoardFrames(board, 30, 50);
    expect(inspect.minis.get("legolas")?.root.visible).toBe(true);
    expect(board.getTokenScreenRects().map((r) => r.id)).toContain("legolas");

    // Movimento 2 (4,5 m = 3 células): (9,6) -> (12,6)
    const move2Path: Position[] = [
      { x: 9, y: 6 },
      { x: 10, y: 6 },
      { x: 11, y: 6 },
      { x: 12, y: 6 },
    ];
    const combatAfterMove2 = structuredClone(combatAfterMove1);
    combatAfterMove2.combatants.find((c) => c.id === "legolas")!.position = { x: 12, y: 6 };
    combatAfterMove2.lastMove = { actorId: "legolas", path: move2Path };
    const visionAfterMove2 = syncCampaignCombatVision(visionAfterMove1, combatAfterMove2)!;
    const proj2 = projectCampaignCombatForViewer({
      combat: combatAfterMove2,
      vision: visionAfterMove2,
    });

    // Com a tocha acesa em (12,6), Legolas (elfo ×2) vê os 2 orcs (orc-near em 11,3 e orc-mid em 15,7)
    const litEnemyIds = proj2.combat.combatants.filter((c) => c.team === "monsters").map((c) => c.id);
    expect(litEnemyIds).toContain("orc-near");
    expect(litEnemyIds).toContain("orc-mid");

    // Novamente simula frame pré-playback seguido de referência estável proj2.vision
    const heldAtP1 = structuredClone(proj2.combat);
    heldAtP1.combatants.find((c) => c.id === "legolas")!.position = { x: 9, y: 6 };
    heldAtP1.lastMove = undefined;
    board.update(
      createProps({
        combat: heldAtP1,
        vision: proj2.vision,
        currentId: "legolas",
        selectedId: "legolas",
        viewerTeam: "party",
      }),
    );
    expect(inspect.minis.get("legolas")?.root.visible).toBe(true);

    board.update(
      createProps({
        combat: proj2.combat,
        vision: proj2.vision,
        currentId: "legolas",
        selectedId: "legolas",
        viewerTeam: "party",
      }),
    );
    advanceBoardFrames(board, 25, 50);
    expect(inspect.minis.get("legolas")?.root.visible).toBe(true);
    expect(board.getTokenScreenRects().map((r) => r.id)).toContain("legolas");

    // Raycast encontra Legolas na tela (base + figura após carregamento async)
    await Promise.resolve();
    advanceBoardFrames(board, 1, 16);
    const legolasRect = board.getTokenScreenRects().find((r) => r.id === "legolas")!;
    expect(legolasRect).toBeDefined();
    inspect.camera.updateMatrixWorld(true);
    inspect.setPointer({ clientX: legolasRect.x, clientY: legolasRect.y });
    expect(inspect.pickMini()).toBe("legolas");

    // Apagar a tocha no mesmo turno/PV reduz inimigos visíveis (orc-near some, orc-mid ainda iluminado pela arandela leste 17,7 -> ou muda área), mas Legolas NUNCA some!
    const visionTorchOff = toggleCampaignHeroLight({
      vision: visionAfterMove2,
      combat: combatAfterMove2,
      hero: builds.legolas,
      itemId: "torch",
      active: false,
    });
    const projOff = projectCampaignCombatForViewer({
      combat: combatAfterMove2,
      vision: visionTorchOff,
    });
    const offEnemyIds = projOff.combat.combatants.filter((c) => c.team === "monsters").map((c) => c.id);
    expect(offEnemyIds.length).toBeLessThan(litEnemyIds.length);
    expect(projOff.combat.combatants.find((c) => c.id === "legolas")?.hp).toBe(28);

    board.update(
      createProps({
        combat: projOff.combat,
        vision: projOff.vision,
        currentId: "legolas",
        selectedId: "legolas",
        viewerTeam: "party",
      }),
    );
    expect(inspect.minis.get("legolas")?.root.visible).toBe(true);
    expect(board.getTokenScreenRects().map((r) => r.id)).toContain("legolas");
    // Inimigo filtrado NÃO aparece em getTokenScreenRects
    expect(board.getTokenScreenRects().map((r) => r.id)).not.toContain("orc-near");

    // Callie halfling sem luz continua visível, mas NÃO revela células vizinhas no breu
    expect(inspect.minis.get("callie")?.root.visible).toBe(true);
    expect(projOff.vision!.cells[6 * 20 + 2]).toBe(CELL_VISION_CODE["visible-dim"]);
    expect(projOff.vision!.cells[6 * 20 + 1]).toBeLessThan(CELL_VISION_CODE["visible-darkvision"]);

    // Anti-leak: inimigo filtrado (orc-near em 11,3) não vaza em DTO, iniciativa, log, path preview, raycast nem miniatura
    expect(projOff.combat.combatants.some((c) => c.id === "orc-near")).toBe(false);
    expect(projOff.combat.initiative.some((entry) => entry.id === "orc-near")).toBe(false);
    expect(inspect.minis.has("orc-near")).toBe(false);
    const previewToHiddenCell = previewMoveTo(projOff.combat, "legolas", { x: 11, y: 3 });
    expect(previewToHiddenCell?.active.path[previewToHiddenCell.active.path.length - 1]).toEqual({
      x: 11,
      y: 3,
    });
  });

  it("newly added hostile mini on an unexplored cell is hidden immediately even when vision reference is unchanged", () => {
    const { combat, visionState } = makeGalleryFixture();
    const proj = projectCampaignCombatForViewer({ combat, vision: visionState });
    board = new BoardScene(
      mount,
      createProps({
        combat: proj.combat,
        vision: proj.vision,
        viewerTeam: "party",
      }),
    );
    const inspect = board as unknown as InspectBoard;

    // Adiciona um inimigo em célula inexplorada (16, 2) SEM trocar a referência de vision!
    const hiddenAmbush = makeCombatant({
      id: "orc-secret",
      name: "Orc Oculto",
      team: "monsters",
      kind: "monster",
      position: { x: 16, y: 2 },
      abilities: { str: 14, dex: 10, con: 12, int: 8, wis: 8, cha: 8 },
      hp: 15,
      bab: 2,
      attacks: [],
    });
    expect(proj.vision!.cells[2 * 20 + 16]).toBe(CELL_VISION_CODE.unexplored);
    const mutatedCombat: CombatState = {
      ...proj.combat,
      combatants: [...proj.combat.combatants, hiddenAmbush],
    };
    board.update(
      createProps({
        combat: mutatedCombat,
        vision: proj.vision, // MESMA referência!
        viewerTeam: "party",
      }),
    );

    // NÃO pode ficar visível nem por 1 frame!
    expect(inspect.minis.get("orc-secret")?.root.visible).toBe(false);
    expect(board.getTokenScreenRects().map((r) => r.id)).not.toContain("orc-secret");
  });

  it("handles individual mode, PvP viewerTeam switch, GM translucent overlay, fog off, and map/epoch changes", () => {
    const map = structuredClone(BRIDGE_GALLERY_ENCOUNTER.map);
    const callie = makeCombatant({
      id: "callie",
      name: "Callie",
      team: "party",
      raceId: "halfling",
      position: { x: 2, y: 6 },
      abilities: { str: 10, dex: 14, con: 12, int: 10, wis: 10, cha: 10 },
      hp: 20,
      bab: 2,
      attacks: [],
    });
    const farAlly = makeCombatant({
      id: "aldric",
      name: "Aldric",
      team: "party",
      raceId: "human",
      position: { x: 12, y: 6 },
      abilities: { str: 14, dex: 10, con: 12, int: 10, wis: 10, cha: 10 },
      hp: 24,
      bab: 2,
      attacks: [],
    });
    const redEnemy = makeCombatant({
      id: "red-1",
      name: "Oponente Vermelho",
      team: "monsters",
      position: { x: 12, y: 7 },
      abilities: { str: 14, dex: 10, con: 12, int: 10, wis: 10, cha: 10 },
      hp: 24,
      bab: 2,
      attacks: [],
    });
    const combat: CombatState = {
      seed: 1,
      rngState: 1,
      round: 1,
      turnIndex: 0,
      initiative: [
        { id: "callie", total: 15, dex: 14 },
        { id: "aldric", total: 12, dex: 10 },
        { id: "red-1", total: 10, dex: 10 },
      ],
      combatants: [callie, farAlly, redEnemy],
      map,
      log: [],
      status: "active",
      actionLog: [],
    };
    const darkState = createInitialSessionVisionState({
      enabled: true,
      mode: "individual",
      ambientLight: "darkness",
      lightSources: [],
    });
    const callieIndividualVision = buildViewerVisionProjection({
      map,
      vision: darkState,
      observers: [
        {
          id: "callie",
          name: "Callie",
          position: { x: 3, y: 6 }, // projeção já avançada 1 casa à frente enquanto displayCombat segura em (2,6)
          size: "medium",
          profile: resolveVisionProfile({ raceId: "halfling" }),
        },
      ],
      heroSummary: { heroId: "callie", heroName: "Callie" },
    });

    // 1. Modo individual: Callie (próprio herói) visível mesmo com célula (2,6) escura na projeção;
    // Aldric atrás do paredão em (12,6) permanece oculto na visão individual da Callie!
    board = new BoardScene(
      mount,
      createProps({
        combat,
        vision: callieIndividualVision,
        viewerTeam: "party",
      }),
    );
    const inspect = board as unknown as InspectBoard;
    expect(inspect.minis.get("callie")?.root.visible).toBe(true);
    expect(inspect.minis.get("aldric")?.root.visible).toBe(false);
    expect(inspect.minis.get("red-1")?.root.visible).toBe(false);

    // 2. PvP viewerTeam="monsters" com fog modo party: time vermelho fica visível, time azul ("party") no escuro fica oculto!
    const pvpVision: ViewerVisionProjection = {
      ...callieIndividualVision,
      mode: "party",
      observerSummary: { heroId: null, heroName: null, badges: ["Visão do grupo"] },
    };
    board.update(
      createProps({
        combat,
        vision: pvpVision,
        viewerTeam: "monsters",
      }),
    );
    expect(inspect.minis.get("red-1")?.root.visible).toBe(true);
    expect(inspect.minis.get("aldric")?.root.visible).toBe(false);
    expect(inspect.minis.get("callie")?.root.visible).toBe(false);

    // Trocar viewerTeam de volta para "party" com a MESMA referência pvpVision atualiza imediatamente!
    board.update(
      createProps({
        combat,
        vision: pvpVision,
        viewerTeam: "party",
      }),
    );
    expect(inspect.minis.get("callie")?.root.visible).toBe(true);
    expect(inspect.minis.get("aldric")?.root.visible).toBe(true);
    expect(inspect.minis.get("red-1")?.root.visible).toBe(false);

    // 3. Mestre modo translucidez (gmTranslucentOverlay: true) vê todos
    board.update(
      createProps({
        combat,
        vision: { ...pvpVision, gmTranslucentOverlay: true },
        viewerTeam: "party",
      }),
    );
    expect(inspect.minis.get("callie")?.root.visible).toBe(true);
    expect(inspect.minis.get("aldric")?.root.visible).toBe(true);
    expect(inspect.minis.get("red-1")?.root.visible).toBe(true);

    // 4. Troca de mapa (20×14 -> 18×12) com projeção antiga de 20×14 ainda chegando:
    // aliados permanecem visíveis e inimigo falha fechado (oculto), sem crash
    const nextMapCombat: CombatState = {
      ...combat,
      map: structuredClone(BRIDGE_BLOCKADE_ENCOUNTER.map),
      combatants: [
        { ...callie, position: { x: 2, y: 5 } },
        { ...redEnemy, position: { x: 11, y: 5 } },
      ],
    };
    board.update(
      createProps({
        combat: nextMapCombat,
        vision: pvpVision, // dimensões 20×14 divergentes do mapa 18×12
        viewerTeam: "party",
        resetEpoch: 1,
      }),
    );
    expect(inspect.minis.get("callie")?.root.visible).toBe(true);
    expect(inspect.minis.get("red-1")?.root.visible).toBe(false);

    // 5. Sem fog (vision: null): todos visíveis
    board.update(
      createProps({
        combat: nextMapCombat,
        vision: null,
        viewerTeam: "party",
        resetEpoch: 2,
      }),
    );
    expect(inspect.minis.get("callie")?.root.visible).toBe(true);
    expect(inspect.minis.get("red-1")?.root.visible).toBe(true);
  });

  it("checks full multi-cell footprint for Large tokens and keeps darkvision tint separate from ally authorization", () => {
    const map = { width: 12, height: 10, walls: [] };
    const cells = new Array(12 * 10).fill(CELL_VISION_CODE.unexplored);
    // Apenas (5, 4) tem visão no escuro; (4, 4) está inexplorada
    cells[4 * 12 + 5] = CELL_VISION_CODE["visible-darkvision"];
    const vision: ViewerVisionProjection = {
      enabled: true,
      mode: "party",
      ambientLight: "darkness",
      width: 12,
      height: 10,
      cells,
      visibleLightSources: [],
      observerSummary: { heroId: null, heroName: null, badges: ["Visão no escuro 18 m"] },
    };
    const allyInDark = makeCombatant({
      id: "ally",
      name: "Legolas",
      team: "party",
      position: { x: 1, y: 1 }, // célula 0 (unexplored)
      abilities: { str: 12, dex: 16, con: 12, int: 10, wis: 10, cha: 10 },
      hp: 28,
      bab: 4,
      attacks: [],
    });
    const largeTroll = makeCombatant({
      id: "troll",
      name: "Troll",
      team: "monsters",
      size: "large",
      position: { x: 4, y: 4 }, // footprint (4,4),(5,4),(4,5),(5,5) -> (5,4) é darkvision!
      abilities: { str: 22, dex: 12, con: 20, int: 6, wis: 9, cha: 6 },
      hp: 63,
      bab: 4,
      attacks: [],
    });
    const combat: CombatState = {
      seed: 1,
      rngState: 1,
      round: 1,
      turnIndex: 0,
      initiative: [
        { id: "ally", total: 15, dex: 16 },
        { id: "troll", total: 10, dex: 12 },
      ],
      combatants: [allyInDark, largeTroll],
      map,
      log: [],
      status: "active",
      actionLog: [],
    };
    board = new BoardScene(
      mount,
      createProps({
        combat,
        vision,
        viewerTeam: "party",
      }),
    );
    const inspect = board as unknown as InspectBoard;
    expect(inspect.minis.get("ally")?.root.visible).toBe(true);
    expect(inspect.minis.get("ally")?.darkvisionTinted).toBe(false);
    expect(inspect.minis.get("troll")?.root.visible).toBe(true);
    expect(inspect.minis.get("troll")?.darkvisionTinted).toBe(true);
  });

  it("reports step-by-step movement, moves anchored torchlight with hero, keeps hidden enemy dark until visible step, and survives FX & reducedMotion", async () => {
    const { combat: initialCombat, visionState: initialVision } = makeGalleryFixture();
    const proj0 = projectCampaignCombatForViewer({ combat: initialCombat, vision: initialVision });
    const stepsSeen: Array<{ actorId: string; position: Position } | null> = [];
    const onMoveStep = vi.fn((step: { actorId: string; position: Position } | null) => {
      stepsSeen.push(step);
    });

    board = new BoardScene(
      mount,
      createProps({
        combat: proj0.combat,
        vision: proj0.vision,
        currentId: "legolas",
        selectedId: "legolas",
        viewerTeam: "party",
        onMoveStep,
      }),
    );
    const inspect = board as unknown as InspectBoard;

    // Movimento passo a passo de Legolas com tocha acesa: PointLight ancorada acompanha o token e onMoveStep reporta células + null final
    const movePath: Position[] = [
      { x: 7, y: 3 },
      { x: 8, y: 3 },
      { x: 9, y: 3 },
      { x: 9, y: 4 },
    ];
    const afterMove = structuredClone(initialCombat);
    afterMove.combatants.find((c) => c.id === "legolas")!.position = { x: 9, y: 4 };
    afterMove.lastMove = { actorId: "legolas", path: movePath };
    const visionAfter = syncCampaignCombatVision(initialVision, afterMove)!;
    const proj1 = projectCampaignCombatForViewer({ combat: afterMove, vision: visionAfter });

    board.update(
      createProps({
        combat: proj1.combat,
        vision: proj1.vision,
        currentId: "legolas",
        selectedId: "legolas",
        viewerTeam: "party",
        onMoveStep,
      }),
    );

    const activeLight = inspect.dynamicPointLights.find(
      (light) => light.visible && light.userData.anchorActorId === "legolas",
    );
    expect(activeLight).toBeDefined();
    const startLightX = activeLight!.position.x;

    // Avança parcialmente o caminhar: luz acompanha a miniatura durante o trajeto
    advanceBoardFrames(board, 6, 50);
    expect(inspect.minis.get("legolas")?.root.visible).toBe(true);
    expect(activeLight!.position.x).toBeCloseTo(inspect.minis.get("legolas")!.root.position.x, 2);
    expect(activeLight!.position.x).toBeGreaterThan(startLightX);

    // Conclui o trajeto
    advanceBoardFrames(board, 25, 50);
    expect(stepsSeen[0]).toEqual({ actorId: "legolas", position: { x: 7, y: 3 } });
    expect(stepsSeen.some((s) => s?.position.x === 9 && s?.position.y === 3)).toBe(true);
    expect(stepsSeen[stepsSeen.length - 1]).toBeNull();
    expect(inspect.minis.get("legolas")?.root.visible).toBe(true);

    // Inimigo caminhando de célula inexplorada (16, 2) até célula visível (11, 3):
    // permanece oculto nos passos escuros e só aparece ao entrar na célula iluminada!
    const walker = makeCombatant({
      id: "orc-walker",
      name: "Orc Caminhante",
      team: "monsters",
      kind: "monster",
      position: { x: 11, y: 3 },
      abilities: { str: 14, dex: 10, con: 12, int: 8, wis: 8, cha: 8 },
      hp: 15,
      bab: 2,
      attacks: [],
    });
    const enemyMovePath: Position[] = [
      { x: 16, y: 2 },
      { x: 15, y: 2 },
      { x: 11, y: 3 },
    ];
    expect(proj1.vision!.cells[2 * 20 + 16]).toBe(CELL_VISION_CODE.unexplored);
    expect(proj1.vision!.cells[3 * 20 + 11]).toBeGreaterThanOrEqual(
      CELL_VISION_CODE["visible-darkvision"],
    );
    const withWalker: CombatState = {
      ...proj1.combat,
      combatants: [...proj1.combat.combatants, walker],
      lastMove: { actorId: "orc-walker", path: enemyMovePath },
    };
    board.update(
      createProps({
        combat: withWalker,
        vision: proj1.vision,
        viewerTeam: "party",
      }),
    );
    // No primeiro passo (16,2 inexplorada): oculto!
    expect(inspect.minis.get("orc-walker")?.root.visible).toBe(false);
    // Ao terminar o passo na célula visível (11,3): visível!
    advanceBoardFrames(board, 25, 50);
    expect(inspect.minis.get("orc-walker")?.root.visible).toBe(true);

    // Pós-FX (runFxQueue -> syncMinis) com referência estável de vision preserva aliado visível e inimigo oculto
    const darkHiddenEnemy = makeCombatant({
      id: "orc-still-dark",
      name: "Orc na Sombra",
      team: "monsters",
      kind: "monster",
      position: { x: 16, y: 2 },
      abilities: { str: 14, dex: 10, con: 12, int: 8, wis: 8, cha: 8 },
      hp: 15,
      bab: 2,
      attacks: [],
    });
    const onFxDone = vi.fn();
    board.update(
      createProps({
        combat: {
          ...withWalker,
          combatants: [...withWalker.combatants, darkHiddenEnemy],
        },
        vision: proj1.vision,
        viewerTeam: "party",
        fx: [
          {
            actorId: "legolas",
            targetId: "legolas",
            outcome: "hit",
            killed: false,
            support: true,
            healed: 5,
          },
        ],
        onFxDone,
      }),
    );
    advanceBoardFrames(board, 20, 50);
    await Promise.resolve();
    expect(inspect.minis.get("legolas")?.root.visible).toBe(true);
    expect(inspect.minis.get("orc-still-dark")?.root.visible).toBe(false);

    // Movimento reduzido (prefers-reduced-motion: reduce): salta ao destino sem esconder Legolas e sinaliza fim do passo
    board.dispose();
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const reducedOnMoveStep = vi.fn();
    board = new BoardScene(
      mount,
      createProps({
        combat: proj0.combat,
        vision: proj0.vision,
        currentId: "legolas",
        viewerTeam: "party",
        onMoveStep: reducedOnMoveStep,
      }),
    );
    const reducedInspect = board as unknown as InspectBoard;
    board.update(
      createProps({
        combat: proj1.combat,
        vision: proj1.vision,
        currentId: "legolas",
        viewerTeam: "party",
        onMoveStep: reducedOnMoveStep,
      }),
    );
    expect(reducedInspect.minis.get("legolas")?.root.visible).toBe(true);
    expect(reducedOnMoveStep).toHaveBeenCalledWith(null);
    expect(board.getTokenScreenRects().map((r) => r.id)).toContain("legolas");
  });

  it("Whirlwind 360° FX: mantém token centrado sem translação, dispara impactos sincronizados, restaura facing e respeita reducedMotion", async () => {
    const gunther = makeCombatant({
      id: "gunther",
      name: "Gunther",
      team: "party",
      kind: "pc",
      position: { x: 5, y: 5 },
      abilities: { str: 20, dex: 14, con: 16, int: 13, wis: 10, cha: 10 },
      hp: 120,
      bab: 13,
      attacks: [],
    });
    gunther.facing = 90;
    const foeA = makeCombatant({
      id: "foe-a",
      name: "Orc A",
      team: "monsters",
      kind: "monster",
      position: { x: 5, y: 6 },
      abilities: { str: 12, dex: 10, con: 12, int: 8, wis: 8, cha: 8 },
      hp: 20,
      bab: 2,
      attacks: [],
    });
    const foeB = makeCombatant({
      id: "foe-b",
      name: "Orc B",
      team: "monsters",
      kind: "monster",
      position: { x: 4, y: 5 },
      abilities: { str: 12, dex: 10, con: 12, int: 8, wis: 8, cha: 8 },
      hp: 20,
      bab: 2,
      attacks: [],
    });
    const foeC = makeCombatant({
      id: "foe-c",
      name: "Orc C",
      team: "monsters",
      kind: "monster",
      position: { x: 5, y: 4 },
      abilities: { str: 12, dex: 10, con: 12, int: 8, wis: 8, cha: 8 },
      hp: -12,
      bab: 2,
      attacks: [],
    });
    foeC.conditions = ["dead"];

    const combat: CombatState = {
      seed: 1,
      rngState: 1,
      round: 1,
      turnIndex: 0,
      initiative: [
        { id: "gunther", total: 20, dex: 14 },
        { id: "foe-a", total: 10, dex: 10 },
        { id: "foe-b", total: 9, dex: 10 },
        { id: "foe-c", total: 8, dex: 10 },
      ],
      combatants: [gunther, foeA, foeB, foeC],
      map: { width: 12, height: 12, walls: [] },
      log: [],
      status: "active",
      actionLog: [],
    };

    const whirlwindFx = {
      actorId: "gunther",
      targetId: "foe-a",
      attackId: "longsword",
      attackKind: "melee" as const,
      outcome: "crit" as const,
      killed: true,
      whirlwind: {
        groupId: "whirlwind:r1:t0:a1:l1",
        reachFeet: 5,
        impacts: [
          { targetId: "foe-a", outcome: "hit" as const, damage: 9, killed: false },
          { targetId: "foe-b", outcome: "miss" as const, killed: false },
          { targetId: "foe-c", outcome: "crit" as const, damage: 21, killed: true },
        ],
      },
    };

    const mount = document.createElement("div");
    Object.defineProperty(mount, "clientWidth", { value: 960, configurable: true });
    Object.defineProperty(mount, "clientHeight", { value: 640, configurable: true });
    document.body.appendChild(mount);

    const impacts: string[] = [];
    const onFxDone = vi.fn();
    board = new BoardScene(
      mount,
      createProps({
        combat,
        currentId: "gunther",
        holdFalls: true,
        fx: [],
        onFxImpact: (impact) => impacts.push(impact.targetId),
        onFxDone,
      }),
    );
    const inspect = board as unknown as InspectBoard;
    const guntherMini = inspect.minis.get("gunther")!;
    const startPos = guntherMini.root.position.clone();

    board.update(
      createProps({
        combat,
        currentId: "gunther",
        holdFalls: true,
        fx: [whirlwindFx],
        onFxImpact: (impact) => impacts.push(impact.targetId),
        onFxDone,
      }),
    );

    // Avança frames ao longo do giro 360° e verifica zero translação do ator
    for (let step = 0; step < 30; step++) {
      advanceBoardFrames(board, 1, 40);
      await Promise.resolve();
      expect(guntherMini.root.position.x).toBeCloseTo(startPos.x, 5);
      expect(guntherMini.root.position.z).toBeCloseTo(startPos.z, 5);
    }
    // Permite resolver reações/fall timers
    await new Promise((resolve) => setTimeout(resolve, 650));
    advanceBoardFrames(board, 15, 50);
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(impacts).toEqual(["foe-a", "foe-b", "foe-c"]);
    expect(onFxDone).toHaveBeenCalledTimes(1);
    expect(guntherMini.root.position.x).toBeCloseTo(startPos.x, 5);
    expect(guntherMini.root.position.z).toBeCloseTo(startPos.z, 5);

    // Modo reducedMotion: dispara os 3 impactos e conclui sem rotação
    board.dispose();
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const reducedImpacts: string[] = [];
    const reducedDone = vi.fn();
    board = new BoardScene(
      mount,
      createProps({
        combat,
        currentId: "gunther",
        holdFalls: true,
        fx: [whirlwindFx],
        onFxImpact: (impact) => reducedImpacts.push(impact.targetId),
        onFxDone: reducedDone,
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(reducedImpacts).toEqual(["foe-a", "foe-b", "foe-c"]);
    expect(reducedDone).toHaveBeenCalledTimes(1);
  });
});

describe("Aro laranja independente de flanqueamento", () => {
  it("mostra antes do ataque, não substitui anel de turno/base, não recebe raycast e desaparece ao mover ou ocultar testemunho", () => {
    const attack = { id: "sword", name: "Espada", kind: "melee" as const, damage: "1d8",
      damageType: "slashing" as const, critRange: 19, critMultiplier: 2,
      reachFeet: 5, rangeIncrement: 0, attackBonus: 0, damageBonus: 0 };
    const unit = (id: string, team: "party" | "monsters", x: number) => makeCombatant({
      id, name: id, team, position: { x, y: 5 }, kind: team === "party" ? "pc" : "monster",
      abilities: { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 30, bab: 5, attacks: [attack],
    });
    const combat: CombatState = {
      seed: 1, rngState: 1, round: 1, turnIndex: 0, status: "active",
      initiative: [{ id: "target", total: 20, dex: 12 }, { id: "a", total: 12, dex: 12 }, { id: "b", total: 10, dex: 12 }],
      combatants: [unit("a", "party", 4), unit("target", "monsters", 5), unit("b", "party", 6)],
      map: { width: 12, height: 12, walls: [] }, log: [], actionLog: [],
    };
    board = new BoardScene(mount, createProps({ combat, currentId: "target" }));
    const inspect = board as unknown as InspectBoard;
    const target = inspect.minis.get("target")!;
    expect(target.flankRing.visible).toBe(true);
    expect(target.turnRing.visible).toBe(true);
    expect(target.base.visible).toBe(true);
    expect((target.flankRing.material as THREE.MeshBasicMaterial).color.getHex()).toBe(0xff851b);
    const hits: THREE.Intersection[] = [];
    target.flankRing.raycast(new THREE.Raycaster(), hits);
    expect(hits).toEqual([]);
    const after = structuredClone(combat);
    after.combatants.find(c => c.id === "b")!.position = { x: 8, y: 5 };
    board.update(createProps({ combat: after, currentId: "target" }));
    expect(target.flankRing.visible).toBe(false);
    expect(target.turnRing.visible).toBe(true);
    board.update(createProps({ combat, currentId: "target" }));
    expect(target.flankRing.visible).toBe(true);
    const projected = projectCampaignCombatForViewer({ combat, vision: null }).combat;
    board.update(createProps({ combat: { ...projected, combatants: projected.combatants.filter(c => c.id !== "b") },
      currentId: "target" }));
    expect(target.flankRing.visible).toBe(false);
    expect(target.turnRing.visible).toBe(true);
  });
});
