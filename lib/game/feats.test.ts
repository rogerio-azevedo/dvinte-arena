import { describe, expect, test } from "vitest";
import { FEATS } from "@/lib/data/srd";
import type { CharacterBuild } from "@/lib/rules/types";
import { focusedWeaponId } from "./build-character";
import {
  featBlockReason,
  featSlotsFor,
  focusWeaponsFor,
  hasAnimalCompanion,
  hasTurnUndead,
  matchesFeatQuery,
  replaceFeats,
  selectableFeats,
} from "./feats";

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

  test("supports Extend Spell, Extra Turning, Persistent Spell and Divine Metamagic for a Cleric", () => {
    const cleric: CharacterBuild = {
      ...wizard,
      name: "Jozan",
      raceId: "human",
      classId: "cleric",
      level: 6,
      baseScores: { str: 12, dex: 10, con: 14, int: 10, wis: 15, cha: 14 },
      feats: ["toughness"],
      weaponId: "mace",
    };

    const available = selectableFeats({ feats: [] }).map((f) => f.id);
    expect(available).toEqual(
      expect.arrayContaining([
        "extend-spell",
        "extra-turning",
        "persistent-spell",
        "divine-metamagic",
      ]),
    );

    // Persistent Spell requires Extend Spell
    expect(featBlockReason(cleric, "persistent-spell", [])).toContain("Estender Magia");
    expect(featBlockReason(cleric, "persistent-spell", ["extend-spell"])).toBeNull();

    // Divine Metamagic requires Turn Undead and at least one metamagic feat
    expect(featBlockReason(wizard, "divine-metamagic", ["extend-spell"])).toContain("expulsar");
    expect(featBlockReason(cleric, "divine-metamagic", [])).toContain("metamágico");
    expect(
      featBlockReason(cleric, "divine-metamagic", ["extend-spell", "persistent-spell"]),
    ).toBeNull();

    // Divine Metamagic requires picking an owned metamagic feat
    expect(
      replaceFeats(cleric, {
        feats: ["extend-spell", "persistent-spell", "divine-metamagic", "extra-turning"],
      }).ok,
    ).toBe(false);
    expect(
      replaceFeats(cleric, {
        feats: ["extend-spell", "persistent-spell", "divine-metamagic", "extra-turning"],
        divineMetamagicFeatId: "quicken-spell",
      }).ok,
    ).toBe(false);

    const saved = replaceFeats(cleric, {
      feats: ["extend-spell", "persistent-spell", "divine-metamagic", "extra-turning"],
      divineMetamagicFeatId: "persistent-spell",
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.build.divineMetamagicFeatId).toBe("persistent-spell");

    // Clears divineMetamagicFeatId when Divine Metamagic is removed
    const cleared = replaceFeats(saved.build, {
      feats: ["extend-spell", "persistent-spell", "extra-turning", "extra-turning"],
    });
    expect(cleared.ok).toBe(true);
    if (!cleared.ok) return;
    expect(cleared.build.divineMetamagicFeatId).toBeUndefined();
    expect(cleared.build.feats.filter((id) => id === "extra-turning")).toHaveLength(2);
  });

  test("unlocks Turn Undead feats for Cleric 1+, Paladin 4+ and multiclass Cleric, and searches aliases", () => {
    expect(hasTurnUndead({ classId: "cleric", level: 1 })).toBe(true);
    expect(hasTurnUndead({ classId: "paladin", level: 3 })).toBe(false);
    expect(hasTurnUndead({ classId: "paladin", level: 4 })).toBe(true);
    expect(
      hasTurnUndead({
        classId: "fighter",
        level: 4,
        classes: [
          { classId: "fighter", level: 3 },
          { classId: "cleric", level: 1 },
        ],
      }),
    ).toBe(true);

    const extraTurning = FEATS.find((f) => f.id === "extra-turning")!;
    const persistent = FEATS.find((f) => f.id === "persistent-spell")!;
    const dmm = FEATS.find((f) => f.id === "divine-metamagic")!;
    const extend = FEATS.find((f) => f.id === "extend-spell")!;

    expect(matchesFeatQuery(extraTurning, "expulsao extra")).toBe(true);
    expect(matchesFeatQuery(extraTurning, "Extra Turning")).toBe(true);
    expect(matchesFeatQuery(persistent, "persist spell")).toBe(true);
    expect(matchesFeatQuery(dmm, "dmm")).toBe(true);
    expect(matchesFeatQuery(dmm, "Divine Metamagic")).toBe(true);
    expect(matchesFeatQuery(extend, "Extend Spell")).toBe(true);
  });

  test("validates Natural Bond prerequisite (Druid 1+ or Ranger 4+), rejects duplicates and non-canonical ids", () => {
    expect(hasAnimalCompanion({ classId: "druid", level: 1 })).toBe(true);
    expect(hasAnimalCompanion({ classId: "ranger", level: 3 })).toBe(false);
    expect(hasAnimalCompanion({ classId: "ranger", level: 4 })).toBe(true);
    expect(hasAnimalCompanion({ classId: "fighter", level: 10 })).toBe(false);
    expect(
      hasAnimalCompanion({
        classId: "druid",
        level: 13,
        classes: [
          { classId: "druid", level: 8 },
          { classId: "warshaper", level: 5 },
        ],
      }),
    ).toBe(true);

    const druid: CharacterBuild = {
      ...wizard,
      name: "Summit",
      raceId: "human",
      classId: "druid",
      level: 3,
      feats: ["toughness", "dodge", "iron-will"],
    };
    const ranger3: CharacterBuild = { ...druid, classId: "ranger", level: 3 };
    const ranger4: CharacterBuild = { ...druid, classId: "ranger", level: 4 };

    expect(featBlockReason(wizard, "natural-bond", [])).toContain("Companheiro Animal");
    expect(featBlockReason(ranger3, "natural-bond", [])).toContain("Companheiro Animal");
    expect(featBlockReason(druid, "natural-bond", [])).toBeNull();
    expect(featBlockReason(ranger4, "natural-bond", [])).toBeNull();

    // Aceita somente o ID canônico `natural-bond`, sem duplicar e sem aceitar aliases inventados/texto solto
    expect(replaceFeats(druid, { feats: ["natural-bond", "dodge", "iron-will"] }).ok).toBe(true);
    expect(replaceFeats(druid, { feats: ["natural-bond", "natural-bond", "dodge"] }).ok).toBe(false);
    expect(replaceFeats(druid, { feats: ["Natural Bond", "dodge", "iron-will"] }).ok).toBe(false);
    expect(replaceFeats(druid, { feats: ["vinculo-natural", "dodge", "iron-will"] }).ok).toBe(false);
    expect(replaceFeats(ranger3, { feats: ["natural-bond", "dodge", "iron-will"] }).ok).toBe(false);

    const naturalBond = FEATS.find((f) => f.id === "natural-bond")!;
    expect(matchesFeatQuery(naturalBond, "Vínculo Natural")).toBe(true);
    expect(matchesFeatQuery(naturalBond, "Natural Bond")).toBe(true);
    expect(matchesFeatQuery(naturalBond, "natural-bond")).toBe(true);
  });
});
