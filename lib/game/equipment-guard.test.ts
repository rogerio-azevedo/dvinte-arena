import { describe, expect, test } from "vitest";
import type { CharacterBuild } from "@/lib/rules/types";
import { equipmentForSave } from "./equipment-guard";

const hero: CharacterBuild = {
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
  spells: [],
  xp: 40,
  bag: ["cloak-resistance-1"],
  gear: { ring1: "ring-protection-1" },
  weaponFocusId: "quarterstaff",
};

describe("equipmentForSave", () => {
  test("strips forged items from a new hero", () => {
    const result = equipmentForSave(null, { ...hero, weaponId: "plus1-quarterstaff", bag: ["ring-protection-1"] });
    expect(result.ok).toBe(false);
  });

  test("keeps the stored equipment when an existing hero is saved", () => {
    const incoming = { ...hero, weaponId: "plus1-quarterstaff", bag: ["gauntlets-ogre-power"], gear: {}, name: "Nara Lua" };
    const result = equipmentForSave(hero, incoming);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.build.name).toBe("Nara Lua");
    expect(result.build.weaponId).toBe("quarterstaff");
    expect(result.build.bag).toEqual(["cloak-resistance-1"]);
    expect(result.build.gear).toEqual({ ring1: "ring-protection-1" });
  });
});
