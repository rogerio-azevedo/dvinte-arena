/** C4D actual GM store test-only ingress, no browser/production activation. */
import {randomUUID} from "node:crypto";
import {eq} from "drizzle-orm";
import {beforeAll,afterAll,describe,it,expect} from "vitest";
import {DEFAULT_GM_CAMPAIGN_SETTINGS,type GmSessionCommand} from "@/lib/game/gm-campaign/types";
import {gmSessionCommandSchema} from "@/lib/game/gm-campaign/schemas";
import {isSnaMesaTestPilotEnabled} from "@/lib/game/gm-campaign/sna-pilot-contract";
import type {CharacterBuild} from "@/lib/rules/types";
import {currentActor} from "@/lib/rules/combat/engine";
const url=process.env.SNA_MESA_RUNTIME_QA_DATABASE_URL?.trim();
describe.skipIf(!url)("SNA C4D test-only real GM store cycle",()=>{
 let db:typeof import("@/lib/db/client").db,schema:typeof import("@/lib/db/schema"),auth:typeof import("@/lib/auth").auth,store:typeof import("./store");
 beforeAll(async()=>{
  if(!url||new URL(url).hostname!=="127.0.0.1"||new URL(url).pathname!=="/snaqa"||new URL(url).username!=="snaqa")throw Error("Use disposable snaqa loopback");
  process.env.DATABASE_URL=url;process.env.BETTER_AUTH_SECRET="qa-sna-c4d-disposable-only-2026-32char";process.env.GM_CAMPAIGN_ENABLED="true";
  process.env.SNA_MESA_TEST_PILOT_ENABLED="true";
  expect(isSnaMesaTestPilotEnabled()).toBe(true);
  expect(isSnaMesaTestPilotEnabled({NODE_ENV:"production",SNA_MESA_TEST_PILOT_ENABLED:"true"})).toBe(false);
  expect(isSnaMesaTestPilotEnabled({NODE_ENV:"development",SNA_MESA_TEST_PILOT_ENABLED:"true"})).toBe(false);
  expect(isSnaMesaTestPilotEnabled({NODE_ENV:"test"})).toBe(false);
  db=(await import("@/lib/db/client")).db;schema=await import("@/lib/db/schema");auth=(await import("@/lib/auth")).auth;store=await import("./store");
 });
 afterAll(()=>{delete process.env.SNA_MESA_TEST_PILOT_ENABLED;});
 async function user(name:string){return(await auth.api.signUpEmail({body:{email:randomUUID()+"@dvinte.local",password:"TesteSnaC4d2026!",name}})).user;}
 async function fixture(){
  const gm=await user("QA GM"),owner=await user("QA druid"),third=await user("QA third");
  const id=randomUUID(),spell="summon-natures-ally-i";
  const build:CharacterBuild={id,ownerId:owner.id,name:"QA druid",raceId:"human",classId:"druid",level:2,alignment:"N",deityId:"cause",
   baseScores:{str:10,dex:12,con:14,int:10,wis:18,cha:10},skillRanks:{concentration:4},feats:[],weaponId:"quarterstaff",armorId:null,shieldId:null,
   spells:[spell,spell],xp:1000,grimoire:{revision:1,preparedSpells:{"1":[spell,spell]}},inventoryInstances:[{instanceId:randomUUID(),itemId:"holly-and-mistletoe",quantity:1,identified:true,origin:"starting",rulesVersion:"srd-3.5-v1"}]};
  await db.insert(schema.character).values({id,ownerId:owner.id,name:build.name,raceId:build.raceId,classId:build.classId,level:build.level,xp:build.xp,build});
  const globalBefore=await db.select().from(schema.character).where(eq(schema.character.id,id));
  const camp=await store.createGmCampaign(gm.id,{title:"QA SNA runtime",description:"Disposable",alias:"GM",settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,rollTimerMode:"narrative-no-deadline",aooTimerSeconds:null}});
  await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
  const inv=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:3});
  const member=await store.acceptGmInvite(owner.id,"Druid",inv.token,{alias:"Druid",characterId:id});
  const heroId=member.heroId!;
  const enc=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:"QA flat",objective:"test",publicDescription:"",mapPresetId:"blank:grid",mapRef:{kind:"blank",mode:"grid",width:12,height:10},aiDifficulty:"adventurer",
   units:[{unitId:"qa-sna-foe",label:"QA wolf",source:{kind:"srd",templateId:"wolf"},team:"monsters",position:{x:6,y:4},control:"manual"}],partySpawns:[{x:2,y:4}]});
  const pub=await store.publishGmEncounter(gm.id,camp.id,enc.id);
  const session=await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"});
  const snap=()=>store.readGmSessionSnapshot(gm.id,camp.id,session.sessionId);
  const exec=async(uid:string,command:GmSessionCommand,rev?:number,key=randomUUID())=>store.executeGmSessionCommand(uid,camp.id,session.sessionId,{expectedRevision:rev??(await snap()).revision,idempotencyKey:key,command});
  await exec(gm.id,{type:"start_encounter",revisionId:pub.revisionId,seed:2026});
  const resolve=async()=>{
   for(const req of(await snap()).encounter!.combat.interactiveRolls?.pending??[])await exec(req.authorizedOwnerUserId??gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}});
  };
  await resolve();await exec(gm.id,{type:"vision_configure",enabled:false,mode:"off",ambientLight:"bright"});
  const runId=(await snap()).encounter!.runId!,load=async()=>(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.id,runId)))[0]!;
  const row=await load(),entries=row.data.snaHost?.origins[0]?.entries;
  expect(entries).toHaveLength(2);
  if(currentActor(row.data.combat).id!==heroId)await exec(gm.id,{type:"combat_action",action:{type:"end-turn",actorId:currentActor(row.data.combat).id}});
  expect(currentActor((await load()).data.combat).id).toBe(heroId);
  const facts={type:"gm_set_sna_scene_facts",facts:{allowWolfPilot:true,terrain:"verified-dry-flat-ground",natureDevotionActorIds:[]}} as const;
  const start={type:"sna_cast_prepared",preparedEntryId:entries![1]!.entryId} as const;
  const hero=async()=>(await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,heroId)))[0]!;
  const end=async()=>{const a=currentActor((await load()).data.combat);return exec(a.ownerId??gm.id,{type:"combat_action",action:{type:"end-turn",actorId:a.id}});};
  const step=()=>exec(gm.id,{type:"sna_host_step"});
  return{gm,owner,third,id,globalBefore,camp,heroId,session,snap,exec,load,entries:entries!,facts:{...facts,facts:{...facts.facts,natureDevotionActorIds:[]}},start,hero,end,step,resolve,runId};
 }
 it("explicit GM opt-in, exact owner start with CAS/replay, real anchor and wolf attack/action/expiry, no extra initiative or global",async()=>{
  const q=await fixture(),initial=await q.load();
  expect(gmSessionCommandSchema.safeParse(q.start).success).toBe(true);
  expect(gmSessionCommandSchema.safeParse({...q.start,actorId:q.heroId}).success).toBe(false);
  await expect(q.exec(q.owner.id,q.start)).rejects.toThrow(/indisponível/);
  await expect(q.exec(q.owner.id,q.facts)).rejects.toThrow(/Apenas o mestre/);
  await expect(q.exec(q.third.id,q.facts)).rejects.toBeTruthy();
  const gmBefore=await q.snap();expect(gmBefore.viewerRole==="gm"&&gmBefore.snaPilot?.canEnable).toBe(true);
  await q.exec(q.gm.id,q.facts);
  const offered=await store.readGmSessionSnapshot(q.owner.id,q.camp.id,q.session.sessionId);
  expect(offered.viewerRole==="player"&&offered.snaPilot?.entries.map(e=>e.preparedEntryId)).toEqual(q.entries.map(e=>e.entryId));
  await expect(q.exec(q.gm.id,q.start)).rejects.toThrow(/indisponível/);
  const rev=(await q.snap()).revision,keys=[randomUUID(),randomUUID()];
  const race=await Promise.allSettled(keys.map(key=>q.exec(q.owner.id,q.start,rev,key)));
  expect(race.filter(x=>x.status==="fulfilled")).toHaveLength(1);expect(race.filter(x=>x.status==="rejected")).toHaveLength(1);
  const winner=race.findIndex(x=>x.status==="fulfilled"),receipt=race[winner] as PromiseFulfilledResult<unknown>;
  expect(await q.exec(q.owner.id,q.start,rev,keys[winner]!)).toEqual(receipt.value);
  expect((await q.snap()).revision).toBe(rev+1);
  await expect(q.exec(q.owner.id,{...q.start,preparedEntryId:q.entries[0]!.entryId},rev)).rejects.toThrow(/atualizada/);
  expect((await q.hero()).vitals.spentPreparedEntryIds).toEqual([q.start.preparedEntryId]);
  const startRound=(await q.load()).data.combat.round;
  await q.end();await q.end();
  expect((await q.load()).data.combat.round).toBe(startRound+1);
  const completion={type:"sna_complete_wolf",cell:{x:5,y:4}} as const;
  const placement=await store.readGmSessionSnapshot(q.owner.id,q.camp.id,q.session.sessionId);
  expect(placement.viewerRole==="player"&&placement.snaPilot?.stage).toBe("placement");
  expect(placement.viewerRole==="player"&&placement.snaPilot?.placements).toContainEqual(completion.cell);
  expect(placement.encounter?.summonManagedTurn).toBe(true);
  expect(placement.encounter?.legalActions).toEqual([]);
  await expect(q.exec(q.gm.id,completion)).rejects.toThrow(/indisponível/);
  await expect(q.exec(q.third.id,completion)).rejects.toBeTruthy();
  await q.exec(q.owner.id,completion);
  let current=await q.load();expect(current.data.combat.combatants.filter(c=>c.temporarySummon)).toHaveLength(1);
  expect(current.data.combat.initiative).toEqual(initial.data.combat.initiative);
  const wolf=current.data.combat.combatants.find(c=>c.temporarySummon)!;
  await q.step();
  const wolfGm=await q.snap(),wolfOwner=await store.readGmSessionSnapshot(q.owner.id,q.camp.id,q.session.sessionId),wolfAsPlayer=await store.readGmSessionSnapshot(q.gm.id,q.camp.id,q.session.sessionId,{viewAsPlayer:true,asHeroId:q.heroId});
  for(const view of [wolfGm,wolfOwner,wolfAsPlayer]){
   expect(view.encounter?.displayCurrentActorId).toBe(wolf.id);expect(view.encounter?.summonManagedTurn).toBe(true);
   expect(view.encounter?.combat.initiative.map(e=>e.id)).not.toContain(wolf.id);
   expect(view.encounter?.legalActions).toEqual([]);
   expect(JSON.stringify(view)).not.toContain("temporarySummonsHost");
   expect(JSON.stringify(view)).not.toContain("snaHost");
  }
  expect(wolfAsPlayer.viewerRole==="player"&&wolfAsPlayer.snaPilot).toBeUndefined();
  // Invalid restricted scene is never an offer or display oracle. Test-only
  // synthetic host corruption, then restore exact row before real combat.
  const publicRow=await q.load(),hidden=structuredClone(publicRow.data);
  hidden.combat.combatants.find(c=>c.id===wolf.id)!.activeEffects=[{id:"secret",effectSpecId:"spell:invisibility",appliedRound:hidden.combat.round,remainingRounds:2,conditions:[]}];
  await db.update(schema.gmEncounterRun).set({data:hidden}).where(eq(schema.gmEncounterRun.id,q.runId));
  const concealed=await store.readGmSessionSnapshot(q.owner.id,q.camp.id,q.session.sessionId);
  expect(concealed.encounter?.displayCurrentActorId).toBeUndefined();
  expect(concealed.viewerRole==="player"&&concealed.snaPilot?.stage).toBe("manual");
  expect(concealed.encounter?.combat.combatants.some(c=>c.id===wolf.id)).toBe(false);
  expect(JSON.stringify(concealed)).not.toContain(wolf.id);
  await db.update(schema.gmEncounterRun).set({data:publicRow.data}).where(eq(schema.gmEncounterRun.id,q.runId));
  expect(wolf.ownerId).toBeUndefined();expect(wolf.companionMeta).toBeUndefined();
  for(let n=0;n<20;n++){
   current=await q.load();const state=current.data.combat,p=state.interactiveRolls?.pending??[];
   if(p.length){await q.resolve();continue;}
   if(state.pendingAoo){const a=state.combatants.find(c=>c.id===state.pendingAoo!.reactorId)!;await q.exec(a.ownerId??q.gm.id,{type:"combat_action",action:{type:"decline-aoo",actorId:a.id}});continue;}
   const ledger=state.temporarySummonsHost!,actor=currentActor(state);
   if(!ledger.enginePilot)break;
   if(ledger.enginePilot.pendingBoundary||actor.temporarySummon||!ledger.occurrences[ledger.enginePilot.occurrenceId]?.activeActorIds.length){await q.step();continue;}
   await q.end();
  }
  current=await q.load();
  expect(current.data.combat.log.some(e=>e.actorId===wolf.id&&["attack","miss","hit","damage"].includes(e.type))).toBe(true);
  expect(current.data.combat.combatants.some(c=>c.temporarySummon)).toBe(false);
  expect(current.data.combat.temporarySummonsHost?.enginePilot).toBeUndefined();
  expect(current.data.combat.initiative).toEqual(initial.data.combat.initiative);
  expect((await q.hero()).vitals.spentPreparedEntryIds).toEqual([q.start.preparedEntryId]);
  expect((await q.hero()).build.xp).toBe(q.globalBefore[0]!.build.xp);
  expect(await db.select().from(schema.character).where(eq(schema.character.id,q.id))).toEqual(q.globalBefore);
  const snapshot=await q.snap(),player=await store.readGmSessionSnapshot(q.owner.id,q.camp.id,q.session.sessionId);
  for(const v of [snapshot,player]){expect(JSON.stringify(v)).not.toContain("temporarySummonsHost");expect(JSON.stringify(v)).not.toContain("snaHost");}
 });
 it("owner revoked during casting, GM explicit abandon/no refund, terminal release and close; no hidden source or extra roll",async()=>{
  const q=await fixture();await q.exec(q.gm.id,q.facts);await q.exec(q.owner.id,q.start);
  const before=await q.load();
  await store.revokeGmMember(q.gm.id,q.camp.id,q.owner.id);
  await expect(q.exec(q.owner.id,{type:"sna_complete_wolf",cell:{x:5,y:4}})).rejects.toBeTruthy();
  await q.exec(q.gm.id,{type:"sna_gm_abandon_cast"});await q.step();await q.step();await q.step();
  const after=await q.load();expect(after.data.combat.temporarySummonsHost?.enginePilot).toBeUndefined();
  expect(after.data.combat.rngState).toBe(before.data.combat.rngState);expect(after.data.combat.initiative).toEqual(before.data.combat.initiative);
  expect(after.data.combat.combatants.find(c=>c.id===q.heroId)?.preparedEntries?.filter(e=>e.spent).map(e=>e.entryId)).toEqual([q.start.preparedEntryId]);
  await q.exec(q.gm.id,{type:"close_session"});
  expect((await q.snap()).phase).toBe("closed");
 });
 it("close session during legal casting atomically releases host ledger, preserves custom/slot/RNG",async()=>{
  const q=await fixture();await q.exec(q.gm.id,q.facts);await q.exec(q.owner.id,q.start);
  const before=await q.load();await q.exec(q.gm.id,{type:"close_session"});
  const row=await q.load();expect(row.status).toBe("finished");expect(row.data.outcome).toBe("custom");
  expect(row.data.combat.status).toBe("active");expect(row.data.combat.temporarySummonsHost?.enginePilot).toBeUndefined();
  expect(row.data.combat.rngState).toBe(before.data.combat.rngState);expect(row.data.combat.initiative).toEqual(before.data.combat.initiative);
  expect((await q.hero()).vitals.spentPreparedEntryIds).toEqual([q.start.preparedEntryId]);expect((await q.snap()).phase).toBe("closed");
 });
 it("pause then close session with active wolf atomically despawns without fake outcome, extra roll or refund",async()=>{
  const q=await fixture();await q.exec(q.gm.id,q.facts);await q.exec(q.owner.id,q.start);await q.end();await q.end();
  await q.exec(q.owner.id,{type:"sna_complete_wolf",cell:{x:5,y:4}});await q.step();
  const before=await q.load();expect(currentActor(before.data.combat).temporarySummon).toBeDefined();
  await q.exec(q.gm.id,{type:"pause_session"});expect((await q.snap()).phase).toBe("paused");
  await q.exec(q.gm.id,{type:"close_session"});
  const row=await q.load();expect(row.status).toBe("finished");expect(row.data.outcome).toBe("custom");
  expect(row.data.combat.combatants.some(c=>c.temporarySummon)).toBe(false);
  expect(row.data.combat.temporarySummonsHost?.enginePilot).toBeUndefined();expect(row.data.combat.rngState).toBe(before.data.combat.rngState);
  expect(row.data.combat.initiative).toEqual(before.data.combat.initiative);expect((await q.hero()).vitals.spentPreparedEntryIds).toEqual([q.start.preparedEntryId]);
  expect((await q.snap()).phase).toBe("closed");
 });

});
