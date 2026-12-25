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
  if (options.raceName) {
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${options.raceName}`) }));
  }
  if (options.className) {
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${options.className}`) }));
  }
  // Passo 1 -> Passo 2 (Fé e tendência)
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

  if (options.deityName) {
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${options.deityName}`) }));
  }
  if (options.domains) {
    for (const domainName of options.domains) {
      fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${domainName}`) }));
    }
  }
  // Passo 2 -> Passo 3 (Atributos)
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
}

describe("CharacterWizard extra level ability points", () => {
  test("does not show extra level points for level 1 characters", () => {
    render(<CharacterWizard onComplete={vi.fn()} />);
    goToAttributesStep({ name: "Lira" });

    expect(screen.queryByText(/Extras de nível/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Distribuir pontos automaticamente/i }));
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

    fireEvent.click(screen.getByRole("button", { name: /Distribuir pontos automaticamente/i }));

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

    // Elf Sorcerer 16 with smart array has Con 13 - 2 = 11 (+0) and Vitalidade => PV 52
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

    // Retrato e físico
    expect(screen.getByRole("heading", { name: "Retrato e físico" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    // Revisão -> Forjar personagem
    expect(screen.getByRole("heading", { name: "Revisão" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Forjar personagem" }));

    await waitFor(() => expect(completed).toHaveLength(1));
    expect(completed[0]!.level).toBe(16);
    expect(completed[0]!.levelScores).toEqual({ cha: 3, con: 1 });
    // Smart distribution gave Sorcerer 16 base CHA (focused profile, not STR!)
    expect(completed[0]!.baseScores.cha).toBe(16);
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

    // Jump back freely to Raça e classe and drop level from 16 to 8 (budget = 2)
    fireEvent.click(screen.getByRole("button", { name: /Raça e classe/i }));
    fireEvent.change(screen.getByLabelText(/Nível/i), { target: { value: "8" } });
    fireEvent.click(screen.getByRole("button", { name: /Atributos/i }));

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

    // Apply the 32-point smart auto-distribution
    fireEvent.click(screen.getByRole("button", { name: /Distribuir pontos automaticamente/i }));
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
    fireEvent.click(screen.getByRole("button", { name: "Forjar personagem" }));

    await waitFor(() => expect(completed).toHaveLength(1));
    expect(completed[0]!.pointBuyBudget).toBe(32);
    expect(pointBuyTotal(completed[0]!.baseScores)).toBe(32);
  });

  test("clamps spent ability scores when lowering campaign tier and offers matching presets for all tiers", () => {
    render(<CharacterWizard onComplete={vi.fn()} />);
    goToAttributesStep({ name: "Kael" });

    const tierSelect = screen.getByLabelText("Nível de campanha") as HTMLSelectElement;

    fireEvent.change(tierSelect, { target: { value: "32" } });
    fireEvent.click(screen.getByRole("button", { name: /Distribuir pontos automaticamente/i }));
    expect(screen.getByText(/Compra de pontos: restam/i).textContent).toContain("0 de 32");

    fireEvent.change(tierSelect, { target: { value: "15" } });
    const summary = screen.getByText(/Compra de pontos: restam/i).textContent ?? "";
    const match = summary.match(/restam\s+(-?\d+)\s+de\s+15/);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBeGreaterThanOrEqual(0);

    for (const points of ["15", "22", "25", "28", "32"]) {
      fireEvent.change(tierSelect, { target: { value: points } });
      fireEvent.click(screen.getByRole("button", { name: /Distribuir pontos automaticamente/i }));
      expect(screen.getByText(/Compra de pontos: restam/i).textContent).toContain(
        `0 de ${points}`,
      );
    }
  });
});

describe("CharacterWizard Divine Metamagic and religion/domains", () => {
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

    expect(screen.getByText("Expulsões Maiores/dia: 1")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Distribuir pontos automaticamente/i }));
    fireEvent.click(
      screen.getByRole("button", { name: "Adicionar ponto extra de nível em Sabedoria" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    expect(screen.getByRole("heading", { name: "Perícias e talentos" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Remover uma cópia de Vitalidade" }));

    const featSearch = screen.getByPlaceholderText("Buscar talento");

    fireEvent.change(featSearch, { target: { value: "Estender" } });
    fireEvent.click(screen.getByRole("button", { name: /^Estender Magia/i }));

    fireEvent.change(featSearch, { target: { value: "persist spell" } });
    fireEvent.click(screen.getByRole("button", { name: /^Magia Persistente/i }));

    fireEvent.change(featSearch, { target: { value: "dmm" } });
    fireEvent.click(screen.getByRole("button", { name: /^Metamagia Divina/i }));

    fireEvent.change(featSearch, { target: { value: "expulsao extra" } });
    fireEvent.click(screen.getByRole("button", { name: /^Expulsão Adicional/i }));

    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByText("Escolha o talento metamágico da Metamagia Divina.")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Talento metamágico da Metamagia Divina"), {
      target: { value: "persistent-spell" },
    });

    // Smart Cleric array puts 12 in CHA (+1): 3 base + 1 CHA + 4 Extra Turning = 8
    expect(screen.getByText("Expulsões/dia: 8")).toBeTruthy();
    expect(screen.getByText(/Metamagia Divina \(Magia Persistente\)/)).toBeTruthy();

    const skillSearch = screen.getByPlaceholderText("Buscar perícia");
    fireEvent.change(skillSearch, { target: { value: "religiao" } });
    expect(screen.getByText("Conhecimento (Religião)")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Equipamento
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Magias
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Retrato e físico
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Revisão
    fireEvent.click(screen.getByRole("button", { name: "Forjar personagem" }));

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

  test("requires deity or Cause/Ideal and 2 Cleric domains and applies domain class skills", () => {
    render(<CharacterWizard onComplete={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText("Ex.: Lyra Ventoforte"), {
      target: { value: "Pelorino" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Clérigo/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(
      screen.getByText("Escolha uma divindade ou devoção a uma Causa/Ideal para o Clérigo."),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /^Causa ou Ideal/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByText("Escolha 2 domínios para o Clérigo.")).toBeTruthy();

    const domainSearch = screen.getByLabelText("Buscar domínio de Clérigo");
    fireEvent.change(domainSearch, { target: { value: "sol" } });
    fireEvent.click(screen.getByRole("button", { name: /^Domínio do Sol/ }));
    fireEvent.change(domainSearch, { target: { value: "viagem" } });
    fireEvent.click(screen.getByRole("button", { name: /^Domínio da Viagem/ }));

    expect(screen.getByText("2 de 2 escolhidos")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByRole("heading", { name: "Atributos" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Distribuir pontos automaticamente/i }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    const skillSearch = screen.getByPlaceholderText("Buscar perícia");
    fireEvent.change(skillSearch, { target: { value: "sobrevivencia" } });
    expect(screen.getByText("Sobrevivência")).toBeTruthy();
    expect(screen.getByText(/máx\. 4/)).toBeTruthy();
  });

  test("filters Cleric alignments and domains by deity, enforces racial deities, and unlocks War domain weapon", () => {
    render(<CharacterWizard onComplete={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText("Ex.: Lyra Ventoforte"), {
      target: { value: "Aldric de Heironeous" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Clérigo/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    // Human Cleric cannot pick racial deity Moradin
    const moradinBtn = screen.getByRole("button", { name: /^Moradin/ }) as HTMLButtonElement;
    expect(moradinBtn.disabled).toBe(true);
    expect(moradinBtn.textContent).toContain("Clérigos: somente Anão");

    // Search and pick Heironeous (LB): only LB, NB, LN alignments enabled in 3x3 matrix
    const deitySearch = screen.getByLabelText("Buscar divindade");
    fireEvent.change(deitySearch, { target: { value: "heironeous" } });
    fireEvent.click(screen.getByRole("button", { name: /^Heironeous/ }));

    expect(screen.getByText("Até 1 passo de Heironeous (LB)")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: /Caótico e Mau/i }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: /Leal e Bom/i }) as HTMLButtonElement).disabled,
    ).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: /Leal e Bom/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Domínio do Bem/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Domínio da Guerra/ }));
    expect(screen.getByText("2 de 2 escolhidos")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Leal e Neutro/i }));
    expect(screen.getByText("1 de 2 escolhidos")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: /^Domínio do Bem/ }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /^Domínio da Ordem/ }));
    expect(screen.getByText("2 de 2 escolhidos")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Atributos
    fireEvent.click(screen.getByRole("button", { name: /Distribuir pontos automaticamente/i }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Perícias e talentos
    fireEvent.click(screen.getByRole("button", { name: /^Iniciativa Aprimorada/i }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Equipamento
    expect(screen.getByRole("button", { name: /^Espada longa/i })).toBeTruthy();
  });
});

describe("CharacterWizard Forja de Heróis: archetypes, 4d6 rolling, physical profile & portraits", () => {
  test("hydrates the Clérigo Solar (Gaspar Stronghorn) archetype in 1 click and saves physical traits + portrait", async () => {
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

    fireEvent.click(screen.getByRole("button", { name: /Arquétipos prontos/i }));
    fireEvent.click(screen.getByRole("button", { name: /Clérigo Solar/i }));

    // Jump straight to Revisão via non-linear stepper — archetype is 100% ready!
    fireEvent.click(screen.getByRole("button", { name: /Revisão/i }));
    expect(screen.getByText(/Ficha completa e validada/i)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Gaspar Stronghorn" })).toBeTruthy();
    expect(screen.getByText(/175 cm \/ 70 kg/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Forjar personagem" }));
    await waitFor(() => expect(completed).toHaveLength(1));
    expect(completed[0]!.name).toBe("Gaspar Stronghorn");
    expect(completed[0]!.deityId).toBe("pelor");
    expect(completed[0]!.profile).toMatchObject({
      gender: "Masculino",
      age: 40,
      heightCm: 175,
      weightKg: 70,
      eyes: "Castanhos",
      hair: "Brancos",
      skin: "Branca",
    });
    expect(completed[0]!.portrait).toEqual({ kind: "gallery", id: "human-cleric-m-elder" });
  });

  test("supports classic 4d6 drop-lowest rolling, physical PHB 3.5 roll, and portrait gallery selection", async () => {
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

    // Pick Dwarf Fighter
    fireEvent.click(screen.getByRole("button", { name: /^Anão/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Fé e tendência
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Atributos

    // Switch to 4d6 drop lowest
    fireEvent.click(screen.getByRole("tab", { name: /Rolagem 4d6/i }));
    expect(screen.getByText(/Bandeja 4d6/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Perícias e talentos
    fireEvent.click(screen.getByRole("button", { name: /^Iniciativa Aprimorada/i }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Equipamento
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Retrato e físico

    // Fill name & roll physical PHB 3.5 + swatches
    fireEvent.change(screen.getByLabelText("Nome do personagem"), {
      target: { value: "Thorin Pedra-Funda" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Masculino" }));
    fireEvent.click(screen.getByRole("button", { name: /Rolar PHB 3\.5/i }));
    expect(screen.getByRole("status").textContent).toContain("PHB 3.5");
    fireEvent.click(screen.getByRole("button", { name: "Âmbar" }));

    // Switch to Portrait Gallery tab and choose Dwarf Fighter portrait
    fireEvent.click(screen.getByRole("tab", { name: /Retrato \(Galeria/i }));
    fireEvent.click(screen.getByRole("button", { name: /Guardião da Montanha/i }));

    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Revisão
    expect(screen.getByText(/Rolagem clássica 4d6/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Forjar personagem" }));

    await waitFor(() => expect(completed).toHaveLength(1));
    expect(completed[0]!.abilityMethod).toBe("rolled-4d6");
    expect(completed[0]!.rolledAbilityPool?.rolls).toHaveLength(6);
    expect(completed[0]!.profile?.gender).toBe("Masculino");
    expect(completed[0]!.profile?.age).toBeGreaterThanOrEqual(45);
    expect(completed[0]!.profile?.eyes).toBe("Âmbar");
    expect(completed[0]!.portrait?.kind).toBe("gallery");
    if (completed[0]!.portrait?.kind === "gallery") {
      expect(completed[0]!.portrait.id).toBe("dwarf-fighter-m");
    }
  });
});

describe("CharacterWizard distribuição automática de atributos", () => {
  test("Callie Pé-Leve (Halfling Ladina 3, 32 pts): auto-distribui em clique explícito, permite edição manual e recomenda Acuidade com Arma na etapa de talentos", async () => {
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
      name: "Callie Pé-Leve",
      level: 3,
      raceName: "Halfling",
      className: "Ladino",
    });

    // Não aplica automaticamente antes do clique explícito
    expect(screen.getByText(/Compra de pontos: restam/i).textContent).toContain("25 de 25");

    const tierSelect = screen.getByLabelText("Nível de campanha") as HTMLSelectElement;
    fireEvent.change(tierSelect, { target: { value: "32" } });
    expect(screen.getByText(/Compra de pontos: restam/i).textContent).toContain("32 de 32");

    const autoButton = screen.getByRole("button", { name: /Distribuir pontos automaticamente/i });
    expect(autoButton.getAttribute("title")).toContain("Ladino");
    expect(screen.getByText(/sugestão para sua classe/i).textContent).toContain("DES, CON e INT");
    expect(screen.getByText(/você pode editar depois/i)).toBeTruthy();

    // Clique explícito aplica exatamente os 32 pontos e zera saldo
    fireEvent.click(autoButton);
    expect(screen.getByText(/Compra de pontos: restam/i).textContent).toContain("0 de 32");
    expect(screen.getByRole("status").textContent).toContain("Ladino");

    // Reedição manual continua livre após auto-distribuir
    fireEvent.click(screen.getByRole("button", { name: "Diminuir Destreza" }));
    expect(screen.getByText(/Compra de pontos: restam/i).textContent).toContain("3 de 32");
    fireEvent.click(screen.getByRole("button", { name: "Aumentar Força" }));
    expect(screen.getByText(/Compra de pontos: restam/i).textContent).toContain("2 de 32");

    // Reaplicar volta à sugestão canônica com saldo 0
    fireEvent.click(autoButton);
    expect(screen.getByText(/Compra de pontos: restam/i).textContent).toContain("0 de 32");

    // Avança para Perícias e talentos — Acuidade com Arma recomendada e elegível, sem ser auto-adicionada na etapa 3
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByRole("heading", { name: "Perícias e talentos" })).toBeTruthy();

    const finesseBtn = screen.getByRole("button", { name: /^Acuidade com Arma/i }) as HTMLButtonElement;
    expect(finesseBtn.disabled).toBe(false);
    expect(finesseBtn.textContent).toContain("★ recomendado");
    expect(finesseBtn.textContent).not.toContain("escolhido");

    fireEvent.click(finesseBtn);
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Equipamento
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Retrato e físico
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Revisão
    fireEvent.click(screen.getByRole("button", { name: "Forjar personagem" }));

    await waitFor(() => expect(completed).toHaveLength(1));
    expect(completed[0]!.name).toBe("Callie Pé-Leve");
    expect(completed[0]!.raceId).toBe("halfling");
    expect(completed[0]!.classId).toBe("rogue");
    expect(completed[0]!.level).toBe(3);
    expect(completed[0]!.pointBuyBudget).toBe(32);
    expect(completed[0]!.baseScores).toEqual({
      str: 10,
      dex: 18,
      con: 14,
      int: 14,
      wis: 10,
      cha: 8,
    });
    expect(completed[0]!.feats).toContain("weapon-finesse");
  });

  test("Bruxo (classe suplementar) e Druida priorizam seus atributos reais e preservam bônus de nível independentes", async () => {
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

    // Bruxo nível 4 (1 ponto extra de nível independente)
    goToAttributesStep({
      name: "Malakor Sombrio",
      level: 4,
      raceName: "Humano",
      className: "Bruxo",
    });

    expect(screen.getByText(/sugestão para sua classe/i).textContent).toContain("CAR, DES e CON");
    fireEvent.click(screen.getByRole("button", { name: /Distribuir pontos automaticamente/i }));
    expect(screen.getByText(/Compra de pontos: restam/i).textContent).toContain("0 de 25");
    // Extra de nível permanece independente (não gasto pela auto-distribuição)
    expect(screen.getByText(/Extras de nível: restam/i).textContent).toContain("1 de 1");

    // Alternar para Druida no passo 1 mostra SAB como foco sem sobrescrever antes do clique
    fireEvent.click(screen.getByRole("button", { name: /Raça e classe/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Druida/ }));
    fireEvent.click(screen.getByRole("button", { name: /Atributos/i }));
    expect(screen.getByText(/sugestão para sua classe/i).textContent).toContain("SAB, CON e DES");

    // Voltar para Bruxo, aplicar e concluir
    fireEvent.click(screen.getByRole("button", { name: /Raça e classe/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Bruxo/ }));
    fireEvent.click(screen.getByRole("button", { name: /Atributos/i }));
    fireEvent.click(screen.getByRole("button", { name: /Distribuir pontos automaticamente/i }));
    fireEvent.click(
      screen.getByRole("button", { name: "Adicionar ponto extra de nível em Carisma" }),
    );
    expect(screen.getByText(/Extras de nível: restam/i).textContent).toContain("0 de 1");

    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Perícias e talentos (Humano Bruxo 4 -> 3 talentos)
    fireEvent.click(screen.getByRole("button", { name: /^Tiro Certeiro/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Iniciativa Aprimorada/i }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Equipamento
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Retrato e físico
    fireEvent.click(screen.getByRole("button", { name: "Continuar" })); // Revisão
    fireEvent.click(screen.getByRole("button", { name: "Forjar personagem" }));

    await waitFor(() => expect(completed).toHaveLength(1));
    expect(completed[0]!.classId).toBe("warlock");
    expect(completed[0]!.baseScores.cha).toBe(16);
    expect(completed[0]!.baseScores.str).toBe(8);
    expect(completed[0]!.levelScores).toEqual({ cha: 1 });
  });
});
