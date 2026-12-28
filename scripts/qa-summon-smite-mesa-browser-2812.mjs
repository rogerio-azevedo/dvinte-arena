// Local disposable PostgreSQL + authenticated real Next browser QA. No prod.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {randomUUID} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import {setTimeout as delay} from "node:timers/promises";
const require=createRequire(import.meta.url);
const dbUrl=new URL(process.env.DATABASE_URL??"");
assert.equal(dbUrl.hostname,"127.0.0.1");assert.equal(dbUrl.pathname,"/snaqa");assert.equal(dbUrl.username,"snaqa");
const originUrl=new URL(process.env.BETTER_AUTH_URL??"");
assert.equal(originUrl.hostname,"127.0.0.1");assert.equal(originUrl.protocol,"http:");
assert.equal(process.env.GM_CAMPAIGN_ENABLED,"true");assert.equal(process.env.SNA_MESA_TEST_PILOT_ENABLED,"true");
assert.equal(process.env.SNA_MESA_LOCAL_BROWSER_QA,"true");assert(process.env.BETTER_AUTH_SECRET?.startsWith("sna-browser-qa-"));
const origin=originUrl.origin,fixtureFile=process.env.SNA_BROWSER_FIXTURE;
assert(fixtureFile?.startsWith("/tmp/")&&!fixtureFile.includes(".."));
const mode=process.argv[2];assert(["seed","browser"].includes(mode));
if(mode==="seed"){
 const {auth}=require("../lib/auth.ts"),{db}=require("../lib/db/client.ts"),schema=require("../lib/db/schema/index.ts"),store=require("../lib/server/gm-campaign/store.ts");
 const {DEFAULT_GM_CAMPAIGN_SETTINGS}=require("../lib/game/gm-campaign/types.ts");
 const {currentActor}=require("../lib/rules/combat/engine.ts"),{eq}=require("drizzle-orm");
 const signup=async name=>{const email=randomUUID()+"@example.invalid",password=randomUUID()+"QA!";const {user}=await auth.api.signUpEmail({body:{name,email,password}});return {id:user.id,email,password};};
 const fs=[];
 for(const width of [1280,390]){
  const gm=await signup("QA GM"),owner=await signup("QA Cleric"),spell="summon-monster-i",id=randomUUID();
  const build={id,ownerId:owner.id,name:"QA Cleric",raceId:"human",classId:"cleric",level:2,alignment:"NB",deityId:"pelor",
    baseScores:{str:12,dex:10,con:14,int:10,wis:18,cha:12},skillRanks:{concentration:5},feats:[],weaponId:"quarterstaff",armorId:null,shieldId:null,spells:[spell],xp:1000,
    grimoire:{revision:1,preparedSpells:{"1":[spell]}},inventoryInstances:[{instanceId:randomUUID(),itemId:"holy-symbol-silver",quantity:1,identified:true,origin:"starting",rulesVersion:"srd-3.5-v1"}]};
  await db.insert(schema.character).values({id,ownerId:owner.id,name:build.name,raceId:build.raceId,classId:build.classId,level:build.level,xp:build.xp,build});
  const camp=await store.createGmCampaign(gm.id,{title:"QA SNA browser "+width,description:"Disposable",alias:"GM",settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:"off",rollTimerMode:"narrative-no-deadline",aooTimerSeconds:null}});
  await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
  const inv=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:1});
  owner.heroId=(await store.acceptGmInvite(owner.id,"Cleric",inv.token,{alias:"Cleric",characterId:id})).heroId;
  const npc=await store.createGmCreature(gm.id,camp.id,{name:"QA evil NPC",kind:"npc-class",teamDefault:"monsters",build:{...build,id:randomUUID(),ownerId:undefined,classId:"fighter",level:4,alignment:"LM",deityId:undefined,spells:[],grimoire:undefined,inventoryInstances:[],weaponId:"quarterstaff",baseScores:{str:10,dex:10,con:14,int:10,wis:10,cha:8}}});
  const enc=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:"QA flat",objective:"test",publicDescription:"",mapPresetId:"blank:grid",mapRef:{kind:"blank",mode:"grid",width:12,height:10},aiDifficulty:"adventurer",units:[{unitId:"qa-foe",label:"QA evil NPC",source:{kind:"creature",creatureId:npc.id},team:"monsters",position:{x:6,y:4},control:"manual"}],partySpawns:[{x:2,y:4}]});
  const pub=await store.publishGmEncounter(gm.id,camp.id,enc.id),sess=await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"});
  const snap=()=>store.readGmSessionSnapshot(gm.id,camp.id,sess.sessionId);
  const exec=async(uid,command)=>store.executeGmSessionCommand(uid,camp.id,sess.sessionId,{expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
  await exec(gm.id,{type:"start_encounter",revisionId:pub.revisionId,seed:2027});
  for(const req of (await snap()).encounter.combat.interactiveRolls?.pending??[])await exec(req.authorizedOwnerUserId??gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}});
  await exec(gm.id,{type:"vision_configure",enabled:false,mode:"off",ambientLight:"bright"});
  const runId=(await snap()).encounter.runId;
  const getRun=async()=>(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.id,runId)))[0];
  if(currentActor((await getRun()).data.combat).id!==owner.heroId)await exec(gm.id,{type:"combat_action",action:{type:"end-turn",actorId:currentActor((await getRun()).data.combat).id}});
  assert.equal(currentActor((await getRun()).data.combat).id,owner.heroId);
  fs.push({width,gm,owner,campaignId:camp.id,sessionId:sess.sessionId,runId,id});
 }
 writeFileSync(fixtureFile,JSON.stringify(fs),{flag:"wx",mode:0o600});await db.$client.end();console.log("Two authenticated synthetic fixtures; credentials not printed.");process.exit(0);
}
const fixtures=JSON.parse(readFileSync(fixtureFile,"utf8"));assert.deepEqual(fixtures.map(f=>f.width),[1280,390]);
assert(fixtures.every(f=>[f.gm,f.owner].every(a=>a.email.endsWith("@example.invalid"))));
const {chromium}=require("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader","--disable-background-timer-throttling","--mute-audio"]});
const errors=[];
const json=async(ctx,path,method="GET",data)=>{
 const res=await ctx.request.fetch(origin+path,{method,headers:{origin},...(data?{data}:{}),timeout:120000});
 assert.equal(res.status(),200,path+" "+(await res.text()).slice(0,240));return res.json();
};
try{
 for(const f of fixtures){
  const base="/api/mesa/"+f.campaignId+"/sessoes/"+f.sessionId;
  const sessionUrl=origin+"/mesa/"+f.campaignId+"/sessao/"+f.sessionId;
  const login=async a=>{const ctx=await browser.newContext({viewport:{width:f.width,height:900}});await ctx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());await json(ctx,"/api/auth/sign-in/email","POST",{email:a.email,password:a.password});return ctx;};
  const gm=await login(f.gm),owner=await login(f.owner);
  const page=async ctx=>{const p=await ctx.newPage();p.setDefaultTimeout(90000);p.on("pageerror",e=>errors.push(e.message));await p.goto(sessionUrl,{waitUntil:"domcontentloaded",timeout:160000});return p;};
  const gmPage=await page(gm);
  const panel=gmPage.getByRole("region",{name:"Invocação temporária — homologação da Mesa"});
  const expose=async(p,role)=>{
   if(f.width===390){const btn=p.getByRole("navigation",{name:"Painéis da mesa"}).getByRole("button",{name:role==="gm"?/Mestre/:/^Mesa$/}).filter({visible:true});await btn.first().click();return;}
   const action=p.getByRole("button",{name:/^Ações$/}).filter({visible:true});if(await action.count())await action.first().click();
  };
  await expose(gmPage,"gm");await panel.waitFor();
  await panel.getByLabel(/Autorizar seleção ampliada/).check();
  await panel.getByLabel(/Autorizo esta política pública/).check();
  const optIn=gmPage.waitForResponse(r=>r.url()===origin+base+"/commands"&&r.request().postDataJSON()?.command?.type==="gm_set_sna_scene_facts");
  await panel.getByRole("button",{name:"Confirmar piloto de teste"}).click();
  const optRes=await optIn;assert.equal(optRes.status(),200,await optRes.text());await gmPage.close();
  const p=await page(owner);await expose(p,"owner");
  const ownerPanel=p.getByRole("region",{name:"Invocação temporária — homologação"});await ownerPanel.waitFor();
  await ownerPanel.getByLabel("Fonte de conjuração").selectOption({index:1});
  await ownerPanel.getByLabel("Criatura da lista oficial").selectOption("1:celestial-dog");
  const castWait=p.waitForResponse(r=>r.url()===origin+base+"/commands"&&r.request().postDataJSON()?.command?.type==="sna_cast_prepared");
  await ownerPanel.getByRole("button",{name:"Iniciar conjuração (1 rodada completa)"}).click();
  const cast=await castWait;assert.equal(cast.status(),200,await cast.text());const wire=cast.request().postDataJSON(),receipt=await cast.json();
  assert.deepEqual(await json(owner,base+"/commands","POST",wire),receipt);
  const snap=()=>json(gm,base+"/snapshot");
  let s=await snap();assert.equal(s.encounter.combat.combatants.filter(c=>c.name==="Cão celestial").length,0);
  const act=async(ctx,command)=>json(ctx,base+"/commands","POST",{expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
  // UI started the cast; ordinary turn transitions via authenticated official route.
  const turnActor=x=>x.encounter.combat.initiative[x.encounter.combat.turnIndex].id;
  for(let i=0;i<2;i++){s=await snap();const actorId=turnActor(s);await act(actorId===f.owner.heroId?owner:gm,{type:"combat_action",action:{type:"end-turn",actorId}});}
  await p.reload({waitUntil:"domcontentloaded"});await expose(p,"owner");await ownerPanel.waitFor();
  await ownerPanel.getByLabel(/Escolha uma célula conhecida e válida/).selectOption("5,4");
  const placeWait=p.waitForResponse(r=>r.url()===origin+base+"/commands"&&r.request().postDataJSON()?.command?.type==="sna_complete_wolf");
  await ownerPanel.getByRole("button",{name:"Confirmar posição da invocação"}).click();
  const place=await placeWait;assert.equal(place.status(),200,await place.text());
  s=await snap();assert.equal(s.encounter.combat.combatants.filter(c=>c.name==="Cão celestial").length,1);
  assert(!JSON.stringify(s).includes("templateSmites"));assert(!JSON.stringify(s).includes("temporarySummonsHost"));
  assert(!JSON.stringify(await json(owner,base+"/snapshot")).includes("snaHost"));
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await p.close();
  const gm2=await page(gm);await expose(gm2,"gm");
  const stepBtn=gm2.getByRole("button",{name:"Avançar etapa da invocação"});await stepBtn.waitFor();await stepBtn.click();
  await delay(300);await gm2.reload({waitUntil:"domcontentloaded"});await expose(gm2,"gm");
  await stepBtn.waitFor();await stepBtn.click();
  for(let i=0;i<25;i++){s=await snap();if(s.events?.some(e=>e.summary?.includes("usa Destruir o Mal"))||s.encounter.combat.log.some(e=>e.tag==="summon-template-smite"))break;await delay(150);}
  s=await snap();assert(s.encounter.combat.log.some(e=>e.tag==="summon-template-smite"));
  await Promise.all([gm.close(),owner.close()]);console.log("PASS",f.width,"GM opt-in; owner exact selection/cast; reload/retry; placement; sealed Smite; no private receipt.");
 }
 assert.equal(errors.length,0,errors.join("\n"));
}finally{await browser.close();}
