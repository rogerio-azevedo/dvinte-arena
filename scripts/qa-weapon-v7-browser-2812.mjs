// Real Mesa UI smoke, synthetic loopback Postgres only. No API fallback for attacks.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
const require=createRequire(import.meta.url);
const dbUrl=new URL(process.env.DATABASE_URL??"");
assert.equal(dbUrl.hostname,"127.0.0.1");assert.equal(dbUrl.pathname,"/dvinte_weapon_v7_qa");
const originUrl=new URL(process.env.BETTER_AUTH_URL??"");assert.equal(originUrl.hostname,"127.0.0.1");assert.equal(originUrl.protocol,"http:");
const origin=originUrl.origin;
assert.equal(process.env.GM_CAMPAIGN_ENABLED,"true");
assert.ok(process.env.BETTER_AUTH_SECRET?.includes("weapon-v7-synthetic"));
const file=process.env.WEAPON_V7_BROWSER_FIXTURE;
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
  const fixtures=[];
  for(const width of [1280,390])for(const kind of ["wounding","thundering"]){
    const create=async name=>{const email=randomUUID()+"@example.invalid",password=randomUUID()+"QA!";
      const {user}=await auth.api.signUpEmail({body:{name,email,password}});return {id:user.id,email,password};};
    const gm=await create("GM Weapon QA"),owner=await create("Clérigo Weapon QA"),ally=await create("Aliado Weapon QA");
    const base={...generateCharacter({classId:"fighter",level:8,seed:801,raceId:"human"}),id:randomUUID(),ownerId:owner.id,name:"Clérigo Weapon QA",
      alignment:"NB",tokenId:"solar-cleric-m",baseScores:{str:18,dex:18,con:14,int:10,wis:18,cha:12},levelScores:{dex:2},feats:["precise-shot","point-blank-shot"],goldCp:15_000_000};
    const bought=applyEconomyCommand(base,{action:"compose-buy",baseId:kind==="wounding"?"longsword":"dart",masterwork:true,enhancement:1,
      specialAbilityIds:kind==="wounding"?["ability-weap-wounding"]:["ability-weap-distance","ability-weap-thundering"]});
    assert(bought.ok);const equipped=equipItemByInstance(bought.build,{slot:"weapon",instanceId:bought.ledgerEntry.instanceId});assert(equipped.ok);
    const build=equipped.build,forgeBuild={...generateCharacter({classId:"fighter",level:8,seed:801,raceId:"human"}),id:randomUUID(),ownerId:owner.id,name:"Forja Weapon QA",goldCp:15_000_000},other={...generateCharacter({classId:"fighter",level:5,seed:802,raceId:"human"}),id:randomUUID(),ownerId:ally.id,name:"Aliado Weapon QA",tokenId:"solar-fighter-m"};
    await db.insert(schema.character).values([build,other,forgeBuild].map(b=>({id:b.id,ownerId:b.ownerId,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));
    const campaign=await store.createGmCampaign(gm.id,{title:"Weapon Speed QA "+width,description:"Synthetic disposable",alias:"GM",
      settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:"off",enforceIlluminationConcealment:false}});
    await store.updateGmCampaign(gm.id,campaign.id,{status:"active"});
    const invite=await store.createGmInvite(gm.id,campaign.id,{expiresInHours:24,maxUses:2});
    owner.heroId=(await store.acceptGmInvite(owner.id,"Clérigo",invite.token,{alias:"Clérigo",characterId:build.id})).heroId;
    ally.heroId=(await store.acceptGmInvite(ally.id,"Aliado",invite.token,{alias:"Aliado",characterId:other.id})).heroId;
    const mapRef={kind:"blank",mode:"grid",width:18,height:10},targetId="weapon-qa-ogre",targetName="Ogro Weapon QA";
    const draft=await store.saveGmEncounterDraft(gm.id,campaign.id,{schemaVersion:1,title:"Weapon Speed QA",objective:"QA",publicDescription:"QA",mapPresetId:"blank:grid",mapRef,aiDifficulty:"adventurer",
      partySpawns:[{x:3,y:4},{x:3,y:6}],units:[{unitId:targetId,label:targetName,source:{kind:"srd",templateId:"ogre"},team:"monsters",position:kind==="wounding"?{x:4,y:4}:{x:15,y:4},control:"manual"}]});
    const pub=await store.publishGmEncounter(gm.id,campaign.id,draft.id),session=await store.openGmSession(gm.id,campaign.id,{mapPresetId:"camp-night"});
    const snap=()=>store.readGmSessionSnapshot(gm.id,campaign.id,session.sessionId);
    const cmd=async(uid,command)=>store.executeGmSessionCommand(uid,campaign.id,session.sessionId,{expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
    await cmd(gm.id,{type:"scene_set_map",mapRef});await cmd(gm.id,{type:"scene_move_hero",heroId:owner.heroId,position:{x:3,y:4}});await cmd(gm.id,{type:"scene_move_hero",heroId:ally.heroId,position:{x:3,y:6}});
    await cmd(gm.id,{type:"start_encounter",revisionId:pub.revisionId,seed:7001,fromCurrentScene:true});
    for(const r of (await snap()).encounter.combat.interactiveRolls?.pending??[])await cmd(r.authorizedOwnerUserId??gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id}});
    const row=(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.sessionId,session.sessionId)))[0],data=structuredClone(row.data);
    data.combat.turnIndex=data.combat.initiative.findIndex(i=>i.id===owner.heroId);
    const actor=data.combat.combatants.find(c=>c.id===owner.heroId),foe=data.combat.combatants.find(c=>c.id===targetId);
    actor.position={x:3,y:4};actor.usedStandard=actor.usedMove=actor.usedFullRound=false;foe.position=kind==="wounding"?{x:4,y:4}:{x:15,y:4};foe.hp=foe.maxHp=1000;foe.alignment="CM";foe.hitDiceCount=8;
    // Choose a reproducible synthetic seed for the targeted regression, without persisting simulated actions.
    let chosen;
    for(let seed=1;seed<10000;seed++){
      data.combat.rngState=seed*9973;
      const result=applyAction(structuredClone(data.combat),{type:"attack",actorId:owner.heroId,targetId,attackId:actor.weaponItemId});
      if(result.log.some(e=>e.tag==="equipment-v7-"+kind)){chosen=data.combat.rngState;break;}
    }
    assert(chosen,"deterministic fixture seed unavailable");data.combat.rngState=chosen;
    await db.update(schema.gmEncounterRun).set({data}).where(eq(schema.gmEncounterRun.id,row.id));
    fixtures.push({width,kind,campaignId:campaign.id,sessionId:session.sessionId,gm,owner,ally,targetId,targetName,attackId:actor.weaponItemId,forgeBuildId:forgeBuild.id});
  }
  writeFileSync(file,JSON.stringify(fixtures),{mode:0o600,flag:"wx"});
  console.log("Synthetic desktop/mobile fixtures seeded.");process.exit(0);
}
const fixtures=JSON.parse(readFileSync(file,"utf8"));assert.deepEqual(fixtures.map(f=>f.width),[1280,1280,390,390]);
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
    assert.equal(actor.attacks[0].equipmentWeaponV7.version,"equipped-weapon-v7-riders");
    const chosenEvent=mid.encounter.combat.log.find(e=>e.tag==="equipment-v7-"+f.kind);
    assert(chosenEvent,"property must execute via UI click");
    const foe=mid.encounter.combat.combatants.find(c=>c.id===f.targetId);
    if(f.kind==="wounding"){
      assert.equal(foe.abilityDamage.con,1);
      assert.equal(foe.maxHp,1000+8*(Math.floor((foe.abilities.con-1-10)/2)-Math.floor((foe.abilities.con-10)/2)));
    }else{
      assert.equal(chosenEvent.dice.length,1);
      assert.equal(chosenEvent.dice[0].sides,8);
      assert(mid.encounter.combat.log.some(e=>e.actorId===f.owner.heroId&&e.modifiers?.some(m=>m.label==="incremento de distância"&&m.value===-2)));
      assert(mid.encounter.combat.log.some(e=>e.tag==="equipment-v7-thundering-save")||mid.encounter.combat.interactiveRolls?.pending.some(r=>r.continuation.kind==="equipment-v7-thundering-save"));
    }
    await owner.reload({waitUntil:"domcontentloaded"});
    const end=await json(gm,base+"/snapshot");
    assert.equal(end.encounter.combat.log.filter(e=>e.tag==="equipment-v7-"+f.kind).length,1);
    assert.equal(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    console.log("PASS Mesa/PG UI "+f.width+" "+f.kind+": commit do ataque, persistência, recarga sem duplicação.");
    await Promise.all([owner.context().close(),ally.context().close(),gm.context().close()]);
  }
  assert.equal(errors.length,0,errors.join("\n"));
}finally{await browser.close();}
