import type { InventoryItemInstance } from "@/lib/data/compendium/schema";
import type { CombatConsumable } from "../types";
import {isInstantDeathSpellId} from "./instant-death-catalog";
import { canonicalizeSpellId, isSpellCastActionExecutable as isGlobalCastActionExecutable } from "./runtime-contract";

const isSpellCastActionExecutable=(id:string)=>!isInstantDeathSpellId(id)&&!["touch-of-idiocy","enervation"].includes(canonicalizeSpellId(id))&&isGlobalCastActionExecutable(id);

const LEGACY_POTION_MAP: Readonly<Record<string, { spellId: string; casterLevel: number; namePt: string }>> = {
  "potion-cure-light": { spellId: "cure-light-wounds", casterLevel: 1, namePt: "Poção de Curar Ferimentos Leves" },
  "potion-cure-moderate": { spellId: "cure-moderate-wounds", casterLevel: 3, namePt: "Poção de Curar Ferimentos Moderados" },
  "potion-cure-serious": { spellId: "cure-serious-wounds", casterLevel: 5, namePt: "Poção de Curar Ferimentos Graves" },
};

const ALCHEMICAL_NAMES: Readonly<Record<string, string>> = {
  "alchemists-fire": "Fogo alquímico",
  "holy-water": "Água benta",
};

function parseClSuffix(itemId: string, fallback: number): number {
  const clMatch = itemId.match(/-cl(\d+)$/i);
  if (clMatch) return Math.max(1, Number(clMatch[1]));
  const ordMatch = itemId.match(/-(\d+)(?:st|nd|rd|th)$/i);
  if (ordMatch) return Math.max(1, Number(ordMatch[1]));
  const bonusMatch = itemId.match(/-(\d+)$/);
  if (bonusMatch) {
    const num = Number(bonusMatch[1]);
    if (num >= 1 && num <= 20) return num;
  }
  return fallback;
}

function stripTrailingSuffixes(slug: string): string {
  return slug
    .replace(/-cl\d+$/i, "")
    .replace(/-\d+(?:st|nd|rd|th)$/i, "")
    .replace(/-\d+$/, "");
}

function resolveSpellIdFromItemId(itemId: string, baseId?: string): string | null {
  if (baseId) {
    const canonicalBase = canonicalizeSpellId(baseId);
    if (isSpellCastActionExecutable(canonicalBase)) return canonicalBase;
  }
  const legacyPotion = LEGACY_POTION_MAP[itemId];
  if (legacyPotion) return legacyPotion.spellId;

  if (itemId.startsWith("scroll-")) {
    const stripped = itemId.replace(/^scroll-(?:arcane|divine)-/i, "");
    const candidate = canonicalizeSpellId(stripTrailingSuffixes(stripped));
    if (isSpellCastActionExecutable(candidate)) return candidate;
  }
  if (itemId.startsWith("wand-")) {
    const stripped = itemId.replace(/^wand-(?:of-)?/i, "");
    const direct = canonicalizeSpellId(stripped);
    if (isSpellCastActionExecutable(direct)) return direct;
    const candidate = canonicalizeSpellId(stripTrailingSuffixes(stripped));
    if (isSpellCastActionExecutable(candidate)) return candidate;
  }
  if (itemId.startsWith("potion-")) {
    const stripped = itemId.replace(/^potion-(?:of-)?/i, "");
    const direct = canonicalizeSpellId(stripped);
    if (isSpellCastActionExecutable(direct)) return direct;
    const candidate = canonicalizeSpellId(stripTrailingSuffixes(stripped));
    if (isSpellCastActionExecutable(candidate)) return candidate;
  }
  return null;
}

function defaultPotionCl(itemId: string, spellId: string): number {
  const legacy = LEGACY_POTION_MAP[itemId];
  if (legacy) return legacy.casterLevel;
  if (spellId === "shield-of-faith" || spellId === "barkskin") {
    const bonusMatch = itemId.match(/-(\d+)$/);
    if (bonusMatch) {
      const b = Number(bonusMatch[1]);
      if (spellId === "shield-of-faith") return Math.max(1, (b - 2) * 6);
      if (spellId === "barkskin") return Math.max(3, (b - 2) * 3 + 3);
    }
  }
  return parseClSuffix(itemId, 1);
}

/**
 * Converte uma `InventoryItemInstance` (poção, pergaminho, varinha ou bem alquímico)
 * em um `CombatConsumable` executável no motor de combate sem importar shards pesados.
 */
export function resolveCombatConsumableFromInstance(
  inst: InventoryItemInstance,
): CombatConsumable | null {
  if (inst.boundSlot) return null;
  const charges = inst.charges ?? inst.quantity ?? 1;
  if (charges <= 0) return null;
  const maxCharges = inst.maxCharges ?? Math.max(1, charges);
  const itemId = inst.itemId;

  if (ALCHEMICAL_NAMES[itemId]) {
    return {
      instanceId: inst.instanceId,
      itemId,
      namePt: inst.resolved?.namePt ?? ALCHEMICAL_NAMES[itemId]!,
      kind: "alchemical",
      charges,
      maxCharges,
    };
  }

  const spellId = resolveSpellIdFromItemId(itemId, inst.resolved?.baseId);
  if (!spellId) return null;

  if (itemId.startsWith("scroll-")) {
    const summaryClMatch = inst.resolved?.summaryPt.match(/NC\s+(\d+)/i);
    const casterLevel = summaryClMatch
      ? Math.max(1, Number(summaryClMatch[1]))
      : parseClSuffix(itemId, 1);
    return {
      instanceId: inst.instanceId,
      itemId,
      namePt: inst.resolved?.namePt ?? `Pergaminho (${spellId})`,
      kind: "scroll",
      spellId,
      casterLevel,
      charges,
      maxCharges,
    };
  }

  if (itemId.startsWith("wand-")) {
    return {
      instanceId: inst.instanceId,
      itemId,
      namePt: inst.resolved?.namePt ?? `Varinha (${spellId})`,
      kind: "wand",
      spellId,
      casterLevel: parseClSuffix(itemId, 1),
      charges,
      maxCharges,
    };
  }

  if (itemId.startsWith("potion-")) {
    const legacy = LEGACY_POTION_MAP[itemId];
    return {
      instanceId: inst.instanceId,
      itemId,
      namePt: inst.resolved?.namePt ?? legacy?.namePt ?? `Poção (${spellId})`,
      kind: "potion",
      spellId,
      casterLevel: defaultPotionCl(itemId, spellId),
      charges,
      maxCharges,
    };
  }

  return null;
}

/** Resolve metadados de um itemId legado (`combatant.consumables`) quando não há instância. */
export function resolveCombatConsumableFromLegacyId(itemId: string): CombatConsumable | null {
  if (ALCHEMICAL_NAMES[itemId]) {
    return {
      itemId,
      namePt: ALCHEMICAL_NAMES[itemId]!,
      kind: "alchemical",
      charges: 1,
      maxCharges: 1,
    };
  }
  const spellId = resolveSpellIdFromItemId(itemId);
  if (!spellId) return null;
  if (itemId.startsWith("potion-")) {
    const legacy = LEGACY_POTION_MAP[itemId];
    return {
      itemId,
      namePt: legacy?.namePt ?? `Poção (${spellId})`,
      kind: "potion",
      spellId,
      casterLevel: defaultPotionCl(itemId, spellId),
      charges: 1,
      maxCharges: 1,
    };
  }
  if (itemId.startsWith("scroll-")) {
    return {
      itemId,
      namePt: `Pergaminho (${spellId})`,
      kind: "scroll",
      spellId,
      casterLevel: parseClSuffix(itemId, 1),
      charges: 1,
      maxCharges: 1,
    };
  }
  if (itemId.startsWith("wand-")) {
    return {
      itemId,
      namePt: `Varinha (${spellId})`,
      kind: "wand",
      spellId,
      casterLevel: parseClSuffix(itemId, 1),
      charges: 1,
      maxCharges: 50,
    };
  }
  return null;
}
