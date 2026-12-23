import fs from "node:fs";
import path from "node:path";
import {
  ARMORS,
  CLASSES,
  CURATED_MONSTER_OVERLAYS,
  FEATS,
  GOODS,
  MAGIC_ITEMS,
  MONSTERS,
  RACES,
  SHIELDS,
  SKILLS,
  SPELLS,
  WEAPONS,
  listMonsterCatalog,
} from "@/lib/data/srd";
import { MASTERWORK_ITEMS } from "@/lib/data/srd/magic-items";
import { monsterNamePt } from "@/lib/data/srd/monster-names-pt";
import { parseSrdMonster } from "@/lib/data/srd/parse-srd-monster";
import rawMonsters from "@/lib/data/srd/srd-monsters.json";
import type { SrdMonsterRow } from "@/lib/data/srd/srd-monster-row";

export interface DomainAuditRow {
  domain: string;
  currentCount: number;
  upstreamCount: number | null;
  coverageNote: string;
}

export interface MonsterAuditReport {
  rawJsonCount: number;
  coreCount: number;
  epicCount: number;
  psionicCount: number;
  parsedCount: number;
  droppedCount: number;
  droppedEntries: { name: string; reference: string; challengeRating: string; reason: string }[];
  catalogEntriesCount: number;
  customCount: number;
  legacyAliasCount: number;
  curatedOverlaysCount: number;
  multiAttackRawCount: number;
  acMismatchCount: number;
  acMismatchSamples: { name: string; statedAc: number; computedAc: number; rawArmorClass: string }[];
  untranslatedNameCount: number;
  supportBreakdown: Record<"executable" | "partial" | "pending", number>;
  tokenBreakdown: Record<"unique" | "generic" | "missing", number>;
}

export interface Phase0AuditReport {
  generatedFromCommit: string;
  upstreamSource: {
    repo: string;
    pinnedCommit: string;
    availableLocally: boolean;
  };
  currentInventory: {
    weapons: number;
    armorsExcludingNone: number;
    shieldsExcludingNone: number;
    goodsMundane: number;
    goodsPotions: number;
    wondrousAndRingsSpecific: number;
    masterworkGenerated: number;
    enhancedGenerated: number;
    spells: number;
    spellsMaxCircle: number;
    spellLists: string[];
    feats: number;
    featsByEffect: Record<"arena" | "sheet" | "none", number>;
    skills: number;
    classes: number;
    prestigeClasses: number;
    races: number;
  };
  upstreamInventory: {
    weaponsTableRows: number;
    armorAndShieldRows: number;
    specialMaterials: number;
    goodsAndServicesRows: number;
    tradeGoodsRows: number;
    potionsAndOilsRows: number;
    ringsRows: number;
    rodsRows: number;
    staffsRows: number;
    wandsRows: number;
    wondrousTableRows: number;
    wondrousUniqueEntries: number;
    specificArmors: number;
    specificShields: number;
    specificWeapons: number;
    armorSpecialAbilities: number;
    shieldSpecialAbilities: number;
    meleeWeaponSpecialAbilities: number;
    rangedWeaponSpecialAbilities: number;
    cursedItems: number;
    minorArtifacts: number;
    majorArtifacts: number;
    spells: number;
    spellsByCircle: Record<number, number>;
    featsCore: number;
    skillsCore: number;
    baseClasses: number;
    npcClasses: number;
    prestigeClasses: number;
    racesCore: number;
    conditionsCore: number;
  } | null;
  monsters: MonsterAuditReport;
  legacyIds: {
    weapons: string[];
    armors: string[];
    shields: string[];
    wondrousAndRings: string[];
    goods: string[];
    spells: string[];
    classes: string[];
    races: string[];
    skills: string[];
    monsterLegacyAliases: string[];
  };
}

const PINNED_SRD_COMMIT = "c7f30a0ce11a579f75456746f278a4c75f67b4c1";
const SIZE_AC_MOD: Record<string, number> = {
  fine: 8,
  diminutive: 4,
  tiny: 2,
  small: 1,
  medium: 0,
  large: -1,
  huge: -2,
  gargantuan: -4,
  colossal: -8,
};

function parseHtmlTables(md: string): { caption: string; rows: string[][] }[] {
  const tables: { caption: string; rows: string[][] }[] = [];
  for (const match of md.matchAll(/<table[^>]*>([\s\S]*?)<\/table>/gi)) {
    const html = match[1]!;
    const caption =
      html.match(/<caption>([\s\S]*?)<\/caption>/i)?.[1]?.replace(/<[^>]+>/g, "").trim() ?? "";
    const rows: string[][] = [];
    for (const tr of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = [...tr[1]!.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((td) =>
        td[1]!.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim(),
      );
      if (cells.length > 0) rows.push(cells);
    }
    tables.push({ caption, rows });
  }
  return tables;
}

function auditUpstream(srdDir: string): Phase0AuditReport["upstreamInventory"] {
  const read = (rel: string) => fs.readFileSync(path.join(srdDir, rel), "utf8");

  const eqTables = parseHtmlTables(read("basic-rules-and-legal/equipment.md"));
  const weaponsRows =
    eqTables
      .find((t) => t.caption === "Table: Weapons")
      ?.rows.filter(
        (r) =>
          r.length >= 6 &&
          r[0] !== "Simple Weapons" &&
          r[0] !== "Martial Weapons" &&
          r[0] !== "Exotic Weapons",
      ).length ?? 0;
  const armorRows =
    eqTables
      .find((t) => t.caption === "Table: Armor and Shields")
      ?.rows.filter((r) => r.length >= 6 && r[0] !== "Armor").length ?? 0;
  const goodsRows =
    eqTables
      .find((t) => t.caption === "Table: Goods and Services")
      ?.rows.filter((r) => r.length === 3 && r[0] !== "Item").length ?? 0;
  const tradeRows =
    eqTables
      .find((t) => t.caption === "Table: Trade Goods")
      ?.rows.filter((r) => r.length === 2 && r[0] !== "Cost").length ?? 0;

  const specialMaterials = (
    read("basic-rules-and-legal/special-materials.md").match(/^\*\*[A-Z][^*]+:\*\*/gm) ?? []
  ).length;

  const mi2 = parseHtmlTables(read("magic-items/magic-items-ii-armor-and-weapons.md"));
  const countMi2 = (cap: string) => (mi2.find((t) => t.caption === cap)?.rows.slice(1) ?? []).length;

  const mi3 = parseHtmlTables(read("magic-items/magic-items-iii-potions-rings-and-rods.md"));
  const mi4 = parseHtmlTables(read("magic-items/magic-items-iv-scrolls-staffs-and-wands.md"));
  const mi5Md = read("magic-items/magic-items-v-wondrous-items.md");
  const mi5 = parseHtmlTables(mi5Md);
  const mi6Md = read("magic-items/magic-items-vi-intelligent-cursed-and-artifacts.md");
  const mi6 = parseHtmlTables(mi6Md);

  const spellFiles = fs
    .readdirSync(path.join(srdDir, "spells"))
    .filter((f) => f.startsWith("spells-"))
    .sort();
  let spells = 0;
  const spellsByCircle: Record<number, number> = {
    0: 0,
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
    6: 0,
    7: 0,
    8: 0,
    9: 0,
  };
  for (const file of spellFiles) {
    const sections = read(path.join("spells", file)).split(/^## /m).slice(1);
    for (const sec of sections) {
      spells += 1;
      const lvlLine = sec.match(/\*\*Level:\*\*\s*(.+)/)?.[1] ?? "";
      const seen = new Set<number>();
      for (const part of lvlLine.split(",")) {
        const m = part.trim().match(/^.+?\s+(\d+)$/);
        if (m) seen.add(Number(m[1]));
      }
      for (const c of seen) {
        if (c >= 0 && c <= 9) spellsByCircle[c] = (spellsByCircle[c] ?? 0) + 1;
      }
    }
  }

  const featsCore = (read("basic-rules-and-legal/feats.md").match(/^### .+$/gm) ?? []).filter(
    (h) => !/^### (Fighter Bonus Feats|Item Creation Feats|Metamagic Feats|Feat Name)/i.test(h),
  ).length;
  const skillsI = (
    read("basic-rules-and-legal/skills-i.md").match(/^### .+?\(/gm) ?? []
  ).length;
  const skillsII = (
    read("basic-rules-and-legal/skills-ii.md").match(/^## .+?\(/gm) ?? []
  ).length;
  const clsI = (read("basic-rules-and-legal/character-classes-i.md").match(/^## .+$/gm) ?? []).length;
  const clsII = (
    read("basic-rules-and-legal/character-classes-ii.md").match(/^## .+$/gm) ?? []
  ).filter((h) => !/Multiclass/i.test(h)).length;
  const npcClasses = (read("basic-rules-and-legal/npc-classes.md").match(/^## .+$/gm) ?? []).length;
  const prestigeClasses = (
    read("basic-rules-and-legal/prestige-classes.md").match(/^## .+$/gm) ?? []
  ).filter((h) => !/Definitions of Terms/i.test(h)).length;
  const racesCore = (read("basic-rules-and-legal/races.md").match(/^## .+$/gm) ?? []).filter(
    (h) => !/Favored Class|Race and Languages|Small Characters/i.test(h),
  ).length;
  const conditionsCore = (
    read("basic-rules-and-legal/special-abilities-and-conditions.md").match(/^### .+$/gm) ?? []
  ).length;

  return {
    weaponsTableRows: weaponsRows,
    armorAndShieldRows: armorRows,
    specialMaterials,
    goodsAndServicesRows: goodsRows,
    tradeGoodsRows: tradeRows,
    potionsAndOilsRows:
      (mi3.find((t) => t.caption === "Table: Potions and Oils")?.rows.slice(1) ?? []).length,
    ringsRows: (mi3.find((t) => t.caption === "Table: Rings")?.rows.slice(1) ?? []).length,
    rodsRows: (mi3.find((t) => t.caption === "Table: Rods")?.rows.slice(1) ?? []).length,
    staffsRows: (mi4.find((t) => /Staffs/.test(t.caption))?.rows.slice(1) ?? []).length,
    wandsRows: (mi4.find((t) => /Wands/.test(t.caption))?.rows.slice(1) ?? []).length,
    wondrousTableRows: mi5
      .filter((t) => /Wondrous Items/.test(t.caption))
      .reduce((sum, t) => sum + Math.max(0, t.rows.length - 1), 0),
    wondrousUniqueEntries: (mi5Md.match(/^\*\*[A-Z][^*]+:\*\*/gm) ?? []).length,
    specificArmors: countMi2("Table: Specific Armors"),
    specificShields: countMi2("Table: Specific Shields"),
    specificWeapons: countMi2("Table: Specific Weapons"),
    armorSpecialAbilities: countMi2("Table: Armor Special Abilities"),
    shieldSpecialAbilities: countMi2("Table: Shield Special Abilities"),
    meleeWeaponSpecialAbilities: countMi2("Table: Melee Weapon Special Abilities"),
    rangedWeaponSpecialAbilities: countMi2("Table: Ranged Weapon Special Abilities"),
    cursedItems: (mi6.find((t) => t.caption === "Table: Specific Cursed Items")?.rows.slice(1) ?? [])
      .length,
    minorArtifacts: (
      mi6Md
        .split("## Minor Artifact Descriptions")[1]
        ?.split("## Major Artifact")[0]
        ?.match(/^\*\*[A-Z][^*]+:\*\*/gm) ?? []
    ).length,
    majorArtifacts: (
      mi6Md.split("## Major Artifact Descriptions")[1]?.match(/^\*\*[A-Z][^*]+:\*\*/gm) ?? []
    ).length,
    spells,
    spellsByCircle,
    featsCore,
    skillsCore: skillsI + skillsII,
    baseClasses: clsI + clsII,
    npcClasses,
    prestigeClasses,
    racesCore,
    conditionsCore,
  };
}

function auditMonsters(): MonsterAuditReport {
  const rows = rawMonsters as SrdMonsterRow[];
  const catalog = listMonsterCatalog();

  let epicCount = 0;
  let psionicCount = 0;
  let parsedCount = 0;
  let multiAttackRawCount = 0;
  let untranslatedNameCount = 0;
  const droppedEntries: MonsterAuditReport["droppedEntries"] = [];
  const acMismatchSamples: MonsterAuditReport["acMismatchSamples"] = [];
  let acMismatchCount = 0;

  for (const row of rows) {
    if (/Epic/i.test(row.reference)) epicCount += 1;
    else if (/Psionic/i.test(row.reference)) psionicCount += 1;

    const parsed = parseSrdMonster(row);
    if (!parsed) {
      droppedEntries.push({
        name: row.name,
        reference: row.reference,
        challengeRating: row.challenge_rating,
        reason:
          row.challenge_rating === "'"
            ? "CR corrompido (\"'\" em vez de \"1/2\")"
            : "Sem CR numérico ou ataque padrão executável",
      });
      continue;
    }
    parsedCount += 1;
    if (monsterNamePt(parsed.name) === parsed.name) untranslatedNameCount += 1;
    if (row.full_attack && /\band\b|\b[2-9]\s/i.test(row.full_attack)) multiAttackRawCount += 1;

    const statedMatch = row.armor_class.match(/^(?:AC\s+)?(\d+)/i);
    if (statedMatch) {
      const statedAc = Number(statedMatch[1]);
      const dexMod = Math.floor((parsed.abilities.dex - 10) / 2);
      const computedAc =
        10 +
        dexMod +
        (SIZE_AC_MOD[parsed.size] ?? 0) +
        parsed.armorBonus +
        parsed.shieldBonus +
        parsed.naturalArmor +
        (parsed.deflectionBonus ?? 0) +
        (parsed.miscAcBonus ?? 0);
      if (statedAc !== computedAc) {
        acMismatchCount += 1;
        if (acMismatchSamples.length < 12) {
          acMismatchSamples.push({
            name: row.name,
            statedAc,
            computedAc,
            rawArmorClass: row.armor_class,
          });
        }
      }
    }
  }

  const supportBreakdown = { executable: 0, partial: 0, pending: 0 };
  const tokenBreakdown = { unique: 0, generic: 0, missing: 0 };
  for (const entry of catalog) {
    supportBreakdown[entry.supportStatus] += 1;
    tokenBreakdown[entry.token] += 1;
  }

  return {
    rawJsonCount: rows.length,
    coreCount: rows.length - epicCount - psionicCount,
    epicCount,
    psionicCount,
    parsedCount,
    droppedCount: droppedEntries.length,
    droppedEntries,
    catalogEntriesCount: catalog.length,
    customCount: 2,
    legacyAliasCount: MONSTERS.length - catalog.length,
    curatedOverlaysCount: CURATED_MONSTER_OVERLAYS.size,
    multiAttackRawCount,
    acMismatchCount,
    acMismatchSamples,
    untranslatedNameCount,
    supportBreakdown,
    tokenBreakdown,
  };
}

export function runPhase0Audit(srdDir = path.resolve(process.cwd(), ".cache/srd-v3.5-md")): Phase0AuditReport {
  const hasUpstream = fs.existsSync(path.join(srdDir, "basic-rules-and-legal/legal-information.md"));
  const specificMagic = MAGIC_ITEMS.filter((item) => !item.id.startsWith("plus"));
  const enhancedMagic = MAGIC_ITEMS.filter((item) => item.id.startsWith("plus"));
  const goodsPotions = GOODS.filter((item) => item.id.startsWith("potion-"));
  const goodsMundane = GOODS.filter((item) => !item.id.startsWith("potion-"));

  return {
    generatedFromCommit: "83a190b",
    upstreamSource: {
      repo: "https://github.com/olimot/srd-v3.5-md",
      pinnedCommit: PINNED_SRD_COMMIT,
      availableLocally: hasUpstream,
    },
    currentInventory: {
      weapons: WEAPONS.length,
      armorsExcludingNone: ARMORS.filter((a) => a.id !== "none").length,
      shieldsExcludingNone: SHIELDS.filter((s) => s.id !== "none").length,
      goodsMundane: goodsMundane.length,
      goodsPotions: goodsPotions.length,
      wondrousAndRingsSpecific: specificMagic.length,
      masterworkGenerated: MASTERWORK_ITEMS.length,
      enhancedGenerated: enhancedMagic.length,
      spells: SPELLS.length,
      spellsMaxCircle: Math.max(...SPELLS.map((s) => s.level)),
      spellLists: [...new Set(SPELLS.flatMap((s) => s.classes))].sort(),
      feats: FEATS.length,
      featsByEffect: {
        arena: FEATS.filter((f) => f.effect === "arena").length,
        sheet: FEATS.filter((f) => f.effect === "sheet").length,
        none: FEATS.filter((f) => f.effect === "none").length,
      },
      skills: SKILLS.length,
      classes: CLASSES.length,
      prestigeClasses: 0,
      races: RACES.length,
    },
    upstreamInventory: hasUpstream ? auditUpstream(srdDir) : null,
    monsters: auditMonsters(),
    legacyIds: {
      weapons: WEAPONS.map((w) => w.id),
      armors: ARMORS.filter((a) => a.id !== "none").map((a) => a.id),
      shields: SHIELDS.filter((s) => s.id !== "none").map((s) => s.id),
      wondrousAndRings: specificMagic.map((m) => m.id),
      goods: GOODS.map((g) => g.id),
      spells: SPELLS.map((s) => s.id),
      classes: CLASSES.map((c) => c.id),
      races: RACES.map((r) => r.id),
      skills: SKILLS.map((s) => s.id),
      monsterLegacyAliases: ["kobold", "goblin", "skeleton", "orc", "zombie", "hobgoblin"],
    },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const report = runPhase0Audit();
  console.log(JSON.stringify(report, null, 2));
}
