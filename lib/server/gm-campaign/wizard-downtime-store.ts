/** B2a internal pilot. No API/MCP tool registration; flag off by default.
 * Session-bound canonical game clock only; no task, source, volume or economic
 * mutation until verified persisted C1 and B2b/C2. Never calls wall time a
 * game interval. Auth wall clock is used solely for quote/approval expiry. */
import {createHash,randomUUID} from "node:crypto";
import {and,asc,eq,gt,inArray,isNull,or,sql} from "drizzle-orm";
import {z} from "zod";
import {db} from "@/lib/db/client";
import {arena,arenaParticipant,gmCampaign,gmCommand,gmCopilotCombatDelegation,gmEncounterRun,gmEvent,gmHero,gmMember,gmPcControlLease,gmSession,gmWizardDowntimeApproval,gmWizardDowntimeQuote,gmWizardDowntimeWindow,lobby,lobbyPlayer,type DowntimeExecutionReceipt} from "@/lib/db/schema";
import {lockGmCampaignEconomyTx} from "@/lib/server/economy-locks";
import {advanceHeroVitalsGameTime} from "@/lib/game/gm-campaign/engine";
import {DowntimeRequestSchema,downtimeFingerprint,downtimeRequestFingerprint,isConfirmedDowntimeProposal,proposeWizardDowntime,type DowntimeRequest,type DowntimeHost,type DowntimeHostSnapshot} from "@/lib/server/wizard-downtime-lifecycle";
import {GmCampaignError} from "./errors";

type Tx=Parameters<Parameters<typeof db.transaction>[0]>[0];
type Quote=typeof gmWizardDowntimeQuote.$inferSelect;
type WindowRow=typeof gmWizardDowntimeWindow.$inferSelect;
type Role="gm-time"|"owner-time";
const PILOT_MAX_SECONDS=7*86400,QUOTE_TTL_MS=5*60_000;
const seconds=z.number().int().positive().max(PILOT_MAX_SECONDS);
const commandSchema=z.discriminatedUnion("kind",[
 z.object({kind:z.literal("open"),budgetSeconds:seconds}).strict(),
 z.object({kind:z.literal("advance"),seconds}).strict(),
 z.object({kind:z.literal("close")}).strict(),
]);
type PilotCommand=z.infer<typeof commandSchema>;
const deny=():never=>{throw new GmCampaignError("Downtime indisponível; consulte o Mestre.",409);};
const authDeny=():never=>{throw new GmCampaignError("Downtime indisponível.",403);};
function flag(){if(process.env.GM_CAMPAIGN_ENABLED!=="true"||process.env.MCP_WIZARD_DOWNTIME_ENABLED!=="true")throw new GmCampaignError("Downtime indisponível.",404);}
function stable(v:unknown):string{
 if(v===null||typeof v!=="object")return JSON.stringify(v)??"undefined";
 if(Array.isArray(v))return "["+v.map(stable).join(",")+"]";
 const o=v as Record<string,unknown>;
 return "{"+Object.keys(o).filter(k=>o[k]!==undefined).sort().map(k=>JSON.stringify(k)+":"+stable(o[k])).join(",")+"}";
}
const hash=(v:unknown)=>createHash("sha256").update(stable(v)).digest("hex");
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
async function lockedScene(tx:Tx,m:Membership,sessionId:string,window:WindowRow|null){
 const campaignId=m.campaign.id;
 const sessions=await tx.select().from(gmSession).where(and(eq(gmSession.campaignId,campaignId),or(isNull(gmSession.closedAt),inArray(gmSession.phase,["scene","combat","paused"])))).orderBy(asc(gmSession.id)).for("update");
 const session=sessions[0];
 if(sessions.length!==1||!session||session.id!==sessionId||session.phase!=="scene"||session.closedAt!==null||session.activeRunId!==null||session.pausedReason!==null||session.scene.pendingCheckRequests?.length||
 !Number.isInteger(session.revision)||session.revision<0||session.revision>=2147483647)return deny();
 const gameSeconds=clockSeconds(session.scene);if(gameSeconds===null)return deny();
 const runs=await tx.select({id:gmEncounterRun.id}).from(gmEncounterRun).where(and(eq(gmEncounterRun.campaignId,campaignId),inArray(gmEncounterRun.status,["active","paused"]))).orderBy(asc(gmEncounterRun.id)).for("update");
 if(runs.length)return deny();
 const heroes=await tx.select().from(gmHero).where(and(eq(gmHero.campaignId,campaignId),eq(gmHero.status,"active"),isNull(gmHero.archivedAt))).orderBy(asc(gmHero.id)).for("update");
 if(!heroes.length||heroes.some(h=>!activeMember(m,h.ownerId)))return deny();
 const participants=heroes.map(h=>({heroId:h.id,ownerUserId:h.ownerId})).sort((a,b)=>a.heroId.localeCompare(b.heroId)),ownerUserIds=[...new Set(participants.map(p=>p.ownerUserId))].sort();
 const now=new Date();
 const [activeArena]=await tx.select({id:arena.id}).from(arenaParticipant).innerJoin(arena,eq(arena.id,arenaParticipant.arenaId)).where(and(eq(arenaParticipant.sourceCampaignId,campaignId),eq(arena.status,"active"))).limit(1);
 const [activeLobby]=await tx.select({id:lobby.id}).from(lobbyPlayer).innerJoin(lobby,eq(lobby.id,lobbyPlayer.lobbyId)).where(and(eq(lobbyPlayer.gmCampaignId,campaignId),inArray(lobby.status,["open","running"]))).limit(1);
 const [activeLease]=await tx.select({id:gmPcControlLease.id}).from(gmPcControlLease).where(and(eq(gmPcControlLease.campaignId,campaignId),eq(gmPcControlLease.status,"active"),isNull(gmPcControlLease.revokedAt),gt(gmPcControlLease.expiresAt,now))).limit(1);
 const [activeDelegation]=await tx.select({id:gmCopilotCombatDelegation.id}).from(gmCopilotCombatDelegation).where(and(eq(gmCopilotCombatDelegation.campaignId,campaignId),inArray(gmCopilotCombatDelegation.status,["active","paused_for_gm"]),gt(gmCopilotCombatDelegation.expiresAt,now))).limit(1);
 if(activeArena||activeLobby||activeLease||activeDelegation)return deny();
 if(window&&(window.sessionId!==sessionId||window.gmUserId!==m.gmUserId||window.sessionRevision!==session.revision||window.data.cursorGameSeconds!==gameSeconds||
 window.windowRevision!==window.data.revision||window.fingerprint!==downtimeFingerprint(window.data)||window.data.status!=="open"||
 window.data.tasks.length!==0||stable(window.data.participants)!==stable(participants)))return deny();
 const contextFingerprint=hash({campaignId,gmUserId:m.gmUserId,sessionId,sessionRevision:session.revision,gameSeconds,window:window?.fingerprint??null,
 heroes:heroes.map(h=>({id:h.id,ownerId:h.ownerId,revision:h.revision,build:h.build,vitals:h.vitals}))});
 return {session,gameSeconds,heroes,participants,ownerUserIds,contextFingerprint,window};
}
type Scene=Awaited<ReturnType<typeof lockedScene>>;
function rolesFor(q:Quote,userId:string):Role[]{
 return [...(q.gmUserId===userId?["gm-time" as const]:[]),...(q.ownerUserIds.includes(userId)?["owner-time" as const]:[])];
}
function participant(scene:Scene,m:Membership,userId:string){return userId===m.gmUserId||scene.ownerUserIds.includes(userId);}
function summary(q:Quote,userId:string){
 const c=q.request.command;
 if(!commandSchema.safeParse(c).success)return deny();
 const delta=c.kind==="advance"?c.seconds:0;
 return {quoteId:q.id,confirmationKey:q.confirmationKey,kind:c.kind,windowId:q.windowId,partyAdvanceSeconds:delta,
  beforeGameSeconds:q.request.expectedGameSeconds,afterGameSeconds:q.request.expectedGameSeconds+delta,
  ...(c.kind==="open"?{budgetSeconds:c.budgetSeconds}:{}),requiredOwnerCount:q.ownerUserIds.length,ownRoles:rolesFor(q,userId),expiresAt:q.expiresAt.toISOString(),
  status:q.status,doesNotRestoreResources:true,learnsSpell:false};
}
function assertQuoteCurrent(q:Quote,ctx:Scene,m:Membership){
 if(!DowntimeRequestSchema.safeParse(q.request).success||!commandSchema.safeParse(q.request.command).success)return deny();
 if(q.gmUserId!==m.gmUserId||q.sessionRevision!==ctx.session.revision||q.contextFingerprint!==ctx.contextFingerprint||stable(q.ownerUserIds)!==stable(ctx.ownerUserIds)||
 q.requestFingerprint!==downtimeRequestFingerprint(q.request,q.requesterUserId)||q.request.campaignId!==q.campaignId||q.request.clockId!==q.sessionId||q.request.windowId!==q.windowId||
 q.request.actionId!==q.id||q.request.expectedGameSeconds!==ctx.gameSeconds||q.request.expectedWindowFingerprint!==(ctx.window?.fingerprint??null)||
 q.request.expectedWindowRevision!==(ctx.window?.windowRevision??null)||q.request.expectedClockRevision!==(ctx.window?.data.clockRevision??ctx.session.revision)||
 !DowntimeRequestSchema.safeParse(q.request).success||!commandSchema.safeParse(q.request.command).success||
 (q.request.command.kind==="open"?!!ctx.window:ctx.window?.id!==q.windowId)||!participant(ctx,m,q.requesterUserId))return deny();
}
function checkWindowCommand(command:PilotCommand,ctx:Scene){
 if(command.kind==="open"){if(ctx.window||!Number.isSafeInteger(ctx.gameSeconds+command.budgetSeconds))return deny();}
 else if(!ctx.window)return deny();
 if(command.kind==="advance"&&ctx.window&&(!Number.isSafeInteger(ctx.gameSeconds+command.seconds)||
  ctx.gameSeconds+command.seconds-ctx.window.data.startGameSeconds>ctx.window.data.budgetSeconds))return deny();
}
async function lockedQuote(tx:Tx,campaignId:string,quoteId:string){
 const [q]=await tx.select().from(gmWizardDowntimeQuote).where(and(eq(gmWizardDowntimeQuote.campaignId,campaignId),eq(gmWizardDowntimeQuote.id,quoteId))).for("update");
 if(!q)return authDeny();return q;
}
function assertQuotePending(q:Quote){
 if(q.status!=="pending"||q.expiresAt.getTime()<=Date.now())return deny();
}

/** Read/prepare quote without any game-time or sheet changes. Caller identity
 * must come from the future authenticated route, not from a request field. */
export async function prepareMesaDowntimeQuote(actorUserId:string,campaignId:string,sessionId:string,rawCommand:unknown){
 flag();const parsed=commandSchema.safeParse(rawCommand);if(!parsed.success)return deny();
 return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const m=await lockedMembership(tx,campaignId);if(!activeMember(m,actorUserId))return authDeny();
  const window=await lockedOpenWindow(tx,campaignId),ctx=await lockedScene(tx,m,sessionId,window);
  if(!participant(ctx,m,actorUserId))return authDeny();checkWindowCommand(parsed.data,ctx);
  const now=new Date(),id=randomUUID(),request:DowntimeRequest={campaignId,clockId:sessionId,windowId:window?.id??randomUUID(),
   expectedWindowRevision:window?.windowRevision??null,expectedWindowFingerprint:window?.fingerprint??null,
   expectedClockRevision:window?.data.clockRevision??ctx.session.revision,expectedGameSeconds:ctx.gameSeconds,actionId:id,command:parsed.data};
  const [q]=await tx.insert(gmWizardDowntimeQuote).values({id,campaignId,sessionId,windowId:request.windowId,requesterUserId:actorUserId,gmUserId:m.gmUserId,ownerUserIds:ctx.ownerUserIds,
   sessionRevision:ctx.session.revision,contextFingerprint:ctx.contextFingerprint,requestFingerprint:downtimeRequestFingerprint(request,actorUserId),confirmationKey:randomUUID(),request,
   expiresAt:new Date(now.getTime()+QUOTE_TTL_MS),createdAt:now}).returning();
  return summary(q!,actorUserId);
 });
}
export async function readMesaDowntimeQuote(actorUserId:string,campaignId:string,quoteId:string){
 flag();return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const q=await lockedQuote(tx,campaignId,quoteId),m=await lockedMembership(tx,campaignId);
  if(!await hasCurrentQuoteRole(tx,m,q,actorUserId))return authDeny();
  if(q.status==="pending"){const window=await lockedOpenWindow(tx,campaignId),ctx=await lockedScene(tx,m,q.sessionId,window);assertQuoteCurrent(q,ctx,m);assertQuotePending(q);}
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
   const window=await lockedOpenWindow(tx,campaignId),ctx=await lockedScene(tx,m,q.sessionId,window);assertQuoteCurrent(q,ctx,m);
   if(input.role==="owner-time"&&!ctx.ownerUserIds.includes(actorUserId))return authDeny();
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
 flag();return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const q=await lockedQuote(tx,campaignId,quoteId),m=await lockedMembership(tx,campaignId);
  if(q.requesterUserId!==actorUserId||!await hasCurrentQuoteRole(tx,m,q,actorUserId))return authDeny();
  if(q.status==="executed"){if(!q.receipt)return deny();return structuredClone(q.receipt);}
  const approvals=await tx.select().from(gmWizardDowntimeApproval).where(eq(gmWizardDowntimeApproval.quoteId,q.id)).orderBy(asc(gmWizardDowntimeApproval.id)).for("update");
  const window=await lockedOpenWindow(tx,campaignId),ctx=await lockedScene(tx,m,q.sessionId,window);assertQuoteCurrent(q,ctx,m);
  // Re-read wall-clock AFTER locks; it authorizes consent, not time in game.
  assertQuotePending(q);
  const valid=approvals.filter(a=>a.approved&&a.requestFingerprint===q.requestFingerprint&&a.contextFingerprint===q.contextFingerprint);
  const gm=valid.find(a=>a.role==="gm-time"&&a.userId===m.gmUserId),owners=ctx.ownerUserIds.map(owner=>valid.find(a=>a.role==="owner-time"&&a.userId===owner));
  if(!gm||owners.some(a=>!a)||!commandSchema.safeParse(q.request.command).success)return deny();
  const snapshot:DowntimeHostSnapshot={campaignId,clockId:q.sessionId,windowId:q.windowId,authoritative:true,
   clockRevision:window?.data.clockRevision??ctx.session.revision,gameSeconds:ctx.gameSeconds,activeGmUserId:m.gmUserId,callerUserId:actorUserId,
   phase:"scene",noConflictingRunOrActivity:true,affectedParticipants:ctx.participants,window:window?.data??null,windowFingerprint:window?.fingerprint??null};
  const host:DowntimeHost={
   readCurrent:()=>snapshot,
   verifyAuthority:i=>i.requestFingerprint===q.requestFingerprint&&i.expectedClockRevision===q.request.expectedClockRevision&&i.gmUserId===m.gmUserId&&stable(i.ownerUserIds)===stable(ctx.ownerUserIds)?{
    requestFingerprint:q.requestFingerprint,gmApprovalReceiptId:gm.approvalReceiptId,ownerApprovals:owners.map(a=>({ownerUserId:a!.userId,receiptId:a!.approvalReceiptId})),
   }:null,
   // Explicit NO-GO for work until C1 physical volumes/provenance and real
   // resource holds are durable. Never construct synthetic proof for live use.
   readVolumeQuote:()=>null,verifyWorkingFacts:()=>false,verifyStudyEligibility:()=>null,verifyStudyCheck:()=>null,
  };
  const result=proposeWizardDowntime(q.request,host);
  if(result.kind!=="transition"||!isConfirmedDowntimeProposal(result)||result.next.tasks.length||result.heldResources.length||result.readyTaskIds.length)return deny();
  const delta=result.clock.partyAdvanceSeconds,now=new Date(),nowIso=now.toISOString(),nextSessionRevision=ctx.session.revision+1;
  // No long rest and no recovery: legitimate time expiry via canonical helper.
  if(delta>0)for(const h of ctx.heroes){
   const vitals=advanceHeroVitalsGameTime(h.vitals,delta,nowIso,{isLongRest:false,clearTemporaryConditions:false});
   await tx.update(gmHero).set({vitals,updatedAt:now}).where(and(eq(gmHero.id,h.id),eq(gmHero.campaignId,campaignId)));
  }
  const scene=delta>0?{...ctx.session.scene,explorationClock:{elapsedSeconds:result.clock.afterSeconds,elapsedMinutes:result.clock.afterSeconds/60,lastAdvanceLabel:"Downtime autorizado",updatedAt:nowIso}}:ctx.session.scene;
  const [changed]=await tx.update(gmSession).set({revision:nextSessionRevision,scene,updatedAt:now}).where(and(eq(gmSession.id,q.sessionId),eq(gmSession.campaignId,campaignId),eq(gmSession.revision,ctx.session.revision))).returning({id:gmSession.id});
  if(!changed)return deny();
  const windowFields={status:result.next.status,sessionRevision:nextSessionRevision,windowRevision:result.next.revision,fingerprint:result.nextWindowFingerprint,data:result.next,updatedAt:now};
  if(window){const [saved]=await tx.update(gmWizardDowntimeWindow).set(windowFields).where(and(eq(gmWizardDowntimeWindow.id,window.id),eq(gmWizardDowntimeWindow.windowRevision,window.windowRevision),eq(gmWizardDowntimeWindow.fingerprint,window.fingerprint))).returning({id:gmWizardDowntimeWindow.id});if(!saved)return deny();}
  else await tx.insert(gmWizardDowntimeWindow).values({id:q.windowId,campaignId,sessionId:q.sessionId,gmUserId:m.gmUserId,...windowFields,createdAt:now});
  const receipt:DowntimeExecutionReceipt={ok:true,windowId:q.windowId,status:result.next.status,sessionRevision:nextSessionRevision,windowRevision:result.next.revision,
   clockBeforeSeconds:result.clock.beforeSeconds,clockAfterSeconds:result.clock.afterSeconds,partyAdvanceSeconds:delta};
  const [latest]=await tx.select({seq:sql<number>`coalesce(max(${gmEvent.seq}),0)`}).from(gmEvent).where(eq(gmEvent.sessionId,q.sessionId));
  await tx.insert(gmEvent).values({id:randomUUID(),campaignId,sessionId:q.sessionId,seq:Number(latest?.seq??0)+1,visibility:"public",kind:"scene",actorUserId,
   summary:q.request.command.kind==="open"?"Janela de downtime autorizada pelo grupo.":q.request.command.kind==="close"?"Janela de downtime encerrada.":`Downtime autorizado: +${delta}s de tempo de jogo, sem descanso.`,
   payload:{windowId:q.windowId,partyAdvanceSeconds:delta,clockAfterSeconds:result.clock.afterSeconds},createdAt:now});
  await tx.insert(gmCommand).values({id:randomUUID(),campaignId,sessionId:q.sessionId,actorId:actorUserId,idempotencyKey:`wizard-downtime:${q.id}`,payloadHash:q.requestFingerprint,resultingRevision:nextSessionRevision,receipt:{...receipt},createdAt:now});
  const [executed]=await tx.update(gmWizardDowntimeQuote).set({status:"executed",receipt,executedAt:now}).where(and(eq(gmWizardDowntimeQuote.id,q.id),eq(gmWizardDowntimeQuote.status,"pending"))).returning({id:gmWizardDowntimeQuote.id});
  if(!executed)return deny();
  return receipt;
 });
}

/** GM-only administrative release of an actually stale empty pilot window.
 * No credit, no clock/hero/session rewrite, no C2 proof. A valid window instead
 * uses dual-approved close. There are no real holds in B2a. */
export async function invalidateStaleMesaDowntimeWindow(actorUserId:string,campaignId:string,windowId:string){
 flag();return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const m=await lockedMembership(tx,campaignId);if(m.gmUserId!==actorUserId)return authDeny();
  const window=await lockedOpenWindow(tx,campaignId);if(!window||window.id!==windowId||window.data.tasks.length||window.fingerprint!==downtimeFingerprint(window.data))return deny();
  const [session]=await tx.select().from(gmSession).where(and(eq(gmSession.id,window.sessionId),eq(gmSession.campaignId,campaignId))).for("update");
  const heroes=await tx.select({id:gmHero.id,ownerId:gmHero.ownerId}).from(gmHero).where(and(eq(gmHero.campaignId,campaignId),eq(gmHero.status,"active"),isNull(gmHero.archivedAt))).orderBy(asc(gmHero.id)).for("update");
  const rosterChanged=stable(heroes.map(h=>({heroId:h.id,ownerUserId:h.ownerId})).sort((a,b)=>a.heroId.localeCompare(b.heroId)))!==stable(window.data.participants)||heroes.some(h=>!activeMember(m,h.ownerId));
  if(session&&session.revision===window.sessionRevision&&session.phase==="scene"&&session.closedAt===null&&clockSeconds(session.scene)===window.data.cursorGameSeconds&&!rosterChanged&&window.gmUserId===m.gmUserId)return deny();
  const now=new Date();
  await tx.update(gmWizardDowntimeWindow).set({status:"invalidated",invalidatedAt:now,invalidatedByUserId:actorUserId,updatedAt:now}).where(and(eq(gmWizardDowntimeWindow.id,window.id),eq(gmWizardDowntimeWindow.status,"open")));
  return {ok:true,status:"invalidated" as const,partyAdvanceSeconds:0};
 });
}
