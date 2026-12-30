// Two synthetic accounts, isolated PG, official Story Coop action and roll APIs.
import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import {createRequire} from "node:module";
import {setTimeout as sleep} from "node:timers/promises";
const require=createRequire(import.meta.url);
const dbUrl=new URL(process.env.DATABASE_URL??"");assert(dbUrl.protocol==="postgresql:"&&dbUrl.hostname==="127.0.0.1"&&dbUrl.pathname==="/dvinte_baltazar_coop_qa");
const originUrl=new URL(process.env.BETTER_AUTH_URL??"");assert(originUrl.protocol==="http:"&&originUrl.hostname==="127.0.0.1");
assert(process.env.BETTER_AUTH_SECRET?.includes("baltazar-coop-qa"));
const origin=originUrl.origin;
const mode=process.argv[2];assert(["pg","browser"].includes(mode));
const {auth}=require("../lib/auth.ts"),{db}=require("../lib/db/client.ts"),schema=require("../lib/db/schema/index.ts"),store=require("../lib/server/campaign/store.ts"),rules=require("../lib/server/campaign/rules.ts");
const {onlineInput}=require("../lib/server/campaign/input.ts"),{eq}=require("drizzle-orm"),{generateCharacter}=require("../lib/game/generate-character.ts");
const {compileAndValidateCharacterBlueprint}=require("../lib/server/gm-copilot/character-build.ts"),{buildBaltazarCandidateExecutableBlueprint}=require("../lib/game/baltazar-legacy.ts");
const {applyAction,getLegalActions}=require("../lib/rules/combat/engine.ts"),{isValidCampaignHero}=require("../lib/campaign/party.ts");
const {createInteractiveRollsState}=require("../lib/rules/interactive-rolls/core.ts");
const {build}=compileAndValidateCharacterBlueprint(buildBaltazarCandidateExecutableBlueprint({bindNaberius:false,ectoplasmicSkinAsfAppliesToWarlock:true}),{seed:2701,allowLegacyImport:true,legacyImportActor:{userId:"synthetic",campaignId:"synthetic"}});assert(build);
const unit=(c,id)=>c.combatants.find(u=>u.id===id);
const digest=v=>createHash("sha256").update(JSON.stringify(v,(_k,x)=>x&&typeof x==="object"&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x)).digest("hex");
async function owner(name){const email=randomUUID()+"@example.invalid",password=randomUUID()+"QA!";const {user}=await auth.api.signUpEmail({body:{name,email,password}});return {id:user.id,email,password};}
const saveGlobals=party=>Promise.all(party.map(async b=>({id:b.id,hash:digest(await db.select().from(schema.character).where(eq(schema.character.id,b.id)))})));
const persist=async party=>{assert(party.every(isValidCampaignHero),"synthetic builds must validate");await db.insert(schema.character).values(party.map(b=>({id:b.id,ownerId:b.ownerId,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));return saveGlobals(party);};
async function fixture(scenario){
 const a=await owner("Bruxo QA"),b=await owner("Aliado QA"),party=[{...structuredClone(build),id:randomUUID(),ownerId:a.id,name:"Bruxo QA"},{...generateCharacter({classId:"fighter",raceId:"human",level:13,seed:801}),id:randomUUID(),ownerId:b.id,name:"Aliado QA"}];
 const beforeGlobals=await persist(party),id=await store.createCampaign(a.id,randomUUID(),{characterId:party[0].id},{version:1,difficulty:"adventurer",startingLevel:13},{title:"Invocacoes Coop QA",alias:"Bruxo"});
 const row=async u=>(await store.myCampaigns(u.id)).find(r=>r.id===id);
 const envelope=async (u,command)=>{const r=await row(u);return {campaignId:id,sessionId:r.sessionId,expectedRevision:r.revision,key:randomUUID(),command};};
 const exec=async(u,command)=>store.executeCampaign(u.id,await envelope(u,command));
 const raw=async()=>{const current=(await db.select().from(schema.campaign).where(eq(schema.campaign.id,id)))[0];const members=await db.select().from(schema.campaignMember).where(eq(schema.campaignMember.campaignId,id));return rules.restore(current.snapshot,current.revision,members);};
 const read=async()=> (await raw()).activeCombat;
 await exec(a,{type:"invite",userId:b.id});const invited=await row(b);await store.executeCampaign(b.id,{campaignId:id,sessionId:null,expectedRevision:invited.revision,key:randomUUID(),command:{type:"accept",inviteId:invited.inviteId,characterId:party[1].id}});
 await exec(a,{type:"open"});await exec(b,{type:"join"});await exec(a,{type:"roster",userIds:[a.id,b.id]});await exec(a,{type:"advance"});await exec(a,{type:"advance"});await exec(a,{type:"start"});
 // Start comes through the official store; seed only the isolated initial scene
 // to make repeatable synthetic enemies. Every attack/save is the real engine.
 let save=await raw();
 for(let i=0;i<30&&save.activeCombat?.interactiveRolls.pending.length;i++){
  const req=save.activeCombat.interactiveRolls.pending[0],u=req.authorizedOwnerUserId===b.id?b:a;
  await sleep(Math.max(0,req.availableAtMs-Date.now())+20);
  await exec(u,{type:"act",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}});save=await raw();
 }
 const c=save.activeCombat;assert(c?.status==="active"&&c.interactiveRolls.enabled&&c.initiative.length>0);
 const caster=c.combatants.find(u=>u.ownerId===a.id&&u.team==="party"),ally=c.combatants.find(u=>u.ownerId===b.id&&u.team==="party"),enemy=c.combatants.find(u=>u.team==="monsters");assert(caster&&ally&&enemy);assert(caster.warlockInvocations.includes("eldritch-glaive"));
 c.combatants=[caster,ally,enemy];c.initiative=c.initiative.filter(i=>c.combatants.some(u=>u.id===i.id));c.turnIndex=c.initiative.findIndex(i=>i.id===caster.id);
 c.map={width:18,height:12,walls:[]};save.activeCombatVision=null;
 c.pendingAoo=undefined;c.pendingHellfireShield=undefined;c.interactiveRolls=createInteractiveRollsState({enabled:true,defaultTimeoutMs:10000,encounterId:c.id??"qa-encounter"},"combat");
 caster.position={x:3,y:4};caster.hp=caster.maxHp=1000;caster.usedStandard=caster.usedMove=caster.usedFullRound=false;caster.conditions=[];caster.warlockInvocationAsfPercent=0;caster.concentration=100;caster.saves={fort:-20,ref:-20,will:-20};
 ally.position={x:1,y:8};enemy.name="Bruxo NPC QA";enemy.position={x:4,y:4};enemy.size="medium";enemy.hp=enemy.maxHp=1000;enemy.conditions=[];enemy.abilities={str:14,dex:10,con:14,int:14,wis:14,cha:20};enemy.saves={ref:-20,fort:-20,will:-20};enemy.flatFooted=false;enemy.aooRemaining=1;enemy.bab=20;enemy.warlockClassLevel=10;enemy.effectiveInvokingLevel=10;enemy.invocationCasterLevel=10;enemy.eldritchBlastDice=6;
 enemy.attacks=[{id:"sword-qa",name:"Espada QA",kind:"melee",damage:"1d6",damageType:"slashing",critRange:20,critMultiplier:2,rangeIncrement:0,reachFeet:5,attackBonus:100,damageBonus:0}];
 const enemyEssence=scenario==="glaive"?"brimstone-blast":"hellrime-blast";
 enemy.warlockInvocations=["eldritch-glaive",enemyEssence];enemy.eldritchGlaiveActive={reachFeet:10,essenceId:enemyEssence,hellfireOnAoo:false};
 if(scenario==="utility"||scenario==="vitriolic") {enemy.position={x:8,y:4};enemy.aooRemaining=0;enemy.eldritchGlaiveActive=undefined;}
 const essenceId=scenario==="glaive"?"hellrime-blast":scenario==="vitriolic"?"vitriolic-blast":"brimstone-blast";
 const action=getLegalActions(c,caster.id).find(x=>scenario==="utility"?x.type==="warlock-invocation"&&x.abilityId==="see-the-unseen"&&!x.defensive:x.type===(scenario==="glaive"?"eldritch-glaive":"eldritch-blast")&&x.targetId===enemy.id&&x.essenceId===essenceId&&Boolean(x.hellfire)===(scenario==="glaive")&&Boolean(x.shapeId)===(scenario==="brimstone")&&!x.defensive);assert(action);
 const ownSpec=scenario==="glaive"?"invocation:brimstone-burn":"invocation:hellrime-dex-penalty",enemySpec=scenario==="glaive"?"invocation:hellrime-dex-penalty":scenario==="vitriolic"?"invocation:vitriolic-acid":"invocation:brimstone-burn";
 const pending=x=>x.interactiveRolls.pending.find(r=>r.continuation.kind==="warlock-essence-save");
 let chosen;for(let n=1;n<1500;n++){
  c.rngState=n*9973;let result=applyAction(c,action,{aooMode:"prompt",nowMs:Date.now()});
  if(scenario==="utility"){if(unit(result,caster.id).activeEffects?.some(e=>e.effectSpecId==="invocation:see-the-unseen")){chosen=c.rngState;break;}continue;}
  if(scenario==="vitriolic"){if(!result.interactiveRolls.pending.length&&unit(result,enemy.id).activeEffects?.some(e=>e.effectSpecId===enemySpec)){chosen=c.rngState;break;}continue;}
  const first=pending(result);if(!first)continue;result=applyAction(result,{type:"resolve-roll",actorId:caster.id,rollRequestId:first.id},{aooMode:"prompt",nowMs:first.availableAtMs});
  const conc=result.interactiveRolls.pending.find(r=>r.kind==="concentration");if(!conc||!unit(result,caster.id).activeEffects?.some(e=>e.effectSpecId===ownSpec))continue;
  result=applyAction(result,{type:"resolve-roll",actorId:caster.id,rollRequestId:conc.id},{aooMode:"prompt",nowMs:conc.availableAtMs});
  if(unit(result,enemy.id).activeEffects?.some(e=>e.effectSpecId===enemySpec)&&!result.interactiveRolls.pending.length){chosen=c.rngState;break;}
 }
 assert(chosen,scenario+" seed");c.rngState=chosen;
 await db.update(schema.campaign).set({snapshot:rules.snapshot(save)}).where(eq(schema.campaign.id,id));
 const cmd={type:"act",action};const req=await envelope(a,cmd);const wire={key:req.key,sessionId:req.sessionId,expectedRevision:req.expectedRevision,command:req.command};assert.deepEqual(onlineInput.parse(wire),wire);
 await assert.rejects(()=>exec(b,cmd),e=>e.code==="denied");
 if(scenario!=="utility")await assert.rejects(()=>exec(a,{type:"act",action:{...action,essenceId:"unlearned-essence"}}));
 assert.equal((await read()).rngState,chosen);
 return {a,b,id,party,beforeGlobals,read,exec,envelope,wire,casterId:caster.id,enemyId:enemy.id,action,enemySpec,ownSpec,scenario};
}
const own=(f,c)=>unit(c,f.casterId),foe=(f,c)=>unit(c,f.enemyId);
function firstCheck(f,c){const req=c.interactiveRolls.pending.find(r=>r.continuation.kind==="warlock-essence-save");assert(req);assert.equal(req.actorId,f.casterId);assert.equal(req.authorizedOwnerUserId,f.a.id);assert.equal(req.deadlineAtMs-req.createdAtMs,10000);assert.equal(req.saveType,f.scenario==="glaive"?"ref":"fort");assert(req.continuation.aooResume);assert.equal(foe(f,c).hp,1000);assert.equal(own(f,c).usedStandard,false);assert.equal(own(f,c).abilityDamage?.con??0,0);assert.equal(foe(f,c).aooRemaining,0);return req;}
async function projectionCheck(f,req){const views=await Promise.all([store.readCampaign(f.a.id,f.id),store.readCampaign(f.b.id,f.id)]);for(const view of views){const roll=view.progress.activeCombat.interactiveRolls.pending.find(r=>r.id===req.id);if(roll)assert.deepEqual(roll.continuation,{kind:req.continuation.kind});assert(!JSON.stringify(view).includes('"interrupted"'));}await assert.rejects(()=>f.exec(f.b,{type:"act",action:{type:"resolve-roll",actorId:f.casterId,rollRequestId:req.id}}),e=>e.code==="denied");}
function concentrationCheck(f,c){const req=c.interactiveRolls.pending.find(r=>r.kind==="concentration");assert(req);assert.equal(req.continuation.checkType,"post-aoo-warlock-concentration");assert.equal(own(f,c).usedStandard,false);assert.equal(foe(f,c).hp,1000);assert.equal(own(f,c).abilityDamage?.con??0,0);assert(own(f,c).activeEffects?.some(e=>e.effectSpecId===f.ownSpec));return req;}
function finalCheck(f,c){assert(!c.interactiveRolls.pending.length);assert(foe(f,c).hp<1000);assert(foe(f,c).activeEffects?.some(e=>e.effectSpecId===f.enemySpec));assert.equal(own(f,c).usedStandard,true);assert.equal(own(f,c).abilityDamage?.con??0,f.scenario==="glaive"?1:0);assert.equal(own(f,c).usedFullRound,f.scenario==="glaive");assert.equal(foe(f,c).aooRemaining,0);assert.equal(c.log.filter(e=>e.type==="aoo").length,1);assert.equal(c.log.filter(e=>e.type==="concentration"&&e.actorId===f.casterId).length,1);assert.equal(c.log.filter(e=>e.tag==="hellfire-con-cost").length,f.scenario==="glaive"?1:0);}
async function settle(f,req){const wait=req.availableAtMs-Date.now();if(wait>0)await sleep(wait+15);const cmd={type:"act",action:{type:"resolve-roll",actorId:f.casterId,rollRequestId:req.id}};const e=await f.envelope(f.a,cmd),receipt=await store.executeCampaign(f.a.id,e);assert.deepEqual(await store.executeCampaign(f.a.id,e),receipt);await assert.rejects(()=>store.executeCampaign(f.a.id,{...e,key:randomUUID()}),x=>x.code==="conflict");return f.read();}
if(mode==="pg"){
 for(const scenario of ["brimstone","glaive","utility","vitriolic"]){const f=await fixture(scenario),r=await store.executeCampaign(f.a.id,{campaignId:f.id,...f.wire});assert.deepEqual(await store.executeCampaign(f.a.id,{campaignId:f.id,...f.wire}),r);let c=await f.read();
  if(scenario==="utility"){assert(own(f,c).activeEffects?.some(e=>e.effectSpecId==="invocation:see-the-unseen"&&e.remainingSeconds===86400));assert.equal(own(f,c).usedStandard,true);}
  else if(scenario==="vitriolic"){assert(!c.interactiveRolls.pending.length);assert(!c.log.some(e=>e.type==="save"&&e.actorId===f.casterId));assert(foe(f,c).activeEffects?.some(e=>e.effectSpecId===f.enemySpec));}
  else {const first=firstCheck(f,c);await projectionCheck(f,first);if(scenario==="glaive"){await sleep(Math.max(0,first.deadlineAtMs-Date.now())+20);await store.expireCoopCampaignRollsIfDue(f.b.id,f.id);c=await f.read();assert.equal(c.interactiveRolls.recentResolved.find(r=>r.id===first.id)?.resolutionSource,"timeout");}else{c=await settle(f,first);assert.equal(c.interactiveRolls.recentResolved.find(r=>r.id===first.id)?.resolutionSource,"manual");}const conc=concentrationCheck(f,c);await projectionCheck(f,conc);c=await settle(f,conc);finalCheck(f,c);}
  assert.deepEqual(await saveGlobals(f.party),f.beforeGlobals);console.log("PASS PG Story Coop",scenario,"exact action, persisted ACL, replay; no global changes");
 }
 process.exit(0);
}
const {chromium}=require(process.env.PLAYWRIGHT_MODULE??"playwright-core");const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader","--disable-background-timer-throttling","--disable-renderer-backgrounding"]});const errors=[];
async function until(fn,label,timeout=90000){const end=Date.now()+timeout;while(Date.now()<end){const x=await fn();if(x)return x;await sleep(150);}throw Error("Timeout "+label);}
async function api(p,path,method="GET",data,status=200){const r=await p.context.request.fetch(origin+path,{method,headers:{origin},...(data?{data}:{}),timeout:90000});assert.equal(r.status(),status,path+" "+(await r.text()).slice(0,150));return r.json();}
async function account(u,width){const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage();page.setDefaultTimeout(90000);page.on("pageerror",e=>errors.push(e.message));await page.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());await page.addInitScript(()=>document.addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent="nextjs-portal{display:none!important}";document.head.append(s);}));const p={context,page};await api(p,"/api/auth/sign-in/email","POST",{email:u.email,password:u.password});return p;}
try {
 const widths=process.env.BALTAZAR_WIDTH?[Number(process.env.BALTAZAR_WIDTH)]:[1280,390];assert(widths.every(w=>[1280,390].includes(w)));
 for(const width of widths){const scenario=width===1280?"brimstone":"glaive",f=await fixture(scenario),p=await account(f.a,width),q=await account(f.b,width===1280?390:1280);try{
  const url=origin+"/lobby/campanhas/"+f.id,path="/api/coop/"+f.id;
  await Promise.all([p,q].map(x=>x.page.goto(url,{waitUntil:"domcontentloaded"})));await Promise.all([p,q].map(x=>x.page.locator("canvas").first().waitFor()));
  const button=name=>p.page.getByRole("button",{name}).filter({visible:true}).first();
  await button(/^Invocações · Rajada 6d6$/).click();await button(scenario==="glaive"?/^Rajada de Geada Infernal$/:/^Rajada de Enxofre$/).click();
  if(scenario==="glaive")await button(/^Fogo Infernal \(\+6d6/).click();else await button(/^Lança Mística/).click();
  const wait=p.page.waitForResponse(r=>r.url()===origin+path&&r.request().method()==="POST"&&r.request().postDataJSON()?.command?.action?.type===f.action.type);
  await button(scenario==="glaive"?/^Glaive Infernal → Bruxo NPC QA/:/^Rajada Mística → Bruxo NPC QA/).click();const response=await wait;assert.equal(response.status(),200,await response.text());assert.deepEqual(response.request().postDataJSON().command.action,f.action);
  let c=await f.read();const first=firstCheck(f,c);const view=await api(q,path);const peerRoll=view.progress.activeCombat.interactiveRolls.pending.find(r=>r.id===first.id);if(peerRoll)assert.deepEqual(peerRoll.continuation,{kind:"warlock-essence-save"});
  if(scenario==="brimstone")await p.page.getByTestId("roll-btn-"+first.id).click();else await api(p,path); // Mobile leaves the genuine timer to expire.
  c=await until(async()=>{await api(p,path);const s=await f.read();return s.interactiveRolls.pending.some(r=>r.kind==="concentration")?s:null},"concentração após essência");assert.equal(c.interactiveRolls.recentResolved.find(r=>r.id===first.id)?.resolutionSource,width===1280?"manual":"timeout");
  const conc=concentrationCheck(f,c);await p.page.getByTestId("roll-btn-"+conc.id).click();
  c=await until(async()=>{const s=await f.read();return !s.interactiveRolls.pending.length&&own(f,s).usedStandard?s:null},"finalização real");finalCheck(f,c);const digestBefore=digest(c);
  await Promise.all([p,q].map(x=>x.page.reload({waitUntil:"domcontentloaded"})));for(const x of [p,q]){await x.page.locator("canvas").first().waitFor();assert(await x.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
  assert.equal(digest(await f.read()),digestBefore);assert.deepEqual(await saveGlobals(f.party),f.beforeGlobals);console.log("PASS Chrome Coop",width,scenario,"canonical action, owner save, concentration, rerender/reload, global unchanged");
 }finally{await p.context.close();await q.context.close();}}
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
process.exit(0);
