"use client";

import Link from "next/link";
import { createPortal } from "react-dom";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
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
  KIND_LABEL_PT,
  SUPPORT_BADGE_STYLE,
  formatPriceCpPt,
  type CompendiumCharacterContext,
  type CompendiumEntryApiResponse,
} from "@/lib/data/compendium/display";
import { SUPPORT_LEVEL_PT } from "@/lib/data/compendium/glossary";
import type { CompendiumIndexEntry, CompendiumKind } from "@/lib/data/compendium/schema";
import { CompendiumEntryView } from "./CompendiumEntryView";

interface OpenEntryOptions {
  kind?: CompendiumKind;
  character?: CompendiumCharacterContext;
  /** Scoped layer above an active modal; internal navigation preserves it. */
  aboveModal?: boolean;
}

interface OpenSearchOptions {
  query?: string;
  kind?: CompendiumKind;
  character?: CompendiumCharacterContext;
  aboveModal?: boolean;
}

interface DrawerEntryTarget {
  id: string;
  kind?: CompendiumKind;
}

export interface CompendiumContextValue {
  isOpen: boolean;
  openEntry: (
    id: string,
    opts?: OpenEntryOptions,
  ) => void;
  openSearch: (opts?: OpenSearchOptions) => void;
  close: () => void;
}

const NOOP_CONTEXT: CompendiumContextValue = {
  isOpen: false,
  openEntry: () => {},
  openSearch: () => {},
  close: () => {},
};

const CompendiumContext = createContext<CompendiumContextValue>(NOOP_CONTEXT);

export function useCompendium(): CompendiumContextValue {
  return useContext(CompendiumContext);
}

/** Descendants consult the shared drawer above their modal, without changing ordinary page links. */
export function CompendiumModalScope({ children }: { children: ReactNode }) {
  const value = useCompendium();
  const scoped = useMemo<CompendiumContextValue>(() => ({
    ...value,
    openEntry: (id, opts) => value.openEntry(id, { ...opts, aboveModal: true }),
    openSearch: (opts) => value.openSearch({ ...opts, aboveModal: true }),
  }), [value]);
  return <CompendiumContext.Provider value={scoped}>{children}</CompendiumContext.Provider>;
}

export function CompendiumProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [aboveModal, setAboveModal] = useState(false);
  const drawerRef = useRef<HTMLElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const [mode, setMode] = useState<"entry" | "search">("search");
  const [history, setHistory] = useState<DrawerEntryTarget[]>([]);
  const [character, setCharacter] = useState<CompendiumCharacterContext | undefined>(undefined);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [searchKind, setSearchKind] = useState<CompendiumKind | undefined>(undefined);

  const [entryState, setEntryState] = useState<{
    key: string | null;
    data: CompendiumEntryApiResponse | null;
    error: string | null;
  }>({ key: null, data: null, error: null });

  const [searchState, setSearchState] = useState<{
    key: string;
    items: CompendiumIndexEntry[];
    total: number;
    error: string | null;
  }>({ key: "", items: [], total: 0, error: null });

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

  const currentTarget = history[history.length - 1] ?? null;

  const enterModalLayer = useCallback(() => {
    // Internal navigation must not overwrite the original trigger.
    if (!returnFocusRef.current) {
      returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    setAboveModal(true);
  }, []);

  const openEntry = useCallback(
    (id: string, opts?: OpenEntryOptions) => {
      if (opts?.aboveModal) enterModalLayer();
      setIsOpen(true);
      setMode("entry");
      if (opts?.character !== undefined) setCharacter(opts.character);
      setHistory((prev) => {
        const last = prev[prev.length - 1];
        if (last?.id === id && last?.kind === opts?.kind) return prev;
        return [...prev.slice(-14), { id, kind: opts?.kind }];
      });
    },
    [enterModalLayer],
  );

  const openSearch = useCallback(
    (opts?: OpenSearchOptions) => {
      if (opts?.aboveModal) enterModalLayer();
      setIsOpen(true);
      setMode("search");
      if (opts?.character !== undefined) setCharacter(opts.character);
      if (opts?.query !== undefined) {
        setSearchQuery(opts.query);
        setDebouncedQuery(opts.query);
      }
      setSearchKind(opts?.kind);
    },
    [enterModalLayer],
  );

  const close = useCallback(() => {
    setIsOpen(false);
    setAboveModal(false);
  }, []);

  // Close drawer on Escape
  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        if (aboveModal) e.stopImmediatePropagation();
        close();
      }
    }
    window.addEventListener("keydown", onKeyDown, aboveModal);
    return () => window.removeEventListener("keydown", onKeyDown, aboveModal);
  }, [isOpen, aboveModal, close]);

  // The nested drawer is the only active dialog while consulting an entry from a modal.
  useEffect(() => {
    if (!isOpen || !aboveModal) return;
    const drawer = drawerRef.current;
    if (!drawer) return;
    const restore = returnFocusRef.current;
    drawer.focus();
    function keepFocus(event: FocusEvent) {
      if (event.target instanceof Node && !drawer!.contains(event.target)) drawer!.focus();
    }
    function trapTab(event: KeyboardEvent) {
      if (event.key !== "Tab") return;
      const stops = Array.from(drawer!.querySelectorAll<HTMLElement>(
        'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])',
      )).filter((el) => el.getClientRects().length > 0 && !el.closest("[inert]"));
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (!first || !last) { event.preventDefault(); drawer!.focus(); return; }
      const active = document.activeElement;
      if (!stops.includes(active as HTMLElement) || (event.shiftKey ? active === first : active === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }
    document.addEventListener("focusin", keepFocus);
    drawer.addEventListener("keydown", trapTab);
    return () => {
      document.removeEventListener("focusin", keepFocus);
      drawer.removeEventListener("keydown", trapTab);
      if (restore?.isConnected) restore.focus();
      returnFocusRef.current = null;
    };
  }, [isOpen, aboveModal]);

  // Debounce drawer search
  useEffect(() => {
    if (!isOpen || mode !== "search") return;
    const timer = window.setTimeout(() => setDebouncedQuery(searchQuery), 160);
    return () => window.clearTimeout(timer);
  }, [isOpen, mode, searchQuery]);

  // Fetch entry in drawer
  const entryKey = currentTarget ? `${currentTarget.kind ?? "*"}::${currentTarget.id}` : null;
  const cachedEntry = currentTarget
    ? getCachedCompendiumEntry(currentTarget.id, currentTarget.kind)
    : null;
  const resolvedEntry = cachedEntry ?? (entryState.key === entryKey ? entryState.data : null);
  const resolvedEntryError = entryState.key === entryKey ? entryState.error : null;
  const loadingEntry = Boolean(
    isOpen && mode === "entry" && entryKey && !cachedEntry && entryState.key !== entryKey,
  );

  useEffect(() => {
    if (!isOpen || mode !== "entry" || !currentTarget || !entryKey) return;
    const controller = new AbortController();

    fetchCompendiumEntry(currentTarget.id, currentTarget.kind, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setEntryState({ key: entryKey, data, error: null });
        recordCompendiumRecent({
          id: data.entry.id,
          kind: data.entry.kind,
          namePt: data.entry.namePt,
        });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setEntryState({
          key: entryKey,
          data: null,
          error: err instanceof Error ? err.message : "Não foi possível carregar o verbete.",
        });
      });

    return () => controller.abort();
  }, [isOpen, mode, currentTarget, entryKey]);

  // Fetch quick search inside drawer
  const searchKey = `${searchKind ?? "*"}::${debouncedQuery.trim()}`;
  const loadingSearch = Boolean(isOpen && mode === "search" && searchState.key !== searchKey);

  useEffect(() => {
    if (!isOpen || mode !== "search" || searchState.key === searchKey) return;
    const controller = new AbortController();

    fetchCompendiumSearch(
      {
        q: debouncedQuery.trim() || undefined,
        kinds: searchKind ? [searchKind] : undefined,
        page: 1,
        pageSize: 20,
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setSearchState({
          key: searchKey,
          items: res.items,
          total: res.total,
          error: null,
        });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setSearchState({
          key: searchKey,
          items: [],
          total: 0,
          error: err instanceof Error ? err.message : "Erro ao buscar no compêndio.",
        });
      });

    return () => controller.abort();
  }, [isOpen, mode, debouncedQuery, searchKind, searchKey, searchState.key]);

  const value = useMemo<CompendiumContextValue>(
    () => ({ isOpen, openEntry, openSearch, close }),
    [isOpen, openEntry, openSearch, close],
  );

  const isFavorite = resolvedEntry
    ? favorites.some((fav) => fav.id === resolvedEntry.entry.id)
    : false;

  const drawer = isOpen && (
        <div
          className={`fixed inset-0 ${aboveModal ? "z-[80]" : "z-50"} flex justify-end bg-black/65 backdrop-blur-[2px]`}
          onClick={close}
        >
          <aside
            ref={drawerRef}
            tabIndex={aboveModal ? -1 : undefined}
            role="dialog"
            aria-modal="true"
            aria-label="Painel do Compêndio SRD 3.5"
            className="panel-fade flex h-dvh w-full min-w-0 max-w-2xl flex-col border-l border-[#4a3522] bg-[#18110c] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#3a2a1c] bg-[#140f0c] px-4 py-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {mode === "entry" && history.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setHistory((prev) => prev.slice(0, -1))}
                    className="rounded-full border border-[#3a2a1c] px-2.5 py-1 text-xs text-[#d4a054] hover:border-[#d4a054]"
                  >
                    ← Voltar
                  </button>
                )}
                <span className="text-base font-semibold text-[#f0c36a]">Compêndio SRD 3.5</span>
                {character && (
                  <span className="rounded-full border border-[#4a3522] bg-[#221812] px-2 py-0.5 text-xs text-[#f0c36a]">
                    {character.name} · Nv {character.level}
                  </span>
                )}
              </div>

              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMode((m) => (m === "search" && currentTarget ? "entry" : "search"))}
                  className="rounded-full border border-[#3a2a1c] px-2.5 py-1 text-xs text-[#d0bea5] hover:border-[#d4a054] hover:text-[#f3e6d0]"
                >
                  {mode === "search" && currentTarget ? "Ver verbete" : "Buscar"}
                </button>
                <Link
                  href="/compendio"
                  onClick={close}
                  className="rounded-full border border-[#3a2a1c] px-2.5 py-1 text-xs text-[#d0bea5] hover:border-[#d4a054] hover:text-[#f3e6d0]"
                >
                  Página ↗
                </Link>
                <button
                  type="button"
                  aria-label="Fechar painel do compêndio"
                  onClick={close}
                  className="rounded-full border border-[#3a2a1c] px-2.5 py-1 text-xs text-[#f3e6d0] hover:border-[#c45c26]"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Drawer Body */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
              {mode === "search" ? (
                <div className="grid gap-3">
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="search"
                      autoFocus
                      aria-label="Pesquisar no painel do compêndio"
                      placeholder="Buscar magia, condição, regra, talento, item ou monstro..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="min-w-0 flex-1 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-sm text-[#f3e6d0] placeholder:text-[#b5a38c] focus:border-[#d4a054] focus:outline-none"
                    />
                    <select
                      aria-label="Filtrar tipo no painel"
                      value={searchKind ?? ""}
                      onChange={(e) =>
                        setSearchKind((e.target.value || undefined) as CompendiumKind | undefined)
                      }
                      className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-2 text-sm text-[#f3e6d0]"
                    >
                      <option value="">Todos</option>
                      {(Object.keys(KIND_LABEL_PT) as CompendiumKind[]).map((k) => (
                        <option key={k} value={k}>
                          {KIND_LABEL_PT[k]}
                        </option>
                      ))}
                    </select>
                  </div>

                  {!debouncedQuery.trim() && favorites.length > 0 && (
                    <div>
                      <p className="text-[13px] font-semibold uppercase tracking-wider text-[#d4a054]">
                        ★ Favoritos
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {favorites.slice(0, 8).map((ref) => (
                          <button
                            key={ref.id}
                            type="button"
                            onClick={() => openEntry(ref.id, { kind: ref.kind })}
                            className="rounded-full border border-[#4a3522] bg-[#221812] px-2.5 py-1 text-xs text-[#f0c36a] hover:border-[#d4a054]"
                          >
                            {ref.namePt}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {!debouncedQuery.trim() && recents.length > 0 && (
                    <div>
                      <p className="text-[13px] font-semibold uppercase tracking-wider text-[#c5b39a]">
                        Recentes
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {recents.slice(0, 8).map((ref) => (
                          <button
                            key={ref.id}
                            type="button"
                            onClick={() => openEntry(ref.id, { kind: ref.kind })}
                            className="rounded-full border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1 text-xs text-[#d0bea5] hover:border-[#d4a054] hover:text-[#f3e6d0]"
                          >
                            {ref.namePt}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {loadingSearch && (
                    <p className="py-6 text-center text-xs text-[#c5b39a]">Buscando...</p>
                  )}
                  {searchState.error && (
                    <p className="rounded-xl border border-red-800/60 bg-red-950/30 p-3 text-xs text-red-200">
                      {searchState.error}
                    </p>
                  )}
                  {!loadingSearch && searchState.items.length > 0 && (
                    <>
                      <p className="text-[13px] text-[#c5b39a]">
                        {searchState.total.toLocaleString("pt-BR")} resultado
                        {searchState.total === 1 ? "" : "s"}
                      </p>
                      <ul className="grid gap-1.5">
                        {searchState.items.map((item) => (
                          <li key={`${item.kind}:${item.id}`}>
                            <button
                              type="button"
                              onClick={() => openEntry(item.id, { kind: item.kind })}
                              className="w-full rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2.5 text-left hover:border-[#d4a054]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="min-w-0 break-words text-sm font-medium text-[#f3e6d0]">
                                  {item.namePt}
                                </span>
                                <span
                                  className={`shrink-0 rounded-full border px-2 py-0.5 text-xs ${SUPPORT_BADGE_STYLE[item.support]}`}
                                >
                                  {SUPPORT_LEVEL_PT[item.support]?.label ?? item.support}
                                </span>
                              </div>
                              <div className="mt-0.5 text-[13px] text-[#c5b39a]">
                                {KIND_LABEL_PT[item.kind]}
                                {item.priceCp !== null ? ` · ${formatPriceCpPt(item.priceCp)}` : ""}
                              </div>
                              <p className="mt-1 line-clamp-2 text-sm leading-[1.5] text-[#d0bea5]">
                                {item.summaryPt}
                              </p>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              ) : (
                <>
                  {loadingEntry && (
                    <p className="py-10 text-center text-sm text-[#c5b39a]">Carregando verbete...</p>
                  )}
                  {!loadingEntry && resolvedEntryError && (
                    <div className="rounded-xl border border-red-800/60 bg-red-950/30 p-4 text-sm text-red-200">
                      {resolvedEntryError}
                    </div>
                  )}
                  {!loadingEntry && !resolvedEntryError && resolvedEntry && (
                    <CompendiumEntryView
                      data={resolvedEntry}
                      character={character}
                      compact
                      isFavorite={isFavorite}
                      onToggleFavorite={() =>
                        toggleCompendiumFavorite({
                          id: resolvedEntry.entry.id,
                          kind: resolvedEntry.entry.kind,
                          namePt: resolvedEntry.entry.namePt,
                        })
                      }
                      onNavigateEntry={(id, kind) => openEntry(id, { kind })}
                    />
                  )}
                </>
              )}
            </div>
          </aside>
        </div>
  );

  return (
    <CompendiumContext.Provider value={value}>
      {children}
      {aboveModal && drawer ? createPortal(drawer, document.body) : drawer}
    </CompendiumContext.Provider>
  );
}

