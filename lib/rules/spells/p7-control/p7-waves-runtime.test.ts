import { describe, expect, test } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { combatantFromBuild } from "@/lib/game/build-character";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { applyAction, startCombat } from "@/lib/rules/combat/engine";
import { projectCombatForPlayer } from "@/lib/game/gm-campaign/projection";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { createInteractiveRollsState } from "@/lib/rules/interactive-rolls/core";
import { getHonestCatalogSupportForSpell, isSpellRuntimeExecutable } from "../runtime-contract";
import type { Combatant } from "@/lib/rules/types";
import type { P7WavesSpellId } from "./runtime-ids";

function unit(id: string, x: number, y = 4, extra: Partial<Combatant> = {}) {
  return Object.assign(makeCombatant({
    id, name: id, team: "monsters", position: { x, y }, hp: 100,
    armorBonus: 2, abilities: { str: 16, dex: 12, con: 14, int: 8, wis: 10, cha: 10 },
    bab: 5, attacks: [], speed: 30, creatureType: "Giant",
  }), extra);
}
function fixture(spellId: P7WavesSpellId, manual = false) {
  const circle = spellId === "waves-of-fatigue" ? 5 : 7;
  const caster = combatantFromBuild({
    ...generateCharacter({ classId: "wizard", level: 14, seed: 701 }),
    id: "waves-caster", ownerId: "user-qa", name: "Mago QA", spells: [],
    baseScores: { str: 10, dex: 16, con: 14, int: 24, wis: 10, cha: 8 },
    grimoire: { preparedSpells: { [`wizard:${circle}`]: [spellId] }, revision: 1 },
  }, { x: 2, y: 4 });
  const ally = unit("ally", 4, 4, { team: "party" });
  const units = [
    unit("normal", 5), unit("far", 12), unit("side", 2, 10),
    unit("tired", 6, 4, {conditions: ["fatigued"]}),
    unit("exhausted", 7, 4, {conditions: ["exhausted"]}),
    unit("ward", 5, 5, {activeEffects: [{ id: "ward", effectSpecId: "spell:death-ward", appliedRound: 1, conditions: [], grantsDeathWard: true }]}),
    unit("undead", 4, 5, {undead: true, creatureType: "Undead"}),
    unit("construct", 4, 3, {construct: true, creatureType: "Construct"}),
    ...(manual ? [unit("sr", 7, 5, {spellResistance: 100}), unit("hidden-sr", 7, 3, {spellResistance: 100})] : []),
  ];
  const state = startCombat({ seed: 701, party: [caster, ally], monsters: units, map: { width: 30, height: 16, walls: [] }, rulesVersion: "checks-v3" });
  state.turnIndex = state.initiative.findIndex(x => x.id === caster.id);
  if (manual) state.interactiveRolls = createInteractiveRollsState({enabled: true, defaultTimeoutMs: 10_000, nowMs: 1000}, "combat");
  const entry = state.combatants.find(c => c.id === caster.id)!.preparedEntries!.find(e => e.spellId === spellId)!;
  return { state, entry, action: { type: "cast" as const, actorId: caster.id, spellId, preparedEntryId: entry.entryId, destination: {x: 5, y: 4} } };
}
describe("P7C — Ondas negativas instantâneas", () => {
  test("Fadiga 9m, fogo amigo, sem escalar repetidamente, imunidade e nenhuma rolagem de TR", () => {
    const { state, action, entry } = fixture("waves-of-fatigue");
    expect(isSpellRuntimeExecutable(action.spellId)).toBe(true);
    expect(getHonestCatalogSupportForSpell(action.spellId)).toBe("reference");
    const next = applyAction(state, action);
    const cond = (id: string) => next.combatants.find(c => c.id === id)!.conditions;
    expect(cond("ally")).toContain("fatigued");
    expect(cond("normal")).toContain("fatigued");
    expect(cond("tired")).toContain("fatigued");
    expect(cond("tired")).not.toContain("exhausted");
    expect(cond("exhausted")).toContain("exhausted");
    for (const id of ["far","side","ward","undead","construct","waves-caster"]) expect(cond(id)).not.toContain("fatigued");
    expect(next.combatants.find(c => c.id === "normal")!.activeEffects?.some(e => e.effectSpecId === "spell:waves-of-fatigue")).toBeFalsy();
    expect(next.log.filter(e => e.type === "save")).toHaveLength(0);
    expect(next.combatants.find(c => c.id === "waves-caster")!.preparedEntries!.find(e => e.entryId === entry.entryId)!.spent).toBe(true);
  });
  test("Exaustão 18m, substitui fadiga sem acumular e não cria efeito dissipável", () => {
    const { state, action } = fixture("waves-of-exhaustion");
    const next = applyAction(state, action);
    const cond = (id: string) => next.combatants.find(c => c.id === id)!.conditions;
    for (const id of ["ally","normal","far","tired","exhausted"]) expect(cond(id)).toContain("exhausted");
    expect(cond("tired")).not.toContain("fatigued");
    for (const id of ["side","ward","undead","construct","waves-caster"]) expect(cond(id)).not.toContain("exhausted");
    expect(next.combatants.find(c => c.id === "normal")!.activeEffects?.some(e => e.effectSpecId === "spell:waves-of-exhaustion")).toBeFalsy();
    expect(next.log.filter(e => e.type === "save")).toHaveLength(0);
  });
  test("RM humano só para alvo percebido, reaplica snapshot sem novo débito/rolagem", () => {
    const { state, action, entry } = fixture("waves-of-exhaustion", true);
    const opts = { nowMs: 1000, isTargetDetectable: (_actor: Combatant, target: Combatant) => target.id !== "hidden-sr" };
    const pending = applyAction(state, action, opts);
    const requests = pending.interactiveRolls!.pending;
    expect(requests).toHaveLength(1);
    expect(requests[0]!.kind).toBe("spell-resistance");
    expect(requests[0]!.result).toBeUndefined();
    expect(pending.rngState).toBe(state.rngState);
    const view = (combat: typeof state) => projectCombatForPlayer(combat, DEFAULT_GM_CAMPAIGN_SETTINGS, new Set(["hidden-sr"]), ["waves-caster"], "user-qa").combat;
    expect(JSON.stringify(view(pending))).not.toContain("hidden-sr");
    expect(pending.combatants.find(c => c.id === "ally")!.conditions).not.toContain("exhausted");
    const next = applyAction(JSON.parse(JSON.stringify(pending)), { type: "resolve-roll", actorId: "waves-caster", rollRequestId: requests[0]!.id }, {...opts, nowMs: 2000});
    expect(next.combatants.find(c => c.id === "ally")!.conditions).toContain("exhausted");
    for (const id of ["sr","hidden-sr"]) expect(next.combatants.find(c => c.id === id)!.conditions).not.toContain("exhausted");
    expect(next.combatants.find(c => c.id === "waves-caster")!.preparedEntries!.find(e => e.entryId === entry.entryId)!.spent).toBe(true);
    expect(next.log.filter(e => e.type === "save")).toHaveLength(0);
    expect(JSON.stringify(view(next))).not.toContain("hidden-sr");
    const duplicate = applyAction(next, {type:"resolve-roll",actorId:"waves-caster",rollRequestId:requests[0]!.id},{...opts,nowMs:2100});
    expect(duplicate.rngState).toBe(next.rngState);
  });
  test("direção nula não gasta espaço nem ação", () => {
    const { state, action, entry } = fixture("waves-of-fatigue");
    expect(() => applyAction(state, {...action,destination:{x:2,y:4}})).toThrow();
    expect(state.combatants.find(c=>c.id==="waves-caster")!.preparedEntries!.find(e=>e.entryId===entry.entryId)!.spent).toBe(false);
  });
});
