// Browser acceptance on disposable PostgreSQL and Next loopback. No production accounts.
// Install playwright-core separately and set CHROMIUM; all other deps from repo.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
const require=createRequire(import.meta.url);
const origin="http://127.0.0.1:3490";
assert.equal(process.env.BETTER_AUTH_URL,origin);
assert.equal(new URL(process.env.DATABASE_URL).href,"postgresql://postgres@127.0.0.1:56489/mesa_fresh_qa");
const { chromium }=require("playwright-core");
const { generateCharacter }=require("../lib/game/generate-character.ts");
const store=require("../lib/server/gm-campaign/store.ts");
const chars=require("../lib/server/characters.ts");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader"]});
const errors=[];
const pages=[];
let base="";
async function json(page,path,method="GET",data,status=200){
  const r=await page.request.fetch(origin+path,{method,headers:{origin},...(data?{data}:{}),timeout:45_000});
  assert.equal(r.status(),status,path+" "+(await r.text()).slice(0,180));
  return r.json();
}
async function account(name,width){
  const context=await browser.newContext({viewport:{width,height:900}});
  const page=await context.newPage();
  pages.push(page);
  page.setDefaultTimeout(90_000);
  await page.addInitScript(()=>document.addEventListener("DOMContentLoaded",()=>{
    const style=document.createElement("style"); style.textContent="nextjs-portal{display:none!important}";document.head.append(style);
  }));
  await page.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
  page.on("pageerror",err=>errors.push(err.message));
  const login=await json(page,"/api/auth/sign-up/email","POST",{name,email:randomUUID()+"@example.invalid",password:randomUUID()});
  const tracked={page,context,id:login.user.id,width,latest:null,streams:0,heroId:null};
  page.on("request",r=>{if(base&&r.url()===origin+base+"/stream")tracked.streams++;});
  page.on("response",async r=>{
    if(base&&r.url().startsWith(origin+base+"/snapshot")&&r.ok()){
      try{const s=await r.json();if(!tracked.latest||s.revision>=tracked.latest.revision)tracked.latest=s;}catch{}
    }
  });
  return tracked;
}
async function until(fn,label,timeout=90000){
  const end=Date.now()+timeout;
  while(Date.now()<end){const result=await fn();if(result)return result;await delay(250);}
  throw new Error("Timeout: "+label);
}
const snap=(p)=>json(p.page,base+"/snapshot");
const command=(p,revision,cmd,status=200,key=randomUUID())=>json(p.page,base+"/commands","POST",{expectedRevision:revision,idempotencyKey:key,command:cmd},status);
const visibleButton=(p,name)=>p.page.getByRole("button",{name,exact:typeof name==="string"}).first();
async function shot(p,label){
  assert(await p.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label+" horizontal overflow");
  if(process.env.QA)await p.page.screenshot({path:process.env.QA+"/"+label+".png"});
}
async function nav(p,url){await p.page.goto(url,{waitUntil:"domcontentloaded",timeout:120000});}
try {
 const gm=await account("GM Mesa QA",1280),a=await account("Dono QA",1280),b=await account("Colega QA",390),c=await account("Observador QA",390);
 const campaign=await store.createGmCampaign(gm.id,{title:"QA Mesa ABC",description:"Fixture sintética",alias:"GM QA",settings:{version:1,showEnemyHpToPlayers:false,allowPlayerFreeRoll:true,defaultAiDifficulty:"adventurer",absenceControlPolicy:{allowTemporaryControl:true,allowGmManual:true,allowLocalAi:true,allowExternalCopilot:false,defaultResources:{allowConsumables:false,allowSpellSlots:false,allowDailyAbilities:false,allowArtifactPowers:false},returnBehavior:"auto_return"}}});
 const cid=campaign.id,invite=await store.createGmInvite(gm.id,cid,{expiresInHours:24,maxUses:3});
 for(const [i,p] of [a,b,c].entries()){
  const build={...generateCharacter({classId:"fighter",raceId:"human",level:5,weaponId:"longsword",seed:i+12,name:"Herói QA "+i}),id:randomUUID()};
  assert((await chars.upsertCharacter(p.id,build)).ok);
  p.heroId=(await store.acceptGmInvite(p.id,"Jogador QA "+i,invite.token,{alias:"Jogador QA "+i,characterId:build.id})).heroId;
 }
 const draft={schemaVersion:1,title:"Encontro QA",objective:"Delegação voluntária",publicDescription:"Treino",mapRef:{kind:"blank",mode:"grid",width:14,height:10},mapPresetId:"blank:grid:14x10",aiDifficulty:"adventurer",units:[{unitId:"qa-orc",label:"Orc QA",source:{kind:"srd",templateId:"orc"},team:"monsters",position:{x:10,y:2},control:"auto"}],partySpawns:[{x:2,y:2},{x:2,y:5},{x:2,y:8}]};
 const saved=await store.saveGmEncounterDraft(gm.id,cid,draft);
 const pub=await store.publishGmEncounter(gm.id,cid,saved.id);
 const opened=await json(gm.page,"/api/mesa/"+cid+"/sessoes","POST",{title:"Mesa QA ABC",mapRef:draft.mapRef,initialParticipation:[{heroId:c.heroId,mode:"absent_excluded",reason:"Teste sintético"}]});
 const sid=opened.sessionId; base="/api/mesa/"+cid+"/sessoes/"+sid;
 const url=origin+"/mesa/"+cid+"/sessao/"+sid;
 await Promise.all([gm,a,b,c].map(p=>nav(p,url)));
 await until(async()=>{const s=await snap(gm);return [a,b,c].every(p=>s.members.find(m=>m.userId===p.id)?.presenceState==="online")&&[gm,a,b,c].every(p=>p.streams>0);},"4 browsers/SSE");
 await command(gm,(await snap(gm)).revision,{type:"start_encounter",revisionId:pub.revisionId,seed:777,confirmExcludedHeroIds:[c.heroId]});
 const initial=await snap(gm);assert(!initial.encounter.combat.combatants.some(x=>x.id===c.heroId));
 for(const req of initial.encounter.combat.interactiveRolls?.pending??[]){
  const p=[a,b].find(p=>p.id===req.authorizedOwnerUserId)??gm;
  await command(p,(await snap(gm)).revision,{type:"combat_action",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}});
 }
 await until(()=>a.latest?.encounter&&a.latest.revision===(gm.latest?.revision),"owner sees encounter");
 // Authenticated offer uses supported route; acceptance and reclaim below click actual UI.
 await visibleButton(b,"Mesa").click();
 await json(a.page,base+"/peer-delegation","POST",{gmHeroId:a.heroId,recipientUserId:b.id,scopeKind:"until_encounter_end",ttlMinutes:60,inviteTtlMinutes:10,allowedResources:{allowConsumables:false,allowSpellSlots:false,allowDailyAbilities:false,allowArtifactPowers:false},expectedRevision:(await snap(gm)).revision,idempotencyKey:randomUUID()});
 await visibleButton(b,"Aceitar delegação").waitFor({timeout:25000});
 assert.equal((await snap(c)).peerDelegation.pendingInvites.length,0);
 await Promise.all([b.page.waitForResponse(r=>r.url().includes("/peer-delegation/invites/")&&r.request().method()==="POST"&&r.ok()),visibleButton(b,"Aceitar delegação").click()]);
 await until(async()=>{const s=await snap(b);return s.peerDelegation.activeLeases[0]??null;},"accepted role");
 assert.equal((await snap(c)).peerDelegation.activeLeases.length,0);
 await shot(b,"delegate-mobile");await shot(a,"owner-desktop");
 await Promise.all([a.page.waitForResponse(r=>r.url().includes("/peer-delegation/leases/")&&r.request().method()==="POST"&&r.ok()),visibleButton(a,"Retomar controle").click()]);
 await until(async()=>!(await snap(b)).peerDelegation.activeLeases.length,"owner reclaim");
 await b.page.reload({waitUntil:"domcontentloaded",timeout:120000});
 assert.equal((await snap(b)).peerDelegation.activeLeases.length,0);
 assert.equal((await snap(c)).peerDelegation.activeLeases.length,0);
 assert.deepEqual(errors,[]);
 console.log("PASS 4 browsers Mesa: excluded hero, online peer acceptance, observer privacy, owner reclaim and reload.");
} catch(e){ for(let i=0;i<pages.length;i++){await pages[i].screenshot({path:process.env.QA+"/failure-"+i+".png",timeout:3000}).catch(()=>{}); console.log("Page",i,(await pages[i].locator("body").innerText()).slice(0,1100));} throw e;} finally {await browser.close();}
