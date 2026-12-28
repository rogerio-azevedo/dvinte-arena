import { activeNegativeLevels } from "../negative-levels";
import { effectiveBab } from "../base-attack";
import { abilityModifier } from "../character";
import type { AttackProfile, Combatant } from "../types";

export function hasFeat(combatant: Combatant, id: string): boolean {
  return combatant.feats.includes(id);
}

export function stanceCap(bab: number): number {
  return Math.max(0, Math.min(5, bab));
}

export function powerAttackValue(actor: Combatant): number {
  if (!hasFeat(actor, "power-attack")) return 0;
  return Math.max(0, Math.min(effectiveBab(actor), actor.powerAttack ?? 0));
}

export function expertiseValue(actor: Combatant): number {
  if (!hasFeat(actor, "combat-expertise")) return 0;
  return Math.max(0, Math.min(stanceCap(effectiveBab(actor)), actor.combatExpertise ?? 0));
}

export function powerAttackDamageBonus(actor: Combatant, attack: AttackProfile): number {
  const value = powerAttackValue(actor);
  if (value <= 0) return 0;
  if (attack.kind === "ranged" || attack.kind === "ranged-touch" || attack.kind === "touch") return 0;
  if (attack.light) return 0;
  return attack.twoHanded ? value * 2 : value;
}

export function finesseAbility(
  actor: Combatant,
  attack: AttackProfile,
  strMod: number,
  dexMod: number,
): { name: string; value: number } {
  const ranged = attack.kind === "ranged" || attack.kind === "ranged-touch";
  if (ranged) return { name: "Destreza", value: dexMod };
  if (hasFeat(actor, "weapon-finesse") && attack.finesse && dexMod > strMod) {
    return { name: "Destreza", value: dexMod };
  }
  return { name: "Força", value: strMod };
}

export function spellFocusBonus(actor: Combatant, school: string): number {
  if (!actor.spellFocusSchool || actor.spellFocusSchool !== school) return 0;
  let bonus = 0;
  if (hasFeat(actor, "spell-focus")) bonus += 1;
  if (hasFeat(actor, "greater-spell-focus")) bonus += 1;
  return bonus;
}

export function penetrationBonus(actor: Combatant): number {
  let bonus = actor.spellPenetration ?? 0;
  if (hasFeat(actor, "spell-penetration")) bonus += 2;
  if (hasFeat(actor, "greater-spell-penetration")) bonus += 2;
  return bonus;
}

export function concentrationBonus(actor: Combatant): number {
  const base = actor.concentration ?? abilityModifier(actor.abilities.con);
  return base + (hasFeat(actor, "combat-casting") ? 4 : 0) - activeNegativeLevels(actor);
}

export function manyshotCount(bab: number): number {
  if (bab >= 16) return 4;
  if (bab >= 11) return 3;
  return 2;
}

export function manyshotPenalty(arrows: number): number {
  return -4 - Math.max(0, arrows - 2) * 2;
}

export function canSpringAttack(actor: Combatant, ranged: boolean): boolean {
  if (ranged) return hasFeat(actor, "shot-on-the-run");
  return hasFeat(actor, "spring-attack");
}

export function springMoveLeft(actor: Combatant): number {
  return Math.max(0, actor.speed - (actor.movedFeet ?? 0));
}
