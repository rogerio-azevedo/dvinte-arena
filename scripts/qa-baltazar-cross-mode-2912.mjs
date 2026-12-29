// Synthetic owner-path browser acceptance; no real characters or external network.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
const require=createRequire(import.meta.url);
const dbUrl=new URL(process.env.DATABASE_URL??"");
assert.equal(dbUrl.hostname,"127.0.0.1");assert.equal(dbUrl.pathname,"/dvinte_baltazar_cross_qa");
const originUrl=new URL(process.env.BETTER_AUTH_URL??"");
assert.equal(originUrl.hostname,"127.0.0.1");assert.equal(originUrl.protocol,"http:");
assert.ok(process.env.BETTER_AUTH_SECRET?.includes("baltazar-cross-synthetic"));
assert.equal(process.env.GM_CAMPAIGN_ENABLED,"true");
const origin=originUrl.origin,file=process.env.BALTAZAR_CROSS_FIXTURE;
assert(file?.startsWith("/tmp/")&&file.endsWith(".json")&&!file.includes(".."));
const mode=process.argv[2];assert(["seed","browser"].includes(mode));
const {db}=require("../lib/db/client.ts"),schema=require("../lib/db/schema/index.ts");
const {eq}=require("drizzle-orm");
const {CAMPAIGN_STORAGE_KEY}=require("../lib/campaign/types.ts");
const cases=["glaive","see","flight"];
const modes=["arena","story","mesa"];
const widths=[1280,390];
const chosenInvocations=["eldritch-glaive","eldritch-spear","see-the-unseen","brimstone-blast","hellrime-blast","fell-flight","vitriolic-blast"];
function unit(c,id){return c.combatants.find(a=>a.id===id);}
if(mode==="seed"){
 const {auth}=require("../lib/auth.ts"),store=require("../lib/server/gm-campaign/store.ts");
 const {generateCharacter}=require("../lib/game/generate-character.ts");
 const {compileAndValidateCharacterBlueprint}=require("../lib/server/gm-copilot/character-build.ts");
 const {buildBaltazarCandidateExecutableBlueprint}=require("../lib/game/baltazar-legacy.ts");
 const {startPvpCombatWithCompanions}=require("../lib/game/pvp.ts");
 const {createInitialCampaignSave,startChapterCombat}=require("../lib/campaign/storage.ts");
 const {DEFAULT_GM_CAMPAIGN_SETTINGS}=require("../lib/game/gm-campaign/types.ts");
 const {applyAction,getLegalActions}=require("../lib/rules/combat/engine.ts");
 const {build} = compileAndValidateCharacterBlueprint(buildBaltazarCandidateExecutableBlueprint({bindNaberius:false,ectoplasmicSkinAsfAppliesToWarlock:true}),{seed:2701,allowLegacyImport:true,legacyImportActor:{userId:"synthetic",campaignId:"synthetic"}});
 assert(build);assert.deepEqual(build.warlockInvocations,chosenInvocations);
 const fixtures=[];
 const create=async(name)=>{const email=randomUUID()+"@example.invalid",password=randomUUID()+"QA!";const {user}=await auth.api.signUpEmail({body:{name,email,password}});return {id:user.id,email,password};};
 const char=async(b)=>db.insert(schema.character).values({id:b.id,ownerId:b.ownerId,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b});
 for(const host of modes)for(const width of widths)for(const scenario of cases){
  const owner=await create("Bruxo QA"),o={...structuredClone(build),id:"pc_"+randomUUID(),ownerId:owner.id,name:"Bruxo QA"};
  // Every fixture has a separate owned account character and fight snapshot.
  await char(o);
  let f={host,width,scenario,owner,originalCharacterId:o.id,actorId:o.id,foeId:null,save:null,campaignId:null,sessionId:null,arenaId:null,gm:null};
  let combat,save,rowData,row,other;
  if(host==="story"){
   save=startChapterCombat(createInitialCampaignSave([o],new Date().toISOString()));
   combat=save.activeCombat;assert(combat);f.foeId=combat.combatants.find(c=>c.team==="monsters").id;
  }else if(host==="arena"){
   const opponent=await create("Oponente QA");
   other={...generateCharacter({classId:"fighter",level:13,seed:801,raceId:"human"}),id:"pc_"+randomUUID(),ownerId:opponent.id,name:"Alvo sintético"};
   await char(other);f.foeId=other.id;
   combat=startPvpCombatWithCompanions([o,other],{[owner.id]:"azul",[opponent.id]:"vermelho"},7001).combat;
   f.arenaId="arena_"+randomUUID();
   f.opponent=opponent;
  }else{
   const gm=await create("GM QA");f.gm=gm;
   const campaign=await store.createGmCampaign(gm.id,{title:"Invocações QA",description:"Synthetic",alias:"GM",settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:"off",enforceIlluminationConcealment:false}});
   await store.updateGmCampaign(gm.id,campaign.id,{status:"active"});
   const invite=await store.createGmInvite(gm.id,campaign.id,{expiresInHours:24,maxUses:1});
   f.actorId=(await store.acceptGmInvite(owner.id,"Bruxo",invite.token,{alias:"Bruxo",characterId:o.id})).heroId;assert(f.actorId);
   f.foeId="baltazar-qa-target";
   const mapRef={kind:"blank",mode:"grid",width:14,height:10};
   const draft=await store.saveGmEncounterDraft(gm.id,campaign.id,{schemaVersion:1,title:"Invocações QA",objective:"QA",publicDescription:"QA",mapPresetId:"blank:grid",mapRef,aiDifficulty:"adventurer",
       partySpawns:[{x:3,y:4}],units:[{unitId:f.foeId,label:"Alvo sintético",source:{kind:"srd",templateId:"wolf"},team:"monsters",position:{x:5,y:4},control:"manual"}]});
   const pub=await store.publishGmEncounter(gm.id,campaign.id,draft.id),sess=await store.openGmSession(gm.id,campaign.id,{mapPresetId:"camp-night"});
   f.campaignId=campaign.id;f.sessionId=sess.sessionId;
   const snap=()=>store.readGmSessionSnapshot(gm.id,campaign.id,sess.sessionId);
   const cmd=async(uid,command)=>store.executeGmSessionCommand(uid,campaign.id,sess.sessionId,{expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
   await cmd(gm.id,{type:"scene_set_map",mapRef});await cmd(gm.id,{type:"scene_move_hero",heroId:f.actorId,position:{x:3,y:4}});
   await cmd(gm.id,{type:"start_encounter",revisionId:pub.revisionId,seed:7001,fromCurrentScene:true});
   for(const r of (await snap()).encounter.combat.interactiveRolls?.pending??[])await cmd(r.authorizedOwnerUserId??gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id}});
   row=(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.sessionId,sess.sessionId)))[0];rowData=structuredClone(row.data);combat=rowData.combat;
  }
  const a=unit(combat,f.actorId),foe=unit(combat,f.foeId);assert(a&&foe);assert.deepEqual(a.warlockInvocations,chosenInvocations);
  combat.combatants=[a,foe];combat.initiative=combat.initiative.filter(i=>[a.id,foe.id].includes(i.id));combat.turnIndex=combat.initiative.findIndex(i=>i.id===a.id);
  combat.map={...combat.map,width:14,height:10,walls:[]};a.position={x:3,y:4};a.usedStandard=a.usedMove=a.usedFullRound=false;
  foe.position={x:scenario==="flight"?9:5,y:4};foe.hp=foe.maxHp=1000;foe.name="Alvo sintético";foe.attacks=[];foe.speed=0;foe.aooRemaining=0;
  if(scenario==="see")foe.activeEffects=[{id:"qa-hidden",effectSpecId:"spell:invisibility",appliedRound:1,remainingRounds:30,conditions:[]}];
  const effectSpec=scenario==="see"?"invocation:see-the-unseen":"invocation:fell-flight";
  let chosen;
  for(let n=1;n<1500;n++){
   combat.rngState=n*9973;
   const legal=getLegalActions(combat,a.id);
   const action=scenario==="glaive"?legal.find(x=>x.type==="eldritch-glaive"&&x.hellfire&&x.essenceId==="vitriolic-blast"&&!x.defensive&&x.targetId===foe.id):legal.find(x=>x.type==="warlock-invocation"&&x.abilityId===effectSpec.slice(11)&&!x.defensive);
   assert(action,host+" "+scenario);
   const tested=applyAction(structuredClone(combat),action);
   if(scenario==="glaive" ? tested.log.some(e=>e.type==="hit"&&e.actorId===a.id) : unit(tested,a.id).activeEffects?.some(e=>e.effectSpecId===effectSpec)){chosen=combat.rngState;break;}
  }
  assert(chosen,host+" "+scenario);combat.rngState=chosen;
  if(host==="story"){
   f.save=save; f.saveKey=CAMPAIGN_STORAGE_KEY+":slot:"+randomUUID()+":InvocacoesQA";
  }else if(host==="arena"){
   await db.insert(schema.arena).values({id:f.arenaId,mode:"pvp",stage:1,seed:7001,title:"Invocações QA",combat,actionLog:[],status:"active"});
   await db.insert(schema.arenaParticipant).values([o,other].map(b=>({arenaId:f.arenaId,userId:b.ownerId,characterId:b.id,instanceId:b.id,sourceKind:"account-character",sourceCharacterId:b.id,initialBuildSnapshot:b,buildSnapshot:b})));
  }else await db.update(schema.gmEncounterRun).set({data:rowData}).where(eq(schema.gmEncounterRun.id,row.id));
  fixtures.push(f);
 }
 writeFileSync(file,JSON.stringify(fixtures),{mode:0o600,flag:"wx"});console.log("Seeded 18 isolated synthetic host fixtures");process.exit(0);
}
const fixtures=JSON.parse(readFileSync(file,"utf8"));
assert.equal(fixtures.length,18);assert(fixtures.every(f=>f.owner.email.endsWith("@example.invalid")));
const {chromium}=require("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader","--disable-background-timer-throttling"]});
const errors=[];
async function until(fn,label,timeout=90000){const end=Date.now()+timeout;while(Date.now()<end){const x=await fn();if(x)return x;await sleep(150);}throw Error("Timeout "+label);}
async function json(page,path,method="GET",data){const res=await page.request.fetch(origin+path,{method,headers:{origin},...(data?{data}:{}),timeout:60000});assert.equal(res.status(),200,path+" "+(await res.text()).slice(0,200));return res.json();}
try{
 for(const f of fixtures){
  const ctx=await browser.newContext({viewport:{width:f.width,height:900}});
  try{
   const page=await ctx.newPage();page.setDefaultTimeout(90000);page.on("pageerror",e=>errors.push(e.message));
   await page.addInitScript(()=>document.addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent="nextjs-portal{display:none!important}";document.head.append(s);}));
   await page.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
   await json(page,"/api/auth/sign-in/email","POST",{email:f.owner.email,password:f.owner.password});
   const before=await json(page,"/api/characters");
   let path,read;
   if(f.host==="story"){
    path="/campaign";
    await page.addInitScript(({key,save})=>{if(location.pathname==="/campaign"&&!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(save));},{key:f.saveKey,save:f.save});
    read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)||"null")?.activeCombat,f.saveKey);
   }else if(f.host==="mesa"){
    path="/mesa/"+f.campaignId+"/sessao/"+f.sessionId;
    read=async()=> (await json(page,"/api/mesa/"+f.campaignId+"/sessoes/"+f.sessionId+"/snapshot")).encounter.combat;
   }else{
    path="/arena/"+f.arenaId;
    // Fixture creation preceded the build, so do not count preparation time as
    // player idleness. Set the clock of this isolated initial fixture only.
    await db.update(schema.arena).set({updatedAt:new Date()}).where(eq(schema.arena.id,f.arenaId));
    read=async()=> (await json(page,"/api/arena/"+f.arenaId)).combat;
   }
   const button=name=>page.getByRole("button",{name}).filter({visible:true}).first();
   await page.goto(origin+path,{waitUntil:"domcontentloaded",timeout:120000});
   if(f.host==="story")await button(/Continuar InvocacoesQA/).click();
   await button(/^Invocações · Rajada 6d6$/).click();
   for(const name of [/^Rajada Vitriólica$/,/^Rajada de Enxofre$/,/^Rajada de Geada Infernal$/,/^Lança Mística/,/Ver o Invisível/,/Voo Sinistro/])await button(name).waitFor();
   await page.getByText(/Glaive Mística \(rodada completa/).waitFor();
   await page.getByText(/Infusão Infernal · Arbitragem do Mestre/).waitFor();
   await button(/Resiliência Infernal/).waitFor();await button(/Escudo Infernal \(Desarmado\)/).waitFor();
   if(f.scenario==="glaive"){
    await button(/^Rajada Vitriólica$/).click();
    await button(/^Fogo Infernal \(\+6d6/).click();
    await button(/^Glaive Infernal → Alvo sintético/).click();
    const c=await until(async()=>{const s=await read();return unit(s,f.actorId)?.usedFullRound?s:null},"Glaive "+f.host+" "+f.width);
    const a=unit(c,f.actorId);assert.equal(a.abilityDamage?.con,1);assert.equal(a.eldritchGlaiveActive?.reachFeet,10);
    assert.equal(a.eldritchGlaiveActive?.essenceId,"vitriolic-blast");
   }else{
    assert.equal(await page.getByRole("button",{name:/^Glaive Mística →/}).count(),0);
    await page.getByText(/Requer inimigo percebido a até 3 m/).waitFor();
    if(f.scenario==="see")assert.equal(await page.getByRole("button",{name:/^Rajada Mística → Alvo sintético/}).count(),0);
    const spec=f.scenario==="see"?"invocation:see-the-unseen":"invocation:fell-flight";
    await button(f.scenario==="see"?/Ver o Invisível/:/Voo Sinistro/).click();
    const c=await until(async()=>{const s=await read();return unit(s,f.actorId)?.activeEffects?.some(e=>e.effectSpecId===spec)?s:null},"utility "+f.host+" "+f.width);
    const a=unit(c,f.actorId),effect=a.activeEffects.find(e=>e.effectSpecId===spec);
    assert.equal(a.usedStandard,true);assert.equal(a.abilityDamage?.con??0,0);assert.equal(effect.remainingSeconds,86400);
    if(f.scenario==="flight")assert.equal(effect.grantsFlight.maneuverability,"good");
    await page.reload({waitUntil:"domcontentloaded"});
    if(f.host==="story")await button(/Continuar InvocacoesQA/).click();
    await until(async()=>{const s=await read();return unit(s,f.actorId)?.activeEffects?.filter(e=>e.effectSpecId===spec).length===1},"reload "+f.host);
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   assert.deepEqual(await json(page,"/api/characters"),before);
   console.log("PASS "+f.host+" "+f.width+" "+f.scenario+": all seven visible, actual action, no external ficha mutation");
  }finally{await ctx.close();}
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
