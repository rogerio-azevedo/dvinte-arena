import {randomUUID} from "node:crypto";
import {eq} from "drizzle-orm";
import {describe,expect,test} from "vitest";
import {companionCombatantId} from "@/lib/rules/companions";
import {currentActor,getLegalActions} from "@/lib/rules/combat/engine";
import {immunityReasonForSave} from "@/lib/rules/checks";
import {journeyStage} from "@/lib/campaign/journey";
import {CH05_STRONGBOX_INTERACTABLE_ID,CH05_STRONGBOX_MIMIC_REWARD_KEY} from "@/lib/campaign/post-combat-mimic";
import {evaluateDruidReplacementRitual} from "@/lib/campaign/companion-return/druid-ritual";
import {getEffectiveStoryCompanionReturnState} from "@/lib/campaign/companion-return/evaluator";

const url=process.env.STORY_COMPANION_WARD_MIMIC_CONTINUATION_QA_DATABASE_URL?.trim();
const cid="0f9f1827-f3f0-43d5-b404-7ed43fe981e6",deadId="story_comp_104010fc3f806fc5";
describe.skipIf(!url)("Private ward Mímico — continuation of one genuine disposable fixture",()=>{
 test("continue genuine Captain victory with dead animal via real ritual, ward, chest and fight",async()=>{
  const parsed=new URL(url!);
  if(parsed.hostname!=="127.0.0.1"||parsed.pathname!=="/dvinte_story_ward_mimic_qa")throw Error("Only disposable dvinte_story_ward_mimic_qa");
  process.env.DATABASE_URL=url!;process.env.ANIMAL_COMPANIONS_ENABLED="true";process.env.BETTER_AUTH_SECRET="story-ward-mimic-local-disposable-synthetic";
  const {db}=await import("@/lib/db/client"),schema=await import("@/lib/db/schema"),store=await import("./store"),rules=await import("./rules");
  const raw=async()=>(await db.select().from(schema.campaign).where(eq(schema.campaign.id,cid)))[0]!;
  const first=await raw();expect(first,"specific QA campaign must exist").toBeDefined();expect(first.title).toBe("Ward Mímico QA");
  const a=first.ownerId;
  const members=async()=>db.select().from(schema.campaignMember).where(eq(schema.campaignMember.campaignId,cid));
  const participants=await members();expect(participants).toHaveLength(2);
  const peer=participants.find(m=>m.userId!==a)!;expect(peer.acceptedAt).toBeTruthy();const b=peer.userId;
  for(const [uid,name] of [[a,"Druida Ward Mímico QA"],[b,"Peer QA"]]){
    const actual=(await db.select().from(schema.user).where(eq(schema.user.id,uid)))[0]!;
    expect(actual.name).toBe(name);expect(actual.email).toBe(uid+"@example.invalid");
  }
  const full=async()=>{const row=await raw();return rules.restore(row.snapshot,row.revision,await members());};
  const initial=await full(),owner=initial.party.find(h=>h.ownerId===a)!;
  expect(owner.name).toBe("Druida Ward Mímico QA");
  expect(initial.activeChapterId).toBe("ch05-ponte-dos-exilados");expect(journeyStage(initial)?.id).toBe("bridge-captain");
  expect(initial.activeCombat?.status).toBe("party_won");expect(initial.postCombat?.active).toBe(true);expect(initial.postCombat?.secondaryEncounter).toBeUndefined();
  const dead=initial.companions!.find(c=>c.id===deadId)!;expect(dead.status).toBe("dead");expect(dead.storyPoisonWard).toBeUndefined();
  expect(dead.ownerEntityId).toBe(owner.id);expect(dead.ownerUserId).toBe(a);
  expect(initial.companionReturnState?.deathMetadataByCompanionId[deadId]).toBeDefined();
  const events=await db.select().from(schema.campaignEvent).where(eq(schema.campaignEvent.campaignId,cid));
  expect(events.some(e=>(e.command.action as {type?:string}|undefined)?.type==="act")).toBe(true);
  const global=async()=>Promise.all([db.select().from(schema.character).where(eq(schema.character.ownerId,a)),db.select().from(schema.character).where(eq(schema.character.ownerId,b)),db.select().from(schema.heroCompanion).where(eq(schema.heroCompanion.ownerUserId,a))]);
  const original=await global();
  type Cmd=Parameters<typeof store.executeCampaign>[1]["command"];
  const row=async(uid:string)=>(await store.myCampaigns(uid)).find(r=>r.id===cid)!;
  const env=async(uid:string,command:Cmd)=>{const r=await row(uid);return {campaignId:cid,sessionId:r.sessionId,expectedRevision:r.revision,key:randomUUID(),command};};
  const pilot={storyCompanionWardPilot:true as const};
  const exec=async(uid:string,command:Cmd)=>store.executeCampaign(uid,await env(uid,command),pilot);
  if(!(await row(a)).sessionId)await exec(a,{type:"open"});
  await exec(b,{type:"join"});
  await exec(b,{type:"companion-return-coop-ready",companionId:deadId,actionKind:"druid-ritual-24h"});
  const ready=await full(),evaluation=evaluateDruidReplacementRitual({save:ready,returnState:getEffectiveStoryCompanionReturnState(ready),companion:ready.companions!.find(c=>c.id===deadId)!,ownerHero:ready.party.find(h=>h.id===owner.id)!,coop:{actingUserId:a,onlineOtherUserIds:[b]}});
  expect(evaluation.blocks,"actual ritual eligibility: "+JSON.stringify(evaluation.blocks)).toEqual([]);
  const ritual=await env(a,{type:"companion-return-druid-ritual",companionId:deadId,ownerHeroId:owner.id,newSpeciesId:"fleshraker",newName:"Novo Dino Mímico QA",knownTricks:["attack","defend","heel"],bonusTricks:[],confirmedSeparateNewAnimal:true});
  const receipt=await store.executeCampaign(a,ritual,pilot);expect(await store.executeCampaign(a,ritual,pilot)).toEqual(receipt);
  const returned=(await raw()).snapshot.progress;
  expect(returned.journeyClock!.elapsedSeconds).toBe(ready.journeyClock!.elapsedSeconds+86400);
  expect(returned.companions!.find(c=>c.id===deadId)?.status).toBe("dead");
  const replacement=returned.companions!.find(c=>c.name==="Novo Dino Mímico QA")!;expect(replacement.status).toBe("active");expect(replacement.storyPoisonWard).toBeUndefined();
  const targetId=companionCombatantId(replacement.id);
  const entries=["prep:druid:3:1:neutralize-poison","prep:druid:3:0:neutralize-poison"];
  const spent=returned.partyVitals?.[owner.id]?.spentPreparedEntryIds??[];
  const entryId=entries.find(e=>!spent.includes(e));expect(entryId,"ritual does not refill C3: an actual unspent occurrence is required").toBeDefined();
  await exec(a,{type:"prepare-action",action:{kind:"cast",actorId:owner.id,targetId,spellId:"neutralize-poison",preparedEntryId:entryId!}});
  const cast=(await raw()).snapshot.progress,ward=cast.companions!.find(c=>c.id===replacement.id)!.storyPoisonWard!;
  expect(ward).toBeDefined();expect(cast.partyVitals?.[owner.id]?.spentPreparedEntryIds).toContain(entryId);
  // Normal movement, no synthetic position; current board may legitimately
  // deny the route/vision/footprint and the gate then remains NO-GO.
  await exec(a,{type:"explore-move",destination:{x:13,y:5}});
  const chest=await env(a,{type:"explore-interact",targetId:CH05_STRONGBOX_INTERACTABLE_ID});
  const opened=await store.executeCampaign(a,chest,pilot);expect(await store.executeCampaign(a,chest,pilot)).toEqual(opened);
  const active=(await raw()).snapshot.progress;
  expect(active.postCombat?.secondaryEncounter?.status).toBe("active");
  expect(active.activeCombat!.combatants.some(c=>c.companionMeta?.companionId===deadId)).toBe(false);
  const dino=active.activeCombat!.combatants.find(c=>c.id===targetId)!;expect(dino).toBeDefined();
  expect(dino.activeEffects?.find(e=>e.effectSpecId==="spell:neutralize-poison")?.remainingSeconds).toBe(ward.expiresElapsedSeconds-active.journeyClock!.elapsedSeconds);
  expect(immunityReasonForSave(dino,{source:"poison",descriptor:"poison"})).toContain("Neutralizar Veneno");
  async function win(label:string){
    for(let step=0;step<300;step++){
      const current=(await raw()).snapshot.progress.activeCombat;
      if(current?.status==="party_won")return;
      if(!current||current.status!=="active")throw Error(label+": combat ended "+current?.status);
      const req=current.interactiveRolls?.pending[0];
      if(req){
        if(req.availableAtMs>Date.now())await new Promise(r=>setTimeout(r,Math.min(11000,req.availableAtMs-Date.now()+30)));
        const unit=current.combatants.find(c=>c.id===req.actorId)!;
        const uid=req.authorizedOwnerUserId??unit.ownerId;
        expect([a,b],label+": roll owner").toContain(uid);
        await exec(uid!,{type:"act",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}});
        continue;
      }
      const unit=current.pendingAoo?current.combatants.find(c=>c.id===current.pendingAoo!.reactorId)!:currentActor(current);
      expect([a,b],label+": current owner").toContain(unit.ownerId);
      const legal=getLegalActions(current,unit.id);
      const enemies=current.combatants.filter(c=>c.team==="monsters"&&c.hp>0);
      const nearest=enemies.sort((x,y)=>Math.hypot(x.position.x-unit.position.x,x.position.y-unit.position.y)-Math.hypot(y.position.x-unit.position.x,y.position.y-unit.position.y))[0];
      const distance=(p:{x:number;y:number})=>nearest?Math.hypot(p.x-nearest.position.x,p.y-nearest.position.y):0;
      const toward=legal.filter(x=>x.type==="move"&&x.destination&&distance(x.destination)<distance(unit.position)).sort((x,y)=>distance(x.destination!)-distance(y.destination!))[0];
      const injured=current.combatants.filter(c=>c.team==="party"&&c.hp>0&&c.hp/c.maxHp<0.45).sort((x,y)=>x.hp/x.maxHp-y.hp/y.maxHp);
      const heal=legal.find(x=>(x.type==="cast"||x.type==="use-item")&&x.targetId&&injured.some(c=>c.id===x.targetId)&&(["heal","cure-critical-wounds","cure-serious-wounds","cure-moderate-wounds"].includes(x.spellId??"")||x.itemId==="potion-cure-serious"));
      const action=heal??legal.find(x=>x.type==="aoo")??legal.find(x=>x.type==="full-attack")??legal.find(x=>x.type==="attack"&&x.damageMode!=="nonlethal")??legal.find(x=>x.type==="charge")??legal.find(x=>x.type==="grapple-escape")??toward??legal.find(x=>x.type==="end-turn");
      expect(action,label+": legal action").toBeDefined();
      await exec(unit.ownerId!,{type:"act",action:action!});
    }
    throw Error(label+": exceeded 300 legal turns");
  }
  await win("Mímico");
  const settled=(await raw()).snapshot.progress;
  expect(settled.postCombat?.secondaryEncounter?.status).toBe("won");
  expect(settled.companions!.find(c=>c.id===replacement.id)?.storyPoisonWard?.expiresElapsedSeconds).toBeLessThanOrEqual(ward.expiresElapsedSeconds);
  expect(settled.partyVitals?.[owner.id]?.spentPreparedEntryIds).toContain(entryId);
  expect(settled.journeyResources?.settledKeys.filter(k=>k===CH05_STRONGBOX_MIMIC_REWARD_KEY)).toHaveLength(1);
  expect(await global()).toEqual(original);
 },300000);
});
