import {randomUUID} from "node:crypto";
import {eq} from "drizzle-orm";
import {beforeAll,describe,it,expect} from "vitest";
import {DEFAULT_GM_CAMPAIGN_SETTINGS} from "@/lib/game/gm-campaign/types";
import {generateCharacter} from "@/lib/game/generate-character";
import {makeCasterAnchoredConditionEffect} from "@/lib/rules/condition-clock";
import {applyActiveEffect} from "@/lib/rules/conditions";
import type {ActiveEffect,Condition} from "@/lib/rules/types";
const url=process.env.R4_CONDITION_CLOCK_QA_DATABASE_URL?.trim();
describe.skipIf(!url)("Caster condition clock — actual GM command persistence, synthetic applied effects",()=>{
 let db:typeof import("@/lib/db/client").db,schema:typeof import("@/lib/db/schema");
 let auth:typeof import("@/lib/auth").auth,store:typeof import("./store");
 beforeAll(async()=>{
  if(!url||!["localhost","127.0.0.1","::1"].includes(new URL(url).hostname))throw Error("Use disposable loopback database");
  process.env.DATABASE_URL=url;process.env.BETTER_AUTH_SECRET="qa-r4-c2-clock-local-test-secret-32";process.env.GM_CAMPAIGN_ENABLED="true";
  db=(await import("@/lib/db/client")).db;schema=await import("@/lib/db/schema");auth=(await import("@/lib/auth")).auth;store=await import("./store");
 });
 async function user(name:string){return (await auth.api.signUpEmail({body:{email:`${randomUUID()}@dvinte.local`,password:"TesteClock2026!",name}})).user;}
 it("persists exact round/anchor across skip-turn/reload, private viewer mirror, finish into game-time and rest",async()=>{
  const gm=await user("QA GM caster clock"),player=await user("QA target");
  const id=randomUUID(),build={...generateCharacter({classId:"fighter",level:5,seed:2104}),id,ownerId:player.id,name:"QA hero"};
  await db.insert(schema.character).values({id,ownerId:player.id,name:build.name,raceId:build.raceId,classId:build.classId,level:build.level,xp:build.xp??0,build});
  const globalBefore=await db.select().from(schema.character).where(eq(schema.character.id,id));
  const camp=await store.createGmCampaign(gm.id,{title:"QA C2",description:"Disposable",alias:"GM",settings:DEFAULT_GM_CAMPAIGN_SETTINGS});
  await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
  const invite=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:2});
  const member=await store.acceptGmInvite(player.id,"QA target",invite.token,{alias:"Player",characterId:id});
  const heroId=member.heroId!;
  const encounter=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:"QA clock",objective:"test",publicDescription:"",mapPresetId:"blank:grid",mapRef:{kind:"blank",mode:"grid",width:12,height:10},aiDifficulty:"adventurer",
   units:[{unitId:"qa-anchor-caster",label:"QA caster",source:{kind:"srd",templateId:"wolf"},team:"monsters",position:{x:8,y:4},control:"manual"},
    {unitId:"qa-other",label:"QA other",source:{kind:"srd",templateId:"wolf"},team:"monsters",position:{x:9,y:7},control:"manual"}],partySpawns:[{x:2,y:4}]});
  const pub=await store.publishGmEncounter(gm.id,camp.id,encounter.id);
  const session=await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"});
  const snap=()=>store.readGmSessionSnapshot(gm.id,camp.id,session.sessionId);
  const exec=async(uid:string,command:Parameters<typeof store.executeGmSessionCommand>[3]["command"])=>store.executeGmSessionCommand(uid,camp.id,session.sessionId,{expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
  await exec(gm.id,{type:"start_encounter",revisionId:pub.revisionId,seed:117});
  for(const req of (await snap()).encounter!.combat.interactiveRolls?.pending??[]){
   await exec(req.authorizedOwnerUserId??gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}});
  }
  const runId=(await snap()).encounter!.runId!;
  const load=async()=>(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.id,runId)))[0]!;
  const initial=await load(),run=structuredClone(initial.data),state=run.combat;
  const caster=state.combatants.find(c=>c.name==="QA caster")!,other=state.combatants.find(c=>c.name==="QA other")!,target=state.combatants.find(c=>c.id===heroId)!;
  // Test-only applied-effect fixture, not a registered R4 cast. All actual
  // subsequent advancement, persistence and cleanup use real GM commands.
  state.initiative=[{id:caster.id,total:20,dex:12},{id:heroId,total:18,dex:12},{id:other.id,total:16,dex:12}];state.round=1;state.turnIndex=0;
  const anchor=(condition:Condition,duration:number,id:string)=>{
   const e:ActiveEffect={id,effectSpecId:"spell:qa-condition:"+condition,sourceActorId:caster.id,appliedRound:1,conditions:[condition],durationKind:"rounds",
     durationRounds:duration,remainingRounds:duration,durationSeconds:duration*6,remainingSeconds:duration*6,dispellable:false};
   const anchored=makeCasterAnchoredConditionEffect(state,heroId,e,id);if(!anchored)throw Error("invalid test anchor");applyActiveEffect(target,anchored);
  };
  anchor("dazed",1,"qa-daze");anchor("deafened",3,"qa-deaf");
  await db.update(schema.gmEncounterRun).set({data:run}).where(eq(schema.gmEncounterRun.id,runId));
  await exec(gm.id,{type:"gm_intervene",intervention:{kind:"skip_turn",reason:"QA source slot"}});
  const afterTarget=await load();
  expect(afterTarget.data.combat.initiative[afterTarget.data.combat.turnIndex]?.id).toBe(other.id);
  const t1=afterTarget.data.combat.combatants.find(c=>c.id===heroId)!;
  expect(t1.conditions).toContain("dazed");
  expect(t1.activeEffects?.find(e=>e.id==="qa-daze")?.remainingSeconds).toBe(6);
  expect(afterTarget.data.combat.log.filter(e=>e.type==="daze"&&e.actorId===heroId)).toHaveLength(1);
  const visible=await store.readGmSessionSnapshot(player.id,camp.id,session.sessionId);
  const playerTarget=visible.encounter!.combat.combatants.find(c=>c.id===heroId)!;
  expect(playerTarget.activeEffects?.find(e=>e.id==="qa-daze")?.conditionClock).toBeUndefined();
  await exec(gm.id,{type:"gm_intervene",intervention:{kind:"skip_turn",reason:"QA source boundary"}});
  const afterRound=await load(),t2=afterRound.data.combat.combatants.find(c=>c.id===heroId)!;
  expect(afterRound.data.combat.round).toBe(2);expect(afterRound.data.combat.initiative[afterRound.data.combat.turnIndex]?.id).toBe(caster.id);
  expect(t2.conditions).not.toContain("dazed");expect(t2.activeEffects?.some(e=>e.id==="qa-daze")).toBe(false);
  expect(t2.activeEffects?.find(e=>e.id==="qa-deaf")).toMatchObject({remainingRounds:2,remainingSeconds:12,conditionClock:{mode:"caster-initiative",lastBoundaryRound:2}});
  await exec(gm.id,{type:"finish_encounter",outcome:"custom",returnToScene:true});
  const readVitals=async()=>(await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,heroId)))[0]!.vitals;
  const vitals=await readVitals();
  expect(vitals.conditions).not.toContain("dazed");
  expect(vitals.conditions).toContain("deafened");
  expect(vitals.activeEffects?.find(e=>e.id==="qa-deaf")).toMatchObject({remainingSeconds:12,conditionClock:{mode:"game-time"}});
  await exec(gm.id,{type:"rest_party",fullHeal:false,clearConditions:false});
  const rested=await readVitals();expect(rested.conditions).not.toContain("deafened");expect(rested.activeEffects?.some(e=>e.id==="qa-deaf")).toBe(false);
  expect(await db.select().from(schema.character).where(eq(schema.character.id,id))).toEqual(globalBefore);
 });
});
