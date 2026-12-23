import type { MarketPrice, PhysicalDamageType } from "@/lib/data/compendium/schema";

export function decodeHtml(value: string): string {
  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function stripTrailingFootnoteDigits(value: string): string {
  return value.replace(/\s+[1-9](?:,\s*[1-9])*$/, "").trim();
}

export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’']/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export interface ParsedHtmlTable {
  caption: string;
  rows: string[][];
}

export function parseHtmlTables(md: string): ParsedHtmlTable[] {
  const tables: ParsedHtmlTable[] = [];
  for (const match of md.matchAll(/<table[^>]*>([\s\S]*?)<\/table>/gi)) {
    const html = match[1]!;
    const caption = decodeHtml(html.match(/<caption>([\s\S]*?)<\/caption>/i)?.[1] ?? "");
    const rows: string[][] = [];
    for (const tr of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = [...tr[1]!.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((td) =>
        decodeHtml(td[1]!),
      );
      if (cells.length > 0) rows.push(cells);
    }
    tables.push({ caption, rows });
  }
  return tables;
}

/** Converte moeda SRD (gp/sp/cp/pp) em inteiro de cobre; devolve null se variável/especial. */
export function tryParsePriceToCp(raw: string): number | null {
  const cleaned = stripTrailingFootnoteDigits(raw)
    .replace(/,/g, "")
    .replace(/^\+/, "")
    .replace(/–/g, "-")
    .trim()
    .toLowerCase();
  if (cleaned === "—" || cleaned === "-" || cleaned === "") return 0;
  const match = cleaned.match(/^(\d+(?:\.\d+)?)\s*(pp|gp|sp|cp)$/);
  if (!match) return null;
  const amount = Number(match[1]);
  const unit = match[2];
  const factor = unit === "pp" ? 1000 : unit === "gp" ? 100 : unit === "sp" ? 10 : 1;
  return Math.round(amount * factor);
}

export function parsePriceToCp(raw: string): number {
  const cp = tryParsePriceToCp(raw);
  if (cp === null) throw new Error(`Preço SRD não reconhecido: "${raw}"`);
  return cp;
}

export function parseMarketPrice(raw: string, fallbackReasonPt: string): {
  price: MarketPrice;
  priceNotePt?: string;
} {
  const cleaned = stripTrailingFootnoteDigits(raw).trim();
  const exact = tryParsePriceToCp(cleaned);
  if (exact !== null) {
    return { price: { kind: "priced", amountCp: exact } };
  }
  // Preços por unidade (ex.: "3 sp per day", "2 cp per mile", "1 sp/day")
  const perUnit = cleaned.match(/^(\d+(?:,\d+)*(?:\.\d+)?)\s*(pp|gp|sp|cp)\s*(?:per|\/)\s*(.+)$/i);
  if (perUnit) {
    const unitCp = parsePriceToCp(`${perUnit[1]} ${perUnit[2]}`);
    return {
      price: { kind: "priced", amountCp: unitCp },
      priceNotePt: `Por ${translatePriceUnitPt(perUnit[3]!.trim())}`,
    };
  }
  return {
    price: { kind: "unpriced", reasonPt: fallbackReasonPt },
    priceNotePt: cleaned,
  };
}

function translatePriceUnitPt(unit: string): string {
  const lower = unit.toLowerCase();
  if (lower === "day") return "dia";
  if (lower === "mile") return "milha (~1,6 km)";
  if (lower === "night") return "noite";
  if (lower === "pound" || lower === "lb.") return "libra";
  return unit;
}

export function tryParseWeightLb(raw: string): { weightLb: number | null; smallQuarter: boolean } {
  const smallQuarter = /\b1$/.test(raw.trim());
  const cleaned = stripTrailingFootnoteDigits(raw)
    .replace(/^\+/, "")
    .replace(/–/g, "-")
    .trim()
    .toLowerCase();
  if (!cleaned || cleaned === "—" || cleaned === "-" || cleaned === "special" || cleaned === "varies") {
    return { weightLb: null, smallQuarter };
  }
  const mixed = cleaned.match(/^(\d+)\s+(\d+)\/(\d+)\s*lb/);
  if (mixed) {
    return {
      weightLb: Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]),
      smallQuarter,
    };
  }
  const frac = cleaned.match(/^(\d+)\/(\d+)\s*lb/);
  if (frac) {
    return { weightLb: Number(frac[1]) / Number(frac[2]), smallQuarter };
  }
  const match = cleaned.match(/^(\d+(?:\.\d+)?)\s*lb/);
  if (match) {
    return { weightLb: Number(match[1]), smallQuarter };
  }
  return { weightLb: null, smallQuarter };
}

export function parseCritical(raw: string): { critRange: number; critMultiplier: number } {
  const cleaned = raw.replace(/–/g, "-").trim();
  if (!cleaned || cleaned === "—") return { critRange: 20, critMultiplier: 2 };
  const rangeMatch = cleaned.match(/^(\d+)-20\/x(\d+)/i);
  if (rangeMatch) {
    return { critRange: Number(rangeMatch[1]), critMultiplier: Number(rangeMatch[2]) };
  }
  const simpleMatch = cleaned.match(/^x(\d+)/i);
  if (simpleMatch) {
    return { critRange: 20, critMultiplier: Number(simpleMatch[1]) };
  }
  return { critRange: 20, critMultiplier: 2 };
}

export function parseDamageTypes(raw: string): {
  damageTypes: PhysicalDamageType[];
  damageTypeMode: "single" | "and" | "or" | "none";
} {
  const lower = raw.toLowerCase();
  const types: PhysicalDamageType[] = [];
  if (lower.includes("bludgeoning")) types.push("bludgeoning");
  if (lower.includes("piercing")) types.push("piercing");
  if (lower.includes("slashing")) types.push("slashing");
  if (types.length === 0) return { damageTypes: [], damageTypeMode: "none" };
  const mode = types.length === 1 ? "single" : lower.includes(" and ") ? "and" : "or";
  return { damageTypes: types, damageTypeMode: mode };
}

export function parseRangeFeet(raw: string): number {
  const match = raw.match(/(\d+)\s*ft/i);
  return match ? Number(match[1]) : 0;
}

export function parseSignedInt(raw: string): number {
  const cleaned = stripTrailingFootnoteDigits(raw).replace(/–/g, "-").replace(/—/g, "").trim();
  const match = cleaned.match(/^[+-]?\d+/);
  return match ? Number(match[0]) : 0;
}

/**
 * Extrai blocos de descrição no formato SRD `**Nome do Verbete:** texto...`
 * devolvendo um mapa normalizado (chave slug -> texto limpo em inglês).
 */
export function extractBoldDescriptionBlocks(sectionMd: string): Map<string, { title: string; text: string }> {
  const map = new Map<string, { title: string; text: string }>();
  const lines = sectionMd.split(/\r?\n/);
  let currentTitle: string | null = null;
  let buffer: string[] = [];

  const flush = () => {
    if (!currentTitle) return;
    const text = buffer
      .join(" ")
      .replace(/<table[\s\S]*?<\/table>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const key = slugify(currentTitle);
    if (key && text && !map.has(key)) {
      map.set(key, { title: currentTitle, text });
    }
  };

  for (const line of lines) {
    if (/^#{1,3}\s+/.test(line)) {
      flush();
      currentTitle = null;
      buffer = [];
      continue;
    }
    const header = line.match(/^\*\*([^*]+?):\*\*\s*(.*)$/);
    if (header) {
      const candidate = header[1]!.trim();
      // Ignora rótulos estruturais que não são títulos de item
      if (
        /^(Physical Description|Activation|Special Qualities|Identifying Potions|Cost|Damage|Critical|Range Increment|Weight|Type|Special|Aura|Caster Level|Prerequisites|Market Price|Armor\/Shield Bonus|Maximum Dex Bonus|Armor Check Penalty|Arcane Spell Failure|Speed)$/i.test(
          candidate,
        )
      ) {
        if (currentTitle) buffer.push(line);
        continue;
      }
      flush();
      currentTitle = candidate;
      buffer = header[2] ? [header[2]] : [];
      continue;
    }
    if (currentTitle) {
      if (line.trim()) buffer.push(line.trim());
    }
  }
  flush();
  return map;
}

export interface ParsedMagicStats {
  aura?: {
    strength: "faint" | "moderate" | "strong" | "overwhelming";
    schools: string[];
  };
  casterLevel?: number;
  weightLb: number | null;
  feats: string[];
  spells: string[];
}

const KNOWN_CRAFT_FEATS: [RegExp, string][] = [
  [/Craft Magic Arms and Armor/i, "craft-magic-arms-and-armor"],
  [/Craft Wondrous Item/i, "craft-wondrous-item"],
  [/Forge Ring/i, "forge-ring"],
  [/Craft Rod/i, "craft-rod"],
  [/Craft Staff/i, "craft-staff"],
  [/Craft Wand/i, "craft-wand"],
  [/Brew Potion/i, "brew-potion"],
  [/Scribe Scroll/i, "scribe-scroll"],
  [/Heighten Spell/i, "heighten-spell"],
  [/Empower Spell/i, "empower-spell"],
  [/Enlarge Spell/i, "enlarge-spell"],
  [/Extend Spell/i, "extend-spell"],
  [/Maximize Spell/i, "maximize-spell"],
  [/Quicken Spell/i, "quicken-spell"],
  [/Silent Spell/i, "silent-spell"],
  [/Still Spell/i, "still-spell"],
  [/Widen Spell/i, "widen-spell"],
];

const SCHOOL_NAMES = [
  "abjuration",
  "conjuration",
  "divination",
  "enchantment",
  "evocation",
  "illusion",
  "necromancy",
  "transmutation",
  "universal",
];

/** Extrai aura, NC, peso e talentos/magias de criação da linha final canônica do SRD 3.5. */
export function parseMagicItemStatLine(text: string): ParsedMagicStats {
  const result: ParsedMagicStats = {
    weightLb: null,
    feats: [],
    spells: [],
  };

  const auraMatch = text.match(
    /\b(Faint|Moderate|Strong|Overwhelming)\s+([a-z,\s()]+?)(?=;\s*CL\b|;\s*Price\b|;\s*Weight\b|\.)/i,
  );
  if (auraMatch) {
    const strength = auraMatch[1]!.toLowerCase() as "faint" | "moderate" | "strong" | "overwhelming";
    const schoolRaw = auraMatch[2]!.toLowerCase();
    const schools = SCHOOL_NAMES.filter((s) => schoolRaw.includes(s));
    if (schools.length > 0) {
      result.aura = { strength, schools };
    } else if (/no school|varied|all schools|universal/i.test(schoolRaw)) {
      result.aura = { strength, schools: ["universal"] };
    }
  }

  const clMatch = text.match(/\bCL\s+(\d+)/i);
  if (clMatch) result.casterLevel = Number(clMatch[1]);

  const weightMatch = text.match(/Weight\s+([^.;]+)/i);
  if (weightMatch) {
    result.weightLb = tryParseWeightLb(weightMatch[1]!).weightLb;
  }

  for (const [regex, featId] of KNOWN_CRAFT_FEATS) {
    if (regex.test(text)) result.feats.push(featId);
  }

  // Magias citadas em itálico após o talento de criação e antes de "; Price"
  const prereqChunk = text.match(/;\s*CL\s+[^;]+;\s*([^;]+?)(?=;\s*Price|\.\s*$|$)/i)?.[1] ?? "";
  for (const italic of prereqChunk.matchAll(/_([^_]+)_/g)) {
    for (const part of italic[1]!.split(",")) {
      const cleaned = part.replace(/[.;:]/g, "").trim();
      if (!cleaned || cleaned.length > 48) continue;
      if (/^(and|or|either|weight|price|cost)$/i.test(cleaned)) continue;
      const id = slugify(cleaned);
      if (id && !result.spells.includes(id)) result.spells.push(id);
    }
  }

  return result;
}
