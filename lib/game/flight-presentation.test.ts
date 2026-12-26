import { describe, expect, it } from "vitest";
import { AERIAL_ARENA_MAP } from "@/lib/game/arena-aerial-map";
import { shouldAnimateMove } from "@/lib/game/board-anim";
import {
  elevationsBeforePlayback,
  playbackSteps,
  positionsBeforePlayback,
} from "@/lib/game/dice-feed";
import { withDisplayedPositions } from "@/lib/game/hp-display";
import { applyAction, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { combatantElevationFeet, isCombatantAirborne } from "@/lib/rules/terrain";
import { elevationToWorldY } from "@/lib/minis/terrain-scene";

describe("Slice C — 3D flight presentation, playback & elevation synchronization", () => {
  it("animates vertical-only flight, holds starting elevation before playback, and clears elevation on fall/landing", () => {
    const wizard = makeCombatant({
      id: "wizard",
      name: "Valandil",
      team: "party",
      position: { x: 4, y: 6 },
      abilities: { str: 10, dex: 14, con: 12, int: 18, wis: 12, cha: 10 },
      hp: 32,
      bab: 3,
      flySpeed: 60,
      flyManeuverability: "good",
      attacks: [],
    });
    const foe = makeCombatant({
      id: "foe",
      name: "Orc",
      team: "monsters",
      position: { x: 10, y: 6 },
      abilities: { str: 16, dex: 10, con: 12, int: 8, wis: 10, cha: 8 },
      hp: 15,
      bab: 1,
      attacks: [],
    });

    let state = startCombat({
      seed: 31,
      party: [wizard],
      monsters: [foe],
      map: structuredClone(AERIAL_ARENA_MAP),
    });
    const idx = state.initiative.findIndex((i) => i.id === "wizard");
    state = { ...state, turnIndex: idx };

    const logBefore = state.log.length;
    const afterTakeoff = applyAction(state, {
      type: "fly",
      actorId: "wizard",
      destination: { x: 4, y: 6 },
      destinationElevationFeet: 20,
    });

    // Movimento puramente vertical (mesmo XY, muda só elevationFeet) deve disparar animação 3D!
    expect(shouldAnimateMove(state.lastMove, afterTakeoff.lastMove)).toBe(true);
    expect(afterTakeoff.lastMove?.flightPath?.length).toBeGreaterThanOrEqual(2);
    expect(elevationToWorldY(combatantElevationFeet(afterTakeoff.map, afterTakeoff.combatants.find((c) => c.id === "wizard")!))).toBe(4);

    // Playback gera passo de movimento 3D e segura altitude inicial (0 pés) antes de animar
    const fresh = afterTakeoff.log.slice(logBefore);
    const steps = playbackSteps(fresh, afterTakeoff.combatants);
    const moveStep = steps.find((s) => s.kind === "move" && s.actorId === "wizard");
    expect(moveStep).toBeDefined();
    expect(moveStep!.kind === "move" && moveStep!.flightPath?.[0]?.elevationFeet).toBe(0);
    expect(moveStep!.kind === "move" && moveStep!.flightPath?.at(-1)?.elevationFeet).toBe(20);

    const heldPos = positionsBeforePlayback(afterTakeoff.combatants, fresh);
    const heldElev = elevationsBeforePlayback(afterTakeoff.combatants, fresh);
    expect(heldPos.wizard).toEqual({ x: 4, y: 6 });
    expect(heldElev.wizard).toBe(0);

    // Display state antes do passo de playback mantém o mago no chão (sem teleporte antecipado!)
    const displayBefore = withDisplayedPositions(afterTakeoff, heldPos, undefined, heldElev);
    const displayWiz = displayBefore.combatants.find((c) => c.id === "wizard")!;
    expect(isCombatantAirborne(displayBefore.map, displayWiz)).toBe(false);
    expect(combatantElevationFeet(displayBefore.map, displayWiz)).toBe(0);

    // Ao pousar de volta ao solo, altitude e estado flight são limpos imediatamente
    const afterLand = applyAction(afterTakeoff, {
      type: "fly",
      actorId: "wizard",
      destination: { x: 4, y: 6 },
      destinationElevationFeet: 0,
    });
    const landedWiz = afterLand.combatants.find((c) => c.id === "wizard")!;
    expect(isCombatantAirborne(afterLand.map, landedWiz)).toBe(false);
    expect(landedWiz.flight).toBeUndefined();
    expect(shouldAnimateMove(afterTakeoff.lastMove, afterLand.lastMove)).toBe(true);
  });
});
