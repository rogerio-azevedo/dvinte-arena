import { describe, expect, test } from "vitest";
import { makeCombatant } from "./combat/factory";
import { applyDamage, canAct, formatDrLabel, isOutOfFight } from "./conditions";

const club = {
  id: "club",
  name: "Clava",
  kind: "melee" as const,
  damage: "1d6",
  damageType: "bludgeoning" as const,
  critRange: 20,
  critMultiplier: 2,
  rangeIncrement: 0,
  reachFeet: 5,
  attackBonus: 0,
  damageBonus: 0,
};

function hero() {
  return makeCombatant({
    id: "pc-1",
    name: "Thorin",
    team: "party",
    position: { x: 1, y: 1 },
    abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
    hp: 12,
    bab: 1,
    attacks: [club],
  });
}

function goblin() {
  return makeCombatant({
    id: "m-1",
    name: "Goblin",
    team: "monsters",
    kind: "monster",
    position: { x: 2, y: 1 },
    abilities: { str: 11, dex: 13, con: 12, int: 10, wis: 9, cha: 6 },
    hp: 5,
    bab: 1,
    attacks: [club],
  });
}

describe("applyDamage", () => {
  test("a hero at 0 hit points is disabled and can still act once", () => {
    const fighter = hero();
    applyDamage(fighter, 12);
    expect(fighter.hp).toBe(0);
    expect(fighter.conditions).toContain("disabled");
    expect(canAct(fighter)).toBe(true);
    expect(isOutOfFight(fighter)).toBe(false);
  });

  test("a monster at 0 hit points dies and cannot act", () => {
    const foe = goblin();
    applyDamage(foe, 5);
    expect(foe.hp).toBe(0);
    expect(foe.conditions).toEqual(["dead"]);
    expect(canAct(foe)).toBe(false);
    expect(isOutOfFight(foe)).toBe(true);
  });

  test("a monster below 0 hit points also dies", () => {
    const foe = goblin();
    applyDamage(foe, 7);
    expect(foe.hp).toBe(-2);
    expect(foe.conditions).toEqual(["dead"]);
    expect(canAct(foe)).toBe(false);
  });

  test("returns the hit points actually lost after damage reduction", () => {
    const foe = goblin();
    foe.damageReduction = 5;
    expect(applyDamage(foe, 8)).toBe(3);
    expect(foe.hp).toBe(2);
  });

  test("bypasses damage reduction for matching magic, damage type, or spells", () => {
    const grick = goblin();
    grick.hp = 20;
    grick.maxHp = 20;
    grick.damageReduction = 10;
    grick.damageReductionBypass = "magic";
    expect(applyDamage(grick, 4, { damageType: "slashing", magical: false })).toBe(0);
    expect(applyDamage(grick, 12, { damageType: "slashing", magical: false })).toBe(2);
    expect(applyDamage(grick, 6, { damageType: "slashing", magical: true })).toBe(6);
    expect(applyDamage(grick, 5, { ignoreDr: true })).toBe(5);

    const skeleton = goblin();
    skeleton.hp = 20;
    skeleton.maxHp = 20;
    skeleton.damageReduction = 5;
    skeleton.damageReductionBypass = "bludgeoning";
    expect(applyDamage(skeleton, 6, { damageType: "slashing" })).toBe(1);
    expect(applyDamage(skeleton, 6, { damageType: "bludgeoning" })).toBe(6);

    expect(formatDrLabel(10, "magic")).toBe("RD 10/mágico");
    expect(formatDrLabel(5, "bludgeoning")).toBe("RD 5/concussão");
    expect(formatDrLabel(5, "cold iron or good")).toBe("RD 5/ferro frio ou bom");
    expect(formatDrLabel(5)).toBe("RD 5");
  });

  test("returns the full blow even when it exceeds remaining hit points", () => {
    const foe = goblin();
    expect(applyDamage(foe, 9)).toBe(9);
    expect(foe.hp).toBe(-4);
  });

  test("returns zero when the target is already dead", () => {
    const foe = goblin();
    foe.conditions = ["dead"];
    expect(applyDamage(foe, 4)).toBe(0);
    expect(foe.hp).toBe(5);
  });
});
