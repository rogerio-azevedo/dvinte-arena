import {randomUUID} from "node:crypto";
import {eq} from "drizzle-orm";
import {describe,expect,test} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {appendLedgerEntry,computeUnbuffedBaseMaxHp,createInitialJourneyResources} from "@/lib/campaign/journey-resources";
import {currentActor,getLegalActions} from "@/lib/rules/combat/engine";
import type {CharacterBuild,HeroVitals} from "@/lib/rules/types";
import type {StoryCompanionPoisonWard} from "@/lib/campaign/companion-poison-ward";
import {storyWardLedgerKey} from "./companion-poison-ward";

const url=process.env.STORY_COMPANION_WARD_PROOF_QA_DATABASE_URL?.trim();
describe.skipIf(!url)("Story Co-op ward proof C1a — disposable PostgreSQL",()=>{
 test("committed real combat cast event + staged host ledger, selected campaign verification, persistence and forged receipt discard",async()=>{
  const parsed=new URL(url!);if(parsed.hostname!=="127.0.0.1"||parsed.pathname!=="/dvinte_story_ward_proof_qa")throw Error("Only disposable dvinte_story_ward_proof_qa");
  process.env.DATABASE_URL=url!;process.env.ANIMAL_COMPANIONS_ENABLED="true";process.env.BETTER_AUTH_SECRET="story-ward-proof-local-disposable-synthetic";
  const {db}=await import("@/lib/db/client"),schema=await import("@/lib/db/schema"),store=await import("./store"),rules=await import("./rules"),companionStore=await import("../companions/store");
  const a=randomUUID(),b=randomUUID(),emailA=a+"@example.invalid";
  await db.insert(schema.user).values([{id:a,name:"Druida Ward QA",email:emailA},{id:b,name:"Peer QA",email:b+"@example.invalid"}]);
  const caster:CharacterBuild={...generateCharacter({classId:"druid",level:13,seed:1303}),id:randomUUID(),ownerId:a,name:"Druida Ward QA",alignment:"NB",classes:[{classId:"druid",level:8},{classId:"warshaper",level:5}],feats:["natural-spell","toughness","iron-will","combat-casting","dodge"],grimoire:{revision:1,preparedSpells:{"druid:3":["neutralize-poison"]}}};
  const ally:CharacterBuild={...generateCharacter({classId:"fighter",level:13,seed:1301}),id:randomUUID(),ownerId:b,name:"Observador QA"};
  await db.insert(schema.character).values([caster,ally].map(c=>({id:c.id,ownerId:c.ownerId!,name:c.name,raceId:c.raceId,classId:c.classId,level:c.level,xp:c.xp,build:c})));
  const source=await companionStore.createCompanionForOwner({actor:{userId:a,email:emailA,role:"player"},ownerContext:"character",ownerEntityId:caster.id,ownerUserId:a,ownerBuild:caster,name:"Dino Ward QA",speciesId:"fleshraker",knownTricks:["attack","attack-all","defend","flank","heel","stay"],bonusTricks:["come","down"],feats:["improved-initiative"]});
  const global=async()=>Promise.all([db.select().from(schema.character).where(eq(schema.character.id,caster.id)),db.select().from(schema.heroCompanion).where(eq(schema.heroCompanion.id,source.record.id))]);const original=await global();
  const cid=await store.createCampaign(a,randomUUID(),{characterId:caster.id},{version:1,difficulty:"adventurer",startingLevel:13},{title:"Ward proof QA",alias:"Druida"});
  type Cmd=Parameters<typeof store.executeCampaign>[1]["command"];
  const row=async(uid:string)=>(await store.myCampaigns(uid)).find(r=>r.id===cid)!;
  const env=async(uid:string,command:Cmd)=>{const r=await row(uid);return {campaignId:cid,sessionId:r.sessionId,expectedRevision:r.revision,key:randomUUID(),command};};
  const exec=async(uid:string,command:Cmd)=>store.executeCampaign(uid,await env(uid,command));
  const raw=async()=>(await db.select().from(schema.campaign).where(eq(schema.campaign.id,cid)))[0]!;
  const members=async()=>await db.select().from(schema.campaignMember).where(eq(schema.campaignMember.campaignId,cid));
  const restore=async()=>{const r=await raw();return rules.restore(r.snapshot,r.revision,await members());};
  const stage=async(s:Awaited<ReturnType<typeof restore>>)=>db.update(schema.campaign).set({snapshot:rules.snapshot(s),revision:s.revision}).where(eq(schema.campaign.id,cid));
  await exec(a,{type:"invite",userId:b});const invitation=await row(b);
  await store.executeCampaign(b,{campaignId:cid,sessionId:null,expectedRevision:invitation.revision,key:randomUUID(),command:{type:"accept",inviteId:invitation.inviteId!,characterId:ally.id}});
  await exec(a,{type:"open"});await exec(b,{type:"join"});await exec(a,{type:"roster",userIds:[a,b]});await exec(a,{type:"advance"});await exec(a,{type:"advance"});await exec(a,{type:"start"});
  // Resolve authoritative P3 initiative through the actual owner's store command.
  // Initial PG fixture failed "Ator atual não encontrado" because the initiative
  // array is intentionally empty until these rolls settle.
  let active=await restore();
  for(let attempts=0;attempts<30;attempts++){
    const pending=active.activeCombat?.interactiveRolls?.pending??[];
    if(!pending.length)break;
    const req=pending[0]!;
    // Once initiative completes, automatic NPC play may legitimately open
    // another prompt (e.g. opposed maneuver). Resolve it under its owner,
    // rather than changing engine state or assuming every prompt is initiative.
    if(req.authorizedOwnerUserId)expect([a,b]).toContain(req.authorizedOwnerUserId);
    if(req.availableAtMs>Date.now())await new Promise(r=>setTimeout(r,Math.min(11000,req.availableAtMs-Date.now()+30)));
    await exec(req.authorizedOwnerUserId??a,{type:"act",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}});
    active=await restore();
  }
  expect(active.phase).toBe("combat");expect(active.activeCombat?.status).toBe("active");
  expect(active.activeCombat?.interactiveRolls?.pending??[]).toHaveLength(0);
  const combat=structuredClone(active.activeCombat!);
  // Synthetic positions/current turn only; the actual cast uses real store/engine.
  const hero=active.party.find(h=>h.ownerId===a)!,record=active.companions!.find(c=>c.ownerEntityId===hero.id)!;
  const actor=combat.combatants.find(c=>c.id===hero.id)!,dino=combat.combatants.find(c=>c.companionMeta?.companionId===record.id)!;
  const priorHp=dino.hp;
  combat.map={width:20,height:20,walls:[]};actor.position={x:3,y:3};dino.position={x:4,y:3};
  combat.combatants.find(c=>c.ownerId===b)!.position={x:3,y:5};
  combat.combatants.filter(c=>c.team==="monsters").forEach((c,i)=>{c.position={x:12,y:8+i};});
  const turnIndex=combat.initiative.findIndex(i=>i.id===actor.id);
  expect(turnIndex).toBeGreaterThanOrEqual(0);combat.turnIndex=turnIndex;
  expect(currentActor(combat).id).toBe(actor.id);
  await stage({...active,activeCombat:combat,activeCombatVision:null,revision:active.revision+1});
  const entry=actor.preparedEntries!.find(e=>e.spellId==="neutralize-poison")!;
  const action=getLegalActions(combat,actor.id).find(x=>x.type==="cast"&&x.spellId==="neutralize-poison"&&x.targetId===dino.id&&!x.defensive)!;
  expect(action).toBeDefined();
  const command={type:"act" as const,action:{...action,preparedEntryId:entry.entryId}};
  await expect(exec(b,command)).rejects.toMatchObject({code:"denied"});
  const request=await env(a,command),receipt=await store.executeCampaign(a,request);
  expect(await store.executeCampaign(a,request)).toEqual(receipt);
  const event=(await db.select().from(schema.campaignEvent).where(eq(schema.campaignEvent.campaignId,cid))).find(e=>e.requestKey===request.key)!;
  expect(event.actorId).toBe(a);
  const after=await restore(),effect=after.activeCombat!.combatants.find(c=>c.id===dino.id)!.activeEffects?.find(e=>e.effectSpecId==="spell:neutralize-poison");
  if(!effect)throw Error("Expected the canonical cast to produce the companion ward");
  expect(effect).toMatchObject({casterLevel:8,remainingSeconds:4800});expect(after.activeCombat!.combatants.find(c=>c.id===dino.id)!.hp).toBe(priorHp);
  // C1a fixture simulates the future host settlement ledger using the actual
  // committed cast's output. This is NOT a claim that capture/settlement is wired.
  const anchor=after.journeyClock!.elapsedSeconds;
  const ward:StoryCompanionPoisonWard={version:1,spellId:"neutralize-poison",effectId:effect.id,sourceHeroId:hero.id,targetCompanionId:record.id,ownerHeroId:hero.id,casterLevel:effect.casterLevel!,anchorElapsedSeconds:anchor,expiresElapsedSeconds:anchor+effect.remainingSeconds!,proof:{campaignId:cid,actorUserId:a,requestKey:request.key,entryId:entry.entryId,eventRevision:event.revision}};
  const vr:HeroVitals={...after.partyVitals?.[hero.id],currentHp:computeUnbuffedBaseMaxHp(hero),maxHpSnapshot:computeUnbuffedBaseMaxHp(hero),conditions:[],updatedAt:after.updatedAt,spentPreparedEntryIds:[entry.entryId]};
  const r0=after.journeyResources??createInitialJourneyResources();
  const r1=appendLedgerEntry({...r0,recentCasts:[...r0.recentCasts,{heroId:hero.id,entryId:entry.entryId,circle:3,progressionId:"druid",spellId:"neutralize-poison",castAtSeconds:anchor}]},{key:storyWardLedgerKey(ward),atSeconds:anchor,kind:"combat-settle",summaryPt:"Fixture settlement"});
  await stage({...after,companions:after.companions!.map(c=>c.id===record.id?{...c,storyPoisonWard:ward}:c),partyVitals:{...after.partyVitals,[hero.id]:vr},journeyResources:r1,revision:after.revision+1});
  const projected=await store.readCampaign(a,cid);expect(JSON.stringify(projected)).not.toContain("storyPoisonWard");
  // An actual transaction (close) restores from DB evidence and retains the proven marker.
  await exec(a,{type:"close"});
  const retained=await raw();expect(retained.snapshot.progress.companions?.find(c=>c.id===record.id)?.storyPoisonWard).toEqual(ward);
  // Even an exact-shaped receipt with a forged effect id fails absent its matching host ledger.
  const tampered=structuredClone(retained.snapshot);
  tampered.progress.companions!.find(c=>c.id===record.id)!.storyPoisonWard={...ward,effectId:"forged-effect-id"};
  await db.update(schema.campaign).set({snapshot:tampered,revision:retained.revision+1}).where(eq(schema.campaign.id,cid));
  await exec(a,{type:"open"});
  expect((await raw()).snapshot.progress.companions?.find(c=>c.id===record.id)?.storyPoisonWard).toBeUndefined();
  // A ledger with a fabricated event revision cannot draw evidence from another campaign.
  const again=await raw(),fake=structuredClone(again.snapshot);
  const forged={...ward,proof:{...ward.proof!,campaignId:"other-campaign"}};
  fake.progress.companions!.find(c=>c.id===record.id)!.storyPoisonWard=forged;
  fake.progress.journeyResources=appendLedgerEntry(fake.progress.journeyResources!,{key:storyWardLedgerKey(forged),atSeconds:anchor,kind:"combat-settle",summaryPt:"Forgery fixture"});
  await db.update(schema.campaign).set({snapshot:fake,revision:again.revision+1}).where(eq(schema.campaign.id,cid));
  await exec(a,{type:"close"});
  expect((await raw()).snapshot.progress.companions?.find(c=>c.id===record.id)?.storyPoisonWard).toBeUndefined();
  expect(await global()).toEqual(original);
 },120000);
});
