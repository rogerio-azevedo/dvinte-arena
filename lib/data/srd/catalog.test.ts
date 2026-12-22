import { describe, expect, test } from "vitest";
import { getMonster, MONSTERS } from "./monsters";
import { listMonsterCatalog } from "./catalog";
import { miniSpec } from "@/lib/minis/manifest";
import { KAYKIT_GENERIC_ENEMY } from "@/lib/minis/kaykit";

describe("SRD monster catalog", () => {
  test("loads the complete core SRD roster", () => {
    expect(MONSTERS.length).toBeGreaterThan(400);
    expect(getMonster("goblin").name).toMatch(/goblin/i);
    expect(getMonster("troll").cr).toBe(5);
    expect(getMonster("red-dragon-young").size).toBe("large");
  });

  test("keeps the original arena ids", () => {
    expect(getMonster("owlbear").hp).toBeGreaterThan(40);
    expect(getMonster("dire-rat").size).toBe("small");
    expect(getMonster("skeleton").undead).toBe(true);
  });

  test("shows monster names in portuguese without changing ids", () => {
    expect(getMonster("troglodyte").id).toBe("troglodyte");
    expect(getMonster("troglodyte").name).toBe("Troglodita");
    expect(getMonster("owlbear").name).toBe("Urso-coruja");
    expect(getMonster("red-dragon-young").id).toBe("red-dragon-young");
    expect(getMonster("red-dragon-young").name).toBe("Dragão vermelho jovem");
    expect(getMonster("air-elemental-elder").name).toBe("Elemental do ar ancião");
    expect(getMonster("goblin-1st-level-warrior").id).toBe("goblin-1st-level-warrior");
    expect(getMonster("goblin-1st-level-warrior").name).toBe("Goblin guerreiro de 1º nível");
    expect(getMonster("goblin").name).toMatch(/goblin/i);
    expect(getMonster("dire-rat").name).toBe("Rato atroz");
    expect(getMonster("dire-wolf").name).toBe("Lobo atroz");
    expect(getMonster("ghoul").name).toBe("Carniçal");
    expect(getMonster("skeleton").name).toBe("Esqueleto humano");
    expect(getMonster("human-warrior-skeleton").name).toBe("Esqueleto de guerreiro humano");
    expect(getMonster("zombie").name).toBe("Zumbi humano");
  });

  test("lists integrated custom tokens as unique and unmapped monsters as generic skeleton", () => {
    const catalog = listMonsterCatalog();
    expect(catalog.length).toBeGreaterThan(400);
    expect(catalog.every((entry) => entry.token !== "missing")).toBe(true);
    expect(catalog.find((entry) => entry.id === "wolf")?.token).toBe("unique");
    expect(catalog.find((entry) => entry.id === "goblin-1st-level-warrior")?.token).toBe("unique");
    expect(catalog.find((entry) => entry.id === "kobold-1st-level-warrior")?.token).toBe("unique");
    expect(catalog.find((entry) => entry.id === "orc-1st-level-warrior")?.token).toBe("unique");
    expect(catalog.find((entry) => entry.id === "dire-bat")?.token).toBe("unique");
    expect(catalog.find((entry) => entry.id === "ogre")?.token).toBe("unique");
    expect(catalog.find((entry) => entry.id === "troll")?.token).toBe("generic");
    expect(new Set(catalog.map((entry) => entry.id)).size).toBe(catalog.length);
    expect(miniSpec("troll")?.url).toBe(KAYKIT_GENERIC_ENEMY);
    expect(catalog.some((entry) => entry.cr >= 8)).toBe(true);
  });
});
