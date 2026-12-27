/**
 * C4A Mesa host-only prepared SNA I/wolf proof and command preparation.
 * Not registered in GmSessionCommand, GM store, API or UI. Current GM
 * transaction must supply authenticated/membership/run/lease facts under
 * its existing locks; these are not fields of a player request.
 */
import {createHash} from "node:crypto";
import {z} from "zod";
import type {GmEncounterRunData,GmHeroMemberView} from "@/lib/game/gm-campaign/types";
import {buildPreparedSpellEntries,summarizeBuild} from "@/lib/game/build-character";
import {computeCircleSlotCapacity} from "@/lib/game/grimoire-view";
import {effectiveCasterProgressions} from "@/lib/game/multiclass";
import {getDeity} from "@/lib/data/srd/deities";
import {findCompendiumEntry} from "@/lib/data/compendium/query";
import {isCombatantInvisible} from "@/lib/rules/vision";
import {hasBlockingPendingRolls,hasPendingCombatResolution} from "@/lib/rules/interactive-rolls/core";
import {prepareVerifiedSnaEngineStart,prepareVerifiedSnaEngineCompletion,type SnaCanonicalEngineHost} from "@/lib/rules/combat/engine";
import {getSummonHostRow} from "@/lib/rules/spells/p3b-summoning/state-reducer";
import {summonHostStateFingerprint,type SummonHostLocator} from "@/lib/rules/spells/p3b-summoning/host-lifecycle";
import {C3A_SPELL_ID,type LockedSummonCastRecord} from "@/lib/rules/spells/p3b-summoning/cast-transaction";
import type {CharacterBuild,Combatant} from "@/lib/rules/types";

const key=z.string().min(1).max(180);
/** Owner DTO: exact preparation only; actor, spell, source, controller,
 * action id, host facts, clock and quantity are derived by the host. */
export const SnaMesaStartSchema=z.object({type:z.literal("sna_cast_prepared"),preparedEntryId:key}).strict();
/** Owner DTO at the real completion boundary: choose one board cell only.
 * The already stored occurrence determines every other field. */
export const SnaMesaCompletionSchema=z.object({type:z.literal("sna_complete_wolf"),cell:z.object({x:z.number().int().nonnegative(),y:z.number().int().nonnegative()}).strict()}).strict();
export const SnaMesaFactsInputSchema=z.discriminatedUnion("allowWolfPilot",[
 z.object({allowWolfPilot:z.literal(true),terrain:z.literal("verified-dry-flat-ground"),natureDevotionActorIds:z.array(key).max(32)}).strict(),
 z.object({allowWolfPilot:z.literal(false)}).strict(),
]);
export type SnaMesaFactsInput=z.infer<typeof SnaMesaFactsInputSchema>;
export type SnaMesaStartInput=z.infer<typeof SnaMesaStartSchema>;
export type SnaMesaCompletionInput=z.infer<typeof SnaMesaCompletionSchema>;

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
const stableDigest=(v:unknown)=>createHash("sha256").update(JSON.stringify(v,(_key,x)=>x&&typeof x==="object"&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x)).digest("hex");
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
 if(f.allowWolfPilot&&(hasBlockingPendingRolls(run.combat)||hasPendingCombatResolution(run.combat)||!isSnaMesaPublicBrightFlatScene(run)||run.combat.temporarySummonsHost?.enginePilot||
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
 phase:"combat"|"scene"|"closed";runActive:boolean;paused:boolean;pendingSceneRequests:boolean;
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
  if(!facts||run.combat.temporarySummonsHost?.enginePilot||run.combat.initiative[run.combat.turnIndex]?.id!==hero.heroId||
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
