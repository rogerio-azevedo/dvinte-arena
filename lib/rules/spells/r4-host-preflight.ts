/** R4 B2 host-only preparatory contract. Not a combat action / ingress.
 * Caller must load the authoritative current state and exact spell source inside
 * its authorized transaction; this adapter never trusts values from an action DTO.
 */
import type { ActiveEffect, Combatant, CombatPreparedSpellEntry, CombatCasterProgressionSnapshot, CombatState, Condition } from "../types";
import { addCondition, hasCondition } from "../conditions";
import { activeNegativeLevels } from "./p1b-rules";
import { confirmR4HostContext, planConfirmedR4HostCast, R4_EXISTING_CONDITION_IDS, type R4HostCreatureFacts } from "./r4-host-adapter";
import { deepFreeze, computeDeterministicFingerprint, resolveDivineWordProposal, type CastingSourceInput, type DeityAffiliationInput, type DivineWordProposal, type DivineWordResolutionInput, type DivineWordSpellId, type PlanarContextInput, type DurationSpec } from "./r4-divine-words";

export interface R4HostIntent { actorId:string; preparedEntryId:string; spellId:DivineWordSpellId; actionId:string; sessionId:string; expectedRevision:number }
export interface R4CanonicalCastFacts {
  /** These must be produced by shared canonical engine helpers, not input DTO.
   * Domain provenance must resolve the real owned domain on the preparation; circle alone is insufficient. */
  source:CastingSourceInput; deity:DeityAffiliationInput;
  effectiveCasterLevel:number; spellSaveDc:number; srPenetrationBonus:number;
  /** Explicitly confirmed action and slot accessibility by the authorized ingress. */
  actionAndSlotAuthorized:true;
  /** Effective NC before negative levels; allows verified domain CL modifiers. */
  casterLevelBeforeNegativeLevels:number;
  casterLevelModifiersVerified:true;
}
export interface R4CanonicalHostRecord {
  sessionId:string; currentRevision:number; state:CombatState; actorAuthorized:boolean;
  plane:PlanarContextInput; creatureFacts:Readonly<Record<string,R4HostCreatureFacts>>;
  /** If false, the host cannot establish spell-immunity metadata or canonical hearing/HD/type. */
  creatureFactsVerified:boolean;
}
export interface R4CanonicalDependencies {
  /** Must read current authoritative authorized record (lease/ownership + revision) within CAS. */
  readCurrentRecord(intent:Readonly<R4HostIntent>): R4CanonicalHostRecord|null;
  /** Future serial ingress supplies existing canonical engine DC, SR feat and domain calculators.
   * No formula fallback to raw character or DTO values. */
  deriveCastFacts(actor:Readonly<Combatant>,entry:Readonly<CombatPreparedSpellEntry>,progression:Readonly<CombatCasterProgressionSnapshot>): R4CanonicalCastFacts|null;
  /** Future canonical clock must prove caster-anchored duration and target condition
   * expiry; ordinary target-turn tick alone is insufficient (especially 1 round).
   * No actual engine timing implementation is asserted in B2. */
  verifyConditionTiming(target:Readonly<Combatant>,conditions:readonly Condition[],duration:Readonly<DurationSpec>):boolean;
}
const neutral=Object.freeze({status:"host-managed" as const,messagePt:"A conjuração será validada pelo Mestre."});
type Manual={kind:"manual";reason:string;public:typeof neutral};
export interface R4Preflight {
  kind:"preflight";
  executable:false;
  intent:Readonly<R4HostIntent>;
  stateFingerprint:string;
  combatFingerprint:string;
  proposal:DivineWordProposal;
  /** The hypothetical successful verbal branch was fully validated first. */
  verbalGate: "none"|"d100-failure-1-to-20";
  public:typeof neutral;
}
const approved=new WeakSet<object>();
function manual(reason:string):Manual{return {kind:"manual",reason,public:neutral};}
function fingerprint(record:R4CanonicalHostRecord):string{return computeDeterministicFingerprint({state:record.state,plane:record.plane,creatureFacts:record.creatureFacts,creatureFactsVerified:record.creatureFactsVerified});}
function conditionMechanicsSupported(target:Combatant,conditions:readonly Condition[]):boolean {
  // Defer any overlap with intrinsic/unknown condition provenance. The current
  // generic effect expiry cannot safely prove restoration of innate conditions.
  if(conditions.some(c=>target.conditions.includes(c)))return false;
  const copy=structuredClone(target);
  conditions.forEach(c=>addCondition(copy,c));
  return conditions.every(c=>hasCondition(copy,c));
}
function unsupportedPackage(state:CombatState,proposal:DivineWordProposal,deps:R4CanonicalDependencies):string|null {
  if(proposal.status!=="ready-for-resolution"||proposal.resourceCommitment.mustNotSpendResources)return "pure-plan-not-ready";
  for(const target of proposal.targets){
    if(target.spellResistance.status==="auto-resisted-spell-immunity")continue;
    if(target.status==="requires-adjudication"||target.banishment.status==="applicable"||target.banishment.status==="requires-adjudication")return "unsupported-target-package";
    const actor=state.combatants.find(c=>c.id===target.actorId);
    if(!actor)return "target-state-drift";
    for(const effect of target.mainEffects){
      if(effect.status==="immune")continue;
      if(effect.status!=="applicable")return "unsupported-effect";
      const conditions=R4_EXISTING_CONDITION_IDS[effect.kind];
      // Paralysis is not synthesized via separate standalone helpless state:
      // canonical isHelpless already derives it; independent effect overlap is unsafe.
      const mapped=effect.kind==="paralyzed"?["paralyzed" as const]:conditions;
      const duration=effect.duration;
      if(!mapped||!conditionMechanicsSupported(actor,mapped)||!deps.verifyConditionTiming(deepFreeze(structuredClone(actor)),mapped,duration)||effect.magnitudeDice||
         !["rounds","minutes"].includes(duration.unit)||
         !(duration.kind==="fixed"&&Number.isSafeInteger(duration.fixedValue)&&duration.fixedValue!>0||
           duration.kind==="rolled"&&duration.dice&&Number.isSafeInteger(duration.minValue)&&Number.isSafeInteger(duration.maxValue)&&duration.minValue!>0&&duration.maxValue!>=duration.minValue!))return "unsupported-effect-mechanics";
    }
  }
  return null;
}
/** No effects/resources/RNG are modified; only sealed, exact preflight result.
 * A blocked unknown effect causes the entire cast to remain manual before even
 * the deafness gate, avoiding partial application/hidden-target-based rolls. */
export function preflightR4Host(intent:R4HostIntent,deps:R4CanonicalDependencies):R4Preflight|Manual{
  if(!intent.actionId||!intent.sessionId||!Number.isSafeInteger(intent.expectedRevision)||intent.expectedRevision<0)return manual("invalid-intent");
  const record=deps.readCurrentRecord(deepFreeze(structuredClone(intent)));
  if(!record||!record.actorAuthorized||!record.creatureFactsVerified||record.sessionId!==intent.sessionId||record.currentRevision!==intent.expectedRevision)return manual("unverified-host-record");
  const state=structuredClone(record.state);
  const actor=state.combatants.find(c=>c.id===intent.actorId);
  const entry=actor?.preparedEntries?.find(e=>e.entryId===intent.preparedEntryId);
  const progression=actor?.casterProgressions?.find(p=>p.listId===entry?.progressionId);
  if(!actor||!entry||!progression||entry.spellId!==intent.spellId||entry.spent||entry.circle!==7||entry.viaAnyspell||entry.preparedMetamagic||
     progression.listId!=="cleric"||progression.caster!=="divine"||progression.casting!=="prepared"||progression.maxUnlockedCircle<7)return manual("unverified-slot");
  const facts=deps.deriveCastFacts(deepFreeze(structuredClone(actor)),deepFreeze(structuredClone(entry)),deepFreeze(structuredClone(progression)));
  if(!facts||!facts.actionAndSlotAuthorized||!facts.casterLevelModifiersVerified||
     !Number.isSafeInteger(facts.casterLevelBeforeNegativeLevels)||facts.casterLevelBeforeNegativeLevels<1||
     facts.effectiveCasterLevel!==Math.max(1,facts.casterLevelBeforeNegativeLevels-activeNegativeLevels(actor))||
     !Number.isSafeInteger(facts.spellSaveDc)||facts.spellSaveDc<0||!Number.isSafeInteger(facts.srPenetrationBonus)||facts.srPenetrationBonus<0)return manual("canonical-cast-values-unverified");
  if(entry.domainRestricted&&(facts.source.kind!=="cleric-domain"||!facts.source.domainGrantVerifiedByHost||
      !facts.source.listOrDomainId||!facts.source.authorizedDomains?.includes(facts.source.listOrDomainId)))return manual("domain-grant-unverified");
  const ctx=confirmR4HostContext({actorId:actor.id,preparedEntryId:entry.entryId,proposalId:intent.actionId,stateRevision:record.currentRevision,spellId:intent.spellId,
    source:facts.source,deity:facts.deity,casterLevel:facts.effectiveCasterLevel,spellSaveDc:facts.spellSaveDc,srPenetrationBonus:facts.srPenetrationBonus,
    plane:record.plane,creatureFacts:record.creatureFacts});
  const hearing=record.creatureFacts[actor.id]?.canHearNaturally;
  if(!hasCondition(actor,"deafened")&&typeof hearing!=="boolean")return manual("unverified-caster-hearing");
  const deaf=hasCondition(actor,"deafened")||hearing===false;
  const plan=planConfirmedR4HostCast(state,ctx,deaf?{hypotheticalVerbalSuccess:true}:undefined);
  if(plan.kind!=="proposal")return manual("host-preflight-unavailable");
  const failure=unsupportedPackage(state,plan.proposal,deps);
  if(failure)return manual(failure);
  const preflight:R4Preflight=deepFreeze({kind:"preflight",executable:false,intent:structuredClone(intent),stateFingerprint:fingerprint(record),combatFingerprint:computeDeterministicFingerprint(state),
    proposal:plan.proposal,verbalGate:deaf?"d100-failure-1-to-20":"none",public:neutral});
  approved.add(preflight);return preflight;
}
/** Internal engine entry guard; a client/serialized DTO cannot mint this seal. */
export function isApprovedR4PreflightForState(preflight:R4Preflight,state:CombatState):boolean{
 return approved.has(preflight)&&preflight.combatFingerprint===computeDeterministicFingerprint(state);
}
export function projectR4PreflightForPlayer(result:R4Preflight|Manual){void result;return neutral;}
export interface R4PreparedSettlement { kind:"prepared-settlement";executable:false;effects:readonly {targetActorId:string;effect:ActiveEffect;durationAnchor:{casterActorId:string;expiresAfterCasterRounds:number}}[];public:typeof neutral }
export type R4PreparedResult=R4PreparedSettlement|Manual|{kind:"verbal-failed";executable:false;public:typeof neutral};
interface HostOutcome {
  sessionId:string;actionId:string;currentRevision:number;stateFingerprint:string;
  /** Host canonical P3 ledger only, never user DTO. */
  verbalD100?:number; rolls:DivineWordResolutionInput; hostLedgerVerified:boolean;
}
const outcomes=new WeakSet<object>();
export function confirmR4HostOutcome(outcome:HostOutcome):Readonly<HostOutcome>{
  const result=deepFreeze(structuredClone(outcome));outcomes.add(result);return result;
}
/** Pure settlement plan only. Future engine/P3 uses one CAS and canonical
 * applyActiveEffect; no slots/conditions/logs are changed here. */
export function prepareR4Settlement(preflight:R4Preflight,record:R4CanonicalHostRecord,outcome:Readonly<HostOutcome>):R4PreparedResult{
  if(!approved.has(preflight)||!outcomes.has(outcome)||!outcome.hostLedgerVerified||!record.actorAuthorized||
    outcome.sessionId!==preflight.intent.sessionId||record.sessionId!==outcome.sessionId||outcome.actionId!==preflight.intent.actionId||
    outcome.currentRevision!==record.currentRevision||record.currentRevision!==preflight.intent.expectedRevision||
    outcome.stateFingerprint!==preflight.stateFingerprint||!record.creatureFactsVerified||fingerprint(record)!==preflight.stateFingerprint)return manual("unverified-settlement");
  if(preflight.verbalGate!=="none"){
    if(!Number.isInteger(outcome.verbalD100)||outcome.verbalD100!<1||outcome.verbalD100!>100)return manual("missing-verbal-outcome");
    if(outcome.verbalD100!<=20){
      if(Object.values(outcome.rolls).some(phase=>phase&&Object.keys(phase).length))return manual("unexpected-post-failure-rolls");
      return {kind:"verbal-failed",executable:false,public:neutral};
    }
  }else if(outcome.verbalD100!==undefined)return manual("unexpected-verbal-outcome");
  return prepareR4ResolvedEffectProposals(preflight.intent,preflight.proposal,record.state.round,outcome.rolls);
}
function hasUnexpectedRollKeys(proposal:DivineWordProposal,rolls:DivineWordResolutionInput):boolean{
  const allowedSr=new Set(proposal.phasePlan.phase1SpellResistance.map(r=>r.rollId));
  const allowedWill=new Set(proposal.phasePlan.phase2BanishmentWillSaves.map(r=>r.rollId));
  const allowedVar=new Set(proposal.phasePlan.phase3VariableRolls.map(r=>r.rollId));
  return Object.keys(rolls.srRolls??{}).some(k=>!allowedSr.has(k))||
    Object.keys(rolls.banishmentWillSaves??{}).some(k=>!allowedWill.has(k))||
    Object.keys(rolls.variableRolls??{}).some(k=>!allowedVar.has(k));
}
/** Pure settlement conversion. No authority by itself; callers must validate
 * the immutable host proposal and exact canonical P3 ledger before invoking. */
export function prepareR4ResolvedEffectProposals(intent:Readonly<R4HostIntent>,proposal:DivineWordProposal,round:number,rolls:DivineWordResolutionInput):R4PreparedSettlement|Manual{
  if(hasUnexpectedRollKeys(proposal,rolls))return manual("unexpected-roll-id");
  const resolved=resolveDivineWordProposal(proposal,rolls);
  if(resolved.status!=="resolved-proposal")return manual("unresolved-settlement-phase");
  const effects:{targetActorId:string;effect:ActiveEffect;durationAnchor:{casterActorId:string;expiresAfterCasterRounds:number}}[]=[];
  for(const target of resolved.targets){
    for(const e of target.mainEffects){
      if(e.status==="immune"||e.status==="resisted-by-sr")continue;
      const conditions=e.kind==="paralyzed"?["paralyzed" as const]:R4_EXISTING_CONDITION_IDS[e.kind];
      const d=e.duration;
      if(e.status!=="applied-in-proposal"||!conditions||!d||!Number.isSafeInteger(d.roundsEquivalent)||d.roundsEquivalent!<=0||
         !Number.isSafeInteger(d.secondsEquivalent)||d.secondsEquivalent!==d.roundsEquivalent!*6)return manual("unresolved-settlement-phase");
      effects.push({targetActorId:target.actorId,durationAnchor:{casterActorId:intent.actorId,expiresAfterCasterRounds:d.roundsEquivalent!},effect:{id:"r4:"+intent.actionId+":"+target.actorId+":"+e.kind,
        effectSpecId:"spell:"+intent.spellId+":"+e.kind,sourceActorId:intent.actorId,appliedRound:round,
        durationKind:"rounds",durationRounds:d.roundsEquivalent,remainingRounds:d.roundsEquivalent,durationSeconds:d.secondsEquivalent,remainingSeconds:d.secondsEquivalent,
        conditions:[...conditions],casterLevel:proposal.effectiveCasterLevel??undefined,dispellable:false,school:"evocation"}});
    }
  }
  return deepFreeze({kind:"prepared-settlement",executable:false,effects,public:neutral});
}
