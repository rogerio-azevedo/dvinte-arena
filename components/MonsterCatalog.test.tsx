/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { listMonsterCatalog } from "@/lib/data/srd/catalog";
import { MonsterCatalog } from "./MonsterCatalog";

vi.mock("./MonsterTokenPreview", () => ({
  MonsterTokenPreview: ({
    monsterId,
    size,
  }: {
    monsterId: string;
    name: string;
    size: string;
  }) => <div data-testid="monster-preview" data-monster={monsterId} data-size={size} />,
}));

afterEach(() => {
  cleanup();
});

describe("MonsterCatalog", () => {
  test("switches preview models without changing the selected sheet or other monsters", () => {
    const entries = listMonsterCatalog().filter(({ id }) =>
      ["red-dragon-adult", "red-dragon-wyrmling", "troll"].includes(id),
    );
    render(<MonsterCatalog entries={entries} />);
    const preview = screen.getByTestId("monster-preview");
    const choose = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

    choose("Codex");
    expect(preview.getAttribute("data-monster")).toBe("dragao-codex");
    expect(preview.getAttribute("data-size")).toBe("huge");
    fireEvent.click(screen.getByRole("button", { name: /filhote/i }));
    expect(preview.getAttribute("data-monster")).toBe("dragao-codex");
    expect(preview.getAttribute("data-size")).toBe("medium");
    choose("Neon");
    expect(preview.getAttribute("data-monster")).toBe("red-dragon-wyrmling");
    choose("Opus");
    expect(preview.getAttribute("data-monster")).toBe("dragao-opus");
    expect(preview.getAttribute("data-size")).toBe("medium");
    choose("Codex");
    fireEvent.click(screen.getByText("Troll"));
    expect(preview.getAttribute("data-monster")).toBe("troll");
    expect(screen.queryByRole("button", { name: "Codex" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Opus" })).toBeNull();
  });

  test("directly selects all new catalog sheets including both spider sizes", () => {
    const ids = ["hobgoblin-1st-level-warrior", "ghoul", "monstrous-spider-medium", "monstrous-spider-large"];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(4);
    render(<MonsterCatalog entries={entries} />);
    const preview = screen.getByTestId("monster-preview");
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((entry) => entry.id === id)!;
      expect(entry.token).toBe("unique");
      const cell = screen.getByRole("cell", { name: entry.name });
      fireEvent.click(cell);
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("points the only canonical Mímico sheet at its animated Large token", () => {
    const entries = listMonsterCatalog().filter(({ id }) => id === "mimic" || id === "troll");
    render(<MonsterCatalog entries={entries} />);
    fireEvent.click(screen.getByRole("cell", { name: "Mímico" }));
    const preview = screen.getByTestId("monster-preview");
    expect(preview.getAttribute("data-monster")).toBe("mimic");
    expect(preview.getAttribute("data-size")).toBe("large");
    expect(screen.queryByRole("cell", { name: /mímico jovem/i })).toBeNull();
  });

  test("selects the adult red dragon by default and updates the 3D preview size across ages", () => {
    const entries = listMonsterCatalog();
    render(<MonsterCatalog entries={entries} />);

    const preview = screen.getByTestId("monster-preview");
    expect(preview.getAttribute("data-monster")).toBe("red-dragon-adult");
    expect(preview.getAttribute("data-size")).toBe("huge");

    fireEvent.click(screen.getByRole("button", { name: /filhote/i }));
    expect(preview.getAttribute("data-monster")).toBe("red-dragon-wyrmling");
    expect(preview.getAttribute("data-size")).toBe("medium");

    fireEvent.click(screen.getByRole("button", { name: /grande wyrm/i }));
    expect(preview.getAttribute("data-monster")).toBe("red-dragon-great-wyrm");
    expect(preview.getAttribute("data-size")).toBe("colossal");
  });

  test("displays honest executable/partial/pending ability support badges for curated monsters", () => {
    const entries = listMonsterCatalog().filter(({ id }) =>
      ["wolf", "ochre-jelly", "otyugh", "mimic", "choker", "gelatinous-cube"].includes(id),
    );
    render(<MonsterCatalog entries={entries} />);

    fireEvent.click(screen.getByRole("cell", { name: "Lobo" }));
    expect(screen.getByTestId("monster-support-badge").textContent).toBe("Executável");
    expect(screen.getByText(/Derrubar pós-mordida/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("cell", { name: "Mímico" }));
    expect(screen.getByTestId("monster-support-badge").textContent).toBe("Parcialmente executável");
    expect(screen.getByText(/Adesivo \(Força CD 16\)/i)).toBeTruthy();
    expect(screen.getByText(/Prender armas \/ Solvente/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("cell", { name: "Otyugh" }));
    expect(screen.getByTestId("monster-support-badge").textContent).toBe("Parcialmente executável");
    expect(screen.getByText(/Agarrar Melhorado \(2 tentáculos/i)).toBeTruthy();
    expect(screen.getByText(/Doença \(Febre da Imundície\)/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("cell", { name: "Cubo gelatinoso" }));
    expect(screen.getByTestId("monster-support-badge").textContent).toBe("Em implementação");
  });
});
