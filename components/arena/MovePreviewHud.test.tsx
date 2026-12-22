// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { MoveSquarePreview } from "@/lib/rules/combat/engine";
import { MovePreviewHud } from "./MovePreviewHud";

afterEach(cleanup);

const baseSafePreview: MoveSquarePreview = {
  mode: "move",
  destination: { x: 6, y: 5 },
  active: {
    path: [
      { x: 2, y: 5 },
      { x: 3, y: 4 },
      { x: 4, y: 3 },
      { x: 5, y: 4 },
      { x: 6, y: 5 },
    ],
    distanceFeet: 25,
    remainingAfterFeet: 35,
    moveActionRemainingAfterFeet: 5,
    spendsStandardAction: false,
    aooTriggers: [],
    aooCount: 0,
    elevationDeltaFeet: 5,
  },
  safe: {
    path: [
      { x: 2, y: 5 },
      { x: 3, y: 4 },
      { x: 4, y: 3 },
      { x: 5, y: 4 },
      { x: 6, y: 5 },
    ],
    distanceFeet: 25,
    remainingAfterFeet: 35,
    moveActionRemainingAfterFeet: 5,
    spendsStandardAction: false,
    aooTriggers: [],
    aooCount: 0,
    elevationDeltaFeet: 5,
  },
  directAlternative: {
    path: [
      { x: 2, y: 5 },
      { x: 3, y: 5 },
      { x: 4, y: 4 },
      { x: 5, y: 5 },
      { x: 6, y: 5 },
    ],
    distanceFeet: 20,
    remainingAfterFeet: 40,
    moveActionRemainingAfterFeet: 10,
    spendsStandardAction: false,
    aooTriggers: [
      {
        from: { x: 3, y: 5 },
        to: { x: 4, y: 4 },
        stepIndex: 2,
        reactors: [{ id: "m-1", name: "Kobold 3" }],
      },
    ],
    aooCount: 1,
    elevationDeltaFeet: 5,
  },
  usingDirect: false,
};

describe("MovePreviewHud", () => {
  test("displays distance, remaining movement, elevation delta, safe AoO badge, and direct shortcut toggle", () => {
    const onToggleDirect = vi.fn();
    render(<MovePreviewHud preview={baseSafePreview} onToggleDirect={onToggleDirect} />);

    expect(screen.getByText(/7,5 m \(4 quad\.\)/i)).toBeTruthy();
    expect(screen.getByText(/Restam 1,5 m \(até 10,5 m c\/ Pad\)/i)).toBeTruthy();
    expect(screen.getByText(/↑ \+1,5 m/i)).toBeTruthy();
    expect(screen.getByText(/Sem AoO/i)).toBeTruthy();

    const toggleBtn = screen.getByRole("button", { name: /Atalho direto \(6 m, 1 AoO\)/i });
    fireEvent.click(toggleBtn);
    expect(onToggleDirect).toHaveBeenCalledTimes(1);
  });

  test("displays AoO reactor names and standard-action spend warning for risky double-move routes", () => {
    const riskyPreview: MoveSquarePreview = {
      ...baseSafePreview,
      active: {
        ...baseSafePreview.directAlternative!,
        spendsStandardAction: true,
        remainingAfterFeet: 10,
      },
      usingDirect: true,
    };
    render(<MovePreviewHud preview={riskyPreview} />);

    expect(screen.getByText(/⚠ AoO \(1\): Kobold 3/i)).toBeTruthy();
    expect(screen.getByText(/Restam 3 m · consome Pad/i)).toBeTruthy();
  });

  test("displays dedicated five-foot-step summary", () => {
    const stepPreview: MoveSquarePreview = {
      mode: "step",
      destination: { x: 3, y: 5 },
      active: {
        path: [
          { x: 2, y: 5 },
          { x: 3, y: 5 },
        ],
        distanceFeet: 5,
        remainingAfterFeet: 0,
        moveActionRemainingAfterFeet: 0,
        spendsStandardAction: false,
        aooTriggers: [],
        aooCount: 0,
        elevationDeltaFeet: 0,
      },
      safe: {
        path: [
          { x: 2, y: 5 },
          { x: 3, y: 5 },
        ],
        distanceFeet: 5,
        remainingAfterFeet: 0,
        moveActionRemainingAfterFeet: 0,
        spendsStandardAction: false,
        aooTriggers: [],
        aooCount: 0,
        elevationDeltaFeet: 0,
      },
      directAlternative: null,
      usingDirect: false,
    };
    render(<MovePreviewHud preview={stepPreview} />);

    expect(screen.getByText(/Passo de ajuste · 1,5 m/i)).toBeTruthy();
    expect(screen.getByText(/Resta 0 m/i)).toBeTruthy();
    expect(screen.getByText(/Sem AoO/i)).toBeTruthy();
  });
});
