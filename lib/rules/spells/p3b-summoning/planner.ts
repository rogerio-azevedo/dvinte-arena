/** Pure summon lifecycle and exact selection/placement proposal. No runtime
 * creature, spell registration, RNG, XP, loot or global character mutation. */
import { getMonster, isArenaMonsterId } from "@/lib/data/srd/monsters";
import { distanceFeet, inBounds, keyOf } from "@/lib/rules/grid";
import { footprintCells } from "@/lib/rules/terrain";
import type { Position } from "@/lib/rules/types";
import { SUMMON_OPTIONS,spellTier,type Alignment,type Descriptor,type SummonSpellId,type SummonOption,type Tier } from "./catalog";

type Count="one"|"d3"|"d4+1";
interface HostStart {
  actionId:string; encounterId:string; actorId:string; controllerId:string;
  /** Host-reserved opaque UUIDv4 persisted once, never encoded source IDs or user input. */
  actorIdNamespace:string;
  expectedRevision:number; spellId:SummonSpellId; optionKey:string; optionTier:Tier;
  count:Count; casterLevel:number; casterTurn:number; spellSource:"cleric"|"druid"|"ranger"|"bard"|"sorcerer"|"wizard"|"blackguard"|"domain:animal"|"domain:law"|"domain:chaos"|"domain:good"|"domain:evil";
  casterAlignment?:Alignment; deityAlignment?:Alignment; divineNoDeity?:boolean;
  /** Caller resolved and authorized exact owned slot/components/school/turn. */
  sourceAuthorized:boolean; componentsAvailable:boolean; canConcentrate:boolean;
  /** Opt-in flag set only when the host commits to applying SRD Celestial/Fiendish templates. */
  allowVerifiedTemplates?:boolean;
}
interface HostBinding {
  /** Verified current persisted row under the host CAS; not user input. */
  expectedRevision:number; currentRevision:number; currentLifecycleFingerprint:string;
}
interface HostCompletion extends HostBinding {
  actionId:string; encounterId:string; actorId:string; casterTurn:number;
  uninterrupted:boolean; concentrationSucceeded:boolean;
  /** Host-provided current flat grid snapshot / target-cell observations. */
  casterPosition:Position; width:number; height:number; knownCells:readonly string[];
  blockedCells:readonly string[]; occupiedCells:readonly string[]; lineOfEffectCells:readonly string[];
  aquaticCells:readonly string[]; environmentVerified:boolean; flatGeometryVerified:boolean;
  /** Only supported single-cell flat caster and target footprints, from host geometry. */
  casterSingleCellGrounded:boolean; placementSupported:boolean;
  positions:readonly Position[];
  /** Exact canonical die result, recorded only in host context after casting. */
  countDie?:number;
}
const confirmedStart=new WeakSet<object>(),confirmedCompletion=new WeakSet<object>(),confirmedPlan=new WeakSet<object>(),confirmedDespawn=new WeakSet<object>(),confirmedTransition=new WeakSet<object>();
function freeze<T>(v:T):T{if(v&&typeof v==="object"&&!Object.isFrozen(v)){Object.freeze(v);for(const x of Object.values(v))freeze(x);}return v;}
/** Internal only. These factories are not authorization: ingress must construct
 * from host data. JSON roundtrip/plain user input cannot impersonate a seal. */
export function confirmSummonStart(input:HostStart):Readonly<HostStart>{const x=freeze(structuredClone(input));confirmedStart.add(x);return x;}
export function confirmSummonCompletion(input:HostCompletion):Readonly<HostCompletion>{const x=freeze(structuredClone(input));confirmedCompletion.add(x);return x;}

type Neutral={status:"host-managed";messagePt:string};
const neutral:Neutral=Object.freeze({status:"host-managed",messagePt:"A invocação aguarda validação."});
type Blocked={kind:"manual"|"blocked";reason:string;public:Neutral};
function no(kind:Blocked["kind"],reason:string):Blocked{return {kind,reason,public:neutral};}
function opposes(a:Alignment,d:Descriptor){return (d==="good"&&a.endsWith("M"))||(d==="evil"&&a.endsWith("B"))||(d==="law"&&a.startsWith("C"))||(d==="chaos"&&a.startsWith("L"));}
export interface CastingPlan {
  kind:"casting";executable:false;actionId:string;encounterId:string;actorId:string;controllerId:string;actorIdNamespace:string;
  revisionAtStart:number; spellId:SummonSpellId;option:Readonly<SummonOption>;count:Count;casterLevel:number;
  startedCasterTurn:number;completionCasterTurn:number;rangeFeet:number;public:Neutral;
  requiresExactSlotAndFullRoundCommit:true; durationStartsOnCompletion:true;
  allowVerifiedTemplates?:true;
}
export interface SummonProposalActor {
  /** Identifier purely proposed, not combatants; independent temporary entity, no global counterpart. */
  id:string;sourceMonsterId:string;ownerActorId:string;controllerId:string;position:Position;
  alignment:Alignment; expiresBeforeCasterTurn:number;
  appliedTemplate?:SummonOption["template"];
  actsImmediatelyOnCasterTurn:true; initiativePolicy:"act-on-caster-turn-not-extra-roll";
  defaultBehavior:"attack-enemies"; directsOtherActionsOnlyIfCanCommunicate:true;
  temporary:true; companion:false; awardsXP:false; dropsLoot:false; persistentInventory:false;
  cannotSummon:true; cannotTeleportOrPlanarTravel:true;
}
export interface CompletedPlan {
  kind:"completed";executable:false;actionId:string;encounterId:string;actorId:string;
  expiresBeforeCasterTurn:number;actors:readonly SummonProposalActor[];despawnedActorIds:readonly string[];public:Neutral;
}
export type SummonLifecycle=CastingPlan|CompletedPlan|{kind:"interrupted";actionId:string;encounterId:string;actorId:string;public:Neutral}|{kind:"expired";actionId:string;encounterId:string;actorId:string;despawnedActorIds:readonly string[];public:Neutral};
const opaqueActorNamespace=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function planSummonStart(ctx:Readonly<HostStart>):CastingPlan|Blocked{
  if(!confirmedStart.has(ctx))return no("blocked","unconfirmed-host-source");
  const spell=spellTier(ctx.spellId);
  if(!spell||!ctx.sourceAuthorized||!ctx.componentsAvailable||!ctx.canConcentrate)return no("blocked","illegal-cast");
  if(!ctx.actionId||!ctx.encounterId||!ctx.actorId||!ctx.controllerId||!opaqueActorNamespace.test(ctx.actorIdNamespace)||!Number.isSafeInteger(ctx.expectedRevision)||ctx.expectedRevision<0||
    !Number.isSafeInteger(ctx.casterLevel)||ctx.casterLevel<1||!Number.isSafeInteger(ctx.casterTurn)||ctx.casterTurn<0)return no("blocked","invalid-cast-values");
  const list=spell.family==="monster"
    ?["cleric","sorcerer","wizard",...(spell.tier<=6?["bard"]:[]),...(spell.tier<=4?["blackguard"]:[]),...(spell.tier===9?["domain:law","domain:chaos","domain:good","domain:evil"]:[])]
    :["druid",...(spell.tier<=4?["ranger"]:[]),...([4,8].includes(spell.tier)?["domain:animal"]:[])];
  if(!list.includes(ctx.spellSource))return no("blocked","not-on-list");
  const option=SUMMON_OPTIONS.find(o=>o.family===spell.family&&o.tier===ctx.optionTier&&o.key===ctx.optionKey);
  if(!option)return no("blocked","not-in-exact-tier");
  const delta=spell.tier-option.tier;
  if((delta===0?ctx.count!=="one":delta===1?ctx.count!=="d3":delta>=2?ctx.count!=="d4+1":true))return no("blocked","quantity-not-legal");
  // SRD Blackguard list explicitly limits all four levels to evil creatures.
  if(ctx.spellSource==="blackguard"&&!option.descriptors.includes("evil"))return no("blocked","blackguard-evil-only");
  const divineAlignmentRestricted=ctx.spellSource==="cleric"||ctx.spellSource==="druid"||ctx.spellSource.startsWith("domain:");
  if(divineAlignmentRestricted){
    if(!ctx.casterAlignment||(!ctx.deityAlignment&&!ctx.divineNoDeity))return no("manual","unknown-divine-alignment");
    const alignmentDomain=ctx.spellSource.startsWith("domain:")&&ctx.spellSource!=="domain:animal"?ctx.spellSource.slice(7) as Descriptor:null;
    const matches=(a:Alignment,d:Descriptor)=>(d==="law"&&a.startsWith("L"))||(d==="chaos"&&a.startsWith("C"))||(d==="good"&&a.endsWith("B"))||(d==="evil"&&a.endsWith("M"));
    if(alignmentDomain&&(!matches(ctx.casterAlignment!,alignmentDomain)||ctx.deityAlignment&&!matches(ctx.deityAlignment,alignmentDomain)))return no("blocked","alignment-domain-mismatch");
    if(alignmentDomain&&!option.descriptors.includes(alignmentDomain))return no("blocked","alignment-domain-creature-mismatch");
    if(option.descriptors.some(d=>opposes(ctx.casterAlignment!,d)||(ctx.deityAlignment&&opposes(ctx.deityAlignment,d))))return no("blocked","opposed-descriptor");
  }
  // These entries cannot silently use the untemplated base/satyr with pipes.
  const templateAllowed=!option.template||ctx.allowVerifiedTemplates===true;
  if(!templateAllowed||option.variantManual||!option.baseMonsterId||!isArenaMonsterId(option.baseMonsterId))return no("manual","exact-monster-variant-not-implemented");
  if(ctx.spellSource==="domain:animal"&&getMonster(option.baseMonsterId).type!=="Animal")return no("blocked","animal-domain-animal-only");
  const plan:CastingPlan=freeze({kind:"casting",executable:false,actionId:ctx.actionId,encounterId:ctx.encounterId,actorId:ctx.actorId,controllerId:ctx.controllerId,actorIdNamespace:ctx.actorIdNamespace,
    revisionAtStart:ctx.expectedRevision,spellId:ctx.spellId,option,count:ctx.count,casterLevel:ctx.casterLevel,
    startedCasterTurn:ctx.casterTurn,completionCasterTurn:ctx.casterTurn+1,rangeFeet:25+5*Math.floor(ctx.casterLevel/2),public:neutral,
    requiresExactSlotAndFullRoundCommit:true,durationStartsOnCompletion:true,...(option.template&&ctx.allowVerifiedTemplates?{allowVerifiedTemplates:true as const}:{})});
  confirmedPlan.add(plan);return plan;
}
/** Canonical fingerprint for comparison with the current authoritative row.
 * Not a signature or authentication. A serialized object is never sealed simply
 * by comparing its fingerprint; persisted replay is intentionally deferred to B.
 */
export function summonLifecycleFingerprint(plan:SummonLifecycle):string{return JSON.stringify(plan);}
function seal<T extends SummonLifecycle>(plan:T):T{const frozen=freeze(plan);confirmedPlan.add(frozen);return frozen;}
function bindingMatches(plan:SummonLifecycle,ctx:Readonly<HostBinding>):boolean {
  return Number.isSafeInteger(ctx.expectedRevision)&&ctx.expectedRevision>=0&&ctx.currentRevision===ctx.expectedRevision&&
    ctx.currentLifecycleFingerprint===summonLifecycleFingerprint(plan)&&
    (plan.kind!=="casting"||ctx.currentRevision>=plan.revisionAtStart);
}
interface HostTransition extends HostBinding {
  actionId:string;encounterId:string;actorId:string;reason:"interrupted"|"expired";casterTurn:number;hostAuthorized:boolean;
}
export function confirmSummonTransition(input:HostTransition):Readonly<HostTransition>{const x=freeze(structuredClone(input));confirmedTransition.add(x);return x;}
function matchesTransition(plan:SummonLifecycle,ctx:Readonly<HostTransition>,reason:HostTransition["reason"]){
  return confirmedTransition.has(ctx)&&ctx.hostAuthorized&&ctx.reason===reason&&confirmedPlan.has(plan)&&bindingMatches(plan,ctx)&&
    plan.actionId===ctx.actionId&&plan.encounterId===ctx.encounterId&&plan.actorId===ctx.actorId;
}
function interruptConfirmed(plan:SummonLifecycle):SummonLifecycle{
  return plan.kind==="casting"?seal({kind:"interrupted",actionId:plan.actionId,encounterId:plan.encounterId,actorId:plan.actorId,public:neutral}):plan;
}
/** Future runtime must persist each transition in the exact same CAS as debit,
 * actors, and receipt. Terminal replay is from a sealed current row only. */
export function interruptSummon(plan:SummonLifecycle,ctx:Readonly<HostTransition>):SummonLifecycle|Blocked{
  if(!matchesTransition(plan,ctx,"interrupted"))return no("blocked","invalid-transition-origin");
  return interruptConfirmed(plan);
}
export function completeSummon(plan:SummonLifecycle,ctx:Readonly<HostCompletion>):SummonLifecycle|Blocked{
  if(!confirmedCompletion.has(ctx))return no("blocked","unconfirmed-host-outcome");
  if(!confirmedPlan.has(plan))return no("blocked","unconfirmed-lifecycle");
  if(plan.actionId!==ctx.actionId||plan.encounterId!==ctx.encounterId||plan.actorId!==ctx.actorId)return no("blocked","wrong-occurrence");
  if(!bindingMatches(plan,ctx))return no("blocked","stale-revision-or-lifecycle");
  // Terminal replay only of an already sealed current lifecycle. Raw JSON
  // must be reconstructed by a future authoritative persisted-row adapter.
  if(plan.kind!=="casting")return plan;
  if(!ctx.uninterrupted||!ctx.concentrationSucceeded)return interruptConfirmed(plan);
  if(ctx.casterTurn!==plan.completionCasterTurn)return no("blocked","not-completion-boundary");
  if(!ctx.environmentVerified||!ctx.flatGeometryVerified||!ctx.casterSingleCellGrounded||!ctx.placementSupported)return no("manual","unmodeled-environment");
  const id=plan.option.baseMonsterId;
  const templateAllowed=!plan.option.template||plan.allowVerifiedTemplates===true;
  if(!templateAllowed||plan.option.variantManual||!id||!isArenaMonsterId(id))return no("manual","variant-not-modeled");
  const roll=ctx.countDie;
  const count=plan.count==="one"?(roll===undefined?1:0):plan.count==="d3"?(Number.isInteger(roll)&&roll!>=1&&roll!<=3?roll!:0):(Number.isInteger(roll)&&roll!>=1&&roll!<=4?roll!+1:0);
  if(count<1||ctx.positions.length!==count)return no("blocked","invalid-canonical-count-or-placements");
  const m=getMonster(id), known=new Set(ctx.knownCells),blocked=new Set(ctx.blockedCells),occupied=new Set(ctx.occupiedCells),loe=new Set(ctx.lineOfEffectCells),water=new Set(ctx.aquaticCells);
  if(!Number.isSafeInteger(ctx.width)||ctx.width<=0||!Number.isSafeInteger(ctx.height)||ctx.height<=0||
    !Number.isInteger(ctx.casterPosition.x)||!Number.isInteger(ctx.casterPosition.y)||!inBounds(ctx.casterPosition,ctx))return no("blocked","invalid-board");
  // Single-cell geometry only; large footprints/vertical placement require canonical 3D preflight in B.
  if(!["fine","diminutive","tiny","small","medium"].includes(m.size))return no("manual","unmodeled-footprint");
  const used=new Set<string>();
  for(const pos of ctx.positions){
    if(!Number.isInteger(pos.x)||!Number.isInteger(pos.y)||distanceFeet(ctx.casterPosition,pos)>plan.rangeFeet)return no("blocked","invalid-range");
    for(const c of footprintCells(pos,m.size)){
      const key=keyOf(c);
      if(!inBounds(c,ctx)||!known.has(key)||!loe.has(key)||blocked.has(key)||occupied.has(key)||used.has(key))return no("blocked","invalid-placement");
      if((plan.option.aquaticOnly||m.aquatic)&&!water.has(key))return no("blocked","unsupported-habitat");
      used.add(key);
    }
  }
  for(const pos of ctx.positions)for(const other of ctx.positions)if(distanceFeet(pos,other)>30)return no("blocked","summons-too-far-apart");
  const expires=ctx.casterTurn+plan.casterLevel;
  const prefix=plan.actorIdNamespace.toLowerCase();
  const actors=ctx.positions.map((position,i):SummonProposalActor=>({id:"summon:"+prefix+":"+i,sourceMonsterId:id,ownerActorId:plan.actorId,controllerId:plan.controllerId,
    position:{...position},alignment:plan.option.alignment,expiresBeforeCasterTurn:expires,...(plan.option.template?{appliedTemplate:plan.option.template}:{}),actsImmediatelyOnCasterTurn:true,initiativePolicy:"act-on-caster-turn-not-extra-roll",
    defaultBehavior:"attack-enemies",directsOtherActionsOnlyIfCanCommunicate:true,temporary:true,companion:false,awardsXP:false,dropsLoot:false,persistentInventory:false,cannotSummon:true,cannotTeleportOrPlanarTravel:true}));
  return seal({kind:"completed",executable:false,actionId:plan.actionId,encounterId:plan.encounterId,actorId:plan.actorId,expiresBeforeCasterTurn:expires,actors,despawnedActorIds:[],public:neutral});
}
export function expireSummon(plan:SummonLifecycle,ctx:Readonly<HostTransition>):SummonLifecycle|Blocked{
  if(!matchesTransition(plan,ctx,"expired"))return no("blocked","invalid-transition-origin");
  if(plan.kind!=="completed"||!Number.isSafeInteger(ctx.casterTurn)||ctx.casterTurn<plan.expiresBeforeCasterTurn)return plan;
  return seal({kind:"expired",actionId:plan.actionId,encounterId:plan.encounterId,actorId:plan.actorId,despawnedActorIds:[...plan.despawnedActorIds,...plan.actors.map(a=>a.id)],public:neutral});
}
export function summonPublicPendingStatus(plan:SummonLifecycle|Blocked):Neutral{void plan;return neutral;}

interface HostDespawn extends HostBinding { actionId:string;encounterId:string;ownerActorId:string;reason:"slain"|"banished"|"dismissed"|"encounter-ended";temporaryActorId?:string;hostAuthorized:boolean }
/** Host only: death/dismissal/encounter close are authoritative facts, not player overrides. */
export function confirmSummonDespawn(input:HostDespawn):Readonly<HostDespawn>{const x=freeze(structuredClone(input));confirmedDespawn.add(x);return x;}
export function despawnSummon(plan:SummonLifecycle,ctx:Readonly<HostDespawn>):SummonLifecycle|Blocked{
  if(!confirmedDespawn.has(ctx)||!ctx.hostAuthorized||!confirmedPlan.has(plan)||!bindingMatches(plan,ctx)||plan.actionId!==ctx.actionId||plan.encounterId!==ctx.encounterId||plan.actorId!==ctx.ownerActorId)return no("blocked","invalid-despawn-origin");
  if(plan.kind!=="completed")return plan;
  const remove=ctx.reason==="slain"||ctx.reason==="banished"?plan.actors.filter(a=>a.id===ctx.temporaryActorId):plan.actors;
  if(!remove.length){if(ctx.temporaryActorId&&plan.despawnedActorIds.includes(ctx.temporaryActorId))return plan;return no("blocked","unknown-temporary-actor");}
  const ids=new Set(remove.map(a=>a.id)),remaining=plan.actors.filter(a=>!ids.has(a.id));
  const gone=[...plan.despawnedActorIds,...ids];
  if(!remaining.length)return seal({kind:"expired",actionId:plan.actionId,encounterId:plan.encounterId,actorId:plan.actorId,despawnedActorIds:gone,public:neutral});
  return seal({...plan,actors:remaining,despawnedActorIds:gone});
}
