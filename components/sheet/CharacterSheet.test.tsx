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
  feats: ["dodge", "run"],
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
    expect(screen.getByText("Corrida")).toBeTruthy();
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

  test("equips a bag weapon in hand or as the secondary weapon", () => {
    const perform = vi.fn().mockResolvedValue(hero);
    render(
      <CharacterSheet
        build={{ ...hero, bag: [], secondaryWeaponId: "dagger" }}
        editable
        perform={perform}
      />,
    );
    expect(screen.getByText("Adaga")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Adaga/ }));
    fireEvent.click(screen.getByRole("button", { name: "Remover" }));
    expect(perform).toHaveBeenCalledWith("c1", { action: "unequip", slot: "weapon2" });

    cleanup();
    const bagPerform = vi.fn().mockResolvedValue(hero);
    render(<CharacterSheet build={{ ...hero, bag: ["dagger"] }} editable perform={bagPerform} />);
    fireEvent.click(screen.getByRole("button", { name: /Adaga/ }));
    expect(screen.getByRole("button", { name: "Equipar na mão" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Equipar como secundária" }));
    expect(bagPerform).toHaveBeenCalledWith("c1", { action: "equip", itemId: "dagger", slot: "weapon2" });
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
    fireEvent.click(screen.getByRole("button", { name: /Corrida/ }));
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
        build={{ ...hero, feats: ["dodge", "run", "toughness"] }}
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

  test("allows editing equipment while keeping feats read-only when featsEditable is false", () => {
    render(<CharacterSheet build={hero} editable featsEditable={false} perform={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Anel de Proteção/ }));
    expect(screen.getByRole("button", { name: "Equipar" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Talentos" }));
    expect(screen.getByText("Esquiva")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Editar talentos" })).toBeNull();
  });

  test("clears selected item when switching to another party hero", () => {
    const onSelectHero = vi.fn();
    const { rerender } = render(
      <CharacterSheet
        build={hero}
        editable
        party={[
          { id: hero.id, name: hero.name },
          { id: "c2", name: "Sariel" },
        ]}
        onSelectHero={onSelectHero}
        perform={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Anel de Proteção/ }));
    expect(screen.getByRole("button", { name: "Equipar" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sariel" }));
    expect(onSelectHero).toHaveBeenCalledWith("c2");
    rerender(
      <CharacterSheet
        build={{ ...hero, id: "c2", name: "Sariel", bag: [] }}
        editable
        party={[
          { id: hero.id, name: hero.name },
          { id: "c2", name: "Sariel" },
        ]}
        onSelectHero={onSelectHero}
        perform={vi.fn()}
      />,
    );
    expect(screen.getByText("Escolha um item para ver o que muda.")).toBeTruthy();
  });
});
