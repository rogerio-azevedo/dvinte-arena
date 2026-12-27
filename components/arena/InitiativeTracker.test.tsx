/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { CombatState } from "@/lib/rules/types";
import { InitiativeTracker } from "./InitiativeTracker";

const abilities = { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 };

function combatWithRage(): CombatState {
  const alucard = makeCombatant({
    id: "pc-1",
    name: "Alucard",
    team: "party",
    position: { x: 1, y: 1 },
    abilities,
    hp: 20,
    bab: 3,
    attacks: [],
    conditions: ["raging"],
  });
  return {
    seed: 1,
    rngState: 1,
    round: 1,
    turnIndex: 0,
    initiative: [{ id: alucard.id, total: 18, dex: 12 }],
    combatants: [alucard],
    map: { width: 8, height: 8, walls: [] },
    log: [],
    status: "active",
    actionLog: [],
  };
}

describe("InitiativeTracker", () => {
  afterEach(() => {
    cleanup();
    localStorage.removeItem("dvinte:panel:initiative");
  });

  test("mostra o nome completo da fúria na lista de iniciativa", () => {
    render(<InitiativeTracker combat={combatWithRage()} currentId="pc-1" onHover={() => undefined} />);
    expect(screen.getByText("Fúria")).toBeTruthy();
    expect(screen.queryByText("Fúr")).toBeNull();
  });

  test("redimensiona como Registro, preserva estado ao recolher e permite teclado/restaurar", () => {
    const props = { combat: combatWithRage(), currentId: "pc-1", onHover: () => undefined };
    const { unmount } = render(<InitiativeTracker {...props} />);
    const handle = screen.getByRole("separator", { name: "Redimensionar painel" });
    fireEvent.pointerDown(handle, { clientX: 248, clientY: 248, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 348, clientY: 368, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 348, clientY: 368, pointerId: 1 });
    expect(JSON.parse(localStorage.getItem("dvinte:panel:initiative")!)).toMatchObject({ open: true, w: 348, h: 368 });
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(JSON.parse(localStorage.getItem("dvinte:panel:initiative")!)).toMatchObject({ w: 364 });
    const collapse = screen.getByRole("button", { name: "Recolher" });
    expect(collapse.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(collapse);
    expect(screen.queryByRole("list", { name: "Ordem de iniciativa" })).toBeNull();
    expect(screen.getByLabelText("Iniciativa · Rodada 1 · Turno de Alucard")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Expandir" }).getAttribute("aria-expanded")).toBe("false");
    unmount();
    render(<InitiativeTracker {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Expandir" }));
    expect(screen.getByRole("list", { name: "Ordem de iniciativa" })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("dvinte:panel:initiative")!)).toMatchObject({ w: 364, h: 368 });
    fireEvent.keyDown(screen.getByRole("separator", { name: "Redimensionar painel" }), { key: "Home" });
    expect(JSON.parse(localStorage.getItem("dvinte:panel:initiative")!)).toMatchObject({ w: 248, h: 248 });
  });

  test("no PvP exibe barra de vida apenas para o time do espectador", () => {
    const blue = makeCombatant({
      id: "blue",
      name: "Legolas",
      team: "party",
      position: { x: 1, y: 1 },
      abilities,
      hp: 20,
      bab: 2,
      attacks: [],
    });
    const red = makeCombatant({
      id: "red",
      name: "RadBuguer",
      team: "monsters",
      position: { x: 2, y: 1 },
      abilities,
      hp: 25,
      bab: 2,
      attacks: [],
    });
    const pvp: CombatState = {
      seed: 1,
      rngState: 1,
      round: 1,
      turnIndex: 0,
      initiative: [
        { id: blue.id, total: 18, dex: 12 },
        { id: red.id, total: 14, dex: 10 },
      ],
      combatants: [blue, red],
      map: { width: 8, height: 8, walls: [] },
      log: [],
      status: "active",
      actionLog: [],
    };
    const { container } = render(
      <InitiativeTracker combat={pvp} currentId="blue" viewerTeam="monsters" onHover={() => undefined} />,
    );
    const items = container.querySelectorAll("li");
    expect(items[0]?.querySelector(".bg-emerald-500")).toBeNull();
    expect(items[1]?.querySelector(".bg-emerald-500")).not.toBeNull();
  });
});
