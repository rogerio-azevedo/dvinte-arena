import { describe, expect, it } from "vitest";
import { VERTICAL_ARENA_MAP, VERTICAL_HOP_ARENA_MAP } from "@/lib/game/arena-vertical-map";
import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import { onlineInput } from "@/lib/server/campaign/input";
import { delegatedCombatActionSchema } from "@/lib/game/gm-copilot/delegation";
import { jumpModifier, elevationAt, validateTerrainLayout } from "../terrain";
import type { ArenaMap, Combatant, CombatState, CharacterBuild } from "../types";
import { makeCombatant } from "./factory";
import { applyAction, getLegalActions, replayCombat, startCombat } from "./engine";

const actorId = "fighter";
const origin = { x: 4, y: 6 };
const dest = { x: 4, y: 5 };
const makeFighter = (extra: Partial<Combatant> = {}) => ({
  ...makeCombatant({
    id: actorId, name: "Guerreiro", team: "party", position: origin, hp: 40, bab: 3, speed: 30,
    abilities: { str: 16, dex: 16, con: 14, int: 10, wis: 10, cha: 10 },
    jump: 100, jumpRanks: 4, attacks: [],
  }), initiativeBonus: 60, ...extra,
});
const makeEnemy = (pos = { x: 12, y: 8 }) => ({
  ...makeCombatant({
    id: "enemy", name: "Inimigo", team: "monsters", position: pos,
    hp: 20, bab: 1, speed: 30, abilities: { str: 12, dex: 10, con: 12, int: 10, wis: 10, cha: 10 },
    attacks: [{ id: "dagger", name: "Adaga", kind: "melee", damage: "1d6", damageType: "piercing",
      critRange: 19, critMultiplier: 2, rangeIncrement: 0, reachFeet: 5, attackBonus: 2, damageBonus: 0 }],
  }), initiativeBonus: -20,
});

function fixture(extra: Partial<Combatant> = {}, map: ArenaMap = VERTICAL_HOP_ARENA_MAP, enemy = makeEnemy(), seed = 10) {
  const actor = makeFighter(extra);
  const state = startCombat({ seed, party: [actor], monsters: [enemy], map, rulesVersion: "tactics-v2" });
  return { state, actor, enemy };
}
const hop = (s: CombatState) => getLegalActions(s, actorId).find(a => a.type === "hop-up");
const unit = (s: CombatState) => s.combatants.find(c => c.id === actorId)!;
const hopLog = (s: CombatState) => s.log.filter(e => e.type.startsWith("hop-up"));

describe("Salto curto (Hop Up) SRD 3.5", () => {
  it("CD10 e 10 pés de custo, sucesso atômico e replay idêntico sem consumir ação padrão", () => {
    const { state, actor, enemy } = fixture();
    expect(hop(state)).toMatchObject({ edgeId: "hop-medium-up", destination: dest, expectedRevision: "arena-vertical-hop-v1" });
    expect(state.map.terrainLayout?.revision).not.toBe(VERTICAL_ARENA_MAP.terrainLayout?.revision);
    expect(getLegalActions(state, actorId).some(a => (a.type === "move" || a.type === "five-foot-step" || a.type === "charge") &&
      a.destination?.x === dest.x && a.destination?.y === dest.y)).toBe(false);
    const after = applyAction(state, hop(state)!);
    expect(unit(after).position).toEqual(dest);
    expect(unit(after).movedFeet).toBe(10);
    expect(unit(after).usedStandard).toBe(false);
    expect(unit(after).conditions).not.toContain("prone");
    expect(elevationAt(after.map, unit(after).position)).toBe(2);
    expect(hopLog(after)).toHaveLength(1);
    expect(hopLog(after)[0]).toMatchObject({ type: "hop-up", dc: 10, tag: "hop-up" });
    expect(state.combatants.find(c => c.id === actorId)?.position).toEqual(origin);
    expect(replayCombat({ seed: 10, party: [actor], monsters: [enemy], map: VERTICAL_HOP_ARENA_MAP,
      rulesVersion: "tactics-v2", actions: [hop(state)!] })).toEqual(after);
  });

  it("falha não teleporta, custa 10ft, não inventa dano; destreinado cai se não atingir 15", () => {
    const failed = applyAction(fixture({ jump: -100 }).state, hop(fixture({ jump: -100 }).state)!);
    expect(unit(failed).position).toEqual(origin);
    expect(unit(failed).hp).toBe(40);
    expect(unit(failed).movedFeet).toBe(10);
    expect(hopLog(failed)[0]?.type).toBe("hop-up-fail");
    for (let seed = 1; seed < 100; seed++) {
      const { state } = fixture({ jump: 0, jumpRanks: 0 }, VERTICAL_HOP_ARENA_MAP, makeEnemy(), seed);
      const after = applyAction(state, hop(state)!);
      const event = hopLog(after)[0]!;
      if (event.total! >= 10 && event.total! < 15) {
        expect(unit(after).position).toEqual(dest);
        expect(unit(after).conditions).toContain("prone");
        return;
      }
    }
    throw new Error("fixture não encontrou sucesso destreinado");
  });

  it("não disponibiliza salto em mapas antigos, baixo teto, pegada/tamanho incorretos, ocupação ou sem movimento", () => {
    expect(hop(fixture({}, VERTICAL_ARENA_MAP).state)).toBeUndefined();
    const lowCeiling = structuredClone(VERTICAL_HOP_ARENA_MAP);
    lowCeiling.terrainLayout!.ceilings = [{ cell: "4,6", ceilingFeet: 6 }];
    expect(hop(fixture({}, lowCeiling).state)).toBeUndefined();
    expect(hop(fixture({ size: "small" }).state)).toBeUndefined();
    expect(hop(fixture({}, VERTICAL_HOP_ARENA_MAP, makeEnemy(dest)).state)).toBeUndefined();
    const spent = fixture().state;
    unit(spent).movedFeet = 55;
    expect(hop(spent)).toBeUndefined();
    const prone = fixture().state;
    unit(prone).conditions.push("prone");
    expect(hop(prone)).toBeUndefined();
    // Herói Pequeno ainda tem degrau próprio de 1 pé.
    expect(hop(fixture({ size: "small", position: { x: 4, y: 7 } }).state)?.edgeId).toBe("hop-small-up");
  });

  it("valida revisão, destino e origem sem gastar RNG; esquema bloqueia dado fornecido pelo cliente", () => {
    const { state } = fixture();
    const action = hop(state)!;
    const before = structuredClone(state);
    for (const invalid of [
      { ...action, expectedRevision: "old" },
      { ...action, edgeId: "hop-small-up" },
      { ...action, destination: { x: 10, y: 8 } },
    ]) expect(() => applyAction(state, invalid)).toThrow();
    expect(state).toEqual(before);
    const envelope = { key: "550e8400-e29b-41d4-a716-446655440000", expectedRevision: 1, sessionId: null,
      command: { type: "act", action } };
    expect(onlineInput.safeParse(envelope).success).toBe(true);
    expect(delegatedCombatActionSchema.safeParse(action).success).toBe(true);
    expect(onlineInput.safeParse({ ...envelope, command: { type: "act", action: { ...action, roll: 20 } } }).success).toBe(false);
    const invalidMap = structuredClone(VERTICAL_HOP_ARENA_MAP);
    invalidMap.terrainLayout!.transitions.find(e => e.mode === "hop")!.dc = 1;
    expect(validateTerrainLayout(invalidMap)).not.toHaveLength(0);
  });

  it("provoca AoO antes do d20 e retoma uma vez sem gastar duas vezes", () => {
    const enemy = makeEnemy({ x: 4, y: 7 });
    enemy.feats.push("combat-reflexes");
    const { state } = fixture({}, VERTICAL_HOP_ARENA_MAP, enemy);
    const reactor = state.combatants.find(c => c.id === enemy.id)!;
    reactor.aooRemaining = 2;
    reactor.flatFooted = false;
    const paused = applyAction(state, hop(state)!, { aooMode: "prompt", shouldPromptAoo: () => true });
    expect(paused.pendingAoo?.reactorId).toBe(enemy.id);
    expect(unit(paused).position).toEqual(origin);
    expect(hopLog(paused)).toHaveLength(0);
    expect(unit(paused).movedFeet).toBe(0);
    const after = applyAction(paused, { type: "decline-aoo", actorId: enemy.id, targetId: actorId }, { aooMode: "prompt", shouldPromptAoo: () => true });
    expect(after.pendingAoo).toBeUndefined();
    expect(unit(after).position).toEqual(dest);
    expect(unit(after).movedFeet).toBe(10);
    expect(hopLog(after)).toHaveLength(1);
  });

  it("propaga graduação, Força, sinergia de Acrobacia, penalidade de armadura e velocidade", () => {
    const build: CharacterBuild = {
      id: actorId, name: "Treino", raceId: "human", classId: "fighter", level: 3, alignment: "LN",
      baseScores: { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 10 }, skillRanks: { jump: 4, tumble: 5 },
      feats: ["acrobatic"], armorId: "chainmail", shieldId: "heavy-steel", weaponId: "longsword", spells: [], xp: 0,
    };
    const fighter = combatantFromBuild(build, origin);
    const skill = summarizeBuild(build).skills.find(s => s.id === "jump")!;
    expect(fighter.jump).toBe(skill.total + 2);
    expect(fighter.jumpRanks).toBe(4);
    expect(jumpModifier({ ...fighter, speed: 30 })).toBe(fighter.jump);
    expect(jumpModifier({ ...fighter, speed: 20 })).toBe(fighter.jump! - 6);
    expect(jumpModifier({ ...fighter, speed: 40 })).toBe(fighter.jump! + 4);
  });
});
