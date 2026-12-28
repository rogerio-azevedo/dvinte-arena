import {randomUUID} from "node:crypto";
import {eq} from "drizzle-orm";
import {describe,expect,test,vi} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {companionCombatantId} from "@/lib/rules/companions";
import type {CharacterBuild} from "@/lib/rules/types";
import {equipItem} from "@/lib/game/inventory";
import {listHeroOutOfCombatOptions} from "@/lib/campaign/out-of-combat";
import {currentActor,getLegalActions} from "@/lib/rules/combat/engine";
import {campaignActionTargetsVisible} from "@/lib/campaign/vision";
import {immunityReasonForSave} from "@/lib/rules/checks";
import {confirmDynamicCampNight,openDynamicCamp,updateDynamicCampPlan} from "@/lib/campaign/dynamic-camp";
import {journeyStage} from "@/lib/campaign/journey";
import {CH05_STRONGBOX_INTERACTABLE_ID,CH05_STRONGBOX_MIMIC_REWARD_KEY} from "@/lib/campaign/post-combat-mimic";

const url=process.env.STORY_COMPANION_WARD_MIMIC_QA_DATABASE_URL?.trim();
describe.skipIf(!url)("Story companion ward private Mímico — real disposable PG transaction",()=>{
 test("actual Chapter 1–5 route and Mímico: cast after Captain, preserve ward and slot through second encounter",async()=>{
  const parsed=new URL(url!);if(parsed.hostname!=="127.0.0.1"||parsed.pathname!=="/dvinte_story_ward_mimic_qa")throw Error("Only disposable dvinte_story_ward_mimic_qa");
  process.env.DATABASE_URL=url!;process.env.ANIMAL_COMPANIONS_ENABLED="true";process.env.BETTER_AUTH_SECRET="story-ward-mimic-local-disposable-synthetic";
  const {db}=await import("@/lib/db/client"),schema=await import("@/lib/db/schema"),store=await import("./store"),rules=await import("./rules"),companionStore=await import("../companions/store");
  const a=randomUUID(),b=randomUUID(),c=randomUUID(),emailA=a+"@example.invalid";
  await db.insert(schema.user).values([{id:a,name:"Druida Ward Mímico QA",email:emailA},{id:b,name:"Peer QA",email:b+"@example.invalid"},{id:c,name:"Peer 2 QA",email:c+"@example.invalid"}]);
  const {applyEconomyCommand}=await import("../economy");
  // Real catalog-priced, legal starting loadouts within level-13 wealth.
  // The pure economy/forging/equip path builds these synthetic characters
  // before inserting them. No mid-campaign resource grants.
  function outfit(build:CharacterBuild,forges:Array<[string,number]>,gear:string[],potions:number){
    let current={...build,goldCp:10_900_000};
    for(const [baseId,enhancement] of forges){
      const bought=applyEconomyCommand(current,{action:"compose-buy",baseId,enhancement,masterwork:true,specialAbilityIds:[]});
      if(!bought.ok)throw Error("QA forge "+baseId+": "+bought.error);
      const equipped=equipItem(bought.build,bought.ledgerEntry!.itemId);
      if(!equipped.ok)throw Error("QA equip "+baseId+": "+equipped.error);
      current={...equipped.build,goldCp:equipped.build.goldCp!};
    }
    for(const itemId of gear){
      const bought=applyEconomyCommand(current,{action:"buy",itemId,quantity:1});
      if(!bought.ok)throw Error("QA buy "+itemId+": "+bought.error);
      const equipped=equipItem(bought.build,itemId);
      if(!equipped.ok)throw Error("QA equip "+itemId+": "+equipped.error);
      current={...equipped.build,goldCp:equipped.build.goldCp!};
    }
    const bought=applyEconomyCommand(current,{action:"buy",itemId:"potion-cure-serious",quantity:potions});
    if(!bought.ok)throw Error("QA potions: "+bought.error);
    expect(bought.build.goldCp).toBeGreaterThanOrEqual(0);return bought.build;
  }
  const caster=outfit({...generateCharacter({classId:"druid",level:13,seed:1303,raceId:"human",pointBuyBudget:32,weaponId:"shortspear",armorId:"leather",shieldId:"light-wooden"}),id:randomUUID(),ownerId:a,name:"Druida Ward Mímico QA",alignment:"NB",classes:[{classId:"druid",level:13}],feats:["natural-spell","toughness","iron-will","combat-casting","dodge"],grimoire:{revision:1,preparedSpells:{"druid:1":["cure-light-wounds","cure-light-wounds"],"druid:2":["barkskin","barkskin"],"druid:3":["neutralize-poison","neutralize-poison","cure-moderate-wounds"],"druid:4":["cure-serious-wounds","cure-serious-wounds"],"druid:5":["cure-critical-wounds","cure-critical-wounds"],"druid:7":["heal"]}}},[["shortspear",2],["leather",3],["light-wooden",3]],["belt-giant-strength-4","periapt-wisdom-4","cloak-resistance-3","ring-protection-2","boots-striding"],12);
  const ally=outfit({...generateCharacter({classId:"fighter",level:13,seed:1301,raceId:"human",pointBuyBudget:32,weaponId:"greatsword",armorId:"full-plate",shieldId:null}),id:randomUUID(),ownerId:b,name:"Observador QA",feats:["weapon-focus","weapon-specialization","greater-weapon-focus","greater-weapon-specialization","improved-critical","power-attack","cleave","great-cleave","improved-initiative","iron-will","great-fortitude","toughness"],weaponFocusId:"greatsword"},[["greatsword",3],["full-plate",3]],["belt-giant-strength-6","amulet-health-4","cloak-resistance-3","ring-protection-2"],10);
  const ally2={...structuredClone(ally),id:randomUUID(),ownerId:c,name:"Segundo Guerreiro QA"};
  await db.insert(schema.character).values([caster,ally,ally2].map(c=>({id:c.id,ownerId:c.ownerId!,name:c.name,raceId:c.raceId,classId:c.classId,level:c.level,xp:c.xp,build:c})));
  const source=await companionStore.createCompanionForOwner({actor:{userId:a,email:emailA,role:"player"},ownerContext:"character",ownerEntityId:caster.id,ownerUserId:a,ownerBuild:caster,name:"Dino Ward Mímico QA",speciesId:"fleshraker",knownTricks:["attack","attack-all","defend","flank","heel","stay"],bonusTricks:["come","down"],feats:["improved-initiative"]});
  const global=async()=>Promise.all([db.select().from(schema.character).where(eq(schema.character.id,caster.id)),db.select().from(schema.character).where(eq(schema.character.id,ally.id)),db.select().from(schema.character).where(eq(schema.character.id,ally2.id)),db.select().from(schema.heroCompanion).where(eq(schema.heroCompanion.id,source.record.id))]);const original=await global();
  const cid=await store.createCampaign(a,randomUUID(),{characterId:caster.id},{version:1,difficulty:"explorer",startingLevel:13},{title:"Ward Mímico QA",alias:"Druida"});
  type Cmd=Parameters<typeof store.executeCampaign>[1]["command"];
  const row=async(uid:string)=>(await store.myCampaigns(uid)).find(r=>r.id===cid)!;
  const env=async(uid:string,command:Cmd)=>{const r=await row(uid);return {campaignId:cid,sessionId:r.sessionId,expectedRevision:r.revision,key:randomUUID(),command};};
  const pilot={storyCompanionWardPilot:true as const};
  const exec=async(uid:string,command:Cmd)=>store.executeCampaign(uid,await env(uid,command),pilot);
  const raw=async()=>(await db.select().from(schema.campaign).where(eq(schema.campaign.id,cid)))[0]!;
  await exec(a,{type:"invite",userId:b});const invitation=await row(b);
  await store.executeCampaign(b,{campaignId:cid,sessionId:null,expectedRevision:invitation.revision,key:randomUUID(),command:{type:"accept",inviteId:invitation.inviteId!,characterId:ally.id}},pilot);
  await exec(a,{type:"invite",userId:c});const invite2=await row(c);
  await store.executeCampaign(c,{campaignId:cid,sessionId:null,expectedRevision:invite2.revision,key:randomUUID(),command:{type:"accept",inviteId:invite2.inviteId!,characterId:ally2.id}},pilot);
  await exec(a,{type:"open"});await exec(b,{type:"join"});await exec(c,{type:"join"});await exec(a,{type:"roster",userIds:[a,b,c]});await exec(a,{type:"advance"});await exec(a,{type:"advance"});
  const members=async()=>db.select().from(schema.campaignMember).where(eq(schema.campaignMember.campaignId,cid));
  const full=async()=>{const r=await raw();return rules.restore(r.snapshot,r.revision,await members());};
  const initial=await full(),owner=initial.party.find(h=>h.ownerId===a)!,record=initial.companions!.find(c=>c.ownerEntityId===owner.id)!;
  const targetId=companionCombatantId(record.id),entryId="prep:druid:3:1:neutralize-poison";
  // Play every required encounter with legal turns, real owner rolls, no
  // direct DB writes or staged victories. Bound each encounter separately.
  async function win(label:string){
    for(let step=0;step<300;step++){
      const progress=(await raw()).snapshot.progress;
      const current=progress.activeCombat;
      if(current?.status==="party_won")return;
      if(!current||current.status!=="active")throw Error(label+": combat ended "+current?.status);
      const req=current.interactiveRolls?.pending[0];
      if(req){
        if(req.availableAtMs>Date.now())await new Promise(r=>setTimeout(r,Math.min(11000,req.availableAtMs-Date.now()+30)));
        const unit=current.combatants.find(c=>c.id===req.actorId)!;
        const uid=req.authorizedOwnerUserId??unit.ownerId;
        expect([a,b,c],label+": roll owner").toContain(uid);
        await exec(uid!,{type:"act",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}});
        continue;
      }
      const unit=current.pendingAoo?current.combatants.find(c=>c.id===current.pendingAoo!.reactorId)!:currentActor(current);
      expect([a,b,c],label+": current owner").toContain(unit.ownerId);
      const legal=getLegalActions(current,unit.id).filter(action=>campaignActionTargetsVisible(current,action,progress.activeCombatVision,[unit.companionMeta?.ownerCombatantId??unit.id]));
      const enemies=current.combatants.filter(c=>c.team==="monsters"&&c.hp>0);
      const nearest=enemies.sort((x,y)=>Math.hypot(x.position.x-unit.position.x,x.position.y-unit.position.y)-Math.hypot(y.position.x-unit.position.x,y.position.y-unit.position.y))[0];
      const distance=(p:{x:number;y:number})=>nearest?Math.hypot(p.x-nearest.position.x,p.y-nearest.position.y):0;
      const toward=legal.filter(x=>x.type==="move"&&x.destination&&distance(x.destination)<distance(unit.position)).sort((x,y)=>distance(x.destination!)-distance(y.destination!))[0];
      const injured=current.combatants.filter(c=>c.team==="party"&&c.hp>0&&c.hp/c.maxHp<0.45).sort((x,y)=>x.hp/x.maxHp-y.hp/y.maxHp);
      const heal=legal.find(x=>(x.type==="cast"||x.type==="use-item")&&x.targetId&&injured.some(c=>c.id===x.targetId)&&(["heal","cure-critical-wounds","cure-serious-wounds","cure-moderate-wounds"].includes(x.spellId??"")||x.itemId==="potion-cure-serious"));
      const action=heal??(unit.companionMeta
        ? legal.find(x=>x.type==="aoo")??legal.find(x=>x.type==="decline-aoo")??legal.find(x=>x.type==="grapple-escape")??legal.find(x=>x.type==="full-attack")??legal.find(x=>x.type==="attack"&&x.damageMode!=="nonlethal")??legal.find(x=>x.type==="end-turn")
        : legal.find(x=>x.type==="aoo")??legal.find(x=>x.type==="decline-aoo")??legal.find(x=>x.type==="full-attack")??legal.find(x=>x.type==="attack"&&x.damageMode!=="nonlethal")??legal.find(x=>x.type==="charge")??legal.find(x=>x.type==="grapple-escape")??toward??legal.find(x=>x.type==="end-turn"));
      expect(action,label+": legal action").toBeDefined();
      await exec(unit.ownerId!,{type:"act",action:action!});
    }
    throw Error(label+": exceeded 300 legal turns");
  }
  async function healParty(){
    for(let i=0;i<36;i++){
      const save=await full();
      let healed=false;
      // Let any conscious real owner use their own legal spell or consumable
      // on an injured ally. The druid must not cast while unconscious.
      for(const hero of save.party){
        const options=listHeroOutOfCombatOptions(save,hero.id);
        if(!options?.canActNow||!hero.ownerId)continue;
        const injured=options.targets.filter(t=>!t.dead&&(t.hp<=0||t.maxHp-t.hp>=12)).sort((x,y)=>x.hp/x.maxHp-y.hp/y.maxHp);
        if(!injured.length)continue;
        const spell=options.spells.filter(x=>x.category==="cure"&&x.preparedEntryId).find(x=>injured.some(t=>x.eligibleTargetIds.includes(t.id)));
        if(spell){
          const target=injured.find(t=>spell.eligibleTargetIds.includes(t.id))!;
          await exec(hero.ownerId,{type:"prepare-action",action:{kind:"cast",actorId:hero.id,targetId:target.id,spellId:spell.spellId,preparedEntryId:spell.preparedEntryId}});healed=true;break;
        }
        const potion=options.consumables.find(x=>x.itemId==="potion-cure-serious"&&injured.some(t=>x.eligibleTargetIds.includes(t.id)));
        if(!potion)continue;
        const target=injured.find(t=>potion.eligibleTargetIds.includes(t.id))!;
        await exec(hero.ownerId,{type:"prepare-action",action:{kind:"use-item",actorId:hero.id,targetId:target.id,itemId:potion.itemId,consumableInstanceId:potion.consumableInstanceId}});healed=true;break;
      }
      if(!healed)break;
    }
  }
  async function rest(){
    await healParty();
    const before=await full(),now=new Date().toISOString();
    const patch={retreatedToSafety:true,watchHeroIds:[],includeSpellPreparation:true};
    let seed:number|undefined;
    for(let i=1;i<10000;i++){
      const planned=updateDynamicCampPlan(openDynamicCamp(before,now,{proposerUserId:a,seedOverride:i}),patch,now);
      if(confirmDynamicCampNight(planned,now).dynamicCamp?.phase==="quiet_resolved"){seed=i;break;}
    }
    expect(seed).toBeDefined();
    const actual=globalThis.crypto.getRandomValues.bind(globalThis.crypto);
    const mocked=vi.spyOn(globalThis.crypto,"getRandomValues").mockImplementation(array=>{
      if(array instanceof Uint32Array&&array.length===1){array[0]=seed!;return array;}
      return actual(array);
    });
    try{await exec(a,{type:"dcamp-open"});}finally{mocked.mockRestore();}
    await exec(a,{type:"dcamp-plan",patch});
    await exec(b,{type:"dcamp-ready",ready:true});
    await exec(c,{type:"dcamp-ready",ready:true});
    await exec(a,{type:"dcamp-confirm"});
    expect((await raw()).snapshot.progress.dynamicCamp?.phase).toBe("quiet_resolved");
    await exec(a,{type:"dcamp-close"});
    await healParty();
  }
  const chapterIds=["ch01-estrada-da-clareira","ch02-moinho-abandonado","ch03-minas-de-cobre","ch04-cripta-sem-descanso","ch05-ponte-dos-exilados"];
  chapterIds[0]=initial.activeChapterId;
  const choices:Record<string,string>={"mara-choice":"decline","copper-parley":"truce","crypt-choice":"leave-names","crypt-riddle":"twelve","bridge-approach":"route-blockade","bridge-parley":"prioritize-trail"};
  const command={type:"prepare-action" as const,action:{kind:"cast" as const,actorId:owner.id,targetId,spellId:"neutralize-poison",preparedEntryId:entryId}};
  let castExpiry:number|undefined;
  for(let transition=0;transition<60;transition++){
    const save=await full(),stage=journeyStage(save);
    if(save.phase==="combat"){
      if(save.activeCombat?.status==="active")await win(stage?.id??save.activeChapterId);
      const won=await full();expect(won.activeCombat?.status).toBe("party_won");
      if(stage?.id==="bridge-captain")break;
      await rest();await exec(a,{type:"advance"});continue;
    }
    if(save.phase==="chapter_complete"){
      const next=chapterIds[chapterIds.indexOf(save.activeChapterId)+1];expect(next).toBeDefined();
      await exec(a,{type:"chapter",chapterId:next!});continue;
    }
    if(save.phase==="chapter_intro"||stage?.kind==="encounter"){
      if(stage?.id==="bridge-captain"){
        await healParty();
        // After the preceding legal rest, this is the supported preparation
        // scene (adjacent synthetic group). The post-victory board instead
        // enforces the actual positions and may legitimately deny touch range.
        const dino=save.companions!.find(c=>c.id===record.id)!;
        expect(dino.status,"companion must be alive before Captain").toBe("active");
        expect(dino.vitals.conditions,"pilot does not support unresolved conditions").toEqual([]);
        expect(save.partyVitals?.[owner.id]?.spentPreparedEntryIds??[],"native second C3 slot must be available").not.toContain(entryId);
        await exec(a,command);
        const cast=(await raw()).snapshot.progress,issued=cast.companions!.find(c=>c.id===record.id)!.storyPoisonWard!;
        expect(issued).toBeDefined();castExpiry=issued.expiresElapsedSeconds;
        expect(cast.partyVitals?.[owner.id]?.spentPreparedEntryIds).toContain(entryId);
      }
      await exec(a,{type:"start"});continue;
    }
    if(stage?.kind==="camp"){await exec(a,{type:"camp-watch"});await exec(a,{type:"start"});continue;}
    if(stage?.kind==="choice"){expect(choices[stage.id]).toBeDefined();await exec(a,{type:"choice",optionId:choices[stage.id]!});continue;}
    await exec(a,{type:"advance"});
  }
  const before=await full();
  expect(journeyStage(before)?.id).toBe("bridge-captain");expect(before.activeCombat?.status).toBe("party_won");
  const cast=(await raw()).snapshot.progress,ward=cast.companions!.find(c=>c.id===record.id)!.storyPoisonWard!;
  expect(castExpiry,"actual pre-Captain preparation must have occurred").toBeDefined();
  expect(ward,"protection survived actual Captain combat and settlement").toBeDefined();
  expect(ward.expiresElapsedSeconds).toBeLessThanOrEqual(castExpiry!);
  expect(cast.partyVitals?.[owner.id]?.spentPreparedEntryIds).toContain(entryId);
  // Existing map interaction coordinates, same ordinary movement and chest
  // commands as the player UI. No revealed IDs or positions staged.
  await exec(a,{type:"explore-move",destination:{x:13,y:5}});
  const chest=await env(a,{type:"explore-interact",targetId:CH05_STRONGBOX_INTERACTABLE_ID});
  const receipt=await store.executeCampaign(a,chest,pilot);
  expect(await store.executeCampaign(a,chest,pilot)).toEqual(receipt);
  const active=(await raw()).snapshot.progress;
  expect(active.postCombat?.secondaryEncounter?.status).toBe("active");
  const dino=active.activeCombat!.combatants.find(c=>c.id===targetId)!;
  expect(dino.activeEffects?.find(e=>e.effectSpecId==="spell:neutralize-poison")?.remainingSeconds).toBe(ward.expiresElapsedSeconds-active.journeyClock!.elapsedSeconds);
  expect(immunityReasonForSave(dino,{source:"poison",descriptor:"poison"})).toContain("Neutralizar Veneno");
  await win("Mímico");
  const settled=(await raw()).snapshot.progress;
  expect(settled.postCombat?.secondaryEncounter?.status).toBe("won");
  expect(settled.companions!.find(c=>c.id===record.id)?.storyPoisonWard?.expiresElapsedSeconds).toBeLessThanOrEqual(ward.expiresElapsedSeconds);
  expect(settled.partyVitals?.[owner.id]?.spentPreparedEntryIds).toContain(entryId);
  expect(settled.journeyResources?.settledKeys.filter(k=>k===CH05_STRONGBOX_MIMIC_REWARD_KEY)).toHaveLength(1);
  expect(await global()).toEqual(original);
 },900000);
});
