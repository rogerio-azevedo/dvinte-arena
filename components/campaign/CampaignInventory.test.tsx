/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { equipItem, unequipItem } from "@/lib/game/inventory";
import type { CharacterBuild } from "@/lib/rules/types";
import { CampaignInventory } from "./CampaignInventory";

vi.mock("@/components/TokenPreview", () => ({
  TokenPreview: ({ tokenId }: { tokenId: string }) => <div data-testid="token-preview" data-token={tokenId} />,
}));

const helena: CharacterBuild = {
  id: "valdoria-hero-helena",
  name: "Helena",
  raceId: "human",
  classId: "cleric",
  level: 3,
  alignment: "NB",
  baseScores: { str: 12, dex: 10, con: 14, int: 10, wis: 15, cha: 13 },
  skillRanks: { heal: 6 },
  feats: ["dodge", "toughness"],
  weaponId: "light-crossbow",
  armorId: "leather",
  shieldId: null,
  gear: { arms: "bracers-armor-1" },
  spells: ["cure-light-wounds"],
  xp: 4517,
  bag: ["plus1-leather", "dagger"],
};

const sariel: CharacterBuild = {
  id: "valdoria-hero-sariel",
  name: "Sariel",
  raceId: "elf",
  classId: "wizard",
  level: 3,
  alignment: "CB",
  baseScores: { str: 8, dex: 14, con: 12, int: 15, wis: 12, cha: 10 },
  skillRanks: { concentration: 6 },
  feats: ["improved-initiative"],
  weaponId: "quarterstaff",
  armorId: null,
  shieldId: null,
  spells: ["magic-missile"],
  xp: 4517,
  bag: ["ring-protection-1"],
};

afterEach(() => {
  cleanup();
});

describe("CampaignInventory", () => {
  test("opens the full CharacterSheet modal for a clicked party hero and switches heroes", () => {
    render(<CampaignInventory party={[helena, sariel]} onChange={vi.fn()} />);

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByTestId("token-preview")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Sariel/ }));

    const dialog = screen.getByRole("dialog", { name: "Ficha e inventário do grupo" });
    expect(dialog).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Sariel" })).toBeTruthy();
    expect(screen.getByTestId("token-preview")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mochila" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Talentos" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Perícias" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Magias" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Talentos" }));
    expect(screen.getByText("Iniciativa Aprimorada")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Editar talentos" })).toBeNull();

    fireEvent.click(within(dialog).getByRole("button", { name: "Helena" }));
    expect(screen.getByRole("heading", { name: "Helena" })).toBeTruthy();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("equips and unequips local campaign items via the CharacterSheet without calling global API", async () => {
    let party = [helena, sariel];
    const onChange = vi.fn((heroId, command) => {
      const target = party.find((item) => item.id === heroId)!;
      const result =
        command.action === "equip"
          ? equipItem(target, command.itemId, command.slot)
          : unequipItem(target, command.slot);
      if (!result.ok) throw new Error(result.error);
      party = party.map((item) => (item.id === heroId ? result.build : item));
      return result.build;
    });

    const { rerender } = render(<CampaignInventory party={party} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Abrir ficha" }));
    fireEvent.click(screen.getByRole("button", { name: /Couro \+1/ }));
    expect(screen.getByText(/CA \d+ → \d+/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Equipar" }));

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(helena.id, {
        action: "equip",
        itemId: "plus1-leather",
        slot: "armor",
      });
    });

    rerender(<CampaignInventory party={party} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /Adaga/ }));
    fireEvent.click(screen.getByRole("button", { name: "Equipar como secundária" }));

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(helena.id, {
        action: "equip",
        itemId: "dagger",
        slot: "weapon2",
      });
    });

    rerender(<CampaignInventory party={party} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /Braçadeiras da Armadura \+1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Remover" }));

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(helena.id, {
        action: "unequip",
        slot: "arms",
      });
    });
  });

  test("surfaces equipment errors inside the sheet modal and supports single-hero coop view", async () => {
    const onChange = vi.fn(() => {
      throw new Error("Edite o equipamento local apenas entre os encontros.");
    });

    render(<CampaignInventory party={[sariel]} onChange={onChange} />);

    expect(screen.getByText(/Sariel · Nível 3/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Abrir ficha" }));
    fireEvent.click(screen.getByRole("button", { name: /Anel de Proteção \+1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Equipar" }));

    expect(await screen.findByText("Edite o equipamento local apenas entre os encontros.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("edits hero token locally inside the campaign modal without calling global API", async () => {
    let party = [helena, sariel];
    const onChangeToken = vi.fn((heroId: string, tokenId: string) => {
      party = party.map((item) => (item.id === heroId ? { ...item, tokenId } : item));
      return party.find((item) => item.id === heroId)!;
    });

    const { rerender } = render(
      <CampaignInventory party={party} onChange={vi.fn()} onChangeToken={onChangeToken} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Abrir ficha" }));
    expect(screen.getByTestId("token-preview").getAttribute("data-token")).toBe("dvinte-clerigo");
    fireEvent.click(screen.getByRole("button", { name: "Editar token" }));
    fireEvent.click(screen.getByRole("button", { name: /Clériga · feminino/ }));
    expect(screen.getByTestId("token-preview").getAttribute("data-token")).toBe("solar-cleric-f");
    fireEvent.click(screen.getByRole("button", { name: "Salvar token" }));

    await waitFor(() => {
      expect(onChangeToken).toHaveBeenCalledWith(helena.id, "solar-cleric-f");
    });

    rerender(<CampaignInventory party={party} onChange={vi.fn()} onChangeToken={onChangeToken} />);
    expect(screen.getByTestId("token-preview").getAttribute("data-token")).toBe("solar-cleric-f");
  });
});
