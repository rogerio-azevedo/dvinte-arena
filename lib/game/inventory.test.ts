import { describe, expect, test } from "vitest";
import { summarizeBuild } from "./build-character";
import { applyEconomyCommand } from "@/lib/server/economy";
import { resolveLoadout } from "@/lib/data/srd";
import type { CharacterBuild } from "@/lib/rules/types";
import { compareItem, equipItem, unequipItem, equipmentComparisonMetrics } from "./inventory";

const fighter: CharacterBuild = {
  id: "c1",
  name: "Bruenor",
  raceId: "dwarf",
  classId: "fighter",
  level: 1,
  alignment: "LB",
  baseScores: { str: 15, dex: 13, con: 14, int: 10, wis: 12, cha: 8 },
  skillRanks: { climb: 4 },
  feats: ["toughness", "weapon-focus"],
  weaponId: "battleaxe",
  armorId: "chainmail",
  shieldId: "heavy-steel",
  spells: [],
  xp: 0,
  bag: ["longsword", "greatsword", "ring-protection-1", "leather"],
};

describe("equipItem", () => {
  test("rejects an item that is not in the bag", () => {
    expect(equipItem(fighter, "mace").ok).toBe(false);
  });

  test("swaps the weapon and locks weapon focus on the previous one", () => {
    const result = equipItem(fighter, "longsword");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.build.weaponId).toBe("longsword");
    expect(result.build.weaponFocusId).toBe("battleaxe");
    expect(result.build.bag).toContain("battleaxe");
    expect(result.build.bag).not.toContain("longsword");
  });

  test("returns the shield to the bag when a two-handed weapon is equipped", () => {
    const result = equipItem(fighter, "greatsword");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.build.shieldId).toBeNull();
    expect(result.build.bag).toContain("heavy-steel");
  });

  test("refuses a shield while a two-handed weapon is in hand", () => {
    const armed = { ...fighter, weaponId: "greatsword", shieldId: null, bag: ["heavy-steel"] };
    const result = equipItem(armed, "heavy-steel");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatch(/duas mãos/);
  });

  test("refuses to leave the weapon hand empty", () => {
    const result = unequipItem(fighter, "weapon");
    expect(result.ok).toBe(false);
  });

  test("keeps the bow in hand when a dagger is sheathed as the secondary weapon", () => {
    const ranger = { ...fighter, classId: "ranger", weaponId: "longbow", shieldId: null, bag: ["dagger"] };
    const sheathed = equipItem(ranger, "dagger", "weapon2");
    expect(sheathed.ok).toBe(true);
    if (!sheathed.ok) return;
    expect(sheathed.build.weaponId).toBe("longbow");
    expect(sheathed.build.secondaryWeaponId).toBe("dagger");
    expect(sheathed.build.bag).not.toContain("dagger");
    const removed = unequipItem(sheathed.build, "weapon2");
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    expect(removed.build.secondaryWeaponId).toBeNull();
    expect(removed.build.bag).toContain("dagger");
    const drawn = equipItem(ranger, "dagger");
    expect(drawn.ok).toBe(true);
    if (!drawn.ok) return;
    expect(drawn.build.weaponId).toBe("dagger");
    expect(drawn.build.secondaryWeaponId ?? null).toBeNull();
  });

  test("keeps adventure goods in the bag", () => {
    const result = equipItem({ ...fighter, bag: ["torch"] }, "torch");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatch(/mochila/);
  });

  test("refuses gear the class cannot use", () => {
    const wizard = { ...fighter, classId: "wizard", bag: ["longsword"] };
    const result = equipItem(wizard, "longsword");
    expect(result.ok).toBe(false);
  });
});

describe("compareItem", () => {
  test("shows the armor class change before equipping", () => {
    const compared = compareItem({ ...fighter, bag: ["ring-protection-1"] }, "ring-protection-1");
    expect(compared.ok).toBe(true);
    expect(compared.ac.to).toBe(compared.ac.from + 1);
  });
});

describe("equipment comparison metrics are the equipped build, not invented penalties", () => {
  test.each([["human", "breastplate", 30, 20], ["human", "full-plate", 30, 20], ["dwarf", "breastplate", 20, 20]])(
    "%s equipping %s: exact speed and all metrics match actual equipment",
    (raceId, itemId, oldSpeed, newSpeed) => {
      const before: CharacterBuild = { ...fighter, raceId, armorId: "leather", shieldId: null, bag: [itemId] };
      const unchanged = structuredClone(before);
      const preview = compareItem(before, itemId);
      const applied = equipItem(before, itemId);
      expect(preview.ok).toBe(true);
      expect(applied.ok).toBe(true);
      if (!applied.ok) return;
      expect(preview.metrics?.find(m => m.id === "speed")).toMatchObject({ from: oldSpeed, to: newSpeed });
      expect(preview.metrics).toEqual(equipmentComparisonMetrics(before, applied.build));
      expect(preview.metrics?.find(m => m.id === "touch")?.to).toBe(summarizeBuild(applied.build).touchAc);
      expect(preview.metrics?.find(m => m.id === "armor-check")?.to).toBe(resolveLoadout(applied.build).armorCheck);
      expect(preview.metrics?.find(m => m.id === "max-dex")?.to).toBe(resolveLoadout(applied.build).effectiveMaxDex);
      expect(before).toEqual(unchanged);
    },
  );

  test("druid's two armor items of the same category do not invent extra speed loss", () => {
    const base: CharacterBuild = { ...fighter, raceId: "human", classId: "druid", armorId: null, shieldId: null, weaponId: "quarterstaff", bag: ["plus1-breastplate"], goldCp: 2_000_000 };
    const forged = applyEconomyCommand(base, { action: "compose-buy", baseId: "breastplate", masterwork: true, materialId: "dragonhide", enhancement: 0, specialAbilityIds: [] });
    expect(forged.ok).toBe(true);
    if (!forged.ok || !forged.ledgerEntry?.itemId) throw new Error("fixture dragonhide failed");
    const equipped = equipItem(forged.build, forged.ledgerEntry.itemId);
    expect(equipped.ok).toBe(true);
    if (!equipped.ok) throw new Error("fixture equip dragonhide failed");
    const before = equipped.build;
    const preview = compareItem(before, "plus1-breastplate");
    expect(preview.ok).toBe(true);
    expect(preview.metrics?.find(m => m.id === "speed")).toMatchObject({ from: 20, to: 20 });
    expect(preview.ac.to).toBe(preview.ac.from + 1);
  });

  test("illegal item does not create hypothetical metrics", () => {
    const preview = compareItem({ ...fighter, classId: "wizard", bag: ["full-plate"] }, "full-plate");
    expect(preview.ok).toBe(false);
    expect(preview.metrics).toBeUndefined();
  });
});
