import { describe, expect, test } from "vitest";
import { CLASSES, FEATS, SKILLS, getClass } from "@/lib/data/srd";
import { buildPilotRoster } from "@/lib/campaign/party";
import type { CharacterBuild } from "@/lib/rules/types";
import { summarizeBuild, validateBuild } from "./build-character";
import { replaceFeats } from "./feats";
import { generateCharacter } from "./generate-character";

const baseRogue: CharacterBuild = {
  id: "hero-social-test",
  name: "Milo",
  raceId: "halfling",
  classId: "rogue",
  level: 3,
  alignment: "NB",
  baseScores: { str: 8, dex: 15, con: 12, int: 14, wis: 10, cha: 13 },
  skillRanks: { bluff: 4, diplomacy: 3, search: 6, spot: 5, listen: 5, "sense-motive": 2 },
  feats: ["persuasive", "negotiator"],
  weaponId: "dagger",
  armorId: "studded-leather",
  shieldId: null,
  spells: [],
  xp: 3000,
};

describe("Social skills (Blefar & Sentir Motivação) and real sheet bonuses", () => {
  test("SKILLS catalog includes bluff (CHA) and sense-motive (WIS) with canonical D&D 3.5 class skills", () => {
    const bluff = SKILLS.find((s) => s.id === "bluff");
    const senseMotive = SKILLS.find((s) => s.id === "sense-motive");
    expect(bluff).toEqual({ id: "bluff", name: "Blefar", ability: "cha", armorCheck: 0 });
    expect(senseMotive).toEqual({
      id: "sense-motive",
      name: "Sentir Motivação",
      ability: "wis",
      armorCheck: 0,
    });

    expect(getClass("rogue").classSkills).toContain("bluff");
    expect(getClass("rogue").classSkills).toContain("sense-motive");
    expect(getClass("sorcerer").classSkills).toContain("bluff");
    expect(getClass("sorcerer").classSkills).not.toContain("sense-motive");
    expect(getClass("paladin").classSkills).toContain("sense-motive");
    expect(getClass("paladin").classSkills).not.toContain("bluff");

    for (const id of ["fighter", "cleric", "wizard", "ranger", "barbarian"]) {
      expect(getClass(id).classSkills).not.toContain("bluff");
      expect(getClass(id).classSkills).not.toContain("sense-motive");
    }
  });

  test("Persuasivo, Negociador, Investigador, Prontidão, Dedos Lépidos and Foco em Perícia compute exact bonuses without double counting", () => {
    expect(FEATS.find((f) => f.id === "persuasive")?.skillBonus).toEqual({
      skills: ["bluff", "intimidate"],
      amount: 2,
    });
    expect(FEATS.find((f) => f.id === "negotiator")?.skillBonus).toEqual({
      skills: ["diplomacy", "sense-motive"],
      amount: 2,
    });

    expect(validateBuild(baseRogue)).toEqual([]);
    const summary = summarizeBuild(baseRogue);
    const skill = (id: string) => summary.skills.find((s) => s.id === id)!;

    // CHA 13 (+1), bluff ranks 4, persuasive +2 => +7
    expect(skill("bluff").total).toBe(7);
    expect(skill("bluff").classSkill).toBe(true);
    expect(skill("bluff").parts.find((p) => p.label === "talento")?.value).toBe(2);

    // CHA 13 (+1), intimidate ranks 0, persuasive +2 => +3
    expect(skill("intimidate").total).toBe(3);

    // CHA 13 (+1), diplomacy ranks 3, negotiator +2 => +6
    expect(skill("diplomacy").total).toBe(6);

    // WIS 10 (+0), sense-motive ranks 2, negotiator +2 => +4
    expect(skill("sense-motive").total).toBe(4);
    expect(skill("sense-motive").classSkill).toBe(true);

    // Skill Focus on bluff stacks cleanly (+3) with Persuasive (+2) => +5 feat total, +10 total
    const focused = {
      ...baseRogue,
      feats: ["persuasive", "skill-focus"],
      skillFocusId: "bluff",
    };
    expect(
      replaceFeats(focused, { feats: ["persuasive", "skill-focus"], skillFocusId: "bluff" }).ok,
    ).toBe(true);
    expect(
      replaceFeats(focused, { feats: ["negotiator", "skill-focus"], skillFocusId: "sense-motive" })
        .ok,
    ).toBe(true);
    const focusedSummary = summarizeBuild(focused);
    const focusedBluff = focusedSummary.skills.find((s) => s.id === "bluff")!;
    expect(focusedBluff.parts.find((p) => p.label === "talento")?.value).toBe(5);
    expect(focusedBluff.total).toBe(10);

    // Investigator (+2 search), Alertness (+2 spot/listen), Nimble Fingers (+2 disable-device/open-lock)
    const explorer: CharacterBuild = {
      ...baseRogue,
      raceId: "elf",
      level: 6,
      feats: ["investigator", "alertness", "nimble-fingers"],
      skillRanks: { search: 4, spot: 2, listen: 2, "disable-device": 3, "open-lock": 3 },
    };
    const expSummary = summarizeBuild(explorer);
    const expSkill = (id: string) => expSummary.skills.find((s) => s.id === id)!;
    // Elf: +2 search/spot/listen, +2 DEX (15+2=17 -> +3), INT 14 (+2), WIS 10 (+0)
    expect(expSkill("search").total).toBe(4 + 2 + 2 + 2); // ranks + INT + elf + investigator = 10
    expect(expSkill("spot").total).toBe(2 + 0 + 2 + 2); // ranks + WIS + elf + alertness = 6
    expect(expSkill("listen").total).toBe(2 + 0 + 2 + 2); // 6
    expect(expSkill("disable-device").total).toBe(3 + 2 + 2); // ranks + INT + nimble-fingers = 7
    expect(expSkill("open-lock").total).toBe(3 + 3 + 2); // ranks + DEX + nimble-fingers = 8
  });

  test("preserves existing pilot presets and legacy generator seeds without injecting unrequested bluff ranks", () => {
    const roster = buildPilotRoster(1);
    expect(roster).toHaveLength(6);
    for (const hero of roster) {
      expect(validateBuild(hero)).toEqual([]);
      expect(hero.skillRanks.bluff ?? 0).toBe(0);
      expect(hero.skillRanks["sense-motive"] ?? 0).toBe(0);
      const summary = summarizeBuild(hero);
      const bluff = summary.skills.find((s) => s.id === "bluff")!;
      expect(bluff.ranks).toBe(0);
      expect(bluff.total).toBe(bluff.parts.reduce((acc, part) => acc + part.value, 0));
    }

    // Opt-in extended generation works cleanly for every class when requested explicitly
    for (const cls of CLASSES) {
      const extended = generateCharacter({
        classId: cls.id,
        level: 3,
        seed: 77,
        includeExtendedSkills: true,
      });
      expect(validateBuild(extended)).toEqual([]);
    }
  });
});
