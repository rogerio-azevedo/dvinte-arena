import type {ActiveEffect,Combatant,CombatState} from "../types";
import {isVisionEffectActive,visionMagicSuppressedAt} from "../vision-magic";

/** Narrow defense family only: do not infer suppression of arbitrary item,
 * class, circumstance, or other spell bonuses. Same 3D/LoE query as the light
 * source from Luminous Armor. No dispelling, mutation, or clock advancement. */
const DEFENSIVE_SPELL_SPEC_IDS=new Set([
  "spell:luminous-armor-greater",
  "spell:magic-vestment:armor",
  "spell:magic-vestment:shield",
]);
export function suppressedDefensiveSpellEffects(
  target:Combatant,state?:Pick<CombatState,"map"|"combatants">,
):ActiveEffect[]{
  if(!state)return [];
  const candidates=(target.activeEffects??[]).filter(e=>DEFENSIVE_SPELL_SPEC_IDS.has(e.effectSpecId)&&isVisionEffectActive(e));
  return candidates.length&&visionMagicSuppressedAt(state,target)?candidates:[];
}
