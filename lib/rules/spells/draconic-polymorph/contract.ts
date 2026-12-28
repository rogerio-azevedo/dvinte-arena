import type { CombatPreparedSpellEntry } from "../../types";

/** Draconomicon p.79, specific exceptions to Polymorph. Pure proposal only.
 * A host must separately verify canonical Polymorph species eligibility, physical
 * averages, space, source, ACL, action and slot, and atomic transformation lifecycle.
 */
export interface DraconicFormFacts {
  readonly speciesId: string;
  readonly racialHitDice: number;
  readonly averagePhysical: { str: number; dex: number; con: number };
  readonly polymorphEligibilityVerified: boolean;
}

export function proposeDraconicPolymorph(input: {
  casterId: string; targetId: string; casterHitDice: number; casterLevel: number;
  entry: CombatPreparedSpellEntry; form: DraconicFormFacts;
}) {
  const {entry,form,casterHitDice,casterLevel}=input;
  if (input.casterId!==input.targetId || !input.casterId ||
      !Number.isSafeInteger(casterHitDice)||casterHitDice<1||
      !Number.isSafeInteger(casterLevel)||casterLevel<1 ||
      !form.polymorphEligibilityVerified || !form.speciesId ||
      !Number.isFinite(form.racialHitDice)||form.racialHitDice<=0||
      form.racialHitDice>Math.min(casterHitDice,20) ||
      Object.values(form.averagePhysical).some(n=>!Number.isSafeInteger(n)||n<1)) return null;
  const meta=entry.viaAnyspell;
  // Initial pure pilot: only genuine Greater Anyspell arcane C5 / cleric domain C6.
  if (entry.spent || entry.preparedMetamagic || entry.spellId!=="draconic-polymorph" || entry.circle!==6 ||
      entry.progressionId!=="cleric" || !entry.domainRestricted ||
      entry.entryId!=="prep:cleric:6:dom:anyspell-greater" ||
      !meta || meta.entryId!==entry.entryId || meta.progressionId!==entry.progressionId ||
      meta.anyspellSpellId!=="anyspell-greater"||meta.domainSlotCircle!==6||
      meta.arcaneSpellId!==entry.spellId||meta.arcaneCircle!==5||
      !["wizard","sorcerer"].includes(meta.arcaneListId)||
      !meta.isArcane||meta.dmmEligible||meta.hasSomaticComponent) return null;
  return {
    spellId:"draconic-polymorph" as const, entryId:entry.entryId, speciesId:form.speciesId,
    physicalScores:{str:form.averagePhysical.str+8,dex:form.averagePhysical.dex,con:form.averagePhysical.con+2},
    durationRounds:casterLevel*10,durationSeconds:casterLevel*60,
    replacesPolymorph:true, grantsExtraordinaryQualities:false,
    hasSomaticComponent:false, dismissible:true,
  };
}
