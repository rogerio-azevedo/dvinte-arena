// Browser acceptance on disposable PostgreSQL and Next loopback. No production accounts.
// Install playwright-core separately and set CHROMIUM; all other deps from repo.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
const require=createRequire(import.meta.url);
const origin="http://127.0.0.1:3481";
assert.equal(process.env.BETTER_AUTH_URL,origin);
assert.equal(new URL(process.env.DATABASE_URL).href,"postgresql://lobbyqa@127.0.0.1:56474/lobbyqa");
const { chromium }=require("playwright-core");
const { generateCharacter }=require("../lib/game/generate-character.ts");
const { currentActor }=require("../lib/rules/combat/engine.ts");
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
async function uiCommand(p,label,type){
  const response=p.page.waitForResponse(r=>r.url()===origin+base+"/commands"&&r.request().method()==="POST"&&r.request().postDataJSON()?.command?.type===type);
  await visibleButton(p,label).click();
  const r=await response;
  assert.equal(r.status(),200,await r.text());
  return {wire:r.request().postDataJSON(),receipt:await r.json()};
}
try{
  const gm=await account("Mestre QA",1280), a=await account("Jogador QA A",390), b=await account("Jogador QA B",390);
  const campaign=await store.createGmCampaign(gm.id,{
    title:"Mesa QA IA Browser",description:"Fixture sintética",alias:"Mestre QA",
    settings:{version:1,showEnemyHpToPlayers:false,allowPlayerFreeRoll:true,defaultAiDifficulty:"adventurer",
      absenceControlPolicy:{allowTemporaryControl:true,allowGmManual:true,allowLocalAi:true,allowExternalCopilot:false,
      defaultResources:{allowConsumables:false,allowSpellSlots:false,allowDailyAbilities:false,allowArtifactPowers:false},returnBehavior:"auto_return"}},
  });
  const cid=campaign.id;
  const inv=await store.createGmInvite(gm.id,cid,{expiresInHours:24,maxUses:2});
  for(const [i,p] of [a,b].entries()){
    const build={...generateCharacter({classId:"fighter",raceId:"human",level:5,weaponId:"longsword",seed:i+12,name:"Herói QA "+i}),id:randomUUID()};
    assert((await chars.upsertCharacter(p.id,build)).ok);
    const accepted=await store.acceptGmInvite(p.id,"Jogador QA "+i,inv.token,{alias:"Jogador QA "+i,characterId:build.id});
    p.heroId=accepted.heroId;
    // Fixture opt-in; the control transfer, action and return below use the browser.
    await json(p.page,"/api/mesa/"+cid+"/absence-preference","PATCH",{allowGmManual:true,allowLocalAi:true,resources:{allowConsumables:false,allowSpellSlots:false,allowDailyAbilities:false,allowArtifactPowers:false},preferredAiTactic:"defensive"});
  }
  const draft={schemaVersion:1,title:"Encontro QA",objective:"Retorno do jogador",publicDescription:"Treino privado",mapRef:{kind:"blank",mode:"grid",width:14,height:10},mapPresetId:"blank:grid:14x10",aiDifficulty:"adventurer",
    units:[{unitId:"qa-orc",label:"Orc QA",source:{kind:"srd",templateId:"orc"},team:"monsters",position:{x:10,y:2},control:"auto"}],
    partySpawns:[{x:2,y:2},{x:2,y:5}]};
  const saved=await store.saveGmEncounterDraft(gm.id,cid,draft);
  const pub=await store.publishGmEncounter(gm.id,cid,saved.id);
  const opened=await store.openGmSession(gm.id,cid,{title:"Sessão QA IA",mapRef:draft.mapRef});
  const sid=opened.sessionId;
  base="/api/mesa/"+cid+"/sessoes/"+sid;
  const sessionUrl=origin+"/mesa/"+cid+"/sessao/"+sid;
  await Promise.all([gm,a,b].map(p=>nav(p,sessionUrl)));
  await until(async()=>{
    const s=await snap(gm);
    return [a,b].every(p=>s.members.find(m=>m.userId===p.id)?.presenceState==="online")&&[gm,a,b].every(p=>p.streams>0);
  },"dois jogadores online e SSE abertos");
  await command(gm,(await snap(gm)).revision,{type:"start_encounter",revisionId:pub.revisionId,seed:20261226});
  // Naturally get the first PC's turn; no database initiative edits.
  for(let i=0;i<6;i++){
    const s=await snap(gm),actor=currentActor(s.encounter.combat);
    if(actor.ownerId)break;
    await command(gm,s.revision,{type:"ai_play_unit_turn",actorId:actor.id});
  }
  const initial=await snap(gm),actor=currentActor(initial.encounter.combat);
  const owner=[a,b].find(p=>p.heroId===actor.id);
  assert(owner,"first natural turn belongs to a PC");
  const observer=owner===a?b:a;
  await until(()=>gm.latest?.revision===initial.revision,"GM receives encounter revision via SSE");
  await until(async()=>!(await visibleButton(gm,"Assumir temporariamente").isEnabled()),"online PC cannot be taken over");
  await shot(gm,"gm-online-no-takeover");
  // Real navigation triggers pagehide heartbeat leaving the session.
  await nav(owner,origin+"/mesa");
  const absent=await until(async()=>{const s=await snap(gm);return s.members.find(m=>m.userId===owner.id)?.presenceState==="absent"?s:null;},"browser leave -> absence");
  assert.equal(absent.revision,initial.revision);
  const absenceObservedAt=Date.now();
  await until(()=>visibleButton(gm,"Assumir temporariamente").isEnabled(),"GM UI enabled after same-revision absence",12000);
  console.log("Presence-only UI update within",Date.now()-absenceObservedAt,"ms, combat revision unchanged.");
  await visibleButton(gm,"Assumir temporariamente").click();
  const modal=gm.page.getByRole("dialog",{name:/Assumir controle temporário/});
  await modal.getByRole("button",{name:/Automático — IA local/}).click();
  await modal.getByLabel(/Duração \/ Escopo/).selectOption("until_return");
  await modal.getByLabel(/Motivo \(registrado na auditoria\)/).fill("QA: jogador saiu durante seu turno");
  await shot(gm,"gm-ia-lease-modal");
  const leaseResponse=gm.page.waitForResponse(r=>r.url()===origin+base+"/pc-control"&&r.request().method()==="POST");
  await modal.getByRole("button",{name:"Confirmar controle temporário"}).click();
  const granted=await leaseResponse;
  assert.equal(granted.status(),200,await granted.text());
  const lease=(await granted.json()).lease;
  assert.equal(lease.controller,"game_ai");
  assert.equal(lease.scopeKind,"until_return");
  console.log("Real GM modal granted IA until_return.");
  await until(()=>visibleButton(gm,"Turno IA (PC)").isEnabled(),"IA turn available");
  // Observer loses connection; the gameplay action must persist independently.
  const priorObserverStreams=observer.streams;
  await observer.context.setOffline(true);
  const result=await uiCommand(gm,"Turno IA (PC)","ai_play_unit_turn");
  const afterAi=await snap(gm);
  assert.notEqual(currentActor(afterAi.encounter.combat).id,owner.heroId);
  assert(afterAi.activePcControlLeases.some(l=>l.id===lease.id));
  assert(afterAi.events.some(e=>e.summary.includes("IA local")&&e.summary.includes("Herói QA")));
  // Replay exactly the browser command; no double advancement.
  const replay=await json(gm.page,base+"/commands","POST",result.wire);
  assert.deepEqual(replay,result.receipt);
  assert.deepEqual((await snap(gm)).encounter.combat,afterAi.encounter.combat);
  console.log("IA turn and replay: exact combat on retry.");
  await observer.context.setOffline(false);
  await until(()=>observer.latest&&observer.latest.revision>=afterAi.revision&&observer.streams>priorObserverStreams,"observer reconnect SSE and latest snapshot");
  await shot(observer,"observer-reconnect-mobile");
  console.log("Observer browser reconnected SSE and got latest revision.");
  // Owner returns via browser, not forced lease revocation.
  await nav(owner,sessionUrl);
  await until(async()=>{
    const s=await snap(gm);
    return !s.activePcControlLeases.some(l=>l.id===lease.id)&&s.members.find(m=>m.userId===owner.id)?.presenceState==="online";
  },"real owner returns and lease automatically reclaimed");
  const returned=await snap(gm);
  assert.deepEqual(returned.encounter.combat,afterAi.encounter.combat);
  console.log("Owner browser returned, auto-reclaim preserved combat.");
  await command(gm,result.wire.expectedRevision,{type:"ai_play_unit_turn",actorId:owner.heroId},409);
  // Continue natural initiative until owner has a real turn again.
  for(let i=0;i<12;i++){
    const s=await snap(gm),combat=s.encounter.combat;
    if(combat.pendingAoo){
      const reacting=combat.combatants.find(x=>x.id===combat.pendingAoo.reactorId);
      const p=[a,b].find(x=>x.heroId===reacting.id)??gm;
      await command(p,s.revision,{type:"combat_action",action:{type:"decline-aoo",actorId:reacting.id}});
      continue;
    }
    const current=currentActor(combat);
    if(current.id===owner.heroId)break;
    const p=[a,b].find(x=>x.heroId===current.id);
    if(p)await command(p,s.revision,{type:"combat_action",action:{type:"end-turn",actorId:current.id}});
    else await command(gm,s.revision,{type:"ai_play_unit_turn",actorId:current.id});
  }
  const ownerTurn=await snap(gm);
  assert.equal(currentActor(ownerTurn.encounter.combat).id,owner.heroId);
  await command(gm,ownerTurn.revision,{type:"ai_play_unit_turn",actorId:owner.heroId},400);
  await until(()=>owner.latest?.revision===ownerTurn.revision,"owner browser current turn after reconnect");
  await until(()=>visibleButton(owner,/^Encerrar( turno)?$/).isEnabled(),"owner's ordinary ActionBar restored");
  await shot(owner,"owner-reclaimed-actionbar-mobile");
  const owned=await uiCommand(owner,/^Encerrar( turno)?$/,"combat_action");
  assert.equal(owned.wire.command.action.type,"end-turn");
  const afterOwner=await snap(gm);
  assert.notEqual(currentActor(afterOwner.encounter.combat).id,owner.heroId);
  const ownedReplay=await json(owner.page,base+"/commands","POST",owned.wire);
  assert.deepEqual(ownedReplay,owned.receipt);
  assert.deepEqual((await snap(gm)).encounter.combat,afterOwner.encounter.combat);
  console.log("Owner actual ActionBar end-turn accepted once, replay stable.");
  // Pause, reload both clients, resume through GM buttons as another browser gate.
  await until(()=>gm.latest?.revision===afterOwner.revision,"GM sees owner action via SSE");
  await uiCommand(gm,"Pausar","pause_session");
  const paused=await snap(gm);
  assert.equal(paused.phase,"paused");
  await Promise.all([gm,owner,observer].map(p=>p.page.reload({waitUntil:"domcontentloaded",timeout:120000})));
  await until(()=>gm.latest?.phase==="paused"&&owner.latest?.phase==="paused"&&observer.latest?.phase==="paused","clients reload paused");
  assert.deepEqual((await snap(gm)).encounter.combat,paused.encounter.combat);
  await uiCommand(gm,"Retomar","resume_session");
  const resumed=await snap(gm);
  assert.equal(resumed.phase,"combat");
  assert.deepEqual(resumed.encounter.combat,paused.encounter.combat);
  assert.deepEqual(errors,[]);
  console.log("PASS browser IA local lease, natural turn, observer offline/SSE reconnect, automatic reclaim, owner's UI action, idempotent replay, GM UI pause/reload/resume. No pageerrors.");
} catch(e) {
  if(process.env.QA)for(const [i,p] of pages.entries())await p.screenshot({path:process.env.QA+"/failure-"+i+".png"}).catch(()=>{});
  console.error(e.name,e.message);
  process.exitCode=1;
} finally {
  await browser.close();
}
process.exit(process.exitCode??0);
