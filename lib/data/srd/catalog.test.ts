import { describe, expect, test } from "vitest";
import { getMonster, MONSTERS } from "./monsters";
import { listMonsterCatalog } from "./catalog";
import { miniSpec } from "@/lib/minis/manifest";
import { RED_DRAGON_MONSTER_IDS, KAYKIT_GENERIC_ENEMY } from "@/lib/minis/kaykit";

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

  test("marks living red dragons as unique animated tokens and keeps other monsters generic", () => {
    const catalog = listMonsterCatalog();
    const redIds = new Set<string>(RED_DRAGON_MONSTER_IDS);
    expect(catalog.length).toBeGreaterThan(400);
    const unique = catalog.filter((entry) => entry.token === "unique");
    expect(unique.map((entry) => entry.id).sort()).toEqual([...redIds].sort());
    expect(
      catalog
        .filter((entry) => !redIds.has(entry.id))
        .every((entry) => entry.token === "generic"),
    ).toBe(true);
    expect(new Set(catalog.map((entry) => entry.id)).size).toBe(catalog.length);
    expect(miniSpec("troll")?.url).toBe(KAYKIT_GENERIC_ENEMY);
    expect(miniSpec("red-dragon-adult")?.url).toBe("/minis/tokens/monsters/dragao-vermelho.glb");
    expect(catalog.some((entry) => entry.cr >= 8)).toBe(true);
  });
});
