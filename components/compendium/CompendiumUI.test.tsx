/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { HeroCard } from "@/components/arena/HeroCard";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { SpellsPanel } from "@/components/sheet/SpellsPanel";
import { clearCompendiumClientCache } from "@/lib/client/compendium";
import {
  computeSpellContext,
  type CompendiumEntryApiResponse,
} from "@/lib/data/compendium/display";
import { OGL_NOTICE_PT } from "@/lib/data/compendium/legal";
import { resolveCompendiumEntry } from "@/lib/data/compendium/query";
import { getMagicItemShard } from "@/lib/data/compendium/shards";
import type { SpellEntry } from "@/lib/data/compendium/schema";
import { CompendiumProvider } from "./CompendiumContext";
import { CompendiumEntryView } from "./CompendiumEntryView";

afterEach(() => {
  cleanup();
  clearCompendiumClientCache();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("Compêndio UI — cálculos contextuais, verbete e painel lateral", () => {
  test("calcula CD e alcance reais da magia para o personagem em foco (cenário Valandil Nv 16)", () => {
    const fireball = resolveCompendiumEntry("fireball", "spell") as SpellEntry;
    const calc = computeSpellContext(fireball, {
      name: "Valandil Elarion",
      classId: "sorcerer",
      level: 16,
      casterLevel: 16,
      spellAbilityMod: 8,
      spellFocusSchool: "evocation",
    });

    expect(calc.circleOnList).toBe(3);
    expect(calc.canCastAtLevel).toBe(true);
    expect(calc.dc).toBe(22); // 10 + 3 + 8 + 1 (Foco em Magia: Evocação)
    expect(calc.scaledRangeLabel).toContain("1040 pés");
  });

  test("renderiza artefato sem preço com motivo explícito (nunca 0 PO) e classe de prestígio com pré-requisitos", () => {
    const artifact = getMagicItemShard().find((m) => m.category === "major-artifact");
    expect(artifact).toBeDefined();
    const artifactPayload: CompendiumEntryApiResponse = {
      entry: artifact!,
      related: [],
      rulesVersion: "3.5-srd-v1",
      oglNoticePt: OGL_NOTICE_PT,
    };

    render(<CompendiumEntryView data={artifactPayload} />);
    expect(screen.getByText(/Item fora de comercialização padrão/i)).toBeTruthy();
    expect(screen.queryByText("0 PO")).toBeNull();
    expect(screen.getByTestId("compendium-support-badge").textContent).toBe("Mestre");

    cleanup();

    const prestige = resolveCompendiumEntry("mystic-theurge", "prestige-class");
    const prestigePayload: CompendiumEntryApiResponse = {
      entry: prestige,
      related: [],
      rulesVersion: "3.5-srd-v1",
      oglNoticePt: OGL_NOTICE_PT,
    };

    render(<CompendiumEntryView data={prestigePayload} />);
    expect(screen.getByText(/Pré-requisitos da Classe de Prestígio/i)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Teurgo Místico" })).toBeTruthy();
    expect(screen.getByText(/\+1 nível arcano e \+1 nível divino/i)).toBeTruthy();

    cleanup();

    const radiant = resolveCompendiumEntry("radiant-servant-of-pelor", "prestige-class");
    render(
      <CompendiumEntryView
        data={{
          entry: radiant,
          related: [],
          rulesVersion: "3.5-srd-v1",
          oglNoticePt: OGL_NOTICE_PT,
        }}
      />,
    );
    expect(screen.getByRole("heading", { name: "Servo Radiante de Pelor" })).toBeTruthy();
    expect(screen.getByText("Variante DVinte")).toBeTruthy();
    expect(screen.getByText(/\+1 nível de conjurador divino existente/i)).toBeTruthy();
    expect(screen.getByText(/Expulsão Adicional/i)).toBeTruthy();
    expect(screen.getByText(/Perícias de Classe/i)).toBeTruthy();

    cleanup();

    const contemplative = resolveCompendiumEntry("contemplative", "prestige-class");
    render(
      <CompendiumEntryView
        data={{
          entry: contemplative,
          related: [],
          rulesVersion: "3.5-srd-v1",
          oglNoticePt: OGL_NOTICE_PT,
        }}
      />,
    );
    expect(screen.getByRole("heading", { name: "Contemplativo" })).toBeTruthy();
    expect(screen.getByText("Variante DVinte")).toBeTruthy();
    expect(screen.getAllByText(/contemplative-divine-contact/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/União Mística/i).length).toBeGreaterThan(0);
  });

  test("Caído abre diretamente no HeroCard da Arena, com descrição, efeitos e fonte", async () => {
    const condition = resolveCompendiumEntry("condition-prone", "condition");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      entry: condition, related: [], rulesVersion: "3.5-srd-v1", oglNoticePt: OGL_NOTICE_PT,
    }), { status: 200 }));
    const actor = makeCombatant({
      id: "arena-qa", name: "Herói de teste", team: "party", position: { x: 0, y: 0 },
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      hp: 20, bab: 1, attacks: [],
    });
    render(<CompendiumProvider><HeroCard actor={{ ...actor, conditions: ["prone"] }} /></CompendiumProvider>);
    fireEvent.click(screen.getByRole("status"));
    const drawer = await screen.findByRole("dialog", { name: /Painel do Compêndio/i });
    expect(await screen.findByRole("heading", { name: "Caído" })).toBeTruthy();
    expect(screen.getByText(/Regra & Descrição/i)).toBeTruthy();
    expect(screen.getByText(/Efeitos Mecânicos/i)).toBeTruthy();
    expect(drawer.querySelector("footer")?.textContent).toContain("Fonte:");
    fireEvent.click(screen.getByRole("button", { name: "Fechar painel do compêndio" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("painel lateral abre a partir da ficha de magias com CD calculada, favoritos, links cruzados e fecha com Escape", async () => {
    const fireball = resolveCompendiumEntry("fireball", "spell");
    const conditionProne = resolveCompendiumEntry("condition-prone", "condition");

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/compendium/fireball")) {
        const payload: CompendiumEntryApiResponse = {
          entry: fireball,
          related: [
            {
              id: conditionProne.id,
              kind: "condition",
              namePt: conditionProne.namePt,
              nameEn: conditionProne.nameEn,
              support: conditionProne.support,
              summaryPt: conditionProne.summaryPt,
            },
          ],
          rulesVersion: "3.5-srd-v1",
          oglNoticePt: OGL_NOTICE_PT,
        };
        return new Response(JSON.stringify(payload), { status: 200 });
      }
      if (url.includes("/api/compendium/condition-prone")) {
        const payload: CompendiumEntryApiResponse = {
          entry: conditionProne,
          related: [],
          rulesVersion: "3.5-srd-v1",
          oglNoticePt: OGL_NOTICE_PT,
        };
        return new Response(JSON.stringify(payload), { status: 200 });
      }
      return new Response(JSON.stringify({ error: "Not found" }), { status: 404 });
    });

    render(
      <CompendiumProvider>
        <SpellsPanel
          spells={["fireball"]}
          character={{
            name: "Lyra",
            classId: "wizard",
            level: 5,
            casterLevel: 5,
            spellAbilityMod: 4,
          }}
        />
      </CompendiumProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Consultar magia Bola de Fogo/i }));

    const dialog = await screen.findByRole("dialog", { name: /Painel do Compêndio/i });
    expect(dialog).toBeTruthy();
    expect(await screen.findByText(/Cálculo para Lyra \(NC 5\)/i)).toBeTruthy();
    expect(screen.getByText("17")).toBeTruthy(); // CD 10 + 3 + 4 = 17
    expect(fetchMock).toHaveBeenCalled();

    // Favoritar persiste em localStorage
    const favBtn = screen.getByRole("button", { name: /Adicionar aos favoritos/i });
    fireEvent.click(favBtn);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Remover dos favoritos/i })).toBeTruthy();
    });
    expect(window.localStorage.getItem("dvinte:compendium:favorites")).toContain("fireball");

    // Seguir referência cruzada e voltar
    fireEvent.click(screen.getByRole("button", { name: /Caído/i }));
    const mechanical = await screen.findByText(/Efeitos Mecânicos/i);
    const effects = mechanical.parentElement!;
    expect(effects.className).toContain("text-sm");
    expect(effects.className).toContain("sm:text-base");
    expect(effects.className).toContain("leading-[1.55]");
    expect(dialog.className).toContain("max-w-2xl");
    expect(dialog.className).toContain("h-dvh");
    expect(screen.getByRole("article", { name: /Verbete Caído/i }).querySelector("footer")?.className).toContain("text-[13px]");
    fireEvent.click(screen.getByRole("button", { name: /← Voltar/i }));
    expect(await screen.findByText(/Cálculo para Lyra/i)).toBeTruthy();

    // Fechar com Escape
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });
});
