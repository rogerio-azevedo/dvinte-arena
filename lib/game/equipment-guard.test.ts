import { describe, expect, test } from "vitest";
import type { CharacterBuild } from "@/lib/rules/types";
import { equipmentForSave } from "./equipment-guard";
import { purchaseFromKit } from "./shop";

const kit = purchaseFromKit("wizard", 1);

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
  weaponId: kit.weaponId,
  armorId: kit.armorId,
  shieldId: kit.shieldId,
  spells: [],
  xp: 40,
  bag: kit.bag,
  goldCp: kit.goldCp,
  gear: { ring1: "ring-protection-1" },
  weaponFocusId: "quarterstaff",
};

describe("equipmentForSave", () => {
  test("rejects a new hero whose change does not match the purchase", () => {
    const result = equipmentForSave(null, { ...hero, goldCp: 99999 });
    expect(result.ok).toBe(false);
  });

  test("accepts a paid kit and drops worn wondrous items", () => {
    const result = equipmentForSave(null, hero);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.build.bag).toEqual(kit.bag);
    expect(result.build.goldCp).toBe(kit.goldCp);
    expect(result.build.gear).toBeUndefined();
    expect(result.build.weaponFocusId).toBeUndefined();
  });

  test("keeps the chosen weapon, school and skill on a new hero", () => {
    const result = equipmentForSave(null, {
      ...hero,
      feats: ["weapon-focus", "spell-focus", "skill-focus"],
      weaponFocusId: "quarterstaff",
      spellFocusSchool: "evocation",
      skillFocusId: "spellcraft",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.build.weaponFocusId).toBe("quarterstaff");
    expect(result.build.spellFocusSchool).toBe("evocation");
    expect(result.build.skillFocusId).toBe("spellcraft");
  });

  test("preserves divineMetamagicFeatId when Divine Metamagic is selected and clears it otherwise", () => {
    const clericKit = purchaseFromKit("cleric", 6);
    const clericHero: CharacterBuild = {
      ...hero,
      raceId: "human",
      classId: "cleric",
      level: 6,
      weaponId: clericKit.weaponId,
      armorId: clericKit.armorId,
      shieldId: clericKit.shieldId,
      bag: clericKit.bag,
      goldCp: clericKit.goldCp,
      gear: undefined,
      feats: ["extend-spell", "persistent-spell", "divine-metamagic", "extra-turning"],
      divineMetamagicFeatId: "persistent-spell",
    };
    const created = equipmentForSave(null, clericHero);
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.build.divineMetamagicFeatId).toBe("persistent-spell");

    const withoutFeat = equipmentForSave(null, {
      ...clericHero,
      feats: ["extend-spell", "extra-turning"],
      divineMetamagicFeatId: "persistent-spell",
    });
    expect(withoutFeat.ok).toBe(true);
    if (!withoutFeat.ok) return;
    expect(withoutFeat.build.divineMetamagicFeatId).toBeUndefined();
  });

  test("rejects a new hero that skips the purse", () => {
    const result = equipmentForSave(null, { ...hero, goldCp: undefined, weaponId: "plus5-greatsword" });
    expect(result.ok).toBe(false);
  });

  test("keeps a legacy hero that has no purse and no magic gear", () => {
    const result = equipmentForSave(null, { ...hero, goldCp: undefined, bag: ["backpack"], gear: undefined }, { legacy: true });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.build.bag).toBeUndefined();
  });

  test("rejects magic and masterwork gear on a legacy import", () => {
    expect(equipmentForSave(null, { ...hero, goldCp: undefined, bag: ["cloak-resistance-1"] }, { legacy: true }).ok).toBe(false);
    expect(equipmentForSave(null, { ...hero, goldCp: undefined, weaponId: "mw-quarterstaff" }, { legacy: true }).ok).toBe(false);
  });

  test("keeps the stored equipment when an existing hero is saved", () => {
    const stored = { ...hero, gear: { ring1: "ring-protection-1" }, bag: ["cloak-resistance-1"] };
    const incoming = { ...hero, weaponId: "plus1-quarterstaff", bag: ["gauntlets-ogre-power"], gear: {}, name: "Nara Lua", goldCp: 1 };
    const result = equipmentForSave(stored, incoming);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.build.name).toBe("Nara Lua");
    expect(result.build.weaponId).toBe(kit.weaponId);
    expect(result.build.bag).toEqual(["cloak-resistance-1"]);
    expect(result.build.gear).toEqual({ ring1: "ring-protection-1" });
    expect(result.build.goldCp).toBe(kit.goldCp);
  });

  test("keeps the sheathed weapon when an existing hero is saved", () => {
    const stored = { ...hero, secondaryWeaponId: "dagger", bag: ["dagger"] };
    const incoming = { ...hero, secondaryWeaponId: "longsword", name: "Nara Lua" };
    const result = equipmentForSave(stored, incoming);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.build.secondaryWeaponId).toBe("dagger");
  });

  test("drops a secondary weapon offered during creation", () => {
    const result = equipmentForSave(null, { ...hero, secondaryWeaponId: "dagger" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.build.secondaryWeaponId).toBeUndefined();
  });

  test("preserves pointBuyBudget on creation and locks it on existing hero updates", () => {
    const created = equipmentForSave(null, {
      ...hero,
      pointBuyBudget: 32,
      baseScores: { str: 8, dex: 15, con: 14, int: 16, wis: 13, cha: 11 },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.build.pointBuyBudget).toBe(32);

    const updated = equipmentForSave(created.build, {
      ...created.build,
      pointBuyBudget: 15,
      name: "Nara Forte",
    });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.build.pointBuyBudget).toBe(32);
    expect(updated.build.name).toBe("Nara Forte");
  });
});
