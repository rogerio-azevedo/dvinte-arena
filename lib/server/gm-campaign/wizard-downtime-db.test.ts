import {randomUUID} from "node:crypto";
import {and,eq,like} from "drizzle-orm";
import {beforeAll,describe,expect,it} from "vitest";
import {DEFAULT_GM_CAMPAIGN_SETTINGS} from "@/lib/game/gm-campaign/types";
import {generateCharacter} from "@/lib/game/generate-character";
import type {HeroVitals} from "@/lib/rules/types";

const url=process.env.WIZARD_DOWNTIME_QA_DATABASE_URL?.trim();
describe.skipIf(!url)("B2a session-bound authorized downtime — disposable PostgreSQL",()=>{
 let db:typeof import("@/lib/db/client").db,schema:typeof import("@/lib/db/schema"),auth:typeof import("@/lib/auth").auth;
 let store:typeof import("./store"),downtime:typeof import("./wizard-downtime-store"),locks:typeof import("@/lib/server/economy-locks");
 beforeAll(async()=>{
  if(!url||!["localhost","127.0.0.1","::1"].includes(new URL(url).hostname))throw Error("Disposable loopback DB required");
  process.env.DATABASE_URL=url;process.env.BETTER_AUTH_SECRET="qa-wizard-downtime-ephemeral-32chars";process.env.GM_CAMPAIGN_ENABLED="true";process.env.MCP_WIZARD_DOWNTIME_ENABLED="true";
  db=(await import("@/lib/db/client")).db;schema=await import("@/lib/db/schema");auth=(await import("@/lib/auth")).auth;
  store=await import("./store");downtime=await import("./wizard-downtime-store");locks=await import("@/lib/server/economy-locks");
 });
 async function user(name:string){return (await auth.api.signUpEmail({body:{name,email:`${randomUUID()}@example.invalid`,password:"QA-Downtime-2026-Only!"}})).user;}
 it("authenticates all approvals, atomic single clock tick and vitals, no replenishment, replay/concurrency/revoke/expiry, legacy and new-session manual",async()=>{
  const gm=await user("GM QA"),a=await user("Wizard A QA"),b=await user("Wizard B QA"),outsider=await user("Outsider QA");
  const globalIds=[randomUUID(),randomUUID()];
  for(const [i,u] of [a,b].entries()){
   const build={...generateCharacter({classId:"wizard",level:5,seed:101+i}),id:globalIds[i]!,ownerId:u.id,name:"QA wizard "+i};
   await db.insert(schema.character).values({id:build.id,ownerId:u.id,name:build.name,raceId:build.raceId,classId:build.classId,level:build.level,xp:build.xp,build});
  }
  const camp=await store.createGmCampaign(gm.id,{title:"QA downtime",description:"Synthetic",alias:"GM",settings:DEFAULT_GM_CAMPAIGN_SETTINGS});
  await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
  const invite=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:2});
  const heroA=(await store.acceptGmInvite(a.id,"Wizard A",invite.token,{alias:"Wizard A",characterId:globalIds[0]!})).heroId!;
  const heroB=(await store.acceptGmInvite(b.id,"Wizard B",invite.token,{alias:"Wizard B",characterId:globalIds[1]!})).heroId!;
  const session=(await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"})).sessionId;
  const getSession=async()=>(await db.select().from(schema.gmSession).where(eq(schema.gmSession.id,session)))[0]!;
  const getHero=async(id:string)=>(await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,id)))[0]!;
  const getGlobal=async(id:string)=>(await db.select().from(schema.character).where(eq(schema.character.id,id)))[0]!;
  const getWindow=async(id:string)=>(await db.select().from(schema.gmWizardDowntimeWindow).where(eq(schema.gmWizardDowntimeWindow.id,id)))[0]!;
  const prep=(actor:string,cmd:unknown,sid=session)=>downtime.prepareMesaDowntimeQuote(actor,camp.id,sid,cmd);
  const execute=(actor:string,q:string)=>downtime.executeMesaDowntimeQuote(actor,camp.id,q);
  async function approve(actor:string,q:{quoteId:string;confirmationKey:string},role:"gm-time"|"owner-time",choice:"approve"|"revoke"="approve"){
   return downtime.setMesaDowntimeApproval(actor,camp.id,q.quoteId,{role,choice,confirmationKey:q.confirmationKey});
  }
  async function everyone(q:{quoteId:string;confirmationKey:string}){await approve(gm.id,q,"gm-time");await approve(a.id,q,"owner-time");await approve(b.id,q,"owner-time");}
  const beforeClock=await getSession(),absent=structuredClone(beforeClock.scene);delete absent.explorationClock;
  await db.update(schema.gmSession).set({scene:absent}).where(eq(schema.gmSession.id,session));
  await expect(prep(gm.id,{kind:"open",budgetSeconds:172800})).rejects.toBeTruthy();
  // Explicit synthetic existing game clock; never a wall timestamp converted
  // to time. Only fixture setup, no production initialization route.
  await db.update(schema.gmSession).set({scene:{...absent,explorationClock:{elapsedSeconds:120,elapsedMinutes:2,updatedAt:new Date().toISOString()}}}).where(eq(schema.gmSession.id,session));
  for(const [i,id] of [heroA,heroB].entries()){
   const h=await getHero(id),v:HeroVitals={...h.vitals,currentHp:2+i,nonlethalDamage:3,spentPreparedEntryIds:["qa-spent-preparation"],spellRestEpoch:7,
    dailyClassResources:{turnUndeadSpent:2},abilityDamage:{str:2},activeEffects:[
     {id:"short-"+id,effectSpecId:"spell:shield-of-faith",label:"QA short private",appliedRound:1,conditions:[],durationRounds:50,remainingRounds:50,durationKind:"minutes"},
     {id:"long-"+id,effectSpecId:"spell:magic-vestment",label:"QA long private",appliedRound:1,conditions:[],durationRounds:300,remainingRounds:300,durationKind:"hours"},
    ]};
   await db.update(schema.gmHero).set({vitals:v}).where(eq(schema.gmHero.id,id));
  }
  const globalBefore=await Promise.all(globalIds.map(getGlobal)),heroesBefore=await Promise.all([heroA,heroB].map(getHero));
  process.env.MCP_WIZARD_DOWNTIME_ENABLED="false";
  await expect(prep(gm.id,{kind:"open",budgetSeconds:172800})).rejects.toBeTruthy();
  process.env.MCP_WIZARD_DOWNTIME_ENABLED="true";
  await expect(prep(gm.id,{kind:"begin-study",taskId:"fake-source"})).rejects.toBeTruthy();
  await expect(prep(outsider.id,{kind:"open",budgetSeconds:172800})).rejects.toBeTruthy();
  const q=await prep(gm.id,{kind:"open",budgetSeconds:172800});
  expect(q).toMatchObject({partyAdvanceSeconds:0,beforeGameSeconds:120,afterGameSeconds:120,requiredOwnerCount:2,ownRoles:["gm-time"],learnsSpell:false});
  const readA=await downtime.readMesaDowntimeQuote(a.id,camp.id,q.quoteId);
  expect(readA.ownRoles).toEqual(["owner-time"]);expect(JSON.stringify(readA)).not.toContain("QA long private");expect(JSON.stringify(readA)).not.toContain("contextFingerprint");
  await expect(downtime.readMesaDowntimeQuote(outsider.id,camp.id,q.quoteId)).rejects.toBeTruthy();
  await expect(approve(gm.id,q,"owner-time")).rejects.toBeTruthy();await expect(approve(a.id,q,"gm-time")).rejects.toBeTruthy();
  await expect(approve(a.id,{...q,confirmationKey:"fake"},"owner-time")).rejects.toBeTruthy();
  await approve(gm.id,q,"gm-time");await approve(a.id,q,"owner-time");
  const before=await getSession();await expect(execute(gm.id,q.quoteId)).rejects.toBeTruthy();expect(await getSession()).toEqual(before);
  await approve(b.id,q,"owner-time");await approve(b.id,q,"owner-time","revoke");
  await expect(execute(gm.id,q.quoteId)).rejects.toBeTruthy();await approve(b.id,q,"owner-time");
  const secondOpen=await prep(a.id,{kind:"open",budgetSeconds:172800});await everyone(secondOpen);
  const opens=await Promise.allSettled([execute(gm.id,q.quoteId),execute(a.id,secondOpen.quoteId)]);
  expect(opens.filter(x=>x.status==="fulfilled")).toHaveLength(1);
  const winner=opens[0]!.status==="fulfilled"?{quote:q,actor:gm.id}:{quote:secondOpen,actor:a.id};
  const openResult=await execute(winner.actor,winner.quote.quoteId);expect(openResult.partyAdvanceSeconds).toBe(0);
  expect((await getSession()).scene.explorationClock?.elapsedSeconds).toBe(120);
  // A second live session is never another source of downtime credit.
  const another=(await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"})).sessionId;
  expect(another).not.toBe(session);
  await expect(prep(gm.id,{kind:"advance",seconds:60})).rejects.toBeTruthy();
  await expect(prep(gm.id,{kind:"advance",seconds:60},another)).rejects.toBeTruthy();
  const [anotherRow]=await db.select().from(schema.gmSession).where(eq(schema.gmSession.id,another));
  await store.executeGmSessionCommand(gm.id,camp.id,another,{command:{type:"close_session"},expectedRevision:anotherRow!.revision,idempotencyKey:randomUUID()});
  const window=await getWindow(openResult.windowId);expect(window.data.tasks).toEqual([]);expect(window.data.receipts[0]?.approvals.ownerApprovals).toHaveLength(2);
  // No actual hold or learning operation is exposed in the B2a service.
  await expect(prep(a.id,{kind:"begin-writing",taskId:"fake"})).rejects.toBeTruthy();
  const advance=await prep(a.id,{kind:"advance",seconds:600}),sameBaseline=await prep(gm.id,{kind:"advance",seconds:120});
  await everyone(advance);await everyone(sameBaseline);
  // Actual membership revoked after all confirmations: deny without writes.
  await db.update(schema.gmMember).set({status:"revoked"}).where(and(eq(schema.gmMember.campaignId,camp.id),eq(schema.gmMember.userId,b.id)));
  await expect(execute(a.id,advance.quoteId)).rejects.toBeTruthy();
  await db.update(schema.gmMember).set({status:"active"}).where(and(eq(schema.gmMember.campaignId,camp.id),eq(schema.gmMember.userId,b.id)));
  // Induce a terminal receipt uniqueness conflict in this disposable DB
  // after the proposed session/vitals/window updates. Entire tx must roll back.
  const collisionId=randomUUID(),rollbackSession=await getSession(),rollbackHeroes=await Promise.all([heroA,heroB].map(getHero)),rollbackWindow=await getWindow(window.id);
  const rollbackEvents=await db.select().from(schema.gmEvent).where(eq(schema.gmEvent.sessionId,session));
  await db.insert(schema.gmCommand).values({id:collisionId,campaignId:camp.id,sessionId:session,actorId:a.id,idempotencyKey:`wizard-downtime:${advance.quoteId}`,payloadHash:"qa-collision",resultingRevision:rollbackSession.revision,receipt:{qa:true}});
  await expect(execute(a.id,advance.quoteId)).rejects.toBeTruthy();
  expect(await getSession()).toEqual(rollbackSession);expect(await Promise.all([heroA,heroB].map(getHero))).toEqual(rollbackHeroes);
  expect(await getWindow(window.id)).toEqual(rollbackWindow);
  expect(await db.select().from(schema.gmEvent).where(eq(schema.gmEvent.sessionId,session))).toEqual(rollbackEvents);
  const [afterRollbackQuote]=await db.select().from(schema.gmWizardDowntimeQuote).where(eq(schema.gmWizardDowntimeQuote.id,advance.quoteId));
  expect(afterRollbackQuote?.status).toBe("pending");expect(afterRollbackQuote?.receipt).toBeNull();
  await db.delete(schema.gmCommand).where(eq(schema.gmCommand.id,collisionId));
  const receipts=await Promise.all([execute(a.id,advance.quoteId),execute(a.id,advance.quoteId)]);
  expect(receipts[0]).toEqual(receipts[1]);expect(receipts[0]).toMatchObject({partyAdvanceSeconds:600,clockBeforeSeconds:120,clockAfterSeconds:720});
  await expect(execute(gm.id,sameBaseline.quoteId)).rejects.toBeTruthy();
  expect((await getSession()).scene.explorationClock?.elapsedSeconds).toBe(720);
  const advanced=await Promise.all([heroA,heroB].map(getHero));
  for(const [i,h] of advanced.entries()){
   expect(h.build).toEqual(heroesBefore[i]?.build);expect(h.vitals.currentHp).toBe(2+i);expect(h.vitals.nonlethalDamage).toBe(3);
   expect(h.vitals.spentPreparedEntryIds).toEqual(["qa-spent-preparation"]);expect(h.vitals.spellRestEpoch).toBe(7);
   expect(h.vitals.dailyClassResources).toEqual({turnUndeadSpent:2});expect(h.vitals.abilityDamage).toEqual({str:2});
   expect(h.vitals.activeEffects?.map(e=>[e.id,e.remainingRounds])).toEqual([["long-"+h.id,200]]);
  }
  expect(await Promise.all(globalIds.map(getGlobal))).toEqual(globalBefore);
  const commands=await db.select().from(schema.gmCommand).where(and(eq(schema.gmCommand.sessionId,session),like(schema.gmCommand.idempotencyKey,"wizard-downtime:%")));
  expect(commands).toHaveLength(2);
  const events=await db.select().from(schema.gmEvent).where(eq(schema.gmEvent.sessionId,session));
  expect(events.filter(e=>e.summary.includes("Downtime autorizado:"))).toHaveLength(1);
  expect(JSON.stringify(events)).not.toContain("QA long private");
  // Expiry after waiting for Tier-2 lock, not just at request intake.
  const expired=await prep(a.id,{kind:"advance",seconds:60});await everyone(expired);
  let locked!:()=>void,unlock!:()=>void;
  const acquired=new Promise<void>(res=>{locked=res;}),release=new Promise<void>(res=>{unlock=res;});
  const blocker=db.transaction(async tx=>{await locks.lockGmCampaignEconomyTx(tx,camp.id);locked();await release;});
  await acquired;
  await db.update(schema.gmWizardDowntimeQuote).set({expiresAt:new Date(Date.now()+120)}).where(eq(schema.gmWizardDowntimeQuote.id,expired.quoteId));
  const waiting=execute(a.id,expired.quoteId).then(()=>false,()=>true);
  await new Promise(r=>setTimeout(r,180));unlock();await blocker;expect(await waiting).toBe(true);
  expect((await getSession()).scene.explorationClock?.elapsedSeconds).toBe(720);
  // Stale on another legitimate scene command; no retroactive credit or
  // automatic transfer. GM can clear ONLY a stale empty pilot window.
  await expect(downtime.invalidateStaleMesaDowntimeWindow(gm.id,camp.id,window.id)).rejects.toBeTruthy();
  const drift=await prep(gm.id,{kind:"advance",seconds:120});await everyone(drift);
  const ss=await getSession();
  await db.update(schema.gmSession).set({revision:ss.revision+1,scene:{...ss.scene,explorationClock:{...ss.scene.explorationClock!,elapsedSeconds:726,elapsedMinutes:726/60}}}).where(eq(schema.gmSession.id,session));
  await expect(execute(gm.id,drift.quoteId)).rejects.toBeTruthy();
  await expect(downtime.invalidateStaleMesaDowntimeWindow(a.id,camp.id,window.id)).rejects.toBeTruthy();
  expect(await downtime.invalidateStaleMesaDowntimeWindow(gm.id,camp.id,window.id)).toMatchObject({partyAdvanceSeconds:0,status:"invalidated"});
  expect((await getWindow(window.id)).status).toBe("invalidated");
  expect((await getSession()).scene.explorationClock?.elapsedSeconds).toBe(726);
  const reopened=await prep(gm.id,{kind:"open",budgetSeconds:86400});await everyone(reopened);const reopenedReceipt=await execute(gm.id,reopened.quoteId);
  const close=await prep(gm.id,{kind:"close"});await everyone(close);expect(await execute(gm.id,close.quoteId)).toMatchObject({status:"closed",partyAdvanceSeconds:0});
  expect((await getWindow(reopenedReceipt.windowId)).status).toBe("closed");
  expect(await Promise.all(globalIds.map(getGlobal))).toEqual(globalBefore);
 });
});
