import { spellMandatoryResourceBlockReason } from "./runtime-contract";
import type { ActiveEffect, Combatant, CombatPreparedSpellEntry } from "../types";
import { getSpellEffect } from "./effects";

export type DurationMetamagicFeat = "extend-spell" | "persistent-spell";
export interface DurationMetamagic {
  featId: DurationMetamagicFeat;
  paidWithDmm: boolean;
}

/** Curated fixed/personal ranges; unreviewed spells fail closed for Persistent Spell. */
const PERSISTENT_RANGES = new Set([
  "divine-favor", "divine-power", "shield", "bless", "prayer", "recitation", "righteous-wrath-of-the-faithful",
  "vigor-mass-lesser", "vigorous-circle", "antimagic-field",
  // P1A: apenas alcance estritamente Pessoal (Toque/Curto/Pessoal-ou-Toque falham fechados).
  "righteous-might", "longstrider",
  // P2: apenas alcance estritamente Pessoal (Pessoal-ou-Toque como Invisibilidade falha fechado; Piscar é Pessoal 1 rod/NC).
  "blink",
  // P6-DEFESA: Escudo Entrópico é estritamente alcance Pessoal (1 min/NC).
  "entropic-shield",
  "find-traps",
]);

export function metamagicCost(feat: DurationMetamagicFeat): number {
  return feat === "persistent-spell" ? 7 : 2;
}

export function metamagicSlotAdjustment(feat: DurationMetamagicFeat): number {
  return feat === "persistent-spell" ? 6 : 1;
}

export function validateDurationMetamagic(feats: readonly string[], spellId: string, featId: DurationMetamagicFeat): string | null {
  if (!["extend-spell", "persistent-spell"].includes(featId) || !feats.includes(featId)) return "Talento metamágico não possuído";
  if (featId === "persistent-spell" && !feats.includes("extend-spell")) return "Exige Estender Magia";
  const effect = getSpellEffect(spellId);
  const extendableControl = effect?.kind === "control" && (effect.p6ControlMechanic === "crushing-despair" || spellId === "hold-animal" || spellId === "hideous-laughter");
  if (
    !((spellId === "ray-of-exhaustion" || spellId==="touch-of-idiocy") && featId === "extend-spell") && !extendableControl &&
    (effect?.kind !== "buff" || (!effect.fixedRounds && !effect.roundsPerCl && !effect.baseRoundsPlusPerCl))
  ) {
    return "A duração dessa magia não está homologada";
  }
  if (effect?.kind === "buff" && (effect.featherFall || effect.p2Mechanic === "obscuring-mist")) {
    return "A duração ou natureza dessa magia não está homologada para metamagia";
  }
  if (featId === "persistent-spell" && !PERSISTENT_RANGES.has(spellId)) return "Magia Persistente exige alcance pessoal ou fixo";
  return null;
}

export function validateDivineMetamagic(
  actor: Combatant, entry: CombatPreparedSpellEntry | undefined, meta: DurationMetamagic,
): string | null {
  if (meta.paidWithDmm !== true || !["extend-spell", "persistent-spell"].includes(meta.featId)) return "Metamagia não suportada";
  if (!actor.feats.includes(meta.featId) || !actor.feats.includes("divine-metamagic") ||
      actor.divineMetamagicFeatId !== meta.featId) return "Talento de Metamagia Divina não escolhido";
  if (meta.featId === "persistent-spell" && !actor.feats.includes("extend-spell")) return "Exige Estender Magia";
  if (!entry || !entry.executable || entry.spent || entry.viaAnyspell || entry.preparedMetamagic) return "Exige preparo divino disponível";
  const progression = actor.casterProgressions?.find(p => p.listId === entry.progressionId);
  if (progression?.caster !== "divine") return "Metamagia Divina exige magia divina";
  const eligibility = validateDurationMetamagic(actor.feats, entry.spellId, meta.featId);
  if (eligibility) return eligibility;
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
    metamagic: {...meta, ...(meta.paidWithDmm ? {turnUndeadSpent: metamagicCost(meta.featId)} : {})}};
}

/** Exploration pre-buffs: standard-action divine buffs with a safe out-of-combat
 * contract (no healing-over-time ticks, sacrifice, AoE damage, ritual side effect,
 * or tactical footprint resize). Range/recipients and the actual buff are still
 * resolved by the canonical combat engine. */
const SCENE_BUFFS = new Set([
  "divine-favor", "divine-power", "bless", "prayer", "recitation", "righteous-wrath-of-the-faithful",
  "bulls-strength", "cats-grace", "bears-endurance", "foxs-cunning", "owls-wisdom", "eagles-splendor",
  "barkskin", "shield-of-faith", "magic-vestment", "aid", "resistance",
  // Lote P1A com contrato seguro de exploração (Força dos Justos fica restrita a combate pelo crescimento de ocupação).
  "magic-weapon", "magic-weapon-greater", "magic-fang", "magic-fang-greater",
  "protection-from-evil", "resist-energy", "protection-from-energy",
  "longstrider", "death-ward", "freedom-of-movement", "spell-immunity",
  // Lote P1B: Resistência à Magia (1 ação padrão, 1 min/NC, toque, buff divino puro).
  "spell-resistance",
  // Lote P6-BUFFS: 6 buffs divinos seguros (arcanas puras, cone ofensivo e concentração ficam fora).
  "bears-endurance-mass", "bulls-strength-mass", "cats-grace-mass",
  "eagles-splendor-mass", "owls-wisdom-mass", "virtue",
  // Lote P6-DEFESA: 9 abjurações divinas seguras para exploração (modo outward; sem custo em PO).
  "entropic-shield", "protection-from-chaos", "protection-from-good", "protection-from-law",
  "magic-circle-against-chaos", "magic-circle-against-good", "magic-circle-against-law",
  "spell-immunity-greater", "mind-blank",
  // P8: pessoal, bônus somente em Procurar armadilhas com contexto explícito do Mestre.
  "find-traps",
]);

export function validateSceneBuffEntry(actor: Combatant, entry: CombatPreparedSpellEntry | undefined, surface: "story" | "gm" = "gm"): string | null {
  const blocked = entry && spellMandatoryResourceBlockReason(entry.spellId);
  if (blocked) return blocked;
  if (!entry || entry.spent || !entry.executable || entry.viaAnyspell) return "Preparo de magia indisponível";
  const progression = actor.casterProgressions?.find(p => p.listId === entry.progressionId);
  if (progression?.caster !== "divine" || progression.casting !== "prepared") return "Pré-buff exige preparo divino";
  if ((!SCENE_BUFFS.has(entry.spellId) && !(surface === "story" && ["find-traps","spikes"].includes(entry.spellId))) || getSpellEffect(entry.spellId)?.kind !== "buff") return "Magia ainda não homologada para pré-buff em exploração";
  return null;
}
