import rawEntries from "./generated/entries.json";
import rawIndex from "./generated/index.json";
import rawManifest from "./generated/manifest.json";
import {
  normalizeCompendiumId,
  parseLegacyComposedId,
  UnknownCompendiumEntryError,
} from "./aliases";
import { composeWeapon, type ComposedWeaponResult } from "./compose";
import { foldSearchText, normalizeSearchTokens } from "./glossary";
import {
  CompendiumEntrySchema,
  CompendiumIndexEntrySchema,
  CompendiumManifestSchema,
  type CompendiumEntry,
  type CompendiumIndexEntry,
  type CompendiumKind,
  type CompendiumManifest,
  type SupportedMode,
  type SupportLevel,
} from "./schema";

const MANIFEST: CompendiumManifest = CompendiumManifestSchema.parse(rawManifest);
const INDEX: readonly CompendiumIndexEntry[] = rawIndex.map((row) =>
  CompendiumIndexEntrySchema.parse(row),
);
const ENTRIES: readonly CompendiumEntry[] = rawEntries.map((row) =>
  CompendiumEntrySchema.parse(row),
);
const ENTRY_BY_ID: ReadonlyMap<string, CompendiumEntry> = new Map(
  ENTRIES.map((entry) => [entry.id, entry]),
);

export function getCompendiumManifest(): CompendiumManifest {
  return MANIFEST;
}

export function getCompendiumIndex(): readonly CompendiumIndexEntry[] {
  return INDEX;
}

export function listCompendiumEntries(): readonly CompendiumEntry[] {
  return ENTRIES;
}

/** Busca uma entrada canônica por ID ou alias legado. Retorna `null` se não existir (sem fallback). */
export function findCompendiumEntry(id: string | null | undefined): CompendiumEntry | null {
  if (!id || id === "none") return null;
  const canonicalId = normalizeCompendiumId(id);
  return ENTRY_BY_ID.get(canonicalId) ?? null;
}

/** Resolução estrita: falha explicitamente com `UnknownCompendiumEntryError` para IDs desconhecidos. */
export function resolveCompendiumEntry(id: string): CompendiumEntry {
  const entry = findCompendiumEntry(id);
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
  return composeWeapon(base, {
    masterwork: parsed.masterwork,
    materialId: parsed.materialId,
    enhancement: parsed.enhancement,
    specialAbilityIds: parsed.specialAbilityIds,
  });
}

export interface CompendiumSearchOptions {
  query?: string;
  kinds?: CompendiumKind[];
  support?: SupportLevel[];
  mode?: SupportedMode;
  minPriceCp?: number;
  maxPriceCp?: number;
  spellList?: string;
  spellLevel?: number;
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
    if (options.support?.length && !options.support.includes(entry.support)) continue;
    if (options.mode && !entry.supportedModes.includes(options.mode)) continue;
    if (options.minPriceCp !== undefined && (entry.priceCp === null || entry.priceCp < options.minPriceCp)) {
      continue;
    }
    if (options.maxPriceCp !== undefined && (entry.priceCp === null || entry.priceCp > options.maxPriceCp)) {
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

  scored.sort((a, b) => b.score - a.score || a.entry.namePt.localeCompare(b.entry.namePt, "pt-BR"));
  const start = (page - 1) * pageSize;

  return {
    items: scored.slice(start, start + pageSize).map((row) => row.entry),
    total: scored.length,
    page,
    pageSize,
    rulesVersion: MANIFEST.rulesVersion,
  };
}
