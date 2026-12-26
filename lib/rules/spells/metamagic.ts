import type { ActiveEffect, Combatant, CombatPreparedSpellEntry } from "../types";
import { getSpellEffect } from "./effects";

export type DurationMetamagicFeat = "extend-spell" | "persistent-spell";
export interface DurationMetamagic {
  featId: DurationMetamagicFeat;
  paidWithDmm: true;
}

/** Curated fixed/personal ranges; unreviewed spells fail closed for Persistent Spell. */
const PERSISTENT_RANGES = new Set([
  "shield", "bless", "prayer", "recitation", "righteous-wrath-of-the-faithful",
  "vigor-mass-lesser", "antimagic-field",
]);

export function metamagicCost(feat: DurationMetamagicFeat): number {
  return feat === "persistent-spell" ? 7 : 2;
}

export function validateDivineMetamagic(
  actor: Combatant, entry: CombatPreparedSpellEntry | undefined, meta: DurationMetamagic,
): string | null {
  if (meta.paidWithDmm !== true || !["extend-spell", "persistent-spell"].includes(meta.featId)) return "Metamagia não suportada";
  if (!actor.feats.includes(meta.featId) || !actor.feats.includes("divine-metamagic") ||
      actor.divineMetamagicFeatId !== meta.featId) return "Talento de Metamagia Divina não escolhido";
  if (meta.featId === "persistent-spell" && !actor.feats.includes("extend-spell")) return "Exige Estender Magia";
  if (!entry || !entry.executable || entry.spent || entry.viaAnyspell) return "Exige preparo divino disponível";
  const progression = actor.casterProgressions?.find(p => p.listId === entry.progressionId);
  if (progression?.caster !== "divine") return "Metamagia Divina exige magia divina";
  const effect = getSpellEffect(entry.spellId);
  if (effect?.kind !== "buff" || (!effect.fixedRounds && !effect.roundsPerCl && !effect.baseRoundsPlusPerCl)) return "A duração dessa magia não está homologada";
  if (effect.featherFall) return "Conjuração imediata não homologada para metamagia";
  if (meta.featId === "persistent-spell" && !PERSISTENT_RANGES.has(entry.spellId)) return "Magia Persistente exige alcance pessoal ou fixo";
  if ((actor.turnUndeadRemaining ?? 0) < metamagicCost(meta.featId)) return "Tentativas de expulsão insuficientes";
  return null;
}

export function metamagicDuration(
  baseRounds: number, baseKind: ActiveEffect["durationKind"], meta?: DurationMetamagic,
): Pick<ActiveEffect, "durationRounds" | "remainingRounds" | "durationKind" | "metamagic" | "isPersistentSpell"> {
  if (!meta) return {durationRounds: baseRounds, remainingRounds: baseRounds, durationKind: baseKind};
  const persistent = meta.featId === "persistent-spell";
  const rounds = persistent ? 14400 : baseRounds * 2;
  return {durationRounds: rounds, remainingRounds: rounds, durationKind: persistent ? "hours-24" : baseKind,
    ...(persistent ? {isPersistentSpell: true} : {}),
    metamagic: {...meta, turnUndeadSpent: metamagicCost(meta.featId)}};
}
