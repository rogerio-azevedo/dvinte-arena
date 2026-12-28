// Real Mesa UI smoke, synthetic loopback Postgres only. No API fallback for attacks.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
const require=createRequire(import.meta.url);
const dbUrl=new URL(process.env.DATABASE_URL??"");
assert.equal(dbUrl.hostname,"127.0.0.1");assert.equal(dbUrl.pathname,"/dvinte_weapon_v8_qa");
const originUrl=new URL(process.env.BETTER_AUTH_URL??"");assert.equal(originUrl.hostname,"127.0.0.1");assert.equal(originUrl.protocol,"http:");
const origin=originUrl.origin;
assert.equal(process.env.GM_CAMPAIGN_ENABLED,"true");
assert.ok(process.env.BETTER_AUTH_SECRET?.includes("weapon-v8-synthetic"));
const file=process.env.WEAPON_V8_BROWSER_FIXTURE;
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
  const fixtures=[];
  for(const width of [1280,390]){
    const create=async name=>{const email=randomUUID()+"@example.invalid",password=randomUUID()+"QA!";
      const {user}=await auth.api.signUpEmail({body:{name,email,password}});return {id:user.id,email,password};};
    const gm=await create("GM Weapon QA"),owner=await create("Clérigo Weapon QA"),ally=await create("Aliado Weapon QA");
    const base={...generateCharacter({classId:"fighter",level:8,seed:801,raceId:"human"}),id:randomUUID(),ownerId:owner.id,name:"Clérigo Weapon QA",
      alignment:"NB",tokenId:"solar-cleric-m",baseScores:{str:18,dex:18,con:14,int:10,wis:18,cha:12},levelScores:{dex:2},feats:["precise-shot","point-blank-shot"],goldCp:15_000_000};
    const bought=applyEconomyCommand(base,{action:"compose-buy",baseId:"club",masterwork:true,enhancement:1,
      specialAbilityIds:["ability-weap-vicious","ability-weap-disruption"]});
    assert(bought.ok);const equipped=equipItemByInstance(bought.build,{slot:"weapon",instanceId:bought.ledgerEntry.instanceId});assert(equipped.ok);
    const build=equipped.build,forgeBuild={...generateCharacter({classId:"fighter",level:8,seed:801,raceId:"human"}),id:randomUUID(),ownerId:owner.id,name:"Forja Weapon QA",goldCp:15_000_000},other={...generateCharacter({classId:"fighter",level:5,seed:802,raceId:"human"}),id:randomUUID(),ownerId:ally.id,name:"Aliado Weapon QA",tokenId:"solar-fighter-m"};
    await db.insert(schema.character).values([build,other,forgeBuild].map(b=>({id:b.id,ownerId:b.ownerId,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));
    const campaign=await store.createGmCampaign(gm.id,{title:"Weapon Speed QA "+width,description:"Synthetic disposable",alias:"GM",
      settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:"off",enforceIlluminationConcealment:false,rollTimerMode:"narrative-no-deadline"}});
    await store.updateGmCampaign(gm.id,campaign.id,{status:"active"});
    const invite=await store.createGmInvite(gm.id,campaign.id,{expiresInHours:24,maxUses:2});
    owner.heroId=(await store.acceptGmInvite(owner.id,"Clérigo",invite.token,{alias:"Clérigo",characterId:build.id})).heroId;
    ally.heroId=(await store.acceptGmInvite(ally.id,"Aliado",invite.token,{alias:"Aliado",characterId:other.id})).heroId;
    const mapRef={kind:"blank",mode:"grid",width:14,height:10},npcId="weapon-qa-ogre",npcName="Ogro Weapon QA",targetId=ally.heroId,targetName="Aliado";
    const draft=await store.saveGmEncounterDraft(gm.id,campaign.id,{schemaVersion:1,title:"Weapon Speed QA",objective:"QA",publicDescription:"QA",mapPresetId:"blank:grid",mapRef,aiDifficulty:"adventurer",
      partySpawns:[{x:3,y:4},{x:3,y:6}],units:[{unitId:npcId,label:npcName,source:{kind:"srd",templateId:"ogre"},team:"monsters",position:{x:7,y:4},control:"manual"}]});
    const pub=await store.publishGmEncounter(gm.id,campaign.id,draft.id),session=await store.openGmSession(gm.id,campaign.id,{mapPresetId:"camp-night"});
    const snap=()=>store.readGmSessionSnapshot(gm.id,campaign.id,session.sessionId);
    const cmd=async(uid,command)=>store.executeGmSessionCommand(uid,campaign.id,session.sessionId,{expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
    await cmd(gm.id,{type:"scene_set_map",mapRef});await cmd(gm.id,{type:"scene_move_hero",heroId:owner.heroId,position:{x:3,y:4}});await cmd(gm.id,{type:"scene_move_hero",heroId:ally.heroId,position:{x:3,y:6}});
    await cmd(gm.id,{type:"start_encounter",revisionId:pub.revisionId,seed:7001,fromCurrentScene:true});
    for(const r of (await snap()).encounter.combat.interactiveRolls?.pending??[])await cmd(r.authorizedOwnerUserId??gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id}});
    const row=(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.sessionId,session.sessionId)))[0],data=structuredClone(row.data);
    data.combat.turnIndex=data.combat.initiative.findIndex(i=>i.id===owner.heroId);
    const actor=data.combat.combatants.find(c=>c.id===owner.heroId),foe=data.combat.combatants.find(c=>c.id===targetId);
    actor.position={x:3,y:4};actor.usedStandard=actor.usedMove=actor.usedFullRound=false;foe.position={x:4,y:4};foe.hp=foe.maxHp=1000;foe.alignment="CM";foe.team="monsters";foe.undead=true;foe.creatureType="Undead";foe.saves={fort:0,ref:0,will:100};foe.naturalArmor=0;foe.wornArmorBonus=0;foe.wornShieldBonus=0;foe.abilities.dex=1;
    await db.update(schema.gmEncounterRun).set({data}).where(eq(schema.gmEncounterRun.id,row.id));
    fixtures.push({width,campaignId:campaign.id,sessionId:session.sessionId,gm,owner,ally,targetId,targetName,attackId:actor.weaponItemId,forgeBuildId:forgeBuild.id});
  }
  writeFileSync(file,JSON.stringify(fixtures),{mode:0o600,flag:"wx"});
  console.log("Synthetic desktop/mobile fixtures seeded.");process.exit(0);
}
const fixtures=JSON.parse(readFileSync(file,"utf8"));assert.deepEqual(fixtures.map(f=>f.width),[1280,390]);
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
    const target=()=>owner.getByLabel(f.width===390?"Ações contextuais e alvos":"Alvos ao alcance").getByRole("button",{name:new RegExp(f.targetName)}).first();
    const button=name=>owner.getByRole("button",{name}).filter({visible:true}).first();
    const action=async type=>{const waiter=owner.waitForResponse(r=>r.url()===origin+base+"/commands"&&r.request().method()==="POST"&&r.request().postDataJSON()?.command?.action?.type===type);
      await target().click();const response=await waiter;assert.equal(response.status(),200,await response.text());const wire=response.request().postDataJSON();
      assert.equal(wire.command.action.actorId,f.owner.heroId);assert.equal(wire.command.action.targetId,f.targetId);assert.equal(wire.command.action.attackId,f.attackId);return wire;};
    await button(/^Atacar/).click();await button(/^Normal$/).click();
    await action("attack");
    const mid=await json(gm,base+"/snapshot"),actor=mid.encounter.combat.combatants.find(c=>c.id===f.owner.heroId);
    assert.equal(actor.attacks[0].equipmentWeaponV8.version,"equipped-melee-v8-vicious-disruption");
    assert(mid.encounter.combat.log.some(e=>e.tag==="equipment-v8-vicious"&&e.dice?.length===2));
    assert(mid.encounter.combat.log.some(e=>e.tag==="equipment-v8-vicious-self"&&e.dice?.length===1));
    const req=mid.encounter.combat.interactiveRolls.pending.find(r=>r.continuation.kind==="weapon-disruption-save");
    assert(req&&req.actorId===f.ally.heroId&&req.dc===14);
    const otherView=await json(owner,base+"/snapshot");
    assert(!otherView.encounter.combat.interactiveRolls.pending.some(r=>r.id===req.id));
    await ally.reload({waitUntil:"domcontentloaded"});
    const waiter=ally.waitForResponse(r=>r.url()===origin+base+"/commands"&&r.request().method()==="POST"&&r.request().postDataJSON()?.command?.action?.type==="resolve-roll");
    await ally.getByRole("button",{name:/Rolar d20/}).filter({visible:true}).first().click();
    const saved=await waiter;assert.equal(saved.status(),200,await saved.text());
    assert.equal(saved.request().postDataJSON().command.action.rollRequestId,req.id);
    const end=await json(gm,base+"/snapshot");
    assert.equal(end.encounter.combat.log.filter(ev=>ev.tag==="equipment-v8-disruption").length,1);
    assert.equal(end.encounter.combat.log.filter(ev=>ev.tag==="equipment-v8-vicious-self").length,1);
    assert.equal(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    console.log("PASS Mesa UI "+f.width+": ataque, Vicious 2d6+1d6, Disruption CD14, reload, roll privado.");
    await owner.goto(origin+"/characters/"+f.forgeBuildId,{waitUntil:"domcontentloaded",timeout:120000});
    await owner.getByRole("button",{name:"Loja",exact:true}).click();
    await owner.getByRole("tab",{name:"Forja & Materiais"}).click();
    const chooseBase=async(query,name)=>{
      const input=owner.getByRole("combobox",{name:"Item Base"});
      await input.click();await input.fill(query);
      await owner.getByRole("option",{name}).first().click();
    };
    await chooseBase("longsword",/^Espada longa/i);
    await owner.getByRole("button",{name:"Vicious (+1)",exact:true}).waitFor();
    assert.equal(await owner.getByRole("button",{name:"Disruption (+2)",exact:true}).count(),0);
    await chooseBase("club",/^Clava\s/);
    await owner.getByRole("button",{name:"Disruption (+2)",exact:true}).click();
    await owner.getByRole("button",{name:"Vicious (+1)",exact:true}).click();
    const shopResponse=owner.waitForResponse(r=>r.url()===origin+"/api/characters/"+f.forgeBuildId+"/shop"&&r.request().method()==="POST");
    await owner.getByRole("button",{name:/Comprar por/}).click();
    const receipt=await shopResponse;assert.equal(receipt.status(),200,await receipt.text());
    const purchased=await receipt.json();
    assert(purchased.ledgerEntry.itemId.includes("--ab-ability-weap-disruption")&&purchased.ledgerEntry.itemId.includes("--ab-ability-weap-vicious"));
    console.log("PASS Forja UI "+f.width+": Disruption oculto em espada, compra autêntica de clava com Vicious e Disruption.");
    await Promise.all([owner.context().close(),ally.context().close(),gm.context().close()]);
  }
  assert.equal(errors.length,0,errors.join("\n"));
}finally{await browser.close();}

