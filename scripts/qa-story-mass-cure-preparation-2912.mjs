// Synthetic only: loopback DB, official Story Coop store, real Chrome UI.
// Run "pg" for two independent PG cases; "browser" for local and Coop at 1280/390.
import assert from "node:assert/strict";
import {createHash,randomUUID} from "node:crypto";
import {createRequire} from "node:module";
import {mkdirSync} from "node:fs";
import {setTimeout as delay} from "node:timers/promises";
const require=createRequire(import.meta.url);
const dburl=new URL(process.env.DATABASE_URL??"");assert.equal(dburl.hostname,"127.0.0.1");assert.equal(dburl.pathname,"/dvinte_story_mass_prep_qa");assert(["postgres:","postgresql:"].includes(dburl.protocol));
const url=new URL(process.env.BETTER_AUTH_URL??"");assert.equal(url.hostname,"127.0.0.1");assert.equal(url.protocol,"http:");assert.equal(url.pathname,"/");const origin=url.origin;
assert(process.env.BETTER_AUTH_SECRET?.includes("story-mass-prep-qa"));
const {generateCharacter}=require("../lib/game/generate-character.ts"),{computeUnbuffedBaseMaxHp}=require("../lib/campaign/journey-resources.ts");
const {listHeroOutOfCombatOptions}=require("../lib/campaign/out-of-combat.ts"),{createInitialCampaignSave,parseCampaignSave}=require("../lib/campaign/storage.ts");
const {CAMPAIGN_STORAGE_KEY}=require("../lib/campaign/types.ts"),{getSpell}=require("../lib/rules/spells/catalog.ts");
const {auth}=require("../lib/auth.ts"),{db}=require("../lib/db/client.ts"),schema=require("../lib/db/schema/index.ts"),store=require("../lib/server/campaign/store.ts"),rules=require("../lib/server/campaign/rules.ts"),{onlineInput}=require("../lib/server/campaign/input.ts"),{eq}=require("drizzle-orm");
const mode=process.argv[2];assert(["pg","browser"].includes(mode));
const spell=converted=>converted?"cure-light-wounds-mass":"cure-serious-wounds-mass";
const now=()=>new Date().toISOString();
const digest=v=>createHash("sha256").update(JSON.stringify(v,(_k,x)=>x&&typeof x==="object"&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x)).digest("hex");
async function user(name){const email=randomUUID()+"@example.invalid",password=randomUUID()+"QA!";const {user}=await auth.api.signUpEmail({body:{name,email,password}});return {id:user.id,email,password};}
function builds(users,converted){const [a,b,c]=users;return [
 {...generateCharacter({classId:"cleric",level:13,seed:1302}),id:randomUUID(),ownerId:a.id,name:"Clérigo QA",alignment:"NB",deityId:"pelor",domains:["domain:sun","domain:good"],spells:[],grimoire:{revision:1,preparedSpells:converted?{"cleric:5":["flame-strike"]}:{"cleric:7":["cure-serious-wounds-mass"]}}},
 ...[[b,"Aliado A"],[c,"Aliado B"]].map(([u,name],i)=>({...generateCharacter({classId:"fighter",level:13,seed:1301+i}),id:randomUUID(),ownerId:u.id,name}))
];}
async function globals(party){return Promise.all(party.map(async b=>({id:b.id,hash:digest(await db.select().from(schema.character).where(eq(schema.character.id,b.id)))})));}
async function persistBuilds(party){await db.insert(schema.character).values(party.map(b=>({id:b.id,ownerId:b.ownerId,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));return globals(party);}
function injured(party){return Object.fromEntries(party.map(h=>[h.id,{currentHp:10,maxHpSnapshot:computeUnbuffedBaseMaxHp(h),conditions:[],updatedAt:now()}]));}
function choice(save,converted){const actor=save.party[0],options=listHeroOutOfCombatOptions(save,actor.id);assert(options?.canActNow);const id=spell(converted);
 const option=converted?options.cureConversions.find(c=>c.cureSpellId===id&&c.sacrificedSpellNamePt===getSpell("flame-strike").name):options.spells.find(c=>c.spellId===id);assert(option?.massSelection);assert.equal(option.massSelection.maxTargets,3);
 const action={kind:converted?"convert-cleric-cure":"cast",actorId:actor.id,targetId:actor.id,targetIds:[actor.id,save.party[1].id],spellId:id,preparedEntryId:converted?option.sacrificedEntryId:option.preparedEntryId};assert(action.preparedEntryId);return {action,label:converted?option.cureNamePt:option.namePt};
}
function verify(before,after,action){const [actor,ally,excluded]=before.party;assert.equal(after.party.length,3);
 for(const h of [actor,ally])assert(after.partyVitals[h.id].currentHp>10,h.name+" not healed");
 assert.equal(after.partyVitals[excluded.id].currentHp,10);
 assert.deepEqual(after.partyVitals[actor.id].spentPreparedEntryIds,[action.preparedEntryId]);
 assert.equal(after.journeyClock.elapsedSeconds-before.journeyClock.elapsedSeconds,6);
 assert.equal(after.journeyResources.recentCasts.length-before.journeyResources.recentCasts.length,1);
}
async function coop(converted){
 const users=await Promise.all([user("QA Caster"),user("QA Selected"),user("QA Excluded")]);
 const [a,b,c]=users,party=builds(users,converted),beforeGlobals=await persistBuilds(party);
 const id=await store.createCampaign(a.id,randomUUID(),{characterId:party[0].id},{version:1,difficulty:"adventurer",startingLevel:13},{title:"Story Mass Prep QA",alias:"Clérigo"});
 const row=async u=>(await store.myCampaigns(u.id)).find(r=>r.id===id);
 const envelope=async(u,command)=>{const r=await row(u);return {campaignId:id,sessionId:r.sessionId,expectedRevision:r.revision,key:randomUUID(),command};};
 const exec=async(u,command)=>store.executeCampaign(u.id,await envelope(u,command));
 for(const [index,p] of [[1,b],[2,c]]){await exec(a,{type:"invite",userId:p.id});const invite=await row(p);await store.executeCampaign(p.id,{campaignId:id,sessionId:null,expectedRevision:invite.revision,key:randomUUID(),command:{type:"accept",inviteId:invite.inviteId,characterId:party[index].id}});}
 await exec(a,{type:"open"});await exec(b,{type:"join"});await exec(c,{type:"join"});await exec(a,{type:"roster",userIds:[a.id,b.id,c.id]});
 await exec(a,{type:"advance"});await exec(a,{type:"advance"});
 const read=async()=>{const r=(await db.select().from(schema.campaign).where(eq(schema.campaign.id,id)))[0];const members=await db.select().from(schema.campaignMember).where(eq(schema.campaignMember.campaignId,id));return rules.restore(r.snapshot,r.revision,members);};
 // DB is disposable; only initial wound fixture is seeded, never post-cast.
 const pre=await read();assert.equal(pre.party.length,3);assert(pre.party[0].ownerId===a.id&&pre.party[1].ownerId===b.id&&pre.party[2].ownerId===c.id);pre.partyVitals=injured(pre.party);
 await db.update(schema.campaign).set({snapshot:rules.snapshot(pre)}).where(eq(schema.campaign.id,id));
 const before=await read(),selected=choice(before,converted),cmd={type:"prepare-action",action:selected.action};assert.equal(before.party[1].name,"Aliado A");
 await assert.rejects(()=>exec(b,cmd),e=>e.code==="denied");
 await assert.rejects(()=>exec(a,{...cmd,action:{...selected.action,targetIds:[selected.action.targetId,"not-in-party"]}}));
 assert.deepEqual((await read()).partyVitals,before.partyVitals);
 return {users,party,beforeGlobals,id,read,exec,envelope,before,selected,cmd};
}
async function afterCoop(f,wire,receipt){
 const replay=await store.executeCampaign(f.users[0].id,{campaignId:f.id,...wire});assert.deepEqual(replay,receipt);
 await assert.rejects(()=>store.executeCampaign(f.users[0].id,{campaignId:f.id,...wire,key:randomUUID()}),e=>e.code==="conflict");
 await assert.rejects(()=>f.exec(f.users[0],f.cmd));
 const after=await f.read();verify(f.before,after,f.selected.action);
 const owner=await store.readCampaign(f.users[0].id,f.id),peer=await store.readCampaign(f.users[1].id,f.id);
 for(const view of [owner,peer])assert.equal(view.progress.partyVitals[f.before.party[1].id].currentHp,after.partyVitals[f.before.party[1].id].currentHp);
 assert.deepEqual(await globals(f.party),f.beforeGlobals);return after;
}
if(mode==="pg"){
 for(const converted of [false,true]){const f=await coop(converted);const {campaignId,...wire}=await f.envelope(f.users[0],f.cmd);assert(digest(onlineInput.parse(wire).command.action.targetIds)===digest(f.selected.action.targetIds));const receipt=await store.executeCampaign(f.users[0].id,{campaignId,...wire});await afterCoop(f,wire,receipt);console.log("PASS PG Coop",converted?"convert C5":"preparo C7","2 escolhidos/terceiro excluído/ACL/CAS/replay/6s/slot/global");}
 process.exit(0);
}
const {chromium}=require("playwright-core"),browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader","--disable-renderer-backgrounding","--disable-background-timer-throttling"]});
const errors=[];
async function until(fn,label,timeout=90000){const end=Date.now()+timeout;while(Date.now()<end){const result=await fn();if(result)return result;await delay(250);}throw Error("Timeout "+label);}
async function api(p,path,method="GET",data){const r=await p.context.request.fetch(origin+path,{method,headers:{origin},...(data?{data}:{}),timeout:45000});assert.equal(r.status(),200,path+" "+(await r.text()).slice(0,120));return r.json();}
async function account(u,width){const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage();page.setDefaultTimeout(90000);page.on("pageerror",e=>errors.push(e.message));await page.addInitScript(()=>document.addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent="nextjs-portal{display:none!important}";document.head.append(s);}));await page.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
 const p={context,page};await api(p,"/api/auth/sign-in/email","POST",{email:u.email,password:u.password});return p;
}
async function shot(p,label){assert(await p.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+" overflow");if(process.env.QA){mkdirSync(process.env.QA,{recursive:true});await p.page.screenshot({path:process.env.QA+"/"+label+".png"});}}
async function select(p,converted,label,before,readBefore){
 const page=p.page;await page.getByRole("button",{name:"Preparar grupo",exact:true}).filter({visible:true}).first().click();
 if(converted){const show=page.getByRole("button",{name:/Mostrar todas as .* conversões/});if(await show.count())await show.click();}
 const group=page.getByRole("group",{name:"Alvos de "+label,exact:true}).first();await group.waitFor();
 const row=group.locator(".."),cast=row.getByRole("button",{name:converted?"Converter":"Conjurar",exact:true});assert(await cast.isDisabled());
 const first=group.getByRole("button",{name:/Clérigo QA/}),second=group.getByRole("button",{name:/Aliado A/}),third=group.getByRole("button",{name:/Aliado B/});
 assert.equal(await first.getAttribute("aria-pressed"),"false");await first.click();await second.click();assert.equal(await third.getAttribute("aria-pressed"),"false");
 await group.scrollIntoViewIfNeeded();await shot(p,"selection-"+p.width+"-"+p.kind);
 await cast.click();const confirm=page.getByRole("region",{name:"Confirmar gasto de recurso"});await confirm.waitFor();assert((await confirm.textContent()).includes("Clérigo QA, Aliado A"));assert(!(await confirm.textContent()).includes("Aliado B"));assert((await confirm.textContent()).includes("6 s"));
 assert.deepEqual((await readBefore()).partyVitals,before.partyVitals);await confirm.scrollIntoViewIfNeeded();await shot(p,"confirm-"+p.width+"-"+p.kind);return confirm.getByRole("button",{name:"Confirmar gasto",exact:true});
}
try{
 for(const width of [1280,390]){
  // Respect the production sign-in throttle between independent viewport scenarios.
  if(width===390) await delay(65000);
  const converted=width===390,userSolo=await user("QA Story Solo"),party=builds([userSolo,userSolo,userSolo],converted),globalBefore=await persistBuilds(party);
  const p=await account(userSolo,width);p.width=width;p.kind="solo";
  const before={...createInitialCampaignSave(party,now()),phase:"chapter_intro",prologueCompleted:true,partyVitals:injured(party)};const selected=choice(before,converted);
  const key=CAMPAIGN_STORAGE_KEY+":slot:"+randomUUID()+":Mass%20Prep%20QA";
  const open=async()=>{await p.page.goto(origin+"/campaign",{waitUntil:"domcontentloaded"});await p.page.getByRole("button",{name:"Continuar Mass Prep QA",exact:true}).click();};
  await p.page.goto(origin+"/campaign",{waitUntil:"domcontentloaded"});await p.page.evaluate(({key,before})=>localStorage.setItem(key,JSON.stringify(before)),{key,before});await open();
  const read=async()=>parseCampaignSave(await p.page.evaluate(key=>localStorage.getItem(key),key)).save;
  const actual=await read();const confirm=await select(p,converted,selected.label,actual,read);await confirm.click();
  const after=await until(async()=>{const s=await read();return s.partyVitals[party[0].id]?.spentPreparedEntryIds?.includes(selected.action.preparedEntryId)?s:null;},"Solo mass cure");
  verify(actual,after,selected.action);await open();assert.deepEqual((await read()).partyVitals,after.partyVitals);assert.deepEqual(await globals(party),globalBefore);console.log("PASS Chrome Story Solo",width,converted?"convert C5":"preparo C7","selection, exact slot, third excluded, reload");await p.context.close();
  const f=await coop(converted),owner=await account(f.users[0],width),peer=await account(f.users[1],width===390?1280:390);owner.width=width;owner.kind="coop";
  const pageUrl=origin+"/lobby/campanhas/"+f.id,path="/api/coop/"+f.id;
  await owner.page.goto(pageUrl,{waitUntil:"domcontentloaded"});await peer.page.goto(pageUrl,{waitUntil:"domcontentloaded"});
  const submit=await select(owner,converted,f.selected.label,f.before,f.read);
  const wait=owner.page.waitForResponse(r=>r.url()===origin+path&&r.request().method()==="POST"&&r.request().postDataJSON()?.command?.type==="prepare-action");
  await submit.click();const response=await wait;assert.equal(response.status(),200,await response.text());const wire=response.request().postDataJSON(),receipt=await response.json();assert.deepEqual(wire.command.action,f.selected.action);
  const settled=await afterCoop(f,wire,receipt);await owner.page.reload({waitUntil:"domcontentloaded"});await peer.page.reload({waitUntil:"domcontentloaded"});assert.deepEqual((await f.read()).partyVitals,settled.partyVitals);
  console.log("PASS Chrome Story Coop",width,converted?"convert C5":"preparo C7","exact targetIds, third excluded, reload, ACL, CAS");await owner.context.close();await peer.context.close();
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
process.exit(0);
