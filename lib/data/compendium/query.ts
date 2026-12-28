import {
  ARMOR_DRAGONSHAPE_INTEGRATED_SUPPORT,
  DRAGONSHAPE_COLORS,
  buildArmorOfDragonshapeCompendiumEntry,
  buildArmorOfDragonshapeIndexEntry,
  parseArmorOfDragonshapeItemId,
} from "@/lib/rules/armor-dragonshape/catalog";
import { WILDING_CLASP_COMPENDIUM_ENTRY, WILDING_CLASP_INDEX_ENTRY, WILDING_CLASP_ITEM_ID } from "@/lib/rules/wild-shape-equipment";

const ARMOR_DRAGONSHAPE_COMPENDIUM_ENTRIES = new Map(
  DRAGONSHAPE_COLORS.map((color) => {
    const entry = buildArmorOfDragonshapeCompendiumEntry(color, {
      support: ARMOR_DRAGONSHAPE_INTEGRATED_SUPPORT,
    });
    return [entry.id, entry] as const;
  }),
);

const ARMOR_DRAGONSHAPE_INDEX_ENTRIES = DRAGONSHAPE_COLORS.map((color) =>
  buildArmorOfDragonshapeIndexEntry(color, {
    support: ARMOR_DRAGONSHAPE_INTEGRATED_SUPPORT,
  }),
);

const ARMOR_DRAGONSHAPE_INDEX_BY_ID = new Map(
  ARMOR_DRAGONSHAPE_INDEX_ENTRIES.map((entry) => [entry.id, entry] as const),
);
import rawIndex from "./generated/index.json";
import rawManifest from "./generated/manifest.json";
import { listMonsterCatalog, type MonsterCatalogEntry } from "@/lib/data/srd/catalog";
import { resolveMonsterToken } from "@/lib/minis/kaykit";
import { sizeSpec } from "@/lib/minis/manifest";
import { SIZE_AC_MOD } from "@/lib/rules/character";
import type { Size } from "@/lib/rules/types";
import {
  LEGACY_ID_ALIASES,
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
import {
  MONSTER_SIZE_ORDER,
  formatCreatureTypePt,
  type CompendiumBestiaryMeta,
  type CompendiumMonsterDetail,
  type CompendiumMonsterIndexMeta,
  type CompendiumSearchItem,
  type CompendiumSpellIndexMeta,
  type CompendiumSpellRole,
  type MonsterCombatSupportStatus,
  type MonsterTokenStatus,
} from "./display";
import { foldSearchText, normalizeSearchTokens } from "./glossary";
import {
  CompendiumIndexEntrySchema,
  CompendiumManifestSchema,
  type CompendiumEntry,
  type CompendiumIndexEntry,
  type CompendiumKind,
  type CompendiumManifest,
  type EditionScope,
  type SpellEntry,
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

interface LiveMonsterRecord {
  catalog: MonsterCatalogEntry;
  indexMeta: CompendiumMonsterIndexMeta;
  detail: CompendiumMonsterDetail;
  extraSearchText: string;
}

let liveMonsterMapCache: ReadonlyMap<string, LiveMonsterRecord> | null = null;
let bestiaryMetaCache: CompendiumBestiaryMeta | null = null;
let liveSpellMetaCache: ReadonlyMap<string, CompendiumSpellIndexMeta> | null = null;

const DAMAGE_DESCRIPTORS = new Set(["fire", "cold", "electricity", "acid", "sonic", "force"]);

function inferSpellRole(spell: SpellEntry): CompendiumSpellRole | undefined {
  const sub = spell.subschool?.toLowerCase() ?? "";
  if (
    sub.includes("healing") ||
    spell.id.startsWith("cure-") ||
    spell.id === "heal" ||
    spell.id === "heal-mass" ||
    spell.id === "mass-heal" ||
    spell.id === "regenerate" ||
    spell.id === "panacea" ||
    spell.id === "close-wounds" ||
    spell.id === "vigor" ||
    spell.id.startsWith("vigor-") ||
    spell.id.startsWith("restoration")
  ) {
    return "heal";
  }
  if (
    spell.savingThrow.effect === "harmless" ||
    spell.legacyCombat?.target === "self" ||
    spell.legacyCombat?.target === "ally" ||
    spell.range.kind === "personal"
  ) {
    if (
      spell.school === "abjuration" ||
      spell.school === "transmutation" ||
      spell.school === "enchantment" ||
      spell.school === "divination" ||
      spell.savingThrow.effect === "harmless" ||
      spell.legacyCombat?.target === "self" ||
      spell.legacyCombat?.target === "ally"
    ) {
      return "buff";
    }
  }
  const hasDamageDescriptor = spell.descriptors.some((d) =>
    DAMAGE_DESCRIPTORS.has(d.toLowerCase()),
  );
  if (
    (spell.school === "evocation" && spell.savingThrow.effect === "half") ||
    (hasDamageDescriptor && spell.savingThrow.effect === "half") ||
    spell.descriptors.some((d) => d.toLowerCase() === "death")
  ) {
    return "damage";
  }
  if (
    spell.targeting.kind === "area" &&
    (spell.savingThrow.effect === "negates" ||
      spell.savingThrow.effect === "partial" ||
      spell.school === "conjuration" ||
      spell.school === "illusion")
  ) {
    return "control";
  }
  if (
    spell.savingThrow.effect === "negates" ||
    spell.savingThrow.effect === "partial" ||
    spell.descriptors.some((d) => d.toLowerCase() === "fear")
  ) {
    return "debuff";
  }
  if (hasDamageDescriptor) {
    return "damage";
  }
  return undefined;
}

function getLiveSpellMetaMap(): ReadonlyMap<string, CompendiumSpellIndexMeta> {
  if (liveSpellMetaCache) return liveSpellMetaCache;
  const map = new Map<string, CompendiumSpellIndexMeta>();
  for (const entry of getShardByKind("spell")) {
    if (entry.kind !== "spell") continue;
    const role = inferSpellRole(entry);
    map.set(entry.id, {
      school: entry.school,
      castingTimePt: entry.castingTimePt,
      rangeKind: entry.range.kind,
      rangeTextPt: entry.range.textPt,
      durationKind: entry.duration.kind,
      durationTextPt: entry.duration.textPt,
      descriptors: entry.descriptors,
      ...(role ? { role } : {}),
      ...(entry.tags.includes("sanctified") ? { sanctified: true } : {}),
    });
  }
  liveSpellMetaCache = map;
  return map;
}

const LEGACY_ALIASES_BY_CANONICAL: ReadonlyMap<string, readonly string[]> = (() => {
  const map = new Map<string, string[]>();
  for (const [alias, canonical] of Object.entries(LEGACY_ID_ALIASES)) {
    const list = map.get(canonical) ?? [];
    list.push(alias);
    map.set(canonical, list);
  }
  return map;
})();

function getLiveMonsterMap(): ReadonlyMap<string, LiveMonsterRecord> {
  if (liveMonsterMapCache) return liveMonsterMapCache;

  const map = new Map<string, LiveMonsterRecord>();
  const countsByToken: Record<MonsterTokenStatus, number> = {
    unique: 0,
    generic: 0,
    missing: 0,
  };
  const countsByCombatSupport: Record<MonsterCombatSupportStatus, number> = {
    executable: 0,
    partial: 0,
    pending: 0,
  };
  const creatureTypesSet = new Set<string>();
  const sizesSet = new Set<Size>();

  for (const entry of listMonsterCatalog()) {
    const spec = sizeSpec(entry.size);
    const customToken = resolveMonsterToken(entry.id);
    const creatureTypePt = formatCreatureTypePt(entry.typeLabel);

    countsByToken[entry.token] += 1;
    countsByCombatSupport[entry.supportStatus] += 1;
    creatureTypesSet.add(entry.typeLabel);
    sizesSet.add(entry.size);

    const indexMeta: CompendiumMonsterIndexMeta = {
      size: entry.size,
      sizeLabelPt: spec.labelPt,
      gridSquares: spec.gridSquares,
      spaceLabel: spec.spaceLabel,
      creatureType: entry.typeLabel,
      creatureTypePt,
      tokenStatus: entry.token,
      ...(entry.tokenLabel ? { tokenLabel: entry.tokenLabel } : {}),
      combatSupportStatus: entry.supportStatus,
      combatSupportLabel: entry.supportLabel,
    };

    const detail: CompendiumMonsterDetail = {
      size: entry.size,
      sizeLabelPt: spec.labelPt,
      gridSquares: spec.gridSquares,
      spaceLabel: spec.spaceLabel,
      sizeAcMod: SIZE_AC_MOD[entry.size],
      creatureType: entry.typeLabel,
      creatureTypePt,
      abilities: entry.abilities,
      ...(entry.hitDice ? { hitDice: entry.hitDice } : {}),
      ...(entry.speedText ? { speedText: entry.speedText } : {}),
      ...(entry.armorClassText ? { armorClassText: entry.armorClassText } : {}),
      ...(entry.reachText ? { reachText: entry.reachText } : {}),
      ...(entry.fullAttackText ? { fullAttackText: entry.fullAttackText } : {}),
      attacks: entry.attacks,
      damageReduction: entry.damageReduction,
      ...(entry.damageReductionBypass
        ? { damageReductionBypass: entry.damageReductionBypass }
        : {}),
      spellResistance: entry.spellResistance,
      tokenStatus: entry.token,
      ...(entry.tokenLabel ? { tokenLabel: entry.tokenLabel } : {}),
      ...(customToken?.footprintLabel ? { tokenFootprintLabel: customToken.footprintLabel } : {}),
      ...(customToken?.notes ? { tokenNotes: customToken.notes } : {}),
      combatSupportStatus: entry.supportStatus,
      combatSupportLabel: entry.supportLabel,
      abilityBadges: entry.abilityBadges,
    };

    const legacyAliases = LEGACY_ALIASES_BY_CANONICAL.get(entry.id) ?? [];
    const extraSearchText = foldSearchText(
      [
        creatureTypePt,
        entry.typeLabel,
        spec.labelPt,
        entry.tokenLabel ?? "",
        ...legacyAliases,
      ].join(" "),
    );

    map.set(entry.id, { catalog: entry, indexMeta, detail, extraSearchText });
  }

  const creatureTypes = [...creatureTypesSet].sort((a, b) =>
    formatCreatureTypePt(a).localeCompare(formatCreatureTypePt(b), "pt-BR"),
  );
  const sizes = MONSTER_SIZE_ORDER.filter((s) => sizesSet.has(s));

  bestiaryMetaCache = {
    total: map.size,
    countsByToken,
    countsByCombatSupport,
    creatureTypes,
    sizes,
  };
  liveMonsterMapCache = map;
  return map;
}

export function getCompendiumBestiaryMeta(): CompendiumBestiaryMeta {
  getLiveMonsterMap();
  return bestiaryMetaCache!;
}

export function getCompendiumMonsterDetail(id: string): CompendiumMonsterDetail | null {
  const canonicalId = normalizeCompendiumId(id);
  return getLiveMonsterMap().get(canonicalId)?.detail ?? null;
}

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
  const canonicalId = normalizeCompendiumId(id);
  return (
    INDEX_BY_ID.get(canonicalId) ??
    (canonicalId === WILDING_CLASP_ITEM_ID ? WILDING_CLASP_INDEX_ENTRY : null) ??
    ARMOR_DRAGONSHAPE_INDEX_BY_ID.get(canonicalId) ??
    null
  );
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
  if (canonicalId === WILDING_CLASP_ITEM_ID && (!kind || kind === "magic-item")) return WILDING_CLASP_COMPENDIUM_ENTRY;
  const dragonshapeColor = parseArmorOfDragonshapeItemId(canonicalId);
  if (dragonshapeColor && (!kind || kind === "magic-item")) {
    return ARMOR_DRAGONSHAPE_COMPENDIUM_ENTRIES.get(canonicalId) ?? null;
  }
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
      ...(parsed.baneDesignation?{baneDesignation:parsed.baneDesignation}:{}),
    },
    abilities,
    { legacyReadOnlyV8: true }, // historical IDs remain readable, not purchasable by direct ID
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
  | "cr-desc"
  | "spell-level-desc";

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
}

export interface CompendiumSearchResult {
  items: CompendiumSearchItem[];
  total: number;
  page: number;
  pageSize: number;
  rulesVersion: string;
}

function matchesQuery(
  entry: CompendiumIndexEntry,
  query: string,
  liveMonster?: LiveMonsterRecord,
): number {
  const foldedQuery = foldSearchText(query);
  if (!foldedQuery) return 1;

  const idFolded = foldSearchText(entry.id);
  const ptFolded = foldSearchText(entry.namePt);
  const enFolded = foldSearchText(entry.nameEn);
  const legacyAliases = LEGACY_ALIASES_BY_CANONICAL.get(entry.id) ?? [];
  const aliasFolded = [...entry.aliases, ...legacyAliases].map(foldSearchText);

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
    ...(liveMonster ? [liveMonster.extraSearchText] : []),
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
  const monsterMap = getLiveMonsterMap();
  const requestedSpellLists = [
    ...(options.spellList ? [options.spellList] : []),
    ...(options.spellLists ?? []),
  ].filter(Boolean);
  const spellSchoolsLower = options.spellSchools?.length
    ? new Set(options.spellSchools.map((s) => s.trim().toLowerCase()))
    : null;
  const spellRolesSet = options.spellRoles?.length ? new Set(options.spellRoles) : null;
  const includeSpells = !options.kinds?.length || options.kinds.includes("spell");
  const spellMetaMap = includeSpells ? getLiveSpellMetaMap() : null;
  const creatureTypesLower = options.creatureTypes?.length
    ? new Set(options.creatureTypes.map((value) => value.trim().toLowerCase()))
    : null;
  const needsMonsterFilter = Boolean(
    creatureTypesLower ||
      options.sizes?.length ||
      options.tokenStatuses?.length ||
      options.combatSupport?.length,
  );
  const needsSpellFilter = Boolean(
    requestedSpellLists.length > 0 ||
      options.spellLevel !== undefined ||
      options.minSpellLevel !== undefined ||
      options.maxSpellLevel !== undefined ||
      spellSchoolsLower ||
      spellRolesSet,
  );

  const scored: {
    entry: CompendiumIndexEntry;
    monsterMeta?: CompendiumMonsterIndexMeta;
    spellMeta?: CompendiumSpellIndexMeta;
    matchedSpellLevel?: number;
    score: number;
  }[] = [];
  // Supplement mechanics live outside the generated SRD/OGL manifest.
  const supplementExtras: CompendiumIndexEntry[] = [];
  if (!INDEX_BY_ID.has(WILDING_CLASP_ITEM_ID)) supplementExtras.push(WILDING_CLASP_INDEX_ENTRY);
  for (const entry of ARMOR_DRAGONSHAPE_INDEX_ENTRIES) {
    if (!INDEX_BY_ID.has(entry.id)) supplementExtras.push(entry);
  }
  const searchableIndex = supplementExtras.length > 0 ? [...INDEX, ...supplementExtras] : INDEX;
  for (const entry of searchableIndex) {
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

    let matchedSpellLevel: number | undefined;
    if (needsSpellFilter && entry.kind !== "spell") continue;
    if (requestedSpellLists.length > 0) {
      let bestLevel: number | undefined;
      for (const listName of requestedSpellLists) {
        const lvl = entry.spellLevels?.[listName];
        if (lvl === undefined) continue;
        if (options.spellLevel !== undefined && lvl !== options.spellLevel) continue;
        if (options.minSpellLevel !== undefined && lvl < options.minSpellLevel) continue;
        if (options.maxSpellLevel !== undefined && lvl > options.maxSpellLevel) continue;
        if (bestLevel === undefined || lvl < bestLevel) bestLevel = lvl;
      }
      if (bestLevel === undefined) continue;
      matchedSpellLevel = bestLevel;
    } else if (
      options.spellLevel !== undefined ||
      options.minSpellLevel !== undefined ||
      options.maxSpellLevel !== undefined
    ) {
      const levels = Object.values(entry.spellLevels ?? {});
      const matchingLevels = levels.filter((lvl) => {
        if (options.spellLevel !== undefined && lvl !== options.spellLevel) return false;
        if (options.minSpellLevel !== undefined && lvl < options.minSpellLevel) return false;
        if (options.maxSpellLevel !== undefined && lvl > options.maxSpellLevel) return false;
        return true;
      });
      if (matchingLevels.length === 0) continue;
      matchedSpellLevel = Math.min(...matchingLevels);
    }

    const spellMeta = entry.kind === "spell" ? spellMetaMap?.get(entry.id) : undefined;
    if (spellSchoolsLower && (!spellMeta || !spellSchoolsLower.has(spellMeta.school.toLowerCase()))) {
      continue;
    }
    if (spellRolesSet && (!spellMeta?.role || !spellRolesSet.has(spellMeta.role))) {
      continue;
    }

    const liveMonster = entry.kind === "monster" ? monsterMap.get(entry.id) : undefined;
    if (needsMonsterFilter && !liveMonster) continue;
    if (creatureTypesLower && liveMonster) {
      const rawLower = liveMonster.indexMeta.creatureType.toLowerCase();
      const ptLower = liveMonster.indexMeta.creatureTypePt.toLowerCase();
      if (!creatureTypesLower.has(rawLower) && !creatureTypesLower.has(ptLower)) continue;
    }
    if (options.sizes?.length && liveMonster && !options.sizes.includes(liveMonster.indexMeta.size)) {
      continue;
    }
    if (
      options.tokenStatuses?.length &&
      liveMonster &&
      !options.tokenStatuses.includes(liveMonster.indexMeta.tokenStatus)
    ) {
      continue;
    }
    if (
      options.combatSupport?.length &&
      liveMonster &&
      !options.combatSupport.includes(liveMonster.indexMeta.combatSupportStatus)
    ) {
      continue;
    }

    const score = options.query ? matchesQuery(entry, options.query, liveMonster) : 1;
    if (score <= 0) continue;
    scored.push({
      entry,
      monsterMeta: liveMonster?.indexMeta,
      spellMeta,
      matchedSpellLevel,
      score,
    });
  }

  const sort = options.sort ?? "relevance";
  scored.sort((a, b) => {
    if (sort === "name") {
      return a.entry.namePt.localeCompare(b.entry.namePt, "pt-BR");
    }
    if (sort === "spell-level-desc") {
      const la = a.matchedSpellLevel ?? -1;
      const lb = b.matchedSpellLevel ?? -1;
      return lb - la || b.score - a.score || a.entry.namePt.localeCompare(b.entry.namePt, "pt-BR");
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
    items: scored.slice(start, start + pageSize).map((row) => ({
      ...row.entry,
      ...(row.monsterMeta ? { monsterMeta: row.monsterMeta } : {}),
      ...(row.spellMeta ? { spellMeta: row.spellMeta } : {}),
    })),
    total: scored.length,
    page,
    pageSize,
    rulesVersion: MANIFEST.rulesVersion,
  };
}
