// Disposable PG + real Chrome. All casts use the production SessionTableClient.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
const require=createRequire(import.meta.url);
const dbUrl=new URL(process.env.DATABASE_URL??"");
assert.equal(dbUrl.hostname,"127.0.0.1");
assert.equal(dbUrl.pathname,"/dvinte_mesa_align_browser_qa");
const originUrl=new URL(process.env.BETTER_AUTH_URL??"");
assert.equal(originUrl.hostname,"127.0.0.1");assert.equal(originUrl.protocol,"http:");
assert.equal(process.env.GM_ALIGN_WEAPON_PILOT_ENABLED,"true");
assert.equal(process.env.GM_CAMPAIGN_ENABLED,"true");
assert(process.env.BETTER_AUTH_SECRET?.includes("align-browser-qa"));
const origin=originUrl.origin,fixturePath=process.env.ALIGN_FIXTURE;
assert(fixturePath?.startsWith("/tmp/")&&!fixturePath.includes(".."));
const mode=process.argv[2];assert(["seed","browser"].includes(mode));
if(mode==="seed"){
  const {generateCharacter}=require("../lib/game/generate-character.ts");
  const {applyEconomyCommand}=require("../lib/server/economy.ts");
  const {equipItemByInstance}=require("../lib/game/inventory.ts");
  const {DEFAULT_GM_CAMPAIGN_SETTINGS}=require("../lib/game/gm-campaign/types.ts");
  const {auth}=require("../lib/auth.ts"),{db}=require("../lib/db/client.ts");
  const schema=require("../lib/db/schema/index.ts"),store=require("../lib/server/gm-campaign/store.ts");
  const signup=async(name)=>{
    const email=randomUUID()+"@example.invalid",password=randomUUID()+"QA!";
    const {user}=await auth.api.signUpEmail({body:{name,email,password}});
    return {id:user.id,email,password};
  };
  const fixtures=[];
  for(const width of [1280,390]){
    const gm=await signup("GM QA "+width),owner=await signup("Ramza QA "+width),other=await signup("Aliado QA "+width);
    const base={...generateCharacter({classId:"cleric",level:13,seed:4404}),id:randomUUID(),ownerId:owner.id,name:"Ramza QA",alignment:"NB",baseScores:{str:18,dex:10,con:14,int:10,wis:17,cha:14},grimoire:{preparedSpells:{"cleric:2":["align-weapon","align-weapon"]}},goldCp:15_000_000};
    const bought=applyEconomyCommand(base,{action:"compose-buy",baseId:"club",masterwork:true,enhancement:1,specialAbilityIds:["ability-weap-flaming"]});
    assert(bought.ok&&bought.ledgerEntry?.instanceId);
    const equipped=equipItemByInstance(bought.build,{instanceId:bought.ledgerEntry.instanceId,slot:"weapon"});
    assert(equipped.ok);
    const ally={...generateCharacter({classId:"fighter",level:13,seed:4405}),id:randomUUID(),ownerId:other.id,name:"Aliado QA"};
    await db.insert(schema.character).values([equipped.build,ally].map(b=>({id:b.id,ownerId:b.ownerId,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));
    const campaign=await store.createGmCampaign(gm.id,{title:"QA Align "+width,description:"Descartável",alias:"GM",settings:{
      ...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:"off",enforceIlluminationConcealment:false,rollTimerMode:"narrative-no-deadline",
    }});
    await store.updateGmCampaign(gm.id,campaign.id,{status:"active"});
    const invitation=await store.createGmInvite(gm.id,campaign.id,{expiresInHours:24,maxUses:2});
    owner.heroId=(await store.acceptGmInvite(owner.id,"Caster",invitation.token,{alias:"Caster",characterId:equipped.build.id})).heroId;
    other.heroId=(await store.acceptGmInvite(other.id,"Aliado",invitation.token,{alias:"Aliado",characterId:ally.id})).heroId;
    const mapRef={kind:"blank",mode:"grid",width:14,height:12};
    const draft=await store.saveGmEncounterDraft(gm.id,campaign.id,{schemaVersion:1,title:"QA Align",objective:"Teste",
      publicDescription:"QA",mapPresetId:"blank:grid",mapRef,aiDifficulty:"adventurer",partySpawns:[{x:4,y:4},{x:4,y:6}],
      units:[{unitId:"orc-qa",label:"Orc QA",source:{kind:"srd",templateId:"orc"},team:"monsters",position:{x:8,y:4},control:"manual"}]});
    const published=await store.publishGmEncounter(gm.id,campaign.id,draft.id);
    const session=await store.openGmSession(gm.id,campaign.id,{mapPresetId:"camp-night"});
    async function scene(command){const snap=await store.readGmSessionSnapshot(gm.id,campaign.id,session.sessionId);await store.executeGmSessionCommand(gm.id,campaign.id,session.sessionId,{command,expectedRevision:snap.revision,idempotencyKey:randomUUID()});}
    await scene({type:"scene_set_map",mapRef});
    await scene({type:"scene_move_hero",heroId:owner.heroId,position:{x:4,y:4}});
    await scene({type:"scene_move_hero",heroId:other.heroId,position:{x:4,y:6}});
    fixtures.push({width,campaignId:campaign.id,sessionId:session.sessionId,revisionId:published.revisionId,gm,owner,other});
  }
  writeFileSync(fixturePath,JSON.stringify(fixtures),{flag:"wx",mode:0o600});
  await db.$client.end();
  console.log("Two synthetic campaigns seeded; credentials not printed.");
  process.exit(0);
}
const fixtures=JSON.parse(readFileSync(fixturePath,"utf8"));
assert.deepEqual(fixtures.map(f=>f.width),[1280,390]);
assert(fixtures.every(f=>[f.gm,f.owner,f.other].every(a=>a.email.endsWith("@example.invalid"))));
const {chromium}=require("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader","--disable-background-timer-throttling","--mute-audio"]});
const errors=[];
const json=async(context,path,method="GET",data)=>{
  const res=await context.request.fetch(origin+path,{method,headers:{origin},...(data?{data}:{}),timeout:120000});
  assert.equal(res.status(),200,path+" "+(await res.text()).slice(0,240));return res.json();
};
const until=async(fn,label,timeout=90000)=>{
  const end=Date.now()+timeout;while(Date.now()<end){const result=await fn();if(result)return result;await delay(200);}
  throw Error("Timeout "+label);
};
const shot=async(p,name)=>{
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+" overflow");
  if(process.env.QA){mkdirSync(process.env.QA,{recursive:true});await p.screenshot({path:process.env.QA+"/"+name+".png"});}
};
try{
  for(const f of fixtures){
    const base="/api/mesa/"+f.campaignId+"/sessoes/"+f.sessionId;
    const sessionUrl=origin+"/mesa/"+f.campaignId+"/sessao/"+f.sessionId;
    const account=async(a,width)=>{
      const ctx=await browser.newContext({viewport:{width,height:900}});
      await ctx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
      await json(ctx,"/api/auth/sign-in/email","POST",{email:a.email,password:a.password});
      return ctx;
    };
    const page=async(ctx)=>{
      const p=await ctx.newPage();p.setDefaultTimeout(120000);p.on("pageerror",e=>errors.push(e.message));
      await p.addInitScript(()=>document.addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent="nextjs-portal{display:none!important}";document.head.append(s)}));
      await p.goto(sessionUrl,{waitUntil:"domcontentloaded",timeout:160000});return p;
    };
    const gm=await account(f.gm,1280),owner=await account(f.owner,f.width),other=await account(f.other,f.width);
    const gmPage=await page(gm);
    await gmPage.getByRole("button",{name:"Mestre",exact:true}).click();
    const check=gmPage.getByLabel(/Alinhar Arma: piloto do dono/);
    await check.waitFor();assert.equal(await check.isChecked(),false);
    await check.check();
    await shot(gmPage,"align-mesa-"+f.width+"-gm-opt-in");
    const gmWait=gmPage.waitForResponse(r=>r.url()===origin+base+"/commands"&&r.request().postDataJSON()?.command?.type==="start_encounter");
    await gmPage.getByRole("button",{name:"Rolar Iniciativa e Começar Combate"}).click();
    const gmStarted=await gmWait;assert.equal(gmStarted.status(),200,await gmStarted.text());
    assert.equal(gmStarted.request().postDataJSON().command.alignWeaponPilot,true);
    await gmPage.close();
    const snap=()=>json(gm,base+"/snapshot");
    const contextFor=id=>id===f.owner.heroId?owner:id===f.other.heroId?other:gm;
    async function act(ctx,s,action){return json(ctx,base+"/commands","POST",{expectedRevision:s.revision,idempotencyKey:randomUUID(),command:{type:"combat_action",action}});}
    for(let i=0;i<25;i++){
      const s=await snap(),c=s.encounter.combat;
      const pending=c.interactiveRolls?.pending.find(r=>r.status==="pending");
      if(pending){await delay(Math.max(0,pending.availableAtMs-Date.now())+20);await act(contextFor(pending.actorId),s,{type:"resolve-roll",actorId:pending.actorId,rollRequestId:pending.id});continue;}
      const current=c.initiative[c.turnIndex]?.id;
      if(current===f.owner.heroId)break;
      await act(contextFor(current),s,{type:"end-turn",actorId:current});
    }
    const before=await snap();assert.equal(before.encounter.combat.initiative[before.encounter.combat.turnIndex].id,f.owner.heroId);
    const p=await page(owner);
    const control=p.getByTestId("align-weapon-control");await control.waitFor();
    await shot(p,"align-mesa-"+f.width+"-before");
    await p.getByLabel("Arma empunhada").selectOption({index:1});
    await p.getByLabel("Preparo Normal").selectOption({index:1});
    await p.getByLabel("Tendência da arma").selectOption("good");
    const wait=p.waitForResponse(r=>r.url()===origin+base+"/commands"&&r.request().postDataJSON()?.command?.action?.spellId==="align-weapon");
    await p.getByRole("button",{name:"Conjurar Alinhar Arma"}).click();
    const activated=await wait;assert.equal(activated.status(),200,await activated.text());
    const wire=activated.request().postDataJSON(),receipt=await activated.json();
    assert.equal(wire.command.action.weaponAlignment,"good");assert(wire.command.action.targetWeaponInstanceId);
    await until(async()=>/Bem.*130 rodadas/.test(await control.textContent()),"arma alinhada");
    await shot(p,"align-mesa-"+f.width+"-active");
    const after=await snap(),actor=after.encounter.combat.combatants.find(c=>c.id===f.owner.heroId);
    assert.equal(actor.preparedEntries.filter(e=>e.spent).length,1);
    assert(actor.activeEffects.some(e=>e.alignedWeapon?.alignment==="good"&&e.remainingSeconds===780));
    assert.deepEqual(await json(owner,base+"/commands","POST",wire),receipt);
    assert.deepEqual((await snap()).encounter.combat,after.encounter.combat);
    await p.reload({waitUntil:"domcontentloaded"});await control.waitFor();
    assert.match(await control.textContent(),/Bem.*130 rodadas/);
    await shot(p,"align-mesa-"+f.width+"-reload");await p.close();
    const allySnapshot=await json(other,base+"/snapshot");
    assert(!JSON.stringify(allySnapshot).includes("mesaAlignWeaponCarry"));
    const allyPage=await page(other);
    await allyPage.getByText("Ramza QA",{exact:false}).first().waitFor({timeout:15000}).catch(()=>{});
    assert.equal(await allyPage.getByTestId("align-weapon-control").count(),0);
    await Promise.all([gm.close(),owner.close(),other.close()]);
    console.log("PASS real Mesa Chrome",f.width,"GM explicit opt-in, owner action, exact C2 and 130 rounds, retry/reload, no ally disclosure");
  }
  assert.equal(errors.length,0,errors.join("\n"));
}finally{await browser.close();}
