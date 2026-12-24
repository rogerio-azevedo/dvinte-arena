import { describe, expect, test } from "vitest";
import type { CharacterBuild } from "@/lib/rules/types";
import {
  alignmentRestrictionForBuild,
  allowedAlignmentsForClass,
  baseClassAlignmentError,
  replaceAlignment,
} from "./alignment";

const baseCleric: CharacterBuild = {
  id: "cleric-align",
  name: "Solarius",
  raceId: "human",
  classId: "cleric",
  level: 6,
  alignment: "LB",
  baseScores: { str: 12, dex: 10, con: 14, int: 10, wis: 15, cha: 14 },
  skillRanks: { heal: 5, "knowledge-religion": 9 },
  feats: ["extra-turning"],
  weaponId: "mace",
  armorId: "chain-shirt",
  shieldId: "light-shield",
  spells: [],
  xp: 15000,
};

describe("alignment editing and restrictions", () => {
  test("allows Clerics and Fighters to switch freely to any of the 9 alignments", () => {
    const switched = replaceAlignment(baseCleric, "NB");
    expect(switched.ok).toBe(true);
    if (switched.ok) {
      expect(switched.build.alignment).toBe("NB");
    }

    const evilSwitch = replaceAlignment(baseCleric, "CM");
    expect(evilSwitch.ok).toBe(true);
    if (evilSwitch.ok) {
      expect(evilSwitch.build.alignment).toBe("CM");
    }
  });

  test("rejects unknown alignment values", () => {
    const invalid = replaceAlignment(baseCleric, "XX");
    expect(invalid.ok).toBe(false);
  });

  test("enforces base class alignment restrictions for Paladin, Barbarian, Bard, Monk, and Druid", () => {
    expect(baseClassAlignmentError("paladin", "NB")).toContain("Paladino");
    expect(baseClassAlignmentError("barbarian", "LN")).toContain("Bárbaro");
    expect(baseClassAlignmentError("bard", "LB")).toContain("Bardo");
    expect(baseClassAlignmentError("monk", "NB")).toContain("Monge");
    expect(baseClassAlignmentError("druid", "LB")).toContain("Druida");

    expect(allowedAlignmentsForClass("monk").map((a) => a.id)).toEqual(["LB", "LN", "LM"]);
    expect(allowedAlignmentsForClass("druid").map((a) => a.id)).toEqual([
      "NB",
      "LN",
      "N",
      "CN",
      "NM",
    ]);
    expect(allowedAlignmentsForClass("bard").map((a) => a.id)).toEqual([
      "NB",
      "CB",
      "N",
      "CN",
      "NM",
      "CM",
    ]);
  });

  test("enforces active prestige class alignment rules across multiclass builds", () => {
    const radiantServant: CharacterBuild = {
      ...baseCleric,
      alignment: "NB",
      level: 7,
      domains: ["domain:sun", "domain:healing"],
      classes: [
        { classId: "cleric", level: 6 },
        { classId: "radiant-servant-of-pelor", level: 1 },
      ],
    };

    expect(alignmentRestrictionForBuild(radiantServant, "NB")).toBeNull();
    const blocked = replaceAlignment(radiantServant, "LB");
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error).toContain("Servo Radiante de Pelor");
    }

    const inquisitor: CharacterBuild = {
      ...baseCleric,
      alignment: "LB",
      level: 5,
      classes: [
        { classId: "cleric", level: 4 },
        { classId: "church-inquisitor", level: 1 },
      ],
    };
    expect(replaceAlignment(inquisitor, "LN").ok).toBe(true);
    expect(replaceAlignment(inquisitor, "NB").ok).toBe(false);
  });

  test("enforces Cleric deity one-step alignment rules and alignment domains when deityId is set", () => {
    const pelorCleric: CharacterBuild = {
      ...baseCleric,
      alignment: "NB",
      deityId: "pelor",
      domains: ["domain:sun", "domain:healing"],
    };
    expect(replaceAlignment(pelorCleric, "LB").ok).toBe(true);
    expect(replaceAlignment(pelorCleric, "CB").ok).toBe(true);
    expect(replaceAlignment(pelorCleric, "N").ok).toBe(false);
    expect(replaceAlignment(pelorCleric, "LM").ok).toBe(false);

    const cuthbertCleric: CharacterBuild = {
      ...baseCleric,
      alignment: "LN",
      deityId: "st-cuthbert",
      domains: ["domain:law", "domain:protection"],
    };
    expect(replaceAlignment(cuthbertCleric, "LB").ok).toBe(true);
    expect(replaceAlignment(cuthbertCleric, "LM").ok).toBe(false);

    // Alignment domain blocks switching away from its component
    const heironeousGood: CharacterBuild = {
      ...baseCleric,
      alignment: "LB",
      deityId: "heironeous",
      domains: ["domain:good", "domain:war"],
    };
    const blockedGood = replaceAlignment(heironeousGood, "LN");
    expect(blockedGood.ok).toBe(false);
    if (!blockedGood.ok) {
      expect(blockedGood.error).toContain("Domínio do Bem");
    }
  });
});
