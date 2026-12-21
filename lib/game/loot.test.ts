import { describe, expect, test } from "vitest";
import { getCatalogItem } from "@/lib/data/srd";
import type { CharacterBuild } from "@/lib/rules/types";
import { rollLoot } from "./loot";

const fighter: CharacterBuild = {
  id: "c1",
  name: "Bruenor",
  raceId: "dwarf",
  classId: "fighter",
  level: 1,
  alignment: "LB",
  baseScores: { str: 15, dex: 13, con: 14, int: 10, wis: 12, cha: 8 },
  skillRanks: {},
  feats: [],
  weaponId: "longsword",
  armorId: "chainmail",
  shieldId: "heavy-steel",
  spells: [],
  xp: 0,
};

describe("rollLoot", () => {
  test("is stable for the same seed and gives one item on even stages", () => {
    const first = rollLoot({ build: fighter, stage: 2, seed: 11, index: 0 });
    const second = rollLoot({ build: fighter, stage: 2, seed: 11, index: 0 });
    expect(first).toEqual(second);
    expect(first).toHaveLength(1);
    expect(getCatalogItem(first[0])?.price ?? 9999).toBeLessThanOrEqual(1500);
  });

  test("does not repeat an item the hero already owns", () => {
    const owned = rollLoot({
      build: { ...fighter, bag: ["cloak-resistance-1", "bracers-armor-1"] },
      stage: 2,
      seed: 4,
      index: 0,
    });
    expect(owned[0]).not.toBe("cloak-resistance-1");
    expect(owned[0]).not.toBe("bracers-armor-1");
  });

  test("does not give a wizard a martial weapon", () => {
    const wizard = { ...fighter, classId: "wizard", armorId: null, shieldId: null, weaponId: "quarterstaff" };
    for (let seed = 1; seed <= 12; seed += 1) {
      const [itemId] = rollLoot({ build: wizard, stage: 8, seed, index: 1 });
      if (!itemId) continue;
      const item = getCatalogItem(itemId);
      expect(item?.proficiency).not.toBe("martial");
      expect(item?.slot).not.toBe("armor");
      expect(item?.slot).not.toBe("shield");
    }
  });
});
