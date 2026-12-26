/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { tallyDamage, heldDamageLog, mergeTally } from "@/lib/game/damage-meter";
import type { CharacterBuild, CombatEvent, Combatant } from "@/lib/rules/types";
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

  test("shows 11 damage / 100% after impact dice release and does not double on reconnect or cumulative tab", () => {
    const roster: Pick<Combatant, "id" | "team">[] = [
      { id: "pc-1", team: "party" }, { id: "pc-2", team: "party" },
      { id: "dino", team: "party" }, { id: "wolf-2", team: "monsters" },
    ];
    const before: CombatEvent[] = [];
    const after: CombatEvent[] = [
      { type: "fall", actorId: "pc-1", dealt: 2, message: "queda" },
      { type: "fall-impact", actorId: "pc-1", targetId: "dino", dealt: 0, total: 10, message: "evasão" },
      { type: "fall-impact", actorId: "pc-1", targetId: "wolf-2", dealt: 11, total: 11, message: "impacto" },
    ];
    const renderMeter = (log: CombatEvent[]) => {
      const current = tallyDamage(log, builds.map(b => b.id), roster);
      return <DamageMeter builds={builds} current={current} accumulated={mergeTally({ "pc-1": 3 }, current)} />;
    };
    const { rerender } = render(renderMeter(heldDamageLog(before, after, true)));
    expect(rowTexts().find(row => row.includes("Thorin"))).toContain("0 · 0%");
    rerender(renderMeter(heldDamageLog(before, after, false)));
    expect(rowTexts()[0]).toContain("Thorin11 · 100%");
    rerender(renderMeter(structuredClone(after)));
    expect(rowTexts()[0]).toContain("Thorin11 · 100%");
    fireEvent.click(screen.getByRole("button", { name: "Acumulado" }));
    expect(rowTexts()[0]).toContain("Thorin14 · 100%");
  });
});
