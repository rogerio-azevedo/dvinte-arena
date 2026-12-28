/** Host-only R4 prepared source derivation from the encounter's authoritative
 * CharacterBuild snapshot, NOT the editable global ficha. Still non-executable:
 * R4 has no registered cast action or persisted scene facts yet. */
import type { CharacterBuild, CombatState, Combatant } from "../types";
import { DEITY_CAUSE_ID, clericDeityRaceError, getDeity, isClericAlignmentAllowedForDeity, domainAlignmentError } from "@/lib/data/srd/deities";
import { getClericDomain } from "@/lib/data/srd/domains";
import { effectiveCasterProgressions, effectiveDomains } from "@/lib/game/multiclass";
import { applyAbilityBonusSlots, buildPreparedSpellEntries, hasExplicitPreparedGrimoire, summarizeBuild } from "@/lib/game/build-character";
import { holdsForCombatant } from "../combat/maneuvers";
import { preparedSpellCastMetrics } from "../combat/spell-cast-metrics";
import { canAct, hasCondition } from "../conditions";
import { canCastSpellInCurrentForm } from "../transformation";
import { hasPendingCombatResolution, hasBlockingPendingRolls } from "../interactive-rolls/core";
import { evaluateR2AooAndAntimagicContract } from "./r2-damage/shared";
import { DIVINE_WORD_SPECS,deepFreeze,type DivineWordSpellId,type CastingSourceInput,type DeityAffiliationInput } from "./r4-divine-words";
import type { R4CanonicalCastFacts } from "./r4-host-preflight";

export interface R4EncounterBuildProof {
  /** This proof is generated only from an authorized encounter-local build record.
   * Host MUST establish identity (e.g. gm_hero binding or story copy), not name match. */
  combatantId:string; encounterId:string; revision:number; build:CharacterBuild;
  grantsVerifiedByHost:true;
  /** All actual relevant CL bonuses known (other unsupported sources remain manual). */
  casterLevelModifiersComplete:true;
  /** Exact grant for domain slot if multiple selected domains can supply the same spell.
   * Missing proof = refuse ambiguity, never pick arbitrarily. */
  exactDomainId?:string;
}
const proofs=new WeakSet<object>();
export function confirmR4EncounterBuildProof(input:R4EncounterBuildProof):Readonly<R4EncounterBuildProof>{
  const p=deepFreeze(structuredClone(input));proofs.add(p);return p;
}
export type R4CanonicalSourceResult={kind:"source";facts:R4CanonicalCastFacts;entryId:string;executable:false}|{kind:"manual";reason:string};
function manual(reason:string):R4CanonicalSourceResult{return {kind:"manual",reason};}
function ordinaryStandardAvailable(actor:Combatant):boolean{
  // Narrow ordinary action only: extra-standard and staggered move interaction
  // require the canonical dispatcher (no scope expansion here).
  return !actor.usedStandard&&!actor.usedFullRound&&!(hasCondition(actor,"staggered")&&(actor.usedMove||actor.movedThisTurn||(actor.movedFeet??0)>0));
}
export function deriveR4CanonicalSource(
  state:CombatState,encounterId:string,currentRevision:number,actorId:string,entryId:string,spellId:DivineWordSpellId,proof:Readonly<R4EncounterBuildProof>
):R4CanonicalSourceResult{
  if(!proofs.has(proof)||proof.encounterId!==encounterId||proof.revision!==currentRevision||proof.combatantId!==actorId||
    !proof.grantsVerifiedByHost||!proof.casterLevelModifiersComplete)return manual("unverified-build-origin");
  const actor=state.combatants.find(c=>c.id===actorId);
  const build=proof.build;
  if(!actor||actor.kind!=="pc"||build.id!==actor.id||actor.alignment!==build.alignment||!actor.deityId||actor.deityId!==build.deityId||
    !hasExplicitPreparedGrimoire(build)||state.status!=="active"||state.initiative[state.turnIndex]?.id!==actorId||
    !canAct(actor)||!ordinaryStandardAvailable(actor)||!canCastSpellInCurrentForm(actor).allowed||actor.pendingSpellCast||
    hasPendingCombatResolution(state)||hasBlockingPendingRolls(state)||holdsForCombatant(state,actorId).length>0||hasCondition(actor,"grappled"))return manual("unverified-action-or-build");
  const spec=DIVINE_WORD_SPECS[spellId];
  const entry=actor.preparedEntries?.find(e=>e.entryId===entryId);
  const progression=actor.casterProgressions?.find(p=>p.listId===entry?.progressionId);
  const canonicalProg=effectiveCasterProgressions(build).find(p=>p.listId==="cleric");
  if(!spec||!entry||entry.spellId!==spellId||entry.spent||entry.circle!==7||entry.viaAnyspell||entry.preparedMetamagic||
    !progression||progression.listId!=="cleric"||progression.caster!=="divine"||progression.casting!=="prepared"||
    progression.spellAbility!=="wis"||progression.maxUnlockedCircle<7||!canonicalProg||
    progression.casterLevel!==canonicalProg.casterLevel||progression.maxUnlockedCircle!==canonicalProg.maxUnlockedCircle)return manual("unverified-progression-or-entry");
  const prepared=buildPreparedSpellEntries(build);
  const original=prepared.find(p=>p.entryId===entryId&&p.spellId===spellId&&p.circle===7&&p.progressionId==="cleric"&&p.domainRestricted===entry.domainRestricted);
  if(!original||original.preparedMetamagic||original.viaAnyspell)return manual("entry-not-in-encounter-grimoire");
  const domains=effectiveDomains(build);
  // All domain grants must be verified from the encounter build source, including
  // prestige bonus grants; reject unknown domain or wrong alignment.
  if(!build.domains||new Set(domains).size!==domains.length||domains.some(d=>!getClericDomain(d)||domainAlignmentError(d,build.alignment)))return manual("unverified-domain-list");
  let deity:DeityAffiliationInput;
  if(build.deityId===DEITY_CAUSE_ID)deity={status:"no-deity"};
  else {
    const def=getDeity(build.deityId);
    if(!def||!isClericAlignmentAllowedForDeity(def,build.alignment)||clericDeityRaceError(def,build.raceId))return manual("unverified-deity");
    // Verified actual prestige grants are not necessarily the base deity's domain
    // list; domain grants must be validated by source before this proof is minted.
    deity={status:"worships-deity",deityId:def.id,alignment:def.alignment,grantedDomains:domains};
  }
  let source:CastingSourceInput={kind:"cleric-list",listOrDomainId:"cleric"};
  if(entry.domainRestricted){
    const matches=domains.filter(d=>spec.levelsByList[d as keyof typeof spec.levelsByList]===7);
    const domain=proof.exactDomainId??(matches.length===1?matches[0]:undefined);
    if(!entry.entryId.startsWith("prep:cleric:7:dom:")||!domain||!matches.includes(domain)||
        entry.nativeDomainCircle!==undefined&&entry.nativeDomainCircle!==7)return manual("ambiguous-domain-source");
    source={kind:"cleric-domain",listOrDomainId:domain,authorizedDomains:domains,domainGrantVerifiedByHost:true};
  } else {
    const slots=applyAbilityBonusSlots(canonicalProg.baseSlotsPerDay,summarizeBuild(build).scores.wis);
    const normal=prepared.filter(p=>p.progressionId==="cleric"&&p.circle===7&&!p.domainRestricted);
    if(!entry.entryId.startsWith("prep:")||spec.levelsByList.cleric!==7||normal.length>(slots[7]??0)||proof.exactDomainId)return manual("unverified-normal-preparation");
  }
  const threat=evaluateR2AooAndAntimagicContract(state,actor,7);
  if(threat.casterInAntimagic||threat.provokesAoo)return manual("aoo-or-antimagic-requires-canonical-ingress");
  // SRD alignment domains grant +1 CL to spells with corresponding descriptor,
  // even when cast from ordinary slots. Effective progression includes class
  // levels, not this descriptor-specific grant. Future proof must verify any
  // other NC modifiers and exclude double counting.
  const matchingDomain={lawful:"domain:law",chaotic:"domain:chaos",good:"domain:good",evil:"domain:evil"}[spec.alignmentDescriptor];
  const rawCl=progression.casterLevel+(domains.includes(matchingDomain)?1:0);
  const metrics=preparedSpellCastMetrics(actor,"wis",7,"evocation",rawCl);
  if(metrics.abilityScore<17)return manual("insufficient-wisdom");
  return deepFreeze({kind:"source",executable:false,entryId,facts:{source,deity,effectiveCasterLevel:metrics.effectiveCasterLevel,
    casterLevelBeforeNegativeLevels:rawCl,spellSaveDc:metrics.saveDc,srPenetrationBonus:metrics.srPenetrationBonus,
    actionAndSlotAuthorized:true,casterLevelModifiersVerified:true}});
}
