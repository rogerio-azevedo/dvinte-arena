// Synthetic, disposable PostgreSQL browser QA. Two independent cookies, one real Arena page each.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
const require=createRequire(import.meta.url);
const origin="http://127.0.0.1:3487";
assert.equal(process.env.BETTER_AUTH_URL,origin);
assert.equal(process.env.DATABASE_URL,"postgresql://postgres@127.0.0.1:56487/p3_release_qa");
const {chromium}=require("playwright-core");
const {generateCharacter}=require("../lib/game/generate-character.ts");
const {combatantFromBuild}=require("../lib/game/build-character.ts");
const {startCombat}=require("../lib/rules/combat/engine.ts");
const {getSpell}=require("../lib/rules/spells/catalog.ts");
const {db}=require("../lib/db/client.ts");
const schema=require("../lib/db/schema/index.ts");
const arenaStore=require("../lib/server/arenas.ts");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader","--disable-background-timer-throttling"]});
const errors=[];
async function api(context,path,data){
 const r=await context.request.fetch(origin+path,{method:data?"POST":"GET",headers:{origin},...(data?{data}:{})});
 assert.equal(r.status(),200,path+" "+(await r.text()).slice(0,240));return r.json();
}
async function register(width,classId){
 const context=await browser.newContext({viewport:{width,height:844}});
 const page=await context.newPage();page.setDefaultTimeout(120000);page.on("pageerror",e=>errors.push(e.message));
 await page.addInitScript(()=>document.addEventListener("DOMContentLoaded",()=>{const style=document.createElement("style");style.textContent="nextjs-portal{display:none!important}";document.head.append(style);}));
 await page.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
 const user=(await api(context,"/api/auth/sign-up/email",{name:"P3 QA",email:randomUUID()+"@example.invalid",password:randomUUID()})).user;
 const build={...generateCharacter({classId,level:7,seed:951,name:classId==="wizard"?"Elara QA":"Bram QA"}),id:randomUUID(),ownerId:user.id};
 await api(context,"/api/characters",build);
 return {context,page,user,build};
}
try {
 const a=await register(1280,"wizard"),b=await register(390,"fighter");
 const caster=combatantFromBuild(a.build,{x:2,y:4});
 caster.casterLevel=15;caster.spells=[{...getSpell("fireball"),remaining:2}];caster.preparedEntries=undefined;
 caster.spellSlots=[{level:3,max:2,remaining:2}];
 const target=combatantFromBuild(b.build,{x:7,y:4});
 target.team="monsters";target.spellResistance=12;target.hp=90;target.maxHp=90;
 const lobbyId=randomUUID(),arenaId=randomUUID();
 await db.insert(schema.lobby).values({id:lobbyId,code:randomUUID().slice(0,7).toUpperCase(),hostId:a.user.id,status:"running",arenaId});
 await db.insert(schema.lobbyPlayer).values([a,b].map(p=>({lobbyId,userId:p.user.id,characterId:p.build.id,ready:true,lastSeenAt:new Date(),heroSourceKind:"account-character"})));
 const combat=startCombat({seed:9501,party:[caster],monsters:[target],map:{width:10,height:10,walls:[]},interactiveRolls:{enabled:true,defaultTimeoutMs:10000,nowMs:Date.now()}});
 // Set up only the initial fixture, prior to any live browser action.

 await arenaStore.createArena({id:arenaId,lobbyId,mode:"pvp",stage:1,seed:9501,title:"P3 Browser QA",builds:[a.build,b.build],combat},db);
 const fight="/api/arena/"+arenaId,action=fight+"/action";
 for(const r of combat.interactiveRolls.pending) await api((r.authorizedOwnerUserId===a.user.id?a:b).context,action,{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id});
 const initialized=await arenaStore.loadArena(arenaId);
 assert.equal(initialized.combat.interactiveRolls.phase,"combat");
 initialized.combat.turnIndex=initialized.combat.initiative.findIndex(i=>i.id===caster.id);
 assert(initialized.combat.turnIndex>=0);
 const saved=await arenaStore.saveArena(initialized);assert(saved.ok);
 await Promise.all([a,b].map(async p=>{
  const fetched=p.page.waitForResponse(r=>r.url()===origin+fight&&r.ok());
  await p.page.goto(origin+"/arena/"+arenaId,{waitUntil:"domcontentloaded"});await fetched;
  await p.page.locator("canvas").first().waitFor({state:"attached"});
  assert(await p.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }));
 // Cast over the real HTTP route under the first authenticated player's session.
 const beforeCast=await arenaStore.loadArena(arenaId);
 assert.equal(beforeCast.combat.initiative[beforeCast.combat.turnIndex].id,caster.id);
 const cast=await api(a.context,action,{type:"cast",actorId:caster.id,spellId:"fireball",targetId:target.id});
 const rm=cast.combat.interactiveRolls.pending.find(r=>r.kind==="spell-resistance");assert(rm);assert.equal(rm.dc,undefined);
 const rmButton=a.page.getByTestId("roll-btn-"+rm.id);
 await rmButton.waitFor();assert(!(await b.page.getByTestId("roll-btn-"+rm.id).isVisible()));
 await Promise.all([a.page.waitForResponse(r=>r.url()===origin+action&&r.ok()),rmButton.click()]);
 const bView=await api(b.context,fight);
 const save=bView.combat.interactiveRolls.pending.find(r=>r.kind==="save"&&r.actorId===target.id);assert(save);
 const saveButton=b.page.getByTestId("roll-btn-"+save.id);await saveButton.waitFor();
 await Promise.all([b.page.waitForResponse(r=>r.url()===origin+action&&r.ok()),saveButton.click()]);
 const deadline=Date.now()+8000;let final;
 do {await new Promise(r=>setTimeout(r,100));final=await arenaStore.loadArena(arenaId);} while(final.combat.interactiveRolls.pending.length&&Date.now()<deadline);
 assert.equal(final.combat.interactiveRolls.pending.length,0);
 assert(final.combat.combatants.find(c=>c.id===target.id).hp<90);
 assert.equal(final.combat.combatants.find(c=>c.id===caster.id).spells.find(s=>s.id==="fireball").remaining,1);
 const resolved=final.combat.interactiveRolls.recentResolved.filter(r=>[rm.id,save.id].includes(r.id));
 assert.equal(resolved.length,2);assert(resolved.every(r=>r.resolutionSource==="manual"));
 await b.page.reload({waitUntil:"domcontentloaded"});
 const after=await api(b.context,fight);assert(!after.combat.interactiveRolls.pending.length);
 if(process.env.QA) {
  await a.page.screenshot({path:process.env.QA+"/pvp-caster-1280.png",timeout:3000}).catch(()=>{});
  await b.page.screenshot({path:process.env.QA+"/pvp-target-390.png",timeout:3000}).catch(()=>{});
 }
 assert(await b.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert.deepEqual(errors,[]);
 console.log("PASS: dois browsers 1280/390, RM do conjurador e Reflexos do alvo clicados, consumo 1x, dano, reload sem pendência.");
} finally {await browser.close();}
