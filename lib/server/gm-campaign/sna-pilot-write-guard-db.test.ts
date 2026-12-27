/** Disposable PG only. Persistence/projection and fail-closed guards, NOT a
 * registered player pilot. Policy fact fixture is test-host injected. */
import {randomUUID} from "node:crypto";
import {eq} from "drizzle-orm";
import {beforeAll,describe,it,expect} from "vitest";
import {DEFAULT_GM_CAMPAIGN_SETTINGS} from "@/lib/game/gm-campaign/types";
import {DEFAULT_GM_CAMPAIGN_ABSENCE_POLICY} from "@/lib/game/gm-campaign/pc-control";
import {artifactDefinitionCreateSchema} from "@/lib/game/gm-campaign/artifacts";
import {delegationDirectiveSchema} from "@/lib/game/gm-copilot/delegation";
import {gmSessionCommandSchema} from "@/lib/game/gm-campaign/schemas";
import type {CharacterBuild} from "@/lib/rules/types";
import {isSnaMesaWritePolicyLocked,SNA_MESA_POLICY_UNAVAILABLE} from "./sna-pilot-write-guard";
import {authorSnaMesaFacts} from "./sna-host-pilot";
const url=process.env.SNA_MESA_GUARD_QA_DATABASE_URL?.trim();
describe.skipIf(!url)("SNA C4C prep — private capture/projections and no ingress",()=>{
 let db:typeof import("@/lib/db/client").db,schema:typeof import("@/lib/db/schema"),auth:typeof import("@/lib/auth").auth,store:typeof import("./store");
 beforeAll(async()=>{
  if(!url||new URL(url).hostname!=="127.0.0.1"||new URL(url).pathname!=="/snaqa"||new URL(url).username!=="snaqa")throw Error("Use disposable snaqa loopback");
  delete process.env.SNA_MESA_TEST_PILOT_ENABLED;
  process.env.DATABASE_URL=url;process.env.BETTER_AUTH_SECRET="qa-sna-c4c-disposable-only-2026-32char";
  process.env.GM_CAMPAIGN_ENABLED="true";process.env.GM_ARTIFACTS_ENABLED="true";process.env.GM_PC_TEMPORARY_CONTROL_ENABLED="true";
  process.env.MCP_ENABLED="true";process.env.MCP_LIVE_SESSION_ENABLED="true";process.env.MCP_DELEGATED_COMBAT_ENABLED="true";process.env.MCP_PILOT_ALLOWLIST="";
  db=(await import("@/lib/db/client")).db;schema=await import("@/lib/db/schema");auth=(await import("@/lib/auth")).auth;store=await import("./store");
 });
 async function user(name:string){return(await auth.api.signUpEmail({body:{email:randomUUID()+"@dvinte.local",password:"TesteSnaC4c2026!",name}})).user;}
 it("real encounter captures exact Druid source privately, owner and GM DTO never leak it, forged commands unregistered; synthetic opt-in uniformly refuses alternate writes",async()=>{
  const gm=await user("QA GM"),player=await user("QA druid"),other=await user("QA third");
  const id=randomUUID(),spell="summon-natures-ally-i",focusId="focus-"+randomUUID();
  const build:CharacterBuild={id,ownerId:player.id,name:"QA druid",raceId:"human",classId:"druid",level:2,alignment:"N",deityId:"cause",
   baseScores:{str:10,dex:12,con:14,int:10,wis:18,cha:10},skillRanks:{concentration:4},feats:[],weaponId:"quarterstaff",armorId:null,shieldId:null,
   spells:[spell],xp:1000,grimoire:{revision:1,preparedSpells:{"1":[spell]}},inventoryInstances:[{instanceId:focusId,itemId:"holly-and-mistletoe",quantity:1,identified:true,origin:"starting",rulesVersion:"srd-3.5-v1"}]};
  await db.insert(schema.character).values({id,ownerId:player.id,name:build.name,raceId:build.raceId,classId:build.classId,level:build.level,xp:build.xp,build});
  const globalBefore=await db.select().from(schema.character).where(eq(schema.character.id,id));
  const camp=await store.createGmCampaign(gm.id,{title:"QA SNA",description:"Disposable",alias:"GM",settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,rollTimerMode:"narrative-no-deadline",aooTimerSeconds:null,absenceControlPolicy:{...DEFAULT_GM_CAMPAIGN_ABSENCE_POLICY,allowTemporaryControl:true}}});
  await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
  const inv=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:3});
  const member=await store.acceptGmInvite(player.id,"Druid",inv.token,{alias:"Druid",characterId:id});
  const heroId=member.heroId!;
  const enc=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:"QA flat",objective:"test",publicDescription:"",mapPresetId:"blank:grid",mapRef:{kind:"blank",mode:"grid",width:12,height:10},aiDifficulty:"adventurer",
   units:[{unitId:"qa-sna-foe",label:"QA wolf",source:{kind:"srd",templateId:"wolf"},team:"monsters",position:{x:9,y:7},control:"manual"}],partySpawns:[{x:2,y:4}]});
  const pub=await store.publishGmEncounter(gm.id,camp.id,enc.id);
  const session=await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"});
  const snap=()=>store.readGmSessionSnapshot(gm.id,camp.id,session.sessionId);
  const exec=async(uid:string,command:Parameters<typeof store.executeGmSessionCommand>[3]["command"],rev?:number)=>store.executeGmSessionCommand(uid,camp.id,session.sessionId,{expectedRevision:rev??(await snap()).revision,idempotencyKey:randomUUID(),command});
  await exec(gm.id,{type:"start_encounter",revisionId:pub.revisionId,seed:2026});
  for(const req of(await snap()).encounter!.combat.interactiveRolls?.pending??[])await exec(req.authorizedOwnerUserId??gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}});
  const before=await snap(),runId=before.encounter!.runId!,load=async()=>(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.id,runId)))[0]!;
  const row=await load(),origin=row.data.snaHost?.origins.find(o=>o.actorId===heroId);
  expect(origin).toBeDefined();expect(origin!.entries).toHaveLength(1);
  expect(origin!.entries[0]).toMatchObject({spellId:spell,circle:1,progressionId:"druid",domainRestricted:false});
  expect(isSnaMesaWritePolicyLocked(row.data)).toBe(false);
  const playerView=await store.readGmSessionSnapshot(player.id,camp.id,session.sessionId);
  for(const view of [before,playerView,await store.readGmSessionSnapshot(gm.id,camp.id,session.sessionId,{viewAsPlayer:true,asHeroId:heroId})]){
   expect(JSON.stringify(view)).not.toContain("snaHost");
   expect(JSON.stringify(view)).not.toContain(origin!.buildHash);
   expect(JSON.stringify(view)).not.toContain(origin!.focusHash);
  }
  expect(gmSessionCommandSchema.safeParse({type:"sna_cast_prepared",preparedEntryId:origin!.entries[0]!.entryId}).success).toBe(false);
  expect(gmSessionCommandSchema.safeParse({type:"gm_set_sna_scene_facts",facts:{allowWolfPilot:true}}).success).toBe(false);
  expect(before.encounter!.combat.combatants.find(c=>c.id===heroId)?.preparedEntries?.find(e=>e.spellId===spell)?.executable).toBe(false);
  // Test host opt-in fixture (not a user command). Ensure a public bright flat
  // map for the pure facts author. No change to any real database.
  const fixture=structuredClone(row.data);
  fixture.vision!.enabled=false;fixture.vision!.mode="off";fixture.vision!.ambientLight="bright";
  fixture.vision!.lightSources=[];fixture.vision!.gmOverride={forcedHidden:[],forcedVisible:[]};fixture.vision!.stealthedUnits={};
  const identity={campaignId:camp.id,sessionId:session.sessionId,runId,revision:before.revision};
  fixture.snaHost=authorSnaMesaFacts(fixture,fixture.snaHost,identity,{userId:gm.id,role:"gm",activeMember:true,verifiedCampaignAccess:true,hasActiveDelegatedLease:false,activeDelegation:false},{allowWolfPilot:true,terrain:"verified-dry-flat-ground",natureDevotionActorIds:[]})!;
  expect(fixture.snaHost).toBeTruthy();expect(isSnaMesaWritePolicyLocked(fixture)).toBe(true);
  await db.update(schema.gmEncounterRun).set({data:fixture}).where(eq(schema.gmEncounterRun.id,runId));
  const stored=await load();
  await expect(exec(gm.id,{type:"session_set_music",musicMutedForAll:true},before.revision)).rejects.toThrow(SNA_MESA_POLICY_UNAVAILABLE);
  await expect(exec(player.id,{type:"combat_action",action:{type:"end-turn",actorId:heroId}},before.revision)).rejects.toThrow(SNA_MESA_POLICY_UNAVAILABLE);
  await expect(exec(other.id,{type:"session_set_music",musicMutedForAll:true},before.revision)).rejects.toBeTruthy();
  await expect(store.updateGmCampaign(gm.id,camp.id,{settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,rollTimerMode:"timed-10s"}})).rejects.toThrow(SNA_MESA_POLICY_UNAVAILABLE);
  expect(await store.expireGmSessionPendingRollsIfDue(player.id,camp.id,session.sessionId)).toBe(false);
  const artifacts=await import("./artifacts-store"),leases=await import("./pc-control-store"),delegation=await import("@/lib/server/gm-copilot/session-delegation");
  await expect(artifacts.createCampaignArtifactDefinition(gm.id,camp.id,artifactDefinitionCreateSchema.parse({name:"QA guarded relíquia"}))).rejects.toThrow(SNA_MESA_POLICY_UNAVAILABLE);
  await expect(leases.createPcControlLeaseAsGm({gmUserId:gm.id,campaignId:camp.id,sessionId:session.sessionId,
   rawInput:{combatantId:heroId,controller:"gm_manual",reason:"QA protegido",expectedRevision:before.revision,idempotencyKey:randomUUID()}})).rejects.toThrow(SNA_MESA_POLICY_UNAVAILABLE);
  await expect(delegation.createOrUpdateDelegationAsGm({userId:gm.id,email:gm.email,campaignId:camp.id,sessionId:session.sessionId,
   allowedClientId:"qa-client",delegatedCombatantIds:["qa-sna-foe"],directive:delegationDirectiveSchema.parse({globalGoal:"QA protegido"})})).rejects.toThrow(SNA_MESA_POLICY_UNAVAILABLE);
  expect(await load()).toEqual(stored);expect((await snap()).revision).toBe(before.revision);
  expect(await db.select().from(schema.character).where(eq(schema.character.id,id))).toEqual(globalBefore);
  expect(JSON.stringify(await snap())).not.toContain(fixture.snaHost!.facts!.factsFingerprint);
 });
});
