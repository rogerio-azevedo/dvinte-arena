import {randomUUID} from "node:crypto";
import {eq} from "drizzle-orm";
import {describe,expect,test} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {companionCombatantId} from "@/lib/rules/companions";
import type {CharacterBuild} from "@/lib/rules/types";
import {equipItem} from "@/lib/game/inventory";
import {currentActor,getLegalActions} from "@/lib/rules/combat/engine";
import {immunityReasonForSave} from "@/lib/rules/checks";

const url=process.env.STORY_COMPANION_WARD_DEATH_QA_DATABASE_URL?.trim();
describe.skipIf(!url)("Story companion ward private Death — real disposable PG transaction",()=>{
 test("actual companion casualty, settlement, separate druid replacement and next encounter",async()=>{
  const parsed=new URL(url!);if(parsed.hostname!=="127.0.0.1"||parsed.pathname!=="/dvinte_story_ward_death_qa")throw Error("Only disposable dvinte_story_ward_death_qa");
  process.env.DATABASE_URL=url!;process.env.ANIMAL_COMPANIONS_ENABLED="true";process.env.BETTER_AUTH_SECRET="story-ward-death-local-disposable-synthetic";
  const {db}=await import("@/lib/db/client"),schema=await import("@/lib/db/schema"),store=await import("./store"),rules=await import("./rules"),companionStore=await import("../companions/store");
  const a=randomUUID(),b=randomUUID(),emailA=a+"@example.invalid";
  await db.insert(schema.user).values([{id:a,name:"Druida Ward Death QA",email:emailA},{id:b,name:"Peer QA",email:b+"@example.invalid"}]);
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
  const caster=outfit({...generateCharacter({classId:"druid",level:13,seed:1303,raceId:"human",pointBuyBudget:32,weaponId:"shortspear",armorId:"leather",shieldId:"light-wooden"}),id:randomUUID(),ownerId:a,name:"Druida Ward Death QA",alignment:"NB",classes:[{classId:"druid",level:5},{classId:"fighter",level:8}],feats:["natural-spell","toughness","iron-will","combat-casting","dodge"],grimoire:{revision:1,preparedSpells:{"druid:1":["cure-light-wounds","cure-light-wounds"],"druid:2":["barkskin","barkskin"],"druid:3":["neutralize-poison","neutralize-poison"]}}},[["shortspear",3],["leather",3],["light-wooden",3]],["belt-giant-strength-4","periapt-wisdom-4","cloak-resistance-3","ring-protection-2","boots-striding"],10);
  const ally=outfit({...generateCharacter({classId:"fighter",level:13,seed:1301,raceId:"human",pointBuyBudget:32,weaponId:"greatsword",armorId:"full-plate",shieldId:null}),id:randomUUID(),ownerId:b,name:"Observador QA",feats:["weapon-focus","weapon-specialization","greater-weapon-focus","greater-weapon-specialization","improved-critical","power-attack","cleave","great-cleave","improved-initiative","iron-will","great-fortitude","toughness"],weaponFocusId:"greatsword"},[["greatsword",3],["full-plate",3]],["belt-giant-strength-6","amulet-health-4","cloak-resistance-3","ring-protection-2"],10);
  await db.insert(schema.character).values([caster,ally].map(c=>({id:c.id,ownerId:c.ownerId!,name:c.name,raceId:c.raceId,classId:c.classId,level:c.level,xp:c.xp,build:c})));
  const source=await companionStore.createCompanionForOwner({actor:{userId:a,email:emailA,role:"player"},ownerContext:"character",ownerEntityId:caster.id,ownerUserId:a,ownerBuild:caster,name:"Dino Ward Death QA",speciesId:"fleshraker",knownTricks:["attack","attack-all","defend","flank","heel","stay"],bonusTricks:["come"],feats:["improved-initiative"]});
  const global=async()=>Promise.all([db.select().from(schema.character).where(eq(schema.character.id,caster.id)),db.select().from(schema.heroCompanion).where(eq(schema.heroCompanion.id,source.record.id))]);const original=await global();
  const cid=await store.createCampaign(a,randomUUID(),{characterId:caster.id},{version:1,difficulty:"heroic",startingLevel:13},{title:"Ward Death QA",alias:"Druida"});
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
  const r=await raw(),full=rules.restore(r.snapshot,r.revision,members);
  const owner=full.party.find(h=>h.ownerId===a)!,record=full.companions!.find(c=>c.ownerEntityId===owner.id)!;
  const targetId=companionCombatantId(record.id),entryId="prep:druid:3:1:neutralize-poison";
  await exec(a,{type:"prepare-action",action:{kind:"cast",actorId:owner.id,targetId,spellId:"neutralize-poison",preparedEntryId:entryId}});
  const issued=(await raw()).snapshot.progress.companions!.find(c=>c.id===record.id)!.storyPoisonWard!;
  expect(issued.casterLevel).toBe(5);
  await exec(a,{type:"start"});
  const first=(await raw()).snapshot.progress.activeCombat!;
  expect(immunityReasonForSave(first.combatants.find(c=>c.id===targetId)!,{source:"poison",descriptor:"poison"})).toContain("Neutralizar Veneno");
  // Real ordinary encounter: scout with the protected animal while the
  // two heroes hold their ground; if it becomes a permanent combat casualty,
  // finish the encounter using legal actions. No mutation of HP, death,
  // conditions, damage, opponent RNG, saved positions, or receipts.
  let casualty=false;
  for(let step=0;step<300;step++){
    const current=(await raw()).snapshot.progress.activeCombat!;
    const companion=current.combatants.find(c=>c.id===targetId)!;
    if(companion.hp<=-10||companion.conditions.includes("dead"))casualty=true;
    if(current.status!=="active")break;
    const req=current.interactiveRolls?.pending[0];
    if(req){
      if(req.availableAtMs>Date.now())await new Promise(r=>setTimeout(r,Math.min(11000,req.availableAtMs-Date.now()+30)));
      const unit=current.combatants.find(c=>c.id===req.actorId)!;
      const uid=req.authorizedOwnerUserId??unit.ownerId;
      expect([a,b]).toContain(uid);
      await exec(uid!,{type:"act",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}});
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
    const injured=current.combatants.filter(c=>c.team==="party"&&!c.companionMeta&&c.hp>0&&c.hp/c.maxHp<0.55);
    const heal=legal.find(x=>(x.type==="cast"||x.type==="use-item")&&x.targetId&&injured.some(c=>c.id===x.targetId)&&(["cure-light-wounds","cure-moderate-wounds","cure-serious-wounds"].includes(x.spellId??"")||x.itemId==="potion-cure-serious"));
    // Defend the two heroes against separate threats rather than spending
    // all their turns idle. The companion scouts; a casualty still has to
    // occur through actual enemy attacks and no roll is overridden.
    const separated=(id:string|undefined)=>{const enemy=enemies.find(c=>c.id===id);return !!enemy&&Math.max(Math.abs(enemy.position.x-companion.position.x),Math.abs(enemy.position.y-companion.position.y))>2;};
    const defend=legal.find(x=>x.type==="aoo"&&separated(x.targetId))??legal.find(x=>x.type==="full-attack"&&separated(x.targetId))??legal.find(x=>x.type==="attack"&&x.damageMode!=="nonlethal"&&separated(x.targetId))??legal.find(x=>x.type==="grapple-escape")??legal.find(x=>x.type==="decline-aoo")??end;
    const action=heal??(!casualty?(unit.id===targetId?(toward??end):defend):
      legal.find(x=>x.type==="aoo")??legal.find(x=>x.type==="full-attack")??legal.find(x=>x.type==="attack"&&x.damageMode!=="nonlethal")??legal.find(x=>x.type==="charge")??legal.find(x=>x.type==="grapple-escape")??toward??end);
    expect(action).toBeDefined();
    await exec(unit.ownerId!,{type:"act",action:action!});
  }
  const won=(await raw()).snapshot.progress;
  expect(casualty,"the real monster actions must actually kill the companion; otherwise this scenario is not proved").toBe(true);
  expect(won.activeCombat?.status).toBe("party_won");
  expect(won.companions!.find(c=>c.id===record.id)?.status).toBe("dead");
  expect(won.companions!.find(c=>c.id===record.id)?.storyPoisonWard).toBeUndefined();
  expect(won.companionReturnState?.deathMetadataByCompanionId[record.id]).toBeDefined();
  expect(won.partyVitals?.[owner.id]?.spentPreparedEntryIds).toContain(entryId);
  await exec(b,{type:"companion-return-coop-ready",companionId:record.id,actionKind:"druid-ritual-24h"});
  const oldClock=(await raw()).snapshot.progress.journeyClock!.elapsedSeconds;
  const ritual=await env(a,{type:"companion-return-druid-ritual",companionId:record.id,ownerHeroId:owner.id,newSpeciesId:"wolf",newName:"New QA Wolf",knownTricks:["attack","defend","heel"],bonusTricks:[],confirmedSeparateNewAnimal:true});
  const receipt=await store.executeCampaign(a,ritual,pilot);
  expect(await store.executeCampaign(a,ritual,pilot)).toEqual(receipt);
  const returned=(await raw()).snapshot.progress;
  expect(returned.journeyClock!.elapsedSeconds).toBe(oldClock+86400);
  expect(returned.companions!.find(c=>c.id===record.id)?.status).toBe("dead");
  const wolf=returned.companions!.find(c=>c.name==="New QA Wolf")!;
  expect(wolf.id).not.toBe(record.id);expect(wolf.storyPoisonWard).toBeUndefined();
  await exec(a,{type:"advance"});await exec(a,{type:"chapter",chapterId:"ch02-moinho-abandonado"});await exec(a,{type:"advance"});await exec(a,{type:"start"});
  const next=(await raw()).snapshot.progress.activeCombat!;
  expect(next.combatants.some(c=>c.id===targetId)).toBe(false);
  const replacement=next.combatants.find(c=>c.companionMeta?.companionId===wolf.id)!;expect(replacement).toBeDefined();
  expect(replacement.activeEffects?.some(e=>e.effectSpecId==="spell:neutralize-poison")??false).toBe(false);
  expect(await global()).toEqual(original);
 },300000);
});
