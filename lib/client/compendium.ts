"use client";

import type {
  CompendiumEntryApiResponse,
  CompendiumSearchApiResponse,
  CompendiumSpellRole,
  MonsterCombatSupportStatus,
  MonsterTokenStatus,
} from "@/lib/data/compendium/display";
import type { CompendiumSortOption } from "@/lib/data/compendium/query";
import type {
  CompendiumKind,
  EditionScope,
  SupportedMode,
  SupportLevel,
} from "@/lib/data/compendium/schema";
import type { Size } from "@/lib/rules/types";

export interface CompendiumSearchParams {
  q?: string;
  kinds?: CompendiumKind[];
  categories?: string[];
  editionScopes?: EditionScope[];
  support?: SupportLevel[];
  mode?: SupportedMode;
  pricedOnly?: boolean;
  minPriceCp?: number;
  maxPriceCp?: number;
  spellList?: string;
  spellLists?: string[];
  spellLevel?: number;
  minSpellLevel?: number;
  maxSpellLevel?: number;
  spellSchools?: string[];
  spellRoles?: CompendiumSpellRole[];
  minCr?: number;
  maxCr?: number;
  creatureTypes?: string[];
  sizes?: Size[];
  tokenStatuses?: MonsterTokenStatus[];
  combatSupport?: MonsterCombatSupportStatus[];
  sort?: CompendiumSortOption;
  page?: number;
  pageSize?: number;
  includeMeta?: boolean;
}

const entryCache = new Map<string, CompendiumEntryApiResponse>();

export function clearCompendiumClientCache(): void {
  entryCache.clear();
}

export function getCachedCompendiumEntry(
  id: string,
  kind?: CompendiumKind,
): CompendiumEntryApiResponse | null {
  const key = `${kind ?? "*"}::${id.trim().toLowerCase()}`;
  return entryCache.get(key) ?? null;
}

export async function fetchCompendiumSearch(
  params: CompendiumSearchParams,
  signal?: AbortSignal,
): Promise<CompendiumSearchApiResponse> {
  const sp = new URLSearchParams();
  if (params.q?.trim()) sp.set("q", params.q.trim());
  if (params.kinds?.length) sp.set("kind", params.kinds.join(","));
  if (params.categories?.length) sp.set("category", params.categories.join(","));
  if (params.editionScopes?.length) sp.set("editionScope", params.editionScopes.join(","));
  if (params.support?.length) sp.set("support", params.support.join(","));
  if (params.mode) sp.set("mode", params.mode);
  if (params.pricedOnly) sp.set("pricedOnly", "1");
  if (params.minPriceCp !== undefined) sp.set("minPriceCp", String(params.minPriceCp));
  if (params.maxPriceCp !== undefined) sp.set("maxPriceCp", String(params.maxPriceCp));
  if (params.spellList) sp.set("spellList", params.spellList);
  if (params.spellLists?.length) sp.set("spellLists", params.spellLists.join(","));
  if (params.spellLevel !== undefined) sp.set("spellLevel", String(params.spellLevel));
  if (params.minSpellLevel !== undefined) sp.set("minSpellLevel", String(params.minSpellLevel));
  if (params.maxSpellLevel !== undefined) sp.set("maxSpellLevel", String(params.maxSpellLevel));
  if (params.spellSchools?.length) sp.set("spellSchool", params.spellSchools.join(","));
  if (params.spellRoles?.length) sp.set("spellRole", params.spellRoles.join(","));
  if (params.minCr !== undefined) sp.set("minCr", String(params.minCr));
  if (params.maxCr !== undefined) sp.set("maxCr", String(params.maxCr));
  if (params.creatureTypes?.length) sp.set("creatureType", params.creatureTypes.join(","));
  if (params.sizes?.length) sp.set("size", params.sizes.join(","));
  if (params.tokenStatuses?.length) sp.set("tokenStatus", params.tokenStatuses.join(","));
  if (params.combatSupport?.length) sp.set("combatSupport", params.combatSupport.join(","));
  if (params.sort) sp.set("sort", params.sort);
  if (params.page) sp.set("page", String(params.page));
  if (params.pageSize) sp.set("pageSize", String(params.pageSize));
  if (params.includeMeta) sp.set("includeMeta", "1");

  const qs = sp.toString();
  const res = await fetch(`/api/compendium${qs ? `?${qs}` : ""}`, { signal });
  if (!res.ok) {
    throw new Error(`Falha ao consultar compêndio (${res.status}).`);
  }
  return (await res.json()) as CompendiumSearchApiResponse;
}

export async function fetchCompendiumEntry(
  id: string,
  kind?: CompendiumKind,
  signal?: AbortSignal,
): Promise<CompendiumEntryApiResponse> {
  const key = `${kind ?? "*"}::${id.trim().toLowerCase()}`;
  const cached = entryCache.get(key);
  if (cached) return cached;

  const sp = kind ? `?kind=${encodeURIComponent(kind)}` : "";
  const res = await fetch(`/api/compendium/${encodeURIComponent(id)}${sp}`, { signal });
  if (!res.ok) {
    let message = `Entrada não encontrada no compêndio: ${id}`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }
  const data = (await res.json()) as CompendiumEntryApiResponse;
  entryCache.set(key, data);
  return data;
}

export interface CompendiumSavedRef {
  id: string;
  kind: CompendiumKind;
  namePt: string;
}

const FAVORITES_KEY = "dvinte:compendium:favorites";
const RECENTS_KEY = "dvinte:compendium:recents";
const MAX_RECENTS = 18;
const EMPTY_REFS: readonly CompendiumSavedRef[] = [];

const listeners = new Set<() => void>();
let favoritesRawCache: string | null = null;
let favoritesSnapCache: readonly CompendiumSavedRef[] = EMPTY_REFS;
let recentsRawCache: string | null = null;
let recentsSnapCache: readonly CompendiumSavedRef[] = EMPTY_REFS;

function emitPrefsChange() {
  for (const listener of listeners) listener();
}

export function subscribeCompendiumPrefs(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getServerCompendiumRefsSnapshot(): readonly CompendiumSavedRef[] {
  return EMPTY_REFS;
}

function parseSavedList(raw: string | null): readonly CompendiumSavedRef[] {
  if (!raw) return EMPTY_REFS;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY_REFS;
    return parsed.filter(
      (item): item is CompendiumSavedRef =>
        Boolean(item) &&
        typeof item.id === "string" &&
        typeof item.kind === "string" &&
        typeof item.namePt === "string",
    );
  } catch {
    return EMPTY_REFS;
  }
}

export function getCompendiumFavoritesSnapshot(): readonly CompendiumSavedRef[] {
  if (typeof window === "undefined") return EMPTY_REFS;
  try {
    const raw = window.localStorage.getItem(FAVORITES_KEY);
    if (raw === favoritesRawCache) return favoritesSnapCache;
    favoritesRawCache = raw;
    favoritesSnapCache = parseSavedList(raw);
    return favoritesSnapCache;
  } catch {
    return EMPTY_REFS;
  }
}

export function getCompendiumRecentsSnapshot(): readonly CompendiumSavedRef[] {
  if (typeof window === "undefined") return EMPTY_REFS;
  try {
    const raw = window.localStorage.getItem(RECENTS_KEY);
    if (raw === recentsRawCache) return recentsSnapCache;
    recentsRawCache = raw;
    recentsSnapCache = parseSavedList(raw);
    return recentsSnapCache;
  } catch {
    return EMPTY_REFS;
  }
}

function writeSavedList(key: string, list: readonly CompendiumSavedRef[]): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(list);
    window.localStorage.setItem(key, serialized);
    if (key === FAVORITES_KEY) {
      favoritesRawCache = serialized;
      favoritesSnapCache = list;
    } else if (key === RECENTS_KEY) {
      recentsRawCache = serialized;
      recentsSnapCache = list;
    }
    emitPrefsChange();
  } catch {
    // ignore storage quota errors
  }
}

export function toggleCompendiumFavorite(ref: CompendiumSavedRef): readonly CompendiumSavedRef[] {
  const current = getCompendiumFavoritesSnapshot();
  const exists = current.some((item) => item.id === ref.id);
  const next = exists
    ? current.filter((item) => item.id !== ref.id)
    : [ref, ...current].slice(0, 60);
  writeSavedList(FAVORITES_KEY, next);
  return next;
}

export function recordCompendiumRecent(ref: CompendiumSavedRef): readonly CompendiumSavedRef[] {
  const current = getCompendiumRecentsSnapshot();
  if (current[0]?.id === ref.id && current[0]?.kind === ref.kind) return current;
  const next = [ref, ...current.filter((item) => item.id !== ref.id)].slice(0, MAX_RECENTS);
  writeSavedList(RECENTS_KEY, next);
  return next;
}
