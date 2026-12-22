import { describe, expect, test } from "vitest";
import { applyAction, currentActor, getLegalActions, remainingMoveFeet, startCombat } from "./engine";
import { makeCombatant } from "./factory";
import type { ArenaMap, AttackProfile, Combatant } from "../types";

const openMap: ArenaMap = { width: 12, height: 12, walls: [] };

const sword: AttackProfile = {
  id: "longsword",
  name: "Espada longa",
  kind: "melee",
  damage: "1d8",
  damageType: "slashing",
  critRange: 19,
  critMultiplier: 2,
  rangeIncrement: 0,
  reachFeet: 5,
  attackBonus: 0,
  damageBonus: 0,
};

const dagger: AttackProfile = {
  ...sword,
  id: "dagger",
  name: "Adaga",
  damage: "1d4",
  critRange: 19,
  light: true,
  finesse: true,
};

const greatsword: AttackProfile = {
  ...sword,
  id: "greatsword",
  name: "Espada larga",
  damage: "2d6",
  twoHanded: true,
};

const bow: AttackProfile = {
  id: "longbow",
  name: "Arco longo",
  kind: "ranged",
  damage: "1d8",
  damageType: "piercing",
  critRange: 20,
  critMultiplier: 3,
  rangeIncrement: 100,
  reachFeet: 5,
  attackBonus: 0,
  damageBonus: 0,
};

function hero(partial: Partial<Combatant> & Pick<Combatant, "id" | "position">): Combatant {
  return makeCombatant({
    id: partial.id,
    name: partial.name ?? "Herói",
    team: "party",
    position: partial.position,
    abilities: partial.abilities ?? { str: 16, dex: 14, con: 14, int: 13, wis: 10, cha: 8 },
    hp: partial.hp ?? 20,
    bab: partial.bab ?? 1,
    attacks: partial.attacks ?? [sword],
    feats: partial.feats,
    armorBonus: partial.armorBonus ?? 0,
  });
}

function foe(partial: Partial<Combatant> & Pick<Combatant, "id" | "position">): Combatant {
  return makeCombatant({
    id: partial.id,
    name: partial.name ?? "Goblin",
    team: "monsters",
    kind: "monster",
    position: partial.position,
    abilities: partial.abilities ?? { str: 11, dex: 13, con: 12, int: 10, wis: 9, cha: 6 },
    hp: partial.hp ?? 30,
    bab: 1,
    armorBonus: partial.armorBonus ?? 0,
    size: "small",
    attacks: [sword],
    spellResistance: partial.spellResistance,
    creatureType: "humanoid",
  });
}

function fight(party: Combatant[], monsters: Combatant[], seed = 3) {
  const state = startCombat({ seed, party, monsters, map: openMap });
  state.initiative = [
    ...party.map((member, index) => ({ id: member.id, total: 20 - index, dex: 14 })),
    ...monsters.map((member, index) => ({ id: member.id, total: 1 - index, dex: 13 })),
  ];
  state.turnIndex = 0;
  for (const combatant of state.combatants) combatant.flatFooted = false;
  return state;
}

function attackLog(state: ReturnType<typeof fight>, actorId = "pc-1") {
  return state.log.filter((event) => (event.type === "hit" || event.type === "miss") && event.actorId === actorId);
}

describe("full attack corrections", () => {
  test("the sequence stops when the monster drops to 0 HP", () => {
    const state = fight(
      [hero({ id: "pc-1", position: { x: 5, y: 5 }, bab: 11, attacks: [{ ...sword, attackBonus: 40, damageBonus: 20 }] })],
      [foe({ id: "m-1", position: { x: 6, y: 5 }, hp: 1 })],
    );
    const next = applyAction(state, { type: "full-attack", actorId: "pc-1", targetId: "m-1", attackId: "longsword" });
    expect(attackLog(next)).toHaveLength(1);
    expect(next.combatants.find((c) => c.id === "m-1")!.hp).toBeLessThanOrEqual(0);
  });

  test("full attack stays legal after a 5-foot step", () => {
    const state = fight(
      [hero({ id: "pc-1", position: { x: 4, y: 5 }, bab: 6 })],
      [foe({ id: "m-1", position: { x: 6, y: 5 } })],
    );
    const step = getLegalActions(state, "pc-1").find(
      (action) => action.type === "five-foot-step" && action.destination?.x === 5 && action.destination.y === 5,
    );
    expect(step).toBeTruthy();
    const after = applyAction(state, step!);
    expect(getLegalActions(after, "pc-1").some((action) => action.type === "full-attack")).toBe(true);
  });

  test("a ranged full attack under threat provokes", () => {
    const state = fight(
      [hero({ id: "pc-1", position: { x: 5, y: 5 }, bab: 6, attacks: [bow] })],
      [foe({ id: "m-1", position: { x: 6, y: 5 } })],
    );
    const next = applyAction(state, {
      type: "full-attack",
      actorId: "pc-1",
      targetId: "m-1",
      attackId: "longbow",
    });
    expect(next.log.some((event) => event.type === "aoo" && event.actorId === "m-1")).toBe(true);
  });
});

describe("melee feats", () => {
  test("Weapon Finesse uses Dexterity on a dagger when it is higher", () => {
    const withFeat = fight(
      [hero({ id: "pc-1", position: { x: 5, y: 5 }, abilities: { str: 10, dex: 18, con: 14, int: 10, wis: 10, cha: 8 }, feats: ["weapon-finesse"], attacks: [dagger] })],
      [foe({ id: "m-1", position: { x: 6, y: 5 } })],
    );
    const without = fight(
      [hero({ id: "pc-1", position: { x: 5, y: 5 }, abilities: { str: 10, dex: 18, con: 14, int: 10, wis: 10, cha: 8 }, attacks: [dagger] })],
      [foe({ id: "m-1", position: { x: 6, y: 5 } })],
    );
    const action = { type: "attack" as const, actorId: "pc-1", targetId: "m-1", attackId: "dagger" };
    const fine = attackLog(applyAction(withFeat, action))[0]!;
    const plain = attackLog(applyAction(without, action))[0]!;
    expect(fine.modifiers?.some((mod) => mod.label === "Destreza" && mod.value === 4)).toBe(true);
    expect(plain.modifiers?.some((mod) => mod.label === "Destreza")).toBe(false);
    expect(fine.bonus).toBe((plain.bonus ?? 0) + 4);
  });

  test("Power Attack trades attack for damage, doubled with a two-handed weapon", () => {
    const oneHand = fight(
      [hero({ id: "pc-1", position: { x: 5, y: 5 }, bab: 4, feats: ["power-attack"], attacks: [{ ...sword, attackBonus: 40 }] })],
      [foe({ id: "m-1", position: { x: 6, y: 5 }, hp: 80 })],
    );
    const twoHand = fight(
      [hero({ id: "pc-1", position: { x: 5, y: 5 }, bab: 4, feats: ["power-attack"], attacks: [{ ...greatsword, attackBonus: 40 }] })],
      [foe({ id: "m-1", position: { x: 6, y: 5 }, hp: 80 })],
    );
    const light = fight(
      [hero({ id: "pc-1", position: { x: 5, y: 5 }, bab: 4, feats: ["power-attack"], attacks: [{ ...dagger, attackBonus: 40 }] })],
      [foe({ id: "m-1", position: { x: 6, y: 5 }, hp: 80 })],
    );
    const posed = applyAction(oneHand, { type: "power-attack", actorId: "pc-1", amount: 2 });
    const plain = applyAction(oneHand, { type: "attack", actorId: "pc-1", targetId: "m-1", attackId: "longsword" });
    const powered = applyAction(posed, { type: "attack", actorId: "pc-1", targetId: "m-1", attackId: "longsword" });
    expect(attackLog(powered)[0]!.bonus).toBe((attackLog(plain)[0]!.bonus ?? 0) - 2);
    const plainDamage = plain.log.find((event) => event.type === "damage")!.total ?? 0;
    const poweredDamage = powered.log.find((event) => event.type === "damage")!.total ?? 0;
    expect(poweredDamage).toBe(plainDamage + 2);

    const posedTwo = applyAction(twoHand, { type: "power-attack", actorId: "pc-1", amount: 2 });
    const plainTwo = applyAction(twoHand, { type: "attack", actorId: "pc-1", targetId: "m-1", attackId: "greatsword" });
    const poweredTwo = applyAction(posedTwo, { type: "attack", actorId: "pc-1", targetId: "m-1", attackId: "greatsword" });
    expect((poweredTwo.log.find((event) => event.type === "damage")!.total ?? 0)).toBe(
      (plainTwo.log.find((event) => event.type === "damage")!.total ?? 0) + 4,
    );

    const posedLight = applyAction(light, { type: "power-attack", actorId: "pc-1", amount: 2 });
    const plainLight = applyAction(light, { type: "attack", actorId: "pc-1", targetId: "m-1", attackId: "dagger" });
    const poweredLight = applyAction(posedLight, { type: "attack", actorId: "pc-1", targetId: "m-1", attackId: "dagger" });
    expect(poweredLight.log.find((event) => event.type === "damage")!.total).toBe(
      plainLight.log.find((event) => event.type === "damage")!.total,
    );
  });

  test("Combat Expertise lowers attack and raises AC", () => {
    const state = fight(
      [hero({ id: "pc-1", position: { x: 5, y: 5 }, feats: ["combat-expertise"], bab: 4 })],
      [foe({ id: "m-1", position: { x: 6, y: 5 }, attacks: [{ ...sword, attackBonus: 0 }] })],
    );
    const posed = applyAction(state, { type: "combat-expertise", actorId: "pc-1", amount: 2 });
    const plain = applyAction(state, { type: "attack", actorId: "pc-1", targetId: "m-1", attackId: "longsword" });
    const expert = applyAction(posed, { type: "attack", actorId: "pc-1", targetId: "m-1", attackId: "longsword" });
    expect(attackLog(expert)[0]!.bonus).toBe((attackLog(plain)[0]!.bonus ?? 0) - 2);

    const afterPlain = applyAction(plain, { type: "end-turn", actorId: "pc-1" });
    const afterExpert = applyAction(expert, { type: "end-turn", actorId: "pc-1" });
    const goblinPlain = applyAction(afterPlain, { type: "attack", actorId: "m-1", targetId: "pc-1", attackId: "longsword" });
    const goblinExpert = applyAction(afterExpert, { type: "attack", actorId: "m-1", targetId: "pc-1", attackId: "longsword" });
    expect(attackLog(goblinExpert, "m-1")[0]!.dc).toBe((attackLog(goblinPlain, "m-1")[0]!.dc ?? 0) + 2);
  });

  test("Cleave grants one extra attack after dropping a foe", () => {
    const state = fight(
      [hero({ id: "pc-1", position: { x: 5, y: 5 }, feats: ["power-attack", "cleave"], attacks: [{ ...sword, attackBonus: 40, damageBonus: 20 }] })],
      [
        foe({ id: "m-1", position: { x: 6, y: 5 }, hp: 1 }),
        foe({ id: "m-2", position: { x: 5, y: 6 }, hp: 40 }),
      ],
    );
    const next = applyAction(state, { type: "attack", actorId: "pc-1", targetId: "m-1", attackId: "longsword" });
    expect(next.log.some((event) => event.type === "cleave" && event.targetId === "m-2")).toBe(true);
  });

  test("Great Cleave can chain while foes keep falling", () => {
    const state = fight(
      [hero({ id: "pc-1", position: { x: 5, y: 5 }, feats: ["power-attack", "cleave", "great-cleave"], bab: 4, attacks: [{ ...sword, attackBonus: 40, damageBonus: 20 }] })],
      [
        foe({ id: "m-1", position: { x: 6, y: 5 }, hp: 1 }),
        foe({ id: "m-2", position: { x: 5, y: 6 }, hp: 1 }),
        foe({ id: "m-3", position: { x: 4, y: 5 }, hp: 40 }),
      ],
    );
    const next = applyAction(state, { type: "attack", actorId: "pc-1", targetId: "m-1", attackId: "longsword" });
    expect(next.log.filter((event) => event.type === "cleave").length).toBeGreaterThanOrEqual(2);
  });

  test("Whirlwind Attack strikes every foe in reach", () => {
    const state = fight(
      [hero({ id: "pc-1", position: { x: 5, y: 5 }, bab: 4, feats: ["whirlwind-attack"], attacks: [{ ...sword, attackBonus: 10 }] })],
      [
        foe({ id: "m-1", position: { x: 6, y: 5 } }),
        foe({ id: "m-2", position: { x: 5, y: 6 } }),
      ],
    );
    expect(
      getLegalActions(state, "pc-1").some((action) => action.type === "full-attack" && action.style === "whirlwind"),
    ).toBe(true);
    const next = applyAction(state, {
      type: "full-attack",
      actorId: "pc-1",
      targetId: "m-1",
      attackId: "longsword",
      style: "whirlwind",
    });
    expect(new Set(attackLog(next).map((event) => event.targetId))).toEqual(new Set(["m-1", "m-2"]));
  });

  test("Quick Draw swaps a weapon without spending the move", () => {
    const spare = { itemId: "dagger", attack: dagger, twoHanded: false };
    const slow = fight(
      [hero({ id: "pc-1", position: { x: 2, y: 5 } })],
      [foe({ id: "m-1", position: { x: 8, y: 5 } })],
    );
    const fast = fight(
      [hero({ id: "pc-1", position: { x: 2, y: 5 }, feats: ["quick-draw"] })],
      [foe({ id: "m-1", position: { x: 8, y: 5 } })],
    );
    slow.combatants[0]!.spareWeapons = [spare];
    fast.combatants[0]!.spareWeapons = [spare];
    const afterSlow = applyAction(slow, { type: "swap-weapon", actorId: "pc-1", itemId: "dagger", drop: true });
    const afterFast = applyAction(fast, { type: "swap-weapon", actorId: "pc-1", itemId: "dagger", drop: true });
    expect(remainingMoveFeet(afterSlow.combatants[0]!)).toBe(0);
    expect(remainingMoveFeet(afterFast.combatants[0]!)).toBeGreaterThan(0);
    expect(getLegalActions(afterFast, "pc-1").some((action) => action.type === "move")).toBe(true);
  });
});

describe("archery and mobility", () => {
  test("shooting into melee takes -4 unless Precise Shot is present", () => {
    const party = [
      hero({ id: "pc-1", position: { x: 2, y: 5 }, attacks: [{ ...bow, attackBonus: 10 }] }),
      hero({ id: "pc-2", name: "Aliado", position: { x: 6, y: 6 } }),
    ];
    const monsters = [foe({ id: "m-1", position: { x: 6, y: 5 } })];
    const plain = fight(party, monsters);
    const precise = fight(
      [
        hero({ id: "pc-1", position: { x: 2, y: 5 }, feats: ["precise-shot"], attacks: [{ ...bow, attackBonus: 10 }] }),
        hero({ id: "pc-2", name: "Aliado", position: { x: 6, y: 6 } }),
      ],
      monsters,
    );
    const shot = { type: "attack" as const, actorId: "pc-1", targetId: "m-1", attackId: "longbow" };
    const without = attackLog(applyAction(plain, shot))[0]!;
    const withFeat = attackLog(applyAction(precise, shot))[0]!;
    expect(without.modifiers?.some((mod) => mod.label === "corpo a corpo" && mod.value === -4)).toBe(true);
    expect(withFeat.modifiers?.some((mod) => mod.label === "corpo a corpo")).toBe(false);
    expect(withFeat.bonus).toBe((without.bonus ?? 0) + 4);
  });

  test("Improved Precise Shot ignores cover", () => {
    const party = [
      hero({ id: "pc-1", position: { x: 2, y: 5 }, attacks: [{ ...bow, attackBonus: 10 }] }),
      hero({ id: "pc-2", name: "Aliado", position: { x: 4, y: 5 } }),
    ];
    const monsters = [foe({ id: "m-1", position: { x: 6, y: 5 } })];
    const plain = fight(party, monsters);
    const improved = fight(
      [
        hero({
          id: "pc-1",
          position: { x: 2, y: 5 },
          feats: ["improved-precise-shot"],
          attacks: [{ ...bow, attackBonus: 10 }],
        }),
        hero({ id: "pc-2", name: "Aliado", position: { x: 4, y: 5 } }),
      ],
      monsters,
    );
    const shot = { type: "attack" as const, actorId: "pc-1", targetId: "m-1", attackId: "longbow" };
    expect(attackLog(applyAction(plain, shot))[0]!.cover).toBe(4);
    expect(attackLog(applyAction(improved, shot))[0]!.cover ?? 0).toBe(0);
  });

  test("Rapid Shot adds one ranged attack at -2", () => {
    const state = fight(
      [hero({ id: "pc-1", position: { x: 2, y: 5 }, feats: ["rapid-shot"], attacks: [{ ...bow, attackBonus: 10 }] })],
      [foe({ id: "m-1", position: { x: 6, y: 5 } })],
    );
    const next = applyAction(state, {
      type: "full-attack",
      actorId: "pc-1",
      targetId: "m-1",
      attackId: "longbow",
      style: "rapid-shot",
    });
    const rolls = attackLog(next);
    expect(rolls).toHaveLength(2);
    expect(rolls.every((event) => event.modifiers?.some((mod) => mod.label === "estilo" && mod.value === -2))).toBe(true);
  });

  test("Manyshot fires extra arrows after a hit", () => {
    const state = fight(
      [hero({ id: "pc-1", position: { x: 2, y: 5 }, bab: 6, feats: ["manyshot"], attacks: [{ ...bow, attackBonus: 40 }] })],
      [foe({ id: "m-1", position: { x: 5, y: 5 }, hp: 80 })],
    );
    const next = applyAction(state, {
      type: "attack",
      actorId: "pc-1",
      targetId: "m-1",
      attackId: "longbow",
      style: "manyshot",
    });
    expect(attackLog(next)).toHaveLength(1);
    expect(next.log.filter((event) => event.type === "damage" && event.actorId === "pc-1").length).toBeGreaterThanOrEqual(2);
  });

  test("Mobility adds +4 AC against movement opportunity attacks", () => {
    const plain = fight(
      [hero({ id: "pc-1", position: { x: 5, y: 5 } })],
      [foe({ id: "m-1", position: { x: 6, y: 5 } })],
    );
    const mobile = fight(
      [hero({ id: "pc-1", position: { x: 5, y: 5 }, feats: ["mobility"] })],
      [foe({ id: "m-1", position: { x: 6, y: 5 } })],
    );
    const leave = {
      type: "move" as const,
      actorId: "pc-1",
      path: [
        { x: 5, y: 5 },
        { x: 4, y: 5 },
      ],
    };
    const without = applyAction(plain, leave);
    const withFeat = applyAction(mobile, leave);
    const aooPlain = without.log.find((event) => (event.type === "hit" || event.type === "miss") && event.actorId === "m-1");
    const aooMobile = withFeat.log.find((event) => (event.type === "hit" || event.type === "miss") && event.actorId === "m-1");
    expect(without.log.some((event) => event.type === "aoo" && event.actorId === "m-1")).toBe(true);
    expect(aooMobile?.dc).toBe((aooPlain?.dc ?? 0) + 4);
  });

  test("Spring Attack leaves the remaining move after the strike", () => {
    const state = fight(
      [hero({ id: "pc-1", position: { x: 5, y: 5 }, bab: 4, feats: ["spring-attack"], attacks: [{ ...sword, attackBonus: 10 }] })],
      [foe({ id: "m-1", position: { x: 6, y: 5 } })],
    );
    const next = applyAction(state, { type: "attack", actorId: "pc-1", targetId: "m-1", attackId: "longsword" });
    expect(remainingMoveFeet(next.combatants.find((c) => c.id === "pc-1")!)).toBeGreaterThanOrEqual(5);
    expect(getLegalActions(next, "pc-1").some((action) => action.type === "move")).toBe(true);
  });

  test("Shot on the Run leaves the remaining move after a ranged attack", () => {
    const state = fight(
      [hero({ id: "pc-1", position: { x: 2, y: 5 }, bab: 4, feats: ["shot-on-the-run"], attacks: [{ ...bow, attackBonus: 10 }] })],
      [foe({ id: "m-1", position: { x: 6, y: 5 } })],
    );
    const next = applyAction(state, { type: "attack", actorId: "pc-1", targetId: "m-1", attackId: "longbow" });
    expect(getLegalActions(next, "pc-1").some((action) => action.type === "move")).toBe(true);
  });
});

describe("magic feats and new rules", () => {
  function mage(feats: string[], school?: string) {
    const caster = hero({
      id: "pc-1",
      position: { x: 2, y: 5 },
      feats,
      attacks: [sword],
    });
    caster.spellcasting = "prepared";
    caster.casterLevel = 5;
    caster.spellAbility = "int";
    caster.spells = [
      { id: "sleep", remaining: 1 },
      { id: "magic-missile", remaining: 1 },
      { id: "ray-of-frost", remaining: 1 },
    ];
    caster.spellFocusSchool = school;
    caster.concentration = 40;
    return caster;
  }

  test("Spell Focus raises the DC of the chosen school", () => {
    const plain = fight([mage([])], [foe({ id: "m-1", position: { x: 4, y: 5 }, hp: 8 })]);
    const focused = fight([mage(["spell-focus"], "enchantment")], [foe({ id: "m-1", position: { x: 4, y: 5 }, hp: 8 })]);
    const cast = { type: "cast" as const, actorId: "pc-1", spellId: "sleep", targetId: "m-1" };
    const without = applyAction(plain, cast).log.find((event) => event.type === "save");
    const withFeat = applyAction(focused, cast).log.find((event) => event.type === "save");
    expect(withFeat?.dc).toBe((without?.dc ?? 0) + 1);
  });

  test("Greater Spell Focus stacks with Spell Focus", () => {
    const focused = fight([mage(["spell-focus"], "enchantment")], [foe({ id: "m-1", position: { x: 4, y: 5 }, hp: 8 })]);
    const greater = fight(
      [mage(["spell-focus", "greater-spell-focus"], "enchantment")],
      [foe({ id: "m-1", position: { x: 4, y: 5 }, hp: 8 })],
    );
    const cast = { type: "cast" as const, actorId: "pc-1", spellId: "sleep", targetId: "m-1" };
    expect(applyAction(greater, cast).log.find((event) => event.type === "save")?.dc).toBe(
      (applyAction(focused, cast).log.find((event) => event.type === "save")?.dc ?? 0) + 1,
    );
  });

  test("monster Spell Resistance can stop Magic Missile", () => {
    const open = fight([mage([])], [foe({ id: "m-1", position: { x: 4, y: 5 }, hp: 40 })]);
    const warded = fight([mage([])], [foe({ id: "m-1", position: { x: 4, y: 5 }, hp: 40, spellResistance: 40 })]);
    const cast = { type: "cast" as const, actorId: "pc-1", spellId: "magic-missile", targetId: "m-1" };
    expect(applyAction(open, cast).combatants.find((c) => c.id === "m-1")!.hp).toBeLessThan(40);
    const resisted = applyAction(warded, cast);
    expect(resisted.log.some((event) => event.type === "spell-resistance")).toBe(true);
    expect(resisted.combatants.find((c) => c.id === "m-1")!.hp).toBe(40);
  });

  test("Spell Penetration adds +2 to the resistance check", () => {
    const plain = fight([mage([])], [foe({ id: "m-1", position: { x: 4, y: 5 }, spellResistance: 40 })]);
    const pierced = fight([mage(["spell-penetration"])], [foe({ id: "m-1", position: { x: 4, y: 5 }, spellResistance: 40 })]);
    const greater = fight(
      [mage(["spell-penetration", "greater-spell-penetration"])],
      [foe({ id: "m-1", position: { x: 4, y: 5 }, spellResistance: 40 })],
    );
    const cast = { type: "cast" as const, actorId: "pc-1", spellId: "magic-missile", targetId: "m-1" };
    const base = applyAction(plain, cast).log.find((event) => event.type === "spell-resistance")!.bonus ?? 0;
    expect(applyAction(pierced, cast).log.find((event) => event.type === "spell-resistance")!.bonus).toBe(base + 2);
    expect(applyAction(greater, cast).log.find((event) => event.type === "spell-resistance")!.bonus).toBe(base + 4);
  });

  test("defensive casting avoids the opportunity attack after a Concentration check", () => {
    const threatened = fight(
      [mage([])],
      [foe({ id: "m-1", position: { x: 3, y: 5 } })],
    );
    threatened.combatants.find((c) => c.id === "m-1")!.attacks[0]!.attackBonus = -40;
    const open = applyAction(threatened, { type: "cast", actorId: "pc-1", spellId: "magic-missile", targetId: "m-1" });
    expect(open.log.some((event) => event.type === "aoo" && event.actorId === "m-1")).toBe(true);
    const defended = applyAction(threatened, {
      type: "cast",
      actorId: "pc-1",
      spellId: "magic-missile",
      targetId: "m-1",
      defensive: true,
    });
    expect(defended.log.some((event) => event.type === "aoo")).toBe(false);
    expect(defended.log.some((event) => event.type === "concentration")).toBe(true);
    expect(defended.combatants.find((c) => c.id === "m-1")!.hp).toBeLessThan(30);
  });

  test("Combat Casting adds +4 to the defensive Concentration check", () => {
    const plain = fight([mage([])], [foe({ id: "m-1", position: { x: 3, y: 5 } })]);
    const trained = fight([mage(["combat-casting"])], [foe({ id: "m-1", position: { x: 3, y: 5 } })]);
    const cast = {
      type: "cast" as const,
      actorId: "pc-1",
      spellId: "magic-missile",
      targetId: "m-1",
      defensive: true,
    };
    const without = applyAction(plain, cast).log.find((event) => event.type === "concentration")!.bonus ?? 0;
    const withFeat = applyAction(trained, cast).log.find((event) => event.type === "concentration")!.bonus ?? 0;
    expect(withFeat).toBe(without + 4);
  });

  test("a ray into melee takes the same -4", () => {
    const party = [
      mage([]),
      hero({ id: "pc-2", name: "Aliado", position: { x: 4, y: 6 } }),
    ];
    const monsters = [foe({ id: "m-1", position: { x: 4, y: 5 } })];
    const next = applyAction(fight(party, monsters), {
      type: "cast",
      actorId: "pc-1",
      spellId: "ray-of-frost",
      targetId: "m-1",
    });
    expect(attackLog(next)[0]!.modifiers?.some((mod) => mod.label === "corpo a corpo" && mod.value === -4)).toBe(true);
  });
});

describe("turn reset", () => {
  test("stances end when the next turn begins", () => {
    const state = fight(
      [hero({ id: "pc-1", position: { x: 5, y: 5 }, bab: 4, feats: ["power-attack"] })],
      [foe({ id: "m-1", position: { x: 8, y: 5 } })],
    );
    const posed = applyAction(state, { type: "power-attack", actorId: "pc-1", amount: 2 });
    const next = applyAction(posed, { type: "end-turn", actorId: "pc-1" });
    const back = applyAction(next, { type: "end-turn", actorId: currentActor(next).id });
    expect(back.combatants.find((c) => c.id === "pc-1")!.powerAttack).toBe(0);
  });
});
