import { describe, expect, it } from "vitest";
import { VERTICAL_JUMP_ARENA_MAP, VERTICAL_LONG_JUMP_ARENA_MAP } from "@/lib/game/arena-vertical-map";
import { evaluateMonsterActions } from "@/lib/ai/tactics";
import { onlineInput } from "@/lib/server/campaign/input";
import { delegatedCombatActionSchema } from "@/lib/game/gm-copilot/delegation";
import { terrainPathCostFeet, validateTerrainLayout } from "../terrain";
import type { ArenaMap, Combatant, CombatState } from "../types";
import { makeCombatant } from "./factory";
import { applyAction, getLegalActions, replayCombat, startCombat } from "./engine";
import { longJumpDc } from "./long-jump";

const origin = { x: 4, y: 3 }, mid = { x: 5, y: 3 }, dest = { x: 6, y: 3 };
const pc = (overrides: Partial<Combatant> = {}) => ({
  ...makeCombatant({ id: "pc", name: "Saltador", team: "party", position: origin, hp: 40, bab: 3, speed: 30,
    abilities: { str: 14, dex: 14, con: 14, int: 10, wis: 10, cha: 10 }, jump: 100, jumpRanks: 4, attacks: [] }),
  initiativeBonus: 100, ...overrides,
});
const foe = (position = { x: 12, y: 8 }) => ({
  ...makeCombatant({ id: "foe", name: "Oponente", team: "monsters", position, hp: 20, bab: 1,
    abilities: { str: 12, dex: 10, con: 12, int: 10, wis: 10, cha: 10 },
    attacks: [{ id: "dagger", name: "Adaga", kind: "melee", damage: "1d6", damageType: "piercing",
      critRange: 19, critMultiplier: 2, rangeIncrement: 0, reachFeet: 5, attackBonus: 2, damageBonus: 0 }] }),
  initiativeBonus: -100,
});
function fixture(map = VERTICAL_LONG_JUMP_ARENA_MAP, hero = pc(), enemy = foe()) {
  const input = { seed: 9, party: [hero], monsters: [enemy], map, rulesVersion: "tactics-v2" as const };
  return { input, state: startCombat(input) };
}
const actor = (s: CombatState) => s.combatants.find(c => c.id === "pc")!;
const action = (s: CombatState) => getLegalActions(s, "pc").find(a => a.type === "long-jump");
const dc = (s: CombatState) => longJumpDc(s, actor(s), s.map.terrainLayout!.transitions.find(e => e.id === "long-jump-east")!);

describe("Salto horizontal em faixa apoiada", () => {
  it("salta 3 m parado CD20 com custo, dado, destino e replay", () => {
    const { input, state } = fixture();
    const before = structuredClone(state);
    expect(dc(state)).toBe(20);
    const a = action(state)!;
    expect(a.destination).toEqual(dest);
    const after = applyAction(state, a);
    expect(actor(after).position).toEqual(dest);
    expect(actor(after).movedFeet).toBe(10);
    expect(actor(after).usedStandard).toBe(false);
    expect(after.log.find(e => e.type === "long-jump")).toMatchObject({ dc: 20, path: [origin, dest] });
    expect(replayCombat({ ...input, actions: [a] })).toEqual(after);
    expect(state).toEqual(before);
  });
  it("corrida real de 20 pés na direção correta reduz CD a 10", () => {
    const { input, state } = fixture(undefined, pc({ position: { x: 0, y: 3 } }));
    const move = getLegalActions(state, "pc").find(a => a.type === "move" && a.destination?.x === 4 && a.destination.y === 3)!;
    const moved = applyAction(state, move);
    expect(actor(moved).movedFeet).toBe(20);
    expect(dc(moved)).toBe(10);
    const jump = action(moved)!;
    const after = applyAction(moved, jump);
    expect(actor(after).movedFeet).toBe(30);
    expect(after.log.find(e => e.type === "long-jump")?.dc).toBe(10);
    expect(replayCombat({ ...input, actions: [move, jump] })).toEqual(after);
    const noProof = structuredClone(moved);
    noProof.lastMove!.runUpTurn = "old";
    expect(dc(noProof)).toBe(20);
    const forged = structuredClone(state);
    actor(forged).movedFeet = 20;
    actor(forged).position = origin;
    expect(dc(forged)).toBe(20);
  });
  it("pousa curto no terreno apoiado ou na origem e não inventa dano", () => {
    for (let bonus = -8; bonus <= 18; bonus++) {
      const { state } = fixture(undefined, pc({ jump: bonus, jumpRanks: 0 }));
      const after = applyAction(state, action(state)!);
      const e = after.log.find(e => e.type.startsWith("long-jump"))!;
      const total = e.total!;
      expect(actor(after).position).toEqual(total >= 20 ? dest : total >= 10 ? mid : origin);
      expect(actor(after).conditions.includes("prone")).toBe(total < 25);
      expect(actor(after).movedFeet).toBe(10);
      expect(actor(after).hp).toBe(40);
    }
  });
  it("solo irregular custa dobro ao caminhar e proíbe passo de ajuste", () => {
    const { state } = fixture();
    expect(terrainPathCostFeet(state.map, [origin, mid, dest])).toBe(15);
    expect(terrainPathCostFeet(state.map, [{x:4,y:1},{x:4,y:2}], "large")).toBe(10);
    const legal = getLegalActions(state, "pc");
    expect(legal.find(a => a.type === "five-foot-step" && a.destination?.x === mid.x && a.destination.y === mid.y)).toBeUndefined();
    const walk = legal.find(a => a.type === "move" && a.destination?.x === mid.x && a.destination.y === mid.y)!;
    expect(actor(applyAction(state, walk)).movedFeet).toBe(10);
    const armed = pc({ attacks: foe().attacks });
    const chargeState = fixture(undefined, armed, foe({x:7,y:3})).state;
    expect(getLegalActions(chargeState, "pc").filter(a => a.type === "charge")
      .some(a => a.path?.some(p => p.x === mid.x && p.y === mid.y))).toBe(false);
  });
  it("preserva opt-in, veda parede, ocupação, ameaça intermediária, teto e IA", () => {
    expect(validateTerrainLayout(VERTICAL_LONG_JUMP_ARENA_MAP)).toEqual([]);
    expect(action(fixture(VERTICAL_JUMP_ARENA_MAP).state)).toBeUndefined();
    expect(action(fixture(undefined, pc(), foe(mid)).state)).toBeUndefined();
    expect(action(fixture(undefined, pc(), foe(dest)).state)).toBeUndefined();
    const threatened = fixture(undefined, pc(), foe({ x: 5, y: 2 })).state;
    threatened.combatants.find(c => c.id === "foe")!.flatFooted = false;
    expect(action(threatened)).toBeUndefined();
    const low = structuredClone(VERTICAL_LONG_JUMP_ARENA_MAP);
    low.terrainLayout!.ceilings = [{ cell: "5,3", ceilingFeet: 5 }];
    expect(action(fixture(low).state)).toBeUndefined();
    const { state } = fixture();
    expect(evaluateMonsterActions(state).candidates.some(c => c.action.type === "long-jump")).toBe(false);
    expect(() => applyAction(state, action(state)!, { aiAuto: true })).toThrow();
    expect(() => applyAction(state, { ...action(state)!, expectedRevision: "wrong" })).toThrow();
    const invalid: ArenaMap = structuredClone(VERTICAL_LONG_JUMP_ARENA_MAP);
    invalid.walls.push("5,3");
    expect(validateTerrainLayout(invalid).length).toBeGreaterThan(0);
    expect(delegatedCombatActionSchema.safeParse(action(state)).success).toBe(true);
    const env = { key: "550e8400-e29b-41d4-a716-446655440000", expectedRevision: 1, sessionId: null,
      command: { type: "act", action: action(state) } };
    expect(onlineInput.safeParse(env).success).toBe(true);
    expect(onlineInput.safeParse({ ...env, command: { type: "act", action: { ...action(state), roll: 20 } } }).success).toBe(false);
  });
  it("AoO na origem precede o salto e revalida a pista", () => {
    const { state } = fixture(undefined, pc(), foe({ x: 3, y: 3 }));
    const enemy = state.combatants.find(c => c.id === "foe")!;
    enemy.flatFooted = false;
    enemy.conditions = enemy.conditions.filter(c => c !== "flat-footed");
    const jump = action(state)!;
    expect(jump).toBeDefined();
    enemy.aooRemaining = 1;
    const opts = { aooMode: "prompt" as const, shouldPromptAoo: () => true };
    const pending = applyAction(state, jump, opts);
    expect(pending.pendingAoo).toBeDefined();
    expect(pending.log.some(e => e.type === "long-jump")).toBe(false);
    const reply = { type: "decline-aoo" as const, actorId: enemy.id, targetId: "pc" };
    const after = applyAction(pending, reply, opts);
    expect(actor(after).position).toEqual(dest);
    expect(actor(after).movedFeet).toBe(10);
    const occupied = structuredClone(pending);
    occupied.combatants.find(c => c.id === "foe")!.position = dest;
    const interrupted = applyAction(occupied, reply, opts);
    expect(actor(interrupted).position).toEqual(origin);
    expect(interrupted.log.some(e => e.type.startsWith("long-jump"))).toBe(false);
    expect(actor(interrupted).movedFeet).toBe(10);
  });
});
