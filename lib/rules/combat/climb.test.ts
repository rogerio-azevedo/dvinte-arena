import { describe, expect, it } from "vitest";
import { parseCampaignSave, createInitialCampaignSave } from "@/lib/campaign/storage";
import { combatantFromBuild } from "@/lib/game/build-character";
import { onlineInput } from "@/lib/server/campaign/input";
import {
  applyAction,
  currentActor,
  getAttackOverlay,
  getLegalActions,
  replayCombat,
  startCombat,
} from "./engine";
import { makeCombatant } from "./factory";
import { elevationAt } from "../terrain";
import type { ArenaMap, CharacterBuild, CombatAction, CombatState, TerrainLayout } from "../types";

const LAB_REVISION = "arena-lab-v0";

function makeVerticalLabMap(): ArenaMap {
  const layout: TerrainLayout = {
    version: 1,
    revision: LAB_REVISION,
    surfaces: [
      { cell: "5,8", elevationFeet: 4, kind: "crate-top", support: "walkable", maxFootprint: 1 },
      { cell: "9,4", elevationFeet: 5, kind: "ledge", support: "walkable" },
      { cell: "10,4", elevationFeet: 5, kind: "ledge", support: "walkable" },
      { cell: "9,5", elevationFeet: 5, kind: "ledge", support: "walkable" },
      { cell: "10,5", elevationFeet: 5, kind: "ledge", support: "walkable" },
      { cell: "2,2", elevationFeet: 10, kind: "ledge", support: "walkable", maxFootprint: 1 },
      { cell: "2,5", elevationFeet: 20, kind: "ledge", support: "walkable", maxFootprint: 1 },
    ],
    solids: [
      { cell: "5,8", bottomFeet: 0, topFeet: 4 },
      { cell: "9,4", bottomFeet: 0, topFeet: 5 },
      { cell: "10,4", bottomFeet: 0, topFeet: 5 },
      { cell: "9,5", bottomFeet: 0, topFeet: 5 },
      { cell: "10,5", bottomFeet: 0, topFeet: 5 },
      { cell: "2,2", bottomFeet: 0, topFeet: 10 },
      { cell: "2,5", bottomFeet: 0, topFeet: 20 },
    ],
    transitions: [
      { id: "crate-up", from: "5,9", to: "5,8", mode: "climb", traverseFeet: 5, dc: 5 },
      { id: "crate-down", from: "5,8", to: "5,9", mode: "climb", traverseFeet: 5, dc: 5 },
      { id: "ramp-up", from: "8,4", to: "9,4", mode: "ramp", traverseFeet: 5 },
      { id: "ramp-down", from: "9,4", to: "8,4", mode: "ramp", traverseFeet: 5 },
      { id: "ledge10-down", from: "2,2", to: "2,3", mode: "climb", traverseFeet: 5, dc: 15 },
      { id: "ledge20-down", from: "2,5", to: "2,6", mode: "climb", traverseFeet: 5, dc: 15 },
    ],
  };

  return {
    width: 14,
    height: 11,
    walls: ["6,5"],
    scenarioName: "Arena Vertical V0",
    terrainLayout: layout,
  };
}

function makeFighter(pos: { x: number; y: number }, opts: { climb?: number; speed?: number; dex?: number } = {}) {
  return makeCombatant({
    id: "pc-1",
    name: "Guerreiro",
    team: "party",
    position: pos,
    abilities: { str: 16, dex: opts.dex ?? 18, con: 14, int: 10, wis: 10, cha: 10 },
    hp: 30,
    bab: 3,
    speed: opts.speed ?? 30,
    climb: opts.climb ?? 5,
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
      {
        id: "longbow",
        name: "Arco longo",
        kind: "ranged",
        damage: "1d8",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 3,
        rangeIncrement: 100,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
  });
}

function makeWolf(pos: { x: number; y: number }, opts: { id?: string; dex?: number; trip?: boolean; hp?: number } = {}) {
  return makeCombatant({
    id: opts.id ?? "wolf-1",
    name: "Lobo",
    team: "monsters",
    creatureType: "Animal",
    position: pos,
    abilities: { str: 13, dex: opts.dex ?? 8, con: 15, int: 2, wis: 12, cha: 6 },
    hp: opts.hp ?? 20,
    bab: 1,
    speed: 50,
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
        attackBonus: 2,
        damageBonus: 0,
        trip: opts.trip,
      },
    ],
  });
}

function activeHeroState(
  hero: ReturnType<typeof makeFighter>,
  monsters: ReturnType<typeof makeWolf>[],
  seed = 101,
): CombatState {
  // Garante turno inicial do herói selecionando seed ou avançando turno se necessário.
  let state = startCombat({
    seed,
    party: [hero],
    monsters,
    map: makeVerticalLabMap(),
    rulesVersion: "tactics-v2",
  });
  let guard = 0;
  while (currentActor(state).id !== hero.id && guard < 10) {
    state = applyAction(state, { type: "end-turn", actorId: currentActor(state).id });
    guard++;
  }
  return state;
}

describe("Climb action legality, forgery rejection, and movement economy", () => {
  it("offers climb only at the declared face, rejects wrong sides/forged revisions/Large/prone/grappled/wolves without consuming RNG", () => {
    const hero = makeFighter({ x: 5, y: 9 }, { climb: 5 });
    const wolf = makeWolf({ x: 11, y: 9 });
    const state = activeHeroState(hero, [wolf], 7);

    const legal = getLegalActions(state, hero.id);
    const climbs = legal.filter((a) => a.type === "climb");
    expect(climbs).toHaveLength(2); // normal + accelerated
    expect(climbs[0]).toMatchObject({
      type: "climb",
      edgeId: "crate-up",
      accelerated: false,
      expectedRevision: LAB_REVISION,
      destination: { x: 5, y: 8 },
    });
    expect(climbs[1]).toMatchObject({
      type: "climb",
      edgeId: "crate-up",
      accelerated: true,
      expectedRevision: LAB_REVISION,
    });

    // Wrong revision rejected with ZERO RNG spent
    const rngBefore = state.rngState;
    expect(() =>
      applyAction(state, {
        type: "climb",
        actorId: hero.id,
        edgeId: "crate-up",
        accelerated: false,
        expectedRevision: "stale-rev",
      }),
    ).toThrow(/Ação ilegal/);
    expect(state.rngState).toBe(rngBefore);

    // Wrong side (4,8) gets zero climb actions
    const wrongSide = activeHeroState(makeFighter({ x: 4, y: 8 }), [wolf], 7);
    expect(getLegalActions(wrongSide, "pc-1").some((a) => a.type === "climb")).toBe(false);

    // Prone hero cannot climb
    const proneHero = makeFighter({ x: 5, y: 9 });
    proneHero.conditions.push("prone");
    const proneState = activeHeroState(proneHero, [wolf], 7);
    expect(getLegalActions(proneState, "pc-1").some((a) => a.type === "climb")).toBe(false);

    // Large 2x2 creature cannot climb onto 1x1 crate
    const largeHero = makeFighter({ x: 5, y: 9 });
    largeHero.size = "large";
    const largeState = activeHeroState(largeHero, [wolf], 7);
    expect(getLegalActions(largeState, "pc-1").some((a) => a.type === "climb")).toBe(false);

    // Occupied destination blocks climb
    const occupiedState = activeHeroState(makeFighter({ x: 5, y: 9 }), [makeWolf({ x: 5, y: 8 })], 7);
    expect(getLegalActions(occupiedState, "pc-1").some((a) => a.type === "climb")).toBe(false);

    // 15 ft speed hero cannot afford 20 ft normal climb, ONLY 10 ft accelerated climb
    const slowState = activeHeroState(makeFighter({ x: 5, y: 9 }, { speed: 15 }), [wolf], 7);
    const slowClimbs = getLegalActions(slowState, "pc-1").filter((a) => a.type === "climb");
    expect(slowClimbs).toHaveLength(1);
    expect(slowClimbs[0]!.accelerated).toBe(true);

    // Wolf standing at (5,9) NEVER receives climb actions on vertical face
    const wolfAtCrate = makeWolf({ x: 5, y: 9 }, { dex: 24 });
    const wolfTurn = startCombat({
      seed: 12,
      party: [makeFighter({ x: 1, y: 9 }, { dex: 6 })],
      monsters: [wolfAtCrate],
      map: makeVerticalLabMap(),
    });
    expect(currentActor(wolfTurn).id).toBe(wolfAtCrate.id);
    expect(getLegalActions(wolfTurn, wolfAtCrate.id).some((a) => a.type === "climb")).toBe(false);
  });

  it("walks 20 ft then performs accelerated climb (-5, 10 ft) and STILL retains standard action to attack with +1 higher ground", () => {
    const hero = makeFighter({ x: 1, y: 9 }, { climb: 20 }); // high climb so accelerated always succeeds
    const wolf = makeWolf({ x: 4, y: 8 });
    let state = activeHeroState(hero, [wolf], 21);

    // Walk 4 squares (20 ft) from (1,9) to (5,9)
    const moveAction = getLegalActions(state, hero.id).find(
      (a) => a.type === "move" && a.destination?.x === 5 && a.destination?.y === 9,
    )!;
    expect(moveAction).toBeDefined();
    state = applyAction(state, moveAction);
    expect(state.combatants.find((c) => c.id === hero.id)!.movedFeet).toBe(20);

    // Accelerated climb (cost 10 ft -> 20+10 = 30 <= speed) preserves standard action!
    const accelClimb = getLegalActions(state, hero.id).find(
      (a) => a.type === "climb" && a.edgeId === "crate-up" && a.accelerated === true,
    )!;
    expect(accelClimb).toBeDefined();
    state = applyAction(state, accelClimb);

    const movedHero = state.combatants.find((c) => c.id === hero.id)!;
    expect(movedHero.position).toEqual({ x: 5, y: 8 });
    expect(elevationAt(state.map, movedHero.position)).toBe(4);
    expect(movedHero.usedStandard).toBe(false);

    // Attack wolf below with melee sword -> gets +1 "terreno elevado"
    const meleeAttack = getLegalActions(state, hero.id).find(
      (a) => a.type === "attack" && a.attackId === "longsword" && a.targetId === wolf.id,
    )!;
    expect(meleeAttack).toBeDefined();
    state = applyAction(state, meleeAttack);

    const attackLog = state.log.findLast(
      (e) => (e.type === "hit" || e.type === "miss") && e.actorId === hero.id,
    );
    expect(attackLog).toBeDefined();
    expect(attackLog!.modifiers?.some((m) => m.label === "terreno elevado" && m.value === 1)).toBe(true);
  });
});

describe("Climb outcomes: minor fail, major fail, fall damage, higher ground vs ranged, and wolf retaliation", () => {
  it("handles minor failure (by 1..4) without movement or damage, and major failure (5+) on 4 ft crate without bogus 1d6 damage", () => {
    const wolf = makeWolf({ x: 11, y: 9 });

    // Minor failure (by 1..4) descending 10 ft ledge (DC 15): stays at (2,2), NO fall, NO damage, NO prone
    let minorSeedFound = false;
    for (let seed = 1; seed <= 200; seed++) {
      const probe = activeHeroState(makeFighter({ x: 2, y: 2 }, { climb: 2 }), [wolf], seed);
      const after = applyAction(probe, {
        type: "climb",
        actorId: "pc-1",
        edgeId: "ledge10-down",
        accelerated: false,
        expectedRevision: LAB_REVISION,
      });
      const failLog = after.log.find((e) => e.type === "climb-fail");
      if (failLog && failLog.total !== undefined && failLog.dc !== undefined) {
        const margin = failLog.dc - failLog.total;
        if (margin >= 1 && margin <= 4) {
          const heroAfter = after.combatants.find((c) => c.id === "pc-1")!;
          expect(heroAfter.position).toEqual({ x: 2, y: 2 });
          expect(heroAfter.hp).toBe(30);
          expect(heroAfter.conditions).not.toContain("prone");
          expect(after.log.some((e) => e.type === "fall")).toBe(false);
          minorSeedFound = true;
          break;
        }
      }
    }
    expect(minorSeedFound).toBe(true);

    // Climb up 4 ft crate with climb = -15 => guaranteed fail by 5+
    const clumsyHero = makeFighter({ x: 5, y: 9 }, { climb: -15 });
    let state = activeHeroState(clumsyHero, [wolf], 33);
    const hpBefore = state.combatants.find((c) => c.id === "pc-1")!.hp;

    state = applyAction(state, {
      type: "climb",
      actorId: "pc-1",
      edgeId: "crate-up",
      accelerated: false,
      expectedRevision: LAB_REVISION,
    });
    const afterUpFail = state.combatants.find((c) => c.id === "pc-1")!;
    expect(afterUpFail.position).toEqual({ x: 5, y: 9 });
    expect(afterUpFail.hp).toBe(hpBefore);
    expect(afterUpFail.conditions).not.toContain("prone");
    expect(state.log.some((e) => e.type === "fall")).toBe(false);

    // Climb DOWN 4 ft crate with climb = -15 => fails by 5+, drops to ground (5,9) with 0 damage and NO prone
    const topHero = makeFighter({ x: 5, y: 8 }, { climb: -15 });
    let downState = activeHeroState(topHero, [wolf], 34);
    downState = applyAction(downState, {
      type: "climb",
      actorId: "pc-1",
      edgeId: "crate-down",
      accelerated: false,
      expectedRevision: LAB_REVISION,
    });
    const afterDownFail = downState.combatants.find((c) => c.id === "pc-1")!;
    expect(afterDownFail.position).toEqual({ x: 5, y: 9 });
    expect(afterDownFail.hp).toBe(30);
    expect(afterDownFail.conditions).not.toContain("prone");
    expect(downState.log.some((e) => e.type === "fall")).toBe(false);
  });

  it("deals 1d6 fall damage + prone when failing descent by 5+ from 10 ft ledge, and 2d6 from 20 ft ledge", () => {
    const wolf = makeWolf({ x: 11, y: 9 });

    // 10 ft ledge descent fail by 5+ -> 1d6 damage + prone
    let state10 = activeHeroState(makeFighter({ x: 2, y: 2 }, { climb: -15 }), [wolf], 40);
    state10 = applyAction(state10, {
      type: "climb",
      actorId: "pc-1",
      edgeId: "ledge10-down",
      accelerated: false,
      expectedRevision: LAB_REVISION,
    });
    const hero10 = state10.combatants.find((c) => c.id === "pc-1")!;
    const fall10 = state10.log.find((e) => e.type === "fall");
    expect(hero10.position).toEqual({ x: 2, y: 3 });
    expect(hero10.conditions).toContain("prone");
    expect(fall10).toBeDefined();
    expect(fall10!.dice).toHaveLength(1);
    expect(fall10!.dealt).toBeGreaterThanOrEqual(1);
    expect(fall10!.dealt).toBeLessThanOrEqual(6);
    expect(hero10.hp).toBe(30 - fall10!.dealt!);

    // 20 ft ledge descent fail by 5+ -> 2d6 damage + prone
    let state20 = activeHeroState(makeFighter({ x: 2, y: 5 }, { climb: -15 }), [wolf], 41);
    state20 = applyAction(state20, {
      type: "climb",
      actorId: "pc-1",
      edgeId: "ledge20-down",
      accelerated: false,
      expectedRevision: LAB_REVISION,
    });
    const hero20 = state20.combatants.find((c) => c.id === "pc-1")!;
    const fall20 = state20.log.find((e) => e.type === "fall");
    expect(hero20.position).toEqual({ x: 2, y: 6 });
    expect(hero20.conditions).toContain("prone");
    expect(fall20).toBeDefined();
    expect(fall20!.dice).toHaveLength(2);
    expect(hero20.hp).toBe(30 - fall20!.dealt!);
  });

  it("does NOT grant higher ground bonus to ranged attacks, and allows ground wolf to strike hero atop 4 ft crate", () => {
    const hero = makeFighter({ x: 5, y: 8 });
    const wolf = makeWolf({ x: 4, y: 8 });
    let state = activeHeroState(hero, [wolf], 55);

    // Ranged bow from crate top -> NO "terreno elevado"
    const rangedAttack = getLegalActions(state, hero.id).find(
      (a) => a.type === "attack" && a.attackId === "longbow" && a.targetId === wolf.id,
    )!;
    state = applyAction(state, rangedAttack);
    const rangedLog = state.log.findLast(
      (e) => (e.type === "hit" || e.type === "miss") && e.actorId === hero.id,
    );
    expect(rangedLog!.modifiers?.some((m) => m.label === "terreno elevado")).toBe(false);

    // End hero turn -> Wolf on ground (4,8) CAN strike hero on 4 ft crate (5,8) and overlay agrees
    state = applyAction(state, { type: "end-turn", actorId: hero.id });
    expect(currentActor(state).id).toBe(wolf.id);
    const wolfOverlay = getAttackOverlay(state, wolf.id);
    expect(wolfOverlay.melee.some((p) => p.x === 5 && p.y === 8)).toBe(true);
    const wolfBite = getLegalActions(state, wolf.id).find(
      (a) => a.type === "attack" && a.targetId === hero.id,
    )!;
    expect(wolfBite).toBeDefined();
    state = applyAction(state, wolfBite);
    const wolfLog = state.log.findLast(
      (e) => (e.type === "hit" || e.type === "miss") && e.actorId === wolf.id,
    );
    expect(wolfLog!.modifiers?.some((m) => m.label === "terreno elevado")).toBe(false);
  });
});

describe("AoO interruption on climb, charge via ramp, replay, persistence, and server input schema", () => {
  it("provokes AoO at origin BEFORE climbing, pauses cleanly in prompt mode, and aborts without teleporting if interrupted", () => {
    // Party fighter threatens goblin climbing crate (tests prompt AoO symmetry!)
    const hero = makeFighter({ x: 4, y: 9 }, { dex: 6 });
    hero.attacks[0]!.attackBonus = 20; // guaranteed AoO hit
    hero.attacks[0]!.damage = "10d6"; // guaranteed kill on AoO
    const goblin = makeCombatant({
      id: "goblin-1",
      name: "Goblin",
      team: "monsters",
      creatureType: "Humanoid",
      position: { x: 5, y: 9 },
      abilities: { str: 12, dex: 24, con: 10, int: 10, wis: 10, cha: 8 },
      hp: 5,
      bab: 1,
      climb: 15,
      attacks: [
        {
          id: "dagger",
          name: "Adaga",
          kind: "melee",
          damage: "1d4",
          damageType: "piercing",
          critRange: 19,
          critMultiplier: 2,
          rangeIncrement: 0,
          reachFeet: 5,
          attackBonus: 0,
          damageBonus: 0,
        },
      ],
    });

    const state = startCombat({
      seed: 77,
      party: [hero],
      monsters: [goblin],
      map: makeVerticalLabMap(),
      rulesVersion: "tactics-v2",
    });
    expect(currentActor(state).id).toBe(goblin.id);
    // Hero must not be flat-footed to make AoO -> give Combat Reflexes
    state.combatants.find((c) => c.id === hero.id)!.feats.push("combat-reflexes");
    state.combatants.find((c) => c.id === hero.id)!.aooRemaining = 2;

    const climbAction: CombatAction = {
      type: "climb",
      actorId: goblin.id,
      edgeId: "crate-up",
      accelerated: false,
      expectedRevision: LAB_REVISION,
    };

    // Prompt mode: pauses BEFORE rolling climb, goblin remains at (5,9)
    const paused = applyAction(state, climbAction, { aooMode: "prompt" });
    expect(paused.pendingAoo?.reactorId).toBe(hero.id);
    expect(paused.combatants.find((c) => c.id === goblin.id)!.position).toEqual({ x: 5, y: 9 });
    expect(paused.log.some((e) => e.type === "climb" || e.type === "climb-fail")).toBe(false);

    // Branch 1: Hero takes AoO and kills goblin -> climb aborted, goblin never reaches (5,8)
    const killed = applyAction(paused, { type: "aoo", actorId: hero.id, targetId: goblin.id }, { aooMode: "prompt" });
    expect(killed.pendingAoo).toBeUndefined();
    expect(killed.combatants.find((c) => c.id === goblin.id)!.position).toEqual({ x: 5, y: 9 });
    expect(killed.log.some((e) => e.type === "climb")).toBe(false);

    // Branch 2: Hero declines AoO -> climb resumes and succeeds onto (5,8)
    const declined = applyAction(paused, { type: "decline-aoo", actorId: hero.id }, { aooMode: "prompt" });
    expect(declined.pendingAoo).toBeUndefined();
    expect(declined.combatants.find((c) => c.id === goblin.id)!.position).toEqual({ x: 5, y: 8 });
    expect(declined.log.some((e) => e.type === "climb")).toBe(true);
  });

  it("allows charge along straight walkable ramp, blocks charge onto climb-only ledge/platform, and blocks cross-elevation grapple teleport", () => {
    // Straight ramp path: (6,4) -> (7,4) -> (8,4) -> ramp (9,4) to strike wolf on (10,4)
    const hero = makeFighter({ x: 6, y: 4 });
    const wolfOnLedge = makeWolf({ x: 10, y: 4 });
    const rampState = activeHeroState(hero, [wolfOnLedge], 88);
    const rampCharge = getLegalActions(rampState, hero.id).find((a) => a.type === "charge");
    expect(rampCharge).toBeDefined();
    expect(rampCharge!.destination).toEqual({ x: 9, y: 4 });

    // No ramp on row 5: straight line from (7,5) cannot jump onto 5 ft ledge (9,5) to reach (10,5),
    // and target on 10 ft platform (2,2) cannot be charged from ground (5,2) without a ramp.
    const blockedRow5 = activeHeroState(makeFighter({ x: 7, y: 5 }), [makeWolf({ x: 10, y: 5 })], 88);
    expect(getLegalActions(blockedRow5, "pc-1").some((a) => a.type === "charge")).toBe(false);

    const blockedHigh = activeHeroState(makeFighter({ x: 5, y: 2 }), [makeWolf({ x: 2, y: 2 })], 88);
    expect(getLegalActions(blockedHigh, "pc-1").some((a) => a.type === "charge")).toBe(false);

    // Cross-elevation basic grapple is blocked (cannot teleport ground grappler onto 4 ft crate)
    const groundHero = makeFighter({ x: 4, y: 8 });
    const crateEnemy = makeWolf({ x: 5, y: 8 });
    const grappleState = activeHeroState(groundHero, [crateEnemy], 91);
    expect(getLegalActions(grappleState, "pc-1").some((a) => a.type === "grapple-start")).toBe(false);
  });

  it("replays identically with positive and negative seeds, persists cleanly in campaign saves, and validates server Zod input", () => {
    const heroBuild: CharacterBuild = {
      id: "pc-replay",
      name: "Lyra",
      raceId: "human",
      classId: "fighter",
      level: 1,
      alignment: "NB",
      baseScores: { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 10 },
      skillRanks: { climb: 4 },
      feats: [],
      weaponId: "longsword",
      armorId: "leather",
      shieldId: null,
      spells: [],
      xp: 0,
    };

    for (const seed of [1301, -9917]) {
      const party = [combatantFromBuild(heroBuild, { x: 5, y: 9 })];
      const monsters = [makeWolf({ x: 4, y: 8 }, { dex: 6 })];
      const map = makeVerticalLabMap();
      let live = startCombat({ seed, party, monsters, map, rulesVersion: "tactics-v2" });
      const actions: CombatAction[] = [];
      if (currentActor(live).id !== party[0]!.id) {
        const pass: CombatAction = { type: "end-turn", actorId: currentActor(live).id };
        actions.push(pass);
        live = applyAction(live, pass);
      }
      const climb: CombatAction = {
        type: "climb",
        actorId: party[0]!.id,
        edgeId: "crate-up",
        accelerated: false,
        expectedRevision: LAB_REVISION,
      };
      actions.push(climb);
      live = applyAction(live, climb);

      const replayed = replayCombat({ seed, party, monsters, map, actions, rulesVersion: "tactics-v2" });
      expect(replayed.rngState).toBe(live.rngState);
      expect(replayed.combatants).toEqual(live.combatants);
      expect(replayed.log).toEqual(live.log);

      // Save serialization & validation: valid terrainLayout survives reload; corrupted version is rejected
      const save = createInitialCampaignSave([heroBuild]);
      save.phase = "combat";
      save.activeCombat = live;
      const loaded = parseCampaignSave(JSON.stringify(save), [heroBuild]);
      expect(loaded.source).toBe("restored");
      expect(loaded.save.activeCombat?.map.terrainLayout?.revision).toBe(LAB_REVISION);

      const corrupt = structuredClone(save);
      (corrupt.activeCombat!.map.terrainLayout as unknown as { version: number }).version = 99;
      const rejected = parseCampaignSave(JSON.stringify(corrupt), [heroBuild]);
      expect(rejected.source).toBe("recovered");
    }

    // Server strictObject Zod schema accepts valid climb action and rejects forged roll field
    const okAction = onlineInput.safeParse({
      key: "550e8400-e29b-41d4-a716-446655440000",
      expectedRevision: 1,
      sessionId: null,
      command: {
        type: "act",
        action: {
          type: "climb",
          actorId: "pc-1",
          edgeId: "crate-up",
          accelerated: false,
          expectedRevision: LAB_REVISION,
        },
      },
    });
    expect(okAction.success).toBe(true);

    const forgedRoll = onlineInput.safeParse({
      key: "550e8400-e29b-41d4-a716-446655440000",
      expectedRevision: 1,
      sessionId: null,
      command: {
        type: "act",
        action: {
          type: "climb",
          actorId: "pc-1",
          edgeId: "crate-up",
          expectedRevision: LAB_REVISION,
          d20: 20,
        },
      },
    });
    expect(forgedRoll.success).toBe(false);
  });
});
