import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { CLASSES, MONSTERS } from "@/lib/data/srd";
import { KAYKIT_GENERIC_ENEMY, resolveMonsterToken } from "./kaykit";
import { baseRadius, miniSpec, sizeGridSquares, sizeScale } from "./manifest";

describe("mini manifest", () => {
  test("mapped monsters (red dragons and campaign GLBs) use their animated token and scale by sheet size", () => {
    for (const monster of MONSTERS) {
      const spec = miniSpec(monster.id);
      const custom = resolveMonsterToken(monster.id);
      if (custom) {
        expect(spec?.url).toBe(custom.url);
        expect(spec?.height).toBe(sizeScale(monster.size));
      } else {
        expect(spec?.url).toBe(KAYKIT_GENERIC_ENEMY);
      }
    }
    expect(miniSpec("red-dragon-wyrmling")?.height).toBe(sizeScale("medium"));
    expect(miniSpec("red-dragon-young")?.height).toBe(sizeScale("large"));
    expect(miniSpec("red-dragon-adult")?.height).toBe(sizeScale("huge"));
    expect(miniSpec("red-dragon-ancient")?.height).toBe(sizeScale("gargantuan"));
    expect(miniSpec("red-dragon-great-wyrm")?.height).toBe(sizeScale("colossal"));
    expect(miniSpec("wolf")?.url).toBe("/minis/tokens/monsters/lobo.glb");
    expect(miniSpec("orc-arqueiro")?.url).toBe("/minis/tokens/monsters/orc-arqueiro.glb");
  });

  test("player classes use the Solar default hero tokens while preserving KayKit and legacy tokens", () => {
    expect(miniSpec("fighter")?.url).toBe("/minis/solar/fighter-m.glb");
    expect(miniSpec("cleric")?.url).toBe("/minis/solar/cleric-m.glb");
    expect(miniSpec("rogue")?.url).toBe("/minis/solar/rogue-m.glb");
    expect(miniSpec("wizard")?.url).toBe("/minis/solar/wizard-m.glb");
    expect(miniSpec("knight")?.url).toBe(
      "/minis/KayKit_Adventurers_2.0_FREE/Characters/gltf/Knight.glb",
    );
    expect(miniSpec("ranger")?.url).toBe(
      "/minis/KayKit_Adventurers_2.0_FREE/Characters/gltf/Ranger.glb",
    );
    expect(miniSpec("mago-de-safira")?.url).toBe("/minis/tokens/heroes/mago-de-safira.glb");
    expect(miniSpec("dvinte-guerreiro")?.url).toBe("/minis/tokens/heroes/dvinte-guerreiro.glb");
    expect(miniSpec("paladin")?.url).toBe("/minis/solar/paladin-m.glb");
    expect(miniSpec("sorcerer")?.url).toBe("/minis/solar/sorcerer-m.glb");
    expect(miniSpec("barbarian")?.url).toContain("Barbarian.glb");
    expect(miniSpec("solar-barbarian-m")?.url).toBe("/minis/solar/barbarian-m.glb");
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
