// Synthetic loopback Chrome QA, isolated LocalArena only. No character/production mutation.
// Seed through real forge/equip and startArenaCombat, then restore a controlled local snapshot.
// node --import tsx scripts/qa-weapon-v12-local-browser-2812.mjs seed
// node scripts/qa-weapon-v12-local-browser-2812.mjs browser
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createRequire} from "node:module";
import {readFileSync,writeFileSync} from "node:fs";
import {setTimeout as sleep} from "node:timers/promises";
const require=createRequire(import.meta.url);
const db=new URL(process.env.DATABASE_URL??"");
assert.equal(db.hostname,"127.0.0.1");
assert(/\/dvinte_weapon_(v12|v11_v12|v11|integrated)_qa$/.test(db.pathname),"Only explicitly designated synthetic DBs");
const uri=new URL(process.env.BETTER_AUTH_URL??"");
assert.equal(uri.hostname,"127.0.0.1");assert.equal(uri.protocol,"http:");
assert.ok(process.env.BETTER_AUTH_SECRET?.includes("synthetic"));
const origin=uri.origin,file=process.env.WEAPON_V12_BROWSER_FIXTURE;
assert(file?.startsWith("/tmp/")&&file.endsWith(".json")&&!file.includes(".."));
const key="dvinte.localArena.activeRun.v1",mode=process.argv[2];
assert(["seed","browser"].includes(mode));
if(mode==="seed"){
 const {generateCharacter}=require("../lib/game/generate-character.ts");
 const {applyEconomyCommand}=require("../lib/server/economy.ts");
 const {equipItemByInstance}=require("../lib/game/inventory.ts");
 const {startArenaCombat}=require("../lib/game/arena-session.ts");
 const {applyAction,getLegalActions}=require("../lib/rules/combat/engine.ts");
 const fixtures=[];
 for(const width of [1280,390]){
  const base={...generateCharacter({classId:"fighter",raceId:"human",level:8,seed:91}),id:"v12-local-synthetic-"+width,name:"Herói Arremesso QA",goldCp:10_000_000,tokenId:"solar-fighter-m"};
  const bought=applyEconomyCommand(base,{action:"compose-buy",baseId:"longsword",enhancement:2,masterwork:true,specialAbilityIds:["ability-weap-throwing","ability-weap-returning"]});
  assert(bought.ok);const instanceId=bought.ledgerEntry?.instanceId;assert(instanceId);
  const eq=equipItemByInstance(bought.build,{slot:"weapon",instanceId});assert(eq.ok);
  const build=eq.build;
  const {combat}=startArenaCombat({builds:[build],stage:1,seed:7001,autoMonsters:false,weaponThrowingPractice:true});
  assert.equal(combat.weaponThrowingPractice,true);
  const actor=combat.combatants.find(c=>c.id===build.id),foe=combat.combatants.find(c=>c.team==="monsters");
  assert(actor&&foe);
  // One inert opponent, safe distance, known test seed; no mock of UI/action execution.
  combat.combatants=[actor,foe];combat.initiative=combat.initiative.filter(i=>i.id===actor.id||i.id===foe.id);
  combat.turnIndex=combat.initiative.findIndex(i=>i.id===actor.id);
  combat.map={width:12,height:10,walls:[]};
  actor.position={x:2,y:2};actor.usedStandard=actor.usedMove=actor.usedFullRound=false;
  foe.position={x:7,y:2};foe.name="Ogro sintético";foe.hp=foe.maxHp=1000;foe.attacks=[];foe.speed=0;foe.aooRemaining=0;
  // Choose deterministic RNG for hit; the resulting action is still triggered only by browser.
  let chosen;
  for(let n=1;n<500;n++){
   combat.rngState=n*9973;
   const action=getLegalActions(combat,actor.id).find(a=>a.type==="throw-weapon"&&a.targetId===foe.id);
   assert(action&&action.itemId===instanceId);
   const tested=applyAction(structuredClone(combat),action);
   if(tested.log.some(e=>e.type==="hit"&&e.actorId===actor.id)){chosen=combat.rngState;break;}
  }
  assert(chosen);combat.rngState=chosen;
  fixtures.push({width,actorId:actor.id,foeId:foe.id,instanceId,weaponId:actor.weaponItemId,run:{builds:[build],companions:[],stage:1,title:"Treino Tático QA Arremesso",combat,damageHistory:{},tacticalMode:true,scenarioId:null,runIsSandbox:true,activeSandboxRefs:[]}});
 }
 writeFileSync(file,JSON.stringify(fixtures),{mode:0o600,flag:"wx"});console.log("Synthetic LocalArena fixtures ready.");process.exit(0);
}
const fixtures=JSON.parse(readFileSync(file,"utf8"));assert.deepEqual(fixtures.map(f=>f.width),[1280,390]);
const {chromium}=require("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader","--disable-background-timer-throttling"]});
const errors=[];
async function until(fn,label,timeout=120000){const end=Date.now()+timeout;while(Date.now()<end){const x=await fn();if(x)return x;await sleep(150);}throw Error("Timeout "+label);}
try{
 for(const fixture of fixtures){
  const ctx=await browser.newContext({viewport:{width:fixture.width,height:900}});
  try{
   const page=await ctx.newPage();page.setDefaultTimeout(90000);page.on("pageerror",e=>errors.push(e.message));
   await page.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
   const signup=await ctx.request.post(origin+"/api/auth/sign-up/email",{headers:{origin},data:{name:"QA Local Throwing",email:randomUUID()+"@example.invalid",password:randomUUID()+"QA!"}});
   assert.equal(signup.status(),200,await signup.text());
   await page.addInitScript(({key,run})=>{
    if(location.pathname==="/arena/local"&&!sessionStorage.getItem(key+".qa-seeded")){
     sessionStorage.setItem(key,JSON.stringify(run));sessionStorage.setItem(key+".qa-seeded","true");
    }
    document.addEventListener("DOMContentLoaded",()=>{const style=document.createElement("style");style.textContent="nextjs-portal{display:none!important}";document.head.append(style);});
   },{key,run:fixture.run});
   const read=()=>page.evaluate(k=>JSON.parse(sessionStorage.getItem(k)||"null")?.combat,k());
   function k(){return key;}
   const unit=s=>s?.combatants.find(c=>c.id===fixture.actorId);
   const button=name=>page.getByRole("button",{name}).filter({visible:true}).first();
   await page.goto(origin+"/arena/local",{waitUntil:"domcontentloaded",timeout:120000});
   await button(/^Armas$/).click();await button(/^Arremessar em Ogro sintético/).click();
   const launched=await until(async()=>{const s=await read();return unit(s)?.weaponInFlight?s:null},"weapon leaves hand");
   assert.equal(unit(launched).weaponItemId,"unarmed-strike");assert.equal(unit(launched).weaponInFlight.instanceId,fixture.instanceId);
   assert.equal(unit(launched).usedStandard,true);
   assert.equal(launched.log.filter(e=>e.tag==="equipment-v12-throw").length,1);
   assert(launched.log.some(e=>e.modifiers?.some(m=>m.label==="incremento de distância"&&m.value===-4)));
   await page.reload({waitUntil:"domcontentloaded",timeout:120000});
   const restored=await until(async()=>{const s=await read();return unit(s)?.weaponInFlight?s:null},"reload same in-flight receipt");
   assert.equal(unit(restored).weaponInFlight.instanceId,fixture.instanceId);
   assert.equal(restored.log.filter(e=>e.tag==="equipment-v12-throw").length,1);
   await button(/^Encerrar(?: turno)?$/i).click();
   const returned=await until(async()=>{const s=await read();return unit(s)?.weaponItemId===fixture.weaponId&&!unit(s)?.weaponInFlight?s:null},"return on next personal turn");
   assert.equal(unit(returned).attacks[0].equipmentWeaponV12.instanceId,fixture.instanceId);
   assert.equal(returned.log.filter(e=>e.tag==="equipment-v12-return-caught").length,1);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   console.log("PASS LocalArena "+fixture.width+": throw click, exact receipt, range penalty, reload, next turn catch.");
  }finally{await ctx.close();}
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
