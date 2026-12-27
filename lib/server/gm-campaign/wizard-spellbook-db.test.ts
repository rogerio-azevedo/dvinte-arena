import {randomUUID} from "node:crypto";
import {eq} from "drizzle-orm";
import {beforeAll,describe,it,expect} from "vitest";
import {DEFAULT_GM_CAMPAIGN_SETTINGS} from "@/lib/game/gm-campaign/types";
import type {CharacterBuild} from "@/lib/rules/types";
const url=process.env.WIZARD_SPELLBOOK_QA_DATABASE_URL?.trim();
describe.skipIf(!url)("C1B persisted physical volume receipts — disposable PostgreSQL",()=>{
 let db:typeof import("@/lib/db/client").db,schema:typeof import("@/lib/db/schema"),auth:typeof import("@/lib/auth").auth,store:typeof import("./store"),books:typeof import("./wizard-spellbook-store");
 beforeAll(async()=>{
  if(!url||!["localhost","127.0.0.1","::1"].includes(new URL(url).hostname))throw Error("Disposable loopback DB required");
  process.env.DATABASE_URL=url;process.env.BETTER_AUTH_SECRET="qa-wizard-book-ephemeral-32chars";process.env.GM_CAMPAIGN_ENABLED="true";process.env.MCP_WIZARD_SPELLBOOK_RECONCILIATION_ENABLED="true";
  db=(await import("@/lib/db/client")).db;schema=await import("@/lib/db/schema");auth=(await import("@/lib/auth")).auth;store=await import("./store");books=await import("./wizard-spellbook-store");
 });
 async function user(name:string){return (await auth.api.signUpEmail({body:{name,email:`${randomUUID()}@example.invalid`,password:"QA-WizardBook-Only2026!"}})).user;}
 it("actual owner/GM attest existing books and known spell exactly, proof revalidates, preview no hold, stale/no proof/manual and no mutation",async()=>{
  const gm=await user("GM QA"),owner=await user("Wizard QA"),outside=await user("Outsider QA"),globalId=randomUUID();
  const b:CharacterBuild={id:globalId,ownerId:owner.id,name:"Wizard QA",raceId:"human",classId:"wizard",level:5,alignment:"N",
   baseScores:{str:10,dex:12,con:14,int:18,wis:10,cha:10},skillRanks:{spellcraft:8},feats:[],weaponId:"quarterstaff",armorId:null,shieldId:null,
   spells:["magic-missile"],xp:10000,goldCp:100000,shopRevision:7,grimoire:{revision:2,spellbook:["magic-missile"],preparedSpells:{"1":["magic-missile"]}},
   inventoryInstances:[
    {instanceId:randomUUID(),itemId:"spellbook-wizards-blank",quantity:1,identified:true,origin:"shop",rulesVersion:"srd-3.5-v1"},
    {instanceId:randomUUID(),itemId:"blessed-book",quantity:1,identified:true,origin:"shop",rulesVersion:"srd-3.5-v1"},
    {instanceId:randomUUID(),itemId:"scroll-arcane-fireball-cl5",quantity:1,identified:true,charges:1,maxCharges:1,origin:"shop",rulesVersion:"srd-3.5-v1"}]};
  await db.insert(schema.character).values({id:b.id,ownerId:owner.id,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b});
  const camp=await store.createGmCampaign(gm.id,{title:"QA book",description:"synthetic",alias:"GM",settings:DEFAULT_GM_CAMPAIGN_SETTINGS});
  await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
  const inv=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:1});
  const heroId=(await store.acceptGmInvite(owner.id,"Wizard",inv.token,{alias:"Wizard",characterId:globalId})).heroId!;
  const hero=async()=>(await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,heroId)))[0]!;
  const global=async()=>(await db.select().from(schema.character).where(eq(schema.character.id,globalId)))[0]!;
  const ledger=async()=>(await db.select().from(schema.gmWizardSpellbookLedger).where(eq(schema.gmWizardSpellbookLedger.heroId,heroId)))[0];
  const initial=await hero(),globalBefore=await global();
  expect(initial.build.id).toBe(heroId);
  const normal=initial.build.inventoryInstances!.find(i=>i.itemId==="spellbook-wizards-blank")!,blessed=initial.build.inventoryInstances!.find(i=>i.itemId==="blessed-book")!,scroll=initial.build.inventoryInstances!.find(i=>i.itemId==="scroll-arcane-fireball-cl5")!;
  expect(normal).toBeDefined();expect(blessed).toBeDefined();expect(scroll).toBeDefined();
  const layout={books:[{bookInstanceId:normal.instanceId,entries:[{spellId:"magic-missile",firstPage:2}]},{bookInstanceId:blessed.instanceId,entries:[]}]};
  const request={sourceInstanceId:scroll.instanceId,destinationBookInstanceId:normal.instanceId,spellId:"fireball"};
  const prepare=(actor:string,raw:unknown=layout)=>books.prepareMesaBookReconciliation(actor,camp.id,heroId,raw);
  const read=(actor:string=owner.id)=>books.readMesaVerifiedBookVolumes(actor,camp.id,heroId);
  const preview=(raw:unknown=request,actor:string=owner.id)=>books.previewMesaWizardInscription(actor,camp.id,heroId,raw);
  const approve=(actor:string,q:{reconciliationId:string;confirmationKey:string},role:"gm-book"|"owner-book",choice:"attest-existing"|"withdraw"="attest-existing")=>books.setMesaBookApproval(actor,camp.id,q.reconciliationId,{role,choice,confirmationKey:q.confirmationKey});
  const execute=(actor:string,q:string)=>books.executeMesaBookReconciliation(actor,camp.id,q);
  process.env.MCP_WIZARD_SPELLBOOK_RECONCILIATION_ENABLED="false";await expect(prepare(owner.id)).rejects.toBeTruthy();process.env.MCP_WIZARD_SPELLBOOK_RECONCILIATION_ENABLED="true";
  await expect(prepare(outside.id)).rejects.toBeTruthy();await expect(read(outside.id)).rejects.toBeTruthy();
  expect(await read()).toMatchObject({status:"manual-required"});expect(await preview()).toEqual({status:"manual-required",reservationActive:false});
  await expect(prepare(owner.id,{books:[{bookInstanceId:"missing",entries:layout.books[0]!.entries}]})).rejects.toBeTruthy();
  await expect(prepare(owner.id,{books:[{bookInstanceId:normal.instanceId,entries:[{spellId:"fireball",firstPage:1}]}]})).rejects.toBeTruthy();
  await expect(prepare(owner.id,{books:[{bookInstanceId:normal.instanceId,entries:[] }]})).rejects.toBeTruthy();
  await expect(prepare(owner.id,{books:layout.books.map(v=>({...v,entries:layout.books[0]!.entries}))})).rejects.toBeTruthy();
  const expired=await prepare(owner.id);await approve(owner.id,expired,"owner-book");await approve(gm.id,expired,"gm-book");
  await db.update(schema.gmWizardBookReconciliation).set({expiresAt:new Date(Date.now()-1)}).where(eq(schema.gmWizardBookReconciliation.id,expired.reconciliationId));
  await expect(execute(owner.id,expired.reconciliationId)).rejects.toBeTruthy();expect(await ledger()).toBeUndefined();
  const stale=await prepare(owner.id);await approve(owner.id,stale,"owner-book");await approve(gm.id,stale,"gm-book");
  // Actual authoritative mutation in disposable fixture invalidates both approvals.
  await db.update(schema.gmHero).set({revision:initial.revision+1}).where(eq(schema.gmHero.id,heroId));
  await expect(execute(owner.id,stale.reconciliationId)).rejects.toBeTruthy();expect(await ledger()).toBeUndefined();
  // Restore fixture baseline only for independent successful proof.
  await db.update(schema.gmHero).set({revision:initial.revision}).where(eq(schema.gmHero.id,heroId));
  const q=await prepare(owner.id),q2=await prepare(gm.id);
  const gmView=await books.readMesaBookReconciliationQuote(gm.id,camp.id,q.reconciliationId);
  expect(gmView.ownRoles).toEqual(["gm-book"]);expect(gmView.metadataOnly).toBe(true);
  await expect(books.readMesaBookReconciliationQuote(outside.id,camp.id,q.reconciliationId)).rejects.toBeTruthy();
  await expect(approve(owner.id,q,"gm-book")).rejects.toBeTruthy();await expect(approve(gm.id,q,"owner-book")).rejects.toBeTruthy();
  await expect(approve(owner.id,{...q,confirmationKey:"fake"},"owner-book")).rejects.toBeTruthy();
  await approve(owner.id,q,"owner-book");await expect(execute(owner.id,q.reconciliationId)).rejects.toBeTruthy();
  await approve(gm.id,q,"gm-book");await approve(gm.id,q,"gm-book","withdraw");
  await expect(execute(owner.id,q.reconciliationId)).rejects.toBeTruthy();await approve(gm.id,q,"gm-book");
  await approve(owner.id,q2,"owner-book");await approve(gm.id,q2,"gm-book");
  const executions=await Promise.allSettled([execute(owner.id,q.reconciliationId),execute(gm.id,q2.reconciliationId)]);
  expect(executions.filter(x=>x.status==="fulfilled")).toHaveLength(1);
  const winner=executions[0]!.status==="fulfilled"?{actor:owner.id,q}:{actor:gm.id,q:q2};
  expect(await execute(winner.actor,winner.q.reconciliationId)).toMatchObject({ok:true,metadataOnly:true,learnsSpell:false,reservationActive:false});
  expect(await hero()).toEqual(initial);expect(await global()).toEqual(globalBefore);
  const row=(await ledger())!;
  expect(row.data.volumes.flatMap(v=>v.entries)).toEqual([expect.objectContaining({spellId:"magic-missile",firstPage:2,provenance:{kind:"legacy-import",receiptId:winner.q.reconciliationId}})]);
  expect((await read()).status).toBe("recognized-metadata");
  const plain=await preview();expect(plain).toMatchObject({status:"manual-preview",reservationActive:false,learnsSpell:false,destination:{firstPage:3,lastPage:5,inkCostCp:30000}});
  const free=await preview({...request,destinationBookInstanceId:blessed.instanceId});expect(free).toMatchObject({status:"manual-preview",reservationActive:false,destination:{inkCostCp:0,firstPage:1,lastPage:3}});
  expect(await hero()).toEqual(initial);expect(await global()).toEqual(globalBefore);
  // Exact persisted proof, not a bare metadata row, is necessary.
  const proofs=await db.select().from(schema.gmWizardBookApproval).where(eq(schema.gmWizardBookApproval.reconciliationId,winner.q.reconciliationId));
  const proof=proofs.find(p=>p.role==="owner-book")!;
  await db.update(schema.gmWizardBookApproval).set({approvalReceiptId:"forged"}).where(eq(schema.gmWizardBookApproval.id,proof.id));
  expect(await read()).toEqual({status:"manual-required"});expect(await preview()).toEqual({status:"manual-required",reservationActive:false});
  await db.update(schema.gmWizardBookApproval).set({approvalReceiptId:proof.approvalReceiptId}).where(eq(schema.gmWizardBookApproval.id,proof.id));
  expect((await read()).status).toBe("recognized-metadata");
  // Current gold/unrelated shop revision does not create or erase pages.
  const changed=structuredClone(initial.build);changed.goldCp!+=100;changed.shopRevision!+=1;
  await db.update(schema.gmHero).set({build:changed,revision:initial.revision+1}).where(eq(schema.gmHero.id,heroId));
  expect((await read()).status).toBe("recognized-metadata");expect(await preview()).toMatchObject({status:"manual-preview",reservationActive:false});
  changed.inventoryInstances!.find(i=>i.instanceId===scroll.instanceId)!.identified=false;
  await db.update(schema.gmHero).set({build:changed,revision:initial.revision+2}).where(eq(schema.gmHero.id,heroId));
  expect(await preview()).toEqual({status:"manual-required",reservationActive:false});
  changed.inventoryInstances!.find(i=>i.instanceId===normal.instanceId)!.identified=false;
  await db.update(schema.gmHero).set({build:changed,revision:initial.revision+3}).where(eq(schema.gmHero.id,heroId));
  expect(await read()).toEqual({status:"manual-required"});
  await expect(execute(winner.actor,winner.q.reconciliationId)).rejects.toBeTruthy();
  await db.update(schema.gmHero).set({build:initial.build,revision:initial.revision+4}).where(eq(schema.gmHero.id,heroId));
  expect((await read()).status).toBe("recognized-metadata");
  const changedKnown=structuredClone(initial.build);changedKnown.grimoire!.spellbook!.push("shield");
  await db.update(schema.gmHero).set({build:changedKnown,revision:initial.revision+5}).where(eq(schema.gmHero.id,heroId));
  expect(await read()).toEqual({status:"manual-required"});await expect(prepare(owner.id)).rejects.toBeTruthy();
  await db.update(schema.gmHero).set({build:initial.build,revision:initial.revision+6}).where(eq(schema.gmHero.id,heroId));
  const session=(await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"})).sessionId;
  await expect(preview()).rejects.toBeTruthy();await expect(read()).rejects.toBeTruthy();
  const [sess]=await db.select().from(schema.gmSession).where(eq(schema.gmSession.id,session));
  await store.executeGmSessionCommand(gm.id,camp.id,session,{command:{type:"close_session"},expectedRevision:sess!.revision,idempotencyKey:randomUUID()});
  expect((await read()).status).toBe("recognized-metadata");
  expect(await ledger()).toEqual(row);expect((await hero()).build).toEqual(initial.build);expect(await global()).toEqual(globalBefore);
 });
});
