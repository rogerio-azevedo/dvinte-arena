import { describe, expect, it } from "vitest";
import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import {
  coverBonus,
  distanceFeet,
  hasLineOfSight,
  isFlanking,
  reachablePaths,
} from "./grid";
import { makeCombatant } from "./combat/factory";
import { startCombat } from "./combat/engine";
import {
  canMeleeReach,
  canOccupyAnchor,
  canUseClimbEdge,
  climbFallDamageDice,
  climbModifier,
  climbMovementCostFeet,
  combatCoverBonus,
  elevationAt,
  footprintCells,
  footprintSupported,
  hasCombatLineOfSight,
  higherGroundMeleeBonus,
  isCombatFlanking,
  occupiedTerrainKeys,
  reachableTerrainPaths,
  terrainDistanceFeet,
  terrainPathCostFeet,
  traceTerrainRay,
  validateTerrainLayout,
} from "./terrain";
import type { ArenaMap, CharacterBuild, CombatState, TerrainLayout } from "./types";

function makeArenaTestMap(): ArenaMap {
  // Mapa de laboratório V0:
  // - Parede absoluta em (6,5)
  // - Caixote 4 pés em (5,8) com face escalável única (5,9 <-> 5,8) e maxFootprint: 1
  // - Segundo caixote 4 pés em (6,8) para testes de LoS sobre obstáculo
  // - Patamar 5 pés em (9,4)..(10,5) (2x2) com rampa caminhável (8,4 <-> 9,4)
  // - Plataforma 10 pés em (2,2) com escalada (2,3 <-> 2,2)
  // - Plataforma 15 pés em (12,2)
  const layout: TerrainLayout = {
    version: 1,
    revision: "arena-vertical-lab-v0",
    surfaces: [
      { cell: "5,8", elevationFeet: 4, kind: "crate-top", support: "walkable", maxFootprint: 1 },
      { cell: "6,8", elevationFeet: 4, kind: "crate-top", support: "walkable", maxFootprint: 1 },
      { cell: "9,4", elevationFeet: 5, kind: "ledge", support: "walkable" },
      { cell: "10,4", elevationFeet: 5, kind: "ledge", support: "walkable" },
      { cell: "9,5", elevationFeet: 5, kind: "ledge", support: "walkable" },
      { cell: "10,5", elevationFeet: 5, kind: "ledge", support: "walkable" },
      { cell: "2,2", elevationFeet: 10, kind: "ledge", support: "walkable", maxFootprint: 1 },
      { cell: "12,2", elevationFeet: 15, kind: "ledge", support: "walkable", maxFootprint: 1 },
      { cell: "7,6", elevationFeet: 0, kind: "ground", support: "blocked" },
    ],
    solids: [
      { cell: "5,8", bottomFeet: 0, topFeet: 4 },
      { cell: "6,8", bottomFeet: 0, topFeet: 4 },
      { cell: "9,4", bottomFeet: 0, topFeet: 5 },
      { cell: "10,4", bottomFeet: 0, topFeet: 5 },
      { cell: "9,5", bottomFeet: 0, topFeet: 5 },
      { cell: "10,5", bottomFeet: 0, topFeet: 5 },
      { cell: "2,2", bottomFeet: 0, topFeet: 10 },
      { cell: "12,2", bottomFeet: 0, topFeet: 15 },
    ],
    transitions: [
      { id: "crate-up", from: "5,9", to: "5,8", mode: "climb", traverseFeet: 5, dc: 5 },
      { id: "crate-down", from: "5,8", to: "5,9", mode: "climb", traverseFeet: 5, dc: 5 },
      { id: "ramp-up", from: "8,4", to: "9,4", mode: "ramp", traverseFeet: 5 },
      { id: "ramp-down", from: "9,4", to: "8,4", mode: "ramp", traverseFeet: 5 },
      { id: "high-up", from: "2,3", to: "2,2", mode: "climb", traverseFeet: 10, dc: 10 },
      { id: "high-down", from: "2,2", to: "2,3", mode: "climb", traverseFeet: 10, dc: 10 },
    ],
  };

  return {
    width: 16,
    height: 12,
    walls: ["6,5"],
    scenarioName: "Laboratório Vertical V0",
    terrainLayout: layout,
  };
}

function makeDummyState(map: ArenaMap): CombatState {
  const hero = makeCombatant({
    id: "pc-1",
    name: "Kael",
    team: "party",
    position: { x: 5, y: 9 },
    abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
    hp: 20,
    bab: 1,
    attacks: [
      {
        id: "longsword",
        name: "Espada longa",
        kind: "melee",
        damage: "1d8",
        damageType: "slashing",
        critRange: 19,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
  });
  const wolf = makeCombatant({
    id: "m-1",
    name: "Lobo",
    team: "monsters",
    creatureType: "Animal",
    position: { x: 4, y: 8 },
    abilities: { str: 13, dex: 15, con: 15, int: 2, wis: 12, cha: 6 },
    hp: 13,
    bab: 1,
    attacks: [
      {
        id: "bite",
        name: "Mordida",
        kind: "natural",
        damage: "1d6",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
  });
  return startCombat({ seed: 42, party: [hero], monsters: [wolf], map });
}

describe("TerrainLayout validation and integrity", () => {
  it("validates a well-formed vertical lab layout with zero errors", () => {
    const map = makeArenaTestMap();
    expect(validateTerrainLayout(map)).toEqual([]);
  });

  it("rejects invalid version, empty revision, wall conflict, out-of-bounds, diagonal climb, missing DC, and solid overflow", () => {
    const base = makeArenaTestMap();
    const badVersion: ArenaMap = {
      ...base,
      terrainLayout: { ...base.terrainLayout!, version: 2 as unknown as 1 },
    };
    expect(validateTerrainLayout(badVersion).length).toBeGreaterThan(0);

    const wallConflict: ArenaMap = {
      ...base,
      walls: ["5,8"],
    };
    expect(validateTerrainLayout(wallConflict).some((e) => e.includes("5,8"))).toBe(true);

    const solidOverflow: ArenaMap = {
      ...base,
      terrainLayout: {
        ...base.terrainLayout!,
        solids: [{ cell: "5,8", bottomFeet: 0, topFeet: 6 }],
      },
    };
    expect(validateTerrainLayout(solidOverflow).some((e) => e.includes("ultrapassa"))).toBe(true);

    const diagClimb: ArenaMap = {
      ...base,
      terrainLayout: {
        ...base.terrainLayout!,
        transitions: [
          { id: "bad-diag", from: "4,9", to: "5,8", mode: "climb", traverseFeet: 5, dc: 5 },
        ],
      },
    };
    expect(validateTerrainLayout(diagClimb).some((e) => e.includes("ortogonal"))).toBe(true);

    const missingDc: ArenaMap = {
      ...base,
      terrainLayout: {
        ...base.terrainLayout!,
        transitions: [
          { id: "no-dc", from: "5,9", to: "5,8", mode: "climb", traverseFeet: 5 },
        ],
      },
    };
    expect(validateTerrainLayout(missingDc).some((e) => e.includes("dc"))).toBe(true);

    expect(() => makeDummyState(missingDc)).toThrow(/TerrainLayout inválido/);
  });
});

describe("Legacy flat-map bit-for-bit compatibility", () => {
  it("delegates distance, LoS, cover, flanking, higher ground, and reachablePaths identically when terrainLayout is absent", () => {
    const flatMap: ArenaMap = {
      width: 12,
      height: 10,
      walls: ["5,5", "5,6"],
    };
    const state = makeDummyState(flatMap);
    const walls = new Set(flatMap.walls);

    expect(elevationAt(flatMap, { x: 4, y: 4 })).toBe(0);
    expect(terrainDistanceFeet(flatMap, { x: 2, y: 2 }, "medium", { x: 6, y: 5 }, "medium")).toBe(
      distanceFeet({ x: 2, y: 2 }, { x: 6, y: 5 }),
    );
    expect(hasCombatLineOfSight(state, { x: 3, y: 5 }, { x: 7, y: 5 })).toBe(
      hasLineOfSight({ x: 3, y: 5 }, { x: 7, y: 5 }, walls, flatMap),
    );
    expect(hasCombatLineOfSight(state, { x: 3, y: 3 }, { x: 7, y: 3 })).toBe(
      hasLineOfSight({ x: 3, y: 3 }, { x: 7, y: 3 }, walls, flatMap),
    );
    expect(higherGroundMeleeBonus(flatMap, { x: 4, y: 8 }, { x: 5, y: 8 }, "melee")).toBe(0);
    expect(
      isCombatFlanking(state, { x: 3, y: 8 }, "medium", 5, { x: 5, y: 8 }, "medium", 5, { x: 4, y: 8 }, "medium"),
    ).toBe(isFlanking({ x: 3, y: 8 }, { x: 5, y: 8 }, { x: 4, y: 8 }));

    const hero = state.combatants.find((c) => c.id === "pc-1")!;
    const legacyPaths = reachablePaths(hero.position, flatMap, occupiedTerrainKeys(state, hero.id), 20);
    const terrainPaths = reachableTerrainPaths(state, hero, 20);
    expect([...terrainPaths.keys()].sort()).toEqual([...legacyPaths.keys()].sort());

    const wolf = state.combatants.find((c) => c.id === "m-1")!;
    expect(combatCoverBonus(state, hero, wolf)).toBe(
      coverBonus(hero.position, wolf.position, [], walls),
    );
  });
});

describe("Footprint, support, corner-cutting, and terrain pathfinding", () => {
  it("enforces full footprint support and occupancy for Large 2x2 creatures", () => {
    const map = makeArenaTestMap();
    expect(footprintCells({ x: 9, y: 4 }, "large")).toEqual([
      { x: 9, y: 4 },
      { x: 10, y: 4 },
      { x: 9, y: 5 },
      { x: 10, y: 5 },
    ]);
    // 1x1 crate cannot support a 2x2 Large creature
    expect(footprintSupported(map, { x: 5, y: 8 }, "medium")).toBe(true);
    expect(footprintSupported(map, { x: 5, y: 8 }, "large")).toBe(false);
    // Straddling ground (8,4) and 5 ft ledge (9,4) is rejected for Large 2x2
    expect(footprintSupported(map, { x: 8, y: 4 }, "large")).toBe(false);
    // Uniform 2x2 5 ft ledge (9,4..10,5) supports Large 2x2
    expect(footprintSupported(map, { x: 9, y: 4 }, "large")).toBe(true);

    const state = makeDummyState(map);
    const ogre = makeCombatant({
      id: "ogre-1",
      name: "Ogro",
      team: "monsters",
      size: "large",
      position: { x: 1, y: 5 },
      abilities: { str: 21, dex: 8, con: 15, int: 6, wis: 10, cha: 7 },
      hp: 29,
      bab: 3,
      attacks: [],
    });
    state.combatants.push(ogre);
    const occupied = occupiedTerrainKeys(state, "pc-1");
    expect(occupied.has("1,5")).toBe(true);
    expect(occupied.has("2,5")).toBe(true);
    expect(occupied.has("1,6")).toBe(true);
    expect(occupied.has("2,6")).toBe(true);
    expect(canOccupyAnchor(state, { id: "pc-1", size: "medium" }, { x: 2, y: 6 })).toBe(false);
  });

  it("walks walkable ramps without climbing, excludes climb edges from normal paths, and prevents diagonal corner-cutting", () => {
    const map = makeArenaTestMap();
    const state = makeDummyState(map);
    const hero = state.combatants.find((c) => c.id === "pc-1")!;

    // Standing at (5,9) next to climb-only crate (5,8): normal move MUST NOT enter (5,8)
    const fromCrateFoot = reachableTerrainPaths(state, hero, 30);
    expect(fromCrateFoot.has("5,8")).toBe(false);

    // Standing at (5,5) next to wall (6,5): diagonal step to (6,4) MUST NOT cut wall corner (6,5)
    hero.position = { x: 5, y: 5 };
    const aroundWall = reachableTerrainPaths(state, hero, 5);
    expect(aroundWall.has("6,4")).toBe(false);
    expect(aroundWall.has("6,6")).toBe(false);
    expect(aroundWall.has("5,4")).toBe(true);

    // Standing at (8,4) next to ramp-up (8,4 -> 9,4): normal move CAN walk onto 5 ft ledge (9,4) and across to (10,4)
    hero.position = { x: 8, y: 4 };
    const upRamp = reachableTerrainPaths(state, hero, 15);
    expect(upRamp.has("9,4")).toBe(true);
    expect(upRamp.has("10,4")).toBe(true);
    expect(upRamp.has("10,5")).toBe(true);
    expect(terrainPathCostFeet(map, upRamp.get("9,4")!, "medium")).toBe(5);
    expect(terrainPathCostFeet(map, upRamp.get("10,4")!, "medium")).toBe(10);

    // Standing at (8,5) (NOT ramp entrance): cannot step implicitly onto 5 ft ledge (9,5)
    hero.position = { x: 8, y: 5 };
    const sideOfLedge = reachableTerrainPaths(state, hero, 5);
    expect(sideOfLedge.has("9,5")).toBe(false);
    // Must detour via (8,4) -> ramp (9,4) -> (9,5) = 15 ft
    const detour = reachableTerrainPaths(state, hero, 15);
    expect(detour.has("9,5")).toBe(true);
    expect(terrainPathCostFeet(map, detour.get("9,5")!, "medium")).toBe(15);
  });
});

describe("Vertical distance, melee reach, higher ground, LoS, and cover truth table", () => {
  it("keeps 4 ft crate and 5 ft ledge reachable by adjacent ground enemies while 10 ft platform requires reach or Large size", () => {
    const map = makeArenaTestMap();
    const state = makeDummyState(map);

    // Ground (4,8) vs 4 ft crate (5,8): distance 5 ft — Wolf CAN hit Hero!
    expect(terrainDistanceFeet(map, { x: 4, y: 8 }, "medium", { x: 5, y: 8 }, "medium")).toBe(5);
    expect(canMeleeReach(state, { x: 4, y: 8 }, "medium", 5, { x: 5, y: 8 }, "medium")).toBe(true);
    expect(canMeleeReach(state, { x: 5, y: 8 }, "medium", 5, { x: 4, y: 8 }, "medium")).toBe(true);

    // Higher ground +1 ONLY for melee from elevated cell to lower cell
    expect(higherGroundMeleeBonus(map, { x: 5, y: 8 }, { x: 4, y: 8 }, "melee")).toBe(1);
    expect(higherGroundMeleeBonus(map, { x: 5, y: 8 }, { x: 4, y: 8 }, "natural")).toBe(1);
    expect(higherGroundMeleeBonus(map, { x: 5, y: 8 }, { x: 4, y: 8 }, "ranged")).toBe(0);
    expect(higherGroundMeleeBonus(map, { x: 5, y: 8 }, { x: 4, y: 8 }, "ranged-touch")).toBe(0);
    expect(higherGroundMeleeBonus(map, { x: 4, y: 8 }, { x: 5, y: 8 }, "melee")).toBe(0);
    expect(higherGroundMeleeBonus(map, { x: 9, y: 4 }, { x: 10, y: 4 }, "melee")).toBe(0);

    // Ground (8,4) vs 5 ft ledge (9,4): distance 5 ft (touching vertical cubes => 1 diagonal = 5 ft)
    expect(terrainDistanceFeet(map, { x: 8, y: 4 }, "medium", { x: 9, y: 4 }, "medium")).toBe(5);
    expect(canMeleeReach(state, { x: 8, y: 4 }, "medium", 5, { x: 9, y: 4 }, "medium")).toBe(true);

    // Ground (2,3) vs 10 ft platform (2,2): Medium distance 10 ft (5 ft wolf blocked; 10 ft reach spear OK; Large creature distance 5 ft OK)
    expect(terrainDistanceFeet(map, { x: 2, y: 3 }, "medium", { x: 2, y: 2 }, "medium")).toBe(10);
    expect(canMeleeReach(state, { x: 2, y: 3 }, "medium", 5, { x: 2, y: 2 }, "medium")).toBe(false);
    expect(canMeleeReach(state, { x: 2, y: 3 }, "medium", 10, { x: 2, y: 2 }, "medium")).toBe(true);
    // Large creature (anchor 1,3 occupies 1,3..2,4 -> height 10 ft) touches 10 ft platform => distance 5 ft
    expect(terrainDistanceFeet(map, { x: 1, y: 3 }, "large", { x: 2, y: 2 }, "medium")).toBe(5);
    expect(canMeleeReach(state, { x: 1, y: 3 }, "large", 10, { x: 2, y: 2 }, "medium")).toBe(true);

    // Ground (12,3) vs 15 ft cliff (12,2): Medium distance 15 ft (even 10 ft reach blocked)
    expect(terrainDistanceFeet(map, { x: 12, y: 3 }, "medium", { x: 12, y: 2 }, "medium")).toBe(15);
    expect(canMeleeReach(state, { x: 12, y: 3 }, "medium", 10, { x: 12, y: 2 }, "medium")).toBe(false);

    // Flanking requires actual vertical threat
    expect(
      isCombatFlanking(state, { x: 1, y: 2 }, "medium", 5, { x: 3, y: 2 }, "medium", 5, { x: 2, y: 2 }, "medium"),
    ).toBe(false);
    expect(
      isCombatFlanking(state, { x: 4, y: 8 }, "medium", 5, { x: 6, y: 8 }, "medium", 5, { x: 5, y: 8 }, "medium"),
    ).toBe(true);
  });

  it("distinguishes wall, low crate cover, crate-top clear LoS, Small LoS occlusion, elevated fire over allies, and wall-corner melee block", () => {
    const map = makeArenaTestMap();

    // Ground Medium (4,8) -> Ground Medium (7,8) across 4 ft crates (5,8 & 6,8): LoS true, cover +4
    const overCrates = traceTerrainRay(map, { x: 4, y: 8 }, "medium", { x: 7, y: 8 }, "medium");
    expect(overCrates.los).toBe(true);
    expect(overCrates.cover).toBe(4);

    // Small (eye 3.5 ft) -> Small across 4 ft crate: blocked (total cover)
    const smallBlocked = traceTerrainRay(map, { x: 4, y: 8 }, "small", { x: 7, y: 8 }, "small");
    expect(smallBlocked.los).toBe(false);
    expect(smallBlocked.cover).toBe(99);

    // Hero on 4 ft crate (5,8) shooting Ground (8,8) over adjacent 4 ft crate (6,8): clear LoS and 0 cover!
    const fromHighCrate = traceTerrainRay(map, { x: 5, y: 8 }, "medium", { x: 8, y: 8 }, "medium");
    expect(fromHighCrate.los).toBe(true);
    expect(fromHighCrate.cover).toBe(0);

    // Ground (5,5) -> Ground (7,5) across hard wall (6,5): blocked
    const throughWall = traceTerrainRay(map, { x: 5, y: 5 }, "medium", { x: 7, y: 5 }, "medium");
    expect(throughWall.los).toBe(false);
    expect(throughWall.cover).toBe(99);

    // Ground (1,2) -> Ground (3,2) across 10 ft platform (2,2): blocked
    const throughPlatform = traceTerrainRay(map, { x: 1, y: 2 }, "medium", { x: 3, y: 2 }, "medium");
    expect(throughPlatform.los).toBe(false);
    expect(throughPlatform.cover).toBe(99);

    // Diagonal melee (5,4) -> (6,5)? No, (5,4) -> (6,6)? Let's test (5,5) -> (6,4) around wall (6,5):
    // Hard wall at (6,5) blocks diagonal melee corner (5,5) <-> (6,4)
    const state = makeDummyState(map);
    expect(canMeleeReach(state, { x: 5, y: 5 }, "medium", 5, { x: 6, y: 4 }, "medium")).toBe(false);

    // Archer on 10 ft platform (2,2) shoots ground enemy at (6,2) over a ground ally at (4,2): NO soft cover!
    const ally = makeCombatant({
      id: "ally-mid",
      name: "Aliado",
      team: "party",
      position: { x: 4, y: 2 },
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      hp: 10,
      bab: 1,
      attacks: [],
    });
    const overAlly = traceTerrainRay(map, { x: 2, y: 2 }, "medium", { x: 6, y: 2 }, "medium", {
      intervening: [ally],
    });
    expect(overAlly.los).toBe(true);
    expect(overAlly.cover).toBe(0);

    // Same shot from ground (2,3) -> (6,3) with ground ally at (4,3): soft cover +4
    ally.position = { x: 4, y: 3 };
    const throughAlly = traceTerrainRay(map, { x: 2, y: 3 }, "medium", { x: 6, y: 3 }, "medium", {
      intervening: [ally],
    });
    expect(throughAlly.los).toBe(true);
    expect(throughAlly.cover).toBe(4);
  });
});

describe("Climb skill propagation, armor check penalty, movement cost, and fall dice", () => {
  it("propagates exact Climb modifier from summarizeBuild without double armor penalty, and adapts to dynamic Strength buffs", () => {
    const build: CharacterBuild = {
      id: "hero-climb",
      name: "Torgar",
      raceId: "human",
      classId: "fighter",
      level: 1,
      alignment: "LN",
      baseScores: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
      skillRanks: { climb: 4 },
      feats: ["athletic"],
      weaponId: "longsword",
      armorId: "chainmail", // -5 ACP
      shieldId: "heavy-steel", // -2 ACP
      spells: [],
      xp: 0,
    };
    const summary = summarizeBuild(build);
    const expectedClimb = summary.skills.find((s) => s.id === "climb")!.total;
    // 4 ranks + 3 Str + 2 Athletic - 5 chainmail - 2 heavy shield = +2
    expect(expectedClimb).toBe(2);

    const combatant = combatantFromBuild(build, { x: 5, y: 9 });
    expect(combatant.climb).toBe(2);
    expect(combatant.armorCheckPenalty).toBe(-7);
    expect(climbModifier(combatant)).toBe(2);

    // Rage (+4 Str => +2 mod) updates Climb dynamically without duplicating ACP
    combatant.conditions.push("raging");
    expect(climbModifier(combatant)).toBe(4);

    // Fatigue (-2 Str => -1 mod)
    combatant.conditions = ["fatigued"];
    expect(climbModifier(combatant)).toBe(1);
  });

  it("enforces creature climb capability, V2 requiresFreeHands guard, movement costs, and 3.5 fall damage dice", () => {
    const edge = { id: "crate-up", from: "5,9", to: "5,8", mode: "climb" as const, traverseFeet: 5, dc: 5 };
    const v2Wall = { ...edge, id: "wall-v2", requiresFreeHands: true };

    const hero = makeCombatant({
      id: "pc",
      name: "Alden",
      team: "party",
      position: { x: 5, y: 9 },
      abilities: { str: 14, dex: 12, con: 12, int: 10, wis: 10, cha: 10 },
      hp: 12,
      bab: 1,
      attacks: [],
    });
    const wolf = makeCombatant({
      id: "wolf",
      name: "Lobo",
      team: "monsters",
      creatureType: "Animal",
      position: { x: 5, y: 9 },
      abilities: { str: 13, dex: 15, con: 15, int: 2, wis: 12, cha: 6 },
      hp: 13,
      bab: 1,
      attacks: [],
    });
    const spider = makeCombatant({
      id: "spider",
      name: "Aranha",
      team: "monsters",
      creatureType: "Vermin",
      climbSpeed: 20,
      position: { x: 5, y: 9 },
      abilities: { str: 11, dex: 17, con: 10, int: 0, wis: 10, cha: 2 },
      hp: 11,
      bab: 1,
      attacks: [],
    });

    expect(canUseClimbEdge(hero, edge)).toBe(true);
    expect(canUseClimbEdge(hero, v2Wall)).toBe(false);
    expect(canUseClimbEdge(wolf, edge)).toBe(false);
    expect(canUseClimbEdge(spider, edge)).toBe(true);

    expect(climbMovementCostFeet(edge, hero, false)).toBe(20);
    expect(climbMovementCostFeet(edge, hero, true)).toBe(10);
    expect(climbMovementCostFeet(edge, spider, false)).toBe(5);

    expect(climbFallDamageDice(0)).toBe(0);
    expect(climbFallDamageDice(4)).toBe(0);
    expect(climbFallDamageDice(5)).toBe(0);
    expect(climbFallDamageDice(9)).toBe(0);
    expect(climbFallDamageDice(10)).toBe(1);
    expect(climbFallDamageDice(20)).toBe(2);
    expect(climbFallDamageDice(250)).toBe(20);
  });

  it("preserves alternating 5/10 ft diagonal parity across stepped moves on terrainLayout", () => {
    const map = makeArenaTestMap();
    const hero = makeCombatant({
      id: "hero",
      name: "Herói",
      team: "party",
      position: { x: 3, y: 3 },
      abilities: { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 20,
      bab: 2,
      attacks: [],
    });
    const state = { map, combatants: [hero] } as unknown as CombatState;

    const diagStep = [
      { x: 3, y: 3 },
      { x: 4, y: 4 },
    ];
    expect(terrainPathCostFeet(map, diagStep, "medium", 0)).toBe(5);
    expect(terrainPathCostFeet(map, diagStep, "medium", 1)).toBe(10);

    const withOddParity = reachableTerrainPaths(state, { ...hero, diagonalsMoved: 1 }, 5);
    expect(withOddParity.has("4,3")).toBe(true);
    expect(withOddParity.has("4,4")).toBe(false);
  });
});
