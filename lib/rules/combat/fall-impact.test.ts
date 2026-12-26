import { describe, expect, test } from "vitest";
import { makeCombatant } from "./factory";
import { applyAction, startCombat } from "./engine";
import { fallImpactDice, fallImpactFootprint, fallImpactProjection, fallImpactReflexDc, previewWildShapeImpact } from "./fall-impact";
import type { Combatant, CombatState } from "../types";
import { tallyDamage } from "@/lib/game/damage-meter";
import { arenaPayload } from "@/lib/server/arena-payload";
import { isCombatantAirborne } from "../terrain";

const map = { width: 20, height: 18, walls: [], ceilingFeet: 120 };
function unit(id: string, x: number, y: number, team: Combatant["team"] = "monsters", extra: Partial<Parameters<typeof makeCombatant>[0]> = {}) {
  return makeCombatant({ id, name: id, team, position: {x,y}, hp: 100,
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    bab: 3, attacks: [], ...extra });
}
function fixture(enabled: boolean, altitude = 20, featherFall = false) {
  const druid = unit("druid", 1, 1, "party", { level: 20, druidLevel: 20,
    wildShapeUsesMax: 6, wildShapeUsesRemaining: 6 });
  const ally = unit("Gunther", 6, 5, "party");
  const foes = [unit("enemy-A", 5, 5), unit("enemy-B", 5, 6),
    unit("ghost", 7, 7, "monsters", { incorporeal: true }), unit("outside", 12, 12)];
  let s = startCombat({ seed: 123, party: [druid, ally], monsters: foes, map,
    rulesVersion: "checks-v3", endPolicy: "manual-gm", fallImpactEnabled: enabled });
  s.turnIndex = s.initiative.findIndex(c => c.id === druid.id);
  s = applyAction(s, { type: "transform", actorId: druid.id, formId: "dire-bat", transformationSource: "wild-shape" });
  const d = s.combatants.find(c => c.id === druid.id)!;
  expect(d.activeTransformation?.formId).toBe("dire-bat");
  // Synthetic existing valid airborne pose (separate flight tests cover moving here).
  d.position = { x: 5, y: 5 };
  d.flight = { schemaVersion: 1, mode: "flying", elevationFeet: altitude, headingDeg: 0,
    forwardMovedThisTurnFeet: 0, levelFeetSinceDescent: 0, straightFeetSinceTurn: 0, sourceKind: "natural", sourceId: "form" };
  d.usedStandard = false; d.usedFullRound = false; d.usedMove = false; d.movedFeet = 0;
  if (featherFall) d.activeEffects = [...(d.activeEffects ?? []), {
    id: "ff", effectSpecId: "spell:feather-fall", featherFall: true, appliedRound: 1, conditions: [], remainingRounds: 10,
  }];
  return s;
}
describe("Optional DVinte falling creature impact", () => {
  test("actual legal Dire Bat → Huge Orca at 20 feet: 2d6 own, 4d6 for each corporeal enemy AND ally", () => {
    const s = fixture(true);
    const after = applyAction(s, { type: "transform", actorId: "druid", formId: "orca", transformationSource: "wild-shape" });
    const subject = after.combatants.find(c => c.id === "druid")!;
    expect(subject.activeTransformation?.formId).toBe("orca");
    expect(isCombatantAirborne(after.map, subject)).toBe(false);
    const fall = after.log.findLast(e => e.type === "fall" && e.actorId === "druid");
    expect(fall?.dice).toHaveLength(2);
    const impacts = after.log.filter(e => e.type === "fall-impact");
    expect(impacts.map(e=>e.targetId)).toEqual(["Gunther","enemy-A","enemy-B"]);
    expect(impacts.every(e => e.dice?.length === 4)).toBe(true);
    expect(after.log.filter(e=>e.type==="save" && e.message.includes("impacto"))).toHaveLength(3);
    const replay = applyAction(structuredClone(s), { type: "transform", actorId: "druid", formId: "orca", transformationSource: "wild-shape" });
    expect(replay.log).toEqual(after.log); expect(replay.rngState).toBe(after.rngState);
  });
  test("Druida 8/Metamorfo 5: Tubarão grande at 6m persists target HP and credits only enemy damage in the Arena payload", () => {
    const s = fixture(true);
    const d = s.combatants.find(c => c.id === "druid")!;
    d.level = 13; d.druidLevel = 8; d.warshaperLevel = 5;
    const ally = s.combatants.find(c => c.id === "Gunther")!;
    const enemy = s.combatants.find(c => c.id === "enemy-A")!;
    s.combatants.find(c => c.id === "enemy-B")!.position = { x: 10, y: 10 };
    enemy.saves.ref = -20;
    const before = structuredClone(s);
    const after = applyAction(s, { type: "transform", actorId: "druid", formId: "shark-large", transformationSource: "wild-shape" });
    const impacts = after.log.filter(e => e.type === "fall-impact");
    const enemyImpact = impacts.find(e => e.targetId === enemy.id)!;
    const allyImpact = impacts.find(e => e.targetId === ally.id)!;
    expect(enemyImpact.dice).toHaveLength(2);
    expect(enemyImpact.dealt).toBeGreaterThan(0);
    expect(after.combatants.find(c => c.id === enemy.id)?.hp).toBe(enemy.hp - enemyImpact.dealt!);
    expect(after.combatants.find(c => c.id === ally.id)?.hp).toBe(ally.hp - allyImpact.dealt!);
    const serialized: CombatState = JSON.parse(JSON.stringify(after));
    const payload = arenaPayload({ id: "impact-synthetic", title: "Treino sintético", mode: "multiplayer", stage: 1, settledStage: 0,
      seed: 123, builds: [], combat: serialized, version: 1, reward: null, damageHistory: {}, trades: [], log: [], updatedAt: new Date(0) }, null);
    expect(payload.combat.combatants.find(c => c.id === enemy.id)?.hp).toBe(enemy.hp - enemyImpact.dealt!);
    expect(tallyDamage(payload.combat.log, ["druid", "Gunther"], payload.combat.combatants)).toEqual({ druid: enemyImpact.dealt, Gunther: 0 });
    const replay = applyAction(before, { type: "transform", actorId: "druid", formId: "shark-large", transformationSource: "wild-shape" });
    expect(replay.log).toEqual(serialized.log);
    expect(tallyDamage(replay.log, ["druid", "Gunther"], replay.combatants)).toEqual({ druid: enemyImpact.dealt, Gunther: 0 });
  });
  test("legacy absence and Queda Suave never generate impact", () => {
    const s = fixture(false);
    // Revert avoids attempting a huge transformation on the old 2D geometry.
    expect(applyAction(s,{type:"revert-form",actorId:"druid"}).log.some(e=>e.type==="fall-impact")).toBe(false);
    const gentle = fixture(true, 20, true);
    const after = applyAction(gentle, { type: "transform", actorId: "druid", formId:"orca", transformationSource:"wild-shape" });
    expect(after.log.some(e=>e.type==="fall-impact")).toBe(false);
  });
  test("one impact per multi-cell victim, Evasion and deterministic saving throws", () => {
    const s = fixture(true);
    const a = s.combatants.find(c=>c.id==="enemy-A")!;
    a.size = "large";
    s.combatants.find(c=>c.id==="enemy-B")!.position = { x: 5, y: 7 };
    const gunther = s.combatants.find(c=>c.id==="Gunther")!;
    gunther.position = { x: 7, y: 5 };
    gunther.evasion = true; gunther.armorCategory = "light"; gunther.saves.ref = 100;
    const after = applyAction(s, { type: "transform", actorId: "druid", formId:"orca", transformationSource:"wild-shape" });
    expect(after.log.filter(e=>e.type==="fall-impact" && e.targetId==="enemy-A")).toHaveLength(1);
    expect(after.log.find(e=>e.type==="fall-impact" && e.targetId==="Gunther")?.dealt).toBe(0);
  });

  test("when no physical space supports landing, no creature impact is fabricated", () => {
    const s = fixture(true);
    s.map.width=8; s.map.height=8;
    s.combatants.find(c=>c.id==="outside")!.position={x:0,y:0};
    s.map.walls = Array.from({length:64},(_,i)=>({x:i%8,y:Math.floor(i/8)}))
      .filter(p=>!(p.x>=5 && p.y>=5) && !(p.x===0 && p.y===0)).map(p=>`${p.x},${p.y}`);
    const after = applyAction(s, {type:"transform",actorId:"druid",formId:"orca",transformationSource:"wild-shape"});
    expect(after.log.some(e=>e.type==="fall-impact")).toBe(false);
    expect(after.log.some(e=>e.manualAdjudication && e.message.includes("sem espaço"))).toBe(true);
    expect(isCombatantAirborne(after.map,after.combatants.find(c=>c.id==="druid")!)).toBe(true);
  });

  test("terrain-only preview has the exact resolver footprint but no victim identities", () => {
    const s = fixture(true);
    const actor = s.combatants.find(c=>c.id==="druid")!;
    const preview = previewWildShapeImpact(s.map, actor, { size: "huge" });
    expect(preview).toMatchObject({ ground: 0, heightFeet: 20, impactDice: 4 });
    expect(preview?.cells).toHaveLength(9);
    expect(preview?.cells).toEqual(expect.arrayContaining([{ x:5,y:5 }, { x:7,y:7 }]));
    const simulatedFaller = { ...actor, size: "huge" as const };
    const actual = fallImpactProjection(s, simulatedFaller, actor.position, 20);
    expect(actual?.cells).toEqual(preview?.cells);
    expect(actual?.targets.length).toBeGreaterThan(0);
    expect(Object.keys(preview!).sort()).toEqual(["cells","ground","heightFeet","impactDice"]);
    expect(JSON.stringify(preview)).not.toContain("enemy");
    const before = structuredClone(s);
    previewWildShapeImpact(s.map, actor, { size: "large" });
    expect(s).toEqual(before);
  });

  test("no area projected through walls, map edge, ceiling or for tiny drop/protected/flying forms", () => {
    const s = fixture(true);
    const actor = s.combatants.find(c=>c.id==="druid")!;
    const form = { size: "huge" as const };
    expect(previewWildShapeImpact({ ...s.map, walls:["6,6"] }, actor, form)).toBeNull();
    expect(previewWildShapeImpact({ ...s.map, width:6 }, actor, form)).toBeNull();
    expect(previewWildShapeImpact({ ...s.map, ceilingFeet: 25 }, actor, form)).toBeNull();
    const uneven = { ...s.map, terrainLayout: { version: 1 as const, revision:"preview-uneven",
      surfaces: [{ cell:"6,6", elevationFeet: 5, kind:"ledge" as const, support:"walkable" as const }],
      solids:[{cell:"6,6",bottomFeet:0,topFeet:5}], transitions:[] } };
    expect(previewWildShapeImpact(uneven, actor, form)).toBeNull();
    const raised = { ...s.map, terrainLayout: { version:1 as const, revision:"preview-raised",
      surfaces: Array.from({length:9},(_,i)=>({cell:`${5+i%3},${5+Math.floor(i/3)}`,elevationFeet:5,kind:"ledge" as const,support:"walkable" as const})),
      solids:[],transitions:[] } };
    expect(previewWildShapeImpact(raised, actor, form)).toMatchObject({ground:5,heightFeet:15,impactDice:2});
    expect(previewWildShapeImpact(s.map, actor, { ...form, flySpeed: 60 })).toBeNull();
    expect(fallImpactFootprint(s.map, { ...actor, size:"huge", incorporeal: true }, actor.position,20)).toBeNull();
    expect(fallImpactFootprint(s.map, { ...actor, size:"huge" }, actor.position,5)).toBeNull();
    const safe = fixture(true,20,true);
    expect(previewWildShapeImpact(safe.map, safe.combatants.find(c=>c.id==="druid")!, form)).toBeNull();
  });

  test("caps and size categories respect optional rule", () => {
    expect(fallImpactDice(20,"huge")).toBe(4);
    expect(fallImpactDice(100,"colossal")).toBe(20);
    expect(fallImpactDice(5,"huge")).toBe(0);
    expect(fallImpactReflexDc("huge","medium")).toBe(19);
    expect(fallImpactReflexDc("colossal","fine")).toBe(21);
    expect(fallImpactReflexDc("small","huge")).toBe(15);
  });
});
