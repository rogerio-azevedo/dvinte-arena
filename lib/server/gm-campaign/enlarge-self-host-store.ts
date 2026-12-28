/** Private Mesa transaction adapter. No public command/route is registered.
 * The actual session store must persist captured origins at encounter start and
 * invoke only after authenticated owner, revision, active-lease/delegation checks. */
import {createHash} from "node:crypto";
import {ENLARGE_SELF_D1,validCarryStructure} from "@/lib/rules/spells/enlarge-person/carry";
import {z} from "zod";
import {canAct} from "@/lib/rules/conditions";
import {hasBlockingPendingRolls,hasPendingCombatResolution} from "@/lib/rules/interactive-rolls/core";
import type {GmEncounterRunData,GmHeroMemberView} from "@/lib/game/gm-campaign/types";
import {beginVerifiedArcaneEnlargeSelfCast} from "@/lib/rules/combat/engine";
import {effectiveDomains} from "@/lib/game/multiclass";
import {isR4PublicScene} from "./r4-host-runtime-store";
import type {ArcaneEnlargeSelfHostContext} from "@/lib/rules/spells/enlarge-person/arcane-self";

type OriginIdentity={campaignId:string;sessionId:string;runId:string;revision:number};
export interface ArcaneEnlargeSelfCapturedOrigin extends OriginIdentity{
  actorId:string;ownerUserId:string;encounterId:string;revisionId:string;buildHash:string;
}
function buildCopy(hero:GmHeroMemberView){return {...structuredClone(hero.build),id:hero.heroId,ownerId:hero.userId};}
function digest(value:unknown){
  return createHash("sha256").update(JSON.stringify(value,(_key,v)=>v&&typeof v==="object"&&!Array.isArray(v)?
    Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)).digest("hex");
}
/** At encounter start only: immutable source digest, no extra full sheet in run.
 * Reject ambiguous scope; a future edited sheet does not mint cast evidence. */
export function captureArcaneEnlargeSelfOrigins(run:GmEncounterRunData,heroes:readonly GmHeroMemberView[],id:OriginIdentity){
  if(!isR4PublicScene(run)||run.combat.round!==1||run.combat.actionLog.length>0||run.combat.interactiveRolls?.sessionId!==id.sessionId)return [];
  return heroes.flatMap(hero=>{
    const build=buildCopy(hero),actor=run.combat.combatants.find(c=>c.id===hero.heroId&&c.ownerId===hero.userId&&c.kind==="pc");
    if(!actor||(!["wizard","sorcerer"].includes(build.classId)&&!effectiveDomains(build).includes("domain:strength")))return [];
    return [{...id,actorId:actor.id,ownerUserId:hero.userId,encounterId:run.encounterId,revisionId:run.revisionId,buildHash:digest(build)} satisfies ArcaneEnlargeSelfCapturedOrigin];
  });
}
export interface ArcaneEnlargePilotRunInput{
  run:GmEncounterRunData;captured:readonly ArcaneEnlargeSelfCapturedOrigin[];
  campaignId:string;runId:string;context:ArcaneEnlargeSelfHostContext;hero:GmHeroMemberView;
  actorId:string;requesterUserId:string;actionId:string;preparedEntryId?:string;slotCircle?:1;selfConsent:true;
  /** Trusted transaction flags, never supplied by UI/API payload. */
  hostOwnerAuthorizationVerified:true;hostOptIn:true;
}
export function startArcaneEnlargeSelfFromRun(input:ArcaneEnlargePilotRunInput){
  const {run,context,hero}=input;
  if(!input.hostOptIn||!input.hostOwnerAuthorizationVerified||!input.selfConsent||
     !isR4PublicScene(run)||hero.heroId!==input.actorId||hero.userId!==input.requesterUserId)return null;
  const captured=input.captured.find(o=>o.actorId===input.actorId&&o.ownerUserId===input.requesterUserId);
  const build=buildCopy(hero);
  if(!captured||captured.campaignId!==input.campaignId||captured.sessionId!==context.sessionId||
    captured.runId!==input.runId||captured.encounterId!==run.encounterId||captured.revisionId!==run.revisionId||
    captured.revision>context.currentRevision||captured.buildHash!==digest(build))return null;
  try{
    return beginVerifiedArcaneEnlargeSelfCast(run.combat,{actionId:input.actionId,actorId:input.actorId,
      ownerUserId:input.requesterUserId,sessionId:context.sessionId,expectedRevision:context.currentRevision,
      sourceBuild:build,selfConsent:true,preparedEntryId:input.preparedEntryId,slotCircle:input.slotCircle},{...context,sourceRunId:input.runId});
  }catch{return null;}
}


/** Only private direct-store callers in staged QA. HTTP schema does not accept
 * these command types. Parsing stays strict even for direct untyped callers. */
export const stagedEnlargeCommandSchema=z.discriminatedUnion("type",[
  z.object({type:z.literal("gm_enlarge_self_opt_in"),enabled:z.boolean()}).strict(),
  z.object({type:z.literal("enlarge_self_cast_prepared"),actorId:z.string().min(1).max(180),preparedEntryId:z.literal("prep:cleric:1:dom:enlarge-person"),selfConsent:z.literal(true)}).strict(),
  z.object({type:z.literal("enlarge_self_cancel"),actorId:z.string().min(1).max(180)}).strict(),
  z.object({type:z.literal("enlarge_self_dismiss"),actorId:z.string().min(1).max(180),effectId:z.string().min(1).max(300)}).strict(),
]);
/** Offer is a private owner-only attempt, NOT a geometry/threat oracle. */
export function offerEnlargeSelfDomainAttempt(input:Omit<ArcaneEnlargePilotRunInput,"actionId"|"selfConsent"|"preparedEntryId"|"slotCircle">){
 const {run,hero,context}=input;
 if(!run.enlargeSelfPilotOptIn||!input.hostOptIn||!input.hostOwnerAuthorizationVerified||hero.userId!==input.requesterUserId||hero.heroId!==input.actorId)return null;
 const actor=run.combat.combatants.find(c=>c.id===input.actorId&&c.ownerId===input.requesterUserId&&c.kind==="pc");
 if(!actor)return null;
 const captured=input.captured.find(o=>o.actorId===actor.id&&o.ownerUserId===input.requesterUserId);
 if(!captured||captured.campaignId!==input.campaignId||captured.sessionId!==context.sessionId||captured.runId!==input.runId||
   captured.encounterId!==run.encounterId||captured.revisionId!==run.revisionId||captured.revision>context.currentRevision||captured.buildHash!==digest(buildCopy(hero)))return null;
 const pending=Boolean(actor.pendingSpellCast?.arcaneEnlargeSelf);
 const entries=!pending&&run.combat.status==="active"&&run.combat.initiative[run.combat.turnIndex]?.id===actor.id&&canAct(actor)&&
   !actor.usedStandard&&!actor.usedMove&&!actor.usedFullRound&&!hasBlockingPendingRolls(run.combat)&&!hasPendingCombatResolution(run.combat)&&
   effectiveDomains(hero.build).includes("domain:strength")?(actor.preparedEntries??[]).filter(e=>e.entryId==="prep:cleric:1:dom:enlarge-person"&&!e.spent&&e.domainRestricted&&!e.viaAnyspell&&!e.preparedMetamagic).map(e=>({actorId:actor.id,preparedEntryId:e.entryId})):[];
 return {entries,pending};
}

/** Validate persisted carry against the actual original finished run and
 * current server-owned hero vitals. No public metadata or client proof. */
export function verifyEnlargeSelfCarriedOrigin(input:{campaignId:string;hero:GmHeroMemberView;effect:import("@/lib/rules/types").ActiveEffect;
  source: {id:string;campaignId:string;sessionId:string;status:string;data:GmEncounterRunData}|undefined}):boolean{
  const {campaignId,hero,effect,source}=input;
  const receipt=effect.enlargeSelfCarryReceipt;
  if(!receipt||!source||source.id!==receipt.sourceRunId||source.campaignId!==campaignId||source.status!=="finished"||
    !validCarryStructure(effect,hero.heroId)||!hero.vitals.spentPreparedEntryIds?.includes(ENLARGE_SELF_D1))return false;
  const run=source.data;
  const captured=run.enlargeSelfCapturedOrigins?.some(o=>o.campaignId===campaignId&&o.sessionId===source.sessionId&&o.runId===source.id&&o.actorId===hero.heroId&&o.ownerUserId===hero.userId&&o.encounterId===run.encounterId&&o.revisionId===run.revisionId);
  const actor=run.combat.combatants.find(c=>c.id===hero.heroId&&c.ownerId===hero.userId);
  const original=actor?.activeEffects?.find(e=>e.id===effect.id&&e.enlargeSelfCarryReceipt?.sourceRunId===receipt.sourceRunId&&
    e.enlargeSelfCarryReceipt.castId===receipt.castId&&e.enlargeSelfCarryReceipt.entryId===receipt.entryId);
  if(!captured||!actor||!original||!validCarryStructure(original,hero.heroId)||
    !run.combat.enlargeSelfStartedIds?.includes(receipt.castId)||!run.combat.enlargePersonSettlementReceipts?.includes(`arcane-self:${receipt.castId}`)||
    !actor.preparedEntries?.some(e=>e.entryId===ENLARGE_SELF_D1&&e.spent&&e.domainRestricted&&e.spellId==="enlarge-person"))return false;
  const snap=effect.sizeGrowthSnapshot,originalSnap=original.sizeGrowthSnapshot;
  return !!snap&&!!originalSnap&&effect.casterLevel===original.casterLevel&&effect.remainingSeconds!<=original.remainingSeconds!&&
    snap.previousSize===originalSnap.previousSize&&snap.newSize===originalSnap.newSize&&snap.previousReachFeet===originalSnap.previousReachFeet&&snap.newReachFeet===originalSnap.newReachFeet;
}
