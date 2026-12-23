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
  SpellEntrySchema,
  type ArmorEntry,
  type CompendiumEntry,
  type CompendiumIndexEntry,
  type CompendiumManifest,
  type EquipmentAbilityEntry,
  type GoodsEntry,
  type MagicItemEntry,
  type PotionEntry,
  type ShieldEntry,
  type SpecialMaterialEntry,
  type SpellEntry,
  type SupportLevel,
  type WeaponEntry,
} from "@/lib/data/compendium/schema";
import { ENTRY_EFFECT_MAP } from "./effect-map";
import {
  extractAllArmorsAndShields,
  extractAllGoodsAndServices,
  extractAllSpecialMaterials,
  extractAllWeapons,
} from "./parsers/equipment";
import {
  extractAllEquipmentAbilities,
  extractAllMagicItems,
  extractAllPotionsAndOils,
} from "./parsers/magic-items";
import { slugify } from "./parsers/shared";
import { TRANSLATIONS_PT_BR } from "./translations/pt-br";

export interface ImportOptions {
  srdDir?: string;
  outDir?: string;
  verifyGitCommit?: boolean;
}

export interface ShardedCompendiumOutput {
  shards: {
    weapons: WeaponEntry[];
    armors: ArmorEntry[];
    shields: ShieldEntry[];
    materials: SpecialMaterialEntry[];
    goods: GoodsEntry[];
    potions: PotionEntry[];
    "magic-items": MagicItemEntry[];
    "equipment-abilities": EquipmentAbilityEntry[];
    spells: SpellEntry[];
  };
  entries: CompendiumEntry[];
  index: CompendiumIndexEntry[];
  manifest: CompendiumManifest;
}

const DEFAULT_SRD_DIR = path.resolve(process.cwd(), ".cache/srd-v3.5-md");
const DEFAULT_OUT_DIR = path.resolve(process.cwd(), "lib/data/compendium/generated");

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
  const category =
    "category" in entry
      ? entry.category
      : entry.kind === "armor"
        ? entry.armorCategory
        : entry.kind === "shield"
          ? entry.shieldCategory
          : entry.kind === "weapon"
            ? entry.proficiency
            : undefined;

  return CompendiumIndexEntrySchema.parse({
    id: entry.id,
    kind: entry.kind,
    ...(category ? { category } : {}),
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

export function buildCompendiumFromSrd(options: ImportOptions = {}): ShardedCompendiumOutput {
  const srdDir = options.srdDir ?? DEFAULT_SRD_DIR;
  if (options.verifyGitCommit ?? true) {
    verifyPinnedCommit(srdDir);
  }

  const weapons = extractAllWeapons(srdDir);
  const { armors, shields } = extractAllArmorsAndShields(srdDir);
  const materials = extractAllSpecialMaterials(srdDir);
  const goods = extractAllGoodsAndServices(srdDir);
  const potions = extractAllPotionsAndOils(srdDir);
  const magicItems = extractAllMagicItems(srdDir);
  const equipmentAbilities = extractAllEquipmentAbilities(srdDir);
  const spells = [extractFireball(srdDir)];

  const shards: ShardedCompendiumOutput["shards"] = {
    weapons,
    armors,
    shields,
    materials,
    goods,
    potions,
    "magic-items": magicItems,
    "equipment-abilities": equipmentAbilities,
    spells,
  };

  const entries: CompendiumEntry[] = [
    ...weapons,
    ...armors,
    ...shields,
    ...materials,
    ...goods,
    ...potions,
    ...magicItems,
    ...equipmentAbilities,
    ...spells,
  ].sort((a, b) => a.id.localeCompare(b.id));

  assertNoProductIdentityLeak(entries);
  const crossRefErrors = validateCrossReferences(entries);
  if (crossRefErrors.length > 0) {
    throw new Error(`Erros de referência cruzada:\n${crossRefErrors.join("\n")}`);
  }

  const index = entries.map(buildIndexEntry);
  const contentSha256 = crypto
    .createHash("sha256")
    .update(JSON.stringify(entries))
    .digest("hex");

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
    slice: "phase-1b-equipment-and-magic-items",
    shards: Object.keys(shards),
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
      {
        name: "Linhas duplicadas de munição em Table: Weapons",
        reason:
          "Flechas (20), virotes (10), virotes de repetição (5) e balas de funda (10) deduplicados em entradas canônicas únicas.",
      },
      {
        name: "Linhas 'Roll again twice' em tabelas de geração aleatória",
        reason: "Instruções de rolagem de tesouro, não são propriedades de item.",
      },
      {
        name: "Pergaminhos individuais das tabelas aleatórias (780 linhas)",
        reason:
          "Compostos deterministicamente por fórmula SRD 3.5 via composeScroll() a partir do catálogo de magias, evitando explosão de duplicatas.",
      },
    ],
    crossRefErrors,
  });

  return { shards, entries, index, manifest };
}

export function writeCompendiumArtifacts(
  output: ShardedCompendiumOutput,
  outDir = DEFAULT_OUT_DIR,
): void {
  fs.mkdirSync(outDir, { recursive: true });
  const write = (name: string, data: unknown) => {
    fs.writeFileSync(path.join(outDir, name), `${JSON.stringify(data, null, 2)}\n`, "utf8");
  };
  // Remove o monolito antigo do lote vertical caso exista
  const legacyEntriesPath = path.join(outDir, "entries.json");
  if (fs.existsSync(legacyEntriesPath)) fs.unlinkSync(legacyEntriesPath);

  for (const [shardName, data] of Object.entries(output.shards)) {
    write(`${shardName}.json`, data);
  }
  write("index.json", output.index);
  write("manifest.json", output.manifest);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const result = buildCompendiumFromSrd();
  writeCompendiumArtifacts(result);
  console.log(
    `Compêndio gerado (${result.manifest.slice}): ${result.entries.length} entradas em ${result.manifest.shards.length} shards, sha256=${result.manifest.contentSha256.slice(0, 12)}...`,
  );
  console.log("Contagens por tipo:", result.manifest.countsByKind);
  console.log("Contagens por suporte:", result.manifest.countsBySupport);
}
