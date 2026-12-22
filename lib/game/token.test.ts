import { describe, expect, test } from "vitest";
import { replaceToken } from "./token";
import type { CharacterBuild } from "@/lib/rules/types";

const hero: CharacterBuild = {
  id: "hero-1",
  name: "Mira",
  raceId: "human",
  classId: "fighter",
  level: 4,
  alignment: "CB",
  baseScores: { str: 16, dex: 13, con: 14, int: 10, wis: 12, cha: 8 },
  skillRanks: { climb: 7 },
  feats: ["dodge", "toughness"],
  weaponId: "quarterstaff",
  armorId: "half-plate",
  shieldId: null,
  spells: [],
  xp: 6000,
  tokenId: "dvinte-guerreiro",
};

describe("replaceToken", () => {
  test("updates tokenId when given a valid hero token", () => {
    const result = replaceToken(hero, "solar-fighter-f");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.build.tokenId).toBe("solar-fighter-f");
      expect(result.build.name).toBe("Mira");
      expect(result.build.weaponId).toBe("quarterstaff");
    }
  });

  test("rejects unknown or monster token ids", () => {
    expect(replaceToken(hero, "dragao-vermelho")).toEqual({
      ok: false,
      error: "Escolha um token válido.",
    });
    expect(replaceToken(hero, "")).toEqual({
      ok: false,
      error: "Escolha um token válido.",
    });
  });
});
