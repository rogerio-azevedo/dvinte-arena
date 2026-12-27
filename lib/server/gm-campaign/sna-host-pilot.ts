/**
 * C4A Mesa host-only prepared SNA I/wolf proof and command preparation.
 * Not registered in GmSessionCommand, GM store, API or UI. Current GM
 * transaction must supply authenticated/membership/run/lease facts under
 * its existing locks; these are not fields of a player request.
 */
import {createHash} from "node:crypto";
import type {GmEncounterRunData,GmHeroMemberView} from "@/lib/game/gm-campaign/types";
import {buildPreparedSpellEntries,summarizeBuild} from "@/lib/game/build-character";
import {computeCircleSlotCapacity} from "@/lib/game/grimoire-view";
import {effectiveCasterProgressions} from "@/lib/game/multiclass";
import {getDeity} from "@/lib/data/srd/deities";
import {findCompendiumEntry} from "@/lib/data/compendium/query";
import {isCombatantInvisible} from "@/lib/rules/vision";
import {hasBlockingPendingRolls,hasPendingCombatResolution} from "@/lib/rules/interactive-rolls/core";
import {prepareVerifiedSnaEngineStart,prepareVerifiedSnaEngineCompletion,prepareVerifiedSnaEngineSystemTransition,prepareVerifiedSnaEngineAbandonCast,prepareVerifiedSnaEngineEncounterClose,prepareVerifiedSnaEngineBoundary,applyVerifiedSnaEngineHostAction,currentActor,type ApplyActionOptions,type SnaCanonicalEngineHost} from "@/lib/rules/combat/engine";
import {getSummonHostRow,validateTemporarySummonLedgerForHost} from "@/lib/rules/spells/p3b-summoning/state-reducer";
import {summonHostStateFingerprint,replayAuthoritativeSummonLifecycle,type SummonHostLocator} from "@/lib/rules/spells/p3b-summoning/host-lifecycle";
import {C3A_SPELL_ID,canonicalSnaPlacementCells,type LockedSummonCastRecord} from "@/lib/rules/spells/p3b-summoning/cast-transaction";
import type {CharacterBuild,Combatant,CombatAction,CombatState} from "@/lib/rules/types";

import {prepareSummonSubturn,currentSummonSubturnActorId} from "@/lib/rules/spells/p3b-summoning/subturn-scheduler";
import {chooseVerifiedSnaAutomaticAction} from "@/lib/rules/spells/p3b-summoning/engine-pilot-ai";
import {chooseMonsterAction} from "@/lib/ai/tactics";
import {isSnaMesaWritePolicyLocked} from "./sna-pilot-write-guard";

import {SnaMesaStartSchema,SnaMesaCompletionSchema,SnaMesaFactsInputSchema,permitsSnaMesaPublicActionType,type SnaMesaOwnerPilotView,type SnaMesaGmPilotView,type SnaMesaPublicTurnView} from "@/lib/game/gm-campaign/sna-pilot-contract";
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
export interface SnaMesaFactsV1 extends Binding {
  version:"sna-mesa-scene-v1";authoredByGmUserId:string;authoredAtRevision:number;
  allowWolfPilot:boolean;terrain:"verified-dry-flat-ground"|null;sceneFingerprint:string;
  natureDevotionActorIds:readonly string[];factsFingerprint:string;
}
export interface SnaMesaPrivateRunV1 extends Binding {
  version:"sna-mesa-pilot-v1";capturedAtRevision:number;
  origins:readonly CapturedSnaOrigin[];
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
function ownedFocus(build:CharacterBuild,campaignId:string){
 const def=findCompendiumEntry("holly-and-mistletoe","goods");
 if(!def||def.id!=="holly-and-mistletoe")return null;
 // Do not infer a divine focus from the generic spell-component pouch,
 // an unidentified item or ambiguous legacy bag. Exact local inventory only.
 const candidates=build.inventoryInstances?.filter(i=>i.identified===true&&i.itemId===def.id&&i.quantity===1&&
  !i.boundSlot&&!i.campaignArtifact&&(!i.campaignId||i.campaignId===campaignId))??[];
 if(candidates.length!==1||build.inventoryInstances!.filter(i=>i.instanceId===candidates[0]!.instanceId).length!==1)return null;
 return candidates[0]!;
}
function druidProgressionProof(build:CharacterBuild,actor:Combatant){
 const p=effectiveCasterProgressions(build).filter(p=>p.listId==="druid"&&p.caster==="divine"&&p.casting==="prepared");
 const active=actor.casterProgressions?.filter(p=>p.listId==="druid")??[];
 if(p.length!==1||active.length!==1||p[0]!.maxUnlockedCircle<1)return null;
 const project=(v:typeof p[number]|typeof active[number])=>({listId:v.listId,caster:v.caster,casting:v.casting,spellAbility:v.spellAbility,casterLevel:v.casterLevel,effectiveTableLevel:v.effectiveTableLevel,maxUnlockedCircle:v.maxUnlockedCircle,baseSlotsPerDay:v.baseSlotsPerDay});
 if(stableDigest(project(p[0]!))!==stableDigest(project(active[0]!)))return null;
 const score=summarizeBuild(build).scores[p[0]!.spellAbility],capacity=computeCircleSlotCapacity(p[0]!,score,false,1);
 const canonical=buildPreparedSpellEntries(build),normal=canonical.filter(e=>e.progressionId==="druid"&&e.circle===1&&!e.domainRestricted);
 if(!capacity.abilityEligible||normal.length>capacity.normalCap)return null;
 return{canonical,fingerprint:stableDigest(project(p[0]!))};
}
function exactSnaEntry(e:NonNullable<Combatant["preparedEntries"]>[number]):boolean{
 return e.spellId===C3A_SPELL_ID&&e.circle===1&&e.progressionId==="druid"&&!e.domainRestricted&&!e.viaAnyspell&&!e.preparedMetamagic;
}
/** Capture at encounter creation only. Existing runs with absent private
 * state do not gain pilot capability after a software update. */
export function captureSnaMesaOrigins(run:GmEncounterRunData,heroes:readonly GmHeroMemberView[],identity:SnaMesaIdentity):SnaMesaPrivateRunV1|null{
 if(!validIdentity(identity))return null;
 const bind=binding(run,identity),origins:CapturedSnaOrigin[]=[];
 for(const hero of heroes){
  try{
   const actor=run.combat.combatants.find(c=>c.id===hero.heroId&&c.ownerId===hero.userId&&c.kind==="pc");
   if(!actor||actor.companionMeta||actor.temporarySummon)continue;
   const build=buildCopy(hero),focus=ownedFocus(build,identity.campaignId);
   const progression=druidProgressionProof(build,actor);
   if(!focus||!progression||actor.alignment!==build.alignment)continue;
   const canonical=progression.canonical;
   const entries=(actor.preparedEntries??[]).filter(e=>exactSnaEntry(e)&&!e.spent&&!hero.vitals.spentPreparedEntryIds?.includes(e.entryId)&&
     actor.preparedEntries!.filter(x=>x.entryId===e.entryId).length===1&&
     canonical.some(c=>c.entryId===e.entryId&&exactSnaEntry(c)))
     .map(e=>({entryId:e.entryId,spellId:C3A_SPELL_ID,circle:1 as const,progressionId:"druid" as const,domainRestricted:false as const}));
   if(entries.length)origins.push({...bind,capturedAtRevision:identity.revision,actorId:actor.id,ownerUserId:hero.userId,
    buildHash:stableDigest(build),focusInstanceId:focus.instanceId,focusHash:stableDigest(focus),progressionFingerprint:progression.fingerprint,entries});
  }catch{/* Optional proof cannot block legacy encounter start. */}
 }
 return freeze({...bind,version:"sna-mesa-pilot-v1" as const,capturedAtRevision:identity.revision,origins});
}
function validPrivate(run:GmEncounterRunData,privateRun:SnaMesaPrivateRunV1|undefined,id:SnaMesaIdentity):privateRun is SnaMesaPrivateRunV1{
 return !!privateRun&&privateRun.version==="sna-mesa-pilot-v1"&&sameBinding(privateRun,binding(run,id))&&
  Number.isSafeInteger(privateRun.capturedAtRevision)&&privateRun.capturedAtRevision>=0&&privateRun.capturedAtRevision<=id.revision&&
  Array.isArray(privateRun.origins)&&new Set(privateRun.origins.map(o=>o.actorId)).size===privateRun.origins.length;
}
/** GM-only opt-in/revoke. No spell/slot/host ledger mutation, no rollback of
 * legal casting by merely revoking automation. Future store must preserve
 * ongoing receipts and allow system cleanup; may pause for adjudication. */
export function authorSnaMesaFacts(run:GmEncounterRunData,privateRun:SnaMesaPrivateRunV1|undefined,id:SnaMesaIdentity,authority:SnaMesaAuthority,input:unknown):SnaMesaPrivateRunV1|null{
 const parsed=SnaMesaFactsInputSchema.safeParse(input);
 if(!parsed.success||!validIdentity(id)||!authorized(authority)||authority.role!=="gm"||!validPrivate(run,privateRun,id))return null;
 const f=parsed.data;
 if(f.allowWolfPilot&&(authority.activeDelegation||authority.hasActiveDelegatedLease||Object.keys(run.combat.temporarySummonsHost?.occurrences??{}).length>0||run.combat.interactiveRolls?.pendingR4Cast||run.r4HostFacts?.allowWordPilot||hasBlockingPendingRolls(run.combat)||hasPendingCombatResolution(run.combat)||!isSnaMesaPublicBrightFlatScene(run)||run.combat.temporarySummonsHost?.enginePilot||
  new Set(f.natureDevotionActorIds).size!==f.natureDevotionActorIds.length||
  f.natureDevotionActorIds.some(actorId=>!privateRun.origins.some(o=>o.actorId===actorId))))return null;
 // Disabling new starts does not alter the live combat or terminate a spell.
 // Preserve prior verified scene and devotion facts for authorized continuation
 // only while that original scene still fully qualifies. Never create new facts
 // by toggling off.
 const previous=resolveSnaFacts(run,privateRun,id,true);
 const body={...binding(run,id),version:"sna-mesa-scene-v1" as const,authoredByGmUserId:authority.userId,authoredAtRevision:id.revision,
  allowWolfPilot:f.allowWolfPilot,terrain:f.allowWolfPilot?"verified-dry-flat-ground" as const:previous?.terrain??null,
  sceneFingerprint:f.allowWolfPilot?sceneFingerprint(run,id):previous?.sceneFingerprint??"",
  natureDevotionActorIds:f.allowWolfPilot?f.natureDevotionActorIds:previous?.natureDevotionActorIds??[]};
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
function focusFacts(origin:NonNullable<ReturnType<typeof verifyCapturedOrigin>>,facts:SnaMesaFactsV1){
 const deity=origin.build.deityId;
 if(deity&&deity!=="cause"){
  const known=getDeity(deity);return known?{divineFocusVerified:true as const,deityAlignment:known.alignment}:null;
 }
 // A missing legacy deity field is not proof of nature devotion.
 return deity==="cause"||facts.natureDevotionActorIds.includes(origin.actor.id)?{divineFocusVerified:true as const,divineNoDeity:true}:null;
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
type Prepared={kind:"prepared-mesa-pilot";executable:false;proposal:NonNullable<ReturnType<typeof prepareVerifiedSnaEngineStart>>;public:typeof neutral};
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
function locator(s:SnaMesaLockedSnapshot,actorId:string,actionId:string):SummonHostLocator{
 return{sessionId:s.identity.sessionId,encounterId:s.identity.runId,actorId,actionId,expectedRevision:s.identity.revision};
}
/** Dedicated future GM command helper. Does NOT persist, register, announce
 * or expose the result. The enclosing canonical gm_command transaction owns
 * idempotency receipts, next revision and after-commit projections. */
export function prepareSnaMesaStart(raw:unknown,host:SnaMesaHost):Result{
 try{
  const parsed=SnaMesaStartSchema.safeParse(raw),live=host.readLocked(),s=live?freeze(structuredClone(live)):null;
  if(!parsed.success||!s||!validOwnerSnapshot(s))return refuse("unverified-owner-or-command");
  const run=s.run,hero=s.ownHero,id=s.identity,facts=resolveSnaFacts(run,s.privateRun,id);
  if(!facts||Object.keys(run.combat.temporarySummonsHost?.occurrences??{}).length||run.combat.initiative[run.combat.turnIndex]?.id!==hero.heroId||
   !s.reservedActorNamespace||!opaqueUuid.test(s.reservedActorNamespace))return refuse("pilot-unavailable");
  const origin=verifyCapturedOrigin(run,s.privateRun,hero,parsed.data.preparedEntryId,id,false);
  if(!origin)return refuse("unverified-captured-source");
  const actionId=stableDigest({binding:binding(run,id),uid:s.authority.userId,commandKey:s.commandKey}),loc=locator(s,hero.heroId,actionId);
  const engineHost=prepareHost(s,origin,facts,loc,host,"normal-turn");if(!engineHost)return refuse("unverified-focus-origin");
  const proposal=prepareVerifiedSnaEngineStart(run.combat,{...loc,preparedEntryId:parsed.data.preparedEntryId},engineHost);
  return proposal?{kind:"prepared-mesa-pilot",executable:false,proposal,public:neutral}:refuse("canonical-start-unavailable");
 }catch{return refuse("invalid-host-state");}
}
/** Owner chooses only a cell at the persisted next-caster boundary. No
 * owner/delegation takeover, actor/quantity/position metadata or fake clock. */
export function prepareSnaMesaCompletion(raw:unknown,host:SnaMesaHost):Result{
 try{
  const parsed=SnaMesaCompletionSchema.safeParse(raw),live=host.readLocked(),s=live?freeze(structuredClone(live)):null;
  if(!parsed.success||!s||!validOwnerSnapshot(s))return refuse("unverified-owner-or-command");
  const run=s.run,hero=s.ownHero,id=s.identity,facts=resolveSnaFacts(run,s.privateRun,id,true);
  const pilot=run.combat.temporarySummonsHost?.enginePilot,occurrence=pilot&&run.combat.temporarySummonsHost?.occurrences[pilot.occurrenceId],row=occurrence?.row;
  if(!facts||!pilot||!row||row.casterActorId!==hero.heroId||row.controllerId!==hero.userId||
    row.leaseId!==ownerLease(s,hero)||pilot.pendingBoundary?.kind!=="pre-turn"||pilot.pendingBoundary.round!==run.combat.round||pilot.pendingBoundary.turnIndex!==run.combat.turnIndex)return refuse("unverified-completion-owner");
  const origin=verifyCapturedOrigin(run,s.privateRun,hero,row.preparedEntryId,id,true);if(!origin)return refuse("unverified-captured-source");
  const loc=locator(s,hero.heroId,row.actionId),engineHost=prepareHost(s,origin,facts,loc,host,"before-anchor");if(!engineHost)return refuse("unverified-focus-origin");
  const proposal=prepareVerifiedSnaEngineCompletion(run.combat,{...loc,position:parsed.data.cell},engineHost);
  return proposal?{kind:"prepared-mesa-pilot",executable:false,proposal,public:neutral}:refuse("canonical-completion-unavailable");
 }catch{return refuse("invalid-host-state");}
}
export function publicSnaMesaPilotResult(result:Result){void result;return neutral;}

/** C4B host dispatcher contract, still not registered in the Mesa API.
 * Future transaction must maintain this policy for ALL writers, including
 * artifact/lease/copilot and timer routes, not merely the main command switch.
 * No client-supplied "public" flag, capability, or authentication callback. */
export function hasSnaMesaPublicPilotPolicy(run:GmEncounterRunData,privateRun:SnaMesaPrivateRunV1|undefined):boolean{
 return isSnaMesaWritePolicyLocked(run,privateRun);
}
/** An initial pilot excludes timed-auto modes and independent scene writers.
 * Settings change, alternative writer and pending timer guards are mandatory
 * at each actual writer entry. Never select policy based on hidden targets. */
export function canEnableSnaMesaPublicPolicy(input:{run:GmEncounterRunData;privateRun:SnaMesaPrivateRunV1|undefined;
 identity:SnaMesaIdentity;authority:SnaMesaAuthority;timerMode:unknown;aooTimerSeconds:number|null;pendingSceneRequests:boolean}):boolean{
 const {run,privateRun,identity,authority}=input;
 return input.timerMode==="narrative-no-deadline"&&input.aooTimerSeconds===null&&
  (!run.combat.interactiveRolls||run.combat.interactiveRolls.timerMode==="narrative-no-deadline")&&!run.clock?.aooDeadlineAt&&!input.pendingSceneRequests&&authorized(authority)&&authority.role==="gm"&&
  !authority.activeDelegation&&!authority.hasActiveDelegatedLease&&validPrivate(run,privateRun,identity)&&!!privateRun.origins.length&&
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
function proposed(p:NonNullable<ReturnType<typeof prepareVerifiedSnaEngineStart>>|null):Result{
 return p?{kind:"prepared-mesa-pilot",executable:false,proposal:p,public:neutral}:refuse("canonical-system-transition-unavailable");
}

/** Real normal/P3 action driver once the store has already authorized this
 * exact action against the locked actor/roll/lease. Verification is repeated
 * across the host seal. No endpoint calls this yet. Explicitly no player
 * command can choose the temporary wolf's actions; only GM system step. */
export function prepareSnaMesaAuthorizedCombatAction(action:CombatAction,host:SnaMesaHost,authorization:{
 authorizeLockedAction:(snapshot:Readonly<SnaMesaLockedSnapshot>,action:Readonly<CombatAction>)=>boolean
 },opts:Omit<ApplyActionOptions,"snaEnginePilotToken">={}):Result{
 try{
  const c=readSystemContext(host);
  if(!c||!c.facts||!permitsSnaMesaPilotCombatAction(action)||!authorization.authorizeLockedAction(c.s,action))return refuse("unavailable-action");
  const pending=hasBlockingPendingRolls(c.state)||hasPendingCombatResolution(c.state);
  if(!pending&&currentSummonSubturnActorId(c.state))return refuse("automatic-subturn");
  // Existing engine authorization still controls every roll and action.
  const p=applyVerifiedSnaEngineHostAction(c.state,c.loc,c.bridge,action,opts);
  if(p&&p.state.status==="active"&&!isSnaMesaPublicBrightFlatScene({...c.s.run,combat:p.state}))return refuse("unsupported-public-state-change");
  return proposed(p);
 }catch{return refuse("invalid-host-state");}
}
/** GM-only advancement with no target/action/actor selection from request.
 * Never complete the owner's cast or roll P3 automatically. At absence/death,
 * cleanup follows the ledger/anchor rather than requiring the owner. */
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
  // NPC and wolf automatic only. GM may never advance a PC owner's action
  // via this path (including a missing/withdrawn grant).
  const action=actor.temporarySummon?chooseVerifiedSnaAutomaticAction(c.state,c.loc,c.bridge):
   actor.ownerId||actor.kind==="pc"||actor.team==="party"?null:chooseMonsterAction(c.state);
  if(!action||!permitsSnaMesaPilotCombatAction(action))return refuse("manual-action-required");
  const p=applyVerifiedSnaEngineHostAction(c.state,c.loc,c.bridge,action,opts);
  if(p&&p.state.status==="active"&&!isSnaMesaPublicBrightFlatScene({...c.s.run,combat:p.state}))return refuse("unsupported-public-state-change");
  return proposed(p);
 }catch{return refuse("invalid-host-state");}
}
/** Final release after the canonical boundary has been resumed, or battle
 * ended. Tombstone remains in combat JSON forever. No resurrection or repeat
 * start; no effect on legacy states. Host must CAS this sealed proposal. */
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
   return{publicTurn,gm:{enabled:Boolean(s.privateRun.facts?.allowWolfPilot&&policy),canEnable,canStep,canAbandon,stage,
     natureCandidates:canEnable?s.privateRun.origins.flatMap(o=>{const actor=state.combatants.find(c=>c.id===o.actorId);
       return actor?[{actorId:actor.id,name:actor.name}]:[];}):[]}};
  }
  const hero=s.ownHero,origin=s.privateRun.origins.find(o=>o.actorId===hero?.heroId&&o.ownerUserId===s.authority.userId);
  if(!hero||!origin)return{publicTurn};
  const ownCast=row?.casterActorId===hero.heroId&&row.controllerId===hero.userId;
  const entries:SnaMesaOwnerPilotView["entries"]=facts?.allowWolfPilot&&policy&&!pilot&&validOwnerSnapshot(s)?
   origin.entries.flatMap((e,i)=>prepareSnaMesaStart({type:"sna_cast_prepared",preparedEntryId:e.entryId},host).kind==="prepared-mesa-pilot"?[{preparedEntryId:e.entryId,normalIndex:i+1}]:[]):[];
  let placements:SnaMesaOwnerPilotView["placements"]=[];
  if(facts&&ownCast&&row&&ownerPlacement&&validOwnerSnapshot(s)&&row.leaseId===ownerLease(s,hero)){
   const proof=verifyCapturedOrigin(run,s.privateRun,hero,row.preparedEntryId,s.identity,true),g=geometry(s);
   if(proof&&g&&focusFacts(proof,facts)){
    const record={sessionId:row.sessionId,encounterId:row.encounterId,revision:s.identity.revision,state,casterTurn:state.round,
     actorAuthorized:true,lease:{id:row.leaseId,actorId:row.casterActorId,controllerId:row.controllerId,active:true},row};
    const candidates=canonicalSnaPlacementCells(record,proof.actor,g,row.start.casterLevel);
    // No placement oracle in restricted scenes; recheck canonical completion.
    if(candidates.length&&prepareSnaMesaCompletion({type:"sna_complete_wolf",cell:candidates[0]!},host).kind==="prepared-mesa-pilot")placements=candidates;
   }
  }
  const stage:SnaMesaOwnerPilotView["stage"]=placements.length?"placement":publicTurn?.managed?"host-managed":ownCast&&plan?.kind==="casting"&&state.combatants.find(c=>c.id===hero.heroId)?.pendingSpellCast?.summonHostPilot?"casting":entries.length?"ready":"manual";
  return{publicTurn,owner:{entries,stage,placements}};
 }catch{return {};}
}
