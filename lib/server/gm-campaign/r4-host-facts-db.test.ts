import {randomUUID} from "node:crypto";
import {eq} from "drizzle-orm";
import {beforeAll,describe,it,expect} from "vitest";
import {DEFAULT_GM_CAMPAIGN_SETTINGS} from "@/lib/game/gm-campaign/types";
import {gmSessionCommandSchema} from "@/lib/game/gm-campaign/schemas";
import type {CharacterBuild} from "@/lib/rules/types";
import type {R4GmFactsInput} from "@/lib/rules/spells/r4-scene-facts";
import {resolveR4PersistedFacts,verifyR4CapturedOrigin} from "./r4-host-facts";
const url=process.env.R4_HOST_FACTS_QA_DATABASE_URL?.trim();
describe.skipIf(!url)("R4 optional private fact records — disposable GM store",()=>{
 let db:typeof import("@/lib/db/client").db,schema:typeof import("@/lib/db/schema");
 let auth:typeof import("@/lib/auth").auth,store:typeof import("./store");
 beforeAll(async()=>{
  if(!url||!["127.0.0.1","localhost","::1"].includes(new URL(url).hostname))throw Error("Use a disposable loopback database");
  process.env.DATABASE_URL=url;process.env.BETTER_AUTH_SECRET="qa-r4-host-facts-local-only-2026-32ch";process.env.GM_CAMPAIGN_ENABLED="true";
  db=(await import("@/lib/db/client")).db;schema=await import("@/lib/db/schema");auth=(await import("@/lib/auth")).auth;store=await import("./store");
 });
 async function user(name:string){return (await auth.api.signUpEmail({body:{email:`${randomUUID()}@dvinte.local`,password:"TesteR4Facts2026!",name}})).user;}
 it("GM only, strict payload, CAS/replay, private persistence + stale invalidation, exact local captured entry, no runtime or sheet change",async()=>{
  const gm=await user("QA GM"),player=await user("QA player"),other=await user("QA other");
  const id=randomUUID(),build:CharacterBuild={id,ownerId:player.id,name:"QA cleric",raceId:"human",classId:"cleric",level:15,alignment:"LN",deityId:"cause",domains:["domain:law","domain:strength"],baseScores:{str:10,dex:10,con:12,int:10,wis:20,cha:12},skillRanks:{concentration:15},feats:["spell-penetration"],weaponId:"mace",armorId:null,shieldId:null,spells:[],xp:105000,grimoire:{preparedSpells:{"7":["dictum"]},domainPreparedSpells:{"7":"dictum"},revision:1}};
  await db.insert(schema.character).values({id,ownerId:player.id,name:build.name,raceId:build.raceId,classId:build.classId,level:build.level,xp:build.xp,build});
  const globalBefore=await db.select().from(schema.character).where(eq(schema.character.id,id));
  const camp=await store.createGmCampaign(gm.id,{title:"QA R4 facts",description:"Disposable",alias:"GM",settings:DEFAULT_GM_CAMPAIGN_SETTINGS});
  await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
  const inv=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:3});
  const member=await store.acceptGmInvite(player.id,"Player",inv.token,{alias:"Player",characterId:id});
  const heroId=member.heroId!;
  const enc=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:"QA planar explicit",objective:"test",publicDescription:"",mapPresetId:"blank:grid",mapRef:{kind:"blank",mode:"grid",width:12,height:10},aiDifficulty:"adventurer",
    units:[{unitId:"qa-r4-foe",label:"QA wolf",source:{kind:"srd",templateId:"wolf"},team:"monsters",position:{x:9,y:7},control:"manual"}],partySpawns:[{x:2,y:4}]});
  const published=await store.publishGmEncounter(gm.id,camp.id,enc.id);
  const session=await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"});
  const snap=()=>store.readGmSessionSnapshot(gm.id,camp.id,session.sessionId);
  const exec=async(uid:string,command:Parameters<typeof store.executeGmSessionCommand>[3]["command"],rev?:number,key:string=randomUUID())=>store.executeGmSessionCommand(uid,camp.id,session.sessionId,{expectedRevision:rev??(await snap()).revision,idempotencyKey:key,command});
  await exec(gm.id,{type:"start_encounter",revisionId:published.revisionId,seed:2026});
  for(const req of (await snap()).encounter!.combat.interactiveRolls?.pending??[]){
    await exec(req.authorizedOwnerUserId??gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}});
  }
  const before=await snap(),runId=before.encounter!.runId!;
  const load=async()=>(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.id,runId)))[0]!;
  const runBefore=await load();
  const identity={campaignId:camp.id,sessionId:session.sessionId,runId,revision:before.revision};
  expect(resolveR4PersistedFacts(runBefore.data,identity,heroId)).toMatchObject({kind:"manual"});
  const sources=runBefore.data.r4CapturedOrigins?.find(s=>s.actorId===heroId);
  expect(sources?.entries).toHaveLength(2);
  expect(sources?.entries.find(e=>e.domainRestricted)).toMatchObject({exactDomainId:"domain:law"});
  const [hero]=await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,heroId));
  const local={heroId,userId:player.id,alias:"Player",build:hero!.build,vitals:hero!.vitals};
  expect(verifyR4CapturedOrigin(runBefore.data,local,sources!.entries[0]!.entryId,identity)?.entry.spellId).toBe("dictum");
  expect(verifyR4CapturedOrigin(runBefore.data,{...local,build:{...local.build,domains:["domain:strength"]}},sources!.entries[0]!.entryId,identity)).toBeNull();

  const immunities={immuneToSonic:false,immuneToDeafness:false,immuneToSlow:false,immuneToBlindness:false,immuneToDaze:false,immuneToWeakened:false,immuneToStun:false,immuneToParalysis:false,immuneToMindAffecting:false,immuneToConfusion:false,immuneToBanishment:false,immuneToInstantKill:false,hasStrengthScore:true,mindless:false,sightless:false};
  const privatePlane="qa-private-planar-fact-"+randomUUID();
  const facts:R4GmFactsInput={currentPlaneId:privatePlane,currentPlaneIsTransitive:false,actors:runBefore.data.combat.combatants.map(c=>({actorId:c.id,
    creatureType:c.id===heroId?"humanoid":"animal",intrinsicImmunities:immunities,alignment:c.alignment??"N",hitDiceCount:c.hitDiceCount??2,
    homePlaneId:privatePlane,isExtraplanar:false,canHearNaturally:true,canSpeakNaturally:c.kind==="pc",subtypes:[]}))};
  const cmd={type:"gm_set_r4_scene_facts",facts} as const;
  expect(gmSessionCommandSchema.safeParse(cmd).success).toBe(true);
  expect(gmSessionCommandSchema.safeParse({...cmd,facts:{...facts,currentRevision:0}}).success).toBe(false);
  expect(gmSessionCommandSchema.safeParse({...cmd,facts:{...facts,actors:[{...facts.actors[0]!,binding:{kind:"gm-unit",unitSourceId:"forged"}}]}}).success).toBe(false);
  await expect(exec(player.id,cmd,before.revision)).rejects.toThrow(/Apenas o mestre/);
  await expect(exec(other.id,cmd,before.revision)).rejects.toBeTruthy();
  await expect(exec(gm.id,{...cmd,facts:{...facts,actors:facts.actors.slice(0,1)}},before.revision)).rejects.toThrow(/incompletos/);
  await expect(exec(gm.id,{...cmd,facts:{...facts,actors:facts.actors.map(a=>a.actorId===heroId?{...a,hitDiceCount:a.hitDiceCount+1}:a)}},before.revision)).rejects.toThrow(/incompletos/);
  expect((await snap()).revision).toBe(before.revision);
  const key="qa-r4-write-"+randomUUID();
  const receipt=await exec(gm.id,cmd,before.revision,key);
  expect(await exec(gm.id,cmd,before.revision,key)).toEqual(receipt);
  expect((await snap()).revision).toBe(before.revision+1);
  const after=await load(),nowIdentity={...identity,revision:before.revision+1};
  expect(after.data.combat).toEqual(runBefore.data.combat);
  expect(after.data.r4HostFacts).toMatchObject({authoredByGmUserId:gm.id,record:{currentPlaneId:privatePlane,currentRevision:nowIdentity.revision}});
  expect(resolveR4PersistedFacts(after.data,nowIdentity,heroId)).toMatchObject({kind:"verified",executable:false});
  expect(resolveR4PersistedFacts(after.data,identity,heroId)).toMatchObject({kind:"manual"});
  expect(resolveR4PersistedFacts(after.data,{...nowIdentity,runId:"wrong"},heroId)).toMatchObject({kind:"manual"});
  const tampered=structuredClone(after.data);tampered.r4HostFacts!.record.currentPlaneId="tampered";
  expect(resolveR4PersistedFacts(tampered,nowIdentity,heroId)).toMatchObject({kind:"manual",reason:"private-host-facts-digest-mismatch"});
  expect(verifyR4CapturedOrigin(runBefore.data,local,sources!.entries[0]!.entryId,{...identity,runId:"other"})).toBeNull();
  const changed=structuredClone(after.data);changed.combat.combatants[0]!.hitDiceCount=99;
  expect(resolveR4PersistedFacts(changed,nowIdentity,heroId)).toMatchObject({kind:"manual"});
  const playerView=await store.readGmSessionSnapshot(player.id,camp.id,session.sessionId);
  const gmView=await snap();
  expect(JSON.stringify(playerView)).not.toContain(privatePlane);
  expect(JSON.stringify(playerView)).not.toContain("r4HostFacts");
  expect(JSON.stringify(playerView)).not.toContain("Fatos da cena adjudicados");
  expect(JSON.stringify(gmView)).not.toContain(privatePlane);
  expect(gmView.events.some(e=>e.visibility==="gm-secret"&&e.summary.includes("Fatos da cena adjudicados"))).toBe(true);
  expect(gmView.encounter?.combat.combatants.find(c=>c.id===heroId)?.preparedEntries?.filter(e=>e.spellId==="dictum").every(e=>!e.spent&&!e.executable)).toBe(true);
  await expect(exec(gm.id,cmd,before.revision)).rejects.toThrow(/atualizada/);
  const simultaneous=await Promise.allSettled([exec(gm.id,cmd,nowIdentity.revision),exec(gm.id,cmd,nowIdentity.revision)]);
  expect(simultaneous.filter(x=>x.status==="fulfilled")).toHaveLength(1);
  expect(simultaneous.filter(x=>x.status==="rejected")).toHaveLength(1);
  // A legitimate revision-changing command invalidates previous facts, even if
  // the record is retained for audit and combat state itself did not change.
  await exec(gm.id,{type:"session_set_music",musicMutedForAll:true});
  const current=await snap();
  expect(resolveR4PersistedFacts((await load()).data,{...identity,revision:current.revision},heroId)).toMatchObject({kind:"manual"});
  expect(await db.select().from(schema.character).where(eq(schema.character.id,id))).toEqual(globalBefore);
 });
 it("captures all 4 divine words, persists per-word allowedWordIds under SHA-256 and rejects unauthorized/tampered opt-in",async()=>{
  const gm=await user("QA GM family"),player=await user("QA player family");
  const id=randomUUID(),build:CharacterBuild={id,ownerId:player.id,name:"QA family cleric",raceId:"human",classId:"cleric",level:17,alignment:"N",deityId:"cause",domains:["domain:strength","domain:healing"],baseScores:{str:10,dex:10,con:12,int:10,wis:24,cha:12},skillRanks:{concentration:17},feats:[],weaponId:"mace",armorId:null,shieldId:null,spells:[],xp:136000,grimoire:{preparedSpells:{"7":["dictum","holy-word","blasphemy","word-of-chaos"]},revision:1}};
  await db.insert(schema.character).values({id,ownerId:player.id,name:build.name,raceId:build.raceId,classId:build.classId,level:build.level,xp:build.xp,build});
  const globalBefore=await db.select().from(schema.character).where(eq(schema.character.id,id));
  const camp=await store.createGmCampaign(gm.id,{title:"QA R4 family facts",description:"Disposable",alias:"GM",settings:DEFAULT_GM_CAMPAIGN_SETTINGS});
  await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
  const inv=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:2});
  const heroId=(await store.acceptGmInvite(player.id,"Player",inv.token,{alias:"Player",characterId:id})).heroId!;
  const enc=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:"QA family",objective:"test",publicDescription:"",mapPresetId:"blank:grid",mapRef:{kind:"blank",mode:"grid",width:12,height:10},aiDifficulty:"adventurer",
   units:[{unitId:"qa-foe",label:"QA wolf",source:{kind:"srd",templateId:"wolf"},team:"monsters",position:{x:9,y:7},control:"manual"}],partySpawns:[{x:2,y:4}]});
  const pub=await store.publishGmEncounter(gm.id,camp.id,enc.id);
  const session=await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"});
  const snap=()=>store.readGmSessionSnapshot(gm.id,camp.id,session.sessionId);
  const exec=async(uid:string,command:Parameters<typeof store.executeGmSessionCommand>[3]["command"],rev?:number)=>store.executeGmSessionCommand(uid,camp.id,session.sessionId,{expectedRevision:rev??(await snap()).revision,idempotencyKey:randomUUID(),command});
  await exec(gm.id,{type:"start_encounter",revisionId:pub.revisionId,seed:2026});
  for(const req of (await snap()).encounter!.combat.interactiveRolls?.pending??[])await exec(req.authorizedOwnerUserId??gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}});
  await exec(gm.id,{type:"vision_configure",mode:"off",enabled:false});
  const runId=(await snap()).encounter!.runId!;
  const load=async()=>(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.id,runId)))[0]!;
  const runRow=await load();
  expect(runRow.data.r4CapturedOrigins?.find(o=>o.actorId===heroId)?.entries.map(e=>e.spellId)).toEqual(["dictum","holy-word","blasphemy","word-of-chaos"]);

  const imm={immuneToSonic:false,immuneToDeafness:false,immuneToSlow:false,immuneToBlindness:false,immuneToDaze:false,immuneToWeakened:false,immuneToStun:false,immuneToParalysis:false,immuneToMindAffecting:false,immuneToConfusion:false,immuneToBanishment:false,immuneToInstantKill:false,hasStrengthScore:true,mindless:false,sightless:false};
  const baseFacts:R4GmFactsInput={currentPlaneId:"qa-family-plane",currentPlaneIsTransitive:false,allowWordPilot:true,publicPilotEligibilityConsent:true,actors:runRow.data.combat.combatants.map(c=>({actorId:c.id,creatureType:c.id===heroId?"humanoid":"animal",intrinsicImmunities:imm,alignment:c.alignment??"N",hitDiceCount:c.hitDiceCount??2,homePlaneId:"qa-family-plane",isExtraplanar:false,canHearNaturally:true,canSpeakNaturally:c.kind==="pc",subtypes:[]}))};
  // Per-word opt-in without public consent fails closed.
  await expect(exec(gm.id,{type:"gm_set_r4_scene_facts",facts:{...baseFacts,publicPilotEligibilityConsent:false,allowedWordIds:["holy-word"]}})).rejects.toThrow(/incompletos/);
  await expect(exec(gm.id,{type:"gm_set_r4_scene_facts",facts:{...baseFacts,allowedWordIds:[]}})).rejects.toThrow(/incompletos/);

  // Persist explicit per-word subset in reverse order -> stored canonically and protected by SHA-256 factsHash.
  await exec(gm.id,{type:"gm_set_r4_scene_facts",facts:{...baseFacts,allowedWordIds:["word-of-chaos","holy-word"]}});
  const rev=(await snap()).revision;
  const saved=await load();
  expect(saved.data.r4HostFacts?.allowedWordIds).toEqual(["holy-word","word-of-chaos"]);
  const identity={campaignId:camp.id,sessionId:session.sessionId,runId,revision:rev};
  expect(resolveR4PersistedFacts(saved.data,identity,heroId)).toMatchObject({kind:"verified",executable:false});
  const tampered=structuredClone(saved.data);
  tampered.r4HostFacts!.allowedWordIds=["dictum","holy-word","word-of-chaos"];
  expect(resolveR4PersistedFacts(tampered,identity,heroId)).toMatchObject({kind:"manual",reason:"private-host-facts-digest-mismatch"});
  expect(await db.select().from(schema.character).where(eq(schema.character.id,id))).toEqual(globalBefore);
 });
});
