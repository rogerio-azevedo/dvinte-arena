import { describe, expect, test } from "vitest";
import {
  resolveCombatMusicTrack,
  type PublicMusicCombatantInfo,
} from "./music-context-map";

function hero(level = 3): PublicMusicCombatantInfo {
  return {
    id: "hero-1",
    name: "Aldric",
    team: "party",
    hp: 30,
    size: "medium",
    cr: level,
    level,
    kind: "pc",
  };
}

function monster(
  overrides: Partial<PublicMusicCombatantInfo> = {},
): PublicMusicCombatantInfo {
  return {
    id: "mob-1",
    name: "Goblin Batedor",
    team: "monsters",
    hp: 10,
    size: "small",
    cr: 1,
    level: 1,
    kind: "monster",
    ...overrides,
  };
}

describe("music-context-map (deterministic, public-only)", () => {
  test("returns silence (null) outside active combat or during post-combat exploration", () => {
    expect(
      resolveCombatMusicTrack({
        inCombat: false,
        scenePreset: "valdoria-ch12-guardian",
        publicTitle: "Chefe Final",
      }),
    ).toBeNull();

    expect(
      resolveCombatMusicTrack({
        inCombat: true,
        combatStatus: "party_won",
        scenePreset: "valdoria-ch04-skeletons",
      }),
    ).toBeNull();

    expect(
      resolveCombatMusicTrack({
        inCombat: true,
        combatStatus: "active",
        postCombatExploring: true,
        scenePreset: "valdoria-ch04-skeletons",
      }),
    ).toBeNull();
  });

  test("maps forest, road, camp ambush and unknown maps to generic neutral combat-common", () => {
    expect(
      resolveCombatMusicTrack({
        inCombat: true,
        combatStatus: "active",
        scenePreset: "valdoria-ch02-ambush",
        visibleCombatants: [hero(2), monster()],
      }),
    ).toBe("combat-common");

    expect(
      resolveCombatMusicTrack({
        inCombat: true,
        combatStatus: "active",
        scenePreset: "camp-night",
        ambientLight: "darkness",
        visibleCombatants: [hero(2), monster({ name: "Lobo" })],
      }),
    ).toBe("combat-common");

    // Unknown/blank map falls back safely to neutral combat-common
    expect(
      resolveCombatMusicTrack({
        inCombat: true,
        combatStatus: "active",
        map: { scenarioName: "Tabuleiro Sem Nome" },
        visibleCombatants: [hero(3), monster()],
      }),
    ).toBe("combat-common");
  });

  test("maps dungeon, crypt, mine, aqueduct, ruins and dark stone maps to combat-dungeon", () => {
    expect(
      resolveCombatMusicTrack({
        inCombat: true,
        combatStatus: "active",
        scenePreset: "valdoria-ch04-skeletons",
        visibleCombatants: [hero(3), monster({ name: "Esqueleto" })],
      }),
    ).toBe("combat-dungeon");

    expect(
      resolveCombatMusicTrack({
        inCombat: true,
        combatStatus: "active",
        map: { scenarioName: "Masmorra", background: "/maps/masmorra.jpg" },
        visibleCombatants: [hero(3), monster()],
      }),
    ).toBe("combat-dungeon");

    expect(
      resolveCombatMusicTrack({
        inCombat: true,
        combatStatus: "active",
        floorStyle: "stone",
        ambientLight: "dim",
        visibleCombatants: [hero(3), monster()],
      }),
    ).toBe("combat-dungeon");
  });

  test("maps public boss encounters and visible high-threat/huge bosses to combat-boss without spoiling hidden enemies", () => {
    // Hidden boss NOT present in visibleCombatants -> must NOT anticipate boss music!
    expect(
      resolveCombatMusicTrack({
        inCombat: true,
        combatStatus: "active",
        map: { scenarioName: "Cripta Silenciosa" },
        visibleCombatants: [hero(3), monster({ name: "Esqueleto Guarda", cr: 1 })],
      }),
    ).toBe("combat-dungeon");

    // Once boss becomes publicly visible -> transitions to combat-boss
    expect(
      resolveCombatMusicTrack({
        inCombat: true,
        combatStatus: "active",
        map: { scenarioName: "Cripta Silenciosa" },
        visibleCombatants: [
          hero(3),
          monster({
            id: "boss-1",
            name: "Dragão Negro Jovem",
            size: "large",
            cr: 6,
            miniId: "black-dragon",
          }),
        ],
      }),
    ).toBe("combat-boss");

    // Known story boss preset
    expect(
      resolveCombatMusicTrack({
        inCombat: true,
        combatStatus: "active",
        scenePreset: "valdoria-ch11-sineiro",
        visibleCombatants: [hero(7)],
      }),
    ).toBe("combat-boss");

    // Huge visible creature
    expect(
      resolveCombatMusicTrack({
        inCombat: true,
        combatStatus: "active",
        visibleCombatants: [hero(5), monster({ size: "huge", cr: 5 })],
      }),
    ).toBe("combat-boss");
  });

  test("respects GM public session preset allowlist during active combat", () => {
    expect(
      resolveCombatMusicTrack({
        inCombat: true,
        combatStatus: "active",
        sessionPreset: "silence",
        scenePreset: "valdoria-ch11-sineiro",
      }),
    ).toBeNull();

    expect(
      resolveCombatMusicTrack({
        inCombat: true,
        combatStatus: "active",
        sessionPreset: "combat-boss",
        scenePreset: "valdoria-ch02-ambush",
      }),
    ).toBe("combat-boss");

    expect(
      resolveCombatMusicTrack({
        inCombat: true,
        combatStatus: "active",
        sessionPreset: "combat-dungeon",
        scenePreset: "valdoria-ch02-ambush",
      }),
    ).toBe("combat-dungeon");
  });
});
