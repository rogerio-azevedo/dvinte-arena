/**
 * C2 pure host scheduler. No engine dispatch, clock/RNG, slot debit, reset,
 * turn advance, or ACL changes: the authoritative host must commit each
 * proposed cursor atomically with canonical turn-finalization/initialization.
 */
import type { CombatState } from "@/lib/rules/types";
import { canAct, hasCondition } from "@/lib/rules/conditions";
import { hasBlockingPendingRolls, hasPendingCombatResolution } from "@/lib/rules/interactive-rolls/core";
import { replayAuthoritativeSummonLifecycle } from "./host-lifecycle";
import { validateTemporarySummonLedgerForHost } from "./state-reducer";
import type { TemporarySummonSubturnCursorV1 } from "./state-types";

type Boundary = "before-anchor" | "within-subturn" | "after-subturn-finalized" | "encounter-ended";
interface HostRead {
  readonly revision: number;
  readonly state: CombatState;
  /** Must come from the canonical turn driver, never a DTO or user flag. */
  readonly boundary: Boundary;
}
export interface SummonSchedulerHost {
  readCurrent(): HostRead | null;
}
type Neutral = {status:"host-managed";messagePt:string};
const neutral:Neutral=Object.freeze({status:"host-managed",messagePt:"A invocação aguarda validação."});
type Decision =
  | {kind:"legacy"|"anchor-ready"; public:Neutral}
  | {kind:"blocked"; reason:string; public:Neutral}
  | {kind:"lifecycle"; operation:"complete"|"interrupt"|"expire"|"slain"|"encounter-ended"; occurrenceId:string; casterTurn:number; temporaryActorId?:string; expectedRevision:number; public:Neutral}
  | {kind:"resume-subturn"; actorId:string; anchorActorId:string; expectedRevision:number; public:Neutral}
  | {kind:"cursor"; operation:"begin"|"finish"; actorId:string; anchorActorId:string; expectedRevision:number; nextRevision:number; state:CombatState; initializeCanonicalTurn:boolean; autoOnly:true; executable:false; public:Neutral};
const sealed=new WeakSet<object>();
const blocked=(reason:string):Decision=>({kind:"blocked",reason,public:neutral});
const ready=():Decision=>({kind:"anchor-ready",public:neutral});

function seal<T extends object>(v:T):T{
  const freeze=(x:unknown):void=>{if(x&&typeof x==="object"&&!Object.isFrozen(x)){Object.freeze(x);Object.values(x).forEach(freeze);}};
  freeze(v);sealed.add(v);return v;
}
export function isConfirmedSummonSchedulerDecision(v:object):boolean{return sealed.has(v);}
export function publicSummonSchedulerResult(_decision:Decision):Neutral { void _decision;return neutral; }

function cursorProposal(r:HostRead, c:TemporarySummonSubturnCursorV1, operation:"begin"|"finish"):Decision{
  const state=structuredClone(r.state);
  state.temporarySummonsHost={...state.temporarySummonsHost!,scheduler:c};
  return seal({kind:"cursor",operation,actorId:c.actorId,anchorActorId:c.anchorActorId,expectedRevision:r.revision,nextRevision:r.revision+1,state,
    initializeCanonicalTurn:operation==="begin",autoOnly:true,executable:false,public:neutral} as const);
}
function cursorMatches(state: CombatState,c:TemporarySummonSubturnCursorV1):boolean {
  return c.schemaVersion===1 && c.round===state.round && c.anchorInitiativeIndex===state.turnIndex &&
    state.initiative[state.turnIndex]?.id===c.anchorActorId;
}
/** Future dispatcher current actor override; not a player command check. */
export function currentSummonSubturnActorId(state:CombatState):string|undefined {
  const c=state.temporarySummonsHost?.scheduler;
  if(state.status!=="active"||c?.phase!=="acting"||!cursorMatches(state,c)||!validateTemporarySummonLedgerForHost(state))return undefined;
  const o=state.temporarySummonsHost?.occurrences[c.occurrenceId];
  const actor=state.combatants.find(a=>a.id===c.actorId);
  const plan=o?replayAuthoritativeSummonLifecycle(o.row):null;
  return plan?.kind==="completed"&&plan.actors.some(a=>a.id===c.actorId)&&o?.row.casterActorId===c.anchorActorId&&o.activeActorIds.includes(c.actorId)&&actor?.temporarySummon?.occurrenceId===c.occurrenceId?c.actorId:undefined;
}

/** First executable candidate is intentionally restricted to one type/count
 * one creature, with its caster's initiative slot retained even if incapacitated.
 * Canonical casterTurn is the combat round (no independent increment, no RNG).
 * Later engine integration must call before skipInactive and after finalized
 * individual summon turns, never after an already advanced normal turn. */
export function prepareSummonSubturn(expectedRevision:number,host:SummonSchedulerHost,options?:{allowMultiCreature?:boolean}):Decision {
  const r=host.readCurrent();
  if(!r||!Number.isSafeInteger(expectedRevision)||r.revision!==expectedRevision||expectedRevision<0||expectedRevision>=Number.MAX_SAFE_INTEGER)return blocked("stale-host-revision");
  const state=r.state,ledger=state.temporarySummonsHost;
  if(!ledger)return state.combatants.some(c=>c.temporarySummon)?blocked("missing-host-ledger"):{kind:"legacy",public:neutral};
  if(!Number.isSafeInteger(state.round)||state.round<1||!validateTemporarySummonLedgerForHost(state))return blocked("invalid-ledger");
  if(hasBlockingPendingRolls(state)||hasPendingCombatResolution(state))return blocked("pending-canonical-resolution");
  const entries=Object.entries(ledger.occurrences).map(([id,o])=>({id,o,plan:replayAuthoritativeSummonLifecycle(o.row)}));
  if(entries.some(e=>!e.plan||e.o.row.lastCommittedRevision>r.revision||e.o.row.start.casterTurn>state.round))return blocked("unverified-lifecycle");
  const multiEnabled=Boolean(options?.allowMultiCreature||ledger.enginePilot?.multiCreatureEnabled);
  const live=entries.filter(e=>e.plan?.kind==="casting"||e.plan?.kind==="completed"&&e.plan.actors.length>0);
  if(live.length>1||(!multiEnabled&&live.some(e=>e.o.row.start.count!=="one")))return blocked("unsupported-multiple-summons");
  const anchor=state.initiative[state.turnIndex]?.id,cursor=ledger.scheduler;
  const action=(e:typeof entries[number],operation:Extract<Decision,{kind:"lifecycle"}>["operation"],temporaryActorId?:string):Decision=>
    seal({kind:"lifecycle",operation,occurrenceId:e.id,casterTurn:state.round,temporaryActorId,expectedRevision:r.revision,public:neutral} as const);
  if(r.boundary==="encounter-ended"){
    const e=live[0];return e?action(e,e.plan?.kind==="casting"?"interrupt":"encounter-ended"):ready();
  }
  if(state.status!=="active"||!anchor||!Number.isInteger(state.turnIndex))return blocked("invalid-anchor-boundary");
  const e=live[0];
  if(cursor&&(cursor.schemaVersion!==1||!Number.isInteger(cursor.round)||cursor.round<1||cursor.round>state.round||
    !["acting","completed"].includes(cursor.phase)||!entries.some(x=>x.id===cursor.occurrenceId&&x.o.row.casterActorId===cursor.anchorActorId&&
      (x.o.activeActorIds.includes(cursor.actorId)||x.o.removedActorIds.includes(cursor.actorId)))||
    (cursor.completedActorIds!==undefined&&(!Array.isArray(cursor.completedActorIds)||cursor.completedActorIds.some(id=>typeof id!=="string"||!entries.some(x=>x.id===cursor.occurrenceId&&(x.o.activeActorIds.includes(id)||x.o.removedActorIds.includes(id))))))))return blocked("invalid-persisted-cursor");
  const activeCursor=cursor?.phase==="acting";
  if(activeCursor&&!cursorMatches(state,cursor))return blocked("subturn-not-finalized");
  if(!e){
    if(activeCursor&&entries.some(x=>x.id===cursor.occurrenceId&&x.o.removedActorIds.includes(cursor.actorId))){
      // Actor vanished after canonical resolution, but its slot cannot be replayed.
      const completed=cursor.completedActorIds?[...new Set([...cursor.completedActorIds,cursor.actorId])]:undefined;
      return cursorProposal(r,{...cursor,phase:"completed",...(completed?{completedActorIds:completed}:{})},"finish");
    }
    return activeCursor?blocked("orphan-cursor"):ready();
  }
  const casterId=e.o.row.casterActorId,caster=state.combatants.find(c=>c.id===casterId);
  const index=state.initiative.findIndex(i=>i.id===casterId);
  if(e.plan?.kind==="casting"){
    if(e.o.activeActorIds.length||activeCursor)return blocked("casting-actor-already-spawned");
    if(!caster||!canAct(caster)||hasCondition(caster,"dead")||index<0||
      ledger.enginePilot?.occurrenceId===e.id&&!caster.pendingSpellCast?.summonHostPilot||state.round>e.plan.completionCasterTurn||
      state.round===e.plan.completionCasterTurn&&state.turnIndex>index)return action(e,"interrupt");
    if(anchor!==casterId||state.round<e.plan.completionCasterTurn)return ready();
    return r.boundary==="before-anchor"?action(e,"complete"):blocked("completion-requires-before-anchor");
  }
  if(e.plan?.kind!=="completed"||!e.plan.actors.length||e.o.activeActorIds.length!==e.plan.actors.length||(!multiEnabled&&(e.plan.actors.length!==1||e.o.activeActorIds.length!==1)))return blocked("unsupported-lifecycle");
  const actors:NonNullable<ReturnType<typeof state.combatants.find>>[]=[];
  for(const summoned of e.plan.actors){
    const actor=state.combatants.find(c=>c.id===summoned.id);
    if(!actor||!e.o.activeActorIds.includes(summoned.id)||actor.temporarySummon?.turnAnchorActorId!==casterId||actor.temporarySummon.expiresBeforeCasterTurn!==e.plan.expiresBeforeCasterTurn)return blocked("unverified-temporary-actor");
    if(actor.hp<=0||hasCondition(actor,"dead"))return action(e,"slain",actor.id);
    actors.push(actor);
  }
  // A missing caster *body* is okay if the initiative position remains.
  // If the slot itself disappears, do not invent another or advance early.
  // At the following round the fixed expiry boundary is certainly past.
  if(state.round>e.plan.expiresBeforeCasterTurn||
     state.round===e.plan.expiresBeforeCasterTurn&&index>=0&&state.turnIndex>=index)return action(e,"expire");
  if(index<0)return blocked("missing-caster-anchor");
  if(activeCursor){
    if(cursor.occurrenceId!==e.id)return blocked("cursor-actor-mismatch");
    if(!actors.some(a=>a.id===cursor.actorId)){
      // Current summoned actor vanished mid-subturn while siblings remain alive.
      if(e.o.removedActorIds.includes(cursor.actorId)){
        const completed=[...new Set([...(cursor.completedActorIds??[]),cursor.actorId])];
        return cursorProposal(r,{...cursor,phase:"completed",completedActorIds:completed},"finish");
      }
      return blocked("cursor-actor-mismatch");
    }
    if(r.boundary==="after-subturn-finalized"){
      const completed=multiEnabled?[...new Set([...(cursor.completedActorIds??[]),cursor.actorId])]:undefined;
      return cursorProposal(r,{...cursor,phase:"completed",...(completed?{completedActorIds:completed}:{})},"finish");
    }
    return seal({kind:"resume-subturn",actorId:cursor.actorId,anchorActorId:casterId,expectedRevision:r.revision,public:neutral} as const);
  }
  if(anchor!==casterId)return ready();
  if(cursor?.phase==="completed"&&cursorMatches(state,cursor)){
    if(cursor.occurrenceId!==e.id)return blocked("unexpected-new-occurrence-on-anchor");
    if(!multiEnabled)return ready();
    const done=new Set(cursor.completedActorIds??[cursor.actorId]);
    const nextActor=actors.find(a=>!done.has(a.id));
    if(!nextActor)return ready();
    if(r.boundary!=="before-anchor")return blocked("subturn-requires-before-anchor");
    return cursorProposal(r,{schemaVersion:1,round:state.round,anchorActorId:casterId,anchorInitiativeIndex:index,occurrenceId:e.id,actorId:nextActor.id,phase:"acting",completedActorIds:[...done]},"begin");
  }
  if(r.boundary!=="before-anchor")return blocked("subturn-requires-before-anchor");
  return cursorProposal(r,{schemaVersion:1,round:state.round,anchorActorId:casterId,anchorInitiativeIndex:index,occurrenceId:e.id,actorId:actors[0]!.id,phase:"acting",...(multiEnabled?{completedActorIds:[]}:{})},"begin");
}
