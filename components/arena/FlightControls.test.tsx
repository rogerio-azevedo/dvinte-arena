// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AERIAL_ARENA_MAP } from "@/lib/game/arena-aerial-map";
import {
  applyAction,
  getLegalActions,
  previewFlightTo,
  startCombat,
} from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { CombatAction, CombatState, Combatant } from "@/lib/rules/types";
import { ActionBar } from "./ActionBar";
import {
  FlightControls,
  StackedColumnPicker,
  stackedColumnCombatants,
} from "./FlightControls";
import { MovePreviewHud } from "./MovePreviewHud";

afterEach(cleanup);

function makeFlyingWizard(pos = { x: 4, y: 6 }, elev = 0): Combatant {
  return makeCombatant({
    id: "wizard",
    name: "Valandil",
    team: "party",
    position: pos,
    abilities: { str: 10, dex: 14, con: 12, int: 18, wis: 12, cha: 10 },
    hp: 32,
    bab: 3,
    level: 7,
    casterLevel: 7,
    spellcasting: "prepared",
    spellAbility: "int",
    flySpeed: 60,
    flyManeuverability: "good",
    attacks: [],
    spells: [{ id: "magic-missile", remaining: 3 }],
    ...(elev > 0
      ? {
          flight: {
            schemaVersion: 1 as const,
            mode: "flying" as const,
            elevationFeet: elev,
            headingDeg: 90,
            sourceKind: "spell" as const,
            sourceId: "spell:fly",
            forwardMovedThisTurnFeet: 0,
            levelFeetSinceDescent: 0,
            straightFeetSinceTurn: 10,
          },
        }
      : {}),
  });
}

function makeAirborneDragon(pos = { x: 8, y: 5 }, elev = 40): Combatant {
  return makeCombatant({
    id: "dragon",
    name: "Dragão Vermelho Jovem",
    team: "monsters",
    kind: "monster",
    size: "large",
    position: pos,
    abilities: { str: 21, dex: 10, con: 17, int: 12, wis: 13, cha: 12 },
    hp: 115,
    bab: 12,
    speed: 40,
    flySpeed: 150,
    flyManeuverability: "poor",
    reachFeet: 10,
    attacks: [],
    flight: {
      schemaVersion: 1,
      mode: "flying",
      elevationFeet: elev,
      headingDeg: 270,
      sourceKind: "natural",
      sourceId: "natural",
      forwardMovedThisTurnFeet: 0,
      levelFeetSinceDescent: 0,
      straightFeetSinceTurn: 10,
    },
  });
}

function makeGroundWarrior(pos = { x: 8, y: 5 }): Combatant {
  return makeCombatant({
    id: "warrior",
    name: "Aldric",
    team: "party",
    position: pos,
    abilities: { str: 18, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
    hp: 45,
    bab: 6,
    attacks: [],
  });
}

function forceTurn(state: CombatState, actorId: string): CombatState {
  const idx = state.initiative.findIndex((i) => i.id === actorId);
  return { ...state, turnIndex: Math.max(0, idx) };
}

describe("Slice C — FlightControls, MovePreviewHud, StackedColumnPicker & ActionBar", () => {
  it("executes ↑ +1,5 m ascent and ↓ −1,5 m descent through authoritative previewFlightTo and updates budget", () => {
    const wizard = makeFlyingWizard({ x: 4, y: 6 }, 0);
    const dragon = makeAirborneDragon({ x: 8, y: 5 }, 40);
    let state = startCombat({
      seed: 11,
      party: [wizard],
      monsters: [dragon],
      map: structuredClone(AERIAL_ARENA_MAP),
    });
    state = forceTurn(state, "wizard");

    const received: CombatAction[] = [];
    const actor = state.combatants.find((c) => c.id === "wizard")!;
    const legal = getLegalActions(state, "wizard");

    render(
      <FlightControls
        combat={state}
        actor={actor}
        legal={legal}
        mode="fly"
        targetElevationFeet={5}
        disabled={false}
        onMode={vi.fn()}
        onTargetElevationChange={vi.fn()}
        onFlyAction={(a) => received.push(a)}
        onFeedback={vi.fn()}
      />,
    );

    expect(screen.getByText(/Solo 0 m · Boa · Voo 36 m/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Subir 1,5 m" }));
    expect(received).toHaveLength(1);
    expect(received[0]!.type).toBe("fly");
    expect(received[0]!.destinationElevationFeet).toBe(5);
    expect(received[0]!.flightIntent).toBe("takeoff");

    // Aplica no motor e valida descida/pouso via botão ↓ −1,5 m
    state = applyAction(state, received[0]!);
    cleanup();
    const flyingActor = state.combatants.find((c) => c.id === "wizard")!;
    const receivedDown: CombatAction[] = [];

    render(
      <FlightControls
        combat={state}
        actor={flyingActor}
        legal={getLegalActions(state, "wizard")}
        mode="fly"
        targetElevationFeet={5}
        disabled={false}
        phone
        onMode={vi.fn()}
        onTargetElevationChange={vi.fn()}
        onFlyAction={(a) => receivedDown.push(a)}
        onFeedback={vi.fn()}
      />,
    );

    expect(screen.getByText(/Alt\. \+1,5 m · Boa · Voo 33 m/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Descer 1,5 m" }));
    expect(receivedDown).toHaveLength(1);
    expect(receivedDown[0]!.destinationElevationFeet).toBe(0);
    expect(receivedDown[0]!.flightIntent).toBe("land");
  });

  it("shows ceiling/stall guidance and never teleports when maneuverability forbids vertical climb", () => {
    const dragon = makeAirborneDragon({ x: 8, y: 5 }, 40);
    const warrior = makeGroundWarrior({ x: 4, y: 5 });
    let state = startCombat({
      seed: 12,
      party: [warrior],
      monsters: [dragon],
      map: structuredClone(AERIAL_ARENA_MAP),
    });
    state = forceTurn(state, "dragon");

    const onFly = vi.fn();
    const onFeedback = vi.fn();
    const onMode = vi.fn();
    const onElev = vi.fn();
    const dActor = state.combatants.find((c) => c.id === "dragon")!;

    render(
      <FlightControls
        combat={state}
        actor={dActor}
        legal={getLegalActions(state, "dragon")}
        mode="move"
        targetElevationFeet={40}
        disabled={false}
        onMode={onMode}
        onTargetElevationChange={onElev}
        onFlyAction={onFly}
        onFeedback={onFeedback}
      />,
    );

    // Dragão Poor tem aviso de velocidade mínima para não entrar em estol
    expect(screen.getByText(/p\/ não estolar/i)).toBeTruthy();

    // Tentar subir reto com manobrabilidade Ruim não teleporta: orienta selecionar camada em 45°!
    fireEvent.click(screen.getByRole("button", { name: "Subir 1,5 m" }));
    expect(onFly).not.toHaveBeenCalled();
    expect(onMode).toHaveBeenCalledWith("fly");
    expect(onElev).toHaveBeenCalledWith(45);
    expect(onFeedback).toHaveBeenCalledWith(expect.stringMatching(/exige avançar ao subir/i));
  });

  it("disambiguates stacked XY tokens top-to-bottom and displays altitude badges in ActionBar & MovePreviewHud", () => {
    const warrior = makeGroundWarrior({ x: 8, y: 5 });
    const dragon = makeAirborneDragon({ x: 8, y: 5 }, 40);
    const wizard = makeFlyingWizard({ x: 4, y: 6 }, 15);
    let state = startCombat({
      seed: 13,
      party: [warrior, wizard],
      monsters: [dragon],
      map: structuredClone(AERIAL_ARENA_MAP),
    });
    state = forceTurn(state, "wizard");

    // Coluna (8,5) tem Dragão a +12 m sobre Aldric no solo -> ordenação topo -> solo
    const stacked = stackedColumnCombatants(state, { x: 8, y: 5 });
    expect(stacked).toHaveLength(2);
    expect(stacked[0]!.combatant.id).toBe("dragon");
    expect(stacked[0]!.relativeAltitudeFeet).toBe(40);
    expect(stacked[1]!.combatant.id).toBe("warrior");
    expect(stacked[1]!.relativeAltitudeFeet).toBe(0);

    const onSelect = vi.fn();
    render(
      <StackedColumnPicker
        entries={stacked}
        mode="attack"
        onSelect={onSelect}
        onClose={vi.fn()}
      />,
    );
    const buttons = screen.getAllByRole("button");
    const dragonBtn = buttons.find((b) => /Dragão Vermelho Jovem/i.test(b.textContent ?? ""))!;
    expect(dragonBtn.textContent).toMatch(/\+12 m/);
    fireEvent.click(dragonBtn);
    expect(onSelect).toHaveBeenCalledWith("dragon");

    cleanup();

    // Preview 3D aéreo + ActionBar com botão Voar e badge de altitude no alvo
    const wizActor = state.combatants.find((c) => c.id === "wizard")!;
    const fPreview = previewFlightTo(state, "wizard", { x: 5, y: 6, elevationFeet: 20 });
    expect(fPreview).not.toBeNull();

    render(<MovePreviewHud flightPreview={fPreview} />);
    expect(screen.getByText(/Voar · 3 m/i)).toBeTruthy();
    expect(screen.getByText(/Alt\. 6 m/i)).toBeTruthy();

    cleanup();

    render(
      <ActionBar
        actor={wizActor}
        mode="attack"
        spellId={null}
        legal={getLegalActions(state, "wizard")}
        hint="Escolha um alvo"
        disabled={false}
        canFlyMode
        accessibleTargets
        targets={[{ id: "dragon", name: "Dragão Vermelho Jovem", altitudeLabel: "+12 m" }]}
        onMode={vi.fn()}
        onSpell={vi.fn()}
        onAction={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: /Voar/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Dragão Vermelho Jovem · \+12 m/i })).toBeTruthy();
  });
});
