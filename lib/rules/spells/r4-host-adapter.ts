/**
 * R4-B1: host-only preparation boundary. This file has NO dispatcher/registry
 * consumer yet. Neither these objects nor the pure planner are authorizations
 * to cast. Caller must be authenticated owner/GM and own authoritative state,
 * revision, prepared source and P3 commit. Unknown geometry/metadata fail closed.
 */
import type { Combatant, CombatState, Condition, Position } from "../types";
import { canAct, hasCondition, isImmuneToStun } from "../conditions";
import { hasBlockingPendingRolls,hasPendingCombatResolution } from "../interactive-rolls/core";
import { inBounds, keyOf, neighbors } from "../grid";
import { footprintCells, hasCombatLineOfEffect } from "../terrain";
import { effectiveSpellResistance } from "./p1b-rules";
import { hasDeathWardProtection, hasFreedomOfMovement, hasSpellImmunityAgainst } from "./p1a-rules";
import { isCellSuppressedByAntimagic, isCombatantSilenced, isImmuneToMindAffecting } from "./p2-rules";
import {
  deepFreeze, planDivineWordCast, projectDivineWordProposalForAudience,
  type CastingSourceInput, type CreatureSubtype, type CreatureType,
  type DeityAffiliationInput, type DivineWordCasterInput, type DivineWordProposal,
  type DivineWordSpellId, type DivineWordTargetInput, type PlanarContextInput,
  type TargetImmunitiesInput, type TargetPerceptionInput,
} from "./r4-divine-words";

const radius = 40;
const types = new Set<CreatureType>(["aberration","animal","construct","dragon","elemental","fey","giant","humanoid","magical-beast","monstrous-humanoid","ooze","outsider","plant","undead","vermin"]);
const sealed = new WeakSet<object>();
export interface R4HostCreatureFacts {
  /** These are authoritative host/campaign facts, not values in a player action. */
  creatureType?: CreatureType;
  alignment?: Combatant["alignment"];
  hitDice?: number;
  subtypes?: readonly CreatureSubtype[];
  homePlaneId?: string;
  isExtraplanar?: boolean;
  canHearNaturally?: boolean;
  canSpeakNaturally?: boolean;
  immunities?: TargetImmunitiesInput;
  willSaveBonus?: number;
  perception?: TargetPerceptionInput;
}
export interface R4VerifiedHostContext {
  /** Frozen by future authorized casting ingress, including domain adjustments. */
  actorId: string;
  preparedEntryId: string;
  proposalId: string;
  stateRevision: number;
  spellId: DivineWordSpellId;
  source: CastingSourceInput;
  deity: DeityAffiliationInput;
  casterLevel: number;
  spellSaveDc: number;
  srPenetrationBonus: number;
  plane: PlanarContextInput;
  creatureFacts: Readonly<Record<string, R4HostCreatureFacts>>;
}
export type R4HostPlan =
  | { kind: "manual"; reason: string; public: R4NeutralStatus }
  | { kind: "verbal-gate"; percentFailure: 20; dice: "d100"; noPreRoll: true; public: R4NeutralStatus }
  | { kind: "proposal"; proposal: DivineWordProposal; stateRevision: number; preparedEntryId: string; public: R4NeutralStatus };
type R4NeutralStatus = { status: "host-managed"; messagePt: string };
const neutral: R4NeutralStatus = Object.freeze({status:"host-managed",messagePt:"A conjuração será validada pelo Mestre."});
function manual(reason: string): R4HostPlan { return {kind:"manual",reason,public:neutral}; }
/** Internal only. WeakSet detects accidental plain-object use, NOT an auth boundary.
 * Do not call from a request body. Clone and freeze prevents drift through aliases.
 */
export function confirmR4HostContext(input: R4VerifiedHostContext): Readonly<R4VerifiedHostContext> {
  const ctx=deepFreeze(structuredClone(input));
  sealed.add(ctx);
  return ctx;
}

/** Flat grid spread, with alternating diagonals and barriers. Do not reuse
 * movement cost/path occupancy: allies/enemies do not obstruct magic spreads.
 * Vertical, transparent/vision wall variants and non-unit centers deliberately
 * require future geometry adjudication, not approximation.
 */
export function flatR4SpreadDistances(state: CombatState, caster: Combatant): ReadonlyMap<string,number> | null {
  const map=state.map;
  if(map.terrainLayout || map.ceilingFeet!==undefined || map.transparentWalls?.length || map.visionWalls?.length ||
     caster.size!=="medium" && caster.size!=="small" || state.combatants.some(c=>Boolean(c.flight && c.flight.elevationFeet !== 0))) return null;
  if(!inBounds(caster.position,map) || map.walls.includes(keyOf(caster.position))) return null;
  const walls=new Set(map.walls);
  const queue:[Position,number,number][]=[[caster.position,0,0]];
  const best=new Map<string,number>(), cellBest=new Map<string,number>();
  while(queue.length){
    const [pos,feet,parity]=queue.shift()!;
    const k=keyOf(pos)+":"+parity;
    if(feet>radius || feet>=(best.get(k)??Infinity)) continue;
    best.set(k,feet);
    const cell=keyOf(pos); cellBest.set(cell,Math.min(feet,cellBest.get(cell)??Infinity));
    for(const n of neighbors(pos,map)){
      if(walls.has(keyOf(n))) continue;
      const diagonal=n.x!==pos.x && n.y!==pos.y;
      // No cutting through either blocked corner. A spread can route around the barrier.
      if(diagonal && (walls.has(keyOf({x:n.x,y:pos.y})) || walls.has(keyOf({x:pos.x,y:n.y})))) continue;
      if(!hasCombatLineOfEffect(state,pos,n)) continue;
      const next=feet+(diagonal && parity===1?10:5);
      if(next<=radius) queue.push([n,next,diagonal?1-parity:parity]);
    }
  }
  return cellBest;
}
function actualCreatureType(c: Combatant): CreatureType | undefined {
  if(c.undead) return "undead";
  if(c.construct) return "construct";
  const clean=c.creatureType?.split("(")[0]?.trim().toLowerCase().replaceAll(" ","-") as CreatureType|undefined;
  return clean && types.has(clean)?clean:undefined;
}
function immune(c: Combatant, facts: R4HostCreatureFacts): TargetImmunitiesInput {
  return {
    ...facts.immunities,
    ...(c.blindnessImmune?{immuneToBlindness:true}:{}),
    ...(isImmuneToStun(c).immune?{immuneToStun:true}:{}),
    ...(hasFreedomOfMovement(c)?{freedomOfMovement:true}:{}),
    ...(hasDeathWardProtection(c).active?{hasDeathWard:true}:{}),
    ...(isImmuneToMindAffecting(c)?{immuneToMindAffecting:true}:{}),
    ...((c.activeEffects??[]).some(e=>e.effectSpecId==="spell:haste")?{hasHaste:true}:{}),
    ...(c.incorporeal?{hasStrengthScore:false}:{}),
  };
}
function targetInput(state:CombatState,c:Combatant,caster:Combatant,facts:R4HostCreatureFacts,distance:number,spellId:DivineWordSpellId): DivineWordTargetInput {
  const sr=effectiveSpellResistance(c);
  return {
    actorId:c.id,labelPt:c.name,team:c.team,isAllyOfCaster:c.team===caster.team,isCasterSelf:c.id===caster.id,
    distanceFeet:distance,hasLineOfEffect:true,alignment:c.alignment??facts.alignment,hitDice:c.hitDiceCount??facts.hitDice,
    creatureType:actualCreatureType(c)??facts.creatureType,
    subtypes:[...new Set([...(facts.subtypes??[]),...(c.incorporeal?["incorporeal"]:[]),...(c.swarm?["swarm"]:[])])],
    homePlaneId:facts.homePlaneId,isExtraplanar:facts.isExtraplanar,
    canHear:hasCondition(c,"deafened")?false:facts.canHearNaturally??"unknown",
    isDeafened:hasCondition(c,"deafened"),inSilenceZone:isCombatantSilenced(state,c),
    spellResistance:hasSpellImmunityAgainst(c,spellId)?{kind:"spell-immunity",reasonPt:"Imunidade à magia ativa"}:sr>0?{kind:"value",value:sr}:{kind:"none"},
    willSaveBonus:facts.willSaveBonus, immunities:immune(c,facts),
    perception:facts.perception??{knownToCaster:false},
  };
}
/**
 * Prepare no effects and enqueue no rolls. This is not cast execution;
 * unsupported cases return manual, and neither resource nor state is mutated.
 */
export function planConfirmedR4HostCast(state: CombatState, ctx: Readonly<R4VerifiedHostContext>, options?: {hypotheticalVerbalSuccess:true}): R4HostPlan {
  if(!sealed.has(ctx)) return manual("unconfirmed-host-context");
  const actor=state.combatants.find(c=>c.id===ctx.actorId);
  if(!actor||state.status!=="active"||state.initiative[state.turnIndex]?.id!==actor.id||!canAct(actor)||
    actor.usedStandard||actor.usedFullRound||actor.pendingSpellCast||hasPendingCombatResolution(state)||hasBlockingPendingRolls(state)) return manual("illegal-action-state");
  const entry=actor.preparedEntries?.find(e=>e.entryId===ctx.preparedEntryId);
  const prog=actor.casterProgressions?.find(p=>p.listId===entry?.progressionId);
  if(!entry||entry.spellId!==ctx.spellId||entry.spent||entry.circle!==7||entry.preparedMetamagic||entry.viaAnyspell||
    !prog||prog.listId!=="cleric"||prog.caster!=="divine"||prog.casting!=="prepared"||prog.maxUnlockedCircle<7||
    (ctx.source.kind!=="cleric-list"&&ctx.source.kind!=="cleric-domain")||
    (entry.domainRestricted!==(ctx.source.kind==="cleric-domain"))||
    (entry.domainRestricted&&entry.nativeDomainCircle!==7&&!(entry.nativeDomainCircle===undefined&&ctx.source.domainGrantVerifiedByHost===true))||
    (ctx.source.kind==="cleric-list"&&ctx.source.listOrDomainId!=="cleric")) return manual("unverified-prepared-source");
  // reference entries remain non-executable; host preview does not promote them.
  if(!Number.isFinite(ctx.casterLevel)||ctx.casterLevel<=0||!Number.isFinite(ctx.spellSaveDc)||
    !Number.isFinite(ctx.srPenetrationBonus)||!Number.isSafeInteger(ctx.stateRevision)||ctx.stateRevision<0) return manual("invalid-host-cast-values");
  if((ctx.deity.status==="worships-deity"&&actor.deityId!==ctx.deity.deityId)||(ctx.deity.status==="no-deity"&&actor.deityId&&actor.deityId!=="cause")) return manual("deity-mismatch");
  if(isCombatantSilenced(state,actor)||isCellSuppressedByAntimagic(state,actor.position)) return manual("verbal-or-antimagic-block");
  const distances=flatR4SpreadDistances(state,actor);
  if(!distances) return manual("geometry-not-modeled");
  const targets: DivineWordTargetInput[]=[];
  for(const c of state.combatants){
    if(c.hp<=-10||hasCondition(c,"dead")) continue;
    const distance=c.id===actor.id?0:Math.min(...footprintCells(c.position,c.size).map(p=>distances.get(keyOf(p))??Infinity));
    if(distance>radius) continue;
    // Metadata completeness or antimagic membership are host-only adjudication.
    const facts=ctx.creatureFacts[c.id];
    if(!facts||!facts.subtypes||!facts.homePlaneId||facts.isExtraplanar===undefined) return manual("missing-creature-facts");
    if(facts.creatureType&&actualCreatureType(c)&&facts.creatureType!==actualCreatureType(c)) return manual("creature-type-mismatch");
    if(facts.alignment&&c.alignment&&facts.alignment!==c.alignment||facts.hitDice!==undefined&&c.hitDiceCount!==undefined&&facts.hitDice!==c.hitDiceCount)return manual("creature-alignment-or-hd-mismatch");
    if(c.id===actor.id&&facts.homePlaneId!==ctx.plane.casterHomePlaneId) return manual("caster-plane-mismatch");
    if(footprintCells(c.position,c.size).some(p=>isCellSuppressedByAntimagic(state,p))) return manual("antimagic-target-not-modeled");
    targets.push(targetInput(state,c,actor,facts,distance,ctx.spellId));
  }
  const own=targets.find(t=>t.actorId===actor.id);
  if(!own) return manual("missing-caster-facts");
  const casterDeaf=hasCondition(actor,"deafened")||ctx.creatureFacts[actor.id]?.canHearNaturally===false;
  const caster:DivineWordCasterInput={
    actorId:actor.id,labelPt:actor.name,team:actor.team,alignment:actor.alignment,deity:ctx.deity,
    effectiveCasterLevel:ctx.casterLevel,effectiveSpellLevel:7,spellSaveDc:ctx.spellSaveDc,
    srPenetrationBonus:ctx.srPenetrationBonus, canSpeak:ctx.creatureFacts[actor.id]?.canSpeakNaturally??"unknown",inSilenceZone:false,
    hitDice:own.hitDice,creatureType:own.creatureType,subtypes:own.subtypes,canHear:own.canHear,isDeafened:own.isDeafened,
    ...(options?.hypotheticalVerbalSuccess?{verbalDeafnessGateResolved:true}:{}),
    spellResistance:own.spellResistance,immunities:own.immunities,willSaveBonus:own.willSaveBonus,
  };
  const proposal=planDivineWordCast({authority:"host-authoritative",proposalId:ctx.proposalId,spellId:ctx.spellId,
    castingSource:{...ctx.source,casterMaxSpellCircle:prog.maxUnlockedCircle},caster,planarContext:ctx.plane,targets});
  if(!options?.hypotheticalVerbalSuccess&&casterDeaf&&proposal.issues.some(i=>i.code==="verbal-deafness-check-pending")&&proposal.issues.every(i=>i.severity==="info"||i.code==="verbal-deafness-check-pending")) return {kind:"verbal-gate",percentFailure:20,dice:"d100",noPreRoll:true,public:neutral};
  return {kind:"proposal",proposal,stateRevision:ctx.stateRevision,preparedEntryId:entry.entryId,public:neutral};
}
/** Neutral pre-commit status deliberately identical for hidden target/manual/empty.
 * The player must never receive the raw proposal, phase counts or issue reasons.
 */
export function projectR4HostPlanForPlayer(plan:R4HostPlan){void plan;return neutral;}

/** Exact existing condition IDs for future canonical settlement; no synthetic
 * death, weakened/slow or confusion runtime, and no unsupported banishment.
 */
export const R4_EXISTING_CONDITION_IDS: Readonly<Partial<Record<string,readonly Condition[]>>> = Object.freeze({
  deafened:["deafened"],blinded:["blinded"],dazed:["dazed"],stunned:["stunned"],paralyzed:["paralyzed","helpless"],
});
/** Explicit metadata only; caller must use future P3 authoritative phases.
 * No player values, RNG calls, outcomes, commitments, or state changes here.
 */
export function r4HostRuntimeGaps(plan:R4HostPlan): readonly string[] {
  if(plan.kind!=="proposal") return [plan.kind==="manual"?plan.reason:"verbal-host-adjudication"];
  const gaps = new Set<string>();
  if(plan.proposal.status!=="ready-for-resolution") gaps.add("pure-planner-not-ready");
  for(const target of plan.proposal.targets){
    if(target.spellResistance.status==="auto-resisted-spell-immunity")continue;
    if(target.banishment.status==="applicable"||target.banishment.status==="requires-adjudication") gaps.add("planar-banishment-unmodeled");
    for(const e of target.mainEffects){
      if(e.status==="requires-adjudication"||e.status==="applicable"&&!R4_EXISTING_CONDITION_IDS[e.kind]) gaps.add("effect:"+e.kind);
    }
  }
  return [...gaps].sort();
}
export function r4HostContinuationMetadata(plan:R4HostPlan){
  if(plan.kind!=="proposal"||r4HostRuntimeGaps(plan).length)return null;
  return deepFreeze({kind:"r4-divine-word-plan" as const,executable:false as const,phase:"spell-resistance-first" as const,
    proposalId:plan.proposal.proposalId,fingerprint:plan.proposal.replayFingerprint,stateRevision:plan.stateRevision,
    preparedEntryId:plan.preparedEntryId,after:["conditional-banishment-will","variable-duration","atomic-settlement"] as const});
}
/** Only for host diagnostic, never a player projection. */
export function r4HostDiagnostic(plan:R4HostPlan){
  return plan.kind==="proposal"?projectDivineWordProposalForAudience(plan.proposal,"gm-host"):plan.kind;
}
