// Real Mesa UI smoke, synthetic loopback Postgres only. No API fallback for the owner command.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
const require=createRequire(import.meta.url);
const dbUrl=new URL(process.env.DATABASE_URL??"");
assert.equal(dbUrl.hostname,"127.0.0.1");assert.equal(dbUrl.pathname,"/dvinte_weapon_v10_qa");
const originUrl=new URL(process.env.BETTER_AUTH_URL??"");assert.equal(originUrl.hostname,"127.0.0.1");assert.equal(originUrl.protocol,"http:");
const origin=originUrl.origin;
assert.equal(process.env.GM_CAMPAIGN_ENABLED,"true");
assert.ok(process.env.BETTER_AUTH_SECRET?.includes("weapon-v10-synthetic"));
const file=process.env.WEAPON_V10_BROWSER_FIXTURE;
assert(file?.startsWith("/tmp/")&&file.endsWith(".json")&&!file.includes(".."));
const mode=process.argv[2];assert(["seed","browser"].includes(mode));
if(mode==="seed"){
  const {db}=require("../lib/db/client.ts"),schema=require("../lib/db/schema/index.ts");
  const {auth}=require("../lib/auth.ts"),store=require("../lib/server/gm-campaign/store.ts");
  const {generateCharacter}=require("../lib/game/generate-character.ts");
  const {DEFAULT_GM_CAMPAIGN_SETTINGS}=require("../lib/game/gm-campaign/types.ts");
  const {applyEconomyCommand}=require("../lib/server/economy.ts");
  const {equipItemByInstance}=require("../lib/game/inventory.ts");
  const {eq}=require("drizzle-orm");
  const {applyAction}=require("../lib/rules/combat/engine.ts");
  const {combatantAcFast}=require("../lib/rules/stat-breakdowns.ts");
  const {collectCombatSpellLightSources}=require("../lib/rules/vision.ts");
  const fixtures=[];
  for(const width of [1280,390])for(const scenario of ["brilliant","immune","cleaving"]){
    const create=async name=>{const email=randomUUID()+"@example.invalid",password=randomUUID()+"QA!";
      const {user}=await auth.api.signUpEmail({body:{name,email,password}});return {id:user.id,email,password};};
    const gm=await create("GM Weapon Command QA"),owner=await create("Clérigo Weapon Command QA"),ally=await create("Aliado Weapon Command QA");
    const base={...generateCharacter({classId:"fighter",level:13,seed:801,raceId:"human"}),id:randomUUID(),ownerId:owner.id,name:"Clérigo Weapon Command QA",
      alignment:"CM",tokenId:"solar-fighter-m",baseScores:{str:18,dex:12,con:14,int:10,wis:18,cha:12},levelScores:{wis:3},feats:["power-attack","cleave"],goldCp:50_000_000};
    const bought=applyEconomyCommand(base,{action:"compose-buy",baseId:"longsword",masterwork:true,enhancement:3,
      specialAbilityIds:["ability-weap-brilliant-energy","ability-weap-mighty-cleaving","ability-weap-defending"]});
    assert(bought.ok);const equipped=equipItemByInstance(bought.build,{slot:"weapon",instanceId:bought.ledgerEntry.instanceId});assert(equipped.ok);
    const build=equipped.build,other={...generateCharacter({classId:"fighter",level:5,seed:802,raceId:"human"}),id:randomUUID(),ownerId:ally.id,name:"Aliado Weapon Command QA",tokenId:"solar-fighter-m"};
    await db.insert(schema.character).values([build,other].map(b=>({id:b.id,ownerId:b.ownerId,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));
    const campaign=await store.createGmCampaign(gm.id,{title:"Weapon Command QA "+width,description:"Synthetic disposable",alias:"GM",
      settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:"off",enforceIlluminationConcealment:false}});
    await store.updateGmCampaign(gm.id,campaign.id,{status:"active"});
    const invite=await store.createGmInvite(gm.id,campaign.id,{expiresInHours:24,maxUses:2});
    owner.heroId=(await store.acceptGmInvite(owner.id,"Clérigo",invite.token,{alias:"Clérigo",characterId:build.id})).heroId;
    ally.heroId=(await store.acceptGmInvite(ally.id,"Aliado",invite.token,{alias:"Aliado",characterId:other.id})).heroId;
    const mapRef={kind:"blank",mode:"grid",width:14,height:10},targetId="weapon-qa-ogre",targetName="Ogro Weapon Command QA";
    const targets=[{unitId:targetId,label:targetName,source:{kind:"srd",templateId:"ogre"},team:"monsters",position:{x:4,y:4},control:"manual"}];
    if(scenario==="cleaving") for(const [i,position] of [{x:3,y:5},{x:2,y:4},{x:3,y:3}].entries())targets.push({unitId:"weapon-v10-cleave-"+i,label:"Ogro Cleave "+i,source:{kind:"srd",templateId:"ogre"},team:"monsters",position,control:"manual"});
    const draft=await store.saveGmEncounterDraft(gm.id,campaign.id,{schemaVersion:1,title:"Weapon Command QA",objective:"QA",publicDescription:"QA",mapPresetId:"blank:grid",mapRef,aiDifficulty:"adventurer",
      partySpawns:[{x:3,y:4},{x:3,y:6}],units:targets});
    const pub=await store.publishGmEncounter(gm.id,campaign.id,draft.id),session=await store.openGmSession(gm.id,campaign.id,{mapPresetId:"camp-night"});
    const snap=()=>store.readGmSessionSnapshot(gm.id,campaign.id,session.sessionId);
    const cmd=async(uid,command)=>store.executeGmSessionCommand(uid,campaign.id,session.sessionId,{expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
    await cmd(gm.id,{type:"scene_set_map",mapRef});await cmd(gm.id,{type:"scene_move_hero",heroId:owner.heroId,position:{x:3,y:4}});await cmd(gm.id,{type:"scene_move_hero",heroId:ally.heroId,position:{x:3,y:6}});
    await cmd(gm.id,{type:"start_encounter",revisionId:pub.revisionId,seed:7001,fromCurrentScene:true});
    for(const r of (await snap()).encounter.combat.interactiveRolls?.pending??[])await cmd(r.authorizedOwnerUserId??gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id}});
    const row=(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.sessionId,session.sessionId)))[0],data=structuredClone(row.data);
    data.combat.turnIndex=data.combat.initiative.findIndex(i=>i.id===owner.heroId);
    const actor=data.combat.combatants.find(c=>c.id===owner.heroId),foe=data.combat.combatants.find(c=>c.id===targetId);
    actor.position={x:3,y:4};actor.usedStandard=actor.usedMove=actor.usedFullRound=false;foe.position={x:4,y:4};foe.hp=foe.maxHp=1000;foe.alignment="CM";
    foe.armorBonus=8;foe.shieldBonus=4;foe.naturalArmor=3;foe.abilities.dex=16;foe.flatFooted=false;
    if(scenario==="immune"){foe.creatureType="Undead";foe.undead=true;}
    if(scenario==="cleaving")for(const c of data.combat.combatants)if(c.team==="monsters"){c.hp=c.maxHp=1;}
    const light=collectCombatSpellLightSources(data.combat).find(x=>x.id==="weapon-brilliant:"+actor.id);
    assert(light&&light.brightFeet===20&&light.dimFeet===40);
    let chosen,expectedAc,normalAc,baselineHp;
    for(let seed=1;seed<2000;seed++){
      data.combat.rngState=seed*9973;
      const allocated=scenario==="brilliant"?applyAction(structuredClone(data.combat),{type:"weapon-defending-allocation",actorId:owner.heroId,itemId:bought.ledgerEntry.instanceId,amount:2}):structuredClone(data.combat);
      const a=allocated.combatants.find(c=>c.id===owner.heroId),t=allocated.combatants.find(c=>c.id===targetId);
      const probe=applyAction(allocated,{type:"attack",actorId:owner.heroId,targetId,attackId:actor.weaponItemId});
      const strike=probe.log.find(e=>e.type==="hit"&&e.actorId===owner.heroId&&e.targetId===targetId);
      if(!strike)continue;
      if(scenario==="immune"&&!probe.log.some(e=>e.tag==="equipment-v10-brilliant-no-harm"))continue;
      if(scenario==="cleaving"&&probe.log.filter(e=>e.type==="cleave").length!==2)continue;
      chosen=data.combat.rngState;expectedAc=strike.dc;normalAc=combatantAcFast(t,a,"normal",0,{state:allocated,attackRange:"melee"});
      baselineHp=foe.hp;break;
    }
    assert(chosen);data.combat.rngState=chosen;
    await db.update(schema.gmEncounterRun).set({data}).where(eq(schema.gmEncounterRun.id,row.id));
    fixtures.push({width,scenario,campaignId:campaign.id,sessionId:session.sessionId,gm,owner,ally,targetId,targetName,attackId:actor.weaponItemId,instanceId:bought.ledgerEntry.instanceId,baselineHp,expectedAc,normalAc});
  }
  writeFileSync(file,JSON.stringify(fixtures),{mode:0o600,flag:"wx"});
  console.log("Synthetic desktop/mobile fixtures seeded.");process.exit(0);
}
const fixtures=JSON.parse(readFileSync(file,"utf8"));assert.deepEqual(fixtures.map(f=>f.width),[1280,1280,1280,390,390,390]);
assert(fixtures.every(f=>[f.gm,f.owner,f.ally].every(a=>a.email.endsWith("@example.invalid"))));
const {chromium}=require("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader"]});
const errors=[];
const json=async(page,path,method="GET",data)=>{const res=await page.request.fetch(origin+path,{method,headers:{origin},...(data?{data}:{}),timeout:60000});assert.equal(res.status(),200,path);return res.json();};
try{
  for(const f of fixtures){
    const base="/api/mesa/"+f.campaignId+"/sessoes/"+f.sessionId,url=origin+"/mesa/"+f.campaignId+"/sessao/"+f.sessionId;
    const account=async(a,width)=>{const ctx=await browser.newContext({viewport:{width,height:900}}),page=await ctx.newPage();
      page.setDefaultTimeout(60000);page.on("pageerror",err=>errors.push(err.message));
      await page.addInitScript(()=>document.addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent="nextjs-portal{display:none!important}";document.head.append(s)}));
      await page.route("**/*",route=>route.request().url().startsWith(origin+"/")?route.continue():route.abort());
      await json(page,"/api/auth/sign-in/email","POST",{email:a.email,password:a.password});
      await page.goto(url,{waitUntil:"domcontentloaded",timeout:120000});return page;};
    const owner=await account(f.owner,f.width),ally=await account(f.ally,f.width),gm=await account(f.gm,1280);
    const button=name=>owner.getByRole("button",{name}).filter({visible:true}).first();
    const globalBefore=await json(owner,"/api/characters");
    assert.equal(globalBefore.authenticated,true);assert.equal(globalBefore.characters.length,1);
    const before=await json(gm,base+"/snapshot"),initial=before.encounter.combat.combatants.find(c=>c.id===f.owner.heroId);
    assert.equal(initial.attacks[0].equipmentWeaponV10.version,"equipped-melee-v10-cleaving-brilliant");
    const light=before.encounter.vision?.visibleLightSources.find(x=>x.id==="weapon-brilliant:"+initial.id);
    assert(light&&light.brightFeet===20&&light.dimFeet===40);
    let mid;
    if(f.scenario==="brilliant"){
      await button(/^Armas$/).click();
      const waiter=owner.waitForResponse(r=>r.url()===origin+base+"/commands"&&r.request().method()==="POST"&&r.request().postDataJSON()?.command?.action?.type==="weapon-defending-allocation");
      await button(/^Defensora \+2 CA/).click();
      const response=await waiter;assert.equal(response.status(),200,await response.text());
      mid=await json(gm,base+"/snapshot");
      assert.deepEqual(mid.encounter.combat.combatants.find(c=>c.id===f.owner.heroId).weaponDefendingAllocation,{instanceId:f.instanceId,amount:2});
      await owner.reload({waitUntil:"domcontentloaded"});
    }
    await button(/^Atacar/).click();await button(/^Normal$/).click();
    const target=owner.getByLabel(f.width===390?"Ações contextuais e alvos":"Alvos ao alcance").getByRole("button",{name:new RegExp(f.targetName)}).first();
    const waiter=owner.waitForResponse(r=>r.url()===origin+base+"/commands"&&r.request().method()==="POST"&&r.request().postDataJSON()?.command?.action?.type==="attack");
    await target.click();const response=await waiter;assert.equal(response.status(),200,await response.text());
    mid=await json(gm,base+"/snapshot");
    const combat=mid.encounter.combat,foe=combat.combatants.find(c=>c.id===f.targetId);
    const strike=combat.log.find(e=>e.type==="hit"&&e.actorId===f.owner.heroId&&e.targetId===f.targetId);
    assert(strike);assert.equal(strike.dc,f.expectedAc);
    if(f.scenario==="brilliant"){
      assert(foe.hp<f.baselineHp);assert(f.normalAc-strike.dc>=8); // ignore armor/shield, retain other AC
      assert(strike.modifiers.some(m=>m.label==="Defensora (transferido para CA)"&&m.value===-2));
    }else if(f.scenario==="immune"){
      assert.equal(foe.hp,f.baselineHp);
      assert.equal(combat.log.filter(e=>e.tag==="equipment-v10-brilliant-no-harm").length,1);
    }else{
      assert.equal(combat.log.filter(e=>e.type==="cleave").length,2);
      assert.equal(combat.log.filter(e=>e.tag==="equipment-v10-mighty-cleaving").length,1);
    }
    const privateLogCount=combat.log.length;
    await owner.reload({waitUntil:"domcontentloaded"});
    const reload=await json(gm,base+"/snapshot");assert.equal(reload.encounter.combat.log.length,privateLogCount);
    assert.deepEqual(await json(owner,"/api/characters"),globalBefore);
    assert.equal(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    console.log("PASS Mesa V10 "+f.width+" "+f.scenario+": equip certificado, ação real, estado persistente e ficha global intacta.");
    await Promise.all([owner.context().close(),ally.context().close(),gm.context().close()]);
  }
  assert.equal(errors.length,0,errors.join("\n"));
}finally{await browser.close();}
