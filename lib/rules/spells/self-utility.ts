import type { ActiveEffect, Combatant } from "../types";

export interface JumpItemBonusBreakdown { enhancement: number; other: number; included: number }

export function hasVerifiedJumpItemBreakdown(actor:Pick<Combatant,"equipmentJumpBonuses">):boolean {
  const item=actor.equipmentJumpBonuses;
  return Boolean(item&&[item.enhancement,item.other,item.included].every(n=>Number.isFinite(n)&&n>=0)&&item.included===Math.max(item.enhancement,item.other));
}

export function jumpEnhancementAtCasterLevel(cl:number): number {
  return cl>=9?30:cl>=5?20:10;
}

export function activeJumpEnhancement(actor:Pick<Combatant,"activeEffects">):number {
  return Math.max(0,...(actor.activeEffects??[]).filter(e=>e.effectSpecId==="spell:spell-jump"&&
    (e.remainingRounds===undefined||e.remainingRounds===null||e.remainingRounds>0)&&
    (e.remainingSeconds===undefined||e.remainingSeconds===null||e.remainingSeconds>0))
    .map(e=>e.jumpEnhancementBonus??0).filter(Number.isFinite));
}
/** The existing jump modifier incorporates the largest precomputed item skill bonus;
 * add only the difference introduced by the enhancement spell, keeping competence
 * separate rather than adding an enhancement twice. Unknown legacy types are folded
 * into enhancement at build time (conservative). */
export function jumpSpellNetBonus(actor:Pick<Combatant,"activeEffects"|"equipmentJumpBonuses"|"activeTransformation"|"meldedEquipment">,inAntimagic=false):number {
  if(inAntimagic||actor.activeTransformation||actor.meldedEquipment)return 0;
  const item=actor.equipmentJumpBonuses, spell=activeJumpEnhancement(actor);
  if(!item||spell<=0||!hasVerifiedJumpItemBreakdown(actor)||spell<=item.enhancement)return 0;
  return Math.max(0,Math.max(item.enhancement,spell)+item.other-item.included);
}

/** Do not infer removability from names, regex or effect school. Item attachment,
 * GM-only and unspecified/story effects are outside this pilot. */
export function isVerifiedCreatureCurseRemovable(e:ActiveEffect):boolean {
  return e.isCurse===true&&e.removableByRemoveCurse===true&&!e.isCursedItemEffect&&
    e.visibility!=="gm-only"&&!e.hiddenFromPlayers;
}
