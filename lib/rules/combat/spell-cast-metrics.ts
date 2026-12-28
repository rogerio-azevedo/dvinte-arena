/** Shared canonical prepared-cast metrics. No source authorization/debit here. */
import { abilityModifier } from "../character";
import { activeNegativeLevels } from "../spells/p1b-rules";
import type { Ability, Combatant } from "../types";
import { penetrationBonus, spellFocusBonus } from "./feats";
import { effectiveAbilityScore } from "./maneuvers";

export function effectiveSpellCasterLevel(actor:Combatant,rawCasterLevel:number):number {
  return Math.max(1,rawCasterLevel-activeNegativeLevels(actor));
}
export function preparedSpellCastMetrics(actor:Combatant,spellAbility:Ability,circle:number,school:string,rawCasterLevel:number){
  const abilityScore=effectiveAbilityScore(actor,spellAbility);
  const abilityMod=abilityModifier(abilityScore);
  const focus=spellFocusBonus(actor,school);
  return {abilityScore,abilityMod,focus,rawCasterLevel,
    effectiveCasterLevel:effectiveSpellCasterLevel(actor,rawCasterLevel),
    negativeLevelPenalty:activeNegativeLevels(actor),saveDc:10+circle+abilityMod+focus,
    srPenetrationBonus:penetrationBonus(actor)};
}
