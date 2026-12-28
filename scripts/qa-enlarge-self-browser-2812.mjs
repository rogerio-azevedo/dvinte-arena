// QA only: run seed and browser against a new disposable local PostgreSQL.
// Use real page controls for both player request and authenticated GM decision.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createRequire} from "node:module";
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {setTimeout as delay} from "node:timers/promises";
const require=createRequire(import.meta.url);
const dbUrl=new URL(process.env.DATABASE_URL??"");
assert.equal(dbUrl.hostname,"127.0.0.1");assert.equal(dbUrl.pathname,"/dvinte_enlarge_browser_qa");
const originUrl=new URL(process.env.BETTER_AUTH_URL??"");
assert.equal(originUrl.protocol,"http:");assert.equal(originUrl.hostname,"127.0.0.1");const origin=originUrl.origin;
assert.equal(process.env.GM_CAMPAIGN_ENABLED,"true");assert.ok(process.env.BETTER_AUTH_SECRET?.includes("enlarge-browser"));
const fixturePath=process.env.ENLARGE_BROWSER_FIXTURE;
assert.ok(fixturePath?.startsWith("/tmp/")&&fixturePath.endsWith(".json")&&!fixturePath.includes(".."));
const mode=process.argv[2];assert.ok(["seed","browser"].includes(mode));
const d1="prep:cleric:1:dom:enlarge-person";
if(mode==="seed"){
 const {generateCharacter}=require("../lib/game/generate-character.ts"),{DEFAULT_GM_CAMPAIGN_SETTINGS}=require("../lib/game/gm-campaign/types.ts");
 const {auth}=require("../lib/auth.ts"),{db}=require("../lib/db/client.ts"),schema=require("../lib/db/schema/index.ts"),store=require("../lib/server/gm-campaign/store.ts"),{eq}=require("drizzle-orm");
 const create=async(name)=>{let email=randomUUID()+"@example.invalid",password=randomUUID()+"QA!";const {user}=await auth.api.signUpEmail({body:{name,email,password}});return {id:user.id,email,password};};
 const fixtures=[];
 for(const width of [1280,390]){
  const gm=await create("GM Enlarge QA"),owner=await create("Ramza QA"),other=await create("Other Enlarge QA");
  const cleric={...generateCharacter({classId:"cleric",level:13,seed:802,raceId:"human"}),id:randomUUID(),ownerId:owner.id,name:"Ramza sintético",alignment:"NB",deityId:"pelor",
   classes:[{classId:"cleric",level:3},{classId:"church-inquisitor",level:3},{classId:"radiant-servant-of-pelor",level:6},{classId:"contemplative",level:1}],
   domains:["domain:healing","domain:strength","domain:sun"],baseScores:{str:14,dex:10,con:14,int:10,wis:20,cha:14},armorId:null,shieldId:null,gear:{},feats:[],bag:["spell-component-pouch"],inventoryInstances:undefined,grimoire:{preparedSpells:{"cleric:1":["cure-light-wounds"]},domainPreparedSpells:{"cleric:1":"enlarge-person"},revision:1}};
  const otherBuild={...generateCharacter({classId:"fighter",level:13,seed:803,raceId:"human"}),id:randomUUID(),ownerId:other.id,name:"QA Other"};
  await db.insert(schema.character).values([cleric,otherBuild].map(b=>({id:b.id,ownerId:b.ownerId,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));
  const camp=await store.createGmCampaign(gm.id,{title:"QA Aumentar Pessoa "+width,description:"Synthetic disposable",alias:"GM",settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:"off"}});
  await store.updateGmCampaign(gm.id,camp.id,{status:"active"});const invite=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:2});
  owner.heroId=(await store.acceptGmInvite(owner.id,"Ramza",invite.token,{alias:"Ramza",characterId:cleric.id})).heroId;
  other.heroId=(await store.acceptGmInvite(other.id,"Other",invite.token,{alias:"Other",characterId:otherBuild.id})).heroId;
  // Same legitimate NB exception model as Ramza: explicit campaign-only GM
  // grant, no relaxation of the global character/rules.
  const heroRow=(await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,owner.heroId)))[0];
  const exceptionStore=require("../lib/server/gm-campaign/prestige-alignment-exception.ts");
  const grant=await exceptionStore.grantCampaignPrestigeAlignmentException(gm.id,camp.id,{targetUserId:owner.id,heroId:owner.heroId,prestigeClassId:"church-inquisitor",allowedAlignment:"NB",expectedHeroRevision:heroRow.revision,reason:"Synthetic Ramza alignment exception QA",idempotencyKey:randomUUID()});
  assert.equal(grant.ok,true);

  const units=[{unitId:"qa-enlarge-orc",label:"QA Orc",source:{kind:"srd",templateId:"orc"},team:"monsters",position:{x:11,y:4},control:"manual"}];
  const mapRef={kind:"blank",mode:"grid",width:16,height:12};
  const draft=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:"QA Enlarge",objective:"QA",publicDescription:"QA",mapPresetId:"blank:grid",mapRef,aiDifficulty:"adventurer",partySpawns:[{x:2,y:4},{x:2,y:7}],units});
  const pub=await store.publishGmEncounter(gm.id,camp.id,draft.id),sess=await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"});
  const snap=()=>store.readGmSessionSnapshot(gm.id,camp.id,sess.sessionId);
  const command=async(uid,command)=>store.executeGmSessionCommand(uid,camp.id,sess.sessionId,{expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
  await command(gm.id,{type:"scene_set_map",mapRef});await command(gm.id,{type:"scene_move_hero",heroId:owner.heroId,position:{x:2,y:4}});await command(gm.id,{type:"scene_move_hero",heroId:other.heroId,position:{x:2,y:7}});
  await command(gm.id,{type:"start_encounter",revisionId:pub.revisionId,seed:802});
  const who=new Map([[owner.heroId,owner.id],[other.heroId,other.id]]);
  for(let i=0;i<30;i++){const pending=(await snap()).encounter.combat.interactiveRolls?.pending.find(r=>r.status==="pending");if(!pending)break;await command(who.get(pending.actorId)??gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:pending.actorId,rollRequestId:pending.id}});}
  const row=(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.sessionId,sess.sessionId)))[0];
  const data=structuredClone(row.data);
  // Controlled initiative order only; no magic effects or resources edited.
  const i=data.combat.initiative.findIndex(x=>x.id===owner.heroId);assert(i>=0);
  data.combat.initiative=[...data.combat.initiative.slice(i),...data.combat.initiative.slice(0,i)];data.combat.turnIndex=0;
  assert(data.enlargeSelfCapturedOrigins?.some(o=>o.actorId===owner.heroId));
  await db.update(schema.gmEncounterRun).set({data}).where(eq(schema.gmEncounterRun.id,row.id));
  const globalBefore=(await db.select().from(schema.character).where(eq(schema.character.id,cleric.id)))[0].build;
  fixtures.push({width,campaignId:camp.id,sessionId:sess.sessionId,gm,owner,other,globalId:cleric.id,globalBefore});
 }
 writeFileSync(fixturePath,JSON.stringify(fixtures),{mode:0o600,flag:"wx"});console.log("Seed: two synthetic Mesa accounts groups, no credentials printed");process.exit(0);
}
const fixtures=JSON.parse(readFileSync(fixturePath,"utf8"));assert.deepEqual(fixtures.map(f=>f.width),[1280,390]);
assert(fixtures.every(f=>[f.gm,f.owner,f.other].every(a=>a.email.endsWith("@example.invalid"))));
const {chromium}=require("playwright-core"),browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader"]});
const until=async(fn,label,timeout=90000)=>{const end=Date.now()+timeout;while(Date.now()<end){const value=await fn();if(value)return value;await delay(250);}throw Error("Timeout: "+label);};
const json=async(page,path,method="GET",data)=>{const response=await page.request.fetch(origin+path,{method,headers:{origin},...(data?{data}:{}),timeout:45000});assert.equal(response.status(),200,path+" "+(await response.text()).slice(0,160));return await response.json();};
const button=(page,name)=>page.getByRole("button",{name}).filter({visible:true}).first();
const shot=async(page,name)=>{assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));if(process.env.QA){mkdirSync(process.env.QA,{recursive:true});await page.screenshot({path:process.env.QA+"/"+name+".png"});}};
try{
 for(const f of fixtures){
  const base="/api/mesa/"+f.campaignId+"/sessoes/"+f.sessionId,sessionUrl=origin+"/mesa/"+f.campaignId+"/sessao/"+f.sessionId;
  const account=async(a,width)=>{const ctx=await browser.newContext({viewport:{width,height:900}}),p=await ctx.newPage();p.setDefaultTimeout(60000);await p.addInitScript(()=>document.addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent="nextjs-portal{display:none!important}";document.head.append(s)}));await p.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());await json(p,"/api/auth/sign-in/email","POST",{email:a.email,password:a.password});await p.goto(sessionUrl,{waitUntil:"domcontentloaded",timeout:120000});return p;};
  const gm=await account(f.gm,1280),owner=await account(f.owner,f.width),other=await account(f.other,f.width);
  const snap=p=>json(p,base+"/snapshot"),get=(s,id)=>s.encounter.combat.combatants.find(c=>c.id===id);
  const before=await snap(gm),actor=get(before,f.owner.heroId);assert.equal(actor.size,"medium");
  assert.equal(actor.preparedEntries.find(e=>e.entryId===d1).spent,false);
  assert((await snap(other)).enlargeOwnerPilot===undefined);
  if(f.width===390){await button(owner,/^Mesa$/).click();}else await button(owner,/^Ações$/).click();
  const ownerPanel=owner.getByRole("region",{name:"Aumentar Pessoa — jogador"});
  await ownerPanel.waitFor();await shot(owner,"enlarge-"+f.width+"-request");
  const requestWait=owner.waitForResponse(r=>r.url()===origin+base+"/commands"&&r.request().method()==="POST"&&r.request().postDataJSON()?.command?.type==="enlarge_self_request");
  await ownerPanel.getByRole("button",{name:"Solicitar conjuração"}).click();
  const req=await requestWait;assert.equal(req.status(),200,await req.text());
  const body=req.request().postDataJSON();assert.deepEqual(body.command.operation,{kind:"cast",preparedEntryId:d1});
  assert.equal(get(await snap(gm),f.owner.heroId).preparedEntries.find(e=>e.entryId===d1).spent,false);
  await button(gm,/^Ações$/).click();
  const gmPanel=gm.getByRole("region",{name:"Aumentar Pessoa — Mestre"});await gmPanel.waitFor();await shot(gm,"enlarge-"+f.width+"-approve");
  const approveWait=gm.waitForResponse(r=>r.url()===origin+base+"/commands"&&r.request().postDataJSON()?.command?.type==="enlarge_self_decide");
  await gmPanel.getByRole("button",{name:/Aprovar conjuração/}).click();const approval=await approveWait;assert.equal(approval.status(),200,await approval.text());
  const approvalWire=approval.request().postDataJSON(),receipt=await approval.json();
  const pending=await snap(gm),after=get(pending,f.owner.heroId);assert.equal(after.size,"medium");assert.equal(after.usedFullRound,true);
  assert.deepEqual(after.preparedEntries.filter(e=>e.spent).map(e=>e.entryId),[d1]);
  // Official session command turns, after casting through UI; this tests the
  // same transactional store rather than directly editing magic state.
  const accounts=new Map([[f.owner.heroId,owner],[f.other.heroId,other]]);
  for(let i=0;i<5;i++){const s=await snap(gm),a=get(s,f.owner.heroId);if(a.size==="large")break;const c=s.encounter.combat,id=c.initiative[c.turnIndex].id;
   await json(accounts.get(id)??gm,base+"/commands","POST",{expectedRevision:s.revision,idempotencyKey:randomUUID(),command:{type:"combat_action",action:{type:"end-turn",actorId:id}}});
  }
  const done=await snap(gm),grown=get(done,f.owner.heroId);assert.equal(grown.size,"large");assert.equal(grown.reachFeet,10);assert.equal(grown.activeEffects.find(e=>e.effectSpecId==="spell:enlarge-person").remainingRounds,130);
  assert.deepEqual(await json(gm,base+"/commands","POST",approvalWire),receipt);
  await owner.reload({waitUntil:"domcontentloaded"});if(f.width===390)await button(owner,/^Mesa$/).click();else await button(owner,/^Ações$/).click();
  await owner.getByRole("region",{name:"Aumentar Pessoa — jogador"}).getByRole("button",{name:/Solicitar dispensa/}).waitFor();await shot(owner,"enlarge-"+f.width+"-settled");
  assert.equal(get(await snap(gm),f.owner.heroId).size,"large");
  console.log("PASS real Mesa UI",f.width,"owner exact D1, GM approval, full-round growth, reload + idempotent replay");
  // Close independent SSE-backed browser contexts with a bounded teardown.
  await Promise.race([Promise.all([owner.context().close(),other.context().close(),gm.context().close()]),delay(5000)]);
 }
 const {Client}=require("pg"),sql=new Client({connectionString:dbUrl.toString()});await sql.connect();
 try{for(const f of fixtures){const x=await sql.query("select build from character where id=$1",[f.globalId]);assert.deepEqual(x.rows[0].build,f.globalBefore);console.log("PASS ficha global sintética intacta",f.width);}}
 finally{await sql.end();}
}finally{await Promise.race([browser.close(),delay(10000)]);}
process.exit(0);
