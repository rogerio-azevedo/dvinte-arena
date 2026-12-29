// Loopback-only Chrome QA through newly created real Sandbox PvE lobbies.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createRequire} from "node:module";
import {readFileSync,writeFileSync} from "node:fs";
import {setTimeout as sleep} from "node:timers/promises";
const require=createRequire(import.meta.url);
const dbUrl=new URL(process.env.DATABASE_URL??"");assert.equal(dbUrl.hostname,"127.0.0.1");assert.equal(dbUrl.pathname,"/dvinte_throwing_qa");
const authUrl=new URL(process.env.BETTER_AUTH_URL??"");assert.equal(authUrl.hostname,"127.0.0.1");assert.equal(authUrl.protocol,"http:");
assert.ok(process.env.BETTER_AUTH_SECRET?.includes("throwing-synthetic"));
const origin=authUrl.origin,file=process.env.THROWING_QA_FIXTURE,width=Number(process.env.THROWING_QA_WIDTH);
assert(file?.startsWith("/tmp/")&&file.endsWith(".json")&&!file.includes(".."));assert([1280,390].includes(width));assert(["seed","browser"].includes(process.argv[2]));
const {db}=require("../lib/db/client.ts"),schema=require("../lib/db/schema/index.ts"),{eq}=require("drizzle-orm");
const arenas=require("../lib/server/arenas.ts");
if(process.argv[2]==="seed"){
 const {auth}=require("../lib/auth.ts"),{generateCharacter}=require("../lib/game/generate-character.ts"),{applyEconomyCommand}=require("../lib/server/economy.ts"),{equipItemByInstance}=require("../lib/game/inventory.ts"),gmStore=require("../lib/server/gm-campaign/store.ts"),lobbies=require("../lib/server/lobbies.ts");
 const {createInteractiveRollsState}=require("../lib/rules/interactive-rolls/core.ts");
 const {getLegalActions}=require("../lib/rules/combat/engine.ts");
 async function create(name){const email=randomUUID()+"@example.invalid",password=randomUUID()+"QA!";const {user}=await auth.api.signUpEmail({body:{name,email,password}});return {id:user.id,email,password};}
 const gm=await create("GM QA"),owner=await create("Titular QA"),other=await create("Aliado QA");
 const campaign=await gmStore.createGmCampaign(gm.id,{title:"Arena V12 QA",description:"Synthetic",alias:"GM",settings:{version:1,showEnemyHpToPlayers:false,allowPlayerFreeRoll:true,defaultAiDifficulty:"adventurer"}});
 await db.insert(schema.gmMember).values({campaignId:campaign.id,userId:owner.id,role:"player",status:"active",alias:"Titular"});
 const heroId=randomUUID(),base={...generateCharacter({classId:"fighter",level:5,seed:44,raceId:"human"}),id:heroId,ownerId:owner.id,name:"Titular QA",goldCp:20_000_000,feats:[],gear:{},shieldId:null,secondaryWeaponId:null,tokenId:"solar-fighter-m"};
 const returning=width===1280,bought=applyEconomyCommand(base,{action:"compose-buy",baseId:"longsword",masterwork:true,enhancement:1,specialAbilityIds:returning?["ability-weap-throwing","ability-weap-returning"]:["ability-weap-throwing"]});
 assert(bought.ok);const equipped=equipItemByInstance(bought.build,{slot:"weapon",instanceId:bought.ledgerEntry.instanceId});assert(equipped.ok);
 const hero=equipped.build;
 await db.insert(schema.gmHero).values({id:heroId,campaignId:campaign.id,ownerId:owner.id,name:hero.name,classId:hero.classId,level:hero.level,build:hero,vitals:{currentHp:30,conditions:[],updatedAt:new Date().toISOString()}});
 const ally={...generateCharacter({classId:"fighter",level:5,seed:45,raceId:"human"}),id:"pc_"+randomUUID(),ownerId:other.id,name:"Aliado QA",tokenId:"solar-fighter-m"};
 await db.insert(schema.character).values({id:ally.id,ownerId:other.id,name:ally.name,classId:ally.classId,raceId:ally.raceId,level:ally.level,xp:ally.xp,build:ally});
 const room=await lobbies.createLobby(owner.id,{name:"V12 QA"});await lobbies.enterRoom(other.id,{code:room.code});
 await lobbies.changeRoom(owner.id,room.id,"character",{heroRef:{kind:"campaign-hero",campaignId:campaign.id,heroId}});
 await lobbies.changeRoom(other.id,room.id,"character",{heroRef:{kind:"account-character",characterId:ally.id}});
 await lobbies.changeRoom(owner.id,room.id,"ready");await lobbies.changeRoom(other.id,room.id,"ready");const started=await lobbies.changeRoom(owner.id,room.id,"start");
 const id=started.arenaId;assert(id);
 const r=await arenas.loadArena(id);assert.equal(r.progressionPolicy,"sandbox");assert.equal(r.combat.weaponThrowingArena.arenaId,id);
 const p=r.participants.find(p=>p.userId===owner.id),actorId=p.instanceId,allyId=r.participants.find(p=>p.userId===other.id).instanceId;
 const instance=p.buildSnapshot.inventoryInstances.find(i=>i.boundSlot==="weapon").instanceId;assert.notEqual(instance,bought.ledgerEntry.instanceId);
 // Synthetic setup of initiative, map, HP/geometry only. No custody state is
 // fabricated; real lobby supplied its host witness and item certificates.
 const c=r.combat;c.interactiveRolls=createInteractiveRollsState({enabled:true,timerMode:"narrative-no-deadline",encounterId:id},"combat");
 c.initiative=[...c.combatants].sort((x,y)=>(x.id===actorId?-1:y.id===actorId?1:x.id===allyId?-1:y.id===allyId?1:0)).map((x,i)=>({id:x.id,total:20-i,dex:x.abilities.dex}));c.turnIndex=0;c.map={width:16,height:12,walls:[]};
 const a=c.combatants.find(x=>x.id===actorId);a.position={x:2,y:2};a.usedStandard=a.usedMove=a.usedFullRound=false;
 c.combatants.find(x=>x.id===allyId).position={x:2,y:8};
 const enemies=c.combatants.filter(x=>x.team==="monsters"),target=enemies[0];target.name="Orc Arremesso QA";target.position={x:returning?7:3,y:2};target.hp=target.maxHp=10000;target.attacks=[];target.aooRemaining=0;
 for(const m of enemies.slice(1)){m.hp=-10;m.attacks=[];}
 assert(getLegalActions(c,actorId).some(x=>x.type==="throw-weapon"&&x.targetId===target.id));
 assert((await arenas.saveArena(r)).ok);
 writeFileSync(file,JSON.stringify({width,id,owner,other,actorId,allyId,heroId,characterId:ally.id,instance,weaponId:a.weaponItemId,returning}),{mode:0o600,flag:"wx"});
 console.log("Synthetic real lobby",width,"ready.");process.exit(0);
}
const f=JSON.parse(readFileSync(file,"utf8"));assert.equal(f.width,width);assert([f.owner,f.other].every(a=>a.email.endsWith("@example.invalid")));
const {chromium}=require("playwright-core"),browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader","--disable-background-timer-throttling"]});
const errors=[],path="/api/arena/"+f.id;
const readRows=async()=>({hero:await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,f.heroId)),character:await db.select().from(schema.character).where(eq(schema.character.id,f.characterId))});
async function json(page,path,method="GET",data){const r=await page.request.fetch(origin+path,{method,headers:{origin},...(data?{data}:{}),timeout:60000});assert.equal(r.status(),200,await r.text());return r.json();}
async function until(fn,label){for(let i=0;i<300;i++){const x=await fn();if(x)return x;await sleep(200);}throw Error("Timeout "+label);}
const unit=s=>s.combatants.find(x=>x.id===f.actorId),button=(page,name)=>page.getByRole("button",{name}).filter({visible:true}).first(),read=async page=>(await json(page,path)).combat;
let owner,other;
try{
 const before=await readRows();
 async function account(a){const ctx=await browser.newContext({viewport:{width,height:900}}),page=await ctx.newPage();page.setDefaultTimeout(60000);page.on("pageerror",e=>errors.push(e.message));await page.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());await page.addInitScript(()=>document.addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent="nextjs-portal{display:none!important}";document.head.append(s);}));await json(page,"/api/auth/sign-in/email","POST",{email:a.email,password:a.password});await page.goto(origin+"/arena/"+f.id,{waitUntil:"domcontentloaded",timeout:120000});return page;}
 owner=await account(f.owner);other=await account(f.other);
 await button(owner,/^Armas$/).click();await button(owner,/^Arremessar em Orc Arremesso QA/).click();
 let thrown=await until(async()=>{const s=await read(owner);return unit(s)?.weaponInFlight||unit(s)?.droppedWeapons?.some(w=>w.throwingInstanceId===f.instance)?s:null},"actual throw");
 assert.equal(unit(thrown).weaponItemId,"unarmed-strike");assert.equal(unit(thrown).usedStandard,true);assert.equal(thrown.log.filter(e=>e.tag==="equipment-v12-throw").length,1);
 assert.equal(unit(await read(other)).weaponInFlight,undefined);assert(!unit(await read(other)).droppedWeapons?.some(w=>w.throwingInstanceId===f.instance));
 await owner.reload({waitUntil:"domcontentloaded"});thrown=await read(owner);assert.equal(unit(thrown).weaponInFlight?.instanceId??unit(thrown).droppedWeapons?.[0]?.throwingInstanceId,f.instance);
 if(f.returning){
  await button(owner,/^Encerrar(?: turno)?$/i).click();
  const next=await until(async()=>{const s=await read(other);return s.initiative[s.turnIndex]?.id===f.allyId||s.initiative[s.turnIndex]?.id===f.actorId?s:null},"turn progression");
  if(next.initiative[next.turnIndex]?.id===f.allyId){await other.reload({waitUntil:"domcontentloaded"});await button(other,/^Encerrar(?: turno)?$/i).click();}
 }else{
  await button(owner,/^Armas$/).click();await button(owner,/pegar .* ·/i).click();
 }
 const returned=await until(async()=>{const s=await read(owner);return unit(s)?.weaponItemId===f.weaponId&&!unit(s)?.weaponInFlight?s:null},"catch or pickup");
 assert.equal(unit(returned).attacks[0].equipmentWeaponV12.instanceId,f.instance);assert(!unit(returned).droppedWeapons?.some(w=>w.throwingInstanceId===f.instance));assert.deepEqual(await readRows(),before);
 for(const page of [owner,other])assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 assert.deepEqual(errors,[]);console.log("PASS",width,f.returning?"Returning automatic next own turn":"Throwing explicit pickup", "real UI/ACL projection/reload/isolated sheets");
}catch(e){for(const page of [owner,other].filter(Boolean))console.log("UI (synthetic):",(await page.locator("body").innerText()).slice(-1300));throw e;}
finally{await browser.close();}
process.exit(0);
