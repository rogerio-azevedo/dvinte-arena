import {randomUUID} from "node:crypto";
import {eq} from "drizzle-orm";
import {describe,expect,test,vi} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {companionCombatantId} from "@/lib/rules/companions";
import type {CharacterBuild} from "@/lib/rules/types";
import {currentActor,getLegalActions} from "@/lib/rules/combat/engine";
import {immunityReasonForSave} from "@/lib/rules/checks";
import {confirmDynamicCampNight,openDynamicCamp,updateDynamicCampPlan} from "@/lib/campaign/dynamic-camp";
import {getDynamicCampEventById} from "@/lib/campaign/dynamic-camp-catalog";

const url=process.env.STORY_COMPANION_WARD_C2C_QA_DATABASE_URL?.trim();
describe.skipIf(!url)("Story companion ward private C2c — real disposable PG transaction",()=>{
 test.each(["quiet","threat","live","defeat"] as const)("real camp %s: canonical clock, exact slot and protection lifecycle",async(mode)=>{
  const parsed=new URL(url!);if(parsed.hostname!=="127.0.0.1"||parsed.pathname!=="/dvinte_story_ward_c2c_qa")throw Error("Only disposable dvinte_story_ward_c2c_qa");
  process.env.DATABASE_URL=url!;process.env.ANIMAL_COMPANIONS_ENABLED="true";process.env.BETTER_AUTH_SECRET="story-ward-c2c-local-disposable-synthetic";
  const {db}=await import("@/lib/db/client"),schema=await import("@/lib/db/schema"),store=await import("./store"),rules=await import("./rules"),companionStore=await import("../companions/store");
  const a=randomUUID(),b=randomUUID(),emailA=a+"@example.invalid";
  await db.insert(schema.user).values([{id:a,name:"Druida Ward C2c QA",email:emailA},{id:b,name:"Peer QA",email:b+"@example.invalid"}]);
  const caster:CharacterBuild={...generateCharacter({classId:"druid",level:13,seed:1303}),id:randomUUID(),ownerId:a,name:"Druida Ward C2c QA",alignment:"NB",classes:(mode==="live"||mode==="defeat")?[{classId:"druid",level:13}]:[{classId:"druid",level:8},{classId:"warshaper",level:5}],feats:["natural-spell","toughness","iron-will","combat-casting","dodge"],grimoire:{revision:1,preparedSpells:{"druid:3":["neutralize-poison","neutralize-poison"]}}};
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
  expect(issued.casterLevel).toBe((mode==="live"||mode==="defeat")?13:8);expect(issued.expiresElapsedSeconds).toBe((mode==="live"||mode==="defeat")?7806:4806);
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
    if((mode==="live"||mode==="defeat")&&draw.dynamicCamp?.phase==="event_cue"&&draw.dynamicCamp.revealedEventId==="camp-wolf-ring"&&draw.dynamicCamp.interruptAfterMinutes!<110){chosenSeed=seed;break;}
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
  if(mode==="live"||mode==="defeat"){
    expect(settled.journeyClock!.elapsedSeconds).toBeLessThan(issued.expiresElapsedSeconds);
    expect(settled.companions!.find(c=>c.id===record.id)?.storyPoisonWard?.expiresElapsedSeconds).toBe(issued.expiresElapsedSeconds);
  }else{
    expect(settled.journeyClock!.elapsedSeconds).toBeGreaterThan(issued.expiresElapsedSeconds);
    expect(settled.companions!.find(c=>c.id===record.id)?.storyPoisonWard).toBeUndefined();
  }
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
    expect(progress.partyVitals?.[owner.id]?.spentPreparedEntryIds).toContain(entryId);
    if(mode!=="live"&&mode!=="defeat"){
      expect(dino.activeEffects?.some(e=>e.effectSpecId==="spell:neutralize-poison")??false).toBe(false);
    }else{
      expect(dino.activeEffects?.find(e=>e.effectSpecId==="spell:neutralize-poison")?.remainingSeconds).toBe(issued.expiresElapsedSeconds-progress.journeyClock!.elapsedSeconds);
      expect(immunityReasonForSave(dino,{source:"poison",descriptor:"poison"})).toContain("Neutralizar Veneno");
      // Actually play legal turns. For the defeat fixture the party deliberately
      // does not attack; no HP/outcome/roll writes are permitted. A real clock
      // timeout is tested during initiative, not via a fabricated deadline.
      async function play(outcome:"win"|"lose"){
        for(let step=0;step<300;step++){
          const current=(await raw()).snapshot.progress.dynamicCamp?.nightCombat;
          if(!current||current.status!=="active")return;
          const req=current.interactiveRolls?.pending[0];
          if(req){
            if(req.availableAtMs>Date.now())await new Promise(r=>setTimeout(r,Math.min(11000,req.availableAtMs-Date.now()+30)));
            const unit=current.combatants.find(c=>c.id===req.actorId)!;
            const uid=req.authorizedOwnerUserId??unit.ownerId;
            expect([a,b]).toContain(uid);
            await exec(uid!,{type:"dcamp-act",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}});
            continue;
          }
          const unit=current.pendingAoo?current.combatants.find(c=>c.id===current.pendingAoo!.reactorId)!:currentActor(current);
          expect([a,b]).toContain(unit.ownerId);
          const legal=getLegalActions(current,unit.id);
          const enemies=current.combatants.filter(c=>c.team==="monsters"&&c.hp>0);
          const nearest=enemies.sort((x,y)=>Math.hypot(x.position.x-unit.position.x,x.position.y-unit.position.y)-Math.hypot(y.position.x-unit.position.x,y.position.y-unit.position.y))[0];
          const distance=(p:{x:number;y:number})=>nearest?Math.hypot(p.x-nearest.position.x,p.y-nearest.position.y):0;
          const toward=legal.filter(x=>x.type==="move"&&x.destination&&distance(x.destination)<distance(unit.position)).sort((x,y)=>distance(x.destination!)-distance(y.destination!))[0];
          const end=legal.find(x=>x.type==="end-turn");
          const decline=legal.find(x=>x.type==="decline-aoo");
          // Preserve the valuable ward-bearing animal during the winning case:
          // let the two heroes attack rather than send the companion ahead.
          const action=outcome==="lose" ? decline??toward??end : unit.companionMeta?decline??end:
            legal.find(x=>x.type==="aoo")??legal.find(x=>x.type==="full-attack")??legal.find(x=>x.type==="attack"&&x.damageMode!=="nonlethal")??legal.find(x=>x.type==="charge")??legal.find(x=>x.type==="grapple-escape")??toward??end;
          expect(action).toBeDefined();
          await exec(unit.ownerId!,{type:"dcamp-act",action:action!});
        }
        throw Error("Real camp fight exceeded 300 legal turns");
      }
      if(mode==="defeat"){
        const pending=combat.interactiveRolls!.pending.find(r=>r.deadlineAtMs!==null)!;
        expect(pending).toBeDefined();
        await new Promise(resolve=>setTimeout(resolve,Math.max(0,pending.deadlineAtMs!-Date.now()+80)));
        expect(await store.expireCoopCampaignRollsIfDue(a,cid,pilot)).toBe(true);
        const afterTimeout=(await raw()).snapshot.progress;
        expect(afterTimeout.dynamicCamp?.nightCombat?.combatants.find(c=>c.id===targetId)?.activeEffects?.some(e=>e.effectSpecId==="spell:neutralize-poison")).toBe(true);
        await play("lose");
        const lost=(await raw()).snapshot.progress;
        expect(lost.dynamicCamp?.nightCombat?.status).toBe("party_lost");
        expect(lost.companionReturnState?.deathMetadataByCompanionId[record.id]).toBeUndefined();
        const retry=await env(a,{type:"dcamp-retry"});
        const retried=await store.executeCampaign(a,retry,pilot);
        expect(await store.executeCampaign(a,retry,pilot)).toEqual(retried);
        const next=(await raw()).snapshot.progress;
        expect(next.dynamicCamp?.nightCheckpoint?.attempt).toBe(2);
        expect(next.dynamicCamp?.nightCombat?.status).toBe("active");
        expect(next.companions?.find(c=>c.id===record.id)?.storyPoisonWard?.expiresElapsedSeconds).toBe(issued.expiresElapsedSeconds);
        expect(next.dynamicCamp?.nightCombat?.combatants.find(c=>c.id===targetId)?.activeEffects?.find(e=>e.effectSpecId==="spell:neutralize-poison")?.remainingSeconds).toBe(issued.expiresElapsedSeconds-next.journeyClock!.elapsedSeconds);
        expect(next.partyVitals?.[owner.id]?.spentPreparedEntryIds).toContain(entryId);
        await play("lose");
        const beforeAcceptance=(await raw()).snapshot.progress;
        expect(beforeAcceptance.dynamicCamp?.nightCombat?.status).toBe("party_lost");
        const accept=await env(a,{type:"dcamp-accept-defeat"}),accepted=await store.executeCampaign(a,accept,pilot);
        expect(await store.executeCampaign(a,accept,pilot)).toEqual(accepted);
        const final=(await raw()).snapshot.progress;
        expect(final.dynamicCamp).toBeNull();
        expect(final.journeyClock!.elapsedSeconds).toBeGreaterThanOrEqual(beforeAcceptance.journeyClock!.elapsedSeconds);
        expect(final.partyVitals?.[owner.id]?.spentPreparedEntryIds).toContain(entryId);
        const settledDino=final.companions!.find(c=>c.id===record.id)!;
        const dead=beforeAcceptance.dynamicCamp!.nightCombat!.combatants.find(c=>c.id===targetId)!;
        if(dead.hp<=-10||dead.conditions.includes("dead")){
          expect(settledDino.status).toBe("dead");
          expect(settledDino.storyPoisonWard).toBeUndefined();
          expect(final.companionReturnState?.deathMetadataByCompanionId[record.id]?.deathAtElapsedSeconds).toBe(final.journeyClock!.elapsedSeconds);
        }else{
          expect(settledDino.status).toBe("active");
          if(settledDino.storyPoisonWard)expect(settledDino.storyPoisonWard.expiresElapsedSeconds).toBeLessThanOrEqual(issued.expiresElapsedSeconds);
        }
        expect(await global()).toEqual(original);
        return;
      }
      await play("win");
      const victorious=(await raw()).snapshot.progress;
      expect(victorious.dynamicCamp?.phase).toBe("post_event");
      expect(victorious.dynamicCamp?.nightCombat).toBeNull();
      expect(victorious.journeyClock!.elapsedSeconds).toBeGreaterThan(progress.journeyClock!.elapsedSeconds);
      expect(victorious.partyVitals?.[owner.id]?.spentPreparedEntryIds).toContain(entryId);
      const survivor=victorious.companions!.find(c=>c.id===record.id)!;
      if(survivor.status==="active"){
        expect(survivor.storyPoisonWard?.expiresElapsedSeconds).toBeLessThanOrEqual(issued.expiresElapsedSeconds);
        expect(survivor.storyPoisonWard).toBeDefined();
      }else{
        expect(survivor.status).toBe("dead");
        expect(survivor.storyPoisonWard).toBeUndefined();
        expect(victorious.companionReturnState?.deathMetadataByCompanionId[record.id]?.deathAtElapsedSeconds).toBe(victorious.journeyClock!.elapsedSeconds);
      }
      await exec(a,{type:"dcamp-resume-rest"});
      const rested=(await raw()).snapshot.progress;
      expect(rested.dynamicCamp?.phase).toBe("completed_summary");
      expect(rested.journeyClock!.elapsedSeconds).toBeGreaterThan(issued.expiresElapsedSeconds);
      expect(rested.companions!.find(c=>c.id===record.id)?.storyPoisonWard).toBeUndefined();
      expect(rested.partyVitals?.[owner.id]?.spentPreparedEntryIds).toContain(entryId);
      await exec(a,{type:"dcamp-close"});
      await exec(a,{type:"start"});
      const next=(await raw()).snapshot.progress.activeCombat!;
      expect(next.combatants.find(c=>c.id===targetId)?.activeEffects?.some(e=>e.effectSpecId==="spell:neutralize-poison")??false).toBe(false);
    }
  }
  expect(await global()).toEqual(original);
 },240000);
});
