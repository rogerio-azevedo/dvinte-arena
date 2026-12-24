/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { pointBuyTotal } from "@/lib/rules/character";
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

function goToAttributesStep(options: {
  name: string;
  level?: number;
  raceName?: string;
  className?: string;
  deityName?: string;
  domains?: string[];
}) {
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
  if (options.deityName) {
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${options.deityName}`) }));
  }
  if (options.domains) {
    for (const domainName of options.domains) {
      fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${domainName}`) }));
    }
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

describe("CharacterWizard campaign point-buy tier selector", () => {
  test("lists all 5 campaign tiers, supports 32-point Forte creation, and saves pointBuyBudget", async () => {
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
    goToAttributesStep({ name: "Garrick Forte" });

    const tierSelect = screen.getByLabelText("Nível de campanha") as HTMLSelectElement;
    expect(tierSelect.value).toBe("25");
    expect(Array.from(tierSelect.options).map((option) => option.textContent)).toEqual([
      "Fraca · 15 pts",
      "Desafiadora · 22 pts",
      "Média (padrão) · 25 pts",
      "Difícil · 28 pts",
      "Forte · 32 pts",
    ]);

    // Switch to Forte (32 pts)
    fireEvent.change(tierSelect, { target: { value: "32" } });
    expect(screen.getByText(/Compra de pontos: restam/i).textContent).toContain("32 de 32");

    // Trying to continue before spending 32 points must report 32
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByText("A compra de pontos deve somar exatamente 32.")).toBeTruthy();

    // Apply the 32-point preset array
    fireEvent.click(screen.getByRole("button", { name: "Usar matriz 16–8" }));
    expect(screen.getByText(/Compra de pontos: restam/i).textContent).toContain("0 de 32");

    // Complete wizard
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByRole("heading", { name: "Perícias e talentos" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Esquiva/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Iniciativa Aprimorada/i }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByText("Compra de pontos: Forte · 32 pontos")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Salvar personagem" }));

    await waitFor(() => expect(completed).toHaveLength(1));
    expect(completed[0]!.pointBuyBudget).toBe(32);
    expect(pointBuyTotal(completed[0]!.baseScores)).toBe(32);
  });

  test("clamps spent ability scores when lowering campaign tier and offers matching presets for all tiers", () => {
    render(<CharacterWizard onComplete={vi.fn()} />);
    goToAttributesStep({ name: "Kael" });

    const tierSelect = screen.getByLabelText("Nível de campanha") as HTMLSelectElement;

    // Spend 32 points using the Forte preset
    fireEvent.change(tierSelect, { target: { value: "32" } });
    fireEvent.click(screen.getByRole("button", { name: "Usar matriz 16–8" }));
    expect(screen.getByText(/Compra de pontos: restam/i).textContent).toContain("0 de 32");

    // Lowering to Fraca (15 pts) clamps scores so remaining is never negative
    fireEvent.change(tierSelect, { target: { value: "15" } });
    const summary = screen.getByText(/Compra de pontos: restam/i).textContent ?? "";
    const match = summary.match(/restam\s+(-?\d+)\s+de\s+15/);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBeGreaterThanOrEqual(0);

    // Every tier's preset fills its exact budget to 0 remaining
    const expectedPresets: [string, string][] = [
      ["15", "Usar matriz 13–8"],
      ["22", "Usar matriz 15–8"],
      ["25", "Usar matriz 15–8"],
      ["28", "Usar matriz 16–8"],
      ["32", "Usar matriz 16–8"],
    ];
    for (const [points, buttonLabel] of expectedPresets) {
      fireEvent.change(tierSelect, { target: { value: points } });
      fireEvent.click(screen.getByRole("button", { name: buttonLabel }));
      expect(screen.getByText(/Compra de pontos: restam/i).textContent).toContain(
        `0 de ${points}`,
      );
    }
  });
});

describe("CharacterWizard Divine Metamagic and metamagic feats", () => {
  test("creates a level 6 Human Cleric with Extend Spell, Persistent Spell, Divine Metamagic and Extra Turning", async () => {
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
      name: "Jozan Persistente",
      level: 6,
      raceName: "Humano",
      className: "Clérigo",
      deityName: "Pelor",
      domains: ["Domínio do Sol", "Domínio da Cura"],
    });

    // Sun domain shows 1/day Greater Turning right in the preview sidebar
    expect(screen.getByText("Expulsões Maiores/dia: 1")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Usar matriz 15–8" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Adicionar ponto extra de nível em Sabedoria" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    expect(screen.getByRole("heading", { name: "Perícias e talentos" })).toBeTruthy();

    // Remove default Vitalidade via the sibling decrement button
    fireEvent.click(screen.getByRole("button", { name: "Remover uma cópia de Vitalidade" }));

    const featSearch = screen.getByPlaceholderText("Buscar talento");

    // 1) Estender Magia
    fireEvent.change(featSearch, { target: { value: "Estender" } });
    fireEvent.click(screen.getByRole("button", { name: /^Estender Magia/i }));

    // 2) Magia Persistente (buscando por "persist spell")
    fireEvent.change(featSearch, { target: { value: "persist spell" } });
    fireEvent.click(screen.getByRole("button", { name: /^Magia Persistente/i }));

    // 3) Metamagia Divina (buscando por "dmm")
    fireEvent.change(featSearch, { target: { value: "dmm" } });
    fireEvent.click(screen.getByRole("button", { name: /^Metamagia Divina/i }));

    // 4) Expulsão Adicional (buscando por "expulsao extra")
    fireEvent.change(featSearch, { target: { value: "expulsao extra" } });
    fireEvent.click(screen.getByRole("button", { name: /^Expulsão Adicional/i }));

    // Must choose which metamagic feat Divine Metamagic applies to
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByText("Escolha o talento metamágico da Metamagia Divina.")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Talento metamágico da Metamagia Divina"), {
      target: { value: "persistent-spell" },
    });

    // Preview shows daily Turn Undead attempts (Cha 8 -> -1, 3 - 1 + 4 = 6) and chosen DMM feat
    expect(screen.getByText("Expulsões/dia: 6")).toBeTruthy();
    expect(screen.getByText(/Metamagia Divina \(Magia Persistente\)/)).toBeTruthy();

    // Search specific Knowledge subskills without accents and invest ranks in Conhecimento (Religião)
    const skillSearch = screen.getByPlaceholderText("Buscar perícia");
    fireEvent.change(skillSearch, { target: { value: "religiao" } });
    expect(screen.getByText("Conhecimento (Religião)")).toBeTruthy();
    fireEvent.change(skillSearch, { target: { value: "conhecimento" } });
    expect(screen.getByText("Conhecimento (Arcano)")).toBeTruthy();
    expect(screen.getByText("Conhecimento (Planos)")).toBeTruthy();
    expect(screen.getByText("Conhecimento (História)")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Equipamento
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Magias
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Aparência
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Revisão
    fireEvent.click(screen.getByRole("button", { name: "Salvar personagem" }));

    await waitFor(() => expect(completed).toHaveLength(1));
    expect(completed[0]!.feats).toEqual([
      "extend-spell",
      "persistent-spell",
      "divine-metamagic",
      "extra-turning",
    ]);
    expect(completed[0]!.divineMetamagicFeatId).toBe("persistent-spell");
    expect(completed[0]!.deityId).toBe("pelor");
    expect(completed[0]!.domains).toEqual(["domain:sun", "domain:healing"]);
  });

  test("requires choosing a deity or Cause/Ideal and 2 Cleric domains in Raça e classe and applies domain class skills", () => {
    render(<CharacterWizard onComplete={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText("Ex.: Lyra Ventoforte"), {
      target: { value: "Pelorino" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    fireEvent.click(screen.getByRole("button", { name: /^Clérigo/ }));

    // Cannot proceed without selecting a deity or Cause/Ideal
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(
      screen.getByText("Escolha uma divindade ou devoção a uma Causa/Ideal para o Clérigo."),
    ).toBeTruthy();

    // Pick Causa ou Ideal to unlock all 22 core domains
    fireEvent.click(screen.getByRole("button", { name: /^Causa ou Ideal/ }));

    // Cannot proceed without selecting 2 domains
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByText("Escolha 2 domínios para o Clérigo.")).toBeTruthy();

    // Search and pick Domínio do Sol and Domínio da Viagem (grants Sobrevivência as class skill)
    const domainSearch = screen.getByLabelText("Buscar domínio de Clérigo");
    fireEvent.change(domainSearch, { target: { value: "sol" } });
    fireEvent.click(screen.getByRole("button", { name: /^Domínio do Sol/ }));
    fireEvent.change(domainSearch, { target: { value: "viagem" } });
    fireEvent.click(screen.getByRole("button", { name: /^Domínio da Viagem/ }));

    expect(screen.getByText("2 de 2 escolhidos")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByRole("heading", { name: "Atributos" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Usar matriz 15–8" }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByRole("heading", { name: "Perícias e talentos" })).toBeTruthy();

    // Sobrevivência should appear as a class skill (máx. 4 at level 1) thanks to Domínio da Viagem
    const skillSearch = screen.getByPlaceholderText("Buscar perícia");
    fireEvent.change(skillSearch, { target: { value: "sobrevivencia" } });
    expect(screen.getByText("Sobrevivência")).toBeTruthy();
    expect(screen.getByText(/máx\. 4/)).toBeTruthy();
  });
});

describe("CharacterWizard religion and deity catalog", () => {
  test("filters Cleric alignments and domains by deity, enforces racial deities, and unlocks War domain favored weapon", () => {
    render(<CharacterWizard onComplete={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText("Ex.: Lyra Ventoforte"), {
      target: { value: "Aldric de Heironeous" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(screen.getByRole("button", { name: /^Clérigo/ }));

    // Human Cleric cannot pick racial deity Moradin
    const moradinBtn = screen.getByRole("button", { name: /^Moradin/ }) as HTMLButtonElement;
    expect(moradinBtn.disabled).toBe(true);
    expect(moradinBtn.textContent).toContain("Clérigos: somente Anão");

    // Switching to Dwarf unlocks Moradin; switching back to Human clears Moradin
    fireEvent.click(screen.getByRole("button", { name: /^Anão/ }));
    expect((screen.getByRole("button", { name: /^Moradin/ }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: /^Moradin/ }));
    expect(screen.getByText("Divindade: Moradin (LB) · Martelo de guerra")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Humano/ }));
    expect(screen.queryByText("Divindade: Moradin (LB) · Martelo de guerra")).toBeNull();

    // Search and pick Heironeous (LB): only LB, NB, LN alignments and Bem, Ordem, Guerra domains
    const deitySearch = screen.getByLabelText("Buscar divindade");
    fireEvent.change(deitySearch, { target: { value: "heironeous" } });
    fireEvent.click(screen.getByRole("button", { name: /^Heironeous/ }));

    expect(screen.getByText("Até 1 passo de Heironeous (LB)")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Caótico e Mau" })).toBeNull();
    expect(screen.getByRole("button", { name: "Leal e Bom" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Leal e Neutro" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Domínio da Viagem/ })).toBeNull();

    // Pick Domínio do Bem and Domínio da Guerra while NB/LB, then switch alignment to LN
    fireEvent.click(screen.getByRole("button", { name: "Leal e Bom" }));
    fireEvent.click(screen.getByRole("button", { name: /^Domínio do Bem/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Domínio da Guerra/ }));
    expect(screen.getByText("2 de 2 escolhidos")).toBeTruthy();

    // Switching to LN drops Domínio do Bem and disables it
    fireEvent.click(screen.getByRole("button", { name: "Leal e Neutro" }));
    expect(screen.getByText("1 de 2 escolhidos")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: /^Domínio do Bem/ }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /^Domínio da Ordem/ }));
    expect(screen.getByText("2 de 2 escolhidos")).toBeTruthy();

    // Advance to Equipamento: Heironeous's Espada longa must be listed as proficient via Domínio da Guerra
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Atributos
    fireEvent.click(screen.getByRole("button", { name: "Usar matriz 15–8" }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Perícias e talentos
    fireEvent.click(screen.getByRole("button", { name: /^Esquiva/i }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Equipamento
    expect(screen.getByRole("button", { name: /^Espada longa/i })).toBeTruthy();
  });

  test("lets non-clerics optionally choose any deity (including racial deities as lay worshippers) and saves deityId", async () => {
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

    fireEvent.change(screen.getByPlaceholderText("Ex.: Lyra Ventoforte"), {
      target: { value: "Garrick Devoto" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    // Fighter defaults to Sem religião (optional)
    expect(screen.getByText("Opcional · Sem religião")).toBeTruthy();

    // Can search any of the 19 deities (e.g. Moradin even as a Human Fighter!)
    fireEvent.change(screen.getByLabelText("Buscar divindade"), {
      target: { value: "moradin" },
    });
    const moradinBtn = screen.getByRole("button", { name: /^Moradin/ }) as HTMLButtonElement;
    expect(moradinBtn.disabled).toBe(false);
    fireEvent.click(moradinBtn);
    expect(screen.getByText("Divindade: Moradin (LB) · Martelo de guerra")).toBeTruthy();

    // Complete wizard and verify deityId is persisted
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Atributos
    fireEvent.click(screen.getByRole("button", { name: "Usar matriz 15–8" }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Perícias e talentos
    fireEvent.click(screen.getByRole("button", { name: /^Esquiva/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Iniciativa Aprimorada/i }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Equipamento
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Aparência
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Revisão
    expect(screen.getByText(/Religião: Moradin \(Deus dos Anões/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Salvar personagem" }));

    await waitFor(() => expect(completed).toHaveLength(1));
    expect(completed[0]!.deityId).toBe("moradin");
  });
});
