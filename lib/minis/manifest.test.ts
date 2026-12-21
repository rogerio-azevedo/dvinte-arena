import { describe, expect, test } from "vitest";
import { CLASSES, MONSTERS } from "@/lib/data/srd";
import { baseRadius, miniSpec, sizeScale } from "./manifest";

describe("mini manifest", () => {
  test("every monster uses the generic KayKit skeleton", () => {
    for (const monster of MONSTERS) {
      expect(miniSpec(monster.id)?.url).toBe(
        "/minis/KayKit_Skeletons_1.1_FREE/characters/gltf/Skeleton_Minion.glb",
      );
    }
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
