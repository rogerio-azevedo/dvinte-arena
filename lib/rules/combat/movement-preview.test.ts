import { describe, expect, test } from "vitest";
import {
  applyAction,
  currentActor,
  getLegalActions,
  getMoveRouteIndex,
  previewMoveTo,
  startCombat,
} from "./engine";
import { makeCombatant } from "./factory";
import type { ArenaMap, AttackProfile, CombatState, TerrainLayout } from "../types";

const openMap: ArenaMap = { width: 12, height: 12, walls: [] };

const sword: AttackProfile = {
  id: "longsword",
  name: "Espada longa",
  kind: "melee",
  damage: "1d8",
  damageType: "slashing",
  critRange: 19,
  critMultiplier: 2,
  rangeIncrement: 0,
  reachFeet: 5,
  attackBonus: 2,
  damageBonus: 2,
};

function setupPartyTurn(
  heroPos: { x: number; y: number },
  monsters: { id: string; name: string; pos: { x: number; y: number }; reachFeet?: number; flatFooted?: boolean; aooRemaining?: number }[],
  opts: { map?: ArenaMap; speed?: number } = {},
): CombatState {
  const hero = makeCombatant({
    id: "pc-1",
    name: "Ulka",
    team: "party",
    position: heroPos,
    abilities: { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 10 },
    hp: 31,
    bab: 3,
    speed: opts.speed ?? 30,
    attacks: [sword],
  });
  const foes = monsters.map((m) =>
    makeCombatant({
      id: m.id,
      name: m.name,
      team: "monsters",
      kind: "monster",
      position: m.pos,
      abilities: { str: 12, dex: 12, con: 12, int: 10, wis: 10, cha: 8 },
      hp: 15,
      bab: 1,
      reachFeet: m.reachFeet ?? 5,
      attacks: [{ ...sword, id: `club-${m.id}`, name: "Lança", attackBonus: 1 }],
    }),
  );

  const state = startCombat({
    seed: 11,
    party: [hero],
    monsters: foes,
    map: opts.map ?? openMap,
    rulesVersion: "tactics-v2",
  });
  state.initiative = [
    { id: "pc-1", total: 25, dex: 14 },
    ...foes.map((f, idx) => ({ id: f.id, total: 10 - idx, dex: 12 })),
  ];
  state.turnIndex = 0;
  for (const c of state.combatants) {
    c.flatFooted = false;
  }
  for (const m of monsters) {
    const foe = state.combatants.find((c) => c.id === m.id)!;
    if (m.flatFooted !== undefined) foe.flatFooted = m.flatFooted;
    if (m.aooRemaining !== undefined) foe.aooRemaining = m.aooRemaining;
  }
  return state;
}

describe("AoO-aware pathfinding and movement preview", () => {
  test("suggests a safe detour around a threatened area while exposing the shorter risky direct shortcut", () => {
    // Hero at (2,4), Kobold at (4,5) threatens x=3..5, y=4..6.
    // Going to (6,4) with standard 30 ft speed:
    // - Direct shortcut goes straight across y=4 (20 ft, provokes 1 AoO leaving 5,4).
    // - Safe detour arches through y=3 (25 ft, 0 AoO, within 30 ft).
    const state = setupPartyTurn({ x: 2, y: 4 }, [{ id: "m-1", name: "Kobold 3", pos: { x: 4, y: 5 } }], {
      speed: 30,
    });
    const preview = previewMoveTo(state, "pc-1", { x: 6, y: 4 });
    expect(preview).toBeTruthy();
    expect(preview!.active.distanceFeet).toBe(25);
    expect(preview!.active.aooCount).toBe(0);
    expect(preview!.active.aooTriggers).toHaveLength(0);
    expect(preview!.directAlternative).toBeTruthy();
    expect(preview!.directAlternative!.distanceFeet).toBe(20);
    expect(preview!.directAlternative!.aooCount).toBe(1);
    expect(preview!.directAlternative!.aooTriggers[0]!.reactors[0]!.name).toBe("Kobold 3");

    // Executing the suggested safe route triggers zero AoOs
    const afterSafe = applyAction(state, {
      type: "move",
      actorId: "pc-1",
      destination: { x: 6, y: 4 },
      path: preview!.active.path,
    });
    expect(afterSafe.log.some((e) => e.type === "aoo")).toBe(false);
    expect(afterSafe.combatants.find((c) => c.id === "pc-1")!.position).toEqual({ x: 6, y: 4 });

    // Choosing preferDirect selects the shorter risky shortcut and the engine executes it verbatim
    const directPreview = previewMoveTo(state, "pc-1", { x: 6, y: 4 }, { preferDirect: true });
    expect(directPreview!.usingDirect).toBe(true);
    expect(directPreview!.active.distanceFeet).toBe(20);
    expect(directPreview!.active.aooCount).toBe(1);
    const afterDirect = applyAction(state, {
      type: "move",
      actorId: "pc-1",
      destination: { x: 6, y: 4 },
      path: directPreview!.active.path,
    });
    expect(afterDirect.log.some((e) => e.type === "aoo" && e.actorId === "m-1")).toBe(true);
    expect(afterDirect.combatants.find((c) => c.id === "pc-1")!.position).toEqual({ x: 6, y: 4 });
  });

  test("falls back cleanly to risky path when a safe detour would exceed movement budget", () => {
    // Hero at (2,5), Kobold at (4,5): safe detour to (6,5) costs 35 ft (> 30 ft speed),
    // so (6,5) must STILL be reachable via the risky route with exact AoO warning.
    const state = setupPartyTurn({ x: 2, y: 5 }, [{ id: "m-1", name: "Kobold 3", pos: { x: 4, y: 5 } }], {
      speed: 30,
    });
    const preview = previewMoveTo(state, "pc-1", { x: 6, y: 5 });
    expect(preview).toBeTruthy();
    expect(preview!.active.distanceFeet).toBeLessThanOrEqual(30);
    expect(preview!.active.aooCount).toBe(1);
    expect(preview!.directAlternative).toBeNull();
  });

  test("never hides or blocks a destination that is only reachable by provoking an AoO", () => {
    // Hero starts adjacent to Kobold at (4,5) -> leaving to (1,5) must provoke AoO.
    // Even with tight speed (15 ft) where only the direct risky path reaches (1,5), it stays legal and previewed.
    const state = setupPartyTurn(
      { x: 3, y: 5 },
      [{ id: "m-1", name: "Guardião Kobold", pos: { x: 4, y: 5 } }],
      { speed: 15 },
    );
    const preview = previewMoveTo(state, "pc-1", { x: 1, y: 5 });
    expect(preview).toBeTruthy();
    expect(preview!.active.distanceFeet).toBe(10);
    expect(preview!.active.remainingAfterFeet).toBe(20); // 30 total - 10 moved
    expect(preview!.active.moveActionRemainingAfterFeet).toBe(5); // 15 speed - 10 moved
    expect(preview!.active.aooCount).toBe(1);
    expect(preview!.active.aooTriggers[0]!.from).toEqual({ x: 3, y: 5 });
    expect(preview!.active.aooTriggers[0]!.reactors[0]!.name).toBe("Guardião Kobold");

    // And the destination is still present in legal moves
    expect(
      getLegalActions(state, "pc-1").some(
        (a) => a.type === "move" && a.destination?.x === 1 && a.destination.y === 5,
      ),
    ).toBe(true);
  });

  test("ignores flat-footed or AoO-spent foes in risk preview", () => {
    const state = setupPartyTurn({ x: 3, y: 5 }, [
      { id: "m-1", name: "Kobold Surpreso", pos: { x: 4, y: 5 }, flatFooted: true },
      { id: "m-2", name: "Kobold Exausto", pos: { x: 3, y: 6 }, aooRemaining: 0 },
    ]);
    const preview = previewMoveTo(state, "pc-1", { x: 2, y: 4 });
    expect(preview).toBeTruthy();
    expect(preview!.active.aooCount).toBe(0);
    expect(preview!.active.aooTriggers).toHaveLength(0);
  });

  test("flags spendsStandardAction when stepped movement crosses into double move, and previews 5-foot step as safe", () => {
    let state = setupPartyTurn({ x: 2, y: 5 }, [{ id: "m-1", name: "Kobold 3", pos: { x: 3, y: 5 } }], {
      speed: 15,
    });

    // Five-foot step away from threatened square: 1.5 m, 0 remaining, 0 AoO
    const stepPreview = previewMoveTo(state, "pc-1", { x: 1, y: 5 }, { mode: "step" });
    expect(stepPreview).toBeTruthy();
    expect(stepPreview!.mode).toBe("step");
    expect(stepPreview!.active.distanceFeet).toBe(5);
    expect(stepPreview!.active.remainingAfterFeet).toBe(0);
    expect(stepPreview!.active.aooCount).toBe(0);

    // Move 10 ft safely (away from foe with AoO spent to isolate budget test)
    state.combatants.find((c) => c.id === "m-1")!.aooRemaining = 0;
    state = applyAction(state, {
      type: "move",
      actorId: "pc-1",
      destination: { x: 0, y: 5 },
      path: [
        { x: 2, y: 5 },
        { x: 1, y: 5 },
        { x: 0, y: 5 },
      ],
    });
    expect(currentActor(state).movedFeet).toBe(10);

    // Next 10 ft step crosses 15 ft speed -> spendsStandardAction = true, remaining = 10 ft (out of 30 double move)
    const doubleMovePreview = previewMoveTo(state, "pc-1", { x: 0, y: 3 });
    expect(doubleMovePreview).toBeTruthy();
    expect(doubleMovePreview!.active.distanceFeet).toBe(10);
    expect(doubleMovePreview!.active.spendsStandardAction).toBe(true);
    expect(doubleMovePreview!.active.remainingAfterFeet).toBe(10);
  });

  test("works with verticalidade terrainLayout ramps and reports elevationDeltaFeet", () => {
    const layout: TerrainLayout = {
      version: 1,
      revision: "preview-vert-v1",
      surfaces: [
        { cell: "5,4", elevationFeet: 5, kind: "ledge", support: "walkable" },
        { cell: "6,4", elevationFeet: 5, kind: "ledge", support: "walkable" },
      ],
      solids: [
        { cell: "5,4", bottomFeet: 0, topFeet: 5 },
        { cell: "6,4", bottomFeet: 0, topFeet: 5 },
      ],
      transitions: [
        { id: "ramp-up", from: "4,4", to: "5,4", mode: "ramp", traverseFeet: 5 },
        { id: "ramp-down", from: "5,4", to: "4,4", mode: "ramp", traverseFeet: 5 },
      ],
    };
    const verticalMap: ArenaMap = {
      width: 10,
      height: 10,
      walls: [],
      terrainLayout: layout,
    };
    const state = setupPartyTurn(
      { x: 3, y: 4 },
      [{ id: "m-1", name: "Lobo", pos: { x: 8, y: 8 } }],
      { map: verticalMap, speed: 30 },
    );
    const routeIndex = getMoveRouteIndex(state, "pc-1");
    const preview = previewMoveTo(state, "pc-1", { x: 6, y: 4 }, { routeIndex });
    expect(preview).toBeTruthy();
    expect(preview!.active.distanceFeet).toBe(15);
    expect(preview!.active.elevationDeltaFeet).toBe(5);
    expect(preview!.active.aooCount).toBe(0);
  });

  test("avoidAoo: false computes pure shortest path without leaking threats or detouring", () => {
    const state = setupPartyTurn({ x: 2, y: 4 }, [{ id: "m-1", name: "Kobold 3", pos: { x: 4, y: 5 } }], {
      speed: 30,
    });
    const blindIndex = getMoveRouteIndex(state, "pc-1", { avoidAoo: false });
    expect(blindIndex).toBeTruthy();
    expect(blindIndex!.threats).toHaveLength(0);

    const preview = previewMoveTo(state, "pc-1", { x: 6, y: 4 }, { routeIndex: blindIndex });
    expect(preview).toBeTruthy();
    // Shortest geometric path straight across (20 ft), no safe detour and no previewed AoO info
    expect(preview!.active.distanceFeet).toBe(20);
    expect(preview!.active.aooCount).toBe(0);
    expect(preview!.active.aooTriggers).toHaveLength(0);
    expect(preview!.directAlternative).toBeNull();

    // Actually executing the movement still provokes the real AoO in the combat engine
    const afterMove = applyAction(state, {
      type: "move",
      actorId: "pc-1",
      destination: { x: 6, y: 4 },
      path: preview!.active.path,
    });
    expect(afterMove.log.some((e) => e.type === "aoo" && e.actorId === "m-1")).toBe(true);
  });
});
