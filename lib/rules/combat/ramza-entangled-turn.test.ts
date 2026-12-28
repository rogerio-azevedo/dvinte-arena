import { describe, expect, test } from "vitest";
import { applyCombatantAbilityDamage, healCombatantAbilityDamage } from "../ability-damage";
import { applyActiveEffect, canAct, hasCondition } from "../conditions";
import { effectiveSpeedBreakdown } from "../stat-breakdowns";
import { applyAction, getLegalActions, startCombat } from "./engine";
import { makeCombatant } from "./factory";
import type { Combatant } from "../types";

function warrior(id: string, team: Combatant["team"], x: number, initiativeBonus: number) {
  const unit = makeCombatant({
    id, name: id, team, kind: team === "party" ? "pc" : "monster",
    position: { x, y: 2 }, abilities: { str: 14, dex: 12, con: 14, int: 10, wis: 18, cha: 14 },
    hp: 80, bab: 10, level: 13, speed: 30,
    attacks: [{ id: "mace", name: "Maça", kind: "melee", damage: "1d8", damageType: "bludgeoning",
      attackBonus: 0, damageBonus: 0, critRange: 20, critMultiplier: 2, rangeIncrement: 0, reachFeet: 5 }],
  });
  unit.initiativeBonus = initiativeBonus;
  return unit;
}

describe("Ramza: emaranhado não é incapacitado; FOR 0 é distinto", () => {
  test("emaranhado por teia mantém turno, ataque legal e expira sem curar dano de atributo", () => {
    const ramza = warrior("ramza-synthetic", "party", 2, 50);
    const foe = warrior("spider-synthetic", "monsters", 3, -50);
    const unentangled = effectiveSpeedBreakdown(ramza).totalFeet;
    applyActiveEffect(ramza, { id: "web-test", effectSpecId: "spell:web-test", label: "Teia",
      appliedRound: 1, remainingRounds: 2, durationRounds: 2, conditions: ["entangled"] });
    applyCombatantAbilityDamage(ramza, "str", 3);
    let state = startCombat({ seed: 71, party: [ramza], monsters: [foe], map: { width: 10, height: 10, walls: [] } });
    const live = () => state.combatants.find(c => c.id === ramza.id)!;
    expect(state.initiative[state.turnIndex]?.id).toBe(ramza.id);
    expect(hasCondition(live(), "entangled")).toBe(true);
    expect(canAct(live())).toBe(true);
    expect(effectiveSpeedBreakdown(live()).totalFeet).toBeLessThan(unentangled);
    expect(getLegalActions(state, ramza.id).some(a => a.type === "attack" && a.targetId === foe.id)).toBe(true);
    state = applyAction(state, { type: "end-turn", actorId: ramza.id });
    state = applyAction(state, { type: "end-turn", actorId: foe.id });
    expect(state.initiative[state.turnIndex]?.id).toBe(ramza.id);
    expect(hasCondition(live(), "entangled")).toBe(false);
    expect(live().abilityDamage?.str).toBe(3);
    expect(canAct(live())).toBe(true);
  });

  test("FOR 0 incapacita legitimamente; recuperar FOR remove somente incapacidade de atributo", () => {
    const ramza = warrior("ramza-synthetic", "party", 2, 50);
    applyActiveEffect(ramza, { id: "web-test", effectSpecId: "spell:web-test", label: "Teia",
      appliedRound: 1, remainingRounds: 10, durationRounds: 10, conditions: ["entangled"] });
    const damage = applyCombatantAbilityDamage(ramza, "str", 14);
    expect(damage.remainingScore).toBe(0);
    expect(canAct(ramza)).toBe(false);
    expect(hasCondition(ramza, "paralyzed")).toBe(true);
    expect(hasCondition(ramza, "helpless")).toBe(true);
    healCombatantAbilityDamage(ramza, 1, ["str"]);
    expect(ramza.abilityDamage?.str).toBe(13);
    expect(hasCondition(ramza, "entangled")).toBe(true);
    expect(hasCondition(ramza, "paralyzed")).toBe(false);
    expect(hasCondition(ramza, "helpless")).toBe(false);
    expect(canAct(ramza)).toBe(true);
  });
});
