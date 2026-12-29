// Synthetic, loopback-only Chrome QA. No production records or flags.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createRequire} from "node:module";
import {readFileSync,writeFileSync} from "node:fs";
import {setTimeout as sleep} from "node:timers/promises";
const require=createRequire(import.meta.url);
assert.equal(process.env.DATABASE_URL,"postgresql://postgres@127.0.0.1:54931/dvinte_fleshraker_qa");
const origin="http://127.0.0.1:39431";assert.equal(process.env.BETTER_AUTH_URL,origin);
assert(process.env.BETTER_AUTH_SECRET?.includes("fleshraker-qa"));
const file="/tmp/dvinte-companion-2912-qa/fleshraker-fixtures.json",key="dvinte.localArena.activeRun.v1";
const doseList=u=>(u?.activeEffects??[]).filter(e=>e.effectSpecId.startsWith("poison:fleshraker-secondary:"));
const logs=(s,type)=>s.log.filter(e=>e.sourceAbilityId==="fleshraker-poison-secondary"&&(!type||e.type===type));
if(process.argv[2]==="seed"){
 const {generateCharacter}=require("../lib/game/generate-character.ts");
 const {startTacticalScenarioCombat}=require("../lib/game/arena-session.ts");
 const {makeCombatant}=require("../lib/rules/combat/factory.ts");
 const {startCombat,getLegalActions,applyAction,currentActor}=require("../lib/rules/combat/engine.ts");
 const {combatantFromAnimalCompanion,computeAnimalCompanionSheet}=require("../lib/rules/companions.ts");
 const build={...generateCharacter({level:8,classId:"druid",seed:785}),id:"summit-synthetic",name:"Summit QA",ownerId:"qa-user",baseScores:{str:12,dex:14,con:15,int:10,wis:18,cha:10}};
 const rec={id:"dino-synthetic",ownerContext:"character",ownerEntityId:build.id,ownerUserId:build.ownerId,kind:"animal-companion",name:"Dino QA",speciesId:"fleshraker",miniId:"fleshraker-dino",status:"active",knownTricks:["attack","defend","heel","down","track","come"],bonusTricks:["fetch","guard"],feats:["toughness","improved-natural-attack","weapon-focus"],skillRanks:{},vitals:{currentHp:39,maxHp:39,nonlethalDamage:0,conditions:[],updatedAt:"2026-12-29T00:00:00Z"},revision:1,createdAt:"2026-12-29T00:00:00Z",updatedAt:"2026-12-29T00:00:00Z"};
 const mkDino=(team)=>{const d=combatantFromAnimalCompanion(computeAnimalCompanionSheet(build,rec),rec,{id:build.id,team,ownerId:build.ownerId},{x:2,y:2});d.team=team;d.bab=20;return d};
 const mkTarget=(team)=>{const u=makeCombatant({id:"target-synthetic",name:"Alvo Sintético",team,kind:team==="party"?"pc":"monster",ownerId:team==="party"?"qa-user":undefined,position:{x:3,y:2},abilities:{str:12,dex:28,con:14,int:10,wis:10,cha:10},hp:2000,bab:0,attacks:[]});u.saves={fort:100,ref:0,will:0};u.speed=0;return u};
 const resolveInit=s=>{while(s.interactiveRolls?.phase==="initiative"){const r=s.interactiveRolls.pending[0];s=applyAction(s,{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id},{nowMs:2000});}return s};
 const makeRun=(combat,title)=>({builds:[build],companions:[rec],stage:1,title,combat,damageHistory:{},tacticalMode:true,scenarioId:"wolf-pack",runIsSandbox:true,activeSandboxRefs:[]});
 // Real constructor first validates the chosen host. Controlled fixtures then
 // use the same engine to place adjacent inert synthetic actors reproducibly.
 const tactical=startTacticalScenarioCombat({scenarioId:"wolf-pack",builds:[build],companions:[rec],seed:4201,autoMonsters:false,fleshrakerPoisonPractice:true});
 assert(tactical.combat.fleshrakerPoisonPractice);
 const create=(human,seed)=>{
  const d=mkDino(human?"monsters":"party"), t=mkTarget(human?"party":"monsters");
  let s=startCombat({seed,party:human?[t]:[d],monsters:human?[d]:[t],map:{width:10,height:10,walls:[]},rulesVersion:"checks-v3",transformationAbilityVersion:"srd-ex-trigger-v1",fleshrakerPoisonPractice:true,interactiveRolls:{enabled:true,defaultTimeoutMs:10000,nowMs:1000}});
  s=resolveInit(s);s.turnIndex=s.initiative.findIndex(i=>i.id===d.id);
  return {s,d,t};
 };
 let initial,late;
 for(let seed=1;seed<200&&!initial;seed++){
  const {s,d,t}=create(false,seed);
  const action=getLegalActions(s,d.id).find(a=>a.type==="attack"&&a.targetId===t.id&&a.attackId==="claw-left");
  assert(action);const result=applyAction(s,action,{nowMs:2500});
  const save=result.log.find(e=>e.sourceAbilityId==="fleshraker-poison"&&e.type==="save");
  if(save?.check?.status==="success"&&doseList(result.combatants.find(c=>c.id===t.id)).length===1)initial={run:makeRun(s,"Dino QA (exposição)"),actorId:d.id,targetId:t.id,dc:save.dc};
 }
 assert(initial);
 for(let seed=1;seed<200&&!late;seed++){
  let {s,d,t}=create(true,seed);const exposureRound=s.round, exposureTurn=s.turnIndex;
  s=applyAction(s,{type:"attack",actorId:d.id,targetId:t.id,attackId:"claw-left"},{nowMs:2500});
  const req=s.interactiveRolls.pending.find(r=>r.continuation.kind==="monster-poison-save");if(!req)continue;
  s=applyAction(s,{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id},{nowMs:2600});
  if(doseList(s.combatants.find(c=>c.id===t.id)).length!==1||s.combatants.find(c=>c.id===t.id).abilityDamage?.dex)continue;
  const dose=doseList(s.combatants.find(c=>c.id===t.id))[0];
  s.combatants.find(c=>c.id===t.id).saves.fort=-100;
  s.combatants.find(c=>c.id===d.id).attacks=[];s.combatants.find(c=>c.id===d.id).speed=0;
  // Advance using real end-turn actions (no changing round/clock). Stop on
  // human actor's turn just before the exposure cursor in round 11.
  let steps=0;
  while(steps++<50){
   const test=applyAction(s,{type:"end-turn",actorId:currentActor(s).id},{nowMs:3000});
   if(test.interactiveRolls.pending.some(r=>r.continuation.fleshrakerSecondary)){
    if(currentActor(s).id!==t.id)break;
    late={run:makeRun(s,"Dino QA (dose secundária)"),actorId:d.id,targetId:t.id,dc:dose.dc,exposureRound,exposureTurn};break;
   }
   s=test;
  }
 }
 assert(late,"human actor immediately preceding dose");
 writeFileSync(file,JSON.stringify({initial,late}),{mode:0o600,flag:"wx"});console.log("Seeded engine-certified synthetic fixtures.");process.exit(0);
}
assert.equal(process.argv[2],"browser");
const {initial,late}=JSON.parse(readFileSync(file,"utf8"));
const {chromium}=require(process.env.PLAYWRIGHT_MODULE);
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader","--disable-background-timer-throttling"]});
const errors=[];
async function until(fn,label,timeout=90000){const end=Date.now()+timeout;while(Date.now()<end){const x=await fn();if(x)return x;await sleep(150);}throw Error("Timeout "+label);}
async function run(width,fixture,fn){
 const ctx=await browser.newContext({viewport:{width,height:900}});
 const p=await ctx.newPage();p.setDefaultTimeout(20000);p.on("pageerror",e=>errors.push(e.message));
 try{
  await p.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
  const signup=await ctx.request.post(origin+"/api/auth/sign-up/email",{headers:{origin},data:{name:"Dino QA",email:randomUUID()+"@example.invalid",password:randomUUID()+"QA!"}});assert.equal(signup.status(),200,await signup.text());
  await p.addInitScript(({key,run})=>{
   if(run&&location.pathname==="/arena/local"&&!sessionStorage.getItem(key+".qa-seeded")){sessionStorage.setItem(key,JSON.stringify(run));sessionStorage.setItem(key+".qa-seeded","true");}
   document.addEventListener("DOMContentLoaded",()=>{const style=document.createElement("style");style.textContent="nextjs-portal{display:none!important}";document.head.append(style);});
  },{key,run:fixture?.run??null});
  const read=()=>p.evaluate(k=>JSON.parse(sessionStorage.getItem(k)||"null")?.combat,key);
  const button=name=>p.getByRole("button",{name}).filter({visible:true}).first();
  const loaded=p.waitForResponse(r=>r.url()===origin+"/api/characters"&&r.ok(),{timeout:60000});
  await p.goto(origin+"/arena/local",{waitUntil:"domcontentloaded"});await loaded;
  await fn(p,read,button);
 }catch(e){console.log("BODY",width,(await p.locator("body").innerText()).slice(-4000));throw e;}finally{await ctx.close();}
}
try{
 for(const width of (process.env.QA_WIDTH?[Number(process.env.QA_WIDTH)]:[1280,390])){
  await run(width,null,async(p,read,button)=>{
   await button("Abrir Treino Tático").click();console.log(width,"clicked treino");await p.getByLabel(/Usar grupo de demonstração/).check();console.log(width,"demo checked");await button(/Matilha de Lobos/).click();
   const s=await until(async()=>{const s=await read();return s?.fleshrakerPoisonPractice?s:null},"actual tactical host");
   assert(s.interactiveRolls.enabled);console.log(width,"real Treino Tático host flag");
  });
  await run(width,initial,async(p,read,button)=>{
   await button(/^Atacar(?: A)?$/).click();await p.locator(width===390?'[aria-label="Ações contextuais e alvos"]':'[aria-label="Alvos ao alcance"]').getByRole("button",{name:/^(?:Atacar: )?Alvo Sintético/}).click();
   const choice=p.getByRole("group",{name:"Escolher mordida ou cauda"});
   if(await choice.isVisible())await choice.getByRole("button",{name:/Garra/}).first().click();
   const s=await until(async()=>{const s=await read();return doseList(s?.combatants.find(c=>c.id===initial.targetId)).length?s:null},"initial wound");
   assert.equal(doseList(s.combatants.find(c=>c.id===initial.targetId)).length,1);assert.equal(doseList(s.combatants.find(c=>c.id===initial.targetId))[0].dc,initial.dc);
   assert(s.log.some(e=>e.sourceAbilityId==="fleshraker-poison"&&e.check?.status==="success"));
   assert.equal(logs(s).length,0);console.log(width,"real attack after initial successful save");
  });
  await run(width,late,async(p,read,button)=>{
   await button(/^Encerrar(?: turno)?(?: E)?$/i).click();
   const pending=await until(async()=>{const s=await read();return s?.interactiveRolls?.pending.find(r=>r.continuation.fleshrakerSecondary)?s:null},"due P3");
   const req=pending.interactiveRolls.pending.find(r=>r.continuation.fleshrakerSecondary);
   assert.equal(pending.round,late.exposureRound+10);assert.equal(pending.turnIndex,late.exposureTurn);assert.equal(req.dc,late.dc);assert.equal(logs(pending).length,0);
   assert.equal(req.deadlineAtMs-req.availableAtMs,10000);
   if(width===1280){await p.getByTestId("pending-roll-card-"+late.targetId).getByRole("button",{name:/Rolar d20/}).click();}
   else{await p.reload({waitUntil:"domcontentloaded"});}
   const resolved=await until(async()=>{const s=await read();return logs(s,"save").length?s:null},"resolved P3");
   assert.equal(logs(resolved,"save").length,1);assert.equal(logs(resolved,"condition").length,1);
   assert.equal(resolved.interactiveRolls.recentResolved.find(r=>r.id===req.id).resolutionSource,width===1280?"manual":"timeout");
   assert.equal(doseList(resolved.combatants.find(c=>c.id===late.targetId)).length,0);
   await p.reload({waitUntil:"domcontentloaded"});
   const restored=await until(async()=>{const s=await read();return logs(s,"save").length?s:null},"reload after resolution");
   assert.equal(logs(restored,"save").length,1);assert.equal(logs(restored,"condition").length,1);
   console.log(width,"secondary P3 due at round",pending.round,"resolution",width===1280?"manual":"timeout",", reload no duplicate");
  });
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
