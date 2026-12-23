import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  COMPENDIUM_RULESET,
  COMPENDIUM_RULES_VERSION,
  COMPENDIUM_SCHEMA_VERSION,
  OGL_PRODUCT_IDENTITY_BLOCKLIST,
  SRD_UPSTREAM_SOURCE,
} from "@/lib/data/compendium/legal";
import {
  CompendiumIndexEntrySchema,
  CompendiumManifestSchema,
  MagicItemEntrySchema,
  PotionEntrySchema,
  SpellEntrySchema,
  WeaponEntrySchema,
  type CompendiumEntry,
  type CompendiumIndexEntry,
  type CompendiumManifest,
  type MagicItemEntry,
  type PhysicalDamageType,
  type PotionEntry,
  type SpellEntry,
  type SupportLevel,
  type WeaponEntry,
} from "@/lib/data/compendium/schema";
import { ENTRY_EFFECT_MAP } from "./effect-map";
import { TRANSLATIONS_PT_BR } from "./translations/pt-br";

export interface ImportOptions {
  srdDir?: string;
  outDir?: string;
  verifyGitCommit?: boolean;
}

export interface ImportOutput {
  entries: CompendiumEntry[];
  index: CompendiumIndexEntry[];
  manifest: CompendiumManifest;
}

const DEFAULT_SRD_DIR = path.resolve(process.cwd(), ".cache/srd-v3.5-md");
const DEFAULT_OUT_DIR = path.resolve(process.cwd(), "lib/data/compendium/generated");

function decodeHtml(value: string): string {
  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function parseHtmlTables(md: string): { caption: string; rows: string[][] }[] {
  const tables: { caption: string; rows: string[][] }[] = [];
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

function parsePriceToCp(raw: string): number {
  const cleaned = raw.replace(/,/g, "").trim().toLowerCase();
  if (cleaned === "—" || cleaned === "-" || cleaned === "") return 0;
  const match = cleaned.match(/^(\d+(?:\.\d+)?)\s*(pp|gp|sp|cp)$/);
  if (!match) throw new Error(`Preço SRD não reconhecido: "${raw}"`);
  const amount = Number(match[1]);
  const unit = match[2];
  const factor = unit === "pp" ? 1000 : unit === "gp" ? 100 : unit === "sp" ? 10 : 1;
  return Math.round(amount * factor);
}

function parseWeightLb(raw: string): number {
  const cleaned = raw.trim().toLowerCase();
  if (cleaned === "—" || cleaned === "-" || cleaned === "") return 0;
  const frac = cleaned.match(/^(\d+)\/(\d+)\s*lb/);
  if (frac) return Number(frac[1]) / Number(frac[2]);
  const match = cleaned.match(/^(\d+(?:\.\d+)?)\s*lb/);
  if (!match) throw new Error(`Peso SRD não reconhecido: "${raw}"`);
  return Number(match[1]);
}

function parseCritical(raw: string): { critRange: number; critMultiplier: number } {
  const cleaned = raw.replace(/–/g, "-").trim();
  const rangeMatch = cleaned.match(/^(\d+)-20\/x(\d+)$/i);
  if (rangeMatch) {
    return { critRange: Number(rangeMatch[1]), critMultiplier: Number(rangeMatch[2]) };
  }
  const simpleMatch = cleaned.match(/^x(\d+)$/i);
  if (simpleMatch) {
    return { critRange: 20, critMultiplier: Number(simpleMatch[1]) };
  }
  throw new Error(`Crítico SRD não reconhecido: "${raw}"`);
}

function parseDamageTypes(raw: string): {
  damageTypes: PhysicalDamageType[];
  damageTypeMode: "single" | "and" | "or";
} {
  const lower = raw.toLowerCase();
  const types: PhysicalDamageType[] = [];
  if (lower.includes("bludgeoning")) types.push("bludgeoning");
  if (lower.includes("piercing")) types.push("piercing");
  if (lower.includes("slashing")) types.push("slashing");
  if (types.length === 0) throw new Error(`Tipo de dano SRD não reconhecido: "${raw}"`);
  const mode = types.length === 1 ? "single" : lower.includes(" and ") ? "and" : "or";
  return { damageTypes: types, damageTypeMode: mode };
}

function parseRangeFeet(raw: string): number {
  const match = raw.match(/(\d+)\s*ft/i);
  return match ? Number(match[1]) : 0;
}

function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function parseSpellLevelList(raw: string): Record<string, number> {
  const map: Record<string, number> = {};
  const classAliases: Record<string, string[]> = {
    "sor/wiz": ["sorcerer", "wizard"],
    wiz: ["wizard"],
    sor: ["sorcerer"],
    clr: ["cleric"],
    drd: ["druid"],
    brd: ["bard"],
    pal: ["paladin"],
    rgr: ["ranger"],
    asn: ["assassin"],
    blk: ["blackguard"],
  };
  for (const part of raw.split(",")) {
    const match = part.trim().match(/^(.+?)\s+(\d+)$/);
    if (!match) continue;
    const key = match[1]!.trim().toLowerCase();
    const level = Number(match[2]);
    const expanded = classAliases[key];
    if (expanded) {
      for (const cls of expanded) map[cls] = level;
    } else {
      map[`domain:${slugify(key)}`] = level;
    }
  }
  return map;
}

function verifyPinnedCommit(srdDir: string): void {
  const head = execFileSync("git", ["-C", srdDir, "rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  if (head !== SRD_UPSTREAM_SOURCE.pinnedCommit) {
    throw new Error(
      `Commit SRD divergente em ${srdDir}: esperado ${SRD_UPSTREAM_SOURCE.pinnedCommit}, encontrado ${head}`,
    );
  }
}

function extractLongsword(srdDir: string): WeaponEntry {
  const file = "basic-rules-and-legal/equipment.md";
  const md = fs.readFileSync(path.join(srdDir, file), "utf8");
  const tables = parseHtmlTables(md);
  const weaponsTable = tables.find((t) => t.caption === "Table: Weapons");
  if (!weaponsTable) throw new Error("Table: Weapons não encontrada em equipment.md");

  const sizeTable = tables.find((t) => t.caption === "Table: Tiny and Large Weapon Damage");
  const sizeRowMap = new Map<string, { tiny?: string; large?: string }>();
  for (const row of sizeTable?.rows.slice(1) ?? []) {
    if (row.length >= 3) {
      sizeRowMap.set(row[0]!, {
        tiny: row[1] !== "—" ? row[1] : undefined,
        large: row[2] !== "—" ? row[2] : undefined,
      });
    }
  }

  let currentProf: "simple" | "martial" | "exotic" = "simple";
  let currentHand: "unarmed" | "light" | "one-handed" | "two-handed" | "ranged" = "one-handed";
  let targetRow: string[] | null = null;

  for (const row of weaponsTable.rows) {
    if (row[0] === "Simple Weapons") {
      currentProf = "simple";
      continue;
    }
    if (row[0] === "Martial Weapons") {
      currentProf = "martial";
      continue;
    }
    if (row[0] === "Exotic Weapons") {
      currentProf = "exotic";
      continue;
    }
    if (row.length === 1) {
      const heading = row[0]!.toLowerCase();
      if (heading.includes("unarmed")) currentHand = "unarmed";
      else if (heading.includes("light melee")) currentHand = "light";
      else if (heading.includes("one-handed")) currentHand = "one-handed";
      else if (heading.includes("two-handed")) currentHand = "two-handed";
      else if (heading.includes("ranged")) currentHand = "ranged";
      continue;
    }
    if (row[0]?.toLowerCase() === "longsword") {
      targetRow = row;
      break;
    }
  }

  if (!targetRow) throw new Error("Linha Longsword não encontrada em Table: Weapons");
  const [nameEn, costRaw, dmgSmall, dmgMedium, critRaw, rangeRaw, weightRaw, typeRaw] = targetRow;
  const crit = parseCritical(critRaw!);
  const damageTypeInfo = parseDamageTypes(typeRaw!);
  const sized = sizeRowMap.get(dmgMedium!);

  const tr = TRANSLATIONS_PT_BR.longsword!;
  const fx = ENTRY_EFFECT_MAP.longsword!;

  return WeaponEntrySchema.parse({
    id: "longsword",
    kind: "weapon",
    slot: "weapon",
    ruleset: COMPENDIUM_RULESET,
    rulesVersion: COMPENDIUM_RULES_VERSION,
    editionScope: "core",
    namePt: tr.namePt,
    nameEn: nameEn!,
    aliases: tr.aliases,
    tags: fx.tags ?? [],
    source: {
      collection: SRD_UPSTREAM_SOURCE.collection,
      file,
      anchor: "table-weapons#longsword",
      commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
      license: SRD_UPSTREAM_SOURCE.license,
      oglStatus: "open-game-content",
    },
    translation: { status: tr.status, wave: tr.wave },
    summaryPt: tr.summaryPt,
    descriptionPt: tr.descriptionPt,
    descriptionEn:
      "Martial one-handed melee weapon. Deals 1d8 slashing damage (Medium) or 1d6 (Small), critical 19-20/x2, weight 4 lb., cost 15 gp.",
    support: fx.support,
    supportedModes: fx.supportedModes,
    effectRef: fx.effectRef,
    relatedIds: fx.relatedIds ?? [],
    proficiency: currentProf,
    attackKind: currentHand === "ranged" ? "ranged" : "melee",
    handedness: currentHand,
    damageBySize: {
      tiny: sized?.tiny,
      small: dmgSmall!,
      medium: dmgMedium!,
      large: sized?.large,
    },
    damageTypes: damageTypeInfo.damageTypes,
    damageTypeMode: damageTypeInfo.damageTypeMode,
    critRange: crit.critRange,
    critMultiplier: crit.critMultiplier,
    rangeIncrementFeet: parseRangeFeet(rangeRaw!),
    weightLb: parseWeightLb(weightRaw!),
    price: { kind: "priced", amountCp: parsePriceToCp(costRaw!) },
    properties: {
      twoHanded: currentHand === "two-handed",
      light: currentHand === "light",
      finesse: currentHand === "light",
      reach: false,
      doubleWeapon: false,
      crossbow: false,
      thrown: parseRangeFeet(rangeRaw!) > 0 && currentHand !== "ranged",
      monk: false,
      trip: false,
      disarm: false,
      nonlethal: false,
      setVsCharge: false,
      materialBase: "metal",
    },
    bonuses: fx.bonuses ?? [],
  });
}

function extractCloakOfResistance1(srdDir: string): MagicItemEntry {
  const file = "magic-items/magic-items-v-wondrous-items.md";
  const md = fs.readFileSync(path.join(srdDir, file), "utf8");
  const tables = parseHtmlTables(md);
  const minorTable = tables.find((t) => t.caption === "Table: Minor Wondrous Items");
  const row = minorTable?.rows.find((r) => r[1]?.toLowerCase() === "cloak of resistance +1");
  if (!row) throw new Error("Cloak of resistance +1 não encontrado em Table: Minor Wondrous Items");

  const descMatch = md.match(/\*\*Cloak of Resistance:\*\*\s*([\s\S]*?)\n\n([^\n]+)\n/);
  if (!descMatch) throw new Error("Descrição de Cloak of Resistance não encontrada");
  const bodyEn = descMatch[1]!.replace(/\s+/g, " ").trim();
  const statsLine = descMatch[2]!.trim();

  const clMatch = statsLine.match(/CL\s+(\d+)/i);
  const weightMatch = statsLine.match(/Weight\s+([^.;]+)/i);
  if (!clMatch) throw new Error(`CL não encontrado em Cloak of Resistance: ${statsLine}`);

  const tr = TRANSLATIONS_PT_BR["cloak-resistance-1"]!;
  const fx = ENTRY_EFFECT_MAP["cloak-resistance-1"]!;

  return MagicItemEntrySchema.parse({
    id: "cloak-resistance-1",
    kind: "magic-item",
    category: "wondrous",
    slot: "shoulders",
    ruleset: COMPENDIUM_RULESET,
    rulesVersion: COMPENDIUM_RULES_VERSION,
    editionScope: "core",
    namePt: tr.namePt,
    nameEn: "Cloak of Resistance +1",
    aliases: tr.aliases,
    tags: fx.tags ?? [],
    source: {
      collection: SRD_UPSTREAM_SOURCE.collection,
      file,
      anchor: "wondrous-item-descriptions#cloak-of-resistance",
      commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
      license: SRD_UPSTREAM_SOURCE.license,
      oglStatus: "open-game-content",
    },
    translation: { status: tr.status, wave: tr.wave },
    summaryPt: tr.summaryPt,
    descriptionPt: tr.descriptionPt,
    descriptionEn: `${bodyEn} ${statsLine}`,
    support: fx.support,
    supportedModes: fx.supportedModes,
    effectRef: fx.effectRef,
    relatedIds: fx.relatedIds ?? [],
    price: { kind: "priced", amountCp: parsePriceToCp(row[2]!) },
    weightLb: weightMatch ? parseWeightLb(weightMatch[1]!) : 1,
    aura: { strength: "faint", schools: ["abjuration"] },
    casterLevel: Number(clMatch[1]),
    activation: "continuous",
    prerequisites: {
      feats: ["craft-wondrous-item"],
      spells: ["resistance"],
      minCasterLevel: 3,
      otherPt: tr.prerequisitesOtherPt,
    },
    bonuses: fx.bonuses ?? [],
  });
}

function extractPotionCureLight(srdDir: string): PotionEntry {
  const file = "magic-items/magic-items-iii-potions-rings-and-rods.md";
  const md = fs.readFileSync(path.join(srdDir, file), "utf8");
  const tables = parseHtmlTables(md);
  const potionTable = tables.find((t) => t.caption === "Table: Potions and Oils");
  const row = potionTable?.rows.find((r) => /cure light wounds\s*\(potion\)/i.test(r[3] ?? ""));
  if (!row) throw new Error("Cure light wounds (potion) não encontrada em Table: Potions and Oils");

  const tr = TRANSLATIONS_PT_BR["potion-cure-light"]!;
  const fx = ENTRY_EFFECT_MAP["potion-cure-light"]!;

  return PotionEntrySchema.parse({
    id: "potion-cure-light",
    kind: "potion",
    form: "potion",
    slot: "consumable",
    ruleset: COMPENDIUM_RULESET,
    rulesVersion: COMPENDIUM_RULES_VERSION,
    editionScope: "core",
    namePt: tr.namePt,
    nameEn: "Potion of Cure Light Wounds",
    aliases: tr.aliases,
    tags: fx.tags ?? [],
    source: {
      collection: SRD_UPSTREAM_SOURCE.collection,
      file,
      anchor: "table-potions-and-oils#cure-light-wounds",
      commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
      license: SRD_UPSTREAM_SOURCE.license,
      oglStatus: "open-game-content",
    },
    translation: { status: tr.status, wave: tr.wave },
    summaryPt: tr.summaryPt,
    descriptionPt: tr.descriptionPt,
    descriptionEn:
      "A single-use magic potion replicating Cure Light Wounds at caster level 1st (heals 1d8+1 hit points). Drinking a potion is a standard action that provokes attacks of opportunity.",
    support: fx.support,
    supportedModes: fx.supportedModes,
    limitationsPt: fx.limitationsPt,
    effectRef: fx.effectRef,
    relatedIds: fx.relatedIds ?? [],
    spellId: "cure-light-wounds",
    spellLevel: 1,
    casterLevel: 1,
    price: { kind: "priced", amountCp: parsePriceToCp(row[4]!) },
    weightLb: 0.1,
    aura: { strength: "faint", schools: ["conjuration"] },
    activation: "drink",
    singleUse: true,
    prerequisites: {
      feats: ["brew-potion"],
      spells: ["cure-light-wounds"],
      minCasterLevel: 1,
    },
    bonuses: fx.bonuses ?? [],
  });
}

function extractFireball(srdDir: string): SpellEntry {
  const file = "spells/spells-f-g.md";
  const md = fs.readFileSync(path.join(srdDir, file), "utf8");
  const section = md.split(/^## Fireball\r?\n/m)[1]?.split(/^## /m)[0];
  if (!section) throw new Error("Seção ## Fireball não encontrada em spells-f-g.md");

  const lines = section.trim().split(/\r?\n/);
  const schoolLine = lines[0]!.trim();
  const schoolMatch = schoolLine.match(/^([A-Za-z]+)(?:\s*\(([^)]+)\))?(?:\s*\\?\[([^\]]+)\\?\])?/);
  if (!schoolMatch) throw new Error(`Linha de escola inválida em Fireball: ${schoolLine}`);

  const field = (label: string): string => {
    const match = section.match(new RegExp(`\\*\\*${label}:\\*\\*\\s*(.+)`, "i"));
    if (!match) throw new Error(`Campo ${label} ausente em Fireball`);
    return match[1]!.trim();
  };

  const levelRaw = field("Level");
  const componentsRaw = field("Components");
  const rangeRaw = field("Range");
  const areaRaw = field("Area");
  const saveRaw = field("Saving Throw");
  const srRaw = field("Spell Resistance");

  const compTokens = componentsRaw.split(",").map((token) => token.trim().toUpperCase());
  const radiusMatch = areaRaw.match(/(\d+)-ft\.-radius/i);
  const rangeNums = rangeRaw.match(/(\d+)\s*ft\.\s*\+\s*(\d+)\s*ft\./i);

  const bodyStart = section.indexOf(`**Spell Resistance:** ${srRaw}`);
  const bodyEn = section
    .slice(bodyStart + `**Spell Resistance:** ${srRaw}`.length)
    .replace(/_/g, "")
    .replace(/\s+/g, " ")
    .trim();

  const tr = TRANSLATIONS_PT_BR.fireball!;
  const fx = ENTRY_EFFECT_MAP.fireball!;
  const extra = tr.spellExtra!;

  return SpellEntrySchema.parse({
    id: "fireball",
    kind: "spell",
    ruleset: COMPENDIUM_RULESET,
    rulesVersion: COMPENDIUM_RULES_VERSION,
    editionScope: "core",
    namePt: tr.namePt,
    nameEn: "Fireball",
    aliases: tr.aliases,
    tags: fx.tags ?? [],
    source: {
      collection: SRD_UPSTREAM_SOURCE.collection,
      file,
      anchor: "fireball",
      commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
      license: SRD_UPSTREAM_SOURCE.license,
      oglStatus: "open-game-content",
    },
    translation: { status: tr.status, wave: tr.wave },
    summaryPt: tr.summaryPt,
    descriptionPt: tr.descriptionPt,
    descriptionEn: bodyEn,
    support: fx.support,
    supportedModes: fx.supportedModes,
    limitationsPt: fx.limitationsPt,
    effectRef: fx.effectRef,
    relatedIds: fx.relatedIds ?? [],
    school: schoolMatch[1]!.toLowerCase(),
    subschool: schoolMatch[2]?.toLowerCase(),
    descriptors: schoolMatch[3]
      ? schoolMatch[3]
          .split(",")
          .map((d) => slugify(d.replace(/\\/g, "")))
          .filter(Boolean)
      : [],
    levelsByList: parseSpellLevelList(levelRaw),
    components: {
      verbal: compTokens.includes("V"),
      somatic: compTokens.includes("S"),
      material: compTokens.includes("M"),
      focus: compTokens.includes("F"),
      divineFocus: compTokens.includes("DF"),
      xpCost: compTokens.includes("XP"),
      materialTextPt: extra.materialTextPt,
    },
    castingTimePt: extra.castingTimePt,
    range: {
      kind: "long",
      baseFeet: rangeNums ? Number(rangeNums[1]) : 400,
      perLevelFeet: rangeNums ? Number(rangeNums[2]) : 40,
      stepLevels: 1,
      textPt: extra.rangeTextPt,
    },
    targeting: {
      kind: "area",
      shape: "spread",
      radiusFeet: radiusMatch ? Number(radiusMatch[1]) : 20,
      textPt: extra.targetingTextPt,
    },
    duration: {
      kind: "instantaneous",
      textPt: extra.durationTextPt,
    },
    savingThrow: {
      save: /reflex/i.test(saveRaw) ? "ref" : "none",
      effect: /half/i.test(saveRaw) ? "half" : "none",
      textPt: extra.savingThrowTextPt,
    },
    spellResistance: {
      applies: /^yes/i.test(srRaw),
      textPt: extra.spellResistanceTextPt,
    },
    legacyCombat: fx.legacyCombat,
  });
}

function buildIndexEntry(entry: CompendiumEntry): CompendiumIndexEntry {
  const priceCp =
    "price" in entry ? (entry.price.kind === "priced" ? entry.price.amountCp : null) : null;
  const priced = "price" in entry ? entry.price.kind === "priced" : false;
  return CompendiumIndexEntrySchema.parse({
    id: entry.id,
    kind: entry.kind,
    editionScope: entry.editionScope,
    namePt: entry.namePt,
    nameEn: entry.nameEn,
    aliases: entry.aliases,
    tags: entry.tags,
    summaryPt: entry.summaryPt,
    support: entry.support,
    supportedModes: entry.supportedModes,
    priceCp,
    priced,
    slot: "slot" in entry ? entry.slot : undefined,
    spellLevels: entry.kind === "spell" ? entry.levelsByList : undefined,
    translationStatus: entry.translation.status,
    rulesVersion: entry.rulesVersion,
  });
}

function assertNoProductIdentityLeak(entries: CompendiumEntry[]): void {
  for (const entry of entries) {
    const haystack = `${entry.namePt} ${entry.nameEn} ${entry.descriptionPt} ${entry.descriptionEn ?? ""}`
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    for (const blocked of OGL_PRODUCT_IDENTITY_BLOCKLIST) {
      if (haystack.includes(blocked)) {
        throw new Error(
          `Violação OGL: termo de Product Identity "${blocked}" detectado em ${entry.id}`,
        );
      }
    }
  }
}

function validateCrossReferences(entries: CompendiumEntry[]): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const entry of entries) {
    if (ids.has(entry.id)) errors.push(`ID duplicado: ${entry.id}`);
    ids.add(entry.id);
  }
  for (const entry of entries) {
    for (const related of entry.relatedIds) {
      if (!ids.has(related)) {
        errors.push(`Referência quebrada em ${entry.id}.relatedIds -> ${related}`);
      }
    }
  }
  return errors;
}

export function buildVerticalSliceFromSrd(options: ImportOptions = {}): ImportOutput {
  const srdDir = options.srdDir ?? DEFAULT_SRD_DIR;
  if (options.verifyGitCommit ?? true) {
    verifyPinnedCommit(srdDir);
  }

  const entries: CompendiumEntry[] = [
    extractLongsword(srdDir),
    extractCloakOfResistance1(srdDir),
    extractPotionCureLight(srdDir),
    extractFireball(srdDir),
  ].sort((a, b) => a.id.localeCompare(b.id));

  assertNoProductIdentityLeak(entries);
  const crossRefErrors = validateCrossReferences(entries);
  if (crossRefErrors.length > 0) {
    throw new Error(`Erros de referência cruzada:\n${crossRefErrors.join("\n")}`);
  }

  const index = entries.map(buildIndexEntry);
  const canonicalJson = JSON.stringify(entries);
  const contentSha256 = crypto.createHash("sha256").update(canonicalJson).digest("hex");

  const countsByKind: Record<string, number> = {};
  const countsBySupport: Record<SupportLevel, number> = {
    automated: 0,
    partial: 0,
    manual: 0,
    reference: 0,
  };
  const countsByTranslation: Record<"reviewed-pt" | "structured-pt" | "en-fallback", number> = {
    "reviewed-pt": 0,
    "structured-pt": 0,
    "en-fallback": 0,
  };

  for (const entry of entries) {
    countsByKind[entry.kind] = (countsByKind[entry.kind] ?? 0) + 1;
    countsBySupport[entry.support] += 1;
    countsByTranslation[entry.translation.status] += 1;
  }

  const manifest = CompendiumManifestSchema.parse({
    schemaVersion: COMPENDIUM_SCHEMA_VERSION,
    ruleset: COMPENDIUM_RULESET,
    rulesVersion: COMPENDIUM_RULES_VERSION,
    slice: "phase-1-vertical-slice",
    source: {
      collection: SRD_UPSTREAM_SOURCE.collection,
      repoUrl: SRD_UPSTREAM_SOURCE.repoUrl,
      archiveUrl: SRD_UPSTREAM_SOURCE.archiveUrl,
      pinnedCommit: SRD_UPSTREAM_SOURCE.pinnedCommit,
      license: SRD_UPSTREAM_SOURCE.license,
    },
    contentSha256,
    countsByKind,
    countsBySupport,
    countsByTranslation,
    explicitExclusions: [
      {
        name: "Product Identity (OGL 1.0a Seção 1(e)/7)",
        reason: "Excluído por licença (ex.: beholder, mind flayer, yuan-ti, marcas e cenários).",
      },
      {
        name: "PDFs comerciais em livros/",
        reason: "Material comercial local fora de distribuição e ignorado no Git.",
      },
    ],
    crossRefErrors,
  });

  return { entries, index, manifest };
}

export function writeCompendiumArtifacts(output: ImportOutput, outDir = DEFAULT_OUT_DIR): void {
  fs.mkdirSync(outDir, { recursive: true });
  const write = (name: string, data: unknown) => {
    fs.writeFileSync(path.join(outDir, name), `${JSON.stringify(data, null, 2)}\n`, "utf8");
  };
  write("entries.json", output.entries);
  write("index.json", output.index);
  write("manifest.json", output.manifest);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const result = buildVerticalSliceFromSrd();
  writeCompendiumArtifacts(result);
  console.log(
    `Compêndio gerado (${result.manifest.slice}): ${result.entries.length} entradas, sha256=${result.manifest.contentSha256.slice(0, 12)}...`,
  );
}
