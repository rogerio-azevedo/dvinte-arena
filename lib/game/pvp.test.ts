import { describe, test, expect } from "vitest";
import { applyPlayerAction } from "./arena-session";
import { generateCharacter } from "./generate-character";
import { currentActor } from "@/lib/rules/combat/engine";
import { validTeams, shuffleTeams, startPvpCombat } from "./pvp";

describe("PvP humano", () => {
  test.each([2, 4, 6])("balanceia %s heróis e preserva donos em ambos os times", (count) => {
    const builds = Array.from({length: count}, (_, i) => ({
      ...generateCharacter({ classId: "fighter", level: 1, seed: i + 1 }),
      id: "hero" + i, ownerId: "owner" + i,
    }));
    const players = builds.map((b, i) => ({id: b.ownerId, level: i + 1}));
    const ids = players.map(p => p.id);
    const teams = shuffleTeams(players, true, () => .4);
    expect(validTeams(ids, teams)).toBe(true);
    expect(validTeams(ids, {...teams, stranger: "vermelho"})).toBe(false);
    const diff = Math.abs(players.reduce((s, p) => s + (teams[p.id] === "azul" ? p.level : -p.level), 0));
    expect(diff).toBeLessThanOrEqual(1);
    let combat = startPvpCombat(builds, teams, 1089);
    expect(new Set(combat.combatants.map(u => u.ownerId))).toEqual(new Set(ids));
    const seen = new Set<string>();
    for (let i = 0; i < count; i++) {
      const actor = currentActor(combat);
      seen.add(actor.ownerId!);
      combat = applyPlayerAction(combat, { type: "end-turn", actorId: actor.id }, { autoMonsters: false });
    }
    expect(combat.round).toBe(2);
    expect(seen).toEqual(new Set(ids));
  });

  test("não inicia tamanhos desiguais ou incompletos", () => {
    expect(validTeams(["x", "y"], {x:"azul",y:"azul"})).toBe(false);
    expect(() => shuffleTeams([], false)).toThrow(/2, 4 ou 6/);
  });
});
