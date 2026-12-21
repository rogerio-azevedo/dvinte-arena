import { describe, expect, test } from "vitest";
import { CLASSES, MONSTERS } from "@/lib/data/srd";
import { baseRadius, miniSpec, sizeScale } from "./manifest";

describe("mini manifest", () => {
  test("every monster and class has a miniature entry", () => {
    for (const monster of MONSTERS) {
      expect(miniSpec(monster.id)?.url).toBe(`/minis/${monster.id}.glb`);
    }
    for (const cls of CLASSES) {
      expect(miniSpec(cls.id)?.url).toBe(`/minis/${cls.id}.glb`);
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
