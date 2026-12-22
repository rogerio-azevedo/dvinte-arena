/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { CharacterBuild } from "@/lib/rules/types";
import { CharacterSheet } from "./CharacterSheet";

vi.mock("@/components/TokenPreview", () => ({
  TokenPreview: () => <div data-testid="token" />,
}));

const hero: CharacterBuild = {
  id: "c1",
  name: "Lyra",
  raceId: "human",
  classId: "fighter",
  level: 1,
  alignment: "NB",
  baseScores: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
  skillRanks: { climb: 4 },
  feats: ["dodge", "power-attack"],
  weaponId: "longsword",
  armorId: "chainmail",
  shieldId: "heavy-steel",
  spells: [],
  xp: 0,
  bag: ["ring-protection-1"],
};

afterEach(() => {
  cleanup();
});

describe("CharacterSheet", () => {
  test("shows feats and skills", () => {
    render(<CharacterSheet build={hero} editable={false} perform={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Talentos" }));
    expect(screen.getByText("Esquiva")).toBeTruthy();
    expect(screen.getByText("Ataque Poderoso")).toBeTruthy();
    expect(screen.getByText("ainda sem efeito na arena")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Perícias" }));
    expect(screen.getByText(/Escalar/)).toBeTruthy();
  });

  test("compares a bag item before equipping", () => {
    render(<CharacterSheet build={hero} editable perform={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Anel de Proteção/ }));
    expect(screen.getByText(/CA \d+ → \d+/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Equipar" })).toBeTruthy();
  });

  test("stays read-only during a fight", () => {
    render(<CharacterSheet build={hero} editable={false} perform={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Anel de Proteção/ }));
    expect(screen.queryByRole("button", { name: "Equipar" })).toBeNull();
    expect(screen.getByText(/só para consulta/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Talentos" }));
    expect(screen.queryByRole("button", { name: "Editar talentos" })).toBeNull();
  });

  test("swaps a wrong feat and fills the open slot", async () => {
    const performFeats = vi.fn().mockResolvedValue(hero);
    render(<CharacterSheet build={hero} editable perform={vi.fn()} performFeats={performFeats} />);
    fireEvent.click(screen.getByRole("button", { name: "Talentos" }));
    fireEvent.click(screen.getByRole("button", { name: "Editar talentos" }));
    const save = screen.getByRole("button", { name: "Salvar talentos" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Ataque Poderoso/ }));
    fireEvent.click(screen.getByRole("button", { name: /Vitalidade/ }));
    fireEvent.click(screen.getByRole("button", { name: /Foco em Arma\+1/ }));
    fireEvent.change(screen.getByLabelText("Arma do Foco em Arma"), { target: { value: "battleaxe" } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    expect(performFeats).toHaveBeenCalledWith("c1", {
      feats: ["dodge", "toughness", "weapon-focus"],
      weaponFocusId: "battleaxe",
    });
    expect(await screen.findByRole("button", { name: "Editar talentos" })).toBeTruthy();
  });

  test("keeps the selection open when saving feats fails", async () => {
    const performFeats = vi.fn().mockRejectedValue(new Error("Falhou"));
    render(
      <CharacterSheet
        build={{ ...hero, feats: ["dodge", "power-attack", "toughness"] }}
        editable
        perform={vi.fn()}
        performFeats={performFeats}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Talentos" }));
    fireEvent.click(screen.getByRole("button", { name: "Editar talentos" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar talentos" }));
    expect(await screen.findByText("Falhou")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Salvar talentos" })).toBeTruthy();
  });
});
