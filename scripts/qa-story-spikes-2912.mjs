// Synthetic Story Spikes QA — exact physical instance, slots and DMM, local plus real Coop.
// Only named loopback database, no production account or flags.
import assert from "node:assert/strict";
import {createHash,randomUUID} from "node:crypto";
import {createRequire} from "node:module";
import {mkdirSync} from "node:fs";
import {setTimeout as delay} from "node:timers/promises";
const require=createRequire(import.meta.url);
const dburl=new URL(process.env.DATABASE_URL??"");assert.equal(dburl.hostname,"127.0.0.1");assert.equal(dburl.pathname,"/dvinte_story_spikes_qa");assert(["postgres:","postgresql:"].includes(dburl.protocol));
const url=new URL(process.env.BETTER_AUTH_URL??"");assert.equal(url.hostname,"127.0.0.1");assert.equal(url.protocol,"http:");assert.equal(url.pathname,"/");const origin=url.origin;
assert(process.env.BETTER_AUTH_SECRET?.includes("story-spikes-qa"));
const {generateCharacter}=require("../lib/game/generate-character.ts"),{combatantFromBuild}=require("../lib/game/build-character.ts");
const {listHeroOutOfCombatOptions}=require("../lib/campaign/out-of-combat.ts"),{createInitialCampaignSave,parseCampaignSave}=require("../lib/campaign/storage.ts");
const {activeEffectAttackBonus,activeEffectMeleeDamageBonus,activeEffectCritRange}=require("../lib/rules/combat/monster-specials.ts"),{advanceJourneyGameTime}=require("../lib/campaign/journey-resources.ts"),{startChapterCombat}=require("../lib/campaign/storage.ts"),{FIRST_CHAPTER_ID}=require("../lib/campaign/valdoria.ts");
const {CAMPAIGN_STORAGE_KEY}=require("../lib/campaign/types.ts"),{applyGrimoireCommand}=require("../lib/server/grimoire.ts");
const {auth}=require("../lib/auth.ts"),{db}=require("../lib/db/client.ts"),schema=require("../lib/db/schema/index.ts"),store=require("../lib/server/campaign/store.ts"),rules=require("../lib/server/campaign/rules.ts"),{onlineInput}=require("../lib/server/campaign/input.ts"),{eq}=require("drizzle-orm");
const mode=process.argv[2];assert(["pg","browser"].includes(mode));
const now=()=>new Date().toISOString();
const digest=v=>createHash("sha256").update(JSON.stringify(v,(_k,x)=>x&&typeof x==="object"&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x)).digest("hex");
async function user(name){const email=randomUUID()+"@example.invalid",password=randomUUID()+"QA!";const {user}=await auth.api.signUpEmail({body:{name,email,password}});return {id:user.id,email,password};}
function cleric(user,featId,solo){
 const base=generateCharacter({classId:"cleric",level:13,seed:1302}),required=["extend-spell","persistent-spell","divine-metamagic","extra-turning"];
 let build={...base,id:randomUUID(),ownerId:user.id,name:"Clérigo QA",alignment:"NB",deityId:"pelor",domains:["domain:sun","domain:good"],bag:["nightstick","nightstick"],feats:[...required,...base.feats.filter(f=>!required.includes(f))].slice(0,base.feats.length),divineMetamagicFeatId:featId,weaponId:"quarterstaff",shieldId:null,inventoryInstances:[{instanceId:"qa-staff-a",itemId:"quarterstaff",quantity:1,identified:true,origin:"starting",rulesVersion:"1",boundSlot:"weapon"},{instanceId:"qa-staff-b",itemId:"quarterstaff",quantity:1,identified:true,origin:"starting",rulesVersion:"1"}],
   grimoire:{revision:1,preparedSpells:solo?{}:{"cleric:3":["spikes"]}}};
 if(solo)for(const item of [{spellId:"spikes",slotCircle:4,metamagicFeatId:"extend-spell"}]){
   const result=applyGrimoireCommand(build,{action:"prepare",...item});assert(result.ok,result.error);build=result.build;
 }
 const max=b=>combatantFromBuild(b,{x:1,y:1}).turnUndeadMax;
 assert.equal(max(build),max({...build,bag:["nightstick"]}));assert.equal(max(build)-max({...build,bag:[]}),4);
 return build;
}
async function globals(party){return Promise.all(party.map(async b=>({id:b.id,hash:digest(await db.select().from(schema.character).where(eq(schema.character.id,b.id)))})));}
async function persistBuilds(party){await db.insert(schema.character).values(party.map(b=>({id:b.id,ownerId:b.ownerId,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));return globals(party);}
function dmmChoice(save,featId){const actor=save.party[0],opt=listHeroOutOfCombatOptions(save,actor.id).spells.find(s=>s.spellId==="spikes"&&s.metamagic?.featId===featId);assert(opt);assert.deepEqual(opt.eligibleTargetIds,[actor.id]);
 return {kind:"cast",actorId:actor.id,targetId:actor.id,spellId:opt.spellId,preparedEntryId:opt.preparedEntryId,metamagic:opt.metamagic};
}
function verifyDmm(before,after,action,featId){const [actor,peer]=before.party,v=after.partyVitals[actor.id],spent=2,rounds=15600,e=v.activeEffects.find(e=>e.effectSpecId==="spell:spikes");
 assert.equal(v.dailyClassResources.turnUndeadSpent,spent);assert.deepEqual(v.spentPreparedEntryIds,[action.preparedEntryId]);assert.equal(e.remainingSeconds,rounds*6);assert.equal(e.spikesWeaponInstanceId,"qa-staff-a");assert.equal(e.meleeDamageBonus,10);assert.deepEqual(e.metamagic,{featId,paidWithDmm:true,turnUndeadSpent:spent});assert(!after.partyVitals[peer.id]?.activeEffects?.some(e=>e.effectSpecId==="spell:spikes"));
 assert.equal(after.journeyClock.elapsedSeconds-before.journeyClock.elapsedSeconds,6);assert.equal(after.journeyResources.recentCasts.length-before.journeyResources.recentCasts.length,1);
 verifyCarry(after,actor);
}
function verifyCarry(save,build){const read=parseCampaignSave(JSON.stringify(save)).save;const next=startChapterCombat(advanceJourneyGameTime(read,60,now()),FIRST_CHAPTER_ID,now(),{enabled:true,defaultTimeoutMs:10000,nowMs:Date.now()});const c=next.activeCombat.combatants.find(c=>c.id===build.id),a=c.attacks[0];assert.equal(a.woodenWeaponInstanceId,"qa-staff-a");assert.equal(c.activeEffects.find(e=>e.effectSpecId==="spell:spikes").remainingSeconds,93540);assert.equal(activeEffectAttackBonus(c,a),2);assert.equal(activeEffectMeleeDamageBonus(c,a),10);assert.equal(activeEffectCritRange(c,a),19);const copy=combatantFromBuild({...build,inventoryInstances:build.inventoryInstances.map(i=>({...i,boundSlot:i.instanceId==="qa-staff-b"?"weapon":undefined}))},{x:1,y:1});copy.activeEffects=c.activeEffects;assert.equal(activeEffectAttackBonus(copy,copy.attacks[0]),0);assert.equal(activeEffectMeleeDamageBonus(copy,copy.attacks[0]),0);assert.equal(activeEffectCritRange(copy,copy.attacks[0]),20);}
async function coop(featId){
 const [a,b]=await Promise.all([user("QA Clerigo"),user("QA Aliado")]);const party=[cleric(a,featId,false),{...generateCharacter({classId:"fighter",level:13,seed:1301}),id:randomUUID(),ownerId:b.id,name:"Aliado QA"}],beforeGlobals=await persistBuilds(party);
 const id=await store.createCampaign(a.id,randomUUID(),{characterId:party[0].id},{version:1,difficulty:"adventurer",startingLevel:13},{title:"Story DMM QA",alias:"Clérigo"});
 const row=async u=>(await store.myCampaigns(u.id)).find(r=>r.id===id);
 const envelope=async(u,command)=>{const r=await row(u);return {campaignId:id,sessionId:r.sessionId,expectedRevision:r.revision,key:randomUUID(),command};};
 const exec=async(u,command)=>store.executeCampaign(u.id,await envelope(u,command));
 await exec(a,{type:"invite",userId:b.id});const inv=await row(b);await store.executeCampaign(b.id,{campaignId:id,sessionId:null,expectedRevision:inv.revision,key:randomUUID(),command:{type:"accept",inviteId:inv.inviteId,characterId:party[1].id}});
 await exec(a,{type:"open"});await exec(b,{type:"join"});await exec(a,{type:"roster",userIds:[a.id,b.id]});await exec(a,{type:"advance"});await exec(a,{type:"advance"});
 const read=async()=>{const r=(await db.select().from(schema.campaign).where(eq(schema.campaign.id,id)))[0];const members=await db.select().from(schema.campaignMember).where(eq(schema.campaignMember.campaignId,id));return rules.restore(r.snapshot,r.revision,members);};
 const before=await read(),action=dmmChoice(before,featId),cmd={type:"prepare-action",action};
 await assert.rejects(()=>exec(b,cmd),e=>e.code==="denied");await assert.rejects(()=>exec(a,{...cmd,action:{...action,targetId:before.party[1].id}}));
 assert.deepEqual((await read()).partyVitals,before.partyVitals);
 return {a,b,party,beforeGlobals,id,before,action,cmd,read,exec,envelope};
}
async function afterCoop(f,wire,receipt,featId){
 // Retry exact command is idempotent; new key with stale revision fails.
 assert.deepEqual(await store.executeCampaign(f.a.id,{campaignId:f.id,...wire}),receipt);
 await assert.rejects(()=>store.executeCampaign(f.a.id,{campaignId:f.id,...wire,key:randomUUID()}),e=>e.code==="conflict");
 await assert.rejects(()=>f.exec(f.a,f.cmd));const after=await f.read();verifyDmm(f.before,after,f.action,featId);
 assert.deepEqual(await globals(f.party),f.beforeGlobals);return after;
}
if(mode==="pg"){
 for(const featId of ["extend-spell"]){const f=await coop(featId),{campaignId,...wire}=await f.envelope(f.a,f.cmd);
  assert.deepEqual(onlineInput.parse(wire).command.action.metamagic,f.action.metamagic);
  const receipt=await store.executeCampaign(f.a.id,{campaignId,...wire});await afterCoop(f,wire,receipt,featId);console.log("PASS PG Story Coop",featId,"arma física, custo exato, ACL/CAS/replay, slot e relógio, global intacta");
 }process.exit(0);
}
const {chromium}=require("playwright-core"),browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader","--disable-renderer-backgrounding","--disable-background-timer-throttling"]});
const errors=[];
async function until(fn,label,t=90000){const end=Date.now()+t;while(Date.now()<end){const r=await fn();if(r)return r;await delay(200);}throw Error("Timeout "+label);}
async function api(p,path,data){const r=await p.context.request.fetch(origin+path,{method:"POST",headers:{origin},data,timeout:45000});assert.equal(r.status(),200,path+" "+(await r.text()).slice(0,120));return r.json();}
async function account(u,width){const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage();page.setDefaultTimeout(90000);page.on("pageerror",e=>errors.push(e.message));await page.addInitScript(()=>document.addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent="nextjs-portal{display:none!important}";document.head.append(s);}));await page.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
 const p={context,page};await api(p,"/api/auth/sign-in/email",{email:u.email,password:u.password});return p;}
async function shot(p,name){assert(await p.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+" overflow");if(process.env.QA){mkdirSync(process.env.QA,{recursive:true});await p.page.screenshot({path:process.env.QA+"/"+name+".png"});}}
async function confirm(p,button,cost,label,tag){await button.click();const r=p.page.getByRole("region",{name:"Confirmar gasto de recurso"});await r.waitFor();assert((await r.textContent()).includes(cost));assert((await r.textContent()).includes(label));await r.scrollIntoViewIfNeeded();await shot(p,tag);return r.getByRole("button",{name:"Confirmar gasto",exact:true});}
try{
 for(const width of [1280,390]){
  // Respect the production sign-in throttle between test groups.
  if(width===390) await delay(65000);
   const u=await user("QA Story Solo"),build=cleric(u,"extend-spell",true),hash=await persistBuilds([build]),p=await account(u,width);
   const initial={...createInitialCampaignSave([build],now()),phase:"chapter_intro",prologueCompleted:true},key=CAMPAIGN_STORAGE_KEY+":slot:"+randomUUID()+":Spikes%20QA";
   const open=async()=>{await p.page.goto(origin+"/campaign",{waitUntil:"domcontentloaded"});await p.page.getByRole("button",{name:"Continuar Spikes QA",exact:true}).click();};
   await p.page.goto(origin+"/campaign",{waitUntil:"domcontentloaded"});await p.page.evaluate(({key,initial})=>localStorage.setItem(key,JSON.stringify(initial)),{key,initial});await open();
   const read=async()=>parseCampaignSave(await p.page.evaluate(k=>localStorage.getItem(k),key)).save;
   await p.page.getByRole("button",{name:"Preparar grupo",exact:true}).first().click();
   const specs=[["Conjurar estendida (×2)","4º círculo","Estendida (×2)","spell:spikes",15600,"extend-spell"]];
   for(const [index,[name,cost,label,effectId,rounds,featId]] of specs.entries()){
     const opt=listHeroOutOfCombatOptions(await read(),build.id).spells.find(s=>s.preparedMetamagic===featId);
     assert(opt&&!opt.metamagic);
     const submit=await confirm(p,p.page.getByRole("button",{name,exact:true}),cost,"sem expulsões","solo-"+width+"-"+featId);assert((await p.page.getByRole("region",{name:"Confirmar gasto de recurso"}).textContent()).includes(label));assert.equal((await read()).partyVitals?.[build.id]?.spentPreparedEntryIds?.length??0,index);await submit.click();
     const after=await until(async()=>{const s=await read();return s.partyVitals?.[build.id]?.spentPreparedEntryIds?.includes(opt.preparedEntryId)?s:null},"prepared cast");
     const v=after.partyVitals[build.id],e=v.activeEffects.find(e=>e.effectSpecId===effectId);assert.equal(e.durationRounds,rounds);assert.equal(e.spikesWeaponInstanceId,"qa-staff-a");verifyCarry(after,build);assert.deepEqual(e.metamagic,{featId,paidWithDmm:false});assert.equal(v.dailyClassResources.turnUndeadSpent??0,0);assert.equal(v.spentPreparedEntryIds.length,index+1);assert.equal(after.journeyClock.elapsedSeconds,(index+1)*6);await p.page.getByRole("button",{name,exact:true}).waitFor({state:"detached"});
   }
   const final=await read();await open();assert.deepEqual((await read()).partyVitals,final.partyVitals);assert.deepEqual(await globals([build]),hash);await p.context.close();
   console.log("PASS Chrome Solo",width,"C4 Espinhos Estendido, zero expulsões, reload");
   const featId="extend-spell",f=await coop(featId),owner=await account(f.a,width),peer=await account(f.b,width===390?1280:390);
   const pageUrl=origin+"/lobby/campanhas/"+f.id,path="/api/coop/"+f.id;await owner.page.goto(pageUrl,{waitUntil:"domcontentloaded"});await peer.page.goto(pageUrl,{waitUntil:"domcontentloaded"});
   await owner.page.getByRole("button",{name:"Preparar grupo",exact:true}).first().click();
   const buttonName=featId==="extend-spell"?"Estender (×2)":"Persistir (24h)",spent=featId==="extend-spell"?2:7;
   const button=owner.page.getByRole("button",{name:buttonName,exact:true});
   const submit=await confirm(owner,button,`${spent} expulsões`,buttonName,"coop-"+width+"-"+featId);
   assert.deepEqual((await f.read()).partyVitals,f.before.partyVitals);
   const wait=owner.page.waitForResponse(r=>r.url()===origin+path&&r.request().method()==="POST"&&r.request().postDataJSON()?.command?.type==="prepare-action");
   await submit.click();const res=await wait;assert.equal(res.status(),200,await res.text());const wire=res.request().postDataJSON(),receipt=await res.json();assert.deepEqual(wire.command.action,f.action);
   const after=await afterCoop(f,wire,receipt,featId);await owner.page.reload({waitUntil:"domcontentloaded"});await peer.page.reload({waitUntil:"domcontentloaded"});assert.deepEqual((await f.read()).partyVitals,after.partyVitals);
   await owner.context.close();await peer.context.close();console.log("PASS Chrome Coop",width,featId,"Espinhos, exato C3 + turning, ACL/CAS/replay/reload");
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
process.exit(0);
