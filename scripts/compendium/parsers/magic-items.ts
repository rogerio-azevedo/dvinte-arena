import fs from "node:fs";
import path from "node:path";
import { AURA_STRENGTH_PT, BODY_SLOT_PT, SCHOOL_PT } from "@/lib/data/compendium/glossary";
import {
  COMPENDIUM_RULESET,
  COMPENDIUM_RULES_VERSION,
  SRD_UPSTREAM_SOURCE,
} from "@/lib/data/compendium/legal";
import {
  EquipmentAbilityEntrySchema,
  MagicItemEntrySchema,
  PotionEntrySchema,
  type BodySlot,
  type EquipmentAbilityEntry,
  type MagicItemEntry,
  type PotionEntry,
  type SupportLevel,
  type TypedBonus,
} from "@/lib/data/compendium/schema";
import { ENTRY_EFFECT_MAP } from "../effect-map";
import { MAGIC_ITEM_NAMES_PT, TRANSLATIONS_PT_BR } from "../translations/pt-br";
import {
  extractBoldDescriptionBlocks,
  parseHtmlTables,
  parseMagicItemStatLine,
  parsePriceToCp,
  slugify,
  stripTrailingFootnoteDigits,
  tryParsePriceToCp,
} from "./shared";

const POTION_LEGACY_ID_MAP: Readonly<Record<string, string>> = {
  "potion-cure-light-wounds": "potion-cure-light",
  "potion-cure-moderate-wounds": "potion-cure-moderate",
  "potion-cure-serious-wounds": "potion-cure-serious",
};

const WONDROUS_LEGACY_ID_MAP: Readonly<Record<string, string>> = {
  "amulet-of-natural-armor-1": "amulet-natural-armor-1",
  "amulet-of-natural-armor-2": "amulet-natural-armor-2",
  "amulet-of-natural-armor-3": "amulet-natural-armor-3",
  "amulet-of-natural-armor-4": "amulet-natural-armor-4",
  "amulet-of-natural-armor-5": "amulet-natural-armor-5",
  "amulet-of-health-2": "amulet-health-2",
  "amulet-of-health-4": "amulet-health-4",
  "amulet-of-health-6": "amulet-health-6",
  "periapt-of-wisdom-2": "periapt-wisdom-2",
  "periapt-of-wisdom-4": "periapt-wisdom-4",
  "periapt-of-wisdom-6": "periapt-wisdom-6",
  "cloak-of-resistance-1": "cloak-resistance-1",
  "cloak-of-resistance-2": "cloak-resistance-2",
  "cloak-of-resistance-3": "cloak-resistance-3",
  "cloak-of-resistance-4": "cloak-resistance-4",
  "cloak-of-resistance-5": "cloak-resistance-5",
  "cloak-of-charisma-2": "cloak-charisma-2",
  "cloak-of-charisma-4": "cloak-charisma-4",
  "cloak-of-charisma-6": "cloak-charisma-6",
  "bracers-of-armor-1": "bracers-armor-1",
  "bracers-of-armor-2": "bracers-armor-2",
  "bracers-of-armor-3": "bracers-armor-3",
  "bracers-of-armor-4": "bracers-armor-4",
  "bracers-of-armor-5": "bracers-armor-5",
  "bracers-of-armor-6": "bracers-armor-6",
  "bracers-of-armor-7": "bracers-armor-7",
  "bracers-of-armor-8": "bracers-armor-8",
  "gauntlets-of-ogre-power": "gauntlets-ogre-power",
  "gloves-of-dexterity-2": "gloves-dexterity-2",
  "gloves-of-dexterity-4": "gloves-dexterity-4",
  "gloves-of-dexterity-6": "gloves-dexterity-6",
  "headband-of-intellect-2": "headband-intellect-2",
  "headband-of-intellect-4": "headband-intellect-4",
  "headband-of-intellect-6": "headband-intellect-6",
  "belt-of-giant-strength-4": "belt-giant-strength-4",
  "belt-of-giant-strength-6": "belt-giant-strength-6",
  "boots-of-striding-and-springing": "boots-striding",
};

function inferWondrousSlot(nameEn: string): BodySlot {
  const lower = nameEn.toLowerCase();
  if (/^(headband|helm|hat|circlet|crown|phylactery)/.test(lower)) return "head";
  if (/^(eyes|goggles|lens|spectacles)/.test(lower)) return "eyes";
  if (/^(amulet|brooch|medallion|necklace|periapt|scarab|talisman)/.test(lower)) return "neck";
  if (/^(cloak|cape|mantle|wings)/.test(lower)) return "shoulders";
  if (/^(robe|vestment)/.test(lower)) return "body";
  if (/^(vest|shirt)/.test(lower)) return "torso";
  if (/^(bracers|bracelet)/.test(lower)) return "arms";
  if (/^(gauntlet|gloves|glove)/.test(lower)) return "hands";
  if (/^(belt|girdle)/.test(lower)) return "waist";
  if (/^(boots|slippers|sandals|horseshoes)/.test(lower)) return "feet";
  return "slotless";
}

/** Extrai bônus passivos determinísticos e 100% fiéis ao SRD 3.5 para itens padrão. */
function extractStandardPassiveBonuses(
  id: string,
  nameEn: string,
): { bonuses: TypedBonus[]; support: SupportLevel; effectRef?: string } | null {
  const lower = nameEn.toLowerCase();

  const plusMatch = lower.match(/\+(\d+)/);
  const plus = plusMatch ? Number(plusMatch[1]) : 0;

  if (/^ring of protection \+(\d+)$/.test(lower) && plus > 0) {
    return {
      bonuses: [{ target: "ac", bonusType: "deflection", amount: plus }],
      support: "automated",
      effectRef: "bonus.passive.deflection-ac",
    };
  }
  if (id === "ring-force-shield") {
    return {
      bonuses: [{ target: "ac", bonusType: "shield", amount: 2 }],
      support: "automated",
      effectRef: "bonus.passive.shield-ac",
    };
  }
  if (id === "ring-freedom-of-movement") {
    return {
      bonuses: [],
      support: "automated",
      effectRef: "effect.passive.freedom-of-movement",
    };
  }
  if (/^ring of climbing$/.test(lower)) {
    return {
      bonuses: [{ target: "skill", bonusType: "competence", skillId: "climb", amount: 5 }],
      support: "automated",
      effectRef: "bonus.passive.skill",
    };
  }
  if (/^ring of climbing, improved$/.test(lower)) {
    return {
      bonuses: [{ target: "skill", bonusType: "competence", skillId: "climb", amount: 10 }],
      support: "automated",
      effectRef: "bonus.passive.skill",
    };
  }
  if (/^ring of jumping$/.test(lower)) {
    return {
      bonuses: [{ target: "skill", bonusType: "competence", skillId: "jump", amount: 5 }],
      support: "automated",
      effectRef: "bonus.passive.skill",
    };
  }
  if (/^ring of jumping, improved$/.test(lower)) {
    return {
      bonuses: [{ target: "skill", bonusType: "competence", skillId: "jump", amount: 10 }],
      support: "automated",
      effectRef: "bonus.passive.skill",
    };
  }
  if (/^ring of swimming$/.test(lower)) {
    return {
      bonuses: [{ target: "skill", bonusType: "competence", skillId: "swim", amount: 5 }],
      support: "automated",
      effectRef: "bonus.passive.skill",
    };
  }
  if (/^ring of swimming, improved$/.test(lower)) {
    return {
      bonuses: [{ target: "skill", bonusType: "competence", skillId: "swim", amount: 10 }],
      support: "automated",
      effectRef: "bonus.passive.skill",
    };
  }
  if (/^amulet of natural armor \+(\d+)$/.test(lower) && plus > 0) {
    return {
      bonuses: [{ target: "ac", bonusType: "natural", amount: plus }],
      support: "automated",
      effectRef: "bonus.passive.natural-armor",
    };
  }
  if (/^cloak of resistance \+(\d+)$/.test(lower) && plus > 0) {
    return {
      bonuses: [{ target: "save", bonusType: "resistance", saveType: "all", amount: plus }],
      support: "automated",
      effectRef: "bonus.passive.resistance-saves",
    };
  }
  if (/^bracers of armor \+(\d+)$/.test(lower) && plus > 0) {
    return {
      bonuses: [{ target: "ac", bonusType: "armor", amount: plus }],
      support: "automated",
      effectRef: "bonus.passive.armor-ac",
    };
  }
  if (/^amulet of health \+(\d+)$/.test(lower) && plus > 0) {
    return {
      bonuses: [{ target: "ability", bonusType: "enhancement", ability: "con", amount: plus }],
      support: "automated",
      effectRef: "bonus.passive.ability",
    };
  }
  if (/^belt of giant strength \+(\d+)$/.test(lower) && plus > 0) {
    return {
      bonuses: [{ target: "ability", bonusType: "enhancement", ability: "str", amount: plus }],
      support: "automated",
      effectRef: "bonus.passive.ability",
    };
  }
  if (id === "gauntlets-ogre-power") {
    return {
      bonuses: [{ target: "ability", bonusType: "enhancement", ability: "str", amount: 2 }],
      support: "automated",
      effectRef: "bonus.passive.ability",
    };
  }
  if (/^gloves of dexterity \+(\d+)$/.test(lower) && plus > 0) {
    return {
      bonuses: [{ target: "ability", bonusType: "enhancement", ability: "dex", amount: plus }],
      support: "automated",
      effectRef: "bonus.passive.ability",
    };
  }
  if (/^headband of intellect \+(\d+)$/.test(lower) && plus > 0) {
    return {
      bonuses: [{ target: "ability", bonusType: "enhancement", ability: "int", amount: plus }],
      support: "automated",
      effectRef: "bonus.passive.ability",
    };
  }
  if (/^periapt of wisdom \+(\d+)$/.test(lower) && plus > 0) {
    return {
      bonuses: [{ target: "ability", bonusType: "enhancement", ability: "wis", amount: plus }],
      support: "automated",
      effectRef: "bonus.passive.ability",
    };
  }
  if (/^cloak of charisma \+(\d+)$/.test(lower) && plus > 0) {
    return {
      bonuses: [{ target: "ability", bonusType: "enhancement", ability: "cha", amount: plus }],
      support: "automated",
      effectRef: "bonus.passive.ability",
    };
  }
  if (id === "boots-striding") {
    return {
      bonuses: [
        { target: "speed", bonusType: "enhancement", amount: 10 },
        { target: "skill", bonusType: "competence", skillId: "jump", amount: 5 },
      ],
      support: "automated",
      effectRef: "bonus.passive.speed-and-skill",
    };
  }
  if (id === "boots-of-elvenkind") {
    return {
      bonuses: [{ target: "skill", bonusType: "competence", skillId: "move-silently", amount: 5 }],
      support: "automated",
      effectRef: "bonus.passive.skill",
    };
  }
  if (id === "cloak-of-elvenkind") {
    return {
      bonuses: [{ target: "skill", bonusType: "competence", skillId: "hide", amount: 5 }],
      support: "automated",
      effectRef: "bonus.passive.skill",
    };
  }
  if (id === "eyes-of-the-eagle") {
    return {
      bonuses: [{ target: "skill", bonusType: "competence", skillId: "spot", amount: 5 }],
      support: "automated",
      effectRef: "bonus.passive.skill",
    };
  }
  if (id === "goggles-of-minute-seeing") {
    return {
      bonuses: [{ target: "skill", bonusType: "competence", skillId: "search", amount: 5 }],
      support: "automated",
      effectRef: "bonus.passive.skill",
    };
  }
  if (id === "gloves-of-swimming-and-climbing") {
    return {
      bonuses: [
        { target: "skill", bonusType: "competence", skillId: "swim", amount: 5 },
        { target: "skill", bonusType: "competence", skillId: "climb", amount: 5 },
      ],
      support: "automated",
      effectRef: "bonus.passive.skill",
    };
  }
  return null;
}

function formatAuraPt(aura?: { strength: string; schools: string[] }): string {
  if (!aura) return "aura mágica variável";
  const str = AURA_STRENGTH_PT[aura.strength] ?? aura.strength;
  const schools = aura.schools.map((s) => SCHOOL_PT[s] ?? s).join(" e ");
  return `${schools} ${str.toLowerCase()}`;
}

function findDescriptionBlock(
  blocks: Map<string, { title: string; text: string }>,
  rawName: string,
): { title: string; text: string } | undefined {
  const candidates = [
    slugify(rawName),
    slugify(rawName.replace(/\s*\+\d+.*$/i, "")),
    slugify(rawName.replace(/,\s*(lesser|greater|minor|major|improved|type\s+[ivx]+|\d+.*|pair).*$/i, "")),
    slugify(rawName.replace(/\s*\([^)]+\)/g, "")),
    slugify(rawName.replace(/\s+type\s+[ivx]+$/i, "")),
    slugify(rawName.replace(/,\s*\d+\s*ft\.?.*$/i, "")),
  ];
  for (const key of candidates) {
    if (key && blocks.has(key)) return blocks.get(key);
  }
  // Fallback por prefixo mais longo compatível
  const fullSlug = slugify(rawName);
  let best: { key: string; val: { title: string; text: string } } | null = null;
  for (const [key, val] of blocks) {
    if (fullSlug.startsWith(`${key}-`) && (!best || key.length > best.key.length)) {
      best = { key, val };
    }
  }
  return best?.val;
}

export function extractAllPotionsAndOils(srdDir: string): PotionEntry[] {
  const file = "magic-items/magic-items-iii-potions-rings-and-rods.md";
  const md = fs.readFileSync(path.join(srdDir, file), "utf8");
  const tables = parseHtmlTables(md);
  const table = tables.find((t) => t.caption === "Table: Potions and Oils");
  if (!table) throw new Error("Table: Potions and Oils não encontrada");

  const entries: PotionEntry[] = [];
  const usedIds = new Set<string>();

  for (const row of table.rows.slice(1)) {
    if (row.length < 5) continue;
    const rawName = stripTrailingFootnoteDigits(row[3]!);
    const priceCp = parsePriceToCp(row[4]!);

    const isOil = /\(oil\)/i.test(rawName) && !/\(potion/i.test(rawName);
    const form: "potion" | "oil" = isOil ? "oil" : "potion";
    const baseName = rawName.replace(/\s*\((?:potion|oil|potion or oil)\)\s*$/i, "").trim();
    const rawId = `${form}-${slugify(baseName)}`;
    const id = POTION_LEGACY_ID_MAP[rawId] ?? rawId;
    if (usedIds.has(id)) continue;
    usedIds.add(id);

    // Estima círculo e NC mínimos da tabela padrão SRD 3.5 pelo preço
    const spellLevel = priceCp <= 10_000 ? 1 : priceCp <= 60_000 ? 2 : 3;
    const casterLevel =
      priceCp <= 5_000
        ? 1
        : priceCp <= 10_000
          ? 2
          : priceCp <= 30_000
            ? 3
            : priceCp <= 60_000
              ? 6
              : priceCp <= 75_000
                ? 5
                : Math.min(20, Math.max(5, Math.round(priceCp / (spellLevel * 5_000))));

    const spellBaseName = baseName
      .replace(/\s*\+\d+$/i, "")
      .replace(/\s*\((?:type|alignment)\)/gi, "")
      .replace(/\s+\d+(?:\/magic)?$/i, "")
      .trim();
    const spellId = slugify(spellBaseName);

    const tr = TRANSLATIONS_PT_BR[id];
    const fx = ENTRY_EFFECT_MAP[id];
    const nameEn = `${form === "oil" ? "Oil" : "Potion"} of ${baseName}`;
    const namePt =
      tr?.namePt ??
      MAGIC_ITEM_NAMES_PT[id] ??
      `${form === "oil" ? "Óleo" : "Poção"} de ${baseName}`;

    entries.push(
      PotionEntrySchema.parse({
        id,
        kind: "potion",
        form,
        slot: "consumable",
        ruleset: COMPENDIUM_RULESET,
        rulesVersion: COMPENDIUM_RULES_VERSION,
        editionScope: "core",
        namePt,
        nameEn,
        aliases: [
          ...(tr?.aliases ?? []),
          nameEn.toLowerCase(),
          namePt.toLowerCase(),
          baseName.toLowerCase(),
          rawId,
        ].filter((v, i, arr) => v.length > 0 && arr.indexOf(v) === i),
        tags: fx?.tags ?? [form === "oil" ? "oleo" : "pocao", "consumivel", "magico"],
        source: {
          collection: SRD_UPSTREAM_SOURCE.collection,
          file,
          anchor: `table-potions-and-oils#${id}`,
          commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
          license: SRD_UPSTREAM_SOURCE.license,
          oglStatus: "open-game-content",
        },
        translation: {
          status: tr?.status ?? (MAGIC_ITEM_NAMES_PT[id] ? "reviewed-pt" : "structured-pt"),
          wave: tr?.wave ?? (MAGIC_ITEM_NAMES_PT[id] ? 1 : 2),
        },
        summaryPt:
          tr?.summaryPt ??
          `${form === "oil" ? "Óleo mágico" : "Poção mágica"} de uso único (NC ${casterLevel}º · ${row[4]}).`,
        descriptionPt:
          tr?.descriptionPt ??
          `${namePt}. Reproduz o efeito de ${baseName} com nível de conjurador ${casterLevel}º (uso único). ${form === "oil" ? "Aplicar o óleo em um objeto é uma ação padrão que provoca ataques de oportunidade." : "Beber a poção é uma ação padrão que provoca ataques de oportunidade; criaturas incorpóreas não podem ingeri-la."}`,
        descriptionEn: `${nameEn}: single-use ${form} replicating ${baseName} (CL ${casterLevel}, Market Price ${row[4]}).`,
        support: fx?.support ?? "reference",
        supportedModes: fx?.supportedModes ?? ["compendium", "shop", "sheet", "mesa"],
        limitationsPt: fx?.limitationsPt,
        effectRef: fx?.effectRef,
        relatedIds: fx?.relatedIds ?? [],
        spellId,
        spellLevel,
        casterLevel,
        price: { kind: "priced", amountCp: priceCp },
        weightLb: 0.1,
        aura: {
          strength: casterLevel >= 12 ? "strong" : casterLevel >= 6 ? "moderate" : "faint",
          schools: [/cure|heal|restoration/i.test(baseName) ? "conjuration" : "transmutation"],
        },
        activation: form === "oil" ? "apply" : "drink",
        singleUse: true,
        prerequisites: {
          feats: ["brew-potion"],
          spells: [spellId],
          minCasterLevel: casterLevel,
        },
        bonuses: fx?.bonuses ?? [],
      }),
    );
  }

  return entries.sort((a, b) => a.id.localeCompare(b.id));
}

export function extractAllEquipmentAbilities(srdDir: string): EquipmentAbilityEntry[] {
  const file = "magic-items/magic-items-ii-armor-and-weapons.md";
  const md = fs.readFileSync(path.join(srdDir, file), "utf8");
  const tables = parseHtmlTables(md);
  const descBlocks = extractBoldDescriptionBlocks(md);

  const tableSpecs: {
    caption: string;
    target: "armor" | "shield" | "melee-weapon" | "ranged-weapon";
  }[] = [
    { caption: "Table: Armor Special Abilities", target: "armor" },
    { caption: "Table: Shield Special Abilities", target: "shield" },
    { caption: "Table: Melee Weapon Special Abilities", target: "melee-weapon" },
    { caption: "Table: Ranged Weapon Special Abilities", target: "ranged-weapon" },
  ];

  const byId = new Map<
    string,
    {
      id: string;
      nameEn: string;
      appliesTo: Set<"armor" | "shield" | "melee-weapon" | "ranged-weapon">;
      pricing: EquipmentAbilityEntry["pricing"];
      rawModifier: string;
    }
  >();

  for (const spec of tableSpecs) {
    const table = tables.find((t) => t.caption === spec.caption);
    if (!table) continue;
    for (const row of table.rows.slice(1)) {
      if (row.length < 5) continue;
      const nameEn = stripTrailingFootnoteDigits(row[3]!);
      if (/roll again/i.test(nameEn)) continue;
      const modRaw = stripTrailingFootnoteDigits(row[4]!);
      const bonusMatch = modRaw.match(/^\+(\d+)\s+bonus/i);
      const flatCp = bonusMatch ? null : tryParsePriceToCp(modRaw);
      if (!bonusMatch && flatCp === null) continue;

      const pricing: EquipmentAbilityEntry["pricing"] = bonusMatch
        ? { kind: "bonus-equivalent", bonusEquivalent: Number(bonusMatch[1]) }
        : { kind: "flat-cp", amountCp: flatCp! };

      // Distingue habilidades de mesmo nome com preços distintos entre armadura/escudo/arma
      const baseSlug = slugify(nameEn);
      const groupPrefix =
        spec.target === "armor" || spec.target === "shield" ? "prot" : "weap";
      const id = `ability-${groupPrefix}-${baseSlug}`;

      const existing = byId.get(id);
      if (existing) {
        existing.appliesTo.add(spec.target);
      } else {
        byId.set(id, {
          id,
          nameEn,
          appliesTo: new Set([spec.target]),
          pricing,
          rawModifier: modRaw,
        });
      }
    }
  }

  const entries: EquipmentAbilityEntry[] = [];
  for (const item of byId.values()) {
    const desc = findDescriptionBlock(descBlocks, item.nameEn);
    const stats = desc ? parseMagicItemStatLine(desc.text) : null;
    const costLabel =
      item.pricing.kind === "bonus-equivalent"
        ? `equivalente a +${item.pricing.bonusEquivalent}`
        : `+${(item.pricing.amountCp / 100).toLocaleString("pt-BR")} PO`;

    entries.push(
      EquipmentAbilityEntrySchema.parse({
        id: item.id,
        kind: "equipment-ability",
        ruleset: COMPENDIUM_RULESET,
        rulesVersion: COMPENDIUM_RULES_VERSION,
        editionScope: "core",
        namePt: MAGIC_ITEM_NAMES_PT[item.id] ?? item.nameEn,
        nameEn: item.nameEn,
        aliases: [item.nameEn.toLowerCase(), slugify(item.nameEn)],
        tags: ["propriedade-especial", ...item.appliesTo],
        source: {
          collection: SRD_UPSTREAM_SOURCE.collection,
          file,
          anchor: `special-abilities#${item.id}`,
          commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
          license: SRD_UPSTREAM_SOURCE.license,
          oglStatus: "open-game-content",
        },
        translation: {
          status: MAGIC_ITEM_NAMES_PT[item.id] ? "reviewed-pt" : "structured-pt",
          wave: MAGIC_ITEM_NAMES_PT[item.id] ? 1 : 2,
        },
        summaryPt: `Propriedade mágica especial (${costLabel}).`,
        descriptionPt: `Propriedade especial de equipamento (${item.nameEn}). Modificador de preço: ${costLabel}${stats?.casterLevel ? `; NC ${stats.casterLevel}º` : ""}${stats?.aura ? `; aura de ${formatAuraPt(stats.aura)}` : ""}.`,
        descriptionEn: desc?.text ?? `${item.nameEn}: Base Price Modifier ${item.rawModifier}.`,
        support: "reference",
        supportedModes: ["compendium", "shop", "sheet", "mesa"],
        relatedIds: [],
        appliesTo: [...item.appliesTo].sort(),
        pricing: item.pricing,
        ...(stats?.aura ? { aura: stats.aura } : {}),
        ...(stats?.casterLevel ? { casterLevel: stats.casterLevel } : {}),
        bonuses: [],
      }),
    );
  }

  return entries.sort((a, b) => a.id.localeCompare(b.id));
}

export function extractAllMagicItems(srdDir: string): MagicItemEntry[] {
  const entries: MagicItemEntry[] = [];
  const usedIds = new Set<string>();

  const claimId = (preferred: string): string => {
    if (!usedIds.has(preferred)) {
      usedIds.add(preferred);
      return preferred;
    }
    let i = 2;
    while (usedIds.has(`${preferred}-${i}`)) i += 1;
    const next = `${preferred}-${i}`;
    usedIds.add(next);
    return next;
  };

  // 1. Specific Armors, Specific Shields, Specific Weapons (magic-items-ii)
  {
    const file = "magic-items/magic-items-ii-armor-and-weapons.md";
    const md = fs.readFileSync(path.join(srdDir, file), "utf8");
    const tables = parseHtmlTables(md);
    const blocks = extractBoldDescriptionBlocks(md);

    const groups: {
      caption: string;
      category: "specific-armor" | "specific-shield" | "specific-weapon";
      slot: BodySlot;
      prefix: string;
    }[] = [
      { caption: "Table: Specific Armors", category: "specific-armor", slot: "armor", prefix: "specific-armor" },
      { caption: "Table: Specific Shields", category: "specific-shield", slot: "shield", prefix: "specific-shield" },
      { caption: "Table: Specific Weapons", category: "specific-weapon", slot: "weapon", prefix: "specific-weapon" },
    ];

    for (const group of groups) {
      const table = tables.find((t) => t.caption === group.caption);
      if (!table) continue;
      for (const row of table.rows.slice(1)) {
        if (row.length < 5) continue;
        const nameEn = stripTrailingFootnoteDigits(row[3]!);
        const priceCp = tryParsePriceToCp(row[4]!);
        if (priceCp === null) continue;
        const id = claimId(`${group.prefix}-${slugify(nameEn)}`);
        const desc = findDescriptionBlock(blocks, nameEn);
        const stats = desc ? parseMagicItemStatLine(desc.text) : null;
        const namePt = MAGIC_ITEM_NAMES_PT[id] ?? nameEn;

        entries.push(
          MagicItemEntrySchema.parse({
            id,
            kind: "magic-item",
            category: group.category,
            slot: group.slot,
            ruleset: COMPENDIUM_RULESET,
            rulesVersion: COMPENDIUM_RULES_VERSION,
            editionScope: "core",
            namePt,
            nameEn,
            aliases: [nameEn.toLowerCase(), namePt.toLowerCase(), slugify(nameEn)],
            tags: ["item-magico", group.category, group.slot],
            source: {
              collection: SRD_UPSTREAM_SOURCE.collection,
              file,
              anchor: `${group.category}#${id}`,
              commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
              license: SRD_UPSTREAM_SOURCE.license,
              oglStatus: "open-game-content",
            },
            translation: { status: MAGIC_ITEM_NAMES_PT[id] ? "reviewed-pt" : "structured-pt", wave: 2 },
            summaryPt: `${BODY_SLOT_PT[group.slot]} mágico específico (${row[4]}${stats?.casterLevel ? ` · NC ${stats.casterLevel}º` : ""}).`,
            descriptionPt: `${namePt} (${BODY_SLOT_PT[group.slot]} específico). Preço de mercado: ${row[4]}${stats?.casterLevel ? `; NC ${stats.casterLevel}º` : ""}${stats?.aura ? `; aura de ${formatAuraPt(stats.aura)}` : ""}.`,
            descriptionEn: desc?.text ?? `${nameEn}: Market Price ${row[4]}.`,
            support: "reference",
            supportedModes: ["compendium", "shop", "sheet", "mesa"],
            relatedIds: [],
            price: { kind: "priced", amountCp: priceCp },
            weightLb: stats?.weightLb ?? null,
            ...(stats?.aura ? { aura: stats.aura } : {}),
            ...(stats?.casterLevel ? { casterLevel: stats.casterLevel } : {}),
            activation: "continuous",
            prerequisites: {
              feats: stats?.feats.length ? stats.feats : ["craft-magic-arms-and-armor"],
              spells: stats?.spells ?? [],
            },
            bonuses: [],
          }),
        );
      }
    }
  }

  // 2. Rings & Rods (magic-items-iii)
  {
    const file = "magic-items/magic-items-iii-potions-rings-and-rods.md";
    const md = fs.readFileSync(path.join(srdDir, file), "utf8");
    const tables = parseHtmlTables(md);
    const ringSection = md.split("## Ring Descriptions")[1]?.split("## Rods")[0] ?? "";
    const rodSection = md.split("## Rod Descriptions")[1] ?? "";
    const ringBlocks = extractBoldDescriptionBlocks(ringSection);
    const rodBlocks = extractBoldDescriptionBlocks(rodSection);

    const ringsTable = tables.find((t) => t.caption === "Table: Rings");
    for (const row of ringsTable?.rows.slice(1) ?? []) {
      if (row.length < 5) continue;
      const shortNameEn = stripTrailingFootnoteDigits(row[3]!);
      const priceCp = tryParsePriceToCp(row[4]!);
      if (priceCp === null) continue;
      const fullNameEn = /^ring\b/i.test(shortNameEn) ? shortNameEn : `Ring of ${shortNameEn}`;
      const id = claimId(`ring-${slugify(shortNameEn)}`);
      const desc = findDescriptionBlock(ringBlocks, shortNameEn);
      const stats = desc ? parseMagicItemStatLine(desc.text) : null;
      const passive = extractStandardPassiveBonuses(id, fullNameEn);
      const tr = TRANSLATIONS_PT_BR[id];
      const fx = ENTRY_EFFECT_MAP[id];
      const namePt = tr?.namePt ?? MAGIC_ITEM_NAMES_PT[id] ?? `Anel de ${shortNameEn}`;

      entries.push(
        MagicItemEntrySchema.parse({
          id,
          kind: "magic-item",
          category: "ring",
          slot: "ring",
          ruleset: COMPENDIUM_RULESET,
          rulesVersion: COMPENDIUM_RULES_VERSION,
          editionScope: "core",
          namePt,
          nameEn: fullNameEn,
          aliases: [
            ...(tr?.aliases ?? []),
            fullNameEn.toLowerCase(),
            shortNameEn.toLowerCase(),
            namePt.toLowerCase(),
          ].filter((v, i, arr) => arr.indexOf(v) === i),
          tags: fx?.tags ?? ["item-magico", "anel", "ring"],
          source: {
            collection: SRD_UPSTREAM_SOURCE.collection,
            file,
            anchor: `table-rings#${id}`,
            commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
            license: SRD_UPSTREAM_SOURCE.license,
            oglStatus: "open-game-content",
          },
          translation: {
            status: tr?.status ?? (MAGIC_ITEM_NAMES_PT[id] ? "reviewed-pt" : "structured-pt"),
            wave: tr?.wave ?? (MAGIC_ITEM_NAMES_PT[id] ? 1 : 2),
          },
          summaryPt:
            tr?.summaryPt ??
            (passive?.bonuses[0]?.bonusType === "deflection"
              ? `+${passive.bonuses[0].amount} de deflexão na CA.`
              : passive?.bonuses[0]?.bonusType === "shield"
                ? `+${passive.bonuses[0].amount} de escudo na CA, sem penalidade de armadura.`
                : passive?.bonuses[0]?.target === "skill"
                  ? `+${passive.bonuses[0].amount} de competência em perícia.`
                  : `Anel mágico (${row[4]}${stats?.casterLevel ? ` · NC ${stats.casterLevel}º` : ""}).`),
          descriptionPt:
            tr?.descriptionPt ??
            `${namePt}. Anel mágico (preço de mercado ${row[4]}${stats?.casterLevel ? `; NC ${stats.casterLevel}º` : ""}${stats?.aura ? `; aura de ${formatAuraPt(stats.aura)}` : ""}). Um personagem pode usar no máximo dois anéis mágicos ativos simultaneamente.`,
          descriptionEn: desc?.text ?? `${fullNameEn}: Market Price ${row[4]}.`,
          support: fx?.support ?? passive?.support ?? "reference",
          supportedModes:
            fx?.supportedModes ??
            (passive
              ? ["compendium", "sheet", "shop", "arena", "story", "mesa"]
              : ["compendium", "shop", "sheet", "mesa"]),
          effectRef: fx?.effectRef ?? passive?.effectRef,
          relatedIds: [],
          price: { kind: "priced", amountCp: priceCp },
          weightLb: 0,
          ...(stats?.aura ? { aura: stats.aura } : {}),
          ...(stats?.casterLevel ? { casterLevel: stats.casterLevel } : {}),
          activation: passive ? "continuous" : "command-word",
          ...(id === "ring-ram" ? { maxCharges: 50 } : {}),
          ...(id === "ring-three-wishes" ? { maxCharges: 3 } : {}),
          prerequisites: {
            feats: stats?.feats.length ? stats.feats : ["forge-ring"],
            spells: stats?.spells ?? [],
          },
          bonuses: fx?.bonuses ?? passive?.bonuses ?? [],
        }),
      );
    }

    const rodsTable = tables.find((t) => t.caption === "Table: Rods");
    for (const row of rodsTable?.rows.slice(1) ?? []) {
      if (row.length < 4) continue;
      const shortNameEn = stripTrailingFootnoteDigits(row[2]!);
      const priceCp = tryParsePriceToCp(row[3]!);
      if (priceCp === null) continue;
      const fullNameEn = /rod/i.test(shortNameEn) ? shortNameEn : `Rod of ${shortNameEn}`;
      const id = claimId(`rod-${slugify(shortNameEn)}`);
      const desc = findDescriptionBlock(rodBlocks, shortNameEn);
      const stats = desc ? parseMagicItemStatLine(desc.text) : null;
      const namePt = MAGIC_ITEM_NAMES_PT[id] ?? `Bastão (${shortNameEn})`;

      entries.push(
        MagicItemEntrySchema.parse({
          id,
          kind: "magic-item",
          category: "rod",
          slot: "slotless",
          ruleset: COMPENDIUM_RULESET,
          rulesVersion: COMPENDIUM_RULES_VERSION,
          editionScope: "core",
          namePt,
          nameEn: fullNameEn,
          aliases: [fullNameEn.toLowerCase(), shortNameEn.toLowerCase(), namePt.toLowerCase()],
          tags: ["item-magico", "bastao", "rod"],
          source: {
            collection: SRD_UPSTREAM_SOURCE.collection,
            file,
            anchor: `table-rods#${id}`,
            commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
            license: SRD_UPSTREAM_SOURCE.license,
            oglStatus: "open-game-content",
          },
          translation: { status: MAGIC_ITEM_NAMES_PT[id] ? "reviewed-pt" : "structured-pt", wave: 2 },
          summaryPt: `Bastão mágico (${row[3]}${stats?.casterLevel ? ` · NC ${stats.casterLevel}º` : ""}).`,
          descriptionPt: `${namePt}. Bastão mágico (${row[3]}${stats?.casterLevel ? `; NC ${stats.casterLevel}º` : ""}${stats?.aura ? `; aura de ${formatAuraPt(stats.aura)}` : ""}).`,
          descriptionEn: desc?.text ?? `${fullNameEn}: Market Price ${row[3]}.`,
          support: "reference",
          supportedModes: ["compendium", "shop", "sheet", "mesa"],
          relatedIds: [],
          price: { kind: "priced", amountCp: priceCp },
          weightLb: stats?.weightLb ?? 5,
          ...(stats?.aura ? { aura: stats.aura } : {}),
          ...(stats?.casterLevel ? { casterLevel: stats.casterLevel } : {}),
          activation: "command-word",
          ...(/metamagic/i.test(shortNameEn) ? { usesPerDay: 3 } : {}),
          prerequisites: {
            feats: stats?.feats.length ? stats.feats : ["craft-rod"],
            spells: stats?.spells ?? [],
          },
          bonuses: [],
        }),
      );
    }
  }

  // 3. Staffs & Wands (magic-items-iv)
  {
    const file = "magic-items/magic-items-iv-scrolls-staffs-and-wands.md";
    const md = fs.readFileSync(path.join(srdDir, file), "utf8");
    const tables = parseHtmlTables(md);
    const staffSection = md.split("## Staff Descriptions")[1]?.split("## Wands")[0] ?? "";
    const staffBlocks = extractBoldDescriptionBlocks(staffSection);

    const staffsTable = tables.find((t) => t.caption === "Table: Staffs");
    for (const row of staffsTable?.rows.slice(1) ?? []) {
      if (row.length < 4) continue;
      const shortNameEn = stripTrailingFootnoteDigits(row[2]!);
      const priceCp = tryParsePriceToCp(row[3]!);
      if (priceCp === null) continue;
      const fullNameEn = /^staff\b/i.test(shortNameEn) ? shortNameEn : `Staff of ${shortNameEn}`;
      const id = claimId(`staff-${slugify(shortNameEn)}`);
      const desc = findDescriptionBlock(staffBlocks, shortNameEn);
      const stats = desc ? parseMagicItemStatLine(desc.text) : null;
      const namePt = MAGIC_ITEM_NAMES_PT[id] ?? `Cajado de ${shortNameEn}`;

      entries.push(
        MagicItemEntrySchema.parse({
          id,
          kind: "magic-item",
          category: "staff",
          slot: "slotless",
          ruleset: COMPENDIUM_RULESET,
          rulesVersion: COMPENDIUM_RULES_VERSION,
          editionScope: "core",
          namePt,
          nameEn: fullNameEn,
          aliases: [fullNameEn.toLowerCase(), shortNameEn.toLowerCase(), namePt.toLowerCase()],
          tags: ["item-magico", "cajado", "staff", "cargas"],
          source: {
            collection: SRD_UPSTREAM_SOURCE.collection,
            file,
            anchor: `table-staffs#${id}`,
            commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
            license: SRD_UPSTREAM_SOURCE.license,
            oglStatus: "open-game-content",
          },
          translation: { status: MAGIC_ITEM_NAMES_PT[id] ? "reviewed-pt" : "structured-pt", wave: 2 },
          summaryPt: `Cajado mágico com 50 cargas (${row[3]}${stats?.casterLevel ? ` · NC ${stats.casterLevel}º` : ""}).`,
          descriptionPt: `${namePt}. Cajado mágico recém-criado possui 50 cargas e usa ativação por gatilho de magia (${row[3]}${stats?.casterLevel ? `; NC ${stats.casterLevel}º` : ""}).`,
          descriptionEn: desc?.text ?? `${fullNameEn}: 50 charges, Market Price ${row[3]}.`,
          support: "reference",
          supportedModes: ["compendium", "shop", "sheet", "mesa"],
          relatedIds: [],
          price: { kind: "priced", amountCp: priceCp },
          weightLb: stats?.weightLb ?? 5,
          ...(stats?.aura ? { aura: stats.aura } : {}),
          ...(stats?.casterLevel ? { casterLevel: stats.casterLevel } : {}),
          activation: "spell-trigger",
          maxCharges: 50,
          prerequisites: {
            feats: stats?.feats.length ? stats.feats : ["craft-staff"],
            spells: stats?.spells ?? [],
          },
          bonuses: [],
        }),
      );
    }

    const wandsTable = tables.find((t) => t.caption === "Table: Wands");
    for (const row of wandsTable?.rows.slice(1) ?? []) {
      if (row.length < 5) continue;
      const spellRaw = stripTrailingFootnoteDigits(row[3]!);
      const priceCp = tryParsePriceToCp(row[4]!);
      if (priceCp === null) continue;
      const clMatch = spellRaw.match(/\((\d+)(?:st|nd|rd|th)(?:[-\s]+level\s+caster)?\)/i);
      const spellBase = spellRaw.replace(/\s*\([^)]+\)/g, "").trim();
      const id = claimId(`wand-${slugify(spellRaw)}`);
      const fullNameEn = `Wand of ${spellRaw}`;
      const namePt = MAGIC_ITEM_NAMES_PT[id] ?? `Varinha de ${spellRaw}`;
      const casterLevel = clMatch
        ? Number(clMatch[1])
        : priceCp <= 75_000
          ? 1
          : priceCp <= 450_000
            ? 3
            : priceCp <= 1_125_000
              ? 5
              : 7;

      entries.push(
        MagicItemEntrySchema.parse({
          id,
          kind: "magic-item",
          category: "wand",
          slot: "slotless",
          ruleset: COMPENDIUM_RULESET,
          rulesVersion: COMPENDIUM_RULES_VERSION,
          editionScope: "core",
          namePt,
          nameEn: fullNameEn,
          aliases: [fullNameEn.toLowerCase(), spellRaw.toLowerCase(), namePt.toLowerCase()],
          tags: ["item-magico", "varinha", "wand", "cargas"],
          source: {
            collection: SRD_UPSTREAM_SOURCE.collection,
            file,
            anchor: `table-wands#${id}`,
            commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
            license: SRD_UPSTREAM_SOURCE.license,
            oglStatus: "open-game-content",
          },
          translation: {
            status: MAGIC_ITEM_NAMES_PT[id] ? "reviewed-pt" : "structured-pt",
            wave: MAGIC_ITEM_NAMES_PT[id] ? 1 : 2,
          },
          summaryPt: `Varinha com 50 cargas de ${spellRaw} (NC ${casterLevel}º · ${row[4]}).`,
          descriptionPt: `${namePt}. Varinha de gatilho de magia contendo 50 cargas quando nova (NC ${casterLevel}º, preço de mercado ${row[4]}). Exige ter a magia na lista de classe ou teste de Usar Instrumento Mágico.`,
          descriptionEn: `${fullNameEn}: 50 charges, spell-trigger activation, CL ${casterLevel}, Market Price ${row[4]}.`,
          support: "reference",
          supportedModes: ["compendium", "shop", "sheet", "mesa"],
          relatedIds: [],
          price: { kind: "priced", amountCp: priceCp },
          weightLb: 0.1,
          aura: {
            strength: casterLevel >= 12 ? "strong" : casterLevel >= 6 ? "moderate" : "faint",
            schools: ["universal"],
          },
          casterLevel,
          activation: "spell-trigger",
          maxCharges: 50,
          prerequisites: {
            feats: ["craft-wand"],
            spells: [slugify(spellBase)],
            minCasterLevel: casterLevel,
          },
          bonuses: [],
        }),
      );
    }
  }

  // 4. Wondrous Items (magic-items-v)
  {
    const file = "magic-items/magic-items-v-wondrous-items.md";
    const md = fs.readFileSync(path.join(srdDir, file), "utf8");
    const tables = parseHtmlTables(md);
    const descSection = md.split("## Wondrous Item Descriptions")[1] ?? "";
    const blocks = extractBoldDescriptionBlocks(descSection);

    const wondrousTables = tables.filter((t) =>
      /^Table: (Minor|Medium|Major) Wondrous Items$/i.test(t.caption),
    );
    for (const table of wondrousTables) {
      for (const row of table.rows.slice(1)) {
        if (row.length < 3) continue;
        const nameEn = stripTrailingFootnoteDigits(row[1]!);
        const priceCp = tryParsePriceToCp(row[2]!);
        if (priceCp === null) continue;
        const rawSlug = slugify(nameEn);
        const preferredId = WONDROUS_LEGACY_ID_MAP[rawSlug] ?? rawSlug;
        if (usedIds.has(preferredId)) continue;
        const id = claimId(preferredId);

        const desc = findDescriptionBlock(blocks, nameEn);
        const stats = desc ? parseMagicItemStatLine(desc.text) : null;
        const slot = inferWondrousSlot(nameEn);
        const passive = extractStandardPassiveBonuses(id, nameEn);
        const tr = TRANSLATIONS_PT_BR[id];
        const fx = ENTRY_EFFECT_MAP[id];
        const namePt = tr?.namePt ?? MAGIC_ITEM_NAMES_PT[id] ?? nameEn;

        entries.push(
          MagicItemEntrySchema.parse({
            id,
            kind: "magic-item",
            category: "wondrous",
            slot,
            ruleset: COMPENDIUM_RULESET,
            rulesVersion: COMPENDIUM_RULES_VERSION,
            editionScope: "core",
            namePt,
            nameEn,
            aliases: [
              ...(tr?.aliases ?? []),
              nameEn.toLowerCase(),
              namePt.toLowerCase(),
              rawSlug,
            ].filter((v, i, arr) => v.length > 0 && arr.indexOf(v) === i),
            tags: fx?.tags ?? ["item-magico", "maravilhoso", slot],
            source: {
              collection: SRD_UPSTREAM_SOURCE.collection,
              file,
              anchor: `wondrous-item-descriptions#${slugify(desc?.title ?? nameEn)}`,
              commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
              license: SRD_UPSTREAM_SOURCE.license,
              oglStatus: "open-game-content",
            },
            translation: {
              status: tr?.status ?? (MAGIC_ITEM_NAMES_PT[id] ? "reviewed-pt" : "structured-pt"),
              wave: tr?.wave ?? (MAGIC_ITEM_NAMES_PT[id] ? 1 : 2),
            },
            summaryPt:
              tr?.summaryPt ??
              (passive
                ? summarizePassiveMagicPt(passive.bonuses, slot)
                : `Item maravilhoso · ${BODY_SLOT_PT[slot]} (${row[2]}${stats?.casterLevel ? ` · NC ${stats.casterLevel}º` : ""}).`),
            descriptionPt:
              tr?.descriptionPt ??
              `${namePt}. Item maravilhoso (${BODY_SLOT_PT[slot]}). Preço de mercado: ${row[2]}${stats?.casterLevel ? `; NC ${stats.casterLevel}º` : ""}${stats?.aura ? `; aura de ${formatAuraPt(stats.aura)}` : ""}.`,
            descriptionEn: desc?.text ?? `${nameEn}: Market Price ${row[2]}.`,
            support: fx?.support ?? passive?.support ?? "reference",
            supportedModes:
              fx?.supportedModes ??
              (passive
                ? ["compendium", "sheet", "shop", "arena", "story", "mesa"]
                : ["compendium", "shop", "sheet", "mesa"]),
            effectRef: fx?.effectRef ?? passive?.effectRef,
            relatedIds: fx?.relatedIds ?? [],
            price: { kind: "priced", amountCp: priceCp },
            weightLb: stats?.weightLb ?? null,
            ...(stats?.aura ? { aura: stats.aura } : {}),
            ...(stats?.casterLevel ? { casterLevel: stats.casterLevel } : {}),
            activation: passive ? "continuous" : "use-activated",
            prerequisites: {
              feats: stats?.feats.length ? stats.feats : ["craft-wondrous-item"],
              spells: stats?.spells ?? [],
              ...(tr?.prerequisitesOtherPt ? { otherPt: tr.prerequisitesOtherPt } : {}),
            },
            bonuses: fx?.bonuses ?? passive?.bonuses ?? [],
          }),
        );
      }
    }
  }

  // 5. Cursed Items & Artifacts (magic-items-vi)
  {
    const file = "magic-items/magic-items-vi-intelligent-cursed-and-artifacts.md";
    const md = fs.readFileSync(path.join(srdDir, file), "utf8");
    const tables = parseHtmlTables(md);
    const cursedSection = md.split("## Specific Cursed Item Descriptions")[1]?.split("## Artifacts")[0] ?? "";
    const cursedBlocks = extractBoldDescriptionBlocks(cursedSection);

    const cursedTable = tables.find((t) => t.caption === "Table: Specific Cursed Items");
    for (const row of cursedTable?.rows.slice(1) ?? []) {
      if (row.length < 3) continue;
      const nameEn = stripTrailingFootnoteDigits(row[1]!);
      const id = claimId(`cursed-${slugify(nameEn)}`);
      const desc = findDescriptionBlock(cursedBlocks, nameEn);
      const stats = desc ? parseMagicItemStatLine(desc.text) : null;
      const priceCp = tryParsePriceToCp(row[2]!);

      entries.push(
        MagicItemEntrySchema.parse({
          id,
          kind: "magic-item",
          category: "cursed",
          slot: inferWondrousSlot(nameEn),
          ruleset: COMPENDIUM_RULESET,
          rulesVersion: COMPENDIUM_RULES_VERSION,
          editionScope: "core",
          namePt: MAGIC_ITEM_NAMES_PT[id] ?? `${nameEn} (Amaldiçoado)`,
          nameEn,
          aliases: [nameEn.toLowerCase(), slugify(nameEn)],
          tags: ["item-magico", "amaldicoado", "cursed"],
          source: {
            collection: SRD_UPSTREAM_SOURCE.collection,
            file,
            anchor: `specific-cursed-items#${id}`,
            commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
            license: SRD_UPSTREAM_SOURCE.license,
            oglStatus: "open-game-content",
          },
          translation: { status: "structured-pt", wave: 3 },
          summaryPt: "Item mágico amaldiçoado — uso e identificação arbitrados pelo mestre.",
          descriptionPt: `${nameEn}: item mágico amaldiçoado do SRD 3.5. Não é vendido abertamente em lojas comuns; sua descoberta, identificação e remoção dependem da campanha/mestre.`,
          descriptionEn: desc?.text ?? `${nameEn}: Specific Cursed Item (reference cost ${row[2]}).`,
          support: "manual",
          supportedModes: ["compendium", "mesa"],
          relatedIds: [],
          price:
            priceCp !== null
              ? {
                  kind: "unpriced",
                  reasonPt: `Item amaldiçoado — não comercializável livremente (custo de referência ${row[2]}).`,
                }
              : {
                  kind: "unpriced",
                  reasonPt: "Item amaldiçoado — não comercializável; definido pelo mestre.",
                },
          weightLb: stats?.weightLb ?? null,
          ...(stats?.aura ? { aura: stats.aura } : {}),
          ...(stats?.casterLevel ? { casterLevel: stats.casterLevel } : {}),
          activation: "special",
          prerequisites: { feats: stats?.feats ?? [], spells: stats?.spells ?? [] },
          bonuses: [],
        }),
      );
    }

    const minorSection = md.split("## Minor Artifact Descriptions")[1]?.split("## Major Artifact")[0] ?? "";
    const majorSection = md.split("## Major Artifact Descriptions")[1] ?? "";
    const artifactGroups: {
      section: string;
      category: "minor-artifact" | "major-artifact";
      labelPt: string;
    }[] = [
      { section: minorSection, category: "minor-artifact", labelPt: "Artefato menor" },
      { section: majorSection, category: "major-artifact", labelPt: "Artefato maior" },
    ];

    for (const group of artifactGroups) {
      const blocks = extractBoldDescriptionBlocks(group.section);
      for (const [, block] of blocks) {
        const id = claimId(`artifact-${slugify(block.title)}`);
        const stats = parseMagicItemStatLine(block.text);
        entries.push(
          MagicItemEntrySchema.parse({
            id,
            kind: "magic-item",
            category: group.category,
            slot: "slotless",
            ruleset: COMPENDIUM_RULESET,
            rulesVersion: COMPENDIUM_RULES_VERSION,
            editionScope: "core",
            namePt: MAGIC_ITEM_NAMES_PT[id] ?? block.title,
            nameEn: block.title,
            aliases: [block.title.toLowerCase(), slugify(block.title)],
            tags: ["item-magico", "artefato", group.category],
            source: {
              collection: SRD_UPSTREAM_SOURCE.collection,
              file,
              anchor: `${group.category}#${id}`,
              commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
              license: SRD_UPSTREAM_SOURCE.license,
              oglStatus: "open-game-content",
            },
            translation: { status: "structured-pt", wave: 3 },
            summaryPt: `${group.labelPt} — não comercializável / definido pelo mestre.`,
            descriptionPt: `${block.title} (${group.labelPt}). Artefatos não podem ser comprados nem fabricados por regras comuns; disponibilidade e efeitos completos são arbitrados pelo mestre.`,
            descriptionEn: block.text,
            support: "manual",
            supportedModes: ["compendium", "mesa"],
            relatedIds: [],
            price: {
              kind: "unpriced",
              reasonPt: `${group.labelPt} — não comercializável; definido pelo mestre.`,
            },
            weightLb: stats.weightLb,
            ...(stats.aura ? { aura: stats.aura } : {}),
            ...(stats.casterLevel ? { casterLevel: stats.casterLevel } : {}),
            activation: "special",
            prerequisites: { feats: [], spells: [] },
            bonuses: [],
          }),
        );
      }
    }
  }

  entries.push(...getDvinteVariantMagicItems());
  return entries.sort((a, b) => a.id.localeCompare(b.id));
}

export function getDvinteVariantMagicItems(): MagicItemEntry[] {
  const baseSource = (collection: string, anchor: string) => ({
    collection,
    file: "lib/data/srd/magic-items.ts",
    anchor,
    commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
    license: "non-ogl-supplement-mechanics" as const,
    oglStatus: "mechanics-only-non-ogl" as const,
  });

  return [
    MagicItemEntrySchema.parse({
      id: "nightstick",
      kind: "magic-item",
      category: "rod",
      slot: "slotless",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Nightstick (Bastão Noturno)",
      nameEn: "Nightstick",
      aliases: ["nightstick", "night stick", "bastão noturno", "bastao noturno"],
      tags: ["item-magico", "rod", "slotless", "expulsao", "libris-mortis", "dvinte-variant"],
      source: baseSource("Suplemento D&D 3.5 — Libris Mortis, p. 78 (regras mecânicas em texto próprio)", "nightstick"),
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt: "Bastão, 7.500 PO: seu portador, se já puder expulsar ou fascinar mortos-vivos, recebe +4 tentativas por dia.",
      descriptionPt: "Bastão sem espaço corporal reservado; receber o bônus depende de já possuir a habilidade de expulsar ou fascinar mortos-vivos. Não concede a habilidade por si só. A ficha calcula o adicional de quatro usos por dia; a gestão de gastos em combate ainda é manual. Acumulação de várias cópias depende de decisão do Mestre; DVinte conta uma por padrão.",
      support: "partial",
      supportedModes: ["compendium", "sheet"],
      relatedIds: ["extra-turning", "divine-metamagic"],
      price: { kind: "priced", amountCp: 750000 },
      weightLb: null,
      casterLevel: 10,
      activation: "continuous",
      prerequisites: { feats: ["craft-rod", "extra-turning"], spells: [], otherPt: ["Habilidade de expulsar ou fascinar mortos-vivos (fabricação)"] },
      bonuses: [],
    }),
    MagicItemEntrySchema.parse({
      id: "leather-soulfire",
      kind: "magic-item",
      category: "specific-armor",
      slot: "armor",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Armadura de Couro +1 Soulfire",
      nameEn: "Soulfire Leather Armor +1",
      aliases: ["soulfire", "leather soulfire", "armadura de couro soulfire"],
      tags: ["item-magico", "armadura", "soulfire", "book-of-exalted-deeds", "dvinte-variant"],
      source: baseSource(
        "Suplemento D&D 3.5 — Book of Exalted Deeds, p. 112 (regras mecânicas em texto próprio)",
        "leather-soulfire",
      ),
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt:
        "Armadura leve (+2 base, +1 aprimoramento, propriedade Soulfire +4 equiv., 25.160 PO): imunidade a efeitos/magias de morte, dreno de energia e energia negativa.",
      descriptionPt:
        "Armadura de Couro obra-prima +1 encantada com a propriedade Soulfire (+4 equivalente; custo total 10 + 150 + 25.000 = 25.160 PO). Concede imunidade contínua a magias e efeitos de morte, dreno de energia e energia negativa. O bônus de armadura (+3) não acumula com bônus de armadura maior (como Pele de Armadura Ectoplásmica).",
      support: "automated",
      supportedModes: ["compendium", "sheet", "arena", "story", "mesa"],
      relatedIds: ["leather"],
      baseId: "leather",
      price: { kind: "priced", amountCp: 2516000 },
      weightLb: 15,
      casterLevel: 12,
      activation: "continuous",
      prerequisites: { feats: [], spells: [] },
      bonuses: [{ target: "ac", bonusType: "enhancement", amount: 1 }],
    }),
    MagicItemEntrySchema.parse({
      id: "skin-of-ectoplasmic-armor",
      kind: "magic-item",
      category: "wondrous",
      slot: "slotless",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Pele de Armadura Ectoplásmica",
      nameEn: "Skin of Ectoplasmic Armor",
      aliases: ["skin of ectoplasmic armor", "pele ectoplasmica", "ectoplasmic armor"],
      tags: ["item-magico", "slotless", "armadura", "mic", "eph", "dvinte-variant"],
      source: baseSource(
        "Suplemento D&D 3.5 — Expanded Psionics Handbook / Magic Item Compendium (regras mecânicas em texto próprio)",
        "skin-of-ectoplasmic-armor",
      ),
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt:
        "Pele psicoativa slotless (6.000 PO): +8 armadura na CA (não acumula com outra armadura), DES máx. +2, penalidade −6, falha arcana 25%.",
      descriptionPt:
        "Pele psicoativa que não ocupa o slot de armadura corporal. Concede +8 de bônus de armadura na CA (não acumula com outros bônus de armadura), Destreza máxima +2, penalidade de armadura −6 e 25% de chance de falha arcana. Conta como armadura leve para deslocamento; interação de falha arcana com invocações de Bruxo é configurável pelo Mestre.",
      support: "automated",
      supportedModes: ["compendium", "sheet", "arena", "story", "mesa"],
      relatedIds: [],
      price: { kind: "priced", amountCp: 600000 },
      weightLb: 0,
      casterLevel: 8,
      activation: "use-activated",
      prerequisites: { feats: [], spells: [] },
      bonuses: [{ target: "ac", bonusType: "armor", amount: 8 }],
    }),
    MagicItemEntrySchema.parse({
      id: "bracers-of-shield-legacy",
      kind: "magic-item",
      category: "wondrous",
      slot: "arms",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Braçadeiras do Escudo (+4)",
      nameEn: "Bracers of Shield (Campaign Custom)",
      aliases: ["bracadeiras do shield", "bracers of shield", "bracadeiras do escudo"],
      tags: ["item-magico", "arms", "escudo", "custom-campaign", "dvinte-variant"],
      source: baseSource(
        "Item customizado de campanha (fórmula DMG / ficha legada #27 — aguardando confirmação do Mestre)",
        "bracers-of-shield-legacy",
      ),
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt:
        "Item customizado legado (4.000 PO, braços): +4 de bônus de escudo na CA (confirmar se contínuo ou ativação limitada).",
      descriptionPt:
        "Braçadeiras baseadas na magia Escudo Arcano (+4 de bônus de escudo na CA, sem penalidade de armadura nem falha arcana). Requer confirmação explícita do Mestre quanto à origem, duração/ativação e se bloqueia Mísseis Mágicos.",
      support: "partial",
      supportedModes: ["compendium", "sheet", "mesa"],
      limitationsPt:
        "Bônus +4 de escudo aplicado na CA; confirmar com o Mestre se o efeito é permanente ou ativado por cargas/usos diários.",
      relatedIds: ["shield"],
      price: { kind: "priced", amountCp: 400000 },
      weightLb: 1,
      casterLevel: 1,
      activation: "continuous",
      prerequisites: { feats: [], spells: ["shield"] },
      bonuses: [{ target: "ac", bonusType: "shield", amount: 4 }],
    }),
    MagicItemEntrySchema.parse({
      id: "goggles-of-the-golden-sun",
      kind: "magic-item",
      category: "wondrous",
      slot: "eyes",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Óculos do Sol Dourado",
      nameEn: "Goggles of the Golden Sun",
      aliases: ["goggles of the golden sun", "oculos do sol dourado"],
      tags: ["item-magico", "eyes", "mic", "dvinte-variant"],
      source: baseSource(
        "Suplemento D&D 3.5 — Magic Item Compendium, p. 205 (regras mecânicas em texto próprio)",
        "goggles-of-the-golden-sun",
      ),
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt:
        "Óculos mágicos (4.000 PO, olhos): imunidade contínua a cegueira e ofuscamento.",
      descriptionPt:
        "Concede imunidade contínua contra efeitos de cegueira e ofuscamento (automatizada no motor). O poder secundário do conjunto (sacrificar espaço de magia 3º+ para Bola de Fogo 3×/dia) fica em registro manual e não se aplica a invocações sem espaços diários.",
      support: "partial",
      supportedModes: ["compendium", "sheet", "arena", "story", "mesa"],
      limitationsPt:
        "Imunidade a cegueira/ofuscamento automatizada; poder secundário de conversão de espaços diários fica em mesa.",
      relatedIds: [],
      price: { kind: "priced", amountCp: 400000 },
      weightLb: 0,
      casterLevel: 7,
      activation: "continuous",
      prerequisites: { feats: [], spells: [] },
      bonuses: [],
    }),
    MagicItemEntrySchema.parse({
      id: "tooth-of-dahlver-nar",
      kind: "magic-item",
      category: "wondrous",
      slot: "slotless",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Dente de Dahlver-Nar (CA +2)",
      nameEn: "Tooth of Dahlver-Nar",
      aliases: ["teeth of dahlver-nar", "tooth of dahlver-nar", "dente de dahlver-nar"],
      tags: ["item-magico", "slotless", "tome-of-magic", "dvinte-variant"],
      source: baseSource(
        "Suplemento D&D 3.5 — Tome of Magic, pp. 77–79 (regras mecânicas em texto próprio; confirmar dente específico)",
        "tooth-of-dahlver-nar",
      ),
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt:
        "Item slotless implantado (8.000 PO): +2 de CA anotado na ficha legada #27 (confirmar vestígio e tipagem/empilhamento com o Mestre).",
      descriptionPt:
        "Dente mágico ligado à tradição de Dahlver-Nar (Tome of Magic, pp. 77–79). Não ocupa slot corporal tradicional. Na ficha legada #27 está anotado com +2 de CA e valor de 8.000 PO; requer confirmação do Mestre sobre o dente específico, sinal/influência e se acumula com a Armadura Natural de Adepto da Estrela Verde.",
      support: "partial",
      supportedModes: ["compendium", "sheet", "mesa"],
      limitationsPt:
        "Aguarda confirmação do Mestre quanto ao vestígio específico do dente e tipagem exata do bônus de CA.",
      relatedIds: ["binder"],
      price: { kind: "priced", amountCp: 800000 },
      weightLb: 0,
      casterLevel: 5,
      activation: "continuous",
      prerequisites: { feats: [], spells: [] },
      bonuses: [{ target: "ac", bonusType: "natural", amount: 2 }],
    }),
    MagicItemEntrySchema.parse({
      id: "crown-of-flames",
      kind: "magic-item",
      category: "wondrous",
      slot: "head",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Coroa das Chamas",
      nameEn: "Crown of Flames",
      aliases: ["crown of flames", "coroa das chamas"],
      tags: ["item-magico", "head", "mic", "dvinte-variant"],
      source: baseSource(
        "Suplemento D&D 3.5 — Magic Item Compendium, p. 209 (regras mecânicas em texto próprio)",
        "crown-of-flames",
      ),
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt:
        "Coroa mágica (8.500 PO, cabeça): +2 de aprimoramento em Carisma e Escudo de Fogo (quente) 1×/dia.",
      descriptionPt:
        "Item maravilhoso de cabeça (conjunto Regalia of the Phoenix, MIC p. 209): concede +2 de aprimoramento contínuo em Carisma (automatizado na ficha e combate) e permite ativar Escudo de Fogo (escudo quente) 1×/dia por palavra de comando (resolução manual/mesa).",
      support: "partial",
      supportedModes: ["compendium", "sheet", "arena", "story", "mesa"],
      limitationsPt:
        "Bônus +2 de aprimoramento em Carisma automatizado; ativação 1×/dia de Escudo de Fogo fica para mesa.",
      relatedIds: [],
      price: { kind: "priced", amountCp: 850000 },
      weightLb: 1,
      casterLevel: 7,
      activation: "command-word",
      usesPerDay: 1,
      prerequisites: { feats: [], spells: [] },
      bonuses: [{ target: "ability", ability: "cha", bonusType: "enhancement", amount: 2 }],
    }),
    MagicItemEntrySchema.parse({
      id: "banner-of-the-storms-eye",
      kind: "magic-item",
      category: "wondrous",
      slot: "shoulders",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Estandarte do Olho da Tempestade",
      nameEn: "Banner of the Storm's Eye",
      aliases: ["banner of the storm's eye", "banner of the storms eye", "estandarte do olho da tempestade"],
      tags: ["item-magico", "shoulders", "mic", "dvinte-variant"],
      source: baseSource(
        "Suplemento D&D 3.5 — Magic Item Compendium, p. 151 (regras mecânicas em texto próprio)",
        "banner-of-the-storms-eye",
      ),
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt:
        "Estandarte mágico (15.000 PO, ombros): suprime efeitos de medo e protege contra atordoamento e confusão num raio de 6 m (20 pés).",
      descriptionPt:
        "Estandarte montado nos ombros (MIC, p. 151): cria uma aura de 6 m (20 pés) ao redor do portador que suprime efeitos de medo (abalado, amedrontado, em pânico) e impede atordoamento e confusão no portador e aliados na área.",
      support: "automated",
      supportedModes: ["compendium", "sheet", "arena", "story", "mesa"],
      relatedIds: [],
      price: { kind: "priced", amountCp: 1500000 },
      weightLb: 3,
      casterLevel: 10,
      activation: "continuous",
      prerequisites: { feats: [], spells: [] },
      bonuses: [],
    }),
  ];
}

const ABILITY_NAME_PT: Record<string, string> = {
  str: "Força",
  dex: "Destreza",
  con: "Constituição",
  int: "Inteligência",
  wis: "Sabedoria",
  cha: "Carisma",
};

function summarizePassiveMagicPt(bonuses: TypedBonus[], slot: BodySlot): string {
  const parts = bonuses.map((b) => {
    if (b.target === "ability" && b.ability) {
      return `+${b.amount} de aprimoramento em ${ABILITY_NAME_PT[b.ability] ?? b.ability}`;
    }
    if (b.target === "ac" && b.bonusType === "natural") return `+${b.amount} de armadura natural na CA`;
    if (b.target === "ac" && b.bonusType === "armor") {
      return `+${b.amount} de armadura na CA (não acumula com armadura vestida)`;
    }
    if (b.target === "ac" && b.bonusType === "deflection") return `+${b.amount} de deflexão na CA`;
    if (b.target === "save" && b.bonusType === "resistance") {
      return `+${b.amount} de resistência em todos os testes`;
    }
    if (b.target === "speed") return `+${(b.amount / 5) * 1.5} m de deslocamento`;
    if (b.target === "skill") return `+${b.amount} de competência em ${b.skillId}`;
    return `+${b.amount}`;
  });
  return `${parts.join("; ")}. (${BODY_SLOT_PT[slot]})`;
}
