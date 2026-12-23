/**
 * @vitest-environment jsdom
 */
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { BoardDiceState } from "@/lib/dice3d/board-dice";
import type { CombatState } from "@/lib/rules/types";
import { CELL_VISION_CODE, type ViewerVisionProjection } from "@/lib/rules/vision";
import type { EphemeralCueBroadcast } from "@/lib/tabletop/scene";

const lastBoardProps: {
  liveCue?: EphemeralCueBroadcast | null;
  sceneMode?: string;
  dice?: BoardDiceState;
  vision?: ViewerVisionProjection | null;
  onDiceSettled?: () => void;
} = {};

vi.mock("@/components/ArenaBoard3D", () => ({
  ArenaBoard3D: ({
    liveCue,
    sceneMode,
    dice,
    vision,
    onDiceSettled,
  }: {
    liveCue?: EphemeralCueBroadcast | null;
    sceneMode?: string;
    dice?: BoardDiceState;
    vision?: ViewerVisionProjection | null;
    onDiceSettled?: () => void;
  }) => {
    lastBoardProps.liveCue = liveCue;
    lastBoardProps.sceneMode = sceneMode;
    lastBoardProps.dice = dice;
    lastBoardProps.vision = vision;
    lastBoardProps.onDiceSettled = onDiceSettled;
    return (
      <div
        data-testid="mock-camp-board"
        data-scene-mode={sceneMode ?? ""}
        data-live-cue={liveCue?.visual?.effect ?? ""}
        data-dice-value={dice?.throws[0]?.value ?? ""}
        data-vision-enabled={vision?.enabled ? "1" : "0"}
      />
    );
  },
}));

vi.mock("@/components/ArenaClient", () => ({
  ArenaClient: ({
    combat,
    scenePreset,
    topBanner,
  }: {
    combat: CombatState;
    scenePreset?: string;
    topBanner?: ReactNode;
  }) => (
    <div data-testid="mock-camp-combat" data-preset={scenePreset ?? ""}>
      {topBanner}
      <span data-testid="prone-count">
        {combat.combatants.filter((c) => c.team === "party" && c.conditions.includes("prone")).length}
      </span>
    </div>
  ),
}));

import { CampSceneClient } from "./CampSceneClient";

describe("CampSceneClient live tabletop perception, 48-sound catalog & combat transition", () => {
  afterEach(() => {
    cleanup();
    lastBoardProps.liveCue = undefined;
    lastBoardProps.sceneMode = undefined;
    lastBoardProps.dice = undefined;
    lastBoardProps.vision = undefined;
    lastBoardProps.onDiceSettled = undefined;
  });

  test("clicking Percebi algo before any GM cue rolls nothing and shows neutral whisper", () => {
    render(<CampSceneClient />);
    expect(screen.getByTestId("mock-camp-board").getAttribute("data-scene-mode")).toBe("exploration");

    fireEvent.click(screen.getByRole("button", { name: "Percebi algo!" }));
    expect(screen.getByText(/Nada fora do comum se destacou neste momento/i)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("GM searches soundboard for chains, fires as perception cue, player confirms and throws 3D d20", () => {
    render(<CampSceneClient />);

    // Search catalog for "correntes"
    const search = screen.getByLabelText("Buscar som no catálogo");
    fireEvent.change(search, { target: { value: "correntes" } });

    // Fire "Correntes pesadas arrastando"
    fireEvent.click(screen.getByRole("button", { name: "Disparar Correntes pesadas arrastando" }));

    // Player noticed and clicks neutral "Percebi algo!"
    fireEvent.click(screen.getByRole("button", { name: "Percebi algo!" }));
    expect(screen.getByText(/O que você percebeu na cena/i)).toBeTruthy();

    // Dynamic quiz includes the exact chains stimulus description
    fireEvent.click(screen.getByRole("button", { name: /Elos pesados de corrente arrastando/i }));

    // Roll triggers physical 3D d20 on board
    fireEvent.click(screen.getByRole("button", { name: "Rolar d20" }));
    expect(lastBoardProps.dice?.throws).toHaveLength(1);
    expect(lastBoardProps.dice?.throws[0]?.sides).toBe(20);
    expect(screen.getByText(/Rolando d20/i)).toBeTruthy();

    act(() => {
      lastBoardProps.onDiceSettled?.();
    });
    expect(screen.getByText(/d20 \d+/i)).toBeTruthy();
  });

  test("GM fires low-opacity shadow pass, player reacts and alerts camp into combat with 0 prone heroes", () => {
    render(<CampSceneClient />);

    fireEvent.click(screen.getByRole("button", { name: "Passar vulto" }));
    expect(screen.getByTestId("mock-camp-board").getAttribute("data-live-cue")).toBe("silhouette_pass");
    expect(screen.queryByText(/Uma sombra tênue desliza/i)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Percebi algo!" }));
    fireEvent.click(screen.getByRole("button", { name: /vulto de baixa opacidade passando/i }));
    fireEvent.click(screen.getByRole("button", { name: "Rolar d20" }));
    act(() => {
      lastBoardProps.onDiceSettled?.();
    });

    fireEvent.click(screen.getByRole("button", { name: /Acordar grupo/i }));
    fireEvent.click(screen.getByRole("button", { name: "Iniciar emboscada neste mapa" }));

    expect(screen.getByTestId("mock-camp-combat").getAttribute("data-preset")).toBe("camp-night");
    expect(screen.getByTestId("prone-count").textContent).toBe("0");
  });

  test("ambush without alerting party preserves sleeping heroes as prone in combat", () => {
    render(<CampSceneClient />);
    fireEvent.click(screen.getByRole("button", { name: "Iniciar emboscada neste mapa" }));
    expect(screen.getByTestId("mock-camp-combat").getAttribute("data-preset")).toBe("camp-night");
    expect(screen.getByTestId("prone-count").textContent).toBe("3");
  });

  test("Cloud of War compares Human, Elf (Low-Light x2), and Dwarf (Darkvision 18m) live around the campfire", () => {
    render(<CampSceneClient />);
    expect(lastBoardProps.vision?.enabled).toBe(true);

    const countVisible = (v: ViewerVisionProjection | null | undefined) =>
      (v?.cells ?? []).filter((c) => c >= CELL_VISION_CODE["visible-darkvision"]).length;

    // Humano vê apenas o raio normal da fogueira
    fireEvent.click(screen.getByRole("button", { name: "Humano" }));
    const humanVisible = countVisible(lastBoardProps.vision);
    expect(humanVisible).toBeGreaterThan(10);

    // Elfo (×2) dobra o raio da fogueira e abre muito mais células em cores
    fireEvent.click(screen.getByRole("button", { name: "Elfo ×2" }));
    const elfVisible = countVisible(lastBoardProps.vision);
    expect(elfVisible).toBeGreaterThan(humanVisible);

    // Apagar a fogueira no breu: Humano fica cego além da própria célula, mas Anão mantém Visão no Escuro 18m
    fireEvent.click(screen.getByRole("button", { name: "Fogueira: Acesa" }));
    fireEvent.click(screen.getByRole("button", { name: "Humano" }));
    expect(countVisible(lastBoardProps.vision)).toBe(1);
    expect(lastBoardProps.vision?.visibleLightSources).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Anão 18m" }));
    const dwarfDarkvisionCells = (lastBoardProps.vision?.cells ?? []).filter(
      (c) => c === CELL_VISION_CODE["visible-darkvision"],
    ).length;
    expect(dwarfDarkvisionCells).toBeGreaterThan(60);

    // Mestre livre desliga o Cloud of War
    fireEvent.click(screen.getByRole("button", { name: "Mestre livre" }));
    expect(lastBoardProps.vision?.enabled).toBe(false);
  });
});
