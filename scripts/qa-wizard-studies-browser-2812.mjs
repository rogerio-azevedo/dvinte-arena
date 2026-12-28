// Real Chrome pilot on the dedicated disposable PostgreSQL DB only.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {randomUUID} from "node:crypto";
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
const require=createRequire(import.meta.url);
const dbUrl=new URL(process.env.DATABASE_URL??"");
assert.equal(dbUrl.hostname,"127.0.0.1");
assert.equal(dbUrl.pathname,"/dvinte_grimorio_browser_qa");
const originUrl=new URL(process.env.BETTER_AUTH_URL??"");
assert.equal(originUrl.hostname,"127.0.0.1");assert.equal(originUrl.protocol,"http:");
for(const f of ["GM_CAMPAIGN_ENABLED","MCP_WIZARD_DOWNTIME_ENABLED","MCP_WIZARD_DOWNTIME_TASKS_ENABLED","MCP_WIZARD_SPELLBOOK_RECONCILIATION_ENABLED","MCP_WIZARD_INSCRIPTION_ENABLED"])assert.equal(process.env[f],"true");
assert(process.env.BETTER_AUTH_SECRET?.includes("wizard-browser-qa"));
const origin=originUrl.origin,fixturePath=process.env.WIZARD_FIXTURE;
assert(fixturePath?.startsWith("/tmp/dvinte-grimorio-qa.")&&!fixturePath.includes(".."));
const mode=process.argv[2];assert(["seed","browser","verify"].includes(mode));
if(mode==="seed"){
 const {generateCharacter}=require("../lib/game/generate-character.ts");
 const {DEFAULT_GM_CAMPAIGN_SETTINGS}=require("../lib/game/gm-campaign/types.ts");
 const {auth}=require("../lib/auth.ts"),{db}=require("../lib/db/client.ts");
 const schema=require("../lib/db/schema/index.ts"),store=require("../lib/server/gm-campaign/store.ts");
 const signup=async name=>{
  const email=randomUUID()+"@example.invalid",password=randomUUID()+"QA!";
  const {user}=await auth.api.signUpEmail({body:{name,email,password}});return {id:user.id,email,password};
 };
 const fixtures=[];
 for(const width of [1280,390]){
  const gm=await signup("GM QA "+width),owner=await signup("Mago QA "+width),ally=await signup("Guerreiro QA "+width),outsider=await signup("Terceiro QA "+width);
  const bookId=randomUUID(),scrollId=randomUUID();
  const build={id:randomUUID(),ownerId:owner.id,name:"Mago QA",raceId:"human",classId:"wizard",level:5,alignment:"N",
   baseScores:{str:10,dex:12,con:14,int:18,wis:10,cha:10},skillRanks:{spellcraft:8},feats:[],weaponId:"quarterstaff",armorId:null,shieldId:null,
   spells:["magic-missile"],xp:10000,goldCp:50000,shopRevision:7,
   bag:["spellbook-wizards-blank","scroll-arcane-fireball-cl5"],
   grimoire:{revision:2,spellbook:["magic-missile"],preparedSpells:{"1":["magic-missile"]}},
   inventoryInstances:[
    {instanceId:bookId,itemId:"spellbook-wizards-blank",quantity:1,identified:true,origin:"shop",rulesVersion:"srd-3.5-v1"},
    {instanceId:scrollId,itemId:"scroll-arcane-fireball-cl5",quantity:1,identified:true,charges:1,maxCharges:1,origin:"shop",rulesVersion:"srd-3.5-v1"},
    {instanceId:randomUUID(),itemId:"scroll-arcane-lightning-bolt-cl5",quantity:1,identified:false,charges:1,maxCharges:1,origin:"loot",rulesVersion:"srd-3.5-v1"}
   ]};
  const other={...generateCharacter({classId:"fighter",level:5,seed:4405}),id:randomUUID(),ownerId:ally.id,name:"Guerreiro QA"};
  await db.insert(schema.character).values([build,other].map(b=>({id:b.id,ownerId:b.ownerId,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));
  const campaign=await store.createGmCampaign(gm.id,{title:"QA Estudos "+width,description:"Descartável",alias:"GM",settings:DEFAULT_GM_CAMPAIGN_SETTINGS});
  await store.updateGmCampaign(gm.id,campaign.id,{status:"active"});
  const invite=await store.createGmInvite(gm.id,campaign.id,{expiresInHours:24,maxUses:2});
  owner.heroId=(await store.acceptGmInvite(owner.id,owner.email,invite.token,{alias:"Mago",characterId:build.id})).heroId;
  ally.heroId=(await store.acceptGmInvite(ally.id,ally.email,invite.token,{alias:"Guerreiro",characterId:other.id})).heroId;
  fixtures.push({width,campaignId:campaign.id,gm,owner,ally,outsider,globalId:build.id,originalBuild:build});
 }
 writeFileSync(fixturePath,JSON.stringify(fixtures),{flag:"wx",mode:0o600});await db.$client.end();console.log("Two synthetic campaigns seeded");process.exit(0);
}
const fixtures=JSON.parse(readFileSync(fixturePath,"utf8"));
assert.deepEqual(fixtures.map(f=>f.width),[1280,390]);
assert(fixtures.every(f=>[f.gm,f.owner,f.ally,f.outsider].every(a=>a.email.endsWith("@example.invalid"))));
if(mode==="verify"){
 const {Pool}=require("pg");const pool=new Pool({connectionString:process.env.DATABASE_URL});
 for(const f of fixtures){
  const {rows:[h]}=await pool.query("SELECT build,wizard_downtime_hold_id FROM gm_hero WHERE id=$1",[f.owner.heroId]);
  const {rows:[g]}=await pool.query('SELECT build FROM "character" WHERE id=$1',[f.globalId]);
  assert.deepEqual(g.build,f.originalBuild);
  assert.equal(h.build.goldCp,20000);assert.deepEqual(h.build.grimoire.spellbook,["magic-missile","fireball"]);
  assert(!h.build.inventoryInstances.some(i=>i.itemId==="scroll-arcane-fireball-cl5"));assert.equal(h.wizard_downtime_hold_id,null);
  const {rows:[l]}=await pool.query("SELECT revision,data FROM gm_wizard_spellbook_ledger WHERE hero_id=$1",[f.owner.heroId]);
  assert.equal(l.revision,2);assert.equal(l.data.volumes[0].entries.find(e=>e.spellId==="fireball").pageCount,3);
  const {rows:[clock]}=await pool.query("SELECT total_game_seconds FROM gm_wizard_campaign_clock WHERE campaign_id=$1",[f.campaignId]);
  assert.equal(Number(clock.total_game_seconds),172800);
  const {rows:[count]}=await pool.query("SELECT count(*)::int AS n FROM gm_wizard_inscription_commit WHERE hero_id=$1",[f.owner.heroId]);assert.equal(count.n,1);
 }
 await pool.end();console.log("PASS readback global intact, exact ink, scroll consumed, 3 pages, 48h clock, one commit.");process.exit(0);
}
const {chromium}=require("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--mute-audio"]});
const errors=[];
const shot=async(p,name)=>{
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+" overflow");
 if(process.env.QA){mkdirSync(process.env.QA,{recursive:true});await p.screenshot({path:process.env.QA+"/"+name+".png"});}
};
try{
 for(const f of fixtures){
  const api=origin+"/api/mesa/"+f.campaignId+"/grimorio-estudos",route=origin+"/mesa/"+f.campaignId+"/grimorio-estudos";
  const account=async a=>{
   const context=await browser.newContext({viewport:{width:f.width,height:900}});
   await context.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
   const res=await context.request.post(origin+"/api/auth/sign-in/email",{data:{email:a.email,password:a.password},headers:{origin}});assert.equal(res.status(),200);
   const page=await context.newPage();page.setDefaultTimeout(60000);page.on("pageerror",e=>errors.push(e.message));
   return {context,page};
  };
  const gm=await account(f.gm),owner=await account(f.owner),ally=await account(f.ally),outsider=await account(f.outsider);
  const open=async a=>{await a.page.goto(route,{waitUntil:"domcontentloaded",timeout:160000});await a.page.getByRole("heading",{name:"QA Estudos "+f.width}).waitFor();};
  const refresh=async a=>{await a.page.reload({waitUntil:"domcontentloaded"});await a.page.getByRole("heading",{name:"QA Estudos "+f.width}).waitFor();};
  const action=async(a,button,kind)=>{
   const wait=a.page.waitForResponse(r=>r.url()===api&&r.request().method()==="POST"&&r.request().postDataJSON()?.action===kind);
   await a.page.getByRole("button",{name:button,exact:true}).click();
   const res=await wait;assert.equal(res.status(),200,kind+" "+(await res.text()).slice(0,400));
   const body=await res.json();await a.page.getByRole("status").first().waitFor();return {body,wire:res.request().postDataJSON()};
  };
  // Enter through the actual hub link.
  await owner.page.goto(origin+"/mesa/"+f.campaignId,{waitUntil:"domcontentloaded",timeout:160000});
  await owner.page.getByRole("link",{name:/Grimório físico · Estudos/}).click();
  await owner.page.getByRole("heading",{name:"QA Estudos "+f.width}).waitFor();
  await open(gm);await open(ally);
  const unauth=await outsider.context.request.get(api);assert.equal(unauth.status(),403);
  const allyData=await (await ally.context.request.get(api)).json();assert.equal(allyData.selectedHero,null);assert(!JSON.stringify(allyData).includes("lightning-bolt"));
  await owner.page.getByLabel("Livro de magic-missile").selectOption({index:1});
  await owner.page.getByLabel("Página inicial de magic-missile").fill("1");
  await action(owner,"Propor reconciliação física","reconcile_prepare");
  await refresh(owner);await action(owner,"Atestar (Dono)","reconcile_approve");
  await refresh(gm);await action(gm,"Atestar (Mestre)","reconcile_approve");
  await refresh(owner);await action(owner,"Concluir reconciliação","reconcile_execute");
  await refresh(owner);await owner.page.getByText(/Reconciliado \(rev\. 1\)/).waitFor();
  const flow=async(button,kind,party=false)=>{
   await action(owner,button,"downtime_prepare");await refresh(owner);await action(owner,"Aprovar (Dono)","downtime_approve");
   await refresh(gm);await action(gm,"Aprovar (Mestre)","downtime_approve");
   if(party){await refresh(ally);await ally.page.getByText(/Avanço de tempo:/).waitFor();await action(ally,"Aprovar (Dono)","downtime_approve");}
   await refresh(owner);const result=await action(owner,"Executar","downtime_execute");await refresh(owner);
   assert(result.body.ok===true||result.body.windowId,kind);return result.body;
  };
  await flow("Propor abertura de janela","open",true);
  await owner.page.getByLabel("ID da magia").fill("fireball");
  await action(owner,"Registrar decifração (CD 20+círculo)","decipher_record");
  await refresh(owner);await owner.page.getByLabel("ID da magia").fill("fireball");
  await flow("Propor estudo (24h)","begin-study");
  await shot(owner.page,"grimorio-"+f.width+"-study-hold");
  assert.match((await owner.page.getByText(/Reserva física ativa/).textContent())??"",/Reserva física ativa/);
  const hidden=await (await ally.context.request.get(api)).json();assert.equal(hidden.openWindow.tasks.length,0);
  const advanced=await flow("Propor avanço","advance",true);assert.equal(advanced.partyAdvanceSeconds,86400);
  await owner.page.getByLabel("Ambiente seguro sem distrações").check();
  await action(owner,"Registrar teste de estudo","study_check_record");await refresh(owner);
  await flow("Liquidar teste de estudo","settle-study");
  await flow("Propor início da escrita (24h)","begin-writing");
  const written=await flow("Propor avanço","advance",true);assert.equal(written.partyAdvanceSeconds,86400);
  await action(owner,"Preparar inscrição física atômica","inscription_prepare");await refresh(owner);
  await shot(owner.page,"grimorio-"+f.width+"-quote");
  await action(owner,"Confirmar (Dono da ficha)","inscription_approve");
  await refresh(gm);await action(gm,"Confirmar (Mestre)","inscription_approve");
  await refresh(owner);const final=await action(owner,"Concluir inscrição atômica","inscription_execute");
  assert.equal(final.body.inkCostCp,30000);assert.equal(final.body.sourceConsumed,true);
  const replay=await owner.context.request.post(api,{headers:{origin},data:final.wire});assert.equal(replay.status(),200);
  assert.deepEqual(await replay.json(),final.body);
  await refresh(owner);await owner.page.getByText(/Reconciliado \(rev\. 2\)/).waitFor();
  await shot(owner.page,"grimorio-"+f.width+"-inscribed");
  await Promise.all([gm.context.close(),owner.context.close(),ally.context.close(),outsider.context.close()]);
  console.log("PASS real Chrome",f.width,"reconciliation + study + 2 party ticks + inscription + retry/reload + nonwizard consent");
 }
 assert.equal(errors.length,0,errors.join("\n"));
}finally{await browser.close();}
