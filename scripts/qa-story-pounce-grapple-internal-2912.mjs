// Synthetic only, two real browser accounts and official Story API.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createRequire} from "node:module";
import {setTimeout as sleep} from "node:timers/promises";
const require=createRequire(import.meta.url);
const origin="http://127.0.0.1:39436";
assert.equal(process.env.BETTER_AUTH_URL,origin);
assert.equal(process.env.DATABASE_URL,"postgresql://postgres@127.0.0.1:54936/dvinte_story_grapple_qa");
assert(process.env.BETTER_AUTH_SECRET?.includes("story-grapple-qa"));
const {chromium}=require(process.env.PLAYWRIGHT_MODULE);
const {generateCharacter}=require("../lib/game/generate-character.ts");
const {db}=require("../lib/db/client.ts");
const schema=require("../lib/db/schema/index.ts");
const {eq}=require("drizzle-orm");
const store=require("../lib/server/campaign/store.ts");
const {applyAction,getLegalActions}=require("../lib/rules/combat/engine.ts");
const tag="fleshraker-leaping-pounce:trip",gripTag="fleshraker-leaping-pounce:grapple";
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader","--disable-background-timer-throttling"]});
const errors=[];
async function until(fn,label,timeout=90000){const deadline=Date.now()+timeout;while(Date.now()<deadline){const res=await fn();if(res)return res;await sleep(200);}throw Error("Timeout "+label);}
async function request(p,path,method="GET",data,expected=200){const r=await p.context.request.fetch(origin+path,{method,headers:{origin},...(data?{data}:{}),timeout:90000});assert.equal(r.status(),expected,path+" "+(await r.text()).slice(0,160));return r.json();}
async function person(width){const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage();page.setDefaultTimeout(90000);page.on("pageerror",e=>errors.push(e.message));await page.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());await page.addInitScript(()=>document.addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent="nextjs-portal{display:none!important}";document.head.append(s);}));const p={context,page};p.id=(await request(p,"/api/auth/sign-up/email","POST",{name:"Story QA",email:randomUUID()+"@example.invalid",password:randomUUID()+"QA!"})).user.id;return p;}
const raw=async(id)=>(await db.select({snapshot:schema.campaign.snapshot}).from(schema.campaign).where(eq(schema.campaign.id,id)))[0].snapshot;
const command=(id,sid,revision,p,command,key=randomUUID())=>store.executeCampaign(p.id,{campaignId:id,sessionId:sid,expectedRevision:revision,key,command});
try{
 for(const width of (process.env.QA_WIDTH?[Number(process.env.QA_WIDTH)]:[1280,390]))for(const outcome of (process.env.QA_OUTCOME?[process.env.QA_OUTCOME]:["hold","lease"])){
  console.log("Starting",width,outcome);const a=await person(width),b=await person(width===1280?390:1280);
  const build={...generateCharacter({classId:"druid",raceId:"human",level:8,seed:314}),id:"pc_"+randomUUID(),ownerId:a.id,name:"Summit QA"};
  await request(a,"/api/characters","POST",build);
  await request(a,"/api/companions","POST",{ownerContext:"character",ownerEntityId:build.id,name:"Dino QA",speciesId:"fleshraker"},201);
  const {id}=await request(a,"/api/coop","POST",{key:randomUUID(),title:"Story P1A QA",alias:"Summit",characterId:build.id,settings:{version:1,difficulty:"adventurer",startingLevel:8}});
  const path="/api/coop/"+id;
  const {requestId}=await request(b,path,"POST",{type:"request",alias:"Parceiro"});
  let state=await store.readCampaign(a.id,id);
  let receipt=await command(id,null,state.revision,a,{type:"invite",userId:b.id,requestId});
  const inviteId=(await store.myCampaigns(b.id)).find(e=>e.id===id).inviteId;
  receipt=await command(id,null,receipt.revision,b,{type:"accept",inviteId,classId:"fighter"});
  receipt=await command(id,null,receipt.revision,a,{type:"open"});const sid=receipt.sessionId;
  receipt=await command(id,sid,receipt.revision,b,{type:"join"});
  receipt=await command(id,sid,receipt.revision,a,{type:"roster",userIds:[a.id,b.id]});
  for(let i=0;i<2;i++)receipt=await command(id,sid,receipt.revision,a,{type:"advance"});
  receipt=await command(id,sid,receipt.revision,a,{type:"start"});
  let authority=await raw(id);
  assert(authority.progress.activeCombat.fleshrakerStoryTrip,"fresh official start must mark host");
  assert(!authority.progress.activeCombat.fleshrakerPounceGrapplePractice&&!authority.progress.activeCombat.fleshrakerPoisonPractice);
  // Resolve real initiative through ACL, then install only controlled
  // synthetic geometry and stats. The actual charge and P3 remain UI/server.
  for(let i=0;i<40;i++){
   const current=authority.progress.activeCombat;
   if(current.interactiveRolls.phase!=="initiative"&&current.interactiveRolls.pending.length===0)break;
   const req=current.interactiveRolls.pending[0],p=req.authorizedOwnerUserId===a.id?a:b;
   receipt=await command(id,sid,receipt.revision,p,{type:"act",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}});
   authority=await raw(id);
  }
  const ready=authority.progress.activeCombat;
  // Explicit synthetic opt-in on the disposable authority fixture ONLY.
  // There is deliberately no public store caller for P1B today.
  ready.fleshrakerPounceGrapplePractice=true;
  assert(ready.interactiveRolls.phase!=="initiative"&&ready.interactiveRolls.pending.length===0);
  const dino=ready.combatants.find(c=>c.companionMeta?.speciesId==="fleshraker"),target=ready.combatants.find(c=>c.team==="monsters");
  assert(dino.ownerId===a.id);
  ready.map={width:12,height:12,walls:[]};
  ready.combatants.forEach((c,i)=>{c.position={x:9,y:i+1};});
  dino.position={x:1,y:2};dino.bab=40;dino.abilities.str=50;dino.usedStandard=false;dino.usedMove=false;dino.usedFullRound=false;dino.hp=dino.maxHp;dino.conditions=[];
  target.name="Alvo QA";target.position={x:5,y:2};target.size="medium";target.hp=5000;target.maxHp=5000;target.abilities.str=2;target.abilities.dex=2;target.bab=outcome==="hold"?0:1000;target.poisonImmune=true;target.conditions=[];
  ready.turnIndex=ready.initiative.findIndex(i=>i.id===dino.id);ready.pendingAoo=undefined;ready.status="active";
  authority.progress.activeCombatVision=null;
  const action=getLegalActions(ready,dino.id).find(a=>a.type==="charge"&&a.targetId===target.id&&a.attackId==="tail");
  assert(action);
  const simulation=applyAction(ready,action,{nowMs:Date.now()});assert(simulation.interactiveRolls.pending.some(r=>r.continuation.sourceLabel===tag));
  await db.update(schema.campaign).set({snapshot:authority}).where(eq(schema.campaign.id,id));
  const load=p=>request(p,path);
  const initial=await load(a);assert(!initial.progress.activeCombat.fleshrakerStoryTrip);
  await a.page.goto(origin+"/lobby/campanhas/"+id,{waitUntil:"domcontentloaded"});await b.page.goto(origin+"/lobby/campanhas/"+id,{waitUntil:"domcontentloaded"});
  // Route from the real Story coop browser entry; current route may use
  // /lobby/campanhas/:id or /coop/:id (assert actual canvas before acting).
  await a.page.locator("canvas").first().waitFor();
  await b.page.locator("canvas").first().waitFor();
  // Real command under member ACL; target and choice were validated against
  // authority and its projected visible actions, not mutated after charge.
  await assert.rejects(()=>command(id,sid,initial.revision,b,{type:"act",action}),/denied/);
  await a.page.getByRole("button",{name:/^Atacar(?: A)?$/}).filter({visible:true}).first().click({timeout:120000});
  await a.page.locator(width===390?'[aria-label="Ações contextuais e alvos"]':'[aria-label="Alvos ao alcance"]').getByRole("button",{name:/^(?:Atacar: )?Alvo QA/}).click();
  const choice=a.page.getByRole("group",{name:"Escolher mordida ou cauda"});await choice.waitFor();await choice.getByRole("button",{name:/Cauda/}).first().click();
  authority=await until(async()=>{const s=await raw(id);return s.progress.activeCombat.interactiveRolls.pending.some(r=>r.continuation.sourceLabel===tag)?s:null},"actual UI Bote charge");
  receipt=await store.readCampaign(a.id,id);
  const req=authority.progress.activeCombat.interactiveRolls.pending.find(r=>r.continuation.sourceLabel===tag);assert(req&&req.actorId===dino.id);assert(authority.progress.activeCombat.actionLog.some(a=>a.type==="charge"&&a.actorId===dino.id&&a.targetId===target.id));
  const roll={type:"act",action:{type:"resolve-roll",actorId:dino.id,rollRequestId:req.id}};
  await assert.rejects(()=>command(id,sid,receipt.revision,b,roll),/denied/);
  const ownerCard=a.page.getByTestId("pending-roll-card-"+dino.id);
  await ownerCard.waitFor();
  await ownerCard.getByRole("button",{name:/Rolar d20/}).click();
  const afterTrip=await until(async()=>{const s=await raw(id);return s.progress.activeCombat.interactiveRolls.pending.some(r=>r.continuation.sourceLabel===gripTag)?s:null;},"actual P3 Grapple after trip");
  const nextReq=afterTrip.progress.activeCombat.interactiveRolls.pending.find(r=>r.continuation.sourceLabel===gripTag);console.log(width,outcome,"trip resolved, grapple pending");
  const hp=afterTrip.progress.activeCombat.combatants.find(c=>c.id===target.id).hp;
  assert.equal(afterTrip.progress.activeCombat.holds?.length??0,0);
  const currentRevision=(await store.readCampaign(a.id,id)).revision;
  await assert.rejects(()=>command(id,sid,currentRevision,b,{type:"act",action:{type:"resolve-roll",actorId:dino.id,rollRequestId:nextReq.id}}),/denied/);
  // Wait for SSE to update the replaced card, not just the shared actor id.
  const exactButton=a.page.getByTestId("roll-btn-"+nextReq.id);
  if(width===1280){await exactButton.click({timeout:10000});}
  else await a.page.reload({waitUntil:"domcontentloaded"});
  const settled=await until(async()=>{await load(a);const s=await raw(id);return s.progress.activeCombat.log.some(e=>e.tag==="fleshraker-pounce-private-grapple")?s:null},"P3 grapple settled");
  const c=settled.progress.activeCombat,t=c.combatants.find(u=>u.id===target.id),source=c.combatants.find(u=>u.id===dino.id);
  assert(t.conditions.includes("prone"));assert.equal(t.hp,hp);assert.deepEqual(t.position,source.position);
  assert.equal(c.interactiveRolls.recentResolved.find(r=>r.id===nextReq.id).resolutionSource,width===1280?"manual":"timeout");
  assert.equal(c.fleshrakerPounceGrappleLedger.receipts.length,1);
  for(const person of [a,b]){
   const visible=(await load(person)).progress.activeCombat;
   assert(!visible.fleshrakerPounceGrappleLedger&&!visible.fleshrakerStoryTrip&&!visible.fleshrakerPounceGrapplePractice);
   if(outcome==="hold"){assert(c.holds[0].pinned&&visible.holds[0].pinned);assert(!visible.fleshrakerOverlapView);}
   else{assert.equal(c.holds?.length??0,0);assert(!t.conditions.includes("grappled"));assert.equal(visible.fleshrakerOverlapView.length,1);assert.deepEqual(visible.fleshrakerOverlapView[0],{sourceId:dino.id,targetId:target.id,anchor:source.position,elevationFeet:0});}
  }
  await a.page.reload({waitUntil:"domcontentloaded"});await b.page.reload({waitUntil:"domcontentloaded"});
  const restored=await raw(id);assert.equal(restored.progress.activeCombat.log.filter(e=>e.tag==="fleshraker-pounce-private-grapple").length,1);
  console.log(width,outcome,"Story internal P1B ACL, actual P3",width===1280?"manual":"timeout","reload exactly once");
  await a.context.close();await b.context.close();
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
process.exit(0);
