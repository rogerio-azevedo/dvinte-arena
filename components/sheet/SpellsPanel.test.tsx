// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { CompendiumProvider } from "@/components/compendium/CompendiumContext";
import { CharacterSheet } from "@/components/sheet/CharacterSheet";
import { SpellsPanel } from "@/components/sheet/SpellsPanel";
import type { CompendiumSearchApiResponse } from "@/lib/data/compendium/display";
import { combatantFromBuild } from "@/lib/game/build-character";
import type { CharacterBuild } from "@/lib/rules/types";
import { applyGrimoireCommand } from "@/lib/server/grimoire";

vi.mock("@/components/TokenPreview", () => ({
  TokenPreview: ({ tokenId }: { tokenId: string }) => <div data-testid="token" data-token={tokenId} />,
}));

function makeClericFixture(overrides: Partial<CharacterBuild> = {}): CharacterBuild {
  return {
    id: "fixture-cleric-ui",
    name: "Irmão Aldric (Teste)",
    raceId: "human",
    classId: "cleric",
    level: 15,
    alignment: "NB",
    deityId: "pelor",
    domains: ["domain:sun", "domain:healing"],
    baseScores: { str: 14, dex: 10, con: 14, int: 10, wis: 21, cha: 16 },
    levelScores: { wis: 3 }, // Sab 24 (+7) -> 3º círculo: 5 base + 2 bônus = 7 normais + 1 domínio = 8
    skillRanks: { concentration: 18, "knowledge-religion": 18, heal: 8 },
    feats: ["extra-turning", "extend-spell", "persistent-spell", "divine-metamagic", "iron-will"],
    divineMetamagicFeatId: "persistent-spell",
    weaponId: "mace",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 105_000,
    grimoire: {
      preparedSpells: {
        "0": ["light", "detect-magic", "guidance", "resistance", "virtue", "mending"],
        "1": ["bless", "bless", "shield-of-faith", "divine-favor", "protection-from-evil"],
        "2": ["bulls-strength", "aid", "lesser-restoration", "spiritual-weapon"],
        "3": [
          "magic-circle-against-evil",
          "magic-circle-against-evil",
          "dispel-magic",
          "prayer",
        ],
        "4": ["divine-power", "freedom-of-movement"],
        "5": ["flame-strike", "righteous-might"],
      },
      domainPreparedSpells: {
        "3": "searing-light",
      },
      spellSnapshots: {
        "magic-circle-against-evil": {
          id: "magic-circle-against-evil",
          namePt: "Círculo Mágico contra o Mal",
          nameEn: "Magic Circle Against Evil",
          school: "abjuration",
          circle: 3,
          support: "partial",
          summaryPt: "Aura 3 m: +2 deflexão CA e +2 TR contra Malignos.",
          castingTimePt: "1 ação padrão",
          rangeTextPt: "Toque",
          saveTextPt: "Vontade anula (inofensivo)",
          srTextPt: "Não",
        },
        "dispel-magic": {
          id: "dispel-magic",
          namePt: "Dissipar Magia",
          nameEn: "Dispel Magic",
          school: "abjuration",
          circle: 3,
          support: "automated",
          summaryPt: "Cancela magias e efeitos mágicos ativos.",
          castingTimePt: "1 ação padrão",
          rangeTextPt: "Médio",
          saveTextPt: "Nenhum",
          srTextPt: "Não",
        },
        prayer: {
          id: "prayer",
          namePt: "Oração",
          nameEn: "Prayer",
          school: "enchantment",
          circle: 3,
          support: "automated",
          summaryPt: "+1 sorte para aliados e -1 para inimigos em 12 m.",
          castingTimePt: "1 ação padrão",
          rangeTextPt: "12 m",
          saveTextPt: "Nenhum",
          srTextPt: "Sim",
        },
        "searing-light": {
          id: "searing-light",
          namePt: "Luz Cegante",
          nameEn: "Searing Light",
          school: "evocation",
          circle: 3,
          support: "automated",
          summaryPt: "Raio solar causa dano extra em mortos-vivos.",
          castingTimePt: "1 ação padrão",
          rangeTextPt: "Médio",
          saveTextPt: "Nenhum",
          srTextPt: "Sim",
        },
      },
      revision: 3,
    },
    ...overrides,
  };
}

function makeMockCompendiumResponse(url: string): CompendiumSearchApiResponse {
  const parsed = new URL(url, "http://localhost");
  const spellLists = parsed.searchParams.get("spellLists") ?? parsed.searchParams.get("spellList") ?? "";
  if (spellLists.includes("domain:") && !spellLists.includes("domain:strength")) {
    return {
      items: [
        {
          id: "cure-serious-wounds",
          kind: "spell",
          editionScope: "core",
          namePt: "Curar Ferimentos Graves",
          nameEn: "Cure Serious Wounds",
          aliases: ["cure serious wounds"],
          tags: ["magia", "conjuration"],
          summaryPt: "Cura 3d8 + NC (máx +15) PV.",
          support: "automated",
          supportedModes: ["compendium", "sheet", "arena"],
          priceCp: null,
          priced: false,
          spellLevels: { cleric: 3, "domain:healing": 3 },
          translationStatus: "reviewed-pt",
          rulesVersion: "srd-3.5-v1",
          spellMeta: {
            school: "conjuration",
            castingTimePt: "1 ação padrão",
            rangeKind: "touch",
            rangeTextPt: "Toque",
            durationKind: "instantaneous",
            durationTextPt: "Instantânea",
            descriptors: [],
            role: "heal",
          },
        },
        {
          id: "searing-light",
          kind: "spell",
          editionScope: "core",
          namePt: "Luz Cegante",
          nameEn: "Searing Light",
          aliases: ["searing light"],
          tags: ["magia", "evocation"],
          summaryPt: "Raio solar causa dano extra em mortos-vivos.",
          support: "automated",
          supportedModes: ["compendium", "sheet", "arena"],
          priceCp: null,
          priced: false,
          spellLevels: { cleric: 3, "domain:sun": 3 },
          translationStatus: "reviewed-pt",
          rulesVersion: "srd-3.5-v1",
          spellMeta: {
            school: "evocation",
            castingTimePt: "1 ação padrão",
            rangeKind: "medium",
            rangeTextPt: "Médio",
            durationKind: "instantaneous",
            durationTextPt: "Instantânea",
            descriptors: [],
            role: "damage",
          },
        },
      ],
      total: 2,
      page: 1,
      pageSize: 24,
      rulesVersion: "srd-3.5-v1",
    };
  }

  return {
    items: [
      {
        id: "magic-vestment",
        kind: "spell",
        editionScope: "core",
        namePt: "Vestimenta Mágica",
        nameEn: "Magic Vestment",
        aliases: ["magic vestment"],
        tags: ["magia", "transmutation"],
        summaryPt: "Armadura ou escudo ganha melhoria +1 por 4 NC (1 hora/NC).",
        support: "automated",
        supportedModes: ["compendium", "sheet", "arena"],
        priceCp: null,
        priced: false,
        spellLevels: { cleric: 3, "domain:strength":3 },
        translationStatus: "reviewed-pt",
        rulesVersion: "srd-3.5-v1",
        spellMeta: {
          school: "transmutation",
          castingTimePt: "1 ação padrão",
          rangeKind: "touch",
          rangeTextPt: "Toque",
          durationKind: "hours",
          durationTextPt: "1 hora/NC",
          descriptors: [],
          role: "buff",
        },
      },
      {
        id: "prayer",
        kind: "spell",
        editionScope: "core",
        namePt: "Oração",
        nameEn: "Prayer",
        aliases: ["prayer"],
        tags: ["magia", "enchantment"],
        summaryPt: "+1 sorte aliados, -1 inimigos em 12 m.",
        support: "automated",
        supportedModes: ["compendium", "sheet", "arena"],
        priceCp: null,
        priced: false,
        spellLevels: { cleric: 3 },
        translationStatus: "reviewed-pt",
        rulesVersion: "srd-3.5-v1",
        spellMeta: {
          school: "enchantment",
          castingTimePt: "1 ação padrão",
          rangeKind: "fixed",
          rangeTextPt: "12 m",
          durationKind: "rounds",
          durationTextPt: "1 rodada/NC",
          descriptors: [],
          role: "buff",
        },
      },
    ],
    total: 2,
    page: 1,
    pageSize: 24,
    rulesVersion: "srd-3.5-v1",
  };
}

describe("Grimório V2 — Fatias B e C (fluxo orientado a espaços, multiclasse, espontâneo e combate)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      return new Response(JSON.stringify(makeMockCompendiumResponse(url)), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  test("consulta Compêndio sobre o picker preserva seleção, foco e Escape por camada", async () => {
    const performGrimoire = vi.fn();
    render(<CompendiumProvider><SpellsPanel spells={[]} build={makeClericFixture()}
      editable performGrimoire={performGrimoire} /></CompendiumProvider>);
    fireEvent.click(screen.getByTestId("circle-tab-3"));
    fireEvent.click(screen.getByTestId("prepare-normal-3"));
    const picker = await screen.findByTestId("grimoire-slot-picker");
    await within(picker).findByText("Vestimenta Mágica");
    fireEvent.click(within(picker).getByRole("button", { name: /Aumentar quantidade de Vestimenta Mágica/i }));
    const info = within(picker).getByRole("button", { name: /Consultar magia Vestimenta Mágica/i });
    info.focus();
    fireEvent.click(info);
    const drawer = await screen.findByRole("dialog", { name: /Painel do Compêndio/i });
    expect(drawer.parentElement?.parentElement).toBe(document.body);
    expect(drawer.parentElement?.className).toContain("z-[80]");
    expect(picker.hasAttribute("inert")).toBe(true);
    expect(screen.queryByRole("dialog", { name: /Preparar magia/i })).toBeNull();
    expect(document.activeElement).toBe(drawer);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: /Painel do Compêndio/i })).toBeNull();
    expect(picker.hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(info);
    expect(within(picker).getByText(/Prévia: após preparar ×2/i)).toBeTruthy();
    fireEvent.click(info);
    fireEvent.click(screen.getByRole("button", { name: /Fechar painel do compêndio/i }));
    expect(screen.getByTestId("grimoire-slot-picker")).toBe(picker);
    expect(performGrimoire).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("grimoire-slot-picker")).toBeNull();
  });

  test("fluxo slot-first no 3º círculo (7 normais + 1 domínio = 8): navega, abre SlotPicker pré-filtrado, prepara ×2, troca domínio e confirma descanso", async () => {
    let current = makeClericFixture();
    const performGrimoire = vi.fn(async (_id, cmd) => {
      const res = applyGrimoireCommand(current, cmd);
      if (!res.ok) throw new Error(res.error);
      current = res.build;
      return current;
    });

    const { rerender } = render(
      <CompendiumProvider>
        <SpellsPanel
          spells={[]}
          build={current}
          editable
          performGrimoire={performGrimoire}
          onChanged={(next) => {
            current = next;
          }}
        />
      </CompendiumProvider>,
    );

    // Visão geral mostra preparo cadastrado (fora de combate) e indicadores de metamagia reais
    expect(screen.getByText("Preparo cadastrado")).toBeTruthy();
    expect(screen.getByText(/DMM \(Persistente\)/i)).toBeTruthy();

    // Clica no card do 3º círculo na barra de círculos (5/8: 4 normais + 1 domínio)
    const tab3 = screen.getByTestId("circle-tab-3");
    expect(tab3.textContent).toContain("5/8");
    fireEvent.click(tab3);

    const card3 = screen.getByTestId("circle-card-3");
    expect(within(card3).getByText(/5\/8 preparados/i)).toBeTruthy();
    expect(within(card3).getByText(/3 livres/i)).toBeTruthy();
    expect(within(card3).getByText(/Espaços normais \(4\/7\)/i)).toBeTruthy();
    expect(within(card3).getByText(/Domínio \(1\/1\)/i)).toBeTruthy();
    expect(within(card3).getByText("Círculo Mágico contra o Mal")).toBeTruthy();
    expect(within(card3).getByText("×2")).toBeTruthy();
    expect(within(card3).getByText("Luz Cegante")).toBeTruthy();

    // Clica em "+ Preparar magia (3 vagas)" -> abre SlotPicker já filtrado para Clérigo + 3º círculo normal
    fireEvent.click(screen.getByTestId("prepare-normal-3"));
    const dialog = await screen.findByTestId("grimoire-slot-picker");
    expect(within(dialog).getByText(/Preparar magia — 3º círculo/i)).toBeTruthy();
    expect(await within(dialog).findByText("Vestimenta Mágica")).toBeTruthy();

    // Aumenta quantidade para ×2 e verifica prévia de saldo antes de confirmar
    fireEvent.click(within(dialog).getByRole("button", { name: /Aumentar quantidade de Vestimenta Mágica/i }));
    expect(within(dialog).getByText(/Prévia: após preparar ×2/i)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Preparar ×2" }));

    await waitFor(() => {
      expect(performGrimoire).toHaveBeenCalledWith(
        "fixture-cleric-ui",
        expect.objectContaining({
          action: "prepare",
          spellId: "magic-vestment",
          slotCircle: 3,
          listId: "cleric",
          slotKind: "normal",
          domainSlot: false,
          quantity: 2,
          expectedRevision: 3,
        }),
      );
    });

    // Fecha picker e re-renderiza com o novo build atualizado
    fireEvent.click(within(dialog).getByRole("button", { name: "Fechar" }));
    rerender(
      <CompendiumProvider>
        <SpellsPanel
          spells={[]}
          build={current}
          editable
          performGrimoire={performGrimoire}
          onChanged={(next) => {
            current = next;
          }}
        />
      </CompendiumProvider>,
    );

    expect(within(screen.getByTestId("circle-card-3")).getByText(/Espaços normais \(6\/7\)/i)).toBeTruthy();

    // Trocar magia de domínio atomicamente
    fireEvent.click(within(screen.getByTestId("circle-card-3")).getByRole("button", { name: "Trocar domínio" }));
    const domDialog = await screen.findByTestId("grimoire-slot-picker");
    expect(await within(domDialog).findByText("Curar Ferimentos Graves")).toBeTruthy();
    const cureRow = within(domDialog).getByText("Curar Ferimentos Graves").closest("li")!;
    fireEvent.click(within(cureRow).getByRole("button", { name: "Substituir" }));

    await waitFor(() => {
      expect(performGrimoire).toHaveBeenCalledWith(
        "fixture-cleric-ui",
        expect.objectContaining({
          action: "replace",
          removeSpellId: "searing-light",
          addSpellId: "cure-serious-wounds",
          slotCircle: 3,
          listId: "cleric",
          slotKind: "domain",
          domainSlot: true,
        }),
      );
    });

    // Descanso exige confirmação explícita (separando Manter preparo vs Limpar preparo)
    const callsBeforeRest = performGrimoire.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Descanso" }));
    expect(performGrimoire).toHaveBeenCalledTimes(callsBeforeRest); // 1 clique NÃO limpa!
    expect(screen.getByRole("button", { name: "Manter preparo atual" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Limpar todo o preparo/i })).toBeTruthy();
  });

  test("modo Em combate exibe espaços gastos/prontos e seção distinta de Efeitos ativos (Ficha Viva) em somente leitura", () => {
    const cleric = makeClericFixture();
    const combatant = combatantFromBuild(cleric, { x: 1, y: 1 });
    const entries = structuredClone(combatant.preparedEntries ?? []);
    const spentEntry = entries.find((e) => !e.domainRestricted && e.circle === 3 && e.spellId === "magic-circle-against-evil")!;
    spentEntry.spent = true;

    render(
      <CompendiumProvider>
        <SpellsPanel
          spells={[]}
          build={cleric}
          editable={false}
          runtime={{
            source: "combat",
            round: 4,
            preparedEntries: entries,
            activeEffects: [
              {
                id: "eff-1",
                effectSpecId: "magic-circle-against-evil",
                appliedRound: 1,
                remainingRounds: 149,
                conditions: [],
                label: "Círculo Mágico contra o Mal",
                bonusType: "deflection",
              },
            ],
          }}
        />
      </CompendiumProvider>,
    );

    // Default para aba Em combate somente leitura
    expect(screen.getByText(/Modo em combate \(somente leitura\)/i)).toBeTruthy();
    const effectsBox = screen.getByTestId("grimoire-active-effects");
    expect(within(effectsBox).getByText("Efeitos ativos ≠ magias preparadas")).toBeTruthy();
    expect(within(effectsBox).getByText("Círculo Mágico contra o Mal")).toBeTruthy();
    expect(within(effectsBox).getByText(/14 min 54s \(149 rod\.\)/i)).toBeTruthy();

    // Foca 3º círculo e valida 1 pronta / 1 gasta sem botões de edição
    fireEvent.click(screen.getByTestId("circle-tab-3"));
    const card3 = screen.getByTestId("circle-card-3");
    expect(within(card3).getByText(/1 pronta · 1 gasta/i)).toBeTruthy();
    expect(within(card3).queryByTestId("prepare-normal-3")).toBeNull();
  });

  test("integra Ficha atual: NC/CD vivos, slots gastos sem recontar capacidade, efeitos autorizados e volta à base", () => {
    const build = makeClericFixture();
    const hero = combatantFromBuild(build, { x: 1, y: 1 });
    const spent = hero.preparedEntries!.find((entry) => entry.spellId === "magic-circle-against-evil" && !entry.domainRestricted)!;
    spent.spent = true;
    const progression = hero.casterProgressions!.find((entry) => entry.listId === "cleric")!;
    progression.casterLevel = 16;
    hero.activeEffects = [
      { id: "owl", effectSpecId: "spell:owls-wisdom", label: "Sabedoria da Coruja", appliedRound: 1, remainingRounds: 149, conditions: [], bonusType: "enhancement", abilityBonus: { wis: 4 } },
      { id: "secret", effectSpecId: "secret-fixture", label: "Segredo do Mestre", appliedRound: 1, remainingRounds: 5, conditions: [], visibility: "gm-only" },
    ];
    render(<CompendiumProvider><CharacterSheet
      build={build} editable={true} initialTab="spells" perform={vi.fn()}
      combat={{ hp: hero.hp, maxHp: hero.maxHp, spells: hero.spells, combatant: hero, context: "arena-local", viewerRole: "owner" }}
    /></CompendiumProvider>);
    expect(screen.getByTestId("sheet-mode-current").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("grimoire-live-spellcasting").textContent).toContain("NC 16 (base 15)");
    const effects = screen.getByTestId("grimoire-active-effects");
    expect(effects.textContent).toContain("Sabedoria da Coruja");
    expect(effects.textContent).not.toContain("Segredo do Mestre");
    fireEvent.click(screen.getByTestId("circle-tab-3"));
    expect(screen.getByTestId("circle-card-3").textContent).toContain("CD 22");
    expect(screen.getByTestId("circle-card-3").textContent).toContain("(+2)");
    expect(screen.getByTestId("circle-card-3").textContent).toContain("1 pronta · 1 gasta");
    expect(screen.queryByTestId("prepare-normal-3")).toBeNull();
    fireEvent.click(screen.getByTestId("sheet-mode-base"));
    expect(screen.queryByTestId("grimoire-live-spellcasting")).toBeNull();
    expect(screen.queryByTestId("grimoire-active-effects")).toBeNull();
    expect(screen.getByTestId("circle-card-3").textContent).toContain("CD 20");
    expect(spent.spent).toBe(true);
  });

  test("ficha de sessão em exploração reaproveita gastos dos vitals sem simular combate", () => {
    const build = makeClericFixture();
    const hero = combatantFromBuild(build, { x: 1, y: 1 });
    const spent = hero.preparedEntries!.find((entry) => entry.spellId === "magic-circle-against-evil" && !entry.domainRestricted)!;
    const vitals = { currentHp: hero.hp, maxHpSnapshot: hero.maxHp, conditions: [], spentPreparedEntryIds: [spent.entryId], updatedAt: "2026-12-26T04:00:00Z" };
    render(<CompendiumProvider><CharacterSheet
      build={build} editable={false} initialTab="spells" perform={vi.fn()}
      combat={{ hp: hero.hp, maxHp: hero.maxHp, spells: [], vitals, context: "gm-scene", viewerRole: "owner" }}
    /></CompendiumProvider>);
    expect(screen.getByText(/Modo em sessão \(somente leitura\)/i)).toBeTruthy();
    fireEvent.click(screen.getByTestId("circle-tab-3"));
    expect(screen.getByTestId("circle-card-3").textContent).toContain("1 pronta · 1 gasta");
    expect(vitals.spentPreparedEntryIds).toEqual([spent.entryId]);
    expect(spent.spent).toBe(false);
  });

  test("conjurador espontâneo separa Conhecidas de Espaços diários sem falso preparo por cópias", () => {
    const sorcerer: CharacterBuild = {
      id: "sorc-ui-1",
      name: "Valandil (Teste)",
      raceId: "elf",
      classId: "sorcerer",
      level: 8,
      alignment: "CB",
      baseScores: { str: 8, dex: 14, con: 12, int: 12, wis: 10, cha: 18 },
      levelScores: { cha: 2 }, // Car 20 (+5)
      skillRanks: { concentration: 11 },
      feats: ["combat-casting"],
      weaponId: "quarterstaff",
      armorId: null,
      shieldId: null,
      spells: [],
      xp: 28_000,
      grimoire: {
        knownSpells: ["fireball"],
        spellSnapshots: {
          fireball: {
            id: "fireball",
            namePt: "Bola de Fogo",
            nameEn: "Fireball",
            school: "evocation",
            circle: 3,
            support: "automated",
            summaryPt: "Explosão de fogo em área.",
            castingTimePt: "1 ação padrão",
            rangeTextPt: "Longo",
            saveTextPt: "Reflexos reduz à metade",
            srTextPt: "Sim",
          },
        },
        revision: 1,
      },
    };

    render(
      <CompendiumProvider>
        <SpellsPanel spells={[]} build={sorcerer} editable />
      </CompendiumProvider>,
    );

    const header = screen.getByTestId("grimoire-overview-header");
    expect(within(header).getByText("Espontânea")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Conhecidas" })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: "Preparar" })).toBeNull();

    fireEvent.click(screen.getByTestId("circle-tab-3"));
    const card3 = screen.getByTestId("circle-card-3");
    expect(within(card3).getByText("Bola de Fogo")).toBeTruthy();
    expect(within(card3).getByText(/Magias conhecidas \(1\/2\)/i)).toBeTruthy();
    expect(within(card3).getByText(/Espaços diários/i)).toBeTruthy();
    expect(within(card3).getByRole("button", { name: /\+ Aprender magia de 3º círculo/i })).toBeTruthy();
  });

  test("CharacterSheet em Arena Sandbox bloqueia edições permanentes no Grimório V2 e mantém visualização ampla", () => {
    const cleric = makeClericFixture();
    render(
      <CompendiumProvider>
        <CharacterSheet build={cleric} editable sandboxMode perform={vi.fn()} />
      </CompendiumProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Magias" }));
    expect(screen.getByTestId("grimoire-v2-root")).toBeTruthy();
    // Em sandboxMode, permanentEditable === false -> sem botão Descanso nem + Preparar
    expect(screen.queryByRole("button", { name: "Descanso" })).toBeNull();
    fireEvent.click(screen.getByTestId("circle-tab-3"));
    expect(screen.queryByTestId("prepare-normal-3")).toBeNull();
    // Permite expandir/compactar lateral da ficha sem perder abas
    const toggleBtn = screen.getByRole("button", { name: "Mostrar ficha lateral" });
    fireEvent.click(toggleBtn);
    expect(screen.getByRole("button", { name: "Expandir grimório" })).toBeTruthy();
  });

  test("multiclasse (Teurgo Místico) separa listas, exibe Grimório inscrito só no Mago e envia listId explícito", async () => {
    const theurge: CharacterBuild = {
      id: "theurge-ui-1",
      name: "Thalindra (Teste)",
      raceId: "human",
      classId: "wizard",
      level: 13,
      alignment: "NB",
      deityId: "pelor",
      domains: ["domain:sun", "domain:good"],
      classes: [
        { classId: "wizard", level: 3 },
        { classId: "cleric", level: 3 },
        { classId: "mystic-theurge", level: 7 },
      ],
      baseScores: { str: 8, dex: 12, con: 12, int: 18, wis: 18, cha: 10 },
      skillRanks: { "knowledge-arcana": 10, "knowledge-religion": 10, concentration: 10 },
      feats: ["iron-will", "combat-casting"],
      weaponId: "quarterstaff",
      armorId: null,
      shieldId: null,
      spells: [],
      xp: 78_000,
      grimoire: {
        spellbook: ["magic-circle-against-evil"],
        preparedSpells: {
          "wizard:3": ["magic-circle-against-evil"],
          "cleric:3": ["magic-circle-against-evil"],
        },
        spellSnapshots: {
          "magic-circle-against-evil": {
            id: "magic-circle-against-evil",
            namePt: "Círculo Mágico contra o Mal",
            nameEn: "Magic Circle Against Evil",
            school: "abjuration",
            circle: 3,
            support: "partial",
            summaryPt: "Aura protetora contra o Mal.",
            castingTimePt: "1 ação padrão",
            rangeTextPt: "Toque",
            saveTextPt: "Vontade anula",
            srTextPt: "Não",
          },
        },
        revision: 2,
      },
    };

    const performGrimoire = vi.fn(async (_id, cmd) => {
      const res = applyGrimoireCommand(theurge, cmd);
      if (!res.ok) throw new Error(res.error);
      return res.build;
    });

    render(
      <CompendiumProvider>
        <SpellsPanel spells={[]} build={theurge} editable performGrimoire={performGrimoire} />
      </CompendiumProvider>,
    );

    // Mago está ativo por padrão e mostra aba "Grimório (1)"
    expect(screen.getByRole("tab", { name: /Grimório \(1\)/i })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /Grimório \(1\)/i }));
    expect(screen.getByTestId("wizard-spellbook-view")).toBeTruthy();
    expect(screen.getByText("Círculo Mágico contra o Mal")).toBeTruthy();

    // Troca para a lista Clérigo: aba "Grimório" desaparece e mostra slot de Domínio
    fireEvent.click(screen.getByRole("button", { name: /Clérigo · NC 10/i }));
    expect(screen.queryByRole("tab", { name: /Grimório \(/i })).toBeNull();
    fireEvent.click(screen.getByTestId("circle-tab-3"));
    const clericCard3 = screen.getByTestId("circle-card-3");
    expect(within(clericCard3).getByText(/Domínio \(0\/1\)/i)).toBeTruthy();

    // Remover cópia de Clérigo envia listId: "cleric" explícito (não toca no Mago)
    fireEvent.click(
      within(clericCard3).getByRole("button", {
        name: /Remover uma cópia de Círculo Mágico contra o Mal do 3º círculo/i,
      }),
    );
    await waitFor(() => {
      expect(performGrimoire).toHaveBeenCalledWith(
        "theurge-ui-1",
        expect.objectContaining({
          action: "unprepare",
          spellId: "magic-circle-against-evil",
          slotCircle: 3,
          listId: "cleric",
          slotKind: "normal",
        }),
      );
    });
  });

  test("sobreocupação legada exibe alerta não destrutivo, desabilita + e permite reparação via −", async () => {
    const overbooked = makeClericFixture({
      grimoire: {
        preparedSpells: {
          "3": [
            "dispel-magic",
            "dispel-magic",
            "dispel-magic",
            "dispel-magic",
            "prayer",
            "prayer",
            "prayer",
            "prayer",
          ],
        },
        domainPreparedSpells: { "3": "searing-light" },
        revision: 5,
      },
    });
    const performGrimoire = vi.fn(async (_id, cmd) => {
      const res = applyGrimoireCommand(overbooked, cmd);
      if (!res.ok) throw new Error(res.error);
      return res.build;
    });

    render(
      <CompendiumProvider>
        <SpellsPanel spells={[]} build={overbooked} editable performGrimoire={performGrimoire} />
      </CompendiumProvider>,
    );

    fireEvent.click(screen.getByTestId("circle-tab-3"));
    const card3 = screen.getByTestId("circle-card-3");
    expect(within(card3).getByRole("alert").textContent).toMatch(/Sobreocupação detectada/i);
    // Botões "+" desabilitados durante sobreocupação
    const addBtns = within(card3).getAllByRole("button", {
      name: /Preparar mais uma cópia de .* no 3º círculo/i,
    }) as HTMLButtonElement[];
    expect(addBtns.length).toBeGreaterThan(0);
    expect(addBtns.every((b) => b.disabled)).toBe(true);
    // Botão "−" permanece ativo para reparação manual
    const removeBtns = within(card3).getAllByRole("button", {
      name: /Remover uma cópia de .* do 3º círculo/i,
    });
    fireEvent.click(removeBtns[0]!);
    await waitFor(() => {
      expect(performGrimoire).toHaveBeenCalledWith(
        "fixture-cleric-ui",
        expect.objectContaining({ action: "unprepare", slotCircle: 3, listId: "cleric" }),
      );
    });
  });
  test("SlotPicker prepara Estender no slot de domínio ajustado, sem ocupar normal", async () => {
    let current=makeClericFixture({domains:["domain:sun","domain:strength"]});
    const performGrimoire=vi.fn(async (_id,cmd)=>{
      const res=applyGrimoireCommand(current,cmd);
      if(!res.ok)throw new Error(res.error);
      current=res.build;return current;
    });
    render(<CompendiumProvider><SpellsPanel spells={[]} build={current} editable performGrimoire={performGrimoire}/></CompendiumProvider>);
    fireEvent.click(screen.getByTestId("circle-tab-4"));
    fireEvent.click(screen.getByTestId("prepare-domain-4"));
    const dialog=await screen.findByTestId("grimoire-slot-picker");
    fireEvent.click(within(dialog).getByRole("button",{name:/Incluir círculos inferiores/i}));
    const vestment=(await within(dialog).findByText("Vestimenta Mágica")).closest("li")!;
    fireEvent.click(within(vestment).getByRole("button",{name:/Preparar Estendida/}));
    await waitFor(()=>expect(performGrimoire).toHaveBeenCalledWith("fixture-cleric-ui",expect.objectContaining({
      action:"prepare",spellId:"magic-vestment",slotCircle:4,metamagicFeatId:"extend-spell",slotKind:"domain",quantity:1
    })));
    expect(Object.values(current.grimoire?.domainPreparedMetamagic??{})).toContainEqual({
      spellId:"magic-vestment",featId:"extend-spell",nativeCircle:3,domainId:"domain:strength",
    });
    expect(current.grimoire?.preparedMetamagic).toBeUndefined();
  });

  test("SlotPicker prepara Estender explicitamente no círculo +1", async () => {
    let current = makeClericFixture();
    const performGrimoire = vi.fn(async (_id, cmd) => {
      const res = applyGrimoireCommand(current, cmd);
      if (!res.ok) throw new Error(res.error);
      current = res.build;
      return current;
    });
    render(<CompendiumProvider><SpellsPanel spells={[]} build={current} editable performGrimoire={performGrimoire} /></CompendiumProvider>);
    fireEvent.click(screen.getByTestId("circle-tab-4"));
    fireEvent.click(screen.getByTestId("prepare-normal-4"));
    const dialog = await screen.findByTestId("grimoire-slot-picker");
    fireEvent.click(within(dialog).getByRole("button",{name:/Incluir círculos inferiores/i}));
    const vestment = (await within(dialog).findByText("Vestimenta Mágica")).closest("li")!;
    fireEvent.click(within(vestment).getByRole("button",{name:/Preparar Estendida/}));
    await waitFor(()=>expect(performGrimoire).toHaveBeenCalledWith("fixture-cleric-ui",expect.objectContaining({
      action:"prepare",spellId:"magic-vestment",slotCircle:4,metamagicFeatId:"extend-spell",slotKind:"normal"
    })));
    expect(Object.values(current.grimoire?.preparedMetamagic ?? {}).flat()).toContainEqual({spellId:"magic-vestment",featId:"extend-spell",nativeCircle:3});
  });

});
