import {randomUUID} from "node:crypto";
import {eq} from "drizzle-orm";
import {describe,expect,test} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {companionCombatantId} from "@/lib/rules/companions";
import {getLegalActions} from "@/lib/rules/combat/engine";
import {immunityReasonForSave} from "@/lib/rules/checks";
import {restoreRng,rollD20} from "@/lib/rules/dice";
import type {CharacterBuild} from "@/lib/rules/types";
import {storyWardLedgerKey} from "./companion-poison-ward";
import {onlineInput} from "./input";

const url=process.env.STORY_COMPANION_WARD_C2A_QA_DATABASE_URL?.trim();
describe.skipIf(!url)("Story companion ward private C2a — real disposable PG transaction",()=>{
 test("own prepared cast, exact debit/event/ledger, rollback/CAS, reload, pre-IA/retry and ordinary chapter settlement",async()=>{
  const parsed=new URL(url!);if(parsed.hostname!=="127.0.0.1"||parsed.pathname!=="/dvinte_story_ward_c2a_qa")throw Error("Only disposable dvinte_story_ward_c2a_qa");
  process.env.DATABASE_URL=url!;process.env.ANIMAL_COMPANIONS_ENABLED="true";process.env.BETTER_AUTH_SECRET="story-ward-c2a-local-disposable-synthetic";
  const {db}=await import("@/lib/db/client"),schema=await import("@/lib/db/schema"),store=await import("./store"),rules=await import("./rules"),companionStore=await import("../companions/store");
  const a=randomUUID(),b=randomUUID(),emailA=a+"@example.invalid";
  await db.insert(schema.user).values([{id:a,name:"Druida Ward C2a QA",email:emailA},{id:b,name:"Peer QA",email:b+"@example.invalid"}]);
  const caster:CharacterBuild={...generateCharacter({classId:"druid",level:13,seed:1303}),id:randomUUID(),ownerId:a,name:"Druida Ward C2a QA",alignment:"NB",classes:[{classId:"druid",level:8},{classId:"warshaper",level:5}],feats:["natural-spell","toughness","iron-will","combat-casting","dodge"],grimoire:{revision:1,preparedSpells:{"druid:3":["neutralize-poison","neutralize-poison"]}}};
  const ally:CharacterBuild={...generateCharacter({classId:"fighter",level:13,seed:1301}),id:randomUUID(),ownerId:b,name:"Observador QA"};
  await db.insert(schema.character).values([caster,ally].map(c=>({id:c.id,ownerId:c.ownerId!,name:c.name,raceId:c.raceId,classId:c.classId,level:c.level,xp:c.xp,build:c})));
  const source=await companionStore.createCompanionForOwner({actor:{userId:a,email:emailA,role:"player"},ownerContext:"character",ownerEntityId:caster.id,ownerUserId:a,ownerBuild:caster,name:"Dino Ward C2a QA",speciesId:"fleshraker",knownTricks:["attack","attack-all","defend","flank","heel","stay"],bonusTricks:["come","down"],feats:["improved-initiative"]});
  const global=async()=>Promise.all([db.select().from(schema.character).where(eq(schema.character.id,caster.id)),db.select().from(schema.heroCompanion).where(eq(schema.heroCompanion.id,source.record.id))]);const original=await global();
  const cid=await store.createCampaign(a,randomUUID(),{characterId:caster.id},{version:1,difficulty:"adventurer",startingLevel:13},{title:"Ward C2a QA",alias:"Druida"});
  type Cmd=Parameters<typeof store.executeCampaign>[1]["command"];
  const row=async(uid:string)=>(await store.myCampaigns(uid)).find(r=>r.id===cid)!;
  const env=async(uid:string,command:Cmd)=>{const r=await row(uid);return {campaignId:cid,sessionId:r.sessionId,expectedRevision:r.revision,key:randomUUID(),command};};
  const pilot={storyCompanionWardPilot:true as const};
  const exec=async(uid:string,command:Cmd)=>store.executeCampaign(uid,await env(uid,command),pilot);
  const raw=async()=>(await db.select().from(schema.campaign).where(eq(schema.campaign.id,cid)))[0]!;
  const stage=async(s:Awaited<ReturnType<typeof raw>>["snapshot"])=>{const r=await raw();await db.update(schema.campaign).set({snapshot:s,revision:r.revision+1}).where(eq(schema.campaign.id,cid));};
  await exec(a,{type:"invite",userId:b});const invitation=await row(b);
  await store.executeCampaign(b,{campaignId:cid,sessionId:null,expectedRevision:invitation.revision,key:randomUUID(),command:{type:"accept",inviteId:invitation.inviteId!,characterId:ally.id}},pilot);
  await exec(a,{type:"open"});await exec(b,{type:"join"});await exec(a,{type:"roster",userIds:[a,b]});await exec(a,{type:"advance"});await exec(a,{type:"advance"});
  const initial=await raw(),members=await db.select().from(schema.campaignMember).where(eq(schema.campaignMember.campaignId,cid));
  const full=rules.restore(initial.snapshot,initial.revision,members);
  const owner=full.party.find(h=>h.ownerId===a)!,record=full.companions!.find(c=>c.ownerEntityId===owner.id)!;
  const targetId=companionCombatantId(record.id);
  // synthetic Story damage only, not global source
  const wounded=structuredClone(initial.snapshot);
  const dino=wounded.progress.companions!.find(c=>c.id===record.id)!;dino.vitals.currentHp=17;dino.vitals.abilityDamage={dex:2};
  await stage(wounded);
  const entryId="prep:druid:3:1:neutralize-poison";
  const command={type:"prepare-action" as const,action:{kind:"cast" as const,actorId:owner.id,targetId,spellId:"neutralize-poison",preparedEntryId:entryId}};
  expect(onlineInput.safeParse({sessionId:(await row(a)).sessionId,expectedRevision:(await raw()).revision,key:randomUUID(),command}).success).toBe(true);
  expect(onlineInput.safeParse({sessionId:(await row(a)).sessionId,expectedRevision:(await raw()).revision,key:randomUUID(),command,storyCompanionWardPilot:true}).success).toBe(false);
  const untouched=await raw();
  await expect(store.executeCampaign(a,await env(a,command))).rejects.toThrow(); // public route has no pilot
  await expect(exec(b,command)).rejects.toMatchObject({code:"denied"});
  await expect(exec(a,{...command,action:{...command.action,preparedEntryId:"forged-entry"}})).rejects.toThrow();
  expect(await raw()).toEqual(untouched); // failed transactions did not change revision/clock/slot
  const request=await env(a,command),receipt=await store.executeCampaign(a,request,pilot);
  expect(await store.executeCampaign(a,request,pilot)).toEqual(receipt);
  await expect(store.executeCampaign(a,{...request,key:randomUUID()},pilot)).rejects.toMatchObject({code:"conflict"});
  await expect(exec(a,command)).rejects.toThrow(); // no duplicate cast/recast pilot
  const saved=await raw(),pv=saved.snapshot.progress;
  const ward=pv.companions!.find(c=>c.id===record.id)!.storyPoisonWard!;
  expect(ward).toMatchObject({casterLevel:8,anchorElapsedSeconds:6,expiresElapsedSeconds:4806,proof:{campaignId:cid,actorUserId:a,requestKey:request.key,entryId}});
  expect(pv.partyVitals?.[owner.id]?.spentPreparedEntryIds).toEqual([entryId]);expect(pv.journeyClock?.elapsedSeconds).toBe(6);
  expect(pv.journeyResources?.settledKeys).toContain(storyWardLedgerKey(ward));
  const event=(await db.select().from(schema.campaignEvent).where(eq(schema.campaignEvent.campaignId,cid))).find(e=>e.requestKey===request.key)!;
  expect(event.revision).toBe(ward.proof!.eventRevision);
  expect(pv.companions!.find(c=>c.id===record.id)?.vitals).toMatchObject({currentHp:17,abilityDamage:{dex:2}});
  const reloaded=await store.readCampaign(a,cid);expect(JSON.stringify(reloaded)).not.toContain("storyPoisonWard");
  // Real start via private store: before P3 initiative/NPC turns, verified ward
  // already in the new animal, and the slot is still spent.
  await exec(a,{type:"start"});
  let active=await raw(),combat=active.snapshot.progress.activeCombat!;
  const dinoUnit=combat.combatants.find(c=>c.id===targetId)!;
  expect(combat.interactiveRolls?.phase).toBe("initiative");
  expect(dinoUnit.hp).toBe(17);expect(dinoUnit.abilityDamage?.dex).toBe(2);
  expect(immunityReasonForSave(dinoUnit,{source:"poison",descriptor:"poison"})).toContain("Neutralizar Veneno");
  expect(combat.combatants.find(c=>c.id===owner.id)?.preparedEntries?.filter(e=>e.spent).map(e=>e.entryId)).toEqual([entryId]);
  // Synthetic defeat fixture: real retry uses pre-encounter checkpoint,
  // never recasts or refunds the prepared occurrence.
  const lost=structuredClone(active.snapshot);lost.progress.activeCombat!.status="party_lost";
  const dead=lost.progress.activeCombat!.combatants.find(c=>c.id===targetId)!;dead.hp=-10;dead.conditions=["dead"];
  await stage(lost);await exec(a,{type:"retry"});active=await raw();combat=active.snapshot.progress.activeCombat!;
  expect(active.snapshot.progress.journeyClock?.elapsedSeconds).toBe(6);
  expect(combat.combatants.find(c=>c.id===targetId)?.hp).toBe(17);
  expect(combat.combatants.find(c=>c.id===targetId)?.activeEffects?.find(e=>e.effectSpecId==="spell:neutralize-poison")?.remainingSeconds).toBe(4800);
  // Resolve legitimate initiative, then stage only a last-hit combat geometry
  // (not spell/clock/receipt). The actual attack and victory settle via store.
  for(let i=0;i<30;i++){
    const req=combat.interactiveRolls?.pending[0];if(!req)break;
    // Once initiative completes, automatic NPC play may legitimately open
    // another prompt (e.g. opposed maneuver). Resolve it under its owner,
    // rather than changing engine state or assuming every prompt is initiative.
    if(req.authorizedOwnerUserId)expect([a,b]).toContain(req.authorizedOwnerUserId);
    if(req.availableAtMs>Date.now())await new Promise(r=>setTimeout(r,Math.min(11000,req.availableAtMs-Date.now()+30)));
    await exec(req.authorizedOwnerUserId??a,{type:"act",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}});
    active=await raw();combat=active.snapshot.progress.activeCombat!;
  }
  expect(combat.interactiveRolls?.pending??[]).toHaveLength(0);expect(combat.status).toBe("active");
  const finalFixture=structuredClone(active.snapshot),last=finalFixture.progress.activeCombat!;
  const fighter=last.combatants.find(c=>c.ownerId===b&&!c.companionMeta)!;
  const enemy=last.combatants.find(c=>c.team==="monsters"&&c.hp>0)!;
  last.map={width:20,height:20,walls:[]};fighter.position={x:3,y:3};enemy.position={x:4,y:3};enemy.hp=1;
  for(const c of last.combatants){if(c.id===enemy.id||c.id===fighter.id)continue;if(c.team==="monsters"){c.hp=-10;c.conditions=["dead"];}else c.position={x:8,y:8+last.combatants.indexOf(c)};}
  last.turnIndex=last.initiative.findIndex(i=>i.id===fighter.id);expect(last.turnIndex).toBeGreaterThanOrEqual(0);
  fighter.usedStandard=false;fighter.usedFullRound=false;fighter.usedMove=false;
  for(let seed=1;seed<10000;seed++){if(rollD20(restoreRng(seed))>=18){last.rngState=seed;break;}}
  finalFixture.progress.activeCombatVision=null;await stage(finalFixture);
  const strike=getLegalActions(last,fighter.id).find(x=>x.type==="attack"&&x.targetId===enemy.id&&x.damageMode!=="nonlethal")!;
  expect(strike).toBeDefined();await exec(b,{type:"act",action:strike});
  const won=await raw(),after=won.snapshot.progress;expect(after.activeCombat?.status).toBe("party_won");
  const finalEffect=after.activeCombat?.combatants.find(c=>c.id===targetId)?.activeEffects?.find(e=>e.effectSpecId==="spell:neutralize-poison");
  expect(finalEffect).toBeDefined();
  const settled=after.companions?.find(c=>c.id===record.id)?.storyPoisonWard;
  expect(settled).toBeDefined();
  expect(settled!.expiresElapsedSeconds).toBe(Math.min(ward.expiresElapsedSeconds,after.journeyClock!.elapsedSeconds+finalEffect!.remainingSeconds!));
  expect(after.partyVitals?.[owner.id]?.spentPreparedEntryIds).toEqual([entryId]);
  expect(after.journeyClock!.elapsedSeconds).toBeGreaterThan(6);
  // Real post-victory preparation of another (self) spell, not a second ward
  // on the Dino. The existing verified protection follows the narrative clock.
  const self={type:"prepare-action" as const,action:{kind:"cast" as const,actorId:owner.id,targetId:owner.id,spellId:"neutralize-poison",preparedEntryId:"prep:druid:3:0:neutralize-poison"}};
  await exec(a,self);
  const ooc=(await raw()).snapshot.progress,oldExpiry=settled!.expiresElapsedSeconds;
  expect(ooc.journeyClock!.elapsedSeconds).toBe(after.journeyClock!.elapsedSeconds+6);
  expect(ooc.companions?.find(c=>c.id===record.id)?.storyPoisonWard?.expiresElapsedSeconds).toBe(oldExpiry);
  expect(ooc.activeCombat?.combatants.find(c=>c.id===targetId)?.activeEffects?.find(e=>e.effectSpecId==="spell:neutralize-poison")?.remainingSeconds).toBe(oldExpiry-ooc.journeyClock!.elapsedSeconds);
  // Actual Story progress into a second chapter/encounter. No reset, no
  // forged cast, no synthetic receipt: proof is the original committed event.
  await exec(a,{type:"advance"});await exec(a,{type:"chapter",chapterId:"ch02-moinho-abandonado"});await exec(a,{type:"advance"});
  const onJourney=(await raw()).snapshot.progress;
  expect(onJourney.companions?.find(c=>c.id===record.id)?.storyPoisonWard?.expiresElapsedSeconds).toBe(oldExpiry);
  await exec(a,{type:"start"});
  const next=(await raw()).snapshot.progress,nextDino=next.activeCombat!.combatants.find(c=>c.id===targetId)!;
  expect(next.activeChapterId).toBe("ch02-moinho-abandonado");expect(next.activeCombat?.interactiveRolls?.phase).toBe("initiative");
  expect(nextDino.activeEffects?.find(e=>e.effectSpecId==="spell:neutralize-poison")?.remainingSeconds).toBe(oldExpiry-next.journeyClock!.elapsedSeconds);
  expect(next.partyVitals?.[owner.id]?.spentPreparedEntryIds).toEqual(expect.arrayContaining([entryId,self.action.preparedEntryId]));
  expect(await global()).toEqual(original);
 },120000);
});
