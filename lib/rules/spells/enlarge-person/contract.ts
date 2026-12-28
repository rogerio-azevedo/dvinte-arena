import { effectiveDomains } from "@/lib/game/multiclass";
import { effectiveAbilityScoreFast } from "../../ability-breakdown";
import { hasCondition } from "../../conditions";
import { activeNegativeLevels } from "../p1b-rules";
import { hasBlockingPendingRolls,hasPendingCombatResolution } from "../../interactive-rolls/core";
import { canOccupySpace3D,hasAntimagicSuppressionAt } from "../../flight";
import { hasCombatantLineOfEffect,combatDistanceFeet,combatantElevationFeet,isCombatantAirborne,footprintCells } from "../../terrain";
import { findValidTransformationAnchor } from "../../transformation";
import { naturalReachForTallSize,nextLargerSize } from "../p1a-rules";
import type { CharacterBuild,CombatState,Position,Size } from "../../types";

/**
 * Isolated initial Mesa contract for Ramza's Strength-domain C1 Enlarge Person.
 * Not an action/registry entry: host must own source, consent, exact slot,
 * interruption/concentration/RM evidence, canonical time, CAS and application.
 * Never use client-supplied claims as proofs.
 */
export interface EnlargePersonRequest {
  casterId:string;
  targetId:string;
  preparedEntryId:string;
  sourceBuild:CharacterBuild;
  targetWillingVerifiedByHost:boolean;
}
export interface EnlargePersonCheckpoint {
  readonly version:"enlarge-person-v1";
  readonly casterId:string;
  readonly targetId:string;
  readonly entryId:string;
  readonly preparedCircle:1;
  readonly casterLevel:number;
  readonly startedRound:number;
}
export interface EnlargePersonPlan {
  readonly casterId:string;
  readonly targetId:string;
  readonly entryId:string;
  readonly applyAt:Position;
  readonly previousSize:Size;
  readonly newSize:Size;
  readonly previousReachFeet:number;
  readonly newReachFeet:number;
  readonly abilitySizeModifiers:{str:2;dex:-2};
  readonly durationRounds:number;
  readonly durationSeconds:number;
  readonly bonusHpGranted:0;
}
type Rejection={ok:false;reason:"host"|"source"|"slot"|"ability"|"target"|"consent"|"range"|"space"|"magic"|"other-growth"|"continuation"};
type Ready<T>={ok:true;value:T}|Rejection;
const deny=(reason:Rejection["reason"]):Rejection=>({ok:false,reason});

export function planEnlargePersonGeometry(state:CombatState,request:Pick<EnlargePersonRequest,"casterId"|"targetId"|"preparedEntryId"|"targetWillingVerifiedByHost">,cl:number):Ready<EnlargePersonPlan> {
  const caster=state.combatants.find(c=>c.id===request.casterId);
  const target=state.combatants.find(c=>c.id===request.targetId);
  if(!caster||!target||target.team!==caster.team||target.hp<=0||target.undead||target.construct||
    hasCondition(target,"dead")||!/^humanoid(?:\s*\(|\s*$)/i.test(target.creatureType?.trim()??"")||
    (target.size!=="small"&&target.size!=="medium")||isCombatantAirborne(state.map,target))return deny("target");
  // Explicit willing consent or own body, never infer other player's consent from team.
  if(caster.id!==target.id&&!request.targetWillingVerifiedByHost)return deny("consent");
  if(target.activeTransformation||target.activeEffects?.some(e=>e.sizeGrowthSnapshot))return deny("other-growth");
  if(hasAntimagicSuppressionAt(state,caster)||hasAntimagicSuppressionAt(state,target))return deny("magic");
  if(!Number.isSafeInteger(cl)||cl<1)return deny("source");
  // Existing source SRD for Enlarge Person is Close, not touch.
  const range=25+5*Math.floor(cl/2);
  if(combatDistanceFeet(state,caster,target)>range||!hasCombatantLineOfEffect(state,caster,target))return deny("range");
  const size=nextLargerSize(target.size);
  if(!size)return deny("space");
  const anchor=findValidTransformationAnchor(state,target,size,target.position);
  if(!anchor||!footprintCells(anchor,size).some(p=>p.x===target.position.x&&p.y===target.position.y))return deny("space");
  const volume=canOccupySpace3D(state,{id:target.id,size},anchor,combatantElevationFeet(state.map,target));
  if(!volume.ok||!volume.grounded)return deny("space");
  return {ok:true,value:{casterId:caster.id,targetId:target.id,entryId:request.preparedEntryId,
    applyAt:{...anchor},previousSize:target.size,newSize:size,previousReachFeet:target.reachFeet,
    newReachFeet:Math.max(target.reachFeet,naturalReachForTallSize(size)),abilitySizeModifiers:{str:2,dex:-2},
    durationRounds:cl*10,durationSeconds:cl*60,bonusHpGranted:0}};
}

function geometry(state:CombatState,request:EnlargePersonRequest):Ready<EnlargePersonPlan> {
  const caster=state.combatants.find(c=>c.id===request.casterId);
  const rawCl=caster?.casterProgressions?.find(p=>p.listId==="cleric")?.casterLevel;
  if(!caster||!rawCl||!Number.isSafeInteger(rawCl)||rawCl<1)return deny("source");
  return planEnlargePersonGeometry(state,request,Math.max(1,rawCl-activeNegativeLevels(caster)));
}

function validateSource(state:CombatState,request:EnlargePersonRequest,spent:boolean):Ready<number>{
  if(state.status!=="active"||state.endPolicy!=="manual-gm"||!state.interactiveRolls?.enabled||
    state.initiative[state.turnIndex]?.id!==request.casterId)return deny("host");
  const caster=state.combatants.find(c=>c.id===request.casterId);
  if(!caster||hasCondition(caster,"dead")||caster.hp<=0||request.sourceBuild.id!==caster.id||
    request.sourceBuild.ownerId!==caster.ownerId||!effectiveDomains(request.sourceBuild).includes("domain:strength"))return deny("source");
  const progression=caster.casterProgressions?.find(p=>p.listId==="cleric"&&p.caster==="divine"&&p.casting==="prepared");
  if(!progression||progression.maxUnlockedCircle<1||!Number.isSafeInteger(progression.casterLevel)||progression.casterLevel<1)return deny("source");
  const rawDomain=request.sourceBuild.grimoire?.domainPreparedSpells??{};
  const canonical=rawDomain["cleric:1"],legacy=rawDomain["1"];
  if((canonical??legacy)!=="enlarge-person"||(canonical!==undefined&&legacy!==undefined&&canonical!==legacy))return deny("source");
  const entry=caster.preparedEntries?.find(e=>e.entryId===request.preparedEntryId);
  if(!entry||entry.spellId!=="enlarge-person"||entry.progressionId!=="cleric"||!entry.domainRestricted||
    entry.circle!==1||entry.spent!==spent||entry.viaAnyspell||entry.preparedMetamagic)return deny("slot");
  if((effectiveAbilityScoreFast(caster,progression.spellAbility)??0)<11)return deny("ability");
  return {ok:true,value:Math.max(1,progression.casterLevel-activeNegativeLevels(caster))};
}

/** Pure preflight; does not mutate, consume, roll, expose an option or whitelist a spell. */
export function prepareEnlargePerson(state:CombatState,request:EnlargePersonRequest):Ready<EnlargePersonCheckpoint>{
  if(hasBlockingPendingRolls(state)||hasPendingCombatResolution(state))return deny("continuation");
  const source=validateSource(state,request,false);if(!source.ok)return source;
  const target=geometry(state,request);if(!target.ok)return target;
  return {ok:true,value:{version:"enlarge-person-v1",casterId:request.casterId,targetId:request.targetId,
    entryId:request.preparedEntryId,preparedCircle:1,casterLevel:source.value,startedRound:state.round}};
}

/** Continuation must be backed by the authoritative full-round cast and RM/
 * voluntary failure receipts. No promise of an unfinished or obstructed cast. */
export function settleEnlargePerson(state:CombatState,request:EnlargePersonRequest,checkpoint:EnlargePersonCheckpoint,
  proof:{completedUninterruptedFullRound:boolean;resistanceSatisfiedByHost:boolean;fortitudeSatisfiedByHost:boolean}):Ready<EnlargePersonPlan>{
  if(checkpoint.version!=="enlarge-person-v1"||checkpoint.casterId!==request.casterId||
    checkpoint.targetId!==request.targetId||checkpoint.entryId!==request.preparedEntryId||
    checkpoint.preparedCircle!==1||state.round!==checkpoint.startedRound+1||
    !proof.completedUninterruptedFullRound||!proof.resistanceSatisfiedByHost||!proof.fortitudeSatisfiedByHost)return deny("continuation");
  const source=validateSource(state,request,true);if(!source.ok)return source;
  if(source.value!==checkpoint.casterLevel)return deny("continuation");
  return geometry(state,request);
}

/** Shrink in the current occupied footprint, never return to casting position.
 * Future host uses this on expiry/dispel and AMF suppression. If an imported
 * invalid geometry cannot shrink safely, adjudicate explicitly, no teleport. */
export function resolveEnlargePersonShrinkAnchor(state:CombatState,targetId:string,previousSize:Size):Position|null{
 const target=state.combatants.find(c=>c.id===targetId);
 if(!target||!((target.size==="large"&&previousSize==="medium")||(target.size==="medium"&&previousSize==="small")))return null;
 const currentCells=footprintCells(target.position,target.size);
 const anchor=findValidTransformationAnchor(state,target,previousSize,target.position);
 if(!anchor||!currentCells.some(p=>p.x===anchor.x&&p.y===anchor.y))return null;
 const volume=canOccupySpace3D(state,{id:target.id,size:previousSize},anchor,combatantElevationFeet(state.map,target));
 return volume.ok?{...anchor}:null;
}
