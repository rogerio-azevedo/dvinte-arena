"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  fetchCompendiumEntry,
  fetchCompendiumSearch,
  getCachedCompendiumEntry,
  getCompendiumFavoritesSnapshot,
  getCompendiumRecentsSnapshot,
  getServerCompendiumRefsSnapshot,
  recordCompendiumRecent,
  subscribeCompendiumPrefs,
  toggleCompendiumFavorite,
} from "@/lib/client/compendium";
import {
  COMPENDIUM_TABS,
  EDITION_SCOPE_PT,
  KIND_LABEL_PT,
  SUPPORT_BADGE_STYLE,
  formatCategoryPt,
  formatCrPt,
  formatPriceCpPt,
  formatSpellListPt,
  type CompendiumEntryApiResponse,
  type CompendiumMetaPayload,
  type CompendiumTabId,
} from "@/lib/data/compendium/display";
import { SPELL_LIST_PT, SUPPORT_LEVEL_PT } from "@/lib/data/compendium/glossary";
import type { CompendiumSortOption } from "@/lib/data/compendium/query";
import type {
  CompendiumIndexEntry,
  CompendiumKind,
  EditionScope,
  SupportLevel,
} from "@/lib/data/compendium/schema";
import { CompendiumEntryView } from "./CompendiumEntryView";

const PAGE_SIZE = 24;
const SPELL_LIST_OPTIONS = Object.keys(SPELL_LIST_PT);

const EQUIPMENT_SUBKINDS: { id: CompendiumKind; label: string }[] = [
  { id: "weapon", label: "Armas" },
  { id: "armor", label: "Armaduras" },
  { id: "shield", label: "Escudos" },
  { id: "special-material", label: "Materiais" },
  { id: "goods", label: "Bens & Serviços" },
];

const MAGIC_SUBFILTERS: { id: string; label: string; kind?: CompendiumKind; category?: string }[] = [
  { id: "all", label: "Todos" },
  { id: "potion", label: "Poções & Óleos", kind: "potion" },
  { id: "wondrous", label: "Maravilhosos", kind: "magic-item", category: "wondrous" },
  { id: "ring", label: "Anéis", kind: "magic-item", category: "ring" },
  { id: "wand", label: "Varinhas", kind: "magic-item", category: "wand" },
  { id: "staff", label: "Cajados", kind: "magic-item", category: "staff" },
  { id: "rod", label: "Bastões", kind: "magic-item", category: "rod" },
  { id: "specific-weapon", label: "Armas Específicas", kind: "magic-item", category: "specific-weapon" },
  { id: "specific-armor", label: "Armaduras Específicas", kind: "magic-item", category: "specific-armor" },
  { id: "equipment-ability", label: "Hab. Especiais", kind: "equipment-ability" },
  { id: "cursed", label: "Amaldiçoados", kind: "magic-item", category: "cursed" },
  { id: "minor-artifact", label: "Artefatos Menores", kind: "magic-item", category: "minor-artifact" },
  { id: "major-artifact", label: "Artefatos Maiores", kind: "magic-item", category: "major-artifact" },
];

const PRICE_PRESETS: { id: string; label: string; maxCp?: number }[] = [
  { id: "any", label: "Qualquer preço" },
  { id: "100", label: "Até 100 PO", maxCp: 10_000 },
  { id: "1000", label: "Até 1.000 PO", maxCp: 100_000 },
  { id: "5000", label: "Até 5.000 PO", maxCp: 500_000 },
  { id: "25000", label: "Até 25.000 PO", maxCp: 2_500_000 },
];

const CR_PRESETS: { id: string; label: string; min?: number; max?: number }[] = [
  { id: "any", label: "Qualquer ND" },
  { id: "0-1", label: "ND 0–1", min: 0, max: 1 },
  { id: "2-5", label: "ND 2–5", min: 2, max: 5 },
  { id: "6-10", label: "ND 6–10", min: 6, max: 10 },
  { id: "11-20", label: "ND 11–20", min: 11, max: 20 },
  { id: "21+", label: "ND 21+ (Épico)", min: 21 },
];

const DEFAULT_FILTER_KEY = JSON.stringify({
  sort: "relevance",
  page: 1,
  pageSize: PAGE_SIZE,
});

function tabCount(tabId: CompendiumTabId, countsByKind: Record<string, number>, total: number): number {
  const tab = COMPENDIUM_TABS.find((t) => t.id === tabId);
  if (!tab || tab.kinds.length === 0) return total;
  return tab.kinds.reduce((sum, kind) => sum + (countsByKind[kind] ?? 0), 0);
}

function initialTabFromParam(rawTab: string | null, rawKind: string | null): CompendiumTabId {
  if (rawTab && COMPENDIUM_TABS.some((t) => t.id === rawTab)) {
    return rawTab as CompendiumTabId;
  }
  if (rawKind) {
    const found = COMPENDIUM_TABS.find((t) => t.kinds.includes(rawKind as CompendiumKind));
    if (found) return found.id;
  }
  return "all";
}

export function CompendiumExplorer({
  meta,
  initialItems,
  initialTotal,
  oglNoticePt,
}: {
  meta: CompendiumMetaPayload;
  initialItems: CompendiumIndexEntry[];
  initialTotal: number;
  oglNoticePt: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialQuery = searchParams.get("q") ?? "";
  const initialKindParam = searchParams.get("kind");
  const initialEntryId = searchParams.get("entry");

  const [tab, setTab] = useState<CompendiumTabId>(() =>
    initialTabFromParam(searchParams.get("tab"), initialKindParam),
  );
  const [query, setQuery] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const [supportFilter, setSupportFilter] = useState<SupportLevel | "all">("all");
  const [scopeFilter, setScopeFilter] = useState<EditionScope | "all">("all");
  const [spellList, setSpellList] = useState("");
  const [spellLevel, setSpellLevel] = useState<string>("all");
  const [equipSubkind, setEquipSubkind] = useState<CompendiumKind | "all">("all");
  const [magicSubfilter, setMagicSubfilter] = useState("all");
  const [pricePreset, setPricePreset] = useState("any");
  const [pricedOnly, setPricedOnly] = useState(false);
  const [crPreset, setCrPreset] = useState("any");
  const [sort, setSort] = useState<CompendiumSortOption>("relevance");
  const [page, setPage] = useState(1);

  const [listState, setListState] = useState<{
    key: string;
    items: CompendiumIndexEntry[];
    total: number;
    error: string | null;
  }>({
    key: DEFAULT_FILTER_KEY,
    items: initialItems,
    total: initialTotal,
    error: null,
  });

  const [selectedRef, setSelectedRef] = useState<{ id: string; kind?: CompendiumKind } | null>(
    () =>
      initialEntryId
        ? { id: initialEntryId, kind: (initialKindParam as CompendiumKind) || undefined }
        : initialItems[0]
          ? { id: initialItems[0].id, kind: initialItems[0].kind }
          : null,
  );
  const [detailState, setDetailState] = useState<{
    key: string | null;
    data: CompendiumEntryApiResponse | null;
    error: string | null;
  }>({ key: null, data: null, error: null });
  const [mobileDetailOpen, setMobileDetailOpen] = useState(Boolean(initialEntryId));
  const [quickShelf, setQuickShelf] = useState<"none" | "favorites" | "recents">("none");

  const favorites = useSyncExternalStore(
    subscribeCompendiumPrefs,
    getCompendiumFavoritesSnapshot,
    getServerCompendiumRefsSnapshot,
  );
  const recents = useSyncExternalStore(
    subscribeCompendiumPrefs,
    getCompendiumRecentsSnapshot,
    getServerCompendiumRefsSnapshot,
  );

  // Debounce search text
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query);
      setPage(1);
    }, 160);
    return () => window.clearTimeout(timer);
  }, [query]);

  // Compute effective API filters
  const effectiveFilter = useMemo(() => {
    const tabDef = COMPENDIUM_TABS.find((t) => t.id === tab);
    let kinds: CompendiumKind[] | undefined =
      tabDef && tabDef.kinds.length > 0 ? [...tabDef.kinds] : undefined;
    let categories: string[] | undefined;

    if (tab === "equipment" && equipSubkind !== "all") {
      kinds = [equipSubkind];
    }
    if (tab === "magic" && magicSubfilter !== "all") {
      const sub = MAGIC_SUBFILTERS.find((m) => m.id === magicSubfilter);
      if (sub?.kind) kinds = [sub.kind];
      if (sub?.category) categories = [sub.category];
    }

    const price = PRICE_PRESETS.find((p) => p.id === pricePreset);
    const cr = CR_PRESETS.find((c) => c.id === crPreset);

    return {
      ...(debouncedQuery.trim() ? { q: debouncedQuery.trim() } : {}),
      ...(kinds ? { kinds } : {}),
      ...(categories ? { categories } : {}),
      ...(scopeFilter !== "all" ? { editionScopes: [scopeFilter] } : {}),
      ...(supportFilter !== "all" ? { support: [supportFilter] } : {}),
      ...((tab === "equipment" || tab === "magic") && pricedOnly ? { pricedOnly: true } : {}),
      ...((tab === "equipment" || tab === "magic") && price?.maxCp !== undefined
        ? { maxPriceCp: price.maxCp }
        : {}),
      ...(tab === "spells" && spellList ? { spellList } : {}),
      ...(tab === "spells" && spellLevel !== "all" ? { spellLevel: Number(spellLevel) } : {}),
      ...(tab === "monsters" && cr?.min !== undefined ? { minCr: cr.min } : {}),
      ...(tab === "monsters" && cr?.max !== undefined ? { maxCr: cr.max } : {}),
      sort,
      page,
      pageSize: PAGE_SIZE,
    };
  }, [
    tab,
    debouncedQuery,
    equipSubkind,
    magicSubfilter,
    pricePreset,
    pricedOnly,
    crPreset,
    scopeFilter,
    supportFilter,
    spellList,
    spellLevel,
    sort,
    page,
  ]);

  const filterKey = useMemo(() => JSON.stringify(effectiveFilter), [effectiveFilter]);
  const loadingList = listState.key !== filterKey;

  // Fetch paginated list from server API whenever filterKey diverges from loaded listState
  useEffect(() => {
    if (listState.key === filterKey) return;
    const controller = new AbortController();

    fetchCompendiumSearch(effectiveFilter, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setListState({
          key: filterKey,
          items: res.items,
          total: res.total,
          error: null,
        });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setListState((prev) => ({
          ...prev,
          key: filterKey,
          error: err instanceof Error ? err.message : "Erro ao consultar compêndio.",
        }));
      });

    return () => controller.abort();
  }, [effectiveFilter, filterKey, listState.key]);

  const detailKey = selectedRef ? `${selectedRef.kind ?? "*"}::${selectedRef.id}` : null;
  const cachedDetail = selectedRef
    ? getCachedCompendiumEntry(selectedRef.id, selectedRef.kind)
    : null;
  const resolvedDetail = cachedDetail ?? (detailState.key === detailKey ? detailState.data : null);
  const resolvedDetailError = detailState.key === detailKey ? detailState.error : null;
  const loadingDetail = Boolean(detailKey && !cachedDetail && detailState.key !== detailKey);

  // Fetch selected entry detail from server API
  useEffect(() => {
    if (!selectedRef || !detailKey) return;
    const controller = new AbortController();

    fetchCompendiumEntry(selectedRef.id, selectedRef.kind, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setDetailState({ key: detailKey, data, error: null });
        recordCompendiumRecent({
          id: data.entry.id,
          kind: data.entry.kind,
          namePt: data.entry.namePt,
        });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setDetailState({
          key: detailKey,
          data: null,
          error: err instanceof Error ? err.message : "Não foi possível carregar o verbete.",
        });
      });

    return () => controller.abort();
  }, [selectedRef, detailKey]);

  const selectEntry = useCallback(
    (id: string, kind?: CompendiumKind, openMobile = true) => {
      setSelectedRef({ id, kind });
      if (openMobile) setMobileDetailOpen(true);
      const sp = new URLSearchParams();
      if (tab !== "all") sp.set("tab", tab);
      if (debouncedQuery.trim()) sp.set("q", debouncedQuery.trim());
      sp.set("entry", id);
      if (kind) sp.set("kind", kind);
      router.replace(`/compendio?${sp.toString()}`, { scroll: false });
    },
    [tab, debouncedQuery, router],
  );

  function switchTab(nextTab: CompendiumTabId) {
    setTab(nextTab);
    setPage(1);
    setQuickShelf("none");
    if (nextTab !== "equipment") setEquipSubkind("all");
    if (nextTab !== "magic") setMagicSubfilter("all");
    if (nextTab !== "spells") {
      setSpellList("");
      setSpellLevel("all");
    }
    if (nextTab !== "monsters") setCrPreset("any");
  }

  function resetFilters() {
    setQuery("");
    setDebouncedQuery("");
    setSupportFilter("all");
    setScopeFilter("all");
    setSpellList("");
    setSpellLevel("all");
    setEquipSubkind("all");
    setMagicSubfilter("all");
    setPricePreset("any");
    setPricedOnly(false);
    setCrPreset("any");
    setSort("relevance");
    setPage(1);
    setQuickShelf("none");
  }

  const { items, total, error: listError } = listState;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const isSelectedFavorite = resolvedDetail
    ? favorites.some((fav) => fav.id === resolvedDetail.entry.id)
    : false;

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold text-[#d4a054]">Compêndio SRD 3.5</h1>
          <p className="mt-1.5 max-w-3xl text-sm leading-6 text-[#b9a48a]">
            Fonte única de regras, magias (0º–9º), equipamentos, itens mágicos, classes base,
            classes de prestígio, talentos, perícias, condições e bestiário — pesquisável em
            português e inglês, sem precisar sair do jogo.
          </p>
        </div>
        <div className="rounded-xl border border-[#3a2a1c] bg-[#18110c] px-3.5 py-2 text-right text-xs">
          <div className="font-semibold text-[#f0c36a]">
            {meta.totalEntries.toLocaleString("pt-BR")} verbetes abertos
          </div>
          <div className="mt-0.5 text-[#9b866e]">
            {meta.countsBySupport.automated} automáticos · {meta.countsBySupport.partial} parciais ·{" "}
            {meta.countsBySupport.manual} mestre · {meta.countsBySupport.reference} consulta
          </div>
        </div>
      </div>

      {/* Domain tabs */}
      <div
        role="tablist"
        aria-label="Domínios do Compêndio"
        className="mt-6 flex flex-wrap gap-2"
      >
        {COMPENDIUM_TABS.map((t) => {
          const active = tab === t.id && quickShelf === "none";
          const count = tabCount(t.id, meta.countsByKind, meta.totalEntries);
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => switchTab(t.id)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "border-[#c45c26] bg-[#c45c26] text-white"
                  : "border-[#3a2a1c] bg-[#18110c] text-[#b9a48a] hover:border-[#d4a054] hover:text-[#f3e6d0]"
              }`}
            >
              {t.label}{" "}
              <span className={active ? "text-white/80" : "text-[#8c7862]"}>({count})</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setQuickShelf((cur) => (cur === "favorites" ? "none" : "favorites"))}
          className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${
            quickShelf === "favorites"
              ? "border-[#d4a054] bg-[#3a2814] text-[#f5cf82]"
              : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a] hover:border-[#d4a054]"
          }`}
        >
          ★ Favoritos ({favorites.length})
        </button>
        <button
          type="button"
          onClick={() => setQuickShelf((cur) => (cur === "recents" ? "none" : "recents"))}
          className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${
            quickShelf === "recents"
              ? "border-[#d4a054] bg-[#3a2814] text-[#f5cf82]"
              : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a] hover:border-[#d4a054]"
          }`}
        >
          Recentes ({recents.length})
        </button>
      </div>

      {/* Search & contextual filters */}
      <section
        aria-label="Filtros do Compêndio"
        className="mt-4 grid gap-3 rounded-2xl border border-[#3a2a1c] bg-[#18110c] p-4"
      >
        <div className="grid gap-2.5 md:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
          <input
            type="search"
            aria-label="Buscar no Compêndio"
            placeholder="Buscar em PT ou EN (ex.: Bola de Fogo, Manto do Carisma, Teurgo Místico, Agarrar, Mithral...)"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setQuickShelf("none");
            }}
            className="w-full rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3.5 py-2 text-sm text-[#f3e6d0] placeholder:text-[#7a6855] focus:border-[#d4a054] focus:outline-none"
          />

          <select
            aria-label="Filtrar por suporte"
            value={supportFilter}
            onChange={(e) => {
              setSupportFilter(e.target.value as SupportLevel | "all");
              setPage(1);
            }}
            className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs text-[#f3e6d0]"
          >
            <option value="all">Suporte: todos</option>
            <option value="automated">Automático</option>
            <option value="partial">Parcial</option>
            <option value="manual">Mestre</option>
            <option value="reference">Consulta</option>
          </select>

          <select
            aria-label="Filtrar por escopo"
            value={scopeFilter}
            onChange={(e) => {
              setScopeFilter(e.target.value as EditionScope | "all");
              setPage(1);
            }}
            className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs text-[#f3e6d0]"
          >
            <option value="all">Escopo: todos</option>
            <option value="core">SRD 3.5 Core</option>
            <option value="epic">Épico</option>
            <option value="psionic">Psiônico</option>
            <option value="dvinte-variant">Variante DVinte</option>
          </select>

          <select
            aria-label="Ordenar resultados"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as CompendiumSortOption);
              setPage(1);
            }}
            className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs text-[#f3e6d0]"
          >
            <option value="relevance">Ordenar: Relevância</option>
            <option value="name">Nome (A–Z)</option>
            <option value="price-asc">Menor preço</option>
            <option value="price-desc">Maior preço</option>
            <option value="cr-asc">Menor ND</option>
            <option value="cr-desc">Maior ND</option>
          </select>
        </div>

        {/* Tab-specific secondary filters */}
        {tab === "spells" && (
          <div className="flex flex-wrap items-center gap-2 border-t border-[#2a1f16] pt-3">
            <select
              aria-label="Lista de magia ou domínio"
              value={spellList}
              onChange={(e) => {
                setSpellList(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-xs text-[#f3e6d0]"
            >
              <option value="">Todas as classes e domínios</option>
              {SPELL_LIST_OPTIONS.map((key) => (
                <option key={key} value={key}>
                  {formatSpellListPt(key)}
                </option>
              ))}
            </select>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Círculo de magia">
              <button
                type="button"
                onClick={() => {
                  setSpellLevel("all");
                  setPage(1);
                }}
                className={`rounded-lg border px-2 py-1 text-xs ${
                  spellLevel === "all"
                    ? "border-[#d4a054] bg-[#362414] text-[#f5cf82]"
                    : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a]"
                }`}
              >
                Todos
              </button>
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => {
                    setSpellLevel(String(lvl));
                    setPage(1);
                  }}
                  className={`rounded-lg border px-2 py-1 text-xs ${
                    spellLevel === String(lvl)
                      ? "border-[#d4a054] bg-[#362414] text-[#f5cf82]"
                      : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a]"
                  }`}
                >
                  {lvl}º
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === "equipment" && (
          <div className="flex flex-wrap items-center gap-2 border-t border-[#2a1f16] pt-3">
            <button
              type="button"
              onClick={() => {
                setEquipSubkind("all");
                setPage(1);
              }}
              className={`rounded-full border px-2.5 py-1 text-xs ${
                equipSubkind === "all"
                  ? "border-[#d4a054] bg-[#362414] text-[#f5cf82]"
                  : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a]"
              }`}
            >
              Todos
            </button>
            {EQUIPMENT_SUBKINDS.map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => {
                  setEquipSubkind(sub.id);
                  setPage(1);
                }}
                className={`rounded-full border px-2.5 py-1 text-xs ${
                  equipSubkind === sub.id
                    ? "border-[#d4a054] bg-[#362414] text-[#f5cf82]"
                    : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a]"
                }`}
              >
                {sub.label}
              </button>
            ))}
            <select
              aria-label="Preço máximo"
              value={pricePreset}
              onChange={(e) => {
                setPricePreset(e.target.value);
                setPage(1);
              }}
              className="ml-auto rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1 text-xs text-[#f3e6d0]"
            >
              {PRICE_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {tab === "magic" && (
          <div className="flex flex-wrap items-center gap-2 border-t border-[#2a1f16] pt-3">
            <div className="flex flex-wrap gap-1.5">
              {MAGIC_SUBFILTERS.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => {
                    setMagicSubfilter(sub.id);
                    setPage(1);
                  }}
                  className={`rounded-full border px-2.5 py-1 text-xs ${
                    magicSubfilter === sub.id
                      ? "border-[#d4a054] bg-[#362414] text-[#f5cf82]"
                      : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a]"
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Preço máximo mágico"
                value={pricePreset}
                onChange={(e) => {
                  setPricePreset(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1 text-xs text-[#f3e6d0]"
              >
                {PRICE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1.5 text-xs text-[#b9a48a]">
                <input
                  type="checkbox"
                  checked={pricedOnly}
                  onChange={(e) => {
                    setPricedOnly(e.target.checked);
                    setPage(1);
                  }}
                />
                Somente comercializáveis
              </label>
            </div>
          </div>
        )}

        {tab === "monsters" && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-[#2a1f16] pt-3">
            {CR_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setCrPreset(preset.id);
                  setPage(1);
                }}
                className={`rounded-full border px-2.5 py-1 text-xs ${
                  crPreset === preset.id
                    ? "border-[#d4a054] bg-[#362414] text-[#f5cf82]"
                    : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a]"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Master-detail split */}
      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.18fr)]">
        {/* Left: paginated results or favorites/recents shelf */}
        <section aria-label="Lista de resultados" className="grid content-start gap-3">
          {quickShelf !== "none" ? (
            <div className="rounded-2xl border border-[#3a2a1c] bg-[#18110c] p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#d4a054]">
                  {quickShelf === "favorites" ? "Verbetes Favoritos" : "Consultados Recentemente"}
                </h2>
                <button
                  type="button"
                  onClick={() => setQuickShelf("none")}
                  className="text-xs text-[#b9a48a] hover:text-[#f3e6d0]"
                >
                  Voltar à busca
                </button>
              </div>
              {(quickShelf === "favorites" ? favorites : recents).length === 0 ? (
                <p className="mt-3 text-xs text-[#9b866e]">
                  {quickShelf === "favorites"
                    ? "Você ainda não favoritou nenhum verbete. Use o botão ★ Favoritar em qualquer item, magia ou regra."
                    : "Nenhum verbete consultado ainda nesta sessão."}
                </p>
              ) : (
                <ul className="mt-3 grid gap-2">
                  {(quickShelf === "favorites" ? favorites : recents).map((ref) => (
                    <li key={`${ref.kind}:${ref.id}`}>
                      <button
                        type="button"
                        onClick={() => selectEntry(ref.id, ref.kind)}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-xs ${
                          selectedRef?.id === ref.id
                            ? "border-[#c45c26] bg-[#2a1c14]"
                            : "border-[#3a2a1c] bg-[#140f0c] hover:border-[#d4a054]"
                        }`}
                      >
                        <span className="font-medium text-[#f3e6d0]">{ref.namePt}</span>
                        <span className="text-[11px] text-[#9b866e]">
                          {KIND_LABEL_PT[ref.kind]}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9b866e]">
                <span>
                  {loadingList
                    ? "Buscando..."
                    : `${total.toLocaleString("pt-BR")} resultado${total === 1 ? "" : "s"} · página ${page} de ${totalPages}`}
                </span>
                {(query ||
                  supportFilter !== "all" ||
                  scopeFilter !== "all" ||
                  spellList ||
                  spellLevel !== "all" ||
                  equipSubkind !== "all" ||
                  magicSubfilter !== "all" ||
                  pricePreset !== "any" ||
                  pricedOnly ||
                  crPreset !== "any") && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="text-[#d4a054] hover:underline"
                  >
                    Limpar filtros
                  </button>
                )}
              </div>

              {listError && (
                <div className="rounded-xl border border-red-800/60 bg-red-950/30 p-3 text-xs text-red-200">
                  {listError}
                </div>
              )}

              {!loadingList && items.length === 0 ? (
                <div className="rounded-2xl border border-[#3a2a1c] bg-[#18110c] p-6 text-center text-sm text-[#b9a48a]">
                  Nenhum verbete encontrado para essa combinação de filtros.
                </div>
              ) : (
                <ul className="grid gap-2">
                  {items.map((item) => {
                    const active = selectedRef?.id === item.id;
                    const supportMeta = SUPPORT_LEVEL_PT[item.support];
                    const scopeMeta = EDITION_SCOPE_PT[item.editionScope];
                    return (
                      <li key={`${item.kind}:${item.id}`}>
                        <button
                          type="button"
                          onClick={() => selectEntry(item.id, item.kind)}
                          className={`w-full rounded-xl border px-3.5 py-3 text-left transition-colors ${
                            active
                              ? "border-[#c45c26] bg-[#2a1c14]"
                              : "border-[#3a2a1c] bg-[#18110c] hover:border-[#6a4f34]"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="truncate text-sm font-medium text-[#f3e6d0]">
                                {item.namePt}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#9b866e]">
                                <span>{KIND_LABEL_PT[item.kind]}</span>
                                {item.category && (
                                  <span>· {formatCategoryPt(item.category)}</span>
                                )}
                                {item.editionScope !== "core" && (
                                  <span
                                    className={`rounded-full border px-1.5 py-0 text-[10px] ${scopeMeta.style}`}
                                  >
                                    {scopeMeta.label}
                                  </span>
                                )}
                                {item.cr !== undefined && <span>· ND {formatCrPt(item.cr)}</span>}
                                {item.priceCp !== null && (
                                  <span className="text-[#d4a054]">
                                    · {formatPriceCpPt(item.priceCp)}
                                  </span>
                                )}
                                {item.kind === "magic-item" && !item.priced && (
                                  <span className="text-amber-300/80">· Definido pelo mestre</span>
                                )}
                              </div>
                            </div>
                            <span
                              className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${SUPPORT_BADGE_STYLE[item.support]}`}
                            >
                              {supportMeta?.label ?? item.support}
                            </span>
                          </div>
                          <p className="mt-1.5 line-clamp-2 text-xs text-[#b9a48a]">
                            {item.summaryPt}
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {/* Pagination */}
              {totalPages > 1 && (
                <nav
                  aria-label="Paginação do Compêndio"
                  className="flex items-center justify-between gap-2 pt-2"
                >
                  <button
                    type="button"
                    disabled={page <= 1 || loadingList}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded-full border border-[#3a2a1c] bg-[#18110c] px-4 py-1.5 text-xs text-[#f3e6d0] disabled:opacity-40"
                  >
                    ← Anterior
                  </button>
                  <span className="text-xs text-[#9b866e]">
                    Página {page} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page >= totalPages || loadingList}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded-full border border-[#3a2a1c] bg-[#18110c] px-4 py-1.5 text-xs text-[#f3e6d0] disabled:opacity-40"
                  >
                    Próxima →
                  </button>
                </nav>
              )}
            </>
          )}
        </section>

        {/* Right: sticky full detail panel (desktop) + modal sheet (mobile) */}
        <section
          aria-label="Detalhes do verbete"
          className={`${
            mobileDetailOpen
              ? "fixed inset-0 z-50 overflow-y-auto bg-[#140f0c] p-4 lg:static lg:z-auto lg:overflow-visible lg:bg-transparent lg:p-0"
              : "hidden lg:block"
          }`}
        >
          <div className="rounded-2xl border border-[#3a2a1c] bg-[#18110c] p-5 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
            {mobileDetailOpen && (
              <div className="mb-3 flex justify-end lg:hidden">
                <button
                  type="button"
                  onClick={() => setMobileDetailOpen(false)}
                  className="rounded-full border border-[#3a2a1c] bg-[#140f0c] px-3 py-1 text-xs text-[#d4a054]"
                >
                  ← Voltar à lista
                </button>
              </div>
            )}
            {loadingDetail && (
              <p className="py-10 text-center text-sm text-[#9b866e]">Carregando verbete...</p>
            )}
            {!loadingDetail && resolvedDetailError && (
              <div className="rounded-xl border border-red-800/60 bg-red-950/30 p-4 text-sm text-red-200">
                {resolvedDetailError}
              </div>
            )}
            {!loadingDetail && !resolvedDetailError && resolvedDetail && (
              <CompendiumEntryView
                data={resolvedDetail}
                isFavorite={isSelectedFavorite}
                onToggleFavorite={() =>
                  toggleCompendiumFavorite({
                    id: resolvedDetail.entry.id,
                    kind: resolvedDetail.entry.kind,
                    namePt: resolvedDetail.entry.namePt,
                  })
                }
                onNavigateEntry={(id, kind) => selectEntry(id, kind)}
              />
            )}
            {!loadingDetail && !resolvedDetailError && !resolvedDetail && (
              <p className="py-10 text-center text-sm text-[#9b866e]">
                Selecione qualquer verbete à esquerda para ler a regra completa.
              </p>
            )}
          </div>
        </section>
      </div>

      {/* OGL 1.0a & Coverage Footer */}
      <details className="mt-10 rounded-2xl border border-[#3a2a1c] bg-[#18110c] p-4 text-xs text-[#9b866e]">
        <summary className="cursor-pointer font-medium text-[#d4a054]">
          Licença OGL 1.0a, Versão das Regras ({meta.rulesVersion}) e Exclusões Explícitas
        </summary>
        <div className="mt-3 space-y-2 leading-5">
          <p>{oglNoticePt}</p>
          <p>
            Fonte pinada:{" "}
            <strong className="text-[#f3e6d0]">{meta.source.collection}</strong> · commit{" "}
            <code className="font-mono text-[#b9a48a]">{meta.source.pinnedCommit.slice(0, 12)}</code>{" "}
            · tradução PT-BR:{" "}
            <span className="text-[#b9a48a]">
              {meta.countsByTranslation["reviewed-pt"]} revisados ·{" "}
              {meta.countsByTranslation["structured-pt"]} estruturados
            </span>
            .
          </p>
          <div>
            <strong className="text-[#d4a054]">Exclusões documentadas:</strong>
            <ul className="mt-1 list-disc space-y-1 pl-4">
              {meta.explicitExclusions.map((ex) => (
                <li key={ex.name}>
                  <span className="text-[#f3e6d0]">{ex.name}:</span> {ex.reason}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </details>
    </main>
  );
}
