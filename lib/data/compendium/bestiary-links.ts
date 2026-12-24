import { normalizeCompendiumId } from "./aliases";

const VALID_VIEWS = new Set(["sheet", "token", "abilities"]);
const VALID_TOKEN_STATUSES = new Set(["unique", "generic", "missing"]);
const VALID_SIZES = new Set([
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
const VALID_SUPPORT = new Set([
  "automated",
  "partial",
  "manual",
  "reference",
  "executable",
  "pending",
]);
const VALID_CR_PRESETS = new Set(["0-1", "2-5", "6-10", "11-20", "21+"]);

/**
 * Converte parâmetros legados de `/monsters` para a URL canônica no Compêndio unificado.
 * Preserva deep links de criatura (com normalização de aliases antigos), busca, subaba e filtros compatíveis.
 */
export function buildMonstersRedirectUrl(searchParams: URLSearchParams): string {
  const next = new URLSearchParams();
  next.set("tab", "monsters");

  const rawEntry =
    searchParams.get("entry") ??
    searchParams.get("monster") ??
    searchParams.get("id");
  if (rawEntry?.trim()) {
    next.set("kind", "monster");
    next.set("entry", normalizeCompendiumId(rawEntry));
  }

  const view = searchParams.get("view")?.trim();
  if (view && VALID_VIEWS.has(view) && view !== "sheet") {
    next.set("view", view);
  }

  const q = searchParams.get("q")?.trim();
  if (q) {
    next.set("q", q);
  }

  const token = (searchParams.get("token") ?? searchParams.get("tokenStatus"))?.trim();
  if (token && VALID_TOKEN_STATUSES.has(token)) {
    next.set("token", token);
  }

  const creatureType = (searchParams.get("creatureType") ?? searchParams.get("type"))?.trim();
  if (creatureType && creatureType !== "all") {
    next.set("creatureType", creatureType);
  }

  const size = searchParams.get("size")?.trim();
  if (size && VALID_SIZES.has(size)) {
    next.set("size", size);
  }

  const support = (searchParams.get("combatSupport") ?? searchParams.get("support"))?.trim();
  if (support && VALID_SUPPORT.has(support)) {
    next.set("support", support);
  }

  const cr = searchParams.get("cr")?.trim();
  if (cr && VALID_CR_PRESETS.has(cr)) {
    next.set("cr", cr);
  }

  return `/compendio?${next.toString()}`;
}
