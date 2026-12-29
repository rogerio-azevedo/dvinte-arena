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
const {getLegalActions,previewMoveTo}=require("../lib/rules/combat/engine.ts");
const {createInitialSessionVisionState}=require("../lib/rules/vision.ts");
const tag="fleshraker-leaping-pounce:trip",gripTag="fleshraker-leaping-pounce:grapple";
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader","--disable-background-timer-throttling"]});
const errors=[];
async function until(fn,label,timeout=90000){const deadline=Date.now()+timeout;while(Date.now()<deadline){const res=await fn();if(res)return res;await sleep(200);}throw Error("Timeout "+label);}
async function request(p,path,method="GET",data,expected=200){const r=await p.context.request.fetch(origin+path,{method,headers:{origin},...(data?{data}:{}),timeout:90000});assert.equal(r.status(),expected,path+" "+(await r.text()).slice(0,160));return r.json();}
async function person(width){const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage();page.setDefaultTimeout(90000);page.on("pageerror",e=>errors.push(e.message));await page.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());await page.addInitScript(()=>document.addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent="nextjs-portal{display:none!important}";document.head.append(s);}));const p={context,page};p.id=(await request(p,"/api/auth/sign-up/email","POST",{name:"Story QA",email:randomUUID()+"@example.invalid",password:randomUUID()+"QA!"})).user.id;return p;}
const raw=async(id)=>(await db.select({snapshot:schema.campaign.snapshot}).from(schema.campaign).where(eq(schema.campaign.id,id)))[0].snapshot;
const command=(id,sid,revision,p,command,key=randomUUID())=>store.executeCampaign(p.id,{campaignId:id,sessionId:sid,expectedRevision:revision,key,command});
try{
 for(const width of (process.env.QA_WIDTH?[Number(process.env.QA_WIDTH)]:[1280,390])){
  console.log("Starting defender",width);const b=await person(width),a=await person(width===1280?390:1280);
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
  assert(authority.progress.activeCombat.fleshrakerPounceGrapplePractice&&!authority.progress.activeCombat.fleshrakerPoisonPractice&&!authority.progress.activeCombat.fleshrakerPinnedRakePractice);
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
  // Marker came only from the actual fresh principal Story entry.
  assert(ready.interactiveRolls.phase!=="initiative"&&ready.interactiveRolls.pending.length===0);
  const dino=ready.combatants.find(c=>c.companionMeta?.speciesId==="fleshraker"),victim=ready.combatants.find(c=>c.ownerId===b.id&&!c.companionMeta),lead=ready.combatants.find(c=>c.ownerId===a.id&&!c.companionMeta);
  assert(dino.ownerId===a.id&&victim&&lead);
  const source={...structuredClone(dino),id:"qa-npc-fleshraker",name:"Fleshraker QA",team:"monsters",kind:"monster",templateId:"fleshraker",ownerId:undefined,companionMeta:undefined};
  source.bab=40;source.abilities.str=50;source.feats=[...source.feats,"combat-reflexes"];source.usedStandard=source.usedMove=source.usedFullRound=false;source.conditions=[];
  ready.map={width:30,height:30,walls:[]};ready.combatants.forEach((c,i)=>{c.position={x:28,y:20+i};});
  ready.combatants.push(source);source.position={x:1,y:2};
  victim.position={x:5,y:2};victim.size="medium";victim.hp=5000;victim.maxHp=5000;victim.abilities.str=2;victim.abilities.dex=2;victim.bab=1000;victim.poisonImmune=true;victim.conditions=[];
  const l=ready.initiative.find(i=>i.id===lead.id),v=ready.initiative.find(i=>i.id===victim.id);
  ready.initiative=[l,{id:source.id,total:l.total-1,dex:10},v,...ready.initiative.filter(i=>i.id!==lead.id&&i.id!==victim.id)];ready.turnIndex=0;
  ready.status="active";ready.pendingAoo=undefined;
  authority.progress.activeCombatVision=createInitialSessionVisionState({enabled:true,mode:"individual",ambientLight:"bright"});
  await db.update(schema.campaign).set({snapshot:authority}).where(eq(schema.campaign.id,id));
  const load=p=>request(p,path);
  await a.page.goto(origin+"/lobby/campanhas/"+id,{waitUntil:"domcontentloaded"});await b.page.goto(origin+"/lobby/campanhas/"+id,{waitUntil:"domcontentloaded"});
  await a.page.locator("canvas").first().waitFor();await b.page.locator("canvas").first().waitFor();
  // Genuine owner turn ends; server AI chooses its own Bote attack.
  await a.page.getByRole("button",{name:/^Encerrar(?: turno)?$/}).filter({visible:true}).first().click({timeout:120000});
  const defense=await until(async()=>{const s=await raw(id);return s.progress.activeCombat.interactiveRolls.pending.some(r=>r.continuation.sourceLabel===tag)?s:null;},"NPC AI Bote defense");
  assert(defense.progress.activeCombat.actionLog.some(a=>a.type==="charge"&&a.actorId===source.id&&a.targetId===victim.id));
  const card=b.page.getByTestId("pending-roll-card-"+victim.id);
  await card.waitFor();await card.getByRole("button",{name:/Rolar d20/}).click();
  const afterTrip=await until(async()=>{const s=await raw(id);return s.progress.activeCombat.interactiveRolls.pending.some(r=>r.continuation.sourceLabel===gripTag)?s:null;},"NPC P3 grapple defense");
  const req=afterTrip.progress.activeCombat.interactiveRolls.pending.find(r=>r.continuation.sourceLabel===gripTag);console.log(width,"defense trip resolved, grapple pending");
  assert.equal(req.actorId,victim.id);
  const revision=(await store.readCampaign(b.id,id)).revision;
  await assert.rejects(()=>command(id,sid,revision,a,{type:"act",action:{type:"resolve-roll",actorId:victim.id,rollRequestId:req.id}}),/denied/);
  const exactButton=b.page.getByTestId("roll-btn-"+req.id);
  if(width===1280)await exactButton.click({timeout:10000});
  else await b.page.reload({waitUntil:"domcontentloaded"});
  const settled=await until(async()=>{await load(b);const s=await raw(id);const c=s.progress.activeCombat;return c.fleshrakerPounceGrappleLedger?.leases.length&&c.initiative[c.turnIndex]?.id===victim.id?s:null},"failed grasp and human turn");
  const c=settled.progress.activeCombat,lease=c.fleshrakerPounceGrappleLedger.leases[0],target=c.combatants.find(u=>u.id===victim.id);
  assert(target.conditions.includes("prone"));assert(!target.conditions.includes("grappled"));assert.equal(c.holds?.length??0,0);
  assert.equal(c.interactiveRolls.recentResolved.find(r=>r.id===req.id).resolutionSource,width===1280?"manual":"timeout");
  const visible=(await load(b)).progress.activeCombat;
  assert(visible.fleshrakerOverlapView?.length===1&&!visible.fleshrakerPounceGrappleLedger);
  await b.page.getByRole("button",{name:/^Levantar/}).filter({visible:true}).first().click({timeout:120000});
  const stood=await until(async()=>{const s=await raw(id);return !s.progress.activeCombat.combatants.find(u=>u.id===victim.id).conditions.includes("prone")?s:null;},"stand from real UI");
  assert(stood.progress.activeCombat.log.some(e=>e.type==="aoo"&&e.actorId===source.id&&e.targetId===victim.id));
  const stateNow=await load(b),projected=stateNow.progress.activeCombat,preview=previewMoveTo(projected,victim.id,lease.targetPreviousPosition);
  assert(preview.active.aooTriggers.some(t=>t.reactors.some(r=>r.id===source.id)));
  const move=getLegalActions(projected,victim.id).find(a=>a.type==="move"&&a.destination?.x===lease.targetPreviousPosition.x&&a.destination?.y===lease.targetPreviousPosition.y);
  assert(move);
  // Synthetic geometry-only perturbation: close the previously valid exit.
  // The observer and authoritative command must both reject that square;
  // no receipt, AoO, lease or position can change on the rejected request.
  const blocked=await raw(id),blockedCombat=blocked.progress.activeCombat,oldWalls=[...blockedCombat.map.walls];
  const exit=lease.targetPreviousPosition;
  blockedCombat.map.walls=[...oldWalls,`${exit.x},${exit.y}`];
  await db.update(schema.campaign).set({snapshot:blocked}).where(eq(schema.campaign.id,id));
  const blockedView=await load(b),beforeBlocked=await raw(id);
  assert(!getLegalActions(blockedView.progress.activeCombat,victim.id).some(a=>a.type==="move"&&a.destination?.x===exit.x&&a.destination?.y===exit.y));
  await assert.rejects(()=>command(id,sid,blockedView.revision,b,{type:"act",action:move}));
  const afterBlocked=await raw(id);
  assert.deepEqual(afterBlocked.progress.activeCombat.fleshrakerPounceGrappleLedger,beforeBlocked.progress.activeCombat.fleshrakerPounceGrappleLedger);
  assert.equal(afterBlocked.progress.activeCombat.log.length,beforeBlocked.progress.activeCombat.log.length);
  assert.deepEqual(afterBlocked.progress.activeCombat.combatants.find(u=>u.id===victim.id).position,beforeBlocked.progress.activeCombat.combatants.find(u=>u.id===victim.id).position);
  afterBlocked.progress.activeCombat.map.walls=oldWalls;
  await db.update(schema.campaign).set({snapshot:afterBlocked}).where(eq(schema.campaign.id,id));
  console.log(width,"blocked exit rejected without lease/AoO mutation; fixture opens exit");
  // Real visible legal move through Story authority under the same account;
  // exact destination click is covered by preview and adapter, not an
  // arbitrary synthetic mutation or an unverified canvas coordinate.
  await command(id,sid,(await load(b)).revision,b,{type:"act",action:move});
  const moved=await raw(id);
  assert.equal(moved.progress.activeCombat.fleshrakerPounceGrappleLedger.leases.length,0);
  assert.deepEqual(moved.progress.activeCombat.combatants.find(u=>u.id===victim.id).position,lease.targetPreviousPosition);
  assert.equal(moved.progress.activeCombat.log.filter(e=>e.type==="aoo"&&e.actorId===source.id&&e.targetId===victim.id).length,2);
  assert(!(await load(b)).progress.activeCombat.fleshrakerOverlapView);
  await a.page.reload({waitUntil:"domcontentloaded"});await b.page.reload({waitUntil:"domcontentloaded"});
  const restored=await raw(id);assert.equal(restored.progress.activeCombat.log.filter(e=>e.tag==="fleshraker-pounce-private-grapple").length,1);
  console.log(width,"Story principal NPC defense P3/stand UI/Fog legal exit + two AoO/reload");
  await a.context.close();await b.context.close();
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
process.exit(0);
