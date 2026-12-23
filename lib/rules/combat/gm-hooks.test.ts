import { describe, expect, it } from "vitest";
import { playAiUnitTurn, stepAiAction } from "@/lib/ai/tactics";
import { showsHpNumbers } from "@/lib/minis/figure";
import { applyAction, currentActor, startCombat } from "./engine";
import { makeCombatant } from "./factory";

const OPEN_MAP = { width: 10, height: 10, walls: [] };

function makeFighter(id: string, team: "party" | "monsters", x: number, y: number, hp = 20) {
  return makeCombatant({
    id,
    name: id,
    team,
    kind: team === "party" ? "pc" : "monster",
    position: { x, y },
    hp,
    bab: 4,
    abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
    attacks: [
      {
        id: "sword",
        name: "Espada Longa",
        kind: "melee",
        damage: "1d8",
        damageType: "slashing",
        critRange: 19,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 2,
        damageBonus: 3,
      },
    ],
  });
}

describe("P0 · GM combat engine, AI and BoardScene hooks", () => {
  it("keeps combat active under endPolicy='manual-gm' when last enemy falls and logs advisory", () => {
    const hero = makeFighter("hero-1", "party", 4, 4, 30);
    hero.bab = 20;
    hero.attacks[0]!.damage = "10d6";
    const goblin = makeFighter("gob-1", "monsters", 5, 4, 1);

    let state = startCombat({
      seed: 101,
      party: [hero],
      monsters: [goblin],
      map: OPEN_MAP,
      endPolicy: "manual-gm",
    });

    if (currentActor(state).id === goblin.id) {
      state = applyAction(state, { type: "end-turn", actorId: goblin.id });
    }

    state = applyAction(state, {
      type: "attack",
      actorId: hero.id,
      targetId: goblin.id,
      attackId: "sword",
    });

    const fallen = state.combatants.find((c) => c.id === goblin.id)!;
    expect(fallen.hp).toBeLessThanOrEqual(0);
    expect(state.status).toBe("active");
    expect(state.log.some((e) => e.type === "end-advisory")).toBe(true);
  });

  it("prompts AoO for GM-controlled monster via shouldPromptAoo without leaking monster HP in logs", () => {
    const hero = makeFighter("hero-1", "party", 4, 4, 30);
    const boss = makeFighter("boss-1", "monsters", 5, 4, 45);
    boss.flatFooted = false;

    let state = startCombat({
      seed: 202,
      party: [hero],
      monsters: [boss],
      map: OPEN_MAP,
      endPolicy: "manual-gm",
    });

    // Ensure hero acts first and boss is not flat-footed
    if (currentActor(state).id === boss.id) {
      state = applyAction(state, { type: "end-turn", actorId: boss.id });
    }
    state.combatants.find((c) => c.id === boss.id)!.flatFooted = false;

    // Hero attacks boss first with revealHpInLog hiding enemy HP
    const afterAttack = applyAction(
      state,
      { type: "attack", actorId: hero.id, targetId: boss.id, attackId: "sword" },
      { revealHpInLog: (target) => target.team === "party" },
    );
    const damageLogs = afterAttack.log.filter((e) => e.type === "damage" && e.targetId === boss.id);
    for (const entry of damageLogs) {
      expect(entry.message).not.toMatch(/PV:\s*\d+/);
    }

    // Hero moves out of threatened square -> should pause for GM AoO prompt on boss
    const afterMove = applyAction(
      state,
      {
        type: "move",
        actorId: hero.id,
        path: [
          { x: 4, y: 4 },
          { x: 3, y: 4 },
          { x: 2, y: 4 },
        ],
      },
      {
        aooMode: "prompt",
        shouldPromptAoo: (reactor) => reactor.id === boss.id,
        revealHpInLog: (target) => target.team === "party",
      },
    );

    expect(afterMove.pendingAoo).toBeDefined();
    expect(afterMove.pendingAoo?.reactorId).toBe(boss.id);
    expect(afterMove.pendingAoo?.moverId).toBe(hero.id);
  });

  it("stepAiAction works for allied NPCs on team='party' and supports singleAction vs playAiUnitTurn", () => {
    const allyNpc = makeFighter("ally-1", "party", 2, 4, 25);
    const foe = makeFighter("foe-1", "monsters", 6, 4, 25);

    let state = startCombat({
      seed: 303,
      party: [allyNpc],
      monsters: [foe],
      map: OPEN_MAP,
      endPolicy: "manual-gm",
    });

    if (currentActor(state).id === foe.id) {
      state = applyAction(state, { type: "end-turn", actorId: foe.id });
    }

    expect(currentActor(state).id).toBe(allyNpc.id);

    // singleAction executes 1 step and does NOT skip to next actor if actions remain
    const afterOne = stepAiAction(state, allyNpc.id, { singleAction: true });
    expect(afterOne.actionLog.length).toBeGreaterThan(state.actionLog.length);

    // playAiUnitTurn finishes ONLY that unit's turn and stops on the next actor
    const afterTurn = playAiUnitTurn(state, allyNpc.id);
    expect(currentActor(afterTurn).id).toBe(foe.id);
  });

  it("showsHpNumbers only reveals enemy numeric HP when showEnemyHpNumbers is enabled", () => {
    expect(showsHpNumbers("party", false)).toBe(true);
    expect(showsHpNumbers("monsters", false)).toBe(false);
    expect(showsHpNumbers("monsters", true)).toBe(true);
  });
});
