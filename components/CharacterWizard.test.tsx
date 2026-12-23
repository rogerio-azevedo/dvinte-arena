/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { CharacterBuild } from "@/lib/rules/types";
import { CharacterWizard } from "./CharacterWizard";

vi.mock("./TokenPreview", () => ({
  TokenPreview: ({ tokenId }: { tokenId: string }) => (
    <div data-testid="mock-token-preview">{tokenId}</div>
  ),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function goToAttributesStep(options: { name: string; level?: number; raceName?: string; className?: string }) {
  fireEvent.change(screen.getByPlaceholderText("Ex.: Lyra Ventoforte"), {
    target: { value: options.name },
  });
  if (options.level !== undefined) {
    fireEvent.change(screen.getByLabelText(/Nível/i), {
      target: { value: String(options.level) },
    });
  }
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

  if (options.raceName) {
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${options.raceName}`) }));
  }
  if (options.className) {
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${options.className}`) }));
  }
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
}

describe("CharacterWizard extra level ability points", () => {
  test("does not show extra level points for level 1 characters", () => {
    render(<CharacterWizard onComplete={vi.fn()} />);
    goToAttributesStep({ name: "Lira" });

    expect(screen.queryByText(/Extras de nível/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Usar matriz 15–8" }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    expect(screen.getByRole("heading", { name: "Perícias e talentos" })).toBeTruthy();
  });

  test("shows 4 extra level points for a level 16 character, enforces distribution, and updates preview and build", async () => {
    const completed: CharacterBuild[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (String(input) === "/api/characters" && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as CharacterBuild;
        return new Response(JSON.stringify({ character: body }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      throw new Error(`Unexpected fetch: ${String(input)}`);
    });

    render(
      <CharacterWizard
        onComplete={({ build }) => {
          completed.push(build);
        }}
      />,
    );

    goToAttributesStep({
      name: "Valandil Elarion",
      level: 16,
      raceName: "Elfo",
      className: "Feiticeiro",
    });

    expect(screen.getByText(/Extras de nível: restam/i).textContent).toContain("4 de 4");
    expect(
      screen.getByText("Nível 16 concede 4 pontos extras de atributo (+1 nos níveis 4, 8, 12 e 16)."),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Usar matriz 15–8" }));

    // Trying to continue before spending the 4 extra level points must be blocked
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByText("Distribua os 4 pontos extras de nível.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Atributos" })).toBeTruthy();

    const addCha = screen.getByRole("button", {
      name: "Adicionar ponto extra de nível em Carisma",
    });
    const addCon = screen.getByRole("button", {
      name: "Adicionar ponto extra de nível em Constituição",
    });

    // Before level bonuses: Elf Sorcerer 16 with Con 13 - 2 = 11 (+0) and Vitalidade has PV 52
    expect(screen.getByText("PV 52")).toBeTruthy();

    // Distribute +3 Carisma and +1 Constituição
    fireEvent.click(addCha);
    fireEvent.click(addCha);
    fireEvent.click(addCha);
    fireEvent.click(addCon);

    expect(screen.getByText(/Extras de nível: restam/i).textContent).toContain("0 de 4");
    expect((addCha as HTMLButtonElement).disabled).toBe(true);
    // After +1 Con (12, +1): PV rises by 16 to 68
    expect(screen.getByText("PV 68")).toBeTruthy();

    // Advance to Perícias e talentos (Elfo Feiticeiro 16 has 6 feat slots; Vitalidade already selected)
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByRole("heading", { name: "Perícias e talentos" })).toBeTruthy();

    for (const featLabel of [
      /^Esquiva/i,
      /^Iniciativa Aprimorada/i,
      /^Vontade de Ferro/i,
      /^Reflexos Rápidos/i,
      /^Acrobático/i,
    ]) {
      fireEvent.click(screen.getByRole("button", { name: featLabel }));
    }
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    // Equipamento
    expect(screen.getByRole("heading", { name: "Equipamento" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    // Magias (auto-filled)
    expect(screen.getByRole("heading", { name: "Magias" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    // Aparência
    expect(screen.getByRole("heading", { name: "Aparência" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    // Revisão -> Salvar
    expect(screen.getByRole("heading", { name: "Revisão" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Salvar personagem" }));

    await waitFor(() => expect(completed).toHaveLength(1));
    expect(completed[0]!.level).toBe(16);
    expect(completed[0]!.levelScores).toEqual({ cha: 3, con: 1 });
  });

  test("clamps allocated extra level points when lowering character level", () => {
    render(<CharacterWizard initialLevel={16} onComplete={vi.fn()} />);
    goToAttributesStep({ name: "Theren" });

    const addCha = screen.getByRole("button", {
      name: "Adicionar ponto extra de nível em Carisma",
    });
    fireEvent.click(addCha);
    fireEvent.click(addCha);
    fireEvent.click(addCha);
    fireEvent.click(addCha);
    expect(screen.getByText(/Extras de nível: restam/i).textContent).toContain("0 de 4");

    // Go back to Identidade and drop level from 16 to 8 (budget = 2)
    fireEvent.click(screen.getByRole("button", { name: /Identidade/i }));
    fireEvent.change(screen.getByLabelText(/Nível/i), { target: { value: "8" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    expect(screen.getByText(/Extras de nível: restam/i).textContent).toContain("0 de 2");
    expect(
      screen.getByText("Nível 8 concede 2 pontos extras de atributo (+1 nos níveis 4 e 8)."),
    ).toBeTruthy();
  });
});
