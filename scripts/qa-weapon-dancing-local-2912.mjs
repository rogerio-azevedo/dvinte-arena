// Synthetic loopback Chrome QA, isolated LocalArena only. No character/production mutation.
// Seed through real forge/equip and startArenaCombat, then restore a controlled local snapshot.
// node --import tsx scripts/qa-weapon-dancing-local-2912.mjs seed
// node scripts/qa-weapon-dancing-local-2912.mjs browser
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createRequire} from "node:module";
import {readFileSync,writeFileSync} from "node:fs";
import {setTimeout as sleep} from "node:timers/promises";
const require=createRequire(import.meta.url);
const db=new URL(process.env.DATABASE_URL??"");
assert.equal(db.hostname,"127.0.0.1");
assert(/\/dvinte_weapon_dancing_qa$/.test(db.pathname),"Only explicitly designated synthetic DBs");
const uri=new URL(process.env.BETTER_AUTH_URL??"");
assert.equal(uri.hostname,"127.0.0.1");assert.equal(uri.protocol,"http:");
assert.ok(process.env.BETTER_AUTH_SECRET?.includes("synthetic"));
const origin=uri.origin,file=process.env.WEAPON_DANCING_BROWSER_FIXTURE;
assert(file?.startsWith("/tmp/")&&file.endsWith(".json")&&!file.includes(".."));
const key="dvinte.localArena.activeRun.v1",mode=process.argv[2];
assert(["seed","browser"].includes(mode));
if(mode==="seed"){
 const {generateCharacter}=require("../lib/game/generate-character.ts");
 const {applyEconomyCommand}=require("../lib/server/economy.ts");
 const {equipItemByInstance}=require("../lib/game/inventory.ts");
 const {startArenaCombat}=require("../lib/game/arena-session.ts");
 const {startLocalDancingPractice,LOCAL_DANCING_JOURNAL}=require("../lib/game/local-dancing-practice.ts");
 const fixtures=[];
 for(const width of [1280,390])for(const flow of ["drop","retrieve"]){
  const base={...generateCharacter({classId:"fighter",raceId:"human",level:13,seed:91}),id:"dancing-local-synthetic-"+width+"-"+flow,ownerId:"synthetic-owner",name:"Herói Dançarina QA",goldCp:50_000_000,tokenId:"solar-fighter-m",armorId:null,shieldId:null,gear:{},weaponId:"mace",feats:[]};
  const bought=applyEconomyCommand(base,{action:"compose-buy",baseId:"club",enhancement:1,masterwork:true,specialAbilityIds:["ability-weap-dancing"]});
  assert(bought.ok);const instanceId=bought.ledgerEntry?.instanceId;assert(instanceId);
  const eq=equipItemByInstance(bought.build,{slot:"weapon",instanceId});assert(eq.ok);
  const build=eq.build;
  const {combat}=startArenaCombat({builds:[build],stage:1,seed:7001,autoMonsters:false,weaponThrowingPractice:true});
  const actor=combat.combatants.find(c=>c.id===build.id),foe=combat.combatants.find(c=>c.team==="monsters");
  assert(actor&&foe);
  combat.combatants=[actor,foe];combat.initiative=combat.initiative.filter(i=>i.id===actor.id||i.id===foe.id);
  combat.turnIndex=combat.initiative.findIndex(i=>i.id===actor.id);
  combat.map={width:12,height:10,walls:[]};
  actor.position={x:2,y:2};actor.usedStandard=actor.usedMove=actor.usedFullRound=false;
  foe.position={x:3,y:2};foe.name="Goblin sintético";foe.creatureType="Humanoid (Goblinoid)";foe.hp=foe.maxHp=1000;foe.attacks=[];foe.speed=0;foe.aooRemaining=0;
  foe.activeEffects=[];foe.conditions=[];
  const mem=new Map(),storage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)};
  const hosted=startLocalDancingPractice(combat,[build],storage,base.id,true);
  assert(hosted.localDancingPractice);assert(mem.get(LOCAL_DANCING_JOURNAL));
  fixtures.push({width,flow,actorId:actor.id,foeId:foe.id,instanceId,weaponId:actor.weaponItemId,journal:mem.get(LOCAL_DANCING_JOURNAL),run:{builds:[build],companions:[],stage:1,title:"Treino Tático QA Dançarina",combat:hosted,damageHistory:{},tacticalMode:true,scenarioId:null,runIsSandbox:true,activeSandboxRefs:[]}});
 }
 writeFileSync(file,JSON.stringify(fixtures),{mode:0o600,flag:"wx"});console.log("Synthetic LocalArena fixtures ready.");process.exit(0);
}
const fixtures=JSON.parse(readFileSync(file,"utf8"));assert.deepEqual(fixtures.map(f=>f.width),[1280,1280,390,390]);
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
   const signup=await ctx.request.post(origin+"/api/auth/sign-up/email",{headers:{origin},data:{name:"QA Local Dancing",email:randomUUID()+"@example.invalid",password:randomUUID()+"QA!"}});
   assert.equal(signup.status(),200,await signup.text());
   await page.addInitScript(({key,run,journal})=>{
    if(location.pathname==="/arena/local"&&!sessionStorage.getItem(key+".qa-seeded")){
     sessionStorage.setItem(key,JSON.stringify(run));sessionStorage.setItem("dvinte.localArena.dancing.v1",journal);sessionStorage.setItem(key+".qa-seeded","true");
    }
    document.addEventListener("DOMContentLoaded",()=>{const style=document.createElement("style");style.textContent="nextjs-portal{display:none!important}";document.head.append(style);});
   },{key,run:fixture.run,journal:fixture.journal});
   const read=()=>page.evaluate(k=>JSON.parse(sessionStorage.getItem(k)||"null")?.combat,k());
   function k(){return key;}
   const unit=s=>s?.combatants.find(c=>c.id===fixture.actorId);
   const button=name=>page.getByRole("button",{name}).filter({visible:true}).first();
   await page.goto(origin+"/arena/local",{waitUntil:"domcontentloaded",timeout:120000});
   const ledger=s=>s?.localDancingPractice?.custody?.ledger;
   await button(/^Armas$/).click();await button(/^Liberar arma dançarina/).click();
   let launched=await until(async()=>{const s=await read();return ledger(s)?.roundsCompleted===1?s:null},"first dance round");
   assert.equal(unit(launched).weaponItemId,"unarmed-strike");assert.equal(ledger(launched).instanceId,fixture.instanceId);
   assert.equal(unit(launched).usedStandard,true);
   const nextOperation=launched.localDancingPractice.nextOperation;
   console.log("PASS initial launch "+fixture.width+" "+fixture.flow);
   await page.reload({waitUntil:"domcontentloaded",timeout:120000});
   const restored=await until(async()=>{const s=await read();return ledger(s)?.roundsCompleted===1?s:null},"reload same dance receipt");
   assert.equal(restored.localDancingPractice.nextOperation,nextOperation);
   console.log("PASS reload "+fixture.width+" "+fixture.flow);
   if(fixture.flow==="retrieve"){
    await button(/^Armas$/).click();await button(/^Recuperar arma dançarina/).click();
    const returned=await until(async()=>{const s=await read();return ledger(s)?.phase==="retrieved"?s:null},"free retrieve");
    assert.equal(unit(returned).attacks[0].equipmentPhysicalInstanceId,fixture.instanceId);assert.equal(unit(returned).usedStandard,true);
    assert.equal(ledger(returned).cooldownUntilRound,returned.round+4);
    for(let i=1;i<=4;i++){
      await button(/^Encerrar(?: turno)?$/i).click();
      await until(async()=>{const s=await read();return s?.round===returned.round+i&&s.initiative[s.turnIndex]?.id===fixture.actorId?s:null},"cooldown "+i);
    }
    await button(/^Armas$/).click();await button(/^Liberar arma dançarina/).click();
    const second=await until(async()=>{const s=await read();return s?.localDancingPractice?.history.length===1&&ledger(s)?.roundsCompleted===1?s:null},"relaunch after cooldown");
    assert.notEqual(ledger(second).runId,second.localDancingPractice.history[0].runId);
   }else{
    for(let i=2;i<=4;i++){
      await button(/^Encerrar(?: turno)?$/i).click();
      launched=await until(async()=>{const s=await read();return ledger(s)?.roundsCompleted===i?s:null},"dance owner turn "+i);
      assert.equal(unit(launched).usedStandard,false);console.log("PASS owner turn "+i);
    }
    assert.equal(ledger(launched).phase,"dropped");
    assert.equal(unit(launched).droppedWeapons.filter(w=>w.attack.equipmentPhysicalInstanceId===fixture.instanceId).length,1);
    assert.equal(unit(launched).attacks.filter(a=>a.equipmentPhysicalInstanceId===fixture.instanceId).length,0);
    await button(/^(Armas|Trocar arma)$/).click();
    await button(/pegar.*ainda ataca/i).click();
    const picked=await until(async()=>{const s=await read();return unit(s)?.attacks[0]?.equipmentPhysicalInstanceId===fixture.instanceId?s:null},"actual ground pickup");
    assert.equal(unit(picked).droppedWeapons.filter(w=>w.attack.equipmentPhysicalInstanceId===fixture.instanceId).length,0);
    assert.equal(unit(picked).usedMove,true);assert.equal(unit(picked).usedStandard,false);
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   console.log("PASS LocalArena "+fixture.width+" "+fixture.flow+": real launch, restore, turn scheduler, custody and cooldown.");
  }catch(error){
   const page=ctx.pages()[0];
   if(page){console.log("Failure UI:",(await page.locator("body").innerText()).slice(-3000));console.log("Failure snapshot:",await page.evaluate(key=>{const s=JSON.parse(sessionStorage.getItem(key)||"null")?.combat;return s?{round:s.round,turn:s.turnIndex,phase:s.localDancingPractice?.custody?.ledger?.phase,completed:s.localDancingPractice?.custody?.ledger?.roundsCompleted,last:s.log?.slice(-4)}:null},key));}
   throw error;
  }finally{await ctx.close();}
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
