import { describe, expect, test } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { combatantFromBuild } from "@/lib/game/build-character";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { applyAction, startCombat, getLegalActions } from "@/lib/rules/combat/engine";
import { extractHeroVitals, applyHeroVitalsToCombatant, advanceHeroVitalsGameTime } from "@/lib/game/gm-campaign/engine";
import { extractCanonicalStoryHeroVitals } from "@/lib/campaign/journey-resources";
import { canAct, isHelpless } from "@/lib/rules/conditions";
import { createInteractiveRollsState } from "@/lib/rules/interactive-rolls/core";
import { isSpellRuntimeExecutable, getHonestCatalogSupportForSpell } from "../runtime-contract";

function fixture(creatureType = "Giant", int = 8, manual = false) {
  const caster = combatantFromBuild({
    ...generateCharacter({ classId: "wizard", level: 4, seed: 701 }),
    id: "laugh-caster", ownerId: "user-qa", name: "Mago QA", spells: [],
    baseScores: { str: 10, dex: 16, con: 14, int: 24, wis: 10, cha: 8 },
    grimoire: { preparedSpells: { "wizard:2": ["hideous-laughter"] }, revision: 1 },
  }, { x: 2, y: 2 });
  const target = makeCombatant({
    id: "laugh-target", name: "Ogro QA", team: "monsters", position: { x: 4, y: 2 },
    hp: 100, armorBonus: 2, abilities: { str: 16, dex: 10, con: 14, int, wis: 6, cha: 8 },
    bab: 4, attacks: [], speed: 30, creatureType,
  });
  target.saves = { fort: 0, ref: 0, will: -30 };
  if (manual) { target.ownerId = "target-qa"; target.kind = "pc"; }
  const state = startCombat({ seed: 701, party: [caster], monsters: [target], map: { width: 10, height: 8, walls: [] }, rulesVersion: "checks-v3" });
  state.turnIndex = state.initiative.findIndex(x => x.id === caster.id);
  if (manual) state.interactiveRolls = createInteractiveRollsState({ enabled: true, defaultTimeoutMs: 10_000, nowMs: 1000 }, "combat");
  const entry = state.combatants.find(c => c.id === caster.id)!.preparedEntries!.find(e => e.spellId === "hideous-laughter")!;
  return { state, target, caster, entry, action: { type: "cast" as const, actorId: caster.id, targetId: target.id, spellId: "hideous-laughter", preparedEntryId: entry.entryId } };
}
describe("P7B — Gargalhada Histérica", () => {
  test("rota Consulta; Vontade +4 por tipo distinto; prostrado e incapaz, jamais indefeso", () => {
    expect(isSpellRuntimeExecutable("hideous-laughter")).toBe(true);
    expect(getHonestCatalogSupportForSpell("hideous-laughter")).toBe("reference");
    const { state, action, entry } = fixture();
    const next = applyAction(state, action);
    const target = next.combatants.find(c => c.id === "laugh-target")!;
    expect(target.conditions).toContain("laughing");
    expect(target.conditions).toContain("prone");
    expect(target.conditions).not.toContain("dazed");
    expect(canAct(target)).toBe(false);
    expect(isHelpless(target)).toBe(false);
    expect(target.activeEffects?.find(e => e.effectSpecId === "spell:hideous-laughter")?.remainingRounds).toBe(4);
    expect(next.log.find(e => e.type === "save" && e.targetId === target.id)?.modifiers).toContainEqual(expect.objectContaining({ label: "tipo de criatura diferente", value: 4 }));
    expect(next.combatants.find(c => c.id === "laugh-caster")!.preparedEntries?.find(e => e.entryId === entry.entryId)?.spent).toBe(true);
    expect(next.status).toBe("active");
    expect(getLegalActions(next, target.id).some(a => a.type === "attack")).toBe(false);
  });
  test("tipo igual sem bônus; INT 2 é imune e slot ainda consumido", () => {
    const same = fixture("Humanoid (human)");
    const next = applyAction(same.state, same.action);
    expect(next.log.find(e => e.type === "save" && e.targetId === same.target.id)?.modifiers).not.toContainEqual(expect.objectContaining({ label: "tipo de criatura diferente" }));
    const low = fixture("Giant", 2);
    const immune = applyAction(low.state, low.action);
    expect(immune.combatants.find(c => c.id === low.target.id)!.conditions).not.toContain("laughing");
    expect(immune.combatants.find(c => c.id === low.caster.id)!.preparedEntries?.find(e => e.entryId === low.entry.entryId)?.spent).toBe(true);
  });
  test("expiração perde quatro turnos, mantém postura e combate ativo", () => {
    const { state, action } = fixture();
    let next = applyAction(state, action);
    for (let i = 0; i < 4; i++) next = applyAction(next, { type: "end-turn", actorId: "laugh-caster" });
    const target = next.combatants.find(c => c.id === "laugh-target")!;
    expect(next.log.filter(e => e.tag === "laughing" && e.message.includes("perde o turno"))).toHaveLength(4);
    expect(target.conditions).not.toContain("laughing");
    expect(target.conditions).toContain("prone");
    expect(canAct(target)).toBe(true);
    expect(next.status).toBe("active");
  });
  test("PC sem autorização rejeitado; autorizado rola Vontade humana +4 e recarga conserva efeito", () => {
    const { state, action } = fixture("Giant", 8, true);
    expect(() => applyAction(state, action)).toThrow();
    const pending = applyAction(state, action, { nowMs: 1000, allowGmArbitrationOnPc: true });
    const req = pending.interactiveRolls?.pending.find(r => r.continuation.kind === "p7-laughter-save");
    expect(req?.modifiers).toContainEqual(expect.objectContaining({ label: "tipo de criatura diferente", value: 4 }));
    expect(req?.result).toBeUndefined();
    expect(pending.rngState).toBe(state.rngState);
    const after = applyAction(JSON.parse(JSON.stringify(pending)), { type: "resolve-roll", actorId: "laugh-target", rollRequestId: req!.id }, {nowMs: 2000});
    expect(after.combatants.find(c => c.id === "laugh-target")!.conditions).toContain("laughing");
    expect(after.combatants.find(c => c.id === "laugh-target")!.ownerId).toBe("target-qa");
  });
  test("Mesa e Story preservam a gargalhada com duração real e removem ao avançar 24s", () => {
    const { state, action, target } = fixture();
    const next = applyAction(state, action);
    const laughed = next.combatants.find(c => c.id === target.id)!;
    const now = "2026-12-27T10:00:00.000Z";
    const gm = extractHeroVitals(laughed, now);
    expect(gm.conditions).toContain("laughing");
    expect(gm.activeEffects?.find(e => e.effectSpecId === "spell:hideous-laughter")?.remainingSeconds).toBe(24);
    const restored = structuredClone(target);
    applyHeroVitalsToCombatant(restored, gm);
    expect(canAct(restored)).toBe(false);
    const advanced = advanceHeroVitalsGameTime(gm, 24, "2026-12-27T10:00:24.000Z");
    expect(advanced.conditions).not.toContain("laughing");
    expect(advanced.activeEffects?.some(e => e.effectSpecId === "spell:hideous-laughter")).toBeFalsy();
    expect(advanced.conditions).toContain("prone");
    const story = extractCanonicalStoryHeroVitals(laughed, {
      ...generateCharacter({ classId: "fighter", level: 4, seed: 703 }), id: target.id,
    }, now);
    expect(story.conditions).toContain("laughing");
    expect(story.activeEffects?.find(e => e.effectSpecId === "spell:hideous-laughter")?.remainingSeconds).toBe(24);
  });

});
