// Loopback-only PvP proof: human Glaive AoO then owner save and concentration for exact prepared cleric conversion.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createRequire} from "node:module";
import {readFileSync,writeFileSync} from "node:fs";
import {setTimeout as sleep} from "node:timers/promises";
const require=createRequire(import.meta.url),dbUrl=new URL(process.env.DATABASE_URL??"");assert.equal(dbUrl.hostname,"127.0.0.1");assert.equal(dbUrl.pathname,"/dvinte_baltazar_concentration_qa");const uri=new URL(process.env.BETTER_AUTH_URL??"");assert.equal(uri.hostname,"127.0.0.1");assert.equal(uri.protocol,"http:");assert(process.env.BETTER_AUTH_SECRET?.includes("baltazar-concentration-synthetic"));
const origin=uri.origin,file=process.env.BALTAZAR_CONCENTRATION_FIXTURE;assert(file?.startsWith("/tmp/")&&file.endsWith(".json")&&!file.includes(".."));
const {db}=require("../lib/db/client.ts"),schema=require("../lib/db/schema/index.ts");const {eq}=require("drizzle-orm");const unit=(c,id)=>c.combatants.find(a=>a.id===id);
const widths=process.env.CONCENTRATION_QA_WIDTH?[Number(process.env.CONCENTRATION_QA_WIDTH)]:[1280,390];assert(widths.every(w=>w===1280||w===390));
if(process.argv[2]==="seed"){
 const {auth}=require("../lib/auth.ts"),{generateCharacter}=require("../lib/game/generate-character.ts"),{compileAndValidateCharacterBlueprint}=require("../lib/server/gm-copilot/character-build.ts"),{buildBaltazarCandidateExecutableBlueprint}=require("../lib/game/baltazar-legacy.ts"),{startPvpCombatWithCompanions}=require("../lib/game/pvp.ts"),{applyAction,getLegalActions}=require("../lib/rules/combat/engine.ts"),{createInteractiveRollsState}=require("../lib/rules/interactive-rolls/core.ts"),{addCondition}=require("../lib/rules/conditions.ts");
 const {build}=compileAndValidateCharacterBlueprint(buildBaltazarCandidateExecutableBlueprint({bindNaberius:false,ectoplasmicSkinAsfAppliesToWarlock:true}),{seed:2701,allowLegacyImport:true,legacyImportActor:{userId:"synthetic",campaignId:"synthetic"}});assert(build);
 const create=async(name)=>{const email=randomUUID()+"@example.invalid",password=randomUUID()+"QA!";const {user}=await auth.api.signUpEmail({body:{name,email,password}});return {id:user.id,email,password};};const fixtures=[];
 for(const width of widths){
  const owner=await create("Bruxo QA"),opponent=await create("Oponente QA");const o={...structuredClone(build),id:"pc_"+randomUUID(),ownerId:owner.id,name:"Bruxo QA"},other={...generateCharacter({classId:"cleric",level:7,seed:801,raceId:"human"}),id:"pc_"+randomUUID(),ownerId:opponent.id,name:"Clérigo QA",alignment:"NB",deityId:"pelor",domains:["domain:healing","domain:sun"],baseScores:{str:12,dex:12,con:14,int:12,wis:20,cha:12},spells:[],grimoire:{preparedSpells:{"cleric:1":["bless"],"cleric:2":["bulls-strength"]},revision:1}};
  for(const b of [o,other])await db.insert(schema.character).values({id:b.id,ownerId:b.ownerId,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b});
  const combat=startPvpCombatWithCompanions([o,other],{[owner.id]:"vermelho",[opponent.id]:"azul"},7001).combat,a=unit(combat,o.id),foe=unit(combat,other.id);assert.equal(a.team,"monsters");assert.equal(foe.team,"party");
  combat.map={...combat.map,width:14,height:10,walls:[]};a.position={x:3,y:4};a.flatFooted=false;a.aooRemaining=1;a.eldritchGlaiveActive={reachFeet:10,essenceId:"hellrime-blast",hellfireOnAoo:false};
  foe.position={x:5,y:4};foe.maxHp=1000;foe.hp=900;foe.concentration=width===1280?100:-100;foe.saves={fort:-20,ref:-20,will:-20};foe.usedStandard=foe.usedMove=foe.usedFullRound=false;foe.movedFeet=0;foe.movedThisTurn=false;
  combat.combatants=[a,foe];combat.turnIndex=combat.initiative.findIndex(i=>i.id===foe.id);const arenaId="arena_"+randomUUID();combat.interactiveRolls=createInteractiveRollsState({enabled:true,timerMode:"narrative-no-deadline",encounterId:arenaId},"combat");
  const entry=foe.preparedEntries.find(e=>e.spellId==="bulls-strength"&&!e.spent);assert(entry);const action=getLegalActions(combat,foe.id).find(x=>x.type==="convert-cleric-cure"&&x.spellId==="cure-light-wounds"&&x.targetId===foe.id&&x.preparedEntryId===entry.entryId&&!x.defensive);assert(action);
  let chosen;for(let n=1;n<1000;n++){
   combat.rngState=n*9973;const p=applyAction(structuredClone(combat),action,{aooMode:"prompt"});if(p.pendingAoo?.reactorId!==a.id)continue;
   const p1=applyAction(p,{type:"aoo",actorId:a.id,targetId:foe.id},{aooMode:"prompt"});const r1=p1.interactiveRolls.pending[0];if(r1?.continuation.kind!=="warlock-essence-save")continue;
   const p2=applyAction(p1,{type:"resolve-roll",actorId:foe.id,rollRequestId:r1.id},{aooMode:"prompt"});const r2=p2.interactiveRolls.pending[0];if(r2?.kind!=="concentration"||r2.continuation.checkType!=="post-aoo-prepared-concentration")continue;chosen=combat.rngState;break;
  }assert(chosen);combat.rngState=chosen;
  await db.insert(schema.arena).values({id:arenaId,mode:"pvp",stage:1,seed:7001,title:"Concentração P3 QA",combat,actionLog:[],status:"active"});await db.insert(schema.arenaParticipant).values([o,other].map(b=>({arenaId,userId:b.ownerId,characterId:b.id,instanceId:b.id,sourceKind:"account-character",sourceCharacterId:b.id,initialBuildSnapshot:b,buildSnapshot:b})));
  fixtures.push({width,arenaId,owner,opponent,actorId:a.id,foeId:foe.id,entryId:entry.entryId});
 }
 writeFileSync(file,JSON.stringify(fixtures),{mode:0o600,flag:"wx"});console.log("Synthetic concentration fixtures seeded.");process.exit(0);
}
assert.equal(process.argv[2],"browser");const fixtures=JSON.parse(readFileSync(file,"utf8")),{chromium}=require("playwright-core");const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader","--disable-background-timer-throttling"]});const errors=[];
async function until(fn,label,timeout=90000){const end=Date.now()+timeout;while(Date.now()<end){const r=await fn();if(r)return r;await sleep(150);}throw Error("Timeout "+label);}
async function json(page,path,method="GET",data){const res=await page.request.fetch(origin+path,{method,headers:{origin},...(data?{data}:{}),timeout:60000});assert.equal(res.status(),200,path+" "+(await res.text()).slice(0,200));return res.json();}
try{for(const f of fixtures){const contexts=await Promise.all([0,1].map(()=>browser.newContext({viewport:{width:f.width,height:900}})));try{
 const pages=await Promise.all(contexts.map(c=>c.newPage()));for(let i=0;i<2;i++){const page=pages[i];page.setDefaultTimeout(90000);page.on("pageerror",e=>errors.push(e.message));await page.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());await page.addInitScript(()=>document.addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent="nextjs-portal{display:none!important}";document.head.append(s);}));const account=i?f.opponent:f.owner;await json(page,"/api/auth/sign-in/email","POST",{email:account.email,password:account.password});}
 const [reactor,mover]=pages,path="/arena/"+f.arenaId,before=await Promise.all(pages.map(p=>json(p,"/api/characters")));const read=async(page)=>(await json(page,"/api/arena/"+f.arenaId)).combat;
 const original=(await db.select().from(schema.arena).where(eq(schema.arena.id,f.arenaId)))[0];assert(original);await db.update(schema.arena).set({updatedAt:new Date()}).where(eq(schema.arena.id,f.arenaId));await Promise.all(pages.map(p=>p.goto(origin+path,{waitUntil:"domcontentloaded",timeout:120000})));
 // First dev compilation may exceed the real 90s absent-player timeout;
 // restore the exact synthetic starting encounter once both pages are warm.
 await Promise.all(pages.map(p=>p.getByText("Concentração P3 QA",{exact:true}).first().waitFor()));
 await db.update(schema.arena).set({combat:original.combat,actionLog:original.actionLog,updatedAt:new Date()}).where(eq(schema.arena.id,f.arenaId));
 await Promise.all(pages.map(p=>p.reload({waitUntil:"domcontentloaded"})));
 const button=(p,n)=>p.getByRole("button",{name:n}).filter({visible:true}).first();await button(mover,/^Magia/i).click();await mover.getByLabelText("Preparação a perder").selectOption(f.entryId);await mover.getByLabelText("Cura a conjurar").selectOption("cure-light-wounds");await button(mover,/Curar .*Provoca AoO/i).click();await button(reactor,/Ataque de oportunidade/i).click();
 const p1=await until(async()=>{const c=await read(mover);return c.interactiveRolls.pending.find(r=>r.continuation.kind==="warlock-essence-save");},"essence save");assert.equal(p1.actorId,f.foeId);await mover.getByTestId("roll-btn-"+p1.id).click();
 const p2=await until(async()=>{const c=await read(mover);return c.interactiveRolls.pending.find(r=>r.kind==="concentration");},"concentration P3");assert.equal(p2.actorId,f.foeId);assert.deepEqual(p2.continuation,{kind:"combat-action-check"});const c2=await read(mover);const hp=unit(c2,f.foeId).hp;assert(!unit(c2,f.foeId).usedStandard);assert(!unit(c2,f.foeId).preparedEntries.find(e=>e.entryId===f.entryId).spent);
 const blocked=await reactor.request.post(origin+"/api/arena/"+f.arenaId+"/action",{headers:{origin},data:{type:"resolve-roll",actorId:f.foeId,rollRequestId:p2.id}});assert([400,403,409].includes(blocked.status()));await mover.reload({waitUntil:"domcontentloaded"});await mover.getByTestId("roll-btn-"+p2.id).click();
 const final=await until(async()=>{const s=await read(mover);return unit(s,f.foeId).usedStandard?s:null},"resolution");assert(unit(final,f.foeId).preparedEntries.find(e=>e.entryId===f.entryId).spent);assert.equal(final.log.filter(e=>e.type==="concentration"&&e.actorId===f.foeId).length,1);if(f.width===1280)assert(unit(final,f.foeId).hp>hp);else assert.equal(unit(final,f.foeId).hp,hp);assert(!final.interactiveRolls.pending.some(r=>r.kind==="concentration"));
 for(let i=0;i<2;i++){assert(await pages[i].evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(await json(pages[i],"/api/characters"),before[i]);}console.log(`PASS PvP ${f.width} manual AoO, essence save, concentration P3, reload, exact slot & outcome`);
 }catch(e){console.log("BODY",f.width,(await contexts[1].pages()[0]?.locator("body").innerText()??"").slice(-3500));throw e;}finally{await Promise.all(contexts.map(c=>c.close()));}}
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
