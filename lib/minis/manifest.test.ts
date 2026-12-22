import { describe, expect, test } from "vitest";
import { CLASSES, MONSTERS } from "@/lib/data/srd";
import { KAYKIT_GENERIC_ENEMY, resolveMonsterToken } from "./kaykit";
import { baseRadius, miniSpec, sizeScale } from "./manifest";

describe("mini manifest", () => {
  test("mapped monsters resolve to their custom GLB and unmapped monsters use the generic KayKit skeleton", () => {
    for (const monster of MONSTERS) {
      const custom = resolveMonsterToken(monster.id);
      if (custom) {
        expect(miniSpec(monster.id)?.url).toBe(custom.url);
      } else {
        expect(miniSpec(monster.id)?.url).toBe(KAYKIT_GENERIC_ENEMY);
      }
    }
    expect(miniSpec("wolf")?.url).toBe("/minis/tokens/monsters/lobo.glb");
    expect(miniSpec("orc-arqueiro")?.url).toBe("/minis/tokens/monsters/orc-arqueiro.glb");
  });

  test("player classes use the default hero tokens", () => {
    expect(miniSpec("fighter")?.url).toBe("/minis/tokens/heroes/dvinte-guerreiro.glb");
    expect(miniSpec("cleric")?.url).toBe("/minis/tokens/heroes/dvinte-clerigo.glb");
    expect(miniSpec("rogue")?.url).toBe("/minis/tokens/heroes/dvinte-ladino.glb");
    expect(miniSpec("wizard")?.url).toBe("/minis/tokens/heroes/dvinte-mago.glb");
    expect(miniSpec("knight")?.url).toBe(
      "/minis/KayKit_Adventurers_2.0_FREE/Characters/gltf/Knight.glb",
    );
    expect(miniSpec("ranger")?.url).toBe(
      "/minis/KayKit_Adventurers_2.0_FREE/Characters/gltf/Ranger.glb",
    );
    expect(miniSpec("mago-de-safira")?.url).toBe("/minis/tokens/heroes/mago-de-safira.glb");
    expect(miniSpec("paladin")?.url).toContain("Knight.glb");
    expect(miniSpec("sorcerer")?.url).toContain("Mage.glb");
    expect(miniSpec("barbarian")?.url).toContain("Barbarian.glb");
    for (const cls of CLASSES) {
      expect(miniSpec(cls.id)?.url).toBeTruthy();
    }
  });

  test("unknown or missing ids have no entry", () => {
    expect(miniSpec("dragon")).toBeNull();
    expect(miniSpec(undefined)).toBeNull();
  });

  test("larger creatures get bigger minis and bases", () => {
    expect(sizeScale("large")).toBeGreaterThan(sizeScale("medium"));
    expect(sizeScale("small")).toBeLessThan(sizeScale("medium"));
    expect(baseRadius("large")).toBeGreaterThan(baseRadius("medium"));
  });
});
