import { describe, expect, test } from "vitest";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { ViewerVisionProjection } from "@/lib/rules/vision";
import {
  resolveCombatMusicTrack,
  filterPublicMusicCombatants,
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

  test("restricted music does not announce hidden boss from asset preset, title or private ND", () => {
    const input = { inCombat: true, restrictedVisibility: true, scenePreset: "valdoria-ch11-sineiro",
      publicTitle: "Chefe Final", map: { scenarioName: "Coroa Quebrada" } };
    expect(resolveCombatMusicTrack({ ...input, visibleCombatants: [hero(3)] })).toBe("combat-common");
    expect(resolveCombatMusicTrack({ ...input, visibleCombatants: [hero(3), monster({ cr: 18 })] })).toBe("combat-common");
    expect(resolveCombatMusicTrack({ ...input, visibleCombatants: [hero(3), monster({ size: "huge" })] })).toBe("combat-boss");
    expect(resolveCombatMusicTrack({ ...input, sessionPreset: "combat-boss", visibleCombatants: [hero(3)] })).toBe("combat-boss");
  });

  test("filters manual secrets, unseen geometry, stealth and invisibility before musical classification", () => {
    const unit = (id: string, x: number, team: "party" | "monsters" = "monsters") => makeCombatant({
      id, name: id, team, position: { x, y: 0 },
      hp: 10, bab: 1, abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, attacks: [],
    });
    const party = unit("party", 0, "party"), obvious = unit("visible", 1), secret = unit("manual", 2);
    const dark = unit("dark", 3), stealth = unit("stealth", 4), invis = unit("invisible", 5);
    invis.activeEffects = [{ id: "invis", effectSpecId: "spell:invisibility", appliedRound: 1, conditions: [], remainingRounds: 3 }];
    const vision = { enabled: true, width: 6, height: 1, cells: [4, 4, 4, 0, 4, 4] } as unknown as ViewerVisionProjection;
    const visible = filterPublicMusicCombatants([party, obvious, secret, dark, stealth, invis], "party", vision,
      new Set(["manual"]), { stealth: { hideTotal: 30 } });
    expect(visible.map(c => c.id)).toEqual(["party", "visible"]);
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
