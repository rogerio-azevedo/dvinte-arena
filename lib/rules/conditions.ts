import { bypassesDrClause, resolveHighestApplicableDr } from "./ability-damage";
import type { ActiveEffect, AttackProfile, Combatant, Condition, HeroVitals, WeaponMaterial } from "./types";

export function hasCondition(c: Combatant, condition: Condition): boolean {
  return c.conditions.includes(condition);
}

export function addCondition(c: Combatant, condition: Condition): void {
  if (c.freedomOfMovement && (condition === "paralyzed" || condition === "entangled")) {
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
  if (!c.conditions.includes(condition)) c.conditions.push(condition);
}

export function removeCondition(c: Combatant, condition: Condition): void {
  c.conditions = c.conditions.filter((item) => item !== condition);
}

export function isHelpless(c: Pick<Combatant, "conditions">): boolean {
  return (
    c.conditions.includes("helpless") ||
    c.conditions.includes("sleeping") ||
    c.conditions.includes("unconscious") ||
    c.conditions.includes("paralyzed") ||
    c.conditions.includes("petrified")
  );
}

export function isImmuneToNonlethal(
  c: Pick<Combatant, "nonlethalImmune" | "undead" | "construct" | "creatureType">,
): boolean {
  if (c.nonlethalImmune || c.undead || c.construct) return true;
  const type = (c.creatureType ?? "").toLowerCase();
  return type.includes("undead") || type.includes("construct");
}

/**
 * Imunidade a atordoamento (SRD 3.5 + Imunidade Mórfica do Metamorfo de Guerra Nv 1, somente transformado).
 */
export function isImmuneToStun(
  c: Pick<Combatant, "warshaperLevel" | "activeTransformation" | "undead" | "construct" | "creatureType">,
): { immune: boolean; reasonPt?: string } {
  if ((c.warshaperLevel ?? 0) >= 1 && Boolean(c.activeTransformation)) {
    return { immune: true, reasonPt: "Imunidade Mórfica (Metamorfo de Guerra)" };
  }
  const type = (c.creatureType ?? "").toLowerCase();
  if (c.undead || type.includes("undead")) return { immune: true, reasonPt: "morto-vivo" };
  if (c.construct || type.includes("construct")) return { immune: true, reasonPt: "constructo" };
  if (/ooze|elemental|plant|swarm/i.test(type)) {
    return { immune: true, reasonPt: "tipo de criatura imune a atordoamento" };
  }
  return { immune: false };
}

/**
 * Imunidade a acertos críticos (Imunidade Mórfica do Metamorfo de Guerra Nv 1, somente transformado).
 */
export function isImmuneToCriticalHits(
  c: Pick<Combatant, "warshaperLevel" | "activeTransformation">,
): { immune: boolean; reasonPt?: string } {
  if ((c.warshaperLevel ?? 0) >= 1 && Boolean(c.activeTransformation)) {
    return { immune: true, reasonPt: "Imunidade Mórfica (Metamorfo de Guerra)" };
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
  return (
    !isOutOfFight(c) &&
    !hasCondition(c, "dazed") &&
    !hasCondition(c, "stunned") &&
    !hasCondition(c, "paralyzed") &&
    !hasCondition(c, "petrified")
  );
}

export function applyActiveEffect(c: Combatant, effect: ActiveEffect): void {
  const existing = c.activeEffects ?? [];
  // Atualiza efeito equivalente (mesmo specId + origem) mantendo a maior duração restante.
  const idx = existing.findIndex(
    (item) =>
      item.effectSpecId === effect.effectSpecId &&
      (item.sourceActorId ?? "") === (effect.sourceActorId ?? ""),
  );
  if (idx >= 0) {
    const prev = existing[idx]!;
    const prevRem = prev.remainingRounds ?? 0;
    const nextRem = effect.remainingRounds ?? 0;
    existing[idx] = {
      ...effect,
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
    addCondition(c, cond);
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
    if (eff.remainingRounds === undefined || eff.remainingRounds === null) {
      kept.push(eff);
      continue;
    }
    const nextRemaining = eff.remainingRounds - 1;
    if (nextRemaining <= 0) {
      expired.push(eff);
    } else {
      kept.push({ ...eff, remainingRounds: nextRemaining });
    }
  }
  c.activeEffects = kept;
  if (expired.length > 0) {
    const stillHeld = new Set<Condition>();
    for (const eff of kept) {
      for (const cond of eff.conditions) stillHeld.add(cond);
    }
    for (const eff of expired) {
      for (const cond of eff.conditions) {
        if (!stillHeld.has(cond)) removeCondition(c, cond);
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
  const afterDr = Math.max(0, amount - dr);
  let remaining = afterDr;
  if ((c.tempHp ?? 0) > 0 && remaining > 0) {
    const absorbed = Math.min(c.tempHp ?? 0, remaining);
    c.tempHp = (c.tempHp ?? 0) - absorbed;
    remaining -= absorbed;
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
