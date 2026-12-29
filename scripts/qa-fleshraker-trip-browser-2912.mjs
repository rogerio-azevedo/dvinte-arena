// Synthetic, loopback-only Chrome QA. No production records or flags.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createRequire} from "node:module";
import {readFileSync,writeFileSync} from "node:fs";
import {setTimeout as sleep} from "node:timers/promises";
const require=createRequire(import.meta.url);
assert.equal(process.env.DATABASE_URL,"postgresql://postgres@127.0.0.1:54932/dvinte_fleshraker_trip_qa");
const origin="http://127.0.0.1:39432";assert.equal(process.env.BETTER_AUTH_URL,origin);
assert(process.env.BETTER_AUTH_SECRET?.includes("fleshraker-trip-qa"));
const file="/tmp/dvinte-fleshraker-trip-qa/fixture.json",key="dvinte.localArena.activeRun.v1";
const tripTag="fleshraker-leaping-pounce:trip";
if(process.argv[2]==="seed"){
 const {generateCharacter}=require("../lib/game/generate-character.ts");
 const {startTacticalScenarioCombat}=require("../lib/game/arena-session.ts");
 const {makeCombatant}=require("../lib/rules/combat/factory.ts");
 const {startCombat,getLegalActions,applyAction}=require("../lib/rules/combat/engine.ts");
 const {combatantFromAnimalCompanion,computeAnimalCompanionSheet}=require("../lib/rules/companions.ts");
 const build={...generateCharacter({level:8,classId:"druid",seed:785}),id:"summit-synthetic",name:"Summit QA",ownerId:"qa-user",baseScores:{str:12,dex:14,con:15,int:10,wis:18,cha:10}};
 const rec={id:"dino-synthetic",ownerContext:"character",ownerEntityId:build.id,ownerUserId:build.ownerId,kind:"animal-companion",name:"Dino QA",speciesId:"fleshraker",miniId:"fleshraker-dino",status:"active",knownTricks:["attack","defend","heel","down","track","come"],bonusTricks:["fetch","guard"],feats:["toughness","improved-natural-attack","weapon-focus"],skillRanks:{},vitals:{currentHp:39,maxHp:39,nonlethalDamage:0,conditions:[],updatedAt:"2026-12-29T00:00:00Z"},revision:1,createdAt:"2026-12-29T00:00:00Z",updatedAt:"2026-12-29T00:00:00Z"};
 const mkDino=(team)=>{const d=combatantFromAnimalCompanion(computeAnimalCompanionSheet(build,rec),rec,{id:build.id,team,ownerId:build.ownerId},{x:2,y:2});d.team=team;d.bab=40;d.abilities.str=50;return d};
 const mkTarget=(team)=>{const u=makeCombatant({id:"target-synthetic",name:"Alvo Sintético",team,kind:team==="party"?"pc":"monster",ownerId:team==="party"?"qa-user":undefined,position:{x:6,y:2},poisonImmune:true,abilities:{str:2,dex:2,con:14,int:10,wis:10,cha:10},hp:2000,bab:0,attacks:[]});u.saves={fort:100,ref:0,will:0};u.speed=0;return u};
 const resolveInit=s=>{while(s.interactiveRolls?.phase==="initiative"){const r=s.interactiveRolls.pending[0];s=applyAction(s,{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id},{nowMs:2000});}return s};
 const makeRun=(combat,title)=>({builds:[build],companions:[rec],stage:1,title,combat,damageHistory:{},tacticalMode:true,scenarioId:"wolf-pack",runIsSandbox:true,activeSandboxRefs:[]});
 const tactical=startTacticalScenarioCombat({scenarioId:"wolf-pack",builds:[build],companions:[rec],seed:4201,autoMonsters:false,fleshrakerPounceTripPractice:true});
 assert(tactical.combat.fleshrakerPounceTripPractice);
 let fixture;
 for(let seed=1;seed<100&&!fixture;seed++){
  const d=mkDino("party"),t=mkTarget("monsters");
  let s=startCombat({seed,party:[d],monsters:[t],map:{width:10,height:10,walls:[]},rulesVersion:"checks-v3",transformationAbilityVersion:"srd-ex-trigger-v1",fleshrakerPounceTripPractice:true,interactiveRolls:{enabled:true,defaultTimeoutMs:10000,nowMs:1000}});
  s=resolveInit(s);s.turnIndex=s.initiative.findIndex(i=>i.id===d.id);
  const action=getLegalActions(s,d.id).find(a=>a.type==="charge"&&a.targetId===t.id&&a.attackId==="tail");
  if(!action)continue;
  const result=applyAction(s,action,{nowMs:2500}),req=result.interactiveRolls.pending.find(r=>r.continuation.sourceLabel===tripTag);
  if(!req)continue;
  const resolved=applyAction(result,{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id},{nowMs:2600});
  if(!resolved.log.some(e=>e.tag===tripTag&&e.type==="trip"))continue;
  fixture={run:makeRun(s,"Dino QA (Bote Saltador)"),actorId:d.id,targetId:t.id};
 }
 assert(fixture);
 // Actual arena consumable path: a depleted physical wand plus an available
 // distinct physical wand with same catalog ID and mirrored legacy bag.
 const casterBuild={...generateCharacter({level:5,classId:"wizard",seed:12345}),id:"caster-synthetic",name:"Conjurador QA",ownerId:"qa-user"};
 const caster=makeCombatant({id:casterBuild.id,name:casterBuild.name,team:"party",kind:"pc",ownerId:casterBuild.ownerId,position:{x:2,y:2},hp:50,abilities:{str:10,dex:12,con:14,int:18,wis:10,cha:10},attacks:[]});
 const wand={itemId:"wand-magic-missile-5th",kind:"wand",namePt:"Varinha QA",spellId:"magic-missile",casterLevel:5,maxCharges:50};
 caster.consumables=[wand.itemId];caster.consumableInstances=[{...wand,instanceId:"depleted-wand",charges:0},{...wand,instanceId:"exact-wand",charges:2}];
 const itemTarget=mkTarget("monsters");
 let itemCombat=startCombat({seed:777,party:[caster],monsters:[itemTarget],map:{width:10,height:10,walls:[]},rulesVersion:"checks-v3",interactiveRolls:{enabled:true,defaultTimeoutMs:10000,nowMs:1000}});
 itemCombat=resolveInit(itemCombat);itemCombat.turnIndex=itemCombat.initiative.findIndex(i=>i.id===caster.id);
 const legalItem=getLegalActions(itemCombat,caster.id).filter(a=>a.type==="use-item"&&a.itemId===wand.itemId);
 assert(legalItem.length>0);assert(legalItem.every(a=>a.consumableInstanceId==="exact-wand"));
 fixture.item={run:{...makeRun(itemCombat,"Conjurador QA (instância de varinha)"),builds:[casterBuild],companions:[]},actorId:caster.id,targetId:itemTarget.id};
 writeFileSync(file,JSON.stringify(fixture),{mode:0o600,flag:"wx"});console.log("Seeded engine-certified synthetic charge and exact consumable.");process.exit(0);
}
assert.equal(process.argv[2],"browser");
const fixture=JSON.parse(readFileSync(file,"utf8"));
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
  const loaded=p.waitForResponse(r=>r.url()===origin+"/api/characters"&&r.ok(),{timeout:120000});
  await p.goto(origin+"/arena/local",{waitUntil:"domcontentloaded",timeout:120000});await loaded;
  await fn(p,read,button);
 }catch(e){console.log("BODY",width,(await p.locator("body").innerText()).slice(-4000));throw e;}finally{await ctx.close();}
}
try{
 for(const width of (process.env.QA_WIDTH?[Number(process.env.QA_WIDTH)]:[1280,390])){
  await run(width,null,async(p,read,button)=>{
   await button("Abrir Treino Tático").click();await p.getByLabel(/Usar grupo de demonstração/).check();await button(/Matilha de Lobos/).click();
   const s=await until(async()=>{const s=await read();return s?.fleshrakerPounceTripPractice?s:null},"actual tactical host");
   assert(s.interactiveRolls.enabled);console.log(width,"real Treino Tático host flag");
  });
  await run(width,fixture,async(p,read,button)=>{
   await button(/^Atacar(?: A)?$/).click();
   await p.locator(width===390?'[aria-label="Ações contextuais e alvos"]':'[aria-label="Alvos ao alcance"]').getByRole("button",{name:/^(?:Atacar: )?Alvo Sintético/}).click();
   const choice=p.getByRole("group",{name:"Escolher mordida ou cauda"});
   await choice.waitFor({state:"visible"});await choice.getByRole("button",{name:/Cauda/}).first().click();
   const pending=await until(async()=>{const s=await read();return s?.interactiveRolls?.pending.find(r=>r.continuation.sourceLabel===tripTag)?s:null},"Bote P3 after real charge");
   const req=pending.interactiveRolls.pending.find(r=>r.continuation.sourceLabel===tripTag);
   assert.equal(req.actorId,fixture.actorId);assert.equal(req.bonus,20);assert.equal(req.deadlineAtMs-req.availableAtMs,10000);
   assert(!pending.combatants.find(c=>c.id===fixture.targetId).conditions.includes("prone"));assert.equal(pending.log.filter(e=>e.tag===tripTag).length,0);
   assert(pending.combatants.find(c=>c.id===fixture.actorId).usedFullRound);
   if(width===1280)await p.getByTestId("pending-roll-card-"+fixture.actorId).getByRole("button",{name:/Rolar d20/}).click();
   else await p.reload({waitUntil:"domcontentloaded"});
   const resolved=await until(async()=>{const s=await read();return s?.log.some(e=>e.tag===tripTag)?s:null},"resolved trip P3");
   assert.equal(resolved.log.filter(e=>e.tag===tripTag&&e.type==="trip").length,1);
   assert.equal(resolved.log.filter(e=>e.tag==="fleshraker-grapple-chain-manual").length,1);
   assert(resolved.combatants.find(c=>c.id===fixture.targetId).conditions.includes("prone"));
   assert.equal((resolved.holds??[]).length,0);
   assert.equal(resolved.interactiveRolls.recentResolved.find(r=>r.id===req.id).resolutionSource,width===1280?"manual":"timeout");
   assert.equal(resolved.log.filter(e=>["hit","miss"].includes(e.type)).length,pending.log.filter(e=>["hit","miss"].includes(e.type)).length);
   await p.reload({waitUntil:"domcontentloaded"});
   const restored=await until(async()=>{const s=await read();return s?.log.some(e=>e.tag===tripTag)?s:null},"reload");
   assert.equal(restored.log.filter(e=>e.tag===tripTag).length,1);
   console.log(width,"real charge, P3",width===1280?"manual":"timeout","prone exactly once, no invented hold or attack");
  });
  await run(width,fixture.item,async(p,read,button)=>{
   await button(/^Itens$/).click();
   const option=button(/Varinha de Mísseis Mágicos|wand-magic-missile-5th/i);
   await option.waitFor({state:"visible"});
   await option.click();
   const getCharges=s=>s?.combatants.find(c=>c.id===fixture.item.actorId)?.consumableInstances.map(i=>[i.instanceId,i.charges]);
   const settled=await until(async()=>{const s=await read();return getCharges(s)?.some(([id,n])=>id==="exact-wand"&&n===1)?s:null},"exact physical wand after real action");
   assert.deepEqual(getCharges(settled),[["depleted-wand",0],["exact-wand",1]]);
   assert(settled.combatants.find(c=>c.id===fixture.item.targetId).hp<2000);
   await p.reload({waitUntil:"domcontentloaded"});
   const restored=await until(async()=>{const s=await read();return getCharges(s)?.some(([id,n])=>id==="exact-wand"&&n===1)?s:null},"reload exact item");
   assert.deepEqual(getCharges(restored),[["depleted-wand",0],["exact-wand",1]]);
   console.log(width,"real Items drawer, exact instance one charge, depleted remains zero on reload");
  });
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
