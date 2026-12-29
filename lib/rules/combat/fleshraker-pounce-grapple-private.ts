import {isFleshrakerTripEnabled} from "./fleshraker-pounce-trip";
/** P1B domain contract; runtime adapter is limited to isolated local training.
 * Monster Manual III pp.40–41: after a successful free trip during Leaping
 * Pounce, one opposed grapple either pins the foe or leaves it prone in the
 * Fleshraker's square. Failed grapple is physical occupancy, never a Hold.
 * The envelope remains private; current local adapter owns its lifecycle. */
import {sizeDifference} from "../character";
import {canAct,hasCondition,isOutOfFight} from "../conditions";
import {restoreRng} from "../dice";
import {canOccupySpace3D} from "../flight";
import {canCombatantMeleeReach,combatantElevationFeet,isCombatantAirborne} from "../terrain";
import {hasBlockingPendingRolls,resolveRollControllerForCombatant} from "../interactive-rolls/core";
import {hasFreedomOfMovement} from "../spells/p1a-rules";
import type {Combatant,CombatEvent,CombatState,Hold,OpposedCheckSummary,Position,Size} from "../types";
import {FLESHRAKER_POUNCE_ID,hasFleshrakerLeapingPounce} from "./fleshraker";
import {FLESHRAKER_POUNCE_TRIP_SOURCE} from "./fleshraker-pounce-trip";
import {formatOpposedCheck} from "./log-text";
import {grappleModifier,holdsForCombatant,resolveOpposedCheck,syncGrappledConditions} from "./maneuvers";

export interface PounceOverlapLease {
  version:"fleshraker-pounce-overlap-v1";
  id:string;
  sourceId:string;
  targetId:string;
  anchor:Position;
  targetPreviousPosition:Position;
  elevationFeet:number;
  sourceSize:Size;
  targetSize:Size;
  sourceFormIdentity?:string;
  targetFormIdentity?:string;
  round:number;
  turnIndex:number;
}
export interface PounceGrappleReceipt {
  id:string;
  outcome:"pinned"|"prone-overlap";
  holdId?:string;
}
export interface ChargeWitness {
  seed:number;round:number;turnIndex:number;actionIndex:number;logStart:number;sourceId:string;targetId:string;
}
export interface PounceGrappleLedger {
    version:"fleshraker-pounce-grapple-v1";
    witness:ChargeWitness|null;
    receipts:PounceGrappleReceipt[];
    leases:PounceOverlapLease[];
    pendingPlan?:PounceGrapplePlan;
}
export interface PrivatePounceGrappleEnvelope {combat:CombatState;ledger:PounceGrappleLedger;}
export interface PounceGrapplePlan {
  version:"fleshraker-pounce-grapple-plan-v1";
  id:string;
  sourceId:string;
  targetId:string;
  anchor:Position;
  targetPreviousPosition:Position;
  elevationFeet:number;
  sourceSize:Size;
  targetSize:Size;
  sourceFormIdentity?:string;
  targetFormIdentity?:string;
  round:number;
  turnIndex:number;
  actionCount:number;
  logCount:number;
  rngState:number;
  sourceBonus:number;
  targetBonus:number;
}
/** Ordered tuple, not a JSON object: PostgreSQL jsonb reorders keys on
 * durable reload. The cursor may legitimately advance only during P3; all
 * identity, geometry, body and opposed modifiers remain exact. */
export function pouncePlanIdentity(plan:PounceGrapplePlan,includeCursor:boolean):string{
  return JSON.stringify([plan.version,plan.id,plan.sourceId,plan.targetId,plan.anchor.x,plan.anchor.y,
    plan.targetPreviousPosition.x,plan.targetPreviousPosition.y,plan.elevationFeet,plan.sourceSize,plan.targetSize,
    plan.sourceFormIdentity??null,plan.targetFormIdentity??null,plan.round,plan.turnIndex,plan.sourceBonus,plan.targetBonus,
    ...(includeCursor?[plan.actionCount,plan.logCount,plan.rngState]:[])]);
}
type Failure={ok:false;reason:string};
const fail=(reason:string):Failure=>({ok:false,reason});
const eqPos=(a:Position,b:Position)=>a.x===b.x&&a.y===b.y;
const currentForm=(a:Combatant)=>a.activeTransformation?JSON.stringify([a.activeTransformation.formId,a.activeTransformation.activationId,a.activeTransformation.formRevision]):undefined;
const live=(a:Combatant)=>!isOutOfFight(a)&&!hasCondition(a,"dead")&&a.hp>0;
const samePair=(a:PounceOverlapLease,sourceId:string,targetId:string)=>a.sourceId===sourceId&&a.targetId===targetId;
const occupiesPair=(s:CombatState,a:Combatant,t:Combatant,anchor:Position,elevationFeet:number)=>{
  const x=canOccupySpace3D(s,a,anchor,elevationFeet,{ignoreCombatantIds:new Set([t.id])});
  const y=canOccupySpace3D(s,t,anchor,elevationFeet,{ignoreCombatantIds:new Set([a.id])});
  return x.ok&&x.grounded&&y.ok&&y.grounded;
};
const occupiesOwn=(s:CombatState,a:Combatant)=>{const v=canOccupySpace3D(s,a,a.position,combatantElevationFeet(s.map,a));return v.ok&&v.grounded;};

export function capturePrivatePounceCharge(beforeCharge:CombatState,combat:CombatState):ChargeWitness|null{
  // A host must capture the immutable authoritative pre-charge state. A
  // prone foe and an old trip in the log can NEVER authorize a new grapple.
  const actionIndex=beforeCharge.actionLog.length,logStart=beforeCharge.log.length,action=combat.actionLog[actionIndex];
  const valid=beforeCharge.status==="active"&&beforeCharge.seed===combat.seed&&beforeCharge.round===combat.round&&beforeCharge.turnIndex===combat.turnIndex&&
    beforeCharge.initiative[beforeCharge.turnIndex]?.id===action?.actorId&&action?.type==="charge"&&Boolean(action.targetId)&&
    JSON.stringify(beforeCharge.actionLog)===JSON.stringify(combat.actionLog.slice(0,actionIndex))&&
    JSON.stringify(beforeCharge.log)===JSON.stringify(combat.log.slice(0,logStart));
  return valid?{seed:combat.seed,round:combat.round,turnIndex:combat.turnIndex,actionIndex,logStart,sourceId:action!.actorId,targetId:action!.targetId!}:null;
}
export function emptyPrivatePounceGrapple(beforeCharge:CombatState,combat:CombatState):PrivatePounceGrappleEnvelope{
  return {combat:structuredClone(combat),ledger:{version:"fleshraker-pounce-grapple-v1",witness:capturePrivatePounceCharge(beforeCharge,combat),receipts:[],leases:[]}};
}

/** Consume only an actual successful P1A trip with charge/damage evidence.
 * Lock action cursor, log, RNG, both bodies and modifiers. No caller-supplied
 * dice or target override. Re-derive before committing. */
export function preparePrivatePounceGrapple(envelope:PrivatePounceGrappleEnvelope):{ok:true;plan:PounceGrapplePlan}|Failure{
  const {combat:s,ledger}=envelope;
  const witness=ledger.witness;
  if(ledger.version!=="fleshraker-pounce-grapple-v1"||!isFleshrakerTripEnabled(s)||s.status!=="active"||
    !s.interactiveRolls?.enabled||hasBlockingPendingRolls(s)||s.pendingAoo||s.pendingHellfireShield)return fail("host-or-pending");
  if(!witness||witness.seed!==s.seed||witness.round!==s.round||witness.turnIndex!==s.turnIndex)return fail("charge-witness");
  // Last non-roll action is the original charge; do not accept an old trip
  // after an unrelated action/turn, even if the victim is still prone.
  let actionIndex=s.actionLog.length-1;
  while(actionIndex>=0&&["resolve-roll","resolve-rolls-batch"].includes(s.actionLog[actionIndex]!.type))actionIndex--;
  const charge=s.actionLog[actionIndex];
  if(charge?.type!=="charge"||!charge.targetId||charge.grabIntent==="off"||s.initiative[s.turnIndex]?.id!==charge.actorId||
    actionIndex!==witness.actionIndex||charge.actorId!==witness.sourceId||charge.targetId!==witness.targetId)return fail("charge");
  const source=s.combatants.find(a=>a.id===charge.actorId),target=s.combatants.find(a=>a.id===charge.targetId);
  if(!source||!target||source.team===target.team||!source.usedFullRound||!source.usedStandard||!source.usedMove||!canAct(source)||
    !live(target)||!hasFleshrakerLeapingPounce(s,source)||!hasCondition(target,"prone")||hasCondition(source,"prone")||
    source.incorporeal||target.incorporeal||sizeDifference(target.size,source.size)>0||
    holdsForCombatant(s,source.id).length||holdsForCombatant(s,target.id).length||
    ledger.leases.some(l=>[l.sourceId,l.targetId].some(id=>id===source.id||id===target.id)))return fail("actors");
  if(hasFreedomOfMovement(target))return fail("freedom-of-movement");
  const matching=(e:CombatEvent)=>e.actorId===source.id&&e.targetId===target.id;
  // Require exact success followed by the P1A explicit adjudication notice.
  // This is a host-internal snapshot, never a client projection.
  let tripIndex=s.log.length-1;
  while(tripIndex>=witness.logStart&&!(matching(s.log[tripIndex]!)&&s.log[tripIndex]!.tag===FLESHRAKER_POUNCE_TRIP_SOURCE))tripIndex--;
  const trip=s.log[tripIndex];
  if(tripIndex<witness.logStart||!trip||trip.type!=="trip"||trip.opposed?.kind!=="trip"||trip.opposed.winner!=="actor"||
    !s.log.slice(tripIndex+1).some(e=>matching(e)&&e.tag==="fleshraker-grapple-chain-manual"))return fail("trip-witness");
  let chargeLog=s.log.length-1;
  while(chargeLog>=witness.logStart&&!(matching(s.log[chargeLog]!)&&s.log[chargeLog]!.type==="monster-ability"&&s.log[chargeLog]!.sourceAbilityId===FLESHRAKER_POUNCE_ID&&!s.log[chargeLog]!.tag))chargeLog--;
  if(chargeLog<witness.logStart||chargeLog>=tripIndex)return fail("charge-witness");
  const damage=s.log.slice(chargeLog+1,tripIndex).filter(matching);
  if(!damage.some(e=>e.type==="hit")||!damage.some(e=>e.type==="damage"&&(e.dealt??0)>0))return fail("injury-witness");
  const id=`pounce-grapple:${s.seed}:${s.round}:${s.turnIndex}:${actionIndex}:${trip.seq??tripIndex}:${source.id}:${target.id}`;
  if(ledger.receipts.some(r=>r.id===id)||ledger.leases.some(l=>samePair(l,source.id,target.id))||
    s.log.slice(tripIndex+1).some(e=>matching(e)&&e.tag==="fleshraker-pounce-private-grapple"))return fail("already-settled");
  const elevationFeet=combatantElevationFeet(s.map,source);
  // Both must be grounded on the same level, legal separate positions
  // (the original target square is a certified escape), and fit at anchor
  // ignoring only the exact pair. No implicit teleport, no third occupant.
  if(isCombatantAirborne(s.map,source)||isCombatantAirborne(s.map,target)||combatantElevationFeet(s.map,target)!==elevationFeet||
    eqPos(source.position,target.position)||!canCombatantMeleeReach(s,source,target,source.reachFeet)||
    !occupiesOwn(s,source)||!occupiesOwn(s,target)||!occupiesPair(s,source,target,source.position,elevationFeet))return fail("geometry");
  return {ok:true,plan:{version:"fleshraker-pounce-grapple-plan-v1",id,sourceId:source.id,targetId:target.id,
    anchor:{...source.position},targetPreviousPosition:{...target.position},elevationFeet,sourceSize:source.size,targetSize:target.size,
    ...(currentForm(source)?{sourceFormIdentity:currentForm(source)}:{}),...(currentForm(target)?{targetFormIdentity:currentForm(target)}:{}),
    round:s.round,turnIndex:s.turnIndex,actionCount:s.actionLog.length,logCount:s.log.length,rngState:s.rngState,
    sourceBonus:grappleModifier(source),targetBonus:grappleModifier(target)}};
}

/** Direct private execution is AI vs AI only. Human P3 uses a
 * separate canonical continuation in the local adapter, not this resolver.
 * No public ingress or CombatState mutation. */
export function settlePrivateAiPounceGrapple(envelope:PrivatePounceGrappleEnvelope,plan:PounceGrapplePlan):{ok:true;next:PrivatePounceGrappleEnvelope;receipt:PounceGrappleReceipt}|Failure{
  const prepared=preparePrivatePounceGrapple(envelope);
  if(!prepared.ok)return prepared;
  if(pouncePlanIdentity(prepared.plan,true)!==pouncePlanIdentity(plan,true))return fail("stale-plan");
  const s=envelope.combat;
  const src=s.combatants.find(a=>a.id===plan.sourceId)!,dst=s.combatants.find(a=>a.id===plan.targetId)!;
  if(resolveRollControllerForCombatant(src,s.interactiveRolls!)!=="ai"||resolveRollControllerForCombatant(dst,s.interactiveRolls!)!=="ai")return fail("p3-required");
  const next=structuredClone(envelope),combat=next.combat;
  const rng=restoreRng(combat.rngState),check=resolveOpposedCheck(rng,"grapple",plan.sourceBonus,plan.targetBonus);
  combat.rngState=rng.state();
  const receipt=commitCanonicalPounceGrapple(combat,next.ledger,plan,check);
  return {ok:true,next,receipt};
}

/** Internal canonical settlement. Receives the already resolved opposed
 * summary only from the approved AI/P3 runtime. Never expose as an action. */
export function commitCanonicalPounceGrapple(combat:CombatState,ledger:PounceGrappleLedger,plan:PounceGrapplePlan,check:OpposedCheckSummary):PounceGrappleReceipt{
  if(check.kind!=="grapple"||check.actorBonus!==plan.sourceBonus||check.targetBonus!==plan.targetBonus||
    ledger.receipts.some(r=>r.id===plan.id))throw Error("Recibo de Agarrar do Bote inválido.");
  const source=combat.combatants.find(a=>a.id===plan.sourceId)!,target=combat.combatants.find(a=>a.id===plan.targetId)!;
  target.position={...plan.anchor};
  let receipt:PounceGrappleReceipt;
  if(check.winner==="actor"){
    let seq=combat.nextHoldSeq??(combat.holds?.length??0)+1;
    while(combat.holds?.some(h=>h.id===`hold-${seq}`))seq++;
    combat.nextHoldSeq=seq+1;
    const hold:Hold={id:`hold-${seq}`,grapplerId:source.id,targetId:target.id,mode:"normal",sourceAbilityId:FLESHRAKER_POUNCE_ID,
      initiatingAttackId:"fleshraker-leaping-pounce",anchor:{...plan.anchor},escapeSquare:{...plan.targetPreviousPosition},roundStarted:combat.round,pinned:true};
    combat.holds=[...(combat.holds??[]),hold];
    syncGrappledConditions(combat);
    receipt={id:plan.id,outcome:"pinned",holdId:hold.id};
  }else{
    ledger.leases.push({version:"fleshraker-pounce-overlap-v1",id:plan.id,sourceId:source.id,targetId:target.id,anchor:{...plan.anchor},
      targetPreviousPosition:{...plan.targetPreviousPosition},elevationFeet:plan.elevationFeet,sourceSize:plan.sourceSize,targetSize:plan.targetSize,
      ...(plan.sourceFormIdentity?{sourceFormIdentity:plan.sourceFormIdentity}:{}),...(plan.targetFormIdentity?{targetFormIdentity:plan.targetFormIdentity}:{}),round:plan.round,turnIndex:plan.turnIndex});
    receipt={id:plan.id,outcome:"prone-overlap"};
  }
  ledger.receipts.push(receipt);
  const summary=formatOpposedCheck({actorName:source.name,targetName:target.name,actorRoll:check.actorRoll,actorBonus:check.actorBonus,actorTotal:check.actorTotal,
    targetRoll:check.targetRoll!,targetBonus:check.targetBonus!,targetTotal:check.targetTotal!,rerolls:check.rerolls});
  // Local authoritative log uses array offsets; never introduce a lone seq,
  // which would switch presentation into server/fog projection mode mid-turn.
  combat.log.push({type:receipt.outcome==="pinned"?"grapple-pin":"grapple-fail",tag:"fleshraker-pounce-private-grapple",
    actorId:source.id,targetId:target.id,sourceAbilityId:FLESHRAKER_POUNCE_ID,...(receipt.holdId?{holdId:receipt.holdId}:{}),
    dice:[{sides:20,value:check.actorRoll}],bonus:check.actorBonus,total:check.actorTotal,opposed:check,
    message:receipt.outcome==="pinned"?`Bote Saltador imobilizou ${target.name}. ${summary}.`:`Bote Saltador não agarrou ${target.name}; permanece caído no espaço do Fleshraker. ${summary}.`});
  if(receipt.outcome==="pinned"&&combat.fleshrakerStoryTrip&&!combat.fleshrakerPinnedRakePractice){
    combat.log.push({type:"monster-ability",actorId:source.id,targetId:target.id,sourceAbilityId:FLESHRAKER_POUNCE_ID,
      tag:"fleshraker-story-rake-manual",manualAdjudication:true,message:"Garra + Rasgar automáticos nas rodadas seguintes ainda não estão automatizados na História. Dano no agarrar permanece o dano comum."});
  }
  return receipt;
}

/** Observe an already completed, legal departure, never move a body here.
 * A still-overlapping shape/terrain change blocks further authoring until
 * the host can adjudicate it. No general movement exception is enabled. */
export function inspectPounceOverlap(s:CombatState,ledger:PounceGrappleLedger):{ok:true;leases:PounceOverlapLease[]}|Failure{
  const retain:PounceOverlapLease[]=[];
  for(const lease of ledger.leases){
    const source=s.combatants.find(a=>a.id===lease.sourceId),target=s.combatants.find(a=>a.id===lease.targetId);
    if(s.status!=="active")continue;
    if(!source||!target)return fail("missing-overlap-actor");
    if(hasCondition(source,"dead")||source.hp<=-10||hasCondition(target,"dead")||target.hp<=-10)continue;
    if(!eqPos(source.position,target.position)){
      if(!occupiesOwn(s,source)||!occupiesOwn(s,target))return fail("illegal-separation");
      continue;
    }
    if(!eqPos(source.position,lease.anchor)||source.size!==lease.sourceSize||target.size!==lease.targetSize||
      currentForm(source)!==lease.sourceFormIdentity||currentForm(target)!==lease.targetFormIdentity||isCombatantAirborne(s.map,source)||isCombatantAirborne(s.map,target)||
      combatantElevationFeet(s.map,source)!==lease.elevationFeet||combatantElevationFeet(s.map,target)!==lease.elevationFeet||
      !occupiesPair(s,source,target,lease.anchor,lease.elevationFeet))return fail("overlap-adjudication-required");
    retain.push(lease);
  }
  return {ok:true,leases:retain};
}
export function reconcilePrivatePounceOverlap(envelope:PrivatePounceGrappleEnvelope):{ok:true;next:PrivatePounceGrappleEnvelope}|Failure{
  const inspected=inspectPounceOverlap(envelope.combat,envelope.ledger);
  if(!inspected.ok)return inspected;
  return {ok:true,next:{combat:structuredClone(envelope.combat),ledger:{...structuredClone(envelope.ledger),leases:structuredClone(inspected.leases)}}};
}
