import fs from "node:fs";
import path from "node:path";
import { DAMAGE_TYPE_PT, PROFICIENCY_PT } from "@/lib/data/compendium/glossary";
import {
  COMPENDIUM_RULESET,
  COMPENDIUM_RULES_VERSION,
  SRD_UPSTREAM_SOURCE,
} from "@/lib/data/compendium/legal";
import {
  ArmorEntrySchema,
  GoodsEntrySchema,
  ShieldEntrySchema,
  SpecialMaterialEntrySchema,
  WeaponEntrySchema,
  type ArmorEntry,
  type GoodsCategory,
  type GoodsEntry,
  type ShieldEntry,
  type SpecialMaterialEntry,
  type SpecialMaterialId,
  type WeaponEntry,
} from "@/lib/data/compendium/schema";
import { ENTRY_EFFECT_MAP } from "../effect-map";
import {
  ARMOR_NAMES_PT,
  GOODS_CATEGORY_LABEL_PT,
  GOODS_NAMES_PT,
  SHIELD_NAMES_PT,
  TRANSLATIONS_PT_BR,
  WEAPON_NAMES_PT,
} from "../translations/pt-br";
import {
  extractBoldDescriptionBlocks,
  parseCritical,
  parseDamageTypes,
  parseHtmlTables,
  parseMarketPrice,
  parsePriceToCp,
  parseRangeFeet,
  parseSignedInt,
  slugify,
  stripTrailingFootnoteDigits,
  tryParseWeightLb,
} from "./shared";

const WEAPON_LEGACY_ID_MAP: Readonly<Record<string, string>> = {
  "mace-heavy": "mace",
  "crossbow-light": "light-crossbow",
};

const SHIELD_LEGACY_ID_MAP: Readonly<Record<string, string>> = {
  "shield-light-wooden": "light-wooden",
  "shield-heavy-steel": "heavy-steel",
};

const GOODS_LEGACY_ID_MAP: Readonly<Record<string, string>> = {
  "alchemists-fire-flask": "alchemists-fire",
  "holy-water-flask": "holy-water",
  "healers-kit": "healers-kit",
  "thieves-tools": "thieves-tools",
  "backpack-empty": "backpack",
  "rope-hempen-50-ft": "rope",
  "rope-hemp-50-ft": "rope",
  "rations-trail-per-day": "rations",
  torch: "torch",
};

const MONK_WEAPONS = new Set(["kama", "nunchaku", "quarterstaff", "sai", "shuriken", "siangham"]);
const TRIP_WEAPONS = new Set([
  "bolas",
  "chain-spiked",
  "flail",
  "flail-dire",
  "flail-heavy",
  "guisarme",
  "halberd",
  "hammer-gnome-hooked",
  "kama",
  "scythe",
  "whip",
]);
const DISARM_WEAPONS = new Set([
  "chain-spiked",
  "flail",
  "flail-dire",
  "flail-heavy",
  "nunchaku",
  "ranseur",
  "sai",
  "whip",
]);
const FINESSE_EXTRA_WEAPONS = new Set(["rapier", "chain-spiked", "whip"]);
const SET_VS_CHARGE_WEAPONS = new Set(["halberd", "longspear", "shortspear", "spear", "trident"]);
const WOOD_WEAPONS = new Set([
  "club",
  "quarterstaff",
  "greatclub",
  "longbow",
  "longbow-composite",
  "shortbow",
  "shortbow-composite",
  "crossbow-light",
  "crossbow-heavy",
  "crossbow-hand",
  "crossbow-repeating-heavy",
  "crossbow-repeating-light",
  "light-crossbow",
  "javelin",
  "dart",
  "arrows-20",
  "bolts-crossbow-10",
  "bolts-repeating-5",
  "nunchaku",
]);
const MIXED_WEAPONS = new Set([
  "battleaxe",
  "greataxe",
  "handaxe",
  "axe-throwing",
  "axe-orc-double",
  "flail",
  "flail-heavy",
  "flail-dire",
  "glaive",
  "guisarme",
  "halberd",
  "hammer-light",
  "hammer-gnome-hooked",
  "lance",
  "longspear",
  "mace",
  "mace-light",
  "morningstar",
  "pick-light",
  "pick-heavy",
  "ranseur",
  "scythe",
  "shortspear",
  "spear",
  "trident",
  "urgrosh-dwarven",
  "waraxe-dwarven",
  "warhammer",
  "kama",
  "sickle",
]);

function canonicalAmmoId(nameEn: string): { id: string; nameEn: string; packQty: number } | null {
  if (/^arrows\s*\(20\)/i.test(nameEn)) {
    return { id: "arrows-20", nameEn: "Arrows (20)", packQty: 20 };
  }
  if (/^bolts,\s*crossbow\s*\(10\)|^bolts\s*\(10\)/i.test(nameEn)) {
    return { id: "bolts-crossbow-10", nameEn: "Crossbow bolts (10)", packQty: 10 };
  }
  if (/^bolts\s*\(5\)/i.test(nameEn)) {
    return { id: "bolts-repeating-5", nameEn: "Repeating crossbow bolts (5)", packQty: 5 };
  }
  if (/^bullets,\s*sling\s*\(10\)/i.test(nameEn)) {
    return { id: "bullets-sling-10", nameEn: "Sling bullets (10)", packQty: 10 };
  }
  return null;
}

function weaponMaterialBase(id: string): "metal" | "wood" | "mixed" | "other" {
  if (id === "unarmed-strike" || id === "net" || id === "sling" || id === "whip" || id === "sap" || id === "bolas") {
    return "other";
  }
  if (WOOD_WEAPONS.has(id)) return "wood";
  if (MIXED_WEAPONS.has(id)) return "mixed";
  return "metal";
}

function defaultWeaponPtName(nameEn: string): string {
  const key = slugify(nameEn);
  if (WEAPON_NAMES_PT[key]) return WEAPON_NAMES_PT[key]!;
  // Inverte formato "Sword, bastard" -> "Bastard sword" como fallback limpo
  if (nameEn.includes(",")) {
    const [head, tail] = nameEn.split(",").map((s) => s.trim());
    return `${head} (${tail})`;
  }
  return nameEn;
}

export function extractAllWeapons(srdDir: string): WeaponEntry[] {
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

  const descSection = md.split("## Armor")[0] ?? md;
  const descBlocks = extractBoldDescriptionBlocks(descSection);

  let currentProf: "simple" | "martial" | "exotic" = "simple";
  let currentHand: "unarmed" | "light" | "one-handed" | "two-handed" | "ranged" = "one-handed";
  const entries: WeaponEntry[] = [];
  const seenIds = new Set<string>();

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
      if (/^[1-5]\s/.test(heading)) continue; // Nota de rodapé
      if (heading.includes("unarmed")) currentHand = "unarmed";
      else if (heading.includes("light melee")) currentHand = "light";
      else if (heading.includes("one-handed")) currentHand = "one-handed";
      else if (heading.includes("two-handed")) currentHand = "two-handed";
      else if (heading.includes("ranged")) currentHand = "ranged";
      continue;
    }
    if (row.length < 6) continue;

    const rawName = row[0]!;
    const hasReachFootnote = /\b4$/.test(rawName);
    const hasDoubleFootnote = /\b5$/.test(rawName);
    const cleanNameEn = stripTrailingFootnoteDigits(rawName);

    const ammo = canonicalAmmoId(cleanNameEn);
    const rawSlug = ammo ? ammo.id : slugify(cleanNameEn);
    const id = WEAPON_LEGACY_ID_MAP[rawSlug] ?? rawSlug;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const isNet = id === "net";
    const costRaw = row[1]!;
    const dmgSmallRaw = row[2]!;
    const dmgMedRaw = row[3]!;
    const critRaw = isNet ? "—" : row[4]!;
    const rangeRaw = isNet ? row[4]! : ammo?.id === "bolts-repeating-5" ? "—" : row[5]!;
    const weightRaw = isNet ? row[5]! : ammo?.id === "bolts-repeating-5" ? row[5]! : row[6]!;
    const typeRaw = isNet ? "—" : ammo?.id === "bolts-repeating-5" ? "—" : (row[7] ?? "—");

    const nonlethal = /\b3$/.test(dmgMedRaw) || /\b3$/.test(dmgSmallRaw);
    const dmgSmall = stripTrailingFootnoteDigits(dmgSmallRaw);
    const dmgMed = stripTrailingFootnoteDigits(dmgMedRaw);
    const crit = parseCritical(critRaw);
    const damageTypeInfo = parseDamageTypes(typeRaw);
    const rangeFeet = parseRangeFeet(rangeRaw);
    const weightInfo = tryParseWeightLb(weightRaw);
    const sized = sizeRowMap.get(dmgMed);

    const price =
      costRaw.toLowerCase() === "special"
        ? {
            kind: "unpriced" as const,
            reasonPt: "Custo definido pelo escudo ou armadura acoplada (ver Armaduras/Escudos).",
          }
        : { kind: "priced" as const, amountCp: parsePriceToCp(costRaw) };

    const isCrossbow = /crossbow/i.test(cleanNameEn) && !ammo;
    const isShuriken = id === "shuriken-5" || id === "shuriken";
    const packMatch = cleanNameEn.match(/\((\d+)\)/);
    const packQuantity = ammo?.packQty ?? (packMatch ? Number(packMatch[1]) : undefined);
    const isTwoHanded =
      currentHand === "two-handed" ||
      (currentHand === "ranged" &&
        !ammo &&
        !/dart|javelin|sling|bolas|crossbow, hand|net|shuriken/i.test(cleanNameEn));

    const tr = TRANSLATIONS_PT_BR[id];
    const fx = ENTRY_EFFECT_MAP[id];
    const namePt = tr?.namePt ?? WEAPON_NAMES_PT[id] ?? defaultWeaponPtName(cleanNameEn);
    const descMatch =
      descBlocks.get(slugify(cleanNameEn)) ??
      descBlocks.get(slugify(cleanNameEn.replace(/\s*\(\d+\)/, "")));

    const dmgLabel = dmgMed && dmgMed !== "—" ? dmgMed : "sem dano direto";
    const dmgTypeLabels = damageTypeInfo.damageTypes.map((t) => DAMAGE_TYPE_PT[t] ?? t).join("/");
    const summaryPt =
      tr?.summaryPt ??
      (ammo
        ? `Munição (${packQuantity ?? 1} un.) para armas de disparo.`
        : `${dmgLabel}${dmgTypeLabels ? ` (${dmgTypeLabels.toLowerCase()})` : ""}, ${currentHand === "ranged" ? "distância" : "corpo a corpo"}, crítico ${crit.critRange === 20 ? "" : `${crit.critRange}–20/`}×${crit.critMultiplier}${isTwoHanded ? ", duas mãos" : ""}.`);

    const descriptionPt =
      tr?.descriptionPt ??
      (ammo
        ? `Pacote com ${packQuantity ?? 1} unidades de munição (${namePt}). Munição que acerta o alvo é destruída; munição que erra tem 50% de chance de ser perdida ou destruída.`
        : `Arma ${PROFICIENCY_PT[currentProf]?.toLowerCase() ?? currentProf} (${currentHand === "ranged" ? "à distância" : "corpo a corpo"}). Dano Médio ${dmgLabel}${dmgSmall && dmgSmall !== "—" ? ` (Pequeno ${dmgSmall})` : ""}, crítico ${crit.critRange === 20 ? "20/" : `${crit.critRange}–20/`}×${crit.critMultiplier}${rangeFeet > 0 ? `, incremento de alcance ${rangeFeet} pés` : ""}${hasReachFootnote ? ", arma de alcance" : ""}${hasDoubleFootnote ? ", arma dupla" : ""}${nonlethal ? ", dano não letal" : ""}.`);

    const defaultSupport = ammo
      ? "reference"
      : fx?.support ??
        (hasReachFootnote || hasDoubleFootnote || isNet || currentProf === "exotic" || price.kind === "unpriced"
          ? "partial"
          : "automated");

    const aliases = [
      ...(tr?.aliases ?? []),
      cleanNameEn.toLowerCase(),
      namePt.toLowerCase(),
      rawSlug,
    ].filter((v, i, arr) => v.length > 0 && arr.indexOf(v) === i);

    entries.push(
      WeaponEntrySchema.parse({
        id,
        kind: "weapon",
        slot: "weapon",
        ruleset: COMPENDIUM_RULESET,
        rulesVersion: COMPENDIUM_RULES_VERSION,
        editionScope: "core",
        namePt,
        nameEn: ammo ? ammo.nameEn : cleanNameEn,
        aliases,
        tags: fx?.tags ?? [
          ammo ? "municao" : "arma",
          currentProf,
          currentHand === "ranged" ? "distancia" : "corpo-a-corpo",
          ...(isTwoHanded ? ["duas-maos"] : []),
          ...(hasReachFootnote ? ["alcance"] : []),
          ...(hasDoubleFootnote ? ["arma-dupla"] : []),
        ],
        source: {
          collection: SRD_UPSTREAM_SOURCE.collection,
          file,
          anchor: `table-weapons#${id}`,
          commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
          license: SRD_UPSTREAM_SOURCE.license,
          oglStatus: "open-game-content",
        },
        translation: {
          status: tr?.status ?? (WEAPON_NAMES_PT[id] ? "structured-pt" : "structured-pt"),
          wave: tr?.wave ?? 1,
        },
        summaryPt,
        descriptionPt,
        descriptionEn:
          descMatch?.text ??
          `${cleanNameEn}: ${currentProf} ${currentHand} weapon. Cost ${costRaw}; Dmg (S) ${dmgSmall}; Dmg (M) ${dmgMed}; Critical ${critRaw}; Range ${rangeRaw}; Weight ${weightRaw}; Type ${typeRaw}.`,
        support: defaultSupport,
        supportedModes: fx?.supportedModes ??
          (ammo
            ? ["compendium", "shop", "sheet", "mesa"]
            : ["compendium", "sheet", "shop", "arena", "story", "mesa"]),
        limitationsPt:
          fx?.limitationsPt ??
          (hasDoubleFootnote
            ? "Combate com duas pontas de arma dupla entra na Fase 5; uso básico a duas mãos já funciona."
            : hasReachFootnote
              ? "Regras especiais de alcance/zona morta de arma de haste em evolução na Fase 5."
              : isNet
                ? "Ataque de toque à distância para enredar/escapar requer resolução de mesa ou Fase 5."
                : undefined),
        effectRef: fx?.effectRef ?? (ammo ? undefined : `weapon.${currentHand === "ranged" ? "ranged" : "melee"}.standard`),
        relatedIds: fx?.relatedIds ?? [],
        proficiency: currentProf,
        attackKind: currentHand === "ranged" ? "ranged" : "melee",
        handedness: ammo ? "ammunition" : currentHand,
        damageBySize: {
          tiny: sized?.tiny,
          small: dmgSmall && dmgSmall !== "—" ? dmgSmall : null,
          medium: dmgMed && dmgMed !== "—" ? dmgMed : null,
          large: sized?.large,
        },
        damageTypes: damageTypeInfo.damageTypes,
        damageTypeMode: damageTypeInfo.damageTypeMode,
        critRange: crit.critRange,
        critMultiplier: crit.critMultiplier,
        rangeIncrementFeet: rangeFeet,
        weightLb: weightInfo.weightLb,
        ...(packQuantity ? { packQuantity } : {}),
        price,
        properties: {
          twoHanded: isTwoHanded,
          light: currentHand === "light" || id === "unarmed-strike",
          finesse: currentHand === "light" || FINESSE_EXTRA_WEAPONS.has(id),
          reach: hasReachFootnote || id === "chain-spiked" || id === "whip",
          doubleWeapon: hasDoubleFootnote,
          crossbow: isCrossbow,
          thrown: rangeFeet > 0 && currentHand !== "ranged",
          monk: MONK_WEAPONS.has(id),
          trip: TRIP_WEAPONS.has(id),
          disarm: DISARM_WEAPONS.has(id),
          nonlethal,
          setVsCharge: SET_VS_CHARGE_WEAPONS.has(id),
          ammunition: Boolean(ammo || isShuriken),
          materialBase: weaponMaterialBase(id),
        },
        bonuses: fx?.bonuses ?? [],
      }),
    );
  }

  return entries.sort((a, b) => a.id.localeCompare(b.id));
}

export function extractAllArmorsAndShields(srdDir: string): {
  armors: ArmorEntry[];
  shields: ShieldEntry[];
} {
  const file = "basic-rules-and-legal/equipment.md";
  const md = fs.readFileSync(path.join(srdDir, file), "utf8");
  const tables = parseHtmlTables(md);
  const table = tables.find((t) => t.caption === "Table: Armor and Shields");
  if (!table) throw new Error("Table: Armor and Shields não encontrada em equipment.md");

  const armorSection = md.split("## Armor")[1]?.split("## Goods and Services")[0] ?? "";
  const descBlocks = extractBoldDescriptionBlocks(armorSection);

  let mode: "light" | "medium" | "heavy" | "shields" | "extras" = "light";
  const armors: ArmorEntry[] = [];
  const shields: ShieldEntry[] = [];

  for (const row of table.rows) {
    const first = row[0] ?? "";
    if (!first || first === "Armor" || /^[1-4]\s/.test(first)) continue;
    if (first === "Light armor") {
      mode = "light";
      continue;
    }
    if (first === "Medium armor") {
      mode = "medium";
      continue;
    }
    if (first === "Heavy armor") {
      mode = "heavy";
      continue;
    }
    if (first === "Shields") {
      mode = "shields";
      continue;
    }
    if (first === "Extras") {
      mode = "extras";
      continue;
    }
    if (row.length < 9) continue;

    const nameEn = stripTrailingFootnoteDigits(first);
    const rawSlug = slugify(nameEn);
    const priceCp = parsePriceToCp(row[1]!);
    const acBonus = parseSignedInt(row[2]!);
    const maxDexRaw = row[3]!.trim();
    const maxDex = maxDexRaw === "—" || maxDexRaw === "-" ? null : parseSignedInt(maxDexRaw);
    const checkPenalty = /special/i.test(row[4]!) ? 0 : parseSignedInt(row[4]!);
    const spellFailure = Number(row[5]!.replace(/[^0-9]/g, "")) || 0;
    const speed30 = parseRangeFeet(row[6]!) || null;
    const speed20 = parseRangeFeet(row[7]!) || null;
    const weightLb = tryParseWeightLb(row[8]!).weightLb ?? 0;
    const descMatch = descBlocks.get(rawSlug);

    const isShield = mode === "shields" || rawSlug === "shield-spikes";
    if (isShield) {
      const id = SHIELD_LEGACY_ID_MAP[rawSlug] ?? rawSlug;
      const shieldCategory: ShieldEntry["shieldCategory"] =
        mode === "extras"
          ? "extra"
          : id === "buckler"
            ? "buckler"
            : /tower/i.test(nameEn)
              ? "tower"
              : /heavy/i.test(nameEn)
                ? "heavy"
                : "light";
      const materialBase: ShieldEntry["materialBase"] = /wooden|tower/i.test(nameEn)
        ? "wood"
        : "metal";
      const namePt = SHIELD_NAMES_PT[id] ?? nameEn;
      const fx = ENTRY_EFFECT_MAP[id];
      const support =
        fx?.support ??
        (shieldCategory === "extra"
          ? "reference"
          : shieldCategory === "tower"
            ? "partial"
            : "automated");

      shields.push(
        ShieldEntrySchema.parse({
          id,
          kind: "shield",
          slot: "shield",
          ruleset: COMPENDIUM_RULESET,
          rulesVersion: COMPENDIUM_RULES_VERSION,
          editionScope: "core",
          namePt,
          nameEn,
          aliases: [nameEn.toLowerCase(), namePt.toLowerCase(), rawSlug].filter(
            (v, i, arr) => arr.indexOf(v) === i,
          ),
          tags: ["escudo", shieldCategory, materialBase],
          source: {
            collection: SRD_UPSTREAM_SOURCE.collection,
            file,
            anchor: `table-armor-and-shields#${id}`,
            commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
            license: SRD_UPSTREAM_SOURCE.license,
            oglStatus: "open-game-content",
          },
          translation: { status: SHIELD_NAMES_PT[id] ? "reviewed-pt" : "structured-pt", wave: 1 },
          summaryPt:
            shieldCategory === "extra"
              ? "Acessório acoplado ao escudo para ataques perfurantes."
              : `+${acBonus} de escudo na CA${checkPenalty < 0 ? `, penalidade ${checkPenalty}` : ""}, falha arcana ${spellFailure}%.`,
          descriptionPt:
            shieldCategory === "extra"
              ? "Espinhos metálicos acoplados a um escudo leve ou pesado, elevando o dano de ataque com escudo em uma categoria de tamanho e mudando-o para perfurante."
              : `Escudo (${namePt}). Concede +${acBonus} de bônus de escudo na CA, penalidade de armadura ${checkPenalty}, chance de falha arcana de ${spellFailure}% e peso ${weightLb} lb.${shieldCategory === "tower" ? " Pode ser usado para cobertura total (penalidade −2 em ataques quando usado normalmente)." : ""}`,
          descriptionEn:
            descMatch?.text ??
            `${nameEn}: Shield bonus +${acBonus}, armor check penalty ${checkPenalty}, arcane spell failure ${spellFailure}%, weight ${weightLb} lb., cost ${row[1]}.`,
          support,
          supportedModes:
            shieldCategory === "extra"
              ? ["compendium", "shop", "sheet", "mesa"]
              : ["compendium", "sheet", "shop", "arena", "story", "mesa"],
          limitationsPt:
            shieldCategory === "tower"
              ? "Bônus de CA, Des máxima e penalidade executam automaticamente; ação de cobertura total do escudo de corpo fica para a Fase 5 ou mestre."
              : undefined,
          effectRef: shieldCategory === "extra" ? undefined : "equipment.shield.standard",
          relatedIds: [],
          shieldCategory,
          shieldBonus: acBonus,
          maxDex,
          checkPenalty,
          spellFailure,
          weightLb,
          price: { kind: "priced", amountCp: priceCp },
          materialBase,
          bonuses: [],
        }),
      );
    } else {
      const id = rawSlug === "hide" ? "armor-hide" : rawSlug;
      const armorCategory: ArmorEntry["armorCategory"] =
        mode === "extras" || mode === "shields" ? "extra" : mode;
      const materialBase: ArmorEntry["materialBase"] =
        id === "padded"
          ? "cloth"
          : id === "leather" || id === "studded-leather" || id === "hide"
            ? "leather"
            : "metal";
      const namePt = ARMOR_NAMES_PT[id] ?? nameEn;
      const fx = ENTRY_EFFECT_MAP[id];
      const support = fx?.support ?? (armorCategory === "extra" ? "reference" : "automated");

      armors.push(
        ArmorEntrySchema.parse({
          id,
          kind: "armor",
          slot: "armor",
          ruleset: COMPENDIUM_RULESET,
          rulesVersion: COMPENDIUM_RULES_VERSION,
          editionScope: "core",
          namePt,
          nameEn,
          aliases: [nameEn.toLowerCase(), namePt.toLowerCase(), rawSlug].filter(
            (v, i, arr) => arr.indexOf(v) === i,
          ),
          tags: ["armadura", armorCategory, materialBase],
          source: {
            collection: SRD_UPSTREAM_SOURCE.collection,
            file,
            anchor: `table-armor-and-shields#${id}`,
            commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
            license: SRD_UPSTREAM_SOURCE.license,
            oglStatus: "open-game-content",
          },
          translation: { status: ARMOR_NAMES_PT[id] ? "reviewed-pt" : "structured-pt", wave: 1 },
          summaryPt:
            armorCategory === "extra"
              ? `Acessório de armadura (${row[1]}).`
              : `+${acBonus} de armadura na CA${maxDex !== null ? `, Des máx. +${maxDex}` : ""}, penalidade ${checkPenalty}, falha arcana ${spellFailure}%.`,
          descriptionPt:
            armorCategory === "extra"
              ? `${namePt}: acessório opcional acoplado à armadura (${row[1]}, peso ${weightLb} lb.).`
              : `Armadura ${armorCategory === "light" ? "leve" : armorCategory === "medium" ? "média" : "pesada"} (${namePt}). Concede +${acBonus} de bônus de armadura na CA, bônus máximo de Destreza ${maxDex !== null ? `+${maxDex}` : "ilimitado"}, penalidade de armadura ${checkPenalty}, chance de falha arcana de ${spellFailure}% e peso ${weightLb} lb.`,
          descriptionEn:
            descMatch?.text ??
            `${nameEn} (${armorCategory}): Armor bonus +${acBonus}, max Dex ${maxDexRaw}, check penalty ${checkPenalty}, spell failure ${spellFailure}%, speed ${row[6]}/${row[7]}, weight ${weightLb} lb., cost ${row[1]}.`,
          support,
          supportedModes:
            armorCategory === "extra"
              ? ["compendium", "shop", "sheet", "mesa"]
              : ["compendium", "sheet", "shop", "arena", "story", "mesa"],
          effectRef: armorCategory === "extra" ? undefined : "equipment.armor.standard",
          relatedIds: [],
          armorCategory,
          armorBonus: acBonus,
          maxDex,
          checkPenalty,
          spellFailure,
          speed30Feet: speed30,
          speed20Feet: speed20,
          weightLb,
          price: { kind: "priced", amountCp: priceCp },
          materialBase,
          bonuses: [],
        }),
      );
    }
  }

  return {
    armors: armors.sort((a, b) => a.id.localeCompare(b.id)),
    shields: shields.sort((a, b) => a.id.localeCompare(b.id)),
  };
}

const GOODS_SECTION_MAP: Readonly<Record<string, GoodsCategory>> = {
  "adventuring gear": "adventuring-gear",
  "special substances and items": "special-substance",
  "tools and skill kits": "tool-kit",
  clothing: "clothing",
  "food, drink, and lodging": "food-lodging",
  "mounts and related gear": "mount-gear",
  transport: "transport",
  "spellcasting and services": "service",
};

export function extractAllGoodsAndServices(srdDir: string): GoodsEntry[] {
  const file = "basic-rules-and-legal/equipment.md";
  const md = fs.readFileSync(path.join(srdDir, file), "utf8");
  const tables = parseHtmlTables(md);
  const goodsTable = tables.find((t) => t.caption === "Table: Goods and Services");
  const tradeTable = tables.find((t) => t.caption === "Table: Trade Goods");
  if (!goodsTable) throw new Error("Table: Goods and Services não encontrada em equipment.md");

  const goodsSection = md.split("## Goods and Services")[1] ?? "";
  const descBlocks = extractBoldDescriptionBlocks(goodsSection);

  const entries: GoodsEntry[] = [];
  const usedIds = new Set<string>();
  let category: GoodsCategory = "adventuring-gear";

  const uniqueId = (base: string): string => {
    if (!usedIds.has(base)) {
      usedIds.add(base);
      return base;
    }
    let idx = 2;
    while (usedIds.has(`${base}-${idx}`)) idx += 1;
    const next = `${base}-${idx}`;
    usedIds.add(next);
    return next;
  };

  for (const row of goodsTable.rows) {
    const first = row[0] ?? "";
    if (!first || first === "Item" || first === "Service" || /^([1-2]\s|—\s)/.test(first)) {
      continue;
    }
    const maybeSection = GOODS_SECTION_MAP[first.toLowerCase()];
    if (maybeSection) {
      category = maybeSection;
      continue;
    }
    if (row.length < 2) continue;

    const nameEn = stripTrailingFootnoteDigits(first);
    const rawSlug = slugify(nameEn);
    const MOUNT_CONFLICT_SLUGS = new Set([
      "dog-riding",
      "horse-heavy",
      "horse-light",
      "pony",
      "warhorse-heavy",
      "warhorse-light",
    ]);
    const mappedId =
      GOODS_LEGACY_ID_MAP[rawSlug] ??
      (MOUNT_CONFLICT_SLUGS.has(rawSlug) ? `mount-${rawSlug}` : rawSlug);
    const id = uniqueId(mappedId);

    const costRaw = row[1]!;
    const weightRaw = row[2] ?? "—";
    const weightInfo = tryParseWeightLb(weightRaw);
    const { price, priceNotePt } = parseMarketPrice(
      costRaw,
      `Custo variável conforme regra SRD (${stripTrailingFootnoteDigits(costRaw)}).`,
    );

    const tr = TRANSLATIONS_PT_BR[id];
    const fx = ENTRY_EFFECT_MAP[id];
    const namePt = tr?.namePt ?? GOODS_NAMES_PT[id] ?? nameEn;
    const descMatch =
      descBlocks.get(rawSlug) ?? descBlocks.get(slugify(nameEn.replace(/\s*\([^)]+\)/g, "")));

    const summaryPt =
      tr?.summaryPt ??
      `${GOODS_CATEGORY_LABEL_PT[category]} · ${costRaw}${weightInfo.weightLb !== null ? ` · ${weightInfo.weightLb} lb.` : ""}`;

    entries.push(
      GoodsEntrySchema.parse({
        id,
        kind: "goods",
        slot: "goods",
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
        tags: fx?.tags ?? ["bens", category],
        source: {
          collection: SRD_UPSTREAM_SOURCE.collection,
          file,
          anchor: `table-goods-and-services#${id}`,
          commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
          license: SRD_UPSTREAM_SOURCE.license,
          oglStatus: "open-game-content",
        },
        translation: {
          status: tr?.status ?? (GOODS_NAMES_PT[id] ? "structured-pt" : "structured-pt"),
          wave: tr?.wave ?? (GOODS_NAMES_PT[id] ? 1 : 2),
        },
        summaryPt,
        descriptionPt:
          tr?.descriptionPt ??
          `${namePt} (${GOODS_CATEGORY_LABEL_PT[category]}). Preço de referência: ${costRaw}${weightInfo.weightLb !== null ? `; peso ${weightInfo.weightLb} lb.` : "."}`,
        descriptionEn:
          descMatch?.text ??
          `${nameEn} (${category}): Cost ${costRaw}${weightRaw && weightRaw !== "—" ? `; Weight ${weightRaw}` : ""}.`,
        support: fx?.support ?? (category === "service" ? "manual" : "reference"),
        supportedModes: fx?.supportedModes ?? ["compendium", "shop", "sheet", "mesa"],
        limitationsPt: fx?.limitationsPt,
        effectRef: fx?.effectRef,
        relatedIds: fx?.relatedIds ?? [],
        category,
        price,
        ...(priceNotePt ? { priceNotePt } : {}),
        weightLb: weightInfo.weightLb,
        ...(weightInfo.smallQuarter ? { smallWeightQuarter: true } : {}),
        ...(id === "healers-kit" ? { uses: 10 } : {}),
        bonuses: fx?.bonuses ?? [],
      }),
    );
  }

  for (const row of tradeTable?.rows.slice(1) ?? []) {
    if (row.length < 2) continue;
    const costRaw = row[0]!;
    const nameEn = row[1]!;
    const id = uniqueId(`trade-${slugify(nameEn)}`);
    const priceCp = parsePriceToCp(costRaw);
    const namePt = GOODS_NAMES_PT[id] ?? nameEn;
    entries.push(
      GoodsEntrySchema.parse({
        id,
        kind: "goods",
        slot: "goods",
        ruleset: COMPENDIUM_RULESET,
        rulesVersion: COMPENDIUM_RULES_VERSION,
        editionScope: "core",
        namePt,
        nameEn,
        aliases: [nameEn.toLowerCase(), namePt.toLowerCase()],
        tags: ["bens", "trade-good", "comercio"],
        source: {
          collection: SRD_UPSTREAM_SOURCE.collection,
          file,
          anchor: `table-trade-goods#${id}`,
          commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
          license: SRD_UPSTREAM_SOURCE.license,
          oglStatus: "open-game-content",
        },
        translation: { status: "structured-pt", wave: 2 },
        summaryPt: `Mercadoria de troca (${costRaw}) — vendida pelo valor integral.`,
        descriptionPt: `${namePt}: bem de troca comercial negociado pelo valor integral de mercado (${costRaw}), sem o desconto padrão de 50% na revenda.`,
        descriptionEn: `Trade good: ${nameEn} (${costRaw}). Exchanged at full value like currency.`,
        support: "reference",
        supportedModes: ["compendium", "shop", "sheet", "mesa"],
        relatedIds: [],
        category: "trade-good",
        price: { kind: "priced", amountCp: priceCp },
        weightLb: /one pound/i.test(nameEn) ? 1 : null,
        bonuses: [],
      }),
    );
  }

  return entries.sort((a, b) => a.id.localeCompare(b.id));
}

const SPECIAL_MATERIAL_SPECS: {
  id: SpecialMaterialId;
  namePt: string;
  nameEn: string;
  blockKey: string;
  appliesTo: ("weapon" | "armor" | "shield" | "ammunition")[];
  includesMasterwork: boolean;
  hardness: number;
  hpPerInch: number;
  summaryPt: string;
  descriptionPt: string;
  costModifiersPt: { targetPt: string; modifierPt: string }[];
}[] = [
  {
    id: "adamantine",
    namePt: "Adamantina",
    nameEn: "Adamantine",
    blockKey: "adamantine",
    appliesTo: ["weapon", "armor", "ammunition"],
    includesMasterwork: true,
    hardness: 20,
    hpPerInch: 40,
    summaryPt: "Armas ignoram dureza < 20; armaduras concedem RD 1/—, 2/— ou 3/—. Inclui obra-prima.",
    descriptionPt:
      "Metal ultraduro forjado sempre em qualidade obra-prima (custo já incluído). Armas de adamantina ignoram dureza menor que 20 ao golpear objetos; armaduras concedem redução de dano 1/— (leve), 2/— (média) ou 3/— (pesada). Apenas itens metálicos.",
    costModifiersPt: [
      { targetPt: "Munição", modifierPt: "+60 PO por unidade" },
      { targetPt: "Armadura leve", modifierPt: "+5.000 PO" },
      { targetPt: "Armadura média", modifierPt: "+10.000 PO" },
      { targetPt: "Armadura pesada", modifierPt: "+15.000 PO" },
      { targetPt: "Arma", modifierPt: "+3.000 PO" },
    ],
  },
  {
    id: "darkwood",
    namePt: "Madeira Negra",
    nameEn: "Darkwood",
    blockKey: "darkwood",
    appliesTo: ["weapon", "shield", "ammunition"],
    includesMasterwork: true,
    hardness: 5,
    hpPerInch: 10,
    summaryPt: "Metade do peso para itens de madeira; escudos reduzem penalidade em 2. Obra-prima.",
    descriptionPt:
      "Madeira mágica rara tão resistente quanto madeira comum, mas com metade do peso. Itens de madeira negra são sempre obra-prima; escudos de madeira negra têm penalidade de armadura reduzida em 2. Custo: obra-prima + 10 PO por libra do peso original.",
    costModifiersPt: [{ targetPt: "Item de madeira", modifierPt: "Obra-prima + 10 PO/lb." }],
  },
  {
    id: "dragonhide",
    namePt: "Couro de Dragão",
    nameEn: "Dragonhide",
    blockKey: "dragonhide",
    appliesTo: ["armor", "shield"],
    includesMasterwork: true,
    hardness: 10,
    hpPerInch: 10,
    summaryPt: "Armaduras e escudos obra-prima sem metal — druidas podem vestir sem penalidade.",
    descriptionPt:
      "Escamas e couro de dragão moldados em armaduras (gibão, loriga, meia-armadura, peitoral ou completa) e escudos de qualidade obra-prima. Por não conter metal, druidas podem utilizá-lo sem perder habilidades. Custa o dobro da versão obra-prima comum.",
    costModifiersPt: [{ targetPt: "Armadura ou escudo", modifierPt: "2× preço obra-prima" }],
  },
  {
    id: "cold-iron",
    namePt: "Ferro Frio",
    nameEn: "Cold Iron",
    blockKey: "iron-cold",
    appliesTo: ["weapon", "ammunition"],
    includesMasterwork: false,
    hardness: 10,
    hpPerInch: 30,
    summaryPt: "Supera RD contra fadas e certos extraplanares; 2× custo base (+2.000 PO ao encantar).",
    descriptionPt:
      "Ferro minerado em profundezas e forjado a baixa temperatura, eficaz contra fadas e criaturas vulneráveis a ferro frio. Custa o dobro do preço base da arma metálica e acrescenta +2.000 PO a qualquer encantamento mágico aplicado.",
    costModifiersPt: [
      { targetPt: "Arma metálica", modifierPt: "2× preço base" },
      { targetPt: "Encantamento mágico", modifierPt: "+2.000 PO adicionais" },
    ],
  },
  {
    id: "mithral",
    namePt: "Mithral",
    nameEn: "Mithral",
    blockKey: "mithral",
    appliesTo: ["weapon", "armor", "shield"],
    includesMasterwork: true,
    hardness: 15,
    hpPerInch: 30,
    summaryPt: "Metade do peso; armaduras caem 1 categoria, +2 Des máx., −3 penalidade, −10% falha arcana.",
    descriptionPt:
      "Metal prateado muito leve e resistente, sempre obra-prima (incluído no preço). Armaduras pesadas contam como médias e médias como leves; bônus máximo de Destreza aumenta em +2, penalidade de armadura diminui em 3 (mín. 0) e falha arcana cai em 10%. Peso reduzido à metade.",
    costModifiersPt: [
      { targetPt: "Armadura leve", modifierPt: "+1.000 PO" },
      { targetPt: "Armadura média", modifierPt: "+4.000 PO" },
      { targetPt: "Armadura pesada", modifierPt: "+9.000 PO" },
      { targetPt: "Escudo", modifierPt: "+1.000 PO" },
      { targetPt: "Outros itens metálicos", modifierPt: "+500 PO/lb." },
    ],
  },
  {
    id: "alchemical-silver",
    namePt: "Prata Alquímica",
    nameEn: "Alchemical Silver",
    blockKey: "silver-alchemical",
    appliesTo: ["weapon", "ammunition"],
    includesMasterwork: false,
    hardness: 8,
    hpPerInch: 10,
    summaryPt: "Supera RD/prata (ex.: licantropos), com −1 no dano (mínimo 1).",
    descriptionPt:
      "Processo alquímico que reveste armas de aço com prata para superar redução de dano de criaturas como licantropos. Impõe −1 nas rolagens de dano (mínimo 1). Não pode ser combinado com adamantina, ferro frio ou mithral.",
    costModifiersPt: [
      { targetPt: "Munição", modifierPt: "+2 PO por unidade" },
      { targetPt: "Arma leve", modifierPt: "+20 PO" },
      { targetPt: "Arma de uma mão (ou 1 ponta)", modifierPt: "+90 PO" },
      { targetPt: "Arma de duas mãos (ou 2 pontas)", modifierPt: "+180 PO" },
    ],
  },
];

export function extractAllSpecialMaterials(srdDir: string): SpecialMaterialEntry[] {
  const file = "basic-rules-and-legal/special-materials.md";
  const md = fs.readFileSync(path.join(srdDir, file), "utf8");
  const blocks = extractBoldDescriptionBlocks(md);

  return SPECIAL_MATERIAL_SPECS.map((spec) =>
    SpecialMaterialEntrySchema.parse({
      id: `material-${spec.id}`,
      kind: "special-material",
      materialId: spec.id,
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "core",
      namePt: spec.namePt,
      nameEn: spec.nameEn,
      aliases: [spec.id, spec.nameEn.toLowerCase(), spec.namePt.toLowerCase()],
      tags: ["material-especial", ...spec.appliesTo],
      source: {
        collection: SRD_UPSTREAM_SOURCE.collection,
        file,
        anchor: `special-weapons-materials#${spec.id}`,
        commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
        license: SRD_UPSTREAM_SOURCE.license,
        oglStatus: "open-game-content",
      },
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt: spec.summaryPt,
      descriptionPt: spec.descriptionPt,
      descriptionEn: blocks.get(spec.blockKey)?.text,
      support: "automated",
      supportedModes: ["compendium", "shop", "sheet", "mesa"],
      effectRef: `material.${spec.id}`,
      relatedIds: [],
      appliesTo: spec.appliesTo,
      includesMasterwork: spec.includesMasterwork,
      hardness: spec.hardness,
      hpPerInch: spec.hpPerInch,
      costModifiersPt: spec.costModifiersPt,
    }),
  ).sort((a, b) => a.id.localeCompare(b.id));
}
