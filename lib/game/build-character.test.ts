import { describe, expect, test } from "vitest";
import { combatantFromBuild, summarizeBuild, validateBuild } from "./build-character";
import type { CharacterBuild } from "@/lib/rules/types";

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
};

describe("validateBuild", () => {
  test("accepts a legal 25-point fighter", () => {
    expect(validateBuild(fighter)).toEqual([]);
  });

  test("rejects incomplete point buy", () => {
    const bad = { ...fighter, baseScores: { ...fighter.baseScores, str: 8 } };
    expect(validateBuild(bad).length).toBeGreaterThan(0);
  });

  test("rejects an unknown token", () => {
    expect(validateBuild({ ...fighter, tokenId: "dragon" })).toContain("Escolha um token válido.");
  });

  test("accepts a known token", () => {
    expect(validateBuild({ ...fighter, tokenId: "ranger" })).toEqual([]);
  });
});

describe("summarizeBuild", () => {
  test("dwarf fighter gets Con +2 and chainmail AC", () => {
    const summary = summarizeBuild(fighter);
    expect(summary.scores.con).toBe(16);
    expect(summary.hp).toBeGreaterThanOrEqual(13);
    expect(summary.ac).toBeGreaterThanOrEqual(17);
  });
});

describe("combatantFromBuild", () => {
  test("creates a party token with the chosen weapon", () => {
    const token = combatantFromBuild(fighter, { x: 1, y: 1 });
    expect(token.team).toBe("party");
    expect(token.attacks[0].id).toBe("battleaxe");
    expect(token.maxHp).toBe(token.hp);
  });

  test("uses the class default token when none is chosen", () => {
    const token = combatantFromBuild(fighter, { x: 1, y: 1 });
    expect(token.miniId).toBe("dvinte-guerreiro");
  });

  test("uses the chosen token", () => {
    const token = combatantFromBuild({ ...fighter, tokenId: "ranger" }, { x: 1, y: 1 });
    expect(token.miniId).toBe("ranger");
  });

  test("a human in medium armor moves 20 ft", () => {
    const token = combatantFromBuild(
      { ...fighter, raceId: "human", armorId: "chainmail" },
      { x: 1, y: 1 },
    );
    expect(token.speed).toBe(20);
  });

  test("a human in light armor keeps 30 ft", () => {
    const token = combatantFromBuild(
      { ...fighter, raceId: "human", armorId: "leather" },
      { x: 1, y: 1 },
    );
    expect(token.speed).toBe(30);
  });

  test("a dwarf in heavy armor keeps 20 ft", () => {
    const token = combatantFromBuild(
      { ...fighter, raceId: "dwarf", armorId: "full-plate" },
      { x: 1, y: 1 },
    );
    expect(token.speed).toBe(20);
  });

  test("a halfling in medium armor moves 15 ft", () => {
    const token = combatantFromBuild(
      { ...fighter, raceId: "halfling", armorId: "chainmail" },
      { x: 1, y: 1 },
    );
    expect(token.speed).toBe(15);
  });
});
