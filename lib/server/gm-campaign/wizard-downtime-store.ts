/** B2a/B2b authorized downtime store. Pilot flags OFF by default:
 * - MCP_WIZARD_DOWNTIME_ENABLED=true: B2a session-bound window (open/advance/close, tasks=[]).
 * - MCP_WIZARD_DOWNTIME_TASKS_ENABLED=true (+ B2a + C1B): B2b task lifecycle,
 *   real resource holds (gm_wizard_resource_hold + gm_hero.wizard_downtime_hold_id),
 *   durable monotonic campaign clock across sessions, and cross-session rebind.
 * Never calls wall time a game interval. Auth wall clock governs consent TTL only. */
import {createHash,randomUUID} from "node:crypto";
import {and,asc,desc,eq,gt,inArray,isNull,or,sql} from "drizzle-orm";
import {z} from "zod";
import {db} from "@/lib/db/client";
import {
 arena,arenaParticipant,gmCampaign,gmCommand,gmCopilotCombatDelegation,gmEncounterRun,gmEvent,gmHero,gmMember,gmPcControlLease,gmPeerDelegationLease,gmSession,
 gmWizardCampaignClock,gmWizardDowntimeApproval,gmWizardDowntimeQuote,gmWizardDowntimeTickLog,gmWizardDowntimeWindow,gmWizardResourceHold,
 gmWizardStudyEvidence,lobby,lobbyPlayer,type DowntimeExecutionReceipt,type DowntimeRebindRequest,
} from "@/lib/db/schema";
import {lockGmCampaignEconomyTx} from "@/lib/server/economy-locks";
import {advanceHeroVitalsGameTime} from "@/lib/game/gm-campaign/engine";
import {
 DowntimeRequestSchema,downtimeFingerprint,downtimeRequestFingerprint,isConfirmedDowntimeProposal,proposeWizardDowntime,
 type DowntimeHost,type DowntimeHostSnapshot,type DowntimeRequest,type DowntimeTask,
} from "@/lib/server/wizard-downtime-lifecycle";
import {proposeWizardResourceGuard} from "@/lib/server/wizard-resource-hold-guard";
import {quoteWizardVolumeInscription,type WizardVolumeInscriptionInput} from "@/lib/server/wizard-spellbook-volumes";
import {GmCampaignError} from "./errors";
import {loadVerifiedMesaSpellbookSnapshotInTx} from "./wizard-spellbook-store";

type Tx=Parameters<Parameters<typeof db.transaction>[0]>[0];
type Quote=typeof gmWizardDowntimeQuote.$inferSelect;
type WindowRow=typeof gmWizardDowntimeWindow.$inferSelect;
type ClockRow=typeof gmWizardCampaignClock.$inferSelect;
type Role="gm-time"|"owner-time";
type ClockMode="session"|"campaign";

const PILOT_MAX_SECONDS=7*86400,QUOTE_TTL_MS=5*60_000;
const idSchema=z.string().min(1).max(180);
const secondsSchema=z.number().int().positive().max(PILOT_MAX_SECONDS);

const b2aCommandSchema=z.discriminatedUnion("kind",[
 z.object({kind:z.literal("open"),budgetSeconds:secondsSchema}).strict(),
 z.object({kind:z.literal("advance"),seconds:secondsSchema}).strict(),
 z.object({kind:z.literal("close")}).strict(),
]);

const b2bCommandSchema=z.discriminatedUnion("kind",[
 z.object({kind:z.literal("open"),budgetSeconds:secondsSchema,clockMode:z.enum(["session","campaign"]).optional()}).strict(),
 z.object({kind:z.literal("begin-study"),taskId:idSchema,heroId:idSchema,sourceInstanceId:idSchema,destinationBookInstanceId:idSchema,spellId:idSchema,decipherReceiptId:idSchema}).strict(),
 z.object({kind:z.literal("advance"),seconds:secondsSchema,environmentSafe:z.boolean().optional()}).strict(),
 z.object({kind:z.literal("interrupt"),taskId:idSchema}).strict(),
 z.object({kind:z.literal("resume"),taskId:idSchema}).strict(),
 z.object({kind:z.literal("settle-study"),taskId:idSchema,studyReceiptId:idSchema}).strict(),
 z.object({kind:z.literal("begin-writing"),taskId:idSchema}).strict(),
 z.object({kind:z.literal("cancel-task"),taskId:idSchema}).strict(),
 z.object({kind:z.literal("rebind-session"),targetSessionId:idSchema.nullable()}).strict(),
 z.object({kind:z.literal("close")}).strict(),
]);

type ParsedInputCommand=z.infer<typeof b2bCommandSchema>;

const rebindRequestSchema=z.object({
 campaignId:idSchema,clockId:idSchema,windowId:idSchema,
 expectedWindowRevision:z.number().int().nonnegative(),expectedWindowFingerprint:z.string().regex(/^[a-f0-9]{64}$/),
 expectedClockRevision:z.number().int().nonnegative(),expectedGameSeconds:z.number().int().nonnegative(),
 actionId:idSchema,
 command:z.object({
  kind:z.literal("rebind-session"),
  targetSessionId:idSchema.nullable(),
  targetSessionRevision:z.number().int().nonnegative().nullable(),
  targetSessionClockSeconds:z.number().int().nonnegative().nullable(),
 }).strict(),
}).strict();

const deny=():never=>{throw new GmCampaignError("Downtime indisponível; consulte o Mestre.",409);};
const authDeny=():never=>{throw new GmCampaignError("Downtime indisponível.",403);};
function flag(){if(process.env.GM_CAMPAIGN_ENABLED!=="true"||process.env.MCP_WIZARD_DOWNTIME_ENABLED!=="true")throw new GmCampaignError("Downtime indisponível.",404);}
export function isWizardDowntimeTasksEnabled(env:Record<string,string|undefined>=process.env):boolean{
 return env.GM_CAMPAIGN_ENABLED==="true"&&env.MCP_WIZARD_DOWNTIME_ENABLED==="true"&&env.MCP_WIZARD_DOWNTIME_TASKS_ENABLED==="true";
}
function isRebindRequest(req:DowntimeRequest|DowntimeRebindRequest):req is DowntimeRebindRequest{
 return req.command.kind==="rebind-session";
}
function stable(v:unknown):string{
 if(v===null||typeof v!=="object")return JSON.stringify(v)??"undefined";
 if(Array.isArray(v))return "["+v.map(stable).join(",")+"]";
 const o=v as Record<string,unknown>;
 return "{"+Object.keys(o).filter(k=>o[k]!==undefined).sort().map(k=>JSON.stringify(k)+":"+stable(o[k])).join(",")+"}";
}
const hash=(v:unknown)=>createHash("sha256").update(stable(v)).digest("hex");
function requestFingerprintFor(req:DowntimeRequest|DowntimeRebindRequest,actorUserId:string):string{
 return isRebindRequest(req)?hash({request:req,actorUserId}):downtimeRequestFingerprint(req,actorUserId);
}
function clockSeconds(scene:typeof gmSession.$inferSelect["scene"]):number|null{
 const clock=scene.explorationClock;
 if(!clock)return null;
 const value=clock.elapsedSeconds??clock.elapsedMinutes*60;
 return Number.isSafeInteger(value)&&value>=0&&value<Number.MAX_SAFE_INTEGER?value:null;
}
async function lockedMembership(tx:Tx,campaignId:string){
 const [campaign]=await tx.select().from(gmCampaign).where(eq(gmCampaign.id,campaignId)).for("update");
 if(!campaign||campaign.status!=="active")return authDeny();
 const members=await tx.select().from(gmMember).where(eq(gmMember.campaignId,campaignId)).orderBy(asc(gmMember.userId)).for("update");
 const gm=members.find(m=>m.userId===campaign.ownerId&&m.status==="active"&&m.role==="gm");
 if(!gm)return authDeny();
 return {campaign,members,gmUserId:gm.userId};
}
type Membership=Awaited<ReturnType<typeof lockedMembership>>;
const activeMember=(m:Membership,userId:string)=>m.members.some(x=>x.userId===userId&&x.status==="active");
async function currentQuoteRole(tx:Tx,m:Membership,q:Quote,userId:string,role:Role):Promise<boolean>{
 if(!activeMember(m,userId)||!rolesFor(q,userId).includes(role))return false;
 if(role==="gm-time")return m.gmUserId===userId;
 const [hero]=await tx.select({id:gmHero.id}).from(gmHero).where(and(eq(gmHero.campaignId,m.campaign.id),eq(gmHero.ownerId,userId),eq(gmHero.status,"active"),isNull(gmHero.archivedAt))).limit(1);
 return !!hero;
}
async function hasCurrentQuoteRole(tx:Tx,m:Membership,q:Quote,userId:string):Promise<boolean>{
 return await currentQuoteRole(tx,m,q,userId,"gm-time")||await currentQuoteRole(tx,m,q,userId,"owner-time");
}
async function lockedOpenWindow(tx:Tx,campaignId:string):Promise<WindowRow|null>{
 const rows=await tx.select().from(gmWizardDowntimeWindow).where(and(eq(gmWizardDowntimeWindow.campaignId,campaignId),eq(gmWizardDowntimeWindow.status,"open"))).for("update");
 if(rows.length>1)return deny();return rows[0]??null;
}
async function lockedCampaignClock(tx:Tx,campaignId:string):Promise<ClockRow|null>{
 const [row]=await tx.select().from(gmWizardCampaignClock).where(eq(gmWizardCampaignClock.campaignId,campaignId)).for("update");
 return row??null;
}
async function assertNoConflictingActivities(tx:Tx,campaignId:string){
 const runs=await tx.select({id:gmEncounterRun.id}).from(gmEncounterRun).where(and(eq(gmEncounterRun.campaignId,campaignId),inArray(gmEncounterRun.status,["active","paused"]))).orderBy(asc(gmEncounterRun.id)).for("update");
 if(runs.length)return deny();
 const now=new Date();
 const [activeArena]=await tx.select({id:arena.id}).from(arenaParticipant).innerJoin(arena,eq(arena.id,arenaParticipant.arenaId)).where(and(eq(arenaParticipant.sourceCampaignId,campaignId),eq(arena.status,"active"))).limit(1);
 const [activeLobby]=await tx.select({id:lobby.id}).from(lobbyPlayer).innerJoin(lobby,eq(lobby.id,lobbyPlayer.lobbyId)).where(and(eq(lobbyPlayer.gmCampaignId,campaignId),inArray(lobby.status,["open","running"]))).limit(1);
 const [activeLease]=await tx.select({id:gmPcControlLease.id}).from(gmPcControlLease).where(and(eq(gmPcControlLease.campaignId,campaignId),eq(gmPcControlLease.status,"active"),isNull(gmPcControlLease.revokedAt),gt(gmPcControlLease.expiresAt,now))).limit(1);
 const [peerLease]=await tx.select({id:gmPeerDelegationLease.id}).from(gmPeerDelegationLease).where(and(eq(gmPeerDelegationLease.campaignId,campaignId),eq(gmPeerDelegationLease.status,"active"),isNull(gmPeerDelegationLease.revokedAt),gt(gmPeerDelegationLease.expiresAt,now))).limit(1);
 const [activeDelegation]=await tx.select({id:gmCopilotCombatDelegation.id}).from(gmCopilotCombatDelegation).where(and(eq(gmCopilotCombatDelegation.campaignId,campaignId),inArray(gmCopilotCombatDelegation.status,["active","paused_for_gm"]),gt(gmCopilotCombatDelegation.expiresAt,now))).limit(1);
 if(activeArena||activeLobby||activeLease||peerLease||activeDelegation)return deny();
}

async function lockedPartyHeroes(tx:Tx,m:Membership){
 const heroes=await tx.select().from(gmHero).where(and(eq(gmHero.campaignId,m.campaign.id),eq(gmHero.status,"active"),isNull(gmHero.archivedAt))).orderBy(asc(gmHero.id)).for("update");
 if(!heroes.length||heroes.some(h=>!activeMember(m,h.ownerId)))return deny();
 const participants=heroes.map(h=>({heroId:h.id,ownerUserId:h.ownerId})).sort((a,b)=>a.heroId.localeCompare(b.heroId));
 const ownerUserIds=[...new Set(participants.map(p=>p.ownerUserId))].sort();
 return {heroes,participants,ownerUserIds};
}

async function lockedScene(tx:Tx,m:Membership,sessionId:string|null,window:WindowRow|null,clockMode:ClockMode,options?:{allowRebindClosedSession?:boolean}){
 const campaignId=m.campaign.id;
 const openSessions=await tx.select().from(gmSession).where(and(eq(gmSession.campaignId,campaignId),or(isNull(gmSession.closedAt),inArray(gmSession.phase,["scene","combat","paused"])))).orderBy(asc(gmSession.id)).for("update");
 const cclock=await lockedCampaignClock(tx,campaignId);
 await assertNoConflictingActivities(tx,campaignId);
 const {heroes,participants,ownerUserIds}=await lockedPartyHeroes(tx,m);

 let session:typeof gmSession.$inferSelect|null=null;
 let sessionClockSec:number|null=null;
 let gameSeconds:number;
 let clockId:string;
 let clockRevision:number;
 let phase:"scene"|"between-sessions";

 if(clockMode==="session"){
  if(!sessionId)return deny();
  const s=openSessions[0];
  if(openSessions.length!==1||!s||s.id!==sessionId||s.phase!=="scene"||s.closedAt!==null||s.activeRunId!==null||s.pausedReason!==null||s.scene.pendingCheckRequests?.length||
   !Number.isInteger(s.revision)||s.revision<0||s.revision>=2147483647)return deny();
  const sec=clockSeconds(s.scene);if(sec===null)return deny();
  session=s;sessionClockSec=sec;gameSeconds=sec;clockId=s.id;clockRevision=window?.data.clockRevision??s.revision;phase="scene";
 }else{
  // Durable campaign monotonic clock mode (B2b)
  if(!isWizardDowntimeTasksEnabled())return deny();
  clockId=`campaign:${campaignId}`;
  if(sessionId!==null){
   const s=openSessions[0];
   if(openSessions.length!==1||!s||s.id!==sessionId||s.phase!=="scene"||s.closedAt!==null||s.activeRunId!==null||s.pausedReason!==null||s.scene.pendingCheckRequests?.length||
    !Number.isInteger(s.revision)||s.revision<0||s.revision>=2147483647)return deny();
   const sec=clockSeconds(s.scene);if(sec===null)return deny();
   session=s;sessionClockSec=sec;phase="scene";
   if(cclock){
    if(window&&!options?.allowRebindClosedSession&&(cclock.anchoredSessionId!==s.id||cclock.anchoredSessionRevision!==s.revision||cclock.anchoredSessionClockSeconds!==sec))return deny();
    gameSeconds=cclock.totalGameSeconds;clockRevision=cclock.clockRevision;
   }else{
    gameSeconds=sec;clockRevision=s.revision;
   }
  }else{
   // Between-sessions mode: requires ZERO open sessions
   if(openSessions.length!==0)return deny();
   phase="between-sessions";
   gameSeconds=cclock?cclock.totalGameSeconds:0;
   clockRevision=cclock?cclock.clockRevision:0;
  }
 }

 if(window){
  if(window.clockMode!==clockMode||window.gmUserId!==m.gmUserId||window.windowRevision!==window.data.revision||
   window.fingerprint!==downtimeFingerprint(window.data)||window.data.status!=="open"||
   window.data.cursorGameSeconds!==gameSeconds||window.data.clockId!==clockId||window.data.clockRevision!==clockRevision||
   stable(window.data.participants)!==stable(participants))return deny();
  if(!isWizardDowntimeTasksEnabled()&&window.data.tasks.length!==0)return deny();
  if(!options?.allowRebindClosedSession){
   if(window.sessionId!==sessionId)return deny();
   if(session&&window.sessionRevision!==session.revision)return deny();
  }
 }

 const contextFingerprint=hash({
  campaignId,clockMode,gmUserId:m.gmUserId,sessionId,sessionRevision:session?.revision??0,sessionClockSec,
  clockId,clockRevision,gameSeconds,window:window?.fingerprint??null,
  heroes:heroes.map(h=>({id:h.id,ownerId:h.ownerId,revision:h.revision,holdId:h.wizardDowntimeHoldId,build:h.build,vitals:h.vitals})),
 });
 return {session,sessionClockSec,cclock,clockMode,clockId,clockRevision,gameSeconds,phase,heroes,participants,ownerUserIds,contextFingerprint,window};
}
type Scene=Awaited<ReturnType<typeof lockedScene>>;

function rolesFor(q:Quote,userId:string):Role[]{
 return [...(q.gmUserId===userId?["gm-time" as const]:[]),...(q.ownerUserIds.includes(userId)?["owner-time" as const]:[])];
}
function participant(scene:Scene,m:Membership,userId:string){return userId===m.gmUserId||scene.ownerUserIds.includes(userId);}
function summary(q:Quote,userId:string){
 const c=q.request.command;
 const delta=c.kind==="advance"?c.seconds:0;
 return {
  quoteId:q.id,confirmationKey:q.confirmationKey,kind:c.kind,windowId:q.windowId,clockMode:q.clockMode,sessionId:q.sessionId,
  partyAdvanceSeconds:delta,beforeGameSeconds:q.request.expectedGameSeconds,afterGameSeconds:q.request.expectedGameSeconds+delta,
  ...(c.kind==="open"?{budgetSeconds:c.budgetSeconds}:{}),
  ...("taskId" in c?{taskId:c.taskId}:{}),
  ...(c.kind==="rebind-session"?{targetSessionId:c.targetSessionId}:{}),
  requiredOwnerCount:q.ownerUserIds.length,ownRoles:rolesFor(q,userId),expiresAt:q.expiresAt.toISOString(),
  status:q.status,doesNotRestoreResources:true,learnsSpell:false,
 };
}

function requiredOwnersForCommand(command:DowntimeRequest["command"]|DowntimeRebindRequest["command"],ctx:Scene):string[]{
 if(command.kind==="open"||command.kind==="advance"||command.kind==="close"||command.kind==="rebind-session")return ctx.ownerUserIds;
 if(command.kind==="begin-study")return [command.volumeInput.context.ownerUserId];
 const task=ctx.window?.data.tasks.find(t=>t.taskId===command.taskId);
 if(!task)return deny();
 return [task.ownerUserId];
}

function assertQuoteCurrent(q:Quote,ctx:Scene,m:Membership){
 const isRebind=isRebindRequest(q.request);
 if(isRebind){
  if(!isWizardDowntimeTasksEnabled()||!rebindRequestSchema.safeParse(q.request).success)return deny();
 }else{
  if(!DowntimeRequestSchema.safeParse(q.request).success)return deny();
  if(!isWizardDowntimeTasksEnabled()&&!b2aCommandSchema.safeParse(q.request.command).success)return deny();
 }
 const expectedOwners=requiredOwnersForCommand(q.request.command,ctx);
 if(q.gmUserId!==m.gmUserId||q.clockMode!==ctx.clockMode||q.sessionId!==(ctx.session?.id??null)||
  q.sessionRevision!==(ctx.session?.revision??0)||q.contextFingerprint!==ctx.contextFingerprint||
  stable(q.ownerUserIds)!==stable(expectedOwners)||
  q.requestFingerprint!==requestFingerprintFor(q.request,q.requesterUserId)||
  q.request.campaignId!==q.campaignId||q.request.clockId!==ctx.clockId||q.request.windowId!==q.windowId||
  q.request.actionId!==q.id||q.request.expectedGameSeconds!==ctx.gameSeconds||
  q.request.expectedWindowFingerprint!==(ctx.window?.fingerprint??null)||
  q.request.expectedWindowRevision!==(ctx.window?.windowRevision??null)||
  q.request.expectedClockRevision!==ctx.clockRevision||
  (q.request.command.kind==="open"?!!ctx.window:ctx.window?.id!==q.windowId)||
  !participant(ctx,m,q.requesterUserId))return deny();
}

async function lockedQuote(tx:Tx,campaignId:string,quoteId:string){
 const [q]=await tx.select().from(gmWizardDowntimeQuote).where(and(eq(gmWizardDowntimeQuote.campaignId,campaignId),eq(gmWizardDowntimeQuote.id,quoteId))).for("update");
 if(!q)return authDeny();return q;
}
function assertQuotePending(q:Quote){
 if(q.status!=="pending"||q.expiresAt.getTime()<=Date.now())return deny();
}

/** Verifies host study eligibility from live gm_wizard_study_evidence:
 * - decipherReceiptId must be an executed, passed 'decipher' record matching hero/spell/source;
 * - durable cross-window SRD 3.5 retry rule: if any prior 'study-check' failed for
 *   (campaignId, heroId, spellId), current Spellcraft rank must be >= maxFailedRank + 1. */
async function verifyStudyEligibilityInTx(
 tx:Tx,
 params:{campaignId:string;hero:typeof gmHero.$inferSelect;task:Readonly<DowntimeTask>},
):Promise<{currentSkillRank:number}|null>{
 const {campaignId,hero,task}=params;
 const rank=Number(hero.build.skillRanks?.spellcraft??0);
 if(!Number.isFinite(rank)||rank<1||!Number.isSafeInteger(rank*2))return null;
 const [dec]=await tx.select().from(gmWizardStudyEvidence).where(and(
  eq(gmWizardStudyEvidence.id,task.decipherReceiptId),
  eq(gmWizardStudyEvidence.campaignId,campaignId),
  eq(gmWizardStudyEvidence.heroId,hero.id),
  eq(gmWizardStudyEvidence.kind,"decipher"),
  eq(gmWizardStudyEvidence.passed,true),
 )).for("share");
 if(!dec||dec.spellId!==task.volumeInput.spellId||dec.sourceInstanceId!==task.volumeInput.sourceInstanceId)return null;
 const sourceItem=(hero.build.inventoryInstances??[]).find(i=>i.instanceId===task.volumeInput.sourceInstanceId);
 if(!sourceItem||sourceItem.identified!==true||sourceItem.itemId!==dec.sourceItemId)return null;

 const failedChecks=await tx.select({skillRank:gmWizardStudyEvidence.skillRank}).from(gmWizardStudyEvidence).where(and(
  eq(gmWizardStudyEvidence.campaignId,campaignId),
  eq(gmWizardStudyEvidence.heroId,hero.id),
  eq(gmWizardStudyEvidence.spellId,task.volumeInput.spellId),
  eq(gmWizardStudyEvidence.kind,"study-check"),
  eq(gmWizardStudyEvidence.passed,false),
 )).orderBy(desc(gmWizardStudyEvidence.skillRank));
 if(failedChecks.length>0){
  const maxFailedRank=failedChecks[0]!.skillRank;
  if(rank<maxFailedRank+1)return null;
 }
 return {currentSkillRank:rank};
}

/** Verifies canonical host study check evidence for settle-study. */
async function verifyStudyCheckInTx(
 tx:Tx,
 params:{campaignId:string;hero:typeof gmHero.$inferSelect;task:Readonly<DowntimeTask>;studyReceiptId:string;expectedGameSeconds:number},
):Promise<{receiptId:string;passed:boolean;skillRank:number}|null>{
 const {campaignId,hero,task,studyReceiptId,expectedGameSeconds}=params;
 const [row]=await tx.select().from(gmWizardStudyEvidence).where(and(
  eq(gmWizardStudyEvidence.id,studyReceiptId),
  eq(gmWizardStudyEvidence.campaignId,campaignId),
  eq(gmWizardStudyEvidence.heroId,hero.id),
  eq(gmWizardStudyEvidence.kind,"study-check"),
 )).for("share");
 if(!row||row.spellId!==task.volumeInput.spellId||row.sourceInstanceId!==task.volumeInput.sourceInstanceId||
  row.gameSeconds!==expectedGameSeconds||(row.taskId&&row.taskId!==task.taskId))return null;
 const sourceItem=(hero.build.inventoryInstances??[]).find(i=>i.instanceId===task.volumeInput.sourceInstanceId);
 if(!sourceItem||sourceItem.identified!==true||sourceItem.itemId!==row.sourceItemId)return null;
 return {receiptId:row.id,passed:row.passed,skillRank:row.skillRank};
}

/** Loads verified C1 quotes for active tasks under the current Tier 2 lock.
 * Internal host check only — never leaks another hero's private state. */
async function preloadTaskQuotesInTx(
 tx:Tx,
 campaignId:string,
 gmUserId:string,
 inputs:readonly WizardVolumeInscriptionInput[],
){
 const map=new Map<string,{quote:Extract<ReturnType<typeof quoteWizardVolumeInscription>,{kind:"volume-inscription-preview"}>;ledgerFingerprint:string}>();
 for(const inp of inputs){
  const key=stable(inp);
  if(map.has(key))continue;
  const loaded=await loadVerifiedMesaSpellbookSnapshotInTx(tx,{campaignId,heroId:inp.context.entityId,actorUserId:gmUserId});
  if(!loaded)continue;
  const q=quoteWizardVolumeInscription(inp,{readCurrent:()=>loaded.snapshot});
  if(q.kind==="volume-inscription-preview")map.set(key,{quote:q,ledgerFingerprint:loaded.ledgerRow.ledgerFingerprint});
 }
 return map;
}

/** Synchronizes / advances the durable monotonic campaign clock row. */
async function upsertCampaignClockInTx(
 tx:Tx,
 params:{campaignId:string;clockRevision:number;totalGameSeconds:number;sessionId:string|null;sessionRevision:number|null;sessionClockSeconds:number|null;now:Date},
){
 const existing=await lockedCampaignClock(tx,params.campaignId);
 if(existing){
  if(params.totalGameSeconds<existing.totalGameSeconds)return deny();
  await tx.update(gmWizardCampaignClock).set({
   clockRevision:params.clockRevision,
   totalGameSeconds:params.totalGameSeconds,
   anchoredSessionId:params.sessionId,
   anchoredSessionRevision:params.sessionRevision,
   anchoredSessionClockSeconds:params.sessionClockSeconds,
   updatedAt:params.now,
  }).where(eq(gmWizardCampaignClock.campaignId,params.campaignId));
 }else{
  await tx.insert(gmWizardCampaignClock).values({
   campaignId:params.campaignId,
   clockRevision:params.clockRevision,
   totalGameSeconds:params.totalGameSeconds,
   anchoredSessionId:params.sessionId,
   anchoredSessionRevision:params.sessionRevision,
   anchoredSessionClockSeconds:params.sessionClockSeconds,
   createdAt:params.now,
   updatedAt:params.now,
  });
 }
}

/** Releases active resource holds and clears hero pointers atomically. */
async function releaseTaskHoldsInTx(
 tx:Tx,
 params:{campaignId:string;windowId:string;taskIds?:readonly string[];actorUserId:string;status:"released"|"invalidated";now:Date},
){
 const activeHolds=await tx.select().from(gmWizardResourceHold).where(and(
  eq(gmWizardResourceHold.campaignId,params.campaignId),
  eq(gmWizardResourceHold.windowId,params.windowId),
  eq(gmWizardResourceHold.status,"active"),
 )).orderBy(asc(gmWizardResourceHold.heroId)).for("update");
 const targets=params.taskIds?activeHolds.filter(h=>params.taskIds!.includes(h.taskId)):activeHolds;
 for(const hold of targets){
  await tx.update(gmWizardResourceHold).set({
   status:params.status,releasedAt:params.now,releasedByUserId:params.actorUserId,
  }).where(and(eq(gmWizardResourceHold.id,hold.id),eq(gmWizardResourceHold.status,"active")));
  await tx.update(gmHero).set({wizardDowntimeHoldId:null}).where(and(
   eq(gmHero.id,hold.heroId),eq(gmHero.campaignId,params.campaignId),eq(gmHero.wizardDowntimeHoldId,hold.id),
  ));
 }
}

/** Read/prepare quote without any game-time or sheet changes. Caller identity
 * must come from the authenticated route, not from a request field. */
export async function prepareMesaDowntimeQuote(actorUserId:string,campaignId:string,sessionId:string|null,rawCommand:unknown){
 flag();
 const tasksOn=isWizardDowntimeTasksEnabled();
 const parsed=tasksOn?b2bCommandSchema.safeParse(rawCommand):b2aCommandSchema.safeParse(rawCommand);
 if(!parsed.success)return deny();
 const cmd=parsed.data as ParsedInputCommand;
 return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const m=await lockedMembership(tx,campaignId);if(!activeMember(m,actorUserId))return authDeny();
  const window=await lockedOpenWindow(tx,campaignId);

  if(cmd.kind==="rebind-session"){
   if(!tasksOn||!window||window.clockMode!=="campaign")return deny();
   const ctx=await lockedScene(tx,m,cmd.targetSessionId,window,"campaign",{allowRebindClosedSession:true});
   if(!participant(ctx,m,actorUserId))return authDeny();
   const now=new Date(),id=randomUUID();
   const req:DowntimeRebindRequest={
    campaignId,clockId:ctx.clockId,windowId:window.id,
    expectedWindowRevision:window.windowRevision,expectedWindowFingerprint:window.fingerprint,
    expectedClockRevision:ctx.clockRevision,expectedGameSeconds:ctx.gameSeconds,actionId:id,
    command:{kind:"rebind-session",targetSessionId:cmd.targetSessionId,targetSessionRevision:ctx.session?.revision??null,targetSessionClockSeconds:ctx.sessionClockSec},
   };
   const [q]=await tx.insert(gmWizardDowntimeQuote).values({
    id,campaignId,sessionId:ctx.session?.id??null,clockMode:"campaign",windowId:window.id,
    requesterUserId:actorUserId,gmUserId:m.gmUserId,ownerUserIds:ctx.ownerUserIds,
    sessionRevision:ctx.session?.revision??0,contextFingerprint:ctx.contextFingerprint,
    requestFingerprint:requestFingerprintFor(req,actorUserId),confirmationKey:randomUUID(),request:req,
    expiresAt:new Date(now.getTime()+QUOTE_TTL_MS),createdAt:now,
   }).returning();
   return summary(q!,actorUserId);
  }

  const clockMode:ClockMode=cmd.kind==="open"?(cmd.clockMode??"session"):(window?.clockMode??"session");
  if(clockMode==="campaign"&&!tasksOn)return deny();
  const ctx=await lockedScene(tx,m,sessionId,window,clockMode);
  if(!participant(ctx,m,actorUserId))return authDeny();

  let b1Command:DowntimeRequest["command"];
  if(cmd.kind==="open"){
   if(ctx.window||!Number.isSafeInteger(ctx.gameSeconds+cmd.budgetSeconds))return deny();
   b1Command={kind:"open",budgetSeconds:cmd.budgetSeconds};
  }else if(cmd.kind==="begin-study"){
   if(!ctx.window||!tasksOn)return deny();
   const hero=ctx.heroes.find(h=>h.id===cmd.heroId);
   if(!hero||(actorUserId!==m.gmUserId&&actorUserId!==hero.ownerId))return authDeny();
   if(hero.wizardDowntimeHoldId)return deny();
   const loaded=await loadVerifiedMesaSpellbookSnapshotInTx(tx,{campaignId,heroId:hero.id,actorUserId});
   if(!loaded||loaded.snapshot.build.shopRevision===undefined||loaded.snapshot.build.grimoire?.revision===undefined)return deny();
   const volumeInput:WizardVolumeInscriptionInput={
    context:{contextType:"gm_hero",entityId:hero.id,ownerUserId:hero.ownerId,campaignId},
    expectedInventoryRevision:loaded.snapshot.build.shopRevision,
    expectedGrimoireRevision:loaded.snapshot.build.grimoire.revision,
    expectedVolumeRevision:loaded.ledgerRow.revision,
    sourceInstanceId:cmd.sourceInstanceId,
    destinationBookInstanceId:cmd.destinationBookInstanceId,
    spellId:cmd.spellId,
   };
   const vQuote=quoteWizardVolumeInscription(volumeInput,{readCurrent:()=>loaded.snapshot});
   if(vQuote.kind!=="volume-inscription-preview")return deny();
   // Pre-check study eligibility & decipher evidence before minting quote
   const tempTask:DowntimeTask={
    taskId:cmd.taskId,heroId:hero.id,ownerUserId:hero.ownerId,volumeInput,
    volumeFingerprint:vQuote.quoteFingerprint,volumeStateFingerprint:vQuote.stateFingerprint,
    decipherReceiptId:cmd.decipherReceiptId,status:"studying",studySeconds:0,writingSeconds:0,
   };
   if(!await verifyStudyEligibilityInTx(tx,{campaignId,hero,task:tempTask}))return deny();
   b1Command={kind:"begin-study",taskId:cmd.taskId,volumeInput:volumeInput as Extract<DowntimeRequest["command"],{kind:"begin-study"}>["volumeInput"],decipherReceiptId:cmd.decipherReceiptId};
  }else if(cmd.kind==="advance"){
   if(!ctx.window)return deny();
   if(cmd.environmentSafe===false)return deny();
   if(!Number.isSafeInteger(ctx.gameSeconds+cmd.seconds)||ctx.gameSeconds+cmd.seconds-ctx.window.data.startGameSeconds>ctx.window.data.budgetSeconds)return deny();
   b1Command={kind:"advance",seconds:cmd.seconds};
  }else{
   if(!ctx.window)return deny();
   if(cmd.kind!=="close"&&!tasksOn)return deny();
   b1Command=cmd;
  }

  const requiredOwners=requiredOwnersForCommand(b1Command,ctx);
  if(actorUserId!==m.gmUserId&&!requiredOwners.includes(actorUserId))return authDeny();

  // Dry-run pure B1 transition check before issuing quote (for task commands)
  const now=new Date(),id=randomUUID();
  const request:DowntimeRequest={
   campaignId,clockId:ctx.clockId,windowId:window?.id??randomUUID(),
   expectedWindowRevision:window?.windowRevision??null,expectedWindowFingerprint:window?.fingerprint??null,
   expectedClockRevision:ctx.clockRevision,expectedGameSeconds:ctx.gameSeconds,actionId:id,command:b1Command,
  };
  if(tasksOn&&b1Command.kind!=="open"&&b1Command.kind!=="close"){
   const activeTasks=(ctx.window?.data.tasks??[]).filter(t=>!(t.status==="cancelled"||t.status==="failed"||t.status==="inscribed"));
   const neededInputs:WizardVolumeInscriptionInput[]=[
    ...activeTasks.map(t=>t.volumeInput),
    ...(b1Command.kind==="begin-study"?[b1Command.volumeInput]:[]),
   ];
   const quotesMap=await preloadTaskQuotesInTx(tx,campaignId,m.gmUserId,neededInputs);
   const studyResults=new Map<string,{receiptId:string;passed:boolean;skillRank:number}|null>();
   const eligibilityMap=new Map<string,{currentSkillRank:number}|null>();
   for(const t of [...(ctx.window?.data.tasks??[])]){
    const h=ctx.heroes.find(x=>x.id===t.heroId);
    if(h){
     eligibilityMap.set(t.taskId,await verifyStudyEligibilityInTx(tx,{campaignId,hero:h,task:t}));
     if(b1Command.kind==="settle-study"&&b1Command.taskId===t.taskId){
      studyResults.set(t.taskId,await verifyStudyCheckInTx(tx,{campaignId,hero:h,task:t,studyReceiptId:b1Command.studyReceiptId,expectedGameSeconds:ctx.gameSeconds}));
     }
    }
   }
   if(b1Command.kind==="begin-study"){
    const h=ctx.heroes.find(x=>x.id===b1Command.volumeInput.context.entityId);
    const qEntry=quotesMap.get(stable(b1Command.volumeInput));
    if(h&&qEntry){
     const tmp:DowntimeTask={taskId:b1Command.taskId,heroId:h.id,ownerUserId:h.ownerId,volumeInput:b1Command.volumeInput,volumeFingerprint:qEntry.quote.quoteFingerprint,volumeStateFingerprint:qEntry.quote.stateFingerprint,decipherReceiptId:b1Command.decipherReceiptId,status:"studying",studySeconds:0,writingSeconds:0};
     eligibilityMap.set(b1Command.taskId,await verifyStudyEligibilityInTx(tx,{campaignId,hero:h,task:tmp}));
    }
   }
   const snap:DowntimeHostSnapshot={
    campaignId,clockId:ctx.clockId,windowId:request.windowId,authoritative:true,
    clockRevision:ctx.clockRevision,gameSeconds:ctx.gameSeconds,activeGmUserId:m.gmUserId,callerUserId:actorUserId,
    phase:ctx.phase,noConflictingRunOrActivity:true,affectedParticipants:ctx.participants,
    window:window?.data??null,windowFingerprint:window?.fingerprint??null,
   };
   const previewHost:DowntimeHost={
    readCurrent:()=>snap,
    verifyAuthority:i=>({requestFingerprint:i.requestFingerprint,gmApprovalReceiptId:"preview-gm",ownerApprovals:i.ownerUserIds.map(o=>({ownerUserId:o,receiptId:`preview-owner-${o}`}))}),
    readVolumeQuote:inp=>quotesMap.get(stable(inp))?.quote??null,
    verifyWorkingFacts:task=>{
     const h=ctx.heroes.find(x=>x.id===task.heroId);
     if(!h)return false;
     return b1Command.kind==="begin-study"?!h.wizardDowntimeHoldId:Boolean(h.wizardDowntimeHoldId);
    },
    verifyStudyEligibility:task=>eligibilityMap.get(task.taskId)??null,
    verifyStudyCheck:(task,rid)=>{const r=studyResults.get(task.taskId);return r&&r.receiptId===rid?r:null;},
   };
   const dry=proposeWizardDowntime(request,previewHost);
   if(dry.kind!=="transition")return deny();
  }

  const [q]=await tx.insert(gmWizardDowntimeQuote).values({
   id,campaignId,sessionId:ctx.session?.id??null,clockMode,windowId:request.windowId,requesterUserId:actorUserId,
   gmUserId:m.gmUserId,ownerUserIds:requiredOwners,sessionRevision:ctx.session?.revision??0,
   contextFingerprint:ctx.contextFingerprint,requestFingerprint:requestFingerprintFor(request,actorUserId),
   confirmationKey:randomUUID(),request,expiresAt:new Date(now.getTime()+QUOTE_TTL_MS),createdAt:now,
  }).returning();
  return summary(q!,actorUserId);
 });
}

export async function readMesaDowntimeQuote(actorUserId:string,campaignId:string,quoteId:string){
 flag();return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const q=await lockedQuote(tx,campaignId,quoteId),m=await lockedMembership(tx,campaignId);
  if(!await hasCurrentQuoteRole(tx,m,q,actorUserId))return authDeny();
  if(q.status==="pending"){
   const window=await lockedOpenWindow(tx,campaignId);
   const ctx=await lockedScene(tx,m,q.sessionId,window,q.clockMode,{allowRebindClosedSession:isRebindRequest(q.request)});
   assertQuoteCurrent(q,ctx,m);assertQuotePending(q);
  }
  return summary(q,actorUserId);
 });
}

/** Authenticated role-specific consent; GM cannot substitute another owner.
 * If GM is also owner, two separate approvals/receipts are still mandatory. */
export async function setMesaDowntimeApproval(actorUserId:string,campaignId:string,quoteId:string,input:{role:Role;confirmationKey:string;choice:"approve"|"revoke"}){
 flag();
 if(!["gm-time","owner-time"].includes(input.role)||!["approve","revoke"].includes(input.choice)||typeof input.confirmationKey!=="string")return deny();
 return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const q=await lockedQuote(tx,campaignId,quoteId),m=await lockedMembership(tx,campaignId);
  if(!await currentQuoteRole(tx,m,q,actorUserId,input.role)||q.confirmationKey!==input.confirmationKey)return authDeny();
  if(q.status!=="pending")return deny();
  if(input.choice==="approve"){
   const window=await lockedOpenWindow(tx,campaignId);
   const ctx=await lockedScene(tx,m,q.sessionId,window,q.clockMode,{allowRebindClosedSession:isRebindRequest(q.request)});
   assertQuoteCurrent(q,ctx,m);
   if(input.role==="owner-time"&&!q.ownerUserIds.includes(actorUserId))return authDeny();
   assertQuotePending(q);
  }
  const now=new Date(),approved=input.choice==="approve";
  const [existing]=await tx.select().from(gmWizardDowntimeApproval).where(and(eq(gmWizardDowntimeApproval.quoteId,q.id),eq(gmWizardDowntimeApproval.userId,actorUserId),eq(gmWizardDowntimeApproval.role,input.role))).for("update");
  if(existing&&existing.approved===approved)return {approved,role:input.role};
  const values={approved,approvalReceiptId:randomUUID(),updatedAt:now,requestFingerprint:q.requestFingerprint,contextFingerprint:q.contextFingerprint};
  if(existing)await tx.update(gmWizardDowntimeApproval).set(values).where(eq(gmWizardDowntimeApproval.id,existing.id));
  else await tx.insert(gmWizardDowntimeApproval).values({id:randomUUID(),quoteId:q.id,userId:actorUserId,role:input.role,...values});
  return {approved,role:input.role};
 });
}

export async function executeMesaDowntimeQuote(actorUserId:string,campaignId:string,quoteId:string):Promise<DowntimeExecutionReceipt>{
 flag();const tasksOn=isWizardDowntimeTasksEnabled();
 return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const q=await lockedQuote(tx,campaignId,quoteId),m=await lockedMembership(tx,campaignId);
  if(q.requesterUserId!==actorUserId||!await hasCurrentQuoteRole(tx,m,q,actorUserId))return authDeny();
  if(q.status==="executed"){if(!q.receipt)return deny();return structuredClone(q.receipt);}
  const approvals=await tx.select().from(gmWizardDowntimeApproval).where(eq(gmWizardDowntimeApproval.quoteId,q.id)).orderBy(asc(gmWizardDowntimeApproval.id)).for("update");
  const window=await lockedOpenWindow(tx,campaignId);
  const isRebind=isRebindRequest(q.request);
  const ctx=await lockedScene(tx,m,q.sessionId,window,q.clockMode,{allowRebindClosedSession:isRebind});
  assertQuoteCurrent(q,ctx,m);
  // Re-read wall-clock AFTER locks; it authorizes consent, not time in game.
  assertQuotePending(q);

  const valid=approvals.filter(a=>a.approved&&a.requestFingerprint===q.requestFingerprint&&a.contextFingerprint===q.contextFingerprint);
  const gm=valid.find(a=>a.role==="gm-time"&&a.userId===m.gmUserId);
  const owners=q.ownerUserIds.map(owner=>valid.find(a=>a.role==="owner-time"&&a.userId===owner));
  if(!gm||owners.some(a=>!a)||owners.some(a=>a!.approvalReceiptId===gm.approvalReceiptId))return deny();
  const now=new Date(),nowIso=now.toISOString();

  // Cross-session rebind branch (0 fabricated game time; preserves monotonic clock + tasks + holds)
  if(isRebind){
   if(!tasksOn||!window||window.clockMode!=="campaign")return deny();
   const nextSessionRevision=ctx.session?ctx.session.revision+1:0;
   if(ctx.session){
    const [changed]=await tx.update(gmSession).set({revision:nextSessionRevision,updatedAt:now}).where(and(
     eq(gmSession.id,ctx.session.id),eq(gmSession.campaignId,campaignId),eq(gmSession.revision,ctx.session.revision),
    )).returning({id:gmSession.id});
    if(!changed)return deny();
   }
   await upsertCampaignClockInTx(tx,{
    campaignId,clockRevision:ctx.clockRevision,totalGameSeconds:ctx.gameSeconds,
    sessionId:ctx.session?.id??null,sessionRevision:ctx.session?nextSessionRevision:null,
    sessionClockSeconds:ctx.sessionClockSec,now,
   });
   const [savedWin]=await tx.update(gmWizardDowntimeWindow).set({
    sessionId:ctx.session?.id??null,sessionRevision:nextSessionRevision,updatedAt:now,
   }).where(and(eq(gmWizardDowntimeWindow.id,window.id),eq(gmWizardDowntimeWindow.windowRevision,window.windowRevision),eq(gmWizardDowntimeWindow.fingerprint,window.fingerprint))).returning({id:gmWizardDowntimeWindow.id});
   if(!savedWin)return deny();
   const activeHolds=await tx.select().from(gmWizardResourceHold).where(and(
    eq(gmWizardResourceHold.campaignId,campaignId),eq(gmWizardResourceHold.windowId,window.id),eq(gmWizardResourceHold.status,"active"),
   )).orderBy(asc(gmWizardResourceHold.id)).for("update");
   for(const h of activeHolds){
    await tx.update(gmWizardResourceHold).set({sessionId:ctx.session?.id??null,expectedSessionRevision:nextSessionRevision}).where(eq(gmWizardResourceHold.id,h.id));
   }
   const receipt:DowntimeExecutionReceipt={
    ok:true,windowId:window.id,status:"open",sessionRevision:nextSessionRevision,windowRevision:window.windowRevision,
    clockBeforeSeconds:ctx.gameSeconds,clockAfterSeconds:ctx.gameSeconds,partyAdvanceSeconds:0,
    clockMode:"campaign",sessionId:ctx.session?.id??null,
   };
   if(ctx.session){
    const [latest]=await tx.select({seq:sql<number>`coalesce(max(${gmEvent.seq}),0)`}).from(gmEvent).where(eq(gmEvent.sessionId,ctx.session.id));
    await tx.insert(gmEvent).values({id:randomUUID(),campaignId,sessionId:ctx.session.id,seq:Number(latest?.seq??0)+1,visibility:"public",kind:"scene",actorUserId,
     summary:"Janela de downtime vinculada à sessão atual sem crédito retroativo de tempo.",
     payload:{windowId:window.id,partyAdvanceSeconds:0,clockAfterSeconds:ctx.gameSeconds},createdAt:now});
    await tx.insert(gmCommand).values({id:randomUUID(),campaignId,sessionId:ctx.session.id,actorId:actorUserId,idempotencyKey:`wizard-downtime:${q.id}`,payloadHash:q.requestFingerprint,resultingRevision:nextSessionRevision,receipt:{...receipt},createdAt:now});
   }
   const [executed]=await tx.update(gmWizardDowntimeQuote).set({status:"executed",receipt,executedAt:now}).where(and(eq(gmWizardDowntimeQuote.id,q.id),eq(gmWizardDowntimeQuote.status,"pending"))).returning({id:gmWizardDowntimeQuote.id});
   if(!executed)return deny();
   return receipt;
  }

  // Standard B1/B2a/B2b command execution
  const req=q.request as DowntimeRequest;
  const cmd=req.command;
  if(!tasksOn&&!b2aCommandSchema.safeParse(cmd).success)return deny();

  const activeHolds=window?await tx.select().from(gmWizardResourceHold).where(and(
   eq(gmWizardResourceHold.campaignId,campaignId),eq(gmWizardResourceHold.windowId,window.id),eq(gmWizardResourceHold.status,"active"),
  )).orderBy(asc(gmWizardResourceHold.heroId)).for("update"):[];
  const holdByTask=new Map(activeHolds.map(h=>[h.taskId,h]));

  const activeWindowTasks=(window?.data.tasks??[]).filter(t=>!(t.status==="cancelled"||t.status==="failed"||t.status==="inscribed"));
  const quotesMap=tasksOn?await preloadTaskQuotesInTx(tx,campaignId,m.gmUserId,[
   ...activeWindowTasks.map(t=>t.volumeInput),
   ...(cmd.kind==="begin-study"?[cmd.volumeInput]:[]),
  ]):new Map();
  const eligibilityMap=new Map<string,{currentSkillRank:number}|null>();
  const studyResults=new Map<string,{receiptId:string;passed:boolean;skillRank:number}|null>();
  if(tasksOn){
   for(const t of window?.data.tasks??[]){
    const h=ctx.heroes.find(x=>x.id===t.heroId);
    if(h){
     eligibilityMap.set(t.taskId,await verifyStudyEligibilityInTx(tx,{campaignId,hero:h,task:t}));
     if(cmd.kind==="settle-study"&&cmd.taskId===t.taskId){
      studyResults.set(t.taskId,await verifyStudyCheckInTx(tx,{campaignId,hero:h,task:t,studyReceiptId:cmd.studyReceiptId,expectedGameSeconds:ctx.gameSeconds}));
     }
    }
   }
   if(cmd.kind==="begin-study"){
    const h=ctx.heroes.find(x=>x.id===cmd.volumeInput.context.entityId);
    const qEntry=quotesMap.get(stable(cmd.volumeInput));
    if(h&&qEntry){
     const tmp:DowntimeTask={taskId:cmd.taskId,heroId:h.id,ownerUserId:h.ownerId,volumeInput:cmd.volumeInput,volumeFingerprint:qEntry.quote.quoteFingerprint,volumeStateFingerprint:qEntry.quote.stateFingerprint,decipherReceiptId:cmd.decipherReceiptId,status:"studying",studySeconds:0,writingSeconds:0};
     eligibilityMap.set(cmd.taskId,await verifyStudyEligibilityInTx(tx,{campaignId,hero:h,task:tmp}));
    }
   }
  }

  const snapshot:DowntimeHostSnapshot={
   campaignId,clockId:ctx.clockId,windowId:q.windowId,authoritative:true,
   clockRevision:ctx.clockRevision,gameSeconds:ctx.gameSeconds,activeGmUserId:m.gmUserId,callerUserId:actorUserId,
   phase:ctx.phase,noConflictingRunOrActivity:true,affectedParticipants:ctx.participants,
   window:window?.data??null,windowFingerprint:window?.fingerprint??null,
  };
  const host:DowntimeHost={
   readCurrent:()=>snapshot,
   verifyAuthority:i=>i.requestFingerprint===q.requestFingerprint&&i.expectedClockRevision===req.expectedClockRevision&&i.gmUserId===m.gmUserId&&stable(i.ownerUserIds)===stable(q.ownerUserIds)?{
    requestFingerprint:q.requestFingerprint,gmApprovalReceiptId:gm.approvalReceiptId,
    ownerApprovals:owners.map(a=>({ownerUserId:a!.userId,receiptId:a!.approvalReceiptId})),
   }:null,
   readVolumeQuote:inp=>tasksOn?(quotesMap.get(stable(inp))?.quote??null):null,
   verifyWorkingFacts:task=>{
    if(!tasksOn)return false;
    const h=ctx.heroes.find(x=>x.id===task.heroId);
    if(!h)return false;
    if(cmd.kind==="begin-study")return !h.wizardDowntimeHoldId;
    const hold=holdByTask.get(task.taskId);
    return Boolean(hold&&h.wizardDowntimeHoldId===hold.id&&hold.sourceInstanceId===task.volumeInput.sourceInstanceId&&hold.destinationBookInstanceId===task.volumeInput.destinationBookInstanceId);
   },
   verifyStudyEligibility:task=>tasksOn?(eligibilityMap.get(task.taskId)??null):null,
   verifyStudyCheck:(task,rid)=>{
    if(!tasksOn)return null;
    const r=studyResults.get(task.taskId);
    return r&&r.receiptId===rid?r:null;
   },
  };
  const result=proposeWizardDowntime(req,host);
  if(result.kind!=="transition"||!isConfirmedDowntimeProposal(result))return deny();
  if(!tasksOn&&(result.next.tasks.length||result.heldResources.length||result.readyTaskIds.length))return deny();

  const delta=result.clock.partyAdvanceSeconds;
  const nextSessionRevision=ctx.session?ctx.session.revision+1:0;

  // Insert transactional tick proof BEFORE updating gm_hero.vitals so the DB
  // trigger verifies this advance without any spoofable session variable.
  if(delta>0){
   if(!window)return deny();
   await tx.insert(gmWizardDowntimeTickLog).values({
    id:randomUUID(),campaignId,windowId:window.id,quoteId:q.id,
    txid:sql`txid_current()::text` as unknown as string,
    deltaSeconds:delta,clockBeforeSeconds:result.clock.beforeSeconds,clockAfterSeconds:result.clock.afterSeconds,createdAt:now,
   });
   for(const h of ctx.heroes){
    const vitals=advanceHeroVitalsGameTime(h.vitals,delta,nowIso,{isLongRest:false,clearTemporaryConditions:false});
    await tx.update(gmHero).set({vitals,updatedAt:now}).where(and(eq(gmHero.id,h.id),eq(gmHero.campaignId,campaignId)));
   }
  }

  const nextSessionClockSeconds=ctx.sessionClockSec!==null?ctx.sessionClockSec+delta:null;
  if(ctx.session){
   const scene=delta>0&&nextSessionClockSeconds!==null
    ?{...ctx.session.scene,explorationClock:{elapsedSeconds:nextSessionClockSeconds,elapsedMinutes:nextSessionClockSeconds/60,lastAdvanceLabel:"Downtime autorizado",updatedAt:nowIso}}
    :ctx.session.scene;
   const [changed]=await tx.update(gmSession).set({revision:nextSessionRevision,scene,updatedAt:now}).where(and(
    eq(gmSession.id,ctx.session.id),eq(gmSession.campaignId,campaignId),eq(gmSession.revision,ctx.session.revision),
   )).returning({id:gmSession.id});
   if(!changed)return deny();
  }

  if(ctx.clockMode==="campaign"){
   await upsertCampaignClockInTx(tx,{
    campaignId,clockRevision:result.clock.nextRevision,totalGameSeconds:result.clock.afterSeconds,
    sessionId:ctx.session?.id??null,sessionRevision:ctx.session?nextSessionRevision:null,
    sessionClockSeconds:nextSessionClockSeconds,now,
   });
  }

  const windowFields={status:result.next.status,sessionRevision:nextSessionRevision,windowRevision:result.next.revision,fingerprint:result.nextWindowFingerprint,data:result.next,updatedAt:now};
  if(window){
   const [saved]=await tx.update(gmWizardDowntimeWindow).set(windowFields).where(and(
    eq(gmWizardDowntimeWindow.id,window.id),eq(gmWizardDowntimeWindow.windowRevision,window.windowRevision),eq(gmWizardDowntimeWindow.fingerprint,window.fingerprint),
   )).returning({id:gmWizardDowntimeWindow.id});
   if(!saved)return deny();
  }else{
   await tx.insert(gmWizardDowntimeWindow).values({
    id:q.windowId,campaignId,sessionId:ctx.session?.id??null,clockMode:ctx.clockMode,gmUserId:m.gmUserId,...windowFields,createdAt:now,
   });
  }

  // Real resource hold lifecycle (B2b)
  let affectedHoldId:string|null=null;
  if(cmd.kind==="begin-study"){
   const hero=ctx.heroes.find(h=>h.id===cmd.volumeInput.context.entityId);
   const qEntry=quotesMap.get(stable(cmd.volumeInput));
   if(!hero||!qEntry)return deny();
   const draft=proposeWizardResourceGuard({
    window:result.next,windowFingerprint:result.nextWindowFingerprint,
    sessionId:ctx.session?.id??null,sessionRevision:ctx.session?nextSessionRevision:null,
    clockMode:ctx.clockMode,heroRevision:hero.revision,
    ledgerFingerprint:qEntry.ledgerFingerprint,taskId:cmd.taskId,volumeQuote:qEntry.quote,
    currentRecordsVerifiedByHost:true,
   });
   if(!draft)return deny();
   const holdId=randomUUID();
   await tx.insert(gmWizardResourceHold).values({id:holdId,...draft.guardFields,status:"active",createdAt:now});
   await tx.update(gmHero).set({wizardDowntimeHoldId:holdId}).where(and(eq(gmHero.id,hero.id),eq(gmHero.campaignId,campaignId),isNull(gmHero.wizardDowntimeHoldId)));
   affectedHoldId=holdId;
  }else if(cmd.kind==="cancel-task"){
   await releaseTaskHoldsInTx(tx,{campaignId,windowId:q.windowId,taskIds:[cmd.taskId],actorUserId,status:"released",now});
  }else if(cmd.kind==="settle-study"){
   const settled=result.next.tasks.find(t=>t.taskId===cmd.taskId);
   if(settled?.status==="failed"){
    await releaseTaskHoldsInTx(tx,{campaignId,windowId:q.windowId,taskIds:[cmd.taskId],actorUserId,status:"released",now});
   }
  }else if(cmd.kind==="close"){
   await releaseTaskHoldsInTx(tx,{campaignId,windowId:q.windowId,actorUserId,status:"released",now});
  }

  const taskAfter="taskId" in cmd?result.next.tasks.find(t=>t.taskId===cmd.taskId):undefined;
  const receipt:DowntimeExecutionReceipt={
   ok:true,windowId:q.windowId,status:result.next.status,sessionRevision:nextSessionRevision,windowRevision:result.next.revision,
   clockBeforeSeconds:result.clock.beforeSeconds,clockAfterSeconds:result.clock.afterSeconds,partyAdvanceSeconds:delta,
   ...(ctx.clockMode==="campaign"?{clockMode:"campaign",sessionId:ctx.session?.id??null}:{}),
   ...(taskAfter?{taskId:taskAfter.taskId,taskStatus:taskAfter.status}:{}),
   ...(affectedHoldId?{holdId:affectedHoldId}:{}),
  };

  if(ctx.session){
   const eventSummary=
    cmd.kind==="open"?"Janela de downtime autorizada pelo grupo.":
    cmd.kind==="close"?"Janela de downtime encerrada.":
    cmd.kind==="advance"?`Downtime autorizado: +${delta}s de tempo de jogo, sem descanso.`:
    cmd.kind==="begin-study"?"Estudo de magia iniciado em downtime autorizado (recursos reservados).":
    cmd.kind==="settle-study"?(taskAfter?.status==="studied"?"Estudo de magia concluído com sucesso em Identificar Mágica.":"Teste de estudo de magia falhou; pergaminho preservado e reserva liberada."):
    cmd.kind==="begin-writing"?"Escrita no grimório iniciada em downtime autorizado.":
    cmd.kind==="interrupt"?"Atividade de downtime interrompida (progresso da fase atual zerado, sem reembolso de tempo).":
    cmd.kind==="resume"?"Atividade de downtime retomada.":
    "Atividade de downtime cancelada e reserva liberada.";
   const [latest]=await tx.select({seq:sql<number>`coalesce(max(${gmEvent.seq}),0)`}).from(gmEvent).where(eq(gmEvent.sessionId,ctx.session.id));
   await tx.insert(gmEvent).values({
    id:randomUUID(),campaignId,sessionId:ctx.session.id,seq:Number(latest?.seq??0)+1,visibility:"public",kind:"scene",actorUserId,
    summary:eventSummary,
    payload:{windowId:q.windowId,commandKind:cmd.kind,partyAdvanceSeconds:delta,clockAfterSeconds:result.clock.afterSeconds,...(taskAfter?{taskId:taskAfter.taskId,taskStatus:taskAfter.status}:{})},
    createdAt:now,
   });
   await tx.insert(gmCommand).values({
    id:randomUUID(),campaignId,sessionId:ctx.session.id,actorId:actorUserId,idempotencyKey:`wizard-downtime:${q.id}`,
    payloadHash:q.requestFingerprint,resultingRevision:nextSessionRevision,receipt:{...receipt},createdAt:now,
   });
  }

  const [executed]=await tx.update(gmWizardDowntimeQuote).set({status:"executed",receipt,executedAt:now}).where(and(eq(gmWizardDowntimeQuote.id,q.id),eq(gmWizardDowntimeQuote.status,"pending"))).returning({id:gmWizardDowntimeQuote.id});
  if(!executed)return deny();
  return receipt;
 });
}

/** GM-only administrative release of an actually stale window.
 * No credit, no clock/hero build/session rewrite, no C2 proof. Releases any
 * active holds cleanly as 'invalidated' when tasks are enabled. */
export async function invalidateStaleMesaDowntimeWindow(actorUserId:string,campaignId:string,windowId:string){
 flag();const tasksOn=isWizardDowntimeTasksEnabled();
 return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const m=await lockedMembership(tx,campaignId);if(m.gmUserId!==actorUserId)return authDeny();
  const window=await lockedOpenWindow(tx,campaignId);
  if(!window||window.id!==windowId||window.fingerprint!==downtimeFingerprint(window.data))return deny();
  if(!tasksOn&&window.data.tasks.length)return deny();
  const [session]=window.sessionId?await tx.select().from(gmSession).where(and(eq(gmSession.id,window.sessionId),eq(gmSession.campaignId,campaignId))).for("update"):[undefined];
  const heroes=await tx.select({id:gmHero.id,ownerId:gmHero.ownerId}).from(gmHero).where(and(eq(gmHero.campaignId,campaignId),eq(gmHero.status,"active"),isNull(gmHero.archivedAt))).orderBy(asc(gmHero.id)).for("update");
  const rosterChanged=stable(heroes.map(h=>({heroId:h.id,ownerUserId:h.ownerId})).sort((a,b)=>a.heroId.localeCompare(b.heroId)))!==stable(window.data.participants)||heroes.some(h=>!activeMember(m,h.ownerId));
  const cclock=window.clockMode==="campaign"?await lockedCampaignClock(tx,campaignId):null;
  const sessionHealthy=window.clockMode==="session"
   ? Boolean(session&&session.revision===window.sessionRevision&&session.phase==="scene"&&session.closedAt===null&&clockSeconds(session.scene)===window.data.cursorGameSeconds)
   : Boolean(cclock&&cclock.totalGameSeconds===window.data.cursorGameSeconds&&(window.sessionId===null||Boolean(session&&session.revision===window.sessionRevision&&session.phase==="scene"&&session.closedAt===null&&clockSeconds(session.scene)===cclock.anchoredSessionClockSeconds)));
  if(sessionHealthy&&!rosterChanged&&window.gmUserId===m.gmUserId)return deny();
  const now=new Date();
  await releaseTaskHoldsInTx(tx,{campaignId,windowId:window.id,actorUserId,status:"invalidated",now});
  await tx.update(gmWizardDowntimeWindow).set({status:"invalidated",invalidatedAt:now,invalidatedByUserId:actorUserId,updatedAt:now}).where(and(eq(gmWizardDowntimeWindow.id,window.id),eq(gmWizardDowntimeWindow.status,"open")));
  return {ok:true,status:"invalidated" as const,partyAdvanceSeconds:0};
 });
}
