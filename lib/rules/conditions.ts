import {hasConditionClock,noteUntrackedConditionOverlap} from "./condition-clock";
import { absorbTemporaryHp, clearTemporaryHp, reconcileTemporaryHpSources } from "./temporary-hp";
import { bypassesDrClause, resolveHighestApplicableDr } from "./ability-damage";
import { consumeActiveEffectDrAbsorption, hasFreedomOfMovement } from "./spells/p1a-rules";
import type { ActiveEffect, AttackProfile, Combatant, Condition, HeroVitals, WeaponMaterial } from "./types";

export function hasCondition(c: Combatant, condition: Condition): boolean {
  return c.conditions.includes(condition);
}

export function addCondition(c: Combatant, condition: Condition, fromTimedEffect=false): void {
  if (hasFreedomOfMovement(c) && (condition === "paralyzed" || condition === "entangled")) {
    return;
  }
  if (c.blindnessImmune && condition === "blinded") {
    return;
  }
  if (
    (c.fearAuraSuppressRadiusFeet ?? 0) > 0 &&
    (condition === "shaken" || condition === "frightened" || condition === "panicked" || condition === "dazed")
  ) {
    return;
  }
  // A timed Ray can be suppressed in an Antimagic Field, so the visible
  // condition may be absent while its anchor still exists. Preserve any new
  // independent claim even during suppression.
  const suppressedRayClaim=(condition==="fatigued"||condition==="exhausted")&&
    (c.activeEffects??[]).some(e=>e.effectSpecId==="spell:ray-of-exhaustion"&&e.conditionClock&&e.conditions.includes(condition));
  if(!fromTimedEffect&&(c.conditions.includes(condition)||suppressedRayClaim))noteUntrackedConditionOverlap(c,condition);
  if (!c.conditions.includes(condition)) c.conditions.push(condition);
}

export function removeCondition(c: Combatant, condition: Condition): void {
  c.conditions = c.conditions.filter((item) => item !== condition);
  for(const e of c.activeEffects??[])if(e.untrackedConditionClaims?.includes(condition))
    e.untrackedConditionClaims=e.untrackedConditionClaims.filter(c=>c!==condition);
}

export function isHelpless(
  c: Pick<Combatant, "conditions"> & Partial<Pick<Combatant, "freedomOfMovement" | "activeEffects">>,
): boolean {
  return (
    c.conditions.includes("helpless") ||
    c.conditions.includes("sleeping") ||
    c.conditions.includes("unconscious") ||
    (c.conditions.includes("paralyzed") && !hasFreedomOfMovement(c)) ||
    c.conditions.includes("petrified")
  );
}

export function isSwarmCreature(
  c: Pick<Combatant, "swarm" | "creatureType">,
): boolean {
  if (c.swarm) return true;
  return /\bswarm\b/i.test(c.creatureType ?? "");
}

export function isImmuneToNonlethal(
  c: Pick<Combatant, "nonlethalImmune" | "undead" | "construct" | "creatureType">,
): boolean {
  if (c.nonlethalImmune || c.undead || c.construct) return true;
  const type = c.creatureType ?? "";
  return /\bundead\b/i.test(type) || /\bconstruct\b/i.test(type);
}

/**
 * Imunidade a atordoamento (SRD 3.5 + Imunidade Mórfica do Metamorfo de Guerra Nv 1, somente transformado).
 */
export function isImmuneToStun(
  c: Pick<
    Combatant,
    "warshaperLevel" | "activeTransformation" | "companionMeta" | "undead" | "construct" | "creatureType" | "swarm"
  >,
): { immune: boolean; reasonPt?: string } {
  if (!c.companionMeta && (c.warshaperLevel ?? 0) >= 1 && Boolean(c.activeTransformation)) {
    return { immune: true, reasonPt: "Imunidade Mórfica (Metamorfo de Guerra)" };
  }
  const type = c.creatureType ?? "";
  if (c.undead || /\bundead\b/i.test(type)) return { immune: true, reasonPt: "morto-vivo" };
  if (c.construct || /\bconstruct\b/i.test(type)) return { immune: true, reasonPt: "constructo" };
  if (c.swarm || /\b(?:ooze|elemental|plant|swarm)\b/i.test(type)) {
    return { immune: true, reasonPt: "tipo de criatura imune a atordoamento" };
  }
  return { immune: false };
}

export type CriticalImmunityCode =
  | "undead"
  | "construct"
  | "elemental"
  | "ooze"
  | "plant"
  | "swarm"
  | "incorporeal"
  | "amorphous"
  | "special-quality"
  | "morphic-immunity";

export interface CriticalImmunityResult {
  immune: boolean;
  code?: CriticalImmunityCode;
  reasonPt?: string;
}

/**
 * Imunidade canônica a acertos críticos e dano de precisão (SRD 3.5 Types & Subtypes / Rogue Sneak Attack
 * + Imunidade Mórfica do Metamorfo de Guerra Nv 1 enquanto transformado).
 * Usa exclusivamente flags estruturadas e tipo/subtipo real — nunca infere por nome, token ou rótulo.
 */
export function isImmuneToCriticalHits(
  c: Partial<
    Pick<
      Combatant,
      | "undead"
      | "construct"
      | "creatureType"
      | "swarm"
      | "incorporeal"
      | "amorphous"
      | "critImmune"
      | "warshaperLevel"
      | "activeTransformation"
      | "companionMeta"
    >
  >,
): CriticalImmunityResult {
  const type = c.creatureType ?? "";
  if (c.undead || /\bundead\b/i.test(type)) {
    return { immune: true, code: "undead", reasonPt: "morto-vivo" };
  }
  if (c.construct || /\bconstruct\b/i.test(type)) {
    return { immune: true, code: "construct", reasonPt: "constructo" };
  }
  if (/\belemental\b/i.test(type)) {
    return { immune: true, code: "elemental", reasonPt: "elemental" };
  }
  if (/\booze\b/i.test(type)) {
    return { immune: true, code: "ooze", reasonPt: "limo" };
  }
  if (/\bplant\b/i.test(type)) {
    return { immune: true, code: "plant", reasonPt: "planta" };
  }
  if (c.swarm || /\bswarm\b/i.test(type)) {
    return { immune: true, code: "swarm", reasonPt: "enxame" };
  }
  if (c.incorporeal || /\bincorporeal\b/i.test(type)) {
    return { immune: true, code: "incorporeal", reasonPt: "criatura incorpórea" };
  }
  if (c.amorphous) {
    return { immune: true, code: "amorphous", reasonPt: "criatura amorfa" };
  }
  if (c.critImmune) {
    return { immune: true, code: "special-quality", reasonPt: "traço especial imune a críticos" };
  }
  if (!c.companionMeta && (c.warshaperLevel ?? 0) >= 1 && Boolean(c.activeTransformation)) {
    return {
      immune: true,
      code: "morphic-immunity",
      reasonPt: "Imunidade Mórfica (Metamorfo de Guerra)",
    };
  }
  return { immune: false };
}

export type FlankingImmunityCode =
  | "elemental"
  | "ooze"
  | "swarm"
  | "amorphous"
  | "all-around-vision"
  | "improved-uncanny-dodge";

export interface FlankingImmunityResult {
  immune: boolean;
  code?: FlankingImmunityCode;
  reasonPt?: string;
}

/**
 * Imunidade canônica a flanqueamento (SRD 3.5):
 * - Imunes por tipo/subtipo/qualidade: Elemental, Limo, Enxame, Amorfo e Visão em 360°.
 * - Esquiva Sobrenatural Aprimorada: imune a flanqueamento, exceto por Ladino com nível >= alvo + 4.
 * - IMPORTANTE (SRD 3.5): Mortos-vivos, Constructos e Plantas PODEM ser flanqueados (+2 no ataque corpo a corpo),
 *   embora permaneçam imunes a acertos críticos e ataque furtivo.
 */
export function isImmuneToFlanking(
  target: Partial<
    Pick<
      Combatant,
      | "creatureType"
      | "swarm"
      | "amorphous"
      | "allAroundVision"
      | "improvedUncannyDodge"
      | "improvedUncannyDodgeLevel"
      | "level"
    >
  >,
  attacker?: Partial<Pick<Combatant, "rogueLevel" | "classId" | "level">>,
): FlankingImmunityResult {
  const type = target.creatureType ?? "";
  if (/\belemental\b/i.test(type)) {
    return { immune: true, code: "elemental", reasonPt: "elemental" };
  }
  if (/\booze\b/i.test(type)) {
    return { immune: true, code: "ooze", reasonPt: "limo" };
  }
  if (target.swarm || /\bswarm\b/i.test(type)) {
    return { immune: true, code: "swarm", reasonPt: "enxame" };
  }
  if (target.amorphous) {
    return { immune: true, code: "amorphous", reasonPt: "criatura amorfa" };
  }
  if (target.allAroundVision) {
    return { immune: true, code: "all-around-vision", reasonPt: "visão em 360°" };
  }
  if (target.improvedUncannyDodge) {
    const defenderLevel = target.improvedUncannyDodgeLevel ?? target.level ?? 1;
    const attackerRogueLevel =
      attacker?.rogueLevel ?? (attacker?.classId === "rogue" ? (attacker.level ?? 0) : 0);
    if (attackerRogueLevel < defenderLevel + 4) {
      return {
        immune: true,
        code: "improved-uncanny-dodge",
        reasonPt: "Esquiva Sobrenatural Aprimorada",
      };
    }
  }
  return { immune: false };
}

/**
 * Recalcula condições oficiais de PV e dano não letal (SRD 3.5 Injury and Death):
 * - Dano não letal NUNCA reduz PV nem converte para dano letal.
 * - `nonlethalDamage === hp` (com `hp > 0`): `staggered` (cambaleante).
 * - `nonlethalDamage > hp` (com `hp >= 0`): `unconscious` (inconsciente e indefeso, vivo — NÃO morto/morrendo).
 */
export function syncVitalConditions(c: Combatant): void {
  const nl = Math.max(0, Math.floor(c.nonlethalDamage ?? 0));
  c.nonlethalDamage = nl;

  if (hasCondition(c, "dead") || c.hp <= -10 || (c.kind === "monster" && c.hp <= 0)) {
    c.conditions = ["dead"];
    c.activeEffects = [];
    clearTemporaryHp(c);
    c.engulfedById = undefined;
    c.restraint = undefined;
    return;
  }

  if (c.hp < 0) {
    removeCondition(c, "disabled");
    removeCondition(c, "staggered");
    addCondition(c, "unconscious");
    if (!hasCondition(c, "stable")) {
      addCondition(c, "dying");
    }
    return;
  }

  removeCondition(c, "dying");
  removeCondition(c, "stable");

  if (c.hp === 0) {
    addCondition(c, "disabled");
    removeCondition(c, "staggered");
    if (nl > 0) {
      addCondition(c, "unconscious");
    } else if (!hasCondition(c, "sleeping")) {
      removeCondition(c, "unconscious");
    }
    return;
  }

  removeCondition(c, "disabled");
  if (nl > c.hp) {
    removeCondition(c, "staggered");
    addCondition(c, "unconscious");
  } else if (nl === c.hp && nl > 0) {
    addCondition(c, "staggered");
    if (!hasCondition(c, "sleeping")) {
      removeCondition(c, "unconscious");
    }
  } else {
    removeCondition(c, "staggered");
    if (!hasCondition(c, "sleeping")) {
      removeCondition(c, "unconscious");
    }
  }
}

export function isOutOfFight(c: Combatant): boolean {
  return (
    hasCondition(c, "dead") ||
    hasCondition(c, "dying") ||
    hasCondition(c, "stable") ||
    hasCondition(c, "unconscious") ||
    hasCondition(c, "sleeping") ||
    hasCondition(c, "petrified") ||
    c.hp <= -10 ||
    (c.kind === "monster" && c.hp <= 0)
  );
}

export function canAct(c: Combatant): boolean {
  if(c.sizeGrowthRepairRequired)return false;
  return (
    !isOutOfFight(c) &&
    !hasCondition(c, "dazed") &&
    !hasCondition(c, "stunned") &&
    !hasCondition(c, "rebuked") &&
    !hasCondition(c, "laughing") &&
    !(hasCondition(c, "paralyzed") && !hasFreedomOfMovement(c)) &&
    !hasCondition(c, "petrified")
  );
}

export function applyActiveEffect(c: Combatant, effect: ActiveEffect): void {
  const existing = c.activeEffects ?? [];
  // Anchored casts are independent occurrences, never collapse into an ordinary
  // effect of the same spec/source. Same id is an idempotent receipt/replay.
  if((hasConditionClock(effect)||effect.effectSpecId==="spell:spell-jump"||effect.effectSpecId==="spell:spikes")&&existing.some(e=>e.id===effect.id))return;
  const rawClaims=existing.flatMap(e=>e.untrackedConditionClaims??[]).filter(c=>effect.conditions.includes(c));
  if(rawClaims.length)effect={...effect,untrackedConditionClaims:[...new Set([...(effect.untrackedConditionClaims??[]),...rawClaims])]};
  // Atualiza efeito equivalente (mesmo specId + origem) mantendo a maior duração restante.
  const idx = existing.findIndex(
    (item) =>
      // Salto conserva suas ocorrencias: apenas o maior bonus vigente se aplica.
      effect.effectSpecId !== "spell:spell-jump" && effect.effectSpecId!=="spell:spikes" &&
      !hasConditionClock(item)&&!hasConditionClock(effect)&&
      item.effectSpecId === effect.effectSpecId &&
      (item.sourceActorId ?? "") === (effect.sourceActorId ?? ""),
  );
  if (idx >= 0) {
    const prev = existing[idx]!;
    const prevRem = prev.remainingRounds ?? 0;
    const nextRem = effect.remainingRounds ?? 0;
    const preserveExtendedDuration = Boolean(prev.metamagic) && prevRem > nextRem;
    existing[idx] = {
      ...effect,
      ...(preserveExtendedDuration ? {
        durationKind: prev.durationKind,
        durationRounds: prev.durationRounds,
        durationSeconds: prev.durationSeconds,
        remainingSeconds: prev.remainingSeconds,
        isPersistentSpell: prev.isPersistentSpell,
        metamagic: prev.metamagic,
      } : {}),
      remainingRounds:
        prev.remainingRounds === null || effect.remainingRounds === null
          ? null
          : Math.max(prevRem, nextRem),
    };
    c.activeEffects = existing;
  } else {
    c.activeEffects = [...existing, effect];
  }
  for (const cond of effect.conditions) {
    addCondition(c, cond, true);
  }
}

/**
 * Avança em 1 rodada os efeitos com duração finita de um combatente no início do seu turno.
 * Remove condições apenas se nenhum outro ActiveEffect restante ainda as sustentar.
 */
export function tickActiveEffects(c: Combatant): ActiveEffect[] {
  const effects = c.activeEffects;
  if (!effects || effects.length === 0) return [];
  const kept: ActiveEffect[] = [];
  const expired: ActiveEffect[] = [];
  for (const eff of effects) {
    if (hasConditionClock(eff)||eff.remainingRounds === undefined || eff.remainingRounds === null) {
      kept.push(eff);
      continue;
    }
    const nextRemaining = eff.remainingRounds - 1;
    if (nextRemaining <= 0) {
      expired.push(eff);
    } else {
      kept.push({ ...eff, remainingRounds: nextRemaining,
        ...(typeof eff.remainingSeconds === "number" ? {remainingSeconds: Math.max(0,eff.remainingSeconds-6)} : {}),
      });
    }
  }
  c.activeEffects = kept;
  reconcileTemporaryHpSources(c);
  if (expired.length > 0) {
    const stillHeld = new Set<Condition>();
    for (const eff of kept) {
      for (const cond of eff.conditions) stillHeld.add(cond);
    }
    const rawClaims=new Set(expired.flatMap(e=>e.untrackedConditionClaims??[]));
    for (const eff of expired) {
      for (const cond of eff.conditions) {
        if (!stillHeld.has(cond)&&!rawClaims.has(cond)) removeCondition(c, cond);
      }
    }
  }
  return expired;
}

export interface DamageOptions {
  /** Dano de magia, energia ou queda ignora Redução de Dano (SRD 3.5). */
  ignoreDr?: boolean;
  /** Ataque realizado com arma mágica (+1 ou superior) ou equivalente. */
  magical?: boolean;
  /** Tipo de dano físico da arma (cortante, perfurante, concussão). */
  damageType?: AttackProfile["damageType"];
  /** Material especial da arma (ferro frio, adamante, prata). */
  material?: WeaponMaterial;
  adamantineDrBypass?: boolean;
  /** Modalidade de ataque (usado por Proteção contra Flechas: RD 10/mágico apenas para `ranged`). */
  attackKind?: AttackProfile["kind"];
  weaponAlignmentTags?: readonly ("good"|"evil"|"lawful"|"chaotic")[];
}

const DR_BYPASS_PT: Record<string, string> = {
  magic: "mágico",
  bludgeoning: "concussão",
  slashing: "cortante",
  piercing: "perfurante",
  silver: "prata",
  "cold iron": "ferro frio",
  adamantine: "adamante",
  good: "bom",
  evil: "mal",
  lawful: "ordeiro",
  chaotic: "caótico",
  epic: "épico",
  "-": "—",
};

export function formatDrBypassPt(bypass?: string): string {
  if (!bypass) return "";
  return bypass
    .trim()
    .toLowerCase()
    .split(/\s+or\s+/)
    .map((alt) =>
      alt
        .split(/\s+and\s+/)
        .map((token) => DR_BYPASS_PT[token.trim()] ?? token.trim())
        .join(" e "),
    )
    .join(" ou ");
}

export function formatDrLabel(amount: number, bypass?: string): string {
  const suffix = formatDrBypassPt(bypass);
  return suffix ? `RD ${amount}/${suffix}` : `RD ${amount}`;
}

export function bypassesDamageReduction(
  bypass: string | undefined,
  options?: DamageOptions,
): boolean {
  return bypassesDrClause(bypass, options);
}

export function applyDamage(c: Combatant, amount: number, options?: DamageOptions): number {
  if (hasCondition(c, "dead")) return 0;
  const bestDr = resolveHighestApplicableDr(c, options);
  const dr = bestDr?.amount ?? 0;
  const prevented = Math.min(Math.max(0, amount), dr);
  if (bestDr?.effectId && prevented > 0) {
    consumeActiveEffectDrAbsorption(c, bestDr.effectId, prevented);
  }
  const afterDr = Math.max(0, amount - dr);
  let remaining = afterDr;
  if ((c.tempHp ?? 0) > 0 && remaining > 0) {
    remaining -= absorbTemporaryHp(c,remaining);
  }
  c.hp -= remaining;
  syncVitalConditions(c);
  return afterDr;
}

/**
 * Aplica dano não letal (contusão) na reserva separada de `hp` (SRD 3.5).
 * Nunca subtrai PV e nunca converte para dano letal; respeita imunidades e RD.
 */
export function applyNonlethalDamage(
  c: Combatant,
  amount: number,
  options?: DamageOptions,
): { dealt: number; immune: boolean } {
  if (hasCondition(c, "dead")) return { dealt: 0, immune: false };
  if (isImmuneToNonlethal(c)) return { dealt: 0, immune: true };
  const bestDr = resolveHighestApplicableDr(c, options);
  const dr = bestDr?.amount ?? 0;
  const prevented = Math.min(Math.max(0, amount), dr);
  if (bestDr?.effectId && prevented > 0) {
    consumeActiveEffectDrAbsorption(c, bestDr.effectId, prevented);
  }
  const afterDr = Math.max(0, amount - dr);
  c.nonlethalDamage = Math.max(0, c.nonlethalDamage ?? 0) + afterDr;
  syncVitalConditions(c);
  return { dealt: afterDr, immune: false };
}

/**
 * Cura mágica / restauração de PV (SRD 3.5):
 * além de recuperar PV (até `maxHp`), remove valor IGUAL de dano não letal acumulado.
 */
export function heal(c: Combatant, amount: number): void {
  if (hasCondition(c, "dead") || amount <= 0) return;
  c.hp = Math.min(c.maxHp, c.hp + amount);
  if ((c.nonlethalDamage ?? 0) > 0) {
    c.nonlethalDamage = Math.max(0, (c.nonlethalDamage ?? 0) - amount);
  }
  syncVitalConditions(c);
}

/**
 * Recuperação natural de dano não letal (SRD 3.5): 1 ponto por nível de personagem por hora.
 * Retorna a quantidade efetivamente recuperada.
 */
export function recoverNonlethalHourly(c: Combatant, hours: number): number {
  if (hasCondition(c, "dead") || hours <= 0) return 0;
  const current = Math.max(0, c.nonlethalDamage ?? 0);
  if (current === 0) return 0;
  const perHour = Math.max(1, Math.floor(c.level || 1));
  const recovered = Math.min(current, Math.floor(perHour * hours));
  c.nonlethalDamage = current - recovered;
  syncVitalConditions(c);
  return recovered;
}

/** Recuperação natural horária sobre `HeroVitals` fora de combate (1 por nível por hora). */
export function recoverVitalsNonlethalHourly(
  vitals: HeroVitals,
  level: number,
  hours: number,
  nowIso: string,
): HeroVitals {
  const current = Math.max(0, Math.floor(vitals.nonlethalDamage ?? 0));
  if (current === 0 || hours <= 0) return vitals;
  const recovered = Math.min(current, Math.floor(Math.max(1, level) * hours));
  const nextNl = current - recovered;
  const nextConditions = vitals.conditions.filter((cond) => {
    if (cond === "staggered" && nextNl !== vitals.currentHp) return false;
    if (cond === "unconscious" && vitals.currentHp > 0 && nextNl <= vitals.currentHp) return false;
    return true;
  });
  if (vitals.currentHp > 0 && nextNl === vitals.currentHp && nextNl > 0 && !nextConditions.includes("staggered")) {
    nextConditions.push("staggered");
  }
  return {
    ...vitals,
    nonlethalDamage: nextNl,
    conditions: nextConditions,
    updatedAt: nowIso,
  };
}
