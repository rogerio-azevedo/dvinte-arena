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

  test("lists every monster with skeleton token status", () => {
    const catalog = listMonsterCatalog();
    expect(catalog.length).toBeGreaterThan(400);
    expect(catalog.every((entry) => entry.token === "generic")).toBe(true);
    expect(new Set(catalog.map((entry) => entry.id)).size).toBe(catalog.length);
    expect(miniSpec("troll")?.url).toBe(KAYKIT_GENERIC_ENEMY);
    expect(catalog.some((entry) => entry.cr >= 8)).toBe(true);
  });
});
