// Loopback-only proof through the real Arena PvP UI, with two synthetic owners.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
const require=createRequire(import.meta.url);
const dbUrl=new URL(process.env.DATABASE_URL??"");
assert.equal(dbUrl.hostname,"127.0.0.1");assert.equal(dbUrl.pathname,"/dvinte_baltazar_essences_qa");
const originUrl=new URL(process.env.BETTER_AUTH_URL??"");
assert.equal(originUrl.hostname,"127.0.0.1");assert.equal(originUrl.protocol,"http:");
assert(process.env.BETTER_AUTH_SECRET?.includes("baltazar-essences-synthetic"));
const origin=originUrl.origin,file=process.env.BALTAZAR_ESSENCE_FIXTURE;
assert(file?.startsWith("/tmp/")&&file.endsWith(".json")&&!file.includes(".."));
assert(["seed","browser"].includes(process.argv[2]));
const {db}=require("../lib/db/client.ts"),schema=require("../lib/db/schema/index.ts");
const {eq}=require("drizzle-orm");
function unit(c,id){return c.combatants.find(a=>a.id===id);}
if(process.argv[2]==="seed"){
 const {auth}=require("../lib/auth.ts");
 const {generateCharacter}=require("../lib/game/generate-character.ts");
 const {compileAndValidateCharacterBlueprint}=require("../lib/server/gm-copilot/character-build.ts");
 const {buildBaltazarCandidateExecutableBlueprint}=require("../lib/game/baltazar-legacy.ts");
 const {startPvpCombatWithCompanions}=require("../lib/game/pvp.ts");
 const {applyAction,getLegalActions}=require("../lib/rules/combat/engine.ts");
 const {createInteractiveRollsState}=require("../lib/rules/interactive-rolls/core.ts");
 const {build} = compileAndValidateCharacterBlueprint(buildBaltazarCandidateExecutableBlueprint({bindNaberius:false,ectoplasmicSkinAsfAppliesToWarlock:true}),
  {seed:2701,allowLegacyImport:true,legacyImportActor:{userId:"synthetic",campaignId:"synthetic"}});
 assert(build);
 const fixtures=[];
 const create=async(name)=>{const email=randomUUID()+"@example.invalid",password=randomUUID()+"QA!";const {user}=await auth.api.signUpEmail({body:{name,email,password}});return {id:user.id,email,password};};
 const char=async(b)=>db.insert(schema.character).values({id:b.id,ownerId:b.ownerId,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b});
 for(const width of [1280,390])for(const scenario of ["brimstone","glaive"]){
   const owner=await create("Bruxo QA"),opponent=await create("Oponente QA");
   const o={...structuredClone(build),id:"pc_"+randomUUID(),ownerId:owner.id,name:"Bruxo QA"};
   const other={...generateCharacter({classId:"fighter",level:13,seed:801,raceId:"human"}),id:"pc_"+randomUUID(),ownerId:opponent.id,name:"Alvo sintético"};
   await char(o);await char(other);
   const combat=startPvpCombatWithCompanions([o,other],{[owner.id]:"azul",[opponent.id]:"vermelho"},7001).combat;
   const a=unit(combat,o.id),foe=unit(combat,other.id);
   const arenaId="arena_"+randomUUID();
   combat.interactiveRolls=createInteractiveRollsState({enabled:true,timerMode:"narrative-no-deadline",encounterId:arenaId},"combat");
   combat.turnIndex=combat.initiative.findIndex(i=>i.id===a.id);
   combat.map={...combat.map,width:14,height:10,walls:[]};
   a.position={x:3,y:4};a.usedStandard=a.usedMove=a.usedFullRound=false;a.warlockInvocationAsfPercent=0;
   foe.position={x:5,y:4};foe.hp=foe.maxHp=1000;foe.name="Alvo sintético";foe.attacks=[];foe.aooRemaining=0;
   foe.saves={fort:-20,ref:-20,will:-20};foe.abilities.dex=10;
   const essenceId=scenario==="glaive"?"hellrime-blast":"brimstone-blast";
   const spec=scenario==="glaive"?"invocation:hellrime-dex-penalty":"invocation:brimstone-burn";
   const action=getLegalActions(combat,a.id).find(x=>x.type===(scenario==="glaive"?"eldritch-glaive":"eldritch-blast")&&Boolean(x.hellfire)===(scenario==="glaive")&&x.essenceId===essenceId&&!x.defensive&&x.targetId===foe.id);
   assert(action);
   let chosen;
   for(let n=1;n<1500;n++){
     combat.rngState=n*9973;
     const tested=applyAction(structuredClone(combat),action);
     const first=tested.interactiveRolls.pending.find(r=>r.continuation.kind==="warlock-essence-save");
     if(!first)continue;
     const resolved=applyAction(tested,{type:"resolve-roll",actorId:foe.id,rollRequestId:first.id});
     if(!unit(resolved,foe.id).activeEffects?.some(e=>e.effectSpecId===spec))continue;
     if(scenario==="glaive"&&!resolved.interactiveRolls.pending.some(r=>r.continuation.kind==="warlock-essence-save"))continue;
     chosen=combat.rngState;break;
   }
   assert(chosen);combat.rngState=chosen;
   await db.insert(schema.arena).values({id:arenaId,mode:"pvp",stage:1,seed:7001,title:"Essências QA",combat,actionLog:[],status:"active"});
   await db.insert(schema.arenaParticipant).values([o,other].map(b=>({arenaId,userId:b.ownerId,characterId:b.id,instanceId:b.id,sourceKind:"account-character",sourceCharacterId:b.id,initialBuildSnapshot:b,buildSnapshot:b})));
   fixtures.push({scenario,width,arenaId,owner,opponent,actorId:a.id,foeId:foe.id,spec});
 }
 writeFileSync(file,JSON.stringify(fixtures),{mode:0o600,flag:"wx"});console.log("Seeded four synthetic PvP fixtures");process.exit(0);
}
const fixtures=JSON.parse(readFileSync(file,"utf8"));assert.equal(fixtures.length,4);assert(fixtures.every(f=>f.owner.email.endsWith("@example.invalid")&&f.opponent.email.endsWith("@example.invalid")));
const {chromium}=require("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader","--disable-background-timer-throttling"]});
const errors=[];
async function until(fn,label,timeout=90000){const end=Date.now()+timeout;while(Date.now()<end){const x=await fn();if(x)return x;await sleep(150);}throw Error("Timeout "+label);}
async function json(page,path,method="GET",data){const res=await page.request.fetch(origin+path,{method,headers:{origin},...(data?{data}:{}),timeout:60000});assert.equal(res.status(),200,path+" "+(await res.text()).slice(0,200));return res.json();}
try {
 for(const f of fixtures){
  const contexts=await Promise.all([0,1].map(()=>browser.newContext({viewport:{width:f.width,height:900}})));
  try{
   const pages=await Promise.all(contexts.map(c=>c.newPage()));
   for(let i=0;i<pages.length;i++){
    const page=pages[i];page.setDefaultTimeout(90000);page.on("pageerror",e=>errors.push(e.message));
    await page.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
    await page.addInitScript(()=>document.addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent="nextjs-portal{display:none!important}";document.head.append(s);}));
    const account=i?f.opponent:f.owner;await json(page,"/api/auth/sign-in/email","POST",{email:account.email,password:account.password});
   }
   const [caster,target]=pages,path="/arena/"+f.arenaId;
   const before=await Promise.all(pages.map(p=>json(p,"/api/characters")));
   const read=async(page)=> (await json(page,"/api/arena/"+f.arenaId)).combat;
   // Read all real states through the private synthetic arena user APIs, not component mocks.
   await db.update(schema.arena).set({updatedAt:new Date()}).where(eq(schema.arena.id,f.arenaId));
   await Promise.all(pages.map(p=>p.goto(origin+path,{waitUntil:"domcontentloaded",timeout:120000})));
   const button=(page,name)=>page.getByRole("button",{name}).filter({visible:true}).first();
   await button(caster,/^Invocações · Rajada 6d6$/).click();
   await button(caster,f.scenario==="glaive"?/^Rajada de Geada Infernal$/:/^Rajada de Enxofre$/).click();
   if(f.scenario==="glaive")await button(caster,/^Fogo Infernal \(\+6d6/).click();
   await button(caster,f.scenario==="glaive"?/^Glaive Infernal → Alvo sintético/:/^Rajada Mística → Alvo sintético/).click();
   const first=await until(async()=>{
     const c=await read(target);return c.interactiveRolls.pending.find(r=>r.continuation.kind==="warlock-essence-save");
   },"first essence save");
   assert.equal(first.actorId,f.foeId);assert.equal(first.authorizedOwnerUserId,f.opponent.id);
   assert.equal(first.saveType,f.scenario==="glaive"?"fort":"ref");
   assert.deepEqual(first.continuation,{kind:"warlock-essence-save"});
   // Wrong owner cannot resolve. No hidden continuation from either projection.
   const blocked=await caster.request.post(origin+"/api/arena/"+f.arenaId+"/action",{headers:{origin},data:{type:"resolve-roll",actorId:f.foeId,rollRequestId:first.id}});
   assert([400,403,409].includes(blocked.status()),"wrong owner rejected "+blocked.status());
   // The player's own save stays pending on reload, then real button resolves it.
   await target.reload({waitUntil:"domcontentloaded"});
   await target.getByTestId("roll-btn-"+first.id).click();
   let c=await until(async()=>{const v=await read(target);return v.interactiveRolls.recentResolved.some(r=>r.id===first.id)?v:null},"save receipt");
   assert.equal(c.interactiveRolls.recentResolved.find(r=>r.id===first.id).resolutionSource,"manual");
   assert(unit(c,f.foeId).activeEffects?.some(e=>e.effectSpecId===f.spec));
   if(f.scenario==="glaive"){
     const second=c.interactiveRolls.pending.find(r=>r.continuation.kind==="warlock-essence-save");assert(second);
     await target.getByTestId("roll-btn-"+second.id).click();
     c=await until(async()=>{const v=await read(target);return v.interactiveRolls.recentResolved.some(r=>r.id===second.id)?v:null},"second save receipt");
     const casterState=await read(caster);
     assert.equal(unit(casterState,f.actorId).abilityDamage?.con,1);
     assert.equal(unit(casterState,f.actorId).usedFullRound,true);
     assert(!c.interactiveRolls.pending.some(r=>r.continuation.kind==="warlock-essence-save"));
   }else{
     // Genuine turn transition first applies one burning packet, then a full-round extinguish.
     await button(caster,/^Encerrar(?: turno)?$/i).click();
     await button(target,/^Apagar chamas$/i).click();
     c=await until(async()=>{const v=await read(target);const u=unit(v,f.foeId);
       return u?.usedFullRound&&!u.activeEffects?.some(e=>e.effectSpecId===f.spec)?v:null;},"extinguish");
     assert(unit(c,f.foeId).usedStandard&&unit(c,f.foeId).usedMove);
   }
   for(let i=0;i<pages.length;i++){
     assert.equal(await pages[i].evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
     assert.deepEqual(await json(pages[i],"/api/characters"),before[i]);
   }
   console.log("PASS PvP "+f.width+" "+f.scenario+" actual actions, ACL, reload, manual save"+(f.scenario==="glaive"?", sequential attacks and single CON":", extinguish full round"));
  }finally{await Promise.all(contexts.map(c=>c.close()));}
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
