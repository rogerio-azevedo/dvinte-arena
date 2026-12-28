/** Private Mesa transaction adapter. No public command/route is registered.
 * The actual session store must persist captured origins at encounter start and
 * invoke only after authenticated owner, revision, active-lease/delegation checks. */
import {createHash} from "node:crypto";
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
      sourceBuild:build,selfConsent:true,preparedEntryId:input.preparedEntryId,slotCircle:input.slotCircle},context);
  }catch{return null;}
}
