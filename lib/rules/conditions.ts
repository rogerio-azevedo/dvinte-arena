import type { ActiveEffect, AttackProfile, Combatant, Condition } from "./types";

export function hasCondition(c: Combatant, condition: Condition): boolean {
  return c.conditions.includes(condition);
}

export function addCondition(c: Combatant, condition: Condition): void {
  if (!c.conditions.includes(condition)) c.conditions.push(condition);
}

export function removeCondition(c: Combatant, condition: Condition): void {
  c.conditions = c.conditions.filter((item) => item !== condition);
}

export function isHelpless(c: Pick<Combatant, "conditions">): boolean {
  return (
    c.conditions.includes("sleeping") ||
    c.conditions.includes("unconscious") ||
    c.conditions.includes("paralyzed") ||
    c.conditions.includes("petrified")
  );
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
  if (options?.ignoreDr) return true;
  if (!bypass) return false;
  const normalized = bypass.trim().toLowerCase();
  if (!normalized || normalized === "-") return false;
  return normalized.split(/\s+or\s+/).some((alternative) =>
    alternative.split(/\s+and\s+/).every((raw) => {
      const token = raw.trim();
      if (token === "magic") return Boolean(options?.magical);
      if (token === "bludgeoning" || token === "slashing" || token === "piercing") {
        return options?.damageType === token;
      }
      return false;
    }),
  );
}

export function applyDamage(c: Combatant, amount: number, options?: DamageOptions): number {
  if (hasCondition(c, "dead")) return 0;
  const dr =
    c.damageReduction > 0 && !bypassesDamageReduction(c.damageReductionBypass, options)
      ? c.damageReduction
      : 0;
  const afterDr = Math.max(0, amount - dr);
  let remaining = afterDr;
  if ((c.tempHp ?? 0) > 0 && remaining > 0) {
    const absorbed = Math.min(c.tempHp ?? 0, remaining);
    c.tempHp = (c.tempHp ?? 0) - absorbed;
    remaining -= absorbed;
  }
  c.hp -= remaining;
  if (c.hp <= -10 || (c.kind === "monster" && c.hp <= 0)) {
    c.conditions = ["dead"];
    c.activeEffects = [];
    c.engulfedById = undefined;
    return afterDr;
  }
  if (c.hp < 0) {
    removeCondition(c, "disabled");
    removeCondition(c, "stable");
    addCondition(c, "dying");
    addCondition(c, "unconscious");
    return afterDr;
  }
  if (c.hp === 0) {
    removeCondition(c, "dying");
    addCondition(c, "disabled");
  }
  return afterDr;
}

export function heal(c: Combatant, amount: number): void {
  if (hasCondition(c, "dead")) return;
  c.hp = Math.min(c.maxHp, c.hp + amount);
  if (c.hp > 0) {
    removeCondition(c, "dying");
    removeCondition(c, "stable");
    removeCondition(c, "disabled");
    removeCondition(c, "unconscious");
  } else if (c.hp === 0 && c.kind !== "monster") {
    removeCondition(c, "dying");
    addCondition(c, "disabled");
    removeCondition(c, "unconscious");
  }
}
