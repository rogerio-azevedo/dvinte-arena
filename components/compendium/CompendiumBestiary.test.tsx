/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, test, vi } from "vitest";
import { clearCompendiumClientCache } from "@/lib/client/compendium";
import { buildMonstersRedirectUrl } from "@/lib/data/compendium/bestiary-links";
import {
  type CompendiumEntryApiResponse,
  type CompendiumMetaPayload,
} from "@/lib/data/compendium/display";
import { OGL_NOTICE_PT } from "@/lib/data/compendium/legal";
import {
  findCompendiumEntry,
  getCompendiumBestiaryMeta,
  getCompendiumManifest,
  getCompendiumMonsterDetail,
  searchCompendium,
  type CompendiumSearchOptions,
} from "@/lib/data/compendium/query";
import { proxy } from "@/proxy";
import { CompendiumEntryView } from "./CompendiumEntryView";
import { CompendiumExplorer } from "./CompendiumExplorer";

let currentSearchParams = new URLSearchParams();
let rerenderNav: (() => void) | null = null;
const routerHistory: string[] = [];

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: (url: string) => {
      routerHistory.push(url);
      const query = url.includes("?") ? url.slice(url.indexOf("?") + 1) : "";
      currentSearchParams = new URLSearchParams(query);
      rerenderNav?.();
    },
    replace: (url: string) => {
      const query = url.includes("?") ? url.slice(url.indexOf("?") + 1) : "";
      currentSearchParams = new URLSearchParams(query);
      rerenderNav?.();
    },
  }),
  useSearchParams: () => currentSearchParams,
}));

vi.mock("@/components/MonsterTokenPreview", () => ({
  MonsterTokenPreview: ({
    monsterId,
    size,
    tokenStatus,
  }: {
    monsterId: string;
    name: string;
    size: string;
    tokenStatus?: string;
  }) => (
    <div
      data-testid="mock-monster-token-preview"
      data-monster={monsterId}
      data-size={size}
      data-token-status={tokenStatus ?? ""}
    />
  ),
}));

function buildMeta(): CompendiumMetaPayload {
  const manifest = getCompendiumManifest();
  const totalEntries = Object.values(manifest.countsByKind).reduce((sum, n) => sum + n, 0);
  return {
    rulesVersion: manifest.rulesVersion,
    slice: manifest.slice,
    totalEntries,
    countsByKind: manifest.countsByKind,
    countsBySupport: manifest.countsBySupport,
    countsByTranslation: manifest.countsByTranslation,
    source: manifest.source,
    explicitExclusions: manifest.explicitExclusions,
    bestiary: getCompendiumBestiaryMeta(),
  };
}

function makeMonsterPayload(id: string): CompendiumEntryApiResponse {
  const entry = findCompendiumEntry(id, "monster");
  if (!entry) throw new Error(`Monstro não encontrado: ${id}`);
  return {
    entry,
    monsterDetail: getCompendiumMonsterDetail(entry.id) ?? undefined,
    related: [],
    rulesVersion: "srd-3.5-v1",
    oglNoticePt: OGL_NOTICE_PT,
  };
}

function mockCompendiumFetch() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const rawUrl = String(input);
    const parsed = new URL(rawUrl, "http://localhost:3000");

    if (parsed.pathname === "/api/compendium") {
      const sp = parsed.searchParams;
      const split = (key: string) =>
        sp
          .getAll(key)
          .flatMap((v) => v.split(","))
          .map((v) => v.trim())
          .filter(Boolean);
      const kinds = split("kind") as CompendiumSearchOptions["kinds"];
      const creatureTypes = split("creatureType");
      const sizes = split("size") as CompendiumSearchOptions["sizes"];
      const tokenStatuses = split("tokenStatus") as CompendiumSearchOptions["tokenStatuses"];
      const combatSupport = split("combatSupport") as CompendiumSearchOptions["combatSupport"];
      const support = split("support") as CompendiumSearchOptions["support"];
      const editionScopes = split("editionScope") as CompendiumSearchOptions["editionScopes"];

      const res = searchCompendium({
        query: sp.get("q") || undefined,
        kinds: kinds?.length ? kinds : undefined,
        creatureTypes: creatureTypes.length ? creatureTypes : undefined,
        sizes: sizes?.length ? sizes : undefined,
        tokenStatuses: tokenStatuses?.length ? tokenStatuses : undefined,
        combatSupport: combatSupport?.length ? combatSupport : undefined,
        support: support?.length ? support : undefined,
        editionScopes: editionScopes?.length ? editionScopes : undefined,
        minCr: sp.get("minCr") ? Number(sp.get("minCr")) : undefined,
        maxCr: sp.get("maxCr") ? Number(sp.get("maxCr")) : undefined,
        sort: (sp.get("sort") as CompendiumSearchOptions["sort"]) || "relevance",
        page: sp.get("page") ? Number(sp.get("page")) : 1,
        pageSize: sp.get("pageSize") ? Number(sp.get("pageSize")) : 24,
      });
      return new Response(JSON.stringify(res), { status: 200 });
    }

    if (parsed.pathname.startsWith("/api/compendium/")) {
      const id = decodeURIComponent(parsed.pathname.slice("/api/compendium/".length));
      const kind = (parsed.searchParams.get("kind") || undefined) as Parameters<
        typeof findCompendiumEntry
      >[1];
      const entry = findCompendiumEntry(id, kind);
      if (!entry) {
        return new Response(JSON.stringify({ error: `Not found: ${id}` }), { status: 404 });
      }
      const payload: CompendiumEntryApiResponse = {
        entry,
        ...(entry.kind === "monster"
          ? { monsterDetail: getCompendiumMonsterDetail(entry.id) ?? undefined }
          : {}),
        related: [],
        rulesVersion: "srd-3.5-v1",
        oglNoticePt: OGL_NOTICE_PT,
      };
      return new Response(JSON.stringify(payload), { status: 200 });
    }

    return new Response(JSON.stringify({ error: "Unhandled" }), { status: 404 });
  });
}

afterEach(() => {
  cleanup();
  clearCompendiumClientCache();
  window.localStorage.clear();
  currentSearchParams = new URLSearchParams();
  rerenderNav = null;
  routerHistory.length = 0;
  vi.restoreAllMocks();
});

describe("Redirect legado /monsters -> /compendio?tab=monsters", () => {
  test("preserva deep links, normaliza aliases legados e ignora valores inválidos", () => {
    expect(buildMonstersRedirectUrl(new URLSearchParams())).toBe("/compendio?tab=monsters");
    expect(buildMonstersRedirectUrl(new URLSearchParams("entry=goblin&view=token"))).toBe(
      "/compendio?tab=monsters&kind=monster&entry=goblin-1st-level-warrior&view=token",
    );
    expect(
      buildMonstersRedirectUrl(
        new URLSearchParams("monster=red-dragon-adult&view=invalid&q=dragao&token=unique&type=Dragon&size=huge"),
      ),
    ).toBe(
      "/compendio?tab=monsters&kind=monster&entry=red-dragon-adult&q=dragao&token=unique&creatureType=Dragon&size=huge",
    );
  });

  test("proxy redireciona /monsters publicamente com HTTP 307 sem exigir login", () => {
    const req = new NextRequest("http://localhost:3000/monsters?entry=vrock&view=abilities");
    const res = proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/compendio?tab=monsters&kind=monster&entry=vrock&view=abilities",
    );
  });
});

describe("CompendiumEntryView — sub-abas de monstro, lazy 3D e honestidade de suporte", () => {
  test("monta Miniatura 3D sob demanda ao clicar em 'Ver miniatura 3D' sem sair da criatura", async () => {
    render(<CompendiumEntryView data={makeMonsterPayload("red-dragon-adult")} />);

    // Sub-aba padrão: Ficha e Regras, sem link externo para /monsters e sem montar 3D ainda
    expect(screen.getByRole("tab", { name: /Ficha e Regras/i }).getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(screen.queryByRole("link", { name: /Ver token 3D no Bestiário/i })).toBeNull();
    expect(screen.queryByTestId("mock-monster-token-preview")).toBeNull();

    // Ação na ficha muda para a sub-aba local Miniatura 3D
    fireEvent.click(screen.getByRole("button", { name: /Ver miniatura 3D/i }));
    const preview = await screen.findByTestId("mock-monster-token-preview");
    expect(preview.getAttribute("data-monster")).toBe("red-dragon-adult");
    expect(preview.getAttribute("data-size")).toBe("huge");
    expect(preview.getAttribute("data-token-status")).toBe("unique");

    // Alternar para Habilidades e Automação desmonta o canvas 3D
    fireEvent.click(screen.getByRole("tab", { name: /Habilidades e Automação/i }));
    expect(screen.queryByTestId("mock-monster-token-preview")).toBeNull();
    expect(screen.getByText(/Combate básico: ativo na arena e mesa/i)).toBeTruthy();
  });

  test("criatura com modelo próprio e habilidades pendentes (Vrock) não é marcada como automaticamente pronta", () => {
    render(<CompendiumEntryView data={makeMonsterPayload("vrock")} monsterView="abilities" />);

    expect(screen.getByTestId("monster-token-badge").textContent).toBe("Modelo próprio animado");
    expect(screen.getByTestId("compendium-support-badge").textContent).toBe("Básico + Mestre");
    expect(screen.getByText(/Modelo 3D ≠ automação completa/i)).toBeTruthy();
    expect(screen.getAllByText(/Manual \/ Mestre/i).length).toBeGreaterThan(0);
  });

  test("criatura com payload de modelo genérico exibe rótulo genérico explícito", async () => {
    const base = makeMonsterPayload("prismatic-dragon-young-adult");
    if (base.entry.kind !== "monster") throw new Error("Expected monster entry");
    const genericPayload: CompendiumEntryApiResponse = {
      ...base,
      entry: { ...base.entry, tokenStatus: "generic" },
      monsterDetail: { ...base.monsterDetail!, tokenStatus: "generic" },
    };
    render(<CompendiumEntryView data={genericPayload} monsterView="token" />);

    expect(screen.getByTestId("monster-token-badge").textContent).toBe("Modelo genérico");
    const preview = await screen.findByTestId("mock-monster-token-preview");
    expect(preview.getAttribute("data-monster")).toBe("prismatic-dragon-young-adult");
    expect(preview.getAttribute("data-token-status")).toBe("generic");
  });
});

describe("CompendiumExplorer — Bestiário unificado, busca, filtros e URL", { timeout: 15_000 }, () => {
  test("carrega Bestiário sem dragão fixo nem item mágico stale, busca criaturas-chave e preserva estado entre sub-abas", async () => {
    mockCompendiumFetch();
    currentSearchParams = new URLSearchParams("tab=monsters");
    const meta = buildMeta();
    const initial = searchCompendium({ page: 1, pageSize: 24 });

    const { rerender } = render(
      <CompendiumExplorer
        meta={meta}
        initialItems={initial.items}
        initialTotal={initial.total}
        oglNoticePt={OGL_NOTICE_PT}
      />,
    );
    rerenderNav = () =>
      rerender(
        <CompendiumExplorer
          meta={meta}
          initialItems={initial.items}
          initialTotal={initial.total}
          oglNoticePt={OGL_NOTICE_PT}
        />,
      );

    // Primeira criatura alfabética (não dragão vermelho forçado, nem espada amaldiçoada)
    expect(
      await screen.findByRole("heading", { name: "Aasimar guerreiro de 1º nível" }),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /sword, cursed/i })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Dragão vermelho adulto" })).toBeNull();

    // Buscar Cão Infernal e selecionar
    const searchInput = screen.getByRole("searchbox", { name: /Buscar no Compêndio/i });
    fireEvent.change(searchInput, { target: { value: "Cão Infernal" } });

    const hellhoundBtn = await screen.findByRole("button", { name: /Cão infernal/i });
    fireEvent.click(hellhoundBtn);
    expect(await screen.findByRole("heading", { name: "Cão infernal" })).toBeTruthy();

    // Abrir Miniatura 3D preserva criatura e consulta na URL
    fireEvent.click(screen.getByRole("button", { name: /Ver miniatura 3D/i }));
    const preview = await screen.findByTestId("mock-monster-token-preview");
    expect(preview.getAttribute("data-monster")).toBe("hellhound");
    expect(currentSearchParams.get("entry")).toBe("hellhound");
    expect(currentSearchParams.get("view")).toBe("token");
    expect(currentSearchParams.get("q")).toBe("Cão Infernal");

    // Alternar para filtro sem resultado limpa seleção e desmonta preview 3D (sem token stale)
    fireEvent.change(searchInput, { target: { value: "criatura-inexistente-xyz-999" } });
    await waitFor(() => {
      expect(screen.getByText(/Nenhum resultado para exibir/i)).toBeTruthy();
    });
    expect(screen.queryByTestId("mock-monster-token-preview")).toBeNull();
  });

  test("deep link com view inválido faz fallback seguro para ficha e busca de magia continua intacta", async () => {
    mockCompendiumFetch();
    currentSearchParams = new URLSearchParams(
      "tab=monsters&kind=monster&entry=vrock&view=invalido",
    );
    const meta = buildMeta();
    const initial = searchCompendium({ page: 1, pageSize: 24 });

    const { rerender } = render(
      <CompendiumExplorer
        meta={meta}
        initialItems={initial.items}
        initialTotal={initial.total}
        oglNoticePt={OGL_NOTICE_PT}
      />,
    );
    rerenderNav = () =>
      rerender(
        <CompendiumExplorer
          meta={meta}
          initialItems={initial.items}
          initialTotal={initial.total}
          oglNoticePt={OGL_NOTICE_PT}
        />,
      );

    expect(await screen.findByRole("heading", { name: "Vrock" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Ficha e Regras/i }).getAttribute("aria-selected")).toBe(
      "true",
    );

    // Trocar para Magias e buscar Bola de Fogo
    fireEvent.click(screen.getByRole("tab", { name: /Magias/i }));
    const searchInput = screen.getByRole("searchbox", { name: /Buscar no Compêndio/i });
    fireEvent.change(searchInput, { target: { value: "Bola de Fogo" } });
    const fireballButtons = await screen.findAllByRole("button", { name: /Bola de Fogo/i });
    fireEvent.click(fireballButtons[0]!);
    expect(await screen.findByRole("heading", { name: "Bola de Fogo" })).toBeTruthy();

    // Voltar para a aba Bestiário preserva filtros limpos e restaura seleção da aba
    fireEvent.click(screen.getByRole("tab", { name: /Bestiário/i }));
    expect(await screen.findByRole("heading", { name: "Vrock" })).toBeTruthy();

    // Filtros combinados no Bestiário (Dragão + Enorme + Modelo próprio animado) com paginação real
    fireEvent.change(screen.getByRole("combobox", { name: /Filtrar por tipo de criatura/i }), {
      target: { value: "Dragon" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: /Filtrar por tamanho/i }), {
      target: { value: "huge" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: /Filtrar por modelo 3D/i }), {
      target: { value: "unique" },
    });
    expect(
      await screen.findByRole("button", { name: /^Dragão azul adulto\s+ND 14/i }),
    ).toBeTruthy();
    expect(currentSearchParams.get("creatureType")).toBe("Dragon");
    expect(currentSearchParams.get("size")).toBe("huge");
    expect(currentSearchParams.get("token")).toBe("unique");

    // Avançar para página 2 e selecionar Dragão vermelho adulto
    fireEvent.click(screen.getByRole("button", { name: /Próxima →/i }));
    const redDragonBtn = await screen.findByRole("button", {
      name: /^Dragão vermelho adulto\s+ND 15/i,
    });
    fireEvent.click(redDragonBtn);
    expect(await screen.findByRole("heading", { name: "Dragão vermelho adulto" })).toBeTruthy();
  });
});
