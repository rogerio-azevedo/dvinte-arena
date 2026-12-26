// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { HeroCard } from "./HeroCard";
import { CombatLog } from "./CombatLog";
import type { CombatState } from "@/lib/rules/types";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

const hero = makeCombatant({
  id: "pc-ulka",
  name: "Ulka",
  team: "party",
  position: { x: 4, y: 4 },
  abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
  hp: 31,
  bab: 3,
  attacks: [
    {
      id: "shortspear",
      name: "Lança curta",
      kind: "melee",
      damage: "1d6",
      damageType: "piercing",
      critRange: 20,
      critMultiplier: 2,
      rangeIncrement: 0,
      reachFeet: 5,
      attackBonus: 1,
      damageBonus: 0,
    },
  ],
});

describe("HeroCard floating panel", () => {
  test("can be collapsed, expanded, dragged, and persists state under dvinte:panel:hero", () => {
    const onRect = vi.fn();
    render(<HeroCard actor={hero} onRect={onRect} />);

    expect(screen.getByText("Ulka")).toBeTruthy();
    expect(screen.getByText(/PV 31\/31/i)).toBeTruthy();
    expect(screen.getByText(/Lança curta · 1d6/i)).toBeTruthy();
    expect(onRect).toHaveBeenCalled();

    // Collapse shows compact name + HP summary and hides weapon details
    fireEvent.click(screen.getByRole("button", { name: "Recolher" }));
    expect(screen.queryByText(/Lança curta · 1d6/i)).toBeNull();
    expect(screen.getByText(/PV 31\/31/i)).toBeTruthy();
    expect(JSON.parse(window.localStorage.getItem("dvinte:panel:hero") ?? "{}")).toMatchObject({
      open: false,
    });

    // Expand restores weapon details
    fireEvent.click(screen.getByRole("button", { name: "Expandir" }));
    expect(screen.getByText(/Lança curta · 1d6/i)).toBeTruthy();

    // Drag updates saved position
    const header = screen.getByText("Ulka").closest(".cursor-move") as HTMLElement;
    expect(header).toBeTruthy();
    fireEvent.pointerDown(header, { clientX: 20, clientY: 500, pointerId: 1 });
    fireEvent.pointerMove(header, { clientX: 220, clientY: 300, pointerId: 1 });
    fireEvent.pointerUp(header, { clientX: 220, clientY: 300, pointerId: 1 });

    const saved = JSON.parse(window.localStorage.getItem("dvinte:panel:hero") ?? "{}") as {
      x: number;
      y: number;
      open: boolean;
    };
    expect(saved.open).toBe(true);
    expect(saved.x).toBe(216);
    expect(saved.y).toBeLessThan(9000);
    expect(saved.y).toBe(Math.max(8, window.innerHeight - 184) - 200);
  });

  test("shows prone status badge with -4 attack and ranged AC when hero is prone", () => {
    const proneHero = {
      ...hero,
      flatFooted: false,
      armorBonus: 3, // base AC = 10 + 1 (Dex) + 3 = 14 -> prone melee AC = 10, ranged AC = 18
      conditions: ["prone" as const],
    };
    render(<HeroCard actor={proneHero} />);

    expect(screen.getByText(/PV 31\/31 · CA 10/i)).toBeTruthy();
    const badge = screen.getByRole("status");
    expect(badge.textContent).toMatch(/Caído · −4 ataque · CA 18 dist\./i);
  });

  test("renders for red team in PvP when viewerTeam is monsters and hides opponent card", () => {
    const redHero = { ...hero, id: "pc-red", name: "RadBuguer", team: "monsters" as const };
    const { rerender } = render(<HeroCard actor={redHero} viewerTeam="monsters" />);
    expect(screen.getByText("RadBuguer")).toBeTruthy();
    expect(screen.getByText(/PV 31\/31/i)).toBeTruthy();

    rerender(<HeroCard actor={hero} viewerTeam="monsters" />);
    expect(screen.queryByText("Ulka")).toBeNull();
  });

  test("CombatLog has bounded default size, supports drag-resize, persists dimensions, and resets on double click", () => {
    const combat: CombatState = {
      seed: 1,
      rngState: 1,
      round: 1,
      turnIndex: 0,
      initiative: [],
      combatants: [],
      map: { width: 8, height: 8, walls: [] },
      log: [{ type: "defend", tag: "total-defense", message: "RadBuguer assume defesa total (+4 de esquiva na CA → CA 21)." }],
      status: "active",
      actionLog: [],
    };
    render(<CombatLog combat={combat} builds={[]} />);
    expect(screen.getByText("Defesa total")).toBeTruthy();

    const handle = screen.getByRole("separator", { name: "Redimensionar painel" });
    fireEvent.pointerDown(handle, { clientX: 300, clientY: 300, pointerId: 2 });
    fireEvent.pointerMove(handle, { clientX: 420, clientY: 420, pointerId: 2 });
    fireEvent.pointerUp(handle, { clientX: 420, clientY: 420, pointerId: 2 });

    const resized = JSON.parse(window.localStorage.getItem("dvinte:panel:log") ?? "{}") as {
      w?: number;
      h?: number;
    };
    expect(resized.w).toBe(520);
    expect(resized.h).toBe(500);

    fireEvent.doubleClick(handle);
    const reset = JSON.parse(window.localStorage.getItem("dvinte:panel:log") ?? "{}") as {
      w?: number;
      h?: number;
    };
    expect(reset.w).toBe(400);
    expect(reset.h).toBe(380);
  });
});
