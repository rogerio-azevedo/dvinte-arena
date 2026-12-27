/**
 * Mesa host-only prepared P3B/SNA proof and command preparation.
 * - Preserves C5 single-wolf Druid SNA I opt-in path verbatim via `engine.ts`.
 * - Adds explicit opt-in (`allowExpandedSummons`) for Summon Nature's Ally I-IX
 *   and Summon Monster I-IX (prepared, domain, Druid spontaneous conversion,
 *   Sorcerer/Bard spontaneous slots, Celestial/Fiendish SRD templates,
 *   host-authoritative 1d3/1d4+1 count roll, multi-creature anchored subturns,
 *   and voluntary SRD (D) dismissal) via the isolated `p3b-engine-adapter.ts`.
 * Current GM transaction owns authentication, locks, CAS, and idempotency.
 */
import {createHash} from "node:crypto";
import type {GmEncounterRunData,GmHeroMemberView} from "@/lib/game/gm-campaign/types";
import {buildPreparedSpellEntries,hasExplicitSpontaneousGrimoire,summarizeBuild} from "@/lib/game/build-character";
import {computeCircleSlotCapacity} from "@/lib/game/grimoire-view";
import {effectiveCasterProgressions} from "@/lib/game/multiclass";
import {getDeity} from "@/lib/data/srd/deities";
import {findCompendiumEntry} from "@/lib/data/compendium/query";
import {canonicalizeSpellId} from "@/lib/rules/spells/canonical-id";
import {isCombatantInvisible} from "@/lib/rules/vision";
import {hasBlockingPendingRolls,hasPendingCombatResolution} from "@/lib/rules/interactive-rolls/core";
import {prepareVerifiedSnaEngineStart,prepareVerifiedSnaEngineCompletion,prepareVerifiedSnaEngineSystemTransition,prepareVerifiedSnaEngineAbandonCast,prepareVerifiedSnaEngineEncounterClose,prepareVerifiedSnaEngineBoundary,applyVerifiedSnaEngineHostAction,currentActor,type ApplyActionOptions,type SnaCanonicalEngineHost} from "@/lib/rules/combat/engine";
import {SUMMON_OPTIONS,SUMMON_SPELL_IDS,spellTier,type SummonSpellId,type Tier} from "@/lib/rules/spells/p3b-summoning/catalog";
import {getSummonHostRow,validateTemporarySummonLedgerForHost} from "@/lib/rules/spells/p3b-summoning/state-reducer";
import {summonHostStateFingerprint,replayAuthoritativeSummonLifecycle,type SummonHostLocator} from "@/lib/rules/spells/p3b-summoning/host-lifecycle";
import {C3A_SPELL_ID,canonicalSnaPlacementCells,canonicalSummonPlacementCells,hasSummonPlacementCluster,verifiedSummonCompendiumDef,type LockedSummonCastRecord} from "@/lib/rules/spells/p3b-summoning/cast-transaction";
import {isSpellSourceLegalForSummon,listLegalSummonOptions,summonOptionLabelPt,type SummonSpellSource} from "@/lib/rules/spells/p3b-summoning/templates";
import {
 canCasterDismissActiveSummon,
 prepareVerifiedP3bCountRoll,
 prepareVerifiedP3bEngineCompletion,
 prepareVerifiedP3bEngineDismiss,
 prepareVerifiedP3bEngineStart,
 type P3bCanonicalEngineHost,
 type P3bEngineProposal,
} from "@/lib/rules/spells/p3b-summoning/p3b-engine-adapter";
import type {CharacterBuild,Combatant,CombatAction,CombatState} from "@/lib/rules/types";

import {prepareSummonSubturn,currentSummonSubturnActorId} from "@/lib/rules/spells/p3b-summoning/subturn-scheduler";
import {chooseVerifiedSnaAutomaticAction} from "@/lib/rules/spells/p3b-summoning/engine-pilot-ai";
import {chooseMonsterAction} from "@/lib/ai/tactics";
import {isSnaMesaWritePolicyLocked} from "./sna-pilot-write-guard";

import {
 SnaMesaStartSchema,SnaMesaCompletionSchema,SnaMesaFactsInputSchema,permitsSnaMesaPublicActionType,
 type SnaMesaOwnerPilotView,type SnaMesaGmPilotView,type SnaMesaPublicTurnView,type SnaMesaSummonSourceView,
} from "@/lib/game/gm-campaign/sna-pilot-contract";
export {SnaMesaStartSchema,SnaMesaCompletionSchema,SnaMesaFactsInputSchema} from "@/lib/game/gm-campaign/sna-pilot-contract";
export type {SnaMesaFactsInput,SnaMesaStartInput,SnaMesaCompletionInput} from "@/lib/game/gm-campaign/sna-pilot-contract";

export interface SnaMesaIdentity {campaignId:string;sessionId:string;runId:string;revision:number}
type Binding=Omit<SnaMesaIdentity,"revision"> & {encounterId:string;encounterRevisionId:string};
export interface SnaMesaAuthority {
  userId:string;role:"gm"|"player";activeMember:boolean;
  /** Server ACL, not a JWT scope or command-provided flag. */
  verifiedCampaignAccess:boolean;
  /** Current owned actor member grant/revision identity, not a bearer token.
   * Must change on revoke/relink. Active delegated leases are excluded. */
  ownerGrantRevision?:string;
  hasActiveDelegatedLease:boolean;
  activeDelegation:boolean;
}
interface CapturedSnaOrigin extends Binding {
  capturedAtRevision:number; actorId:string;ownerUserId:string;buildHash:string;
  focusInstanceId:string; focusHash:string;progressionFingerprint:string;
  entries:readonly {entryId:string;spellId:typeof C3A_SPELL_ID;circle:1;progressionId:"druid";domainRestricted:false}[];
}
interface CapturedP3bSourceEntry {
  readonly mode:"prepared"|"spontaneous-slot"|"druid-sna-conversion";
  readonly spellId:SummonSpellId;
  readonly circle:Tier;
  readonly spellSource:SummonSpellSource;
  readonly progressionId:string;
  readonly preparedEntryId?:string;
  readonly domainRestricted?:boolean;
  readonly sacrificedSpellId?:string;
}
interface CapturedP3bOrigin extends Binding {
  readonly capturedAtRevision:number;
  readonly actorId:string;
  readonly ownerUserId:string;
  readonly buildHash:string;
  readonly progressionId:string;
  readonly progressionFingerprint:string;
  readonly focusInstanceId:string;
  readonly focusItemId:string;
  readonly focusHash:string;
  readonly arcane:boolean;
  readonly sources:readonly CapturedP3bSourceEntry[];
}
export interface SnaMesaFactsV1 extends Binding {
  version:"sna-mesa-scene-v1";authoredByGmUserId:string;authoredAtRevision:number;
  allowWolfPilot:boolean;terrain:"verified-dry-flat-ground"|null;sceneFingerprint:string;
  natureDevotionActorIds:readonly string[];
  allowExpandedSummons?:boolean;
  factsFingerprint:string;
}
export interface SnaMesaPrivateRunV1 extends Binding {
  version:"sna-mesa-pilot-v1";capturedAtRevision:number;
  origins:readonly CapturedSnaOrigin[];
  expandedOrigins?:readonly CapturedP3bOrigin[];
  facts?:SnaMesaFactsV1;
  /** Runtime host reservation is separately stamped under the transaction;
   * not part of the GM facts input and never serialized to any viewer. */
}
const neutral=Object.freeze({status:"manual-required" as const,messagePt:"Conjuração indisponível para execução automática; consulte o Mestre."});
type Refused={kind:"manual";public:typeof neutral;reason:string};
const refuse=(reason:string):Refused=>({kind:"manual",public:neutral,reason});
const stableDigest=(v:unknown)=>createHash("sha256").update(JSON.stringify(v,(_key,x)=>x&&typeof x==="object"&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x)??"undefined").digest("hex");
function freeze<T>(v:T):T{if(v&&typeof v==="object"&&!Object.isFrozen(v)){Object.freeze(v);Object.values(v).forEach(freeze);}return v;}
function binding(run:GmEncounterRunData,id:SnaMesaIdentity):Binding{
 return{campaignId:id.campaignId,sessionId:id.sessionId,runId:id.runId,encounterId:run.encounterId,encounterRevisionId:run.revisionId};
}
function validIdentity(id:SnaMesaIdentity):boolean{
 return !!id?.campaignId&&!!id.sessionId&&!!id.runId&&Number.isSafeInteger(id.revision)&&id.revision>=0&&id.revision<Number.MAX_SAFE_INTEGER;
}
function sameBinding(a:Binding,b:Binding):boolean{
 return a.campaignId===b.campaignId&&a.sessionId===b.sessionId&&a.runId===b.runId&&a.encounterId===b.encounterId&&a.encounterRevisionId===b.encounterRevisionId;
}
function authorized(a:SnaMesaAuthority):boolean{return !!a.userId&&a.activeMember&&a.verifiedCampaignAccess;}
/** Conservative initial surface: explicitly blank-grid and bright, no
 * adjudicated concealed cells, fog, stealth, invisible actors, zones,
 * vertical terrain or custom visual doors/geometry. A static dry-ground
 * adjudication is required separately; textures never infer habitat. */
export function isSnaMesaPublicBrightFlatScene(run:GmEncounterRunData):boolean{
 const {combat,vision}=run;
 return combat.status==="active"&&run.mapRef?.kind==="blank"&&run.mapRef.mode==="grid"&&
  !run.customVisual&&Array.isArray(run.hiddenUnits)&&run.hiddenUnits.length===0&&!!vision&&(!vision.enabled||vision.mode==="off")&&vision.ambientLight==="bright"&&
  !vision.gmOverride?.forcedHidden?.length&&!vision.gmOverride?.forcedVisible?.length&&!Object.keys(vision.stealthedUnits??{}).length&&
  Array.isArray(vision.lightSources)&&!vision.lightSources.some(l=>l.polarity==="darkness")&&!(combat.zones?.length)&&
  !combat.combatants.some(c=>isCombatantInvisible(c)||Boolean(c.flight?.elevationFeet))&&
  !combat.map.terrainLayout&&combat.map.ceilingFeet===undefined&&!combat.map.visionWalls?.length&&!combat.map.transparentWalls?.length&&
  Number.isInteger(combat.map.width)&&Number.isInteger(combat.map.height)&&combat.map.width>0&&combat.map.height>0;
}
/** Static scene fingerprint survives ordinary turn/HP/position changes, not
 * terrain, map, ambient/perception policy or hidden-source changes. Runtime
 * re-evaluates full-public constraints on each operation. */
function sceneFingerprint(run:GmEncounterRunData,id:SnaMesaIdentity):string{
 return stableDigest({binding:binding(run,id),map:run.combat.map,mapRef:run.mapRef,mapPresetId:run.mapPresetId,customVisual:run.customVisual??null,
  vision:run.vision?{enabled:run.vision.enabled,mode:run.vision.mode,ambientLight:run.vision.ambientLight,
   gmOverride:run.vision.gmOverride,stealthedUnits:run.vision.stealthedUnits??{},lightSources:run.vision.lightSources}:null,hiddenUnits:run.hiddenUnits});
}
const buildCopy=(hero:GmHeroMemberView):CharacterBuild=>({...structuredClone(hero.build),id:hero.heroId,ownerId:hero.userId});
function ownedFocusItem(build:CharacterBuild,campaignId:string,allowedItemIds:readonly string[]){
 const validIds=new Set(allowedItemIds.filter(id=>findCompendiumEntry(id,"goods")?.id===id));
 if(!validIds.size)return null;
 // Exact identified local inventory instance only; never infer from legacy bags.
 const candidates=build.inventoryInstances?.filter(i=>i.identified===true&&validIds.has(i.itemId)&&i.quantity===1&&
  !i.boundSlot&&!i.campaignArtifact&&(!i.campaignId||i.campaignId===campaignId))??[];
 if(candidates.length!==1||build.inventoryInstances!.filter(i=>i.instanceId===candidates[0]!.instanceId).length!==1)return null;
 return candidates[0]!;
}
function ownedFocus(build:CharacterBuild,campaignId:string){
 // Druid SNA divine focus is strictly holly-and-mistletoe (never component pouch).
 return ownedFocusItem(build,campaignId,["holly-and-mistletoe"]);
}
function focusIdsForProgression(listId:string):readonly string[]{
 if(listId==="druid"||listId==="ranger")return ["holly-and-mistletoe"];
 if(listId==="cleric"||listId==="blackguard")return ["holy-symbol-wooden","holy-symbol-silver"];
 if(listId==="wizard"||listId==="sorcerer"||listId==="bard")return ["spell-component-pouch"];
 return [];
}
const ROMAN_BY_CIRCLE:readonly string[]=["","i","ii","iii","iv","v","vi","vii","viii","ix"];
function snaSpellIdForCircle(circle:number):SummonSpellId|null{
 const r=ROMAN_BY_CIRCLE[circle];
 return r?(`summon-natures-ally-${r}` as SummonSpellId):null;
}
function progressionProject(v:ReturnType<typeof effectiveCasterProgressions>[number]|NonNullable<Combatant["casterProgressions"]>[number]){
 return{listId:v.listId,caster:v.caster,casting:v.casting,spellAbility:v.spellAbility,casterLevel:v.casterLevel,effectiveTableLevel:v.effectiveTableLevel,maxUnlockedCircle:v.maxUnlockedCircle,baseSlotsPerDay:v.baseSlotsPerDay};
}
function progressionProof(build:CharacterBuild,actor:Combatant,listId:string){
 const p=effectiveCasterProgressions(build).filter(x=>x.listId===listId);
 const active=actor.casterProgressions?.filter(x=>x.listId===listId)??[];
 if(p.length!==1||active.length!==1||p[0]!.maxUnlockedCircle<1)return null;
 if(stableDigest(progressionProject(p[0]!))!==stableDigest(progressionProject(active[0]!)))return null;
 const score=summarizeBuild(build).scores[p[0]!.spellAbility];
 if(p[0]!.casting==="prepared"){
  const canonical=buildPreparedSpellEntries(build).filter(e=>e.progressionId===listId);
  const byCircle=new Map<number,{normal:number;domain:number}>();
  for(const e of canonical){
   const cur=byCircle.get(e.circle)??{normal:0,domain:0};
   if(e.domainRestricted)cur.domain+=1;else cur.normal+=1;
   byCircle.set(e.circle,cur);
  }
  const hasDomains=listId==="cleric"&&Boolean(build.domains?.length);
  for(const [circle,counts] of byCircle.entries()){
   const cap=computeCircleSlotCapacity(p[0]!,score,hasDomains,circle);
   if(!cap.abilityEligible||counts.normal>cap.normalCap||counts.domain>cap.domainCap)return null;
  }
  return{progression:p[0]!,canonical,fingerprint:stableDigest(progressionProject(p[0]!))};
 }
 // Spontaneous progression (Sorcerer/Bard): check ability eligibility for circle 1+.
 const cap1=computeCircleSlotCapacity(p[0]!,score,false,1);
 if(!cap1.abilityEligible)return null;
 return{progression:p[0]!,canonical:[] as ReturnType<typeof buildPreparedSpellEntries>,fingerprint:stableDigest(progressionProject(p[0]!))};
}
function druidProgressionProof(build:CharacterBuild,actor:Combatant){
 const proof=progressionProof(build,actor,"druid");
 if(!proof||proof.progression.caster!=="divine"||proof.progression.casting!=="prepared")return null;
 return{canonical:proof.canonical,fingerprint:proof.fingerprint};
}
function exactSnaEntry(e:NonNullable<Combatant["preparedEntries"]>[number]):boolean{
 return e.spellId===C3A_SPELL_ID&&e.circle===1&&e.progressionId==="druid"&&!e.domainRestricted&&!e.viaAnyspell&&!e.preparedMetamagic;
}
function domainSourceForClericEntry(build:CharacterBuild,spellId:SummonSpellId):SummonSpellSource|null{
 const domains=new Set(build.domains??[]);
 if((spellId==="summon-natures-ally-iv"||spellId==="summon-natures-ally-viii")&&domains.has("animal"))return "domain:animal";
 if(spellId==="summon-monster-ix"){
  for(const dom of ["law","chaos","good","evil"] as const){
   if(domains.has(dom))return `domain:${dom}`;
  }
 }
 return null;
}
function knownSpontaneousSpells(build:CharacterBuild):Set<string>{
 const raw=hasExplicitSpontaneousGrimoire(build)?(build.grimoire?.knownSpells??[]):(build.spells??[]);
 return new Set(raw.map(s=>canonicalizeSpellId(s)));
}
function captureExpandedOriginsForHero(run:GmEncounterRunData,hero:GmHeroMemberView,identity:SnaMesaIdentity,bind:Binding):CapturedP3bOrigin[]{
 const actor=run.combat.combatants.find(c=>c.id===hero.heroId&&c.ownerId===hero.userId&&c.kind==="pc");
 if(!actor||actor.companionMeta||actor.temporarySummon)return [];
 const build=buildCopy(hero);
 if(actor.alignment!==build.alignment)return [];
 const buildHash=stableDigest(build);
 const out:CapturedP3bOrigin[]=[];
 const supportedLists=["druid","ranger","cleric","wizard","sorcerer","bard","blackguard"] as const;
 for(const listId of supportedLists){
  const proof=progressionProof(build,actor,listId);
  if(!proof)continue;
  const focus=ownedFocusItem(build,identity.campaignId,focusIdsForProgression(listId));
  if(!focus)continue;
  const isArcane=proof.progression.caster==="arcane";
  if(isArcane&&(actor.arcaneSpellFailurePercent??0)>0)continue;

  const sources:CapturedP3bSourceEntry[]=[];
  if(proof.progression.casting==="spontaneous"&&(listId==="sorcerer"||listId==="bard")){
   const known=knownSpontaneousSpells(build);
   for(const spellId of SUMMON_SPELL_IDS){
    const sp=spellTier(spellId);
    if(!sp||sp.family!=="monster"||!isSpellSourceLegalForSummon(spellId,listId)||sp.tier>proof.progression.maxUnlockedCircle)continue;
    if(!known.has(spellId))continue;
    const slot=actor.spellSlots?.find(s=>s.level===sp.tier);
    if(!slot||slot.max<1)continue;
    sources.push({mode:"spontaneous-slot",spellId,circle:sp.tier,spellSource:listId,progressionId:listId});
   }
  }else if(proof.progression.casting==="prepared"){
   const prepared=actor.preparedEntries??[];
   for(const entry of prepared){
    if(entry.progressionId!==listId||entry.spent||entry.viaAnyspell||entry.preparedMetamagic)continue;
    if(hero.vitals.spentPreparedEntryIds?.includes(entry.entryId))continue;
    if(prepared.filter(x=>x.entryId===entry.entryId).length!==1)continue;
    if(!proof.canonical.some(c=>c.entryId===entry.entryId&&c.spellId===entry.spellId&&c.circle===entry.circle&&c.domainRestricted===entry.domainRestricted))continue;
    const sp=spellTier(entry.spellId);
    if(sp&&entry.circle===sp.tier){
     if(entry.domainRestricted){
      const domSource=listId==="cleric"?domainSourceForClericEntry(build,entry.spellId as SummonSpellId):null;
      if(domSource&&isSpellSourceLegalForSummon(entry.spellId as SummonSpellId,domSource)){
       sources.push({mode:"prepared",spellId:entry.spellId as SummonSpellId,circle:sp.tier,spellSource:domSource,progressionId:listId,preparedEntryId:entry.entryId,domainRestricted:true});
      }
     }else if(isSpellSourceLegalForSummon(entry.spellId as SummonSpellId,listId as SummonSpellSource)){
      sources.push({mode:"prepared",spellId:entry.spellId as SummonSpellId,circle:sp.tier,spellSource:listId as SummonSpellSource,progressionId:listId,preparedEntryId:entry.entryId,domainRestricted:false});
     }
    }
    // SRD Druid spontaneous conversion: any unspent normal non-domain prepared spell
    // of circle 1-9 may be sacrificed for Summon Nature's Ally of the same circle.
    if(listId==="druid"&&!entry.domainRestricted&&entry.circle>=1&&entry.circle<=9){
     const convertedId=snaSpellIdForCircle(entry.circle);
     if(convertedId&&entry.spellId!==convertedId){
      sources.push({mode:"druid-sna-conversion",spellId:convertedId,circle:entry.circle as Tier,spellSource:"druid",progressionId:"druid",preparedEntryId:entry.entryId,domainRestricted:false,sacrificedSpellId:entry.spellId});
     }
    }
   }
  }
  if(sources.length){
   out.push({...bind,capturedAtRevision:identity.revision,actorId:actor.id,ownerUserId:hero.userId,buildHash,
    progressionId:listId,progressionFingerprint:proof.fingerprint,focusInstanceId:focus.instanceId,focusItemId:focus.itemId,focusHash:stableDigest(focus),arcane:isArcane,sources});
  }
 }
 return out;
}
/** Capture at encounter creation only. Existing runs with absent private
 * state do not gain pilot capability after a software update. */
export function captureSnaMesaOrigins(run:GmEncounterRunData,heroes:readonly GmHeroMemberView[],identity:SnaMesaIdentity):SnaMesaPrivateRunV1|null{
 if(!validIdentity(identity))return null;
 const bind=binding(run,identity),origins:CapturedSnaOrigin[]=[],expandedOrigins:CapturedP3bOrigin[]=[];
 for(const hero of heroes){
  try{
   const actor=run.combat.combatants.find(c=>c.id===hero.heroId&&c.ownerId===hero.userId&&c.kind==="pc");
   if(!actor||actor.companionMeta||actor.temporarySummon)continue;
   const build=buildCopy(hero),focus=ownedFocus(build,identity.campaignId);
   const progression=druidProgressionProof(build,actor);
   if(focus&&progression&&actor.alignment===build.alignment){
    const canonical=progression.canonical;
    const entries=(actor.preparedEntries??[]).filter(e=>exactSnaEntry(e)&&!e.spent&&!hero.vitals.spentPreparedEntryIds?.includes(e.entryId)&&
      actor.preparedEntries!.filter(x=>x.entryId===e.entryId).length===1&&
      canonical.some(c=>c.entryId===e.entryId&&exactSnaEntry(c)))
      .map(e=>({entryId:e.entryId,spellId:C3A_SPELL_ID,circle:1 as const,progressionId:"druid" as const,domainRestricted:false as const}));
    if(entries.length)origins.push({...bind,capturedAtRevision:identity.revision,actorId:actor.id,ownerUserId:hero.userId,
     buildHash:stableDigest(build),focusInstanceId:focus.instanceId,focusHash:stableDigest(focus),progressionFingerprint:progression.fingerprint,entries});
   }
   expandedOrigins.push(...captureExpandedOriginsForHero(run,hero,identity,bind));
  }catch{/* Optional proof cannot block legacy encounter start. */}
 }
 return freeze({...bind,version:"sna-mesa-pilot-v1" as const,capturedAtRevision:identity.revision,origins,...(expandedOrigins.length?{expandedOrigins}:{})});
}
function validPrivate(run:GmEncounterRunData,privateRun:SnaMesaPrivateRunV1|undefined,id:SnaMesaIdentity):privateRun is SnaMesaPrivateRunV1{
 return !!privateRun&&privateRun.version==="sna-mesa-pilot-v1"&&sameBinding(privateRun,binding(run,id))&&
  Number.isSafeInteger(privateRun.capturedAtRevision)&&privateRun.capturedAtRevision>=0&&privateRun.capturedAtRevision<=id.revision&&
  Array.isArray(privateRun.origins)&&new Set(privateRun.origins.map(o=>o.actorId)).size===privateRun.origins.length&&
  (privateRun.expandedOrigins===undefined||(Array.isArray(privateRun.expandedOrigins)&&new Set(privateRun.expandedOrigins.map(o=>`${o.actorId}:${o.progressionId}`)).size===privateRun.expandedOrigins.length));
}
function allDivineOriginActorIds(privateRun:SnaMesaPrivateRunV1):Set<string>{
 const ids=new Set(privateRun.origins.map(o=>o.actorId));
 for(const o of privateRun.expandedOrigins??[]){
  if(!o.arcane)ids.add(o.actorId);
 }
 return ids;
}
/** GM-only opt-in/revoke. No spell/slot/host ledger mutation, no rollback of
 * legal casting by merely revoking automation. Future store must preserve
 * ongoing receipts and allow system cleanup; may pause for adjudication. */
export function authorSnaMesaFacts(run:GmEncounterRunData,privateRun:SnaMesaPrivateRunV1|undefined,id:SnaMesaIdentity,authority:SnaMesaAuthority,input:unknown):SnaMesaPrivateRunV1|null{
 const parsed=SnaMesaFactsInputSchema.safeParse(input);
 if(!parsed.success||!validIdentity(id)||!authorized(authority)||authority.role!=="gm"||!validPrivate(run,privateRun,id))return null;
 const f=parsed.data;
 const divineActors=allDivineOriginActorIds(privateRun);
 if(f.allowWolfPilot&&(authority.activeDelegation||authority.hasActiveDelegatedLease||Object.keys(run.combat.temporarySummonsHost?.occurrences??{}).length>0||run.combat.interactiveRolls?.pendingR4Cast||run.r4HostFacts?.allowWordPilot||hasBlockingPendingRolls(run.combat)||hasPendingCombatResolution(run.combat)||!isSnaMesaPublicBrightFlatScene(run)||run.combat.temporarySummonsHost?.enginePilot||
  new Set(f.natureDevotionActorIds).size!==f.natureDevotionActorIds.length||
  f.natureDevotionActorIds.some(actorId=>!divineActors.has(actorId))))return null;
 // Disabling new starts does not alter the live combat or terminate a spell.
 // Preserve prior verified scene, expanded flag, and devotion facts for
 // authorized continuation only while that original scene still fully qualifies.
 const previous=resolveSnaFacts(run,privateRun,id,true);
 const allowExpanded=f.allowWolfPilot?Boolean(f.allowExpandedSummons):Boolean(previous?.allowExpandedSummons);
 const body={...binding(run,id),version:"sna-mesa-scene-v1" as const,authoredByGmUserId:authority.userId,authoredAtRevision:id.revision,
  allowWolfPilot:f.allowWolfPilot,terrain:f.allowWolfPilot?"verified-dry-flat-ground" as const:previous?.terrain??null,
  sceneFingerprint:f.allowWolfPilot?sceneFingerprint(run,id):previous?.sceneFingerprint??"",
  natureDevotionActorIds:f.allowWolfPilot?f.natureDevotionActorIds:previous?.natureDevotionActorIds??[],
  ...(allowExpanded?{allowExpandedSummons:true}:{})};
 return freeze({...structuredClone(privateRun),facts:{...body,factsFingerprint:stableDigest(body)}});
}
function resolveSnaFacts(run:GmEncounterRunData,privateRun:SnaMesaPrivateRunV1|undefined,id:SnaMesaIdentity,allowContinuation=false):SnaMesaFactsV1|null{
 if(!validPrivate(run,privateRun,id)||!privateRun.facts||!isSnaMesaPublicBrightFlatScene(run))return null;
 const {factsFingerprint,...body}=privateRun.facts;
 if(body.version!=="sna-mesa-scene-v1"||!sameBinding(body,binding(run,id))||!body.authoredByGmUserId||
  !Number.isSafeInteger(body.authoredAtRevision)||body.authoredAtRevision<privateRun.capturedAtRevision||body.authoredAtRevision>id.revision||
  body.sceneFingerprint!==sceneFingerprint(run,id)||body.terrain!=="verified-dry-flat-ground"||
  factsFingerprint!==stableDigest(body)||(!body.allowWolfPilot&&!allowContinuation))return null;
 return privateRun.facts;
}
function verifyCapturedOrigin(run:GmEncounterRunData,privateRun:SnaMesaPrivateRunV1,hero:GmHeroMemberView,entryId:string,id:SnaMesaIdentity,spent:boolean){
 const captured=privateRun.origins.find(o=>o.actorId===hero.heroId&&o.ownerUserId===hero.userId);
 const actor=run.combat.combatants.find(c=>c.id===hero.heroId&&c.ownerId===hero.userId&&c.kind==="pc");
 const entry=captured?.entries.find(e=>e.entryId===entryId),build=buildCopy(hero),focus=ownedFocus(build,id.campaignId);
 const progression=actor?druidProgressionProof(build,actor):null;
 if(!captured||!actor||!entry||!sameBinding(captured,binding(run,id))||captured.capturedAtRevision!==privateRun.capturedAtRevision||
   stableDigest(build)!==captured.buildHash||!focus||!progression||captured.progressionFingerprint!==progression.fingerprint||actor.alignment!==build.alignment||
   captured.focusInstanceId!==focus.instanceId||captured.focusHash!==stableDigest(focus)||Boolean(hero.vitals.spentPreparedEntryIds?.includes(entryId))!==spent||
   actor.preparedEntries?.filter(e=>e.entryId===entryId).length!==1||
   !actor.preparedEntries.some(e=>e.entryId===entryId&&exactSnaEntry(e)&&e.spent===spent))return null;
 return{actor,build,captured,entry};
}
function verifyCapturedP3bOrigin(
 run:GmEncounterRunData,
 privateRun:SnaMesaPrivateRunV1,
 hero:GmHeroMemberView,
 id:SnaMesaIdentity,
 query:{spellId:SummonSpellId;preparedEntryId?:string;spontaneousCircle?:Tier;spontaneousConversion?:"druid-sna";spellSource?:SummonSpellSource},
 spent:boolean,
){
 const actor=run.combat.combatants.find(c=>c.id===hero.heroId&&c.ownerId===hero.userId&&c.kind==="pc");
 if(!actor)return null;
 const build=buildCopy(hero),buildHash=stableDigest(build);
 for(const captured of privateRun.expandedOrigins??[]){
  if(captured.actorId!==hero.heroId||captured.ownerUserId!==hero.userId||!sameBinding(captured,binding(run,id))||
    captured.capturedAtRevision!==privateRun.capturedAtRevision||captured.buildHash!==buildHash||actor.alignment!==build.alignment)continue;
  const focus=ownedFocusItem(build,id.campaignId,focusIdsForProgression(captured.progressionId));
  const proof=progressionProof(build,actor,captured.progressionId);
  if(!focus||!proof||captured.progressionFingerprint!==proof.fingerprint||captured.focusInstanceId!==focus.instanceId||
    captured.focusItemId!==focus.itemId||captured.focusHash!==stableDigest(focus))continue;
  if(captured.arcane&&(actor.arcaneSpellFailurePercent??0)>0)continue;

  const source=captured.sources.find(src=>{
   if(src.spellId!==query.spellId)return false;
   if(query.spellSource&&src.spellSource!==query.spellSource)return false;
   if(query.spontaneousCircle!==undefined)return src.mode==="spontaneous-slot"&&src.circle===query.spontaneousCircle;
   if(query.spontaneousConversion==="druid-sna")return src.mode==="druid-sna-conversion"&&src.preparedEntryId===query.preparedEntryId;
   if(query.preparedEntryId)return src.preparedEntryId===query.preparedEntryId&&src.mode!=="spontaneous-slot";
   return false;
  });
  if(!source)continue;
  if(source.mode==="spontaneous-slot"){
   const slot=actor.spellSlots?.find(s=>s.level===source.circle);
   if(!slot||slot.max<1)return null;
   if(!spent&&slot.remaining<1)return null;
   if(spent&&slot.remaining>=slot.max)return null;
   if(!knownSpontaneousSpells(build).has(source.spellId))return null;
  }else{
   const entryId=source.preparedEntryId!;
   if(Boolean(hero.vitals.spentPreparedEntryIds?.includes(entryId))!==spent)return null;
   const matches=actor.preparedEntries?.filter(e=>e.entryId===entryId)??[];
   if(matches.length!==1)return null;
   const entry=matches[0]!;
   if(entry.spent!==spent||entry.progressionId!==captured.progressionId||entry.circle!==source.circle||entry.viaAnyspell||entry.preparedMetamagic)return null;
   if(source.mode==="druid-sna-conversion"){
    if(entry.domainRestricted||entry.spellId!==source.sacrificedSpellId)return null;
   }else{
    if(Boolean(entry.domainRestricted)!==Boolean(source.domainRestricted)||entry.spellId!==source.spellId)return null;
   }
  }
  return{actor,build,captured,source};
 }
 return null;
}
export interface SnaMesaLockedSnapshot {
 identity:SnaMesaIdentity;run:GmEncounterRunData;privateRun?:SnaMesaPrivateRunV1;authority:SnaMesaAuthority;
 /** All fields below come from current locked session/member/hero rows. */
 phase:"combat"|"scene"|"paused"|"closed";runActive:boolean;paused:boolean;pendingSceneRequests:boolean;
 ownHero?:GmHeroMemberView;
 /** Envelope idempotency key and namespace reservation from host/store,
  * never inside start/completion DTO. */
 commandKey:string;reservedActorNamespace?:string;
}
export interface SnaMesaHost {
 readLocked():SnaMesaLockedSnapshot|null;
}
const opaqueUuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function ownerLease(s:SnaMesaLockedSnapshot,hero:GmHeroMemberView):string|null{
 if(!authorized(s.authority)||!s.authority.ownerGrantRevision||s.authority.hasActiveDelegatedLease||s.authority.activeDelegation||
   s.authority.userId!==hero.userId)return null;
 return stableDigest({binding:binding(s.run,s.identity),actorId:hero.heroId,ownerUserId:hero.userId,ownerGrantRevision:s.authority.ownerGrantRevision});
}
function validOwnerSnapshot(s:SnaMesaLockedSnapshot):s is SnaMesaLockedSnapshot&{privateRun:SnaMesaPrivateRunV1;ownHero:GmHeroMemberView}{
 return validIdentity(s.identity)&&validPrivate(s.run,s.privateRun,s.identity)&&!!s.ownHero&&!!ownerLease(s,s.ownHero)&&
  s.phase==="combat"&&s.runActive&&!s.paused&&!s.pendingSceneRequests&&s.run.combat.status==="active"&&
  !hasBlockingPendingRolls(s.run.combat)&&!hasPendingCombatResolution(s.run.combat)&&!!s.commandKey&&s.commandKey.length<=200;
}
function focusFacts(origin:Pick<NonNullable<ReturnType<typeof verifyCapturedOrigin>>,"actor"|"build">,facts:SnaMesaFactsV1){
 const deity=origin.build.deityId;
 if(deity&&deity!=="cause"){
  const known=getDeity(deity);return known?{divineFocusVerified:true as const,deityAlignment:known.alignment}:null;
 }
 // A missing legacy deity field is not proof of nature devotion.
 return deity==="cause"||facts.natureDevotionActorIds.includes(origin.actor.id)?{divineFocusVerified:true as const,divineNoDeity:true}:null;
}
function p3bSourceFacts(
 origin:NonNullable<ReturnType<typeof verifyCapturedP3bOrigin>>,
 facts:SnaMesaFactsV1,
):{focusOrComponentsVerified:true;deityAlignment?:Combatant["alignment"];divineNoDeity?:boolean;spontaneousSpellKnown?:true}|null{
 const src=origin.source.spellSource;
 if(origin.captured.arcane){
  return{focusOrComponentsVerified:true,...(origin.source.mode==="spontaneous-slot"?{spontaneousSpellKnown:true as const}:{})};
 }
 const divineRestricted=src==="cleric"||src==="druid"||src.startsWith("domain:");
 if(!divineRestricted)return{focusOrComponentsVerified:true};
 const f=focusFacts(origin,facts);
 if(!f)return null;
 return{focusOrComponentsVerified:true,...(f.deityAlignment?{deityAlignment:f.deityAlignment}:{}),...(f.divineNoDeity?{divineNoDeity:true}:{})};
}
function geometry(s:SnaMesaLockedSnapshot){
 // Canonical map bounds; GM explicitly adjudicated dry habitat over this
 // flat public board, and engine/C3a re-evaluate walls/occupancy/range/LoE.
 const {width,height}=s.run.combat.map;
 if(width*height>10000)return null; // bounded first pilot; not arbitrary grid expansion.
 const cells=Array.from({length:height},(_,y)=>Array.from({length:width},(_,x)=>`${x},${y}`)).flat();
 return{knownCells:cells,drySupportedCells:cells,environmentVerified:true as const,placementSupported:true as const,brightLightingVerified:true as const};
}
function sameLocked(a:SnaMesaLockedSnapshot,b:SnaMesaLockedSnapshot):boolean{
 return stableDigest(a.identity)===stableDigest(b.identity)&&stableDigest(a.privateRun)===stableDigest(b.privateRun)&&
  stableDigest(a.authority)===stableDigest(b.authority)&&stableDigest(a.ownHero)===stableDigest(b.ownHero)&&
  sceneFingerprint(a.run,a.identity)===sceneFingerprint(b.run,b.identity)&&
  a.phase===b.phase&&a.runActive===b.runActive&&a.paused===b.paused&&a.pendingSceneRequests===b.pendingSceneRequests&&
  a.commandKey===b.commandKey&&a.reservedActorNamespace===b.reservedActorNamespace&&
  summonHostStateFingerprint(a.run.combat)===summonHostStateFingerprint(b.run.combat);
}
type VerifiedProposal=NonNullable<ReturnType<typeof prepareVerifiedSnaEngineStart>>|P3bEngineProposal;
type Prepared={kind:"prepared-mesa-pilot";executable:false;proposal:VerifiedProposal;public:typeof neutral};
type Result=Prepared|Refused;
function prepareHost(s:SnaMesaLockedSnapshot&{privateRun:SnaMesaPrivateRunV1;ownHero:GmHeroMemberView},origin:NonNullable<ReturnType<typeof verifyCapturedOrigin>>,facts:SnaMesaFactsV1,
 loc:SummonHostLocator,host:SnaMesaHost,boundary:LockedSummonCastRecord["boundary"]):SnaCanonicalEngineHost|null{
 const leaseId=ownerLease(s,s.ownHero),focus=focusFacts(origin,facts);
 if(!leaseId||!focus)return null;
 return{
  readLocked:l=>{
   const fresh=host.readLocked();
   if(!fresh||!validOwnerSnapshot(fresh)||!sameLocked(s,fresh)||l.sessionId!==loc.sessionId||l.encounterId!==loc.encounterId||l.actionId!==loc.actionId||l.actorId!==loc.actorId)return null;
   return{record:{sessionId:s.identity.sessionId,encounterId:s.identity.runId,revision:s.identity.revision,state:fresh.run.combat,
    casterTurn:fresh.run.combat.round,actorAuthorized:true,lease:{id:leaseId,actorId:origin.actor.id,controllerId:s.ownHero.userId,active:true},
    row:getSummonHostRow(fresh.run.combat,l)},visibilityPolicy:"host-full-disclosure",boundary,authorityValid:true,reservedActorNamespace:s.reservedActorNamespace};
  },
  verifyDruidFocusAndOrigin:()=>focus,
  inspectGeometry:()=>geometry(s),
 };
}
function prepareP3bHost(
 s:SnaMesaLockedSnapshot&{privateRun:SnaMesaPrivateRunV1;ownHero:GmHeroMemberView},
 origin:NonNullable<ReturnType<typeof verifyCapturedP3bOrigin>>,
 facts:SnaMesaFactsV1,
 loc:SummonHostLocator,
 host:SnaMesaHost,
 boundary:LockedSummonCastRecord["boundary"],
):P3bCanonicalEngineHost|null{
 const leaseId=ownerLease(s,s.ownHero),sourceFacts=p3bSourceFacts(origin,facts);
 if(!leaseId||!sourceFacts)return null;
 return{
  readLocked:l=>{
   const fresh=host.readLocked();
   if(!fresh||!validOwnerSnapshot(fresh)||!sameLocked(s,fresh)||l.sessionId!==loc.sessionId||l.encounterId!==loc.encounterId||l.actionId!==loc.actionId||l.actorId!==loc.actorId)return null;
   return{record:{sessionId:s.identity.sessionId,encounterId:s.identity.runId,revision:s.identity.revision,state:fresh.run.combat,
    casterTurn:fresh.run.combat.round,actorAuthorized:true,lease:{id:leaseId,actorId:origin.actor.id,controllerId:s.ownHero.userId,active:true},
    row:getSummonHostRow(fresh.run.combat,l)},visibilityPolicy:"host-full-disclosure",boundary,authorityValid:true,reservedActorNamespace:s.reservedActorNamespace};
  },
  verifySummonSourceAndFocus:()=>sourceFacts,
  inspectGeometry:()=>geometry(s),
 };
}
function locator(s:SnaMesaLockedSnapshot,actorId:string,actionId:string):SummonHostLocator{
 return{sessionId:s.identity.sessionId,encounterId:s.identity.runId,actorId,actionId,expectedRevision:s.identity.revision};
}
/** Dedicated GM command helper. Does NOT persist, register, announce
 * or expose the result. The enclosing canonical gm_command transaction owns
 * idempotency receipts, next revision and after-commit projections. */
export function prepareSnaMesaStart(raw:unknown,host:SnaMesaHost):Result{
 try{
  const parsed=SnaMesaStartSchema.safeParse(raw),live=host.readLocked(),s=live?freeze(structuredClone(live)):null;
  if(!parsed.success||!s||!validOwnerSnapshot(s))return refuse("unverified-owner-or-command");
  const run=s.run,hero=s.ownHero,id=s.identity,facts=resolveSnaFacts(run,s.privateRun,id);
  if(!facts||Object.keys(run.combat.temporarySummonsHost?.occurrences??{}).length||run.combat.initiative[run.combat.turnIndex]?.id!==hero.heroId||
   !s.reservedActorNamespace||!opaqueUuid.test(s.reservedActorNamespace))return refuse("pilot-unavailable");

  const d=parsed.data;
  const isLegacyWolfStart=!d.spellId&&!d.optionKey&&d.optionTier===undefined&&d.spontaneousCircle===undefined&&!d.spontaneousConversion&&Boolean(d.preparedEntryId);
  if(isLegacyWolfStart){
   const origin=verifyCapturedOrigin(run,s.privateRun,hero,d.preparedEntryId!,id,false);
   if(!origin)return refuse("unverified-captured-source");
   const actionId=stableDigest({binding:binding(run,id),uid:s.authority.userId,commandKey:s.commandKey}),loc=locator(s,hero.heroId,actionId);
   const engineHost=prepareHost(s,origin,facts,loc,host,"normal-turn");if(!engineHost)return refuse("unverified-focus-origin");
   const proposal=prepareVerifiedSnaEngineStart(run.combat,{...loc,preparedEntryId:d.preparedEntryId!},engineHost);
   return proposal?{kind:"prepared-mesa-pilot",executable:false,proposal,public:neutral}:refuse("canonical-start-unavailable");
  }

  // Expanded P3B SNA / SM cast requires explicit GM opt-in.
  if(!facts.allowExpandedSummons||!d.spellId||!d.optionKey)return refuse("expanded-pilot-unavailable");
  const spell=spellTier(d.spellId);if(!spell)return refuse("invalid-spell");
  const optionTier=(d.optionTier??spell.tier) as Tier;
  const origin=verifyCapturedP3bOrigin(run,s.privateRun,hero,id,{
   spellId:d.spellId,preparedEntryId:d.preparedEntryId,spontaneousCircle:d.spontaneousCircle as Tier|undefined,spontaneousConversion:d.spontaneousConversion,
  },false);
  if(!origin)return refuse("unverified-captured-source");
  const actionId=stableDigest({binding:binding(run,id),uid:s.authority.userId,commandKey:s.commandKey}),loc=locator(s,hero.heroId,actionId);
  const p3bHost=prepareP3bHost(s,origin,facts,loc,host,"normal-turn");if(!p3bHost)return refuse("unverified-focus-origin");
  const proposal=prepareVerifiedP3bEngineStart(run.combat,{
   ...loc,spellId:d.spellId,spellSource:origin.source.spellSource,optionKey:d.optionKey,optionTier,
   ...(origin.source.mode==="spontaneous-slot"?{spontaneousCircle:origin.source.circle}:{preparedEntryId:origin.source.preparedEntryId}),
   ...(origin.source.mode==="druid-sna-conversion"?{spontaneousConversion:"druid-sna" as const}:{}),
   allowVerifiedTemplates:true,
  },p3bHost);
  return proposal?{kind:"prepared-mesa-pilot",executable:false,proposal,public:neutral}:refuse("canonical-start-unavailable");
 }catch{return refuse("invalid-host-state");}
}
function isLegacyWolfOccurrence(row:NonNullable<ReturnType<typeof getSummonHostRow>>):boolean{
 return row.start.spellId===C3A_SPELL_ID&&row.start.optionKey==="wolf"&&row.start.count==="one"&&
  row.start.spellSource==="druid"&&!row.start.allowVerifiedTemplates&&!row.preparedEntryId.startsWith("spontaneous:");
}
/** Owner chooses cell(s), triggers authoritative 1d3/1d4+1 count roll at the
 * real completion boundary, or voluntarily dismisses (D) an active summon. */
export function prepareSnaMesaCompletion(raw:unknown,host:SnaMesaHost):Result{
 try{
  const parsed=SnaMesaCompletionSchema.safeParse(raw),live=host.readLocked(),s=live?freeze(structuredClone(live)):null;
  if(!parsed.success||!s||!validOwnerSnapshot(s))return refuse("unverified-owner-or-command");
  const d=parsed.data;
  const modeCount=Number(Boolean(d.cell))+Number(Boolean(d.cells))+Number(Boolean(d.rollCount))+Number(Boolean(d.dismiss));
  if(modeCount!==1)return refuse("ambiguous-completion-mode");

  const run=s.run,hero=s.ownHero,id=s.identity,facts=resolveSnaFacts(run,s.privateRun,id,true);
  const pilot=run.combat.temporarySummonsHost?.enginePilot,occurrence=pilot&&run.combat.temporarySummonsHost?.occurrences[pilot.occurrenceId],row=occurrence?.row;
  if(!facts||!pilot||!row||row.casterActorId!==hero.heroId||row.controllerId!==hero.userId||row.leaseId!==ownerLease(s,hero)){
   return refuse("unverified-completion-owner");
  }

  // Voluntary SRD (D) dismissal on caster's normal turn.
  if(d.dismiss){
   if(!facts.allowExpandedSummons)return refuse("expanded-pilot-unavailable");
   const isSpontaneous=row.preparedEntryId.startsWith("spontaneous:");
   const sp=spellTier(row.start.spellId);if(!sp)return refuse("invalid-spell");
   const origin=verifyCapturedP3bOrigin(run,s.privateRun,hero,id,{
    spellId:row.start.spellId,spellSource:row.start.spellSource,
    ...(isSpontaneous?{spontaneousCircle:sp.tier}:{preparedEntryId:row.preparedEntryId}),
   },true);
   if(!origin)return refuse("unverified-captured-source");
   const loc=locator(s,hero.heroId,row.actionId),p3bHost=prepareP3bHost(s,origin,facts,loc,host,"normal-turn");
   if(!p3bHost)return refuse("unverified-focus-origin");
   const proposal=prepareVerifiedP3bEngineDismiss(run.combat,loc,p3bHost);
   return proposal?{kind:"prepared-mesa-pilot",executable:false,proposal,public:neutral}:refuse("canonical-dismiss-unavailable");
  }

  if(pilot.pendingBoundary?.kind!=="pre-turn"||pilot.pendingBoundary.round!==run.combat.round||pilot.pendingBoundary.turnIndex!==run.combat.turnIndex){
   return refuse("unverified-completion-boundary");
  }

  // Strict legacy C5 single-wolf path via engine.ts.
  if(d.cell&&isLegacyWolfOccurrence(row)){
   const origin=verifyCapturedOrigin(run,s.privateRun,hero,row.preparedEntryId,id,true);if(!origin)return refuse("unverified-captured-source");
   const loc=locator(s,hero.heroId,row.actionId),engineHost=prepareHost(s,origin,facts,loc,host,"before-anchor");if(!engineHost)return refuse("unverified-focus-origin");
   const proposal=prepareVerifiedSnaEngineCompletion(run.combat,{...loc,position:d.cell},engineHost);
   return proposal?{kind:"prepared-mesa-pilot",executable:false,proposal,public:neutral}:refuse("canonical-completion-unavailable");
  }

  if(!facts.allowExpandedSummons)return refuse("expanded-pilot-unavailable");
  const isSpontaneous=row.preparedEntryId.startsWith("spontaneous:");
  const sp=spellTier(row.start.spellId);if(!sp)return refuse("invalid-spell");
  const origin=verifyCapturedP3bOrigin(run,s.privateRun,hero,id,{
   spellId:row.start.spellId,spellSource:row.start.spellSource,
   ...(isSpontaneous?{spontaneousCircle:sp.tier}:{preparedEntryId:row.preparedEntryId}),
  },true);
  if(!origin)return refuse("unverified-captured-source");
  const loc=locator(s,hero.heroId,row.actionId),p3bHost=prepareP3bHost(s,origin,facts,loc,host,"before-anchor");
  if(!p3bHost)return refuse("unverified-focus-origin");

  if(d.rollCount){
   const proposal=prepareVerifiedP3bCountRoll(run.combat,loc,p3bHost);
   return proposal?{kind:"prepared-mesa-pilot",executable:false,proposal,public:neutral}:refuse("canonical-count-roll-unavailable");
  }
  const positions=d.cells??(d.cell?[d.cell]:[]);
  const proposal=prepareVerifiedP3bEngineCompletion(run.combat,{...loc,positions},p3bHost);
  return proposal?{kind:"prepared-mesa-pilot",executable:false,proposal,public:neutral}:refuse("canonical-completion-unavailable");
 }catch{return refuse("invalid-host-state");}
}
export function publicSnaMesaPilotResult(result:Result){void result;return neutral;}

/** Host dispatcher contract: maintains policy across ALL writers (main switch,
 * artifacts, leases, copilot, timers). No client-supplied public flag. */
export function hasSnaMesaPublicPilotPolicy(run:GmEncounterRunData,privateRun:SnaMesaPrivateRunV1|undefined):boolean{
 return isSnaMesaWritePolicyLocked(run,privateRun);
}
export function canEnableSnaMesaPublicPolicy(input:{run:GmEncounterRunData;privateRun:SnaMesaPrivateRunV1|undefined;
 identity:SnaMesaIdentity;authority:SnaMesaAuthority;timerMode:unknown;aooTimerSeconds:number|null;pendingSceneRequests:boolean}):boolean{
 const {run,privateRun,identity,authority}=input;
 return input.timerMode==="narrative-no-deadline"&&input.aooTimerSeconds===null&&
  (!run.combat.interactiveRolls||run.combat.interactiveRolls.timerMode==="narrative-no-deadline")&&!run.clock?.aooDeadlineAt&&!input.pendingSceneRequests&&authorized(authority)&&authority.role==="gm"&&
  !authority.activeDelegation&&!authority.hasActiveDelegatedLease&&validPrivate(run,privateRun,identity)&&
  Boolean(privateRun.origins.length||privateRun.expandedOrigins?.length)&&
  !Object.keys(run.combat.temporarySummonsHost?.occurrences??{}).length&&
  !hasBlockingPendingRolls(run.combat)&&!hasPendingCombatResolution(run.combat)&&!run.r4HostFacts?.allowWordPilot&&
  !run.combat.interactiveRolls?.pendingR4Cast&&isSnaMesaPublicBrightFlatScene(run);
}
export function permitsSnaMesaPilotCombatAction(action:CombatAction):boolean{
 return permitsSnaMesaPublicActionType(action.type);
}
function readSystemContext(host:SnaMesaHost,closing=false){
 const live=host.readLocked(),s=live?freeze(structuredClone(live)):null;
 if(!s||!validIdentity(s.identity)||!authorized(s.authority)||(s.phase!=="combat"&&!(closing&&s.phase==="paused"))||!s.runActive||(!closing&&s.paused)||s.pendingSceneRequests||
   s.authority.hasActiveDelegatedLease||s.authority.activeDelegation||!validPrivate(s.run,s.privateRun,s.identity))return null;
 const state=s.run.combat,pilot=state.temporarySummonsHost?.enginePilot,row=pilot&&state.temporarySummonsHost?.occurrences[pilot.occurrenceId]?.row;
 if(!pilot||!row||!validateTemporarySummonLedgerForHost(state))return null;
 const facts=resolveSnaFacts(s.run,s.privateRun,s.identity,true);
 const loc=locator(s,row.casterActorId,row.actionId);
 const boundary:LockedSummonCastRecord["boundary"]=closing||state.status!=="active"?"encounter-ended":pilot.pendingBoundary?"before-anchor":
  currentSummonSubturnActorId(state)?"within-subturn":"normal-turn";
 const bridge:SnaCanonicalEngineHost={
  readLocked:l=>{
   const fresh=host.readLocked();
   if(!fresh||!sameLocked(s,fresh)||l.sessionId!==loc.sessionId||l.encounterId!==loc.encounterId||l.actionId!==loc.actionId||l.actorId!==loc.actorId||l.expectedRevision!==loc.expectedRevision)return null;
   return{record:{sessionId:loc.sessionId,encounterId:loc.encounterId,revision:loc.expectedRevision,state:fresh.run.combat,casterTurn:fresh.run.combat.round,
    actorAuthorized:false,systemTransitionAuthorized:true,lease:{id:row.leaseId,actorId:row.casterActorId,controllerId:row.controllerId,active:false},row:getSummonHostRow(fresh.run.combat,l)},
    visibilityPolicy:facts?"host-full-disclosure":"restricted",boundary,authorityValid:true};
  },
  // System cleanup cannot grant source/focus facts or complete a cast.
  verifyDruidFocusAndOrigin:()=>null,
  inspectGeometry:()=>facts?geometry(s):null,
 };
 return{s,state,loc,bridge,boundary,facts};
}
function proposed(p:VerifiedProposal|null):Result{
 return p?{kind:"prepared-mesa-pilot",executable:false,proposal:p,public:neutral}:refuse("canonical-system-transition-unavailable");
}

/** Real normal/P3 action driver once the store has already authorized this
 * exact action against the locked actor/roll/lease. */
export function prepareSnaMesaAuthorizedCombatAction(action:CombatAction,host:SnaMesaHost,authorization:{
 authorizeLockedAction:(snapshot:Readonly<SnaMesaLockedSnapshot>,action:Readonly<CombatAction>)=>boolean
 },opts:Omit<ApplyActionOptions,"snaEnginePilotToken">={}):Result{
 try{
  const c=readSystemContext(host);
  if(!c||!c.facts||!permitsSnaMesaPilotCombatAction(action)||!authorization.authorizeLockedAction(c.s,action))return refuse("unavailable-action");
  const pending=hasBlockingPendingRolls(c.state)||hasPendingCombatResolution(c.state);
  if(!pending&&currentSummonSubturnActorId(c.state))return refuse("automatic-subturn");
  const p=applyVerifiedSnaEngineHostAction(c.state,c.loc,c.bridge,action,opts);
  if(p&&p.state.status==="active"&&!isSnaMesaPublicBrightFlatScene({...c.s.run,combat:p.state}))return refuse("unsupported-public-state-change");
  return proposed(p);
 }catch{return refuse("invalid-host-state");}
}
/** GM-only advancement with no target/action/actor selection from request.
 * Never complete the owner's cast or roll P3/quantity automatically. */
export function prepareSnaMesaSystemStep(host:SnaMesaHost,opts:Omit<ApplyActionOptions,"snaEnginePilotToken">={}):Result{
 try{
  const c=readSystemContext(host);if(!c||c.s.authority.role!=="gm")return refuse("unverified-system-authority");
  if(hasBlockingPendingRolls(c.state)||hasPendingCombatResolution(c.state))return refuse("pending-resolution");
  const decision=prepareSummonSubturn(c.loc.expectedRevision,{readCurrent:()=>({state:c.state,revision:c.loc.expectedRevision,
   boundary:c.boundary==="normal-turn"?"within-subturn":c.boundary})});
  if(decision.kind==="lifecycle"){
   if(decision.operation==="complete")return refuse("owner-placement-required");
   return proposed(prepareVerifiedSnaEngineSystemTransition(c.state,c.loc,c.bridge));
  }
  if(!c.facts||c.state.status!=="active")return refuse("unsupported-public-scene");
  if(c.state.temporarySummonsHost?.enginePilot?.pendingBoundary)
   return proposed(prepareVerifiedSnaEngineBoundary(c.state,c.loc,c.bridge));
  const actor=currentActor(c.state);
  const action=actor.temporarySummon?chooseVerifiedSnaAutomaticAction(c.state,c.loc,c.bridge):
   actor.ownerId||actor.kind==="pc"||actor.team==="party"?null:chooseMonsterAction(c.state);
  if(!action||!permitsSnaMesaPilotCombatAction(action))return refuse("manual-action-required");
  const p=applyVerifiedSnaEngineHostAction(c.state,c.loc,c.bridge,action,opts);
  if(p&&p.state.status==="active"&&!isSnaMesaPublicBrightFlatScene({...c.s.run,combat:p.state}))return refuse("unsupported-public-state-change");
  return proposed(p);
 }catch{return refuse("invalid-host-state");}
}
/** Final release after the canonical boundary has been resumed, or battle
 * ended. Tombstone remains in combat JSON forever. */
const released=new WeakSet<object>();
export function isConfirmedSnaMesaRelease(v:object):boolean{return released.has(v);}
export function prepareSnaMesaTerminalRelease(host:SnaMesaHost):{expectedRevision:number;nextRevision:number;state:CombatState}|null{
 try{
  const c=readSystemContext(host);if(!c||c.s.authority.role!=="gm"||hasBlockingPendingRolls(c.state)||hasPendingCombatResolution(c.state))return null;
  const ledger=c.state.temporarySummonsHost!;
  const occurrence=ledger.occurrences[ledger.enginePilot!.occurrenceId],plan=occurrence&&replayAuthoritativeSummonLifecycle(occurrence.row);
  if(!plan||plan.kind==="casting"||plan.kind==="completed"&&plan.actors.length||occurrence.activeActorIds.length||
    c.state.combatants.some(a=>a.temporarySummon||a.pendingSpellCast?.summonHostPilot)||
    c.state.status==="active"&&(ledger.enginePilot?.pendingBoundary||ledger.scheduler?.phase==="acting"))return null;
  const fresh=host.readLocked();if(!fresh||!sameLocked(c.s,fresh))return null;
  const state=structuredClone(c.state),{enginePilot,scheduler,...tombstones}=state.temporarySummonsHost!;
  void enginePilot;void scheduler;state.temporarySummonsHost=tombstones;
  if(!validateTemporarySummonLedgerForHost(state))return null;
  const proposal=freeze({expectedRevision:c.loc.expectedRevision,nextRevision:c.loc.expectedRevision+1,state});released.add(proposal);return proposal;
 }catch{return null;}
}

/** GM-only explicit abandoned cast, no client actor, reason, dice, outcome or refund. */
export function prepareSnaMesaGmAbandonCast(host:SnaMesaHost):Result{
 try{
  const c=readSystemContext(host);if(!c||c.s.authority.role!=="gm")return refuse("unverified-system-authority");
  return proposed(prepareVerifiedSnaEngineAbandonCast(c.state,c.loc,c.bridge));
 }catch{return refuse("invalid-host-state");}
}

/** Explicit GM closure, invoked only inside same transaction that finishes
 * the run. No fake outcome. Pending roll must resolve first. */
export function prepareSnaMesaEncounterClose(host:SnaMesaHost):Result{
 try{
  const c=readSystemContext(host,true);if(!c||c.s.authority.role!=="gm")return refuse("unverified-system-authority");
  return proposed(prepareVerifiedSnaEngineEncounterClose(c.state,c.loc,c.bridge));
 }catch{return refuse("invalid-host-state");}
}

function activeRowSummary(row:NonNullable<ReturnType<typeof getSummonHostRow>>){
 const def=verifiedSummonCompendiumDef(row.start.spellId);
 const sp=spellTier(row.start.spellId);
 const opt=sp?SUMMON_OPTIONS.find(o=>o.family===sp.family&&o.tier===row.start.optionTier&&o.key===row.start.optionKey):undefined;
 return{
  spellNamePt:def?.namePt??row.start.spellId,
  optionLabelPt:opt?summonOptionLabelPt(opt):row.start.optionKey,
  count:row.start.count,
 };
}

function sourceLabelPt(src:CapturedP3bSourceEntry,index:number):string{
 const def=verifiedSummonCompendiumDef(src.spellId);
 const name=def?.namePt??src.spellId;
 if(src.mode==="spontaneous-slot")return `${name} · Espontânea · ${src.circle}º círculo`;
 if(src.mode==="druid-sna-conversion"){
  const sac=src.sacrificedSpellId?findCompendiumEntry(src.sacrificedSpellId,"spell")?.namePt??src.sacrificedSpellId:"preparo";
  return `${name} · Conversão espontânea (sacrifica ${sac}) · ${src.circle}º círculo`;
 }
 if(src.domainRestricted)return `${name} · Domínio · ${src.circle}º círculo`;
 return `${name} · Normal · ${src.circle}º círculo · preparação ${index+1}`;
}

/** Read-only offer using the frozen repeatable-read session snapshot. A
 * successful preview never commits, spends, reserves source or produces a
 * public reason. Actual commands recheck all facts under locks. Test gate is
 * enforced by the store/projection caller, not by a client flag. */
export function projectSnaMesaPilotOffers(s:SnaMesaLockedSnapshot,settings:{timerMode:unknown;aooTimerSeconds:number|null}):{
 publicTurn?:SnaMesaPublicTurnView;owner?:SnaMesaOwnerPilotView;gm?:SnaMesaGmPilotView
}{
 try{
  if(!authorized(s.authority)||!validPrivate(s.run,s.privateRun,s.identity))return {};
  const run=s.run,state=run.combat,ledger=state.temporarySummonsHost,pilot=ledger?.enginePilot;
  const occurrence=pilot&&ledger?.occurrences[pilot.occurrenceId],row=occurrence?.row;
  const plan=row&&replayAuthoritativeSummonLifecycle(row);
  const facts=resolveSnaFacts(run,s.privateRun,s.identity,true);
  const policy=hasSnaMesaPublicPilotPolicy(run,s.privateRun);
  const expandedEnabled=Boolean(facts?.allowExpandedSummons&&policy);
  const actualTempActorId=currentSummonSubturnActorId(state);
  const publicTurn=facts&&policy?{managed:Boolean(actualTempActorId||pilot?.pendingBoundary),...(actualTempActorId?{displayActorId:actualTempActorId}:{})}:undefined;
  const noPending=!hasBlockingPendingRolls(state)&&!hasPendingCombatResolution(state);
  const schedulerDecision=pilot?.pendingBoundary&&noPending?prepareSummonSubturn(s.identity.revision,{readCurrent:()=>({state,revision:s.identity.revision,boundary:"before-anchor"})}):null;
  const ownerPlacement=schedulerDecision?.kind==="lifecycle"&&schedulerDecision.operation==="complete";
  const host={readLocked:()=>s};
  if(s.authority.role==="gm"){
   const canEnable=canEnableSnaMesaPublicPolicy({...s,privateRun:s.privateRun,...settings})&&s.phase==="combat"&&!s.paused&&s.runActive;
   const caster=state.combatants.find(c=>c.id===row?.casterActorId);
   const active=state.status==="active"?currentActor(state):undefined;
   const canAbandon=Boolean(plan?.kind==="casting"&&caster?.pendingSpellCast?.summonHostPilot&&noPending&&!s.paused);
   const canStep=Boolean(pilot&&noPending&&!s.paused&&(!ownerPlacement||!caster?.pendingSpellCast?.summonHostPilot)&&
    (state.status!=="active"||pilot.pendingBoundary||actualTempActorId||plan?.kind!=="casting"&&!(occurrence?.activeActorIds.length)||active&&!active.ownerId&&active.team==="monsters"));
   const stage:SnaMesaGmPilotView["stage"]=ownerPlacement?"placement":pilot?.pendingBoundary?"host-managed":plan?.kind==="casting"?"casting":pilot?"host-managed":Object.keys(ledger?.occurrences??{}).length?"finished":policy?"ready":"manual";
   const divineIds=new Set<string>();
   for(const o of s.privateRun.origins)divineIds.add(o.actorId);
   for(const o of s.privateRun.expandedOrigins??[])if(!o.arcane)divineIds.add(o.actorId);
   const natureCandidates=canEnable?[...divineIds].flatMap(actorId=>{
    const actor=state.combatants.find(c=>c.id===actorId);
    return actor?[{actorId:actor.id,name:actor.name}]:[];
   }):[];
   const summary=row&&(plan?.kind==="casting"||occurrence?.activeActorIds.length)?activeRowSummary(row):undefined;
   return{publicTurn,gm:{
    enabled:Boolean(s.privateRun.facts?.allowWolfPilot&&policy),canEnable,canStep,canAbandon,stage,natureCandidates,
    ...(expandedEnabled?{expandedEnabled:true}:{}),
    ...(s.privateRun.expandedOrigins?.length?{expandedAvailable:true}:{}),
    ...(summary?{activeSummary:{spellNamePt:summary.spellNamePt,optionLabelPt:summary.optionLabelPt,activeCount:occurrence?.activeActorIds.length??0,countMode:summary.count}}:{}),
   }};
  }
  const hero=s.ownHero;
  const legacyOrigin=s.privateRun.origins.find(o=>o.actorId===hero?.heroId&&o.ownerUserId===s.authority.userId);
  const expandedHeroOrigins=(s.privateRun.expandedOrigins??[]).filter(o=>o.actorId===hero?.heroId&&o.ownerUserId===s.authority.userId);
  if(!hero||(!legacyOrigin&&!expandedHeroOrigins.length))return{publicTurn};
  const ownCast=row?.casterActorId===hero.heroId&&row.controllerId===hero.userId;

  // Classic C5 single-wolf offers.
  const entries:SnaMesaOwnerPilotView["entries"]=legacyOrigin&&facts?.allowWolfPilot&&policy&&!pilot&&validOwnerSnapshot(s)?
   legacyOrigin.entries.flatMap((e,i)=>prepareSnaMesaStart({type:"sna_cast_prepared",preparedEntryId:e.entryId},host).kind==="prepared-mesa-pilot"?[{preparedEntryId:e.entryId,normalIndex:i+1}]:[]):[];

  // Expanded SNA / SM legal sources and creature options when GM opted in.
  const sources:SnaMesaSummonSourceView[]=[];
  if(expandedEnabled&&facts?.allowWolfPilot&&!pilot&&validOwnerSnapshot(s)){
   let idx=0;
   for(const cap of expandedHeroOrigins){
    for(const src of cap.sources){
     const verified=verifyCapturedP3bOrigin(run,s.privateRun,hero,s.identity,{
      spellId:src.spellId,spellSource:src.spellSource,
      ...(src.mode==="spontaneous-slot"?{spontaneousCircle:src.circle}:{preparedEntryId:src.preparedEntryId}),
      ...(src.mode==="druid-sna-conversion"?{spontaneousConversion:"druid-sna"}:{}),
     },false);
     if(!verified)continue;
     const sf=p3bSourceFacts(verified,facts);
     if(!sf)continue;
     const legalOpts=listLegalSummonOptions({
      spellId:src.spellId,spellSource:src.spellSource,casterAlignment:verified.actor.alignment,
      deityAlignment:sf.deityAlignment,divineNoDeity:sf.divineNoDeity,allowTemplates:true,dryFlatOnly:true,
     });
     if(!legalOpts.length)continue;
     // Verify canonical start preconditions using first legal option (without committing).
     const probeCmd={
      type:"sna_cast_prepared" as const,spellId:src.spellId,optionKey:legalOpts[0]!.option.key,optionTier:legalOpts[0]!.option.tier,
      ...(src.mode==="spontaneous-slot"?{spontaneousCircle:src.circle}:{preparedEntryId:src.preparedEntryId}),
      ...(src.mode==="druid-sna-conversion"?{spontaneousConversion:"druid-sna" as const}:{}),
     };
     if(prepareSnaMesaStart(probeCmd,host).kind!=="prepared-mesa-pilot")continue;
     const def=verifiedSummonCompendiumDef(src.spellId);
     const sp=spellTier(src.spellId)!;
     sources.push({
      sourceKey:`${src.mode}:${src.spellSource}:${src.spellId}:${src.preparedEntryId??src.circle}:${idx}`,
      spellId:src.spellId,spellNamePt:def?.namePt??src.spellId,family:sp.family,circle:src.circle,spellSource:src.spellSource,
      mode:src.mode,...(src.preparedEntryId?{preparedEntryId:src.preparedEntryId}:{}),...(src.mode==="spontaneous-slot"?{spontaneousCircle:src.circle}:{}),
      labelPt:sourceLabelPt(src,idx),
      options:legalOpts.map(o=>({optionKey:o.option.key,optionTier:o.option.tier,labelPt:o.labelPt,count:o.count,...(o.option.template?{template:o.option.template}:{})})),
     });
     idx+=1;
    }
   }
  }

  let placements:SnaMesaOwnerPilotView["placements"]=[];
  let activeCast:SnaMesaOwnerPilotView["activeCast"];
  if(facts&&ownCast&&row){
   const summary=activeRowSummary(row);
   if(ownerPlacement&&validOwnerSnapshot(s)&&row.leaseId===ownerLease(s,hero)){
    const g=geometry(s);
    if(isLegacyWolfOccurrence(row)){
     const proof=verifyCapturedOrigin(run,s.privateRun,hero,row.preparedEntryId,s.identity,true);
     if(proof&&g&&focusFacts(proof,facts)){
      const record={sessionId:row.sessionId,encounterId:row.encounterId,revision:s.identity.revision,state,casterTurn:state.round,
       actorAuthorized:true,lease:{id:row.leaseId,actorId:row.casterActorId,controllerId:row.controllerId,active:true},row};
      const candidates=canonicalSnaPlacementCells(record,proof.actor,g,row.start.casterLevel);
      if(candidates.length&&prepareSnaMesaCompletion({type:"sna_complete_wolf",cell:candidates[0]!},host).kind==="prepared-mesa-pilot")placements=candidates;
     }
    }else if(facts.allowExpandedSummons){
     const isSpontaneous=row.preparedEntryId.startsWith("spontaneous:");
     const sp=spellTier(row.start.spellId);
     const proof=sp?verifyCapturedP3bOrigin(run,s.privateRun,hero,s.identity,{
      spellId:row.start.spellId,spellSource:row.start.spellSource,
      ...(isSpontaneous?{spontaneousCircle:sp.tier}:{preparedEntryId:row.preparedEntryId}),
     },true):null;
     if(proof&&g&&p3bSourceFacts(proof,facts)){
      if(row.start.count!=="one"&&!pilot?.countRoll){
       if(prepareSnaMesaCompletion({type:"sna_complete_wolf",rollCount:true},host).kind==="prepared-mesa-pilot"){
        activeCast={...summary,needsCountRoll:true};
       }
      }else{
       const required=row.start.count==="one"?1:pilot!.countRoll!.count;
       const record={sessionId:row.sessionId,encounterId:row.encounterId,revision:s.identity.revision,state,casterTurn:state.round,
        actorAuthorized:true,lease:{id:row.leaseId,actorId:row.casterActorId,controllerId:row.controllerId,active:true},row};
       const candidates=canonicalSummonPlacementCells(record,proof.actor,g,row.start.spellId,row.start.casterLevel);
       if(hasSummonPlacementCluster(candidates,required)){
        placements=candidates;
        activeCast={...summary,requiredPlacements:required,needsCountRoll:false};
       }
      }
     }
    }
   }else if(plan?.kind==="casting"||occurrence?.activeActorIds.length){
    activeCast=summary;
   }
  }

  const canDismiss=Boolean(
   expandedEnabled&&ownCast&&row&&validOwnerSnapshot(s)&&row.leaseId===ownerLease(s,hero)&&
   canCasterDismissActiveSummon(state,hero.heroId,hero.userId),
  );
  const readyOffer=entries.length>0||sources.length>0;
  const placementStage=placements.length>0||Boolean(activeCast?.needsCountRoll);
  const stage:SnaMesaOwnerPilotView["stage"]=placementStage?"placement":publicTurn?.managed?"host-managed":ownCast&&plan?.kind==="casting"&&state.combatants.find(c=>c.id===hero.heroId)?.pendingSpellCast?.summonHostPilot?"casting":readyOffer?"ready":"manual";
  return{publicTurn,owner:{
   entries,stage,placements,
   ...(expandedEnabled?{expandedEnabled:true,sources}:{}),
   ...(activeCast?{activeCast}:{}),
   ...(canDismiss?{canDismiss:true}:{}),
  }};
 }catch{return {};}
}
