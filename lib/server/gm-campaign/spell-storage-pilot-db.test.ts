import {randomUUID} from "node:crypto";
import {setTimeout as delay} from "node:timers/promises";
import {and,eq,sql} from "drizzle-orm";
import {describe,expect,it} from "vitest";
import {DEFAULT_GM_CAMPAIGN_SETTINGS} from "@/lib/game/gm-campaign/types";
import {sessionCommandEnvelopeSchema} from "@/lib/game/gm-campaign/schemas";
import {generateCharacter} from "@/lib/game/generate-character";
import {equipItemByInstance} from "@/lib/game/inventory";
import {applyEconomyCommand} from "@/lib/server/economy";
import type {CharacterBuild} from "@/lib/rules/types";
import {SPELL_STORING_ID,SpellStoragePreviewSchema} from "@/lib/rules/equipment-property-runtime/spell-storing-contract";
import {isSpellStorageSyntheticPilotEnabled,isSpellStorageCampaignOptInEnvironment,type PrivateSpellStorageCommand} from "./spell-storage-pilot";

const qaDb=process.env.SPELL_STORAGE_QA_DATABASE_URL?.trim();
describe("Spell Storing private synthetic restriction",()=>{
 it("never exposes private commands or enables production/nonlocal/wrong campaign",()=>{
  const cmd={type:"private_spell_storage_request",actorId:"actor",preparedEntryId:"entry",instanceId:"weapon"};
  for(const command of [cmd,{type:"private_spell_storage_strike",actorId:"actor",instanceId:"weapon",targetId:"target"},{type:"private_spell_storage_strike_decide",instanceId:"weapon",hitId:"hit",approve:true},{type:"private_spell_storage_sr_roll",instanceId:"weapon",hitId:"hit",rollId:"rm"}])expect(sessionCommandEnvelopeSchema.safeParse({expectedRevision:1,idempotencyKey:"private",command}).success).toBe(false);
  const env={NODE_ENV:"test",GM_CAMPAIGN_ENABLED:"true",GM_SPELL_STORAGE_TEST_PILOT_ENABLED:"true",GM_SPELL_STORAGE_TEST_CAMPAIGN_ID:"camp",DATABASE_URL:"postgresql://127.0.0.1/dvinte_spell_storage_qa"};
  expect(isSpellStorageSyntheticPilotEnabled("camp",env)).toBe(true);
  expect(isSpellStorageSyntheticPilotEnabled("other",env)).toBe(false);
  const browser={...env,NODE_ENV:"development",GM_SPELL_STORAGE_BROWSER_QA_ENABLED:"true",BETTER_AUTH_URL:"http://127.0.0.1:3400",BETTER_AUTH_SECRET:"synthetic"};
  expect(isSpellStorageSyntheticPilotEnabled("camp",browser)).toBe(true);
  expect(isSpellStorageSyntheticPilotEnabled("camp",{...browser,GM_SPELL_STORAGE_BROWSER_QA_ENABLED:"false"})).toBe(false);
  expect(isSpellStorageSyntheticPilotEnabled("camp",{...browser,BETTER_AUTH_URL:"https://example.invalid"})).toBe(false);
  const real={NODE_ENV:"production",GM_CAMPAIGN_ENABLED:"true",GM_SPELL_STORAGE_PILOT_ENABLED:"true",GM_SPELL_STORAGE_PILOT_CAMPAIGNS:"camp"};
  expect(isSpellStorageCampaignOptInEnvironment("camp",real)).toBe(true);
  expect(isSpellStorageCampaignOptInEnvironment("other",real)).toBe(false);
  expect(isSpellStorageCampaignOptInEnvironment("camp",{...real,GM_SPELL_STORAGE_PILOT_ENABLED:"false"})).toBe(false);
  for(const patch of [{NODE_ENV:"production"},{GM_SPELL_STORAGE_TEST_PILOT_ENABLED:"false"},{DATABASE_URL:"postgresql://example.invalid/dvinte_spell_storage_qa"},{DATABASE_URL:"postgresql://127.0.0.1/other"}])expect(isSpellStorageSyntheticPilotEnabled("camp",{...env,...patch})).toBe(false);
 });
});
describe.skipIf(!qaDb)("Spell Storing carga Mesa PG local descartável",()=>{
 it.each([{cl:5,timeout:false,optIn:false,custody:undefined},{cl:12,timeout:false,optIn:false,custody:undefined},{cl:12,timeout:true,optIn:false,custody:undefined},{cl:12,timeout:false,optIn:true,custody:undefined},{cl:12,timeout:false,optIn:true,custody:"transfer-sale" as const},{cl:12,timeout:false,optIn:true,custody:"destroy" as const},{cl:12,timeout:false,optIn:true,custody:"account-removal" as const}])("owner request / GM decision $cl timeout=$timeout custody=$custody, exact debit+charge+revision atomic, denial, retry, reload, global isolated",async({cl,timeout,optIn,custody})=>{
  const url=new URL(qaDb!);if(url.hostname!=="127.0.0.1"||url.pathname!=="/dvinte_spell_storage_qa")throw Error("Use exclusivamente PG local descartável dvinte_spell_storage_qa.");
  process.env.DATABASE_URL=qaDb!;process.env.BETTER_AUTH_SECRET="spell-storage-synthetic-disposable-secret";
  process.env.GM_CAMPAIGN_ENABLED="true";process.env.GM_SPELL_STORAGE_TEST_PILOT_ENABLED="true";
  const {db}=await import("@/lib/db/client"), schema=await import("@/lib/db/schema"),{auth}=await import("@/lib/auth"),store=await import("./store");
  const user=async(name:string)=>(await auth.api.signUpEmail({body:{name,email:randomUUID()+"@example.invalid",password:randomUUID()+"QA!"}})).user;
  const gm=await user("GM Spell Storage QA"),owner=await user("Wizard Spell Storage QA"),other=await user("Other Spell Storage QA");
  const base:CharacterBuild={...generateCharacter({classId:"wizard",level:cl,seed:801,raceId:"human"}),id:randomUUID(),ownerId:owner.id,name:"QA Wizard",alignment:"NB",baseScores:{str:10,dex:14,con:14,int:18,wis:10,cha:10},armorId:null,shieldId:null,gear:{},feats:[],goldCp:30_000_000,grimoire:{preparedSpells:{"wizard:1":["shocking-grasp","shocking-grasp","magic-missile"]},revision:1}};
  const bought=applyEconomyCommand(base,{action:"compose-buy",baseId:"club",masterwork:true,enhancement:1,specialAbilityIds:[SPELL_STORING_ID]});
  if(!bought.ok||!bought.ledgerEntry?.instanceId)throw Error("Synthetic purchase failed");const instanceId=bought.ledgerEntry.instanceId;
  const equipped=equipItemByInstance(bought.build,{slot:"weapon",instanceId});if(!equipped.ok)throw Error(equipped.error);
  const global=equipped.build,ally={...generateCharacter({classId:"fighter",level:5,seed:802,raceId:"human"}),id:randomUUID(),ownerId:other.id,name:"QA Other",feats:[]};
  await db.insert(schema.character).values([global,ally].map(b=>({id:b.id,ownerId:b.ownerId!,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));
  const globalBefore=await db.select().from(schema.character).where(eq(schema.character.id,global.id));
  const camp=await store.createGmCampaign(gm.id,{title:"Spell Storage QA",description:"Synthetic isolated",alias:"GM",settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:"off",enforceIlluminationConcealment:false}});
  process.env.GM_SPELL_STORAGE_TEST_CAMPAIGN_ID=camp.id;
  if(optIn){process.env.GM_SPELL_STORAGE_PILOT_ENABLED="true";process.env.GM_SPELL_STORAGE_PILOT_CAMPAIGNS=camp.id;}
  else {delete process.env.GM_SPELL_STORAGE_PILOT_ENABLED;delete process.env.GM_SPELL_STORAGE_PILOT_CAMPAIGNS;}
  await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
  const invite=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:2});
  const heroId=(await store.acceptGmInvite(owner.id,"Wizard",invite.token,{alias:"Wizard",characterId:global.id})).heroId!;
  const otherId=(await store.acceptGmInvite(other.id,"Other",invite.token,{alias:"Other",characterId:ally.id})).heroId!;
  const mapRef={kind:"blank" as const,mode:"grid" as const,width:16,height:12};
  const targetId="qa-storage-orc";
  const draft=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:"Spell Storage QA",objective:"QA",publicDescription:"QA",mapPresetId:"blank:grid",mapRef,aiDifficulty:"adventurer",partySpawns:[{x:2,y:4},{x:2,y:7}],units:[{unitId:targetId,label:"Orc QA",source:{kind:"srd",templateId:"orc"},team:"monsters",position:{x:12,y:4},control:"manual"}]});
  const published=await store.publishGmEncounter(gm.id,camp.id,draft.id),session=await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"});
  const snap=(uid=gm.id)=>store.readGmSessionSnapshot(uid,camp.id,session.sessionId);
  type Command=Parameters<typeof store.executeGmSessionCommand>[3]["command"];
  const envelope=async<T,>(command:T)=>({expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
  const send=async(uid:string,command:Command)=>store.executeGmSessionCommand(uid,camp.id,session.sessionId,await envelope(command));
  const privSend=(uid:string,e:Awaited<ReturnType<typeof envelope<PrivateSpellStorageCommand>>>)=>store.executePrivateSpellStorageCommand(uid,camp.id,session.sessionId,e);
  const priv=async(uid:string,cmd:PrivateSpellStorageCommand)=>privSend(uid,await envelope(cmd));
  const run=async()=>(await db.select().from(schema.gmEncounterRun).where(and(eq(schema.gmEncounterRun.sessionId,session.sessionId),eq(schema.gmEncounterRun.status,"active"))))[0]!;
  const actor=async()=>(await run()).data.combat.combatants.find(c=>c.id===heroId)!;
  const storage=async()=>(await db.select().from(schema.gmWeaponSpellStorage).where(and(eq(schema.gmWeaponSpellStorage.campaignId,camp.id),eq(schema.gmWeaponSpellStorage.heroId,heroId))))[0];
  await send(gm.id,{type:"scene_set_map",mapRef});await send(gm.id,{type:"scene_move_hero",heroId,position:{x:2,y:4}});await send(gm.id,{type:"scene_move_hero",heroId:otherId,position:{x:2,y:7}});
  await send(gm.id,{type:"start_encounter",revisionId:published.revisionId,seed:802,fromCurrentScene:true});
  for(const r of (await run()).data.combat.interactiveRolls?.pending??[])await send(r.authorizedOwnerUserId??gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id}});
  // Fixture only: turn ownership and public position; no fabricated spells/slots or storage effects.
  const row=await run(),data=structuredClone(row.data);data.combat.turnIndex=data.combat.initiative.findIndex(i=>i.id===heroId);
  data.combat.combatants.find(c=>c.id===heroId)!.position={x:2,y:4};data.combat.combatants.find(c=>c.id===targetId)!.position={x:12,y:4};
  await db.update(schema.gmEncounterRun).set({data}).where(eq(schema.gmEncounterRun.id,row.id));
  const entries=(await actor()).preparedEntries?.filter(e=>e.spellId==="shocking-grasp"&&!e.spent)??[];expect(entries).toHaveLength(2);
  const entryId=entries[0]!.entryId;
  const req:PrivateSpellStorageCommand={type:"private_spell_storage_request",actorId:heroId,preparedEntryId:entryId,instanceId};
  if(optIn){
    expect((await snap(owner.id)).spellStoragePilot).toBeUndefined();
    expect((await snap(gm.id)).spellStoragePilot).toMatchObject({kind:"gm",policy:{enabled:false,canEnable:true}});
    await expect(priv(owner.id,req)).rejects.toThrow();
    const enable:PrivateSpellStorageCommand={type:"private_spell_storage_policy_set",enabled:true,acknowledgeRestrictions:true};
    await expect(priv(owner.id,enable)).rejects.toThrow();await expect(priv(other.id,enable)).rejects.toThrow();
    await priv(gm.id,enable);
    expect((await snap(gm.id)).spellStoragePilot).toMatchObject({kind:"gm",policy:{enabled:true}});
  }
  if(cl===12)expect((await snap(owner.id)).spellStoragePilot).toMatchObject({kind:"owner",preparedEntryIds:expect.arrayContaining([entryId])});
  await expect(priv(gm.id,req)).rejects.toThrow();await expect(priv(other.id,req)).rejects.toThrow();
  await expect(store.executeGmSessionCommand(owner.id,camp.id,session.sessionId,await envelope(req as never))).rejects.toThrow();
  await expect(priv(owner.id,{...req,instanceId:"fake"})).rejects.toThrow();expect(await storage()).toBeUndefined();
  const findRequest=async()=>{const storageRow=await storage();if(!storageRow?.requestId)throw Error("Missing private request");return storageRow.requestId;};
  const requested=await envelope(req),receipt=await privSend(owner.id,requested);expect(await privSend(owner.id,requested)).toEqual(receipt);
  expect((await storage())?.state.charge).toBeNull();expect((await actor()).preparedEntries?.some(e=>e.spent)).toBe(false);
  const firstId=await findRequest();
  // No private request identifier or source in public snapshot.
  for(const uid of [owner.id,other.id])expect(JSON.stringify(await snap(uid))).not.toContain(firstId);
  expect((await snap(gm.id)).spellStoragePilot).toMatchObject({kind:"gm",requests:[{requestId:firstId}]});
  await expect(priv(owner.id,{type:"private_spell_storage_decide",requestId:firstId,approve:true})).rejects.toThrow();
  // Pending approval is not a charge: a legitimate item edit is possible
  // and the stale request cannot complete against an unequipped instance.
  const unchargedHero=(await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,heroId)))[0]!;
  await db.update(schema.gmHero).set({build:{...unchargedHero.build,inventoryInstances:unchargedHero.build.inventoryInstances!.filter(i=>i.instanceId!==instanceId)}}).where(eq(schema.gmHero.id,heroId));
  await expect(priv(gm.id,{type:"private_spell_storage_decide",requestId:firstId,approve:true})).rejects.toThrow();
  await db.update(schema.gmHero).set({build:unchargedHero.build}).where(eq(schema.gmHero.id,heroId));
  await priv(gm.id,{type:"private_spell_storage_decide",requestId:firstId,approve:false});
  expect((await storage())?.requestId).toBeNull();expect((await storage())?.state.charge).toBeNull();expect((await actor()).preparedEntries?.some(e=>e.spent)).toBe(false);
  await priv(owner.id,req);const reqId=await findRequest();const approve=await envelope<PrivateSpellStorageCommand>({type:"private_spell_storage_decide",requestId:reqId,approve:true});
  await expect(privSend(gm.id,{...approve,expectedRevision:approve.expectedRevision-1})).rejects.toThrow();
  // Inject a failure only in this disposable database, *after* the run and
  // vitals writes in the production-shaped transaction. Both must roll back.
  const beforeApproval=await actor(),beforeLedger=await storage(),beforeRevision=(await snap()).revision;
  await db.execute(sql`create function qa_abort_storage_commit() returns trigger language plpgsql as $$ begin if new.revision=1 then raise exception 'synthetic rollback'; end if; return new; end $$`);
  await db.execute(sql`create trigger qa_abort_storage_commit before update on gm_weapon_spell_storage for each row execute function qa_abort_storage_commit()`);
  try{await expect(privSend(gm.id,approve)).rejects.toThrow();}finally{
    await db.execute(sql`drop trigger qa_abort_storage_commit on gm_weapon_spell_storage`);
    await db.execute(sql`drop function qa_abort_storage_commit()`);
  }
  expect(await actor()).toEqual(beforeApproval);expect(await storage()).toEqual(beforeLedger);expect((await snap()).revision).toBe(beforeRevision);
  const rolledBackHero=(await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,heroId)))[0]!;
  expect(rolledBackHero.vitals.spentPreparedEntryIds??[]).not.toContain(entryId);
  // Two concurrent approvals share one revision; no double spend or load.
  const concurrent=await Promise.allSettled([privSend(gm.id,approve),privSend(gm.id,{...approve,idempotencyKey:randomUUID()})]);
  expect(concurrent.filter(r=>r.status==="fulfilled")).toHaveLength(1);
  const after=await actor();expect(after.preparedEntries?.filter(e=>e.spent).map(e=>e.entryId)).toEqual([entryId]);expect(after.usedStandard).toBe(true);
  const saved=await storage();expect(saved?.revision).toBe(1);expect(saved?.requestId).toBeNull();expect(saved?.state.charge).toMatchObject({castId:reqId,entryId,sourceActorId:heroId,spellId:"shocking-grasp",loadCasterLevel:cl});
  expect(SpellStoragePreviewSchema.safeParse(JSON.parse(JSON.stringify(saved?.state))).success).toBe(true);
  expect((await run()).data.combat.log.filter(e=>e.message.includes("carrega uma magia em sua arma"))).toHaveLength(1);
  const finalHero=(await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,heroId)))[0]!;expect(finalHero.vitals.spentPreparedEntryIds).toContain(entryId);
  // Charged instance in a synthetic campaign must remain held. Direct DB
  // writers cover every web/MCP shop, equip, archive and transfer pathway
  // even if one forgot to call an application-level guard. No live data.
  const chargedItem=finalHero.build.inventoryInstances!.find(i=>i.instanceId===instanceId)!;
  const rejectCustody=async(write:()=>PromiseLike<unknown>)=>expect(write()).rejects.toMatchObject({cause:{code:"23514",message:expect.stringContaining("Spell storage custody")}});
  const beforeCustody=await storage();
  await rejectCustody(()=>db.update(schema.gmHero).set({build:{...finalHero.build,inventoryInstances:finalHero.build.inventoryInstances!.filter(i=>i.instanceId!==instanceId)}}).where(eq(schema.gmHero.id,heroId)));
  const shelved={...finalHero.build,weaponId:"club",inventoryInstances:finalHero.build.inventoryInstances!.map(i=>i.instanceId===instanceId?{...i,boundSlot:undefined}:i)};
  await db.update(schema.gmHero).set({build:shelved}).where(eq(schema.gmHero.id,heroId));expect(await storage()).toEqual(beforeCustody);
  await db.update(schema.gmHero).set({build:finalHero.build}).where(eq(schema.gmHero.id,heroId));
  await rejectCustody(()=>db.update(schema.gmHero).set({build:{...finalHero.build,inventoryInstances:[...finalHero.build.inventoryInstances!,chargedItem]}}).where(eq(schema.gmHero.id,heroId)));
  // A retired or dead hero may park the physical charged item without being frozen.
  await db.update(schema.gmHero).set({status:"archived",archivedAt:new Date()}).where(eq(schema.gmHero.id,heroId));expect(await storage()).toEqual(beforeCustody);
  await db.update(schema.gmHero).set({status:"active",archivedAt:null}).where(eq(schema.gmHero.id,heroId));
  await rejectCustody(()=>db.delete(schema.gmHero).where(eq(schema.gmHero.id,heroId)));
  await rejectCustody(()=>db.delete(schema.gmWeaponSpellStorage).where(eq(schema.gmWeaponSpellStorage.id,beforeCustody!.id)));
  await expect(db.delete(schema.gmCampaign).where(eq(schema.gmCampaign.id,camp.id))).rejects.toThrow();
  await expect(db.delete(schema.user).where(eq(schema.user.id,owner.id))).rejects.toThrow();
  const otherHero=(await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,otherId)))[0]!;
  await rejectCustody(()=>db.update(schema.gmHero).set({build:{...otherHero.build,inventoryInstances:[...(otherHero.build.inventoryInstances??[]),chargedItem]}}).where(eq(schema.gmHero.id,otherId)));
  await rejectCustody(()=>db.update(schema.gmWeaponSpellStorage).set({state:{...beforeCustody!.state,charge:null}}).where(eq(schema.gmWeaponSpellStorage.id,beforeCustody!.id)));
  expect(await storage()).toEqual(beforeCustody);
  expect((await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,heroId)))[0]).toEqual(finalHero);
  expect((await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,otherId)))[0]).toEqual(otherHero);
  // A raw external inventory writer acquiring its row first may not wait
  // for a held Tier-2 lock: fail closed with retry instead of deadlocking.
  const {lockGmCampaignEconomyTx}=await import("@/lib/server/economy-locks");
  let acquired!:()=>void,release!:()=>void;
  const entered=new Promise<void>(r=>{acquired=r;}),done=new Promise<void>(r=>{release=r;});
  const heldTx=db.transaction(async tx=>{await lockGmCampaignEconomyTx(tx,camp.id);acquired();await done;});
  await entered;
  try {
    await expect(db.update(schema.gmHero).set({build:{...otherHero.build,inventoryInstances:[...(otherHero.build.inventoryInstances??[]),chargedItem]}}).where(eq(schema.gmHero.id,otherId)))
      .rejects.toMatchObject({cause:{code:"55P03",message:expect.stringContaining("campaign transaction busy")}});
  }finally{release();await heldTx;}

  // Ordinary edits/vitals remain allowed, and the later actual retreat/rest
  // and next strike are unchanged.
  await db.update(schema.gmHero).set({build:{...finalHero.build,goldCp:finalHero.build.goldCp!+100}}).where(eq(schema.gmHero.id,heroId));
  expect((await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,heroId)))[0]!.build.goldCp).toBe(finalHero.build.goldCp!+100);

  expect(await db.select().from(schema.character).where(eq(schema.character.id,global.id))).toEqual(globalBefore);
  expect(JSON.stringify(await snap(other.id))).not.toContain(reqId);
  // If our exact key won, replay returns the saved receipt. Otherwise stale retry is denied; both preserve the charge.
  if(concurrent[0]?.status==="fulfilled")expect(await privSend(gm.id,approve)).toEqual(concurrent[0].value);
  else await expect(privSend(gm.id,approve)).rejects.toThrow();
  expect((await storage())?.state).toEqual(saved?.state);
  if(custody){
    const {changeCampaignHeroEquipment}=await import("./artifacts-store");
    await send(gm.id,{type:"finish_encounter",outcome:"retreat",returnToScene:true});
    const {runCampaignHeroShop}=await import("./hero-sheet-store");
    await runCampaignHeroShop(owner.id,camp.id,{action:"buy",itemId:"dagger",quantity:1});
    await changeCampaignHeroEquipment(owner.id,camp.id,{action:"equip",slot:"weapon",itemId:"dagger"});
    const byInstance=async()=>(await db.select().from(schema.gmWeaponSpellStorage).where(and(eq(schema.gmWeaponSpellStorage.campaignId,camp.id),eq(schema.gmWeaponSpellStorage.instanceId,instanceId))))[0]!;
    const getHero=async(id:string)=>(await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,id)))[0]!;
    const pendingCustody=async()=>(await db.select().from(schema.gmWeaponSpellStorageCustodyRequest).where(and(eq(schema.gmWeaponSpellStorageCustodyRequest.campaignId,camp.id),eq(schema.gmWeaponSpellStorageCustodyRequest.instanceId,instanceId),eq(schema.gmWeaponSpellStorageCustodyRequest.status,"pending"))))[0]!;
    const ownerSnap=await snap(owner.id);expect(ownerSnap.spellStorageCustody?.items[0]).toMatchObject({instanceId,storedSpellNamePt:"Toque Chocante"});
    const item=(await getHero(heroId)).build.inventoryInstances!.find(i=>i.instanceId===instanceId)!;
    expect(item.boundSlot).toBeUndefined();
    let seller=owner,holderId=heroId;
    if(custody==="transfer-sale"){
      const transfer:PrivateSpellStorageCommand={type:"private_spell_storage_custody_request",instanceId,operation:"transfer",targetHeroId:otherId,acknowledgeCustody:true};
      await expect(priv(other.id,transfer)).rejects.toThrow();await expect(priv(gm.id,transfer)).rejects.toThrow();
      await priv(owner.id,transfer);let requested=await pendingCustody();
      expect((await snap(other.id)).spellStorageCustody?.requests[0]).toMatchObject({requestId:requested.id,role:"recipient"});
      expect((await snap(gm.id)).spellStorageCustody?.requests??[]).toHaveLength(0);
      const decide:PrivateSpellStorageCommand={type:"private_spell_storage_custody_decide",requestId:requested.id,approve:true};
      await expect(priv(owner.id,decide)).rejects.toThrow();await expect(priv(gm.id,decide)).rejects.toThrow();
      // Concurrent edit stales the exact hero revision. The owner can cancel;
      // no lock on inventory or charge is held while awaiting consent.
      await db.update(schema.gmHero).set({revision:(await getHero(heroId)).revision+1}).where(eq(schema.gmHero.id,heroId));
      await expect(priv(other.id,decide)).rejects.toThrow();await priv(owner.id,{...decide,approve:false});
      await priv(owner.id,transfer);requested=await pendingCustody();
      const accepted=await envelope<PrivateSpellStorageCommand>({type:"private_spell_storage_custody_decide",requestId:requested.id,approve:true});
      const oldLedger=await byInstance(),oldFrom=await getHero(heroId),oldTo=await getHero(otherId);
      await db.execute(sql`create function qa_abort_custody_commit() returns trigger language plpgsql as $$ begin if new.hero_id<>old.hero_id then raise exception 'synthetic custody rollback'; end if; return new; end $$`);
      await db.execute(sql`create trigger qa_abort_custody_commit before update on gm_weapon_spell_storage for each row execute function qa_abort_custody_commit()`);
      try{await expect(privSend(other.id,accepted)).rejects.toThrow();}finally{await db.execute(sql`drop trigger qa_abort_custody_commit on gm_weapon_spell_storage`);await db.execute(sql`drop function qa_abort_custody_commit()`);}
      expect(await byInstance()).toEqual(oldLedger);expect(await getHero(heroId)).toEqual(oldFrom);expect(await getHero(otherId)).toEqual(oldTo);
      const receipt=await privSend(other.id,accepted);expect(await privSend(other.id,accepted)).toEqual(receipt);
      const moved=await byInstance();expect(moved.ownerId).toBe(other.id);expect(moved.heroId).toBe(otherId);expect(moved.state.charge).toEqual(oldLedger.state.charge);
      expect(moved.state.receipts.at(-1)).toMatchObject({kind:"transfer",fromOwnerId:owner.id,toOwnerId:other.id});
      expect((await getHero(heroId)).build.inventoryInstances!.some(i=>i.instanceId===instanceId)).toBe(false);
      expect((await getHero(otherId)).build.inventoryInstances!.find(i=>i.instanceId===instanceId)).toEqual(item);
      expect((await snap(owner.id)).spellStorageCustody?.items??[]).toHaveLength(0);
      expect((await snap(other.id)).spellStorageCustody?.items[0]?.storedSpellNamePt).toBe("Toque Chocante");
      // A non-caster recipient can actually wield the original loaded item:
      // the spell belongs to the weapon, not the prior wizard's preparation.
      await changeCampaignHeroEquipment(other.id,camp.id,{action:"equip",slot:"weapon",itemId:item.itemId});
      await send(gm.id,{type:"start_encounter",revisionId:published.revisionId,seed:806,fromCurrentScene:true});
      for(const r of (await run()).data.combat.interactiveRolls?.pending??[])await send(r.authorizedOwnerUserId??gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id}});
      let receivedOffer;
      for(let i=0;i<10;i++){
        const row=await run(),data=structuredClone(row.data),a=data.combat.combatants.find(c=>c.id===otherId)!,t=data.combat.combatants.find(c=>c.id===targetId)!;
        data.combat.turnIndex=data.combat.initiative.findIndex(r=>r.id===otherId);data.combat.round++;
        a.position={x:2,y:4};a.usedStandard=false;a.usedFullRound=false;a.usedMove=true;t.position={x:3,y:4};t.hp=t.maxHp=200;
        await db.update(schema.gmEncounterRun).set({data}).where(eq(schema.gmEncounterRun.id,row.id));
        await priv(other.id,{type:"private_spell_storage_strike",actorId:otherId,instanceId,targetId});
        receivedOffer=(await byInstance()).state.pending;if(receivedOffer)break;
      }
      expect(receivedOffer).toBeDefined();
      await priv(other.id,{type:"private_spell_storage_strike_decide",instanceId,hitId:receivedOffer!.hitId,approve:false});
      expect((await byInstance()).state.charge).toEqual(oldLedger.state.charge);
      await send(gm.id,{type:"finish_encounter",outcome:"retreat",returnToScene:true});
      await runCampaignHeroShop(other.id,camp.id,{action:"buy",itemId:"dagger",quantity:1});
      await changeCampaignHeroEquipment(other.id,camp.id,{action:"equip",slot:"weapon",itemId:"dagger"});
      seller=other;holderId=otherId;
    }
    const dispose:PrivateSpellStorageCommand={type:"private_spell_storage_custody_request",instanceId,operation:custody==="destroy"?"destroy":custody==="account-removal"?"account-removal":"sell",acknowledgeCustody:true};
    await priv(seller.id,dispose);const pending=await pendingCustody();
    const final:PrivateSpellStorageCommand={type:"private_spell_storage_custody_decide",requestId:pending.id,approve:true};
    const beforeGold=(await getHero(holderId)).build.goldCp!;
    if(custody==="account-removal"){
      expect((await snap(seller.id)).spellStorageCustody?.requests[0]).toMatchObject({requestId:pending.id,role:"self-removal"});
      await expect(priv(gm.id,final)).rejects.toThrow();await priv(seller.id,final);
    }else{
      expect((await snap(gm.id)).spellStorageCustody?.requests[0]).toMatchObject({requestId:pending.id,role:"gm"});
      await expect(priv(seller.id,final)).rejects.toThrow();await priv(gm.id,final);
    }
    const retired=await byInstance();
    expect(retired.state.charge).toBeNull();expect(retired.state.receipts.at(-1)).toMatchObject({kind:"retire",retireReason:dispose.operation});
    expect((await getHero(holderId)).build.inventoryInstances!.some(i=>i.instanceId===instanceId)).toBe(false);
    expect((await getHero(holderId)).build.goldCp).toBe(beforeGold+(pending.saleCp??0));
    expect(await db.select().from(schema.character).where(eq(schema.character.id,global.id))).toEqual(globalBefore);
    // Permanent hero deletion now cascades empty ledger and custody consent.
    // Campaign/account history may have other preexisting FKs, but storage
    // neither retains an orphan nor blocks this holder deletion.
    await db.delete(schema.gmHero).where(eq(schema.gmHero.id,holderId));
    expect((await db.select().from(schema.gmWeaponSpellStorage).where(eq(schema.gmWeaponSpellStorage.instanceId,instanceId))).length).toBe(0);
    expect((await db.select().from(schema.gmWeaponSpellStorageCustodyRequest).where(eq(schema.gmWeaponSpellStorageCustodyRequest.instanceId,instanceId))).length).toBe(0);
    if(custody==="destroy"){
      // Parent deletion cascade fixture: no active combat/session/command
      // history. The loaded record is copied from the actual prior cast
      // solely to test DB lifecycle of an otherwise valid charged object,
      // not to claim a second casting execution.
      const retiring=await user("Synthetic account cascade QA");
      const retiringCamp=await store.createGmCampaign(gm.id,{title:"Account cascade QA",description:"Synthetic disposable",alias:"GM",settings:DEFAULT_GM_CAMPAIGN_SETTINGS});
      await store.updateGmCampaign(gm.id,retiringCamp.id,{status:"active"});
      const base={...generateCharacter({classId:"wizard",level:12,seed:1234,raceId:"human"}),id:randomUUID(),ownerId:retiring.id,name:"QA cascade",goldCp:30_000_000};
      const bought=applyEconomyCommand(base,{action:"compose-buy",baseId:"club",masterwork:true,enhancement:1,specialAbilityIds:[SPELL_STORING_ID]});
      if(!bought.ok||!bought.ledgerEntry?.instanceId)throw Error("cascade fixture");
      const casInstance=bought.ledgerEntry.instanceId,equipped=equipItemByInstance(bought.build,{slot:"weapon",instanceId:casInstance});
      if(!equipped.ok)throw Error(equipped.error);
      const build=equipped.build;
      await db.insert(schema.character).values({id:build.id,ownerId:retiring.id,name:build.name,raceId:build.raceId,classId:build.classId,level:build.level,xp:build.xp,build});
      const invite=await store.createGmInvite(gm.id,retiringCamp.id,{expiresInHours:24,maxUses:1});
      const casHero=(await store.acceptGmInvite(retiring.id,"Cascade",invite.token,{alias:"Cascade",characterId:build.id})).heroId!;
      const state={...saved!.state,scopeId:retiringCamp.id,actorId:casHero,ownerId:retiring.id,instanceId:casInstance,charge:{...saved!.state.charge!,sourceActorId:casHero}};
      expect(SpellStoragePreviewSchema.safeParse(state).success).toBe(true);
      await db.insert(schema.gmWeaponSpellStorage).values({id:randomUUID(),campaignId:retiringCamp.id,heroId:casHero,ownerId:retiring.id,instanceId:casInstance,revision:state.revision,state});
      await expect(db.delete(schema.gmHero).where(eq(schema.gmHero.id,casHero))).rejects.toThrow();
      // Existing gm_hero.owner_id/gm_member references are NO ACTION;
      // this product has no delete-account ingress. Do not bypass them or
      // pretend to delete the account. The failed whole transaction must
      // preserve the exact item ledger and user until a proper removal flow.
      await expect(db.delete(schema.user).where(eq(schema.user.id,retiring.id))).rejects.toThrow();
      expect((await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,casHero))).length).toBe(1);
      expect((await db.select().from(schema.gmWeaponSpellStorage).where(eq(schema.gmWeaponSpellStorage.instanceId,casInstance))).length).toBe(1);
      expect((await db.select().from(schema.user).where(eq(schema.user.id,retiring.id))).length).toBe(1);
    }
    return;
  }
  if(optIn){await priv(gm.id,{type:"private_spell_storage_policy_set",enabled:false,acknowledgeRestrictions:true});expect((await snap(gm.id)).spellStoragePilot).toMatchObject({kind:"gm",policy:{enabled:false,draining:true}});}
  await expect(priv(owner.id,{...req,preparedEntryId:entries[1]!.entryId})).rejects.toThrow();
  expect((await actor()).preparedEntries?.filter(e=>e.spent).map(e=>e.entryId)).toEqual([entryId]);
  // Physical instance ledger is not a disposable run field. Finish and rest
  // preserve the charge, even when normal prepared resources are refreshed.
  await send(gm.id,{type:"finish_encounter",outcome:"retreat",returnToScene:true});
  expect((await storage())?.state).toEqual(saved?.state);
  await send(gm.id,{type:"rest_party",fullHeal:true,clearConditions:false});
  expect((await storage())?.state).toEqual(saved?.state);
  expect(await db.select().from(schema.character).where(eq(schema.character.id,global.id))).toEqual(globalBefore);
  // Fresh encounter after the real retreat+rest. Charge is tied to the same
  // physical instance and survives the new run. Test only fixtures position,
  // turn and monster HP, never hit/damage/slot ledger.
  await send(gm.id,{type:"start_encounter",revisionId:published.revisionId,seed:805,fromCurrentScene:true});
  for(const r of (await run()).data.combat.interactiveRolls?.pending??[])await send(r.authorizedOwnerUserId??gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id}});
  const prepareNextStrike=async()=>{
    const row=await run(),data=structuredClone(row.data),a=data.combat.combatants.find(c=>c.id===heroId)!,t=data.combat.combatants.find(c=>c.id===targetId)!;
    data.combat.turnIndex=data.combat.initiative.findIndex(i=>i.id===heroId);data.combat.round++;
    a.position={x:2,y:4};a.usedStandard=false;a.usedFullRound=false;a.usedMove=cl===12;
    t.position={x:3,y:4};t.hp=200;t.maxHp=200;if(cl===12)t.spellResistance=99;
    await db.update(schema.gmEncounterRun).set({data}).where(eq(schema.gmEncounterRun.id,row.id));
  };
  const strikeCmd:PrivateSpellStorageCommand={type:"private_spell_storage_strike",actorId:heroId,instanceId,targetId};
  const getOffer=async()=>{
    for(let i=0;i<10;i++){
      await prepareNextStrike();
      if(cl===12)expect((await snap(owner.id)).spellStoragePilot).toMatchObject({kind:"owner",targets:[{id:targetId,name:expect.any(String)}]});
      const e=await envelope(strikeCmd),res=await privSend(owner.id,e);
      expect(await privSend(owner.id,e)).toEqual(res);
      const pending=(await storage())?.state.pending;
      if(pending)return pending;
    }
    throw Error("Expected actual damaging hit");
  };
  await prepareNextStrike();
  await expect(priv(gm.id,strikeCmd)).rejects.toThrow();await expect(priv(other.id,strikeCmd)).rejects.toThrow();
  await expect(store.executeGmSessionCommand(owner.id,camp.id,session.sessionId,await envelope(strikeCmd as never))).rejects.toThrow();
  let offer=await getOffer();
  const holdRun=await run();
  expect(holdRun.data.combat.privateSpellStorageDrainMarker).toBe(true);
  expect((await snap(other.id)).encounter?.combat.privateSpellStorageDrainMarker).toBeUndefined();
  await rejectCustody(()=>db.update(schema.gmEncounterRun).set({status:"finished"}).where(eq(schema.gmEncounterRun.id,holdRun.id)));
  await rejectCustody(()=>db.update(schema.gmSession).set({phase:"closed"}).where(eq(schema.gmSession.id,session.sessionId)));
  await rejectCustody(()=>db.update(schema.gmHero).set({status:"archived",archivedAt:new Date()}).where(eq(schema.gmHero.id,heroId)));
  await rejectCustody(()=>db.update(schema.gmMember).set({status:"revoked"}).where(and(eq(schema.gmMember.campaignId,camp.id),eq(schema.gmMember.userId,owner.id))));
  if(optIn){
    // These writes use the same tables as external participation/control
    // endpoints, which do not all enter the session command reducer.
    await rejectCustody(()=>db.update(schema.gmCampaign).set({settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,rollTimerMode:"narrative-no-deadline"}}).where(eq(schema.gmCampaign.id,camp.id)));
    await rejectCustody(()=>db.insert(schema.gmSessionParticipation).values({sessionId:session.sessionId,campaignId:camp.id,gmHeroId:heroId,ownerUserId:owner.id,mode:"absent_excluded",decidedByUserId:gm.id})
      .onConflictDoUpdate({target:[schema.gmSessionParticipation.sessionId,schema.gmSessionParticipation.gmHeroId],set:{mode:"absent_excluded"}}));
    await rejectCustody(()=>db.insert(schema.gmPcControlLease).values({id:randomUUID(),campaignId:camp.id,sessionId:session.sessionId,encounterRunId:holdRun.id,gmHeroId:heroId,combatantId:heroId,ownerUserId:owner.id,grantedByGmUserId:gm.id,
      controller:"gm_manual",reason:"synthetic blocked control",policyVersion:1,scopeKind:"single_turn",allowedActionKinds:["basic_attack"],allowedResourceKinds:["none"],
      startRound:holdRun.data.combat.round,startTurnIndex:holdRun.data.combat.turnIndex,expiresAt:new Date(Date.now()+60000)}));
    await rejectCustody(()=>db.insert(schema.gmCopilotCombatDelegation).values({id:randomUUID(),campaignId:camp.id,sessionId:session.sessionId,encounterRunId:holdRun.id,grantedByUserId:gm.id,
      allowedClientId:"synthetic-client",delegatedCombatantIds:[heroId],directiveJson:{},expiresAt:new Date(Date.now()+60000)}));

    expect(offer.deadlineAtMs).toBeTypeOf("number");
    await delay(Math.max(0,offer.deadlineAtMs!-Date.now()+30));
    // Emergency OFF may not strand authentic in-progress offers. Direct
    // commands are denied; snapshot timeout drains the already held offer.
    process.env.GM_SPELL_STORAGE_PILOT_ENABLED="false";process.env.GM_SPELL_STORAGE_TEST_PILOT_ENABLED="false";
    await expect(priv(owner.id,{type:"private_spell_storage_strike_decide",instanceId,hitId:offer.hitId,approve:true})).rejects.toThrow();
    expect(await store.expireGmSessionPendingRollsIfDue(other.id,camp.id,session.sessionId)).toBe(true);
    process.env.GM_SPELL_STORAGE_PILOT_ENABLED="true";process.env.GM_SPELL_STORAGE_TEST_PILOT_ENABLED="true";
    expect((await storage())?.state.charge).toEqual(saved?.state.charge);expect((await storage())?.state.pending).toBeNull();
    expect(await store.expireGmSessionPendingRollsIfDue(other.id,camp.id,session.sessionId)).toBe(false);
    offer=await getOffer();
  }
  const decision:PrivateSpellStorageCommand={type:"private_spell_storage_strike_decide",instanceId,hitId:offer.hitId,approve:false};
  const beforeDecline=(await run()).data.combat;
  await expect(send(gm.id,{type:"finish_encounter",outcome:"retreat",returnToScene:true})).rejects.toThrow();
  await expect(send(owner.id,{type:"combat_action",action:{type:"end-turn",actorId:heroId}})).rejects.toThrow();
  await expect(priv(gm.id,decision)).rejects.toThrow();await expect(priv(other.id,decision)).rejects.toThrow();
  await expect(priv(owner.id,{...decision,hitId:"wrong"})).rejects.toThrow();
  const declined=await envelope(decision),declineReceipt=await privSend(owner.id,declined);
  expect(await privSend(owner.id,declined)).toEqual(declineReceipt);
  expect((await storage())?.state.charge).toEqual(saved?.state.charge);expect((await storage())?.state.pending).toBeNull();
  expect((await run()).data.combat).toEqual({...beforeDecline,privateSpellStorageDrainMarker:undefined});
  const acceptedOffer=await getOffer(),accepted=await envelope<PrivateSpellStorageCommand>({type:"private_spell_storage_strike_decide",instanceId,hitId:acceptedOffer.hitId,approve:true});
  let accept=accepted;
  if(cl===12){
    const result=await privSend(owner.id,accepted);
    expect(await privSend(owner.id,accepted)).toEqual(result);
    const pending=(await run()).data.combat.interactiveRolls!.pending.find(r=>r.continuation.kind==="private-spell-storage-sr")!;
    expect(pending).toBeDefined();expect(pending.authorizedOwnerUserId).toBe(owner.id);expect(pending.bonus).toBe(12);
    expect((await storage())?.state.charge).toEqual(saved?.state.charge);expect((await storage())?.state.pending?.hitId).toBe(acceptedOffer.hitId);
    expect(JSON.stringify(await snap(other.id))).not.toContain(pending.id);
    expect((await snap(owner.id)).spellStoragePilot).toMatchObject({kind:"owner",hitId:acceptedOffer.hitId,rollId:pending.id});
    const rollCmd:PrivateSpellStorageCommand={type:"private_spell_storage_sr_roll",instanceId,hitId:acceptedOffer.hitId,rollId:pending.id};
    await expect(priv(gm.id,rollCmd)).rejects.toThrow();await expect(priv(other.id,rollCmd)).rejects.toThrow();
    await expect(send(owner.id,{type:"combat_action",action:{type:"resolve-roll",actorId:heroId,rollRequestId:pending.id}})).rejects.toThrow();
    await expect(priv(owner.id,{...rollCmd,rollId:"wrong"})).rejects.toThrow();
    await expect(priv(owner.id,{...decision,hitId:acceptedOffer.hitId})).rejects.toThrow();
    accept=await envelope(rollCmd);
    if(timeout){
      expect(pending.deadlineAtMs).not.toBeNull();
      await delay(Math.max(0,pending.deadlineAtMs!-Date.now()+30));
    }else expect(await store.expireGmSessionPendingRollsIfDue(other.id,camp.id,session.sessionId)).toBe(false);
  }
  const discharge=()=>timeout?store.expireGmSessionPendingRollsIfDue(other.id,camp.id,session.sessionId):privSend(owner.id,accept);
  const beforeCharge=await storage(),beforeDischarge=(await run()).data.combat,revisionBefore=(await snap()).revision;
  await db.execute(sql`create function qa_abort_discharge_commit() returns trigger language plpgsql as $$ begin if new.state->'charge' = 'null'::jsonb and old.state->'charge' <> 'null'::jsonb then raise exception 'synthetic discharge rollback'; end if; return new; end $$`);
  await db.execute(sql`create trigger qa_abort_discharge_commit before update on gm_weapon_spell_storage for each row execute function qa_abort_discharge_commit()`);
  try{await expect(discharge()).rejects.toThrow();}finally{
    await db.execute(sql`drop trigger qa_abort_discharge_commit on gm_weapon_spell_storage`);
    await db.execute(sql`drop function qa_abort_discharge_commit()`);
  }
  expect(await storage()).toEqual(beforeCharge);expect((await run()).data.combat).toEqual(beforeDischarge);expect((await snap()).revision).toBe(revisionBefore);
  const acceptReceipt=await discharge();
  if(timeout){expect(acceptReceipt).toBe(true);expect(await discharge()).toBe(false);}
  else expect(await discharge()).toEqual(acceptReceipt);
  await expect(privSend(owner.id,{...accept,idempotencyKey:randomUUID()})).rejects.toThrow();
  const settled=(await run()).data.combat,settledActor=settled.combatants.find(c=>c.id===heroId)!;
  expect((await storage())?.state.charge).toBeNull();expect((await storage())?.state.pending).toBeNull();
  const damage=settled.log.slice(beforeDischarge.log.length).find(e=>e.tag==="equipment-spell-storage-discharge");
  expect(damage?.dice).toHaveLength(cl===12?0:5);
  if(cl===12){const roll=settled.interactiveRolls?.recentResolved.find(r=>r.continuation.kind==="private-spell-storage-sr");expect(roll?.result?.passed).toBe(false);expect(roll?.result?.bonus).toBe(12);expect(roll?.resolutionSource).toBe(timeout?"timeout":"manual");}
  expect(settled.log.filter(e=>e.type==="hit")).toEqual(beforeDischarge.log.filter(e=>e.type==="hit"));
  expect(settledActor.preparedEntries).toEqual(beforeDischarge.combatants.find(c=>c.id===heroId)?.preparedEntries);
  expect(settled.combatants.find(c=>c.id===targetId)?.hp).toBe(beforeDischarge.combatants.find(c=>c.id===targetId)!.hp-damage!.dealt!);
  expect(await db.select().from(schema.character).where(eq(schema.character.id,global.id))).toEqual(globalBefore);
  // Once legitimately discharged, the custody guard no longer bars sale
  // or archival. The ordinary campaign FKs still retain command history.
  await send(gm.id,{type:"finish_encounter",outcome:"retreat",returnToScene:true});
  const spentHero=(await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,heroId)))[0]!;
  await db.update(schema.gmHero).set({build:{...spentHero.build,inventoryInstances:spentHero.build.inventoryInstances!.filter(i=>i.instanceId!==instanceId),weaponId:"club"}}).where(eq(schema.gmHero.id,heroId));
  expect((await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,heroId)))[0]!.build.inventoryInstances!.some(i=>i.instanceId===instanceId)).toBe(false);
  await db.delete(schema.gmWeaponSpellStorage).where(eq(schema.gmWeaponSpellStorage.id,beforeCustody!.id));
  expect(await storage()).toBeUndefined();
 },90_000);
});
