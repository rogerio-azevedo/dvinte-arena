// Synthetic, loopback-only Chrome QA. No production records or flags.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createRequire} from "node:module";
import {readFileSync,writeFileSync} from "node:fs";
import {setTimeout as sleep} from "node:timers/promises";
const require=createRequire(import.meta.url);
const db=new URL(process.env.DATABASE_URL??"");
assert.equal(db.protocol,"postgresql:");assert.equal(db.hostname,"127.0.0.1");assert.equal(db.pathname,"/dvinte_fleshraker_grapple_qa");
const web=new URL(process.env.BETTER_AUTH_URL??"");assert.equal(web.protocol,"http:");assert.equal(web.hostname,"127.0.0.1");const origin=web.origin;
assert(process.env.BETTER_AUTH_SECRET?.includes("fleshraker-grapple-qa"));
const file=process.env.GRAPPLE_QA_FIXTURE??"/tmp/dvinte-fleshraker-grapple-qa/fixture.json",key="dvinte.localArena.activeRun.v1";
assert(file.startsWith("/tmp/")&&file.endsWith(".json")&&!file.includes(".."));
const tripTag="fleshraker-leaping-pounce:trip";
const gripTag="fleshraker-leaping-pounce:grapple";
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
 const {chooseMonsterAction}=require("../lib/ai/tactics.ts");
 const tactical=startTacticalScenarioCombat({scenarioId:"wolf-pack",builds:[build],companions:[rec],seed:4201,autoMonsters:false,fleshrakerPounceTripPractice:true,fleshrakerPounceGrapplePractice:true});
 assert(tactical.combat.fleshrakerPounceGrapplePractice);
 let success,failure;
 for(let seed=1;seed<100&&(!success||!failure);seed++){
  for(const kind of ["success","failure"]){
   if(kind==="success"&&success||kind==="failure"&&failure)continue;
   const d=mkDino(kind==="failure"?"monsters":"party"),t=mkTarget(kind==="failure"?"party":"monsters");
   if(kind==="failure"){d.companionMeta=undefined;d.ownerId=undefined;d.kind="monster";d.templateId="fleshraker";t.bab=100;t.speed=30;}
   let s=startCombat({seed,party:kind==="failure"?[t]:[d],monsters:kind==="failure"?[d]:[t],map:{width:10,height:10,walls:[]},rulesVersion:"checks-v3",transformationAbilityVersion:"srd-ex-trigger-v1",fleshrakerPounceTripPractice:true,fleshrakerPounceGrapplePractice:true,interactiveRolls:{enabled:true,defaultTimeoutMs:10000,nowMs:1000}});
   s=resolveInit(s);s.turnIndex=s.initiative.findIndex(i=>i.id===d.id);
   const action=kind==="failure"?chooseMonsterAction(s):getLegalActions(s,d.id).find(a=>a.type==="charge"&&a.targetId===t.id&&a.attackId==="tail");
   if(action?.type!=="charge")continue;
   let result=applyAction(s,action,{nowMs:2500});
   for(const tag of [tripTag,gripTag]){
    const req=result.interactiveRolls.pending.find(r=>r.continuation.sourceLabel===tag);if(!req)break;
    result=applyAction(result,{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id},{nowMs:2600});
   }
   if(kind==="success"&&!result.holds?.[0]?.pinned)continue;
   if(kind==="failure"&&!result.fleshrakerPounceGrappleLedger?.leases.length)continue;
   const f={run:makeRun(s,`Dino QA (${kind})`),actorId:d.id,targetId:t.id};
   if(kind==="success")success=f;else failure=f;
  }
 }
 assert(success&&failure,"both real charge paths");
 writeFileSync(file,JSON.stringify({success,failure}),{mode:0o600,flag:"wx"});console.log("Engine-certified AI and player charge fixtures.");process.exit(0);
}
assert.equal(process.argv[2],"browser");
const {success,failure}=JSON.parse(readFileSync(file,"utf8"));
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
   const s=await until(async()=>{const s=await read();return s?.fleshrakerPounceGrapplePractice?s:null},"actual tactical host");
   assert(s.interactiveRolls.enabled);console.log(width,"real new local host flag");
  });
  for(const [kind,fixture] of [["success",success],["failure",failure]].filter(([k])=>!process.env.QA_KIND||k===process.env.QA_KIND)){
   await run(width,fixture,async(p,read,button)=>{
    if(kind==="success"){
     await button(/^Atacar(?: A)?$/).click();
     await p.locator(width===390?'[aria-label="Ações contextuais e alvos"]':'[aria-label="Alvos ao alcance"]').getByRole("button",{name:/^(?:Atacar: )?Alvo Sintético/}).click();
     const choice=p.getByRole("group",{name:"Escolher mordida ou cauda"});await choice.waitFor({state:"visible"});await choice.getByRole("button",{name:/Cauda/}).first().click();
    }
    const roller=kind==="success"?fixture.actorId:fixture.targetId;
    const first=await until(async()=>{const s=await read();return s?.interactiveRolls?.pending.some(r=>r.continuation.sourceLabel===tripTag)?s:null},"trip P3 after real charge");
    assert(first.interactiveRolls.pending.some(r=>r.actorId===roller&&r.continuation.sourceLabel===tripTag));
    await p.getByTestId("pending-roll-card-"+roller).getByRole("button",{name:/Rolar d20/}).click();
    const pending=await until(async()=>{const s=await read();return s?.interactiveRolls?.pending.some(r=>r.continuation.sourceLabel===gripTag)?s:null},"grapple P3");
    const req=pending.interactiveRolls.pending.find(r=>r.continuation.sourceLabel===gripTag);
    assert.equal(req.actorId,roller);assert.equal(req.deadlineAtMs-req.availableAtMs,10000);
    assert(pending.combatants.find(c=>c.id===fixture.targetId).conditions.includes("prone"));assert.equal((pending.holds??[]).length,0);
    if(width===1280)await p.getByTestId("pending-roll-card-"+roller).getByRole("button",{name:/Rolar d20/}).click();
    else await p.reload({waitUntil:"domcontentloaded"});
    const resolved=await until(async()=>{const s=await read();return s?.log.some(e=>e.tag==="fleshraker-pounce-private-grapple")?s:null},"resolved grapple P3");
    assert.equal(resolved.log.filter(e=>e.tag==="fleshraker-pounce-private-grapple").length,1);
    assert.equal(resolved.interactiveRolls.recentResolved.find(r=>r.id===req.id).resolutionSource,width===1280?"manual":"timeout");
    const t=resolved.combatants.find(c=>c.id===fixture.targetId),a=resolved.combatants.find(c=>c.id===fixture.actorId);
    assert.deepEqual(a.position,t.position);
    if(kind==="success"){
      assert(resolved.holds[0].pinned&&t.conditions.includes("pinned"));assert.equal(resolved.fleshrakerPounceGrappleLedger.leases.length,0);
    }else{
      assert.equal((resolved.holds??[]).length,0);assert.equal(resolved.fleshrakerPounceGrappleLedger.leases.length,1);assert(!t.conditions.includes("grappled"));
      await until(async()=>{const s=await read();return s?.initiative[s.turnIndex]?.id===fixture.targetId?s:null;},"AI concludes its completed round");
      await button(/^Levantar/).click({timeout:90000});
      // Existing stand-up may provoke an ordinary opportunity reaction; no fake hold blocks the action.
      const stood=await until(async()=>{const s=await read();return s&&!s.combatants.find(c=>c.id===fixture.targetId).conditions.includes("prone")?s:null},"stand-up from overlap");
      assert.equal(stood.fleshrakerPounceGrappleLedger.leases.length,1);
      assert.equal((stood.holds??[]).length,0);
      assert(stood.log.some(e=>e.type==="aoo"&&e.actorId===fixture.actorId&&e.targetId===fixture.targetId));
    }
    await p.reload({waitUntil:"domcontentloaded"});
    const restored=await until(async()=>{const s=await read();return s?.log.some(e=>e.tag==="fleshraker-pounce-private-grapple")?s:null},"reload");
    assert.equal(restored.log.filter(e=>e.tag==="fleshraker-pounce-private-grapple").length,1);
    console.log(width,kind,"real charge/trip/grapple P3",width===1280?"manual":"timeout","reload once");
   });
  }
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
