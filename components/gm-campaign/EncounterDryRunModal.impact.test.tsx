// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { EncounterDryRunModal } from "./EncounterDryRunModal";
import type { BoardSceneProps } from "@/lib/minis/board-scene";
import { applyAction, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { createDryRunSession, executeDryRunAction, projectDryRunView } from "@/lib/game/gm-campaign/dry-run";

let latest: BoardSceneProps | null = null;
vi.mock("@/components/ArenaBoard3D", () => ({
  ArenaBoard3D: (props: BoardSceneProps) => {
    latest = props;
    return <div data-testid="board" />;
  },
}));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); latest = null; });

function fixture() {
  const druid = makeCombatant({
    id: "druid", name: "Druida de teste", team: "party", position: {x: 3, y: 3},
    hp: 100, bab: 15, level: 20, druidLevel: 20, wildShapeUsesMax: 6, wildShapeUsesRemaining: 6,
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 10 }, attacks: [],
  });
  const enemy = makeCombatant({
    id: "enemy", name: "Orc", team: "monsters", position: {x: 5, y: 6},
    hp: 30, bab: 3, abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, attacks: [],
  });
  let combat = startCombat({ seed: 123, party: [druid], monsters: [enemy],
    map: { width: 20, height: 18, walls: [], ceilingFeet: 120 }, rulesVersion: "checks-v3",
    endPolicy: "manual-gm", fallImpactEnabled: true });
  combat.turnIndex = combat.initiative.findIndex(e => e.id === "druid");
  combat = applyAction(combat, { type: "transform", actorId: "druid", formId: "dire-bat", transformationSource: "wild-shape" });
  const actor = combat.combatants.find(c => c.id === "druid")!;
  actor.position = { x: 5, y: 5 };
  actor.flight = { schemaVersion: 1, mode: "flying", elevationFeet: 20, headingDeg: 0,
    forwardMovedThisTurnFeet: 0, levelFeetSinceDescent: 0, straightFeetSinceTurn: 0,
    sourceKind: "natural", sourceId: "form" };
  actor.usedStandard = false; actor.usedFullRound = false; actor.usedMove = false; actor.movedFeet = 0;
  return { ...createDryRunSession({ simulatedParty: true, run: {
    schemaVersion: 1, encounterId: "enc", revisionId: "rev", revisionNumber: 1, title: "Ensaio",
    mapPresetId: "blank:grid", combat, unitControl: {}, hiddenUnits: [], creatureSnapshots: {},
  }}), mode: "play" as const };
}

describe("Ensaio GM — zona local de impacto", () => {
  test.each([false, true])("sem mutação de combate e sem transportar a prévia entre perspectivas (mobile=%s)", (phone) => {
    vi.stubGlobal("matchMedia", vi.fn().mockImplementation((query: string) => ({
      matches: phone && query.includes("max-width: 767px"), media: query,
      addEventListener: vi.fn(), removeEventListener: vi.fn(),
    })));
    const state = fixture();
    const onChangeState = vi.fn();
    const view = render(<EncounterDryRunModal state={state} onChangeState={onChangeState} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Forma: Morcego atroz" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar forma selvagem" }), { target: { value: "orca" } });
    fireEvent.click(screen.getByRole("button", { name: /Ver zona de impacto: Orca/i }));
    expect(latest?.fallImpactPreview?.cells).toHaveLength(9);
    expect(latest?.fallImpactPreview).not.toHaveProperty("targets");
    expect(onChangeState).not.toHaveBeenCalled();

    view.rerender(<EncounterDryRunModal state={{ ...state, viewRole: "player" }} onChangeState={onChangeState} onClose={() => {}} />);
    expect(latest?.fallImpactPreview).toBeNull();
    expect(screen.queryByText(/Não prevê alvos/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Forma: Morcego atroz" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar forma selvagem" }), { target: { value: "orca" } });
    fireEvent.click(screen.getByRole("button", { name: /Ver zona de impacto: Orca/i }));
    expect(latest?.fallImpactPreview?.cells).toHaveLength(9);

    view.rerender(<EncounterDryRunModal state={{ ...state, mode: "ai" }} onChangeState={onChangeState} onClose={() => {}} />);
    expect(latest?.fallImpactPreview).toBeNull();
  });
  test("resolução do ensaio preserva a forma selecionada mesmo fora da amostra legal", () => {
    const state = fixture();
    const before = structuredClone(state);
    expect(projectDryRunView(state).legalActions.some(a => a.type === "transform" && a.formId === "orca")).toBe(false);
    const result = executeDryRunAction(state, {
      type: "transform", actorId: "druid", formId: "orca", transformationSource: "wild-shape",
    });
    expect(result.state.run.combat.combatants.find(c => c.id === "druid")?.activeTransformation?.formId).toBe("orca");
    expect(result.state.run.combat.log.some(e => e.type === "fall-impact" && e.targetId === "enemy")).toBe(true);
    expect(state).toEqual(before);
    expect(() => executeDryRunAction(state, {
      type: "transform", actorId: "druid", formId: "forma-inexistente", transformationSource: "wild-shape",
    })).toThrow();
    expect(() => executeDryRunAction(state, {
      type: "transform", actorId: "druid", formId: "orca", transformationSource: "polymorph",
    })).toThrow();
    expect(() => executeDryRunAction(state, {
      type: "transform", actorId: "druid", formId: "orca", transformationSource: "gm-adjudicated",
    })).toThrow();
    expect(state).toEqual(before);
  });
  test("política legada desabilitada não expõe a prévia", () => {
    vi.stubGlobal("matchMedia", vi.fn().mockImplementation(() => ({
      matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    })));
    const state = fixture();
    delete state.run.combat.fallImpactEnabled;
    render(<EncounterDryRunModal state={state} onChangeState={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Forma: Morcego atroz" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar forma selvagem" }), { target: { value: "orca" } });
    expect(screen.queryByRole("button", { name: /Ver zona de impacto/i })).toBeNull();
    expect(latest?.fallImpactPreview).toBeNull();
  });
});
