import { describe, expect, test } from "vitest";
import type { CharacterBuild } from "@/lib/rules/types";
import { focusedWeaponId } from "./build-character";
import { featSlotsFor, focusWeaponsFor, replaceFeats } from "./feats";

const wizard: CharacterBuild = {
  id: "c1",
  name: "Elly",
  raceId: "gnome",
  classId: "wizard",
  level: 1,
  alignment: "NB",
  baseScores: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 },
  skillRanks: {},
  feats: ["toughness"],
  weaponId: "quarterstaff",
  armorId: null,
  shieldId: null,
  spells: [],
  xp: 0,
};

describe("featSlotsFor", () => {
  test("adds the race, class and level feats", () => {
    expect(featSlotsFor("gnome", "wizard", 1)).toBe(1);
    expect(featSlotsFor("gnome", "wizard", 2)).toBe(1);
    expect(featSlotsFor("gnome", "wizard", 3)).toBe(2);
    expect(featSlotsFor("human", "fighter", 1)).toBe(3);
    expect(featSlotsFor("human", "fighter", 2)).toBe(4);
    expect(featSlotsFor("human", "fighter", 3)).toBe(5);
    expect(featSlotsFor("gnome", "wizard", 5)).toBe(3);
    expect(featSlotsFor("human", "fighter", 20)).toBe(19);
  });
});

describe("replaceFeats", () => {
  test("swaps a wrong feat and leaves the rest of the sheet alone", () => {
    const result = replaceFeats(wizard, { feats: ["dodge"] });
    expect(result).toEqual({
      ok: true,
      build: { ...wizard, feats: ["dodge"], weaponFocusId: undefined, spellFocusSchool: undefined, skillFocusId: undefined },
    });
  });

  test("fills the slot earned at third level", () => {
    const veteran = { ...wizard, level: 3 };
    expect(replaceFeats(veteran, { feats: ["toughness"] }).ok).toBe(false);
    expect(replaceFeats(veteran, { feats: ["toughness", "dodge"] }).ok).toBe(true);
  });

  test("rejects extra, repeated and unknown feats", () => {
    const veteran = { ...wizard, level: 3 };
    expect(replaceFeats(wizard, { feats: ["toughness", "dodge"] }).ok).toBe(false);
    expect(replaceFeats(veteran, { feats: ["dodge", "dodge"] }).ok).toBe(false);
    expect(replaceFeats(wizard, { feats: ["blessed"] }).ok).toBe(false);
  });

  test("rejects a new feat that still has no effect, but keeps one already owned", () => {
    expect(replaceFeats(wizard, { feats: ["run"] }).ok).toBe(false);
    const kept = { ...wizard, feats: ["run"] };
    expect(replaceFeats(kept, { feats: ["run"] }).ok).toBe(true);
  });

  test("ties weapon focus to the chosen weapon", () => {
    const adept = { ...wizard, level: 2 };
    const result = replaceFeats(adept, { feats: ["weapon-focus"], weaponFocusId: "dagger" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(focusedWeaponId(result.build)).toBe("dagger");
  });

  test("requires a weapon the class can use for weapon focus", () => {
    const adept = { ...wizard, level: 2 };
    expect(replaceFeats(adept, { feats: ["weapon-focus"] }).ok).toBe(false);
    expect(replaceFeats(adept, { feats: ["weapon-focus"], weaponFocusId: "longsword" }).ok).toBe(false);
    expect(focusWeaponsFor("wizard").every((weapon) => weapon.proficiency === "simple")).toBe(true);
  });

  test("clears the focused weapon when the feat leaves", () => {
    const focused = { ...wizard, level: 2, feats: ["weapon-focus"], weaponFocusId: "dagger" };
    const result = replaceFeats(focused, { feats: ["dodge"] });
    expect(result.ok && result.build.weaponFocusId).toBeUndefined();
  });

  test("rejects a feat whose prerequisites are missing", () => {
    const veteran = { ...wizard, level: 3 };
    expect(replaceFeats(veteran, { feats: ["weapon-focus", "toughness"] }).ok).toBe(false);
    expect(
      replaceFeats(
        { ...veteran, level: 2, feats: ["toughness"] },
        { feats: ["weapon-focus"], weaponFocusId: "quarterstaff" },
      ).ok,
    ).toBe(true);
    const clumsy = { ...wizard, baseScores: { ...wizard.baseScores, dex: 12, int: 16 } };
    expect(replaceFeats(clumsy, { feats: ["dodge"] }).ok).toBe(false);
  });

  test("lets Vitalidade fill more than one slot", () => {
    const fighter: CharacterBuild = {
      ...wizard,
      name: "Bruenor",
      raceId: "human",
      classId: "fighter",
      baseScores: { str: 15, dex: 13, con: 14, int: 10, wis: 12, cha: 8 },
      weaponId: "longsword",
    };
    expect(replaceFeats(fighter, { feats: ["toughness", "toughness", "dodge"] }).ok).toBe(true);
  });

  test("requires the school and the skill chosen with the matching feat", () => {
    const mage = { ...wizard, feats: ["spell-focus"] };
    expect(replaceFeats(mage, { feats: ["spell-focus"] }).ok).toBe(false);
    expect(replaceFeats(mage, { feats: ["spell-focus"], spellFocusSchool: "evocation" }).ok).toBe(true);
    expect(replaceFeats(wizard, { feats: ["skill-focus"] }).ok).toBe(false);
    expect(replaceFeats(wizard, { feats: ["skill-focus"], skillFocusId: "climb" }).ok).toBe(true);
  });
});
