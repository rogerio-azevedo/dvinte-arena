// Loopback-only synthetic browser exercise. No production credentials or data.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {randomUUID} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import {setTimeout as sleep} from "node:timers/promises";
const require=createRequire(import.meta.url);
const db=new URL(process.env.DATABASE_URL??"");assert.equal(db.hostname,"127.0.0.1");assert.equal(db.pathname,"/dvinte_hellfire_wand_qa");
const uri=new URL(process.env.BETTER_AUTH_URL??"");assert.equal(uri.hostname,"127.0.0.1");assert.equal(uri.protocol,"http:");assert(process.env.BETTER_AUTH_SECRET?.includes("hellfire-wand-synthetic"));
const origin=uri.origin,file=process.env.HELLFIRE_WAND_FIXTURE,key="dvinte.localArena.activeRun.v1",journalKey="dvinte.localArena.hellfireWand.v1";assert(file?.startsWith("/tmp/")&&file.endsWith(".json")&&!file.includes(".."));
if(process.argv[2]==="seed"){
 const {buildBaltazarCandidateExecutableBlueprint}=require("../lib/game/baltazar-legacy.ts");const {compileAndValidateCharacterBlueprint}=require("../lib/server/gm-copilot/character-build.ts");const {combatantFromBuild}=require("../lib/game/build-character.ts");const {makeCombatant}=require("../lib/rules/combat/factory.ts");const {startCombat}=require("../lib/rules/combat/engine.ts");const {startLocalHellfireWandPractice}=require("../lib/game/local-hellfire-wand-host.ts");
 const fixtures=[];
 for(const width of [1280,390]){
  const compiled=compileAndValidateCharacterBlueprint(buildBaltazarCandidateExecutableBlueprint({bindNaberius:false,ectoplasmicSkinAsfAppliesToWarlock:true}),{seed:2701,allowLegacyImport:true,legacyImportActor:{userId:"synthetic",campaignId:"synthetic"}});assert(compiled.valid);
  const wand={instanceId:"qa-wand-"+width,itemId:"wand-magic-missile-5th",quantity:1,charges:1,maxCharges:50,identified:true,origin:"shop",rulesVersion:"srd-3.5-v1",resolved:{namePt:"Varinha Mísseis Mágicos NC5",slot:"consumable",summaryPt:"Varinha NC 5",magical:true,priceCp:375000,weightLb:0,support:"automated",bonuses:[],baseId:"magic-missile",consumable:true}};
  const build={...compiled.build,id:"hellfire-synthetic-"+width,ownerId:"synthetic-owner",name:"Bruxo QA",weaponId:"dagger",secondaryWeaponId:null,shieldId:null,skillRanks:{...compiled.build.skillRanks,"use-magic-device":12},bag:[wand.itemId],inventoryInstances:[wand,{...wand,instanceId:"other-"+width}]};
  const actor=combatantFromBuild(build,{x:2,y:2}),target=makeCombatant({id:"target",name:"Alvo sintético",team:"monsters",kind:"monster",position:{x:42,y:2},hp:100,bab:1,speed:0,abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[]});target.speed=0;target.aooRemaining=0;
  const state=startCombat({seed:42,party:[actor],monsters:[target],map:{width:80,height:8,walls:[]}});state.turnIndex=state.initiative.findIndex(i=>i.id===actor.id);state.weaponThrowingPractice=true;
  const mem=new Map(),storage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)};
  const combat=startLocalHellfireWandPractice(state,[build],storage,`synthetic-run-${width}`,true);assert(combat.localHellfireWandPractice);assert(mem.get(journalKey));
  fixtures.push({width,actorId:actor.id,targetId:target.id,wandId:wand.instanceId,remaining:actor.hellfireInfusionRemaining,journal:mem.get(journalKey),run:{builds:[build],companions:[],stage:1,title:"Treino Tático QA Infusão",combat,damageHistory:{},tacticalMode:true,scenarioId:null,runIsSandbox:true,activeSandboxRefs:[]}});
 }
 writeFileSync(file,JSON.stringify(fixtures),{mode:0o600,flag:"wx"});console.log("Synthetic Hellfire fixtures ready.");process.exit(0);
}
assert.equal(process.argv[2],"browser");const fixtures=JSON.parse(readFileSync(file,"utf8"));const {chromium}=require("playwright-core");const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader","--disable-background-timer-throttling"]});
async function until(fn,label,timeout=120000){const end=Date.now()+timeout;while(Date.now()<end){const x=await fn();if(x)return x;await sleep(150);}throw Error("Timeout "+label);}
const errors=[];
try{for(const f of fixtures){const ctx=await browser.newContext({viewport:{width:f.width,height:900}});try{
 const page=await ctx.newPage();page.setDefaultTimeout(90000);page.on("pageerror",e=>errors.push(e.message));await page.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
 const signup=await ctx.request.post(origin+"/api/auth/sign-up/email",{headers:{origin},data:{name:"QA Hellfire",email:randomUUID()+"@example.invalid",password:randomUUID()+"QA!"}});assert.equal(signup.status(),200,await signup.text());
 await page.addInitScript(({key,journalKey,run,journal})=>{if(location.pathname==="/arena/local"&&!sessionStorage.getItem(key+".qa-seeded")){sessionStorage.setItem(key,JSON.stringify(run));sessionStorage.setItem(journalKey,journal);sessionStorage.setItem(key+".qa-seeded","true");}document.addEventListener("DOMContentLoaded",()=>{const style=document.createElement("style");style.textContent="nextjs-portal{display:none!important}";document.head.append(style);});},{key,journalKey,run:f.run,journal:f.journal});
 const read=()=>page.evaluate(k=>JSON.parse(sessionStorage.getItem(k)||"null")?.combat,key);
 const unit=s=>s?.combatants.find(c=>c.id===f.actorId),button=name=>page.getByRole("button",{name}).filter({visible:true}).first();
 await page.goto(origin+"/arena/local",{waitUntil:"domcontentloaded",timeout:120000});await button(/Invocações · Rajada 6d6/i).click();
 await button(new RegExp(`Sacar e infundir.*${f.wandId.slice(-8)}`,"i")).click();
 const first=await until(async()=>{const s=await read();return s?.localHellfireWandPractice?.receipts.length===1?s:null},"paid infusion");assert.equal(first.localHellfireWandPractice.heldInstanceId,f.wandId);assert.equal(unit(first).hellfireInfusionRemaining,f.remaining-1);assert.deepEqual(unit(first).consumableInstances.map(i=>i.charges),[0,1]);assert(first.combatants.find(c=>c.id===f.targetId).hp<100);assert(unit(first).usedSwiftAction&&unit(first).usedStandard&&unit(first).usedMove);
 await page.reload({waitUntil:"domcontentloaded"});await button(/Invocações · Rajada 6d6/i).waitFor();const reloaded=await read();assert.equal(reloaded.localHellfireWandPractice.receipts.length,1);assert.equal(reloaded.rngState,first.rngState);
 await button(/^Encerrar(?: turno)?(?: E)?$/i).click();await until(async()=>{const s=await read();return s?.initiative[s.turnIndex]?.id===f.actorId&&s.round>first.round?s:null},"owner turn");
 await button(/Invocações · Rajada 6d6/i).click();await button(/Guardar varinha \(movimento\)/i).click();const stowed=await until(async()=>{const s=await read();return s?.localHellfireWandPractice&&!s.localHellfireWandPractice.heldInstanceId?s:null},"stowed");assert(unit(stowed).usedMove);assert(!unit(stowed).usedStandard);assert.equal(stowed.localHellfireWandPractice.receipts.length,1);assert.deepEqual(unit(stowed).consumableInstances.map(i=>i.charges),[0,1]);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));console.log(`PASS ${f.width} exact wand Enlarge, charge/daily, reload, stow`);
 }catch(e){console.log("BODY",f.width,(await ctx.pages()[0]?.locator("body").innerText()??"").slice(-4000));throw e;}finally{await ctx.close();}}
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
