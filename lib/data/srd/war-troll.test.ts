import { describe, expect, test } from "vitest";
import { getMonster } from "./monsters";
import { listMonsterCatalog } from "./catalog";
import { getTransformationFormInventoryEntry } from "./transformation-abilities";
import { deriveTransformedAttacks, deriveTransformedSpecialAbilities, isEligiblePolymorphForm, isEligibleWildShapeForm } from "@/lib/rules/transformation";

describe("Troll de Guerra — MM III p.181", () => {
  const troll = getMonster("war-troll");
  test("12 DV, não é animal e exige NC e DV do alvo de pelo menos 12", () => {
    expect(troll).toMatchObject({ type: "Monstrous Humanoid", size: "large", hp: 138, cr: 12, naturalArmor: 14, reachFeet: 10, bab: 12, speed: 40 });
    expect(isEligiblePolymorphForm(troll, 13, 13)).toMatchObject({ eligible: true, hd: 12 });
    expect(isEligiblePolymorphForm(troll, 7, 20).eligible).toBe(false);
    expect(isEligiblePolymorphForm(troll, 11, 13).eligible).toBe(false);
    expect(isEligiblePolymorphForm(troll, 13, 11).eligible).toBe(false);
    expect(isEligibleWildShapeForm(troll, 20).eligible).toBe(false);
  });
  test("forma herda anatomia e não armas ou talento Ataques Múltiplos da criatura", () => {
    const { attacks } = deriveTransformedAttacks(troll);
    expect(attacks.map(a => [a.id, a.damage, a.attackBonus, a.strMultiplier])).toEqual([
      ["claw-left", "1d8", 0, 1], ["claw-right", "1d8", 0, 1], ["bite", "1d6", -5, 0.5],
    ]);
    expect(deriveTransformedAttacks(troll, { hasMultiattack: true }).attacks.at(-1)?.attackBonus).toBe(-2);
  });
  test("concede Golpe Pasmante (Ext) sem herdar qualidades especiais e confirma token exclusivo único", () => {
    const specs = deriveTransformedSpecialAbilities(troll, "polymorph");
    expect(specs).toHaveLength(1);
    expect(specs[0]).toMatchObject({
      id: "war-troll-dazing-blow",
      trigger: "on-hit",
      attackIds: ["claw-left", "claw-right"],
      effect: { kind: "save-effect", save: "fort", saveDc: 25, onFail: { condition: "dazed", durationDice: "1d1" } },
    });
    const audit = getTransformationFormInventoryEntry("war-troll")!;
    expect(audit.abilities.find(a => a.mechanicKind === "dazing-blow")).toMatchObject({ grantedByPolymorph: true, runtimeStatus: "executable-confirmed", allowedAttackIds: ["claw-left", "claw-right"] });
    expect(audit.abilities.filter(a => a.origin === "ex-special-quality").every(a => !a.grantedByPolymorph)).toBe(true);
    const entry = listMonsterCatalog().find(e => e.id === troll.id);
    expect(entry).toMatchObject({ ac: 31, token: "unique", supportStatus: "partial" });
  });
});
