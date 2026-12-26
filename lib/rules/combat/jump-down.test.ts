import { describe, expect, it } from "vitest";
import { VERTICAL_HOP_ARENA_MAP, VERTICAL_JUMP_ARENA_MAP } from "@/lib/game/arena-vertical-map";
import { evaluateMonsterActions } from "@/lib/ai/tactics";
import { onlineInput } from "@/lib/server/campaign/input";
import { delegatedCombatActionSchema } from "@/lib/game/gm-copilot/delegation";
import { jumpDownDamageDice, validateTerrainLayout } from "../terrain";
import type { ArenaMap, Combatant, CombatState } from "../types";
import { makeCombatant } from "./factory";
import { applyAction, getLegalActions, replayCombat, startCombat } from "./engine";

const origin = { x: 10, y: 8 };
const destination = { x: 9, y: 8 };
const id = "pc";
const fighter = (overrides: Partial<Combatant> = {}) => ({
  ...makeCombatant({
    id, name: "Herói de treino", team: "party", position: origin, hp: 40, bab: 3, speed: 30,
    abilities: { str: 14, dex: 14, con: 14, int: 10, wis: 10, cha: 10 }, jump: 100, jumpRanks: 4, attacks: [],
  }), initiativeBonus: 100, ...overrides,
});
const enemy = (position = { x: 12, y: 8 }) => ({
  ...makeCombatant({
    id: "foe", name: "Oponente", team: "monsters", position,
    hp: 20, bab: 1, abilities: { str: 12, dex: 10, con: 12, int: 10, wis: 10, cha: 10 },
    attacks: [{ id: "dagger", name: "Adaga", kind: "melee", damage: "1d6", damageType: "piercing",
      critRange: 19, critMultiplier: 2, rangeIncrement: 0, reachFeet: 5, attackBonus: 2, damageBonus: 0 }],
  }), initiativeBonus: -100,
});
function highMap(): ArenaMap {
  const map = structuredClone(VERTICAL_JUMP_ARENA_MAP);
  map.terrainLayout!.revision = "jump-down-lab-20";
  map.terrainLayout!.surfaces.find(s => s.cell === "10,8")!.elevationFeet = 20;
  map.terrainLayout!.solids.find(s => s.cell === "10,8")!.topFeet = 20;
  map.terrainLayout!.transitions.find(e => e.mode === "drop")!.traverseFeet = 25;
  return map;
}
function fixture(map = VERTICAL_JUMP_ARENA_MAP, pc = fighter(), foe = enemy()) {
  const state = startCombat({ seed: 9, party: [pc], monsters: [foe], map, rulesVersion: "tactics-v2" });
  return { state, pc, foe };
}
const actor = (s: CombatState) => s.combatants.find(c => c.id === id)!;
const action = (s: CombatState) => getLegalActions(s, id).find(a => a.type === "jump-down");
const falls = (s: CombatState) => s.log.filter(e => e.type === "fall");

describe("Descida deliberada SRD 3.5", () => {
  it.each([
    [10, true, 0, 0], [10, false, 1, 0], [20, true, 1, 0], [20, false, 1, 1],
  ])("altura %s sucesso=%s: %s não letal e %s letal", (feet, success, nonlethalDice, lethalDice) => {
    expect(jumpDownDamageDice(feet, success)).toEqual({ nonlethalDice, lethalDice });
    const map = feet === 20 ? highMap() : VERTICAL_JUMP_ARENA_MAP;
    const { state, pc, foe } = fixture(map, fighter({ jump: success ? 100 : -100, damageReduction: 100 }));
    expect(action(state)).toBeDefined();
    const before = structuredClone(state);
    const after = applyAction(state, action(state)!);
    const nl = falls(after).find(e => e.nonlethal);
    const lethal = falls(after).find(e => !e.nonlethal);
    expect(actor(after).position).toEqual(destination);
    expect(actor(after).movedFeet).toBe(feet + 5);
    expect(actor(after).usedStandard).toBe(false);
    expect(nl?.dice?.length ?? 0).toBe(nonlethalDice);
    expect(lethal?.dice?.length ?? 0).toBe(lethalDice);
    expect(actor(after).nonlethalDamage ?? 0).toBe(nl?.dealt ?? 0);
    expect(actor(after).hp).toBe(pc.hp - (lethal?.dealt ?? 0));
    if (nl) expect(nl.dealt).toBe(nl.total); // RD não protege de queda.
    if (lethal) expect(lethal.dealt).toBe(lethal.total);
    expect(actor(after).conditions.includes("prone")).toBe(nonlethalDice + lethalDice > 0);
    expect(after.log.some(e => e.type === (success ? "jump-down" : "jump-down-fail"))).toBe(true);
    expect(state).toEqual(before);
    expect(replayCombat({ seed: 9, party: [pc], monsters: [foe], map, rulesVersion: "tactics-v2",
      actions: [action(state)!] })).toEqual(after);
  });

  it("aplica Queda Suave e imunidade não letal; não concede dano em alvos", () => {
    const pc = fighter({ jump: -100, activeEffects: [{
      id: "ff", effectSpecId: "spell:feather-fall", featherFall: true,
      appliedRound: 1, conditions: [], remainingRounds: 10,
    }] });
    let state = fixture(highMap(), pc).state;
    let after = applyAction(state, action(state)!);
    expect(actor(after).position).toEqual(destination);
    expect(falls(after)).toHaveLength(0);
    expect(actor(after).hp).toBe(40);
    expect(actor(after).conditions).not.toContain("prone");
    expect(after.log.find(e => e.type === "jump-down")?.dice).toBeUndefined();
    expect(after.combatants.find(e => e.id === "foe")!.hp).toBe(20);
    state = fixture(VERTICAL_JUMP_ARENA_MAP, fighter({ jump: -100, nonlethalImmune: true })).state;
    after = applyAction(state, action(state)!);
    expect(actor(after).hp).toBe(40);
    expect(actor(after).nonlethalDamage ?? 0).toBe(0);
    expect(falls(after)[0]?.dealt).toBe(0);
  });

  it("não permite saltos automáticos, pouso ocupado, teto baixo, sem movimento, mapa antigo ou revisão forjada", () => {
    const { state } = fixture();
    const move = action(state)!;
    expect(evaluateMonsterActions(state).candidates.some(a => a.action.type === "jump-down")).toBe(false);
    expect(() => applyAction(state, move, { aiAuto: true })).toThrow();
    expect(action(fixture(VERTICAL_HOP_ARENA_MAP).state)).toBeUndefined();
    expect(action(fixture(VERTICAL_JUMP_ARENA_MAP, fighter(), enemy(destination)).state)).toBeUndefined();
    const flyer = enemy(destination);
    flyer.flySpeed = 40;
    flyer.flyManeuverability = "good";
    flyer.flight = { schemaVersion: 1, mode: "flying", elevationFeet: 6, headingDeg: 0,
      forwardMovedThisTurnFeet: 0, levelFeetSinceDescent: 0, straightFeetSinceTurn: 0, sourceKind: "natural", sourceId: "fly" };
    expect(action(fixture(VERTICAL_JUMP_ARENA_MAP, fighter(), flyer).state)).toBeUndefined();
    const low = structuredClone(VERTICAL_JUMP_ARENA_MAP);
    low.terrainLayout!.ceilings = [{ cell: "9,8", ceilingFeet: 10 }];
    expect(action(fixture(low).state)).toBeUndefined();
    actor(state).movedFeet = 50;
    expect(action(state)).toBeUndefined();
    const originState = fixture().state;
    const before = structuredClone(originState);
    expect(() => applyAction(originState, { ...action(originState)!, expectedRevision: "old" })).toThrow();
    expect(() => applyAction(originState, { ...action(originState)!, destination: { x: 11, y: 8 } })).toThrow();
    expect(originState).toEqual(before);
    expect(validateTerrainLayout(VERTICAL_JUMP_ARENA_MAP)).toHaveLength(0);
    const invalidMap = structuredClone(VERTICAL_JUMP_ARENA_MAP);
    invalidMap.terrainLayout!.transitions.find(e => e.mode === "drop")!.traverseFeet = 1;
    expect(validateTerrainLayout(invalidMap)).not.toHaveLength(0);
    expect(delegatedCombatActionSchema.safeParse(move).success).toBe(true);
    const env = { key: "550e8400-e29b-41d4-a716-446655440000", expectedRevision: 1, sessionId: null,
      command: { type: "act", action: move } };
    expect(onlineInput.safeParse(env).success).toBe(true);
    expect(onlineInput.safeParse({ ...env, command: { type: "act", action: { ...move, roll: 20 } } }).success).toBe(false);
  });

  it("AoO primeiro; continuar após recusa e aplicar dano/custo apenas uma vez", () => {
    const map = structuredClone(VERTICAL_JUMP_ARENA_MAP);
    map.terrainLayout!.surfaces.push({ cell: "10,7", elevationFeet: 10, kind: "ledge", support: "walkable", maxFootprint: 1 });
    map.terrainLayout!.solids.push({ cell: "10,7", bottomFeet: 0, topFeet: 10 });
    const foe = enemy({ x: 10, y: 7 });
    foe.feats.push("combat-reflexes");
    const { state } = fixture(map, fighter({ jump: -100 }), foe);
    state.combatants.find(c => c.id === foe.id)!.flatFooted = false;
    state.combatants.find(c => c.id === foe.id)!.aooRemaining = 1;
    const opts = { aooMode: "prompt" as const, shouldPromptAoo: () => true };
    const paused = applyAction(state, action(state)!, opts);
    expect(paused.pendingAoo?.reactorId).toBe(foe.id);
    expect(actor(paused).position).toEqual(origin);
    expect(actor(paused).movedFeet).toBe(0);
    expect(falls(paused)).toHaveLength(0);
    const after = applyAction(paused, { type: "decline-aoo", actorId: foe.id, targetId: id }, opts);
    expect(after.pendingAoo).toBeUndefined();
    expect(actor(after).position).toEqual(destination);
    expect(actor(after).movedFeet).toBe(15);
    expect(falls(after)).toHaveLength(1);
    expect(after.log.filter(e => e.type === "jump-down-fail")).toHaveLength(1);

    // Revalida a aterrissagem depois da janela de AoO: um ocupante
    // superveniente impede a descida, sem dado nem dano fabricados.
    const occupied = structuredClone(paused);
    occupied.combatants.find(c => c.id === foe.id)!.position = destination;
    const interrupted = applyAction(occupied, { type: "decline-aoo", actorId: foe.id, targetId: id }, opts);
    expect(actor(interrupted).position).toEqual(origin);
    expect(falls(interrupted)).toHaveLength(0);
    expect(interrupted.log.some(e => e.type === "jump-down" || e.type === "jump-down-fail")).toBe(false);
    expect(actor(interrupted).movedFeet).toBe(15);
  });
});
