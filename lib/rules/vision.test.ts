import { describe, expect, test } from "vitest";
import { getRace } from "@/lib/data/srd/races";
import { VERTICAL_ARENA_MAP } from "@/lib/game/arena-vertical-map";
import { CAMPFIRE_CELL, CAMPFIRE_CLEARING_MAP } from "@/lib/tabletop/scene";
import type { ArenaMap } from "./types";
import {
  CELL_VISION_CODE,
  LIGHT_SOURCE_PRESETS,
  accumulateExplored,
  buildViewerVisionProjection,
  collectSpellLightSources,
  computeLightField,
  computeObserverVision,
  computeTargetConcealmentPercent,
  createInitialSessionVisionState,
  decodeExploredBitset,
  describeVisionBadges,
  encodeExploredBitset,
  evaluateSpotVsHide,
  getVisionOpaqueWalls,
  hasVisionLineOfSight,
  hasSpecialSenseToTarget,
  isPositionVisibleInProjection,
  isTargetPreciselyDetected,
  isCombatantInvisible,
  mergeVisionGrids,
  parseMonsterVisionQualities,
  resolveVisionProfile,
  type LightSource,
  type VisionObserver,
} from "./vision";

function cellCode(grid: Uint8Array | readonly number[], width: number, x: number, y: number): number {
  return grid[y * width + x] ?? -1;
}

describe("D&D 3.5 vision profiles & SRD races", () => {
  test("resolves official 3.5e racial senses (human, elf, half-elf, gnome, dwarf, half-orc, halfling)", () => {
    expect(getRace("human").vision).toEqual({ lowLightMultiplier: 1, darkvisionFeet: 0 });
    expect(getRace("halfling").vision).toEqual({ lowLightMultiplier: 1, darkvisionFeet: 0 });
    expect(getRace("elf").vision).toEqual({ lowLightMultiplier: 2, darkvisionFeet: 0 });
    expect(getRace("half-elf").vision).toEqual({ lowLightMultiplier: 2, darkvisionFeet: 0 });
    expect(getRace("gnome").vision).toEqual({ lowLightMultiplier: 2, darkvisionFeet: 0 });
    expect(getRace("dwarf").vision).toEqual({ lowLightMultiplier: 1, darkvisionFeet: 60 });
    expect(getRace("half-orc").vision).toEqual({ lowLightMultiplier: 1, darkvisionFeet: 60 });

    const elf = resolveVisionProfile({ raceId: "elf" });
    expect(describeVisionBadges(elf)).toContain("Visão na penumbra (×2)");

    const dwarf = resolveVisionProfile({ raceId: "dwarf" });
    expect(describeVisionBadges(dwarf)).toContain("Visão no escuro 18 m");
  });

  test("sleeping, unconscious, dead, and blinded close visual perception; spells & monster qualities extend it", () => {
    const sleepingElf = resolveVisionProfile({ raceId: "elf", stance: "sleeping" });
    expect(sleepingElf.blinded).toBe(true);
    expect(sleepingElf.blindedReason).toBe("Dormindo");

    const blindedHuman = resolveVisionProfile({ raceId: "human", conditions: ["blinded"] });
    expect(blindedHuman.blinded).toBe(true);
    expect(blindedHuman.blindedReason).toBe("Cego");

    const darkvisionBuffedHuman = resolveVisionProfile({
      raceId: "human",
      activeEffects: [
        {
          id: "ef-1",
          effectSpecId: "spell:darkvision",
          appliedRound: 1,
          conditions: [],
        },
      ],
    });
    expect(darkvisionBuffedHuman.darkvisionFeet).toBe(60);

    const dragonSenses = parseMonsterVisionQualities(
      "Blindsense 60 ft., darkvision 120 ft., low-light vision, see invisibility",
    );
    expect(dragonSenses).toEqual({
      blindsenseFeet: 60,
      darkvisionFeet: 120,
      lowLightMultiplier: 2,
      seeInvisibility: true,
    });
  });

  test("blindsense does not negate concealment and sleeping disables actual blindsight", () => {
    const blindSense = resolveVisionProfile({ specialQualities: "Blindsense 60 ft." });
    expect(blindSense.blindsenseFeet).toBe(60);
    expect(blindSense.blindsightFeet).toBe(0);
    expect(resolveVisionProfile({ specialQualities: "Blindsight 60 ft.", stance: "sleeping" }).blindsightFeet).toBe(0);
    expect(resolveVisionProfile({ specialQualities: "Blindsight 60 ft.", conditions: ["blinded"] }).blindsightFeet).toBe(60);
    expect(resolveVisionProfile({ conditions: ["dead"], override: { blindsightFeet: 60, blinded: false } })).toMatchObject({ blinded: true, blindsightFeet: 0 });
  });
});

describe("Vision line of sight & wall separation", () => {
  test("campfire cell and low camp props stay visually transparent while perimeter boulders block vision", () => {
    const opaque = getVisionOpaqueWalls(CAMPFIRE_CLEARING_MAP);
    expect(opaque.has("7,5")).toBe(false); // fogueira não bloqueia visão
    expect(opaque.has("4,4")).toBe(false); // barril baixo não bloqueia visão
    expect(opaque.has("2,2")).toBe(true);  // rocha alta oeste bloqueia visão
    expect(opaque.has("13,2")).toBe(true); // rocha alta leste bloqueia visão

    // Observador ao norte da fogueira (7,3) enxerga através da fogueira (7,5) até o sul (7,8)
    expect(hasVisionLineOfSight(CAMPFIRE_CLEARING_MAP, { x: 7, y: 3 }, { x: 7, y: 8 })).toBe(true);

    // Rocha em (2,2) aparece na face frontal mas bloqueia (0,0) atrás dela
    expect(hasVisionLineOfSight(CAMPFIRE_CLEARING_MAP, { x: 5, y: 5 }, { x: 2, y: 2 })).toBe(true);
    expect(hasVisionLineOfSight(CAMPFIRE_CLEARING_MAP, { x: 5, y: 5 }, { x: 0, y: 0 })).toBe(false);
  });

  test("diagonal corner pinch between two opaque walls prevents light leak", () => {
    const map: ArenaMap = {
      width: 6,
      height: 6,
      walls: ["2,1", "1,2"],
    };
    expect(hasVisionLineOfSight(map, { x: 1, y: 1 }, { x: 2, y: 2 })).toBe(false);
  });

  test("respects 3D terrain elevation and eye height in vertical-arena", () => {
    // Torre sudeste em (10,8) tem elevação 10 pés; enxerga por cima do caixote de 4 pés em (7,5)
    expect(
      hasVisionLineOfSight(VERTICAL_ARENA_MAP, { x: 10, y: 8 }, { x: 5, y: 4 }, {
        fromSize: "medium",
      }),
    ).toBe(true);

    // Caixote oeste em (5,6) tem 4 pés: Médio de pé (olhos 4,5 pés) enxerga por cima;
    // Médio caído (prone, olhos 2 pés) de (4,6) para (6,6) tem linha de visão bloqueada.
    const proneBlocked = hasVisionLineOfSight(
      VERTICAL_ARENA_MAP,
      { x: 4, y: 6 },
      { x: 6, y: 6 },
      { fromSize: "medium", fromProne: true, toSize: "medium" },
    );
    const standingClear = hasVisionLineOfSight(
      VERTICAL_ARENA_MAP,
      { x: 4, y: 6 },
      { x: 6, y: 6 },
      { fromSize: "medium", fromProne: false, toSize: "medium" },
    );
    expect(standingClear).toBe(true);
    expect(proneBlocked).toBe(false);
  });

  test("respects airborne observer 3D elevation over low obstacles and ceiling occlusion", () => {
    const map: ArenaMap = {
      width: 10,
      height: 6,
      walls: [],
      ceilingFeet: 60,
      terrainLayout: {
        version: 1,
        revision: "aerial-vis-test",
        defaultCeilingFeet: 60,
        surfaces: [
          { cell: "4,3", elevationFeet: 10, kind: "ledge", support: "walkable" },
        ],
        solids: [
          { cell: "4,3", bottomFeet: 0, topFeet: 10 },
        ],
        ceilings: [
          { cell: "5,3", ceilingFeet: 20 },
        ],
        transitions: [],
      },
    };

    // No solo em (2,3), bloco sólido de 10 pés em (4,3) bloqueia LoS para (6,3) no solo
    expect(
      hasVisionLineOfSight(map, { x: 2, y: 3 }, { x: 6, y: 3 }, { fromElevationFeet: 0, toElevationFeet: 0 }),
    ).toBe(false);

    // Voando a 15 pés em (2,3), observador enxerga por cima do bloco de 10 pés até (6,3) no solo!
    expect(
      hasVisionLineOfSight(map, { x: 2, y: 3 }, { x: 6, y: 3 }, { fromElevationFeet: 15, toElevationFeet: 0 }),
    ).toBe(true);

    // Voando a 30 pés em (2,3) tentando olhar horizontalmente para (7,3) a 30 pés atravessando arco de teto 20 pés em (5,3) -> BLOQUEADO!
    expect(
      hasVisionLineOfSight(map, { x: 2, y: 3 }, { x: 7, y: 3 }, { fromElevationFeet: 30, toElevationFeet: 30 }),
    ).toBe(false);
  });
});

describe("Campfire lighting: Human vs Elf (Low-Light ×2) vs Dwarf (Darkvision 60 ft)", () => {
  const campfireSource: LightSource = {
    id: "camp-fire",
    label: LIGHT_SOURCE_PRESETS.campfire.label,
    kind: "campfire",
    anchor: { kind: "cell", position: CAMPFIRE_CELL },
    brightFeet: LIGHT_SOURCE_PRESETS.campfire.brightFeet, // 15 pés (3 quad.)
    dimFeet: LIGHT_SOURCE_PRESETS.campfire.dimFeet,       // 25 pés (5 quad.)
    active: true,
    colorHex: LIGHT_SOURCE_PRESETS.campfire.colorHex,
  };

  test("in total darkness with campfire lit, Elf doubles fire radius and Dwarf sees dark forest in darkvision", () => {
    const lightField = computeLightField(CAMPFIRE_CLEARING_MAP, [campfireSource]);

    const human: VisionObserver = {
      id: "human",
      position: { x: 7, y: 3 },
      size: "medium",
      profile: resolveVisionProfile({ raceId: "human" }),
    };
    const elf: VisionObserver = {
      id: "elf",
      position: { x: 7, y: 3 },
      size: "medium",
      profile: resolveVisionProfile({ raceId: "elf" }),
    };
    const dwarf: VisionObserver = {
      id: "dwarf",
      position: { x: 7, y: 3 },
      size: "medium",
      profile: resolveVisionProfile({ raceId: "dwarf" }),
    };

    const humanGrid = computeObserverVision(CAMPFIRE_CLEARING_MAP, human, {
      ambientLight: "darkness",
      lightField,
    });
    const elfGrid = computeObserverVision(CAMPFIRE_CLEARING_MAP, elf, {
      ambientLight: "darkness",
      lightField,
    });
    const dwarfGrid = computeObserverVision(CAMPFIRE_CLEARING_MAP, dwarf, {
      ambientLight: "darkness",
      lightField,
    });

    const w = CAMPFIRE_CLEARING_MAP.width;

    // Célula a 15 pés da fogueira (7,2): luz clara para todos
    expect(cellCode(humanGrid, w, 7, 2)).toBe(CELL_VISION_CODE["visible-bright"]);
    expect(cellCode(elfGrid, w, 7, 2)).toBe(CELL_VISION_CODE["visible-bright"]);
    expect(cellCode(dwarfGrid, w, 7, 2)).toBe(CELL_VISION_CODE["visible-bright"]);

    // Célula a 25 pés da fogueira (12,5): penumbra para Humano e Anão, luz clara para Elfo (<= 30 pés)
    expect(cellCode(humanGrid, w, 12, 5)).toBe(CELL_VISION_CODE["visible-dim"]);
    expect(cellCode(elfGrid, w, 12, 5)).toBe(CELL_VISION_CODE["visible-bright"]);
    expect(cellCode(dwarfGrid, w, 12, 5)).toBe(CELL_VISION_CODE["visible-dim"]);

    // Célula a 35 pés da fogueira (14,5): breu para Humano (0), penumbra para Elfo (3), Visão no Escuro para Anão (2)
    expect(cellCode(humanGrid, w, 14, 5)).toBe(CELL_VISION_CODE.unexplored);
    expect(cellCode(elfGrid, w, 14, 5)).toBe(CELL_VISION_CODE["visible-dim"]);
    expect(cellCode(dwarfGrid, w, 14, 5)).toBe(CELL_VISION_CODE["visible-darkvision"]);
  });

  test("when campfire is extinguished in darkness, Human & Elf are blind beyond own cell while Dwarf keeps 60 ft darkvision", () => {
    const emptyField = computeLightField(CAMPFIRE_CLEARING_MAP, [{ ...campfireSource, active: false }]);
    const w = CAMPFIRE_CLEARING_MAP.width;

    const humanGrid = computeObserverVision(
      CAMPFIRE_CLEARING_MAP,
      { id: "h", position: { x: 7, y: 3 }, size: "medium", profile: resolveVisionProfile({ raceId: "human" }) },
      { ambientLight: "darkness", lightField: emptyField },
    );
    const elfGrid = computeObserverVision(
      CAMPFIRE_CLEARING_MAP,
      { id: "e", position: { x: 7, y: 3 }, size: "medium", profile: resolveVisionProfile({ raceId: "elf" }) },
      { ambientLight: "darkness", lightField: emptyField },
    );
    const dwarfGrid = computeObserverVision(
      CAMPFIRE_CLEARING_MAP,
      { id: "d", position: { x: 7, y: 3 }, size: "medium", profile: resolveVisionProfile({ raceId: "dwarf" }) },
      { ambientLight: "darkness", lightField: emptyField },
    );

    // Próprio quadrado sempre visível
    expect(cellCode(humanGrid, w, 7, 3)).toBe(CELL_VISION_CODE["visible-dim"]);
    expect(cellCode(elfGrid, w, 7, 3)).toBe(CELL_VISION_CODE["visible-dim"]);
    // Quadrado a 15 pés (7,0) no breu absoluto: só o Anão enxerga!
    expect(cellCode(humanGrid, w, 7, 0)).toBe(CELL_VISION_CODE.unexplored);
    expect(cellCode(elfGrid, w, 7, 0)).toBe(CELL_VISION_CODE.unexplored);
    expect(cellCode(dwarfGrid, w, 7, 0)).toBe(CELL_VISION_CODE["visible-darkvision"]);
  });

  test("under moonlight (dim ambient) with no campfire, Elf sees clearly twice as far as Human", () => {
    const w = CAMPFIRE_CLEARING_MAP.width;
    const humanGrid = computeObserverVision(
      CAMPFIRE_CLEARING_MAP,
      { id: "h", position: { x: 7, y: 5 }, size: "medium", profile: resolveVisionProfile({ raceId: "human" }) },
      { ambientLight: "dim", lightField: [] },
    );
    const elfGrid = computeObserverVision(
      CAMPFIRE_CLEARING_MAP,
      { id: "e", position: { x: 7, y: 5 }, size: "medium", profile: resolveVisionProfile({ raceId: "elf" }) },
      { ambientLight: "dim", lightField: [] },
    );

    // 25 pés (12,5): penumbra para Humano, claro sob o luar para Elfo
    expect(cellCode(humanGrid, w, 12, 5)).toBe(CELL_VISION_CODE["visible-dim"]);
    expect(cellCode(elfGrid, w, 12, 5)).toBe(CELL_VISION_CODE["visible-bright"]);
    // 40 pés (15,5): fora do alcance do Humano, ainda visível em penumbra para Elfo
    expect(cellCode(humanGrid, w, 15, 5)).toBe(CELL_VISION_CODE.unexplored);
    expect(cellCode(elfGrid, w, 15, 5)).toBe(CELL_VISION_CODE["visible-dim"]);
  });

  test("sleeping hero sees only own square even next to a bright campfire", () => {
    const lightField = computeLightField(CAMPFIRE_CLEARING_MAP, [campfireSource]);
    const w = CAMPFIRE_CLEARING_MAP.width;
    const sleeperGrid = computeObserverVision(
      CAMPFIRE_CLEARING_MAP,
      {
        id: "sleeper",
        position: { x: 5, y: 5 },
        size: "medium",
        profile: resolveVisionProfile({ raceId: "dwarf", stance: "sleeping" }),
      },
      { ambientLight: "darkness", lightField },
    );
    expect(cellCode(sleeperGrid, w, 5, 5)).toBe(CELL_VISION_CODE["visible-dim"]);
    expect(cellCode(sleeperGrid, w, 6, 5)).toBe(CELL_VISION_CODE.unexplored);
  });

  test("standard D&D 3.5e torch (20 ft bright / 40 ft dim) follows actor position", () => {
    const map: ArenaMap = { width: 20, height: 10, walls: [] };
    const torch: LightSource = {
      id: "hero-torch",
      label: "Tocha",
      kind: "torch",
      anchor: { kind: "actor", actorId: "hero-1" },
      brightFeet: LIGHT_SOURCE_PRESETS.torch.brightFeet,
      dimFeet: LIGHT_SOURCE_PRESETS.torch.dimFeet,
      active: true,
    };
    const positions = new Map([["hero-1", { x: 2, y: 5 }]]);
    const lightField = computeLightField(map, [torch], { actorPositions: positions });
    const grid = computeObserverVision(
      map,
      { id: "hero-1", position: { x: 2, y: 5 }, size: "medium", profile: resolveVisionProfile({ raceId: "human" }) },
      { ambientLight: "darkness", lightField },
    );
    expect(cellCode(grid, 20, 6, 5)).toBe(CELL_VISION_CODE["visible-bright"]); // 20 pés
    expect(cellCode(grid, 20, 10, 5)).toBe(CELL_VISION_CODE["visible-dim"]);   // 40 pés
    expect(cellCode(grid, 20, 11, 5)).toBe(CELL_VISION_CODE.unexplored);      // 45 pés
  });
});

describe("Exploration bitset memory, merging & viewer projection", () => {
  test("bitset round-trips cleanly and preserves explored memory after moving away", () => {
    const cellCount = CAMPFIRE_CLEARING_MAP.width * CAMPFIRE_CLEARING_MAP.height;
    const raw = new Uint8Array(cellCount);
    raw[0] = 1;
    raw[42] = 1;
    raw[cellCount - 1] = 1;

    const encoded = encodeExploredBitset(raw);
    expect(encoded.length).toBeLessThan(40);
    const decoded = decodeExploredBitset(encoded, cellCount);
    expect(Array.from(decoded)).toEqual(Array.from(raw));

    const vision = createInitialSessionVisionState({
      enabled: true,
      mode: "individual",
      ambientLight: "darkness",
      lightSources: [],
    });
    const dwarfAtWest: VisionObserver = {
      id: "d",
      position: { x: 1, y: 5 },
      size: "medium",
      profile: resolveVisionProfile({ raceId: "dwarf" }),
    };
    const step1 = buildViewerVisionProjection({
      map: CAMPFIRE_CLEARING_MAP,
      vision,
      observers: [dwarfAtWest],
      exploredKey: "d",
    });
    const explored1 = accumulateExplored(new Uint8Array(cellCount), Uint8Array.from(step1.cells));
    vision.exploredByKey["d"] = encodeExploredBitset(explored1);

    // Anão adormece -> células antes vistas viram memória explorada (1), não desaparecem para 0
    const step2 = buildViewerVisionProjection({
      map: CAMPFIRE_CLEARING_MAP,
      vision,
      observers: [
        {
          ...dwarfAtWest,
          profile: resolveVisionProfile({ raceId: "dwarf", stance: "sleeping" }),
        },
      ],
      exploredKey: "d",
    });
    expect(cellCode(step2.cells, CAMPFIRE_CLEARING_MAP.width, 3, 5)).toBe(CELL_VISION_CODE.explored);
    expect(isPositionVisibleInProjection(step2, { x: 3, y: 5 })).toBe(false);
    expect(isPositionVisibleInProjection(step2, { x: 1, y: 5 })).toBe(true);
  });

  test("party mode merges multiple observers taking highest visibility per cell", () => {
    const a = Uint8Array.from([0, 1, 2, 3, 4]);
    const b = Uint8Array.from([2, 0, 4, 1, 2]);
    expect(Array.from(mergeVisionGrids([a, b], 5))).toEqual([2, 1, 4, 3, 4]);
  });

  test("light around a corner illuminates visible cells without exposing its hidden origin", () => {
    const map: ArenaMap = { width: 7, height: 6, walls: ["3,2", "3,3"] };
    const observer: VisionObserver = { id: "hero", position: { x: 1, y: 2 }, size: "medium",
      profile: resolveVisionProfile({ raceId: "human" }) };
    const source: LightSource = { id: "private-light", label: "Hidden", kind: "torch",
      anchor: { kind: "cell", position: { x: 5, y: 2 } }, brightFeet: 20, dimFeet: 40, active: true };
    const proj = buildViewerVisionProjection({ map, observers: [observer],
      vision: createInitialSessionVisionState({ enabled: true, mode: "individual",
        ambientLight: "darkness", lightSources: [source] }) });
    expect(isPositionVisibleInProjection(proj, { x: 5, y: 2 })).toBe(false);
    expect(isPositionVisibleInProjection(proj, { x: 3, y: 1 })).toBe(true);
    expect(proj.visibleLightSources).toHaveLength(0);
  });

  test("does not leak hidden enemy light sources behind opaque walls", () => {
    const map: ArenaMap = {
      width: 10,
      height: 5,
      walls: ["5,0", "5,1", "5,2", "5,3", "5,4"],
    };
    const vision = createInitialSessionVisionState({
      enabled: true,
      mode: "individual",
      ambientLight: "darkness",
      lightSources: [
        {
          id: "hidden-goblin-torch",
          label: "Tocha inimiga",
          kind: "torch",
          anchor: { kind: "cell", position: { x: 8, y: 2 } },
          brightFeet: 20,
          dimFeet: 40,
          active: true,
        },
      ],
    });
    const proj = buildViewerVisionProjection({
      map,
      vision,
      observers: [
        {
          id: "hero",
          position: { x: 2, y: 2 },
          size: "medium",
          profile: resolveVisionProfile({ raceId: "human" }),
        },
      ],
    });
    expect(proj.visibleLightSources).toHaveLength(0);
    // A parede em (5,2) NÃO recebe luz da tocha inimiga escondida atrás dela!
    expect(cellCode(proj.cells, 10, 5, 2)).toBe(CELL_VISION_CODE.unexplored);
  });
});

describe("F3: Directional bullseye lantern cone, spell lights, concealment 3.5e & Spot vs Hide", () => {
  test("bullseye lantern casts a 60° cone along actor facing (+X = 90°) and leaves behind/sides dark", () => {
    const map: ArenaMap = { width: 20, height: 11, walls: [] };
    const bullseye: LightSource = {
      id: "hero-bullseye",
      label: LIGHT_SOURCE_PRESETS["lantern-bullseye"].label,
      kind: "lantern-bullseye",
      anchor: { kind: "actor", actorId: "hero-1" },
      brightFeet: LIGHT_SOURCE_PRESETS["lantern-bullseye"].brightFeet, // 60 pés
      dimFeet: LIGHT_SOURCE_PRESETS["lantern-bullseye"].dimFeet,       // 120 pés
      active: true,
    };
    const positions = new Map([["hero-1", { x: 5, y: 5 }]]);
    const facings = new Map([["hero-1", 90]]); // olhando para Leste (+X)

    const lightField = computeLightField(map, [bullseye], {
      actorPositions: positions,
      actorFacings: facings,
    });
    const grid = computeObserverVision(
      map,
      { id: "hero-1", position: { x: 5, y: 5 }, size: "medium", profile: resolveVisionProfile({ raceId: "human" }) },
      { ambientLight: "darkness", lightField },
    );

    // À frente (+X, 40 pés -> x=13, y=5): iluminado em luz clara!
    expect(cellCode(grid, 20, 13, 5)).toBe(CELL_VISION_CODE["visible-bright"]);
    // Atrás (-X -> x=2, y=5) e lateral perpendicular (x=5, y=2): no breu!
    expect(cellCode(grid, 20, 2, 5)).toBe(CELL_VISION_CODE.unexplored);
    expect(cellCode(grid, 20, 5, 2)).toBe(CELL_VISION_CODE.unexplored);
  });

  test("collectSpellLightSources maps spell:light, spell:daylight and spell:darkness ActiveEffects", () => {
    const sources = collectSpellLightSources([
      {
        id: "wiz",
        name: "Mago",
        conditions: [],
        activeEffects: [
          { id: "e1", effectSpecId: "spell:light", appliedRound: 1, conditions: [] },
          { id: "e2", effectSpecId: "spell:darkness", appliedRound: 1, conditions: [] },
        ],
      },
      {
        id: "dead-cleric",
        name: "Caído",
        conditions: ["dead"],
        activeEffects: [{ id: "e3", effectSpecId: "spell:daylight", appliedRound: 1, conditions: [] }],
      },
    ]);
    expect(sources).toHaveLength(2);
    expect(sources.some((s) => s.kind === "spell-light" && s.brightFeet === 20)).toBe(true);
    expect(sources.some((s) => s.polarity === "darkness" && s.dimFeet === 20)).toBe(true);
  });

  test("magical Darkness creates shadowy illumination, even against low-light/darkvision; Daylight overlap restores prevailing light", () => {
    const map: ArenaMap = { width: 12, height: 8, walls: [] };
    const target = { position: { x: 6, y: 4 }, size: "medium" as const };
    const position = { x: 3, y: 4 };
    const dark: LightSource = { id: "dark", label: "Escuridão", kind: "custom",
      anchor: {kind: "cell", position: target.position}, brightFeet: 0, dimFeet: 20,
      active: true, polarity: "darkness", magicalDarkness: true };
    const torch: LightSource = { ...dark, id: "torch", kind: "torch",
      polarity: "light", magicalDarkness: false, brightFeet: 20, dimFeet: 40 };
    const daylight: LightSource = { ...torch, id: "daylight", kind: "spell-daylight",
      brightFeet: 60, dimFeet: 120 };
    for (const raceId of ["human", "elf", "dwarf"]) {
      const attacker = { id: raceId, position, size: "medium" as const, profile: resolveVisionProfile({raceId}) };
      const field = computeLightField(map, [dark, torch]);
      expect(cellCode(computeObserverVision(map, attacker, {ambientLight: "darkness", lightField: field}), 12, 6, 4))
        .toBe(CELL_VISION_CODE["visible-dim"]);
      expect(computeTargetConcealmentPercent({ map, attacker, target, ambientLight: "bright", lightSources: [dark, torch] }))
        .toBe(20);
      expect(computeTargetConcealmentPercent({ map, attacker, target, ambientLight: "bright", lightSources: [dark, daylight] }))
        .toBe(0);
    }
    const attacker = { id: "blindseer", position, size: "medium" as const,
      profile: resolveVisionProfile({ specialQualities: "Blindsight 60 ft." }) };
    expect(computeTargetConcealmentPercent({map, attacker, target, ambientLight: "darkness", lightSources: [dark]})).toBe(0);
    const human = { id: "human", position, size: "medium" as const, profile: resolveVisionProfile({raceId: "human"}) };
    expect(computeTargetConcealmentPercent({map, attacker: human, target, ambientLight: "darkness", lightSources: [dark, daylight]})).toBe(50);
  });

  test("Blindsense senses nearby presence but does not reveal a square or remove total concealment; Blindsight uses 3D LoE", () => {
    const map: ArenaMap = { width: 12, height: 8, walls: [], ceilingFeet: 150 };
    const position = { x: 2, y: 2 };
    const target = { position: { x: 4, y: 2 }, size: "medium" as const, elevationFeet: 0 };
    const sense: VisionObserver = { id: "sense", position, size: "medium", elevationFeet: 0,
      profile: resolveVisionProfile({ specialQualities: "Blindsense 40 ft." }) };
    const sight: VisionObserver = { ...sense, profile: resolveVisionProfile({ specialQualities: "Blindsight 40 ft.", conditions: ["blinded"] }) };
    expect(describeVisionBadges(sense.profile)).toContain("Percepção às cegas 12 m");
    expect(hasSpecialSenseToTarget(map, sense, target, "blindsense")).toBe(true);
    expect(hasSpecialSenseToTarget(map, sense, target, "blindsight")).toBe(false);
    expect(cellCode(computeObserverVision(map, sense, {ambientLight: "darkness",lightField: []}), map.width, 4, 2)).toBe(0);
    expect(computeTargetConcealmentPercent({map, attacker: sense, target, ambientLight: "darkness",lightSources: []})).toBe(50);
    expect(computeTargetConcealmentPercent({map, attacker: sight, target, ambientLight: "darkness",lightSources: []})).toBe(0);
    const high = { ...target, elevationFeet: 100 };
    expect(hasSpecialSenseToTarget(map, sense, high, "blindsense")).toBe(false);
    expect(hasSpecialSenseToTarget(map, sight, high, "blindsight")).toBe(false);
    expect(computeTargetConcealmentPercent({map, attacker: sight, target: high, ambientLight: "darkness",lightSources: []})).toBe(50);
    const glass = { ...map, walls: ["3,2"], transparentWalls: ["3,2"] };
    expect(hasVisionLineOfSight(glass, position, target.position)).toBe(true);
    expect(hasSpecialSenseToTarget(glass, sense, target, "blindsense")).toBe(false);
    expect(hasSpecialSenseToTarget(glass, sight, target, "blindsight")).toBe(false);
    expect(computeTargetConcealmentPercent({map: glass, attacker: sight, target, ambientLight: "bright",lightSources: []})).toBe(50);
    for (const condition of ["sleeping", "unconscious", "dead"] as const) {
      const asleep = { ...sense, profile: resolveVisionProfile({ specialQualities: "Blindsense 40 ft., Blindsight 40 ft.", conditions: [condition] }) };
      expect(hasSpecialSenseToTarget(map, asleep, target, "blindsense")).toBe(false);
      expect(hasSpecialSenseToTarget(map, asleep, target, "blindsight")).toBe(false);
    }
  });

  test("Invisibilidade adjudicada: visão real, não detecção passiva; sentidos não furam paredes", () => {
    const map: ArenaMap = { width: 35, height: 8, walls: [] };
    const target = { position: { x: 4, y: 2 }, size: "medium" as const, invisible: true };
    const observer = { id: "human", position: { x: 2, y: 2 }, size: "medium" as const,
      profile: resolveVisionProfile({ raceId: "human" }) };
    const override = { forcedVisible: [], forcedHidden: [] };
    const effect = (id: string) => ({ id, effectSpecId: "spell:" + id, appliedRound: 1, conditions: [] });
    const detector = (id: string) => ({ ...observer, profile: resolveVisionProfile({ activeEffects: [effect(id)] }) });
    const detected = (o: VisionObserver, t = target, scene = map, ambientLight: "bright" | "darkness" = "bright") =>
      isTargetPreciselyDetected({ map: scene, observer: o, target: t, gmOverride: override,
        visualProjection: { enabled: true, width: scene.width, height: scene.height,
          cells: computeObserverVision(scene, o, {ambientLight, lightField: []}) }});
    const concealment = (o: VisionObserver) => computeTargetConcealmentPercent({ map, attacker: o, target, ambientLight: "bright", lightSources: [] });
    expect(isCombatantInvisible({ activeEffects: [effect("invisibility")] })).toBe(true);
    expect(isCombatantInvisible({ activeEffects: [{ ...effect("invisibility"), remainingRounds: 0 }] })).toBe(false);
    expect(detected(observer)).toBe(false);
    expect(concealment(observer)).toBe(50);
    const see = detector("see-invisibility");
    expect(detected(see)).toBe(true);
    expect(concealment(see)).toBe(0);
    const blind = { ...see, profile: { ...see.profile, blinded: true } };
    expect(detected(blind)).toBe(false);
    const sense = { ...observer, profile: resolveVisionProfile({ specialQualities: "Blindsense 40 ft." }) };
    expect(detected(sense)).toBe(false);
    expect(concealment(sense)).toBe(50);
    const sight = { ...observer, profile: resolveVisionProfile({ specialQualities: "Blindsight 40 ft." }) };
    expect(detected(sight)).toBe(true);
    expect(concealment(sight)).toBe(0);
    const trueSeeing = detector("true-seeing");
    expect(detected(trueSeeing)).toBe(true);
    expect(detected(trueSeeing, target, map, "darkness")).toBe(true);
    expect(detected(see, target, map, "darkness")).toBe(false);
    expect(detected(trueSeeing, { ...target, position: { x: 27, y: 2 } })).toBe(false);
    expect(detected(trueSeeing, target, { ...map, walls: ["3,2"] })).toBe(false);
    expect(detected(see, target, { ...map, walls: ["3,2"] })).toBe(false);
  });

  test("computeTargetConcealmentPercent follows PHB 3.5 (0% bright / 20% dim normal / 0% elf & dwarf / 50% darkness)", () => {
    const map: ArenaMap = { width: 16, height: 11, walls: [] };
    const torch: LightSource = {
      id: "t",
      label: "Tocha",
      kind: "torch",
      anchor: { kind: "cell", position: { x: 2, y: 5 } },
      brightFeet: 20,
      dimFeet: 40,
      active: true,
    };

    const human: VisionObserver = {
      id: "h",
      position: { x: 2, y: 5 },
      size: "medium",
      profile: resolveVisionProfile({ raceId: "human" }),
    };
    const elf: VisionObserver = {
      id: "e",
      position: { x: 2, y: 5 },
      size: "medium",
      profile: resolveVisionProfile({ raceId: "elf" }),
    };
    const dwarf: VisionObserver = {
      id: "d",
      position: { x: 2, y: 5 },
      size: "medium",
      profile: resolveVisionProfile({ raceId: "dwarf" }),
    };

    // Alvo a 30 pés (x=8, y=5): penumbra para Humano (20%), claro p/ Elfo (0%), no alcance do Anão (0%)
    expect(
      computeTargetConcealmentPercent({
        map,
        attacker: human,
        target: { position: { x: 8, y: 5 }, size: "medium" },
        ambientLight: "darkness",
        lightSources: [torch],
      }),
    ).toBe(20);
    expect(
      computeTargetConcealmentPercent({
        map,
        attacker: elf,
        target: { position: { x: 8, y: 5 }, size: "medium" },
        ambientLight: "darkness",
        lightSources: [torch],
      }),
    ).toBe(0);
    expect(
      computeTargetConcealmentPercent({
        map,
        attacker: dwarf,
        target: { position: { x: 8, y: 5 }, size: "medium" },
        ambientLight: "darkness",
        lightSources: [torch],
      }),
    ).toBe(0);

    // Alvo a 50 pés (x=12, y=5): breu total para Humano (50%), mas Anão (Darkvision 60 pés) tem 0%
    expect(
      computeTargetConcealmentPercent({
        map,
        attacker: human,
        target: { position: { x: 12, y: 5 }, size: "medium" },
        ambientLight: "darkness",
        lightSources: [torch],
      }),
    ).toBe(50);
    expect(
      computeTargetConcealmentPercent({
        map,
        attacker: dwarf,
        target: { position: { x: 12, y: 5 }, size: "medium" },
        ambientLight: "darkness",
        lightSources: [torch],
      }),
    ).toBe(0);
  });

  test("evaluateSpotVsHide applies official 3.5e -1 per 10 ft distance penalty", () => {
    // Elfo Patrulheiro com Observar +9 a 20 pés (-2) -> passivo 17 vence Esconder-se 16
    const elfSpot = evaluateSpotVsHide({
      observerSpotBonus: 9,
      targetHideTotal: 16,
      distanceFeet: 20,
    });
    expect(elfSpot.distancePenalty).toBe(-2);
    expect(elfSpot.spotTotal).toBe(17);
    expect(elfSpot.spotted).toBe(true);

    // Mesmo Elfo a 40 pés (-4) -> passivo 15 não detecta Esconder-se 16
    const farSpot = evaluateSpotVsHide({
      observerSpotBonus: 9,
      targetHideTotal: 16,
      distanceFeet: 40,
    });
    expect(farSpot.distancePenalty).toBe(-4);
    expect(farSpot.spotted).toBe(false);
  });
});
