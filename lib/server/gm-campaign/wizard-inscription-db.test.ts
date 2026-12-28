import {randomUUID} from "node:crypto";
import {eq} from "drizzle-orm";
import {beforeAll,describe,expect,it} from "vitest";
import {DEFAULT_GM_CAMPAIGN_SETTINGS} from "@/lib/game/gm-campaign/types";
import type {CharacterBuild,HeroVitals} from "@/lib/rules/types";

const url=process.env.WIZARD_INSCRIPTION_QA_DATABASE_URL?.trim();
describe.skipIf(!url)("B2b + C2 real wizard downtime, holds, campaign clock & physical inscription — disposable PostgreSQL",()=>{
 let db:typeof import("@/lib/db/client").db;
 let schema:typeof import("@/lib/db/schema");
 let auth:typeof import("@/lib/auth").auth;
 let store:typeof import("./store");
 let books:typeof import("./wizard-spellbook-store");
 let downtime:typeof import("./wizard-downtime-store");
 let inscription:typeof import("./wizard-inscription-store");
 let locks:typeof import("@/lib/server/economy-locks");

 beforeAll(async()=>{
  if(!url||!["localhost","127.0.0.1","::1"].includes(new URL(url).hostname))throw Error("Disposable loopback DB required");
  process.env.DATABASE_URL=url;
  process.env.BETTER_AUTH_SECRET="qa-wizard-inscribe-ephemeral-32ch";
  process.env.GM_CAMPAIGN_ENABLED="true";
  process.env.MCP_WIZARD_SPELLBOOK_RECONCILIATION_ENABLED="true";
  process.env.MCP_WIZARD_DOWNTIME_ENABLED="true";
  process.env.MCP_WIZARD_DOWNTIME_TASKS_ENABLED="true";
  process.env.MCP_WIZARD_INSCRIPTION_ENABLED="true";
  db=(await import("@/lib/db/client")).db;
  schema=await import("@/lib/db/schema");
  auth=(await import("@/lib/auth")).auth;
  store=await import("./store");
  books=await import("./wizard-spellbook-store");
  downtime=await import("./wizard-downtime-store");
  inscription=await import("./wizard-inscription-store");
  locks=await import("@/lib/server/economy-locks");
 });

 async function createUser(name:string){
  return (await auth.api.signUpEmail({
   body:{name,email:`${randomUUID()}@example.invalid`,password:"QA-Inscribe-2026-Only!"},
  })).user;
 }

 function makeWizardBuild(params:{
  id:string;ownerId:string;name:string;goldCp:number;spellcraft:number;
  specialty?:string;prohibited?:string[];
  extraItems?:NonNullable<CharacterBuild["inventoryInstances"]>;
 }):CharacterBuild{
  return {
   id:params.id,ownerId:params.ownerId,name:params.name,raceId:"human",classId:"wizard",level:5,alignment:"N",
   baseScores:{str:10,dex:12,con:14,int:18,wis:10,cha:10},
   skillRanks:{spellcraft:params.spellcraft},
   ...(params.specialty?{wizardSpecialtySchool:params.specialty}:{}),
   ...(params.prohibited?{wizardProhibitedSchools:params.prohibited}:{}),
   feats:[],weaponId:"quarterstaff",armorId:null,shieldId:null,
   spells:["magic-missile"],xp:10000,goldCp:params.goldCp,shopRevision:7,
   bag:["spellbook-wizards-blank","scroll-arcane-fireball-cl5"],
   grimoire:{revision:2,spellbook:["magic-missile"],preparedSpells:{"1":["magic-missile"]}},
   inventoryInstances:[
    {instanceId:randomUUID(),itemId:"spellbook-wizards-blank",quantity:1,identified:true,origin:"shop",rulesVersion:"srd-3.5-v1"},
    {instanceId:randomUUID(),itemId:"blessed-book",quantity:1,identified:true,origin:"shop",rulesVersion:"srd-3.5-v1"},
    {instanceId:randomUUID(),itemId:"scroll-arcane-fireball-cl5",quantity:1,identified:true,charges:1,maxCharges:1,origin:"shop",rulesVersion:"srd-3.5-v1"},
    ...(params.extraItems??[]),
   ],
  };
 }

 it("runs full B2b+C2 lifecycle: parallel wizards, real holds & DB conflict guards, cross-session rebind, interrupt/resume, atomic ink/scroll/page commit, rollback, replay idempotency, scroll attestation, and Blessed Book 0 PO multi-revision chain",async()=>{
  const gm=await createUser("GM C2"),userA=await createUser("Wizard A C2"),userB=await createUser("Wizard B C2"),outsider=await createUser("Outsider C2");
  const globalAId=randomUUID(),globalBId=randomUUID();
  const hiddenScrollId=randomUUID(),heroismScrollId=randomUUID(),shieldScrollId=randomUUID();

  const buildA=makeWizardBuild({
   id:globalAId,ownerId:userA.id,name:"Elminster QA",goldCp:50000,spellcraft:6,specialty:"evocation",
   extraItems:[
    {instanceId:hiddenScrollId,itemId:"scroll-arcane-lightning-bolt-cl5",quantity:1,identified:false,charges:1,maxCharges:1,origin:"loot",rulesVersion:"srd-3.5-v1"},
    {instanceId:heroismScrollId,itemId:"scroll-arcane-heroism-cl5",quantity:1,identified:true,charges:1,maxCharges:1,origin:"shop",rulesVersion:"srd-3.5-v1"},
   ],
  });
  const buildB=makeWizardBuild({
   id:globalBId,ownerId:userB.id,name:"Khelben QA",goldCp:40000,spellcraft:5,
   extraItems:[
    {instanceId:shieldScrollId,itemId:"scroll-arcane-shield-cl1",quantity:1,identified:true,charges:1,maxCharges:1,origin:"shop",rulesVersion:"srd-3.5-v1"},
   ],
  });
  await db.insert(schema.character).values([
   {id:buildA.id,ownerId:userA.id,name:buildA.name,raceId:buildA.raceId,classId:buildA.classId,level:buildA.level,xp:buildA.xp,build:buildA},
   {id:buildB.id,ownerId:userB.id,name:buildB.name,raceId:buildB.raceId,classId:buildB.classId,level:buildB.level,xp:buildB.xp,build:buildB},
  ]);

  const camp=await store.createGmCampaign(gm.id,{title:"QA C2 Inscription",description:"synthetic",alias:"GM",settings:DEFAULT_GM_CAMPAIGN_SETTINGS});
  await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
  const inv=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:2});
  const heroAId=(await store.acceptGmInvite(userA.id,"Wizard A",inv.token,{alias:"Wizard A",characterId:globalAId})).heroId!;
  const heroBId=(await store.acceptGmInvite(userB.id,"Wizard B",inv.token,{alias:"Wizard B",characterId:globalBId})).heroId!;

  const getHero=async(id:string)=>(await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,id)))[0]!;
  const getGlobal=async(id:string)=>(await db.select().from(schema.character).where(eq(schema.character.id,id)))[0]!;
  const getSession=async(id:string)=>(await db.select().from(schema.gmSession).where(eq(schema.gmSession.id,id)))[0]!;
  const getLedger=async(id:string)=>(await db.select().from(schema.gmWizardSpellbookLedger).where(eq(schema.gmWizardSpellbookLedger.heroId,id)))[0]!;
  const globalABefore=await getGlobal(globalAId),globalBBefore=await getGlobal(globalBId);

  const heroA0=await getHero(heroAId),heroB0=await getHero(heroBId);
  const bookANormal=heroA0.build.inventoryInstances!.find(i=>i.itemId==="spellbook-wizards-blank")!;
  const bookABlessed=heroA0.build.inventoryInstances!.find(i=>i.itemId==="blessed-book")!;
  const scrollAFireball=heroA0.build.inventoryInstances!.find(i=>i.itemId==="scroll-arcane-fireball-cl5")!;
  const scrollAHidden=heroA0.build.inventoryInstances!.find(i=>i.itemId==="scroll-arcane-lightning-bolt-cl5")!;
  const scrollAHeroism=heroA0.build.inventoryInstances!.find(i=>i.itemId==="scroll-arcane-heroism-cl5")!;
  const bookBNormal=heroB0.build.inventoryInstances!.find(i=>i.itemId==="spellbook-wizards-blank")!;
  const scrollBShield=heroB0.build.inventoryInstances!.find(i=>i.itemId==="scroll-arcane-shield-cl1")!;

  // 1. Reconcile physical spellbooks for both wizards (C1B)
  for(const [owner,heroId,booksLayout] of [
   [userA.id,heroAId,{books:[{bookInstanceId:bookANormal.instanceId,entries:[{spellId:"magic-missile",firstPage:2}]},{bookInstanceId:bookABlessed.instanceId,entries:[]}]}],
   [userB.id,heroBId,{books:[{bookInstanceId:bookBNormal.instanceId,entries:[{spellId:"magic-missile",firstPage:1}]}]}],
  ] as const){
   const r=await books.prepareMesaBookReconciliation(owner,camp.id,heroId,booksLayout);
   await books.setMesaBookApproval(owner,camp.id,r.reconciliationId,{role:"owner-book",confirmationKey:r.confirmationKey,choice:"attest-existing"});
   await books.setMesaBookApproval(gm.id,camp.id,r.reconciliationId,{role:"gm-book",confirmationKey:r.confirmationKey,choice:"attest-existing"});
   await books.executeMesaBookReconciliation(owner,camp.id,r.reconciliationId);
  }

  // 2. Open session 1 with explicit synthetic clock & private buffs/spent slots to prove single tick + no long rest
  const session1Id=(await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"})).sessionId;
  const s1=await getSession(session1Id);
  await db.update(schema.gmSession).set({scene:{...s1.scene,explorationClock:{elapsedSeconds:120,elapsedMinutes:2,updatedAt:new Date().toISOString()}}}).where(eq(schema.gmSession.id,session1Id));
  for(const hid of [heroAId,heroBId]){
   const h=await getHero(hid);
   const v:HeroVitals={...h.vitals,currentHp:4,spentPreparedEntryIds:["spent-qa-1"],spellRestEpoch:3,activeEffects:[
    {id:"short-"+hid,effectSpecId:"spell:shield-of-faith",label:"Short private buff",appliedRound:1,conditions:[],durationRounds:100,remainingRounds:100,durationKind:"minutes"},
   ]};
   await db.update(schema.gmHero).set({vitals:v}).where(eq(schema.gmHero.id,hid));
  }

  // Helper to prepare+approve+execute downtime commands
  async function runDowntime(actor:string,sid:string|null,cmd:unknown,approverOwners:string[]){
   const q=await downtime.prepareMesaDowntimeQuote(actor,camp.id,sid,cmd);
   await downtime.setMesaDowntimeApproval(gm.id,camp.id,q.quoteId,{role:"gm-time",confirmationKey:q.confirmationKey,choice:"approve"});
   for(const ownerId of approverOwners){
    await downtime.setMesaDowntimeApproval(ownerId,camp.id,q.quoteId,{role:"owner-time",confirmationKey:q.confirmationKey,choice:"approve"});
   }
   return downtime.executeMesaDowntimeQuote(actor,camp.id,q.quoteId);
  }

  // Fail-closed check when flag OFF
  process.env.MCP_WIZARD_INSCRIPTION_ENABLED="false";
  await expect(inscription.recordMesaWizardDecipherAttempt(userA.id,camp.id,heroAId,{
   sourceInstanceId:scrollAFireball.instanceId,destinationBookInstanceId:bookANormal.instanceId,spellId:"fireball",method:"read-magic",
  })).rejects.toBeTruthy();
  process.env.MCP_WIZARD_INSCRIPTION_ENABLED="true";

  // Anti-oracle on unidentified scroll: identical neutral error, no leak of lightning-bolt
  await expect(inscription.recordMesaWizardDecipherAttempt(userA.id,camp.id,heroAId,{
   sourceInstanceId:scrollAHidden.instanceId,destinationBookInstanceId:bookANormal.instanceId,spellId:"lightning-bolt",method:"read-magic",
  })).rejects.toThrow(/Inscrição física indisponível/);

  // 3. Open durable campaign-clock downtime window (5 days budget)
  const openRes=await runDowntime(gm.id,session1Id,{kind:"open",budgetSeconds:5*86400,clockMode:"campaign"},[userA.id,userB.id]);
  expect(openRes.clockMode).toBe("campaign");expect(openRes.partyAdvanceSeconds).toBe(0);
  const windowId=openRes.windowId;

  // 4. Deciphering SRD 3.5: Wizard A fails roll on day 0 -> blocked from retry on same campaign day -> advances 1 day -> succeeds on day 1!
  // Non-GM cannot adjudicate roll
  await expect(inscription.recordMesaWizardDecipherAttempt(userA.id,camp.id,heroAId,{
   sourceInstanceId:scrollAFireball.instanceId,destinationBookInstanceId:bookANormal.instanceId,spellId:"fireball",method:"spellcraft-adjudicated-roll",d20Roll:20,
  })).rejects.toBeTruthy();
  // Wizard A has Int 18 (+4) + 6 ranks = +10; DC 20+3=23; roll 5 => total 15 < 23 (fail)
  const decFail=await inscription.recordMesaWizardDecipherAttempt(gm.id,camp.id,heroAId,{
   sourceInstanceId:scrollAFireball.instanceId,destinationBookInstanceId:bookANormal.instanceId,spellId:"fireball",method:"spellcraft-adjudicated-roll",d20Roll:5,
  });
  expect(decFail).toMatchObject({passed:false,dc:23,totalResult:15,campaignDay:0,nextRetryCampaignDay:1});
  // Retry same day blocked even with read-magic or roll
  await expect(inscription.recordMesaWizardDecipherAttempt(userA.id,camp.id,heroAId,{
   sourceInstanceId:scrollAFireball.instanceId,destinationBookInstanceId:bookANormal.instanceId,spellId:"fireball",method:"read-magic",
  })).rejects.toThrow(/próximo dia legítimo/);

  // Advance +1 day (86400s) legitimately so campaignDay moves 0 -> 1
  await runDowntime(gm.id,session1Id,{kind:"advance",seconds:86400},[userA.id,userB.id]);
  // Verify buffs expired once & NO long rest / HP / slot recovery occurred!
  const heroAAfterDay1=await getHero(heroAId);
  expect(heroAAfterDay1.vitals.currentHp).toBe(4);
  expect(heroAAfterDay1.vitals.spentPreparedEntryIds).toEqual(["spent-qa-1"]);
  expect(heroAAfterDay1.vitals.spellRestEpoch).toBe(3);
  expect(heroAAfterDay1.vitals.activeEffects).toEqual([]);

  // Now day 1: Wizard A deciphers fireball via read-magic; Wizard B deciphers shield via read-magic
  const decA=await inscription.recordMesaWizardDecipherAttempt(userA.id,camp.id,heroAId,{
   sourceInstanceId:scrollAFireball.instanceId,destinationBookInstanceId:bookANormal.instanceId,spellId:"fireball",method:"read-magic",
  });
  const decB=await inscription.recordMesaWizardDecipherAttempt(userB.id,camp.id,heroBId,{
   sourceInstanceId:scrollBShield.instanceId,destinationBookInstanceId:bookBNormal.instanceId,spellId:"shield",method:"read-magic",
  });
  expect(decA.passed).toBe(true);expect(decB.passed).toBe(true);

  // 5. Begin-study for BOTH wizards in parallel -> real active holds acquired!
  const studyStartA=await runDowntime(userA.id,session1Id,{
   kind:"begin-study",taskId:"task-a-fireball",heroId:heroAId,sourceInstanceId:scrollAFireball.instanceId,
   destinationBookInstanceId:bookANormal.instanceId,spellId:"fireball",decipherReceiptId:decA.evidenceId,
  },[userA.id]);
  const studyStartB=await runDowntime(userB.id,session1Id,{
   kind:"begin-study",taskId:"task-b-shield",heroId:heroBId,sourceInstanceId:scrollBShield.instanceId,
   destinationBookInstanceId:bookBNormal.instanceId,spellId:"shield",decipherReceiptId:decB.evidenceId,
  },[userB.id]);
  expect(studyStartA.holdId).toBeTruthy();expect(studyStartB.holdId).toBeTruthy();
  expect((await getHero(heroAId)).wizardDowntimeHoldId).toBe(studyStartA.holdId);
  expect((await getHero(heroBId)).wizardDowntimeHoldId).toBe(studyStartB.holdId);

  // 6. Prove DB guards block rogue hero writes, rogue vitals writes, encounter run, arena & lobby entry while held!
  const heldHeroA=await getHero(heroAId);
  await expect(db.update(schema.gmHero).set({build:{...heldHeroA.build,goldCp:0}}).where(eq(schema.gmHero.id,heroAId))).rejects.toBeTruthy();
  await expect(db.update(schema.gmHero).set({vitals:{...heldHeroA.vitals,currentHp:20}}).where(eq(schema.gmHero.id,heroAId))).rejects.toBeTruthy();
  const expectTrigger=async(p:Promise<unknown>,pattern:RegExp)=>{
   let caught:unknown;try{await p;}catch(e){caught=e;}
   expect(caught).toBeTruthy();
   const cause=(caught as {cause?:{message?:string};message?:string})?.cause?.message??(caught as {message?:string})?.message??"";
   expect(cause).toMatch(pattern);
  };
  // Encounter run blocked while hero held
  const encId=randomUUID(),encRevId=randomUUID();
  await db.insert(schema.gmEncounter).values({id:encId,campaignId:camp.id,title:"Blocked Run",draft:{} as never});
  await db.insert(schema.gmEncounterRevision).values({id:encRevId,campaignId:camp.id,encounterId:encId,revisionNumber:1,data:{} as never});
  await expectTrigger(db.insert(schema.gmEncounterRun).values({
   id:randomUUID(),campaignId:camp.id,sessionId:session1Id,encounterId:encId,revisionId:encRevId,status:"active",data:{} as never,
  }),/active hero downtime hold blocks encounter run/);
  // Active arena & open lobby entry blocked while hero held
  const arenaId=randomUUID(),lobbyId=randomUUID();
  await db.insert(schema.arena).values({id:arenaId,mode:"multiplayer",stage:1,seed:1,title:"Blocked Arena",combat:{} as never,actionLog:[],status:"active"});
  await expectTrigger(db.insert(schema.arenaParticipant).values({
   arenaId,userId:userA.id,instanceId:randomUUID(),sourceKind:"campaign-hero",sourceCampaignId:camp.id,sourceGmHeroId:heroAId,buildSnapshot:heldHeroA.build,
  }),/active hero downtime hold blocks arena entry/);
  await db.insert(schema.lobby).values({id:lobbyId,code:`QA${randomUUID().slice(0,6).toUpperCase()}`,hostId:gm.id,status:"open"});
  await expectTrigger(db.insert(schema.lobbyPlayer).values({
   lobbyId,userId:userA.id,heroSourceKind:"campaign-hero",gmCampaignId:camp.id,gmHeroId:heroAId,
  }),/active hero downtime hold blocks lobby entry/);
  // Clean up unused arena/lobby fixtures so they don't look active
  await db.update(schema.arena).set({status:"party_won"}).where(eq(schema.arena.id,arenaId));
  await db.update(schema.lobby).set({status:"closed"}).where(eq(schema.lobby.id,lobbyId));
  // Even historical snapshots cannot reactivate a held hero without releasing the hold.
  await db.insert(schema.arenaParticipant).values({
   arenaId,userId:userA.id,instanceId:randomUUID(),sourceKind:"campaign-hero",sourceCampaignId:camp.id,sourceGmHeroId:heroAId,buildSnapshot:heldHeroA.build,
  });
  await db.insert(schema.lobbyPlayer).values({
   lobbyId,userId:userA.id,heroSourceKind:"campaign-hero",gmCampaignId:camp.id,gmHeroId:heroAId,
  });
  await expectTrigger(db.update(schema.arena).set({status:"active"}).where(eq(schema.arena.id,arenaId)),/blocks arena reactivation/);
  await expectTrigger(db.update(schema.lobby).set({status:"open"}).where(eq(schema.lobby.id,lobbyId)),/blocks lobby reactivation/);
  const inviteId=randomUUID();
  const future=new Date(Date.now()+60000);
  await db.insert(schema.gmPeerDelegationInvite).values({id:inviteId,campaignId:camp.id,sessionId:session1Id,gmHeroId:heroAId,combatantId:heroAId,
   heroName:heldHeroA.name,ownerUserId:userA.id,ownerAlias:"A",recipientUserId:userB.id,recipientAlias:"B",scopeKind:"until_reclaimed",
   ttlMinutes:1,allowedResources:{} as never,expiresAt:future});
  await expectTrigger(db.insert(schema.gmPeerDelegationLease).values({id:randomUUID(),inviteId,campaignId:camp.id,sessionId:session1Id,gmHeroId:heroAId,
   combatantId:heroAId,heroName:heldHeroA.name,grantedByUserId:userA.id,ownerUserId:userA.id,ownerAlias:"A",recipientUserId:userB.id,recipientAlias:"B",
   scopeKind:"until_reclaimed",allowedResources:{} as never,allowedActionKinds:[],allowedResourceKinds:[],expiresAt:future}),/blocks temporary control/);


  // 7. Advance +86,400s (24h study): BOTH parallel tasks complete study on ONE party clock tick!
  // Vitals update on held heroes succeeds ONLY via verified gm_wizard_downtime_tick_log!
  const advStudy=await runDowntime(gm.id,session1Id,{kind:"advance",seconds:86400},[userA.id,userB.id]);
  expect(advStudy).toMatchObject({partyAdvanceSeconds:86400,clockBeforeSeconds:86520,clockAfterSeconds:172920});

  // 8. Cross-session continuity: close session 1, open session 2 (clock=300s), rebind without resetting or fabricating time!
  const s1BeforeClose=await getSession(session1Id);
  await store.executeGmSessionCommand(gm.id,camp.id,session1Id,{command:{type:"close_session"},expectedRevision:s1BeforeClose.revision,idempotencyKey:randomUUID()});
  const session2Id=(await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"})).sessionId;
  const s2Init=await getSession(session2Id);
  await db.update(schema.gmSession).set({scene:{...s2Init.scene,explorationClock:{elapsedSeconds:300,elapsedMinutes:5,updatedAt:new Date().toISOString()}}}).where(eq(schema.gmSession.id,session2Id));

  const rebindRes=await runDowntime(gm.id,session2Id,{kind:"rebind-session",targetSessionId:session2Id},[userA.id,userB.id]);
  expect(rebindRes).toMatchObject({partyAdvanceSeconds:0,clockBeforeSeconds:172920,clockAfterSeconds:172920,sessionId:session2Id});

  // 9. Study checks (SRD 3.5): Wizard A Evocation specialist (+2) Take 10 = 10 + 10 + 2 = 22 >= DC 18!
  // Wizard B passes via GM adjudicated roll (non-GM rejected 403)
  const studyCheckA=await inscription.recordMesaWizardStudyCheck(userA.id,camp.id,heroAId,{
   windowId,taskId:"task-a-fireball",method:"spellcraft-take10",environmentSafe:true,
  });
  expect(studyCheckA).toMatchObject({passed:true,dc:18,skillRank:6,specialistBonus:2,totalResult:22});
  await expect(inscription.recordMesaWizardStudyCheck(userB.id,camp.id,heroBId,{
   windowId,taskId:"task-b-shield",method:"spellcraft-adjudicated-roll",d20Roll:15,
  })).rejects.toBeTruthy();
  const studyCheckB=await inscription.recordMesaWizardStudyCheck(gm.id,camp.id,heroBId,{
   windowId,taskId:"task-b-shield",method:"spellcraft-adjudicated-roll",d20Roll:12,
  });
  expect(studyCheckB).toMatchObject({passed:true,dc:16,specialistBonus:0,totalResult:21});

  await runDowntime(userA.id,session2Id,{kind:"settle-study",taskId:"task-a-fireball",studyReceiptId:studyCheckA.evidenceId},[userA.id]);
  await runDowntime(userB.id,session2Id,{kind:"settle-study",taskId:"task-b-shield",studyReceiptId:studyCheckB.evidenceId},[userB.id]);

  // 10. Begin writing for both, advance 12h, interrupt Wizard B (preserves studyPassed!), resume, advance 12h
  await runDowntime(userA.id,session2Id,{kind:"begin-writing",taskId:"task-a-fireball"},[userA.id]);
  await runDowntime(userB.id,session2Id,{kind:"begin-writing",taskId:"task-b-shield"},[userB.id]);
  await runDowntime(gm.id,session2Id,{kind:"advance",seconds:43200},[userA.id,userB.id]);
  const intB=await runDowntime(userB.id,session2Id,{kind:"interrupt",taskId:"task-b-shield"},[userB.id]);
  expect(intB.taskStatus).toBe("interrupted");
  const resB=await runDowntime(userB.id,session2Id,{kind:"resume",taskId:"task-b-shield"},[userB.id]);
  expect(resB.taskStatus).toBe("writing");
  const advWriteA=await runDowntime(gm.id,session2Id,{kind:"advance",seconds:43200},[userA.id,userB.id]);
  expect(advWriteA.clockAfterSeconds).toBe(172920+86400);
  // Session 2 clock also advanced monotonically from 300s by +86400s = 86700s
  expect((await getSession(session2Id)).scene.explorationClock?.elapsedSeconds).toBe(300+86400);

  // 11. Real Atomic C2 Inscription Commit for Wizard A (fireball -> ordinary book, pages 3..5, 30,000 cp = 300 PO)
  const idemKey="qa-inscribe-fireball-1";
  const iqA=await inscription.prepareMesaInscriptionCommitQuote(userA.id,camp.id,heroAId,{windowId,taskId:"task-a-fireball",idempotencyKey:idemKey});
  expect(iqA).toMatchObject({spellId:"fireball",wizardCircle:3,pageCount:3,firstPage:3,lastPage:5,inkCostCp:30000,goldBeforeCp:50000,goldAfterCp:20000,usesBlessedBook:false});
  // Idempotent quote prepare returns same quote; conflicting task with same key fails
  expect((await inscription.prepareMesaInscriptionCommitQuote(userA.id,camp.id,heroAId,{windowId,taskId:"task-a-fireball",idempotencyKey:idemKey})).inscriptionId).toBe(iqA.inscriptionId);
  await expect(inscription.prepareMesaInscriptionCommitQuote(userA.id,camp.id,heroAId,{windowId,taskId:"other-task",idempotencyKey:idemKey})).rejects.toBeTruthy();

  // Outsider / wrong role / single approval / revoked approval rejected
  await expect(inscription.readMesaInscriptionCommitQuote(outsider.id,camp.id,iqA.inscriptionId)).rejects.toBeTruthy();
  await expect(inscription.setMesaInscriptionApproval(userA.id,camp.id,iqA.inscriptionId,{role:"gm-inscribe",confirmationKey:iqA.confirmationKey,choice:"approve"})).rejects.toBeTruthy();
  await inscription.setMesaInscriptionApproval(userA.id,camp.id,iqA.inscriptionId,{role:"owner-inscribe",confirmationKey:iqA.confirmationKey,choice:"approve"});
  await expect(inscription.executeMesaInscriptionCommit(userA.id,camp.id,iqA.inscriptionId)).rejects.toBeTruthy();
  await inscription.setMesaInscriptionApproval(gm.id,camp.id,iqA.inscriptionId,{role:"gm-inscribe",confirmationKey:iqA.confirmationKey,choice:"approve"});
  await inscription.setMesaInscriptionApproval(gm.id,camp.id,iqA.inscriptionId,{role:"gm-inscribe",confirmationKey:iqA.confirmationKey,choice:"revoke"});
  await expect(inscription.executeMesaInscriptionCommit(userA.id,camp.id,iqA.inscriptionId)).rejects.toBeTruthy();
  await inscription.setMesaInscriptionApproval(gm.id,camp.id,iqA.inscriptionId,{role:"gm-inscribe",confirmationKey:iqA.confirmationKey,choice:"approve"});

  // Induce terminal gm_command collision -> verify 100% atomic rollback!
  const preCommitHeroA=await getHero(heroAId),preCommitLedgerA=await getLedger(heroAId),preCommitS2=await getSession(session2Id);
  const collisionId=randomUUID();
  await db.insert(schema.gmCommand).values({
   id:collisionId,campaignId:camp.id,sessionId:session2Id,actorId:userA.id,
   idempotencyKey:`wizard-inscription:${iqA.inscriptionId}`,payloadHash:"qa-collision",resultingRevision:preCommitS2.revision,receipt:{qa:true},
  });
  await expect(inscription.executeMesaInscriptionCommit(userA.id,camp.id,iqA.inscriptionId)).rejects.toBeTruthy();
  expect(await getHero(heroAId)).toEqual(preCommitHeroA);
  expect(await getLedger(heroAId)).toEqual(preCommitLedgerA);
  expect(await getSession(session2Id)).toEqual(preCommitS2);
  await db.delete(schema.gmCommand).where(eq(schema.gmCommand.id,collisionId));

  // Execute concurrently twice -> idempotent single debit, single scroll consumption, single page allocation!
  const [rcpt1,rcpt2]=await Promise.all([
   inscription.executeMesaInscriptionCommit(userA.id,camp.id,iqA.inscriptionId),
   inscription.executeMesaInscriptionCommit(userA.id,camp.id,iqA.inscriptionId),
  ]);
  expect(rcpt1).toEqual(rcpt2);
  expect(rcpt1).toMatchObject({
   ok:true,status:"inscribed",spellId:"fireball",wizardCircle:3,pageCount:3,firstPage:3,lastPage:5,
   inkCostCp:30000,goldBeforeCp:50000,goldAfterCp:20000,sourceConsumed:true,
   elapsedStudySeconds:86400,elapsedWritingSeconds:86400,
   ledgerRevisionBefore:1,ledgerRevisionAfter:2,
  });

  const postCommitHeroA=await getHero(heroAId);
  expect(postCommitHeroA.wizardDowntimeHoldId).toBeNull();
  expect(postCommitHeroA.build.goldCp).toBe(20000);
  expect(postCommitHeroA.build.grimoire?.spellbook).toEqual(["magic-missile","fireball"]);
  expect(postCommitHeroA.build.inventoryInstances?.some(i=>i.instanceId===scrollAFireball.instanceId)).toBe(false);
  expect(postCommitHeroA.build.bag?.includes("scroll-arcane-fireball-cl5")).toBe(false);
  expect(postCommitHeroA.build.economyLog?.filter(e=>e.idempotencyKey===`wizard-inscription:${iqA.inscriptionId}`)).toHaveLength(1);
  expect(postCommitHeroA.build.xp).toBe(heroA0.build.xp);
  expect(postCommitHeroA.build.level).toBe(heroA0.build.level);
  const [holdA]=await db.select().from(schema.gmWizardResourceHold).where(eq(schema.gmWizardResourceHold.id,studyStartA.holdId!));
  expect(holdA?.status).toBe("committed");
  const ledgerA2=await getLedger(heroAId);
  expect(ledgerA2.revision).toBe(2);
  expect(ledgerA2.lastInscriptionId).toBe(iqA.inscriptionId);

  // 12. Multi-revision chain + ambiguous scroll circle attestation (heroism wizard 3 / bard 2) + Blessed Book 0 PO with goldCp = 0!
  // Zero out Wizard A goldCp to prove Blessed Book allows 0 PO inscription while ordinary book rejects!
  await db.update(schema.gmHero).set({build:{...postCommitHeroA.build,goldCp:0}}).where(eq(schema.gmHero.id,heroAId));
  // Without scroll circle attestation, heroism (wizard 3 / bard 2) fails closed
  await expect(inscription.recordMesaWizardDecipherAttempt(userA.id,camp.id,heroAId,{
   sourceInstanceId:scrollAHeroism.instanceId,destinationBookInstanceId:bookABlessed.instanceId,spellId:"heroism",method:"read-magic",
  })).rejects.toBeTruthy();

  // Dual-approve scroll circle attestation (wizard 3)
  const att=await books.prepareMesaScrollAttestation(userA.id,camp.id,heroAId,{
   sourceInstanceId:scrollAHeroism.instanceId,spellId:"heroism",arcaneListId:"wizard",circle:3,
  });
  await books.setMesaScrollAttestationApproval(userA.id,camp.id,att.attestationId,{role:"owner-scroll",confirmationKey:att.confirmationKey,choice:"attest"});
  await books.setMesaScrollAttestationApproval(gm.id,camp.id,att.attestationId,{role:"gm-scroll",confirmationKey:att.confirmationKey,choice:"attest"});
  await books.executeMesaScrollAttestation(userA.id,camp.id,att.attestationId);

  // Ordinary book fails with 0 gold, Blessed Book succeeds!
  await expect(inscription.recordMesaWizardDecipherAttempt(userA.id,camp.id,heroAId,{
   sourceInstanceId:scrollAHeroism.instanceId,destinationBookInstanceId:bookANormal.instanceId,spellId:"heroism",method:"read-magic",
  })).rejects.toBeTruthy();
  const decHeroism=await inscription.recordMesaWizardDecipherAttempt(userA.id,camp.id,heroAId,{
   sourceInstanceId:scrollAHeroism.instanceId,destinationBookInstanceId:bookABlessed.instanceId,spellId:"heroism",method:"read-magic",
  });
  expect(decHeroism.passed).toBe(true);

  // Finish Wizard B writing (+43200s) and close window, then open a fresh 3-day window for Wizard A's Blessed Book inscription
  await runDowntime(gm.id,session2Id,{kind:"advance",seconds:43200},[userA.id,userB.id]);
  const iqB=await inscription.prepareMesaInscriptionCommitQuote(userB.id,camp.id,heroBId,{windowId,taskId:"task-b-shield"});
  await inscription.setMesaInscriptionApproval(userB.id,camp.id,iqB.inscriptionId,{role:"owner-inscribe",confirmationKey:iqB.confirmationKey,choice:"approve"});
  await inscription.setMesaInscriptionApproval(gm.id,camp.id,iqB.inscriptionId,{role:"gm-inscribe",confirmationKey:iqB.confirmationKey,choice:"approve"});
  const rcptB=await inscription.executeMesaInscriptionCommit(userB.id,camp.id,iqB.inscriptionId);
  expect(rcptB).toMatchObject({spellId:"shield",firstPage:2,lastPage:2,inkCostCp:10000,goldAfterCp:30000});

  await runDowntime(gm.id,session2Id,{kind:"close"},[userA.id,userB.id]);
  const win2=await runDowntime(gm.id,session2Id,{kind:"open",budgetSeconds:3*86400,clockMode:"campaign"},[userA.id,userB.id]);
  await runDowntime(userA.id,session2Id,{
   kind:"begin-study",taskId:"task-a-heroism",heroId:heroAId,sourceInstanceId:scrollAHeroism.instanceId,
   destinationBookInstanceId:bookABlessed.instanceId,spellId:"heroism",decipherReceiptId:decHeroism.evidenceId,
  },[userA.id]);
  await runDowntime(gm.id,session2Id,{kind:"advance",seconds:86400},[userA.id,userB.id]);
  const studyHeroism=await inscription.recordMesaWizardStudyCheck(userA.id,camp.id,heroAId,{
   windowId:win2.windowId,taskId:"task-a-heroism",method:"spellcraft-take10",environmentSafe:true,
  });
  await runDowntime(userA.id,session2Id,{kind:"settle-study",taskId:"task-a-heroism",studyReceiptId:studyHeroism.evidenceId},[userA.id]);
  await runDowntime(userA.id,session2Id,{kind:"begin-writing",taskId:"task-a-heroism"},[userA.id]);
  await runDowntime(gm.id,session2Id,{kind:"advance",seconds:86400},[userA.id,userB.id]);

  const iqHeroism=await inscription.prepareMesaInscriptionCommitQuote(userA.id,camp.id,heroAId,{windowId:win2.windowId,taskId:"task-a-heroism"});
  await inscription.setMesaInscriptionApproval(userA.id,camp.id,iqHeroism.inscriptionId,{role:"owner-inscribe",confirmationKey:iqHeroism.confirmationKey,choice:"approve"});
  await inscription.setMesaInscriptionApproval(gm.id,camp.id,iqHeroism.inscriptionId,{role:"gm-inscribe",confirmationKey:iqHeroism.confirmationKey,choice:"approve"});
  const rcptHeroism=await inscription.executeMesaInscriptionCommit(userA.id,camp.id,iqHeroism.inscriptionId);
  expect(rcptHeroism).toMatchObject({
   ok:true,status:"inscribed",spellId:"heroism",wizardCircle:3,pageCount:3,firstPage:1,lastPage:3,
   usesBlessedBook:true,inkCostCp:0,goldBeforeCp:0,goldAfterCp:0,ledgerRevisionBefore:2,ledgerRevisionAfter:3,
  });
  expect((await getHero(heroAId)).build.grimoire?.spellbook).toEqual(["magic-missile","fireball","heroism"]);
  expect((await getLedger(heroAId)).revision).toBe(3);

  // Global character sheets NEVER touched across entire lifecycle!
  expect(await getGlobal(globalAId)).toEqual(globalABefore);
  expect(await getGlobal(globalBId)).toEqual(globalBBefore);
 });

 it("enforces failed study check source preservation, hold release, durable cross-window retry (+1 full rank), expiry after lock wait, and between-sessions monotonic clock",async()=>{
  const gm=await createUser("GM Retry"),owner=await createUser("Wizard Retry");
  const globalId=randomUUID();
  // Low Spellcraft rank=1, Int 18 (+4) => total +5; Fireball study DC = 18; Take 10 = 15 < 18!
  const build=makeWizardBuild({id:globalId,ownerId:owner.id,name:"Apprentice QA",goldCp:50000,spellcraft:1});
  await db.insert(schema.character).values({id:build.id,ownerId:owner.id,name:build.name,raceId:build.raceId,classId:build.classId,level:build.level,xp:build.xp,build});

  const camp=await store.createGmCampaign(gm.id,{title:"QA Retry & Between Sessions",description:"synthetic",alias:"GM",settings:DEFAULT_GM_CAMPAIGN_SETTINGS});
  await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
  const inv=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:1});
  const heroId=(await store.acceptGmInvite(owner.id,"Apprentice",inv.token,{alias:"Apprentice",characterId:globalId})).heroId!;
  const getHero=async()=>(await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,heroId)))[0]!;
  const h0=await getHero();
  const book=h0.build.inventoryInstances!.find(i=>i.itemId==="spellbook-wizards-blank")!;
  const scroll=h0.build.inventoryInstances!.find(i=>i.itemId==="scroll-arcane-fireball-cl5")!;

  const rec=await books.prepareMesaBookReconciliation(owner.id,camp.id,heroId,{books:[{bookInstanceId:book.instanceId,entries:[{spellId:"magic-missile",firstPage:1}]}]});
  await books.setMesaBookApproval(owner.id,camp.id,rec.reconciliationId,{role:"owner-book",confirmationKey:rec.confirmationKey,choice:"attest-existing"});
  await books.setMesaBookApproval(gm.id,camp.id,rec.reconciliationId,{role:"gm-book",confirmationKey:rec.confirmationKey,choice:"attest-existing"});
  await books.executeMesaBookReconciliation(owner.id,camp.id,rec.reconciliationId);

  async function runBetween(actor:string,cmd:unknown){
   const q=await downtime.prepareMesaDowntimeQuote(actor,camp.id,null,cmd);
   await downtime.setMesaDowntimeApproval(gm.id,camp.id,q.quoteId,{role:"gm-time",confirmationKey:q.confirmationKey,choice:"approve"});
   await downtime.setMesaDowntimeApproval(owner.id,camp.id,q.quoteId,{role:"owner-time",confirmationKey:q.confirmationKey,choice:"approve"});
   return downtime.executeMesaDowntimeQuote(actor,camp.id,q.quoteId);
  }

  // Open between-sessions window (0 open sessions, campaign monotonic clock starts at 0)
  const w1=await runBetween(gm.id,{kind:"open",budgetSeconds:3*86400,clockMode:"campaign"});
  expect(w1).toMatchObject({clockMode:"campaign",sessionId:null,clockBeforeSeconds:0,clockAfterSeconds:0});

  const dec=await inscription.recordMesaWizardDecipherAttempt(owner.id,camp.id,heroId,{
   sourceInstanceId:scroll.instanceId,destinationBookInstanceId:book.instanceId,spellId:"fireball",method:"read-magic",
  });
  const start1=await runBetween(owner.id,{
   kind:"begin-study",taskId:"attempt-1",heroId,sourceInstanceId:scroll.instanceId,destinationBookInstanceId:book.instanceId,spellId:"fireball",decipherReceiptId:dec.evidenceId,
  });
  expect((await getHero()).wizardDowntimeHoldId).toBe(start1.holdId);
  await runBetween(gm.id,{kind:"advance",seconds:86400});

  // Take 10 fails DC 18 (15 < 18) -> 422 manual/roll required (NO Take 20!)
  await expect(inscription.recordMesaWizardStudyCheck(owner.id,camp.id,heroId,{
   windowId:w1.windowId,taskId:"attempt-1",method:"spellcraft-take10",environmentSafe:true,
  })).rejects.toThrow(/Tomar 20 é proibido/);

  // GM adjudicates roll = 3 => 3 + 5 = 8 < 18 => FAIL!
  const failCheck=await inscription.recordMesaWizardStudyCheck(gm.id,camp.id,heroId,{
   windowId:w1.windowId,taskId:"attempt-1",method:"spellcraft-adjudicated-roll",d20Roll:3,
  });
  expect(failCheck).toMatchObject({passed:false,dc:18,totalResult:8,skillRank:1});
  const settled=await runBetween(owner.id,{kind:"settle-study",taskId:"attempt-1",studyReceiptId:failCheck.evidenceId});
  expect(settled.taskStatus).toBe("failed");

  // Hold released, scroll intact, gold intact!
  const afterFail=await getHero();
  expect(afterFail.wizardDowntimeHoldId).toBeNull();
  expect(afterFail.build.goldCp).toBe(50000);
  expect(afterFail.build.inventoryInstances?.some(i=>i.instanceId===scroll.instanceId)).toBe(true);
  expect(afterFail.build.grimoire?.spellbook).toEqual(["magic-missile"]);

  // Close window 1 and open brand new window 2 -> retry STILL blocked across windows at same rank=1!
  await runBetween(gm.id,{kind:"close"});
  const w2=await runBetween(gm.id,{kind:"open",budgetSeconds:3*86400,clockMode:"campaign"});
  expect(w2.clockBeforeSeconds).toBe(86400); // monotonic clock preserved across windows!
  await expect(downtime.prepareMesaDowntimeQuote(owner.id,camp.id,null,{
   kind:"begin-study",taskId:"attempt-2-blocked",heroId,sourceInstanceId:scroll.instanceId,destinationBookInstanceId:book.instanceId,spellId:"fireball",decipherReceiptId:dec.evidenceId,
  })).rejects.toBeTruthy();

  // Gain +1 full Spellcraft rank (1 -> 2): retry now succeeds!
  const upgraded=structuredClone(afterFail.build);upgraded.skillRanks.spellcraft=2;
  await db.update(schema.gmHero).set({build:upgraded,revision:afterFail.revision+1}).where(eq(schema.gmHero.id,heroId));
  const start2=await runBetween(owner.id,{
   kind:"begin-study",taskId:"attempt-2-ok",heroId,sourceInstanceId:scroll.instanceId,destinationBookInstanceId:book.instanceId,spellId:"fireball",decipherReceiptId:dec.evidenceId,
  });
  expect(start2.holdId).toBeTruthy();
  await runBetween(gm.id,{kind:"advance",seconds:86400});
  const passCheck=await inscription.recordMesaWizardStudyCheck(gm.id,camp.id,heroId,{
   windowId:w2.windowId,taskId:"attempt-2-ok",method:"spellcraft-adjudicated-roll",d20Roll:15,
  });
  expect(passCheck.passed).toBe(true);
  await runBetween(owner.id,{kind:"settle-study",taskId:"attempt-2-ok",studyReceiptId:passCheck.evidenceId});
  await runBetween(owner.id,{kind:"begin-writing",taskId:"attempt-2-ok"});
  await runBetween(gm.id,{kind:"advance",seconds:86400});

  // Expiry AFTER waiting on Tier-2 lock blocks commit without mutating hero or scroll!
  const expiring=await inscription.prepareMesaInscriptionCommitQuote(owner.id,camp.id,heroId,{windowId:w2.windowId,taskId:"attempt-2-ok"});
  await inscription.setMesaInscriptionApproval(owner.id,camp.id,expiring.inscriptionId,{role:"owner-inscribe",confirmationKey:expiring.confirmationKey,choice:"approve"});
  await inscription.setMesaInscriptionApproval(gm.id,camp.id,expiring.inscriptionId,{role:"gm-inscribe",confirmationKey:expiring.confirmationKey,choice:"approve"});
  let locked!:()=>void,unlock!:()=>void;
  const acquired=new Promise<void>(r=>{locked=r;}),release=new Promise<void>(r=>{unlock=r;});
  const blocker=db.transaction(async tx=>{await locks.lockGmCampaignEconomyTx(tx,camp.id);locked();await release;});
  await acquired;
  await db.update(schema.gmWizardInscriptionQuote).set({expiresAt:new Date(Date.now()+100)}).where(eq(schema.gmWizardInscriptionQuote.id,expiring.inscriptionId));
  const waiting=inscription.executeMesaInscriptionCommit(owner.id,camp.id,expiring.inscriptionId).then(()=>false,()=>true);
  await new Promise(r=>setTimeout(r,160));unlock();await blocker;
  expect(await waiting).toBe(true);
  expect((await getHero()).build.grimoire?.spellbook).toEqual(["magic-missile"]);
  expect((await getHero()).wizardDowntimeHoldId).toBe(start2.holdId);

  // Fresh quote commits cleanly in between-sessions mode!
  const fresh=await inscription.prepareMesaInscriptionCommitQuote(owner.id,camp.id,heroId,{windowId:w2.windowId,taskId:"attempt-2-ok"});
  await inscription.setMesaInscriptionApproval(owner.id,camp.id,fresh.inscriptionId,{role:"owner-inscribe",confirmationKey:fresh.confirmationKey,choice:"approve"});
  await inscription.setMesaInscriptionApproval(gm.id,camp.id,fresh.inscriptionId,{role:"gm-inscribe",confirmationKey:fresh.confirmationKey,choice:"approve"});
  const done=await inscription.executeMesaInscriptionCommit(owner.id,camp.id,fresh.inscriptionId);
  expect(done).toMatchObject({ok:true,status:"inscribed",spellId:"fireball",inkCostCp:30000,goldAfterCp:20000,sessionRevisionAfter:null});
  expect((await getHero()).build.grimoire?.spellbook).toEqual(["magic-missile","fireball"]);
  expect((await getHero()).wizardDowntimeHoldId).toBeNull();
 });

 it("handles GM-owned wizard distinct dual roles, concurrent competing inscription quotes (only 1 wins, zero double debit), prohibited school, insufficient gold, and stale-window hold invalidation",async()=>{
  const gm=await createUser("GM Owner Wizard");
  const globalId=randomUUID();
  const shieldScrollId=randomUUID(),prohibitedScrollId=randomUUID();
  const build=makeWizardBuild({
   id:globalId,ownerId:gm.id,name:"GM Wizard QA",goldCp:10000,spellcraft:8,prohibited:["evocation"],
   extraItems:[
    {instanceId:shieldScrollId,itemId:"scroll-arcane-shield-cl1",quantity:1,identified:true,charges:1,maxCharges:1,origin:"shop",rulesVersion:"srd-3.5-v1"},
    {instanceId:prohibitedScrollId,itemId:"scroll-arcane-burning-hands-cl1",quantity:1,identified:true,charges:1,maxCharges:1,origin:"shop",rulesVersion:"srd-3.5-v1"},
   ],
  });
  build.spells=["mage-armor"];
  build.grimoire={revision:2,spellbook:["mage-armor"],preparedSpells:{"1":["mage-armor"]}};
  await db.insert(schema.character).values({id:build.id,ownerId:gm.id,name:build.name,raceId:build.raceId,classId:build.classId,level:build.level,xp:build.xp,build});

  const camp=await store.createGmCampaign(gm.id,{title:"QA GM-Owned & Races",description:"synthetic",alias:"GM",settings:DEFAULT_GM_CAMPAIGN_SETTINGS});
  await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
  const inv=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:1});
  // GM binds own hero into campaign via direct active hero insert matching campaign owner
  const heroId=randomUUID();
  const heroBuild={...structuredClone(build),id:heroId,ownerId:gm.id};
  await db.insert(schema.gmHero).values({
   id:heroId,campaignId:camp.id,ownerId:gm.id,sourceCharacterId:globalId,
   name:heroBuild.name,classId:heroBuild.classId,level:heroBuild.level,status:"active",
   build:heroBuild,vitals:{currentHp:20,maxHpSnapshot:20,nonlethalDamage:0,conditions:[],activeEffects:[],spentPreparedEntryIds:[],spellRestEpoch:1,updatedAt:new Date().toISOString()},
  });
  void inv;
  const getHero=async()=>(await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,heroId)))[0]!;
  const getSession=async(sid:string)=>(await db.select().from(schema.gmSession).where(eq(schema.gmSession.id,sid)))[0]!;
  const h0=await getHero();
  const book=h0.build.inventoryInstances!.find(i=>i.itemId==="spellbook-wizards-blank")!;
  const scrollShield=h0.build.inventoryInstances!.find(i=>i.itemId==="scroll-arcane-shield-cl1")!;
  const scrollProhibited=h0.build.inventoryInstances!.find(i=>i.itemId==="scroll-arcane-burning-hands-cl1")!;
  const scrollFireball=h0.build.inventoryInstances!.find(i=>i.itemId==="scroll-arcane-fireball-cl5")!;

  // Reconcile requiring BOTH distinct owner-book and gm-book approvals even when GM owns hero!
  const rec=await books.prepareMesaBookReconciliation(gm.id,camp.id,heroId,{books:[{bookInstanceId:book.instanceId,entries:[{spellId:"mage-armor",firstPage:1}]}]});
  await books.setMesaBookApproval(gm.id,camp.id,rec.reconciliationId,{role:"gm-book",confirmationKey:rec.confirmationKey,choice:"attest-existing"});
  await expect(books.executeMesaBookReconciliation(gm.id,camp.id,rec.reconciliationId)).rejects.toBeTruthy();
  await books.setMesaBookApproval(gm.id,camp.id,rec.reconciliationId,{role:"owner-book",confirmationKey:rec.confirmationKey,choice:"attest-existing"});
  await books.executeMesaBookReconciliation(gm.id,camp.id,rec.reconciliationId);

  const sessionId=(await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"})).sessionId;
  const s0=await getSession(sessionId);
  await db.update(schema.gmSession).set({scene:{...s0.scene,explorationClock:{elapsedSeconds:60,elapsedMinutes:1,updatedAt:new Date().toISOString()}}}).where(eq(schema.gmSession.id,sessionId));

  // Prohibited school (evocation: burning-hands & fireball) rejected; insufficient gold (fireball needs 30,000 cp, hero has 10,000 cp) rejected!
  await expect(inscription.recordMesaWizardDecipherAttempt(gm.id,camp.id,heroId,{
   sourceInstanceId:scrollProhibited.instanceId,destinationBookInstanceId:book.instanceId,spellId:"burning-hands",method:"read-magic",
  })).rejects.toBeTruthy();
  await expect(inscription.recordMesaWizardDecipherAttempt(gm.id,camp.id,heroId,{
   sourceInstanceId:scrollFireball.instanceId,destinationBookInstanceId:book.instanceId,spellId:"fireball",method:"read-magic",
  })).rejects.toBeTruthy();

  async function runGmOwnDowntime(cmd:unknown){
   const q=await downtime.prepareMesaDowntimeQuote(gm.id,camp.id,sessionId,cmd);
   await downtime.setMesaDowntimeApproval(gm.id,camp.id,q.quoteId,{role:"gm-time",confirmationKey:q.confirmationKey,choice:"approve"});
   await downtime.setMesaDowntimeApproval(gm.id,camp.id,q.quoteId,{role:"owner-time",confirmationKey:q.confirmationKey,choice:"approve"});
   return downtime.executeMesaDowntimeQuote(gm.id,camp.id,q.quoteId);
  }

  // Test stale-window hold invalidation: open window, acquire hold, drift session clock, invalidate!
  const dec=await inscription.recordMesaWizardDecipherAttempt(gm.id,camp.id,heroId,{
   sourceInstanceId:scrollShield.instanceId,destinationBookInstanceId:book.instanceId,spellId:"shield",method:"read-magic",
  });
  const wStale=await runGmOwnDowntime({kind:"open",budgetSeconds:3*86400,clockMode:"session"});
  const holdStale=await runGmOwnDowntime({
   kind:"begin-study",taskId:"stale-task",heroId,sourceInstanceId:scrollShield.instanceId,destinationBookInstanceId:book.instanceId,spellId:"shield",decipherReceiptId:dec.evidenceId,
  });
  expect((await getHero()).wizardDowntimeHoldId).toBe(holdStale.holdId);
  const sDrift=await getSession(sessionId);
  await db.update(schema.gmSession).set({revision:sDrift.revision+1,scene:{...sDrift.scene,explorationClock:{elapsedSeconds:66,elapsedMinutes:66/60,updatedAt:new Date().toISOString()}}}).where(eq(schema.gmSession.id,sessionId));
  expect(await downtime.invalidateStaleMesaDowntimeWindow(gm.id,camp.id,wStale.windowId)).toMatchObject({ok:true,status:"invalidated",partyAdvanceSeconds:0});
  expect((await getHero()).wizardDowntimeHoldId).toBeNull();
  const [invalidHold]=await db.select().from(schema.gmWizardResourceHold).where(eq(schema.gmWizardResourceHold.id,holdStale.holdId!));
  expect(invalidHold?.status).toBe("invalidated");

  // Reopen clean window, study+write shield (10,000 cp exact goldCp = 10,000 -> goldAfter = 0, never negative!), race TWO approved inscription quotes!
  const wOk=await runGmOwnDowntime({kind:"open",budgetSeconds:3*86400,clockMode:"session"});
  await runGmOwnDowntime({kind:"begin-study",taskId:"race-task",heroId,sourceInstanceId:scrollShield.instanceId,destinationBookInstanceId:book.instanceId,spellId:"shield",decipherReceiptId:dec.evidenceId});
  await runGmOwnDowntime({kind:"advance",seconds:86400});
  const sc=await inscription.recordMesaWizardStudyCheck(gm.id,camp.id,heroId,{windowId:wOk.windowId,taskId:"race-task",method:"spellcraft-take10",environmentSafe:true});
  await runGmOwnDowntime({kind:"settle-study",taskId:"race-task",studyReceiptId:sc.evidenceId});
  await runGmOwnDowntime({kind:"begin-writing",taskId:"race-task"});
  await runGmOwnDowntime({kind:"advance",seconds:86400});

  const q1=await inscription.prepareMesaInscriptionCommitQuote(gm.id,camp.id,heroId,{windowId:wOk.windowId,taskId:"race-task"});
  const q2=await inscription.prepareMesaInscriptionCommitQuote(gm.id,camp.id,heroId,{windowId:wOk.windowId,taskId:"race-task"});
  // Single role approval alone MUST fail even when GM is owner!
  await inscription.setMesaInscriptionApproval(gm.id,camp.id,q1.inscriptionId,{role:"gm-inscribe",confirmationKey:q1.confirmationKey,choice:"approve"});
  await expect(inscription.executeMesaInscriptionCommit(gm.id,camp.id,q1.inscriptionId)).rejects.toBeTruthy();
  await inscription.setMesaInscriptionApproval(gm.id,camp.id,q1.inscriptionId,{role:"owner-inscribe",confirmationKey:q1.confirmationKey,choice:"approve"});
  await inscription.setMesaInscriptionApproval(gm.id,camp.id,q2.inscriptionId,{role:"gm-inscribe",confirmationKey:q2.confirmationKey,choice:"approve"});
  await inscription.setMesaInscriptionApproval(gm.id,camp.id,q2.inscriptionId,{role:"owner-inscribe",confirmationKey:q2.confirmationKey,choice:"approve"});

  const raced=await Promise.allSettled([
   inscription.executeMesaInscriptionCommit(gm.id,camp.id,q1.inscriptionId),
   inscription.executeMesaInscriptionCommit(gm.id,camp.id,q2.inscriptionId),
  ]);
  expect(raced.filter(r=>r.status==="fulfilled")).toHaveLength(1);
  expect(raced.filter(r=>r.status==="rejected")).toHaveLength(1);
  const finalHero=await getHero();
  expect(finalHero.build.goldCp).toBe(0);
  expect(finalHero.build.grimoire?.spellbook).toEqual(["mage-armor","shield"]);
  expect(finalHero.wizardDowntimeHoldId).toBeNull();
 });

 it("exposes authenticated HTTP route /api/mesa/[campaignId]/grimorio-estudos with fail-closed flags, CSRF check, and anti-oracle overview",async()=>{
  const ORIGIN="http://127.0.0.1:3313";
  process.env.BETTER_AUTH_URL=ORIGIN;
  const authRoutes=await import("@/app/api/auth/[...all]/route");
  const studiesRoute=await import("@/app/api/mesa/[campaignId]/grimorio-estudos/route");
  const cookiesOf=(res:Response)=>(res.headers.getSetCookie?.()??[]).map(c=>c.split(";")[0]!).join("; ");
  const signUpAndCookie=async(name:string)=>{
   const email=`${randomUUID()}@example.invalid`,password="QA-Http-Studies-2026!";
   const su=await authRoutes.POST(new Request(`${ORIGIN}/api/auth/sign-up/email`,{method:"POST",headers:{"content-type":"application/json",origin:ORIGIN},body:JSON.stringify({name,email,password})}));
   expect(su.status).toBe(200);
   const userId=((await su.json()) as {user:{id:string}}).user.id;
   const si=await authRoutes.POST(new Request(`${ORIGIN}/api/auth/sign-in/email`,{method:"POST",headers:{"content-type":"application/json",origin:ORIGIN},body:JSON.stringify({email,password})}));
   expect(si.status).toBe(200);
   return {userId,cookie:cookiesOf(si)||cookiesOf(su)};
  };

  const gm=await signUpAndCookie("GM HTTP"),owner=await signUpAndCookie("Wizard HTTP");
  const globalId=randomUUID(),hiddenId=randomUUID();
  const build=makeWizardBuild({
   id:globalId,ownerId:owner.userId,name:"HTTP Wizard QA",goldCp:50000,spellcraft:8,
   extraItems:[{instanceId:hiddenId,itemId:"scroll-arcane-lightning-bolt-cl5",quantity:1,identified:false,charges:1,maxCharges:1,origin:"loot",rulesVersion:"srd-3.5-v1"}],
  });
  await db.insert(schema.character).values({id:build.id,ownerId:owner.userId,name:build.name,raceId:build.raceId,classId:build.classId,level:build.level,xp:build.xp,build});
  const camp=await store.createGmCampaign(gm.userId,{title:"HTTP Studies QA",description:"synthetic",alias:"GM",settings:DEFAULT_GM_CAMPAIGN_SETTINGS});
  await store.updateGmCampaign(gm.userId,camp.id,{status:"active"});
  const inv=await store.createGmInvite(gm.userId,camp.id,{expiresInHours:24,maxUses:1});
  const heroId=(await store.acceptGmInvite(owner.userId,"Wizard HTTP",inv.token,{alias:"Wizard HTTP",characterId:globalId})).heroId!;
  const h=(await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,heroId)))[0]!;
  const book=h.build.inventoryInstances!.find(i=>i.itemId==="spellbook-wizards-blank")!;
  const scroll=h.build.inventoryInstances!.find(i=>i.itemId==="scroll-arcane-fireball-cl5")!;
  const rec=await books.prepareMesaBookReconciliation(owner.userId,camp.id,heroId,{books:[{bookInstanceId:book.instanceId,entries:[{spellId:"magic-missile",firstPage:1}]}]});
  await books.setMesaBookApproval(owner.userId,camp.id,rec.reconciliationId,{role:"owner-book",confirmationKey:rec.confirmationKey,choice:"attest-existing"});
  await books.setMesaBookApproval(gm.userId,camp.id,rec.reconciliationId,{role:"gm-book",confirmationKey:rec.confirmationKey,choice:"attest-existing"});
  await books.executeMesaBookReconciliation(owner.userId,camp.id,rec.reconciliationId);

  const ctx={params:Promise.resolve({campaignId:camp.id})};
  const unauth=await studiesRoute.GET(new Request(`${ORIGIN}/api/mesa/${camp.id}/grimorio-estudos`,{headers:{host:"127.0.0.1:3313"}}),ctx);
  expect(unauth.status).toBe(401);

  const getRes=await studiesRoute.GET(new Request(`${ORIGIN}/api/mesa/${camp.id}/grimorio-estudos`,{headers:{host:"127.0.0.1:3313",cookie:owner.cookie}}),ctx);
  expect(getRes.status).toBe(200);
  const overview=await getRes.json();
  expect(JSON.stringify(overview)).not.toContain("lightning-bolt");
  expect(overview.selectedHero.reconciled).toBe(true);
  expect(overview.selectedHero.identifiedScrolls).toHaveLength(1);

  const csrfRes=await studiesRoute.POST(new Request(`${ORIGIN}/api/mesa/${camp.id}/grimorio-estudos`,{
   method:"POST",headers:{host:"127.0.0.1:3313",origin:"https://evil.example","content-type":"application/json",cookie:owner.cookie},
   body:JSON.stringify({action:"preview_inscription",heroId,sourceInstanceId:scroll.instanceId,destinationBookInstanceId:book.instanceId,spellId:"fireball"}),
  }),ctx);
  expect(csrfRes.status).toBe(403);

  process.env.MCP_WIZARD_SPELLBOOK_RECONCILIATION_ENABLED="false";
  const offRes=await studiesRoute.POST(new Request(`${ORIGIN}/api/mesa/${camp.id}/grimorio-estudos`,{
   method:"POST",headers:{host:"127.0.0.1:3313",origin:ORIGIN,"content-type":"application/json",cookie:owner.cookie},
   body:JSON.stringify({action:"preview_inscription",heroId,sourceInstanceId:scroll.instanceId,destinationBookInstanceId:book.instanceId,spellId:"fireball"}),
  }),ctx);
  expect(offRes.status).toBe(404);
  const offGet=await studiesRoute.GET(new Request(`${ORIGIN}/api/mesa/${camp.id}/grimorio-estudos`,{headers:{host:"127.0.0.1:3313",cookie:owner.cookie}}),ctx);
  expect(offGet.status).toBe(404);
  process.env.MCP_WIZARD_SPELLBOOK_RECONCILIATION_ENABLED="true";

  const okRes=await studiesRoute.POST(new Request(`${ORIGIN}/api/mesa/${camp.id}/grimorio-estudos`,{
   method:"POST",headers:{host:"127.0.0.1:3313",origin:ORIGIN,"content-type":"application/json",cookie:owner.cookie},
   body:JSON.stringify({action:"preview_inscription",heroId,sourceInstanceId:scroll.instanceId,destinationBookInstanceId:book.instanceId,spellId:"fireball"}),
  }),ctx);
  expect(okRes.status).toBe(200);
  expect(await okRes.json()).toMatchObject({status:"manual-preview",reservationActive:false,learnsSpell:false,destination:{firstPage:2,lastPage:4,inkCostCp:30000}});
 });
});
