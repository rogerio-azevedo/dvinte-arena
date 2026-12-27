/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { CombatLogBody } from "./CombatLog";
import type { CharacterBuild, CombatState } from "@/lib/rules/types";

afterEach(cleanup);

test("registro mantém mensagens, marcadores e dados legíveis e alterna para Grupo", () => {
  const combat = { log: [
    { type: "crit", message: "Summit acerta o inimigo.", dice: [{ sides: 20, value: 20 }] },
    { type: "damage", message: "O inimigo sofre 12 de dano." },
    { type: "heal", message: "Summit recupera 7 PV." },
  ] } as CombatState;
  const builds = [{ id: "summit", name: "Summit Porter", level: 13, xp: 0 }] as CharacterBuild[];
  render(<CombatLogBody combat={combat} builds={builds} listClassName="overflow-auto" />);
  const log = screen.getByRole("list");
  expect(log.className).toContain("text-sm");
  expect(log.className).toContain("sm:text-[15px]");
  expect(log.className).toContain("leading-[1.5]");
  expect(log.className).toContain("overflow-auto");
  expect(screen.getByText("[d20 20]").className).toContain("text-xs");
  expect(screen.getByText("Crítico").className).toContain("text-xs");
  expect(screen.getByText("O inimigo sofre 12 de dano.").className).toContain("text-[#ffb6a6]");
  expect(screen.getByText("Summit recupera 7 PV.").className).toContain("text-emerald-300");
  fireEvent.click(screen.getByRole("button", { name: "Grupo" }));
  expect(screen.getByText(/Summit Porter nv13/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Grupo" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Registro" }));
  expect(screen.getByText("Summit recupera 7 PV.")).toBeTruthy();
});

test("registro exibe selo Resistência, chip do d20, falha e selo Veneno com chip do d6 de dano de atributo", () => {
  const combat = {
    log: [
      {
        type: "save",
        dice: [{ sides: 20, value: 1 }],
        bonus: 18,
        dc: 15,
        total: 19,
        natural: 1,
        message: "Ogro falha contra Veneno de Fleshraker (Ext) (Fortitude 19 contra CD 15) (1 natural).",
      },
      {
        type: "condition",
        tag: "poison",
        dice: [{ sides: 6, value: 4 }],
        bonus: 0,
        total: 4,
        message: "Ogro sofre 4 de dano de DEX por Veneno de Fleshraker (Ext) (restante: 10).",
      },
    ],
  } as CombatState;
  render(<CombatLogBody combat={combat} builds={[]} listClassName="overflow-auto" />);
  expect(screen.getByText("Resistência")).toBeTruthy();
  expect(screen.getByText("[d20 1]")).toBeTruthy();
  expect(screen.getByText(/falha contra Veneno de Fleshraker.*1 natural/)).toBeTruthy();
  expect(screen.getByText("Veneno")).toBeTruthy();
  expect(screen.getByText("[d6 4]")).toBeTruthy();
  expect(screen.getByText(/sofre 4 de dano de DEX/)).toBeTruthy();
});
