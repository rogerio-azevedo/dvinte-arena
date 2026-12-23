import rawIndex from "./generated/index.json";
import rawManifest from "./generated/manifest.json";
import {
  normalizeCompendiumId,
  parseLegacyComposedId,
  UnknownCompendiumEntryError,
} from "./aliases";
import {
  composeProtection,
  composeWeapon,
  type ComposedProtectionResult,
  type ComposedWeaponResult,
} from "./compose";
import { foldSearchText, normalizeSearchTokens } from "./glossary";
import {
  CompendiumIndexEntrySchema,
  CompendiumManifestSchema,
  type CompendiumEntry,
  type CompendiumIndexEntry,
  type CompendiumKind,
  type CompendiumManifest,
  type EditionScope,
  type SupportedMode,
  type SupportLevel,
} from "./schema";
import {
  getAllShardedEntries,
  getEquipmentAbilityShard,
  getShardByKind,
} from "./shards";

const MANIFEST: CompendiumManifest = CompendiumManifestSchema.parse(rawManifest);
const INDEX: readonly CompendiumIndexEntry[] = rawIndex.map((row) =>
  CompendiumIndexEntrySchema.parse(row),
);
const INDEX_BY_ID: ReadonlyMap<string, CompendiumIndexEntry> = new Map(
  INDEX.map((entry) => [entry.id, entry]),
);

const shardMapCache = new Map<CompendiumKind, ReadonlyMap<string, CompendiumEntry>>();

function mapForKind(kind: CompendiumKind): ReadonlyMap<string, CompendiumEntry> {
  const cached = shardMapCache.get(kind);
  if (cached) return cached;
  const map = new Map(getShardByKind(kind).map((entry) => [entry.id, entry]));
  shardMapCache.set(kind, map);
  return map;
}

export function getCompendiumManifest(): CompendiumManifest {
  return MANIFEST;
}

export function getCompendiumIndex(): readonly CompendiumIndexEntry[] {
  return INDEX;
}

export function getCompendiumIndexEntry(id: string): CompendiumIndexEntry | null {
  return INDEX_BY_ID.get(normalizeCompendiumId(id)) ?? null;
}

export function listCompendiumEntries(): readonly CompendiumEntry[] {
  return getAllShardedEntries();
}

/**
 * Busca uma entrada canônica por ID ou alias legado consultando apenas o shard correspondente.
 * Quando `kind` é informado, aceita também IDs desambiguados por domínio (ex.: `findCompendiumEntry("heal", "spell")` -> `spell-heal`).
 */
export function findCompendiumEntry(
  id: string | null | undefined,
  kind?: CompendiumKind,
): CompendiumEntry | null {
  if (!id || id === "none") return null;
  const canonicalId = normalizeCompendiumId(id);
  if (kind) {
    const shard = mapForKind(kind);
    const direct = shard.get(canonicalId);
    if (direct) return direct;
    const prefixed = shard.get(`${kind}-${canonicalId}`);
    if (prefixed) return prefixed;
    if (kind === "goods") {
      const mountPrefixed = shard.get(`mount-${canonicalId}`);
      if (mountPrefixed) return mountPrefixed;
    }
    return null;
  }
  const indexHit = INDEX_BY_ID.get(canonicalId);
  if (!indexHit) return null;
  return mapForKind(indexHit.kind).get(canonicalId) ?? null;
}

/** Resolução estrita: falha explicitamente com `UnknownCompendiumEntryError` para IDs desconhecidos. */
export function resolveCompendiumEntry(id: string, kind?: CompendiumKind): CompendiumEntry {
  const entry = findCompendiumEntry(id, kind);
  if (!entry) throw new UnknownCompendiumEntryError(id);
  return entry;
}

/**
 * Resolve armas base e variantes legadas compostas (`mw-longsword`, `plus1-longsword`..`plus5-longsword`)
 * a partir da definição canônica sem explosão cartesiana.
 */
export function resolveComposedWeaponById(id: string): ComposedWeaponResult | null {
  const direct = findCompendiumEntry(id);
  if (direct?.kind === "weapon") {
    return composeWeapon(direct, { masterwork: false, enhancement: 0, specialAbilityIds: [] });
  }
  const parsed = parseLegacyComposedId(id);
  if (!parsed) return null;
  const base = findCompendiumEntry(parsed.baseId);
  if (!base || base.kind !== "weapon") return null;
  const abilities = new Map(getEquipmentAbilityShard().map((a) => [a.id, a]));
  return composeWeapon(
    base,
    {
      masterwork: parsed.masterwork,
      materialId: parsed.materialId,
      enhancement: parsed.enhancement,
      specialAbilityIds: parsed.specialAbilityIds,
    },
    abilities,
  );
}

/** Resolve armaduras/escudos base e variantes legadas (`mw-*`, `plus1-*..plus5-*`). */
export function resolveComposedProtectionById(id: string): ComposedProtectionResult | null {
  const direct = findCompendiumEntry(id);
  if (direct?.kind === "armor" || direct?.kind === "shield") {
    return composeProtection(direct, { masterwork: false, enhancement: 0, specialAbilityIds: [] });
  }
  const parsed = parseLegacyComposedId(id);
  if (!parsed) return null;
  const base = findCompendiumEntry(parsed.baseId);
  if (!base || (base.kind !== "armor" && base.kind !== "shield")) return null;
  const abilities = new Map(getEquipmentAbilityShard().map((a) => [a.id, a]));
  return composeProtection(
    base,
    {
      masterwork: parsed.masterwork,
      materialId: parsed.materialId,
      enhancement: parsed.enhancement,
      specialAbilityIds: parsed.specialAbilityIds,
    },
    abilities,
  );
}

export type CompendiumSortOption =
  | "relevance"
  | "name"
  | "price-asc"
  | "price-desc"
  | "cr-asc"
  | "cr-desc";

export interface CompendiumSearchOptions {
  query?: string;
  kinds?: CompendiumKind[];
  categories?: string[];
  editionScopes?: EditionScope[];
  support?: SupportLevel[];
  mode?: SupportedMode;
  minPriceCp?: number;
  maxPriceCp?: number;
  pricedOnly?: boolean;
  spellList?: string;
  spellLevel?: number;
  minCr?: number;
  maxCr?: number;
  sort?: CompendiumSortOption;
  page?: number;
  pageSize?: number;
}

export interface CompendiumSearchResult {
  items: CompendiumIndexEntry[];
  total: number;
  page: number;
  pageSize: number;
  rulesVersion: string;
}

function matchesQuery(entry: CompendiumIndexEntry, query: string): number {
  const foldedQuery = foldSearchText(query);
  if (!foldedQuery) return 1;

  const idFolded = foldSearchText(entry.id);
  const ptFolded = foldSearchText(entry.namePt);
  const enFolded = foldSearchText(entry.nameEn);
  const aliasFolded = entry.aliases.map(foldSearchText);

  if (idFolded === foldedQuery || ptFolded === foldedQuery || enFolded === foldedQuery) return 100;
  if (aliasFolded.includes(foldedQuery)) return 90;
  if (ptFolded.startsWith(foldedQuery) || enFolded.startsWith(foldedQuery)) return 80;

  const haystack = [
    idFolded,
    ptFolded,
    enFolded,
    ...aliasFolded,
    ...entry.tags.map(foldSearchText),
    foldSearchText(entry.summaryPt),
  ].join(" ");

  if (haystack.includes(foldedQuery)) return 60;

  const queryTokens = normalizeSearchTokens(query);
  const hayTokens = new Set(normalizeSearchTokens(haystack));
  const allTokensMatch = queryTokens.every(
    (qt) => hayTokens.has(qt) || [...hayTokens].some((ht) => ht.includes(qt)),
  );
  return allTokensMatch ? 40 : 0;
}

export function searchCompendium(options: CompendiumSearchOptions = {}): CompendiumSearchResult {
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const pageSize = Math.max(1, Math.min(100, Math.floor(options.pageSize ?? 25)));

  const scored: { entry: CompendiumIndexEntry; score: number }[] = [];
  for (const entry of INDEX) {
    if (options.kinds?.length && !options.kinds.includes(entry.kind)) continue;
    if (options.categories?.length && (!entry.category || !options.categories.includes(entry.category))) {
      continue;
    }
    if (options.editionScopes?.length && !options.editionScopes.includes(entry.editionScope)) {
      continue;
    }
    if (options.support?.length && !options.support.includes(entry.support)) continue;
    if (options.mode && !entry.supportedModes.includes(options.mode)) continue;
    if (options.pricedOnly && !entry.priced) continue;
    if (options.minPriceCp !== undefined && (entry.priceCp === null || entry.priceCp < options.minPriceCp)) {
      continue;
    }
    if (options.maxPriceCp !== undefined && (entry.priceCp === null || entry.priceCp > options.maxPriceCp)) {
      continue;
    }
    if (options.minCr !== undefined && (entry.cr === undefined || entry.cr < options.minCr)) {
      continue;
    }
    if (options.maxCr !== undefined && (entry.cr === undefined || entry.cr > options.maxCr)) {
      continue;
    }
    if (options.spellList) {
      const level = entry.spellLevels?.[options.spellList];
      if (level === undefined) continue;
      if (options.spellLevel !== undefined && level !== options.spellLevel) continue;
    } else if (options.spellLevel !== undefined) {
      const levels = Object.values(entry.spellLevels ?? {});
      if (!levels.includes(options.spellLevel)) continue;
    }

    const score = options.query ? matchesQuery(entry, options.query) : 1;
    if (score <= 0) continue;
    scored.push({ entry, score });
  }

  const sort = options.sort ?? "relevance";
  scored.sort((a, b) => {
    if (sort === "name") {
      return a.entry.namePt.localeCompare(b.entry.namePt, "pt-BR");
    }
    if (sort === "price-asc") {
      const pa = a.entry.priceCp ?? Number.MAX_SAFE_INTEGER;
      const pb = b.entry.priceCp ?? Number.MAX_SAFE_INTEGER;
      return pa - pb || a.entry.namePt.localeCompare(b.entry.namePt, "pt-BR");
    }
    if (sort === "price-desc") {
      const pa = a.entry.priceCp ?? -1;
      const pb = b.entry.priceCp ?? -1;
      return pb - pa || a.entry.namePt.localeCompare(b.entry.namePt, "pt-BR");
    }
    if (sort === "cr-asc") {
      const ca = a.entry.cr ?? Number.MAX_SAFE_INTEGER;
      const cb = b.entry.cr ?? Number.MAX_SAFE_INTEGER;
      return ca - cb || a.entry.namePt.localeCompare(b.entry.namePt, "pt-BR");
    }
    if (sort === "cr-desc") {
      const ca = a.entry.cr ?? -1;
      const cb = b.entry.cr ?? -1;
      return cb - ca || a.entry.namePt.localeCompare(b.entry.namePt, "pt-BR");
    }
    return b.score - a.score || a.entry.namePt.localeCompare(b.entry.namePt, "pt-BR");
  });
  const start = (page - 1) * pageSize;

  return {
    items: scored.slice(start, start + pageSize).map((row) => row.entry),
    total: scored.length,
    page,
    pageSize,
    rulesVersion: MANIFEST.rulesVersion,
  };
}
