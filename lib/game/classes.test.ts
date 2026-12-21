import { describe, expect, test } from "vitest";
import { getWeapon } from "@/lib/data/srd";
import { kaykitAttackClip } from "@/lib/minis/kaykit";
import { abilityModifier } from "@/lib/rules/character";
import { applyAction, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { ArenaMap, Combatant } from "@/lib/rules/types";
import { combatantFromBuild } from "./build-character";
import type { CharacterBuild } from "@/lib/rules/types";

const map: ArenaMap = { width: 12, height: 12, walls: [] };

const base: CharacterBuild = {
  id: "c1",
  name: "Herói",
  raceId: "human",
  classId: "fighter",
  level: 1,
  alignment: "N",
  baseScores: { str: 15, dex: 14, con: 13, int: 10, wis: 12, cha: 14 },
  skillRanks: {},
  feats: ["dodge"],
  weaponId: "longsword",
  armorId: "leather",
  shieldId: null,
  spells: [],
  xp: 0,
};

function fighter(partial: Partial<Combatant> = {}): Combatant {
  return makeCombatant({
    id: "pc",
    name: "Herói",
    team: "party",
    position: { x: 2, y: 5 },
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    hp: 20,
    bab: 20,
    attacks: [
      {
        id: "longbow",
        name: "Arco longo",
        kind: "ranged",
        damage: "1d8",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 3,
        rangeIncrement: 100,
        reachFeet: 100,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
    ...partial,
  });
}

describe("class features", () => {
  test("the longbow is a martial weapon and uses the bow animation", () => {
    const bow = getWeapon("longbow");
    expect(bow.damageMedium).toBe("1d8");
    expect(bow.rangeIncrement).toBe(100);
    expect(bow.twoHanded).toBe(true);
    expect(kaykitAttackClip("dvinte-arqueiro", "ranged", "longbow")).toBe("Ranged_Bow_Release");
  });

  test("a level 2 ranger gains Point Blank Shot and keeps the favored enemy", () => {
    const token = combatantFromBuild(
      { ...base, classId: "ranger", level: 2, weaponId: "longbow", favoredEnemy: "humanoid" },
      { x: 1, y: 1 },
    );
    expect(token.feats).toContain("point-blank-shot");
    expect(token.favoredEnemy).toBe("humanoid");
    expect(token.attacks[0]?.id).toBe("longbow");
    expect(token.speed).toBe(30);
  });

  test("a barbarian is faster in light armor and can rage once", () => {
    const light = combatantFromBuild(
      { ...base, classId: "barbarian", armorId: "leather" },
      { x: 1, y: 1 },
    );
    const heavy = combatantFromBuild(
      { ...base, classId: "barbarian", armorId: "full-plate" },
      { x: 1, y: 1 },
    );
    expect(light.speed).toBe(40);
    expect(heavy.speed).toBe(20);
    expect(light.rageRemaining).toBe(1);

    const barb = fighter({
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      attacks: [
        {
          id: "battleaxe",
          name: "Machado",
          kind: "melee",
          damage: "1d8",
          damageType: "slashing",
          critRange: 20,
          critMultiplier: 3,
          rangeIncrement: 0,
          reachFeet: 5,
          attackBonus: 0,
          damageBonus: 0,
        },
      ],
      rageRemaining: 1,
      level: 1,
    });
    barb.position = { x: 4, y: 5 };
    const dummy = makeCombatant({
      id: "m",
      name: "Alvo",
      team: "monsters",
      position: { x: 5, y: 5 },
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      hp: 30,
      bab: 0,
      attacks: [],
    });
    const state = startCombat({ seed: 1, party: [barb], monsters: [dummy], map });
    state.initiative = [
      { id: "pc", total: 20, dex: 10 },
      { id: "m", total: 1, dex: 10 },
    ];
    state.turnIndex = 0;
    const raged = applyAction(state, { type: "rage", actorId: "pc" });
    const raging = raged.combatants.find((c) => c.id === "pc")!;
    expect(raging.conditions).toContain("raging");
    expect(raging.hp).toBe(barb.hp + 2);
    expect(getLegalActions(raged, "pc").some((action) => action.type === "rage")).toBe(false);
    const swung = applyAction(raged, { type: "attack", actorId: "pc", targetId: "m", attackId: "battleaxe" });
    const hit = swung.log.find((entry) => entry.type === "hit" && entry.actorId === "pc");
    expect(hit?.bonus).toBe(20 + abilityModifier(14));
    const tired = swung.combatants.find((c) => c.id === "pc")!;
    tired.rageRounds = 0;
    tired.conditions = tired.conditions.filter((condition) => condition !== "dead");
    const monster = swung.combatants.find((c) => c.id === "m")!;
    monster.conditions = ["unconscious"];
    const ended = applyAction(swung, { type: "end-turn", actorId: "pc" });
    const after = ended.combatants.find((c) => c.id === "pc")!;
    expect(after.conditions).toContain("fatigued");
    expect(after.conditions).not.toContain("raging");
  });

  test("point blank shot and favored enemy add attack and damage within 9 m", () => {
    const archer = fighter({
      feats: ["point-blank-shot"],
      favoredEnemy: "humanoid",
    });
    const orc = makeCombatant({
      id: "m",
      name: "Orc",
      team: "monsters",
      position: { x: 4, y: 5 },
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      hp: 40,
      bab: 0,
      attacks: [],
      creatureType: "Humanoid",
    });
    let found = false;
    for (let seed = 1; seed < 15 && !found; seed += 1) {
      const state = startCombat({ seed, party: [archer], monsters: [orc], map });
      state.initiative = [
        { id: "pc", total: 20, dex: 10 },
        { id: "m", total: 1, dex: 10 },
      ];
      state.turnIndex = 0;
      const next = applyAction(state, { type: "attack", actorId: "pc", targetId: "m", attackId: "longbow" });
      const hit = next.log.find((entry) => entry.type === "hit");
      const damage = next.log.find((entry) => entry.type === "damage");
      if (!hit || !damage) continue;
      found = true;
      expect(hit.bonus).toBe(23);
      expect(hit.modifiers).toEqual(
        expect.arrayContaining([
          { label: "Tiro certeiro", value: 1 },
          { label: "Inimigo predileto", value: 2 },
        ]),
      );
      expect((damage.bonus ?? 0) >= 3).toBe(true);
    }
    expect(found).toBe(true);
  });

  test("a paladin smites an evil creature and lays on hands at level 2", () => {
    const paladin = combatantFromBuild(
      { ...base, classId: "paladin", level: 2, armorId: "chainmail", shieldId: "heavy-steel" },
      { x: 1, y: 1 },
    );
    expect(paladin.smiteRemaining).toBe(1);
    expect(paladin.layOnHands).toBe(4);
    expect(paladin.saves.will).toBe(
      combatantFromBuild({ ...base, classId: "paladin", level: 1 }, { x: 1, y: 1 }).saves.will + 2,
    );

    const knight = fighter({
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 16 },
      attacks: [
        {
          id: "longsword",
          name: "Espada",
          kind: "melee",
          damage: "1d8",
          damageType: "slashing",
          critRange: 20,
          critMultiplier: 2,
          rangeIncrement: 0,
          reachFeet: 5,
          attackBonus: 0,
          damageBonus: 0,
        },
      ],
      smiteRemaining: 1,
      layOnHands: 4,
      level: 2,
      position: { x: 4, y: 5 },
    });
    const ally = makeCombatant({
      id: "ally",
      name: "Aliado",
      team: "party",
      position: { x: 4, y: 5 },
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      hp: 1,
      bab: 0,
      attacks: [],
    });
    ally.maxHp = 8;
    const foe = makeCombatant({
      id: "m",
      name: "Morto-vivo",
      team: "monsters",
      position: { x: 5, y: 5 },
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      hp: 30,
      bab: 0,
      attacks: [],
      creatureType: "Undead",
      undead: true,
    });
    const state = startCombat({ seed: 2, party: [knight, ally], monsters: [foe], map });
    state.initiative = [
      { id: "pc", total: 20, dex: 10 },
      { id: "ally", total: 2, dex: 10 },
      { id: "m", total: 1, dex: 10 },
    ];
    state.turnIndex = 0;
    const armed = applyAction(state, { type: "smite", actorId: "pc" });
    expect(armed.combatants.find((c) => c.id === "pc")!.smiteArmed).toBe(true);
    const struck = applyAction(armed, { type: "attack", actorId: "pc", targetId: "m", attackId: "longsword" });
    const hit = struck.log.find((entry) => entry.type === "hit" && entry.actorId === "pc");
    expect(hit?.bonus).toBe(20 + abilityModifier(16));
    const healed = applyAction(
      {
        ...struck,
        turnIndex: 0,
        combatants: struck.combatants.map((c) => (c.id === "pc" ? { ...c, usedStandard: false } : c)),
      },
      { type: "lay-on-hands", actorId: "pc", targetId: "ally" },
    );
    const patient = healed.combatants.find((c) => c.id === "ally")!;
    expect(patient.hp).toBeGreaterThan(1);
    expect(healed.combatants.find((c) => c.id === "pc")!.layOnHands).toBeLessThan(4);
  });
});
