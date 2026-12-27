import { describe, expect, test } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { combatantFromBuild } from "@/lib/game/build-character";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { applyAction, startCombat } from "@/lib/rules/combat/engine";
import { createInteractiveRollsState } from "@/lib/rules/interactive-rolls/core";
import { getSpell } from "../catalog";
import { getHonestCatalogSupportForSpell, isSpellRuntimeExecutable } from "../runtime-contract";
import type { Combatant } from "@/lib/rules/types";

function fixture(targetOpts: Partial<Combatant> = {}, interactive = false, extend = false) {
  const caster = combatantFromBuild({
    ...generateCharacter({ classId: "druid", level: 8, seed: 701 }),
    id: "caster", ownerId: "caster-owner", name: "Druida QA", spells: [],
    baseScores: { str: 10, dex: 16, con: 14, int: 10, wis: 24, cha: 8 },
    feats: ["extend-spell"],
    grimoire: {
      preparedSpells: { "druid:2": extend ? ["hold-animal"] : ["hold-animal", "hold-animal"], ...(extend ? { "druid:3": ["hold-animal"] } : {}) },
      ...(extend ? { preparedMetamagic: { "druid:3": [{ spellId: "hold-animal", featId: "extend-spell" as const, nativeCircle: 2 }] } } : {}),
      revision: 1,
    },
  }, { x: 2, y: 2 });
  const target = makeCombatant({
    id: "target", name: "Lobo QA", team: "monsters", position: { x: 4, y: 2 },
    hp: 100, armorBonus: 1, abilities: { str: 12, dex: 10, con: 12, int: 2, wis: 6, cha: 8 },
    bab: 2, attacks: [], speed: 30, creatureType: "Animal",
  });
  target.saves = { fort: 0, ref: 0, will: -30 };
  Object.assign(target, targetOpts);
  const state = startCombat({ seed: 701, party: [caster], monsters: [target], map: { width: 10, height: 8, walls: [] }, rulesVersion: "checks-v3" });
  state.turnIndex = state.initiative.findIndex(x => x.id === caster.id);
  if (interactive) state.interactiveRolls = createInteractiveRollsState({ enabled: true, defaultTimeoutMs: 10_000, nowMs: 1000 }, "combat");
  const entries = state.combatants.find(c => c.id === caster.id)!.preparedEntries!.filter(e => e.spellId === "hold-animal");
  expect(entries).toHaveLength(2);
  const action = { type: "cast" as const, actorId: caster.id, targetId: target.id, spellId: "hold-animal", preparedEntryId: entries[1]!.entryId };
  return { state, target, caster, entries, action };
}
describe("P7 — Imobilizar Animal conectado ao host canônico", () => {
  test("rota Consulta, alvo animal, débito exato, efeito próprio e duração", () => {
    expect(isSpellRuntimeExecutable("hold-animal")).toBe(true);
    expect(getHonestCatalogSupportForSpell("hold-animal")).toBe("reference");
    expect(getSpell("hold-animal").levelsByList?.druid).toBe(2);
    const { state, action, entries } = fixture();
    const next = applyAction(state, action);
    const effect = next.combatants.find(c => c.id === "target")!.activeEffects?.find(e => e.effectSpecId === "spell:hold-animal");
    expect(effect?.conditions).toEqual(["paralyzed"]);
    expect(effect?.durationRounds).toBe(8);
    expect(effect?.repeatedSave?.timing).toBe("on-turn-full-round");
    expect(next.combatants.find(c => c.id === "caster")!.preparedEntries?.filter(e => e.spellId === "hold-animal" && e.spent).map(e => e.entryId)).toEqual([entries[1]!.entryId]);
  });
  test("tipo Humanoide nem Besta Mágica e PC sem autorização rejeitam sem consumo", () => {
    for (const opts of [{ creatureType: "Humanoid" }, { creatureType: "Magical Beast" }, { creatureType: "Animal", kind: "pc" as const, ownerId: "other" }]) {
      const { state, action } = fixture(opts);
      expect(() => applyAction(state, action)).toThrow();
      expect(state.combatants.find(c => c.id === "caster")!.preparedEntries!.some(e => e.spellId === "hold-animal" && e.spent)).toBe(false);
    }
  });
  test("imunidade mental, Movimentação Livre ou RM insuperável não paralisam", () => {
    for (const opts of [
      { activeEffects: [{ id: "mind", effectSpecId: "spell:mind-blank", grantsMindBlank: true, appliedRound: 1, conditions: [] }] },
      { activeEffects: [{ id: "freedom", effectSpecId: "spell:freedom-of-movement", grantsFreedomOfMovement: true, appliedRound: 1, conditions: [] }] },
      { spellResistance: 100 },
    ]) {
      const { state, action } = fixture(opts);
      const next = applyAction(state, action);
      expect(next.combatants.find(c => c.id === "target")!.conditions).not.toContain("paralyzed");
      expect(next.combatants.find(c => c.id === "caster")!.preparedEntries!.filter(e => e.spellId === "hold-animal" && e.spent)).toHaveLength(1);
    }
  });
  test("PC autorizado: Vontade humana sem RNG antecipado, efeito e repetição corretos", () => {
    const { state, action } = fixture({ kind: "pc", ownerId: "target-owner" }, true);
    const next = applyAction(state, action, { nowMs: 1000, allowGmArbitrationOnPc: true });
    const request = next.interactiveRolls?.pending.find(r => r.actorId === "target" && r.kind === "save");
    expect(request?.sourceRef).toBe("hold-animal");
    expect(request?.result).toBeUndefined();
    expect(next.rngState).toBe(state.rngState);
    const held = applyAction(next, { type: "resolve-roll", actorId: "target", rollRequestId: request!.id }, { nowMs: 2000 });
    expect(held.combatants.find(c => c.id === "target")!.activeEffects?.find(e => e.effectSpecId === "spell:hold-animal")).toBeDefined();
    expect(held.combatants.find(c => c.id === "target")!.ownerId).toBe("target-owner");
    const repeated = applyAction(held, {type: "end-turn", actorId: "caster"}, {nowMs: 3000});
    const repeat = repeated.interactiveRolls?.pending.find(r => r.actorId === "target" && r.continuation.kind === "p2-hold-repeated-save");
    expect(repeat?.sourceRef).toBe("hold-animal");
    expect(repeat?.result).toBeUndefined();
    expect(repeated.rngState).toBe(held.rngState);
  });
  test("Estender Magia: ocorrência no círculo 3 gasta apenas este slot e dobra os segundos e rodadas", () => {
    const { state, action, entries } = fixture({}, false, true);
    expect(entries[1]!.circle).toBe(3);
    expect(entries[1]!.executable).toBe(true);
    const next = applyAction(state, action);
    const eff = next.combatants.find(c => c.id === "target")!.activeEffects?.find(e => e.effectSpecId === "spell:hold-animal");
    expect(eff?.durationRounds).toBe(16);
    expect(eff?.remainingSeconds).toBe(96);
    expect(eff?.spellLevel).toBe(2);
    expect(eff?.metamagic?.featId).toBe("extend-spell");
    expect(next.combatants.find(c => c.id === "caster")!.preparedEntries!.filter(e => e.spellId === "hold-animal" && e.spent).map(e => e.entryId)).toEqual([entries[1]!.entryId]);
  });

});
