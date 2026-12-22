import { describe, expect, it } from "vitest";
import { defaultPilotParty } from "@/lib/campaign/party";
import { startTacticalScenarioCombat } from "@/lib/game/arena-session";
import { VERTICAL_ARENA_MAP } from "@/lib/game/arena-vertical-map";
import { applyAction, currentActor, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { elevationAt, canMeleeReach, validateTerrainLayout } from "@/lib/rules/terrain";
import type { AiDifficulty } from "@/lib/rules/types";
import { chooseMonsterAction, evaluateMonsterActions, playMonsterTurns } from "./tactics";

function makeHero(id: string, pos: { x: number; y: number }, dex = 6) {
  return makeCombatant({
    id,
    name: `Herói ${id}`,
    team: "party",
    position: pos,
    abilities: { str: 16, dex, con: 14, int: 10, wis: 10, cha: 10 },
    hp: 25,
    bab: 2,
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
}

function makeWolf(id: string, pos: { x: number; y: number }) {
  return makeCombatant({
    id,
    name: `Lobo ${id}`,
    team: "monsters",
    creatureType: "Animal",
    position: pos,
    abilities: { str: 13, dex: 22, con: 15, int: 2, wis: 12, cha: 6 },
    hp: 15,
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
        attackBonus: 1,
        damageBonus: 0,
        trip: true,
      },
    ],
  });
}

describe("Vertical Arena map and vertical AI tactics (V1)", () => {
  it("validates VERTICAL_ARENA_MAP and starts the vertical-arena tactical scenario cleanly", () => {
    expect(validateTerrainLayout(VERTICAL_ARENA_MAP)).toEqual([]);
    const party = defaultPilotParty().slice(0, 2);
    const started = startTacticalScenarioCombat({
      scenarioId: "vertical-arena",
      builds: party,
      seed: 4201,
      difficulty: "heroic",
      autoMonsters: false,
    });
    expect(started.combat.map.terrainLayout?.revision).toBe("arena-vertical-v1");
    expect(started.combat.combatants.filter((c) => c.team === "monsters")).toHaveLength(3);
    // Wolf 2 and Goblin start elevated on the 5 ft ledge
    const elevated = started.combat.combatants.filter(
      (c) => elevationAt(started.combat.map, c.position) === 5,
    );
    expect(elevated.length).toBe(2);
  });

  it("wolf bites hero atop 4 ft crate directly instead of treating crate as invulnerable", () => {
    const heroOnCrate = makeHero("pc-1", { x: 5, y: 6 }); // 4 ft crate
    const wolf = makeWolf("w-1", { x: 6, y: 6 }); // ground adjacent
    const state = startCombat({
      seed: 11,
      party: [heroOnCrate],
      monsters: [wolf],
      map: VERTICAL_ARENA_MAP,
      rulesVersion: "tactics-v2",
    });
    expect(currentActor(state).id).toBe(wolf.id);
    const chosen = chooseMonsterAction(state, { difficulty: "heroic" });
    expect(chosen.type).toBe("attack");
    expect(chosen.targetId).toBe(heroOnCrate.id);
  });

  it("wolf uses walkable ramp or flanking path to reach hero on 5 ft ledge and NEVER climbs vertical faces", () => {
    // 1) Wolf at west approach (6,3) walks straight up the ramp (7,3 -> 8,3) onto 5 ft ledge to reach hero at (9,3)!
    const heroWestLedge = makeHero("pc-1", { x: 9, y: 3 });
    const wolfWest = makeWolf("w-1", { x: 6, y: 3 });
    const rampState = startCombat({
      seed: 22,
      party: [heroWestLedge],
      monsters: [wolfWest],
      map: VERTICAL_ARENA_MAP,
      rulesVersion: "tactics-v2",
    });
    expect(currentActor(rampState).id).toBe(wolfWest.id);
    const { chosen: rampMove, candidates: rampCands } = evaluateMonsterActions(rampState, {
      difficulty: "heroic",
    });
    expect(rampCands.some((c) => c.action.type === "climb")).toBe(false);
    expect(rampMove.type === "move" || rampMove.type === "charge").toBe(true);
    expect(rampMove.destination).toBeDefined();
    // Lands atop the 5 ft ledge (via the walkable ramp!) within melee reach of the hero
    expect(elevationAt(rampState.map, rampMove.destination!)).toBe(5);
    expect(
      canMeleeReach(
        rampState,
        rampMove.destination!,
        wolfWest.size,
        5,
        heroWestLedge.position,
        heroWestLedge.size,
      ),
    ).toBe(true);

    // 2) Wolf right below climb-only face (9,4 -> 9,3) never gets climb, and routes cleanly around to threaten hero at (10,2)
    const heroBackLedge = makeHero("pc-2", { x: 10, y: 2 });
    const wolfSouth = makeWolf("w-2", { x: 9, y: 4 });
    const detourState = startCombat({
      seed: 23,
      party: [heroBackLedge],
      monsters: [wolfSouth],
      map: VERTICAL_ARENA_MAP,
      rulesVersion: "tactics-v2",
    });
    const { chosen: detourMove, candidates: detourCands } = evaluateMonsterActions(detourState, {
      difficulty: "heroic",
    });
    expect(detourCands.some((c) => c.action.type === "climb")).toBe(false);
    expect(detourMove.destination).toBeDefined();
    expect(
      canMeleeReach(
        detourState,
        detourMove.destination!,
        wolfSouth.size,
        5,
        heroBackLedge.position,
        heroBackLedge.size,
      ),
    ).toBe(true);
  });

  it("wolf switches target to reachable ground hero when another hero climbs onto 10 ft tower, and guards exit without deadlock in solo fixture across all 4 difficulties", () => {
    const heroOnTower = makeHero("pc-tower", { x: 10, y: 8 }); // 10 ft tower (unreachable by 5 ft ground wolf)
    const heroOnGround = makeHero("pc-ground", { x: 7, y: 8 });
    const wolf = makeWolf("w-1", { x: 9, y: 8 }); // right below tower

    const twoHeroState = startCombat({
      seed: 31,
      party: [heroOnTower, heroOnGround],
      monsters: [wolf],
      map: VERTICAL_ARENA_MAP,
      rulesVersion: "tactics-v2",
    });
    expect(currentActor(twoHeroState).id).toBe(wolf.id);
    const actionVsTwo = chooseMonsterAction(twoHeroState, { difficulty: "heroic" });
    expect(
      actionVsTwo.type === "move" ||
        actionVsTwo.type === "charge" ||
        actionVsTwo.type === "five-foot-step",
    ).toBe(true);
    // Moves west toward reachable ground hero instead of staying glued to tower
    expect(actionVsTwo.destination!.x).toBeLessThan(9);

    // Solo hero on 10 ft tower across all 4 difficulties: wolf approaches/guards exit (9,8) and finishes cleanly without infinite loop
    const difficulties: AiDifficulty[] = ["explorer", "adventurer", "heroic", "nightmare"];
    for (const difficulty of difficulties) {
      let solo = startCombat({
        seed: 44,
        party: [makeHero("pc-solo", { x: 10, y: 8 })],
        monsters: [makeWolf("w-solo", { x: 7, y: 8 })],
        map: VERTICAL_ARENA_MAP,
        rulesVersion: "tactics-v2",
        aiDifficulty: difficulty,
      });
      if (currentActor(solo).id === "pc-solo") {
        solo = applyAction(solo, { type: "end-turn", actorId: "pc-solo" });
      }
      expect(currentActor(solo).id).toBe("w-solo");
      solo = playMonsterTurns(solo, 15, { difficulty });
      // Turn passes cleanly to the hero, wolf did not deadlock, and wolf stayed on ground
      expect(currentActor(solo).id).toBe("pc-solo");
      const wolfAfter = solo.combatants.find((c) => c.id === "w-solo")!;
      expect(elevationAt(solo.map, wolfAfter.position)).toBe(0);
      expect(wolfAfter.position).toEqual({ x: 9, y: 8 });

      // Next round: wolf already guarding (9,8) must NOT oscillate away and back
      solo = applyAction(solo, { type: "end-turn", actorId: "pc-solo" });
      solo = playMonsterTurns(solo, 15, { difficulty });
      expect(currentActor(solo).id).toBe("pc-solo");
      expect(solo.combatants.find((c) => c.id === "w-solo")!.position).toEqual({ x: 9, y: 8 });
    }
  });

  it("humanoid goblin climbs tactically when gaining higher ground or reach, and avoids pointless climb loops", () => {
    const heroOnGround = makeHero("pc-1", { x: 6, y: 6 });
    const goblin = makeCombatant({
      id: "gob-1",
      name: "Goblin",
      team: "monsters",
      creatureType: "Humanoid",
      size: "small",
      position: { x: 4, y: 6 }, // adjacent to west crate (5,6) which reaches hero at (6,6) with +1 higher ground!
      abilities: { str: 14, dex: 22, con: 12, int: 10, wis: 10, cha: 8 },
      hp: 10,
      bab: 1,
      climb: 6,
      attacks: [
        {
          id: "morningstar",
          name: "Maça-estrela",
          kind: "melee",
          damage: "1d6",
          damageType: "bludgeoning",
          critRange: 20,
          critMultiplier: 2,
          rangeIncrement: 0,
          reachFeet: 5,
          attackBonus: 1,
          damageBonus: 0,
        },
      ],
    });
    const state = startCombat({
      seed: 61,
      party: [heroOnGround],
      monsters: [goblin],
      map: VERTICAL_ARENA_MAP,
      rulesVersion: "tactics-v2",
    });
    expect(currentActor(state).id).toBe(goblin.id);
    const { candidates } = evaluateMonsterActions(state, { difficulty: "heroic" });
    const climbCand = candidates.find((c) => c.action.type === "climb" && c.action.edgeId === "crate-w-up-west");
    expect(climbCand).toBeDefined();
    expect(climbCand!.score).toBeGreaterThan(20);
    expect(climbCand!.reasons).toContain("terrenoElevado");
  });
});
