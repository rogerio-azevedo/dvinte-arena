/**
 * C3a host transaction preparation for SNA I / one wolf ONLY.
 * Not a public command or executable registry route. Canonical private engine
 * checks/debit are injected by the future C3b dispatcher; absence fails closed.
 * A caller cannot provide verdicts, clock, UUID, caster level, geometry or RNG.
 */
import {findCompendiumEntry} from "@/lib/data/compendium/query";
import {spellTier,type SummonSpellId} from "./catalog";
import {canCastSpellInCurrentForm} from "@/lib/rules/transformation";
import {isGloballyGrappled} from "@/lib/rules/combat/maneuvers";
import {hasBlockingPendingRolls,hasPendingCombatResolution} from "@/lib/rules/interactive-rolls/core";
import {distanceFeet,keyOf,inBounds} from "@/lib/rules/grid";
import {footprintCells,hasCombatLineOfEffect} from "@/lib/rules/terrain";
import {isCellSuppressedByAntimagic,isCombatantSilenced} from "@/lib/rules/spells/p2-rules";
import {computeSpellRangeFeet} from "@/lib/rules/spells/runtime-contract";
import type {Combatant,CombatState,Position} from "@/lib/rules/types";
import {
  prepareSummonHostStart,prepareSummonHostCompletion,prepareSummonHostTransition,
  replayAuthoritativeSummonLifecycle,summonHostStateFingerprint,
  type SummonHostLocator,type SummonHostRecord,type SummonHostDependencies,type SummonPreparedHostDelta,
} from "./host-lifecycle";
import {prepareTemporarySummonStateCommit,readSummonOccurrence,validateTemporarySummonLedgerForHost,summonOccurrenceId,type TemporarySummonStateCommitDependencies,type TemporarySummonStateProposal} from "./state-reducer";
import {currentSummonSubturnActorId,prepareSummonSubturn,isConfirmedSummonSchedulerDecision} from "./subturn-scheduler";

export const C3A_SPELL_ID="summon-natures-ally-i" as const;
type StartInput=SummonHostLocator & {preparedEntryId:string};
type CompletionInput=SummonHostLocator & {position:Position};
type TransitionInput=SummonHostLocator;
type SourceFacts=NonNullable<ReturnType<SummonHostDependencies["deriveStartFacts"]>>;
type CompletionFacts=NonNullable<ReturnType<SummonHostDependencies["deriveCompletionFacts"]>>;
type CanonicalDebit=TemporarySummonStateCommitDependencies["prepareCanonicalDebit"];

/** Returned exclusively from an already authenticated/locked authoritative
 * host source. Visibility eligibility MUST be a surface policy, not a test
 * whether any hidden enemy happens to exist at this revision. The first pilot
 * is a GM/full disclosure host-only path; fog/player partial visibility stays
 * disabled uniformly before consulting a position, target or threat. */
export interface LockedSummonCastRecord {
  readonly record: SummonHostRecord;
  readonly visibilityPolicy: "host-full-disclosure"|"restricted";
  readonly boundary: "normal-turn"|"before-anchor"|"within-subturn"|"after-subturn-finalized"|"encounter-ended";
  readonly authorityValid: boolean;
  /** Stable reservation for this occurrence (opaque UUIDv4 from host). */
  readonly reservedActorNamespace?: string;
}
export interface SummonCastCanonicalBridge {
  inspectStart(r:Readonly<SummonHostRecord>,actor:Readonly<Combatant>,entryId:string): {
    facts:SourceFacts;
    /** Must come from the existing action/component/slot and threat checks.
     * A threat/manual or unknown state is unsupported, not a free cast. */
    threat:"clear"|"threatened"|"unsupported";
    exactSlotAuthorized:true;
    fullRoundAvailable:true;
    divineFocusVerified:true;
  }|null;
  /** Use actual host geometry and scene habitat; never infer from a texture/map name. */
  inspectGeometry(r:Readonly<SummonHostRecord>): {
    knownCells:readonly string[];
    drySupportedCells:readonly string[];
    environmentVerified:true;
    placementSupported:true;
  }|null;
  /** Canonical continuous concentration/interrupt ledger across elapsed time.
   * `null` means pending or unsupported, not successful.
   * No count RNG for a single creature. */
  inspectCompletion(r:Readonly<SummonHostRecord>): Pick<CompletionFacts,"uninterrupted"|"concentrationSucceeded"|"countLedgerVerified">|null;
  prepareCanonicalDebit:CanonicalDebit;
}
export interface SummonCastHost {
  /** Same encounter row lock/canonical record each read. No browser DTO. */
  readLocked(locator:Readonly<SummonHostLocator>):LockedSummonCastRecord|null;
  /** Deliberately unavailable until private canonical engine checks are extracted. */
  canonical?:SummonCastCanonicalBridge;
}
const neutral=Object.freeze({status:"host-managed" as const,messagePt:"A invocação aguarda validação."});
type Manual={kind:"manual";reason:string;public:typeof neutral};
type PreparedTransaction={
  kind:"prepared-transaction";executable:false;operation:"start"|"complete"|"transition";
  expectedRevision:number;nextRevision:number;expectedStateFingerprint:string;state:CombatState;
  noOpReplay:boolean;public:typeof neutral;
};
const confirmed=new WeakSet<object>();
const manual=(reason:string):Manual=>({kind:"manual",reason,public:neutral});
function freeze<T>(v:T):T{if(v&&typeof v==="object"&&!Object.isFrozen(v)){Object.freeze(v);Object.values(v).forEach(freeze);}return v;}
function snapshot<T>(v:T):T{return freeze(structuredClone(v));}
export function isConfirmedSummonCastTransaction(v:object):boolean{return confirmed.has(v);}
export function publicSummonCastResult(v:PreparedTransaction|Manual){void v;return neutral;}
const exact=(a:Position,b:Position)=>a.x===b.x&&a.y===b.y;
const validPosition=(p:Position):boolean=>!!p&&Number.isInteger(p.x)&&Number.isInteger(p.y);
function stable(value:unknown):string{
  if(value===undefined)return "undefined";
  if(value===null||typeof value!=="object")return JSON.stringify(value);
  if(Array.isArray(value))return "["+value.map(stable).join(",")+"]";
  const o=value as Record<string,unknown>;
  return "{"+Object.keys(o).filter(k=>o[k]!==undefined).sort().map(k=>JSON.stringify(k)+":"+stable(o[k])).join(",")+"}";
}

function read(loc:SummonHostLocator,host:SummonCastHost,system=false):LockedSummonCastRecord|null{
  const lock=host.readLocked(snapshot(loc)),r=lock?.record;
  if(!lock||!r||(!system&&lock.visibilityPolicy!=="host-full-disclosure")||!lock.authorityValid||
    r.sessionId!==loc.sessionId||r.encounterId!==loc.encounterId||!Number.isSafeInteger(r.revision)||r.revision<0||r.revision>=Number.MAX_SAFE_INTEGER||
    !Number.isSafeInteger(loc.expectedRevision)||loc.expectedRevision<0||
    r.casterTurn!==r.state.round||!validateTemporarySummonLedgerForHost(r.state)||
    (!system&&(!r.actorAuthorized||!r.lease.active||r.lease.actorId!==loc.actorId||!r.lease.id||!r.lease.controllerId))||
    (system&&!r.systemTransitionAuthorized))return null;
  const previous=readSummonOccurrence(r.state,loc);
  if(stable(previous?.row??null)!==stable(r.row??null)||
    (r.row&&(r.row.casterActorId!==loc.actorId||r.row.sessionId!==loc.sessionId||r.row.encounterId!==loc.encounterId||r.row.actionId!==loc.actionId||r.row.lastCommittedRevision>r.revision||
      !replayAuthoritativeSummonLifecycle(r.row))))return null;
  if(!system&&r.row&&(r.row.controllerId!==r.lease.controllerId||r.row.leaseId!==r.lease.id))return null;
  return snapshot(lock);
}
function prepared(operation:PreparedTransaction["operation"],r:SummonHostRecord,p:TemporarySummonStateProposal):PreparedTransaction{
  const out=freeze({kind:"prepared-transaction",operation,executable:false,expectedRevision:p.expectedRevision,nextRevision:p.nextRevision,
    expectedStateFingerprint:summonHostStateFingerprint(r.state),state:structuredClone(p.state),noOpReplay:p.noOpReplay,public:neutral} as const);
  confirmed.add(out);return out;
}
function noop(op:PreparedTransaction["operation"],r:SummonHostRecord):PreparedTransaction{
  return prepared(op,r,{kind:"prepared-state",executable:false,expectedRevision:r.revision,nextRevision:r.revision,state:r.state,noOpReplay:true,public:neutral});
}
function settled(loc:SummonHostLocator,host:SummonCastHost,lock:LockedSummonCastRecord,d:SummonPreparedHostDelta,operation:PreparedTransaction["operation"],system=false):PreparedTransaction|Manual{
  const bridge=host.canonical;
  if(!bridge)return manual("canonical-bridge-unavailable");
  // Read the actual locked row again immediately before making the proposed
  // CAS. B2 also checks the exact state fingerprint and lifecycle row.
  const current=read(loc,host,system);
  if(!current||current.record.revision!==lock.record.revision||
    current.boundary!==lock.boundary||current.record.lease.id!==lock.record.lease.id||
    current.record.lease.controllerId!==lock.record.lease.controllerId||
    summonHostStateFingerprint(current.record.state)!==summonHostStateFingerprint(lock.record.state))return manual("host-context-changed");
  const next=prepareTemporarySummonStateCommit(loc,d,{
    readCurrent:()=>current.record,
    prepareCanonicalDebit:bridge.prepareCanonicalDebit,
  });
  return next.kind==="prepared-state"?prepared(operation,current.record,next):manual(next.reason);
}
export function verifiedSummonCompendiumDef(spellId:SummonSpellId){
  const tier=spellTier(spellId);if(!tier)return null;
  const def=findCompendiumEntry(spellId,"spell");
  return def?.kind==="spell"&&def.school==="conjuration"&&def.subschool==="summoning"&&
    def.components.verbal&&def.components.somatic&&!def.components.material&&!def.components.xpCost&&
    def.range.kind==="close"&&def.duration.kind==="rounds"&&def.duration.perLevel&&def.duration.dismissible&&
    def.castingTimePt==="1 rodada completa"&&def.targeting.kind==="effect"&&def.savingThrow.save==="none"&&!def.spellResistance.applies?def:null;
}
function reference(){
  const def=verifiedSummonCompendiumDef(C3A_SPELL_ID);
  return def&&def.levelsByList.druid===1&&def.components.divineFocus&&!def.components.focus?def:null;
}
function validScene(state:CombatState):boolean{
  return !state.map.terrainLayout&&state.map.ceilingFeet===undefined&&!state.map.transparentWalls?.length&&!state.map.visionWalls?.length&&
    !state.combatants.some(c=>Boolean(c.flight?.elevationFeet))&&state.map.width>0&&state.map.height>0;
}
export function canonicalSummonPlacementCells(r:SummonHostRecord,actor:Combatant,geometry:ReturnType<SummonCastCanonicalBridge["inspectGeometry"]>,spellId:SummonSpellId,cl:number):Position[]{
  const def=verifiedSummonCompendiumDef(spellId);if(!def||!geometry?.environmentVerified||!geometry.placementSupported||!validScene(r.state))return [];
  const state=r.state,dry=new Set(geometry.drySupportedCells),walls=new Set(state.map.walls),occupied=new Set(state.combatants.flatMap(c=>footprintCells(c.position,c.size).map(keyOf)));
  const range=computeSpellRangeFeet(def.range,0,cl);
  return [...new Set(geometry.knownCells)].flatMap(k=>{
    const [x,y]=k.split(",").map(Number),pos={x,y};
    if(!Number.isInteger(x)||!Number.isInteger(y)||keyOf(pos)!==k||!inBounds(pos,state.map)||!dry.has(k)||walls.has(k)||occupied.has(k)||
      distanceFeet(actor.position,pos)>range||!hasCombatLineOfEffect(state,actor.position,pos)||isCellSuppressedByAntimagic(state,pos))return [];
    return [pos];
  });
}
export function canonicalSnaPlacementCells(r:SummonHostRecord,actor:Combatant,geometry:ReturnType<SummonCastCanonicalBridge["inspectGeometry"]>,cl:number):Position[]{
  if(!reference())return [];
  return canonicalSummonPlacementCells(r,actor,geometry,C3A_SPELL_ID,cl);
}
export function validateSummonPlacementGroup(positions:readonly Position[],validCells:readonly Position[],expectedCount:number):boolean{
  if(!Number.isSafeInteger(expectedCount)||expectedCount<1||positions.length!==expectedCount)return false;
  const allowed=new Set(validCells.map(keyOf)),used=new Set<string>();
  for(const pos of positions){
    if(!validPosition(pos))return false;
    const k=keyOf(pos);
    if(!allowed.has(k)||used.has(k))return false;
    used.add(k);
  }
  for(const a of positions)for(const b of positions)if(distanceFeet(a,b)>30)return false;
  return true;
}
export function hasSummonPlacementCluster(validCells:readonly Position[],requiredCount:number):boolean{
  if(requiredCount<=1)return validCells.length>=1;
  if(validCells.length<requiredCount)return false;
  // Backtracking search bounded by max summon count (5) to check whether at least
  // `requiredCount` mutually <=30ft cells exist without guessing or fabricating space.
  const search=(start:number,picked:Position[]):boolean=>{
    if(picked.length===requiredCount)return true;
    const need=requiredCount-picked.length;
    for(let i=start;i<=validCells.length-need;i++){
      const c=validCells[i]!;
      if(picked.every(p=>distanceFeet(p,c)<=30)&&search(i+1,[...picked,c]))return true;
    }
    return false;
  };
  return search(0,[]);
}
function pending(r:SummonHostRecord){return hasBlockingPendingRolls(r.state)||hasPendingCombatResolution(r.state);}
function dependencies(lock:LockedSummonCastRecord,extra:Partial<SummonHostDependencies>):SummonHostDependencies{
  return {readCurrent:()=>lock.record,deriveStartFacts:()=>null,deriveCompletionFacts:()=>null,deriveTransitionFacts:()=>null,...extra};
}

export function prepareSnaOneWolfStart(input:StartInput,host:SummonCastHost):PreparedTransaction|Manual{
  const lock=read(input,host),bridge=host.canonical;if(!lock||!bridge)return manual("host-or-canonical-bridge-unavailable");
  const r=lock.record,state=r.state,row=r.row;
  if(row){
    // Idempotent retry of exactly the original start receipt, even after
    // later lifecycle transitions. A different slot/action cannot reuse it.
    if(row.start.expectedRevision===input.expectedRevision&&row.preparedEntryId===input.preparedEntryId&&row.start.spellId===C3A_SPELL_ID&&row.start.optionKey==="wolf"&&row.start.count==="one")return noop("start",r);
    return manual("conflicting-action-receipt");
  }
  if(r.revision!==input.expectedRevision||lock.boundary!=="normal-turn"||state.status!=="active"||
    state.initiative[state.turnIndex]?.id!==input.actorId||currentSummonSubturnActorId(state)||pending(r)||
    !reference()||!validScene(state))return manual("unsupported-start-boundary");
  const active=Object.values(state.temporarySummonsHost?.occurrences??{}).map(o=>replayAuthoritativeSummonLifecycle(o.row));
  if(active.some(p=>!p||p.kind==="casting"||p.kind==="completed"&&p.actors.length>0))return manual("unsupported-simultaneous-occurrence");
  const actor=state.combatants.find(c=>c.id===input.actorId);
  const matching=actor?.preparedEntries?.filter(e=>e.entryId===input.preparedEntryId)??[];
  const entry=matching[0],progressions=actor?.casterProgressions?.filter(p=>p.listId==="druid")??[];
  const progress=progressions[0];
  if(!actor||actor.kind!=="pc"||actor.ownerId!==r.lease.controllerId||!entry||matching.length!==1||entry.spellId!==C3A_SPELL_ID||
    entry.progressionId!=="druid"||entry.circle!==1||entry.spent||entry.domainRestricted||entry.viaAnyspell||entry.preparedMetamagic||
    progressions.length!==1||!progress||progress.caster!=="divine"||progress.casting!=="prepared"||progress.maxUnlockedCircle<1||
    actor.pendingSpellCast||!canCastSpellInCurrentForm(actor).allowed||isGloballyGrappled(state,actor.id)||
    isCombatantSilenced(state,actor)||isCellSuppressedByAntimagic(state,actor.position))return manual("unsupported-source-or-action");
  const canonical=bridge.inspectStart(r,actor,entry.entryId);
  if(!canonical||canonical.threat!=="clear"||!canonical.exactSlotAuthorized||!canonical.fullRoundAvailable||!canonical.divineFocusVerified||
    !canonical.facts.actionAndSlotAuthorized||!canonical.facts.componentsAvailable||!canonical.facts.canConcentrate||!canonical.facts.startEnvironmentVerified||
    canonical.facts.casterLevelBeforeNegativeLevels!==progress.casterLevel||
    !lock.reservedActorNamespace||canonical.facts.actorIdNamespace!==lock.reservedActorNamespace)return manual("unverified-canonical-start");
  if(!canonicalSnaPlacementCells(r,actor,bridge.inspectGeometry(r),canonical.facts.effectiveCasterLevel).length)return manual("unsupported-placement");
  const delta=prepareSummonHostStart({...input,spellId:C3A_SPELL_ID,optionKey:"wolf",optionTier:1,count:"one"},dependencies(lock,{deriveStartFacts:()=>canonical.facts}));
  return delta.kind==="prepared-host-delta"?settled(input,host,lock,delta,"start"):manual(delta.reason);
}

function boundaryDecision(lock:LockedSummonCastRecord):ReturnType<typeof prepareSummonSubturn>|null{
  if(lock.boundary==="normal-turn")return null;
  return prepareSummonSubturn(lock.record.revision,{readCurrent:()=>({state:lock.record.state,revision:lock.record.revision,boundary:lock.boundary as Exclude<LockedSummonCastRecord["boundary"],"normal-turn">})});
}
export function prepareSnaOneWolfCompletion(input:CompletionInput,host:SummonCastHost):PreparedTransaction|Manual{
  if(!validPosition(input.position))return manual("invalid-position");
  // Requires original still authorized controller; interrupted/absence is a
  // separate host-system transition, never a user-selected outcome.
  const lock=read(input,host),bridge=host.canonical;if(!lock||!bridge)return manual("host-or-canonical-bridge-unavailable");
  const r=lock.record,row=r.row;
  if(!row||row.start.spellId!==C3A_SPELL_ID||row.start.optionKey!=="wolf"||row.start.count!=="one")return manual("unsupported-occurrence");
  const previous=row.history.find(e=>e.kind==="complete");
  if(previous?.kind==="complete"){
    return previous.snapshot.expectedRevision===input.expectedRevision&&previous.snapshot.positions.length===1&&exact(previous.snapshot.positions[0]!,input.position)
      ?noop("complete",r):manual("conflicting-action-receipt");
  }
  const decision=boundaryDecision(lock);
  if(r.revision!==input.expectedRevision||!decision||!isConfirmedSummonSchedulerDecision(decision)||
    decision.kind!=="lifecycle"||decision.operation!=="complete"||decision.occurrenceId!==summonOccurrenceId(row))return manual("unverified-completion-boundary");
  const actor=r.state.combatants.find(c=>c.id===input.actorId),facts=bridge.inspectCompletion(r);
  if(!actor||!facts)return manual("unverified-concentration-ledger");
  const geometry=bridge.inspectGeometry(r);
  // A verified failed concentration may consume the already-spent casting
  // even if placement subsequently became impossible. Never invent a roll.
  if(facts.uninterrupted&&facts.concentrationSucceeded&&
    (!facts.countLedgerVerified||!canonicalSnaPlacementCells(r,actor,geometry,row.start.casterLevel).some(p=>exact(p,input.position))))return manual("unverified-current-placement");
  const completion:CompletionFacts={...facts,knownCells:geometry?.knownCells??[],aquaticCells:[],environmentVerified:geometry?.environmentVerified===true,placementSupported:geometry?.placementSupported===true};
  const delta=prepareSummonHostCompletion(input,[input.position],dependencies(lock,{deriveCompletionFacts:()=>completion}));
  return delta.kind==="prepared-host-delta"?settled(input,host,lock,delta,"complete"):manual(delta.reason);
}

/** Host-system route only; cleanup continues even if visibility mode changes,
 * because there is no viewer/command ingress. Cannot choose a reason or target from request.
 * Dismiss/banish are explicitly not in C3a; scheduler proves real transition. */
export function prepareSnaOneWolfSystemTransition(input:TransitionInput,host:SummonCastHost):PreparedTransaction|Manual{
  const lock=read(input,host,true);if(!lock||!host.canonical)return manual("host-or-canonical-bridge-unavailable");
  const r=lock.record,row=r.row;
  if(!row||!spellTier(row.start.spellId))return manual("unsupported-occurrence");
  const previous=row.history.find(e=>e.snapshot.expectedRevision===input.expectedRevision&&e.kind!=="complete");
  if(previous)return noop("transition",r);
  const decision=boundaryDecision(lock);
  if(r.revision!==input.expectedRevision||!decision||!isConfirmedSummonSchedulerDecision(decision)||decision.kind!=="lifecycle"||
    decision.operation==="complete"||decision.occurrenceId!==summonOccurrenceId(row))return manual("unverified-transition-boundary");
  const facts:ReturnType<SummonHostDependencies["deriveTransitionFacts"]>=decision.operation==="interrupt"||decision.operation==="expire"
    ?{kind:decision.operation,verified:true}
    :{kind:"despawn",despawnReason:decision.operation,temporaryActorId:decision.temporaryActorId,verified:true};
  const d=prepareSummonHostTransition(input,dependencies(lock,{deriveTransitionFacts:()=>facts}));
  return d.kind==="prepared-host-delta"?settled(input,host,lock,d,"transition",true):manual(d.reason);
}
