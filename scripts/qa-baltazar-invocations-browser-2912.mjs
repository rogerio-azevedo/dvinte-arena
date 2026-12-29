// Synthetic loopback UI QA. No credentials, files or data from the real Baltazar.
// node --import tsx scripts/qa-baltazar-invocations-browser-2912.mjs seed|browser
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
const require=createRequire(import.meta.url);
const db=new URL(process.env.DATABASE_URL??"");
assert.equal(db.hostname,"127.0.0.1");
assert.equal(db.pathname,"/dvinte_baltazar_invocations_qa");
const uri=new URL(process.env.BETTER_AUTH_URL??"");
assert.equal(uri.hostname,"127.0.0.1");assert.equal(uri.protocol,"http:");
assert.ok(process.env.BETTER_AUTH_SECRET?.includes("baltazar-synthetic"));
const origin=uri.origin,file=process.env.BALTAZAR_BROWSER_FIXTURE;
assert(file?.startsWith("/tmp/")&&file.endsWith(".json")&&!file.includes(".."));
const key="dvinte.localArena.activeRun.v1",mode=process.argv[2];
assert(["seed","browser"].includes(mode));
if(mode==="seed"){
 const {compileAndValidateCharacterBlueprint}=require("../lib/server/gm-copilot/character-build.ts");
 const {buildBaltazarCandidateExecutableBlueprint}=require("../lib/game/baltazar-legacy.ts");
 const {startArenaCombat}=require("../lib/game/arena-session.ts");
 const {applyAction,getLegalActions}=require("../lib/rules/combat/engine.ts");
 const fixtures=[];
 for(const width of [1280,390])for(const scenario of ["glaive","utilities"]){
  const blueprint=buildBaltazarCandidateExecutableBlueprint({bindNaberius:false,ectoplasmicSkinAsfAppliesToWarlock:true});
  const compiled=compileAndValidateCharacterBlueprint(blueprint,{seed:2701,allowLegacyImport:true,legacyImportActor:{userId:"synthetic",campaignId:"synthetic"}});
  assert(compiled.valid,JSON.stringify(compiled.errors));
  const build={...compiled.build,id:"baltazar-synthetic-"+width+"-"+scenario,name:"Bruxo QA"};
  const {combat}=startArenaCombat({builds:[build],stage:1,seed:7001,autoMonsters:false});
  const actor=combat.combatants.find(c=>c.id===build.id),foe=combat.combatants.find(c=>c.team==="monsters");assert(actor&&foe);
  combat.combatants=[actor,foe];combat.initiative=combat.initiative.filter(i=>i.id===actor.id||i.id===foe.id);
  combat.turnIndex=combat.initiative.findIndex(i=>i.id===actor.id);combat.map={width:12,height:10,walls:[]};
  actor.position={x:2,y:2};actor.usedStandard=actor.usedMove=actor.usedFullRound=false;
  foe.position={x:4,y:2};foe.name="Ogro sintético";foe.hp=foe.maxHp=1000;foe.attacks=[];foe.speed=0;foe.aooRemaining=0;
  if(scenario==="utilities") foe.activeEffects=[{id:"hidden-qa",effectSpecId:"spell:invisibility",appliedRound:1,remainingRounds:30,conditions:[]}];
  let chosen;
  for(let n=1;n<500;n++){
   combat.rngState=n*9973;
   const legal=getLegalActions(combat,actor.id);
   const action=scenario==="glaive"?legal.find(a=>a.type==="eldritch-glaive"&&a.targetId===foe.id&&a.essenceId==="vitriolic-blast"&&a.hellfire&&!a.defensive):legal.find(a=>a.type==="warlock-invocation"&&a.abilityId==="see-the-unseen"&&!a.defensive);
   assert(action);
   const tested=applyAction(structuredClone(combat),action);
   if(scenario==="glaive" ? tested.log.some(e=>e.type==="hit"&&e.actorId===actor.id) : tested.combatants.find(c=>c.id===actor.id).activeEffects?.some(e=>e.effectSpecId==="invocation:see-the-unseen")){chosen=combat.rngState;break;}
  }
  assert(chosen);combat.rngState=chosen;
  // Separate next-run synthetic Fell Flight scenario seeded through legal action,
  // not by granting its effect. Actual UI will click one chosen utility.
  fixtures.push({width,scenario,actorId:actor.id,foeId:foe.id,run:{builds:[build],companions:[],stage:1,title:"Treino QA Invocações",combat,damageHistory:{},tacticalMode:true,scenarioId:null,runIsSandbox:true,activeSandboxRefs:[]}});
  if(scenario==="utilities"){
    // This separate case enforces geometrical out-of-range, without invisibility.
    const seeCombat=structuredClone(combat);
    foe.position={x:8,y:2};foe.activeEffects=[];
    let flightSeed;
    for(let n=1;n<500;n++){
      combat.rngState=n*991;
      const action=getLegalActions(combat,actor.id).find(a=>a.type==="warlock-invocation"&&a.abilityId==="fell-flight"&&!a.defensive);
      assert(action);
      const tested=applyAction(structuredClone(combat),action);
      if(tested.combatants.find(c=>c.id===actor.id).activeEffects?.some(e=>e.effectSpecId==="invocation:fell-flight")){flightSeed=combat.rngState;break;}
    }
    assert(flightSeed);combat.rngState=flightSeed;
    // Store a distinct immutable fixture per navigation.
    fixtures.push({width,scenario:"flight",actorId:actor.id,foeId:foe.id,run:{builds:[build],companions:[],stage:1,title:"Treino QA Voo",combat:structuredClone(combat),damageHistory:{},tacticalMode:true,scenarioId:null,runIsSandbox:true,activeSandboxRefs:[]}});
    fixtures[fixtures.length-2].run.combat={...seeCombat,rngState:chosen};
  }
 }
 writeFileSync(file,JSON.stringify(fixtures),{mode:0o600,flag:"wx"});console.log("Synthetic LocalArena fixtures ready.");process.exit(0);
}
const fixtures=JSON.parse(readFileSync(file,"utf8"));assert.deepEqual(fixtures.map(f=>f.width),[1280,1280,1280,390,390,390]);
const {chromium}=require("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader","--disable-background-timer-throttling"]});
const errors=[];
async function until(fn,label,timeout=120000){const end=Date.now()+timeout;while(Date.now()<end){const x=await fn();if(x)return x;await sleep(150);}throw Error("Timeout "+label);}
try{
 for(const f of fixtures){
  const ctx=await browser.newContext({viewport:{width:f.width,height:900}});
  try{
   const page=await ctx.newPage();page.setDefaultTimeout(90000);page.on("pageerror",e=>errors.push(e.message));
   await page.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
   const signup=await ctx.request.post(origin+"/api/auth/sign-up/email",{headers:{origin},data:{name:"QA Invocações",email:randomUUID()+"@example.invalid",password:randomUUID()+"QA!"}});
   assert.equal(signup.status(),200,await signup.text());
   await page.addInitScript(({key,run})=>{
    if(location.pathname==="/arena/local"&&!sessionStorage.getItem(key+".qa-seeded")){
     sessionStorage.setItem(key,JSON.stringify(run));sessionStorage.setItem(key+".qa-seeded","true");
    }
    document.addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent="nextjs-portal{display:none!important}";document.head.append(s);});
   },{key,run:f.run});
   const read=()=>page.evaluate(k=>JSON.parse(sessionStorage.getItem(k)||"null")?.combat,key);
   const unit=s=>s?.combatants.find(c=>c.id===f.actorId);
   const button=name=>page.getByRole("button",{name}).filter({visible:true}).first();
   await page.goto(origin+"/arena/local",{waitUntil:"domcontentloaded",timeout:120000});
   await button(/^Invocações · Rajada 6d6$/).click();
   await button(/^Rajada Vitriólica$/).waitFor();await button(/^Lança Mística/).waitFor();
   await button(/Ver o Invisível/).waitFor();await button(/Voo Sinistro/).waitFor();
   let effectSpec;
   if(f.scenario==="glaive"){
    await button(/^Rajada Vitriólica$/).click();
    const hf=button(/^Fogo Infernal \(\+6d6/);
    await hf.click();
    await button(/^Glaive Infernal → Ogro sintético/).click();
    const used=await until(async()=>{const s=await read();return unit(s)?.usedFullRound?s:null},"Glaive spends full round");
    assert.equal(unit(used).abilityDamage?.con,1);
    assert.equal(unit(used).eldritchGlaiveActive?.reachFeet,10);
    assert.equal(unit(used).eldritchGlaiveActive?.essenceId,"vitriolic-blast");
    assert(used.actionLog.some(a=>a.type==="eldritch-glaive"&&a.hellfire&&a.essenceId==="vitriolic-blast"));
   }else{
    assert.equal(await page.getByRole("button",{name:/^Glaive Mística →/}).count(),0);
    if(f.scenario==="utilities") assert.equal(await page.getByRole("button",{name:/^Rajada Mística → Ogro sintético/}).count(),0);
    await page.getByText(/Requer inimigo percebido a até 3 m/).waitFor();
    effectSpec=f.scenario==="flight"?"invocation:fell-flight":"invocation:see-the-unseen";
    await button(f.scenario==="flight"?/Voo Sinistro/:/Ver o Invisível/).click();
    const used=await until(async()=>{const s=await read();return unit(s)?.activeEffects?.some(e=>e.effectSpecId===effectSpec)?s:null},"utility effect");
    const a=unit(used),eff=a.activeEffects.find(e=>e.effectSpecId===effectSpec);
    assert.equal(a.usedStandard,true);assert.equal(a.abilityDamage?.con??0,0);assert.equal(eff.remainingSeconds,86400);
    if(f.scenario==="flight"){assert.equal(eff.grantsFlight.maneuverability,"good");assert.equal(eff.grantsFlight.speedFeet,a.speed);}
    assert(used.actionLog.some(a=>a.type==="warlock-invocation"&&a.targetId===f.actorId));
    await page.reload({waitUntil:"domcontentloaded",timeout:120000});
    const restored=await until(async()=>{const s=await read();return unit(s)?.activeEffects?.some(e=>e.effectSpecId===effectSpec)?s:null},"effect after reload");
    assert.equal(unit(restored).activeEffects.filter(e=>e.effectSpecId===effectSpec).length,1);
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   console.log("PASS LocalArena "+f.width+" "+f.scenario+": explicit UI, legal target gating, action and persisted state.");
  }finally{await ctx.close();}
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
