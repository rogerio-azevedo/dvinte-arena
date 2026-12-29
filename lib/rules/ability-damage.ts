import { clearTemporaryHp } from "./temporary-hp";
import { abilityModifier } from "./character";
import { effectiveAbilityBreakdown, effectiveAbilityScoreFast, hasNoConScore } from "./ability-breakdown";
import { addCondition, hasCondition, removeCondition, syncVitalConditions } from "./conditions";
import { collectActiveEffectDamageReductions } from "./spells/p1a-rules";
import type { Ability, AbilityScores, AttackKind, Combatant, DamageReductionEntry, DamageType, WeaponMaterial } from "./types";

const ALL_ABILITIES: readonly Ability[] = ["str", "dex", "con", "int", "wis", "cha"];

export function combatantHasNoConScore(
  c: Pick<Combatant, "hasNoConScore" | "construct" | "undead" | "creatureType">,
): boolean {
  return hasNoConScore(c);
}

/**
 * Calcula o valor efetivo de um atributo considerando base, equipamento/melhoria sem acúmulo,
 * bônus/penalidades ativos, condições, dano de atributo (`abilityDamage`) e dreno permanente (`abilityDrain`).
 * Retorna `null` para Constituição em criaturas sem CON (constructos/mortos-vivos).
 */
export function effectiveAbilityScoreDetailed(
  c: Pick<
    Combatant,
    | "abilities"
    | "abilityBonus"
    | "abilityDamage"
    | "abilityDrain"
    | "hasNoConScore"
    | "construct"
    | "undead"
    | "creatureType"
  > &
    Partial<
      Pick<
        Combatant,
        | "equipmentAbilityBonuses"
        | "meldedEquipment"
        | "activeTransformation"
        | "warshaperLevel"
        | "freedomOfMovement"
        | "conditions"
        | "activeEffects"
      >
    >,
  ability: Ability,
): number | null {
  return effectiveAbilityScoreFast(c, ability);
}

/** Modificador efetivo do atributo (0 quando a criatura não possui CON). */
export function effectiveAbilityModifierDetailed(
  c: Parameters<typeof effectiveAbilityScoreDetailed>[0],
  ability: Ability,
): number {
  const score = effectiveAbilityScoreDetailed(c, ability);
  if (score === null) return 0;
  return abilityModifier(score);
}

/**
 * Delta atual de modificador de CON causado por dano/dreno de CON (sempre <= 0).
 * Usado para ajustar Fortitude e PV máximo/atual de modo idempotente sem drift.
 */
export function conDamageDrainModDelta(
  c: Pick<
    Combatant,
    | "abilities"
    | "abilityBonus"
    | "abilityDamage"
    | "abilityDrain"
    | "hasNoConScore"
    | "construct"
    | "undead"
    | "creatureType"
  > &
    Partial<
      Pick<
        Combatant,
        | "equipmentAbilityBonuses"
        | "meldedEquipment"
        | "activeTransformation"
        | "warshaperLevel"
        | "freedomOfMovement"
        | "conditions"
        | "activeEffects"
      >
    >,
): number {
  if (combatantHasNoConScore(c)) return 0;
  const fullCon = effectiveAbilityBreakdown(c, "con", { ignoreAbilityLoss: true }).score;
  const effCon = effectiveAbilityBreakdown(c, "con").score;
  if (fullCon === null || effCon === null) return 0;
  return abilityModifier(effCon) - abilityModifier(fullCon);
}

/**
 * Sincroniza PV máximo e atual de forma determinística e idempotente após qualquer
 * variação de dano/dreno de CON (nunca aplica duas vezes em reload ou recálculo).
 */
export function syncConHpFromAbilityShift(target: Combatant): { hpDelta: number; diedFromCon: boolean } {
  if (combatantHasNoConScore(target)) return { hpDelta: 0, diedFromCon: false };
  const effCon = effectiveAbilityScoreDetailed(target, "con") ?? 0;
  if (effCon <= 0) {
    target.hp = -10;
    target.conditions = ["dead"];
    target.activeEffects = [];
    clearTemporaryHp(target);
    return { hpDelta: 0, diedFromCon: true };
  }
  const hd = Math.max(1, Math.floor(target.hitDiceCount || target.level || 1));
  const modDelta = conDamageDrainModDelta(target);
  const desiredHpDelta = modDelta * hd;
  const prevApplied = target.conHpDeltaApplied ?? 0;
  const diff = desiredHpDelta - prevApplied;
  if (diff !== 0) {
    const nextMax = Math.max(hd, target.maxHp + diff);
    const actualMaxDiff = nextMax - target.maxHp;
    target.maxHp = nextMax;
    target.hp = Math.min(target.maxHp, target.hp + actualMaxDiff);
    target.conHpDeltaApplied = prevApplied + actualMaxDiff;
    syncVitalConditions(target);
    return { hpDelta: actualMaxDiff, diedFromCon: hasCondition(target, "dead") };
  }
  return { hpDelta: 0, diedFromCon: false };
}

/**
 * Verifica se o combatente pode pagar um custo voluntário de dano de atributo (ex.: Fogo Infernal: 1 dano CON).
 * - Criaturas sem CON (constructos, mortos-vivos, Adepto da Estrela Verde 10): BLOQUEADO.
 * - Criaturas imunes a dano de atributo: BLOQUEADO (Fiendish Codex II, p. 90).
 * - Recuperação de Naberius NÃO é imunidade e portanto PERMITE pagar o custo real.
 */
export function canPayAbilityDamageCost(
  actor: Pick<
    Combatant,
    | "abilities"
    | "abilityBonus"
    | "abilityDamage"
    | "abilityDrain"
    | "hasNoConScore"
    | "construct"
    | "undead"
    | "creatureType"
    | "immuneToAbilityDamage"
  >,
  ability: Ability,
  amount: number,
): { ok: true; currentScore: number } | { ok: false; reason: string } {
  if (amount <= 0) {
    return { ok: true, currentScore: effectiveAbilityScoreDetailed(actor, ability) ?? 0 };
  }
  if (ability === "con" && combatantHasNoConScore(actor)) {
    return {
      ok: false,
      reason: "Criatura sem valor de Constituição não pode pagar custo de dano de CON.",
    };
  }
  if (actor.immuneToAbilityDamage) {
    return {
      ok: false,
      reason: "Imunidade a dano de atributo impede pagar o custo exigido pela habilidade.",
    };
  }
  const currentScore = effectiveAbilityScoreDetailed(actor, ability);
  if (currentScore === null || currentScore <= 0) {
    return {
      ok: false,
      reason: `Valor efetivo de ${ability.toUpperCase()} insuficiente para pagar o custo.`,
    };
  }
  return { ok: true, currentScore };
}

export interface AbilityLossOutcome {
  applied: number;
  kind: "damage" | "drain";
  remainingScore: number;
  hpDelta: number;
  died: boolean;
  paralyzed: boolean;
  unconscious: boolean;
}

function applyZeroAbilityConditions(
  target: Combatant,
  ability: Ability,
  remainingScore: number,
): { died: boolean; paralyzed: boolean; unconscious: boolean } {
  if (remainingScore > 0) return { died: false, paralyzed: false, unconscious: false };
  if (ability === "con") {
    target.hp = -10;
    target.conditions = ["dead"];
    target.activeEffects = [];
    clearTemporaryHp(target);
    return { died: true, paralyzed: false, unconscious: false };
  }
  if (ability === "str" || ability === "dex") {
    addCondition(target, "paralyzed");
    addCondition(target, "helpless");
    return { died: false, paralyzed: true, unconscious: false };
  }
  addCondition(target, "unconscious");
  addCondition(target, "helpless");
  return { died: false, paralyzed: false, unconscious: true };
}

export function applyCombatantAbilityDamage(
  target: Combatant,
  ability: Ability,
  amount: number,
): AbilityLossOutcome {
  if (amount <= 0 || target.immuneToAbilityDamage || (ability === "con" && combatantHasNoConScore(target))) {
    return {
      applied: 0,
      kind: "damage",
      remainingScore: effectiveAbilityScoreDetailed(target, ability) ?? 0,
      hpDelta: 0,
      died: false,
      paralyzed: false,
      unconscious: false,
    };
  }
  const prev = Math.max(0, target.abilityDamage?.[ability] ?? 0);
  target.abilityDamage = { ...(target.abilityDamage ?? {}), [ability]: prev + amount };
  const remainingScore = effectiveAbilityScoreDetailed(target, ability) ?? 0;
  let hpDelta = 0;
  if (ability === "con") {
    hpDelta = syncConHpFromAbilityShift(target).hpDelta;
  }
  const conds = applyZeroAbilityConditions(target, ability, remainingScore);
  return {
    applied: amount,
    kind: "damage",
    remainingScore,
    hpDelta,
    ...conds,
  };
}

export function applyCombatantAbilityDrain(
  target: Combatant,
  ability: Ability,
  amount: number,
): AbilityLossOutcome {
  if (amount <= 0 || target.immuneToAbilityDamage || (ability === "con" && combatantHasNoConScore(target))) {
    return {
      applied: 0,
      kind: "drain",
      remainingScore: effectiveAbilityScoreDetailed(target, ability) ?? 0,
      hpDelta: 0,
      died: false,
      paralyzed: false,
      unconscious: false,
    };
  }
  const prev = Math.max(0, target.abilityDrain?.[ability] ?? 0);
  target.abilityDrain = { ...(target.abilityDrain ?? {}), [ability]: prev + amount };
  const remainingScore = effectiveAbilityScoreDetailed(target, ability) ?? 0;
  let hpDelta = 0;
  if (ability === "con") {
    hpDelta = syncConHpFromAbilityShift(target).hpDelta;
  }
  const conds = applyZeroAbilityConditions(target, ability, remainingScore);
  return {
    applied: amount,
    kind: "drain",
    remainingScore,
    hpDelta,
    ...conds,
  };
}

function clearRecoveredZeroAbilityConditions(target: Combatant): void {
  const strEff = effectiveAbilityScoreDetailed(target, "str") ?? 1;
  const dexEff = effectiveAbilityScoreDetailed(target, "dex") ?? 1;
  const intEff = effectiveAbilityScoreDetailed(target, "int") ?? 1;
  const wisEff = effectiveAbilityScoreDetailed(target, "wis") ?? 1;
  const chaEff = effectiveAbilityScoreDetailed(target, "cha") ?? 1;

  if (strEff > 0 && dexEff > 0) {
    const paralyzedByEffect = (target.activeEffects ?? []).some((e) =>
      e.conditions.includes("paralyzed"),
    );
    if (!paralyzedByEffect) removeCondition(target, "paralyzed");
  }
  if (intEff > 0 && wisEff > 0 && chaEff > 0 && target.hp > 0) {
    const unconsciousByEffect = (target.activeEffects ?? []).some((e) =>
      e.conditions.includes("unconscious"),
    );
    if (!unconsciousByEffect && (target.nonlethalDamage ?? 0) <= target.hp) {
      removeCondition(target, "unconscious");
    }
  }
  if (strEff > 0 && dexEff > 0 && intEff > 0 && wisEff > 0 && chaEff > 0 && !target.restraint) {
    const helplessByEffect = (target.activeEffects ?? []).some((e) =>
      e.conditions.includes("helpless"),
    );
    if (!helplessByEffect) removeCondition(target, "helpless");
  }
}

/**
 * Cura dano de atributo (ex.: Naberius 1/rodada por atributo danificado).
 * Nunca cura `abilityDrain` (dreno permanente exige cura por hora ou Restauração).
 */
export function healCombatantAbilityDamage(
  target: Combatant,
  amountPerAbility: number,
  abilities: readonly Ability[] = ALL_ABILITIES,
): { healed: Partial<Record<Ability, number>>; hpDelta: number } {
  const healed: Partial<Record<Ability, number>> = {};
  if (amountPerAbility <= 0 || !target.abilityDamage || hasCondition(target, "dead")) {
    return { healed, hpDelta: 0 };
  }
  const nextDamage: Partial<AbilityScores> = { ...target.abilityDamage };
  let conChanged = false;
  for (const ab of abilities) {
    const cur = Math.max(0, nextDamage[ab] ?? 0);
    if (cur <= 0) continue;
    const recovered = Math.min(cur, amountPerAbility);
    const rem = cur - recovered;
    if (rem <= 0) delete nextDamage[ab];
    else nextDamage[ab] = rem;
    healed[ab] = recovered;
    if (ab === "con") conChanged = true;
  }
  target.abilityDamage = Object.keys(nextDamage).length > 0 ? nextDamage : undefined;
  const hpDelta = conChanged ? syncConHpFromAbilityShift(target).hpDelta : 0;
  clearRecoveredZeroAbilityConditions(target);
  return { healed, hpDelta };
}

/**
 * Cura dreno de atributo (ex.: Naberius 1/hora por atributo drenado fora de combate).
 */
export function healCombatantAbilityDrain(
  target: Combatant,
  amountPerAbility: number,
  abilities: readonly Ability[] = ALL_ABILITIES,
): { healed: Partial<Record<Ability, number>>; hpDelta: number } {
  const healed: Partial<Record<Ability, number>> = {};
  if (amountPerAbility <= 0 || !target.abilityDrain || hasCondition(target, "dead")) {
    return { healed, hpDelta: 0 };
  }
  const nextDrain: Partial<AbilityScores> = { ...target.abilityDrain };
  let conChanged = false;
  for (const ab of abilities) {
    const cur = Math.max(0, nextDrain[ab] ?? 0);
    if (cur <= 0) continue;
    const recovered = Math.min(cur, amountPerAbility);
    const rem = cur - recovered;
    if (rem <= 0) delete nextDrain[ab];
    else nextDrain[ab] = rem;
    healed[ab] = recovered;
    if (ab === "con") conChanged = true;
  }
  target.abilityDrain = Object.keys(nextDrain).length > 0 ? nextDrain : undefined;
  const hpDelta = conChanged ? syncConHpFromAbilityShift(target).hpDelta : 0;
  clearRecoveredZeroAbilityConditions(target);
  return { healed, hpDelta };
}

export interface MultiDrBypassContext {
  ignoreDr?: boolean;
  magical?: boolean;
  damageType?: DamageType;
  material?: WeaponMaterial;
  /** Ki Strike counts as adamantine solely for the DR bypass clause. */
  adamantineDrBypass?: boolean;
  attackKind?: AttackKind;
  weaponAlignmentTags?: readonly ("good"|"evil"|"lawful"|"chaotic")[];
}

export function bypassesDrClause(
  bypass: string | undefined,
  options?: MultiDrBypassContext,
): boolean {
  if (options?.ignoreDr) return true;
  if (!bypass) return false;
  const normalized = bypass.trim().toLowerCase();
  if (!normalized || normalized === "-") return false;
  return normalized.split(/\s+or\s+/).some((alternative) =>
    alternative.split(/\s+and\s+/).every((raw) => {
      const token = raw.trim();
      if (token === "magic") return Boolean(options?.magical);
      if (token === "good" || token === "evil" || token === "lawful" || token === "chaotic")
        return options?.weaponAlignmentTags?.includes(token) === true;
      if (token === "bludgeoning" || token === "slashing" || token === "piercing") {
        return options?.damageType === token;
      }
      if (token === "cold iron" || token === "cold-iron") return options?.material === "cold-iron";
      if (token === "adamantine" || token === "adamantina") return options?.material === "adamantine" || options?.adamantineDrBypass === true;
      if (token === "silver" || token === "prata") return options?.material === "silver";
      return false;
    }),
  );
}

/**
 * Avalia todas as fontes de Redução de Dano de um combatente segundo D&D 3.5:
 * RDs sobrepostas NUNCA se somam — aplica-se apenas a MAIOR RD que o golpe não conseguir superar.
 * Ex.: Bruxo 8 (RD 2/ferro frio) + Adepto da Estrela Verde 1 (RD 1/adamantina):
 * - arma comum -> RD 2/ferro frio (não 3)
 * - arma de ferro frio -> RD 1/adamantina
 * - arma de adamantina -> RD 2/ferro frio
 */
export interface ResolvedDamageReductionEntry extends DamageReductionEntry {
  /** ID do ActiveEffect quando a RD vencedora veio de magia/efeito temporário (ex.: Pele Rochosa, Força dos Justos). */
  effectId?: string;
}

export function resolveHighestApplicableDr(
  c: Pick<Combatant, "damageReduction" | "damageReductionBypass" | "damageReductions"> & {
    activeEffects?: Combatant["activeEffects"];
  },
  options?: MultiDrBypassContext,
): ResolvedDamageReductionEntry | null {
  if (options?.ignoreDr) return null;
  const entries: ResolvedDamageReductionEntry[] = [];
  if (c.damageReduction > 0) {
    entries.push({ amount: c.damageReduction, bypass: c.damageReductionBypass });
  }
  for (const entry of c.damageReductions ?? []) {
    if (entry.amount > 0) entries.push(entry);
  }
  for (const effDr of collectActiveEffectDamageReductions(c)) {
    if (effDr.scope === "ranged-weapons-only" && options?.attackKind !== "ranged") {
      continue;
    }
    if (effDr.amount > 0) {
      entries.push({ amount: effDr.amount, bypass: effDr.bypass, effectId: effDr.effectId });
    }
  }
  let best: ResolvedDamageReductionEntry | null = null;
  for (const entry of entries) {
    if (bypassesDrClause(entry.bypass, options)) continue;
    if (!best || entry.amount > best.amount) {
      best = entry;
    }
  }
  return best;
}
