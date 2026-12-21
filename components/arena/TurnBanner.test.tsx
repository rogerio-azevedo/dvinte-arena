/**
 * @vitest-environment jsdom
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { TurnBanner } from "./TurnBanner";

describe("TurnBanner", () => {
  afterEach(() => {
    cleanup();
  });

  test("anuncia o turno atual", () => {
    render(<TurnBanner text="Turno de RadBuguer" />);
    expect(screen.getByText("Turno de RadBuguer")).toBeTruthy();
  });

  test("a animação permanece oculta depois de sumir", () => {
    const css = readFileSync(resolve(__dirname, "../../app/globals.css"), "utf8");
    expect(css).toMatch(/\.turn-banner\s*\{[^}]*animation:[^;]*forwards/);
  });
});
