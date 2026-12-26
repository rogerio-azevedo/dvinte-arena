import { describe, expect, test } from "vitest";
import { parseChallengeRating, parseSrdMonster, slugifyMonsterName } from "./parse-srd-monster";
import type { SrdMonsterRow } from "./srd-monster-row";

const goblin: SrdMonsterRow = {
  name: "Goblin, 1st-Level Warrior",
  size: "Small",
  type: "Humanoid",
  hit_dice: "1d8+1 (5 hp)",
  speed: "30 ft. (6 squares)",
  armor_class: "15 (+1 size, +1 Dex, +2 leather armor, +1 light shield), touch 12, flat-footed 14",
  base_attack: "+1",
  attack: "Morningstar +2 melee (1d6) or javelin +3 ranged (1d4)",
  full_attack: "Morningstar +2 melee (1d6) or javelin +3 ranged (1d4)",
  reach: "5 ft.",
  special_attacks: "—",
  special_qualities: "Darkvision 60 ft.",
  saves: "Fort +3, Ref +1, Will -1",
  abilities: "Str 11, Dex 13, Con 12, Int 10, Wis 9, Cha 6",
  challenge_rating: "1/3",
  reference: "SRD 3.5 MonstersG",
};

describe("parseChallengeRating", () => {
  test("reads fractions and the first listed CR", () => {
    expect(parseChallengeRating("1/3")).toBeCloseTo(1 / 3);
    expect(parseChallengeRating("1/2")).toBe(0.5);
    expect(parseChallengeRating("½")).toBe(0.5);
    expect(parseChallengeRating("¼")).toBe(0.25);
    expect(parseChallengeRating("⅓")).toBeCloseTo(1 / 3);
    expect(parseChallengeRating("4")).toBe(4);
    expect(parseChallengeRating("1 (see text)")).toBe(1);
    expect(parseChallengeRating("4 (normal); 6 (pyro- or cryo-)")).toBe(4);
  });

  test("rejects empty or non-numeric ratings", () => {
    expect(parseChallengeRating("'")).toBeNull();
    expect(parseChallengeRating("Included with master")).toBeNull();
  });
});

describe("slugifyMonsterName", () => {
  test("builds a stable id from the SRD name", () => {
    expect(slugifyMonsterName("Goblin, 1st-Level Warrior")).toBe("goblin-1st-level-warrior");
    expect(slugifyMonsterName("Red Dragon, Young")).toBe("red-dragon-young");
  });
});

describe("parseSrdMonster", () => {
  test("turns the goblin warrior into a combat sheet", () => {
    const monster = parseSrdMonster(goblin);
    expect(monster).toMatchObject({
      id: "goblin-1st-level-warrior",
      name: "Goblin, 1st-Level Warrior",
      cr: 1 / 3,
      size: "small",
      hp: 5,
      armorBonus: 2,
      shieldBonus: 1,
      naturalArmor: 0,
      bab: 1,
      speed: 30,
      reachFeet: 5,
      intelligence: 10,
      saves: { fort: 3, ref: 1, will: -1 },
      undead: false,
      construct: false,
      aquatic: false,
      spellResistance: 0,
    });
    expect(monster?.abilities).toEqual({ str: 11, dex: 13, con: 12, int: 10, wis: 9, cha: 6 });
    expect(monster?.attacks[0]).toMatchObject({
      name: "Morningstar",
      kind: "melee",
      damage: "1d6",
    });
  });

  test("reads natural armor, reach, and bite damage from a wolf", () => {
    const monster = parseSrdMonster({
      ...goblin,
      name: "Wolf",
      size: "Medium",
      type: "Animal",
      hit_dice: "2d8+4 (13 hp)",
      speed: "50 ft. (10 squares)",
      armor_class: "14 (+2 Dex, +2 natural), touch 12, flat-footed 12",
      base_attack: "+1",
      attack: "Bite +3 melee (1d6+1)",
      full_attack: "Bite +3 melee (1d6+1)",
      saves: "Fort +5, Ref +5, Will +1",
      abilities: "Str 13, Dex 15, Con 15, Int 2, Wis 12, Cha 6",
      challenge_rating: "1",
    });
    expect(monster).toMatchObject({
      id: "wolf",
      size: "medium",
      hp: 13,
      armorBonus: 0,
      naturalArmor: 2,
      speed: 50,
    });
    expect(monster?.attacks[0]).toMatchObject({ name: "Bite", kind: "natural", damage: "1d6" });
    expect(monster?.attacks[0]?.trip).toBeUndefined();
  });

  test("a wolf with Trip can trip, and a bite without Trip cannot", () => {
    const wolf = parseSrdMonster({
      ...goblin,
      name: "Wolf",
      size: "Medium",
      type: "Animal",
      hit_dice: "2d8+4 (13 hp)",
      speed: "50 ft. (10 squares)",
      armor_class: "14 (+2 Dex, +2 natural), touch 12, flat-footed 12",
      base_attack: "+1",
      attack: "Bite +3 melee (1d6+1)",
      full_attack: "Bite +3 melee (1d6+1)",
      special_attacks: "Trip",
      saves: "Fort +5, Ref +5, Will +1",
      abilities: "Str 13, Dex 15, Con 15, Int 2, Wis 12, Cha 6",
      challenge_rating: "1",
    });
    const skeleton = parseSrdMonster({
      ...goblin,
      name: "Wolf Skeleton",
      size: "Medium",
      type: "Undead",
      hit_dice: "2d12 (13 hp)",
      attack: "Bite +2 melee (1d6+1)",
      full_attack: "Bite +2 melee (1d6+1)",
      special_attacks: "-",
    });
    expect(wolf?.attacks[0]?.trip).toBe(true);
    expect(skeleton?.attacks[0]?.trip).toBeUndefined();
  });

  test("marks skeletons as undead and keeps damage reduction", () => {
    const monster = parseSrdMonster({
      ...goblin,
      name: "Human Warrior Skeleton",
      size: "Medium",
      type: "Undead",
      hit_dice: "1d12 (6 hp)",
      armor_class: "15 (+1 Dex, +2 natural, +2 heavy steel shield), touch 11, flat-footed 14",
      base_attack: "+0",
      attack: "Scimitar +1 melee (1d6+1/18-20) or claw +1 melee (1d4+1)",
      special_qualities: "Damage reduction 5/bludgeoning, darkvision 60 ft., immunity to cold, undead traits",
      saves: "Fort +0, Ref +1, Will +2",
      abilities: "Str 13, Dex 13, Con —, Int —, Wis 10, Cha 1",
      challenge_rating: "1/3",
    });
    expect(monster).toMatchObject({
      undead: true,
      hp: 6,
      damageReduction: 5,
      damageReductionBypass: "bludgeoning",
      shieldBonus: 2,
      naturalArmor: 2,
      intelligence: 0,
    });
    expect(monster?.attacks[0]?.critRange).toBe(18);
  });

  test("a swim-only creature is aquatic and a land creature is not", () => {
    expect(parseSrdMonster({ ...goblin, speed: "Swim 30 ft. (6 squares)" })?.aquatic).toBe(true);
    expect(parseSrdMonster({ ...goblin, speed: "30 ft., swim 20 ft." })?.aquatic).toBe(false);
  });

  test("reads spell resistance from special qualities", () => {
    const monster = parseSrdMonster({
      ...goblin,
      name: "Young Red Dragon",
      special_qualities: "Immunity to fire, sleep, paralysis, spell resistance 19",
    });
    expect(monster?.spellResistance).toBe(19);
  });

  test("returns null when the row cannot fight", () => {
    expect(parseSrdMonster({ ...goblin, challenge_rating: "Included with master" })).toBeNull();
    expect(parseSrdMonster({ ...goblin, abilities: "" })).toBeNull();
  });

  test("parses deflection, bracers of armor, buckler, insight and profane AC bonuses", () => {
    const allip = parseSrdMonster({
      ...goblin,
      name: "Allip",
      size: "Medium",
      type: "Undead",
      hit_dice: "4d12 (26 hp)",
      armor_class: "15 (+1 Dex, +4 deflection), touch 15, flat-footed 14",
      abilities: "Str —, Dex 12, Con —, Int 11, Wis 11, Cha 18",
      challenge_rating: "3",
    });
    expect(allip?.deflectionBonus).toBe(4);

    const derro = parseSrdMonster({
      ...goblin,
      name: "Derro",
      size: "Small",
      type: "Humanoid",
      hit_dice: "3d8+3 (16 hp)",
      armor_class: "19 (+1 size, +2 Dex, +2 natural, +3 studded leather armor, +1 buckler), touch 13, flat-footed 17",
      abilities: "Str 11, Dex 14, Con 13, Int 10, Wis 5, Cha 16",
      challenge_rating: "3",
    });
    expect(derro?.armorBonus).toBe(3);
    expect(derro?.shieldBonus).toBe(1);
    expect(derro?.naturalArmor).toBe(2);

    const monkLike = parseSrdMonster({
      ...goblin,
      name: "Astral Deva",
      size: "Medium",
      type: "Outsider",
      hit_dice: "12d8+48 (102 hp)",
      armor_class: "29 (+4 Dex, +8 bracers of armor, +2 ring of protection, +5 insight), touch 21, flat-footed 25",
      abilities: "Str 22, Dex 18, Con 18, Int 18, Wis 18, Cha 20",
      challenge_rating: "14",
    });
    expect(monkLike?.armorBonus).toBe(8);
    expect(monkLike?.deflectionBonus).toBe(2);
    expect(monkLike?.miscAcBonus).toBe(5);
  });

  test("parses structured SRD flight speed and maneuverability without inventing flight for land creatures", () => {
    const dragon = parseSrdMonster({
      ...goblin,
      name: "Red Dragon, Adult",
      size: "Huge",
      type: "Dragon",
      speed: "40 ft. (8 squares), fly 150 ft. (poor)",
    });
    expect(dragon?.speed).toBe(40);
    expect(dragon?.flySpeed).toBe(150);
    expect(dragon?.flyManeuverability).toBe("poor");
    expect(dragon?.flyOnly).toBeUndefined();

    const airElem = parseSrdMonster({
      ...goblin,
      name: "Air Elemental, Medium",
      size: "Medium",
      type: "Elemental",
      speed: "Fly 100 ft. (perfect) (20 squares)",
    });
    expect(airElem?.flySpeed).toBe(100);
    expect(airElem?.flyManeuverability).toBe("perfect");
    expect(airElem?.flyOnly).toBe(true);

    const goblinParsed = parseSrdMonster(goblin);
    expect(goblinParsed?.flySpeed).toBeUndefined();
    expect(goblinParsed?.flyManeuverability).toBeUndefined();
  });
});
