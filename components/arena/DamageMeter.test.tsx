/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import type { CharacterBuild } from "@/lib/rules/types";
import { DamageMeter } from "./DamageMeter";

const builds = [
  { id: "pc-1", name: "Thorin" },
  { id: "pc-2", name: "Liriel" },
] as CharacterBuild[];

afterEach(() => {
  cleanup();
});

function rowTexts() {
  return screen.getAllByRole("listitem").map((item) => item.textContent ?? "");
}

describe("DamageMeter", () => {
  test("lists heroes from the highest damage to the lowest", () => {
    render(
      <DamageMeter
        builds={builds}
        current={{ "pc-1": 4, "pc-2": 12 }}
        accumulated={{ "pc-1": 4, "pc-2": 12 }}
      />,
    );
    const rows = rowTexts();
    expect(rows[0]).toContain("Liriel");
    expect(rows[0]).toContain("12");
    expect(rows[1]).toContain("Thorin");
    expect(rows[1]).toContain("4");
  });

  test("keeps showing the held fight total until the parent releases the new tally", () => {
    const { rerender } = render(
      <DamageMeter
        builds={builds}
        current={{ "pc-1": 4, "pc-2": 0 }}
        accumulated={{ "pc-1": 4, "pc-2": 0 }}
      />,
    );
    expect(rowTexts()[0]).toContain("4");
    rerender(
      <DamageMeter
        builds={builds}
        current={{ "pc-1": 4, "pc-2": 0 }}
        accumulated={{ "pc-1": 4, "pc-2": 0 }}
      />,
    );
    expect(rowTexts()[0]).toContain("4");
    expect(rowTexts()[0]).not.toMatch(/^Thorin10/);
    rerender(
      <DamageMeter
        builds={builds}
        current={{ "pc-1": 10, "pc-2": 0 }}
        accumulated={{ "pc-1": 10, "pc-2": 0 }}
      />,
    );
    expect(rowTexts()[0]).toContain("10");
  });

  test("switches from the current fight to the arena total", () => {
    render(
      <DamageMeter
        builds={builds}
        current={{ "pc-1": 4, "pc-2": 12 }}
        accumulated={{ "pc-1": 20, "pc-2": 12 }}
      />,
    );
    expect(rowTexts().some((row) => row.includes("Thorin") && row.includes("4"))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Acumulado" }));
    expect(rowTexts().some((row) => row.includes("Thorin") && row.includes("20"))).toBe(true);
    expect(rowTexts().some((row) => row.includes("Thorin") && row.includes("4"))).toBe(false);
  });
});
