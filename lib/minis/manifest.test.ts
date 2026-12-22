import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { CLASSES, MONSTERS } from "@/lib/data/srd";
import { RED_DRAGON_MONSTER_IDS } from "./kaykit";
import { baseRadius, miniSpec, sizeGridSquares, sizeScale } from "./manifest";

describe("mini manifest", () => {
  test("living red dragons use the dedicated animated dragon token and scale by sheet size", () => {
    const redIds = new Set<string>(RED_DRAGON_MONSTER_IDS);
    for (const monster of MONSTERS) {
      const spec = miniSpec(monster.id);
      if (redIds.has(monster.id)) {
        expect(spec?.url).toBe("/minis/tokens/monsters/dragao-vermelho.glb");
        expect(spec?.height).toBe(sizeScale(monster.size));
      } else {
        expect(spec?.url).toBe(
          "/minis/KayKit_Skeletons_1.1_FREE/characters/gltf/Skeleton_Minion.glb",
        );
      }
    }
    expect(miniSpec("red-dragon-wyrmling")?.height).toBe(sizeScale("medium"));
    expect(miniSpec("red-dragon-young")?.height).toBe(sizeScale("large"));
    expect(miniSpec("red-dragon-adult")?.height).toBe(sizeScale("huge"));
    expect(miniSpec("red-dragon-ancient")?.height).toBe(sizeScale("gargantuan"));
    expect(miniSpec("red-dragon-great-wyrm")?.height).toBe(sizeScale("colossal"));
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

  test("creature sizes follow D&D 3.5 progression for height, base radius, and grid squares", () => {
    const order = [
      "fine",
      "diminutive",
      "tiny",
      "small",
      "medium",
      "large",
      "huge",
      "gargantuan",
      "colossal",
    ] as const;
    for (let i = 1; i < order.length; i++) {
      expect(sizeScale(order[i])).toBeGreaterThan(sizeScale(order[i - 1]));
      expect(baseRadius(order[i])).toBeGreaterThan(baseRadius(order[i - 1]));
    }
    expect(sizeGridSquares("medium")).toBe(1);
    expect(sizeGridSquares("large")).toBe(2);
    expect(sizeGridSquares("huge")).toBe(3);
    expect(sizeGridSquares("gargantuan")).toBe(4);
    expect(sizeGridSquares("colossal")).toBe(6);
  });

  test("published red dragon GLB is self-contained with all required KayKit-modeled clips", () => {
    const glbPath = resolve("public/minis/tokens/monsters/dragao-vermelho.glb");
    const buf = readFileSync(glbPath);
    const jsonLen = buf.readUInt32LE(12);
    const doc = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8")) as {
      animations?: { name: string }[];
      nodes?: { name?: string }[];
    };
    const clipNames = (doc.animations ?? []).map((clip) => clip.name);
    expect(clipNames).toEqual(
      expect.arrayContaining([
        "Idle_A",
        "Idle_B",
        "Walking_A",
        "Running_A",
        "Dragon_Bite",
        "Dragon_Claw",
        "Dragon_Tail_Slap",
        "Dragon_Breath",
        "Hit_A",
        "Dodge_Backward",
        "Death_A",
      ]),
    );
    expect((doc.nodes ?? []).some((node) => node.name === "Spell_Origin")).toBe(true);
  });
});
