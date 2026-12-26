// Real 3×3 PvP completion in disposable mixed Sandbox; no forced terminal state.
// Six independent browser contexts in lobby, limit heavy 3D views after start.
// Actual HTTP commands issued under each synthetic account; SQL only reads state/official hashes.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
const require=createRequire(import.meta.url);
const origin="http://127.0.0.1:3482";
assert.equal(process.env.BETTER_AUTH_URL,origin);
assert.equal(new URL(process.env.DATABASE_URL).href,"postgresql://lobbyqa@127.0.0.1:56475/lobbyqa");
const {chromium}=require("playwright-core");
const {generateCharacter}=require("../lib/game/generate-character.ts");
const {currentActor,getLegalActions}=require("../lib/rules/combat/engine.ts");
const {chooseMonsterAction}=require("../lib/ai/tactics.ts");
const {db}=require("../lib/db/client.ts");
const schema=require("../lib/db/schema/index.ts");
const {eq,inArray}=require("drizzle-orm");
const store=require("../lib/server/gm-campaign/store.ts");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader","--disable-dev-shm-usage","--disable-background-timer-throttling","--disable-renderer-backgrounding"]});
const pages=[];
const errors=[];
const btn=(p,name)=>p.page.getByRole("button",{name,exact:typeof name==="string"}).first();
async function api(p,path,data,status=200){
  const r=await p.context.request.fetch(origin+path,{method:data?"POST":"GET",headers:{origin},...(data?{data}:{}),timeout:45_000});
  assert.equal(r.status(),status,path+" "+(await r.text()).slice(0,180));
  return r.json();
}
async function register(i){
  const context=await browser.newContext({viewport:{width:i===0?1280:390,height:900}});
  const page=await context.newPage();
  pages.push(page);
  page.setDefaultTimeout(120_000);
  page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(()=>document.addEventListener("DOMContentLoaded",()=>{
    const style=document.createElement("style");style.textContent="nextjs-portal{display:none!important}";document.head.append(style);
  }));
  await page.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
  const p={context,page,id:null,hero:null};
  const logged=await api(p,"/api/auth/sign-up/email",{name:"PvP QA "+i,email:randomUUID()+"@example.invalid",password:randomUUID()});
  p.id=logged.user.id;
  p.hero={...generateCharacter({classId:"fighter",raceId:"human",level:1,seed:i+31,name:"Herói PvP QA "+i}),id:"pc_"+randomUUID()};
  await api(p,"/api/characters",p.hero);
  return p;
}
async function until(fn,label,timeout=120000){
 const end=Date.now()+timeout;while(Date.now()<end){const result=await fn();if(result)return result;await delay(250);}throw new Error("Timeout: "+label);
}
async function shot(p,label){
  assert(await p.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label+" overflow");
  if(process.env.QA)await p.page.screenshot({path:process.env.QA+"/"+label+".png",fullPage:label.startsWith("lobby")});
}
async function clickAction(p,name,path){
  await p.page.bringToFront();
  const button=btn(p,name);
  await button.waitFor({timeout:25000});
  const [r]=await Promise.all([p.page.waitForResponse(r=>r.url()===origin+path&&r.request().method()==="POST",{timeout:25000}),button.click({timeout:20000})]);assert.equal(r.status(),200,await r.text());return r.json();
}
async function officialHash(characterIds,heroId,campaignId){
  const [chars,prog,hero,camp]=await Promise.all([
    db.select().from(schema.character).where(inArray(schema.character.id,characterIds)),
    db.select().from(schema.characterProgress).where(inArray(schema.characterProgress.characterId,characterIds)),
    db.select().from(schema.gmHero).where(eq(schema.gmHero.id,heroId)),
    db.select().from(schema.gmCampaign).where(eq(schema.gmCampaign.id,campaignId)),
  ]);
  return createHash("sha256").update(JSON.stringify({
    chars:chars.sort((a,b)=>a.id.localeCompare(b.id)),prog:prog.sort((a,b)=>a.id.localeCompare(b.id)),hero,camp
  })).digest("hex");
}
async function authoritative(arenaId){
 const [row]=await db.select().from(schema.arena).where(eq(schema.arena.id,arenaId));
 assert(row);return row;
}
try{
  // Use one Chromium process and separate cookies, with the 3D rendering limited later.
  const players=[];
  for(let i=0;i<6;i++)players.push(await register(i));
  const host=players[0],observer=players[1];
  const gmRes=await fetch(origin+"/api/auth/sign-up/email",{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify({name:"GM QA externo",email:randomUUID()+"@example.invalid",password:randomUUID()})});
  assert.equal(gmRes.status,200);const gmId=(await gmRes.json()).user.id;
  const camp=await store.createGmCampaign(gmId,{title:"Campanha Sandbox QA",description:"Privada sintética",privateNotes:"NOTA_MESTRE_NAO_EXPOSTA_"+randomUUID(),alias:"Mestre QA",settings:{version:1,showEnemyHpToPlayers:false,allowPlayerFreeRoll:true,defaultAiDifficulty:"adventurer"}});
  const inv=await store.createGmInvite(gmId,camp.id,{expiresInHours:24,maxUses:1});
  const accepted=await store.acceptGmInvite(host.id,"Host QA",inv.token,{alias:"Host QA",characterId:host.hero.id});
  const heroId=accepted.heroId;
  assert(heroId);
  const [campaignHero]=await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,heroId));
  assert(campaignHero);
  const beforeHash=await officialHash(players.map(p=>p.hero.id),heroId,camp.id);
  const playable=await api(host,"/api/arena/playable-heroes");
  assert.equal(playable.sandboxEnabled,true);
  assert(playable.campaignHeroes.some(h=>h.ref.heroId===heroId));
  assert(!JSON.stringify(playable).includes("NOTA_MESTRE_NAO_EXPOSTA"));
  assert.equal((await api(observer,"/api/arena/playable-heroes")).campaignHeroes.length,0);
  const room=await api(host,"/api/lobby",{name:"PvP Sandbox 3x3 QA"});
  const base="/api/lobby/"+room.id;
  const roomUrl=origin+"/lobby/"+room.code;
  // Open all six lobby pages. Join is through browser navigation.
  await Promise.all(players.map(p=>p.page.goto(roomUrl,{waitUntil:"domcontentloaded",timeout:150000})));
  await Promise.all(players.map(p=>p.page.getByText("Escolha seu personagem",{exact:true}).waitFor()));
  await until(async()=>(await api(host,base)).players.length===6,"six members");
  // Select account hero for five and campaign hero via UI for the host.
  await Promise.all(players.map((p,i)=>{
    const list=i===0?p.page.getByText("Personagens de campanha",{exact:true}).locator("..").locator(".."):p.page;
    const target=i===0?list.getByRole("button",{name:/Herói PvP QA 0/}).first():p.page.getByRole("button",{name:new RegExp("Herói PvP QA "+i)}).first();
    return target.click();
  }));
  const selected=await until(async()=>{
    const view=await api(host,base);
    return view.progressionPolicy==="sandbox"&&view.mixedSandbox&&view.players.every(p=>p.character)?view:null;
  },"mixed sandbox selection");
  assert.equal(selected.yourHeroRef.kind,"campaign-hero");
  await api(observer,base+"/character",{heroRef:{kind:"campaign-hero",campaignId:camp.id,heroId}},404);
  await clickAction(host,"Ativar PvP",base+"/pvp");
  const teams=(await clickAction(host,"Sortear por nível",base+"/pvp")).pvpTeams;
  assert.equal(Object.values(teams).filter(x=>x==="azul").length,3);
  assert.equal(Object.values(teams).filter(x=>x==="vermelho").length,3);
  await shot(host,"lobby-3v3-desktop");
  const mobile=players.find(p=>p!==host&&teams[p.id]!==teams[host.id]);
  await shot(mobile,"lobby-3v3-mobile");
  await api(observer,base+"/start",{},403);
  await Promise.all(players.map(p=>clickAction(p,"Estou pronto",base+"/ready")));
  await until(async()=>(await api(host,base)).readyIds.length===6,"all six ready");
  const running=await clickAction(host,"Começar arena",base+"/start");
  const arenaId=running.arenaId, fight="/api/arena/"+arenaId,arenaUrl=origin+"/arena/"+arenaId;
  assert(arenaId);
  // Prevent loading unnecessary 3D resources on all six tabs at once:
  // observe URL commit in each, keep host + actual first actor + opposite mobile.
  await Promise.all(players.map(p=>p.page.waitForURL(arenaUrl,{waitUntil:"commit",timeout:120000})));
  const first=(await authoritative(arenaId)).combat;
  assert.equal(first.combatants.length,6);
  assert.equal(first.combatants.filter(c=>c.team==="party").length,3);
  assert.equal(first.combatants.filter(c=>c.team==="monsters").length,3);
  const firstActor=currentActor(first);
  const firstOwner=players.find(p=>p.id===firstActor.ownerId);
  assert(firstOwner);
  const keep=new Set([host,mobile,firstOwner]);
  for(const p of players)if(!keep.has(p))await p.page.close();
  const state=await api(host,fight);
  assert.equal(state.mode,"pvp");assert.equal(state.progressionPolicy,"sandbox");
  assert.equal(state.builds.length,6);
  assert(state.builds.every(b=>b.id.startsWith("sbx_")));
  assert.notEqual(state.builds.find(b=>b.ownerId===host.id).id,heroId);
  for(const p of [host,mobile]){
    const v=await api(p,fight);
    const side=v.combat.combatants.find(c=>c.ownerId===p.id).team;
    assert(v.combat.combatants.filter(c=>c.team!==side).every(c=>c.maxHp===1));
  }
  const wrong=players.find(p=>p.id!==firstOwner.id);
  await api(wrong,fight+"/action",{type:"end-turn",actorId:firstActor.id},403);
  // First player's actual click in game UI.
  await firstOwner.page.bringToFront();
  await btn(firstOwner,/^Encerrar( turno)?$/).waitFor({timeout:25000});
  await shot(firstOwner,"arena-first-before");
  const result=await clickAction(firstOwner,/^Encerrar( turno)?$/,fight+"/action");
  await shot(firstOwner,"arena-first-turn");
  console.log("First actual player turn sent via UI.");
  assert(result.version>state.version);
  console.log("Six browsers joined, chose mixed heroes, balanced 3×3 and ready/start via UI; first actual player turn accepted, enemy HP redacted.");
  // Release remaining heavy 3D tabs except host and opposite mobile while QA client
  // plays all subsequent legal turns under each actual authenticated account.
  if(firstOwner!==host&&firstOwner!==mobile)await firstOwner.page.close();
  let actions=0;
  for(;actions<450;actions++){
    const row=await authoritative(arenaId),combat=row.combat;
    if(combat.status!=="active")break;
    const actor=combat.pendingAoo?combat.combatants.find(c=>c.id===combat.pendingAoo.reactorId):currentActor(combat);
    const owner=players.find(p=>p.id===actor.ownerId);
    assert(owner);
    let action=combat.pendingAoo?{type:"aoo",actorId:actor.id}:chooseMonsterAction(combat);
    if(combat.pendingAoo&&!getLegalActions(combat,actor.id).some(a=>a.type==="aoo"))action={type:"decline-aoo",actorId:actor.id};
    await api(owner,fight+"/action",action);
    if(actions%20===0)console.log("Legal PvP actions",actions+1,"round",combat.round);
  }
  const completed=await authoritative(arenaId);
  assert(actions<450,"combat did not finish in bounded legal turns");
  assert(["party_won","party_lost"].includes(completed.combat.status));
  assert.equal(completed.status,completed.combat.status);
  assert.equal(completed.reward,null);
  await api(host,fight+"/reward",{},409);
  await api(host,fight+"/next",{},409);
  await api(host,fight+"/equipment",{action:"equip",itemId:"dagger"},409);
  await api(host,fight+"/trade",{action:"open",partnerUserId:observer.id},409);
  await api(host,"/api/characters",state.builds.find(b=>b.ownerId===host.id),403);
  assert.equal(await officialHash(players.map(p=>p.hero.id),heroId,camp.id),beforeHash);
  console.log("Natural terminal PvP:",completed.combat.status,"round",completed.combat.round,"actions",actions+1,"official hash",beforeHash);
  // Refresh terminal state for both viewers to skip any backlog of old animation.
  await Promise.all([host,mobile].map(p=>p.page.reload({waitUntil:"domcontentloaded",timeout:120000})));
  await Promise.all([host,mobile].map(p=>p.page.getByText("PvP não concede XP, ouro ou itens.",{exact:true}).waitFor()));
  await shot(host,"pvp-vitoria-desktop");
  await shot(mobile,"pvp-vitoria-mobile");
  await api(observer,base+"/rematch",{},403);
  await clickAction(host,"Abrir revanche na mesma sala",base+"/rematch");
  await host.page.waitForURL(roomUrl,{timeout:120000});
  const after=await api(host,base);
  assert.equal(after.code,room.code);
  assert.equal(after.status,"open");
  assert.equal(after.playerIds.length,6);
  assert.equal(after.arenaId,undefined);
  assert.deepEqual(after.pvpTeams,teams);
  assert.deepEqual(after.readyIds,[]);
  assert.equal(await officialHash(players.map(p=>p.hero.id),heroId,camp.id),beforeHash);
  assert.deepEqual(errors,[]);
  console.log("PASS 3×3 mixed Sandbox victory, no XP/items/global writes, PvP ACL, host-only rematch UI, all six slots/team selections preserved, no pageerrors.");
} catch(e) {
  if(process.env.QA)for(const[i,p]of pages.entries())if(!p.isClosed())await p.screenshot({path:process.env.QA+"/failure-"+i+".png"}).catch(()=>{});
  console.error(e.name,e.message);
  process.exitCode=1;
} finally { await browser.close(); }
process.exit(process.exitCode??0);
