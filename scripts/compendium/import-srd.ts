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
  type ArmorEntry,
  type ClassEntry,
  type CompendiumEntry,
  type CompendiumIndexEntry,
  type CompendiumManifest,
  type ConditionEntry,
  type EquipmentAbilityEntry,
  type FeatEntry,
  type GoodsEntry,
  type MagicItemEntry,
  type MonsterEntry,
  type PotionEntry,
  type PrestigeClassEntry,
  type RaceEntry,
  type RuleEntry,
  type ShieldEntry,
  type SkillEntry,
  type SpecialMaterialEntry,
  type SpellEntry,
  type SupportLevel,
  type WeaponEntry,
} from "@/lib/data/compendium/schema";
import {
  extractAllBaseClasses,
  extractAllPrestigeClasses,
  extractAllRaces,
} from "./parsers/classes";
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
import { extractAllMonsters } from "./parsers/monsters";
import {
  extractAllConditionsAndRules,
  extractAllFeats,
  extractAllSkills,
} from "./parsers/rules";
import { extractAllSpells } from "./parsers/spells";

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
    feats: FeatEntry[];
    skills: SkillEntry[];
    classes: ClassEntry[];
    "prestige-classes": PrestigeClassEntry[];
    races: RaceEntry[];
    conditions: ConditionEntry[];
    rules: RuleEntry[];
    monsters: MonsterEntry[];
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
            : entry.kind === "feat"
              ? entry.featType
              : entry.kind === "monster"
                ? entry.creatureType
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
    ...(entry.kind === "monster" ? { cr: entry.cr } : {}),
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
  const spells = extractAllSpells(srdDir);
  const feats = extractAllFeats(srdDir);
  const skills = extractAllSkills(srdDir);
  const classes = extractAllBaseClasses(srdDir);
  const prestigeClasses = extractAllPrestigeClasses(srdDir);
  const races = extractAllRaces(srdDir);
  const { conditions, rules } = extractAllConditionsAndRules(srdDir);
  const monsters = extractAllMonsters();

  // Resolve colisão de ID entre domínios distintos (ex.: magia "shield" vs condição/regra, magia "resistance", etc.)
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
    feats,
    skills,
    classes,
    "prestige-classes": prestigeClasses,
    races,
    conditions,
    rules,
    monsters,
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
    ...feats,
    ...skills,
    ...classes,
    ...prestigeClasses,
    ...races,
    ...conditions,
    ...rules,
    ...monsters,
  ].sort((a, b) => a.id.localeCompare(b.id) || a.kind.localeCompare(b.kind));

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
    slice: "phase-1c-full-srd-3.5-open-base",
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
          "Compostos deterministicamente por fórmula SRD 3.5 via composeScroll() a partir das 608 magias do compêndio.",
      },
      {
        name: "Psicrystal (PsionicMonsters)",
        reason:
          "Companheiro psiônico sem ND/ataque próprio ('Included with master'); entra como recurso da expansão psiônica futura.",
      },
    ],
    crossRefErrors,
  });

  return { shards, entries, index, manifest };
}

const LEGACY_RUNTIME_SUBSET_IDS = new Set([
  "daze-monster", "power-word-blind", "power-word-stun",
  "expeditious-retreat",
  "false-life",
  // 11 armas da rolagem legada e uma arma explícita (Druida)
  "dagger",
  "mace",
  "quarterstaff",
  "shortspear",
  "longsword",
  "greatsword",
  "battleaxe",
  "rapier",
  "longbow",
  "shortbow",
  "light-crossbow",
  "scimitar",
  // 9 armaduras legadas
  "padded",
  "leather",
  "studded-leather",
  "chain-shirt",
  "chainmail",
  "breastplate",
  "banded-mail",
  "half-plate",
  "full-plate",
  // 3 escudos legados
  "buckler",
  "light-wooden",
  "heavy-steel",
  // 13 bens e poções de runtime (incluindo os símbolos sagrados)
  "potion-cure-light",
  "potion-cure-moderate",
  "potion-cure-serious",
  "alchemists-fire",
  "holy-water",
  "healers-kit",
  "thieves-tools",
  "backpack",
  "rope",
  "holy-symbol-wooden",
  "holy-symbol-silver",
  "rations",
  "torch",
  // 13 itens mágicos no subconjunto de runtime (11 legados + Cintos da Força do Gigante +4/+6)
  "ring-protection-1",
  "ring-force-shield",
  "amulet-natural-armor-1",
  "amulet-health-2",
  "periapt-wisdom-2",
  "cloak-resistance-1",
  "bracers-armor-1",
  "gauntlets-ogre-power",
  "gloves-dexterity-2",
  "headband-intellect-2",
  "boots-striding",
  "belt-giant-strength-4",
  "belt-giant-strength-6",
  // 27 magias legadas
  "magic-missile",
  "sleep",
  "color-spray",
  "burning-hands",
  "mage-armor",
  "shield",
  "ray-of-frost",
  "cure-light-wounds",
  "bless",
  "disrupt-undead",
  "acid-splash",
  "daze",
  "resistance",
  "touch-of-fatigue",
  "shocking-grasp",
  "scorching-ray",
  "bulls-strength",
  "cure-minor-wounds",
  "shield-of-faith",
  "inflict-light-wounds",
  "cure-moderate-wounds",
  "fireball",
  "ice-storm",
  "cone-of-cold",
  "cure-serious-wounds",
  "cure-critical-wounds",
  "flame-strike",
  // 30 novas magias executáveis da Fase 5
  "lightning-bolt",
  "chain-lightning",
  "sound-burst",
  "acid-arrow",
  "vampiric-touch",
  "ray-of-enfeeblement",
  "inflict-moderate-wounds",
  "inflict-serious-wounds",
  "inflict-critical-wounds",
  "barkskin",
  "cats-grace",
  "bears-endurance",
  "foxs-cunning",
  "owls-wisdom",
  "eagles-splendor",
  "haste",
  "heroism",
  "aid",
  "prayer",
  "spell-heal",
  "cause-fear",
  "fear",
  "bane",
  "hold-person",
  "slow",
  "web",
  "entangle",
  "dispel-magic",
  "remove-fear",
  "neutralize-poison",
  // Buffs táticos SRD 3.5 e magias suplementares prioritárias (Spell Compendium / Book of Exalted Deeds)
  "divine-favor",
  "divine-power",
  "magic-vestment",
  "magic-circle-against-evil",
  "righteous-wrath-of-the-faithful",
  "recitation",
  "vigor-mass-lesser",
  "spikes",
  "luminous-armor-greater",
]);

export function writeCompendiumArtifacts(
  output: ShardedCompendiumOutput,
  outDir = DEFAULT_OUT_DIR,
): void {
  fs.mkdirSync(outDir, { recursive: true });
  const write = (name: string, data: unknown) => {
    fs.writeFileSync(path.join(outDir, name), `${JSON.stringify(data, null, 2)}\n`, "utf8");
  };
  const legacyEntriesPath = path.join(outDir, "entries.json");
  if (fs.existsSync(legacyEntriesPath)) fs.unlinkSync(legacyEntriesPath);

  for (const [shardName, data] of Object.entries(output.shards)) {
    write(`${shardName}.json`, data);
  }
  const legacySubset = output.entries.filter((entry) => LEGACY_RUNTIME_SUBSET_IDS.has(entry.id));
  write("legacy-runtime-subset.json", legacySubset);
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
