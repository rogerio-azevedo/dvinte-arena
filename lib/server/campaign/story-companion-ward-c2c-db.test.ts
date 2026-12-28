import {randomUUID} from "node:crypto";
import {eq} from "drizzle-orm";
import {describe,expect,test,vi} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {companionCombatantId} from "@/lib/rules/companions";
import type {CharacterBuild} from "@/lib/rules/types";
import {confirmDynamicCampNight,openDynamicCamp,updateDynamicCampPlan} from "@/lib/campaign/dynamic-camp";
import {getDynamicCampEventById} from "@/lib/campaign/dynamic-camp-catalog";

const url=process.env.STORY_COMPANION_WARD_C2C_QA_DATABASE_URL?.trim();
describe.skipIf(!url)("Story companion ward private C2c — real disposable PG transaction",()=>{
 test.each(["quiet","threat"] as const)("real camp %s: canonical clock, exact slot, expired protection not reissued",async(mode)=>{
  const parsed=new URL(url!);if(parsed.hostname!=="127.0.0.1"||parsed.pathname!=="/dvinte_story_ward_c2c_qa")throw Error("Only disposable dvinte_story_ward_c2c_qa");
  process.env.DATABASE_URL=url!;process.env.ANIMAL_COMPANIONS_ENABLED="true";process.env.BETTER_AUTH_SECRET="story-ward-c2c-local-disposable-synthetic";
  const {db}=await import("@/lib/db/client"),schema=await import("@/lib/db/schema"),store=await import("./store"),rules=await import("./rules"),companionStore=await import("../companions/store");
  const a=randomUUID(),b=randomUUID(),emailA=a+"@example.invalid";
  await db.insert(schema.user).values([{id:a,name:"Druida Ward C2c QA",email:emailA},{id:b,name:"Peer QA",email:b+"@example.invalid"}]);
  const caster:CharacterBuild={...generateCharacter({classId:"druid",level:13,seed:1303}),id:randomUUID(),ownerId:a,name:"Druida Ward C2c QA",alignment:"NB",classes:[{classId:"druid",level:8},{classId:"warshaper",level:5}],feats:["natural-spell","toughness","iron-will","combat-casting","dodge"],grimoire:{revision:1,preparedSpells:{"druid:3":["neutralize-poison","neutralize-poison"]}}};
  const ally:CharacterBuild={...generateCharacter({classId:"fighter",level:13,seed:1301}),id:randomUUID(),ownerId:b,name:"Observador QA"};
  await db.insert(schema.character).values([caster,ally].map(c=>({id:c.id,ownerId:c.ownerId!,name:c.name,raceId:c.raceId,classId:c.classId,level:c.level,xp:c.xp,build:c})));
  const source=await companionStore.createCompanionForOwner({actor:{userId:a,email:emailA,role:"player"},ownerContext:"character",ownerEntityId:caster.id,ownerUserId:a,ownerBuild:caster,name:"Dino Ward C2c QA",speciesId:"fleshraker",knownTricks:["attack","attack-all","defend","flank","heel","stay"],bonusTricks:["come","down"],feats:["improved-initiative"]});
  const global=async()=>Promise.all([db.select().from(schema.character).where(eq(schema.character.id,caster.id)),db.select().from(schema.heroCompanion).where(eq(schema.heroCompanion.id,source.record.id))]);const original=await global();
  const cid=await store.createCampaign(a,randomUUID(),{characterId:caster.id},{version:1,difficulty:"adventurer",startingLevel:13},{title:"Ward C2c QA",alias:"Druida"});
  type Cmd=Parameters<typeof store.executeCampaign>[1]["command"];
  const row=async(uid:string)=>(await store.myCampaigns(uid)).find(r=>r.id===cid)!;
  const env=async(uid:string,command:Cmd)=>{const r=await row(uid);return {campaignId:cid,sessionId:r.sessionId,expectedRevision:r.revision,key:randomUUID(),command};};
  const pilot={storyCompanionWardPilot:true as const};
  const exec=async(uid:string,command:Cmd)=>store.executeCampaign(uid,await env(uid,command),pilot);
  const raw=async()=>(await db.select().from(schema.campaign).where(eq(schema.campaign.id,cid)))[0]!;
  await exec(a,{type:"invite",userId:b});const invitation=await row(b);
  await store.executeCampaign(b,{campaignId:cid,sessionId:null,expectedRevision:invitation.revision,key:randomUUID(),command:{type:"accept",inviteId:invitation.inviteId!,characterId:ally.id}},pilot);
  await exec(a,{type:"open"});await exec(b,{type:"join"});await exec(a,{type:"roster",userIds:[a,b]});await exec(a,{type:"advance"});await exec(a,{type:"advance"});
  const members=await db.select().from(schema.campaignMember).where(eq(schema.campaignMember.campaignId,cid));
  const initial=await raw(),full=rules.restore(initial.snapshot,initial.revision,members);
  const owner=full.party.find(h=>h.ownerId===a)!,record=full.companions!.find(c=>c.ownerEntityId===owner.id)!;
  const targetId=companionCombatantId(record.id),entryId="prep:druid:3:1:neutralize-poison";
  const command={type:"prepare-action" as const,action:{kind:"cast" as const,actorId:owner.id,targetId,spellId:"neutralize-poison",preparedEntryId:entryId}};
  await exec(a,command);
  const issued=(await raw()).snapshot.progress.companions!.find(c=>c.id===record.id)!.storyPoisonWard!;
  expect(issued.casterLevel).toBe(8);expect(issued.expiresElapsedSeconds).toBe(4806);
  // Select a deterministic test RNG input using the pure public camp rules.
  // Only the RNG source is mocked during the real open command; no SQL
  // updates, combat mutation, staged draws, clocks, or fabricated receipts.
  const now=new Date().toISOString(),afterCast=await raw();
  const preview=rules.restore(afterCast.snapshot,afterCast.revision,members);
  const patch={watchHeroIds:[],includeSpellPreparation:false,retreatedToSafety:mode==="quiet"};
  let chosenSeed:number|undefined;
  for(let seed=1;seed<=10000;seed++){
    const opened=openDynamicCamp(preview,now,{proposerUserId:a,seedOverride:seed});
    const planned=updateDynamicCampPlan(opened,patch,now);
    const draw=confirmDynamicCampNight(planned,now);
    if(mode==="quiet"&&draw.dynamicCamp?.phase==="quiet_resolved"){chosenSeed=seed;break;}
    if(mode==="threat"&&draw.dynamicCamp?.phase==="event_cue"&&getDynamicCampEventById(draw.dynamicCamp.revealedEventId!)?.choices.some(c=>c.triggersCombat)){chosenSeed=seed;break;}
  }
  expect(chosenSeed).toBeDefined();
  const actualRandom=globalThis.crypto.getRandomValues.bind(globalThis.crypto);
  const rngMock=vi.spyOn(globalThis.crypto,"getRandomValues").mockImplementation(array=>{
    if(array instanceof Uint32Array&&array.length===1){array[0]=chosenSeed!;return array;}
    return actualRandom(array);
  });
  try{await exec(a,{type:"dcamp-open"});}finally{rngMock.mockRestore();}
  expect((await raw()).snapshot.progress.dynamicCamp?.seed).toBe(chosenSeed);
  await exec(a,{type:"dcamp-plan",patch});
  await exec(b,{type:"dcamp-ready",ready:true});
  const confirm=await env(a,{type:"dcamp-confirm"});
  const receipt=await store.executeCampaign(a,confirm,pilot);
  expect(await store.executeCampaign(a,confirm,pilot)).toEqual(receipt);
  const settled=(await raw()).snapshot.progress;
  expect(settled.journeyClock!.elapsedSeconds).toBeGreaterThan(issued.expiresElapsedSeconds);
  expect(settled.companions!.find(c=>c.id===record.id)?.storyPoisonWard).toBeUndefined();
  expect(settled.partyVitals?.[owner.id]?.spentPreparedEntryIds).toContain(entryId);
  if(mode==="quiet"){
    expect(settled.dynamicCamp?.phase).toBe("quiet_resolved");
    await exec(a,{type:"dcamp-close"});
    await exec(a,{type:"start"});
    const combat=(await raw()).snapshot.progress.activeCombat!;
    const dino=combat.combatants.find(c=>c.id===targetId)!;expect(dino).toBeDefined();
    expect(dino.activeEffects?.some(e=>e.effectSpecId==="spell:neutralize-poison")??false).toBe(false);
  }else{
    expect(settled.dynamicCamp?.phase).toBe("event_cue");
    expect(settled.journeyClock!.elapsedSeconds).toBe(6+settled.dynamicCamp!.interruptAfterMinutes!*60);
    const event=getDynamicCampEventById(settled.dynamicCamp!.revealedEventId!)!;
    const fight=event.choices.find(c=>c.triggersCombat)!;
    await exec(a,{type:"dcamp-choice",choiceId:fight.id});
    const progress=(await raw()).snapshot.progress,combat=progress.dynamicCamp!.nightCombat!;
    expect(combat.interactiveRolls?.phase).toBe("initiative");
    const dino=combat.combatants.find(c=>c.id===targetId)!;expect(dino).toBeDefined();
    expect(dino.activeEffects?.some(e=>e.effectSpecId==="spell:neutralize-poison")??false).toBe(false);
    expect(progress.partyVitals?.[owner.id]?.spentPreparedEntryIds).toContain(entryId);
  }
  expect(await global()).toEqual(original);
 },120000);
});
