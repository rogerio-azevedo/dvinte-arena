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

  test("player classes use the KayKit adventurers", () => {
    expect(miniSpec("fighter")?.url).toBe(
      "/minis/KayKit_Adventurers_2.0_FREE/Characters/gltf/Knight.glb",
    );
    expect(miniSpec("cleric")?.url).toBe(
      "/minis/KayKit_Adventurers_2.0_FREE/Characters/gltf/Knight.glb",
    );
    expect(miniSpec("rogue")?.url).toBe(
      "/minis/KayKit_Adventurers_2.0_FREE/Characters/gltf/Rogue_Hooded.glb",
    );
    expect(miniSpec("wizard")?.url).toBe(
      "/minis/KayKit_Adventurers_2.0_FREE/Characters/gltf/Mage.glb",
    );
    for (const cls of CLASSES) {
      expect(miniSpec(cls.id)?.url).toContain("/KayKit_Adventurers_2.0_FREE/");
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
