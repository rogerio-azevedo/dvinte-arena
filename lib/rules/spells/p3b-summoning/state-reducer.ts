/**
 * P3B-B2: pure persisted-state transition proposal. No dispatcher/registry, no
 * actual transaction, no endTurn hook. Future server MUST use current record
 * and CAS atomically with resource/scheduler/reward/projection integration.
 */
import { isTemporarySummon } from "./state-projection";
import type { CombatState, Combatant } from "@/lib/rules/types";
import { hasPendingCombatResolution, hasBlockingPendingRolls } from "@/lib/rules/interactive-rolls/core";
import { releaseHold } from "@/lib/rules/combat/maneuvers";
import { isConfirmedSummonHostDelta, summonHostStateFingerprint, type SummonHostLocator, type SummonPreparedHostDelta, type SummonLifecycleRow, type SummonHostRecord } from "./host-lifecycle";
import { getMonster, isArenaMonsterId } from "@/lib/data/srd/monsters";
import { parseMonsterHitDiceCount, verifySrdSummonTemplateApplied } from "./templates";
import { admitTemplateSmite, type TemplateSmiteUse } from "./template-smite";
import { spellTier } from "./catalog";
import type { TemporarySummonOccurrence, TemporarySummonCombatantMeta, TemporarySummonStateV1 } from "./state-types";

const neutral=Object.freeze({status:"host-managed" as const,messagePt:"A invocação aguarda validação."});
type Manual={kind:"manual";reason:string;public:typeof neutral};
const manual=(reason:string):Manual=>({kind:"manual",reason,public:neutral});
function freeze<T>(v:T):T{if(v&&typeof v==="object"&&!Object.isFrozen(v)){Object.freeze(v);Object.values(v).forEach(freeze);}return v;}
function same(a:unknown,b:unknown):boolean{
  const keys=(v:unknown):unknown=>v&&typeof v==="object"?Array.isArray(v)?v.map(keys):Object.fromEntries(Object.entries(v as Record<string,unknown>).filter(([,x])=>x!==undefined).sort(([x],[y])=>x.localeCompare(y)).map(([k,x])=>[k,keys(x)])):v;
  return JSON.stringify(keys(a))===JSON.stringify(keys(b));
}
export function summonOccurrenceId(row:Pick<SummonLifecycleRow,"sessionId"|"encounterId"|"casterActorId"|"actionId">):string{
  return [row.sessionId,row.encounterId,row.casterActorId,row.actionId].map(encodeURIComponent).join(":");
}
export function readSummonOccurrence(state:CombatState,loc:SummonHostLocator):TemporarySummonOccurrence|undefined {
  return state.temporarySummonsHost?.occurrences[summonOccurrenceId({...loc,casterActorId:loc.actorId})];
}
export function getSummonHostRow(state:CombatState,loc:SummonHostLocator):SummonLifecycleRow|null{
  const value=readSummonOccurrence(state,loc)?.row;return value?structuredClone(value):null;
}
export { isTemporarySummon, permitsPersistentRewardOrProgression, projectVisibleSummonMetadata, stripPrivateSummonFields } from "./state-projection";
export interface TemporarySummonStateCommitDependencies {
  readCurrent(locator:Readonly<SummonHostLocator>):SummonHostRecord|null;
  /** Existing canonical engine debit/action functions will be extracted in C.
   * This callback is a proposal-only pure transform; no side effects. Returns
   * a new actor, not an arbitrary state. Validate its exact delta below. */
  prepareCanonicalDebit(actor:Readonly<Combatant>,intent:Readonly<NonNullable<SummonPreparedHostDelta["spend"]>|NonNullable<SummonPreparedHostDelta["dismissAction"]>>):Combatant|null;
}
export type TemporarySummonStateProposal={
  kind:"prepared-state"; executable:false; expectedRevision:number; nextRevision:number;
  state:CombatState; noOpReplay:boolean; public:typeof neutral;
};
function prepared(state:CombatState,rev:number,noOpReplay:boolean):TemporarySummonStateProposal{
  return freeze({kind:"prepared-state",executable:false,expectedRevision:rev,nextRevision:noOpReplay?rev:rev+1,state:structuredClone(state),noOpReplay,public:neutral});
}
function validLedgerUnchecked(state:CombatState):boolean{
  const ledger=state.temporarySummonsHost;
  if(!ledger)return !state.combatants.some(c=>c.temporarySummon!==undefined);
  if(ledger.schemaVersion!==1||ledger.requiresRuntimeIntegration!==true)return false;
  const actors=new Set<string>(),gone=new Set<string>(),namespaces=new Set<string>();
  for(const [id,o] of Object.entries(ledger.occurrences)){
    if(o.occurrenceId!==id||summonOccurrenceId(o.row)!==id||o.row.schemaVersion!==1||
       !Array.isArray(o.activeActorIds)||!Array.isArray(o.removedActorIds)||typeof o.row.start.actorIdNamespace!=="string")return false;
    const namespace=o.row.start.actorIdNamespace.toLowerCase();if(namespaces.has(namespace))return false;namespaces.add(namespace);
    for(const actorId of o.activeActorIds){
      if(actors.has(actorId)||gone.has(actorId))return false;actors.add(actorId);
      const c=state.combatants.filter(c=>c.id===actorId);
      const m=c[0]?.temporarySummon;
      if(c.length!==1||!m||!isTemporarySummon(c[0]!)||m.occurrenceId!==id||m.ownerActorId!==o.row.casterActorId||m.controllerId!==o.row.controllerId||
         m.actionId!==o.row.actionId||m.sessionId!==o.row.sessionId||m.encounterId!==o.row.encounterId||c[0]!.ownerId||c[0]!.companionMeta||
         state.initiative.some(i=>i.id===actorId))return false;
    }
    for(const [actorId,use] of Object.entries(o.templateSmites??{})){
      if(use.actorId!==actorId||use.occurrenceId!==id||use.schemaVersion!==1||
        !["celestial","fiendish"].includes(use.template)||!Number.isSafeInteger(use.hitDice)||use.hitDice<1||
        ![0,1].includes(use.remaining)||(use.remaining===0?!use.spentAttemptId:use.spentAttemptId!==undefined)||
        (!o.activeActorIds.includes(actorId)&&!o.removedActorIds.includes(actorId)))return false;
      if(o.activeActorIds.includes(actorId)&&state.combatants.find(c=>c.id===actorId)?.temporarySummon?.appliedTemplate!==use.template)return false;
    }
    for(const actorId of o.removedActorIds){
      if(actors.has(actorId)||gone.has(actorId)||state.combatants.some(c=>c.id===actorId)||state.initiative.some(i=>i.id===actorId))return false;gone.add(actorId);
    }
  }
  return state.combatants.every(c=>!c.temporarySummon||actors.has(c.id));
}
export function validateTemporarySummonLedgerForHost(state:CombatState):boolean{try{return validLedgerUnchecked(state);}catch{return false;}}
function samePrefix(previous:SummonLifecycleRow,next:SummonLifecycleRow):boolean{
  const {history:a,lastCommittedRevision:ar,lifecycleFingerprint:af,...restA}=previous;
  const {history:b,lastCommittedRevision:br,lifecycleFingerprint:bf,...restB}=next;
  return br>ar&&af!==bf&&same(restA,restB)&&b.length===a.length+1&&same(a,b.slice(0,-1));
}
function debitAllowed(before:Combatant,after:Combatant|null,delta:SummonPreparedHostDelta):after is Combatant{
  if(!after)return false;
  const expected=structuredClone(before);
  if(delta.spend){
    if(before.usedStandard||before.usedMove||before.usedFullRound||before.movedThisTurn)return false;
    const sp=spellTier(delta.row.start.spellId);
    if(!sp)return false;
    if(delta.spend.mode==="spontaneous-slot"){
      const circle=delta.spend.circle;
      if(circle!==sp.tier||before.spellcasting!=="spontaneous")return false;
      const slot=expected.spellSlots?.find(s=>s.level===circle);
      if(!slot||slot.remaining<1)return false;
      slot.remaining-=1;
    }else{
      const entry=expected.preparedEntries?.find(e=>e.entryId===delta.spend!.entryId);
      const expectedProg=delta.spend.progressListId.startsWith("domain:")?"cleric":delta.spend.progressListId;
      if(!entry||entry.spent||entry.progressionId!==expectedProg||entry.circle!==sp.tier)return false;
      if(delta.spend.mode==="druid-sna-conversion"){
        if(expectedProg!=="druid"||entry.domainRestricted)return false;
      }else if(delta.spend.progressListId.startsWith("domain:")){
        if(!entry.domainRestricted||entry.spellId!==delta.row.start.spellId)return false;
      }else{
        if(entry.domainRestricted||entry.spellId!==delta.row.start.spellId)return false;
      }
      entry.spent=true;
      // Legacy summary mirrors the exact prepared debit in existing engine.
      const projection=expected.spells.find(e=>e.id===entry.spellId&&e.remaining>0);
      if(projection)projection.remaining-=1;
    }
    expected.usedFullRound=true;expected.usedStandard=true;expected.usedMove=true;
  }else if(delta.dismissAction){
    if(before.usedStandard||before.usedFullRound)return false;
    // The future canonical action helper must have proven a standard action in
    // this non-slowed simple scope; no extra moves or attacks from this reducer.
    expected.usedStandard=true;
  }else return false;
  return same(expected,after);
}
export function prepareTemporarySummonStateCommit(locator:SummonHostLocator,d:SummonPreparedHostDelta,deps:TemporarySummonStateCommitDependencies):TemporarySummonStateProposal|Manual{
  if(!isConfirmedSummonHostDelta(d)||d.executable!==false||d.expectedRevision!==locator.expectedRevision||
     d.row.sessionId!==locator.sessionId||d.row.encounterId!==locator.encounterId||d.row.actionId!==locator.actionId||d.row.casterActorId!==locator.actorId||
     !Number.isSafeInteger(locator.expectedRevision)||locator.expectedRevision<0||locator.expectedRevision>=Number.MAX_SAFE_INTEGER)return manual("unconfirmed-delta");
  const r=deps.readCurrent(freeze(structuredClone(locator)));
  if(!r||(!r.actorAuthorized&&!r.systemTransitionAuthorized)||r.sessionId!==locator.sessionId||r.encounterId!==locator.encounterId||r.revision!==locator.expectedRevision||
     summonHostStateFingerprint(r.state)!==d.stateFingerprint||!validateTemporarySummonLedgerForHost(r.state))return manual("stale-or-unverified-host-state");
  const old=readSummonOccurrence(r.state,locator);
  if(!same(old?.row??null,r.row))return manual("host-row-drift");
  if(d.noOpReplay){
    if(!old||!same(old.row,d.row)||d.spend||d.dismissAction||d.actorsToCreate.length||d.actorIdsToRemove.length||d.initiativeEntriesToCreate.length)return manual("invalid-replay");
    return prepared(r.state,r.revision,true);
  }
  if(d.row.lastCommittedRevision!==r.revision+1||d.initiativeEntriesToCreate.length!==0||
     hasPendingCombatResolution(r.state)||hasBlockingPendingRolls(r.state))return manual("unsettled-revision-or-pending");
  if(!old){
    if(Object.values(r.state.temporarySummonsHost?.occurrences??{}).some(o=>o.row.start.actorIdNamespace.toLowerCase()===d.row.start.actorIdNamespace.toLowerCase()))return manual("duplicate-opaque-namespace");
    if(!d.spend||d.dismissAction||d.actorsToCreate.length||d.actorIdsToRemove.length||d.row.history.length!==0||
       !r.actorAuthorized||!r.lease.active||r.lease.id!==d.row.leaseId||r.lease.controllerId!==d.row.controllerId)return manual("invalid-start-receipt");
  }else if(d.spend||!samePrefix(old.row,d.row))return manual("invalid-transition-receipt");
  const state=structuredClone(r.state);
  if(d.spend||d.dismissAction){
    const i=state.combatants.findIndex(c=>c.id===d.row.casterActorId);
    if(i<0||!r.actorAuthorized||!r.lease.active||r.lease.id!==d.row.leaseId||r.lease.controllerId!==d.row.controllerId)return manual("debit-actor-unavailable");
    const actor=state.combatants[i]!;
    const after=deps.prepareCanonicalDebit(freeze(structuredClone(actor)),freeze(structuredClone((d.spend??d.dismissAction)!)));
    if(!debitAllowed(actor,after,d))return manual("canonical-debit-not-verified");
    state.combatants[i]=structuredClone(after);
  }
  const id=summonOccurrenceId(d.row),active=new Set(old?.activeActorIds??[]),removed=new Set(old?.removedActorIds??[]);
  if(d.actorsToCreate.length&&(!r.actorAuthorized||!r.lease.active||r.lease.id!==d.row.leaseId||r.lease.controllerId!==d.row.controllerId||!old||old.activeActorIds.length||old.removedActorIds.length||d.row.history.at(-1)?.kind!=="complete"))return manual("invalid-spawn-stage");
  const allIDs=new Set(state.combatants.map(c=>c.id));
  const templateSmites:Record<string,TemplateSmiteUse>={...old?.templateSmites};
  for(const a of d.actorsToCreate){
    const m=a.meta,c=a.combatant;
    if(allIDs.has(c.id)||active.has(c.id)||removed.has(c.id)||c.ownerId||c.companionMeta||c.temporarySummon||c.kind!=="monster"||
       m.kind!=="temporary-summon"||m.ownerActorId!==d.row.casterActorId||m.controllerId!==d.row.controllerId||m.leaseId!==d.row.leaseId||
       m.sessionId!==d.row.sessionId||m.encounterId!==d.row.encounterId||m.actionId!==d.row.actionId||m.turnAnchorActorId!==d.row.casterActorId||
       m.awardsXP||m.dropsLoot||m.persistentInventory||m.companion||m.globalCharacter||m.gmHero||m.initiativeRoll)return manual("invalid-temporary-actor");
    const temporarySummon:TemporarySummonCombatantMeta={...m,schemaVersion:1,occurrenceId:id};
    if(m.appliedTemplate){
      if(!c.templateId||!isArenaMonsterId(c.templateId)||!c.alignment)return manual("unverified-template-smite-origin");
      const base=getMonster(c.templateId),hd=parseMonsterHitDiceCount(base.hitDice);
      const use=hd&&admitTemplateSmite({occurrenceId:id,actorId:c.id,template:m.appliedTemplate,
        verifiedTemplate:verifySrdSummonTemplateApplied(c,m.appliedTemplate,base,c.alignment),hitDice:hd});
      if(!use)return manual("unverified-template-smite-admission");
      templateSmites[c.id]=use;
    }
    state.combatants.push({...structuredClone(c),temporarySummon});allIDs.add(c.id);active.add(c.id);
  }
  const remove=new Set(d.actorIdsToRemove);
  if(remove.size!==d.actorIdsToRemove.length)return manual("duplicate-removal");
  for(const actorId of remove){
    const c=state.combatants.find(c=>c.id===actorId);
    if(!active.has(actorId)||!c?.temporarySummon||c.temporarySummon.occurrenceId!==id||state.initiative.some(i=>i.id===actorId))return manual("foreign-or-scheduled-removal");
  }
  if(remove.size){
    // No spells in B1 animal subset. If other runtime paths have created a
    // magical dependency, defer rather than dropping it/conditions silently.
    if(state.zones?.some(z=>remove.has(z.sourceActorId)||remove.has(z.anchorActorId??""))||
       state.combatants.some(c=>!remove.has(c.id)&&(remove.has(c.restraint?.binderId??"")||c.activeEffects?.some(e=>remove.has(e.sourceActorId??"")&&e.effectSpecId.startsWith("spell:")))))return manual("unmodeled-dependent-effect");
    state.combatants=state.combatants.filter(c=>!remove.has(c.id));
    // Vanished creature no longer occupies cells. Canonical release then sync
    // remaining grapples, without repositioning surviving unit needlessly.
    for(const h of [...(state.holds??[])])if(remove.has(h.grapplerId)||remove.has(h.targetId))releaseHold(state,h.id);
    for(const actorId of remove){active.delete(actorId);removed.add(actorId);}
  }
  const o:TemporarySummonOccurrence={occurrenceId:id,row:structuredClone(d.row),activeActorIds:[...active],removedActorIds:[...removed],...(Object.keys(templateSmites).length?{templateSmites}:{})};
  const ledger:TemporarySummonStateV1={...state.temporarySummonsHost,schemaVersion:1,requiresRuntimeIntegration:true,occurrences:{...state.temporarySummonsHost?.occurrences,[id]:o}};
  state.temporarySummonsHost=ledger;
  if(!validateTemporarySummonLedgerForHost(state)||!same(state.initiative,r.state.initiative)||state.turnIndex!==r.state.turnIndex||state.round!==r.state.round||state.rngState!==r.state.rngState)return manual("state-contract-violation");
  return prepared(state,r.revision,false);
}
export function projectSummonStateProposal(result:TemporarySummonStateProposal|Manual){void result;return neutral;}
