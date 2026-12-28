import {randomUUID} from "node:crypto";
import {eq} from "drizzle-orm";
import {beforeAll,describe,it,expect} from "vitest";
import type {CharacterBuild} from "@/lib/rules/types";
import {DEFAULT_GM_CAMPAIGN_SETTINGS} from "@/lib/game/gm-campaign/types";
import {quoteWizardVolumeInscription} from "@/lib/server/wizard-spellbook-volumes";
import {downtimeFingerprint,proposeWizardDowntime,type DowntimeHost,type DowntimeRequest} from "@/lib/server/wizard-downtime-lifecycle";
import {proposeWizardResourceGuard} from "@/lib/server/wizard-resource-hold-guard";

const url=process.env.WIZARD_HOLD_QA_DATABASE_URL?.trim();
describe.skipIf(!url)("B2b experimental hero-row resource guard — disposable PostgreSQL only",()=>{
 let db:typeof import("@/lib/db/client").db,schema:typeof import("@/lib/db/schema"),auth:typeof import("@/lib/auth").auth,store:typeof import("./store");
 let books:typeof import("./wizard-spellbook-store"),downtime:typeof import("./wizard-downtime-store"),locks:typeof import("@/lib/server/economy-locks");
 beforeAll(async()=>{
  if(!url||!["localhost","127.0.0.1","::1"].includes(new URL(url).hostname))throw Error("Disposable loopback DB required");
  process.env.DATABASE_URL=url;process.env.BETTER_AUTH_SECRET="qa-wizard-hold-ephemeral-32chars";process.env.GM_CAMPAIGN_ENABLED="true";
  process.env.MCP_WIZARD_SPELLBOOK_RECONCILIATION_ENABLED="true";process.env.MCP_WIZARD_DOWNTIME_ENABLED="true";
  db=(await import("@/lib/db/client")).db;schema=await import("@/lib/db/schema");auth=(await import("@/lib/auth")).auth;store=await import("./store");
  books=await import("./wizard-spellbook-store");downtime=await import("./wizard-downtime-store");locks=await import("@/lib/server/economy-locks");
 });
 async function user(name:string){return (await auth.api.signUpEmail({body:{name,email:`${randomUUID()}@example.invalid`,password:"QA-Hold-Only2026!"}})).user;}
 it("real metadata proof + synthetic B1 task, orphan/tampered hold rejected, concurrent old writers frozen, atomic release, others/global isolated",async()=>{
  const gm=await user("GM QA"),owner=await user("Wizard QA"),ally=await user("Ally QA"),outside=await user("Outside QA");
  const globalIds=[randomUUID(),randomUUID()];
  for(const [i,u] of [owner,ally].entries()){
   const b:CharacterBuild={id:globalIds[i]!,ownerId:u.id,name:"Wizard QA "+i,raceId:"human",classId:"wizard",level:5,alignment:"N",
    baseScores:{str:10,dex:12,con:14,int:18,wis:10,cha:10},skillRanks:{spellcraft:8},feats:[],weaponId:"quarterstaff",armorId:null,shieldId:null,
    spells:["magic-missile"],xp:10000,goldCp:100000,shopRevision:7,grimoire:{revision:2,spellbook:["magic-missile"],preparedSpells:{"1":["magic-missile"]}},inventoryInstances:[
     {instanceId:randomUUID(),itemId:"spellbook-wizards-blank",quantity:1,identified:true,origin:"shop",rulesVersion:"srd-3.5-v1"},
     {instanceId:randomUUID(),itemId:"scroll-arcane-fireball-cl5",quantity:1,identified:true,charges:1,maxCharges:1,origin:"shop",rulesVersion:"srd-3.5-v1"},
    ]};
   await db.insert(schema.character).values({id:b.id,ownerId:u.id,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b});
  }
  const camp=await store.createGmCampaign(gm.id,{title:"QA guard",description:"synthetic only",alias:"GM",settings:DEFAULT_GM_CAMPAIGN_SETTINGS});
  await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
  const inv=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:2});
  const heroId=(await store.acceptGmInvite(owner.id,"Wizard",inv.token,{alias:"Wizard",characterId:globalIds[0]!})).heroId!;
  const allyId=(await store.acceptGmInvite(ally.id,"Ally",inv.token,{alias:"Ally",characterId:globalIds[1]!})).heroId!;
  const hero=async(id=heroId)=>(await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,id)))[0]!;
  const global=async(id:string)=>(await db.select().from(schema.character).where(eq(schema.character.id,id)))[0]!;
  const h=await hero(),book=h.build.inventoryInstances!.find(i=>i.itemId==="spellbook-wizards-blank")!,source=h.build.inventoryInstances!.find(i=>i.itemId==="scroll-arcane-fireball-cl5")!;
  const recon=await books.prepareMesaBookReconciliation(owner.id,camp.id,heroId,{books:[{bookInstanceId:book.instanceId,entries:[{spellId:"magic-missile",firstPage:2}]}]});
  await books.setMesaBookApproval(owner.id,camp.id,recon.reconciliationId,{role:"owner-book",confirmationKey:recon.confirmationKey,choice:"attest-existing"});
  await books.setMesaBookApproval(gm.id,camp.id,recon.reconciliationId,{role:"gm-book",confirmationKey:recon.confirmationKey,choice:"attest-existing"});
  await books.executeMesaBookReconciliation(owner.id,camp.id,recon.reconciliationId);
  expect(await books.readMesaVerifiedBookVolumes(owner.id,camp.id,heroId)).toMatchObject({status:"recognized-metadata"});
  const [ledger]=await db.select().from(schema.gmWizardSpellbookLedger).where(eq(schema.gmWizardSpellbookLedger.heroId,heroId));
  const context={contextType:"gm_hero" as const,entityId:heroId,ownerUserId:owner.id,campaignId:camp.id};
  const volumeInput={context,expectedInventoryRevision:h.build.shopRevision!,expectedGrimoireRevision:h.build.grimoire!.revision!,expectedVolumeRevision:ledger!.revision,
   sourceInstanceId:source.instanceId,destinationBookInstanceId:book.instanceId,spellId:"fireball"};
  // ONLY synthetic fixture uses persisted, already verified C1B proof to
  // construct C1 quote/B1 task; application has no acquire/learn command.
  const vQuote=quoteWizardVolumeInscription(volumeInput,{readCurrent:()=>({context,build:h.build,volumes:ledger!.data,authorized:true,provenanceVerified:true})});
  if(vQuote.kind!=="volume-inscription-preview")throw Error(vQuote.reason);
  const session=(await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"})).sessionId;
  const sessionRow=async()=>(await db.select().from(schema.gmSession).where(eq(schema.gmSession.id,session)))[0]!;
  const s=await sessionRow();
  await db.update(schema.gmSession).set({scene:{...s.scene,explorationClock:{elapsedSeconds:120,elapsedMinutes:2,updatedAt:new Date().toISOString()}}}).where(eq(schema.gmSession.id,session));
  const q=await downtime.prepareMesaDowntimeQuote(gm.id,camp.id,session,{kind:"open",budgetSeconds:2*86400});
  for(const [actor,role] of [[gm.id,"gm-time"],[owner.id,"owner-time"],[ally.id,"owner-time"]] as const)await downtime.setMesaDowntimeApproval(actor,camp.id,q.quoteId,{role,confirmationKey:q.confirmationKey,choice:"approve"});
  const open=await downtime.executeMesaDowntimeQuote(gm.id,camp.id,q.quoteId);
  const getWin=async()=>(await db.select().from(schema.gmWizardDowntimeWindow).where(eq(schema.gmWizardDowntimeWindow.id,open.windowId)))[0]!;
  const w=await getWin(),taskId="qa-synthetic-study";
  const request:DowntimeRequest={campaignId:camp.id,clockId:session,windowId:w.id,expectedWindowRevision:w.windowRevision,expectedWindowFingerprint:w.fingerprint,
   expectedClockRevision:w.data.clockRevision,expectedGameSeconds:120,actionId:randomUUID(),command:{kind:"begin-study",taskId,volumeInput,decipherReceiptId:"qa-fixture-decipher"}};
  // B2a ingress still fails closed. No live study is begun.
  await expect(downtime.prepareMesaDowntimeQuote(owner.id,camp.id,session,request.command)).rejects.toBeTruthy();
  const host:DowntimeHost={readCurrent:()=>({campaignId:camp.id,clockId:session,windowId:w.id,authoritative:true,clockRevision:w.data.clockRevision,gameSeconds:120,
    activeGmUserId:gm.id,callerUserId:owner.id,phase:"scene",noConflictingRunOrActivity:true,affectedParticipants:w.data.participants,window:w.data,windowFingerprint:w.fingerprint}),
   verifyAuthority:i=>({requestFingerprint:i.requestFingerprint,gmApprovalReceiptId:"qa-fixture-gm",ownerApprovals:[{ownerUserId:owner.id,receiptId:"qa-fixture-owner"}]}),
   readVolumeQuote:()=>vQuote,verifyWorkingFacts:()=>true,verifyStudyEligibility:()=>({currentSkillRank:8}),verifyStudyCheck:()=>null};
  const proposed=proposeWizardDowntime(request,host);if(proposed.kind!=="transition")throw Error(proposed.kind==="manual"?proposed.reason:"not transition");
  const sr=(await sessionRow()).revision+1;
  // Seed ONLY fixture metadata from sealed pure B1 output. No time or hero
  // build/vitals changes; this is not an application task writer.
  await db.transaction(async tx=>{
   await tx.update(schema.gmSession).set({revision:sr}).where(eq(schema.gmSession.id,session));
   await tx.update(schema.gmWizardDowntimeWindow).set({data:proposed.next,windowRevision:proposed.next.revision,sessionRevision:sr,fingerprint:proposed.nextWindowFingerprint}).where(eq(schema.gmWizardDowntimeWindow.id,w.id));
  });
  const seeded=await getWin();
  const draftInput={window:seeded.data,windowFingerprint:seeded.fingerprint,sessionId:session,sessionRevision:sr,heroRevision:h.revision,ledgerFingerprint:ledger!.ledgerFingerprint,taskId,volumeQuote:vQuote,currentRecordsVerifiedByHost:true};
  const draft=proposeWizardResourceGuard(draftInput);
  expect(draft).toMatchObject({executable:false,reservationActive:false,acquireEnabled:false,coverage:"hero-row-only"});
  expect(proposeWizardResourceGuard({...draftInput,volumeQuote:JSON.parse(JSON.stringify(vQuote))})).toBeNull();
  expect(proposeWizardResourceGuard({...draftInput,windowFingerprint:"a".repeat(64)})).toBeNull();
  expect(proposeWizardResourceGuard({...draftInput,currentRecordsVerifiedByHost:false})).toBeNull();
  const forgedWindow=structuredClone(draftInput.window);forgedWindow.receipts=[];
  expect(proposeWizardResourceGuard({...draftInput,window:forgedWindow,windowFingerprint:downtimeFingerprint(forgedWindow)})).toBeNull();
  if(!draft)throw Error("guard draft unavailable");
  const holdId=randomUUID(),row={id:holdId,...draft.guardFields,status:"active" as const};
  const before=await hero(),beforeAlly=await hero(allyId),globalBefore=await Promise.all(globalIds.map(global));
  const hold=async()=>(await db.select().from(schema.gmWizardResourceHold).where(eq(schema.gmWizardResourceHold.id,holdId)))[0];
  // No orphan row commits, no pointer without real row, no forged source/page.
  await expect(db.insert(schema.gmWizardResourceHold).values(row)).rejects.toBeTruthy();expect(await hold()).toBeUndefined();
  await expect(db.update(schema.gmHero).set({wizardDowntimeHoldId:"invented"}).where(eq(schema.gmHero.id,heroId))).rejects.toBeTruthy();
  await expect(db.transaction(async tx=>{
   await tx.insert(schema.gmWizardResourceHold).values({...row,sourceItemId:"invented"});
   await tx.update(schema.gmHero).set({wizardDowntimeHoldId:holdId}).where(eq(schema.gmHero.id,heroId));
  })).rejects.toBeTruthy();
  await expect(db.transaction(async tx=>{
   await tx.insert(schema.gmWizardResourceHold).values({...row,firstPage:2,lastPage:4}); // overlaps existing missile at p2
   await tx.update(schema.gmHero).set({wizardDowntimeHoldId:holdId}).where(eq(schema.gmHero.id,heroId));
  })).rejects.toBeTruthy();
  // Clock drift without a revision bump cannot mint a hold; restore only
  // this disposable fixture afterward, never grant retroactive credit.
  const clockBefore=await sessionRow();
  await db.update(schema.gmSession).set({scene:{...clockBefore.scene,explorationClock:{...clockBefore.scene.explorationClock!,elapsedSeconds:121,elapsedMinutes:121/60}}}).where(eq(schema.gmSession.id,session));
  await expect(db.transaction(async tx=>{
   await tx.insert(schema.gmWizardResourceHold).values(row);
   await tx.update(schema.gmHero).set({wizardDowntimeHoldId:holdId}).where(eq(schema.gmHero.id,heroId));
  })).rejects.toBeTruthy();
  await db.update(schema.gmSession).set({scene:clockBefore.scene}).where(eq(schema.gmSession.id,session));
  expect(await hold()).toBeUndefined();expect(await hero()).toEqual(before);

  // Repeatable-read old writer took a snapshot before acquisition. Pointer row
  // update ensures the stale UPDATE fails even if it cannot see hold row.
  let readReady!:()=>void,letReadGo!:()=>void;
  const readSeen=new Promise<void>(r=>{readReady=r;}),readRelease=new Promise<void>(r=>{letReadGo=r;});
  const staleWriter=db.transaction(async tx=>{
   await tx.select().from(schema.gmHero).where(eq(schema.gmHero.id,heroId));readReady();await readRelease;
   await tx.update(schema.gmHero).set({build:{...before.build,goldCp:999}}).where(eq(schema.gmHero.id,heroId));
  },{isolationLevel:"repeatable read"}).then(()=>false,()=>true);
  await readSeen;
  let acquired!:()=>void,commitAcquire!:()=>void;
  const acquireReady=new Promise<void>(r=>{acquired=r;}),acquireRelease=new Promise<void>(r=>{commitAcquire=r;});
  const acquiredTx=db.transaction(async tx=>{
   await locks.lockGmCampaignEconomyTx(tx,camp.id);
   await tx.insert(schema.gmWizardResourceHold).values(row);
   await tx.update(schema.gmHero).set({wizardDowntimeHoldId:holdId}).where(eq(schema.gmHero.id,heroId));
   acquired();await acquireRelease;
  });
  await acquireReady;
  const waiting=db.update(schema.gmHero).set({vitals:{...before.vitals,currentHp:1}}).where(eq(schema.gmHero.id,heroId)).then(()=>false,()=>true);
  await new Promise(r=>setTimeout(r,40));commitAcquire();await acquiredTx;letReadGo();
  expect(await waiting).toBe(true);expect(await staleWriter).toBe(true);
  expect((await hold())?.status).toBe("active");
  expect(await hero()).toEqual({...before,wizardDowntimeHoldId:holdId});
  // The DB guard catches any hero row mutation, not just a particular service.
  const b=structuredClone(before.build);b.inventoryInstances=b.inventoryInstances!.filter(i=>i.instanceId!==source.instanceId);
  await expect(db.update(schema.gmHero).set({build:b}).where(eq(schema.gmHero.id,heroId))).rejects.toBeTruthy();
  await expect(db.update(schema.gmHero).set({vitals:{...before.vitals,currentHp:1}}).where(eq(schema.gmHero.id,heroId))).rejects.toBeTruthy();
  await expect(db.update(schema.gmHero).set({status:"archived",archivedAt:new Date()}).where(eq(schema.gmHero.id,heroId))).rejects.toBeTruthy();
  await expect(db.delete(schema.gmHero).where(eq(schema.gmHero.id,heroId))).rejects.toBeTruthy();
  await expect(db.update(schema.gmHero).set({wizardDowntimeHoldId:null}).where(eq(schema.gmHero.id,heroId))).rejects.toBeTruthy();
  await expect(db.delete(schema.gmWizardResourceHold).where(eq(schema.gmWizardResourceHold.id,holdId))).rejects.toBeTruthy();
  await expect(db.update(schema.gmWizardResourceHold).set({sourceItemId:"changed"}).where(eq(schema.gmWizardResourceHold.id,holdId))).rejects.toBeTruthy();
  await expect(db.update(schema.gmWizardResourceHold).set({status:"released",releasedAt:new Date(),releasedByUserId:outside.id}).where(eq(schema.gmWizardResourceHold.id,holdId))).rejects.toBeTruthy();
  // Even valid release terminal row cannot commit without clearing pointer.
  await expect(db.update(schema.gmWizardResourceHold).set({status:"released",releasedAt:new Date(),releasedByUserId:owner.id}).where(eq(schema.gmWizardResourceHold.id,holdId))).rejects.toBeTruthy();
  expect((await hold())?.status).toBe("active");
  await db.update(schema.gmHero).set({vitals:{...beforeAlly.vitals,currentHp:2}}).where(eq(schema.gmHero.id,allyId));
  expect((await hero(allyId)).vitals.currentHp).toBe(2);
  expect(await Promise.all(globalIds.map(global))).toEqual(globalBefore);

  await db.transaction(async tx=>{
   await locks.lockGmCampaignEconomyTx(tx,camp.id);
   await tx.update(schema.gmWizardResourceHold).set({status:"released",releasedAt:new Date(),releasedByUserId:gm.id}).where(eq(schema.gmWizardResourceHold.id,holdId));
   await tx.update(schema.gmHero).set({wizardDowntimeHoldId:null}).where(eq(schema.gmHero.id,heroId));
  });
  expect((await hold())?.status).toBe("released");expect(await hero()).toEqual(before);
  await expect(db.update(schema.gmWizardResourceHold).set({status:"active",releasedAt:null,releasedByUserId:null}).where(eq(schema.gmWizardResourceHold.id,holdId))).rejects.toBeTruthy();
  await db.update(schema.gmHero).set({vitals:{...before.vitals,currentHp:2}}).where(eq(schema.gmHero.id,heroId));
  expect((await hero()).vitals.currentHp).toBe(2);expect((await hero()).build).toEqual(before.build);
  expect(await Promise.all(globalIds.map(global))).toEqual(globalBefore);
  expect((await sessionRow()).scene.explorationClock?.elapsedSeconds).toBe(120);
 });
});
