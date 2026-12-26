import type { NextRequest } from "next/server";
import type {
  CompendiumMetaPayload,
  CompendiumSearchApiResponse,
  CompendiumSpellRole,
  MonsterCombatSupportStatus,
  MonsterTokenStatus,
} from "@/lib/data/compendium/display";
import {
  getCompendiumBestiaryMeta,
  getCompendiumManifest,
  searchCompendium,
  type CompendiumSortOption,
} from "@/lib/data/compendium/query";
import {
  CompendiumKindSchema,
  EditionScopeSchema,
  SupportedModeSchema,
  SupportLevelSchema,
  type CompendiumKind,
  type EditionScope,
  type SupportedMode,
  type SupportLevel,
} from "@/lib/data/compendium/schema";
import type { Size } from "@/lib/rules/types";

const VALID_SORTS = new Set<CompendiumSortOption>([
  "relevance",
  "name",
  "price-asc",
  "price-desc",
  "cr-asc",
  "cr-desc",
  "spell-level-desc",
]);

const VALID_SPELL_ROLES = new Set<CompendiumSpellRole>([
  "buff",
  "debuff",
  "heal",
  "damage",
  "control",
]);

const VALID_SIZES = new Set<Size>([
  "fine",
  "diminutive",
  "tiny",
  "small",
  "medium",
  "large",
  "huge",
  "gargantuan",
  "colossal",
]);

const VALID_TOKEN_STATUSES = new Set<MonsterTokenStatus>(["unique", "generic", "missing"]);
const VALID_COMBAT_SUPPORT = new Set<MonsterCombatSupportStatus>([
  "executable",
  "partial",
  "pending",
]);

function splitList(params: URLSearchParams, key: string): string[] {
  return params
    .getAll(key)
    .flatMap((v) => v.split(","))
    .map((v) => v.trim())
    .filter(Boolean);
}

function parseOptionalInt(value: string | null): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  const num = Number(value);
  return Number.isFinite(num) ? Math.trunc(num) : undefined;
}

function parseOptionalFloat(value: string | null): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  const num = Number(value);
  return Number.isFinite(num) ? num : undefined;
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;

  const query = params.get("q")?.trim() || undefined;

  const rawKinds = splitList(params, "kind");
  const kinds: CompendiumKind[] = [];
  for (const item of rawKinds) {
    const parsed = CompendiumKindSchema.safeParse(item);
    if (parsed.success) kinds.push(parsed.data);
  }

  const categories = splitList(params, "category");

  const rawScopes = splitList(params, "editionScope");
  const editionScopes: EditionScope[] = [];
  for (const item of rawScopes) {
    const parsed = EditionScopeSchema.safeParse(item);
    if (parsed.success) editionScopes.push(parsed.data);
  }

  const rawSupport = splitList(params, "support");
  const support: SupportLevel[] = [];
  for (const item of rawSupport) {
    const parsed = SupportLevelSchema.safeParse(item);
    if (parsed.success) support.push(parsed.data);
  }

  const modeRaw = params.get("mode");
  const modeParsed = modeRaw ? SupportedModeSchema.safeParse(modeRaw) : null;
  const mode: SupportedMode | undefined = modeParsed?.success ? modeParsed.data : undefined;

  const pricedOnlyParam = params.get("pricedOnly");
  const pricedOnly = pricedOnlyParam === "true" || pricedOnlyParam === "1";

  const minPriceCp = parseOptionalInt(params.get("minPriceCp"));
  const maxPriceCp = parseOptionalInt(params.get("maxPriceCp"));
  const spellList = params.get("spellList")?.trim() || undefined;
  const spellLists = splitList(params, "spellLists");
  const spellLevel = parseOptionalInt(params.get("spellLevel"));
  const minSpellLevel = parseOptionalInt(params.get("minSpellLevel"));
  const maxSpellLevel = parseOptionalInt(params.get("maxSpellLevel"));
  const spellSchools = splitList(params, "spellSchool");
  const spellRoles = splitList(params, "spellRole").filter((v): v is CompendiumSpellRole =>
    VALID_SPELL_ROLES.has(v as CompendiumSpellRole),
  );
  const minCr = parseOptionalFloat(params.get("minCr"));
  const maxCr = parseOptionalFloat(params.get("maxCr"));

  const creatureTypes = splitList(params, "creatureType");
  const sizes = splitList(params, "size").filter((v): v is Size => VALID_SIZES.has(v as Size));
  const tokenStatuses = splitList(params, "tokenStatus").filter(
    (v): v is MonsterTokenStatus => VALID_TOKEN_STATUSES.has(v as MonsterTokenStatus),
  );
  const combatSupport = splitList(params, "combatSupport").filter(
    (v): v is MonsterCombatSupportStatus =>
      VALID_COMBAT_SUPPORT.has(v as MonsterCombatSupportStatus),
  );

  const sortRaw = params.get("sort");
  const sort: CompendiumSortOption =
    sortRaw && VALID_SORTS.has(sortRaw as CompendiumSortOption)
      ? (sortRaw as CompendiumSortOption)
      : "relevance";

  const page = parseOptionalInt(params.get("page")) ?? 1;
  const pageSize = parseOptionalInt(params.get("pageSize")) ?? 24;

  const result = searchCompendium({
    query,
    kinds: kinds.length > 0 ? kinds : undefined,
    categories: categories.length > 0 ? categories : undefined,
    editionScopes: editionScopes.length > 0 ? editionScopes : undefined,
    support: support.length > 0 ? support : undefined,
    mode,
    pricedOnly: pricedOnly || undefined,
    minPriceCp,
    maxPriceCp,
    spellList,
    spellLists: spellLists.length > 0 ? spellLists : undefined,
    spellLevel,
    minSpellLevel,
    maxSpellLevel,
    spellSchools: spellSchools.length > 0 ? spellSchools : undefined,
    spellRoles: spellRoles.length > 0 ? spellRoles : undefined,
    minCr,
    maxCr,
    creatureTypes: creatureTypes.length > 0 ? creatureTypes : undefined,
    sizes: sizes.length > 0 ? sizes : undefined,
    tokenStatuses: tokenStatuses.length > 0 ? tokenStatuses : undefined,
    combatSupport: combatSupport.length > 0 ? combatSupport : undefined,
    sort,
    page,
    pageSize,
  });

  const payload: CompendiumSearchApiResponse = { ...result };

  if (params.get("includeMeta") === "1" || params.get("includeMeta") === "true") {
    const manifest = getCompendiumManifest();
    const totalEntries = Object.values(manifest.countsByKind).reduce((sum, n) => sum + n, 0);
    const meta: CompendiumMetaPayload = {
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
    payload.meta = meta;
  }

  return Response.json(payload, {
    headers: {
      "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
    },
  });
}

