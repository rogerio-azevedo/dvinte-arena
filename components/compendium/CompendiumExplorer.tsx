"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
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
  MONSTER_COMBAT_SUPPORT_PT,
  MONSTER_SIZE_ORDER,
  MONSTER_TOKEN_STATUS_PT,
  SIZE_LABEL_PT,
  SUPPORT_BADGE_STYLE,
  formatCategoryPt,
  formatCrPt,
  formatCreatureTypePt,
  formatPriceCpPt,
  formatSpellListPt,
  parseMonsterDetailView,
  type CompendiumEntryApiResponse,
  type CompendiumMetaPayload,
  type CompendiumSearchItem,
  type CompendiumTabId,
  type MonsterCombatSupportStatus,
  type MonsterDetailViewTab,
  type MonsterTokenStatus,
} from "@/lib/data/compendium/display";
import { SPELL_LIST_PT, SUPPORT_LEVEL_PT, foldSearchText } from "@/lib/data/compendium/glossary";
import type { CompendiumSortOption } from "@/lib/data/compendium/query";
import type {
  CompendiumKind,
  EditionScope,
  SupportLevel,
} from "@/lib/data/compendium/schema";
import type { Size } from "@/lib/rules/types";
import {
  SpellCapabilityBadge,
  SpellCapabilityLegend,
} from "@/components/sheet/grimoire/SpellCapabilityBadge";
import { CompendiumEntryView } from "./CompendiumEntryView";

const PAGE_SIZE = 24;
const SPELL_LIST_OPTIONS = Object.keys(SPELL_LIST_PT);

const VALID_KINDS = new Set<string>(Object.keys(KIND_LABEL_PT));
const VALID_SUPPORT_LEVELS = new Set<SupportLevel>([
  "automated",
  "partial",
  "manual",
  "reference",
]);
const VALID_SCOPES = new Set<EditionScope>([
  "core",
  "epic",
  "psionic",
  "divine",
  "dvinte-variant",
]);
const VALID_SORTS = new Set<CompendiumSortOption>([
  "relevance",
  "name",
  "price-asc",
  "price-desc",
  "cr-asc",
  "cr-desc",
]);
const VALID_TOKEN_STATUSES = new Set<MonsterTokenStatus>(["unique", "generic", "missing"]);
const VALID_SIZES = new Set<Size>(MONSTER_SIZE_ORDER);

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

function parseTabFromParam(rawTab: string | null, rawKind: string | null): CompendiumTabId {
  if (rawTab && COMPENDIUM_TABS.some((t) => t.id === rawTab)) {
    return rawTab as CompendiumTabId;
  }
  if (rawKind && VALID_KINDS.has(rawKind)) {
    const found = COMPENDIUM_TABS.find((t) => t.kinds.includes(rawKind as CompendiumKind));
    if (found) return found.id;
  }
  return "all";
}

function parseKindParam(rawKind: string | null): CompendiumKind | undefined {
  return rawKind && VALID_KINDS.has(rawKind) ? (rawKind as CompendiumKind) : undefined;
}

function parseSupportParam(raw: string | null): SupportLevel | "all" {
  if (raw && VALID_SUPPORT_LEVELS.has(raw as SupportLevel)) return raw as SupportLevel;
  return "all";
}

function parseMonsterSupportParam(raw: string | null): MonsterCombatSupportStatus | "all" {
  if (raw === "executable" || raw === "automated") return "executable";
  if (raw === "partial") return "partial";
  if (raw === "pending" || raw === "reference" || raw === "manual") return "pending";
  return "all";
}

function parseScopeParam(raw: string | null): EditionScope | "all" {
  if (raw && VALID_SCOPES.has(raw as EditionScope)) return raw as EditionScope;
  return "all";
}

function parseSortParam(raw: string | null): CompendiumSortOption {
  if (raw && VALID_SORTS.has(raw as CompendiumSortOption)) return raw as CompendiumSortOption;
  return "relevance";
}

function parseCrParam(raw: string | null): string {
  if (raw && CR_PRESETS.some((p) => p.id === raw)) return raw;
  return "any";
}

function parseTokenParam(raw: string | null): MonsterTokenStatus | "all" {
  if (raw && VALID_TOKEN_STATUSES.has(raw as MonsterTokenStatus)) {
    return raw as MonsterTokenStatus;
  }
  return "all";
}

function parseSizeParam(raw: string | null): Size | "all" {
  if (raw && VALID_SIZES.has(raw as Size)) return raw as Size;
  return "all";
}

interface UrlStatePatch {
  tab?: CompendiumTabId;
  q?: string;
  entry?: string | null;
  kind?: CompendiumKind | null;
  view?: MonsterDetailViewTab | null;
  support?: SupportLevel | MonsterCombatSupportStatus | "all";
  scope?: EditionScope | "all";
  sort?: CompendiumSortOption;
  cr?: string;
  creatureType?: string;
  size?: Size | "all";
  token?: MonsterTokenStatus | "all";
}

interface SavedTabSelection {
  id: string;
  kind?: CompendiumKind;
  view?: MonsterDetailViewTab;
}

function detailMatchesFilters(
  detail: CompendiumEntryApiResponse | null,
  params: {
    tab: CompendiumTabId;
    q: string;
    scope: EditionScope | "all";
    support: SupportLevel | "all";
    monsterSupport: MonsterCombatSupportStatus | "all";
    cr: string;
    creatureType: string;
    size: Size | "all";
    token: MonsterTokenStatus | "all";
  },
): boolean {
  if (!detail) return false;
  const { entry, monsterDetail } = detail;

  const tabDef = COMPENDIUM_TABS.find((t) => t.id === params.tab);
  if (tabDef && tabDef.kinds.length > 0 && !tabDef.kinds.includes(entry.kind)) {
    return false;
  }
  if (params.scope !== "all" && entry.editionScope !== params.scope) {
    return false;
  }

  if (params.tab === "monsters") {
    if (entry.kind !== "monster") return false;
    const crDef = CR_PRESETS.find((c) => c.id === params.cr);
    if (crDef?.min !== undefined && entry.cr < crDef.min) return false;
    if (crDef?.max !== undefined && entry.cr > crDef.max) return false;
    if (
      params.creatureType !== "all" &&
      entry.creatureType.toLowerCase() !== params.creatureType.toLowerCase()
    ) {
      return false;
    }
    if (params.size !== "all" && entry.size !== params.size) return false;
    const tokStatus = monsterDetail?.tokenStatus ?? entry.tokenStatus;
    if (params.token !== "all" && tokStatus !== params.token) return false;
    if (params.monsterSupport !== "all") {
      const combatStatus: MonsterCombatSupportStatus =
        monsterDetail?.combatSupportStatus ??
        (entry.support === "automated"
          ? "executable"
          : entry.support === "partial"
            ? "partial"
            : "pending");
      if (combatStatus !== params.monsterSupport) return false;
    }
  } else if (params.support !== "all" && entry.support !== params.support) {
    return false;
  }

  const trimmedQ = params.q.trim();
  if (trimmedQ) {
    const foldedQ = foldSearchText(trimmedQ);
    const haystack = foldSearchText(
      [
        entry.id,
        entry.namePt,
        entry.nameEn,
        ...entry.aliases,
        ...entry.tags,
        entry.summaryPt,
        monsterDetail?.creatureTypePt ?? "",
        monsterDetail?.sizeLabelPt ?? "",
        monsterDetail?.tokenLabel ?? "",
      ].join(" "),
    );
    const tokens = foldedQ.split(/\s+/).filter(Boolean);
    if (!tokens.every((tok) => haystack.includes(tok))) return false;
  }

  return true;
}

export function CompendiumExplorer({
  meta,
  initialItems,
  initialTotal,
  oglNoticePt,
}: {
  meta: CompendiumMetaPayload;
  initialItems: CompendiumSearchItem[];
  initialTotal: number;
  oglNoticePt: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Derive URL-backed state so Back/Forward, reload and shareable links stay 100% consistent
  const urlKind = parseKindParam(searchParams.get("kind"));
  const tab = parseTabFromParam(searchParams.get("tab"), searchParams.get("kind"));
  const urlQuery = searchParams.get("q") ?? "";
  const urlEntryId = searchParams.get("entry")?.trim() || null;
  const monsterView = parseMonsterDetailView(searchParams.get("view"));
  const supportFilter = tab === "monsters" ? "all" : parseSupportParam(searchParams.get("support"));
  const monsterSupportFilter =
    tab === "monsters" ? parseMonsterSupportParam(searchParams.get("support")) : "all";
  const scopeFilter = parseScopeParam(searchParams.get("scope"));
  const sort = parseSortParam(searchParams.get("sort"));
  const crPreset = tab === "monsters" ? parseCrParam(searchParams.get("cr")) : "any";
  const rawCreatureType = searchParams.get("creatureType")?.trim() ?? "all";
  const creatureTypeFilter =
    tab === "monsters" &&
    rawCreatureType !== "all" &&
    (!meta.bestiary || meta.bestiary.creatureTypes.includes(rawCreatureType))
      ? rawCreatureType
      : "all";
  const sizeFilter = tab === "monsters" ? parseSizeParam(searchParams.get("size")) : "all";
  const tokenFilter = tab === "monsters" ? parseTokenParam(searchParams.get("token")) : "all";

  // Local interactive state (typing buffer, non-monster subfilters, pagination, mobile sheet)
  const [queryDraft, setQueryDraft] = useState<{ base: string; value: string }>({
    base: urlQuery,
    value: urlQuery,
  });
  const query = queryDraft.base === urlQuery ? queryDraft.value : urlQuery;

  const [spellList, setSpellList] = useState("");
  const [spellLevel, setSpellLevel] = useState<string>("all");
  const [equipSubkind, setEquipSubkind] = useState<CompendiumKind | "all">("all");
  const [magicSubfilter, setMagicSubfilter] = useState("all");
  const [pricePreset, setPricePreset] = useState("any");
  const [pricedOnly, setPricedOnly] = useState(false);
  const [pageState, setPageState] = useState<{ criteriaKey: string; page: number }>({
    criteriaKey: "",
    page: 1,
  });
  const [quickShelf, setQuickShelf] = useState<"none" | "favorites" | "recents">("none");
  const [legendOpen, setLegendOpen] = useState(false);
  const [spellLegendOpen, setSpellLegendOpen] = useState(false);
  const [mobileDetailState, setMobileDetailState] = useState<{
    entryId: string | null;
    open: boolean;
  }>({ entryId: urlEntryId, open: Boolean(urlEntryId) });
  const mobileDetailOpen =
    mobileDetailState.entryId === urlEntryId ? mobileDetailState.open : Boolean(urlEntryId);

  const lastSelectedByTabRef = useRef<Partial<Record<CompendiumTabId, SavedTabSelection>>>({});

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

  // Build URL preserving all active navigation/filter state
  const buildUrl = useCallback(
    (patch: UrlStatePatch): string => {
      const nextTab = patch.tab ?? tab;
      const nextQ = patch.q !== undefined ? patch.q : urlQuery;
      const nextEntry = patch.entry !== undefined ? patch.entry : urlEntryId;
      const nextKind =
        patch.kind !== undefined ? patch.kind : nextEntry ? (urlKind ?? null) : null;
      const nextView = patch.view !== undefined ? patch.view : monsterView;
      const nextScope = patch.scope !== undefined ? patch.scope : scopeFilter;
      const nextSort = patch.sort !== undefined ? patch.sort : sort;
      const nextCr = nextTab === "monsters" ? (patch.cr !== undefined ? patch.cr : crPreset) : "any";
      const nextCreatureType =
        nextTab === "monsters"
          ? (patch.creatureType !== undefined ? patch.creatureType : creatureTypeFilter)
          : "all";
      const nextSize =
        nextTab === "monsters" ? (patch.size !== undefined ? patch.size : sizeFilter) : "all";
      const nextToken =
        nextTab === "monsters" ? (patch.token !== undefined ? patch.token : tokenFilter) : "all";

      let nextSupport: string = "all";
      if (patch.support !== undefined) {
        nextSupport = patch.support;
      } else if (nextTab === "monsters") {
        nextSupport = monsterSupportFilter;
      } else {
        nextSupport = supportFilter;
      }

      const sp = new URLSearchParams();
      if (nextTab !== "all" || (nextEntry && nextKind)) sp.set("tab", nextTab);
      if (nextQ.trim()) sp.set("q", nextQ.trim());
      if (nextEntry) {
        if (nextKind) sp.set("kind", nextKind);
        sp.set("entry", nextEntry);
        if (nextKind === "monster" && nextView && nextView !== "sheet") {
          sp.set("view", nextView);
        }
      }
      if (nextSupport !== "all") sp.set("support", nextSupport);
      if (nextScope !== "all") sp.set("scope", nextScope);
      if (nextSort !== "relevance") sp.set("sort", nextSort);
      if (nextTab === "monsters") {
        if (nextCr !== "any") sp.set("cr", nextCr);
        if (nextCreatureType !== "all") sp.set("creatureType", nextCreatureType);
        if (nextSize !== "all") sp.set("size", nextSize);
        if (nextToken !== "all") sp.set("token", nextToken);
      }

      const qs = sp.toString();
      return qs ? `/compendio?${qs}` : "/compendio";
    },
    [
      tab,
      urlQuery,
      urlEntryId,
      urlKind,
      monsterView,
      scopeFilter,
      sort,
      crPreset,
      creatureTypeFilter,
      sizeFilter,
      tokenFilter,
      monsterSupportFilter,
      supportFilter,
    ],
  );

  // Criteria key (excludes page) so any filter/search/tab change resets page back to 1
  const criteriaObject = useMemo(() => {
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
      ...(urlQuery.trim() ? { q: urlQuery.trim() } : {}),
      ...(kinds ? { kinds } : {}),
      ...(categories ? { categories } : {}),
      ...(scopeFilter !== "all" ? { editionScopes: [scopeFilter] } : {}),
      ...(tab !== "monsters" && supportFilter !== "all" ? { support: [supportFilter] } : {}),
      ...((tab === "equipment" || tab === "magic") && pricedOnly ? { pricedOnly: true } : {}),
      ...((tab === "equipment" || tab === "magic") && price?.maxCp !== undefined
        ? { maxPriceCp: price.maxCp }
        : {}),
      ...(tab === "spells" && spellList ? { spellList } : {}),
      ...(tab === "spells" && spellLevel !== "all" ? { spellLevel: Number(spellLevel) } : {}),
      ...(tab === "monsters" && cr?.min !== undefined ? { minCr: cr.min } : {}),
      ...(tab === "monsters" && cr?.max !== undefined ? { maxCr: cr.max } : {}),
      ...(tab === "monsters" && creatureTypeFilter !== "all"
        ? { creatureTypes: [creatureTypeFilter] }
        : {}),
      ...(tab === "monsters" && sizeFilter !== "all" ? { sizes: [sizeFilter] } : {}),
      ...(tab === "monsters" && tokenFilter !== "all" ? { tokenStatuses: [tokenFilter] } : {}),
      ...(tab === "monsters" && monsterSupportFilter !== "all"
        ? { combatSupport: [monsterSupportFilter] }
        : {}),
      sort,
    };
  }, [
    tab,
    urlQuery,
    equipSubkind,
    magicSubfilter,
    pricePreset,
    pricedOnly,
    crPreset,
    creatureTypeFilter,
    sizeFilter,
    tokenFilter,
    monsterSupportFilter,
    scopeFilter,
    supportFilter,
    spellList,
    spellLevel,
    sort,
  ]);

  const criteriaKey = useMemo(() => JSON.stringify(criteriaObject), [criteriaObject]);
  const page = pageState.criteriaKey === criteriaKey ? pageState.page : 1;

  const effectiveFilter = useMemo(
    () => ({
      ...criteriaObject,
      page,
      pageSize: PAGE_SIZE,
    }),
    [criteriaObject, page],
  );

  const filterKey = useMemo(() => JSON.stringify(effectiveFilter), [effectiveFilter]);

  const [listState, setListState] = useState<{
    key: string;
    items: CompendiumSearchItem[];
    total: number;
    error: string | null;
  }>({
    key: DEFAULT_FILTER_KEY,
    items: initialItems,
    total: initialTotal,
    error: null,
  });

  const loadingList = listState.key !== filterKey;
  const visibleItems = loadingList ? [] : listState.items;
  const visibleTotal = loadingList ? 0 : listState.total;

  // Fallback selection when URL has no explicit `entry` (uses first item of current filtered list)
  const [autoSelectedState, setAutoSelectedState] = useState<{
    filterKey: string;
    ref: { id: string; kind?: CompendiumKind } | null;
  }>(() => ({
    filterKey: DEFAULT_FILTER_KEY,
    ref:
      !urlEntryId && filterKey === DEFAULT_FILTER_KEY && initialItems[0]
        ? { id: initialItems[0].id, kind: initialItems[0].kind }
        : null,
  }));

  const selectedRef: { id: string; kind?: CompendiumKind } | null = useMemo(() => {
    if (urlEntryId) {
      return { id: urlEntryId, kind: urlKind ?? (tab === "monsters" ? "monster" : undefined) };
    }
    if (autoSelectedState.filterKey === filterKey) {
      return autoSelectedState.ref;
    }
    return null;
  }, [urlEntryId, urlKind, tab, autoSelectedState, filterKey]);

  const [detailState, setDetailState] = useState<{
    key: string | null;
    data: CompendiumEntryApiResponse | null;
    error: string | null;
  }>({ key: null, data: null, error: null });

  const detailKey = selectedRef ? `${selectedRef.kind ?? "*"}::${selectedRef.id}` : null;
  const cachedDetail = selectedRef
    ? getCachedCompendiumEntry(selectedRef.id, selectedRef.kind)
    : null;
  const resolvedDetail = cachedDetail ?? (detailState.key === detailKey ? detailState.data : null);
  const resolvedDetailError = detailState.key === detailKey ? detailState.error : null;
  const loadingDetail = Boolean(detailKey && !cachedDetail && detailState.key !== detailKey);

  // Sync typing draft -> URL `q` param (debounced) without cluttering history
  useEffect(() => {
    if (query === urlQuery) return;
    const timer = window.setTimeout(() => {
      const keepEntry = detailMatchesFilters(resolvedDetail, {
        tab,
        q: query,
        scope: scopeFilter,
        support: supportFilter,
        monsterSupport: monsterSupportFilter,
        cr: crPreset,
        creatureType: creatureTypeFilter,
        size: sizeFilter,
        token: tokenFilter,
      });
      const url = buildUrl({
        q: query,
        ...(keepEntry ? {} : { entry: null, kind: null, view: null }),
      });
      router.replace(url, { scroll: false });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [
    query,
    urlQuery,
    resolvedDetail,
    tab,
    scopeFilter,
    supportFilter,
    monsterSupportFilter,
    crPreset,
    creatureTypeFilter,
    sizeFilter,
    tokenFilter,
    buildUrl,
    router,
  ]);

  // Fetch paginated list whenever filterKey diverges from loaded listState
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
        if (!urlEntryId) {
          setAutoSelectedState({
            filterKey,
            ref: res.items[0] ? { id: res.items[0].id, kind: res.items[0].kind } : null,
          });
        } else if (res.total === 0) {
          setAutoSelectedState({ filterKey, ref: null });
        }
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
  }, [effectiveFilter, filterKey, listState.key, urlEntryId]);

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
        lastSelectedByTabRef.current[tab] = {
          id: data.entry.id,
          kind: data.entry.kind,
          view: data.entry.kind === "monster" ? monsterView : undefined,
        };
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
  }, [selectedRef, detailKey, tab, monsterView]);

  // Close mobile detail modal on Escape
  useEffect(() => {
    if (!mobileDetailOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileDetailState({ entryId: urlEntryId, open: false });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileDetailOpen, urlEntryId]);

  // Navigation helpers
  const selectEntry = useCallback(
    (id: string, kind?: CompendiumKind, openMobile = true) => {
      const nextKind = kind ?? (tab === "monsters" ? "monster" : undefined);
      const nextView: MonsterDetailViewTab | null =
        nextKind === "monster" ? monsterView : null;
      lastSelectedByTabRef.current[tab] = {
        id,
        kind: nextKind,
        view: nextView ?? undefined,
      };
      setMobileDetailState({ entryId: id, open: openMobile });
      router.push(buildUrl({ entry: id, kind: nextKind ?? null, view: nextView }), {
        scroll: false,
      });
    },
    [tab, monsterView, buildUrl, router],
  );

  const handleMonsterViewChange = useCallback(
    (nextView: MonsterDetailViewTab) => {
      const activeId = resolvedDetail?.entry.id ?? selectedRef?.id ?? null;
      if (!activeId) return;
      lastSelectedByTabRef.current[tab] = {
        id: activeId,
        kind: "monster",
        view: nextView,
      };
      router.push(
        buildUrl({
          entry: activeId,
          kind: "monster",
          view: nextView,
        }),
        { scroll: false },
      );
    },
    [resolvedDetail, selectedRef, tab, buildUrl, router],
  );

  function switchTab(nextTab: CompendiumTabId) {
    if (selectedRef) {
      lastSelectedByTabRef.current[tab] = {
        id: resolvedDetail?.entry.id ?? selectedRef.id,
        kind: resolvedDetail?.entry.kind ?? selectedRef.kind,
        view: (resolvedDetail?.entry.kind ?? selectedRef.kind) === "monster" ? monsterView : undefined,
      };
    }
    setQuickShelf("none");
    if (nextTab !== "equipment") setEquipSubkind("all");
    if (nextTab !== "magic") setMagicSubfilter("all");
    if (nextTab !== "spells") {
      setSpellList("");
      setSpellLevel("all");
    }

    const keepQueryAcrossTabs = tab === "all" || nextTab === "all";
    const nextQ = keepQueryAcrossTabs ? urlQuery : "";
    if (!keepQueryAcrossTabs) {
      setQueryDraft({ base: "", value: "" });
    }

    const restored = !nextQ.trim() ? lastSelectedByTabRef.current[nextTab] : undefined;
    const nextEntry = restored?.id ?? null;
    const nextKind = restored?.kind ?? null;
    const nextView = nextKind === "monster" ? (restored?.view ?? "sheet") : null;
    setMobileDetailState({ entryId: nextEntry, open: false });

    router.push(
      buildUrl({
        tab: nextTab,
        q: nextQ,
        entry: nextEntry,
        kind: nextKind,
        view: nextView,
        support: "all",
        cr: "any",
        creatureType: "all",
        size: "all",
        token: "all",
      }),
      { scroll: false },
    );
  }

  function applyFilterPatch(patch: UrlStatePatch) {
    const nextTab = patch.tab ?? tab;
    const nextQ = patch.q !== undefined ? patch.q : urlQuery;
    const nextScope = patch.scope !== undefined ? patch.scope : scopeFilter;
    const nextCr = nextTab === "monsters" ? (patch.cr !== undefined ? patch.cr : crPreset) : "any";
    const nextCreatureType =
      nextTab === "monsters"
        ? (patch.creatureType !== undefined ? patch.creatureType : creatureTypeFilter)
        : "all";
    const nextSize =
      nextTab === "monsters" ? (patch.size !== undefined ? patch.size : sizeFilter) : "all";
    const nextToken =
      nextTab === "monsters" ? (patch.token !== undefined ? patch.token : tokenFilter) : "all";
    const nextSupport =
      nextTab !== "monsters"
        ? ((patch.support as SupportLevel | "all" | undefined) ?? supportFilter)
        : "all";
    const nextMonsterSupport =
      nextTab === "monsters"
        ? ((patch.support as MonsterCombatSupportStatus | "all" | undefined) ?? monsterSupportFilter)
        : "all";

    const keepCurrent = detailMatchesFilters(resolvedDetail, {
      tab: nextTab,
      q: nextQ,
      scope: nextScope,
      support: nextSupport,
      monsterSupport: nextMonsterSupport,
      cr: nextCr,
      creatureType: nextCreatureType,
      size: nextSize,
      token: nextToken,
    });

    router.replace(
      buildUrl({
        ...patch,
        ...(keepCurrent ? {} : { entry: null, kind: null, view: null }),
      }),
      { scroll: false },
    );
  }

  function resetFilters() {
    setQueryDraft({ base: "", value: "" });
    setSpellList("");
    setSpellLevel("all");
    setEquipSubkind("all");
    setMagicSubfilter("all");
    setPricePreset("any");
    setPricedOnly(false);
    setQuickShelf("none");
    setPageState({ criteriaKey: "", page: 1 });
    router.replace(
      buildUrl({
        q: "",
        support: "all",
        scope: "all",
        sort: "relevance",
        cr: "any",
        creatureType: "all",
        size: "all",
        token: "all",
        entry: null,
        kind: null,
        view: null,
      }),
      { scroll: false },
    );
  }

  const hasActiveFilters = Boolean(
    query.trim() ||
      supportFilter !== "all" ||
      monsterSupportFilter !== "all" ||
      scopeFilter !== "all" ||
      spellList ||
      spellLevel !== "all" ||
      equipSubkind !== "all" ||
      magicSubfilter !== "all" ||
      pricePreset !== "any" ||
      pricedOnly ||
      crPreset !== "any" ||
      creatureTypeFilter !== "all" ||
      sizeFilter !== "all" ||
      tokenFilter !== "all" ||
      sort !== "relevance",
  );

  const listError = listState.error;
  const totalPages = Math.max(1, Math.ceil(visibleTotal / PAGE_SIZE));
  const emptyResults = !loadingList && quickShelf === "none" && visibleItems.length === 0;
  const effectiveDetail = emptyResults ? null : resolvedDetail;
  const isSelectedFavorite = effectiveDetail
    ? favorites.some((fav) => fav.id === effectiveDetail.entry.id)
    : false;

  const bestiaryMeta = meta.bestiary;
  const activeEntryId = effectiveDetail?.entry.id ?? selectedRef?.id ?? null;

  return (
    <main className="mx-auto max-w-[1600px] px-4 py-4 sm:px-6 sm:py-5">
      {/* Compact functional header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-[#d4a054]">
              Compêndio SRD 3.5
            </h1>
            <span className="text-xs text-[#9b866e]">
              {tab === "monsters" && bestiaryMeta
                ? `${bestiaryMeta.total.toLocaleString("pt-BR")} criaturas · ${bestiaryMeta.countsByToken.unique} modelos próprios · ${bestiaryMeta.countsByToken.generic} genéricos`
                : `${meta.totalEntries.toLocaleString("pt-BR")} verbetes abertos · ${meta.countsBySupport.automated} automáticos · ${meta.countsBySupport.partial} parciais`}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[#b9a48a]">
            Biblioteca única de regras, magias, itens, classes e bestiário 3D em português e inglês.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-pressed={quickShelf === "favorites"}
            onClick={() => setQuickShelf((cur) => (cur === "favorites" ? "none" : "favorites"))}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054] ${
              quickShelf === "favorites"
                ? "border-[#d4a054] bg-[#3a2814] text-[#f5cf82]"
                : "border-[#3a2a1c] bg-[#18110c] text-[#b9a48a] hover:border-[#d4a054] hover:text-[#f3e6d0]"
            }`}
          >
            ★ Favoritos ({favorites.length})
          </button>
          <button
            type="button"
            aria-pressed={quickShelf === "recents"}
            onClick={() => setQuickShelf((cur) => (cur === "recents" ? "none" : "recents"))}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054] ${
              quickShelf === "recents"
                ? "border-[#d4a054] bg-[#3a2814] text-[#f5cf82]"
                : "border-[#3a2a1c] bg-[#18110c] text-[#b9a48a] hover:border-[#d4a054] hover:text-[#f3e6d0]"
            }`}
          >
            Recentes ({recents.length})
          </button>
        </div>
      </div>

      {/* Category navigation: sleek horizontal strip without bulky wrapped chip wall */}
      <nav
        aria-label="Domínios do Compêndio"
        className="mt-3 border-b border-[#3a2a1c]"
      >
        <div
          role="tablist"
          aria-label="Domínios do Compêndio"
          className="no-scrollbar flex items-center gap-1 overflow-x-auto pb-0"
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
                className={`relative shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054] ${
                  active
                    ? "border-[#c45c26] text-[#f5cf82]"
                    : "border-transparent text-[#b9a48a] hover:border-[#5a4228] hover:text-[#f3e6d0]"
                }`}
              >
                {t.label}{" "}
                <span className={active ? "text-[#d4a054]" : "text-[#7a6855]"}>({count})</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Sticky compact search & contextual filters */}
      <section
        aria-label="Filtros do Compêndio"
        className="mt-3 -mx-4 border-y border-[#3a2a1c] bg-[#140f0c]/95 px-4 py-2.5 backdrop-blur-sm sm:mx-0 sm:rounded-2xl sm:border sm:px-3.5 md:sticky md:top-0 md:z-20"
      >
        <div className="grid grid-cols-2 gap-2 md:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
          <div className="relative col-span-2 md:col-span-1">
            <input
              id="compendium-search"
              name="q"
              type="search"
              aria-label="Buscar no Compêndio"
              placeholder={
                tab === "monsters"
                  ? "Buscar criatura por nome PT/EN ou ID (ex.: Dragão Vermelho, Cão Infernal, Vrock, Goblin...)"
                  : "Buscar em PT ou EN (ex.: Bola de Fogo, Manto do Carisma, Teurgo Místico, Mithral...)"
              }
              value={query}
              onChange={(e) => {
                setQueryDraft({ base: urlQuery, value: e.target.value });
                setQuickShelf("none");
              }}
              className="w-full rounded-xl border border-[#3a2a1c] bg-[#1a120d] px-3 py-1.5 text-sm text-[#f3e6d0] placeholder:text-[#7a6855] focus:border-[#d4a054] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
            />
          </div>

          {tab === "monsters" ? (
            <select
              id="bestiary-support"
              name="support"
              aria-label="Filtrar por suporte de combate"
              value={monsterSupportFilter}
              onChange={(e) =>
                applyFilterPatch({
                  support: e.target.value as MonsterCombatSupportStatus | "all",
                })
              }
              className="rounded-xl border border-[#3a2a1c] bg-[#1a120d] px-2.5 py-1.5 text-xs text-[#f3e6d0] focus:border-[#d4a054] focus:outline-none"
            >
              <option value="all">Suporte: todos</option>
              <option value="executable">
                Automático{bestiaryMeta ? ` (${bestiaryMeta.countsByCombatSupport.executable})` : ""}
              </option>
              <option value="partial">
                Parcial{bestiaryMeta ? ` (${bestiaryMeta.countsByCombatSupport.partial})` : ""}
              </option>
              <option value="pending">
                Básico + Mestre{bestiaryMeta ? ` (${bestiaryMeta.countsByCombatSupport.pending})` : ""}
              </option>
            </select>
          ) : (
            <select
              id="compendium-support"
              name="support"
              aria-label="Filtrar por suporte"
              value={supportFilter}
              onChange={(e) =>
                applyFilterPatch({ support: e.target.value as SupportLevel | "all" })
              }
              className="rounded-xl border border-[#3a2a1c] bg-[#1a120d] px-2.5 py-1.5 text-xs text-[#f3e6d0] focus:border-[#d4a054] focus:outline-none"
            >
              <option value="all">Suporte: todos</option>
              <option value="automated">Automático</option>
              <option value="partial">Parcial</option>
              <option value="manual">Manual / Mestre</option>
              <option value="reference">Consulta</option>
            </select>
          )}

          <select
            id="compendium-scope"
            name="scope"
            aria-label="Filtrar por escopo"
            value={scopeFilter}
            onChange={(e) => applyFilterPatch({ scope: e.target.value as EditionScope | "all" })}
            className="rounded-xl border border-[#3a2a1c] bg-[#1a120d] px-2.5 py-1.5 text-xs text-[#f3e6d0] focus:border-[#d4a054] focus:outline-none"
          >
            <option value="all">Escopo: todos</option>
            <option value="core">SRD 3.5 Core</option>
            <option value="epic">Épico</option>
            <option value="psionic">Psiônico</option>
            <option value="dvinte-variant">Variante DVinte</option>
          </select>

          <select
            id="compendium-sort"
            name="sort"
            aria-label="Ordenar resultados"
            value={sort}
            onChange={(e) => applyFilterPatch({ sort: e.target.value as CompendiumSortOption })}
            className="col-span-2 rounded-xl border border-[#3a2a1c] bg-[#1a120d] px-2.5 py-1.5 text-xs text-[#f3e6d0] focus:border-[#d4a054] focus:outline-none md:col-span-1"
          >
            <option value="relevance">Ordenar: Relevância</option>
            <option value="name">Nome (A–Z)</option>
            {tab !== "monsters" && <option value="price-asc">Menor preço</option>}
            {tab !== "monsters" && <option value="price-desc">Maior preço</option>}
            <option value="cr-asc">Menor ND</option>
            <option value="cr-desc">Maior ND</option>
          </select>
        </div>

        {/* Bestiário combined filters strip (applied before pagination over entire catalog) */}
        {tab === "monsters" && (
          <div className="mt-2 grid grid-cols-2 items-center gap-2 border-t border-[#2a1f16] pt-2 sm:flex sm:flex-wrap">
            <select
              id="bestiary-cr"
              name="cr"
              aria-label="Filtrar por ND"
              value={crPreset}
              onChange={(e) => applyFilterPatch({ cr: e.target.value })}
              className="rounded-lg border border-[#3a2a1c] bg-[#1a120d] px-2.5 py-1 text-xs text-[#f3e6d0] focus:border-[#d4a054] focus:outline-none"
            >
              {CR_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>

            <select
              id="bestiary-type"
              name="creatureType"
              aria-label="Filtrar por tipo de criatura"
              value={creatureTypeFilter}
              onChange={(e) => applyFilterPatch({ creatureType: e.target.value })}
              className="rounded-lg border border-[#3a2a1c] bg-[#1a120d] px-2.5 py-1 text-xs text-[#f3e6d0] focus:border-[#d4a054] focus:outline-none"
            >
              <option value="all">Todos os tipos</option>
              {(bestiaryMeta?.creatureTypes ?? []).map((typeKey) => (
                <option key={typeKey} value={typeKey}>
                  {formatCreatureTypePt(typeKey)}
                </option>
              ))}
            </select>

            <select
              id="bestiary-size"
              name="size"
              aria-label="Filtrar por tamanho"
              value={sizeFilter}
              onChange={(e) => applyFilterPatch({ size: e.target.value as Size | "all" })}
              className="rounded-lg border border-[#3a2a1c] bg-[#1a120d] px-2.5 py-1 text-xs text-[#f3e6d0] focus:border-[#d4a054] focus:outline-none"
            >
              <option value="all">Todos os tamanhos</option>
              {(bestiaryMeta?.sizes ?? MONSTER_SIZE_ORDER).map((sz) => (
                <option key={sz} value={sz}>
                  {SIZE_LABEL_PT[sz] ?? sz}
                </option>
              ))}
            </select>

            <select
              id="bestiary-token"
              name="tokenStatus"
              aria-label="Filtrar por modelo 3D"
              value={tokenFilter}
              onChange={(e) =>
                applyFilterPatch({ token: e.target.value as MonsterTokenStatus | "all" })
              }
              className="rounded-lg border border-[#3a2a1c] bg-[#1a120d] px-2.5 py-1 text-xs text-[#f3e6d0] focus:border-[#d4a054] focus:outline-none"
            >
              <option value="all">Qualquer modelo 3D</option>
              <option value="unique">
                Modelo próprio animado
                {bestiaryMeta ? ` (${bestiaryMeta.countsByToken.unique})` : ""}
              </option>
              <option value="generic">
                Modelo genérico
                {bestiaryMeta ? ` (${bestiaryMeta.countsByToken.generic})` : ""}
              </option>
              <option value="missing">
                Sem modelo
                {bestiaryMeta ? ` (${bestiaryMeta.countsByToken.missing})` : ""}
              </option>
            </select>

            <button
              type="button"
              aria-expanded={legendOpen}
              onClick={() => setLegendOpen((open) => !open)}
              className="col-span-2 rounded-lg border border-[#3a2a1c] bg-[#1a120d] px-2.5 py-1 text-[11px] text-[#b9a48a] hover:border-[#d4a054] hover:text-[#f3e6d0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054] sm:col-span-1 sm:ml-auto"
            >
              {legendOpen ? "Ocultar legenda" : "Legenda de suporte e 3D"}
            </button>
          </div>
        )}

        {legendOpen && tab === "monsters" && (
          <div className="mt-2 grid gap-2 rounded-xl border border-[#3a2a1c] bg-[#18110c] p-2.5 text-[11px] leading-4 text-[#cbb69a] md:grid-cols-2">
            <div>
              <strong className="text-[#d4a054]">Suporte de combate:</strong>{" "}
              <span className="text-emerald-200">Automático</span> (ataques e habilidades no motor) ·{" "}
              <span className="text-amber-200">Parcial</span> (parte no motor, parte com o Mestre) ·{" "}
              <span className="text-sky-200">Básico + Mestre</span> (PV/CA/ataques básicos ativos;
              habilidades especiais adjudicadas na mesa).
            </div>
            <div>
              <strong className="text-[#d4a054]">Apresentação 3D (independente das regras):</strong>{" "}
              <span className="text-[#f5cf82]">Modelo próprio animado</span> (GLB dedicado) ·{" "}
              <span className="text-[#cbb69a]">Modelo genérico</span> (esqueleto KayKit na escala da
              ficha) · <span className="text-[#9b866e]">Sem modelo</span> (peão tático).
            </div>
          </div>
        )}

        {/* Non-monster contextual subfilters (preserved intact) */}
        {tab === "spells" && (
          <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-[#2a1f16] pt-2">
            <select
              id="spells-list"
              name="spellList"
              aria-label="Lista de magia ou domínio"
              value={spellList}
              onChange={(e) => setSpellList(e.target.value)}
              className="rounded-lg border border-[#3a2a1c] bg-[#1a120d] px-2.5 py-1 text-xs text-[#f3e6d0]"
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
                onClick={() => setSpellLevel("all")}
                className={`rounded-lg border px-2 py-0.5 text-xs ${
                  spellLevel === "all"
                    ? "border-[#d4a054] bg-[#362414] text-[#f5cf82]"
                    : "border-[#3a2a1c] bg-[#1a120d] text-[#b9a48a]"
                }`}
              >
                Todos
              </button>
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setSpellLevel(String(lvl))}
                  className={`rounded-lg border px-2 py-0.5 text-xs ${
                    spellLevel === String(lvl)
                      ? "border-[#d4a054] bg-[#362414] text-[#f5cf82]"
                      : "border-[#3a2a1c] bg-[#1a120d] text-[#b9a48a]"
                  }`}
                >
                  {lvl}º
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-expanded={spellLegendOpen}
              onClick={() => setSpellLegendOpen((open) => !open)}
              className="rounded-lg border border-[#3a2a1c] bg-[#1a120d] px-2.5 py-1 text-[11px] text-[#b9a48a] hover:border-[#d4a054] hover:text-[#f3e6d0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054] sm:ml-auto"
            >
              {spellLegendOpen ? "Ocultar legenda de suporte" : "Legenda de suporte"}
            </button>
          </div>
        )}

        {spellLegendOpen && tab === "spells" && (
          <SpellCapabilityLegend className="mt-2" />
        )}

        {tab === "equipment" && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-[#2a1f16] pt-2">
            <button
              type="button"
              onClick={() => setEquipSubkind("all")}
              className={`rounded-full border px-2.5 py-0.5 text-xs ${
                equipSubkind === "all"
                  ? "border-[#d4a054] bg-[#362414] text-[#f5cf82]"
                  : "border-[#3a2a1c] bg-[#1a120d] text-[#b9a48a]"
              }`}
            >
              Todos
            </button>
            {EQUIPMENT_SUBKINDS.map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => setEquipSubkind(sub.id)}
                className={`rounded-full border px-2.5 py-0.5 text-xs ${
                  equipSubkind === sub.id
                    ? "border-[#d4a054] bg-[#362414] text-[#f5cf82]"
                    : "border-[#3a2a1c] bg-[#1a120d] text-[#b9a48a]"
                }`}
              >
                {sub.label}
              </button>
            ))}
            <select
              id="equipment-price"
              name="pricePreset"
              aria-label="Preço máximo"
              value={pricePreset}
              onChange={(e) => setPricePreset(e.target.value)}
              className="ml-auto rounded-lg border border-[#3a2a1c] bg-[#1a120d] px-2.5 py-1 text-xs text-[#f3e6d0]"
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
          <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-[#2a1f16] pt-2">
            <div className="flex flex-wrap gap-1">
              {MAGIC_SUBFILTERS.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setMagicSubfilter(sub.id)}
                  className={`rounded-full border px-2.5 py-0.5 text-xs ${
                    magicSubfilter === sub.id
                      ? "border-[#d4a054] bg-[#362414] text-[#f5cf82]"
                      : "border-[#3a2a1c] bg-[#1a120d] text-[#b9a48a]"
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                id="magic-price"
                name="magicPricePreset"
                aria-label="Preço máximo mágico"
                value={pricePreset}
                onChange={(e) => setPricePreset(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#1a120d] px-2.5 py-1 text-xs text-[#f3e6d0]"
              >
                {PRICE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1.5 text-xs text-[#b9a48a]">
                <input
                  id="magic-priced-only"
                  name="pricedOnly"
                  type="checkbox"
                  checked={pricedOnly}
                  onChange={(e) => setPricedOnly(e.target.checked)}
                />
                Somente comercializáveis
              </label>
            </div>
          </div>
        )}
      </section>

      {/* Master-detail split: ~33% left list / ~67% right detail on desktop */}
      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(300px,33%)_minmax(0,1fr)]">
        {/* Left: paginated results or favorites/recents shelf */}
        <section aria-label="Lista de resultados" className="grid min-w-0 content-start gap-2.5">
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
                    ? "Você ainda não favoritou nenhum verbete. Use o botão ★ Favoritar em qualquer item, magia ou criatura."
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
                          activeEntryId === ref.id
                            ? "border-[#c45c26] bg-[#2a1c14]"
                            : "border-[#3a2a1c] bg-[#140f0c] hover:border-[#d4a054]"
                        }`}
                      >
                        <span className="truncate font-medium text-[#f3e6d0]">{ref.namePt}</span>
                        <span className="shrink-0 text-[11px] text-[#9b866e]">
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
                    : tab === "monsters" && bestiaryMeta
                      ? `${visibleTotal.toLocaleString("pt-BR")} de ${bestiaryMeta.total.toLocaleString("pt-BR")} criaturas · pág. ${page}/${totalPages}`
                      : `${visibleTotal.toLocaleString("pt-BR")} resultado${visibleTotal === 1 ? "" : "s"} · pág. ${page}/${totalPages}`}
                </span>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="font-medium text-[#d4a054] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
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

              {loadingList ? (
                <div className="rounded-2xl border border-[#3a2a1c] bg-[#18110c] p-6 text-center text-xs text-[#9b866e]">
                  Carregando resultados...
                </div>
              ) : visibleItems.length === 0 ? (
                <div className="rounded-2xl border border-[#3a2a1c] bg-[#18110c] p-6 text-center">
                  <p className="text-sm text-[#b9a48a]">
                    Nenhum verbete encontrado para essa combinação de filtros.
                  </p>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="mt-3 rounded-lg border border-[#d4a054]/60 bg-[#2a1d12] px-3 py-1.5 text-xs font-medium text-[#f5cf82] hover:bg-[#3a2818]"
                    >
                      Limpar filtros
                    </button>
                  )}
                </div>
              ) : (
                <ul className="grid gap-1.5">
                  {visibleItems.map((item) => {
                    const active = activeEntryId === item.id;
                    const supportMeta = SUPPORT_LEVEL_PT[item.support];
                    const scopeMeta = EDITION_SCOPE_PT[item.editionScope];
                    const mMeta = item.kind === "monster" ? item.monsterMeta : undefined;

                    if (item.kind === "monster" && mMeta) {
                      const tokenInfo = MONSTER_TOKEN_STATUS_PT[mMeta.tokenStatus];
                      const supportInfo = MONSTER_COMBAT_SUPPORT_PT[mMeta.combatSupportStatus];
                      return (
                        <li key={`${item.kind}:${item.id}`}>
                          <button
                            type="button"
                            aria-current={active ? "true" : undefined}
                            onClick={() => selectEntry(item.id, item.kind)}
                            className={`w-full rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054] ${
                              active
                                ? "border-[#c45c26] bg-[#2a1c14]"
                                : "border-[#3a2a1c] bg-[#18110c] hover:border-[#6a4f34]"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="truncate text-sm font-medium text-[#f3e6d0]">
                                {item.namePt}
                              </span>{" "}
                              <span className="shrink-0 rounded-md border border-[#4a3522] bg-[#140f0c] px-1.5 py-0.5 text-[11px] font-semibold text-[#f0c36a]">
                                ND {item.cr !== undefined ? formatCrPt(item.cr) : "—"}
                              </span>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#9b866e]">
                              <span>{mMeta.creatureTypePt}</span>
                              <span>·</span>
                              <span>
                                {mMeta.sizeLabelPt} ({mMeta.gridSquares}×{mMeta.gridSquares})
                              </span>
                              {item.editionScope !== "core" && (
                                <span
                                  className={`rounded-full border px-1.5 py-0 text-[10px] ${scopeMeta.style}`}
                                >
                                  {scopeMeta.label}
                                </span>
                              )}
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded-full border px-2 py-0 text-[10px] font-medium ${tokenInfo.style}`}
                              >
                                {tokenInfo.shortLabel}
                              </span>
                              <span
                                className={`rounded-full border px-2 py-0 text-[10px] font-medium ${supportInfo.style}`}
                              >
                                {supportInfo.shortLabel}
                              </span>
                            </div>
                          </button>
                        </li>
                      );
                    }

                    return (
                      <li key={`${item.kind}:${item.id}`}>
                        <button
                          type="button"
                          aria-current={active ? "true" : undefined}
                          onClick={() => selectEntry(item.id, item.kind)}
                          className={`w-full rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054] ${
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
                            {item.kind !== "spell" && (
                              <span
                                className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${SUPPORT_BADGE_STYLE[item.support]}`}
                              >
                                {supportMeta?.label ?? item.support}
                              </span>
                            )}
                          </div>
                          {item.kind === "spell" && (
                            <div className="mt-1.5 flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
                              <SpellCapabilityBadge
                                spellId={item.id}
                                snapshotSupport={item.support}
                                surface="compendium"
                                compact
                              />
                            </div>
                          )}
                          <p className="mt-1 line-clamp-2 text-xs text-[#b9a48a]">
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
                  className="flex items-center justify-between gap-2 pt-1"
                >
                  <button
                    type="button"
                    disabled={page <= 1 || loadingList}
                    onClick={() =>
                      setPageState({ criteriaKey, page: Math.max(1, page - 1) })
                    }
                    className="rounded-lg border border-[#3a2a1c] bg-[#18110c] px-3 py-1.5 text-xs text-[#f3e6d0] transition-colors hover:border-[#6a4c2e] disabled:opacity-40"
                  >
                    ← Anterior
                  </button>
                  <span className="text-xs text-[#9b866e]">
                    Página {page} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page >= totalPages || loadingList}
                    onClick={() =>
                      setPageState({ criteriaKey, page: Math.min(totalPages, page + 1) })
                    }
                    className="rounded-lg border border-[#3a2a1c] bg-[#18110c] px-3 py-1.5 text-xs text-[#f3e6d0] transition-colors hover:border-[#6a4c2e] disabled:opacity-40"
                  >
                    Próxima →
                  </button>
                </nav>
              )}
            </>
          )}
        </section>

        {/* Right: wide sticky detail panel (desktop) + full-screen sheet (mobile) */}
        <section
          aria-label="Detalhes do verbete"
          className={`min-w-0 ${
            mobileDetailOpen
              ? "fixed inset-0 z-50 overflow-y-auto bg-[#140f0c] p-3 sm:p-4 lg:static lg:z-auto lg:overflow-visible lg:bg-transparent lg:p-0"
              : "hidden lg:block"
          }`}
        >
          <div className="compendium-scroll rounded-2xl border border-[#3a2a1c] bg-[#18110c] p-4 sm:p-5 lg:sticky lg:top-[8.5rem] lg:max-h-[calc(100vh-9.5rem)] lg:overflow-y-auto">
            {mobileDetailOpen && (
              <div className="mb-3 flex items-center justify-between border-b border-[#2a1f16] pb-2.5 lg:hidden">
                <button
                  type="button"
                  onClick={() => {
                    setMobileDetailState({ entryId: urlEntryId, open: false });
                    if (monsterView === "token") {
                      router.replace(buildUrl({ view: "sheet" }), { scroll: false });
                    }
                  }}
                  className="rounded-lg border border-[#4a3522] bg-[#140f0c] px-3 py-1.5 text-xs font-medium text-[#d4a054] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
                >
                  ← Voltar à lista
                </button>
                <span className="text-[11px] text-[#9b866e]">Compêndio SRD 3.5</span>
              </div>
            )}
            {emptyResults ? (
              <div className="py-12 text-center">
                <p className="text-sm font-medium text-[#f3e6d0]">
                  Nenhum resultado para exibir
                </p>
                <p className="mt-1 text-xs text-[#9b866e]">
                  Ajuste ou limpe os filtros ativos para consultar criaturas, magias e regras.
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="mt-3 rounded-lg border border-[#d4a054]/60 bg-[#2a1d12] px-3 py-1.5 text-xs font-medium text-[#f5cf82] hover:bg-[#3a2818]"
                  >
                    Limpar filtros
                  </button>
                )}
              </div>
            ) : loadingDetail ? (
              <p className="py-10 text-center text-sm text-[#9b866e]">Carregando verbete...</p>
            ) : resolvedDetailError ? (
              <div className="rounded-xl border border-red-800/60 bg-red-950/30 p-4 text-sm text-red-200">
                {resolvedDetailError}
              </div>
            ) : effectiveDetail ? (
              <CompendiumEntryView
                data={effectiveDetail}
                isFavorite={isSelectedFavorite}
                monsterView={effectiveDetail.entry.kind === "monster" ? monsterView : undefined}
                onChangeMonsterView={
                  effectiveDetail.entry.kind === "monster" ? handleMonsterViewChange : undefined
                }
                onToggleFavorite={() =>
                  toggleCompendiumFavorite({
                    id: effectiveDetail.entry.id,
                    kind: effectiveDetail.entry.kind,
                    namePt: effectiveDetail.entry.namePt,
                  })
                }
                onNavigateEntry={(id, kind) => selectEntry(id, kind)}
              />
            ) : (
              <p className="py-10 text-center text-sm text-[#9b866e]">
                Selecione qualquer verbete à esquerda para ler a regra completa.
              </p>
            )}
          </div>
        </section>
      </div>

      {/* OGL 1.0a & Coverage Footer */}
      <details className="mt-8 rounded-2xl border border-[#3a2a1c] bg-[#18110c] p-3.5 text-xs text-[#9b866e]">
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
