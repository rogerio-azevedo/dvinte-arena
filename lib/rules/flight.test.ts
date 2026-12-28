import { describe, expect, it } from "vitest";
import { getMonster } from "@/lib/data/srd/monsters";
import { parseMonsterFlight } from "@/lib/data/srd/parse-srd-monster";
import { createInitialCampaignSave, parseCampaignSave } from "@/lib/campaign/storage";
import { makeCombatant } from "./combat/factory";
import { startCombat } from "./combat/engine";
import {
  FLY_SPELL_CAPABILITY,
  MANEUVERABILITY_RULES,
  auditCompendiumFlightCoverage,
  canAirborneFiveFootStep,
  canCombatantFly,
  canOccupySpace3D,
  combatantRelativeAltitudeFeet,
  combatantVolume,
  computeFlightFallDamageDice,
  discreteHeadingFromDelta,
  effectiveFlySpeedFeet,
  evaluateFlightStep,
  findFlightPath,
  getBestFlightCapability,
  halfFeetToGridFeet,
  headingDeltaDeg,
  initialFlightTrackState,
  reachableFlightCellsAtElevation,
  resolveFlightCapabilities,
  resolveSafeLandingCell,
  validateCombatantFlightState,
  validateFlightPath,
  volumesOverlap3D,
} from "./flight";
import {
  canMeleeReach,
  ceilingAt,
  combatCoverBonus,
  combatDistanceFeet,
  combatantElevationFeet,
  dnd3dGridFeet,
  elevationAt,
  euclideanDistanceFeet3D,
  hasCombatLineOfEffect,
  hasCombatLineOfSight,
  higherGroundMeleeBonus,
  isCombatFlanking,
  isCombatThreatenedBy,
  isCombatantAirborne,
  occupiedTerrainKeys,
  traceTerrainRay,
  validateTerrainLayout,
  verticalSquareGap,
} from "./terrain";
import {
  applyTransformationToCombatant,
  listEligibleTransformationForms,
  revertTransformationOnCombatant,
} from "./transformation";
import type { ArenaMap, CombatState, Combatant, CombatantFlightState } from "./types";

function makeFlatMap(overrides: Partial<ArenaMap> = {}): ArenaMap {
  return {
    width: 14,
    height: 12,
    walls: ["6,5"],
    ...overrides,
  };
}

function makeVerticalMapWithCeiling(ceilingFeet = 60): ArenaMap {
  return {
    width: 14,
    height: 12,
    walls: ["6,5"],
    terrainLayout: {
      version: 1,
      revision: "flight-lab-v1",
      defaultCeilingFeet: ceilingFeet,
      ceilings: [{ cell: "4,5", ceilingFeet: 20 }],
      surfaces: [
        { cell: "5,6", elevationFeet: 4, kind: "crate-top", support: "walkable", maxFootprint: 1 },
        { cell: "8,6", elevationFeet: 10, kind: "ledge", support: "walkable", maxFootprint: 1 },
      ],
      solids: [
        { cell: "5,6", bottomFeet: 0, topFeet: 4 },
        { cell: "8,6", bottomFeet: 0, topFeet: 10 },
      ],
      transitions: [
        { id: "c-up", from: "4,6", to: "5,6", mode: "climb", traverseFeet: 5, dc: 5 },
        { id: "c-dn", from: "5,6", to: "4,6", mode: "climb", traverseFeet: 5, dc: 5 },
      ],
    },
  };
}

function makeFlightState(
  elevationFeet: number,
  overrides: Partial<CombatantFlightState> = {},
): CombatantFlightState {
  return {
    schemaVersion: 1,
    mode: elevationFeet > 0 ? "flying" : "grounded",
    elevationFeet,
    headingDeg: 90,
    sourceKind: "natural",
    sourceId: "natural",
    forwardMovedThisTurnFeet: 0,
    levelFeetSinceDescent: 0,
    straightFeetSinceTurn: 10,
    ...overrides,
  };
}

function makeUnit(overrides: Partial<Parameters<typeof makeCombatant>[0]> = {}): Combatant {
  return makeCombatant({
    id: "u1",
    name: "Guerreiro",
    team: "party",
    position: { x: 4, y: 6 },
    abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
    hp: 30,
    bab: 5,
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
    ...overrides,
  });
}

describe("Slice A — Compendium flight coverage & SRD 3.5 normalization", () => {
  it("audits all SRD monsters with zero missing maneuverability and zero invented flight", () => {
    const report = auditCompendiumFlightCoverage();
    expect(report.totalMonsters).toBeGreaterThan(600);
    expect(report.flyingMonsters).toBeGreaterThanOrEqual(260);
    expect(report.missingManeuverabilityIds).toEqual([]);

    // Ground creatures MUST NOT gain invented flight
    const wolf = getMonster("wolf");
    const goblin = getMonster("goblin");
    expect(wolf.flySpeed).toBeUndefined();
    expect(wolf.flyManeuverability).toBeUndefined();
    expect(goblin.flySpeed).toBeUndefined();

    // Canonical SRD flyers verified
    const dragon = getMonster("red-dragon-adult");
    expect(dragon.flySpeed).toBe(150);
    expect(dragon.flyManeuverability).toBe("poor");

    const griffon = getMonster("griffon");
    expect(griffon.flySpeed).toBe(80);
    expect(griffon.flyManeuverability).toBe("average");

    const harpy = getMonster("harpy");
    expect(harpy.flySpeed).toBe(80);
    expect(harpy.flyManeuverability).toBe("average");

    const airElem = getMonster("air-elemental-medium");
    expect(airElem.flySpeed).toBe(100);
    expect(airElem.flyManeuverability).toBe("perfect");
    expect(airElem.flyOnly).toBe(true);

    // Curated MM 3.5 p. 238 fixup for Hellwasp Swarm
    const hellwasp = getMonster("hellwasp-swarm");
    expect(hellwasp.flySpeed).toBe(40);
    expect(hellwasp.flyManeuverability).toBe("good");

    // Legal Wild Shape flying animals present
    const wildShapeIds = new Set(report.wildShapeFlyingAnimals.map((a) => a.id));
    expect(wildShapeIds.has("eagle")).toBe(true);
    expect(wildShapeIds.has("dire-bat")).toBe(true);
    expect(wildShapeIds.has("hawk")).toBe(true);
    expect(wildShapeIds.has("owl")).toBe(true);
  });

  it("parses speed strings conservatively and propagates Wild Shape flight without drift on revert", () => {
    expect(parseMonsterFlight("30 ft. (6 squares)")).toBeNull();
    expect(parseMonsterFlight("40 ft., fly 150 ft. (poor)")).toEqual({
      flySpeed: 150,
      flyManeuverability: "poor",
      flyOnly: false,
    });
    expect(parseMonsterFlight("Fly 60 ft. (perfect)")).toEqual({
      flySpeed: 60,
      flyManeuverability: "perfect",
      flyOnly: true,
    });
    expect(parseMonsterFlight("5 ft., fly 40 ft.", "unknown-creature")).toBeNull();

    const druid = makeUnit({
      id: "druid-1",
      name: "Valandil",
      druidLevel: 8,
      wildShapeUsesMax: 3,
      wildShapeUsesRemaining: 3,
    });
    const enemy = makeUnit({ id: "m-1", name: "Orc", team: "monsters", position: { x: 10, y: 6 } });
    const state = startCombat({ seed: 7, party: [druid], monsters: [enemy], map: makeFlatMap() });
    const actor = state.combatants.find((c) => c.id === "druid-1")!;

    const eligible = listEligibleTransformationForms(actor, "wild-shape");
    const eagleOpt = eligible.find((f) => f.id === "eagle");
    expect(eagleOpt?.flySpeed).toBe(80);
    expect(eagleOpt?.flyManeuverability).toBe("average");

    const applied = applyTransformationToCombatant(state, actor, {
      sourceKind: "wild-shape",
      formId: "eagle",
    });
    expect(applied.ok).toBe(true);
    expect(actor.flySpeed).toBe(80);
    expect(actor.flyManeuverability).toBe("average");
    expect(getBestFlightCapability(actor)?.capability.sourceKind).toBe("transformation");
    expect(getBestFlightCapability(actor)?.suppressedByAntimagic).toBe(true);

    revertTransformationOnCombatant(state, actor);
    expect(actor.flySpeed).toBeUndefined();
    expect(actor.flyManeuverability).toBeUndefined();
    expect(canCombatantFly(actor)).toBe(false);
  });
});

describe("Slice A — 3D volumes, layered XY occupancy, ceilings, solids, and 5/10 grid distance", () => {
  it("computes exact 3-axis 5/10 distances while keeping 2D flat maps bit-for-bit identical", () => {
    // 2-axis cases identical to D&D 3.5 5/10 rule
    expect(dnd3dGridFeet(1, 0, 0)).toBe(5);
    expect(dnd3dGridFeet(1, 1, 0)).toBe(5);
    expect(dnd3dGridFeet(2, 2, 0)).toBe(15);
    expect(dnd3dGridFeet(3, 3, 0)).toBe(20);
    expect(dnd3dGridFeet(4, 3, 0)).toBe(25);
    expect(dnd3dGridFeet(0, 0, 8)).toBe(40);
    // 3-axis diagonal (1,1,1) => 10 ft (~8.66 ft euclidean)
    expect(dnd3dGridFeet(1, 1, 1)).toBe(10);
    expect(dnd3dGridFeet(2, 2, 2)).toBe(20);
    // Visual euclidean distance is strictly separate
    expect(euclideanDistanceFeet3D({ x: 0, y: 0 }, 0, { x: 1, y: 1 }, 5)).toBeCloseTo(
      Math.hypot(5, 5, 5),
      5,
    );
  });

  it("enforces volume distance when directly above (dragon at 40 ft vs ground warrior on flat map)", () => {
    const flatMap = makeFlatMap();
    const warrior = makeUnit({ id: "w", name: "Guerreiro", position: { x: 5, y: 5 }, reachFeet: 5 });
    const dragon = makeUnit({
      id: "d",
      name: "Dragão",
      team: "monsters",
      size: "large",
      reachFeet: 10,
      position: { x: 5, y: 5 },
      flySpeed: 150,
      flyManeuverability: "poor",
      flight: makeFlightState(40),
    });
    const state = startCombat({ seed: 11, party: [warrior], monsters: [dragon], map: flatMap });
    const w = state.combatants.find((c) => c.id === "w")!;
    const d = state.combatants.find((c) => c.id === "d")!;

    // Directly above on flat map (no terrainLayout): distance MUST NOT be 0!
    // Warrior [0,5), Dragon [40,50) => gap 35 => dz = 8 => 40 ft!
    expect(verticalSquareGap(0, "medium", 40, "large")).toBe(8);
    expect(combatDistanceFeet(state, w, d)).toBe(40);
    expect(canMeleeReach(state, w.position, w.size, 5, d.position, d.size, 0, 40)).toBe(false);
    expect(canMeleeReach(state, d.position, d.size, 10, w.position, w.size, 40, 0)).toBe(false);
    expect(isCombatThreatenedBy(state, w.position, w.size, d.position, d.size, 10, 0, 40)).toBe(false);

    // Same XY at 10 ft altitude: Large dragon [10,20) vs Medium warrior [0,5) => gap 5 => dz = 2 => 10 ft
    // Warrior (5 ft reach) cannot reach; Dragon (10 ft reach) CAN reach and threaten straight down!
    d.flight = makeFlightState(10);
    expect(combatDistanceFeet(state, w, d)).toBe(10);
    expect(canMeleeReach(state, w.position, w.size, 5, d.position, d.size, 0, 10)).toBe(false);
    expect(canMeleeReach(state, d.position, d.size, 10, w.position, w.size, 10, 0)).toBe(true);
    expect(isCombatThreatenedBy(state, w.position, w.size, d.position, d.size, 10, 0, 10)).toBe(true);

    // Floating in air MUST NOT grant +1 higher ground melee bonus!
    expect(
      higherGroundMeleeBonus(flatMap, d.position, w.position, "melee", {
        attackerAirborne: true,
        targetAirborne: false,
      }),
    ).toBe(0);
    // Grounded on higher terrain still grants +1 melee
    const vertMap = makeVerticalMapWithCeiling();
    expect(higherGroundMeleeBonus(vertMap, { x: 5, y: 6 }, { x: 4, y: 6 }, "melee")).toBe(1);
    expect(
      higherGroundMeleeBonus(vertMap, { x: 5, y: 6 }, { x: 4, y: 6 }, "melee", {
        attackerAirborne: true,
      }),
    ).toBe(0);
  });

  it("allows two creatures to share XY in non-overlapping Z layers and rejects overlapping volumes, solids, and ceilings", () => {
    const map = makeVerticalMapWithCeiling(60);
    const groundHero = makeUnit({ id: "h1", position: { x: 3, y: 6 }, size: "medium" });
    const flyingDragon = makeUnit({
      id: "d1",
      team: "monsters",
      position: { x: 3, y: 6 },
      size: "large",
      flySpeed: 150,
      flyManeuverability: "poor",
      flight: makeFlightState(10),
    });
    const state = startCombat({ seed: 13, party: [groundHero], monsters: [flyingDragon], map });

    expect(volumesOverlap3D(combatantVolume(map, groundHero), combatantVolume(map, flyingDragon))).toBe(false);
    expect(validateCombatantFlightState(state)).toEqual([]);

    // Ground pathfinding MUST allow walking underneath the airborne dragon!
    const groundOccupied = occupiedTerrainKeys(state, "h1");
    expect(groundOccupied.has("3,6")).toBe(false);

    // Medium creature at (3,6,5) fits right between groundHero [0,5) and flyingDragon [10,20)!
    expect(canOccupySpace3D(state, { id: "mid", size: "medium" }, { x: 3, y: 6 }, 5).ok).toBe(true);
    // Medium creature at (3,6,15) overlaps flyingDragon [10,20) => rejected!
    expect(canOccupySpace3D(state, { id: "mid", size: "medium" }, { x: 3, y: 6 }, 15).ok).toBe(false);

    // Solid collision: crate at (5,6) has top 4 ft; elev 0 collides, elev 5 clears it!
    expect(canOccupySpace3D(state, { id: "flyer", size: "medium" }, { x: 5, y: 6 }, 0).ok).toBe(false);
    expect(canOccupySpace3D(state, { id: "flyer", size: "medium" }, { x: 5, y: 6 }, 5).ok).toBe(true);
    // Large 2x2 over crate at (5,6): cannot land at elev 4 (uneven / maxFootprint=1), CAN hover above at elev 5!
    expect(canOccupySpace3D(state, { id: "big", size: "large" }, { x: 5, y: 6 }, 4).ok).toBe(false);
    expect(canOccupySpace3D(state, { id: "big", size: "large" }, { x: 5, y: 6 }, 5).ok).toBe(true);

    // Ceiling enforcement: cell (4,5) has ceiling 20 ft.
    expect(ceilingAt(map, { x: 4, y: 5 })).toBe(20);
    // Medium (height 5) fits at elev 15 (top 20), rejected at elev 20 (top 25 > 20)
    expect(canOccupySpace3D(state, { id: "flyer", size: "medium" }, { x: 4, y: 5 }, 15).ok).toBe(true);
    expect(canOccupySpace3D(state, { id: "flyer", size: "medium" }, { x: 4, y: 5 }, 20).ok).toBe(false);
    // Large (height 10) anchored at (4,4) occupies (4,4),(5,4),(4,5),(5,5) — under 20 ft ceiling at (4,5) without overlapping dragon at (3,6)..(4,7)
    expect(canOccupySpace3D(state, { id: "big", size: "large" }, { x: 4, y: 4 }, 10).ok).toBe(true);
    expect(canOccupySpace3D(state, { id: "big", size: "large" }, { x: 4, y: 4 }, 15).ok).toBe(false);
    // Default ceiling 60 ft on open cells: Huge (height 15) fits at 45, rejected at 50
    expect(canOccupySpace3D(state, { id: "huge", size: "huge" }, { x: 1, y: 1 }, 45).ok).toBe(true);
    expect(canOccupySpace3D(state, { id: "huge", size: "huge" }, { x: 1, y: 1 }, 50).ok).toBe(false);
  });

  it("evaluates 3D LoS, LoE, cover, ceiling occlusion, and flanking accurately", () => {
    const map = makeVerticalMapWithCeiling(60);
    const state = { map, combatants: [] } as unknown as CombatState;

    // Ground archer at (2,6) shoots airborne dragon at (10,6, elev 30) OVER 10 ft ledge (8,6): clear LoS, LoE, 0 cover!
    const clearOverLedge = traceTerrainRay(map, { x: 2, y: 6 }, "medium", { x: 10, y: 6 }, "large", {
      fromElevationFeet: 0,
      toElevationFeet: 30,
    });
    expect(clearOverLedge.los).toBe(true);
    expect(clearOverLedge.loe).toBe(true);
    expect(clearOverLedge.cover).toBe(0);

    // Flyer at (2,5, elev 30) trying to shoot (6,5)? No, across low-ceiling cell (4,5 ceiling 20) to (5,5, elev 30):
    // Ray at z=34.5 passes above ceiling 20 at (4,5) => blocked!
    const blockedByCeiling = traceTerrainRay(map, { x: 2, y: 5 }, "medium", { x: 5, y: 5 }, "medium", {
      fromElevationFeet: 30,
      toElevationFeet: 30,
    });
    expect(blockedByCeiling.los).toBe(false);
    expect(blockedByCeiling.loe).toBe(false);

    // Transparent wall preserves LoS while blocking LoE!
    const glassMap: ArenaMap = {
      width: 10,
      height: 8,
      walls: ["4,4"],
      transparentWalls: ["4,4"],
    };
    expect(hasCombatLineOfSight({ map: glassMap }, { x: 2, y: 4 }, { x: 6, y: 4 })).toBe(true);
    expect(hasCombatLineOfEffect({ map: glassMap }, { x: 2, y: 4 }, { x: 6, y: 4 })).toBe(false);

    // Flanking checks actual 3D reach: ground allies at (4,4) and (6,4) CANNOT flank target hovering at 15 ft!
    expect(
      isCombatFlanking(
        state,
        { x: 4, y: 4 }, "medium", 5,
        { x: 6, y: 4 }, "medium", 5,
        { x: 5, y: 4 }, "medium",
        { attackerElevationFeet: 0, allyElevationFeet: 0, targetElevationFeet: 15 },
      ),
    ).toBe(false);

    // Cover against airborne target ignores ground allies below the ray
    const archer = makeUnit({ id: "a", position: { x: 2, y: 4 } });
    const allyBelow = makeUnit({ id: "ally", position: { x: 4, y: 4 } });
    const dragonHigh = makeUnit({
      id: "dr",
      team: "monsters",
      position: { x: 6, y: 4 },
      size: "large",
      flySpeed: 150,
      flyManeuverability: "poor",
      flight: makeFlightState(30),
    });
    const covState = startCombat({ seed: 3, party: [archer, allyBelow], monsters: [dragonHigh], map: makeFlatMap() });
    expect(
      combatCoverBonus(
        covState,
        covState.combatants.find((c) => c.id === "a")!,
        covState.combatants.find((c) => c.id === "dr")!,
      ),
    ).toBe(0);
  });
});

describe("Slice A — SRD 3.5 maneuverability, costs, angles, reversal, 5-ft step, and validation", () => {
  it("resolves Fly spell armor speed reduction (60 -> 40 ft), Haste, Antimagic suppression, and Hover feat", () => {
    const wizard = makeUnit({
      id: "wiz",
      armorCategory: "none",
      activeEffects: [
        {
          id: "eff-fly",
          effectSpecId: "spell:fly",
          appliedRound: 1,
          durationRounds: 50,
          remainingRounds: 50,
          conditions: [],
          grantsFlight: FLY_SPELL_CAPABILITY,
        },
      ],
    });
    expect(effectiveFlySpeedFeet(wizard)).toBe(60);
    expect(getBestFlightCapability(wizard)?.canHover).toBe(true);
    expect(getBestFlightCapability(wizard)?.prohibitsRun).toBe(true);
    expect(getBestFlightCapability(wizard)?.gentleDescentOnEnd).toBe(true);

    // Medium/heavy armor reduces Fly spell to 40 ft (SRD 3.5)
    wizard.armorCategory = "heavy";
    expect(effectiveFlySpeedFeet(wizard)).toBe(40);

    // Antimagic suppresses magical Fly, but NOT mundane winged natural flight!
    expect(resolveFlightCapabilities(wizard, { inAntimagic: true })).toEqual([]);
    const dragon = makeUnit({ id: "dr", flySpeed: 150, flyManeuverability: "poor" });
    expect(resolveFlightCapabilities(dragon, { inAntimagic: true }).length).toBe(1);
    expect(getBestFlightCapability(dragon)?.minForwardFeet).toBe(75);

    // Hover feat allows Poor flyer to hover ONLY when explicitly present on sheet
    dragon.feats = ["hover"];
    expect(getBestFlightCapability(dragon)?.canHover).toBe(true);
    expect(getBestFlightCapability(dragon)?.minForwardFeet).toBe(0);
  });

  it("natural flight retains its base in AMF, suppresses Haste/Slow without dispelling and ignores expired magic",()=>{
    const bird=makeUnit({id:"bird",flySpeed:30,flyManeuverability:"good",activeEffects:[{id:"long",effectSpecId:"spell:longstrider",appliedRound:1,durationRounds:600,remainingRounds:600,conditions:[],speedBonus:10,speedBonusLandOnly:true},{id:"haste",effectSpecId:"spell:haste",appliedRound:1,remainingRounds:5,conditions:[],speedBonus:30}]});
    expect(effectiveFlySpeedFeet(bird)).toBe(60);const before=structuredClone(bird.activeEffects);
    expect(effectiveFlySpeedFeet(bird,{inAntimagic:true})).toBe(30);expect(bird.activeEffects).toEqual(before);
    expect(effectiveFlySpeedFeet(bird)).toBe(60); // exit AMF while duration remains
    bird.activeEffects!.find(e=>e.id==="haste")!.remainingRounds=0;
    expect(effectiveFlySpeedFeet(bird)).toBe(30); // expired Haste, land-only spell still valid
    bird.activeEffects!.push({id:"slow",effectSpecId:"spell:slow",appliedRound:1,remainingRounds:4,conditions:[],slowed:true});
    expect(effectiveFlySpeedFeet(bird)).toBe(15);expect(effectiveFlySpeedFeet(bird,{inAntimagic:true})).toBe(30);
    bird.activeEffects!.find(e=>e.id==="slow")!.remainingRounds=0;expect(effectiveFlySpeedFeet(bird)).toBe(30);
    bird.activeEffects!.push({id:"expired-fly",effectSpecId:"spell:fly",appliedRound:1,remainingSeconds:0,conditions:[],grantsFlight:FLY_SPELL_CAPABILITY});
    expect(resolveFlightCapabilities(bird).map(p=>p.capability.sourceKind)).toEqual(["natural"]);
    const expired=makeUnit({id:"expired",activeEffects:[{id:"fly",effectSpecId:"spell:fly",appliedRound:1,remainingRounds:0,conditions:[],grantsFlight:FLY_SPELL_CAPABILITY}]});
    expect(resolveFlightCapabilities(expired)).toEqual([]);
  });

  it("enforces SRD maneuverability rules: climb/dive angles, half/full up speed, double down speed, turns, reversal, and between-down-and-up", () => {
    const map = makeFlatMap({ ceilingFeet: 120 });

    // 1. Good maneuverability (Fly spell): straight up allowed at half speed (10 ft/5 ft up), straight down at double speed (2.5 ft/5 ft down), reverse costs 5 ft
    const goodFlyer = makeUnit({
      id: "good",
      position: { x: 3, y: 3 },
      flySpeed: 60,
      flyManeuverability: "good",
      flight: makeFlightState(20, { headingDeg: 90 }),
    });
    const goodState = { map, combatants: [goodFlyer] } as unknown as CombatState;
    const goodProfile = getBestFlightCapability(goodFlyer)!;

    // Straight up 15 ft (3 steps) costs 30 ft (half speed)
    const upPath = validateFlightPath(
      goodState,
      goodFlyer,
      goodProfile,
      [
        { x: 3, y: 3, elevationFeet: 20 },
        { x: 3, y: 3, elevationFeet: 25 },
        { x: 3, y: 3, elevationFeet: 30 },
        { x: 3, y: 3, elevationFeet: 35 },
      ],
      30,
    );
    expect(upPath.ok).toBe(true);
    if (upPath.ok) expect(upPath.costFeet).toBe(30);

    // Straight down 20 ft (4 steps) at double speed costs only 10 ft!
    const downPath = validateFlightPath(
      goodState,
      goodFlyer,
      goodProfile,
      [
        { x: 3, y: 3, elevationFeet: 20 },
        { x: 3, y: 3, elevationFeet: 15 },
        { x: 3, y: 3, elevationFeet: 10 },
        { x: 3, y: 3, elevationFeet: 5 },
        { x: 3, y: 3, elevationFeet: 0 },
      ],
      10,
    );
    expect(downPath.ok).toBe(true);
    if (downPath.ok) {
      expect(downPath.costFeet).toBe(10);
      expect(downPath.groundedAtEnd).toBe(true);
    }

    // Reverse 180° (heading 90 -> step to x-1 = 270) costs 5 ft extra + 5 ft step = 10 ft
    const revStep = evaluateFlightStep(
      goodState,
      goodFlyer,
      goodProfile,
      initialFlightTrackState(map, goodFlyer),
      { x: 2, y: 3, elevationFeet: 20 },
    );
    expect(revStep.ok).toBe(true);
    if (revStep.ok) expect(halfFeetToGridFeet(revStep.stepHalfFeet)).toBe(10);

    // 2. Perfect maneuverability: climbs straight up at FULL speed (5 ft per 5 ft up) and reverses free!
    const perfFlyer = makeUnit({
      id: "perf",
      position: { x: 3, y: 3 },
      flySpeed: 60,
      flyManeuverability: "perfect",
      flight: makeFlightState(10, { headingDeg: 90 }),
    });
    const perfState = { map, combatants: [perfFlyer] } as unknown as CombatState;
    const perfProfile = getBestFlightCapability(perfFlyer)!;
    const perfUp = validateFlightPath(
      perfState,
      perfFlyer,
      perfProfile,
      [
        { x: 3, y: 3, elevationFeet: 10 },
        { x: 3, y: 3, elevationFeet: 15 },
        { x: 3, y: 3, elevationFeet: 20 },
      ],
      10,
    );
    expect(perfUp.ok).toBe(true);
    if (perfUp.ok) expect(perfUp.costFeet).toBe(10);

    // 3. Poor maneuverability (Dragon): CANNOT ascend/descend straight vertically, CANNOT turn >45°, CANNOT reverse, MUST fly 10 ft level between down & up!
    const poorFlyer = makeUnit({
      id: "poor",
      position: { x: 3, y: 3 },
      flySpeed: 150,
      flyManeuverability: "poor",
      flight: makeFlightState(20, { headingDeg: 90 }),
    });
    const poorState = { map, combatants: [poorFlyer] } as unknown as CombatState;
    const poorProfile = getBestFlightCapability(poorFlyer)!;

    // Straight up rejected
    expect(
      evaluateFlightStep(poorState, poorFlyer, poorProfile, initialFlightTrackState(map, poorFlyer), {
        x: 3,
        y: 3,
        elevationFeet: 25,
      }).ok,
    ).toBe(false);
    // Straight down rejected
    expect(
      evaluateFlightStep(poorState, poorFlyer, poorProfile, initialFlightTrackState(map, poorFlyer), {
        x: 3,
        y: 3,
        elevationFeet: 15,
      }).ok,
    ).toBe(false);
    // 90° turn rejected
    expect(
      evaluateFlightStep(poorState, poorFlyer, poorProfile, initialFlightTrackState(map, poorFlyer), {
        x: 3,
        y: 4,
        elevationFeet: 20,
      }).ok,
    ).toBe(false);
    // Dive 45° then immediate climb 45° rejected (needs 10 ft level between down & up!)
    const badPullUp = validateFlightPath(
      poorState,
      poorFlyer,
      poorProfile,
      [
        { x: 3, y: 3, elevationFeet: 20 },
        { x: 4, y: 3, elevationFeet: 15 }, // down
        { x: 5, y: 3, elevationFeet: 15 }, // only 5 ft level (< 10 ft required!)
        { x: 6, y: 3, elevationFeet: 20 }, // illegal early climb
      ],
      60,
    );
    expect(badPullUp.ok).toBe(false);
    // Dive 45° + 10 ft level + climb 45° => LEGAL!
    const legalPullUp = validateFlightPath(
      poorState,
      poorFlyer,
      poorProfile,
      [
        { x: 3, y: 3, elevationFeet: 20 },
        { x: 4, y: 3, elevationFeet: 15 }, // down
        { x: 5, y: 3, elevationFeet: 15 }, // 5 ft level
        { x: 6, y: 3, elevationFeet: 15 }, // 10 ft level
        { x: 7, y: 3, elevationFeet: 20 }, // climb allowed!
      ],
      60,
    );
    expect(legalPullUp.ok).toBe(true);

    // 4. Clumsy maneuverability: requires 10 ft straight between 45° turns
    const clumsyFlyer = makeUnit({
      id: "clumsy",
      position: { x: 2, y: 3 },
      flySpeed: 200,
      flyManeuverability: "clumsy",
      flight: makeFlightState(20, { headingDeg: 90, straightFeetSinceTurn: 10 }),
    });
    const clumsyState = { map, combatants: [clumsyFlyer] } as unknown as CombatState;
    const clumsyProfile = getBestFlightCapability(clumsyFlyer)!;
    // Two consecutive 45° turns (only 5 ft straight between them) => REJECTED
    const badDoubleTurn = validateFlightPath(
      clumsyState,
      clumsyFlyer,
      clumsyProfile,
      [
        { x: 2, y: 3, elevationFeet: 20 },
        { x: 3, y: 4, elevationFeet: 20 }, // 45° turn (heading 90 -> 45), straight resets to 5
        { x: 3, y: 5, elevationFeet: 20 }, // another 45° turn (45 -> 0) after only 5 ft => REJECTED!
      ],
      60,
    );
    expect(badDoubleTurn.ok).toBe(false);
  });

  it("enforces airborne 5-foot step rules (blocks non-hover and blocks half-speed climb)", () => {
    const map = makeFlatMap({ ceilingFeet: 120 });

    // Good flyer (hover=yes, up=half): horizontal 5-ft step LEGAL, upward 5-ft step REJECTED (costs 10 ft!)
    const good = makeUnit({
      id: "g",
      position: { x: 4, y: 4 },
      flySpeed: 60,
      flyManeuverability: "good",
      flight: makeFlightState(15, { headingDeg: 90 }),
    });
    const sGood = { map, combatants: [good] } as unknown as CombatState;
    expect(canAirborneFiveFootStep(sGood, good, getBestFlightCapability(good)!, { x: 5, y: 4, elevationFeet: 15 }).ok).toBe(true);
    expect(canAirborneFiveFootStep(sGood, good, getBestFlightCapability(good)!, { x: 4, y: 4, elevationFeet: 20 }).ok).toBe(false);

    // Perfect flyer (hover=yes, up=full): upward 5-ft step LEGAL!
    const perf = makeUnit({
      id: "p",
      position: { x: 4, y: 4 },
      flySpeed: 60,
      flyManeuverability: "perfect",
      flight: makeFlightState(15, { headingDeg: 90 }),
    });
    const sPerf = { map, combatants: [perf] } as unknown as CombatState;
    expect(canAirborneFiveFootStep(sPerf, perf, getBestFlightCapability(perf)!, { x: 4, y: 4, elevationFeet: 20 }).ok).toBe(true);

    // Average flyer (hover=no): staying airborne after 5-ft step REJECTED; landing from 5 ft Legal!
    const avg = makeUnit({
      id: "a",
      position: { x: 4, y: 4 },
      flySpeed: 80,
      flyManeuverability: "average",
      flight: makeFlightState(15, { headingDeg: 90 }),
    });
    const sAvg = { map, combatants: [avg] } as unknown as CombatState;
    expect(canAirborneFiveFootStep(sAvg, avg, getBestFlightCapability(avg)!, { x: 5, y: 4, elevationFeet: 15 }).ok).toBe(false);
    avg.flight = makeFlightState(5, { headingDeg: 90 });
    expect(canAirborneFiveFootStep(sAvg, avg, getBestFlightCapability(avg)!, { x: 4, y: 4, elevationFeet: 0 }).ok).toBe(true);
  });

  it("plans bounded 3D paths with A* and reachable layer queries, resolves safe landing and fall dice, and rejects invalid flight states", () => {
    const map = makeVerticalMapWithCeiling(60);
    const wizard = makeUnit({
      id: "wiz",
      position: { x: 2, y: 6 },
      flySpeed: 60,
      flyManeuverability: "good",
    });
    const state = { map, combatants: [wizard] } as unknown as CombatState;
    const profile = getBestFlightCapability(wizard)!;

    // Take off from ground (2,6,0) to (5,6,15) over crate (5,6,4)
    const found = findFlightPath(state, wizard, profile, { x: 5, y: 6, elevationFeet: 15 }, 60);
    expect(found).not.toBeNull();
    expect(found!.path[0]).toEqual({ x: 2, y: 6, elevationFeet: 0 });
    expect(found!.path[found!.path.length - 1]).toEqual({ x: 5, y: 6, elevationFeet: 15 });
    expect(found!.costFeet).toBeLessThanOrEqual(60);

    // Bounded layer query at 10 ft altitude
    const layer10 = reachableFlightCellsAtElevation(state, wizard, profile, 10, 40);
    expect(layer10.size).toBeGreaterThan(0);
    expect(layer10.has("6,5")).toBe(false); // wall excluded

    // Safe landing skips occupied cell and picks adjacent valid cell
    const blocker = makeUnit({ id: "b", position: { x: 3, y: 6 } });
    const landingState = { map, combatants: [wizard, blocker] } as unknown as CombatState;
    const landing = resolveSafeLandingCell(landingState, wizard, { x: 3, y: 6 });
    expect(landing).not.toBeNull();
    expect(landing!.position).not.toEqual({ x: 3, y: 6 });

    // Fall dice: 40 ft = 4d6, 250 ft capped at 20d6, Feather Fall / gentle descent = 0
    expect(computeFlightFallDamageDice(40)).toBe(4);
    expect(computeFlightFallDamageDice(250)).toBe(20);
    expect(computeFlightFallDamageDice(40, { featherFall: true })).toBe(0);
    expect(computeFlightFallDamageDice(40, { gentleDescent: true })).toBe(0);

    // Heading helpers & table invariants
    expect(discreteHeadingFromDelta(1, 0)).toBe(90);
    expect(headingDeltaDeg(315, 45)).toBe(90);
    expect(MANEUVERABILITY_RULES.clumsy.betweenDownAndUpFeet).toBe(20);
    expect(MANEUVERABILITY_RULES.perfect.upCostMultiplier).toBe(1);

    // Invalid inputs / corrupted snapshots rejected strictly
    const badCeiling: ArenaMap = { ...map, ceilingFeet: 3 };
    expect(validateTerrainLayout(badCeiling).length).toBeGreaterThan(0);

    const noFlightHero = makeUnit({
      id: "cheat",
      position: { x: 2, y: 2 },
      flight: makeFlightState(20), // No flySpeed, no spell, no gmManualOverride!
    });
    expect(validateCombatantFlightState({ map, combatants: [noFlightHero] }).length).toBeGreaterThan(0);
    expect(() =>
      startCombat({ seed: 1, party: [noFlightHero], monsters: [blocker], map }),
    ).toThrow(/Estado de voo inválido/);

    // Campaign save rejects corrupted flight snapshot, accepts legacy save without flight
    const save = createInitialCampaignSave();
    save.phase = "combat";
    save.activeCombat = startCombat({ seed: 2, party: [makeUnit({ id: "h", position: { x: 2, y: 2 } })], monsters: [blocker], map: makeFlatMap() });
    const validLoad = parseCampaignSave(JSON.stringify(save));
    expect(validLoad.save.activeCombat).not.toBeNull();
    expect(isCombatantAirborne(validLoad.save.activeCombat!.map, validLoad.save.activeCombat!.combatants[0]!)).toBe(false);
    expect(combatantElevationFeet(validLoad.save.activeCombat!.map, validLoad.save.activeCombat!.combatants[0]!)).toBe(0);
    expect(combatantRelativeAltitudeFeet(validLoad.save.activeCombat!.map, validLoad.save.activeCombat!.combatants[0]!)).toBe(0);
    expect(elevationAt(validLoad.save.activeCombat!.map, { x: 2, y: 2 })).toBe(0);

    const corrupt = structuredClone(save);
    corrupt.activeCombat!.combatants[0]!.flight = makeFlightState(25); // no flight source
    const corruptLoad = parseCampaignSave(JSON.stringify(corrupt));
    expect(corruptLoad.save.activeCombat).toBeNull();
  });
});
