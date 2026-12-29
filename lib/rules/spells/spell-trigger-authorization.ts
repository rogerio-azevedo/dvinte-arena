import type { CombatConsumable } from "../types";
import { effectiveSpellRangeFeet, getSpell } from "./catalog";

/** An explicit physical instance must never fall back to a catalog ID or select a
 * duplicate. Legacy callers without an instance still use their original path. */
export function exactCombatConsumable(items: readonly CombatConsumable[], instanceId: string, itemId?: string): CombatConsumable | null {
  if (!instanceId) return null;
  const matches = items.filter(item => item.instanceId === instanceId);
  if (matches.length !== 1) return null;
  const found = matches[0]!;
  return (itemId === undefined || itemId === found.itemId) && Number.isSafeInteger(found.charges) && found.charges > 0 ? found : null;
}

/** Private host preflight contract. Not accepted as an action or from client JSON.
 * The future inventory host must derive this witness from authoritative ownership,
 * custody/held slot, identification, item catalog, class and skill breakdown.
 * Existing combat snapshots do not certify any of these facts. */
export interface SpellTriggerHostWitness {
  readonly runId: string;
  readonly actorId: string;
  readonly ownerId: string;
  readonly heldInstanceId: string;
  readonly identified: boolean;
  readonly verifiedCatalogItemId: string;
  readonly verifiedSpellId: string;
  readonly verifiedCasterLevel: number;
  readonly spellListKeys: readonly string[];
  readonly warlockClassLevel: number;
  readonly umdRanks: number;
  readonly umdModifier: number;
  readonly gameSeconds: number;
  readonly unavailableUntilByInstance: Readonly<Record<string,number>>;
}
export interface SpellTriggerRequest {
  readonly runId: string;
  readonly actorId: string;
  readonly ownerId: string;
  readonly instanceId: string;
  readonly itemId: string;
}
export type TriggerMethod = "spell-list" | "umd-roll" | "umd-take10";
export interface TriggerEligibility {
  readonly item: CombatConsumable & { readonly instanceId: string; readonly spellId: string; readonly casterLevel: number };
  readonly method: TriggerMethod;
  readonly modifier: number;
  readonly request: SpellTriggerRequest;
  readonly gameSeconds: number;
}

/** SRD 3.5 spell trigger / Use Magic Device: use a wand DC20, trained-only,
 * cannot normally Take 10. Complete Arcane p.8 Deceive Item at real Warlock 4.
 * A failed natural 1 locks only that item for 24 game hours. */
export function preflightSpellTrigger(items: readonly CombatConsumable[], witness: SpellTriggerHostWitness, request: SpellTriggerRequest, method: TriggerMethod): TriggerEligibility | null {
  if (!request.runId || !request.actorId || !request.ownerId || witness.runId !== request.runId || witness.actorId !== request.actorId || witness.ownerId !== request.ownerId || !witness.identified || witness.heldInstanceId !== request.instanceId) return null;
  const item = exactCombatConsumable(items, request.instanceId, request.itemId);
  if (!item || item.kind !== "wand" || !item.instanceId || !item.spellId || !item.casterLevel || !Number.isSafeInteger(item.casterLevel) || item.casterLevel < 1 || !Number.isSafeInteger(item.maxCharges) || item.maxCharges < item.charges || item.maxCharges > 50 || witness.verifiedCatalogItemId !== item.itemId || witness.verifiedSpellId !== item.spellId || witness.verifiedCasterLevel !== item.casterLevel) return null;
  if (!Number.isSafeInteger(witness.gameSeconds) || witness.gameSeconds < 0) return null;
  let spell;
  try { spell = getSpell(item.spellId); } catch { return null; }
  if (spell.id !== item.spellId) return null;
  // Use an actual class list, not spells prepared/known, a UMD result, or prestige effective level.
  const inList = witness.spellListKeys.some(key => {
    const level = spell.levelsByList?.[key];
    return level !== undefined ? Number.isInteger(level) && level >= 0 && level <= 4 : spell.classes.some(c => c === key) && spell.level <= 4;
  });
  const lockUntil = witness.unavailableUntilByInstance[item.instanceId] ?? 0;
  if (!Number.isSafeInteger(lockUntil) || lockUntil < 0) return null;
  if (method === "spell-list") {
    if (!inList) return null;
  } else if (!["umd-roll", "umd-take10"].includes(method) || !Number.isFinite(witness.umdRanks) || witness.umdRanks < 1 || !Number.isSafeInteger(witness.umdModifier) || (method === "umd-take10" && (!Number.isSafeInteger(witness.warlockClassLevel) || witness.warlockClassLevel < 4)) || lockUntil > witness.gameSeconds) return null;
  return { item: {...item, instanceId:item.instanceId, spellId:item.spellId, casterLevel:item.casterLevel}, method, modifier: witness.umdModifier, request:{...request}, gameSeconds:witness.gameSeconds };
}

/** Pure result; host must settle action and effect atomically against the same
 * live witness/revisions. Neither a d20 nor this result by itself spends a charge. */
export function adjudicateSpellTrigger(eligibility: TriggerEligibility, canonicalD20?: number): { authorized: boolean; lockUntil?: number } | null {
  if (eligibility.method === "spell-list") return canonicalD20 === undefined ? { authorized: true } : null;
  if (eligibility.method === "umd-take10") return canonicalD20 === undefined ? { authorized: 10 + eligibility.modifier >= 20 } : null;
  if (!Number.isInteger(canonicalD20) || canonicalD20! < 1 || canonicalD20! > 20) return null;
  const authorized = canonicalD20! + eligibility.modifier >= 20;
  return { authorized, ...(!authorized && canonicalD20 === 1 ? { lockUntil: eligibility.gameSeconds + 86400 } : {}) };
}

/** A narrowly scoped Enlarge preflight only, no swift/charge/day debit, no public
 * action. Verify actual spell-card range and use same value in legal targeting
 * and resolution when a host eventually commits this effect. */
export function preflightHellfireEnlarge(eligibility: TriggerEligibility, classState: { realHellfireLevel: number; remaining: number; swiftAvailable: boolean; antimagic: boolean }): { normalRangeFeet: number; enlargedRangeFeet: number } | null {
  if (!Number.isInteger(classState.realHellfireLevel) || classState.realHellfireLevel < 2 || classState.realHellfireLevel > 3 || !Number.isSafeInteger(classState.remaining) || classState.remaining <= 0 || !classState.swiftAvailable || classState.antimagic) return null;
  let spell;
  try { spell = getSpell(eligibility.item.spellId); } catch { return null; }
  const kind = spell.rangeSpec?.kind;
  if (kind !== "close" && kind !== "medium" && kind !== "long") return null;
  const normalRangeFeet = effectiveSpellRangeFeet(spell,eligibility.item.casterLevel);
  if (!Number.isFinite(normalRangeFeet) || normalRangeFeet <= 0) return null;
  return { normalRangeFeet, enlargedRangeFeet: normalRangeFeet*2 };
}
