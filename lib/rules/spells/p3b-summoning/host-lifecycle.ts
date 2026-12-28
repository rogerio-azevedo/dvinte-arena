/**
 * P3B-B1 — non-executable host persistence/factory boundary.
 * A future server transaction must own authentication, the authoritative row,
 * revision and RNG ledger. None of these adapters performs database or engine
 * mutation, action registration, token creation, or resource debit.
 */
import { getMonster, isArenaMonsterId } from "@/lib/data/srd/monsters";
import { buildCombatantFromUnit } from "@/lib/game/gm-campaign/creatures";
import { canAct, hasCondition } from "@/lib/rules/conditions";
import { hasPendingCombatResolution, hasBlockingPendingRolls } from "@/lib/rules/interactive-rolls/core";
import { keyOf } from "@/lib/rules/grid";
import { footprintCells, hasCombatLineOfEffect } from "@/lib/rules/terrain";
import { activeNegativeLevels } from "@/lib/rules/spells/p1b-rules";
import { isSlowed } from "@/lib/rules/combat/monster-specials";
import { isCellSuppressedByAntimagic, isCombatantSilenced } from "@/lib/rules/spells/p2-rules";
import type { Combatant, CombatState, Position } from "@/lib/rules/types";
import { SUMMON_OPTIONS, spellTier, type SummonSpellId, type Template, type Tier } from "./catalog";
import {
  applySrdSummonTemplate,
  isSpellSourceLegalForSummon,
  isSummonOptionDryFlatEligible,
  verifySrdSummonTemplateApplied,
} from "./templates";
import {
  planSummonStart, confirmSummonStart, completeSummon, confirmSummonCompletion,
  confirmSummonTransition, interruptSummon, expireSummon, confirmSummonDespawn,
  despawnSummon, summonLifecycleFingerprint, type SummonLifecycle, type CompletedPlan,
} from "./planner";

type StartSnapshot = Parameters<typeof confirmSummonStart>[0];
type CompletionSnapshot = Parameters<typeof confirmSummonCompletion>[0];
type TransitionSnapshot = Parameters<typeof confirmSummonTransition>[0];
type DespawnSnapshot = Parameters<typeof confirmSummonDespawn>[0];
type HistoryEvent =
  | { kind: "complete"; snapshot: CompletionSnapshot }
  | { kind: "interrupt"|"expire"; snapshot: TransitionSnapshot }
  | { kind: "despawn"; snapshot: DespawnSnapshot };

export interface SummonHostLocator {
  sessionId:string; encounterId:string; actionId:string; actorId:string; expectedRevision:number;
}
export interface SummonStartIntent extends SummonHostLocator {
  preparedEntryId:string; spellId:SummonSpellId; optionKey:string; optionTier:Tier; count:StartSnapshot["count"];
  /** Optional expanded P3B fields. Omitting preserves strict B1 Druid normal SNA I-III scope. */
  spellSource?:StartSnapshot["spellSource"];
  spontaneousCircle?:Tier;
  spontaneousConversion?:"druid-sna";
  allowVerifiedTemplates?:boolean;
  allowExpandedHostScope?:boolean;
}
/** A persisted receipt, written only by the future host CAS. No user DTO may
 * be decoded as this object, even when its fingerprint agrees. */
export interface SummonLifecycleRow {
  schemaVersion:1; sessionId:string; encounterId:string; actionId:string; casterActorId:string;
  controllerId:string; leaseId:string; casterTeam:Combatant["team"]; preparedEntryId:string;
  slotFingerprint:string; start:StartSnapshot; history:HistoryEvent[];
  lastCommittedRevision:number; lifecycleFingerprint:string;
  /** B1 row is not a runtime receipt. A host must atomically debit and persist at start. */
  requiresAtomicStartDebit:true;
}
export interface SummonHostRecord {
  sessionId:string; encounterId:string; revision:number; state:CombatState;
  casterTurn:number; actorAuthorized:boolean;
  /** Explicit host-only authority to expire/despawn on encounter clock even if caster is absent/dead or lease is withdrawn. */
  systemTransitionAuthorized?:true;
  /** Host identity — never copied from the action DTO. Only caster's current lease. */
  lease:{id:string; actorId:string; controllerId:string; active:boolean};
  /** Read under CAS from host-only lifecycle storage, never from a browser. */
  row:SummonLifecycleRow|null;
}
export interface SummonHostDependencies {
  readCurrent(locator:Readonly<SummonHostLocator>):SummonHostRecord|null;
  /** Shared canonical cast rules confirm spell source, action, components,
   * transformation, concentration, AoO and effective progression. A stub is
   * sufficient only for this contract's pure tests, not executable ingress. */
  deriveStartFacts(record:Readonly<SummonHostRecord>,intent:Readonly<SummonStartIntent>): {
    actionAndSlotAuthorized:true; componentsAvailable:boolean; canConcentrate:boolean; startEnvironmentVerified:true; actorIdNamespace:string;
    casterLevelBeforeNegativeLevels:number; effectiveCasterLevel:number; deityAlignment?:StartSnapshot["deityAlignment"]; divineNoDeity?:boolean;
    spontaneousSpellKnown?:boolean;
  }|null;
  /** Host canonical P3/casting clock and actual geometry/perception. */
  deriveCompletionFacts(record:Readonly<SummonHostRecord>,row:Readonly<SummonLifecycleRow>): {
    uninterrupted:boolean; concentrationSucceeded:boolean; canonicalCountDie?:number;
    countLedgerVerified:boolean; knownCells:readonly string[]; aquaticCells:readonly string[];
    environmentVerified:boolean; placementSupported:boolean;
  }|null;
  /** Host confirms despawn/interrupt reason; user reason is never accepted as fact. */
  deriveTransitionFacts(record:Readonly<SummonHostRecord>,row:Readonly<SummonLifecycleRow>): {
    kind:"interrupt"|"expire"|"despawn";
    despawnReason?:DespawnSnapshot["reason"]; temporaryActorId?:string;
    /** Canonical (D) range and verbal access verified; never assume a distant effect can be dismissed. */
    dismissalAccessVerified?:true;
    verified:true;
  }|null;
}
const neutral = Object.freeze({status:"host-managed" as const,messagePt:"A invocação aguarda validação."});
type Manual = {kind:"manual"; reason:string; public:typeof neutral};
const manual=(reason:string):Manual=>({kind:"manual",reason,public:neutral});
function freeze<T>(v:T):T { if(v&&typeof v==="object"&&!Object.isFrozen(v)){Object.freeze(v);Object.values(v).forEach(freeze);}return v; }
/** Stable structural comparison, not a signature or ACL. */
function canonical(v:unknown):string {
  if(v===undefined)return "undefined";
  if(v===null||typeof v!=="object")return JSON.stringify(v);
  if(Array.isArray(v))return "["+v.map(canonical).join(",")+"]";
  const o=v as Record<string,unknown>;
  return "{"+Object.keys(o).filter(k=>o[k]!==undefined).sort().map(k=>JSON.stringify(k)+":"+canonical(o[k])).join(",")+"}";
}
function immutable<T>(v:T):T{return freeze(structuredClone(v));}
const single=(c:Combatant)=>footprintCells(c.position,c.size).length===1&&!(c.flight?.elevationFeet);
function current(locator:SummonHostLocator,deps:SummonHostDependencies,system=false):SummonHostRecord|null {
  if(!locator.sessionId||!locator.encounterId||!locator.actionId||!locator.actorId||!Number.isSafeInteger(locator.expectedRevision)||locator.expectedRevision<0||locator.expectedRevision>=Number.MAX_SAFE_INTEGER)return null;
  const r=deps.readCurrent(immutable(locator));
  if(!r||!(r.actorAuthorized||system&&r.systemTransitionAuthorized)||r.sessionId!==locator.sessionId||r.encounterId!==locator.encounterId||
     r.revision!==locator.expectedRevision||!Number.isSafeInteger(r.casterTurn)||r.casterTurn<0||
     (!(system&&r.systemTransitionAuthorized)&&(!r.lease.active||r.lease.actorId!==locator.actorId||!r.lease.id||!r.lease.controllerId)))return null;
  return structuredClone(r);
}
function directAnimal(id:string|null|undefined):boolean {
  if(!id||!isArenaMonsterId(id))return false;
  const m=getMonster(id);
  return m.type==="Animal"&&["fine","diminutive","tiny","small","medium"].includes(m.size)&&!m.undead&&!m.construct&&m.archetype!=="caster";
}
export interface TemporarySummonActor {
  /** Deliberately not a standalone Combatant for insertion. Other consumers must
   * honor metadata before using combatant, including rewards/turn scheduling. */
  readonly meta:{
    kind:"temporary-summon"; sessionId:string; encounterId:string; actionId:string; ownerActorId:string;
    controllerId:string; leaseId:string; expiresBeforeCasterTurn:number; turnAnchorActorId:string;
    spellId?:SummonSpellId; appliedTemplate?:Template;
    initiativeRoll:false; companion:false; globalCharacter:false; gmHero:false; awardsXP:false; dropsLoot:false;
    persistentInventory:false; cannotSummon:true; cannotTeleportOrPlanarTravel:true; cannotUseXpCostEffects:true;
    communicationRequiredForDirectOrders:true; defaultBehavior:"attack-perceived-enemies";
  };
  readonly combatant:Combatant;
}
export type SummonPreparedHostDelta = {
  kind:"prepared-host-delta"; executable:false; row:SummonLifecycleRow; expectedRevision:number;
  /** Terminal/no-change replay must not increment revision or write receipt again. */
  noOpReplay:boolean;
  /** Exact snapshot binding for the future authoritative host commit, never serialized to players. */
  stateFingerprint:string;
  spend?:{
    entryId:string;
    progressListId:StartSnapshot["spellSource"];
    actionKind:"one-round-cast";
    commitment:"at-start-even-if-interrupted";
    mode?:"prepared"|"spontaneous-slot"|"druid-sna-conversion";
    circle?:Tier;
  };
  dismissAction?:{actorId:string; actionKind:"standard"};
  actorsToCreate:readonly TemporarySummonActor[]; actorIdsToRemove:readonly string[];
  initiativeEntriesToCreate:readonly []; public:typeof neutral;
};
type Delta=SummonPreparedHostDelta;
const preparedDeltas=new WeakSet<object>();
export function isConfirmedSummonHostDelta(value:SummonPreparedHostDelta):boolean{return preparedDeltas.has(value);}
export function summonHostStateFingerprint(state:CombatState):string{return canonical(state);}
function delta(r:SummonHostRecord,row:SummonLifecycleRow,extras:Partial<Pick<Delta,"spend"|"dismissAction"|"actorsToCreate"|"actorIdsToRemove">>={}):Delta {
  const d:Delta=immutable({kind:"prepared-host-delta",executable:false,row,expectedRevision:r.revision,stateFingerprint:summonHostStateFingerprint(r.state),actorsToCreate:[],actorIdsToRemove:[],initiativeEntriesToCreate:[],noOpReplay:row.lastCommittedRevision!==r.revision+1,public:neutral,...extras});
  preparedDeltas.add(d);return d;
}
function rowMatches(row:SummonLifecycleRow,loc:SummonHostLocator,r:SummonHostRecord,system=false):boolean {
  return row.schemaVersion===1&&row.requiresAtomicStartDebit===true&&row.sessionId===loc.sessionId&&row.encounterId===loc.encounterId&&row.actionId===loc.actionId&&
    row.casterActorId===loc.actorId&&(system&&r.systemTransitionAuthorized||row.controllerId===r.lease.controllerId&&row.leaseId===r.lease.id)&&row.lastCommittedRevision<=r.revision&&
    row.start.actionId===row.actionId&&row.start.actorId===row.casterActorId&&row.start.encounterId===row.encounterId&&row.start.controllerId===row.controllerId;
}
/** Recreate only an authoritative persisted record loaded through dependencies.
 * Pure planner seals are deliberately not serialized. Replay each host snapshot
 * and compare exact resulting lifecycle, not any browser-supplied actor array. */
function reconstruct(row:SummonLifecycleRow):SummonLifecycle|null {
  const p=planSummonStart(confirmSummonStart(row.start));if(p.kind!=="casting")return null;
  let currentPlan:SummonLifecycle=p;
  let committed=p.revisionAtStart+1;
  for(const event of row.history){
    const s=event.snapshot;
    if(!Number.isSafeInteger(s.expectedRevision)||s.currentRevision!==s.expectedRevision||s.expectedRevision<committed||
      s.currentLifecycleFingerprint!==summonLifecycleFingerprint(currentPlan))return null;
    const next:ReturnType<typeof completeSummon>|null=event.kind==="complete"?completeSummon(currentPlan,confirmSummonCompletion(event.snapshot)):
      event.kind==="interrupt"?interruptSummon(currentPlan,confirmSummonTransition(event.snapshot)):
      event.kind==="expire"?expireSummon(currentPlan,confirmSummonTransition(event.snapshot)):
      event.kind==="despawn"?despawnSummon(currentPlan,confirmSummonDespawn(event.snapshot)):null;
    if(!next||!("actionId" in next)||next===currentPlan)return null;
    currentPlan=next;committed=s.expectedRevision+1;
  }
  return committed===row.lastCommittedRevision&&summonLifecycleFingerprint(currentPlan)===row.lifecycleFingerprint?currentPlan:null;
}
/** Host-only persisted replay for scheduler. Does not authenticate inputs;
 * callers must have loaded the authoritative row under the encounter lock. */
export function replayAuthoritativeSummonLifecycle(row: SummonLifecycleRow): SummonLifecycle | null {
  try { return reconstruct(row); } catch { return null; }
}
function sealedRow(r:SummonHostRecord,loc:SummonHostLocator,system=false):{row:SummonLifecycleRow;plan:SummonLifecycle}|null {
  const row=r.row;
  if(!row||!Array.isArray(row.history))return null;
  try {
    if(!rowMatches(row,loc,r,system))return null;
    const plan=reconstruct(row);
    return plan?{row,plan}:null;
  } catch { return null; } // malformed persisted legacy/corrupt row never yields actors
}
function progressionListForSource(source:StartSnapshot["spellSource"]):string{
  return source.startsWith("domain:")?"cleric":source;
}
export function prepareSummonHostStart(intent:SummonStartIntent,deps:SummonHostDependencies):Delta|Manual {
  const r=current(intent,deps);
  if(!r||r.row)return manual("invalid-host-start-or-existing-occurrence");
  const state=r.state,actor=state.combatants.find(c=>c.id===intent.actorId);
  const spell=spellTier(intent.spellId);
  if(!actor||!spell||actor.ownerId!==r.lease.controllerId||state.status!=="active"||state.initiative[state.turnIndex]?.id!==actor.id||
    !canAct(actor)||actor.usedStandard||actor.usedMove||actor.usedFullRound||actor.movedThisTurn||isSlowed(actor)||hasCondition(actor,"disabled")||hasCondition(actor,"staggered")||state.pendingAoo||state.pendingHellfireShield||hasBlockingPendingRolls(state)||hasPendingCombatResolution(state)||
    (!single(actor)||state.map.terrainLayout||state.map.ceilingFeet!==undefined||state.map.transparentWalls?.length||state.map.visionWalls?.length||state.combatants.some(c=>Boolean(c.flight?.elevationFeet)))||isCombatantSilenced(state,actor)||isCellSuppressedByAntimagic(state,actor.position))return manual("unsupported-source-or-action-state");

  const expanded=Boolean(intent.allowExpandedHostScope||intent.spellSource||intent.spontaneousCircle!==undefined||intent.spontaneousConversion||intent.allowVerifiedTemplates);
  const spellSource:StartSnapshot["spellSource"]=intent.spellSource??"druid";
  if(!expanded&&(spell.family!=="nature"||spell.tier>3||spellSource!=="druid"))return manual("unsupported-source-or-action-state");
  if(!isSpellSourceLegalForSummon(intent.spellId,spellSource))return manual("unsupported-source-or-action-state");

  const progressionListId=progressionListForSource(spellSource);
  const progression=actor.casterProgressions?.find(p=>p.listId===progressionListId);
  if(!progression||progression.maxUnlockedCircle<spell.tier)return manual("unsupported-source-or-action-state");

  const isSpontaneousClass=spellSource==="sorcerer"||spellSource==="bard";
  const isDomainSource=spellSource.startsWith("domain:");
  const isDruidConversion=intent.spontaneousConversion==="druid-sna";

  let slotFingerprint="";
  let spend:NonNullable<Delta["spend"]>;
  let preparedEntryId=intent.preparedEntryId;

  if(isSpontaneousClass){
    if(progression.casting!=="spontaneous"||intent.spontaneousCircle!==spell.tier||isDruidConversion)return manual("unsupported-source-or-action-state");
    const slot=actor.spellSlots?.find(s=>s.level===spell.tier);
    if(!slot||slot.remaining<1||slot.max<1)return manual("unsupported-source-or-action-state");
    preparedEntryId=`spontaneous:${spellSource}:${spell.tier}`;
    slotFingerprint=canonical({mode:"spontaneous-slot",progressionId:spellSource,circle:spell.tier,max:slot.max,remainingAfter:slot.remaining-1});
    spend={entryId:preparedEntryId,progressListId:spellSource,actionKind:"one-round-cast",commitment:"at-start-even-if-interrupted",mode:"spontaneous-slot",circle:spell.tier};
  }else{
    const entry=actor.preparedEntries?.find(e=>e.entryId===intent.preparedEntryId);
    if(!entry||entry.spent||entry.progressionId!==progressionListId||entry.circle!==spell.tier||entry.viaAnyspell||entry.preparedMetamagic||progression.casting!=="prepared")return manual("unsupported-source-or-action-state");
    if(isDruidConversion){
      if(spellSource!=="druid"||spell.family!=="nature"||entry.domainRestricted)return manual("unsupported-source-or-action-state");
      spend={entryId:entry.entryId,progressListId:"druid",actionKind:"one-round-cast",commitment:"at-start-even-if-interrupted",mode:"druid-sna-conversion",circle:spell.tier};
    }else if(isDomainSource){
      if(!entry.domainRestricted||entry.spellId!==intent.spellId)return manual("unsupported-source-or-action-state");
      spend={entryId:entry.entryId,progressListId:spellSource,actionKind:"one-round-cast",commitment:"at-start-even-if-interrupted",mode:"prepared",circle:spell.tier};
    }else{
      if(entry.domainRestricted||entry.spellId!==intent.spellId)return manual("unsupported-source-or-action-state");
      spend=expanded
        ?{entryId:entry.entryId,progressListId:spellSource,actionKind:"one-round-cast",commitment:"at-start-even-if-interrupted",mode:"prepared",circle:spell.tier}
        :{entryId:entry.entryId,progressListId:"druid",actionKind:"one-round-cast",commitment:"at-start-even-if-interrupted"};
    }
    slotFingerprint=canonical({...entry,spent:true});
  }

  const option=SUMMON_OPTIONS.find(o=>o.family===spell.family&&o.tier===intent.optionTier&&o.key===intent.optionKey);
  if(!option)return manual("unsupported-exact-animal");
  if(expanded){
    if(!isSummonOptionDryFlatEligible(option,{allowTemplates:Boolean(intent.allowVerifiedTemplates)}))return manual("unsupported-exact-animal");
  }else{
    if(option.template||option.variantManual||!directAnimal(option.baseMonsterId))return manual("unsupported-exact-animal");
  }

  const facts=deps.deriveStartFacts(immutable(r),immutable(intent));
  if(!facts?.actionAndSlotAuthorized||!facts.startEnvironmentVerified||!Number.isSafeInteger(facts.casterLevelBeforeNegativeLevels)||facts.casterLevelBeforeNegativeLevels<1||
     facts.effectiveCasterLevel!==Math.max(1,facts.casterLevelBeforeNegativeLevels-activeNegativeLevels(actor))||
     (isSpontaneousClass&&!facts.spontaneousSpellKnown))return manual("unverified-canonical-caster");
  const start:StartSnapshot={
    actionId:intent.actionId,encounterId:intent.encounterId,actorId:actor.id,controllerId:r.lease.controllerId,
    actorIdNamespace:facts.actorIdNamespace,expectedRevision:r.revision,spellId:intent.spellId,optionKey:intent.optionKey,optionTier:intent.optionTier,count:intent.count,
    casterLevel:facts.effectiveCasterLevel,casterTurn:r.casterTurn,spellSource,casterAlignment:actor.alignment,
    deityAlignment:facts.deityAlignment,divineNoDeity:facts.divineNoDeity,sourceAuthorized:true,componentsAvailable:facts.componentsAvailable,canConcentrate:facts.canConcentrate,
    ...(intent.allowVerifiedTemplates&&option.template?{allowVerifiedTemplates:true}:{}),
  };
  const plan=planSummonStart(confirmSummonStart(start));if(plan.kind!=="casting")return manual(plan.reason);
  const row:SummonLifecycleRow={schemaVersion:1,sessionId:r.sessionId,encounterId:r.encounterId,actionId:start.actionId,casterActorId:actor.id,
    controllerId:r.lease.controllerId,leaseId:r.lease.id,casterTeam:actor.team,preparedEntryId,slotFingerprint,start,history:[],
    lastCommittedRevision:r.revision+1,lifecycleFingerprint:summonLifecycleFingerprint(plan),requiresAtomicStartDebit:true};
  return delta(r,row,{spend});
}
function creaturesFor(plan:CompletedPlan,row:SummonLifecycleRow,state:CombatState):TemporarySummonActor[]|null {
  const existing=new Set(state.combatants.map(c=>c.id)),created:TemporarySummonActor[]=[];
  const spell=spellTier(row.start.spellId);
  const option=spell?SUMMON_OPTIONS.find(o=>o.family===spell.family&&o.tier===row.start.optionTier&&o.key===row.start.optionKey):undefined;
  if(!option||option.variantManual)return null;
  for(const proposal of plan.actors){
    if(existing.has(proposal.id)||!isArenaMonsterId(proposal.sourceMonsterId)||proposal.sourceMonsterId!==option.baseMonsterId||
      proposal.controllerId!==row.controllerId||proposal.ownerActorId!==row.casterActorId)return null;
    const def=getMonster(proposal.sourceMonsterId);
    if(!["fine","diminutive","tiny","small","medium"].includes(def.size)||def.undead||def.construct||def.swarm||def.flyOnly||def.archetype==="caster")return null;
    let c=buildCombatantFromUnit({unitId:proposal.id,label:def.name,source:{kind:"srd",templateId:def.id},team:row.casterTeam,position:proposal.position,control:"auto"},{});
    if(c.ownerId||c.companionMeta||c.spells.length||c.spellSlots?.length||c.templateId!==def.id||c.kind!=="monster")return null;
    if(option.template){
      if(proposal.appliedTemplate!==option.template||!row.start.allowVerifiedTemplates)return null;
      const templated=applySrdSummonTemplate(c,option.template,def,proposal.alignment);
      if(!templated||!verifySrdSummonTemplateApplied(templated,option.template,def,proposal.alignment))return null;
      c=templated;
    }else{
      if(proposal.appliedTemplate)return null;
      c.alignment=proposal.alignment;
    }
    created.push({meta:{kind:"temporary-summon",sessionId:row.sessionId,encounterId:row.encounterId,actionId:row.actionId,ownerActorId:row.casterActorId,controllerId:row.controllerId,leaseId:row.leaseId,
      expiresBeforeCasterTurn:proposal.expiresBeforeCasterTurn,turnAnchorActorId:row.casterActorId,
      ...(option.template?{appliedTemplate:option.template}:{}),
      ...(row.start.spellId!=="summon-natures-ally-i"?{spellId:row.start.spellId}:{}),
      initiativeRoll:false,companion:false,globalCharacter:false,gmHero:false,awardsXP:false,dropsLoot:false,persistentInventory:false,cannotSummon:true,cannotTeleportOrPlanarTravel:true,cannotUseXpCostEffects:true,communicationRequiredForDirectOrders:true,defaultBehavior:"attack-perceived-enemies"},combatant:c});
    existing.add(proposal.id);
  }
  return created;
}
function append(r:SummonHostRecord,row:SummonLifecycleRow,event:HistoryEvent,plan:SummonLifecycle):SummonLifecycleRow {
  return {...row,history:[...row.history,event],lastCommittedRevision:r.revision+1,lifecycleFingerprint:summonLifecycleFingerprint(plan)};
}
export function prepareSummonHostCompletion(loc:SummonHostLocator,positions:readonly Position[],deps:SummonHostDependencies):Delta|Manual {
  const r=current(loc,deps);if(!r)return manual("invalid-host-completion");
  const verified=sealedRow(r,loc);if(!verified)return manual("invalid-persisted-lifecycle");
  const {row,plan}=verified;
  if(plan.kind!=="casting")return delta(r,row); // terminal replay, never return actors
  const state=r.state,actor=state.combatants.find(c=>c.id===loc.actorId);
  const isSpontaneousSlot=row.preparedEntryId.startsWith("spontaneous:");
  let debitVerified=false;
  if(actor){
    if(isSpontaneousSlot){
      const sp=spellTier(row.start.spellId);
      const slot=sp?actor.spellSlots?.find(s=>s.level===sp.tier):undefined;
      if(sp&&slot&&slot.max>=1&&slot.remaining<slot.max){
        const expected=JSON.parse(row.slotFingerprint) as {mode?:string;progressionId?:string;circle?:number;max?:number;remainingAfter?:number};
        debitVerified=expected.mode==="spontaneous-slot"&&expected.progressionId===row.start.spellSource&&expected.circle===sp.tier&&expected.max===slot.max&&typeof expected.remainingAfter==="number"&&slot.remaining<=expected.remainingAfter;
      }
    }else{
      const spent=actor.preparedEntries?.find(e=>e.entryId===row.preparedEntryId);
      debitVerified=Boolean(spent?.spent&&canonical(spent)===row.slotFingerprint);
    }
  }
  if(!actor||!debitVerified||actor.team!==row.casterTeam||
    r.casterTurn!==plan.completionCasterTurn||state.status!=="active"||state.initiative[state.turnIndex]?.id!==actor.id||
    hasBlockingPendingRolls(state)||hasPendingCombatResolution(state))return manual("unverified-start-debit-or-boundary");
  const facts=deps.deriveCompletionFacts(immutable(r),immutable(row));
  if(!facts)return manual("unverified-completion-facts");
  if(facts.uninterrupted&&facts.concentrationSucceeded){
    if(!facts.countLedgerVerified||!canAct(actor)||isCombatantSilenced(state,actor)||isCellSuppressedByAntimagic(state,actor.position))return manual("unverified-completion-ledger-or-caster");
  }else if(facts.canonicalCountDie!==undefined)return manual("unexpected-roll-after-interruption");
  const flat=!state.map.terrainLayout&&state.map.ceilingFeet===undefined&&!state.map.transparentWalls?.length&&!state.map.visionWalls?.length&&state.combatants.every(c=>!(c.flight?.elevationFeet));
  const known=facts.knownCells.filter(k=>{const [x,y]=k.split(",").map(Number);return Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&y>=0&&x<state.map.width&&y<state.map.height;});
  const cells=known.filter(k=>{const [x,y]=k.split(",").map(Number);return hasCombatLineOfEffect(state,actor.position,{x,y})&&!isCellSuppressedByAntimagic(state,{x,y});});
  const blocked=[...state.map.walls],occupied=state.combatants.flatMap(c=>footprintCells(c.position,c.size).map(keyOf));
  // Occupancy/LoE are recomputed from current host state, not player input.
  const snapshot:CompletionSnapshot={actionId:row.actionId,actorId:row.casterActorId,encounterId:row.encounterId,expectedRevision:r.revision,currentRevision:r.revision,currentLifecycleFingerprint:summonLifecycleFingerprint(plan),
    casterTurn:r.casterTurn,uninterrupted:facts.uninterrupted,concentrationSucceeded:facts.concentrationSucceeded,casterPosition:actor.position,width:state.map.width,height:state.map.height,
    knownCells:known,blockedCells:blocked,occupiedCells:occupied,lineOfEffectCells:cells,aquaticCells:facts.aquaticCells,environmentVerified:facts.environmentVerified,flatGeometryVerified:flat,
    casterSingleCellGrounded:single(actor),placementSupported:facts.placementSupported,positions:[...positions],countDie:facts.canonicalCountDie};
  const next=completeSummon(plan,confirmSummonCompletion(snapshot));if(!("actionId" in next))return manual(next.reason);
  if(next.kind==="completed"){
    const actors=creaturesFor(next,row,state);if(!actors)return manual("unverified-canonical-actors");
    return delta(r,append(r,row,{kind:"complete",snapshot},next),{actorsToCreate:actors});
  }
  return delta(r,append(r,row,{kind:"complete",snapshot},next));
}
export function prepareSummonHostTransition(loc:SummonHostLocator,deps:SummonHostDependencies):Delta|Manual {
  const r=current(loc,deps,true);if(!r)return manual("invalid-host-transition");
  const verified=sealedRow(r,loc,true);if(!verified)return manual("invalid-persisted-lifecycle");
  const {row,plan}=verified;
  if(plan.kind==="expired"||plan.kind==="interrupted")return delta(r,row);
  const fact=deps.deriveTransitionFacts(immutable(r),immutable(row));if(!fact?.verified)return manual("unverified-transition-fact");
  const base={actionId:row.actionId,encounterId:row.encounterId,actorId:row.casterActorId,expectedRevision:r.revision,currentRevision:r.revision,currentLifecycleFingerprint:summonLifecycleFingerprint(plan),casterTurn:r.casterTurn,hostAuthorized:true};
  let event:HistoryEvent,next:ReturnType<typeof expireSummon>;
  if(fact.kind==="despawn"){
    if(!fact.despawnReason)return manual("unverified-despawn-reason");
    if(fact.despawnReason==="slain"){
      const alreadyGone=plan.kind==="completed"&&plan.despawnedActorIds.includes(fact.temporaryActorId??"");
      const unit=r.state.combatants.find(c=>c.id===fact.temporaryActorId);
      // SRD summoning: vanishes at 0 HP or death, not a corpse/loot source.
      if(!alreadyGone&&(!unit||unit.hp>0&&!hasCondition(unit,"dead")))return manual("unverified-summon-defeat");
    }
    if(fact.despawnReason==="dismissed"){
      if(!r.actorAuthorized||!r.lease.active||r.lease.actorId!==loc.actorId||r.lease.id!==row.leaseId||r.lease.controllerId!==row.controllerId)return manual("dismiss-lease-unavailable");
      const actor=r.state.combatants.find(c=>c.id===loc.actorId);
      if(!fact.dismissalAccessVerified||!actor||isCombatantSilenced(r.state,actor)||isSlowed(actor)||hasCondition(actor,"disabled")||hasCondition(actor,"staggered")||!canAct(actor)||actor.usedStandard||actor.usedFullRound||r.state.status!=="active"||r.state.initiative[r.state.turnIndex]?.id!==actor.id||hasBlockingPendingRolls(r.state)||hasPendingCombatResolution(r.state))return manual("dismiss-action-unavailable");
    }
    const snapshot:DespawnSnapshot={...base,ownerActorId:row.casterActorId,reason:fact.despawnReason,temporaryActorId:fact.temporaryActorId};
    event={kind:"despawn",snapshot};next=despawnSummon(plan,confirmSummonDespawn(snapshot));
  }else{
    const snapshot:TransitionSnapshot={...base,reason:fact.kind==="expire"?"expired":"interrupted"};
    event={kind:fact.kind,snapshot};
    next=fact.kind==="expire"?expireSummon(plan,confirmSummonTransition(snapshot)):interruptSummon(plan,confirmSummonTransition(snapshot));
  }
  if(!("actionId" in next))return manual(next.reason);
  if(next===plan)return delta(r,row);
  const before=plan.kind==="completed"?plan.actors.map(a=>a.id):[],after=next.kind==="completed"?new Set(next.actors.map(a=>a.id)):new Set<string>();
  return delta(r,append(r,row,event,next),{actorIdsToRemove:before.filter(id=>!after.has(id)),...(fact.despawnReason==="dismissed"?{dismissAction:{actorId:row.casterActorId,actionKind:"standard"}}:{})});
}
/** No player payload reveals a candidate/occupant/secret/failure reason. */
export function projectSummonHostDelta(result:Delta|Manual){void result;return neutral;}
