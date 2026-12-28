/** Server-only private persistence companion for the R4 preparatory contract.
 * Call only from the session transaction after GM authorization. It does not
 * grant a cast, modify CombatState, or return facts to any public projection. */
import {createHash} from "node:crypto";
import type {GmEncounterRunData,GmHeroMemberView} from "@/lib/game/gm-campaign/types";
import {buildPreparedSpellEntries} from "@/lib/game/build-character";
import {effectiveDomains} from "@/lib/game/multiclass";
import {applyGrimoireCommand} from "@/lib/server/grimoire";
import {isArenaMonsterId,getMonster} from "@/lib/data/srd/monsters";
import type {CharacterBuild,Combatant} from "@/lib/rules/types";
import {DIVINE_WORD_SPECS,type DivineWordSpellId} from "@/lib/rules/spells/r4-divine-words";
import {R4GmFactsInputSchema,normalizeR4AllowedWordIds,resolveR4SceneFacts,type R4CapturedOrigin,type R4PersistedHostFacts,type R4SceneFactsRecord,type R4SceneFactsResult} from "@/lib/rules/spells/r4-scene-facts";

/** Canonical sorted JSON: JSONB is allowed to reorder keys on reload. */
function stableDigest(value:unknown):string{
 return createHash("sha256").update(JSON.stringify(value,(_key,item)=>item&&typeof item==="object"&&!Array.isArray(item)?
   Object.fromEntries(Object.keys(item).sort().map(k=>[k,item[k]])):item)).digest("hex");
}
function buildCopy(hero:GmHeroMemberView):CharacterBuild{return {...structuredClone(hero.build),id:hero.heroId,ownerId:hero.userId};}
function isWord(id:string):id is DivineWordSpellId{return Object.hasOwn(DIVINE_WORD_SPECS,id);}
/** Capture only source occurrence/grants and digest of the immutable local build
 * at encounter start. No full sheet clone added to run JSON. Ambiguous domain
 * provenance stays unresolved. Never grant based on a future edited ficha. */
export function captureR4Origins(run:GmEncounterRunData,heroes:readonly GmHeroMemberView[],identity:HostIdentity):readonly R4CapturedOrigin[]{
 const rows:R4CapturedOrigin[]=[];
 for(const hero of heroes){
  try {
  const actor=run.combat.combatants.find(c=>c.id===hero.heroId&&c.ownerId===hero.userId&&c.kind==="pc");
  const words=actor?.preparedEntries?.filter(e=>isWord(e.spellId)&&!e.viaAnyspell&&!e.preparedMetamagic&&e.circle===7&&e.progressionId==="cleric")??[];
  if(!actor||!words.length)continue;
  const build=buildCopy(hero);
  if(!build.deityId||!build.domains||new Set(build.domains).size!==build.domains.length)continue;
  // Canonical domain grant validator; intentionally do not apply returned
  // mutation or write a sheet. The campaign already validated class admission.
  if(!applyGrimoireCommand(build,{action:"set-domains",domains:build.domains}).ok)continue;
  const grantedDomains=effectiveDomains(build);
  const canonical=buildPreparedSpellEntries(build);
  const entries=words.flatMap(entry=>{
    if(!canonical.some(c=>c.entryId===entry.entryId&&c.spellId===entry.spellId&&c.circle===7&&c.progressionId==="cleric"&&c.domainRestricted===entry.domainRestricted))return [];
    if(!isWord(entry.spellId))return [];
    const spec=DIVINE_WORD_SPECS[entry.spellId];
    const matching=grantedDomains.filter(d=>spec.levelsByList[d as keyof typeof spec.levelsByList]===7);
    if(entry.domainRestricted&&matching.length!==1)return [];
    if(!entry.domainRestricted&&spec.levelsByList.cleric!==7)return [];
    return [{entryId:entry.entryId,spellId:entry.spellId,domainRestricted:entry.domainRestricted,...(entry.domainRestricted?{exactDomainId:matching[0]}:{})}];
  });
  if(entries.length)rows.push({campaignId:identity.campaignId,sessionId:identity.sessionId,runId:identity.runId,encounterId:run.encounterId,revisionId:run.revisionId,capturedAtRevision:identity.revision,actorId:actor.id,buildHash:stableDigest(build),grantedDomains,deityId:build.deityId,entries});
  } catch { /* Optional R4 proof failure must not block legacy encounter start. */ }
 }
 return rows;
}
/** No global fallback. Future B3 host may mint source proof only after exact
 * campaign-local build digest and entry provenance still match captured start. */
export function verifyR4CapturedOrigin(run:GmEncounterRunData,hero:GmHeroMemberView,entryId:string,identity:HostIdentity){
 const captured=run.r4CapturedOrigins?.find(s=>s.actorId===hero.heroId);
 const actor=run.combat.combatants.find(c=>c.id===hero.heroId&&c.ownerId===hero.userId);
 const entry=captured?.entries.find(e=>e.entryId===entryId);
 if(!captured||!actor||!entry||captured.campaignId!==identity.campaignId||captured.sessionId!==identity.sessionId||captured.runId!==identity.runId||captured.encounterId!==run.encounterId||captured.revisionId!==run.revisionId||captured.capturedAtRevision>identity.revision||stableDigest(buildCopy(hero))!==captured.buildHash||
   !actor.preparedEntries?.some(e=>e.entryId===entryId&&e.spellId===entry.spellId&&!e.spent&&e.circle===7&&e.progressionId==="cleric"&&e.domainRestricted===entry.domainRestricted&&!e.viaAnyspell&&!e.preparedMetamagic))return null;
 const build=buildCopy(hero);
 if(stableDigest(effectiveDomains(build))!==stableDigest(captured.grantedDomains)||build.deityId!==captured.deityId||!isWord(entry.spellId))return null;
 const matching=captured.grantedDomains.filter(d=>DIVINE_WORD_SPECS[entry.spellId as DivineWordSpellId].levelsByList[d as keyof typeof DIVINE_WORD_SPECS[DivineWordSpellId]["levelsByList"]]===7);
 if(entry.domainRestricted&&(matching.length!==1||entry.exactDomainId!==matching[0]))return null;
 return {captured,entry,build};
}
type HostIdentity={campaignId:string;sessionId:string;runId:string;revision:number};
function sceneKey(run:GmEncounterRunData,id:HostIdentity):string{
 return stableDigest({campaignId:id.campaignId,sessionId:id.sessionId,runId:id.runId,encounterId:run.encounterId,revisionId:run.revisionId,mapRef:run.mapRef,mapPresetId:run.mapPresetId,map:run.combat.map});
}
function binding(actor:Combatant):R4SceneFactsRecord["actors"][number]["binding"] {
 if(actor.kind==="pc"&&actor.ownerId)return {kind:"encounter-build",buildId:actor.id};
 if(actor.kind==="monster"&&actor.templateId&&isArenaMonsterId(actor.templateId)&&getMonster(actor.templateId).id===actor.templateId)return {kind:"srd-template",templateId:actor.templateId};
 return {kind:"gm-unit",unitSourceId:actor.id};
}
function provenance(id:HostIdentity,actorId?:string){
 return {kind:"gm-adjudicated" as const,reference:stableDigest({run:id.runId,revision:id.revision,actorId:actorId??"scene"}),revision:String(id.revision)};
}
/** Construct from validated explicit GM adjudication; source bindings and
 * provenance stamped by the host and cannot be submitted through schema. */
export function authorR4HostFacts(run:GmEncounterRunData,identity:HostIdentity,gmUserId:string,input:unknown):R4PersistedHostFacts|null{
 const parsed=R4GmFactsInputSchema.safeParse(input);
 if(!parsed.success||!gmUserId||!Number.isSafeInteger(identity.revision)||identity.revision<0)return null;
 const facts=parsed.data;
 const actors:R4SceneFactsRecord["actors"]=[];
 for(const f of facts.actors){
  const actual=run.combat.combatants.find(c=>c.id===f.actorId);
  if(!actual)return null;
  const {subtypes,...remaining}=f;
  actors.push({...remaining,binding:binding(actual),provenance:provenance(identity,f.actorId),subtypeEvidence:{kind:"explicit-source",subtypes}});
 }
 const pilotEnabled=facts.allowWordPilot===true&&facts.publicPilotEligibilityConsent===true;
 if(!pilotEnabled&&facts.allowedWordIds&&facts.allowedWordIds.length>0)return null;
 let allowedWordIds:readonly DivineWordSpellId[]|undefined;
 if(pilotEnabled&&facts.allowedWordIds!==undefined){
  const normalized=normalizeR4AllowedWordIds(facts.allowedWordIds);
  if(!normalized)return null;
  allowedWordIds=normalized;
 }
 const record:R4SceneFactsRecord={version:"r4-scene-facts-v1",encounterId:identity.runId,sceneSourceKey:sceneKey(run,identity),currentRevision:identity.revision,
   currentPlaneId:facts.currentPlaneId,currentPlaneIsTransitive:facts.currentPlaneIsTransitive,planeProvenance:provenance(identity),actors};
 const body={version:"r4-host-facts-v1" as const,campaignId:identity.campaignId,sessionId:identity.sessionId,runId:identity.runId,authoredByGmUserId:gmUserId,combatHash:stableDigest(run.combat),record,...(facts.allowWordPilot===true?{allowWordPilot:true as const}:{}),...(pilotEnabled?{publicPilotEligibilityConsent:true as const}:{}),...(allowedWordIds?{allowedWordIds}:{})};
 const stored:R4PersistedHostFacts={...body,factsHash:stableDigest(body)};
 // At least one caster actor required for validation; using any actor only
 // checks entire record, no runtime eligibility or effects.
 const first=run.combat.combatants[0];
 if(!first||resolveR4PersistedFacts({...run,r4HostFacts:stored},identity,first.id).kind!=="verified")return null;
 return stored;
}
/** Verify only host-record integrity and revision, without inspecting target
 * outcomes or facts. Used for the authorized owner attempt projection. */
export function verifyR4FactsEnvelope(run:GmEncounterRunData,identity:HostIdentity):R4PersistedHostFacts|null{
 const stored=run.r4HostFacts;
 if(!stored||stored.version!=="r4-host-facts-v1"||stored.campaignId!==identity.campaignId||stored.sessionId!==identity.sessionId||
    stored.runId!==identity.runId||!stored.authoredByGmUserId||stored.combatHash!==stableDigest(run.combat)||
    stored.record.currentRevision!==identity.revision||stored.record.encounterId!==identity.runId||stored.record.sceneSourceKey!==sceneKey(run,identity))return null;
 if(stored.allowedWordIds!==undefined&&(!(stored.allowWordPilot===true&&stored.publicPilotEligibilityConsent===true)||!normalizeR4AllowedWordIds(stored.allowedWordIds)))return null;
 const {factsHash,...body}=stored;
 return factsHash===stableDigest(body)?stored:null;
}
/** Internal read from authenticated host row under CAS. Returning manual on
 * stale revision, state, actor identity or provenance is mandatory. Not an
 * auth boundary by itself; never call with player-provided run JSON. */
export function resolveR4PersistedFacts(run:GmEncounterRunData,identity:HostIdentity,casterId:string):R4SceneFactsResult{
 const stored=verifyR4FactsEnvelope(run,identity);
 if(!stored){
   const raw=run.r4HostFacts;if(raw){const {factsHash,...body}=raw;if(factsHash!==stableDigest(body))return {kind:"manual",reason:"private-host-facts-digest-mismatch"};}
   return {kind:"manual",reason:"private-host-facts-absent-or-stale"};
 }
 return resolveR4SceneFacts(stored.record,run.combat,casterId,{
   encounterId:identity.runId,sceneSourceKey:sceneKey(run,identity),currentRevision:identity.revision,
   verifySceneProvenance:r=>stableDigest(r.planeProvenance)===stableDigest(provenance(identity)),
   verifyActorProvenance:f=>{
     const actor=run.combat.combatants.find(c=>c.id===f.actorId);
     return Boolean(actor&&stableDigest(f.binding)===stableDigest(binding(actor))&&stableDigest(f.provenance)===stableDigest(provenance(identity,f.actorId)));
   },
 });
}
