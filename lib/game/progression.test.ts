import { describe, expect, test } from "vitest";
import { awardXp, mergeProgress } from "./progression";
import type { CharacterBuild, Combatant } from "@/lib/rules/types";

const build: CharacterBuild = {
  id: "c1",
  name: "Nara",
  raceId: "elf",
  classId: "wizard",
  level: 1,
  alignment: "N",
  baseScores: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 },
  skillRanks: {},
  feats: ["combat-casting"],
  weaponId: "quarterstaff",
  armorId: null,
  shieldId: null,
  spells: ["magic-missile"],
  xp: 0,
};

describe("awardXp", () => {
  test("adds XP and can level a character to 2", () => {
    const monsters = [{ cr: 1 }, { cr: 1 }, { cr: 1 }, { cr: 1 }] as Combatant[];
    let party = [build];
    for (let i = 0; i < 6; i++) {
      party = awardXp(party, monsters);
    }
    expect(party[0].xp).toBeGreaterThan(0);
    expect(party[0].level).toBeGreaterThanOrEqual(2);
  });

  test("leveling keeps the chosen spells and only fills the new slots", () => {
    const next = mergeProgress(build, 1000, []);
    expect(next.level).toBe(2);
    expect(next.spells).toContain("magic-missile");
    expect(next.spells).toHaveLength(7);
  });

  test("keeps a gear change made between stages", () => {
    const stored = { ...build, weaponId: "dagger", gear: { ring1: "ring-protection-1" }, bag: ["quarterstaff"] };
    const next = mergeProgress(stored, 300, ["cloak-resistance-1"]);
    expect(next.weaponId).toBe("dagger");
    expect(next.gear).toEqual({ ring1: "ring-protection-1" });
    expect(next.bag).toEqual(["quarterstaff", "cloak-resistance-1"]);
    expect(next.xp).toBe(300);
  });

  test("removes items used in the fight when the stage is won", () => {
    const stored = { ...build, bag: ["potion-cure-light", "torch"] };
    const next = mergeProgress(stored, 100, ["backpack"], ["potion-cure-light"]);
    expect(next.bag).toEqual(["torch", "backpack"]);
  });

  test("a level 10 hero can reach 11 and never drops a level", () => {
    const veteran = { ...build, level: 10, xp: 45000 };
    const up = mergeProgress(veteran, 10000, []);
    expect(up.level).toBe(11);
    const same = mergeProgress(veteran, 10, []);
    expect(same.level).toBe(10);
  });

  test("leveling a multiclass hero advances primary base class stack in sync with total level", () => {
    const multiclass: CharacterBuild = {
      ...build,
      classId: "fighter",
      level: 13,
      xp: 90500,
      spells: [],
      classes: [
        { classId: "fighter", level: 7 },
        { classId: "justiciar", level: 6 },
      ],
    };
    const up = mergeProgress(multiclass, 2400, []);
    expect(up.level).toBe(14);
    expect(up.classes).toEqual([
      { classId: "fighter", level: 8 },
      { classId: "justiciar", level: 6 },
    ]);
  });
});
